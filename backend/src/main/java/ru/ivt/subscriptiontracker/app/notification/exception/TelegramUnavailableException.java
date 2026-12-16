package ru.ivt.subscriptiontracker.app.notification.exception;

public class TelegramUnavailableException extends RuntimeException {
    public TelegramUnavailableException(String message) {
        super(message);
    }
}
