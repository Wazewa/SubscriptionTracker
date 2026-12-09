FROM prom/prometheus:v3.2.1

COPY prometheus.yml.tmpl /etc/prometheus/prometheus.yml.tmpl
COPY entrypoint.sh /entrypoint.sh

USER root
RUN chmod 0755 /entrypoint.sh
USER 65534:65534

ENTRYPOINT ["/entrypoint.sh"]
# Путь к данным задаёт entrypoint.sh: он выбирает между PROMETHEUS_DATA_DIR
# и /tmp/prometheus, если каталог недоступен на запись. Повторять
# --storage.tsdb.path здесь нельзя — Prometheus не принимает повтор флага.
CMD ["--storage.tsdb.retention.time=15d", \
     "--web.console.libraries=/usr/share/prometheus/console_libraries", \
     "--web.console.templates=/usr/share/prometheus/consoles", \
     "--web.enable-lifecycle"]
