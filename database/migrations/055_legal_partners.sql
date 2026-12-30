-- Legal Partners (Alex's Legal Partner Network kit, pilot 7, Dec 30 2026): partner law firms, homeowner inquiries that HushHawk
-- receives first, referrals sent only to the firm the homeowner named, the firm's follow-ups, approved closing milestones and a
-- firm login that sees only its own referrals. Events and activity are append-only.

CREATE SCHEMA IF NOT EXISTS legal;

CREATE TABLE IF NOT EXISTS legal.firms (
    firm_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          TEXT NOT NULL UNIQUE CHECK (length(name) BETWEEN 2 AND 120),
    contact_name  TEXT,
    phone         TEXT,                    -- the firm's own office number
    email         TEXT,                    -- the firm's own address for notices
    campaign_line TEXT,                    -- the dedicated number on this firm's mail; it rings at HushHawk
    intake_email  TEXT,                    -- the dedicated address on this firm's mail and emails; it arrives at HushHawk
    status        TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Paused')),
    available     BOOLEAN NOT NULL DEFAULT true,   -- the firm is taking new referrals
    allow_mail    BOOLEAN NOT NULL DEFAULT false,  -- the firm approved its name on mail pieces
    allow_email   BOOLEAN NOT NULL DEFAULT false,  -- the firm approved its name on emails
    permission_at TIMESTAMPTZ,
    created_by    TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS legal.lead_ref_seq START 2601;

-- state: -2 withdrawn, -1 at HushHawk (not sent), 0 delivered, 1 acknowledged, 2 consultation scheduled, 3 client retained,
--        4 matter closed, 5 prior relationship flagged, 6 declined
CREATE TABLE IF NOT EXISTS legal.leads (
    lead_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ref           TEXT NOT NULL UNIQUE DEFAULT ('HH-' || nextval('legal.lead_ref_seq')),
    firm_id       UUID REFERENCES legal.firms(firm_id),
    name          TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    phone         TEXT,
    email         TEXT,
    source        TEXT NOT NULL,
    topic         TEXT,
    callback_pref TEXT,
    note          TEXT,                    -- HushHawk screening note; never shown to the firm
    legal_ok      BOOLEAN NOT NULL DEFAULT false,  -- the homeowner asked for a callback from this named firm
    elite_ok      BOOLEAN NOT NULL DEFAULT false,  -- the homeowner agreed to hear from Elite Homes about a purchase
    share_closing BOOLEAN NOT NULL DEFAULT false,  -- the homeowner agreed the firm may see closing milestones
    property_id   UUID REFERENCES core.properties(property_id) ON DELETE SET NULL,
    linked        BOOLEAN NOT NULL DEFAULT false,
    hold          BOOLEAN NOT NULL DEFAULT true,   -- needs screening before it can be sent
    state         SMALLINT NOT NULL DEFAULT -1 CHECK (state BETWEEN -2 AND 6),
    task          TEXT,
    due_date      DATE,
    owner         TEXT,
    thread_id     TEXT,                    -- the Communications conversation it came from, when there is one
    version       INTEGER NOT NULL DEFAULT 1,
    created_by    TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_legal_leads_firm ON legal.leads(firm_id, state);

CREATE TABLE IF NOT EXISTS legal.lead_events (
    event_id   BIGSERIAL PRIMARY KEY,
    lead_id    UUID NOT NULL REFERENCES legal.leads(lead_id) ON DELETE CASCADE,
    actor      TEXT NOT NULL,      -- HushHawk, Firm or Elite Homes USA
    by_name    TEXT,
    title      TEXT NOT NULL,
    at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_legal_events_lead ON legal.lead_events(lead_id, at);

-- Calls to a firm's campaign line. A call alone never sends a record; asked = the caller asked for the firm.
CREATE TABLE IF NOT EXISTS legal.calls (
    call_id    BIGSERIAL PRIMARY KEY,
    firm_id    UUID NOT NULL REFERENCES legal.firms(firm_id),
    caller     TEXT NOT NULL,
    asked      BOOLEAN NOT NULL DEFAULT false,
    lead_id    UUID REFERENCES legal.leads(lead_id) ON DELETE SET NULL,
    note       TEXT,
    at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by TEXT
);

-- One row per physical envelope with a firm's name on it.
CREATE TABLE IF NOT EXISTS legal.mail_pieces (
    piece_id   BIGSERIAL PRIMARY KEY,
    firm_id    UUID NOT NULL REFERENCES legal.firms(firm_id),
    address    TEXT NOT NULL,
    creative   TEXT NOT NULL,
    sent_on    DATE NOT NULL,
    status     TEXT NOT NULL DEFAULT 'Sent' CHECK (status IN ('Sent', 'In transit', 'Delivered', 'Returned')),
    piece_ref  TEXT,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_legal_mail_firm ON legal.mail_pieces(firm_id, sent_on);

CREATE TABLE IF NOT EXISTS legal.activity (
    activity_id BIGSERIAL PRIMARY KEY,
    firm_id     UUID REFERENCES legal.firms(firm_id),
    actor       TEXT NOT NULL,
    action      TEXT NOT NULL,
    at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_legal_activity_firm ON legal.activity(firm_id, at DESC);

-- A firm login is a HushHawk user tied to one firm. It can only reach that firm's portal.
ALTER TABLE core.users ADD COLUMN IF NOT EXISTS legal_firm_id UUID REFERENCES legal.firms(firm_id);
INSERT INTO core.roles (role_key, name, description, permissions, is_system) VALUES
    ('LAW_FIRM', 'Law Firm Partner', 'Partner law firm portal only: its own referrals, follow-ups and approved closing updates.', '[]', true)
ON CONFLICT (role_key) DO NOTHING;
