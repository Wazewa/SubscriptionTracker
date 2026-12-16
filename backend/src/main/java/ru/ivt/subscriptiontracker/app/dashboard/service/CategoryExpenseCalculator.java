package ru.ivt.subscriptiontracker.app.dashboard.service;

import ru.ivt.subscriptiontracker.app.dashboard.dto.DashboardCategoryResponse;
import ru.ivt.subscriptiontracker.app.subscription.entity.Currency;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;
import ru.ivt.subscriptiontracker.app.subscription.schedule.SubscriptionBillingCalculator;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Группирует списания подписок по категориям и объединяет малые категории в «Другое».
 */
final class CategoryExpenseCalculator {

    private static final String OTHER_CATEGORY = "Другое";

    private CategoryExpenseCalculator() {
    }

    static List<DashboardCategoryResponse.CurrencyCategoryBreakdown> calculate(
            List<SubscriptionEntity> subscriptions,
            YearMonth month,
            BigDecimal threshold
    ) {
        Map<Long, CategoryAccumulator> categories = new LinkedHashMap<>();

        for (SubscriptionEntity subscription : subscriptions) {
            int chargesCount = SubscriptionBillingCalculator.countChargesInMonth(
                    subscription,
                    month
            );

            if (chargesCount == 0) {
                continue;
            }

            BigDecimal amount = subscription.getAmount()
                    .multiply(BigDecimal.valueOf(chargesCount));

            Long categoryId = subscription.getCategory().getId();
            String categoryName = subscription.getCategory().getName();

            CategoryAccumulator accumulator = categories.computeIfAbsent(
                    categoryId,
                    key -> new CategoryAccumulator(categoryId, categoryName)
            );

            accumulator.amount = accumulator.amount.add(amount);
        }

        return categories.isEmpty()
                ? List.of()
                : List.of(buildCategoryBreakdown(categories, threshold));
    }

    private static DashboardCategoryResponse.CurrencyCategoryBreakdown buildCategoryBreakdown(
            Map<Long, CategoryAccumulator> categories,
            BigDecimal threshold
    ) {
        BigDecimal total = categories.values().stream()
                .map(category -> category.amount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        CategoryAccumulator namedOther = categories.values().stream()
                .filter(category -> OTHER_CATEGORY.equals(category.name))
                .findFirst()
                .orElse(null);

        BigDecimal otherAmount = BigDecimal.ZERO;
        for (CategoryAccumulator category : categories.values()) {
            if (category == namedOther) {
                continue;
            }
            if (calculatePercentage(category.amount, total).compareTo(threshold) < 0) {
                otherAmount = otherAmount.add(category.amount);
            }
        }

        BigDecimal namedOtherAmount = null;
        if (namedOther != null) {
            if (calculatePercentage(namedOther.amount, total).compareTo(threshold) >= 0) {
                namedOtherAmount = namedOther.amount.add(otherAmount);
                otherAmount = BigDecimal.ZERO;
            } else {
                otherAmount = otherAmount.add(namedOther.amount);
            }
        }

        List<DashboardCategoryResponse.CategoryExpense> result = new ArrayList<>();
        for (CategoryAccumulator category : categories.values()) {
            if (category == namedOther) {
                if (namedOtherAmount != null) {
                    result.add(new DashboardCategoryResponse.CategoryExpense(
                            category.id,
                            category.name,
                            namedOtherAmount.setScale(2, RoundingMode.HALF_UP),
                            calculatePercentage(namedOtherAmount, total),
                            false
                    ));
                }
                continue;
            }

            BigDecimal percentage = calculatePercentage(category.amount, total);
            if (percentage.compareTo(threshold) >= 0) {
                result.add(new DashboardCategoryResponse.CategoryExpense(
                        category.id,
                        category.name,
                        category.amount.setScale(2, RoundingMode.HALF_UP),
                        percentage,
                        false
                ));
            }
        }

        if (otherAmount.compareTo(BigDecimal.ZERO) > 0) {
            result.add(new DashboardCategoryResponse.CategoryExpense(
                    null,
                    OTHER_CATEGORY,
                    otherAmount.setScale(2, RoundingMode.HALF_UP),
                    calculatePercentage(otherAmount, total),
                    true
            ));
        }

        return new DashboardCategoryResponse.CurrencyCategoryBreakdown(
                Currency.RUB,
                total.setScale(2, RoundingMode.HALF_UP),
                result
        );
    }

    private static BigDecimal calculatePercentage(BigDecimal amount, BigDecimal total) {
        if (total.compareTo(BigDecimal.ZERO) == 0) {
            return BigDecimal.ZERO;
        }

        return amount.multiply(BigDecimal.valueOf(100))
                .divide(total, 2, RoundingMode.HALF_UP);
    }

    private static class CategoryAccumulator {
        private final Long id;
        private final String name;
        private BigDecimal amount = BigDecimal.ZERO;

        private CategoryAccumulator(Long id, String name) {
            this.id = id;
            this.name = name;
        }
    }
}
