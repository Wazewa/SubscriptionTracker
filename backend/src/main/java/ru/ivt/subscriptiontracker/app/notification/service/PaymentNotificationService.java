package ru.ivt.subscriptiontracker.app.notification.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import ru.ivt.subscriptiontracker.app.notification.entity.NotificationEntity;
import ru.ivt.subscriptiontracker.app.notification.entity.NotificationType;
import ru.ivt.subscriptiontracker.app.notification.repository.NotificationRepository;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionStatus;
import ru.ivt.subscriptiontracker.app.subscription.repository.SubscriptionRepository;
import ru.ivt.subscriptiontracker.app.user.entity.User;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Создаёт, архивирует и возобновляет уведомления, связанные с оплатой подписки.
 */
@Service
@RequiredArgsConstructor
public class PaymentNotificationService {

    private static final String STATUS_PENDING = "PENDING";
    private static final String STATUS_SENT = "SENT";
    private static final String STATUS_FAILED = "FAILED";

    private final NotificationRepository notificationRepository;
    private final SubscriptionRepository subscriptionRepository;

    public boolean hasUpcomingReminder(SubscriptionEntity subscription) {
        return notificationRepository.existsBySubscriptionIdAndTypeAndMessageEndingWithAndArchivedFalse(
                subscription.getId(),
                NotificationType.PAYMENT_REMINDER,
                "(" + subscription.getNextPaymentDate() + ")"
        );
    }

    @Transactional
    public void recordPaymentSuccess(User user, SubscriptionEntity subscription) {
        archivePaymentAlerts(user, subscription);
        createNotification(
                user,
                subscription.getId(),
                "Оплата подтверждена: «%s» на %s %s".formatted(
                        subscription.getName(),
                        subscription.getAmount().toPlainString(),
                        subscription.getCurrency()
                ),
                NotificationType.PAYMENT_SUCCESS,
                STATUS_SENT
        );
    }

    @Transactional
    public void archivePaymentAlerts(User user, SubscriptionEntity subscription) {
        notificationRepository.archivePaymentAlerts(
                subscription.getId(),
                user.getUserId(),
                List.of(NotificationType.PAYMENT_REMINDER, NotificationType.PAYMENT_PROBLEM)
        );
    }

    @Transactional
    public void pausePaymentAlerts(User user, SubscriptionEntity subscription) {
        notificationRepository.archiveRemindersOnPause(
                subscription.getId(),
                user.getUserId(),
                NotificationType.PAYMENT_REMINDER
        );
        archivePaymentAlerts(user, subscription);
    }

    @Transactional
    public void resumePaymentReminders(User user, SubscriptionEntity subscription) {
        notificationRepository.resumeReminders(
                subscription.getId(),
                user.getUserId(),
                "(" + subscription.getNextPaymentDate() + ")"
        );
    }

    /**
     * Приводит активные напоминания и уведомления о проблеме с оплатой (включая заархивированные
     * при паузе) в соответствие с изменённой подпиской. Если дата списания не менялась,
     * обновляется текст на месте (название, сумма, валюта). Если дата изменилась, активные
     * уведомления архивируются, новые создаст обычный механизм по расписанию.
     */
    @Transactional
    public void refreshPaymentAlerts(User user, SubscriptionEntity subscription, LocalDate previousDate) {
        if (!subscription.getNextPaymentDate().equals(previousDate)) {
            archivePaymentAlerts(user, subscription);
            return;
        }
        notificationRepository
                .findAlertsToRefresh(
                        subscription.getId(),
                        user.getUserId(),
                        List.of(NotificationType.PAYMENT_REMINDER, NotificationType.PAYMENT_PROBLEM)
                )
                .forEach(n -> n.setMessage(buildAlertMessage(n.getType(), subscription)));
    }

    @Transactional
    public Optional<NotificationEntity> createPaymentAlert(
            Long subscriptionId,
            User user,
            LocalDate today,
            LocalDate until
    ) {
        return subscriptionRepository.findByIdAndUser(subscriptionId, user).flatMap(subscription -> {
            LocalDate due = subscription.getNextPaymentDate();
            boolean active = SubscriptionStatus.ACTIVE.name().equals(subscription.getStatus());
            boolean overdue = active && due.isBefore(today);
            if (overdue) {
                subscription.setStatus(SubscriptionStatus.UNPAID.name());
            }
            boolean problem = overdue || SubscriptionStatus.UNPAID.name().equals(subscription.getStatus());
            if (!problem && (!active || due.isAfter(until))) {
                return Optional.empty();
            }
            NotificationType type = problem
                    ? NotificationType.PAYMENT_PROBLEM
                    : NotificationType.PAYMENT_REMINDER;
            String message = buildAlertMessage(type, subscription);
            if (notificationRepository.existsBySubscriptionIdAndTypeAndMessageEndingWith(
                    subscriptionId,
                    type,
                    "(" + due + ")"
            )) {
                return Optional.empty();
            }
            return Optional.of(createNotification(user, subscriptionId, message, type, STATUS_PENDING));
        });
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void updateNotificationStatus(Long notificationId, boolean sent) {
        notificationRepository.findById(notificationId).ifPresent(notification -> {
            notification.setStatus(sent ? STATUS_SENT : STATUS_FAILED);
            notification.setSentToTelegram(sent);
            if (sent) {
                notification.setSentAt(OffsetDateTime.now());
            } else {
                notification.setErrorMessage("Telegram delivery failed");
            }
            notificationRepository.save(notification);
        });
    }

    private String buildAlertMessage(NotificationType type, SubscriptionEntity subscription) {
        String title = type == NotificationType.PAYMENT_PROBLEM ? "Проблема с оплатой" : "Скоро списание";
        return "%s: «%s» на %s %s (%s)".formatted(
                title,
                subscription.getName(),
                subscription.getAmount().toPlainString(),
                subscription.getCurrency(),
                subscription.getNextPaymentDate()
        );
    }

    private NotificationEntity createNotification(
            User user,
            Long subscriptionId,
            String message,
            NotificationType type,
            String status
    ) {
        NotificationEntity notification = new NotificationEntity();
        notification.setUserId(user.getUserId());
        notification.setSubscriptionId(subscriptionId);
        notification.setMessage(message);
        notification.setType(type);
        notification.setScheduledAt(OffsetDateTime.now());
        notification.setStatus(status);
        notification.setSentToTelegram(false);
        return notificationRepository.save(notification);
    }
}