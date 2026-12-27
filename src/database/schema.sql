CREATE SCHEMA IF NOT EXISTS twiggy;
CREATE TABLE IF NOT EXISTS twiggy.accounts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE, password_hash text,
 is_eval boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
 state jsonb NOT NULL, chat jsonb NOT NULL DEFAULT '{}',
 CHECK(is_eval OR (email IS NOT NULL AND password_hash IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS twiggy.tokens(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid NOT NULL REFERENCES twiggy.accounts ON DELETE CASCADE,
 digest text UNIQUE NOT NULL, kind text NOT NULL CHECK(kind IN ('session','api','eval','genie')),
 expires_at timestamptz NOT NULL, revoked_at timestamptz, created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS token_owner ON twiggy.tokens(owner);
CREATE TABLE IF NOT EXISTS twiggy.orders(
 id text PRIMARY KEY, owner uuid NOT NULL REFERENCES twiggy.accounts ON DELETE CASCADE,
 confirmation_id text NOT NULL UNIQUE, snapshot jsonb NOT NULL, created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS order_owner ON twiggy.orders(owner,created_at DESC);
CREATE TABLE IF NOT EXISTS twiggy.audit_log(
 owner uuid REFERENCES twiggy.accounts ON DELETE CASCADE, tool text NOT NULL, outcome text NOT NULL,
 latency_ms int NOT NULL, created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS audit_owner ON twiggy.audit_log(owner,created_at);
CREATE TABLE IF NOT EXISTS twiggy.catalog(id text PRIMARY KEY, item jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS twiggy.group_links(
 digest text PRIMARY KEY, owner uuid NOT NULL REFERENCES twiggy.accounts ON DELETE CASCADE,
 expires_at timestamptz NOT NULL, created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS group_owner ON twiggy.group_links(owner);
CREATE TABLE IF NOT EXISTS twiggy.chat_locks(
 owner uuid PRIMARY KEY REFERENCES twiggy.accounts ON DELETE CASCADE,
 locked_until timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS twiggy.rate_limits(
 bucket text PRIMARY KEY, hits int NOT NULL, reset_at timestamptz NOT NULL);

ALTER TABLE twiggy.audit_log ADD COLUMN IF NOT EXISTS request_id uuid;
