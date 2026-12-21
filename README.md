# Subscription Tracker

Монорепозиторий проекта «Учёт подписок с уведомлениями и аналитикой расходов».

## Структура

- `backend/` — Spring Boot API
- `frontend/` — UI
- `tests/` — e2e тесты

## Клонирование

git clone https://github.com/Wazewa/SubscriptionTracker.git
cd SubscriptionTracker

## Требования

- Docker Desktop (или Docker Engine + Docker Compose)
- Git
- Node.js 22.12+ (ветка 22) и npm — для разработки frontend без Docker
- JDK 25 — для локального запуска backend и тестов

## Запуск

### Первый запуск

1. Скопируй `.env.example` в `.env`:

```sh
cp .env.example .env
```

2. Сгенерируй JWT-секрет (минимум 64 символа) и вставь в `.env` в `JWT_SECRET`

3. Запусти одной командой

```sh
 docker compose up --build
```

Frontend доступен на http://localhost:3000, backend — на http://localhost:8080, health -
на http://localhost:8080/health.
Swagger - http://localhost:8080/swagger-ui.html
Frontend содержит меню, авторизацию, Dashboard и страницу подписок. Для регистрации и входа требуется backend; подписки
пока проверяются на явно обозначенных демо-данных в режиме разработки. Подготовка API списка и
ограничения описаны в [frontend/SUBSCRIPTIONS.md](frontend/SUBSCRIPTIONS.md).

### Остановка

```sh
docker compose down
```

### Только backend через Docker

Подними только PostgreSQL:

```sh
docker compose up postgres -d
```

Потом из backend:

```sh
./mvnw spring-boot:run -Dspring-boot.run.profiles=local
```

### Только frontend через Docker

Из корня репозитория:

```sh
docker compose up -d --build frontend
```

Открой http://localhost:3000. Для остановки: `docker compose stop frontend`.
Переменные из `.env` нужны сервисам backend и PostgreSQL. Для сборки frontend секреты не требуются; API списка подписок
пока выключен до согласования контракта.
Compose может предупредить об отсутствующих переменных остальных сервисов.

### Разработка frontend без Docker

```sh
cd frontend
npm ci
npm run dev
```

Открой http://localhost:3000. Изменения исходников обновляются автоматически.
`npm run typecheck` проверяет TypeScript; `npm run build` проверяет типы и собирает
production-версию в `frontend/dist`. `npm run preview` позволяет проверить сборку
на порту 3000 после остановки dev-сервера.

### Docker frontend

`frontend/Dockerfile` сначала собирает приложение в Node.js, затем обслуживает
статические файлы через nginx. Конфигурация поддерживает открытие вложенных
SPA-маршрутов и проверку здоровья `/health`. Контейнер слушает порт 80,
Compose публикует его на порту 3000 компьютера.

## API

Swagger UI: http://localhost:8080/swagger-ui.html

| Метод | Путь                 | Описание          |
| ----- | -------------------- | ----------------- |
| POST  | `/api/auth/register` | Регистрация       |
| POST  | `/api/auth/login`    | Логин (JWT)       |
| GET   | `/api/auth/me`       | Профиль по токену |
| GET   | `/health`            | Healthcheck       |
| GET   | `/api/categories`            | Справочник категорий (нужен токен) |
| GET   | `/api/subscriptions/me`      | Мои подписки (нужен токен) |
| POST  | `/api/subscriptions`         | Создать подписку (нужен токен) |
| PUT   | `/api/subscriptions/{id}`    | Обновить подписку (нужен токен) |
| DELETE| `/api/subscriptions/{id}`    | Удалить подписку (нужен токен) |
| PATCH | `/api/auth/change-password`  | Смена пароля (нужен токен) |

## Структура backend

## Структура backend

Код организован по функциональным пакетам. Внутри них используются слои:

- `controller/` — HTTP-эндпоинты, валидация запросов и возврат DTO.
- `service/` — бизнес-логика и транзакции.
- `repository/` — доступ к данным.
- `entity/`, `dto/`, `mapper/`, `exception/` — сущности, контракты API, преобразование и ошибки.

Контроллеры не содержат бизнес-логики: они вызывают сервисы и возвращают DTO. HTTP-статусы
задаются через `@ResponseStatus`, ошибки централизованно обрабатывает `GlobalExceptionHandler`.

