-- County Data Operations (Alex's County Intelligence layout, Dec 27 2026 kit).
-- Foreclosure and tax deed sales are kept apart from the signal events: a filing alone stays in the signal pipeline, and a property
-- joins the auction lists only once a sale date is confirmed. Every date change is kept, so a rescheduled sale shows both dates.
CREATE SCHEMA IF NOT EXISTS intel;

CREATE TABLE IF NOT EXISTS intel.county_auctions (
    sale_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    county_code        TEXT NOT NULL,
    property_id        UUID REFERENCES core.properties(property_id),
    parcel_id          TEXT,
    address            TEXT,
    sale_type          TEXT NOT NULL CHECK (sale_type IN ('FORECLOSURE', 'TAX_DEED')),
    case_number        TEXT,
    sale_date          DATE,
    previous_sale_date DATE,
    status             TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'RESCHEDULED', 'CANCELED', 'SOLD')),
    source_system      TEXT NOT NULL DEFAULT 'MANUAL',
    source_record_id   TEXT,
    source_url         TEXT,
    reminder_task_id   UUID,              -- the one follow-up reminder for this sale; a new date moves it, a cancel closes it
    created_by         TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Replaying the same source record never makes a second sale.
CREATE UNIQUE INDEX IF NOT EXISTS county_auctions_source ON intel.county_auctions (county_code, sale_type, source_system, source_record_id) WHERE source_record_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS county_auctions_upcoming ON intel.county_auctions (county_code, sale_date) WHERE status IN ('SCHEDULED', 'RESCHEDULED');
CREATE INDEX IF NOT EXISTS county_auctions_property ON intel.county_auctions (property_id);

CREATE TABLE IF NOT EXISTS intel.county_auction_changes (
    change_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id       UUID NOT NULL REFERENCES intel.county_auctions(sale_id) ON DELETE CASCADE,
    kind          TEXT NOT NULL CHECK (kind IN ('SCHEDULED', 'RESCHEDULED', 'CANCELED', 'SOLD')),
    previous_date DATE,
    new_date      DATE,
    note          TEXT,
    actor         TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS county_auction_changes_sale ON intel.county_auction_changes (sale_id, created_at);
CREATE INDEX IF NOT EXISTS county_auction_changes_recent ON intel.county_auction_changes (created_at DESC);

-- Who watches a property (per person) and whether the team has reviewed its latest changes.
CREATE TABLE IF NOT EXISTS ops.county_property_state (
    property_id   UUID PRIMARY KEY REFERENCES core.properties(property_id),
    watchers      TEXT[] NOT NULL DEFAULT '{}',
    reviewed_at   TIMESTAMPTZ,
    reviewed_by   TEXT,
    assigned_team TEXT,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Hawk Radar: one row per person per alert they have read. An alert is a signal event or a sale change.
CREATE TABLE IF NOT EXISTS ops.county_alert_reads (
    alert_key TEXT NOT NULL,
    reader    TEXT NOT NULL,
    read_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (alert_key, reader)
);
