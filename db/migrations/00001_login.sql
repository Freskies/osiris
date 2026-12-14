-- +goose Up
CREATE TABLE app_users
(
	username      text PRIMARY KEY,
	password_salt bytea   NOT NULL CHECK (octet_length(password_salt) = 16),
	password_hash bytea   NOT NULL CHECK (octet_length(password_hash) = 32),
	is_admin      boolean NOT NULL DEFAULT false
);

CREATE TABLE login_sessions
(
	token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest) = 32),
	username     text        NOT NULL REFERENCES app_users (username) ON DELETE CASCADE,
	expires_at   timestamptz NOT NULL
);

CREATE INDEX login_sessions_expires_at ON login_sessions (expires_at);

-- +goose Down
DROP TABLE login_sessions;
DROP TABLE app_users;
