-- Properties page (Dec 28 layout): activity the team logs by hand, each person's favorites, and shared team collections.
-- Working numbers (status, repairs, after-repair value, condition), due diligence findings and a contact typed on the desk live in core.properties.metadata->'desk'.

CREATE TABLE IF NOT EXISTS crm.property_desk_entries (
    entry_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id  UUID NOT NULL REFERENCES core.properties(property_id) ON DELETE CASCADE,
    kind         TEXT NOT NULL CHECK (kind IN ('Email', 'Text', 'Call', 'Note')),
    direction    TEXT CHECK (direction IN ('Incoming', 'Outgoing', 'Logged')),
    person       TEXT,
    message      TEXT NOT NULL,
    happened_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by   TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS property_desk_entries_property ON crm.property_desk_entries (property_id, happened_at DESC);

CREATE TABLE IF NOT EXISTS crm.property_favorites (
    reader       TEXT NOT NULL,
    property_id  UUID NOT NULL REFERENCES core.properties(property_id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (reader, property_id)
);

CREATE TABLE IF NOT EXISTS crm.property_collections (
    collection_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          TEXT NOT NULL UNIQUE,
    property_ids  UUID[] NOT NULL DEFAULT '{}',
    created_by    TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
