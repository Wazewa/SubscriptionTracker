#!/bin/sh
# Готовит конфигурацию Prometheus под конкретную среду и запускает сам Prometheus.
#
# BACKEND_METRICS_URL задаёт адрес, с которого собираются метрики приложения.
# В docker compose это http://backend:8080/metrics, на стенде — публичный адрес
# backend-приложения, например https://subscriptiontracker-backend.containerapps.ru/metrics.
#
# PROMETHEUS_LISTEN_PORT задаёт порт, на котором слушает сам Prometheus. По умолчанию
# 9090; на стенде часть портов зарезервирована платформой, поэтому порт выносится
# в переменную — он должен совпадать с портом, указанным в Container App.
set -eu

url="${BACKEND_METRICS_URL:-http://backend:8080/metrics}"

case "$url" in
  *://*) scheme="${url%%://*}"; rest="${url#*://}" ;;
  *)     scheme="http"; rest="$url" ;;
esac

case "$rest" in
  */*) addr="${rest%%/*}"; path="/${rest#*/}" ;;
  *)   addr="$rest"; path="/metrics" ;;
esac

[ "$path" = "/" ] && path="/metrics"

if [ -z "$addr" ]; then
  echo "BACKEND_METRICS_URL не задан или некорректен: '$url'" >&2
  exit 1
fi

listen_port="${PROMETHEUS_LISTEN_PORT:-9090}"

config=/tmp/prometheus.yml
sed \
  -e "s|\${BACKEND_SCHEME}|$scheme|g" \
  -e "s|\${BACKEND_ADDR}|$addr|g" \
  -e "s|\${BACKEND_METRICS_PATH}|$path|g" \
  -e "s|\${PROMETHEUS_LISTEN_PORT}|$listen_port|g" \
  /etc/prometheus/prometheus.yml.tmpl > "$config"

echo "Prometheus собирает метрики с ${scheme}://${addr}${path}"
echo "Prometheus слушает порт ${listen_port}"

# Флаг идёт до "$@", чтобы явный аргумент в CMD мог его переопределить.
exec /bin/prometheus --config.file="$config" --web.listen-address=":${listen_port}" "$@"
