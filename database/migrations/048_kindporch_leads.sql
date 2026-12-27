-- Leads from the KindPorch website (mykindporch.com) have their own source, so they are never counted with Elite Homes USA's own leads.
INSERT INTO ref.lead_sources (source_code, source_name, source_group, definition, assignment_rule, review_status, production_enabled, dictionary_version)
VALUES ('KINDPORCH', 'KindPorch', 'INTEGRATION', 'Homeowner request from the KindPorch website', 'Assigned only by the KindPorch website connection', 'APPROVED', TRUE, 'v1.0')
ON CONFLICT (source_code) DO NOTHING;
-- One KindPorch request is one lead, however many times it is sent.
CREATE UNIQUE INDEX IF NOT EXISTS leads_kindporch_id ON core.leads ((metadata->'kindporch'->>'id')) WHERE metadata->'kindporch'->>'id' IS NOT NULL;
