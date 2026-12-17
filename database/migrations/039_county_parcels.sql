-- Phase 2: every parcel on a county's tax roll, read from the Florida statewide parcel data (FL DOR roll), with the signals
-- the roll itself shows and a lead score. Kept apart from core.properties: a county has hundreds of thousands of parcels, and only
-- the ones the team picks are added to Properties.
CREATE SCHEMA IF NOT EXISTS intel;

CREATE TABLE IF NOT EXISTS intel.county_parcels (
    county_code     TEXT NOT NULL,
    parcel_id       TEXT NOT NULL,
    address_line1   TEXT,
    city            TEXT,
    postal_code     TEXT,
    owner_name      TEXT,
    owner_mailing   TEXT,
    owner_state     TEXT,
    land_use_code   TEXT,
    property_type   TEXT,
    property_subtype TEXT,
    just_value      NUMERIC,
    homestead       BOOLEAN NOT NULL DEFAULT FALSE,
    year_built      INT,
    living_area     INT,
    lot_sqft        INT,
    last_sale_year  INT,
    last_sale_price NUMERIC,
    roll_year       INT,
    signals         TEXT[] NOT NULL DEFAULT '{}',
    reasons         TEXT[] NOT NULL DEFAULT '{}',
    score           INT NOT NULL DEFAULT 0,
    excluded        TEXT,              -- why the parcel is left out of lead lists (government, church...), or NULL
    on_roll         BOOLEAN NOT NULL DEFAULT TRUE,
    property_id     UUID,              -- set once the parcel is added to Properties
    first_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (county_code, parcel_id)
);
CREATE INDEX IF NOT EXISTS county_parcels_rank ON intel.county_parcels (county_code, score DESC) WHERE excluded IS NULL AND on_roll;
CREATE INDEX IF NOT EXISTS county_parcels_signals ON intel.county_parcels USING gin (signals);
CREATE INDEX IF NOT EXISTS county_parcels_zip ON intel.county_parcels (county_code, postal_code);

CREATE TABLE IF NOT EXISTS intel.county_pulls (
    pull_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    county_code TEXT NOT NULL,
    started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ,
    status      TEXT NOT NULL DEFAULT 'RUNNING',   -- RUNNING, DONE, FAILED
    expected    INT,
    rows_read   INT NOT NULL DEFAULT 0,
    error       TEXT,
    by_actor    TEXT
);
CREATE INDEX IF NOT EXISTS county_pulls_recent ON intel.county_pulls (county_code, started_at DESC);
