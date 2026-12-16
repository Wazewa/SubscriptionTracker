package ru.ivt.subscriptiontracker.app.exception;

import jakarta.validation.ConstraintViolationException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.server.ResponseStatusException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.support.DefaultMessageSourceResolvable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import ru.ivt.subscriptiontracker.app.auth.exception.*;
import ru.ivt.subscriptiontracker.app.dto.response.ApiError;
import ru.ivt.subscriptiontracker.app.notification.exception.NotificationNotFoundException;
import ru.ivt.subscriptiontracker.app.notification.exception.TelegramChatNotFoundException;
import ru.ivt.subscriptiontracker.app.notification.exception.TelegramNotConfiguredException;
import ru.ivt.subscriptiontracker.app.notification.exception.TelegramUnavailableException;
import ru.ivt.subscriptiontracker.app.subscription.exception.SubscriptionNotFoundException;
import ru.ivt.subscriptiontracker.app.user.exception.UserAlreadyExistsException;
import ru.ivt.subscriptiontracker.app.user.exception.UserNotFoundException;
import ru.ivt.subscriptiontracker.app.category.exception.CategoryNotFoundException;

import java.time.Instant;
import java.time.format.DateTimeParseException;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> handleValidationException(
            MethodArgumentNotValidException exception
    ) {
        log.warn("Validation failed {}", exception.getMessage());
        String message = exception.getBindingResult()
                .getFieldErrors()
                .stream()
                .findFirst()
                .map(DefaultMessageSourceResolvable::getDefaultMessage)
                .orElse("Validation failed");

        return buildError(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiError> handleUnreadableBody(HttpMessageNotReadableException exception) {
        return buildError(HttpStatus.BAD_REQUEST, "Invalid request body");
    }

    @ExceptionHandler(NotificationNotFoundException.class)
    public ResponseEntity<ApiError> handleNotificationNotFound(NotificationNotFoundException exception) {
        return buildError(HttpStatus.NOT_FOUND, exception.getMessage());
    }

    @ExceptionHandler(TelegramNotConfiguredException.class)
    public ResponseEntity<ApiError> handleTelegramNotConfigured(
            TelegramNotConfiguredException exception
    ) {
        log.warn("Telegram is not configured: {}", exception.getMessage());
        return buildError(HttpStatus.SERVICE_UNAVAILABLE, exception.getMessage());
    }

    @ExceptionHandler(TelegramChatNotFoundException.class)
    public ResponseEntity<ApiError> handleTelegramChatNotFound(
            TelegramChatNotFoundException exception
    ) {
        log.warn("Telegram chat not found: {}", exception.getMessage());
        return buildError(HttpStatus.BAD_REQUEST, exception.getMessage());
    }

    @ExceptionHandler(TelegramUnavailableException.class)
    public ResponseEntity<ApiError> handleTelegramUnavailable(
            TelegramUnavailableException exception
    ) {
        log.warn("Telegram unavailable: {}", exception.getMessage());
        return buildError(HttpStatus.BAD_GATEWAY, exception.getMessage());
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiError> handleTypeMismatch(MethodArgumentTypeMismatchException exception) {
        String message = "Invalid value for parameter '" + exception.getName() + "'";
        log.warn("{}", message);
        return buildError(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler({ConstraintViolationException.class, IllegalArgumentException.class})
    public ResponseEntity<ApiError> handleInvalidArgument(RuntimeException exception) {
        log.warn("Invalid request argument: {}", exception.getMessage());
        return buildError(HttpStatus.BAD_REQUEST, exception.getMessage());
    }

    @ExceptionHandler(InvalidRegistrationException.class)
    public ResponseEntity<ApiError> handleInvalidRegistration(
            InvalidRegistrationException exception
    ) {
        log.warn("Registration invalid {}", exception.getMessage());
        return buildError(
                HttpStatus.BAD_REQUEST,
                exception.getMessage()
        );
    }

    @ExceptionHandler(InvalidPasswordChangeException.class)
    public ResponseEntity<ApiError> handleInvalidPasswordChange(
            InvalidPasswordChangeException exception
    ) {
        log.warn("Password invalid {}", exception.getMessage());
        return buildError(
                HttpStatus.BAD_REQUEST,
                exception.getMessage()
        );
    }

    @ExceptionHandler(InvalidResetTokenException.class)
    public ResponseEntity<ApiError> handleInvalidResetToken(InvalidResetTokenException exception) {
        log.warn("Invalid reset token");
        return buildError(HttpStatus.BAD_REQUEST, exception.getMessage());
    }

    @ExceptionHandler(UserAlreadyExistsException.class)
    public ResponseEntity<ApiError> handleUserAlreadyExists(
            UserAlreadyExistsException exception
    ) {
        log.warn("User with this email already exists {}", exception.getMessage());
        return buildError(
                HttpStatus.CONFLICT,
                exception.getMessage()
        );
    }

    @ExceptionHandler(SubscriptionNotFoundException.class)
    public ResponseEntity<ApiError> handleSubscriptionNotFoundException(
            SubscriptionNotFoundException exception
    ) {
        log.warn("Subscription not found {}", exception.getMessage());
        String message = exception.getMessage() != null
                ? exception.getMessage()
                : "Subscription not found";

        return buildError(HttpStatus.NOT_FOUND, message);
    }

    @ExceptionHandler(InvalidCredentialsException.class)
    public ResponseEntity<ApiError> handleInvalidCredentials(
            InvalidCredentialsException exception
    ) {
        log.warn("Unauthorize {}", exception.getMessage());
        return buildError(
                HttpStatus.UNAUTHORIZED,
                exception.getMessage()
        );
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiError> handleDataIntegrityViolation(DataIntegrityViolationException ex) {
        log.warn("Data integrity violation: {}", ex.getMessage());
        return buildError(HttpStatus.BAD_REQUEST, "Ошибка базы данных: проверьте переданные значения");
    }

    @ExceptionHandler(UserNotFoundException.class)
    public ResponseEntity<ApiError> handleUserNotFound(
            UserNotFoundException exception
    ) {
        log.warn("User not found: {}", exception.getMessage());
        return buildError(
                HttpStatus.NOT_FOUND,
                exception.getMessage()
        );
    }

    @ExceptionHandler(CategoryNotFoundException.class)
    public ResponseEntity<ApiError> handleCategoryNotFound(
            CategoryNotFoundException exception
    ) {
        log.warn("Category not found: {}", exception.getMessage());
        return buildError(
                HttpStatus.NOT_FOUND,
                exception.getMessage()
        );
    }

    @ExceptionHandler(DateTimeParseException.class)
    public ResponseEntity<ApiError> handleDateTimeParse(
            DateTimeParseException exception
    ) {
        log.warn("Invalid date or month format: {}", exception.getMessage());

        return buildError(
                HttpStatus.BAD_REQUEST,
                "Некорректный формат месяца. Используйте YYYY-MM, например 2026-11"
        );
    }

    @ExceptionHandler(VkAccessDeniedException.class)
    public ResponseEntity<ApiError> handleVkAccessDenied(VkAccessDeniedException exception) {
        log.info("VK access denied: {}", exception.getMessage());
        return buildError(HttpStatus.UNAUTHORIZED, exception.getMessage());
    }

    @ExceptionHandler(VkUnavailableException.class)
    public ResponseEntity<ApiError> handleVkUnavailable(VkUnavailableException exception) {
        log.warn("VK unavailable: {}", exception.getMessage());
        return buildError(HttpStatus.BAD_GATEWAY, exception.getMessage());
    }

    @ExceptionHandler(VkNotConfiguredException.class)
    public ResponseEntity<ApiError> handleVkNotConfigured(VkNotConfiguredException exception) {
        log.error("VK login is not configured: {}", exception.getMessage());
        return buildError(HttpStatus.SERVICE_UNAVAILABLE, exception.getMessage());
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ApiError> handleStatus(ResponseStatusException exception) {
        return buildError(HttpStatus.valueOf(exception.getStatusCode().value()), exception.getReason());
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiError> handleUploadLimit() {
        return buildError(HttpStatus.PAYLOAD_TOO_LARGE, "Максимальный размер файла — 1 МБ");
    }

    @ExceptionHandler(MissingServletRequestPartException.class)
    public ResponseEntity<ApiError> handleMissingPart(
            MissingServletRequestPartException exception) {
        return buildError(HttpStatus.BAD_REQUEST, "Отсутствует поле " + exception.getRequestPartName());
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiError> handleException(Exception exception) {
        log.error("Unhandled exception caught", exception);
        return buildError(
                HttpStatus.INTERNAL_SERVER_ERROR,
                "Internal server error"
        );
    }

    private ResponseEntity<ApiError> buildError(
            HttpStatus status,
            String message
    ) {
        ApiError error = new ApiError(
                Instant.now(),
                status.value(),
                message
        );

        return ResponseEntity
                .status(status)
                .body(error);
    }
}
