package ru.ivt.subscriptiontracker.app.dashboard.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import ru.ivt.subscriptiontracker.app.dashboard.dto.DashboardCategoryResponse;
import ru.ivt.subscriptiontracker.app.dashboard.dto.DashboardSummaryResponse;
import ru.ivt.subscriptiontracker.app.dashboard.dto.DashboardUpcomingResponse;
import ru.ivt.subscriptiontracker.app.dashboard.mapper.DashboardMapper;
import ru.ivt.subscriptiontracker.app.dashboard.repository.DashboardRepository;
import ru.ivt.subscriptiontracker.app.security.CurrentUserService;
import ru.ivt.subscriptiontracker.app.subscription.entity.Currency;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionStatus;
import ru.ivt.subscriptiontracker.app.subscription.schedule.SubscriptionBillingCalculator;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;

@Slf4j
@Service
@RequiredArgsConstructor
public class DashboardService {

    private final DashboardRepository dashboardRepository;
    private final CurrentUserService currentUserService;
    private final DashboardMapper dashboardMapper;

    @Transactional(readOnly = true)
    public DashboardSummaryResponse getSummary(YearMonth requestedMonth) {
        YearMonth month = resolveMonth(requestedMonth);
        List<SubscriptionEntity> subscriptions = getActiveSubscriptions();

        BigDecimal monthlyTotal = BigDecimal.ZERO;
        BigDecimal actualTotal = BigDecimal.ZERO;

        for (SubscriptionEntity subscription : subscriptions) {
            monthlyTotal = monthlyTotal.add(
                    SubscriptionBillingCalculator.monthlyEquivalent(subscription)
            );

            int chargesCount = SubscriptionBillingCalculator.countChargesInMonth(
                    subscription,
                    month
            );
            actualTotal = actualTotal.add(subscription.getAmount()
                    .multiply(BigDecimal.valueOf(chargesCount)));
        }

        List<DashboardSummaryResponse.CurrencySummary> currencies = subscriptions.isEmpty()
                ? List.of()
                : List.of(new DashboardSummaryResponse.CurrencySummary(
                        Currency.RUB,
                        monthlyTotal.setScale(0, RoundingMode.HALF_UP),
                        actualTotal.setScale(2, RoundingMode.HALF_UP)
                ));

        log.info("Dashboard summary requested for user={}, month={}",
                currentUserService.getEmail(), month);

        return new DashboardSummaryResponse(month, currencies);
    }

    @Transactional(readOnly = true)
    public DashboardCategoryResponse getCategoryExpenses(
            YearMonth requestedMonth,
            BigDecimal threshold
    ) {
        YearMonth month = resolveMonth(requestedMonth);
        BigDecimal effectiveThreshold = threshold == null
                ? BigDecimal.valueOf(5)
                : threshold;

        if (effectiveThreshold.compareTo(BigDecimal.ZERO) < 0
                || effectiveThreshold.compareTo(BigDecimal.valueOf(100)) > 0) {
            throw new IllegalArgumentException(
                    "Category threshold must be between 0 and 100"
            );
        }

        List<SubscriptionEntity> subscriptions = getActiveSubscriptions();
        List<DashboardCategoryResponse.CurrencyCategoryBreakdown> result =
                CategoryExpenseCalculator.calculate(
                        subscriptions,
                        month,
                        effectiveThreshold
                );

        log.info("Dashboard category expenses requested for user={}, month={}",
                currentUserService.getEmail(), month);

        return new DashboardCategoryResponse(month, result);
    }

    @Transactional(readOnly = true)
    public DashboardUpcomingResponse getUpcomingPayments(Integer limit) {
        if (limit != null && limit < 1) {
            throw new IllegalArgumentException("Limit must be greater than zero");
        }

        LocalDate today = LocalDate.now();

        List<SubscriptionEntity> upcoming = getActiveSubscriptions().stream()
                .filter(subscription ->
                        !subscription.getNextPaymentDate().isBefore(today))
                .sorted(Comparator.comparing(
                        SubscriptionEntity::getNextPaymentDate
                ))
                .toList();

        List<DashboardUpcomingResponse.UpcomingPayment> payments =
                (limit == null ? upcoming : upcoming.stream().limit(limit).toList())
                        .stream()
                        .map(dashboardMapper::toUpcomingPayment)
                        .toList();

        BigDecimal total = upcoming.stream()
                .map(SubscriptionEntity::getAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        List<DashboardUpcomingResponse.CurrencyTotal> currencyTotals = upcoming.isEmpty()
                ? List.of()
                : List.of(new DashboardUpcomingResponse.CurrencyTotal(
                        Currency.RUB,
                        total.setScale(2, RoundingMode.HALF_UP)
                ));

        log.info("Upcoming payments requested for user={}, count={}",
                currentUserService.getEmail(), upcoming.size());

        return new DashboardUpcomingResponse(
                payments,
                upcoming.size(),
                currencyTotals
        );
    }

    private List<SubscriptionEntity> getActiveSubscriptions() {
        return dashboardRepository
                .findAllByUser_EmailAndStatusOrderByNextPaymentDateAsc(
                        currentUserService.getEmail(),
                        SubscriptionStatus.ACTIVE.name()
                );
    }

    private YearMonth resolveMonth(YearMonth month) {
        return month == null ? YearMonth.now() : month;
    }
}
