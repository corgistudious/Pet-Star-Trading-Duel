-- Đại Chiến Thú Cưng — initial schema. PostgreSQL 16. Every balance is a bigint with CHECK >= 0; every change goes
-- through a ledger row with a unique (account, asset, ref) so retries can never apply twice.
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TABLE accounts (
  id            bigserial PRIMARY KEY,
  email         citext NOT NULL UNIQUE,
  password_hash text NOT NULL,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'banned', 'deletion_requested')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  deletion_requested_at timestamptz
);

CREATE TABLE sessions (
  id            uuid PRIMARY KEY,
  account_id    bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  refresh_hash  bytea NOT NULL UNIQUE,
  device        text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_used_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz
);
CREATE INDEX sessions_account ON sessions(account_id) WHERE revoked_at IS NULL;

CREATE SEQUENCE character_uid_seq START 10000001;
CREATE TABLE characters (
  account_id     bigint PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  uid            bigint NOT NULL UNIQUE DEFAULT nextval('character_uid_seq'),
  name           text NOT NULL,
  name_key       text NOT NULL UNIQUE,
  gender         text NOT NULL CHECK (gender IN ('nam', 'nu')),
  level          int NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 999),
  exp            bigint NOT NULL DEFAULT 0 CHECK (exp >= 0),
  highest_stage  int NOT NULL DEFAULT 0 CHECK (highest_stage >= 0),
  highest_floor  int NOT NULL DEFAULT 0 CHECK (highest_floor >= 0),
  charm_owned    bigint NOT NULL DEFAULT 0,
  charm_social   bigint NOT NULL DEFAULT 0,
  best_team_power bigint NOT NULL DEFAULT 0,
  idle_claimed_at timestamptz NOT NULL DEFAULT now(),
  tutorial_step  int NOT NULL DEFAULT 0,
  followers      int NOT NULL DEFAULT 0 CHECK (followers >= 0),
  following      int NOT NULL DEFAULT 0 CHECK (following >= 0),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE wallets (
  account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  asset      text NOT NULL,                       -- BEAN, STAR, or an item id (enhance_stone, pet_shard, equip_shard_cam …)
  balance    bigint NOT NULL DEFAULT 0 CHECK (balance >= 0),
  PRIMARY KEY (account_id, asset)
);
CREATE TABLE ledger (
  id            bigserial PRIMARY KEY,
  account_id    bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  asset         text NOT NULL,
  delta         bigint NOT NULL CHECK (delta <> 0),
  balance_after bigint NOT NULL CHECK (balance_after >= 0),
  reason        text NOT NULL,
  ref           text NOT NULL,
  actor_admin   bigint,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, asset, ref)
);
CREATE INDEX ledger_account_time ON ledger(account_id, created_at DESC);

CREATE TABLE pets (
  id          bigserial PRIMARY KEY,
  account_id  bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  form_id     text NOT NULL,
  quality     text NOT NULL,
  aptitude    smallint NOT NULL CHECK (aptitude BETWEEN 50 AND 130),
  talents     jsonb NOT NULL DEFAULT '[]',
  level       int NOT NULL DEFAULT 1 CHECK (level >= 1),
  exp         bigint NOT NULL DEFAULT 0 CHECK (exp >= 0),
  stars       smallint NOT NULL DEFAULT 1 CHECK (stars BETWEEN 1 AND 12),
  enhance     smallint NOT NULL DEFAULT 0 CHECK (enhance BETWEEN 0 AND 50),
  awakened    boolean NOT NULL DEFAULT false,
  skill_level smallint NOT NULL DEFAULT 1 CHECK (skill_level BETWEEN 1 AND 10),
  intimacy    int NOT NULL DEFAULT 0 CHECK (intimacy >= 0),
  locked      boolean NOT NULL DEFAULT false,
  source      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);
CREATE INDEX pets_account ON pets(account_id) WHERE deleted_at IS NULL;

CREATE TABLE codex (
  account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  form_id    text NOT NULL,
  first_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, form_id)
);

CREATE TABLE egg_opens (
  id             uuid PRIMARY KEY,
  account_id     bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  egg_id         text NOT NULL,
  count          int NOT NULL CHECK (count BETWEEN 1 AND 10),
  config_version text NOT NULL,
  seed           bigint NOT NULL,
  results        jsonb NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX egg_opens_account ON egg_opens(account_id, created_at DESC);
CREATE TABLE egg_pity (
  account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  egg_id     text NOT NULL,
  since_high int NOT NULL DEFAULT 0 CHECK (since_high >= 0),
  PRIMARY KEY (account_id, egg_id)
);

CREATE TABLE teams (
  account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  mode       text NOT NULL CHECK (mode IN ('adventure', 'tower', 'arena_attack', 'arena_defense', 'boss')),
  slots      bigint[] NOT NULL,                  -- 6 entries, 0 = empty
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, mode),
  CHECK (array_length(slots, 1) = 6)
);

CREATE TABLE battles (
  id             uuid PRIMARY KEY,
  account_id     bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  mode           text NOT NULL,
  target         int NOT NULL,
  seed           bigint NOT NULL,
  team           jsonb NOT NULL,
  config_version text NOT NULL,
  engine_version text NOT NULL,
  winner         smallint,
  rounds         int NOT NULL,
  rewards        jsonb NOT NULL DEFAULT '{}',
  first_clear    boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX battles_account ON battles(account_id, created_at DESC);

CREATE TABLE idempotency (
  account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  key        text NOT NULL,
  route      text NOT NULL,
  response   jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, key)
);

CREATE TABLE follows (
  follower   bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  followee   bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower, followee),
  CHECK (follower <> followee)
);
CREATE INDEX follows_followee ON follows(followee);
CREATE TABLE likes (
  liker  bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  target bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day    date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (liker, target, day),
  CHECK (liker <> target)
);

CREATE TABLE audit_log (
  id         bigserial PRIMARY KEY,
  actor      text NOT NULL,
  action     text NOT NULL,
  target     text NOT NULL,
  data       jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