Пакеты:

- `auth/` — регистрация, вход, JWT, восстановление пароля, VK ID.
- `user/` — пользователь и его внешние идентификаторы.
- `category/` — справочник категорий.
- `subscription/` — подписки, статусы и расчёт платёжного расписания
  (`schedule/SubscriptionBillingCalculator`).
- `dashboard/` — агрегация расходов (`service/CategoryExpenseCalculator`).
- `notification/` — уведомления, Telegram, планировщик и платёжный жизненный цикл
  (`service/PaymentNotificationService`).
- `security/` — JWT-фильтр, текущий пользователь, rate limiting.
- `config/` — безопасность, OpenAPI, асинхронность.
- `exception/` — `GlobalExceptionHandler`.
- `dto/response/` — общие ответы ошибок (`ApiError`).
- `controller/` — healthcheck.
  
## Порты

| Сервис     | Порт хоста |
| ---------- | ---------- |
| Frontend   | 3000       |
| Backend    | 8080       |
| PostgreSQL | 5433       |

## Тестирование

### Интеграционные тесты backend

Интеграционные тесты находятся в каталоге `backend/src/test/java/ru/ivt/subscriptiontracker/app/` и проверяют
сценарии работы API с использованием **REST-Assured**.

#### Требования

- Установленная **Java 25** (проверить: `java -version`).
- Запущенный Docker: тесты используют **Testcontainers** и поднимают PostgreSQL в контейнере.

#### Запуск

Из директории `backend`:

```sh
cd backend
mvn test
```

Запуск конкретных тестов:

```sh
# Только интеграционные тесты авторизации
mvn test -Dtest=AuthIntegrationTest

# Только healthcheck
mvn test -Dtest=HealthTest
```

## CI/CD

Для автоматической проверки, сборки и публикации приложения используются **GitHub Actions** и
**Cloud.ru Container Apps**.

### CI (Continuous Integration)

Для автоматической проверки изменений используются два GitHub Actions workflow: `Backend CI` и `Frontend CI`.

#### Запуск

Оба пайплайна запускаются при:
- `push` в ветку `master`;
- создании или обновлении Pull Request.

Эти же workflow вызываются как переиспользуемые из CD при выпуске версии: сначала на релизном теге проходят
все проверки, и только после успешного CI собирается образ. Проверки имеют уникальные имена
`Backend build`, `Backend security` и `Frontend build` — их можно требовать в правилах защиты ветки.

#### Backend CI

Выполняет проверки серверной части проекта.

1. **Checkout** — получение исходного кода.
2. **Setup JDK 25** — настройка Java 25 (Temurin) и кэша Maven.
3. **Docker permissions** — настройка доступа к Docker для Testcontainers.
4. **Build and Run Tests** — выполнение `mvn clean verify` в каталоге `backend`.
5. **Test Docker Build** — проверка сборки backend-образа командой `docker build`.

#### Frontend CI

Выполняет проверки клиентской части проекта.

1. **Checkout** — получение исходного кода.
2. **Setup Node.js 22** — настройка Node.js и кэша npm.
3. **Install dependencies** — установка зависимостей командой `npm ci`.
4. **Run tests** — запуск тестов командой `npm test`.
5. **TypeScript check** — проверка типов командой `npm run typecheck`.
6. **Build frontend** — production-сборка командой `npm run build`.

### CD (Continuous Delivery)

Для автоматической сборки и публикации Docker-образов используются два дополнительных workflow:
`Backend CD` и `Frontend CD`.

#### Запуск

CD-пайплайны запускаются при `push` тега, начинающегося с `v` (например, `v1.0-rc1` или `v1.0.0`).
Сначала соответствующий CD вызывает CI как переиспользуемый workflow и запускает сборку образа только после
успешных проверок на этом же теге. Обычные коммиты и влитые PR в `master` стенд не деплоят: для выпуска
нужен явный тег версии. Фиксы после code freeze вливаются в `master`, затем выпускается следующий `rc`-тег.

#### Backend CD

Выполняет следующие действия:

1. **Checkout** — получение исходного кода проверенного коммита.
2. **Login to Cloud.ru Artifact Registry** — авторизация в реестре Docker-образов Cloud.ru.
3. **Set up Docker Buildx** — настройка инструмента сборки Docker-образов.
4. **Build and push Backend image** — сборка backend-образа и публикация в Artifact Registry.

