package ru.ivt.subscriptiontracker.app.login;

import org.junit.jupiter.api.Test;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;

class MetricsTest extends BaseApiTest {

    @Test
    void shouldExposePrometheusMetricsWithoutAuthentication() {
        given()
                .when()
                .get("/metrics")
                .then()
                .statusCode(200)
                .contentType(containsString("text/plain"))
                .body(containsString("jvm_memory_used_bytes"));
    }
}
