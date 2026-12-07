package ru.ivt.subscriptiontracker.app.auth.exception;

public class InvalidResetTokenException extends RuntimeException {

    public InvalidResetTokenException() {
        super("Reset token is invalid or expired");
    }
}