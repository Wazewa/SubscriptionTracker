package ru.ivt.subscriptiontracker.app.user.mapper;

import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import ru.ivt.subscriptiontracker.app.user.dto.UserResponse;
import ru.ivt.subscriptiontracker.app.user.entity.User;

@Mapper(componentModel = "spring")
public interface UserMapper {
    @Mapping(target = "baseCurrency", constant = "RUB")
    UserResponse toResponse(User user);
}