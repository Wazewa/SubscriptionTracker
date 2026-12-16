package ru.ivt.subscriptiontracker.app.subscription.mapper;

import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.MappingTarget;
import ru.ivt.subscriptiontracker.app.subscription.dto.SubscriptionRequest;
import ru.ivt.subscriptiontracker.app.subscription.dto.SubscriptionResponse;
import ru.ivt.subscriptiontracker.app.subscription.entity.SubscriptionEntity;

@Mapper(componentModel = "spring")
public interface SubscriptionMapper {

    @Mapping(target = "templateId", source = "template.id")
    @Mapping(target = "serviceDescription", source = "template.description")
    @Mapping(target = "iconUrl", source = "template.iconUrl")
    @Mapping(target = "categoryId", source = "category.id")
    SubscriptionResponse toResponse(SubscriptionEntity subscriptionEntity);

    @Mapping(target = "template", ignore = true)
    @Mapping(target = "customName", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    @Mapping(target = "user", ignore = true)
    @Mapping(target = "category", ignore = true)
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "status", ignore = true)
    SubscriptionEntity toEntity(SubscriptionRequest subscriptionRequest);

    @Mapping(target = "template", ignore = true)
    @Mapping(target = "customName", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    @Mapping(target = "user", ignore = true)
    @Mapping(target = "category", ignore = true)
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "status", ignore = true)
    void updateEntity(
            SubscriptionRequest subscriptionRequest,
            @MappingTarget SubscriptionEntity subscriptionEntity
    );
}
