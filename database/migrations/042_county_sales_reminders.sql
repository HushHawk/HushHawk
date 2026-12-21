-- Recent sales read from the county's own monthly sales file. The state roll is a yearly publication and holds almost no sale after
-- spring, so comps are built from these instead.
CREATE TABLE IF NOT EXISTS intel.county_sales (
    county_code TEXT NOT NULL,
    parcel_id   TEXT NOT NULL,
    book        TEXT NOT NULL DEFAULT '',
    page        TEXT NOT NULL DEFAULT '',
    sale_date   DATE NOT NULL,
    price       NUMERIC NOT NULL,
    load_id     UUID NOT NULL,
    PRIMARY KEY (county_code, parcel_id, book, page, sale_date)
);
CREATE TABLE IF NOT EXISTS intel.county_file_loads (
    load_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    county_code TEXT NOT NULL,
    kind        TEXT NOT NULL,               -- SALES or HOMES
    file_url    TEXT NOT NULL,
    file_date   DATE,
    newest_sale DATE,
    rows_kept   INT NOT NULL DEFAULT 0,
    status      TEXT NOT NULL DEFAULT 'RUNNING',   -- RUNNING, DONE, FAILED
    error       TEXT,
    started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS county_file_loads_recent ON intel.county_file_loads (county_code, kind, started_at DESC);
-- Bedrooms and bathrooms come from the county's building file.
ALTER TABLE intel.county_parcels ADD COLUMN IF NOT EXISTS bedrooms NUMERIC;
ALTER TABLE intel.county_parcels ADD COLUMN IF NOT EXISTS bathrooms NUMERIC;

-- Address suggestions while typing: county addresses are stored in capitals, matched from the start.
CREATE INDEX IF NOT EXISTS county_parcels_address ON intel.county_parcels (address_line1 text_pattern_ops);

-- A follow-up knows who does it and how to reach the contact.
ALTER TABLE core.outreach_calls ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE core.outreach_calls ADD COLUMN IF NOT EXISTS assigned_to TEXT;
ALTER TABLE core.tasks ADD COLUMN IF NOT EXISTS contact_email TEXT;
ALTER TABLE core.tasks ADD COLUMN IF NOT EXISTS contact_phone TEXT;

-- A bell notification can be for one person; NULL is for everyone, as before.
ALTER TABLE ops.notifications ADD COLUMN IF NOT EXISTS recipient TEXT;

-- Every reminder is claimed here before it is sent, so a restart never sends it twice.
CREATE TABLE IF NOT EXISTS ops.reminders_sent (
    reminder_key TEXT PRIMARY KEY,
    sent_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    result       JSONB
);
