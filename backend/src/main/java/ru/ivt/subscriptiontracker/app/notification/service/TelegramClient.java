package ru.ivt.subscriptiontracker.app.notification.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import ru.ivt.subscriptiontracker.app.notification.exception.TelegramChatNotFoundException;
import ru.ivt.subscriptiontracker.app.notification.exception.TelegramNotConfiguredException;
import ru.ivt.subscriptiontracker.app.notification.exception.TelegramUnavailableException;

import java.util.Map;

@Slf4j
@Component
public class TelegramClient {

    private final RestClient restClient;
    private final String botToken;

    public TelegramClient(
            @Value("${telegram.api-url:https://api.telegram.org}") String apiUrl,
            @Value("${telegram.bot-token:}") String botToken
    ) {
        this.restClient = RestClient.builder().baseUrl(apiUrl).build();
        this.botToken = botToken;
    }

    public boolean isConfigured() {
        return botToken != null && !botToken.isBlank();
    }

    public void verifyChat(String chatId) {
        if (!isConfigured()) {
            throw new TelegramNotConfiguredException("Telegram is not configured");
        }
        if (chatId == null || chatId.isBlank()) {
            throw new TelegramChatNotFoundException("Telegram chat ID is required");
        }

        try {
            restClient.get()
                    .uri("/bot{token}/getChat?chat_id={chatId}", botToken, chatId)
                    .retrieve()
                    .toBodilessEntity();
        } catch (RestClientResponseException e) {
            log.warn("Telegram getChat rejected chatId={}. Status: {}", chatId, e.getStatusCode().value());
            if (e.getStatusCode().value() == 400) {
                throw new TelegramChatNotFoundException("Telegram chat not found");
            }
            throw new TelegramUnavailableException("Telegram is temporarily unavailable");
        } catch (Exception e) {
            log.error("Failed to verify Telegram chatId={}. Error type: {}", chatId, e.getClass().getSimpleName());
            throw new TelegramUnavailableException("Telegram is temporarily unavailable");
        }
    }

    public void sendOrThrow(String chatId, String text) {
        if (!isConfigured()) {
            throw new TelegramNotConfiguredException("Telegram is not configured");
        }
        if (chatId == null || chatId.isBlank()) {
            throw new TelegramChatNotFoundException("Telegram chat ID is not configured");
        }
        if (!send(chatId, text)) {
            throw new TelegramUnavailableException("Failed to send Telegram message");
        }
    }

    public boolean send(String chatId, String text) {
        if (!isConfigured() || chatId == null || chatId.isBlank()) {
            log.debug("Telegram не настроен (token/chatId пустые)");
            return false;
        }
        try {
            restClient.post()
                    .uri("/bot{token}/sendMessage", botToken)
                    .body(Map.of("chat_id", chatId, "text", text))
                    .retrieve()
                    .toBodilessEntity();
            return true;
        } catch (RestClientResponseException e) {
            log.error("Telegram API error for chatId={}. Status: {}", chatId, e.getStatusCode().value());
            return false;
        } catch (Exception e) {
            log.error("Failed to connect to Telegram for chatId={}. Error type: {}", chatId, e.getClass().getSimpleName());
            return false;
        }
    }
}