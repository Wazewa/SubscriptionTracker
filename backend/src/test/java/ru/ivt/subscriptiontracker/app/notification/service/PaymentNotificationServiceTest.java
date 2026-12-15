package ru.ivt.subscriptiontracker.app.notification.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import ru.ivt.subscriptiontracker.app.notification.entity.NotificationEntity;
import ru.ivt.subscriptiontracker.app.notification.entity.NotificationType;
import ru.ivt.subscriptiontracker.app.notification.repository.NotificationRepository;
import ru.ivt.subscriptiontracker.app.subscription.entity.Currency;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;
import ru.ivt.subscriptiontracker.app.subscription.repository.SubscriptionRepository;
import ru.ivt.subscriptiontracker.app.user.entity.User;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("PaymentNotificationService tests")
class PaymentNotificationServiceTest {

    @Mock
    private NotificationRepository notificationRepository;

    @Mock
    private SubscriptionRepository subscriptionRepository;

    @InjectMocks
    private PaymentNotificationService paymentNotificationService;

    @Test
    void recordsPaymentSuccessAndArchivesPaymentAlerts() {
        User user = user();
        SubscriptionEntity subscription = subscription(LocalDate.of(2030, 1, 15));

        paymentNotificationService.recordPaymentSuccess(user, subscription);

        InOrder order = inOrder(notificationRepository);
        order.verify(notificationRepository).archivePaymentAlerts(
                subscription.getId(),
                user.getUserId(),
                List.of(NotificationType.PAYMENT_REMINDER, NotificationType.PAYMENT_PROBLEM)
        );
        ArgumentCaptor<NotificationEntity> captor =
                ArgumentCaptor.forClass(NotificationEntity.class);
        order.verify(notificationRepository).save(captor.capture());

        NotificationEntity notification = captor.getValue();
        assertThat(notification.getType()).isEqualTo(NotificationType.PAYMENT_SUCCESS);
        assertThat(notification.getStatus()).isEqualTo("SENT");
        assertThat(notification.getSubscriptionId()).isEqualTo(subscription.getId());
        assertThat(notification.getUserId()).isEqualTo(user.getUserId());
        assertThat(notification.getMessage()).contains("Netflix");
    }

    @Test
    void pausesRemindersBeforeArchivingPaymentAlerts() {
        User user = user();
        SubscriptionEntity subscription = subscription(LocalDate.of(2030, 1, 15));

        paymentNotificationService.pausePaymentAlerts(user, subscription);

        InOrder order = inOrder(notificationRepository);
        order.verify(notificationRepository).archiveRemindersOnPause(
                subscription.getId(),
                user.getUserId(),
                NotificationType.PAYMENT_REMINDER
        );
        order.verify(notificationRepository).archivePaymentAlerts(
                subscription.getId(),
                user.getUserId(),
                List.of(NotificationType.PAYMENT_REMINDER, NotificationType.PAYMENT_PROBLEM)
        );
        order.verifyNoMoreInteractions();
    }

    @Test
    void resumesRemindersForTheCurrentPaymentDate() {
        User user = user();
        SubscriptionEntity subscription = subscription(LocalDate.of(2030, 1, 15));

        paymentNotificationService.resumePaymentReminders(user, subscription);

        verify(notificationRepository).resumeReminders(
                subscription.getId(),
                user.getUserId(),
                "(2030-01-15)"
        );
    }

    @Test
    void checksUpcomingReminderForTheCurrentPaymentDate() {
        User user = user();
        SubscriptionEntity subscription = subscription(LocalDate.of(2030, 1, 15));
        when(notificationRepository
                .existsBySubscriptionIdAndTypeAndMessageEndingWithAndArchivedFalse(
                        subscription.getId(),
                        NotificationType.PAYMENT_REMINDER,
                        "(2030-01-15)"
                ))
                .thenReturn(true);

        assertThat(paymentNotificationService.hasUpcomingReminder(subscription)).isTrue();
    }

