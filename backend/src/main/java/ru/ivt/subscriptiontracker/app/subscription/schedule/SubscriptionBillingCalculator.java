package ru.ivt.subscriptiontracker.app.subscription.schedule;

import lombok.extern.slf4j.Slf4j;
import ru.ivt.subscriptiontracker.app.subscription.SubscriptionLimits;
import ru.ivt.subscriptiontracker.app.subscription.entity.PeriodType;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;

/**
 * Единый расчёт платёжного расписания и производных сумм подписки.
 */
@Slf4j
public final class SubscriptionBillingCalculator {

    private static final BigDecimal DAYS_IN_MONTH = BigDecimal.valueOf(30);
    private static final BigDecimal WEEKS_IN_YEAR = BigDecimal.valueOf(52);
    private static final BigDecimal MONTHS_IN_YEAR = BigDecimal.valueOf(12);

    private SubscriptionBillingCalculator() {
    }

    public static BigDecimal monthlyEquivalent(SubscriptionEntity subscription) {
        BigDecimal amount = subscription.getAmount();

        return switch (subscription.getPeriod()) {
            case WEEKLY -> amount.multiply(WEEKS_IN_YEAR)
                    .divide(MONTHS_IN_YEAR, 2, RoundingMode.HALF_UP);

            case MONTHLY -> amount;

            case QUARTERLY -> amount.divide(
                    BigDecimal.valueOf(3),
                    2,
                    RoundingMode.HALF_UP
            );

            case SEMI_ANNUALLY -> amount.divide(
                    BigDecimal.valueOf(6),
                    2,
                    RoundingMode.HALF_UP
            );

            case YEARLY -> amount.divide(
                    MONTHS_IN_YEAR,
                    2,
                    RoundingMode.HALF_UP
            );

            case CUSTOM -> {
                Integer periodDays = subscription.getPeriodDays();

                if (periodDays == null || periodDays <= 0) {
                    log.warn("Invalid custom period for subscription id={}", subscription.getId());
                    yield BigDecimal.ZERO;
                }

                yield amount.multiply(DAYS_IN_MONTH)
                        .divide(
                                BigDecimal.valueOf(periodDays),
                                2,
                                RoundingMode.HALF_UP
                        );
            }
        };
    }

    public static int countChargesInMonth(
            SubscriptionEntity subscription,
            YearMonth month
    ) {
        LocalDate anchor = subscription.getNextPaymentDate();
        LocalDate start = month.atDay(1);
        LocalDate end = month.atEndOfMonth();

        OffsetDateTime createdAt = subscription.getCreatedAt();
        if (createdAt != null && createdAt.toLocalDate().isAfter(start)) {
            start = createdAt.toLocalDate();
        }

        if (start.isAfter(end)) {
            return 0;
        }

        if (end.isBefore(anchor)) {
            return 0;
        }

        if (start.isBefore(anchor)) {
            start = anchor;
        }

        if (subscription.getPeriod() == PeriodType.CUSTOM) {
            Integer periodDays = subscription.getPeriodDays();

            if (periodDays == null || periodDays <= 0) {
                log.warn("Invalid custom period for subscription id={}", subscription.getId());
                return 0;
            }
        }

        long daysBetween = ChronoUnit.DAYS.between(anchor, start);
        long monthsBetween = ChronoUnit.MONTHS.between(
                YearMonth.from(anchor),
                month
        );

        long index = switch (subscription.getPeriod()) {
            case WEEKLY -> Math.floorDiv(daysBetween, 7);

            case MONTHLY -> monthsBetween;

            case QUARTERLY -> Math.floorDiv(monthsBetween, 3);

            case SEMI_ANNUALLY -> Math.floorDiv(monthsBetween, 6);

            case YEARLY -> ChronoUnit.YEARS.between(anchor, start);

            case CUSTOM -> Math.floorDiv(
                    daysBetween,
                    subscription.getPeriodDays().longValue()
            );
        };

        LocalDate occurrence = occurrenceAt(subscription, anchor, index);

        while (occurrence.isBefore(start)) {
            index++;
            occurrence = occurrenceAt(subscription, anchor, index);
        }

        int count = 0;

        while (!occurrence.isAfter(end)) {
            count++;
            index++;
            occurrence = occurrenceAt(subscription, anchor, index);
        }

        return count;
    }

    /**
     * Возвращает платёжную дату, полученную прибавлением {@code periods} периодов к {@code anchor}.
     * Для CUSTOM проверяет допустимость {@code periodDays}.
     */
    public static LocalDate paymentDate(
            SubscriptionEntity subscription,
            LocalDate anchor,
            long periods
    ) {
        if (subscription.getPeriod() == PeriodType.CUSTOM) {
            requireCustomPeriodDays(subscription);
        }

        return occurrenceAt(subscription, anchor, periods);
    }

    /**
     * Возвращает первую платёжную дату не раньше {@code today} по расписанию подписки.
     * Если текущая дата уже не в прошлом, возвращает её без изменений.
     */
    public static LocalDate resumePaymentDate(
            SubscriptionEntity subscription,
            LocalDate today
    ) {
        LocalDate anchor = subscription.getNextPaymentDate();
        if (!anchor.isBefore(today)) {
            return anchor;
        }

        if (subscription.getPeriod() == PeriodType.CUSTOM) {
            requireCustomPeriodDays(subscription);
        }

        long periods = elapsedPeriods(subscription, anchor, today);
        LocalDate next = occurrenceAt(subscription, anchor, periods);

        return next.isBefore(today)
                ? occurrenceAt(subscription, anchor, periods + 1)
                : next;
    }

    private static LocalDate occurrenceAt(
            SubscriptionEntity subscription,
            LocalDate anchor,
            long index
    ) {
        return switch (subscription.getPeriod()) {
            case WEEKLY -> anchor.plusWeeks(index);

            case MONTHLY -> anchor.plusMonths(index);

            case QUARTERLY -> anchor.plusMonths(index * 3);

            case SEMI_ANNUALLY -> anchor.plusMonths(index * 6);

            case YEARLY -> anchor.plusYears(index);

            case CUSTOM -> anchor.plusDays(
                    index * subscription.getPeriodDays()
            );
        };
    }

    private static long elapsedPeriods(
            SubscriptionEntity subscription,
            LocalDate anchor,
            LocalDate date
    ) {
        return switch (subscription.getPeriod()) {
            case WEEKLY -> ChronoUnit.WEEKS.between(anchor, date);

            case MONTHLY -> ChronoUnit.MONTHS.between(anchor, date);

            case QUARTERLY -> ChronoUnit.MONTHS.between(anchor, date) / 3;

            case SEMI_ANNUALLY -> ChronoUnit.MONTHS.between(anchor, date) / 6;

            case YEARLY -> ChronoUnit.YEARS.between(anchor, date);

            case CUSTOM -> ChronoUnit.DAYS.between(anchor, date)
                    / subscription.getPeriodDays();
        };
    }

    private static int requireCustomPeriodDays(SubscriptionEntity subscription) {
        Integer periodDays = subscription.getPeriodDays();
        if (periodDays == null
                || periodDays < SubscriptionLimits.MIN_PERIOD_DAYS
                || periodDays > SubscriptionLimits.MAX_PERIOD_DAYS) {
            throw new IllegalArgumentException(
                    "Custom subscription requires a period between "
                            + SubscriptionLimits.MIN_PERIOD_DAYS
                            + " and "
                            + SubscriptionLimits.MAX_PERIOD_DAYS
                            + " days");
        }
        return periodDays;
    }
}
