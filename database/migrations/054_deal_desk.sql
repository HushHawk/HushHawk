-- Deal Analyzer (Alex's Auto Analyzer kit, Dec 29 2026): the team's saved analysis per property, workspace presets and comparable rules,
-- management review decisions and Deal Memory plans with recorded actuals. Decisions and actuals are append-only.

CREATE TABLE IF NOT EXISTS crm.deal_analyses (
    property_id  UUID PRIMARY KEY REFERENCES core.properties(property_id) ON DELETE CASCADE,
    data         JSONB NOT NULL,
    revision     INTEGER NOT NULL DEFAULT 1,
    updated_by   TEXT,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.deal_desk_settings (
    key          TEXT PRIMARY KEY CHECK (key IN ('presets', 'rules')),
    data         JSONB NOT NULL,
    version      INTEGER NOT NULL DEFAULT 1,
    updated_by   TEXT,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS crm.deal_reviews (
    review_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id  UUID NOT NULL REFERENCES core.properties(property_id) ON DELETE CASCADE,
    status       TEXT NOT NULL CHECK (status IN ('On hold', 'In review', 'Reviewed')),
    reviewer     TEXT NOT NULL,
    note         TEXT NOT NULL,
    checks       JSONB NOT NULL DEFAULT '[]',
    signature    TEXT NOT NULL,
    price        NUMERIC,
    hard_limit   NUMERIC,
    mode         SMALLINT NOT NULL,
    route        TEXT NOT NULL,
    created_by   TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deal_reviews_property ON crm.deal_reviews (property_id, created_at DESC);

CREATE TABLE IF NOT EXISTS crm.deal_memory (
    memory_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id  UUID NOT NULL REFERENCES core.properties(property_id) ON DELETE CASCADE,
    type         SMALLINT NOT NULL CHECK (type BETWEEN 0 AND 4),
    plan         JSONB NOT NULL,
    snapshot     JSONB NOT NULL,
    hard_limit   NUMERIC,
    created_by   TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deal_memory_property ON crm.deal_memory (property_id, created_at DESC);

CREATE TABLE IF NOT EXISTS crm.deal_memory_actuals (
    actual_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    memory_id    UUID NOT NULL REFERENCES crm.deal_memory(memory_id) ON DELETE CASCADE,
    data         JSONB NOT NULL,
    note         TEXT NOT NULL,
    created_by   TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deal_memory_actuals_memory ON crm.deal_memory_actuals (memory_id, created_at);
