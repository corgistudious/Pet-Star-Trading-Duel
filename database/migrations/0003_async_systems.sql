-- World boss (one per local day), async arena, expeditions, garden, academy, codex milestones. All timing uses server timestamps.
CREATE TABLE world_boss (
  id         text PRIMARY KEY,                 -- period, e.g. 2026-12-02
  form_id    text NOT NULL,
  max_hp     bigint NOT NULL CHECK (max_hp > 0),
  hp         bigint NOT NULL CHECK (hp >= 0),
  killed_by  bigint REFERENCES accounts(id),
  killed_at  timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE boss_damage (
  boss_id    text NOT NULL REFERENCES world_boss(id),
  account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  damage     bigint NOT NULL DEFAULT 0 CHECK (damage >= 0),
  attempts   integer NOT NULL DEFAULT 0,
  last_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (boss_id, account_id)
);
CREATE INDEX boss_damage_rank ON boss_damage (boss_id, damage DESC);
CREATE TABLE boss_claims (boss_id text NOT NULL, account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (boss_id, account_id, kind));

CREATE TABLE arena_profiles (
  account_id    bigint PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  rating        integer NOT NULL,
  season        integer NOT NULL,
  wins          integer NOT NULL DEFAULT 0,
  losses        integer NOT NULL DEFAULT 0,
  defense       jsonb,                         -- snapshot of the defense team (stats frozen when saved)
  defense_power bigint NOT NULL DEFAULT 0,
  attacks_day   date,
  attacks_used  integer NOT NULL DEFAULT 0
);
CREATE INDEX arena_rating ON arena_profiles (season, rating) WHERE defense IS NOT NULL;
CREATE TABLE arena_battles (
  id          uuid PRIMARY KEY,
  attacker    bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  defender    bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  seed        bigint NOT NULL,
  attack_team jsonb NOT NULL,
  defense_team jsonb NOT NULL,
  winner      smallint,
  delta       integer NOT NULL,
  engine_version text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX arena_battles_attacker ON arena_battles (attacker, created_at DESC);
CREATE INDEX arena_battles_defender ON arena_battles (defender, created_at DESC);

CREATE TABLE expeditions (
  id         bigserial PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  pet_ids    bigint[] NOT NULL,
  hours      smallint NOT NULL,
  reward     jsonb NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ends_at    timestamptz NOT NULL,
  claimed_at timestamptz
);
CREATE INDEX expeditions_active ON expeditions (account_id) WHERE claimed_at IS NULL;

CREATE TABLE garden_plots (
  account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  plot       smallint NOT NULL CHECK (plot BETWEEN 1 AND 12),
  crop       text NOT NULL,
  planted_at timestamptz NOT NULL,
  ready_at   timestamptz NOT NULL,
  watered    boolean NOT NULL DEFAULT false,
  PRIMARY KEY (account_id, plot)
);
CREATE TABLE academy (
  account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  branch     text NOT NULL,
  level      smallint NOT NULL CHECK (level BETWEEN 0 AND 100),
  PRIMARY KEY (account_id, branch)
);
CREATE TABLE codex_claims (account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, milestone integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (account_id, milestone));
ALTER TABLE characters ADD COLUMN IF NOT EXISTS titles text[] NOT NULL DEFAULT '{}';
ALTER TABLE characters ADD COLUMN IF NOT EXISTS title text;