Для образа используются три тега:
- тег версии (например, `v1.0-rc1`) — имя релизного тега в Git;
- SHA коммита — идентификатор конкретной версии исходного кода;
- `latest` — указатель на последнюю сборку, выпущенную из тега версии.

#### Frontend CD

Выполняет аналогичные действия для клиентской части проекта:

1. **Checkout** — получение исходного кода проверенного коммита.
2. **Login to Cloud.ru Artifact Registry** — авторизация в реестре Docker-образов Cloud.ru.
3. **Set up Docker Buildx** — настройка инструмента сборки Docker-образов.
4. **Build and push frontend image** — сборка frontend-образа с production-конфигурацией Nginx и публикация в
5. Artifact Registry.

Для образа также используются тег версии, SHA коммита и `latest`.

### Развёртывание приложения

Для запуска приложения используется **Cloud.ru Container Apps**.

- Backend и Frontend работают в отдельных Container Apps.
- Docker-образы хранятся в Cloud.ru Artifact Registry.
- Для обоих приложений настроен Auto Deployment с отслеживанием тега `latest`.
- После публикации нового образа с тегом `latest` Cloud.ru автоматически создаёт новую ревизию соответствующего приложения.
- `latest` обновляется только при выпуске тега `v*`; обычный push в `master` его не меняет.

В качестве основной базы данных в production используется **Neon PostgreSQL**. Backend подключается к ней с помощью
переменных окружения.

### Просмотр ошибок

Результаты выполнения CI/CD доступны в GitHub: **Actions → нужный workflow → нужный запуск**.

При ошибке откройте завершившийся с ошибкой шаг и изучите его логи.

Типичные ошибки:

- **Backend CI:**
  - `mvn clean verify` — ошибки компиляции, тестов или Maven;
  - `Testcontainers` — проблемы запуска тестовой БД или доступа к Docker;
  - `Test Docker Build` — ошибки сборки Docker-образа.

- **Frontend CI:**
  - `npm ci` — проблемы установки зависимостей;
  - `npm test` — ошибки тестов;
  - `npm run typecheck` — ошибки проверки типов;
  - `npm run build` — ошибки production-сборки.

- **Backend CD / Frontend CD:**
  - `Login to Cloud.ru Artifact Registry` — проблемы авторизации в реестре;
  - `Build and push ... image` — ошибки сборки или публикации Docker-образа.

Если CI завершился с ошибкой, сборка и публикация образа не выполняются. Если CD завершился успешно, но приложение
не обновилось, следует проверить состояние Auto Deployment и ревизии в Cloud.ru Container Apps.

## Правила работы

См. [CONTRIBUTING.md](./CONTRIBUTING.md).

Кратко: `master` защищён, изменения через MR + 1 approve,
коммиты — Conventional Commits.

## Статус

**Готово:**

- Структура монорепозитория
- Backend: регистрация и вход (email/пароль, VK ID), JWT, восстановление пароля,
  подписки и категории, дашборд, уведомления и Telegram, подтверждение оплаты
- Frontend: авторизация, восстановление пароля, дашборд, подписки, уведомления, настройки
- Docker Compose — backend + frontend + PostgreSQL + Mailpit
- CI/CD — GitHub Actions и Cloud.ru Container Apps
- Правила работы в [CONTRIBUTING.md](./CONTRIBUTING.md)

## Базы данных

В проекте используется реляционная СУБД PostgreSQL. Миграции схемы данных управляются автоматически при старте
бэкенда с помощью Flyway.

### Сущности и особенности архитектуры

`users` поле `email` имеет ограничение `UNIQUE` и используется как уникальный логин для авторизации.
`categories` изолированный глобальный справочник, общий для всех пользователей системы.
`subscriptions` бизнес-логика хранения подписок пользователей. Поле стоимости содержит ограничение
`CHECK (amount > 0)`.
Связь со справочником категорий защищена ограничением `ON DELETE RESTRICT` во избежание каскадного удаления данных
пользователей при администрировании категорий.
`notifications` журнал запланированных и отправленных оповещений. Связан строго с таблицей подписок с помощью
`ON DELETE CASCADE`.

Файлы миграций расположены по пути: `backend/src/main/resources/db/migration/`.
