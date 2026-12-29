-- Skip Hawk (Dec 29 layout from Alex's "Skip Hawk" kit): identity and relationship research on county parcels.
-- The deed owner, co-owners and possible links come from the county roll; everything the team adds or decides is stored here
-- with its source, observed date, review state and who did it. Decisions are never deleted: a new decision supersedes the old one.

CREATE SCHEMA IF NOT EXISTS crm;

-- People the team adds to a property file (relatives, co-owners, representatives). Pending until someone reviews the evidence.
CREATE TABLE IF NOT EXISTS crm.skip_people (
    person_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    county_code  TEXT NOT NULL,
    parcel_id    TEXT NOT NULL,
    full_name    TEXT NOT NULL,
    relation     TEXT NOT NULL,
    via_key      TEXT,                    -- the person this one connects through (NULL = straight to the owner)
    source       TEXT NOT NULL,
    reference    TEXT,
    evidence     TEXT,
    created_by   TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS skip_people_parcel ON crm.skip_people (county_code, parcel_id);

-- Review decisions on any link in a file (added people and possible links read from the roll). Latest row wins; older rows are the log.
CREATE TABLE IF NOT EXISTS crm.skip_decisions (
    id           BIGSERIAL PRIMARY KEY,
    county_code  TEXT NOT NULL,
    parcel_id    TEXT NOT NULL,
    person_key   TEXT NOT NULL,
    status       TEXT NOT NULL CHECK (status IN ('Documented', 'Pending', 'Rejected')),
    reason       TEXT NOT NULL,
    actor        TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS skip_decisions_parcel ON crm.skip_decisions (county_code, parcel_id, person_key, created_at DESC);

-- Phones, emails, websites and profiles the team records for a person in a file, each with where it came from and when it was seen.
CREATE TABLE IF NOT EXISTS crm.skip_contacts (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    county_code  TEXT NOT NULL,
    parcel_id    TEXT NOT NULL,
    person_key   TEXT NOT NULL,
    kind         TEXT NOT NULL,
    value        TEXT NOT NULL,
    norm         TEXT NOT NULL,
    source       TEXT NOT NULL,
    state        TEXT NOT NULL DEFAULT 'Reported' CHECK (state IN ('Reported', 'Historical', 'Candidate')),
    seen_on      DATE,
    removed_at   TIMESTAMPTZ,
    created_by   TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS skip_contacts_parcel ON crm.skip_contacts (county_code, parcel_id) WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS skip_contacts_norm ON crm.skip_contacts (norm) WHERE removed_at IS NULL;

-- The mailing address the team picked for each person, with the reason.
CREATE TABLE IF NOT EXISTS crm.skip_addresses (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    county_code  TEXT NOT NULL,
    parcel_id    TEXT NOT NULL,
    person_key   TEXT NOT NULL,
    street       TEXT NOT NULL,
    city         TEXT NOT NULL,
    source       TEXT NOT NULL,
    selected     BOOLEAN NOT NULL DEFAULT TRUE,
    created_by   TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS skip_addresses_parcel ON crm.skip_addresses (county_code, parcel_id, person_key);

CREATE TABLE IF NOT EXISTS crm.skip_notes (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    county_code  TEXT NOT NULL,
    parcel_id    TEXT NOT NULL,
    body         TEXT NOT NULL,
    created_by   TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS skip_notes_parcel ON crm.skip_notes (county_code, parcel_id, created_at DESC);

-- Parcels waiting for a trace. Traces run in BatchLeads from the exported file; done_at is set when results come back or someone closes it.
CREATE TABLE IF NOT EXISTS crm.skip_queue (
    county_code  TEXT NOT NULL,
    parcel_id    TEXT NOT NULL,
    added_by     TEXT NOT NULL,
    added_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    done_at      TIMESTAMPTZ,
    PRIMARY KEY (county_code, parcel_id)
);

-- Every change in Skip Hawk, newest first in Activity history.
CREATE TABLE IF NOT EXISTS crm.skip_events (
    id           BIGSERIAL PRIMARY KEY,
    county_code  TEXT NOT NULL,
    parcel_id    TEXT NOT NULL,
    action       TEXT NOT NULL,
    detail       TEXT,
    actor        TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS skip_events_recent ON crm.skip_events (created_at DESC);

-- Possible links: other parcels whose tax bill goes to the same mailing address.
CREATE INDEX IF NOT EXISTS county_parcels_mailing ON intel.county_parcels (county_code, owner_mailing) WHERE on_roll;
