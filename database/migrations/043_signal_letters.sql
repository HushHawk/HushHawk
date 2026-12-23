-- Letters per signal: each of the 15 mail signals can have its own letter for Outreach 1, 2 and 3 (45 letters).
-- A letter with no signal (pillar_code NULL) is the general letter, used for any signal that has none of its own.
ALTER TABLE crm.mail_templates ADD COLUMN IF NOT EXISTS pillar_code TEXT;
ALTER TABLE crm.mail_templates DROP CONSTRAINT IF EXISTS mail_templates_pillar_check;
ALTER TABLE crm.mail_templates ADD CONSTRAINT mail_templates_pillar_check CHECK (pillar_code IS NULL OR (kind = 'LETTER' AND variant = 'A'));
DROP INDEX IF EXISTS crm.uq_mail_templates_active_variant;
CREATE UNIQUE INDEX IF NOT EXISTS uq_mail_templates_active_slot ON crm.mail_templates (touch, kind, variant, coalesce(pillar_code, '')) WHERE active;
-- Which letter each piece was printed with, so a run can mix signal letters.
ALTER TABLE core.direct_mail_pieces ADD COLUMN IF NOT EXISTS letter_template_id UUID REFERENCES crm.mail_templates(template_id);
