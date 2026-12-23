-- Tax delinquency from the county tax collector's public "Delinquent Accounts" report. The report's terms do not allow automated
-- downloads, so a person exports the CSV and uploads it. Each account is kept with the upload that last listed it; an account a later
-- full upload no longer lists is marked cleared (paid or redeemed), never deleted. Matched parcels get the TAX signal in the lead finder.
CREATE TABLE IF NOT EXISTS intel.tax_imports (
    import_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    county_code TEXT NOT NULL,
    file_name   TEXT,
    started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ,
    status      TEXT NOT NULL DEFAULT 'RUNNING',   -- RUNNING, DONE, FAILED
    rows_read   INT NOT NULL DEFAULT 0,
    rows_kept   INT NOT NULL DEFAULT 0,             -- rows with a balance still owed
    rows_skipped INT NOT NULL DEFAULT 0,
    matched     INT,                                -- accounts matched to a parcel on the roll
    cleared     INT,                                -- accounts earlier uploads listed that this one does not
    total_owed  NUMERIC,
    error       TEXT,
    by_actor    TEXT
);
CREATE INDEX IF NOT EXISTS tax_imports_recent ON intel.tax_imports (county_code, started_at DESC);

CREATE TABLE IF NOT EXISTS intel.tax_delinquent (
    county_code    TEXT NOT NULL,
    account_key    TEXT NOT NULL,       -- account number, letters and digits only
    tax_year       INT NOT NULL DEFAULT 0,
    account_number TEXT,
    alternate_key  TEXT,
    balance        NUMERIC,
    total_tax      NUMERIC,
    balance_status TEXT,
    owner_name     TEXT,
    owner_address  TEXT,
    situs_address  TEXT,
    certificate_number TEXT,
    cert_status    TEXT,
    deed_status    TEXT,
    bankrupt       BOOLEAN,
    litigation     BOOLEAN,
    raw            JSONB NOT NULL,      -- the row exactly as the report gave it
    import_id      UUID,                -- the upload that last listed it
    first_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    cleared_at     TIMESTAMPTZ,         -- set when a later full upload no longer lists it
    PRIMARY KEY (county_code, account_key, tax_year)
);
CREATE INDEX IF NOT EXISTS tax_delinquent_open ON intel.tax_delinquent (county_code, account_key) WHERE cleared_at IS NULL;
