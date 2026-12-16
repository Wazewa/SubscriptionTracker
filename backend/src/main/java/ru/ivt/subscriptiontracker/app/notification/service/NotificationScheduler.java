package ru.ivt.subscriptiontracker.app.notification.service;

import lombok.RequiredArgsConstructor;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;
import ru.ivt.subscriptiontracker.app.subscription.repository.SubscriptionRepository;

import java.time.LocalDate;
import java.util.List;

@Component
@EnableScheduling
@RequiredArgsConstructor
public class NotificationScheduler {

    private static final int LEAD_DAYS = 3;

    private final SubscriptionRepository subscriptionRepository;
    private final PaymentNotificationService paymentNotificationService;
    private final TelegramClient telegramClient;

    @EventListener(ApplicationReadyEvent.class)
    @Scheduled(cron = "${notifications.cron:0 0 9 * * *}")
    public void createUpcomingNotifications() {
        LocalDate today = LocalDate.now();
        LocalDate until = today.plusDays(LEAD_DAYS);

        List<SubscriptionEntity> due = subscriptionRepository.findPaymentAlertCandidates(until);

        for (SubscriptionEntity s : due) {
            paymentNotificationService
                    .createPaymentAlert(s.getId(), s.getUser(), today, until)
                    .ifPresent(notification -> {
                        boolean sent = telegramClient.send(
                                s.getUser().getTelegramChatId(),
                                notification.getMessage()
                        );
                        paymentNotificationService.updateNotificationStatus(notification.getId(), sent);
                    });
        }
    }
}
