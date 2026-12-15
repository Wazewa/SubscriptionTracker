package ru.ivt.subscriptiontracker.app.subscription.dto;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import ru.ivt.subscriptiontracker.app.subscription.SubscriptionLimits;
import ru.ivt.subscriptiontracker.app.subscription.entity.Currency;
import ru.ivt.subscriptiontracker.app.subscription.entity.PeriodType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class SubscriptionRequestTest {

    private static ValidatorFactory factory;
    private static Validator validator;

    @BeforeAll
    static void setUp() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @AfterAll
    static void tearDown() {
        factory.close();
    }

    private static SubscriptionRequest request(PeriodType period, Integer periodDays) {
        return new SubscriptionRequest(
                "Netflix",
                new BigDecimal("15.00"),
                Currency.RUB,
                LocalDate.now().plusDays(1),
                period,
                periodDays,
                1L
        );
    }

    @Test
    void monthlyRequestWithoutPeriodDaysIsValid() {
        assertThat(validator.validate(request(PeriodType.MONTHLY, null))).isEmpty();
    }

    @Test
    void customRequestWithMaximumPeriodDaysIsValid() {
        assertThat(validator.validate(
                request(PeriodType.CUSTOM, SubscriptionLimits.MAX_PERIOD_DAYS))).isEmpty();
    }

    @Test
    void customRequestBelowMinimumIsRejected() {
        Set<ConstraintViolation<SubscriptionRequest>> violations =
                validator.validate(request(PeriodType.CUSTOM, 0));

        assertThat(violations).hasSize(1);
        assertThat(violations.iterator().next().getPropertyPath().toString()).isEqualTo("periodDays");
        assertThat(violations.iterator().next().getMessage())
                .isEqualTo("Period days must be between 1 and 3650");
    }

    @Test
    void customRequestAboveMaximumIsRejected() {
        Set<ConstraintViolation<SubscriptionRequest>> violations =
                validator.validate(request(PeriodType.CUSTOM, SubscriptionLimits.MAX_PERIOD_DAYS + 1));

        assertThat(violations).hasSize(1);
        assertThat(violations.iterator().next().getPropertyPath().toString()).isEqualTo("periodDays");
        assertThat(violations.iterator().next().getMessage())
                .isEqualTo("Period days must be between 1 and 3650");
    }

    @Test
    void customRequestWithIntegerMaxValueIsRejected() {
        Set<ConstraintViolation<SubscriptionRequest>> violations =
                validator.validate(request(PeriodType.CUSTOM, Integer.MAX_VALUE));

        assertThat(violations).hasSize(1);
        assertThat(violations.iterator().next().getMessage())
                .isEqualTo("Period days must be between 1 and 3650");
    }

    @Test
    void customRequestWithoutPeriodDaysIsRejected() {
        Set<ConstraintViolation<SubscriptionRequest>> violations =
                validator.validate(request(PeriodType.CUSTOM, null));

        assertThat(violations).hasSize(1);
        assertThat(violations.iterator().next().getMessage())
                .isEqualTo("Period days is required for CUSTOM period and must be null otherwise");
    }

    @Test
    void quarterlyAndSemiAnnualRequestsWithoutPeriodDaysAreValid() {
        assertThat(validator.validate(request(PeriodType.QUARTERLY, null))).isEmpty();
        assertThat(validator.validate(request(PeriodType.SEMI_ANNUALLY, null))).isEmpty();
    }

    @Test
    void nonCustomRequestWithPeriodDaysIsRejected() {
        Set<ConstraintViolation<SubscriptionRequest>> violations =
                validator.validate(request(PeriodType.MONTHLY, 30));

        assertThat(violations).hasSize(1);
        assertThat(violations.iterator().next().getMessage())
                .isEqualTo("Period days is required for CUSTOM period and must be null otherwise");
    }
}
