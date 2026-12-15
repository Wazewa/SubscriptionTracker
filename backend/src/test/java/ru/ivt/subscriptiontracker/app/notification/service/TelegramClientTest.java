package ru.ivt.subscriptiontracker.app.notification.service;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import ru.ivt.subscriptiontracker.app.notification.exception.TelegramChatNotFoundException;
import ru.ivt.subscriptiontracker.app.notification.exception.TelegramNotConfiguredException;
import ru.ivt.subscriptiontracker.app.notification.exception.TelegramUnavailableException;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TelegramClientTest {

    private HttpServer server;
    private String baseUrl;
    private final AtomicReference<String> lastRequest = new AtomicReference<>();

    @BeforeEach
    void setUp() throws IOException {
        server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        server.start();
        baseUrl = "http://localhost:" + server.getAddress().getPort();
    }

    @AfterEach
    void tearDown() {
        server.stop(0);
    }

    @Test
    void acceptsExistingChat() {
        server.createContext("/botTEST/getChat", exchange -> {
            lastRequest.set(exchange.getRequestMethod() + " " + exchange.getRequestURI());
            respond(exchange, 200, "{\"ok\":true}");
        });
        TelegramClient client = new TelegramClient(baseUrl, "TEST");

        assertThatCode(() -> client.verifyChat("123456789")).doesNotThrowAnyException();

        assertThat(lastRequest.get()).isEqualTo("GET /botTEST/getChat?chat_id=123456789");
    }

    @Test
    void rejectsChatNotFound() {
        server.createContext("/botTEST/getChat", exchange ->
                respond(exchange, 400, "{\"ok\":false,\"description\":\"Bad Request: chat not found\"}"));
        TelegramClient client = new TelegramClient(baseUrl, "TEST");

        assertThatThrownBy(() -> client.verifyChat("1"))
                .isInstanceOf(TelegramChatNotFoundException.class)
                .hasMessage("Telegram chat not found");
    }

    @Test
    void reportsTelegramUnavailability() {
        server.createContext("/botTEST/getChat", exchange ->
                respond(exchange, 502, "{\"ok\":false}"));
        TelegramClient client = new TelegramClient(baseUrl, "TEST");

        assertThatThrownBy(() -> client.verifyChat("123456789"))
                .isInstanceOf(TelegramUnavailableException.class)
                .hasMessage("Telegram is temporarily unavailable");
    }

    @Test
    void reportsFailedMessageDelivery() {
        server.createContext("/botTEST/sendMessage", exchange ->
                respond(exchange, 400, "{\"ok\":false,\"description\":\"Bad Request: chat not found\"}"));
        TelegramClient client = new TelegramClient(baseUrl, "TEST");

        assertThatThrownBy(() -> client.sendOrThrow("1", "hello"))
                .isInstanceOf(TelegramUnavailableException.class)
                .hasMessage("Failed to send Telegram message");
    }

    @Test
    void rejectsOperationsWhenTokenIsMissing() {
        TelegramClient client = new TelegramClient(baseUrl, " ");

        assertThat(client.isConfigured()).isFalse();
        assertThatThrownBy(() -> client.verifyChat("123456789"))
                .isInstanceOf(TelegramNotConfiguredException.class)
                .hasMessage("Telegram is not configured");
        assertThatThrownBy(() -> client.sendOrThrow("123456789", "hello"))
                .isInstanceOf(TelegramNotConfiguredException.class)
                .hasMessage("Telegram is not configured");
    }

    private void respond(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }
}
