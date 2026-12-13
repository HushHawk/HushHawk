-- Direct Mail: a second letter version per touch (A/B test), saved target lists and follow-up switches.
ALTER TABLE crm.mail_templates ADD COLUMN IF NOT EXISTS variant TEXT NOT NULL DEFAULT 'A';
ALTER TABLE crm.mail_templates DROP CONSTRAINT IF EXISTS mail_templates_variant_check;
ALTER TABLE crm.mail_templates ADD CONSTRAINT mail_templates_variant_check CHECK (variant = 'A' OR (variant = 'B' AND kind = 'LETTER'));
DROP INDEX IF EXISTS crm.uq_mail_templates_active;
CREATE UNIQUE INDEX IF NOT EXISTS uq_mail_templates_active_variant ON crm.mail_templates (touch, kind, variant) WHERE active;
ALTER TABLE crm.mail_runs ADD COLUMN IF NOT EXISTS letter_b_template_id UUID REFERENCES crm.mail_templates(template_id);
ALTER TABLE core.direct_mail_pieces ADD COLUMN IF NOT EXISTS variant TEXT CHECK (variant IN ('A', 'B'));
ALTER TABLE crm.mail_settings ADD COLUMN IF NOT EXISTS followup JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS crm.mail_saved_lists (
    list_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       TEXT NOT NULL,
    touch      SMALLINT NOT NULL DEFAULT 1 CHECK (touch BETWEEN 1 AND 3),
    filters    JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mail_saved_lists_name ON crm.mail_saved_lists (lower(name));

-- Automations: a Yes/No condition and more than one action. The first action stays in action_code / action_text.
ALTER TABLE ops.automation_rules ADD COLUMN IF NOT EXISTS condition JSONB;
ALTER TABLE ops.automation_rules ADD COLUMN IF NOT EXISTS steps JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE ops.automation_rules ADD COLUMN IF NOT EXISTS else_steps JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE ops.automation_runs ADD COLUMN IF NOT EXISTS branch TEXT CHECK (branch IN ('yes', 'no'));
ALTER TABLE ops.automation_runs ADD COLUMN IF NOT EXISTS steps_done INTEGER;
