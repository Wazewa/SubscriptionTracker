package ru.ivt.subscriptiontracker.app.notification.exception;

public class TelegramChatNotFoundException extends RuntimeException {
    public TelegramChatNotFoundException(String message) {
        super(message);
    }
}
