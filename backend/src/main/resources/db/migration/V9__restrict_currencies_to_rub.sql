-- Preserve legacy foreign-currency subscriptions with their original amounts.
-- The application excludes them from subscription queries.
ALTER TABLE subscriptions
    ADD CONSTRAINT subscriptions_currency_rub_only CHECK (currency = 'RUB') NOT VALID;

UPDATE users
SET base_currency = 'RUB'
WHERE base_currency <> 'RUB';

ALTER TABLE users
    ADD CONSTRAINT users_base_currency_rub_only CHECK (base_currency = 'RUB');
