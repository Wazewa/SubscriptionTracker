package ru.ivt.subscriptiontracker.app.auth.dto;

import jakarta.validation.constraints.NotBlank;

public record ValidateResetTokenRequest(
        @NotBlank(message = "Token is required")
        String token
) {
}