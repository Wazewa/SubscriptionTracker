package ru.ivt.subscriptiontracker.app.subscription;

/**
 * Допустимые границы пользовательского периода подписки (period=CUSTOM).
 *
 * <p>Верхняя граница не даёт получить дату следующего платежа за пределами,
 * которые поддерживает PostgreSQL (date до 5874897 года), и защищает
 * расчёты дат от переполнения.</p>
 */
public final class SubscriptionLimits {

    public static final int MIN_PERIOD_DAYS = 1;
    public static final int MAX_PERIOD_DAYS = 3650;

    public static final String PERIOD_DAYS_MESSAGE =
            "Period days must be between " + MIN_PERIOD_DAYS + " and " + MAX_PERIOD_DAYS;

    private SubscriptionLimits() {
    }
}
