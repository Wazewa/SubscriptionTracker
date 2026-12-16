package ru.ivt.subscriptiontracker.app.subscription.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.*;
import ru.ivt.subscriptiontracker.app.subscription.SubscriptionLimits;
import ru.ivt.subscriptiontracker.app.subscription.entity.Currency;
import ru.ivt.subscriptiontracker.app.subscription.entity.PeriodType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Objects;

@Schema(description = "Запрос на создание или обновление подписки")
public record SubscriptionRequest(

        @Schema(description = "Название подписки", example = "Netflix", maxLength = 100, requiredMode = Schema.RequiredMode.REQUIRED)
        @NotBlank(message = "Name is required")
        @Size(max = 100, message = "Name must be at most 100 characters")
        String name,

        @Schema(description = "Стоимость подписки в рублях (должна быть больше 0)", example = "15.99", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Amount is required")
        @Positive(message = "Amount must be positive")
        BigDecimal amount,

        @Schema(description = "Валюта подписки (только RUB)", example = "RUB", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Currency is required")
        Currency currency,

        @Schema(description = "Дата следующего платежа (при создании: сегодня или в будущем; при изменении подписки проверяется, только если дата изменена)", example = "2026-11-01", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Next payment date is required")
        LocalDate nextPaymentDate,

        @Schema(description = "Периодичность", example = "CUSTOM", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Period is required")
        PeriodType period,

        @Schema(description = "Количество дней (обязательно только для period=CUSTOM, иначе null)",
                example = "30", minimum = "1", maximum = "3650", nullable = true)
        @Min(value = SubscriptionLimits.MIN_PERIOD_DAYS, message = SubscriptionLimits.PERIOD_DAYS_MESSAGE)
        @Max(value = SubscriptionLimits.MAX_PERIOD_DAYS, message = SubscriptionLimits.PERIOD_DAYS_MESSAGE)
        Integer periodDays,

        @Schema(description = "ID категории подписки", example = "1", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Category ID is required")
        @Min(value = 1, message = "Category ID must be at least 1")
        Long categoryId,
        @Schema(description = "ID опубликованного шаблона при создании. Передайте заполненную форму с учётом личных изменений.")
        @Positive Long templateId
) {
    public SubscriptionRequest(String name, BigDecimal amount, Currency currency, LocalDate nextPaymentDate,
                                   PeriodType period, Integer periodDays, Long categoryId) {
        this(name, amount, currency, nextPaymentDate, period, periodDays, categoryId, null);
    }

        @Schema(hidden = true)
        @JsonIgnore
        @AssertTrue(message = "Period days is required for CUSTOM period and must be null otherwise")
        public boolean isPeriodDaysValid() {
                if (period == PeriodType.CUSTOM) {
                        return periodDays != null;
                }
                return periodDays == null;
        }
}
