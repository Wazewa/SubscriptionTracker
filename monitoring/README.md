# Мониторинг

Стек мониторинга: Prometheus собирает метрики backend с `/metrics`, Grafana
показывает их на дашборде «Subscription Tracker - Backend».

```
monitoring/
├── prometheus/                # образ Prometheus для стенда
│   ├── Dockerfile
│   ├── entrypoint.sh          # подставляет адрес backend из BACKEND_METRICS_URL
│   ├── prometheus.yml         # конфигурация для docker compose
│   └── prometheus.yml.tmpl    # шаблон конфигурации для стенда
└── grafana/                   # образ Grafana для стенда
    ├── Dockerfile
    ├── entrypoint.sh          # подставляет адрес Prometheus из PROMETHEUS_URL
    ├── dashboards/            # дашборд, который запекается в образ
    └── provisioning/          # источник данных и провайдер дашбордов
```

## Локально

`docker compose up` поднимает Prometheus и Grafana вместе с остальным стеком:

| Сервис          | Адрес                          |
| --------------- | ------------------------------ |
| Метрики backend | http://localhost:8080/metrics  |
| Prometheus      | http://localhost:9090          |
| Grafana         | http://localhost:3001          |

Локально используются готовые образы `prom/prometheus` и `grafana/grafana`
с примонтированными файлами из `monitoring/`.

## Стенд (Cloud.ru Container Apps)

На стенде docker compose не используется, поэтому Prometheus и Grafana
разворачиваются двумя дополнительными Container Apps из образов
`subscription-tracker-prometheus` и `subscription-tracker-grafana`.
Образы собирает workflow `Monitoring CD` и публикует в Cloud.ru Artifact Registry
с тегами `latest` и SHA коммита.

### Переменные окружения

| Приложение | Переменная            | Значение по умолчанию          | Назначение                                        |
| ---------- | --------------------- | ------------------------------ | ------------------------------------------------- |
| Prometheus | `BACKEND_METRICS_URL` | `http://backend:8080/metrics`  | адрес, с которого собираются метрики приложения   |
| Prometheus | `PROMETHEUS_LISTEN_PORT` | `9090`                     | порт, на котором слушает Prometheus               |
| Prometheus | `PROMETHEUS_DATA_DIR` | `/prometheus`               | каталог данных TSDB; если недоступен на запись — `/tmp/prometheus` |
| Grafana    | `PROMETHEUS_URL`      | `http://prometheus:9090`       | адрес Prometheus, к которому обращается Grafana    |
| Grafana    | `GF_SECURITY_ADMIN_PASSWORD` | `admin`                 | пароль администратора                             |
| Grafana    | `GF_USERS_ALLOW_SIGN_UP`     | `false`                 | запрет самостоятельной регистрации                |

Адрес backend на стенде — публичный адрес приложения
(`Container Apps → Container Service → <приложение> → Публичные адреса`),
например `https://subscriptiontracker-backend.containerapps.ru`, тогда
`BACKEND_METRICS_URL=https://subscriptiontracker-backend.containerapps.ru/metrics`.

`PROMETHEUS_LISTEN_PORT` нужен потому, что часть портов в Container Apps
зарезервирована платформой: `9090` создать не даёт («Порт зарезервирован
сервисом»). В этом случае порт задаётся переменной, например `19090`, и тот же
номер указывается в поле «Порт контейнера» Container App. Для Grafana аналогичную
роль играет штатная `GF_SERVER_HTTP_PORT` — код менять не нужно.

### Порядок развёртывания

1. **Prometheus.** Создать Container App `subscriptions-prometheus`:
   - образ `subscription-tracker.cr.cloud.ru/subscription-tracker-prometheus:latest`;
   - порт — значение `PROMETHEUS_LISTEN_PORT` (`19090`, если `9090` зарезервирован), публичный адрес включён;
   - переменная `BACKEND_METRICS_URL` — публичный адрес backend с путём `/metrics`;
   - Auto Deployment с отслеживанием тега `latest`;
   - минимум один экземпляр: Prometheus должен работать постоянно, иначе в
     графиках будут провалы, а процесс остановится.

2. **Grafana.** Создать Container App `subscriptions-grafana`:
   - образ `subscription-tracker.cr.cloud.ru/subscription-tracker-grafana:latest`;
   - порт `3000` (или значение `GF_SERVER_HTTP_PORT`, если порт зарезервирован), публичный адрес включён;
   - переменная `PROMETHEUS_URL` — публичный адрес Prometheus;
   - `GF_SECURITY_ADMIN_PASSWORD` — свой пароль администратора;
   - Auto Deployment с отслеживанием тега `latest`.

3. Открыть публичный адрес Grafana, войти под `admin` и своим паролем.
   Источник данных и дашборд «Subscription Tracker - Backend» подключаются
   автоматически при старте контейнера.

### История метрик

По умолчанию данные Prometheus хранятся внутри контейнера и теряются при
перезапуске или новой ревизии. Чтобы сохранять историю за 15 дней, нужно создать
бакет в Object Storage и примонтировать его в Prometheus по пути `/prometheus`
с доступом на чтение и запись (см. «Монтирование файловых систем в контейнер»
в документации Container Apps). Файловая система поверх Object Storage медленнее
локального диска — если Prometheus работает нестабильно, проще оставить
эфемерное хранилище: дашборд будет показывать данные с момента последнего
перезапуска.

Каталог данных должен быть доступен на запись пользователю контейнера (`uid 65534`,
в образе процесс запускается от `nobody`). Если примонтированная файловая система
принадлежит `root`, Prometheus падает на старте с
`permission denied: open /prometheus/queries.active` и `panic: Unable to create
mmap-ed active query log`. `entrypoint.sh` проверяет каталог: при отсутствии
доступа на запись он пишет предупреждение и переключается на `/tmp/prometheus`,
поэтому контейнер поднимается, но история становится эфемерной. Чтобы история
всё-таки сохранялась, выдайте `uid 65534` права на каталог бакета (или смонтируйте
его с владельцем `65534`) — тогда `PROMETHEUS_DATA_DIR` менять не нужно.

### Ограничения

- `/metrics` на стенде открыт без авторизации: метрики не содержат персональных
  данных, но раскрывают список эндпоинтов, нагрузку и версию JVM. Если это
  неприемлемо — закрыть эндпоинт токеном и передавать его в scrape-конфиге.
- `RateLimitFilter` учитывает все запросы, включая `/metrics`: скрейп раз в 15
  секунд — это 4 запроса в минуту на адрес Prometheus при лимите 120, ограничение
  не срабатывает, но запросы попадают в счётчик как отдельный `uri`.
- Если у backend включено масштабирование до нуля, постоянный скрейп не даст
  приложению заснуть; для стенда это нормально, но влияет на расход ресурсов.
