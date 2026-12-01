package ru.ivt.subscriptiontracker.app.auth.exception;

public class VkAccessDeniedException extends RuntimeException{
    public VkAccessDeniedException(String message) { super(message); }
}
