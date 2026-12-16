package ru.ivt.subscriptiontracker.app.template;

import ru.ivt.subscriptiontracker.app.subscription.entity.Currency;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

public record TemplateResponse(
        Long id, String name, String description, Long categoryId, Template.Period period,
        BigDecimal amount, Currency currency, Template.Status status, String iconUrl,
        OffsetDateTime updatedAt, boolean duplicateName
) {
    static TemplateResponse from(Template t, boolean duplicateName) {
        return new TemplateResponse(t.getId(), t.getName(), t.getDescription(), t.getCategoryId(),
                t.getPeriod(), t.getAmount(), t.getCurrency(), t.getStatus(), t.getIconUrl(),
                t.getUpdatedAt(), duplicateName);
    }
}
