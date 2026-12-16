package ru.ivt.subscriptiontracker.app.template;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.UpdateTimestamp;
import ru.ivt.subscriptiontracker.app.subscription.entity.Currency;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

@Entity
@Table(name = "templates")
@Getter
@Setter
public class Template {
    public enum Status { DRAFT, PUBLISHED, ARCHIVED }
    public enum Period { DAILY, WEEKLY, MONTHLY, QUARTERLY, SEMI_ANNUALLY, YEARLY }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String name;
    private String description;
    private Long categoryId;
    @Enumerated(EnumType.STRING)
    private Period period;
    private BigDecimal amount;
    @Enumerated(EnumType.STRING)
    private Currency currency;
    @Enumerated(EnumType.STRING)
    private Status status = Status.DRAFT;
    private String iconType;
    @UpdateTimestamp
    private OffsetDateTime updatedAt;

    public String getIconUrl() {
        return iconType == null ? null : "/api/templates/" + id + "/icon";
    }
}
