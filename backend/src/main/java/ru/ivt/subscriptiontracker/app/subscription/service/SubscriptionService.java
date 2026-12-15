package ru.ivt.subscriptiontracker.app.subscription.service;

import lombok.AllArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.ivt.subscriptiontracker.app.security.CurrentUserService;
import ru.ivt.subscriptiontracker.app.notification.service.NotificationService;
import ru.ivt.subscriptiontracker.app.subscription.SubscriptionLimits;
import ru.ivt.subscriptiontracker.app.subscription.dto.SubscriptionRequest;
import ru.ivt.subscriptiontracker.app.subscription.dto.SubscriptionResponse;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionStatus;
import ru.ivt.subscriptiontracker.app.subscription.exception.SubscriptionNotFoundException;
import ru.ivt.subscriptiontracker.app.subscription.mapper.SubscriptionMapper;
import ru.ivt.subscriptiontracker.app.subscription.repository.SubscriptionRepository;
import ru.ivt.subscriptiontracker.app.user.entity.User;
import ru.ivt.subscriptiontracker.app.user.service.UserService;
import ru.ivt.subscriptiontracker.app.category.entity.CategoryEntity;
import ru.ivt.subscriptiontracker.app.category.exception.CategoryNotFoundException;
import ru.ivt.subscriptiontracker.app.category.repository.CategoryRepository;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

@Slf4j
@Service
@AllArgsConstructor
public class SubscriptionService {
    private final SubscriptionRepository subscriptionRepository;
    private final UserService userService;
    private final CurrentUserService currentUserService;
    private final SubscriptionMapper subscriptionMapper;
    private final CategoryRepository categoryRepository;
    private final NotificationService notificationService;

    @Transactional(readOnly = true)
    public List<SubscriptionResponse> findMySubscriptions() {
        User user = userService.findByEmail(currentUserService.getEmail());

        return subscriptionRepository.findAllByUser(user).stream()
                .map(subscriptionMapper::toResponse)
                .toList();
    }

    @Transactional
    public SubscriptionResponse createSubscription(SubscriptionRequest subscriptionRequest) {
        User user = userService.findByEmail(currentUserService.getEmail());

        SubscriptionEntity subscriptionEntity =
                subscriptionMapper.toEntity(subscriptionRequest);

        CategoryEntity category = findCategoryById(subscriptionRequest.categoryId());
        subscriptionEntity.setCategory(category);
        subscriptionEntity.setStatus("ACTIVE");
        subscriptionEntity.setUser(user);

        SubscriptionEntity saved = subscriptionRepository.save(subscriptionEntity);

        log.info("Created subscription id={} for user id={}", saved.getId(), user.getUserId());

        return subscriptionMapper.toResponse(
                saved
        );
    }


    @Transactional
    public SubscriptionResponse updateMySubscriptions(
            Long id,
            SubscriptionRequest subscriptionRequest
    ) {
        SubscriptionEntity subscriptionEntity = requiredOwnSubscription(id);

        CategoryEntity category = findCategoryById(subscriptionRequest.categoryId());

        subscriptionMapper.updateEntity(subscriptionRequest, subscriptionEntity);
        subscriptionEntity.setCategory(category);

        SubscriptionEntity saved = subscriptionRepository.save(subscriptionEntity);

        log.info("Updated subscription id={} for user id={}", saved.getId(), saved.getUser().getUserId());

        return subscriptionMapper.toResponse(
                saved
        );
    }


    @Transactional
    public SubscriptionResponse confirmPayment(Long id) {
        User user = userService.findByEmail(currentUserService.getEmail());
        SubscriptionEntity subscription = subscriptionRepository.findByIdAndUser(id, user)
                .orElseThrow(() -> new SubscriptionNotFoundException("Subscription not found"));

        LocalDate today = LocalDate.now();
        String status = subscription.getStatus();
        boolean activeAndConfirmable = SubscriptionStatus.ACTIVE.name().equals(status)
                && (!subscription.getNextPaymentDate().isAfter(today) || notificationService.hasUpcomingReminder(subscription));
        if (!SubscriptionStatus.UNPAID.name().equals(status) && !activeAndConfirmable) {
            throw new IllegalArgumentException("Subscription has no payment to confirm");
        }

        subscription.setNextPaymentDate(paymentDate(subscription, today, 1));
        subscription.setStatus(SubscriptionStatus.ACTIVE.name());

        SubscriptionEntity saved = subscriptionRepository.saveAndFlush(subscription);
        notificationService.recordPaymentSuccess(user, saved);
        log.info("Confirmed payment for subscription id={} for user id={}", id, user.getUserId());
        return subscriptionMapper.toResponse(saved);
    }