    @Test
    void marksOverdueSubscriptionUnpaidAndCreatesProblemNotification() {
        User user = user();
        SubscriptionEntity subscription = subscription(LocalDate.of(2030, 1, 15));
        LocalDate today = LocalDate.of(2030, 1, 16);
        when(subscriptionRepository.findByIdAndUser(subscription.getId(), user))
                .thenReturn(Optional.of(subscription));
        when(notificationRepository.save(any(NotificationEntity.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        Optional<NotificationEntity> result = paymentNotificationService.createPaymentAlert(
                subscription.getId(),
                user,
                today,
                today.plusDays(3)
        );

        assertThat(subscription.getStatus()).isEqualTo("UNPAID");
        assertThat(result).isPresent();
        assertThat(result.get().getType()).isEqualTo(NotificationType.PAYMENT_PROBLEM);
        assertThat(result.get().getStatus()).isEqualTo("PENDING");
    }

    @Test
    void refreshesReminderTextWhenPaymentDateIsUnchanged() {
        User user = user();
        LocalDate due = LocalDate.of(2030, 1, 15);
        SubscriptionEntity subscription = subscription(due);
        subscription.setAmount(new BigDecimal("700.00"));
        NotificationEntity reminder = notification(
                NotificationType.PAYMENT_REMINDER,
                "Скоро списание: «Netflix» на 500.00 RUB (2030-01-15)"
        );
        when(notificationRepository.findAlertsToRefresh(
                subscription.getId(),
                user.getUserId(),
                List.of(NotificationType.PAYMENT_REMINDER, NotificationType.PAYMENT_PROBLEM)
        )).thenReturn(List.of(reminder));

        paymentNotificationService.refreshPaymentAlerts(user, subscription, due);

        assertThat(reminder.getMessage())
                .isEqualTo("Скоро списание: «Netflix» на 700.00 RUB (2030-01-15)");
        verify(notificationRepository, never()).archivePaymentAlerts(any(), any(), any());
    }

    @Test
    void refreshKeepsProblemTitleForPaymentProblemNotification() {
        User user = user();
        LocalDate due = LocalDate.of(2030, 1, 15);
        SubscriptionEntity subscription = subscription(due);
        subscription.setAmount(new BigDecimal("700.00"));
        NotificationEntity problem = notification(
                NotificationType.PAYMENT_PROBLEM,
                "Проблема с оплатой: «Netflix» на 500.00 RUB (2030-01-15)"
        );
        when(notificationRepository.findAlertsToRefresh(
                subscription.getId(),
                user.getUserId(),
                List.of(NotificationType.PAYMENT_REMINDER, NotificationType.PAYMENT_PROBLEM)
        )).thenReturn(List.of(problem));

        paymentNotificationService.refreshPaymentAlerts(user, subscription, due);

        assertThat(problem.getMessage())
                .isEqualTo("Проблема с оплатой: «Netflix» на 700.00 RUB (2030-01-15)");
    }

    @Test
    void refreshUpdatesReminderArchivedOnPauseWithoutUnarchivingIt() {
        User user = user();
        LocalDate due = LocalDate.of(2030, 1, 15);
        SubscriptionEntity subscription = subscription(due);
        subscription.setAmount(new BigDecimal("700.00"));
        NotificationEntity paused = notification(
                NotificationType.PAYMENT_REMINDER,
                "Скоро списание: «Netflix» на 500.00 RUB (2030-01-15)"
        );
        paused.setArchived(true);
        paused.setArchivedOnPause(true);
        when(notificationRepository.findAlertsToRefresh(
                subscription.getId(),
                user.getUserId(),
                List.of(NotificationType.PAYMENT_REMINDER, NotificationType.PAYMENT_PROBLEM)
        )).thenReturn(List.of(paused));

        paymentNotificationService.refreshPaymentAlerts(user, subscription, due);

        assertThat(paused.getMessage()).contains("700.00");
        assertThat(paused.isArchived()).isTrue();
        assertThat(paused.isArchivedOnPause()).isTrue();
    }

    @Test
    void refreshArchivesAlertsInsteadOfRewritingThemWhenPaymentDateChanged() {
        User user = user();
        SubscriptionEntity subscription = subscription(LocalDate.of(2030, 2, 15));

        paymentNotificationService.refreshPaymentAlerts(user, subscription, LocalDate.of(2030, 1, 15));

        verify(notificationRepository).archivePaymentAlerts(
                subscription.getId(),
                user.getUserId(),
                List.of(NotificationType.PAYMENT_REMINDER, NotificationType.PAYMENT_PROBLEM)
        );
        verify(notificationRepository, never()).findAlertsToRefresh(any(), any(), any());
    }

    private User user() {
        User user = new User();
        user.setUserId(1L);
        user.setEmail("user@example.com");
        return user;
    }

    private SubscriptionEntity subscription(LocalDate nextPaymentDate) {
        SubscriptionEntity subscription = new SubscriptionEntity();
        subscription.setId(10L);
        subscription.setName("Netflix");
        subscription.setAmount(new BigDecimal("10.00"));
        subscription.setCurrency(Currency.RUB);
        subscription.setNextPaymentDate(nextPaymentDate);
        subscription.setStatus("ACTIVE");
        return subscription;
    }

    private NotificationEntity notification(NotificationType type, String message) {
        NotificationEntity notification = new NotificationEntity();
        notification.setType(type);
        notification.setMessage(message);
        return notification;
    }
}