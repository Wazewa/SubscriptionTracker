package ru.ivt.subscriptiontracker.app.auth;

import io.restassured.http.ContentType;
import io.restassured.response.Response;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.core.task.SyncTaskExecutor;
import org.springframework.core.task.TaskExecutor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;
import ru.ivt.subscriptiontracker.app.login.BaseApiTest;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static io.restassured.RestAssured.given;
import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PasswordResetIntegrationTest extends BaseApiTest {

    private static final String OLD_PASSWORD = "OldPassword123";
    private static final String NEW_PASSWORD = "NewPassword456";
    private static final Pattern TOKEN = Pattern.compile("token=([A-Za-z0-9_-]+)");

    /**
     * В тесте @Async выполняется синхронно: письмо гарантированно отправлено
     * к моменту ответа. В приложении отправка остаётся асинхронной.
     */
    @TestConfiguration
    static class SyncAsyncConfig {
        @Bean
        @Primary
        TaskExecutor syncTestExecutor() {
            return new SyncTaskExecutor();
        }
    }

    @SuppressWarnings("resource")
    static final GenericContainer<?> MAILPIT = new GenericContainer<>(DockerImageName.parse("axllent/mailpit:latest"))
            .withExposedPorts(1025, 8025)
            .waitingFor(Wait.forHttp("/api/v1/info").forPort(8025));

    static {
        MAILPIT.start();
    }

    @DynamicPropertySource
    static void mailProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.mail.host", MAILPIT::getHost);
        registry.add("spring.mail.port", () -> MAILPIT.getMappedPort(1025));
    }

    @Autowired
    JdbcTemplate jdbc;

    @Test
    void fullFlowChangesPasswordAndRevokesOldJwt() {
        String email = newEmail();
        register(email);
        String oldJwt = login(email, OLD_PASSWORD).jsonPath().getString("token");

        assertEquals(202, forgot(email).statusCode());
        String token = awaitTokens(email, 1).get(0);

        assertEquals(204, reset(token, NEW_PASSWORD).statusCode());

        assertEquals(200, login(email, NEW_PASSWORD).statusCode());
        assertEquals(401, login(email, OLD_PASSWORD).statusCode());
        assertEquals(401, me(oldJwt).statusCode());
        String newJwt = login(email, NEW_PASSWORD).jsonPath().getString("token");
        assertEquals(200, me(newJwt).statusCode());
    }

    @Test
    void tokenCannotBeUsedTwice() {
        String email = newEmail();
        register(email);
        forgot(email);
        String token = awaitTokens(email, 1).get(0);

        assertEquals(204, reset(token, NEW_PASSWORD).statusCode());
        assertEquals(400, reset(token, "AnotherPassword789").statusCode());
        assertEquals(200, login(email, NEW_PASSWORD).statusCode());
    }

    @Test
    void expiredTokenReturns400() {
        String email = newEmail();
        register(email);
        forgot(email);
        String token = awaitTokens(email, 1).get(0);

        // Срок действия проверяется по часам приложения, поэтому задаём его
        // от Instant.now(), а не от now() БД: часы контейнера могут отличаться.
        jdbc.update("""
                update password_reset_tokens set expires_at = ?
                where user_id = (select user_id from users where email = ?)""",
                Timestamp.from(Instant.now().minusSeconds(60)), email);

        assertEquals(400, reset(token, NEW_PASSWORD).statusCode());
        assertEquals(200, login(email, OLD_PASSWORD).statusCode());
    }

    @Test
    void unknownTokenReturns400() {
        assertEquals(400, reset("not-existing-token", NEW_PASSWORD).statusCode());
    }

    @Test
    void newRequestInvalidatesPreviousToken() {
        String email = newEmail();
        register(email);
        forgot(email);
        String first = awaitTokens(email, 1).get(0);
        forgot(email);
        List<String> tokens = awaitTokens(email, 2);
        String second = tokens.stream().filter(t -> !t.equals(first)).findFirst().orElseThrow();

        assertEquals(400, reset(first, NEW_PASSWORD).statusCode());
        assertEquals(204, reset(second, NEW_PASSWORD).statusCode());
    }

    @Test
    void shortNewPasswordReturns400AndKeepsTokenUsable() {
        String email = newEmail();
        register(email);
        forgot(email);
        String token = awaitTokens(email, 1).get(0);

        assertEquals(400, reset(token, "short").statusCode());
        assertEquals(204, reset(token, NEW_PASSWORD).statusCode());
    }

    @Test
    void unknownEmailReturns202AndSendsNothing() {
        String email = newEmail();

        assertEquals(202, forgot(email).statusCode());
        assertNoMail(email);
    }

    @Test
    void invalidEmailReturns400() {
        assertEquals(400, forgot("not-an-email").statusCode());
    }

    @Test
    void passwordlessVkUserReturns202AndSendsNothing() {
        String email = newEmail();
        jdbc.update("""
        insert into users (email, status, password_hash, token_version)
        values (?, 'PENDING', null, 0)""", email);
        
        assertEquals(202, forgot(email).statusCode());
        assertNoMail(email);
    }

    private List<String> awaitTokens(String email, int expectedMails) {
        await().atMost(Duration.ofSeconds(10)).pollInterval(Duration.ofMillis(200))
                .until(() -> messageIds(email).size() >= expectedMails);

        List<String> ids = new ArrayList<>(messageIds(email));
        Collections.reverse(ids);

        List<String> tokens = new ArrayList<>();
        for (String id : ids) {
            String text = given().get(mailpitApi() + "/message/" + id).jsonPath().getString("Text");
            Matcher matcher = TOKEN.matcher(text);
            assertTrue(matcher.find(), "token not found in mail: " + text);
            tokens.add(matcher.group(1));
        }
        return tokens;
    }

    private void assertNoMail(String email) {
        await().during(Duration.ofSeconds(1)).atMost(Duration.ofSeconds(3))
                .until(() -> messageIds(email).isEmpty());
    }

    private List<String> messageIds(String email) {
        return given()
                .queryParam("query", "to:" + email)
                .get(mailpitApi() + "/search")
                .jsonPath().getList("messages.ID", String.class);
    }

    private static String mailpitApi() {
        return "http://" + MAILPIT.getHost() + ":" + MAILPIT.getMappedPort(8025) + "/api/v1";
    }

    private static String newEmail() {
        return "reset_" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
    }

    private void register(String email) {
        given().contentType(ContentType.JSON)
                .body(Map.of("email", email, "password", OLD_PASSWORD,
                        "confirmPassword", OLD_PASSWORD, "personalDataConsent", true))
                .post("/api/auth/register")
                .then().statusCode(201);
    }

    private Response login(String email, String password) {
        return given().contentType(ContentType.JSON)
                .body(Map.of("email", email, "password", password))
                .post("/api/auth/login");
    }

    private Response forgot(String email) {
        return given().contentType(ContentType.JSON)
                .body(Map.of("email", email))
                .post("/api/auth/forgot-password");
    }

    private Response reset(String token, String newPassword) {
        return given().contentType(ContentType.JSON)
                .body(Map.of("token", token, "newPassword", newPassword))
                .post("/api/auth/reset-password");
    }

    private Response me(String jwt) {
        return given().header("Authorization", "Bearer " + jwt).get("/api/auth/me");
    }

    private Response validate(String token) {
        return given().contentType(ContentType.JSON)
                .body(Map.of("token", token))
                .post("/api/auth/reset-password/validate");
    }

    @Test
    void validateAcceptsFreshTokenWithoutConsumingIt() {
        String email = newEmail();
        register(email);
        forgot(email);
        String token = awaitTokens(email, 1).get(0);

        assertEquals(204, validate(token).statusCode());
        assertEquals(204, validate(token).statusCode());
        assertEquals(204, reset(token, NEW_PASSWORD).statusCode());
    }

    @Test
    void validateRejectsUnknownBlankAndUsedToken() {
        assertEquals(400, validate("not-existing-token").statusCode());
        assertEquals(400, validate("").statusCode());

        String email = newEmail();
        register(email);
        forgot(email);
        String token = awaitTokens(email, 1).get(0);
        assertEquals(204, reset(token, NEW_PASSWORD).statusCode());
        assertEquals(400, validate(token).statusCode());
    }
}