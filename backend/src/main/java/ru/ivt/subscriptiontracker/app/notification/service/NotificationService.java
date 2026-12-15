package ru.ivt.subscriptiontracker.app.notification.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import ru.ivt.subscriptiontracker.app.notification.dto.NotificationReadResponse;
import ru.ivt.subscriptiontracker.app.notification.dto.NotificationResponse;
import ru.ivt.subscriptiontracker.app.notification.entity.NotificationEntity;
import ru.ivt.subscriptiontracker.app.notification.exception.NotificationNotFoundException;
import ru.ivt.subscriptiontracker.app.notification.exception.TelegramChatNotFoundException;
import ru.ivt.subscriptiontracker.app.notification.repository.NotificationRepository;
import ru.ivt.subscriptiontracker.app.security.CurrentUserService;
import ru.ivt.subscriptiontracker.app.user.entity.User;
import ru.ivt.subscriptiontracker.app.user.repository.UserRepository;
import ru.ivt.subscriptiontracker.app.notification.entity.NotificationType;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionStatus;
import ru.ivt.subscriptiontracker.app.subscription.repository.SubscriptionRepository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationService {

    private static final String STATUS_PENDING = "PENDING";
    private static final String STATUS_SENT = "SENT";
    private static final String STATUS_FAILED = "FAILED";

    private final NotificationRepository notificationRepository;
    private final UserRepository userRepository;
    private final CurrentUserService currentUserService;
    private final TelegramClient telegramClient;
    private final SubscriptionRepository subscriptionRepository;

    @Transactional(readOnly = true)
    public List<NotificationResponse> myNotifications() {
        User user = getCurrentUser();
        return notificationRepository
                .findAllByUserIdAndArchivedFalseOrderByCreatedAtDesc(user.getUserId())
                .stream()
                .map(NotificationResponse::from)
                .toList();
    }

    @Transactional
    public void deleteNotification(Long id) {
        if (notificationRepository.archiveById(id, getCurrentUser().getUserId()) == 0) {
            throw new NotificationNotFoundException("Notification not found");
        }
    }

    public boolean hasUpcomingReminder(SubscriptionEntity subscription) {
        return notificationRepository.existsBySubscriptionIdAndTypeAndMessageEndingWithAndArchivedFalse(
                subscription.getId(), NotificationType.PAYMENT_REMINDER, "(" + subscription.getNextPaymentDate() + ")");
    }

    @Transactional
    public void recordPaymentSuccess(User user, SubscriptionEntity subscription) {
        archivePaymentAlerts(user, subscription);
        createNotification(user, subscription.getId(), "Оплата подтверждена: «%s» на %s %s".formatted(
                subscription.getName(), subscription.getAmount().toPlainString(), subscription.getCurrency()),
                NotificationType.PAYMENT_SUCCESS, STATUS_SENT);
    }

    @Transactional
    public void archivePaymentAlerts(User user, SubscriptionEntity subscription) {
        notificationRepository.archivePaymentAlerts(subscription.getId(), user.getUserId(),
                List.of(NotificationType.PAYMENT_REMINDER, NotificationType.PAYMENT_PROBLEM));
    }

    @Transactional
    public void pausePaymentAlerts(User user, SubscriptionEntity subscription) {
        notificationRepository.archiveRemindersOnPause(
                subscription.getId(), user.getUserId(), NotificationType.PAYMENT_REMINDER);
        archivePaymentAlerts(user, subscription);
    }

    @Transactional
    public void resumePaymentReminders(User user, SubscriptionEntity subscription) {
        notificationRepository.resumeReminders(
                subscription.getId(), user.getUserId(), "(" + subscription.getNextPaymentDate() + ")");
    }

    @Transactional
    public NotificationReadResponse updateReadStatus(Long id, boolean read) {
        Long userId = getCurrentUser().getUserId();
        if (notificationRepository.updateReadStatus(id, userId, read) == 0) {
            throw new NotificationNotFoundException("Notification not found");
        }
        return new NotificationReadResponse(read);
    }

    public void sendToTelegram(String message) {
        User user = getCurrentUser();
        if (user.getTelegramChatId() == null || user.getTelegramChatId().isBlank()) {
            throw new TelegramChatNotFoundException("Telegram chat ID is not configured");
        }
        telegramClient.sendOrThrow(user.getTelegramChatId(), message);
    }

    @Transactional
    public void updateTelegramChatId(String chatId) {
        User user = getCurrentUser();
        String normalizedChatId = chatId == null ? null : chatId.trim();
        if (normalizedChatId == null || normalizedChatId.isEmpty()) {
            user.setTelegramChatId(null);
        } else {
            telegramClient.verifyChat(normalizedChatId);
            user.setTelegramChatId(normalizedChatId);
        }
        userRepository.save(user);
        log.info("Telegram chatId обновлён для user={}", user.getEmail());
    }

    @Transactional
    public Optional<NotificationEntity> createPaymentAlert(Long subscriptionId, User user, LocalDate today, LocalDate until) {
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
            NotificationType type = problem ? NotificationType.PAYMENT_PROBLEM : NotificationType.PAYMENT_REMINDER;
            String title = problem ? "Проблема с оплатой" : "Скоро списание";
            String message = "%s: «%s» на %s %s (%s)".formatted(title, subscription.getName(),
                    subscription.getAmount().toPlainString(), subscription.getCurrency(), due);
            if (notificationRepository.existsBySubscriptionIdAndTypeAndMessageEndingWith(
                    subscriptionId, type, "(" + due + ")")) {
                return Optional.empty();
            }
            return Optional.of(createNotification(user, subscriptionId, message, type, STATUS_PENDING));
        });
    }

    private NotificationEntity createNotification(
            User user, Long subscriptionId, String message, NotificationType type, String status) {
        NotificationEntity n = new NotificationEntity();
        n.setUserId(user.getUserId());
        n.setSubscriptionId(subscriptionId);
        n.setMessage(message);
        n.setType(type);
        n.setScheduledAt(OffsetDateTime.now());
        n.setStatus(status);
        n.setSentToTelegram(false);
        return notificationRepository.save(n);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void updateNotificationStatus(Long notificationId, boolean sent) {
        notificationRepository.findById(notificationId).ifPresent(n -> {
            n.setStatus(sent ? STATUS_SENT : STATUS_FAILED);
            n.setSentToTelegram(sent);
            if (sent) {
                n.setSentAt(OffsetDateTime.now());
            } else {
                n.setErrorMessage("Telegram delivery failed");
            }
            notificationRepository.save(n);
        });
    }

    private User getCurrentUser() {
        String email = currentUserService.getEmail();
        return userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new IllegalStateException("User not found: " + email));
    }
}
