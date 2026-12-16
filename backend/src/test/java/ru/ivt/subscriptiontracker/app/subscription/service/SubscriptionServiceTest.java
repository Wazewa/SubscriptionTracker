package ru.ivt.subscriptiontracker.app.subscription.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import ru.ivt.subscriptiontracker.app.notification.service.PaymentNotificationService;
import ru.ivt.subscriptiontracker.app.security.CurrentUserService;
import ru.ivt.subscriptiontracker.app.subscription.dto.SubscriptionRequest;
import ru.ivt.subscriptiontracker.app.subscription.dto.SubscriptionResponse;
import ru.ivt.subscriptiontracker.app.subscription.entity.Currency;
import ru.ivt.subscriptiontracker.app.subscription.entity.PeriodType;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionStatus;
import ru.ivt.subscriptiontracker.app.subscription.exception.SubscriptionNotFoundException;
import ru.ivt.subscriptiontracker.app.subscription.mapper.SubscriptionMapper;
import ru.ivt.subscriptiontracker.app.subscription.repository.SubscriptionRepository;
import ru.ivt.subscriptiontracker.app.user.entity.User;
import ru.ivt.subscriptiontracker.app.user.service.UserService;
import ru.ivt.subscriptiontracker.app.category.entity.CategoryEntity;
import ru.ivt.subscriptiontracker.app.category.repository.CategoryRepository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("SubscriptionService unit tests")
class SubscriptionServiceTest {

    private static final LocalDate FIXED_DATE = LocalDate.of(2030, 1, 1);
    private static final OffsetDateTime FIXED_TS =
            OffsetDateTime.parse("2030-01-01T00:00:00Z");

    @Mock private SubscriptionRepository subscriptionRepository;
    @Mock private UserService userService;
    @Mock private CurrentUserService currentUserService;
    @Mock private SubscriptionMapper subscriptionMapper;
    @Mock private CategoryRepository categoryRepository;
    @Mock private PaymentNotificationService paymentNotificationService;

    @InjectMocks private SubscriptionService subscriptionService;

    private User currentUser;
    private User otherUser;
    private SubscriptionEntity ownSubscription;
    private SubscriptionEntity otherSubscription;
    private SubscriptionRequest validRequest;
    private CategoryEntity category;

    @BeforeEach
    void setUp() {
        currentUser = new User();
        currentUser.setUserId(1L);
        currentUser.setEmail("me@example.com");

        otherUser = new User();
        otherUser.setUserId(2L);
        otherUser.setEmail("other@example.com");

        ownSubscription = new SubscriptionEntity();
        ownSubscription.setId(10L);
        ownSubscription.setUser(currentUser);

        otherSubscription = new SubscriptionEntity();
        otherSubscription.setId(20L);
        otherSubscription.setUser(otherUser);

        category = new CategoryEntity();
        category.setId(1L);
        category.setName("Развлечения");

        ownSubscription.setCategory(category);
        otherSubscription.setCategory(category);

        validRequest = new SubscriptionRequest(
                "Netflix",
                new BigDecimal("15.00"),
                Currency.RUB,
                FIXED_DATE,
                PeriodType.MONTHLY,
                null,
                1L
        );
    }

    private SubscriptionResponse response(Long id) {
        return new SubscriptionResponse(
                id, "Netflix", new BigDecimal("15.00"), Currency.RUB,
                FIXED_DATE, "MONTHLY", null,
                SubscriptionStatus.ACTIVE, FIXED_TS, FIXED_TS, 1L
        );
    }

    @Nested
    @DisplayName("updateStatus")
    class UpdateStatus {
        @BeforeEach
        void authenticate() {
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionRepository.findByIdAndUser(10L, currentUser))
                    .thenReturn(Optional.of(ownSubscription));
            ownSubscription.setPeriod(PeriodType.WEEKLY);
        }

