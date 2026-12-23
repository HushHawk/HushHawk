-- Contacts: how likely a contact is to bring a deal, and the cadence for asking them for missing details.
-- The cadence is fixed when the first request goes out, so a sequence can never run past its own limit.
ALTER TABLE crm.seller_contacts ADD COLUMN IF NOT EXISTS opportunity text;
ALTER TABLE crm.seller_contacts ADD COLUMN IF NOT EXISTS info_ask_max integer;
ALTER TABLE crm.seller_contacts ADD COLUMN IF NOT EXISTS info_ask_gap_days integer;
DO $$ BEGIN
  ALTER TABLE crm.seller_contacts ADD CONSTRAINT seller_contacts_opportunity_check CHECK (opportunity IS NULL OR opportunity IN ('High', 'Medium', 'Low'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE crm.seller_contacts ADD CONSTRAINT seller_contacts_info_cadence_check CHECK ((info_ask_max IS NULL OR info_ask_max BETWEEN 1 AND 5) AND (info_ask_gap_days IS NULL OR info_ask_gap_days BETWEEN 1 AND 30));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
