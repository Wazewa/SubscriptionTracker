package ru.ivt.subscriptiontracker.app.subscription.repository;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;
import ru.ivt.subscriptiontracker.app.user.entity.User;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

@Repository
public interface SubscriptionRepository extends JpaRepository<SubscriptionEntity, Long> {
    @Modifying
    @Query("""
            update SubscriptionEntity s set s.name = :name
            where s.template.id = :templateId and s.customName = false
            """)
    void renameInherited(Long templateId, String name);

    @EntityGraph(attributePaths = "template")
    List<SubscriptionEntity> findAllByUser(User user);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<SubscriptionEntity> findByIdAndUser(Long id, User user);

    @EntityGraph(attributePaths = {"user"})
    @Query("""
            select s from SubscriptionEntity s
            where (s.status = 'ACTIVE' and s.nextPaymentDate <= :until) or s.status = 'UNPAID'
            """)
    List<SubscriptionEntity> findPaymentAlertCandidates(LocalDate until);

}
