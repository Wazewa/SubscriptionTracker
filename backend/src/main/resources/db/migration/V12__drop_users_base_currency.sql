ALTER TABLE users DROP CONSTRAINT IF EXISTS users_base_currency_rub_only;
ALTER TABLE users DROP COLUMN base_currency;