package ru.ivt.subscriptiontracker.app.subscription.service;

import lombok.AllArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.ivt.subscriptiontracker.app.security.CurrentUserService;
import ru.ivt.subscriptiontracker.app.notification.service.PaymentNotificationService;
import ru.ivt.subscriptiontracker.app.subscription.dto.SubscriptionRequest;
import ru.ivt.subscriptiontracker.app.subscription.dto.SubscriptionResponse;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionStatus;
import ru.ivt.subscriptiontracker.app.subscription.exception.SubscriptionNotFoundException;
import ru.ivt.subscriptiontracker.app.subscription.mapper.SubscriptionMapper;
import ru.ivt.subscriptiontracker.app.subscription.repository.SubscriptionRepository;
import ru.ivt.subscriptiontracker.app.subscription.schedule.SubscriptionBillingCalculator;
import ru.ivt.subscriptiontracker.app.user.entity.User;
import ru.ivt.subscriptiontracker.app.user.service.UserService;
import ru.ivt.subscriptiontracker.app.category.entity.CategoryEntity;
import ru.ivt.subscriptiontracker.app.category.exception.CategoryNotFoundException;
import ru.ivt.subscriptiontracker.app.category.repository.CategoryRepository;

import ru.ivt.subscriptiontracker.app.template.Template;
import ru.ivt.subscriptiontracker.app.template.TemplateService;

import java.time.LocalDate;
import java.util.List;

@Slf4j
@Service
@AllArgsConstructor
public class SubscriptionService {
    private final TemplateService templateService;
    private final SubscriptionRepository subscriptionRepository;
    private final UserService userService;
    private final CurrentUserService currentUserService;
    private final SubscriptionMapper subscriptionMapper;
    private final CategoryRepository categoryRepository;
    private final PaymentNotificationService paymentNotificationService;

    @Transactional(readOnly = true)
    public List<SubscriptionResponse> findMySubscriptions() {
        User user = userService.findByEmail(currentUserService.getEmail());

        return subscriptionRepository.findAllByUser(user).stream()
                .map(subscriptionMapper::toResponse)
                .toList();
    }

    @Transactional
    public SubscriptionResponse createSubscription(SubscriptionRequest subscriptionRequest) {
        requireNotPastPaymentDate(subscriptionRequest.nextPaymentDate());
        User user = userService.findByEmail(currentUserService.getEmail());

        SubscriptionEntity subscriptionEntity =
                subscriptionMapper.toEntity(subscriptionRequest);

        CategoryEntity category = findCategoryById(subscriptionRequest.categoryId());
        subscriptionEntity.setCategory(category);
        subscriptionEntity.setStatus("ACTIVE");
        subscriptionEntity.setUser(user);
        if (subscriptionRequest.templateId() != null) {
            Template template = templateService.requirePublished(subscriptionRequest.templateId());
            subscriptionEntity.setTemplate(template);
            subscriptionEntity.setCustomName(!template.getName().equals(subscriptionRequest.name()));
        }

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

        if (!subscriptionRequest.nextPaymentDate().equals(subscriptionEntity.getNextPaymentDate())) {
            requireNotPastPaymentDate(subscriptionRequest.nextPaymentDate());
        }

        CategoryEntity category = findCategoryById(subscriptionRequest.categoryId());

        LocalDate previousDate = subscriptionEntity.getNextPaymentDate();
        if (subscriptionEntity.getTemplate() != null && !subscriptionRequest.name().equals(subscriptionEntity.getName())) {
            subscriptionEntity.setCustomName(true);
        }
        subscriptionMapper.updateEntity(subscriptionRequest, subscriptionEntity);
        subscriptionEntity.setCategory(category);

        SubscriptionEntity saved = subscriptionRepository.save(subscriptionEntity);
        paymentNotificationService.refreshPaymentAlerts(saved.getUser(), saved, previousDate);

        log.info("Updated subscription id={} for user id={}", saved.getId(), saved.getUser().getUserId());

        return subscriptionMapper.toResponse(saved);
    }

    @Transactional
    public SubscriptionResponse confirmPayment(Long id) {
        User user = userService.findByEmail(currentUserService.getEmail());
        SubscriptionEntity subscription = subscriptionRepository.findByIdAndUser(id, user)
                .orElseThrow(() -> new SubscriptionNotFoundException("Subscription not found"));

        LocalDate today = LocalDate.now();
        String status = subscription.getStatus();
        boolean activeAndConfirmable = SubscriptionStatus.ACTIVE.name().equals(status)
                && (!subscription.getNextPaymentDate().isAfter(today) || paymentNotificationService.hasUpcomingReminder(subscription));
        if (!SubscriptionStatus.UNPAID.name().equals(status) && !activeAndConfirmable) {
            throw new IllegalArgumentException("Subscription has no payment to confirm");
        }

        // Досрочная оплата не должна сдвигать расписание: период считается от плановой даты.
        // Просроченную подписку по-прежнему отсчитываем от сегодняшнего дня.
        LocalDate plannedDate = subscription.getNextPaymentDate();
        boolean unpaidOrOverdue = SubscriptionStatus.UNPAID.name().equals(status) || plannedDate.isBefore(today);
        subscription.setNextPaymentDate(
                SubscriptionBillingCalculator.paymentDate(subscription, unpaidOrOverdue ? today : plannedDate, 1)
        );
        subscription.setStatus(SubscriptionStatus.ACTIVE.name());

        SubscriptionEntity saved = subscriptionRepository.saveAndFlush(subscription);
        paymentNotificationService.recordPaymentSuccess(user, saved);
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
            subscription.setNextPaymentDate(
                    SubscriptionBillingCalculator.paymentDate(
                            subscription,
                            LocalDate.now(),
                            1
                    )
            );
            paymentNotificationService.archivePaymentAlerts(user, subscription);
        }
        if (status == SubscriptionStatus.ACTIVE && previous == SubscriptionStatus.PAUSED) {
            subscription.setNextPaymentDate(
                    SubscriptionBillingCalculator.resumePaymentDate(
                            subscription,
                            LocalDate.now()
                    )
            );
            paymentNotificationService.resumePaymentReminders(user, subscription);
        }
        if (status == SubscriptionStatus.PAUSED) {
            paymentNotificationService.pausePaymentAlerts(user, subscription);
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

    private static void requireNotPastPaymentDate(LocalDate date) {
        if (date.isBefore(LocalDate.now())) {
            throw new IllegalArgumentException("Next payment date must be today or in the future");
        }
    }
}