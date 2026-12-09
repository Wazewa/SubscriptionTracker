package ru.ivt.subscriptiontracker.app.auth.controller;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import ru.ivt.subscriptiontracker.app.auth.dto.ForgotPasswordRequest;
import ru.ivt.subscriptiontracker.app.auth.dto.ResetPasswordRequest;
import ru.ivt.subscriptiontracker.app.auth.dto.ValidateResetTokenRequest;
import ru.ivt.subscriptiontracker.app.auth.service.PasswordResetService;
import ru.ivt.subscriptiontracker.app.dto.response.ApiError;

@RestController
@Tag(name = "Authentication", description = "Управление аутентификацией и регистрацией пользователей")
@RequestMapping("/api/auth")
public class PasswordResetController {

    private final PasswordResetService passwordResetService;

    public PasswordResetController(PasswordResetService passwordResetService) {
        this.passwordResetService = passwordResetService;
    }

    @Operation(
            summary = "Запросить сброс пароля",
            description = "Если пользователь с таким email существует и у него есть пароль, отправляет письмо " +
                    "со ссылкой для сброса. Ответ одинаковый независимо от существования email."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "202", description = "Запрос принят"),
            @ApiResponse(responseCode = "400", description = "Невалидный email",
                    content = @Content(mediaType = "application/json",
                            schema = @Schema(implementation = ApiError.class))),
            @ApiResponse(responseCode = "429", description = "Слишком много запросов",
                    content = @Content(mediaType = "application/json",
                            schema = @Schema(implementation = ApiError.class)))
    })
    @SecurityRequirements
    @PostMapping("/forgot-password")
    public ResponseEntity<Void> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        passwordResetService.requestReset(request.email());
        return ResponseEntity.accepted().build();
    }

    @Operation(
            summary = "Проверить токен сброса пароля",
            description = "Проверяет токен из письма до ввода нового пароля (существует, не просрочен, " +
                    "не использован). Токен не расходуется."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Токен действителен"),
            @ApiResponse(responseCode = "400", description = "Токен недействителен, просрочен или уже использован",
                    content = @Content(mediaType = "application/json",
                            schema = @Schema(implementation = ApiError.class))),
            @ApiResponse(responseCode = "429", description = "Слишком много запросов",
                    content = @Content(mediaType = "application/json",
                            schema = @Schema(implementation = ApiError.class)))
    })
    @SecurityRequirements
    @PostMapping("/reset-password/validate")
    public ResponseEntity<Void> validateResetToken(@Valid @RequestBody ValidateResetTokenRequest request) {
        passwordResetService.validateToken(request.token());
        return ResponseEntity.noContent().build();
    }

    @Operation(
            summary = "Задать новый пароль по токену",
            description = "Проверяет токен из письма (существует, не просрочен, не использован), меняет пароль " +
                    "и отзывает все ранее выданные JWT."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Пароль изменён"),
            @ApiResponse(responseCode = "400", description = "Токен недействителен или просрочен, либо пароль не проходит валидацию",
                    content = @Content(mediaType = "application/json",
                            schema = @Schema(implementation = ApiError.class))),
            @ApiResponse(responseCode = "429", description = "Слишком много запросов",
                    content = @Content(mediaType = "application/json",
                            schema = @Schema(implementation = ApiError.class)))
    })
    @SecurityRequirements
    @PostMapping("/reset-password")
    public ResponseEntity<Void> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        passwordResetService.resetPassword(request.token(), request.newPassword());
        return ResponseEntity.noContent().build();
    }
}