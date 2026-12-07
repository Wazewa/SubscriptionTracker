package ru.ivt.subscriptiontracker.app.auth.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Schema(description = "Установка нового пароля по токену из письма")
public record ResetPasswordRequest(

        @Schema(description = "Токен из ссылки в письме")
        @NotBlank(message = "Token is required")
        String token,

        @Schema(description = "Новый пароль, не короче 8 символов")
        @NotBlank(message = "Password is required")
        @Size(min = 8, message = "Password must contain at least 8 characters")
        String newPassword
) {
}