-- Equipment: 6 slots × 8 qualities. Vàng / Ngũ Sắc only via refining (enforced by the API: drops never roll them).
CREATE TABLE equipment (
  id           bigserial PRIMARY KEY,
  account_id   bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  slot         text NOT NULL CHECK (slot IN ('vu_khi','mu','giap','giay','day_chuyen','nhan')),
  quality      text NOT NULL CHECK (quality IN ('trang','luc','lam','tim','cam','do','vang','ngu_sac')),
  main         jsonb NOT NULL,
  subs         jsonb NOT NULL DEFAULT '[]',
  pet_id       bigint REFERENCES pets(id) ON DELETE SET NULL,
  refine_fails integer NOT NULL DEFAULT 0 CHECK (refine_fails >= 0),
  locked       boolean NOT NULL DEFAULT false,
  source       text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);
CREATE INDEX equipment_account ON equipment (account_id) WHERE deleted_at IS NULL;
-- one item per slot per Pet
CREATE UNIQUE INDEX equipment_pet_slot ON equipment (pet_id, slot) WHERE pet_id IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE refine_log (
  id           bigserial PRIMARY KEY,
  account_id   bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  equipment_id bigint NOT NULL REFERENCES equipment(id),
  step         text NOT NULL,
  chance_ppm   integer NOT NULL,
  fails_before integer NOT NULL,
  success      boolean NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refine_log_account ON refine_log (account_id, created_at DESC);
CREATE INDEX audit_log_target ON audit_log (target, created_at DESC);

-- Idempotency keys are claimed before the work runs (response NULL = in progress), so concurrent duplicates cannot both act.
ALTER TABLE idempotency ALTER COLUMN response DROP NOT NULL;
CREATE INDEX idempotency_created ON idempotency (created_at);