        @Test
        void reactivatesUnpaidSubscriptionOnce() {
            LocalDate today = LocalDate.now();
            ownSubscription.setStatus("UNPAID");
            ownSubscription.setNextPaymentDate(today.minusDays(2));

            subscriptionService.updateStatus(10L, SubscriptionStatus.ACTIVE);
            subscriptionService.updateStatus(10L, SubscriptionStatus.ACTIVE);

            assertThat(ownSubscription.getStatus()).isEqualTo("ACTIVE");
            assertThat(ownSubscription.getNextPaymentDate()).isEqualTo(today.plusWeeks(1));
            verify(paymentNotificationService).archivePaymentAlerts(currentUser, ownSubscription);
        }

        @Test
        void resumesPausedSubscriptionOnItsOriginalSchedule() {
            LocalDate today = LocalDate.now();
            ownSubscription.setStatus("ACTIVE");
            ownSubscription.setNextPaymentDate(today.minusDays(8));

            subscriptionService.updateStatus(10L, SubscriptionStatus.PAUSED);
            assertThat(ownSubscription.getStatus()).isEqualTo("PAUSED");
            assertThat(ownSubscription.getNextPaymentDate()).isEqualTo(today.minusDays(8));
            verify(paymentNotificationService).pausePaymentAlerts(currentUser, ownSubscription);

            subscriptionService.updateStatus(10L, SubscriptionStatus.ACTIVE);
            assertThat(ownSubscription.getStatus()).isEqualTo("ACTIVE");
            assertThat(ownSubscription.getNextPaymentDate()).isEqualTo(today.plusDays(6));
            verify(paymentNotificationService).resumePaymentReminders(currentUser, ownSubscription);
        }
    }

    @Nested
    @DisplayName("confirmPayment")
    class ConfirmPayment {

        @BeforeEach
        void authenticate() {
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
        }

        @ParameterizedTest
        @EnumSource(PeriodType.class)
        void activatesUnpaidSubscriptionAndAdvancesOnePeriod(PeriodType period) {
            ownSubscription.setStatus("UNPAID");
            ownSubscription.setNextPaymentDate(LocalDate.now().minusYears(1));
            ownSubscription.setPeriod(period);
            ownSubscription.setPeriodDays(period == PeriodType.CUSTOM ? 90 : null);
            when(subscriptionRepository.findByIdAndUser(10L, currentUser))
                    .thenReturn(Optional.of(ownSubscription));
            when(subscriptionRepository.saveAndFlush(ownSubscription)).thenReturn(ownSubscription);
            when(subscriptionMapper.toResponse(ownSubscription)).thenReturn(response(10L));

            LocalDate today = LocalDate.now();
            assertThat(subscriptionService.confirmPayment(10L).id()).isEqualTo(10L);

            LocalDate expected = switch (period) {
                case WEEKLY -> today.plusWeeks(1);
                case MONTHLY -> today.plusMonths(1);
                case QUARTERLY -> today.plusMonths(3);
                case SEMI_ANNUALLY -> today.plusMonths(6);
                case YEARLY -> today.plusYears(1);
                case CUSTOM -> today.plusDays(90);
            };
            assertThat(ownSubscription.getStatus()).isEqualTo("ACTIVE");
            assertThat(ownSubscription.getNextPaymentDate()).isEqualTo(expected);
        }

        @Test
        void confirmsDueActiveSubscriptionOnlyOnce() {
            ownSubscription.setStatus("ACTIVE");
            ownSubscription.setNextPaymentDate(LocalDate.now());
            ownSubscription.setPeriod(PeriodType.WEEKLY);
            when(subscriptionRepository.findByIdAndUser(10L, currentUser))
                    .thenReturn(Optional.of(ownSubscription));
            when(subscriptionRepository.saveAndFlush(ownSubscription)).thenReturn(ownSubscription);

            subscriptionService.confirmPayment(10L);
            LocalDate nextPaymentDate = ownSubscription.getNextPaymentDate();
            assertThatThrownBy(() -> subscriptionService.confirmPayment(10L))
                    .isInstanceOf(IllegalArgumentException.class);

            assertThat(ownSubscription.getNextPaymentDate()).isEqualTo(nextPaymentDate);
            verify(subscriptionRepository).saveAndFlush(ownSubscription);
        }

        @Test
        @DisplayName("early payment keeps the schedule: next date is counted from the planned date")
        void earlyPaymentCountsFromPlannedDate() {
            LocalDate planned = LocalDate.now().plusDays(2);
            ownSubscription.setStatus("ACTIVE");
            ownSubscription.setNextPaymentDate(planned);
            ownSubscription.setPeriod(PeriodType.MONTHLY);
            when(subscriptionRepository.findByIdAndUser(10L, currentUser))
                    .thenReturn(Optional.of(ownSubscription));
            when(paymentNotificationService.hasUpcomingReminder(ownSubscription)).thenReturn(true);
            when(subscriptionRepository.saveAndFlush(ownSubscription)).thenReturn(ownSubscription);

            subscriptionService.confirmPayment(10L);

            assertThat(ownSubscription.getStatus()).isEqualTo("ACTIVE");
            assertThat(ownSubscription.getNextPaymentDate()).isEqualTo(planned.plusMonths(1));
        }

        @Test
        void rejectsSubscriptionOwnedByAnotherUser() {
            when(subscriptionRepository.findByIdAndUser(20L, currentUser)).thenReturn(Optional.empty());

            assertThatThrownBy(() -> subscriptionService.confirmPayment(20L))
                    .isInstanceOf(SubscriptionNotFoundException.class);
            verify(subscriptionRepository, never()).saveAndFlush(any());
        }

        @Test
        @DisplayName("rejects custom period above the allowed limit without saving")
        void rejectsCustomPeriodAboveLimit() {
            ownSubscription.setStatus("UNPAID");
            ownSubscription.setNextPaymentDate(LocalDate.now().minusDays(1));
            ownSubscription.setPeriod(PeriodType.CUSTOM);
            ownSubscription.setPeriodDays(Integer.MAX_VALUE);
            when(subscriptionRepository.findByIdAndUser(10L, currentUser))
                    .thenReturn(Optional.of(ownSubscription));

            assertThatThrownBy(() -> subscriptionService.confirmPayment(10L))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("between 1 and 3650");

            assertThat(ownSubscription.getNextPaymentDate())
                    .isEqualTo(LocalDate.now().minusDays(1));
            assertThat(ownSubscription.getStatus()).isEqualTo("UNPAID");
            verify(subscriptionRepository, never()).saveAndFlush(any());
            verify(paymentNotificationService, never()).recordPaymentSuccess(any(), any());
        }
    }

    @Nested
    @DisplayName("createSubscription")
    class CreateSubscription {

        @Test
        @DisplayName("creates subscription for current user and returns response")
        void createsSubscription() {
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionMapper.toEntity(validRequest)).thenReturn(ownSubscription);
            when(subscriptionRepository.save(ownSubscription)).thenReturn(ownSubscription);
            when(subscriptionMapper.toResponse(ownSubscription)).thenReturn(response(10L));
            when(categoryRepository.findById(1L)).thenReturn(Optional.of(category));

            SubscriptionResponse result =
                    subscriptionService.createSubscription(validRequest);

            assertThat(result.id()).isEqualTo(10L);
            assertThat(ownSubscription.getCategory()).isEqualTo(category);
            verify(subscriptionMapper).toEntity(validRequest);
            verify(subscriptionRepository).save(ownSubscription);
        }

        @Test
        @DisplayName("sets current user as owner of new subscription")
        void assignsCurrentUserAsOwner() {
            SubscriptionEntity fresh = new SubscriptionEntity();
            fresh.setId(10L);

            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionMapper.toEntity(validRequest)).thenReturn(fresh);
            when(subscriptionRepository.save(fresh)).thenReturn(fresh);
            when(subscriptionMapper.toResponse(fresh)).thenReturn(response(10L));
            when(categoryRepository.findById(1L)).thenReturn(Optional.of(category));

            subscriptionService.createSubscription(validRequest);

            assertThat(fresh.getUser()).isEqualTo(currentUser);
            assertThat(fresh.getUser().getUserId()).isEqualTo(1L);
            assertThat(fresh.getCategory()).isEqualTo(category);

            ArgumentCaptor<SubscriptionEntity> captor =
                    ArgumentCaptor.forClass(SubscriptionEntity.class);
            verify(subscriptionRepository).save(captor.capture());
            assertThat(captor.getValue().getUser()).isEqualTo(currentUser);
        }

        @Test
        @DisplayName("throws when current user not found")
        void throwsWhenCurrentUserNotFound() {
            when(currentUserService.getEmail()).thenReturn("ghost@example.com");
            when(userService.findByEmail("ghost@example.com"))
                    .thenThrow(new RuntimeException("User not found"));

            assertThatThrownBy(() ->
                    subscriptionService.createSubscription(validRequest))
                    .isInstanceOf(RuntimeException.class);

            verify(subscriptionRepository, never()).save(any(SubscriptionEntity.class));
            verify(subscriptionMapper, never()).toEntity(any(SubscriptionRequest.class));
        }

        @Test
        @DisplayName("rejects payment date in the past without saving")
        void rejectsPastPaymentDate() {
            SubscriptionRequest past = new SubscriptionRequest(
                    "Netflix",
                    new BigDecimal("15.00"),
                    Currency.RUB,
                    LocalDate.now().minusDays(1),
                    PeriodType.MONTHLY,
                    null,
                    1L
            );

            assertThatThrownBy(() -> subscriptionService.createSubscription(past))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("Next payment date");

            verify(subscriptionRepository, never()).save(any(SubscriptionEntity.class));
        }
    }

    @Nested
    @DisplayName("findMySubscriptions")
    class FindMySubscriptions {

        @Test
        @DisplayName("returns only subscriptions of current user")
        void returnsOnlyOwnSubscriptions() {
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionRepository.findAllByUser(currentUser))
                    .thenReturn(List.of(ownSubscription));

            SubscriptionResponse resp = response(10L);
            when(subscriptionMapper.toResponse(ownSubscription)).thenReturn(resp);

            List<SubscriptionResponse> result =
                    subscriptionService.findMySubscriptions();

            assertThat(result).containsExactly(resp);
            verify(subscriptionRepository).findAllByUser(currentUser);
            verify(subscriptionMapper).toResponse(ownSubscription);
        }

        @Test
        @DisplayName("returns empty list when user has no subscriptions")
        void returnsEmptyList() {
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionRepository.findAllByUser(currentUser)).thenReturn(List.of());

            List<SubscriptionResponse> result =
                    subscriptionService.findMySubscriptions();

            assertThat(result).isEmpty();
            verify(subscriptionMapper, never()).toResponse(any());
        }
    }

    @Nested
    @DisplayName("updateMySubscriptions")
    class UpdateMySubscriptions {

        @Test
        @DisplayName("updates own subscription successfully")
        void updatesOwnSubscription() {
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionRepository.findById(10L))
                    .thenReturn(Optional.of(ownSubscription));
            when(subscriptionRepository.save(ownSubscription))
                    .thenReturn(ownSubscription);
            when(categoryRepository.findById(1L))
                    .thenReturn(Optional.of(category));

            SubscriptionResponse resp = response(10L);
            when(subscriptionMapper.toResponse(ownSubscription)).thenReturn(resp);

            SubscriptionResponse result =
                    subscriptionService.updateMySubscriptions(10L, validRequest);

            assertThat(result).isEqualTo(resp);
            assertThat(ownSubscription.getCategory()).isEqualTo(category);
            verify(subscriptionMapper).updateEntity(validRequest, ownSubscription);
            verify(subscriptionRepository).save(ownSubscription);
            verify(paymentNotificationService).refreshPaymentAlerts(eq(currentUser), eq(ownSubscription), any());
        }

        @Test
        @DisplayName("throws SubscriptionNotFoundException when subscription does not exist")
        void throwsWhenNotFound() {
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionRepository.findById(99L)).thenReturn(Optional.empty());

            assertThatThrownBy(() ->
                    subscriptionService.updateMySubscriptions(99L, validRequest))
                    .isInstanceOf(SubscriptionNotFoundException.class);

            verify(subscriptionMapper, never()).updateEntity(any(), any());
            verify(subscriptionRepository, never()).save(any());
        }

        @Test
        @DisplayName("throws SubscriptionNotFoundException when subscription belongs to another user")
        void throwsWhenNotOwn() {
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionRepository.findById(20L))
                    .thenReturn(Optional.of(otherSubscription));

            assertThatThrownBy(() ->
                    subscriptionService.updateMySubscriptions(20L, validRequest))
                    .isInstanceOf(SubscriptionNotFoundException.class);

            verify(subscriptionMapper, never()).updateEntity(any(), any());
            verify(subscriptionRepository, never()).save(any());
        }

        @Test
        @DisplayName("allows editing an overdue subscription when its payment date is unchanged")
        void allowsUnchangedPastPaymentDate() {
            LocalDate overdue = LocalDate.now().minusDays(3);
            ownSubscription.setNextPaymentDate(overdue);
            SubscriptionRequest request = new SubscriptionRequest(
                    "Новое имя",
                    new BigDecimal("15.00"),
                    Currency.RUB,
                    overdue,
                    PeriodType.MONTHLY,
                    null,
                    1L
            );
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionRepository.findById(10L)).thenReturn(Optional.of(ownSubscription));
            when(subscriptionRepository.save(ownSubscription)).thenReturn(ownSubscription);
            when(categoryRepository.findById(1L)).thenReturn(Optional.of(category));
            when(subscriptionMapper.toResponse(ownSubscription)).thenReturn(response(10L));

            subscriptionService.updateMySubscriptions(10L, request);

            verify(subscriptionMapper).updateEntity(request, ownSubscription);
            verify(subscriptionRepository).save(ownSubscription);
        }

        @Test
        @DisplayName("rejects changing the payment date to another date in the past")
        void rejectsChangedPastPaymentDate() {
            ownSubscription.setNextPaymentDate(LocalDate.now().minusDays(3));
            SubscriptionRequest request = new SubscriptionRequest(
                    "Netflix",
                    new BigDecimal("15.00"),
                    Currency.RUB,
                    LocalDate.now().minusDays(2),
                    PeriodType.MONTHLY,
                    null,
                    1L
            );
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionRepository.findById(10L)).thenReturn(Optional.of(ownSubscription));

            assertThatThrownBy(() -> subscriptionService.updateMySubscriptions(10L, request))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("Next payment date");

            verify(subscriptionMapper, never()).updateEntity(any(), any());
            verify(subscriptionRepository, never()).save(any());
        }
    }

    @Nested
    @DisplayName("deleteMySubscriptions")
    class DeleteMySubscriptions {

        @Test
        @DisplayName("deletes own subscription successfully")
        void deletesOwnSubscription() {
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionRepository.findById(10L))
                    .thenReturn(Optional.of(ownSubscription));

            subscriptionService.deleteMySubscriptions(10L);

            verify(subscriptionRepository).delete(ownSubscription);
        }

        @Test
        @DisplayName("throws SubscriptionNotFoundException when subscription does not exist")
        void throwsWhenNotFound() {
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionRepository.findById(99L)).thenReturn(Optional.empty());

            assertThatThrownBy(() -> subscriptionService.deleteMySubscriptions(99L))
                    .isInstanceOf(SubscriptionNotFoundException.class);

            verify(subscriptionRepository, never()).delete(any(SubscriptionEntity.class));
        }

        @Test
        @DisplayName("throws SubscriptionNotFoundException when subscription belongs to another user")
        void throwsWhenNotOwn() {
            when(currentUserService.getEmail()).thenReturn("me@example.com");
            when(userService.findByEmail("me@example.com")).thenReturn(currentUser);
            when(subscriptionRepository.findById(20L))
                    .thenReturn(Optional.of(otherSubscription));

            assertThatThrownBy(() -> subscriptionService.deleteMySubscriptions(20L))
                    .isInstanceOf(SubscriptionNotFoundException.class);

            verify(subscriptionRepository, never()).delete(any(SubscriptionEntity.class));
        }
    }
}
