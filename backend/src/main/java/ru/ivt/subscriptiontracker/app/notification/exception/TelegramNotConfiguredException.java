package ru.ivt.subscriptiontracker.app.notification.exception;

public class TelegramNotConfiguredException extends RuntimeException {
    public TelegramNotConfiguredException(String message) {
        super(message);
    }
}