    @Transactional
    public SubscriptionResponse updateStatus(Long id, SubscriptionStatus status) {
        User user = userService.findByEmail(currentUserService.getEmail());
        SubscriptionEntity subscription = subscriptionRepository.findByIdAndUser(id, user)
                .orElseThrow(() -> new SubscriptionNotFoundException("Subscription not found"));
        SubscriptionStatus previous = SubscriptionStatus.valueOf(subscription.getStatus());
        if (previous == status) {
            return subscriptionMapper.toResponse(subscription);
        }

        if (status == SubscriptionStatus.ACTIVE && previous == SubscriptionStatus.UNPAID) {
            subscription.setNextPaymentDate(paymentDate(subscription, LocalDate.now(), 1));
            notificationService.archivePaymentAlerts(user, subscription);
        }
        if (status == SubscriptionStatus.ACTIVE && previous == SubscriptionStatus.PAUSED) {
            resumePaymentSchedule(subscription, LocalDate.now());
            notificationService.resumePaymentReminders(user, subscription);
        }
        if (status == SubscriptionStatus.PAUSED) {
            notificationService.pausePaymentAlerts(user, subscription);
        }
        subscription.setStatus(status.name());
        return subscriptionMapper.toResponse(subscription);
    }

    @Transactional
    public void deleteMySubscriptions(Long id) {
        SubscriptionEntity subscriptionEntity = requiredOwnSubscription(id);
        subscriptionRepository.delete(subscriptionEntity);

        log.info("Deleted subscription id={} for user id={}", id, subscriptionEntity.getUser().getUserId());
    }

    private void resumePaymentSchedule(SubscriptionEntity subscription, LocalDate today) {
        LocalDate anchor = subscription.getNextPaymentDate();
        if (!anchor.isBefore(today)) {
            return;
        }

        long periods = switch (subscription.getPeriod()) {
            case WEEKLY -> ChronoUnit.WEEKS.between(anchor, today);
            case MONTHLY -> ChronoUnit.MONTHS.between(anchor, today);
            case QUARTERLY -> ChronoUnit.MONTHS.between(anchor, today) / 3;
            case SEMI_ANNUALLY -> ChronoUnit.MONTHS.between(anchor, today) / 6;
            case YEARLY -> ChronoUnit.YEARS.between(anchor, today);
            case CUSTOM -> ChronoUnit.DAYS.between(anchor, today) / customPeriodDays(subscription);
        };
        LocalDate next = paymentDate(subscription, anchor, periods);
        subscription.setNextPaymentDate(next.isBefore(today)
                ? paymentDate(subscription, anchor, periods + 1)
                : next);
    }

    private LocalDate paymentDate(SubscriptionEntity subscription, LocalDate anchor, long periods) {
        return switch (subscription.getPeriod()) {
            case WEEKLY -> anchor.plusWeeks(periods);
            case MONTHLY -> anchor.plusMonths(periods);
            case QUARTERLY -> anchor.plusMonths(periods * 3);
            case SEMI_ANNUALLY -> anchor.plusMonths(periods * 6);
            case YEARLY -> anchor.plusYears(periods);
            case CUSTOM -> anchor.plusDays(periods * customPeriodDays(subscription));
        };
    }

    private int customPeriodDays(SubscriptionEntity subscription) {
        Integer periodDays = subscription.getPeriodDays();
        if (periodDays == null
                || periodDays < SubscriptionLimits.MIN_PERIOD_DAYS
                || periodDays > SubscriptionLimits.MAX_PERIOD_DAYS) {
            throw new IllegalArgumentException(
                    "Custom subscription requires a period between "
                            + SubscriptionLimits.MIN_PERIOD_DAYS
                            + " and "
                            + SubscriptionLimits.MAX_PERIOD_DAYS
                            + " days");
        }
        return periodDays;
    }

    private CategoryEntity findCategoryById(Long categoryId) {
        return categoryRepository.findById(categoryId)
                .orElseThrow(() -> {
                    log.warn("Category with id={} not found", categoryId);
                    return new CategoryNotFoundException(categoryId);
                });
    }

    private SubscriptionEntity requiredOwnSubscription(Long id) {
        User user = userService.findByEmail(currentUserService.getEmail());

        SubscriptionEntity entity = subscriptionRepository.findById(id)
                .orElseThrow(() -> {
                    log.warn("Subscription id={} not found for user id={}", id, user.getUserId());
                    return new SubscriptionNotFoundException("Subscription not found");
                });


        if (!user.getEmail().equals(entity.getUser().getEmail())) {
            log.warn("Security alert: User id={} tried to access subscription id={} owned by user id={}",
                    user.getUserId(), id, entity.getUser().getUserId());
            throw new SubscriptionNotFoundException("Not your subscription");
        }

        return entity;
    }
}
