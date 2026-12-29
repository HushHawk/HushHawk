-- Device notifications (Web Push) for the installed HushHawk app on computers and phones.
-- The signing key pair is made by the server on first use and never leaves the database or the server.
CREATE TABLE IF NOT EXISTS ops.push_keys (
    id           INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    public_key   TEXT NOT NULL,
    private_jwk  JSONB NOT NULL,
    last_sent_at TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ops.push_subscriptions (
    endpoint    TEXT PRIMARY KEY,
    user_id     TEXT,
    user_name   TEXT,
    p256dh      TEXT NOT NULL,
    auth        TEXT NOT NULL,
    user_agent  TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_ok_at  TIMESTAMPTZ,
    failures    INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user ON ops.push_subscriptions (user_name);
