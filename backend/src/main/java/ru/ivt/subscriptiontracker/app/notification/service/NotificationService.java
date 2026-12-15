package ru.ivt.subscriptiontracker.app.notification.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.ivt.subscriptiontracker.app.notification.dto.NotificationReadResponse;
import ru.ivt.subscriptiontracker.app.notification.dto.NotificationResponse;
import ru.ivt.subscriptiontracker.app.notification.exception.NotificationNotFoundException;
import ru.ivt.subscriptiontracker.app.notification.exception.TelegramChatNotFoundException;
import ru.ivt.subscriptiontracker.app.notification.repository.NotificationRepository;
import ru.ivt.subscriptiontracker.app.security.CurrentUserService;
import ru.ivt.subscriptiontracker.app.user.entity.User;
import ru.ivt.subscriptiontracker.app.user.repository.UserRepository;

import java.util.List;

/**
 * Лента уведомлений, статус прочтения и настройки Telegram текущего пользователя.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final UserRepository userRepository;
    private final CurrentUserService currentUserService;
    private final TelegramClient telegramClient;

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

    private User getCurrentUser() {
        String email = currentUserService.getEmail();
        return userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new IllegalStateException("User not found: " + email));
    }
}
