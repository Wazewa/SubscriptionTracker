package ru.ivt.subscriptiontracker.app.auth.dto;
import com.fasterxml.jackson.annotation.JsonIgnore;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.AssertTrue;

public record VkAuthRequest(

        @Schema(description = "Одноразовый код авторизации из query-параметра code")
        String code,

        @Schema(description = "PKCE code_verifier, сгенерированный на фронтенде")
        String codeVerifier,

        @Schema(description = "Идентификатор устройства из query-параметра device_id")
        String deviceId,

        @Schema(description = "Параметр state, который фронтенд отправлял в VK ID")
        String state,

        @Schema(description = "error из query при отказе, например access_denied")
        String error,

        @Schema(description = "error_description из query")
        String errorDescription
)
{
        @JsonIgnore
        @Schema(hidden = true)
        public boolean isDenied() {
                return error != null && !error.isBlank();
        }

        @JsonIgnore
        @Schema(hidden = true)
        @AssertTrue(message = "code, codeVerifier, deviceId and state are required")
        public boolean isCompleteOrDenied() {
                return isDenied() || (hasText(code) && hasText(codeVerifier)
                        && hasText(deviceId) && hasText(state));
        }

        private static boolean hasText(String s) {
                return s != null && !s.isBlank();
        }
}