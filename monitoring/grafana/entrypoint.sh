#!/bin/sh
# Рендерит конфигурацию источника данных с адресом Prometheus и запускает Grafana.
#
# PROMETHEUS_URL — адрес Prometheus, к которому обращается Grafana.
# В docker compose это http://prometheus:9090, на стенде — публичный адрес
# приложения Prometheus, например https://subscriptions-prometheus-xxxx.apps.cloud.ru
set -eu

provisioning_src=/etc/grafana/provisioning
provisioning_dst=/var/lib/grafana/provisioning
prometheus_url="${PROMETHEUS_URL:-http://prometheus:9090}"

rm -rf "$provisioning_dst"
mkdir -p "$provisioning_dst/datasources" "$provisioning_dst/dashboards"

cp "$provisioning_src/dashboards/dashboards.yml" "$provisioning_dst/dashboards/dashboards.yml"
sed "s|\${PROMETHEUS_URL}|$prometheus_url|g" \
  "$provisioning_src/datasources/prometheus.yml.tmpl" \
  > "$provisioning_dst/datasources/prometheus.yml"

export GF_PATHS_PROVISIONING="$provisioning_dst"

echo "Grafana использует Prometheus: ${prometheus_url}"

exec /run.sh "$@"
