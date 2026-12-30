-- Legal Partners: a note HushHawk writes for the firm (the firm sees it), and inquiries captured automatically from a firm's
-- designated campaign line or intake email (held until staff confirm what the homeowner asked for).
ALTER TABLE legal.leads ADD COLUMN IF NOT EXISTS firm_note TEXT;
ALTER TABLE legal.leads ADD COLUMN IF NOT EXISTS captured BOOLEAN NOT NULL DEFAULT false;
