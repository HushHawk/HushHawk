-- Migration 044: Contacts as a relationship hub.
-- A person keeps one record and can sit in several segments; companies are their own records with many contacts;
-- every outreach, reply and info request is kept in one dated history. Nothing existing is changed or reclassified here:
-- the old "Partner" type stays as it is and each contact is moved to Legal (or another segment) only when the team picks it.

ALTER TABLE crm.seller_contacts
    ADD COLUMN IF NOT EXISTS first_name TEXT,
    ADD COLUMN IF NOT EXISTS last_name TEXT,
    ADD COLUMN IF NOT EXISTS role TEXT,
    ADD COLUMN IF NOT EXISTS office_address TEXT,
    ADD COLUMN IF NOT EXISTS phone2 TEXT,
    ADD COLUMN IF NOT EXISTS email2 TEXT,
    ADD COLUMN IF NOT EXISTS extra_values JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS socials JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS segments TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS relationship_status TEXT,
    ADD COLUMN IF NOT EXISTS owner_name TEXT,
    ADD COLUMN IF NOT EXISTS next_follow_up DATE,
    ADD COLUMN IF NOT EXISTS photo TEXT,
    ADD COLUMN IF NOT EXISTS company_id TEXT,
    ADD COLUMN IF NOT EXISTS opted_out BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS crm.contact_companies (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    office_address TEXT,
    phone TEXT,
    email TEXT,
    website TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_contact_companies_name ON crm.contact_companies (lower(name));

DO $$ BEGIN
    ALTER TABLE crm.seller_contacts ADD CONSTRAINT seller_contacts_company_fk FOREIGN KEY (company_id) REFERENCES crm.contact_companies(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_seller_contacts_company ON crm.seller_contacts (company_id);

-- One dated history per contact. INBOUND rows are replies; OUTBOUND rows are outreach; NOTE rows are notes, links and tasks.
CREATE TABLE IF NOT EXISTS crm.contact_activity (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    contact_id TEXT NOT NULL REFERENCES crm.seller_contacts(id) ON DELETE CASCADE,
    at TIMESTAMPTZ NOT NULL DEFAULT now(),
    channel TEXT NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('OUTBOUND', 'INBOUND', 'NOTE')),
    kind TEXT,
    actor TEXT,
    note TEXT,
    outcome TEXT,
    deal_ref TEXT
);
CREATE INDEX IF NOT EXISTS idx_contact_activity_contact ON crm.contact_activity (contact_id, at DESC);

-- Companies already typed on contacts become company records, linked without copying anybody.
INSERT INTO crm.contact_companies (id, name)
SELECT 'co-' || md5(lower(trim(company))), min(trim(company))
FROM crm.seller_contacts WHERE coalesce(trim(company), '') <> ''
GROUP BY lower(trim(company))
ON CONFLICT DO NOTHING;
UPDATE crm.seller_contacts s SET company_id = c.id
FROM crm.contact_companies c
WHERE s.company_id IS NULL AND coalesce(trim(s.company), '') <> '' AND lower(c.name) = lower(trim(s.company));
