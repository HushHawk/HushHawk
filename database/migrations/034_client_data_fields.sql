-- Fields the client layout needs that were not stored anywhere yet.

-- Contracts (crm.deal_funnel): e-signature status, inspection deadline, the team member responsible, and buyer offers.
ALTER TABLE crm.deal_funnel
    ADD COLUMN IF NOT EXISTS signature JSONB,
    ADD COLUMN IF NOT EXISTS inspection_date DATE,
    ADD COLUMN IF NOT EXISTS assigned_to TEXT,
    ADD COLUMN IF NOT EXISTS offers JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Tasks: "Waiting On" and "Review" stages.
ALTER TABLE core.tasks DROP CONSTRAINT IF EXISTS tasks_status_check;
ALTER TABLE core.tasks ADD CONSTRAINT tasks_status_check
    CHECK (status IN ('PENDING', 'IN_PROGRESS', 'WAITING', 'REVIEW', 'COMPLETED', 'CANCELLED'));

-- Company expenses and marketing spend (campaign ROI, profit, EBITDA).
CREATE TABLE IF NOT EXISTS crm.company_expenses (
    expense_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    spent_on DATE NOT NULL,
    category TEXT NOT NULL,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    source TEXT,
    vendor TEXT,
    note TEXT,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_company_expenses_spent_on ON crm.company_expenses(spent_on);
