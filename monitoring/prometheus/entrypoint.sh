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
#
# PROMETHEUS_DATA_DIR задаёт каталог данных, по умолчанию /prometheus. На стенде в
# него может быть примонтирована файловая система из Object Storage: если она не
# доступна на запись, Prometheus падает с «permission denied» на queries.active,
# поэтому каталог проверяется и при необходимости заменяется на /tmp/prometheus.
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
data_dir="${PROMETHEUS_DATA_DIR:-/prometheus}"

# Каталог данных должен быть доступен на запись: в примонтированной файловой
# системе из Object Storage владелец обычно root, а процесс работает под 65534.
# В этом случае лучше подняться с эфемерным хранилищем, чем упасть на старте.
if ! mkdir -p "$data_dir" 2>/dev/null || [ ! -w "$data_dir" ]; then
  if [ "$data_dir" = "/tmp/prometheus" ]; then
    echo "Каталог данных $data_dir недоступен на запись" >&2
    exit 1
  fi
  echo "Каталог данных $data_dir недоступен на запись (uid=$(id -u)) —" >&2
  echo "использую /tmp/prometheus, история метрик не сохранится" >&2
  data_dir=/tmp/prometheus
  mkdir -p "$data_dir"
fi

config=/tmp/prometheus.yml
sed \
  -e "s|\${BACKEND_SCHEME}|$scheme|g" \
  -e "s|\${BACKEND_ADDR}|$addr|g" \
  -e "s|\${BACKEND_METRICS_PATH}|$path|g" \
  -e "s|\${PROMETHEUS_LISTEN_PORT}|$listen_port|g" \
  /etc/prometheus/prometheus.yml.tmpl > "$config"

echo "Prometheus собирает метрики с ${scheme}://${addr}${path}"
echo "Prometheus слушает порт ${listen_port}"
echo "Prometheus хранит данные в ${data_dir}"

# Путь к данным задаётся здесь, поэтому такой же флаг из аргументов CMD
# отбрасываем: Prometheus не принимает повтор флага
# («flag 'storage.tsdb.path' cannot be repeated»).
args_file=/tmp/prometheus.args
: > "$args_file"
for arg in "$@"; do
  case "$arg" in
    --storage.tsdb.path=*) ;;
    *) printf '%s\n' "$arg" >> "$args_file" ;;
  esac
done
set --
while IFS= read -r arg; do
  set -- "$@" "$arg"
done < "$args_file"

exec /bin/prometheus --config.file="$config" --web.listen-address=":${listen_port}" \
  "$@" --storage.tsdb.path="$data_dir"
