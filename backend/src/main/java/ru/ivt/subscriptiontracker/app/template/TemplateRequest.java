package ru.ivt.subscriptiontracker.app.template;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.*;
import ru.ivt.subscriptiontracker.app.subscription.entity.Currency;

import java.math.BigDecimal;

public record TemplateRequest(
        @NotBlank @Size(max = 100) String name,
        String description,
        @Positive Long categoryId,
        @Schema(description = "Для DAILY передайте в подписку period=CUSTOM и periodDays=1")
        Template.Period period,
        @PositiveOrZero @Digits(integer = 10, fraction = 2) BigDecimal amount,
        @Schema(description = "При наличии стоимости обязательна валюта RUB")
        Currency currency
) {}
