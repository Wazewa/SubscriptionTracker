package ru.ivt.subscriptiontracker.app.controller;

import io.micrometer.prometheusmetrics.PrometheusMeterRegistry;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Экспозиция метрик приложения в формате Prometheus.
 *
 * <p>Микрометр автоматически собирает JVM-, HTTP- и JDBC-метрики, а
 * {@link PrometheusMeterRegistry} отдаёт их в текстовом формате, который
 * понимает Prometheus.</p>
 */
@RestController
public class MetricsController {

    private static final String PROMETHEUS_CONTENT_TYPE =
            "text/plain;version=0.0.4;charset=utf-8";

    private final PrometheusMeterRegistry prometheusMeterRegistry;

    public MetricsController(PrometheusMeterRegistry prometheusMeterRegistry) {
        this.prometheusMeterRegistry = prometheusMeterRegistry;
    }

    @GetMapping(value = "/metrics", produces = PROMETHEUS_CONTENT_TYPE)
    public String metrics() {
        return prometheusMeterRegistry.scrape();
    }
}
