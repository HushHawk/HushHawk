-- A county pull that stops part way (the state service times out) continues from the last parcel read instead of starting over.
ALTER TABLE intel.county_pulls ADD COLUMN IF NOT EXISTS last_object_id BIGINT NOT NULL DEFAULT 0;
ALTER TABLE intel.county_pulls ADD COLUMN IF NOT EXISTS chain_started_at TIMESTAMPTZ;
