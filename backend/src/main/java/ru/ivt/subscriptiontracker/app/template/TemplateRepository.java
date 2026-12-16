package ru.ivt.subscriptiontracker.app.template;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;

interface TemplateRepository extends JpaRepository<Template, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Template> findLockedById(Long id);

    @Lock(LockModeType.PESSIMISTIC_READ)
    Optional<Template> findByIdAndStatus(Long id, Template.Status status);

    // Байты не нужны при загрузке каталога и списка личных подписок.
    @Query(value = "select icon from templates where id = :id", nativeQuery = true)
    byte[] readIcon(Long id);

    @Modifying(clearAutomatically = true)
    @Query(value = "update templates set icon = :data, icon_type = :type, updated_at = now() where id = :id",
            nativeQuery = true)
    void replaceIcon(Long id, byte[] data, String type);

    boolean existsByNameIgnoreCaseAndIdNot(String name, Long id);
}
