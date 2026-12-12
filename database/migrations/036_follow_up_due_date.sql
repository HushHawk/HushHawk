-- Follow-ups keep their own due date and attempt count, so snoozing and logging attempts are saved.
ALTER TABLE core.outreach_calls ADD COLUMN IF NOT EXISTS due_at DATE;
ALTER TABLE core.outreach_calls ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
