FROM grafana/grafana:11.6.0

USER root

# Шаблон источника данных рендерится в entrypoint.sh: адрес Prometheus зависит от среды.
COPY provisioning/datasources/prometheus.yml.tmpl /etc/grafana/provisioning/datasources/prometheus.yml.tmpl
COPY provisioning/dashboards/dashboards.yml /etc/grafana/provisioning/dashboards/dashboards.yml
COPY dashboards /var/lib/grafana/dashboards
COPY entrypoint.sh /entrypoint.sh

RUN chmod 0755 /entrypoint.sh \
 && chmod -R a+rX /etc/grafana/provisioning /var/lib/grafana/dashboards

USER 472

ENTRYPOINT ["/entrypoint.sh"]
