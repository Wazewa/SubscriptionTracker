#!/bin/sh
# Готовит конфигурацию Prometheus под конкретную среду и запускает сам Prometheus.
#
# BACKEND_METRICS_URL задаёт адрес, с которого собираются метрики приложения.
# В docker compose это http://backend:8080/metrics, на стенде — публичный адрес
# backend-приложения, например https://subscriptions-backend-xxxx.apps.cloud.ru/metrics.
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

config=/tmp/prometheus.yml
sed \
  -e "s|\${BACKEND_SCHEME}|$scheme|g" \
  -e "s|\${BACKEND_ADDR}|$addr|g" \
  -e "s|\${BACKEND_METRICS_PATH}|$path|g" \
  /etc/prometheus/prometheus.yml.tmpl > "$config"

echo "Prometheus собирает метрики с ${scheme}://${addr}${path}"

exec /bin/prometheus --config.file="$config" "$@"
