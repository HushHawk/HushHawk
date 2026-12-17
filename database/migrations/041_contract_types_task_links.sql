-- Contracts keep the agreement type chosen when they were made (PSA, option, assignment, novation and the rest),
-- instead of guessing it from the stage. Older rows keep NULL and are shown as before (PSA, or Assignment from stage 10).
ALTER TABLE crm.deal_funnel ADD COLUMN IF NOT EXISTS contract_type TEXT;

-- A task can say what it is about and which deal it belongs to, so a deadline reminder set on a contract shows on that contract.
ALTER TABLE core.tasks ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE core.tasks ADD COLUMN IF NOT EXISTS deal_ref TEXT;
CREATE INDEX IF NOT EXISTS tasks_deal_ref_idx ON core.tasks (deal_ref) WHERE deal_ref IS NOT NULL;
