-- Let automations fire when a new county signal (pillar event) is recorded.
ALTER TABLE ops.automation_rules DROP CONSTRAINT IF EXISTS automation_rules_trigger_code_check;
ALTER TABLE ops.automation_rules ADD CONSTRAINT automation_rules_trigger_code_check CHECK (trigger_code IN (
    'manual', 'batchleads_lead', 'podio_lead',
    'county_signal', 'signal_fc', 'signal_code', 'signal_tax', 'signal_prb', 'signal_vac', 'signal_expl'));
