CREATE TABLE password_reset_tokens (
                                       id BIGSERIAL PRIMARY KEY,
                                       user_id INTEGER NOT NULL REFERENCES users (user_id) ON DELETE CASCADE,
                                       token_hash VARCHAR(64) NOT NULL UNIQUE,
                                       expires_at TIMESTAMPTZ NOT NULL,
                                       used_at TIMESTAMPTZ,
                                       created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_password_reset_tokens_user_id ON password_reset_tokens (user_id);