-- Missions, check-in, system mail, giftcodes, notices, home decoration, fashion, visits, interactions, blocks, admin accounts.
CREATE TABLE mission_progress (
  account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  period     text NOT NULL,                -- d:YYYY-MM-DD | w:YYYY-MM-DD (monday) | all
  mission_id text NOT NULL,
  progress   integer NOT NULL DEFAULT 0 CHECK (progress >= 0),
  target     integer NOT NULL DEFAULT 0,
  claimed_at timestamptz,
  PRIMARY KEY (account_id, period, mission_id)
);
CREATE TABLE checkins (account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, day date NOT NULL, PRIMARY KEY (account_id, day));

CREATE TABLE mail_broadcasts (
  id          bigserial PRIMARY KEY,
  title       text NOT NULL,
  body        text NOT NULL,
  items       jsonb NOT NULL DEFAULT '{}',
  starts_at   timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  created_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mail (
  id           bigserial PRIMARY KEY,
  account_id   bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  broadcast_id bigint REFERENCES mail_broadcasts(id),
  title        text NOT NULL,
  body         text NOT NULL,
  items        jsonb NOT NULL DEFAULT '{}',
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  read_at      timestamptz,
  claimed_at   timestamptz,
  deleted_at   timestamptz
);
CREATE INDEX mail_account ON mail (account_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX mail_broadcast_once ON mail (account_id, broadcast_id) WHERE broadcast_id IS NOT NULL;

CREATE TABLE giftcodes (
  code        text PRIMARY KEY,
  items       jsonb NOT NULL,
  max_uses    integer NOT NULL CHECK (max_uses > 0),
  used        integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  starts_at   timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  disabled    boolean NOT NULL DEFAULT false,
  created_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (used <= max_uses)
);
CREATE TABLE giftcode_redemptions (code text NOT NULL REFERENCES giftcodes(code), account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (code, account_id));
CREATE TABLE notices (id bigserial PRIMARY KEY, title text NOT NULL, body text NOT NULL, starts_at timestamptz NOT NULL DEFAULT now(), ends_at timestamptz NOT NULL, created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE home_layouts (account_id bigint PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE, layout jsonb NOT NULL DEFAULT '[]', showcase bigint[] NOT NULL DEFAULT '{}', version integer NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE characters ADD COLUMN IF NOT EXISTS home_level smallint NOT NULL DEFAULT 1;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS charm_home bigint NOT NULL DEFAULT 0;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS outfit text NOT NULL DEFAULT 'thuong_ngay';
ALTER TABLE characters ADD COLUMN IF NOT EXISTS best_pet_power bigint NOT NULL DEFAULT 0;

CREATE TABLE interactions (id bigserial PRIMARY KEY, account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, actor_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, kind text NOT NULL, day date NOT NULL DEFAULT current_date, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX interactions_account ON interactions (account_id, created_at DESC);
CREATE UNIQUE INDEX interactions_visit_daily ON interactions (account_id, actor_id, day) WHERE kind = 'visit';
CREATE TABLE blocks (account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, blocked_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (account_id, blocked_id));

-- Admin accounts are separate from player accounts.
CREATE TABLE admin_users (
  id            bigserial PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('owner','super_admin','admin','moderator','support')),
  mfa_secret    text,
  mfa_enabled   boolean NOT NULL DEFAULT false,
  disabled      boolean NOT NULL DEFAULT false,
  created_by    bigint REFERENCES admin_users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX admin_single_owner ON admin_users ((role)) WHERE role = 'owner';
CREATE TABLE admin_sessions (id uuid PRIMARY KEY, admin_id bigint NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE, device text NOT NULL, ip text, created_at timestamptz NOT NULL DEFAULT now(), last_seen timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, revoked_at timestamptz);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ban_reason text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS banned_until timestamptz;
CREATE INDEX ledger_recent ON ledger (created_at DESC);
