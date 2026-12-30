-- Foreclosure: the parties on each case, from the Duval Clerk's civil case file (plaintiff, defendants, their addresses and attorneys).
-- Replaced for a case and source each time that source sends the case again, so a later file is the current list.
CREATE TABLE IF NOT EXISTS fore.parties (
    id            BIGSERIAL PRIMARY KEY,
    case_id       TEXT NOT NULL REFERENCES fore.cases (case_id),
    source        TEXT NOT NULL,
    party_ref     TEXT,
    role          TEXT NOT NULL,
    name          TEXT NOT NULL,
    address_line1 TEXT,
    address_line2 TEXT,
    city          TEXT,
    state         TEXT,
    zip           TEXT,
    attorney      TEXT,
    batch_id      TEXT NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fore_parties_case ON fore.parties (case_id);
