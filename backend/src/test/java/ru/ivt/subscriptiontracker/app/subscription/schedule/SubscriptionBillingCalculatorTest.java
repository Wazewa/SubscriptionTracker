package ru.ivt.subscriptiontracker.app.subscription.schedule;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import ru.ivt.subscriptiontracker.app.subscription.entity.PeriodType;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@DisplayName("SubscriptionBillingCalculator tests")
class SubscriptionBillingCalculatorTest {

    @ParameterizedTest
    @CsvSource({
            "WEEKLY, 100.00, 433.33",
            "MONTHLY, 100.00, 100.00",
            "QUARTERLY, 900.00, 300.00",
            "SEMI_ANNUALLY, 1200.00, 200.00",
            "YEARLY, 1200.00, 100.00"
    })
    void calculatesMonthlyEquivalent(
            PeriodType period,
            BigDecimal amount,
            BigDecimal expected
    ) {
        SubscriptionEntity subscription = subscription(period, amount, null, null);

        assertThat(SubscriptionBillingCalculator.monthlyEquivalent(subscription))
                .isEqualByComparingTo(expected);
    }

    @Test
    void calculatesMonthlyEquivalentForCustomPeriod() {
        SubscriptionEntity subscription = subscription(
                PeriodType.CUSTOM,
                new BigDecimal("300.00"),
                90,
                null
        );

        assertThat(SubscriptionBillingCalculator.monthlyEquivalent(subscription))
                .isEqualByComparingTo("100.00");
    }

    @Test
    void returnsZeroForInvalidCustomPeriodInMonthlyEquivalent() {
        SubscriptionEntity subscription = subscription(
                PeriodType.CUSTOM,
                new BigDecimal("300.00"),
                null,
                null
        );

        assertThat(SubscriptionBillingCalculator.monthlyEquivalent(subscription))
                .isEqualByComparingTo(BigDecimal.ZERO);
    }

    @ParameterizedTest
    @CsvSource({
            "WEEKLY, 2030-02-07",
            "MONTHLY, 2030-02-28",
            "QUARTERLY, 2030-04-30",
            "SEMI_ANNUALLY, 2030-07-31",
            "YEARLY, 2031-01-31"
    })
    void advancesPaymentDate(PeriodType period, String expectedDate) {
        SubscriptionEntity subscription = subscription(
                period,
                new BigDecimal("100.00"),
                null,
                null
        );
        LocalDate anchor = LocalDate.of(2030, 1, 31);

        assertThat(SubscriptionBillingCalculator.paymentDate(subscription, anchor, 1))
                .isEqualTo(LocalDate.parse(expectedDate));
    }

    @Test
    void advancesCustomPaymentDate() {
        SubscriptionEntity subscription = subscription(
                PeriodType.CUSTOM,
                new BigDecimal("100.00"),
                30,
                null
        );

        assertThat(SubscriptionBillingCalculator.paymentDate(
                subscription,
                LocalDate.of(2030, 1, 31),
                1
        )).isEqualTo(LocalDate.of(2030, 3, 2));
    }

    @Test
    void rejectsCustomPeriodAboveLimitForPaymentDate() {
        SubscriptionEntity subscription = subscription(
                PeriodType.CUSTOM,
                new BigDecimal("100.00"),
                3651,
                null
        );

        assertThatThrownBy(() -> SubscriptionBillingCalculator.paymentDate(
                subscription,
                LocalDate.of(2030, 1, 31),
                1
        ))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("between 1 and 3650");
    }

    @Test
    void countsWeeklyChargesInMonth() {
        SubscriptionEntity subscription = subscription(
                PeriodType.WEEKLY,
                new BigDecimal("100.00"),
                null,
                LocalDate.of(2030, 1, 7)
        );

        assertThat(SubscriptionBillingCalculator.countChargesInMonth(
                subscription,
                YearMonth.of(2030, 1)
        )).isEqualTo(4);
        assertThat(SubscriptionBillingCalculator.countChargesInMonth(
                subscription,
                YearMonth.of(2029, 12)
        )).isZero();
    }

    @Test
    void resumesWeeklyScheduleOnTheNextPaymentDateNotBeforeToday() {
        LocalDate today = LocalDate.of(2030, 1, 9);
        SubscriptionEntity subscription = subscription(
                PeriodType.WEEKLY,
                new BigDecimal("100.00"),
                null,
                today.minusDays(8)
        );

        assertThat(SubscriptionBillingCalculator.resumePaymentDate(subscription, today))
                .isEqualTo(today.plusDays(6));
    }

    private SubscriptionEntity subscription(
            PeriodType period,
            BigDecimal amount,
            Integer periodDays,
            LocalDate nextPaymentDate
    ) {
        SubscriptionEntity subscription = new SubscriptionEntity();
        subscription.setId(1L);
        subscription.setAmount(amount);
        subscription.setPeriod(period);
        subscription.setPeriodDays(periodDays);
        subscription.setNextPaymentDate(nextPaymentDate);
        subscription.setCreatedAt(OffsetDateTime.parse("2029-01-01T00:00:00Z"));
        return subscription;
    }
}
