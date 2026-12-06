ALTER TABLE users DROP CONSTRAINT IF EXISTS users_base_currency_rub_only;
ALTER TABLE users DROP COLUMN base_currency;

ALTER TABLE subscriptions VALIDATE CONSTRAINT subscriptions_currency_rub_only;