package ru.ivt.subscriptiontracker.app.subscription.entity;

import com.fasterxml.jackson.annotation.JsonCreator;

public enum Currency {
    RUB;

    @JsonCreator
    public static Currency fromJson(String value) {
        return Currency.valueOf(value);
    }
}
