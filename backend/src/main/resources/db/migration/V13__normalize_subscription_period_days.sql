-- До появления ограничения periodDays мог сохраниться вне диапазона 1..3650.
-- Такие значения ломали подтверждение оплаты (дата за пределами типа date PostgreSQL)
-- и загрузку списка подписок на frontend. Приводим существующие строки к контракту.
UPDATE subscriptions
SET period_days = 3650
WHERE period = 'CUSTOM'
  AND period_days > 3650;

-- Для остальных периодов periodDays должен быть null, иначе frontend отклоняет DTO.
UPDATE subscriptions
SET period_days = NULL
WHERE period <> 'CUSTOM'
  AND period_days IS NOT NULL;
