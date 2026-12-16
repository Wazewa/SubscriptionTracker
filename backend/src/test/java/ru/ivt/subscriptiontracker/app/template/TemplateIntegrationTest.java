package ru.ivt.subscriptiontracker.app.template;

import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import ru.ivt.subscriptiontracker.app.category.repository.CategoryRepository;
import ru.ivt.subscriptiontracker.app.login.BaseApiTest;
import ru.ivt.subscriptiontracker.app.user.repository.UserRepository;

import java.time.LocalDate;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;

class TemplateIntegrationTest extends BaseApiTest {
    private static final String ADMIN = "/api/admin/templates";
    private static final String SUBS = "/api/subscriptions";

    @Autowired UserRepository users;
    @Autowired CategoryRepository categories;

    private String login(boolean admin) {
        String email = UUID.randomUUID() + "@example.com";
        String password = "Password123!";
        given().contentType(ContentType.JSON).body(Map.of("email", email, "password", password,
                "confirmPassword", password, "personalDataConsent", true))
                .post("/api/auth/register").then().statusCode(201);
        if (admin) {
            var user = users.findByEmailIgnoreCase(email).orElseThrow();
            user.setAdmin(true);
            users.save(user);
        }
        return given().contentType(ContentType.JSON).body(Map.of("email", email, "password", password))
                .post("/api/auth/login").then().statusCode(200).extract().path("token");
    }

    private RequestSpecification api(String token) {
        return given().auth().oauth2(token).contentType(ContentType.JSON);
    }

    @Test
    void draftsAndValidation() {
        String admin = login(true);
        String user = login(false);
        var draft = Map.of("name", "Draft");
        api(user).body(draft).post(ADMIN).then().statusCode(403);
        api(admin).body(Map.of("name", "Draft", "currency", "USD", "amount", 20))
                .post(ADMIN).then().statusCode(400);
        api(admin).body(Map.of("name", "Draft", "amount", 20)).post(ADMIN).then().statusCode(400);
        int id = api(admin).body(draft).post(ADMIN).then().statusCode(201)
                .body("status", is("DRAFT")).extract().path("id");
        String path = ADMIN + "/" + id;
        api(user).get("/api/templates?name=Draft").then().statusCode(200).body("$", empty());
        api(admin).body(Map.of("status", "PUBLISHED")).patch(path + "/status").then().statusCode(400);
        given().auth().oauth2(admin).multiPart("file", "x.png", new byte[]{1}, "image/png")
                .put(path + "/icon").then().statusCode(400);
        byte[] webp = Base64.getDecoder().decode(
                "UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoCAAIAAUAmJaACdLoAA5gA/vtV4/+lwf/S4P/pcH/pcH8bss4bpAAA");
        given().auth().oauth2(admin).multiPart("file", "a.webp", webp, "image/webp")
                .put(path + "/icon").then().statusCode(200);
        api(user).get("/api/templates/" + id + "/icon").then().statusCode(404);
        api(admin).get("/api/templates/" + id + "/icon").then().statusCode(200).contentType("image/webp");
        api(admin).delete(path).then().statusCode(204);
    }

    @Test
    void archivedTemplateKeepsLinksAndPersonalOverrides() {
        String admin = login(true);
        String user = login(false);
        long category = categories.findAll().getFirst().getId();
        int id = api(admin).body(Map.of("name", "Music", "period", "MONTHLY", "categoryId", category))
                .post(ADMIN).then().statusCode(201).extract().path("id");
        String path = ADMIN + "/" + id;
        api(admin).body(Map.of("status", "PUBLISHED")).patch(path + "/status").then().statusCode(200);
        api(user).get("/api/templates?name=music").then().statusCode(200).body("id", hasItem(id));
        byte[] png = Base64.getDecoder().decode(
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=");
        given().auth().oauth2(admin).multiPart("file", "a.png", png, "image/png")
                .put(path + "/icon").then().statusCode(200);
        api(user).get("/api/templates/" + id + "/icon").then().statusCode(200).contentType("image/png");
        var form = new java.util.HashMap<String, Object>(Map.of("name", "Music", "templateId", id,
                "amount", 123, "currency", "RUB", "period", "MONTHLY", "categoryId", category,
                "nextPaymentDate", LocalDate.now().plusDays(2).toString()));
        api(user).body(form).post(SUBS).then().statusCode(201).body("customName", is(false));
        form.put("name", "Family");
        int own = api(user).body(form).post(SUBS).then().statusCode(201).extract().path("id");
        form.put("name", "Music");
        api(user).body(form).put(SUBS + "/" + own).then().statusCode(200).body("customName", is(true));
        api(admin).body(Map.of("status", "ARCHIVED")).patch(path + "/status").then().statusCode(200);
        api(user).body(form).post(SUBS).then().statusCode(409);
        api(admin).delete(path).then().statusCode(409);
        api(admin).body(Map.of("name", "Audio", "description", "Updated", "period", "YEARLY",
                "amount", 400, "currency", "RUB", "categoryId", category)).put(path).then().statusCode(200);
        api(user).get(SUBS + "/me").then().statusCode(200)
                .body("name", containsInAnyOrder("Music", "Audio"), "period", everyItem(is("MONTHLY")),
                        "amount", everyItem(is(123.0f)), "serviceDescription", everyItem(is("Updated")),
                        "iconUrl", everyItem(is("/api/templates/" + id + "/icon")));
        api(admin).body(Map.of("status", "PUBLISHED")).patch(path + "/status").then().statusCode(200);
    }
}
