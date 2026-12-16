package ru.ivt.subscriptiontracker.app.notification.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import ru.ivt.subscriptiontracker.app.notification.entity.NotificationEntity;
import ru.ivt.subscriptiontracker.app.notification.entity.NotificationType;

import java.util.Collection;
import java.util.List;

public interface NotificationRepository extends JpaRepository<NotificationEntity, Long> {

    List<NotificationEntity> findAllByUserIdAndArchivedFalseOrderByCreatedAtDesc(Long userId);

    @Modifying
    @Query("update NotificationEntity n set n.read = :read where n.id = :id and n.userId = :userId and n.archived = false")
    int updateReadStatus(Long id, Long userId, boolean read);


    @Modifying
    @Query("update NotificationEntity n set n.archived = true where n.id = :id and n.userId = :userId and n.archived = false")
    int archiveById(Long id, Long userId);

    @Modifying
    @Query("""
            update NotificationEntity n set n.archived = true
            where n.subscriptionId = :subscriptionId and n.userId = :userId
              and n.archived = false and n.type in :types
            """)
    void archivePaymentAlerts(Long subscriptionId, Long userId, Collection<NotificationType> types);

    @Modifying
    @Query("""
            update NotificationEntity n set n.archived = true, n.archivedOnPause = true
            where n.subscriptionId = :subscriptionId and n.userId = :userId
              and n.archived = false and n.type = :type
            """)
    void archiveRemindersOnPause(Long subscriptionId, Long userId, NotificationType type);

    @Modifying
    @Query("""
            update NotificationEntity n
            set n.archived = case when n.message like concat('%', :suffix) then false else true end,
                n.archivedOnPause = false
            where n.subscriptionId = :subscriptionId and n.userId = :userId and n.archivedOnPause = true
            """)
    void resumeReminders(Long subscriptionId, Long userId, String suffix);

    boolean existsBySubscriptionIdAndTypeAndMessageEndingWith(
            Long subscriptionId, NotificationType type, String suffix);

    boolean existsBySubscriptionIdAndTypeAndMessageEndingWithAndArchivedFalse(
            Long subscriptionId, NotificationType type, String suffix);

    @Query("""
            select n from NotificationEntity n
            where n.subscriptionId = :subscriptionId and n.userId = :userId
              and n.type in :types and (n.archived = false or n.archivedOnPause = true)
            """)
    List<NotificationEntity> findAlertsToRefresh(
            Long subscriptionId, Long userId, Collection<NotificationType> types);
}