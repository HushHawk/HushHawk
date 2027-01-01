import { Router, urlencoded, raw as rawBody, text as textBody } from 'express';
import crypto from 'crypto';
import { db } from '../store/database.js';
import { pool, checkDatabaseHealth, withTransaction, audit, emitOutbox } from '../store/pgClient.js';
import { CrownKeyService } from '../services/crownkeyService.js';
import { EventService, HttpError } from '../services/eventService.js';
import { IdentityService } from '../services/identityService.js';
import { ConnectorService } from '../services/connectorService.js';
import { GraphService } from '../services/graphService.js';
import { ComplianceService } from '../services/complianceService.js';
import { CrmService } from '../services/crmService.js';
import { PodioService } from '../services/podioService.js';
import { typeByLabel, PROPERTY_TYPES } from '../services/propertyTypes.js';
import { processAdminAIQuery, getMissingDataAudit, SYSTEM_SECTIONS, callGenerativeLLM, aiModelConfigured, aiModelName } from '../services/aiService.js';
import { ESign, Ocr, CalendarSync, Zoom, TeamsLink, ConnectionHealth, integrationCapabilities } from '../services/integrationHub.js';
import { CalendarLinks } from '../services/calendarLinkService.js';
import { LeadImportService } from '../services/leadImportService.js';
import { StorageService } from '../services/storageService.js';
import * as CommFiles from '../services/commFiles.js';
import { Readable } from 'node:stream';
import { pipeline as pipelineStream } from 'node:stream/promises';
import { DirectMailTrackerService } from '../services/directMailTrackerService.js';
import { closingSteps, stepKeyOf, isFixedStep, stepNeedsBuyer, reachedStage, stageGroupOf } from '../services/closingSteps.js';
import * as InHouseMail from '../services/inHouseMailService.js';
import { SmrtPhoneService } from '../services/smrtPhoneService.js';
import { DealFunnelService } from '../services/dealFunnelService.js';
import { LeadDeskService } from '../services/leadDeskService.js';
import { OutreachActionsService } from '../services/outreachActionsService.js';
import { PodioSyncService, fetchPodioFile } from '../services/podioSyncService.js';
import { DeliveryService, podioDelivers, podioEmails, podioTexts } from '../services/deliveryService.js';
import { propertyFor, personContact, channelThread, sameRecipient, senders, detailsFor } from '../services/personConversation.js';
import { screenJunk } from '../services/junkScreen.js';
import { runCommFollowUps } from '../services/commFollowUp.js';
import { KindPorchService } from '../services/kindporchService.js';
import { MetaService, META_PLATFORMS } from '../services/metaService.js';
import { LeadClassifierService } from '../services/leadClassifierService.js';
import { CountyRollService } from '../services/countyRollService.js';
import { CountyParcelService, PARCEL_SIGNALS } from '../services/countyParcelService.js';
import { CountyIntelService } from '../services/countyIntelService.js';
import { PropertyDeskService } from '../services/propertyDeskService.js';
import { SkipHawkService } from '../services/skipHawkService.js';
import { ForeclosureService } from '../services/foreclosureService.js';
import { ClerkCivilService } from '../services/clerkCivilService.js';
import { PushService } from '../services/pushService.js';
import { TaxDelinquentService } from '../services/taxDelinquentService.js';
import { ParcelLookupService } from '../services/parcelLookupService.js';
import { BackupService } from '../services/backupService.js';
import { HealthService } from '../services/healthService.js';
import { CarrierDispatchService } from '../services/carrierDispatchService.js';
import { renderCrownKey, validateCrownKeyFormat, normalizeParcelMatch } from '../../../packages/crownkey/index.js';
import { RbacService, ALL_SECTIONS } from '../services/rbacService.js';
import { BatchLeadsService } from '../services/batchLeadsService.js';
import { AutomationService, DEFAULT_INACTIVE_DAYS } from '../services/automationService.js';
import { CompsService } from '../services/compsService.js';
import { CountyFilesService } from '../services/countyFilesService.js';
import { AppointmentService, composeMessage, easternInstant, cleanMinutes } from '../services/appointmentService.js';
import { Slack, SLACK_REMINDER_MINUTES } from '../services/slackService.js';
import { readable, isInternalAlert, alertDetails } from '../services/emailContent.js';
import { isAutomatedSender } from '../services/leadClassifierService.js';
import { teamMembers, nextOwner } from '../services/teamDirectory.js';
import { lookupRouter } from './lookupRoutes.js';
import { DealDeskService } from '../services/dealDeskService.js';
import { LegalPartnerService, LETTER_FILES, LETTER_DIR } from '../services/legalPartnerService.js';
import { fileURLToPath } from 'node:url';
import { requireSession, loginRateLimit, accountLocked, recordLoginFailure, clearLoginFailures, webhookUrl as signedWebhookUrl, publicWebhookUrl, actorName } from '../middleware/auth.js';

export const apiRouter = Router();

// Middleware: correlation ID
apiRouter.use((req, res, next) => {
    res.setHeader('X-HushHawk-Version', 'v1.0.0');
    res.setHeader('X-Canonical-Truth', 'PostgreSQL-AWS-RDS');
    next();
});

// Every route below requires a valid session unless it is public (health, login, mailer QR pages)
// or a webhook carrying the shared secret. See middleware/auth.js.
apiRouter.use(requireSession);
apiRouter.use(lookupRouter);

// ============================================================================
// 1. Health & System Overview
// ============================================================================
apiRouter.get('/health', async (req, res) => {
    const pgHealth = await checkDatabaseHealth();
    const checks = pgHealth.status === 'ONLINE' ? await HealthService.checks().catch(() => ({ degraded: false })) : { degraded: true };
    res.status(pgHealth.status === 'ONLINE' ? 200 : 503).json({
        status: pgHealth.status === 'ONLINE' ? 'ONLINE' : 'DEGRADED',
        platform: 'HushHawk A-to-Z Property Intelligence Platform',
        version: '1.0.0',
        canonical_db: `AWS-RDS-PostgreSQL (${pgHealth.status})`,
        db_details: { status: pgHealth.status },
        degraded: Boolean(checks.degraded),
        checks,
        time: new Date().toISOString(),
    });
});

// ============================================================================
// 2. Universal Search (Omnisearch): Postgres only
// ============================================================================
const likeTerm = q => `%${q.replace(/[\\%_]/g, m => `\\${m}`)}%`;

apiRouter.get('/search', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim();
        if (q.length < 2) return res.json({ query: q, total: 0, results: [] });
        const term = likeTerm(q);
        const tail = q.replace(/\D/g, ''), phoneTerm = tail.length >= 4 && /^[\d\s()+.-]+$/.test(q) ? `%${tail}%` : null;
        const [props, people, businesses, events, deals, contacts, buyers] = await Promise.all([
            pool.query(
                `SELECT DISTINCT p.*, c.county_code FROM core.properties p JOIN ref.counties c USING (county_id)
                 LEFT JOIN core.property_aliases a ON a.property_id = p.property_id
                 WHERE (c.county_code || '-' || p.parcel_raw) ILIKE $1 OR p.parcel_raw ILIKE $1 OR p.parcel_match ILIKE $1
                    OR p.address_line1 ILIKE $1 OR a.alias_parcel ILIKE $1 LIMIT 25`, [term]),
            pool.query(`SELECT person_id, full_name, primary_phone, primary_email, is_suppressed, (SELECT lead_id FROM core.leads l WHERE l.person_id = people.person_id ORDER BY created_at DESC LIMIT 1) AS lead_id FROM core.people
                        WHERE full_name ILIKE $1 OR primary_phone ILIKE $1 OR primary_email ILIKE $1 OR ($2::text IS NOT NULL AND regexp_replace(coalesce(primary_phone, ''), '\\D', '', 'g') LIKE $2) LIMIT 25`, [term, phoneTerm]),
            pool.query(`SELECT * FROM core.businesses WHERE legal_name ILIKE $1 OR registration_id ILIKE $1 LIMIT 25`, [term]),
            pool.query(
                `SELECT e.*, p.parcel_raw, c.county_code FROM core.pillar_events e JOIN core.properties p USING (property_id) JOIN ref.counties c ON c.county_id = p.county_id
                 WHERE e.case_reference ILIKE $1 OR e.external_event_id ILIKE $1
                    OR (c.county_code || '-' || p.parcel_raw || '-' || e.pillar_code || '-' || lpad(e.event_number::text, 3, '0')) ILIKE $1 LIMIT 25`, [term]),
            pool.query(`SELECT id, code, address, city, seller, buyer, milestone_index, property_id FROM crm.deal_funnel
                        WHERE address ILIKE $1 OR seller ILIKE $1 OR buyer ILIKE $1 OR code ILIKE $1 OR file_number ILIKE $1 ORDER BY updated_at DESC LIMIT 25`, [term]),
            pool.query(`SELECT id, seller_name, phone, email, property_address, contact_type FROM crm.seller_contacts
                        WHERE seller_name ILIKE $1 OR email ILIKE $1 OR property_address ILIKE $1 OR ($2::text IS NOT NULL AND regexp_replace(coalesce(phone, ''), '\\D', '', 'g') LIKE $2) ORDER BY updated_at DESC LIMIT 25`, [term, phoneTerm]),
            pool.query(`SELECT id, full_name, company, phone, email, location FROM crm.cash_buyers
                        WHERE full_name ILIKE $1 OR company ILIKE $1 OR email ILIKE $1 OR ($2::text IS NOT NULL AND regexp_replace(coalesce(phone, ''), '\\D', '', 'g') LIKE $2) ORDER BY updated_at DESC LIMIT 25`, [term, phoneTerm])
        ]);
        const enriched = await CrownKeyService.enrichProperties(props.rows);
        const results = [
            ...enriched.map(p => ({ type: 'PROPERTY', id: p.property_id, title: p.crownKeyBase, subtitle: [p.address_line1, p.city, p.postal_code].filter(Boolean).join(', '), data: p })),
            ...people.rows.map(x => ({ type: 'PERSON', id: x.person_id, title: x.full_name, subtitle: `${x.primary_phone || 'No phone'} · ${x.primary_email || 'No email'}`, badge: x.is_suppressed ? 'SUPPRESSED' : null, data: x })),
            ...businesses.rows.map(x => ({ type: 'BUSINESS', id: x.business_id, title: x.legal_name, subtitle: [x.registration_id && `Reg: ${x.registration_id}`, x.jurisdiction].filter(Boolean).join(' · '), data: x })),
            ...events.rows.map(x => ({ type: 'EVENT', id: x.event_id, title: `${x.pillar_code} · ${x.case_reference || x.external_event_id || 'event'}`, subtitle: `${x.event_status} · ${x.verification_status} · Parcel ${x.parcel_raw}`, data: x })),
            ...deals.rows.map(x => ({ type: 'CONTRACT', id: x.id, title: [x.address, x.city].filter(Boolean).join(', '), subtitle: [stageGroupOf(x.milestone_index).name, `Seller ${x.seller}`, x.buyer && x.buyer !== '—' ? `Buyer ${x.buyer}` : ''].filter(Boolean).join(' · '), data: x })),
            ...contacts.rows.map(x => ({ type: 'CONTACT', id: x.id, title: x.seller_name, subtitle: [x.contact_type || 'Contact', x.phone, x.email, x.property_address].filter(Boolean).join(' · '), data: x })),
            ...buyers.rows.map(x => ({ type: 'BUYER', id: x.id, title: x.full_name, subtitle: [x.company, x.phone, x.email].filter(Boolean).join(' · ') || 'Cash buyer', data: x }))
        ];
        res.json({ query: q, total: results.length, results });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// 3. CrownKey Reference API
// ============================================================================
apiRouter.post('/crownkey/render', (req, res) => {
    const { countyCode, parcelRaw, pillarCode, eventNumber, firstSourceCode } = req.body;
    res.json({ crownKey: renderCrownKey({ countyCode, parcelRaw, pillarCode, eventNumber, firstSourceCode }) });
});

// ============================================================================
// 4. Properties (Property 360): Postgres only
// ============================================================================
apiRouter.get('/properties', async (req, res) => {
    try {
        const { county, pillar, q } = req.query;
        const limit = Math.min(Number(req.query.limit) || 500, 2000);
        const offset = Number(req.query.offset) || 0;
        const params = [county || null, pillar || null, q ? likeTerm(String(q)) : null];
        const where = `WHERE ($1::text IS NULL OR c.county_code = $1)
                         AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM core.pillar_events e WHERE e.property_id = p.property_id AND e.pillar_code = $2))
                         AND ($3::text IS NULL OR p.parcel_raw ILIKE $3 OR p.address_line1 ILIKE $3 OR (c.county_code || '-' || p.parcel_raw) ILIKE $3)`;
        const [{ rows: [{ total }] }, { rows }] = await Promise.all([
            pool.query(`SELECT count(*)::int AS total FROM core.properties p JOIN ref.counties c USING (county_id) ${where}`, params),
            pool.query(`SELECT p.*, c.county_code, c.county_name FROM core.properties p JOIN ref.counties c USING (county_id) ${where}
                        ORDER BY p.created_at DESC LIMIT ${limit} OFFSET ${offset}`, params)
        ]);
        res.json({ total, properties: await CrownKeyService.enrichProperties(rows) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/properties/:id', async (req, res) => {
    try {
        let [prop] = await CrownKeyService.loadProperties('WHERE p.property_id = $1', [req.params.id]);
        if (!prop) return res.status(404).json({ error: 'Property not found' });
        // A property added since the last county load gets its bedrooms and bathrooms from the county record now.
        if ((prop.metadata?.bedrooms == null || prop.metadata?.bathrooms == null) && await CountyFilesService.fillProperties(prop.property_id)) [prop] = await CrownKeyService.loadProperties('WHERE p.property_id = $1', [req.params.id]);
        const [property, aliases, lineage, tasks] = await Promise.all([
            CrownKeyService.enrichProperty(prop),
            pool.query('SELECT * FROM core.property_aliases WHERE property_id = $1 ORDER BY created_at DESC', [prop.property_id]),
            pool.query('SELECT * FROM core.property_lineage WHERE predecessor_id = $1 OR successor_id = $1', [prop.property_id]),
            pool.query(`SELECT * FROM core.tasks WHERE linked_entity_type = 'PROPERTY' AND linked_entity_id = $1 ORDER BY created_at DESC`, [prop.property_id])
        ]);
        const evidence = await Promise.all(property.events.map(e => EventService.evidence(e.event_id).then(rows => rows.map(r => ({ ...r, event_id: e.event_id })))));
        res.json({ property, aliases: aliases.rows, lineage: lineage.rows, source_records: evidence.flat(), tasks: tasks.rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Owner and contact details for one property: the county owner of record plus every person linked through a lead.
apiRouter.get('/properties/:id/owner', async (req, res) => {
    try {
        if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'Invalid property.' });
        const { rows: [p] } = await pool.query('SELECT property_id, metadata FROM core.properties WHERE property_id = $1', [req.params.id]);
        if (!p) return res.status(404).json({ error: 'Property not found' });
        const { rows: people } = await pool.query(
            `SELECT DISTINCT ON (pe.person_id) pe.person_id, pe.full_name, pe.primary_phone, pe.primary_email, pe.phones, pe.emails, pe.mailing_address, to_jsonb(pe)->'metadata'->'relatives' AS relatives, l.created_at AS linked_at
             FROM core.leads l JOIN core.people pe ON pe.person_id = l.person_id WHERE l.property_id = $1 ORDER BY pe.person_id, l.created_at`, [p.property_id]);
        const contacts = people.map(r => ({
            personId: r.person_id, name: r.full_name, mailing: r.mailing_address || null,
            relatives: (Array.isArray(r.relatives) ? r.relatives : []).map(x => (typeof x === 'string' ? { name: x } : { name: x && (x.name || x.full_name), relation: x && (x.relation || x.relationship), phone: x && (x.phone || (Array.isArray(x.phones) ? x.phones[0] : null)) })).filter(x => x.name),
            phones: [...new Set([r.primary_phone, ...(Array.isArray(r.phones) ? r.phones.map(x => x && (x.formatted || x.raw || x.number || x)) : [])].filter(v => typeof v === 'string' && v.trim()))],
            emails: [...new Set([r.primary_email, ...(Array.isArray(r.emails) ? r.emails.map(x => x && (x.address || x.email || x)) : [])].filter(v => typeof v === 'string' && v.includes('@')))]
        }));
        // Somebody we already text or email about this property is a contact too, even before there is a lead.
        const { rows: talks } = await pool.query(
            `SELECT id, contact_name, contact_phone, contact_email FROM core.conversation_desk_threads WHERE (coalesce(contact_phone, '') <> '' OR coalesce(contact_email, '') <> '')
               AND (property_id = $1 OR lower(regexp_replace(trim(split_part(property_address, ',', 1)), '\\s+', ' ', 'g')) = (SELECT lower(regexp_replace(trim(split_part(nullif(address_line1, ''), ',', 1)), '\\s+', ' ', 'g')) FROM core.properties WHERE property_id = $1))
             ORDER BY last_message_at DESC LIMIT 10`, [p.property_id]);
        const tail = v => String(v || '').replace(/\D/g, '').slice(-10), low = v => String(v || '').toLowerCase();
        for (const t of talks) {
            if (isAutomatedSender(t.contact_email)) continue;
            const known = contacts.find(c => (t.contact_phone && c.phones.some(x => tail(x) === tail(t.contact_phone))) || (t.contact_email && c.emails.some(x => low(x) === low(t.contact_email))) || low(c.name) === low(t.contact_name));
            const to = known || { personId: t.id, name: t.contact_name, mailing: null, relatives: [], phones: [], emails: [] };
            if (t.contact_phone && !to.phones.some(x => tail(x) === tail(t.contact_phone))) to.phones.push(t.contact_phone);
            if (t.contact_email && !to.emails.some(x => low(x) === low(t.contact_email))) to.emails.push(t.contact_email);
            if (!known) contacts.push(to);
        }
        const meta = p.metadata || {};
        res.json({ ownerOfRecord: meta.county_owner_of_record || null, ownerMailing: meta.owner_mailing || null, rollCheckedAt: meta.roll_checked_at || null, contacts });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// County and permanent identity never change here. A corrected parcel keeps the old value as a searchable alias.
apiRouter.put('/properties/:id', async (req, res) => {
    const { id } = req.params;
    const { address_line1, city, state_code, postal_code, parcel_raw, assessed_value, property_type, legal_description, correction_reason } = req.body;
    try {
        const updated = await withTransaction(async client => {
            const { rows: [before] } = await client.query('SELECT * FROM core.properties WHERE property_id = $1 FOR UPDATE', [id]);
            if (!before) return null;
            let parcelRaw = null; let parcelMatch = null;
            if (parcel_raw && parcel_raw !== before.parcel_raw) {
                if (!correction_reason || !String(correction_reason).trim()) throw Object.assign(new Error('correction_reason is required when the parcel changes.'), { status: 400 });
                parcelRaw = String(parcel_raw).trim();
                parcelMatch = normalizeParcelMatch(parcelRaw);
                await client.query(
                    `INSERT INTO core.property_aliases (property_id, alias_parcel, alias_type, source, valid_to, correction_reason)
                     VALUES ($1,$2,'PREVIOUS_PARCEL',$3, now(), $4)`, [id, before.parcel_raw, actorName(req), String(correction_reason).trim()]);
            }
            const { rows: [row] } = await client.query(
                `UPDATE core.properties SET address_line1 = COALESCE($1, address_line1), city = COALESCE($2, city), state_code = COALESCE($3, state_code),
                   postal_code = COALESCE($4, postal_code), property_type = COALESCE($5, property_type), legal_description = COALESCE($6, legal_description),
                   assessed_value = COALESCE($7, assessed_value), parcel_raw = COALESCE($8, parcel_raw), parcel_match = COALESCE($9, parcel_match), updated_at = now()
                 WHERE property_id = $10 RETURNING *`,
                [address_line1 || null, city || null, state_code || null, postal_code || null, property_type || null, legal_description || null,
                 assessed_value === undefined || assessed_value === null || assessed_value === '' ? null : Number(assessed_value), parcelRaw, parcelMatch, id]);
            await audit(client, { actor: actorName(req), action: 'PROPERTY_UPDATED', entityType: 'PROPERTY', entityId: id, diff: { before: { parcel_raw: before.parcel_raw, address_line1: before.address_line1 }, after: { parcel_raw: row.parcel_raw, address_line1: row.address_line1 }, correction_reason } });
            await emitOutbox(client, { aggregateType: 'PROPERTY', aggregateId: id, eventType: 'PROPERTY_UPDATED', payload: {} });
            return row;
        });
        if (!updated) return res.status(404).json({ error: 'Property not found' });
        const [prop] = await CrownKeyService.loadProperties('WHERE p.property_id = $1', [id]);
        res.json(await CrownKeyService.enrichProperty(prop));
    } catch (err) {
        if (err.code === '23505') return res.status(409).json({ error: 'Another property in this county already has that parcel.' });
        res.status(err.status || 500).json({ error: err.message });
    }
});

// Building, site and sale facts the county roll does not carry (or that a visit corrected). An empty value clears the field.
const PROPERTY_FACTS = {
    bedrooms: [0, 100], bathrooms: [0, 100], living_area_sqft: [1, 1e7], lot_sqft: [1, 1e10], year_built: [1600, 2200], last_sale_price: [0, 1e10], loan_balance: [0, 1e10],
    condition: 80, construction: 80, parking: 80, zoning: 40, flood_zone: 40, last_sale_date: 'date', listed_on: 'date',
    repair_level: ['None', 'Light', 'Moderate', 'Heavy', 'Full Rehab']
};
apiRouter.patch('/properties/:id/facts', async (req, res) => {
    try {
        if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'Invalid property.' });
        const set = {}, clear = [];
        for (const [key, rule] of Object.entries(PROPERTY_FACTS)) {
            if (!req.body || !(key in req.body)) continue;
            const raw = String(req.body[key] ?? '').trim(), label = key.replace(/_/g, ' ');
            if (!raw) { clear.push(key); continue; }
            if (rule === 'date') {
                if (!/^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/.test(raw) || new Date(raw.length === 7 ? `${raw}-01` : raw) > new Date()) return res.status(400).json({ error: `Enter a past date for ${label}.` });
                set[key] = raw;
            } else if (typeof rule === 'number') set[key] = raw.slice(0, rule);
            else if (typeof rule[0] === 'string') { if (!rule.includes(raw)) return res.status(400).json({ error: `Choose a ${label} from the list.` }); set[key] = raw; }
            else {
                const n = Number(raw.replace(/[$,]/g, ''));
                if (!Number.isFinite(n) || n < rule[0] || n > rule[1]) return res.status(400).json({ error: `Enter a valid number for ${label}.` });
                set[key] = n;
            }
        }
        // Property type and subtype come from the shared list (services/propertyTypes.js); the type also goes in the property_type column.
        let typeColumn = null;
        if (req.body && ('property_class' in req.body || 'property_subtype' in req.body)) {
            const cls = String(req.body.property_class ?? '').trim(), sub = String(req.body.property_subtype ?? '').trim(), t = typeByLabel(cls);
            if (!cls) { clear.push('property_class', 'property_subtype'); }
            else {
                if (!t) return res.status(400).json({ error: 'Choose a property type from the list.' });
                if (sub && !t.subtypes.includes(sub)) return res.status(400).json({ error: `Choose a ${t.label} subtype from the list.` });
                set.property_class = t.label; typeColumn = t.label;
                if (sub) set.property_subtype = sub; else clear.push('property_subtype');
            }
        }
        if (!Object.keys(set).length && !clear.length) return res.status(400).json({ error: 'Nothing to save.' });
        const { rows: [row] } = await pool.query(
            `UPDATE core.properties SET metadata = (coalesce(metadata, '{}'::jsonb) || $2::jsonb) - $3::text[], property_type = COALESCE($4, property_type), updated_at = now() WHERE property_id = $1 RETURNING metadata, property_type`, [req.params.id, JSON.stringify(set), clear, typeColumn]);
        if (!row) return res.status(404).json({ error: 'Property not found' });
        await audit(pool, { actor: actorName(req), action: 'PROPERTY_FACTS_UPDATED', entityType: 'PROPERTY', entityId: req.params.id, diff: { set, cleared: clear } });
        res.json({ metadata: row.metadata, property_type: row.property_type });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// 4b. Property Photos (Secure S3 Upload & Metadata)
// ============================================================================
// Comparable sales and an ARV estimate from real nearby sales on the county roll. Nothing is estimated unless at least three comparables exist.
apiRouter.get('/properties/:propertyId/comps', async (req, res) => {
    try {
        const out = await CompsService.forProperty(req.params.propertyId, { refresh: Boolean(req.query.refresh) });
        if (!out) return res.status(404).json({ error: 'Property not found.' });
        res.json(out);
    } catch (err) {
        res.status(502).json({ error: `Comparable sales are unavailable right now: ${err.message}` });
    }
});

apiRouter.get('/properties/:propertyId/photos', async (req, res) => {
    const { propertyId } = req.params;
    try {
        const { rows } = await pool.query(
            `SELECT id, property_id, filename, original_filename, file_size_bytes, mime_type,
                    tag, caption, description, photo_date, data_url, storage_provider, object_key,
                    uploaded_by, status, created_at
             FROM core.property_photos
             WHERE property_id = $1
             ORDER BY photo_date DESC, created_at DESC`,
            [propertyId]
        );
        res.json({ total: rows.length, photos: rows });
    } catch (err) {
        console.error('[Photos GET Error]', err.message);
        res.json({ total: 0, photos: [] });
    }
});

// ============================================================================
// 4b. Storage & S3 Vault Endpoints
// ============================================================================

// S3 Storage Configuration status
apiRouter.get('/storage/config', (req, res) => {
    res.json(StorageService.getConfig());
});

// General S3 Presigned Upload Authorization URL
apiRouter.post('/storage/upload-url', async (req, res) => {
    const { entity_type = 'general', entity_id, category = 'attachments', filename, content_type, file_size_bytes } = req.body;
    if (!filename) return res.status(400).json({ error: 'filename is required' });

    try {
        const presigned = await StorageService.getPresignedUploadUrl({
            entityType: entity_type,
            entityId: entity_id,
            category,
            filename,
            contentType: content_type || 'application/octet-stream',
            fileSizeBytes: file_size_bytes || 0
        });
        res.json(presigned);
    } catch (err) {
        console.error('[Storage Upload URL Error]', err.message);
        res.status(400).json({ error: err.message });
    }
});

// S3 Presigned Upload Authorization URL for Property Photos
apiRouter.post('/properties/:propertyId/photos/upload-url', async (req, res) => {
    const { propertyId } = req.params;
    const { filename, content_type = 'image/jpeg', file_size_bytes = 0 } = req.body;
    if (!filename) return res.status(400).json({ error: 'filename is required' });

    try {
        const presigned = await StorageService.getPresignedUploadUrl({
            entityType: 'properties',
            entityId: propertyId,
            category: 'photos',
            filename,
            contentType: content_type,
            fileSizeBytes: file_size_bytes
        });
        res.json(presigned);
    } catch (err) {
        console.error('[Photo Upload URL Error]', err.message);
        res.status(400).json({ error: err.message });
    }
});

// S3 Presigned Download/View URL for Property Photos
apiRouter.get('/properties/:propertyId/photos/:photoId/download-url', async (req, res) => {
    const { propertyId, photoId } = req.params;
    try {
        const { rows } = await pool.query(
            `SELECT id, property_id, filename, object_key, storage_provider FROM core.property_photos WHERE id = $1 AND property_id = $2`,
            [photoId, propertyId]
        );
        if (rows.length === 0) return res.status(404).json({ error: 'Photo not found' });

        const photo = rows[0];
        const objectKey = photo.object_key || `properties/${propertyId}/photos/${photo.filename}`;
        const presigned = await StorageService.getPresignedDownloadUrl({ objectKey });
        res.json({
            ...presigned,
            photo_id: photo.id,
            filename: photo.filename
        });
    } catch (err) {
        console.error('[Photo Download URL Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/properties/:propertyId/photos', async (req, res) => {
    const { propertyId } = req.params;
    const {
        filename,
        original_filename,
        file_size_bytes,
        mime_type,
        tag,
        caption,
        description,
        photo_date,
        data_url,
        object_key,
        storage_provider = 'S3',
        uploaded_by = 'HushHawk Staff',
        status = 'UPLOADED'
    } = req.body;

    if (!filename) return res.status(400).json({ error: 'filename is required' });

    const hasPhotoContent = typeof data_url === 'string' && /^data:[^,]+;base64,/.test(data_url);
    if (data_url && !hasPhotoContent) return res.status(400).json({ error: 'Invalid photo content.' });
    if (!hasPhotoContent && !object_key) return res.status(400).json({ error: 'Photo content or an uploaded object key is required.' });

    const safeKey = (hasPhotoContent ? null : object_key) || StorageService.buildObjectKey({
        entityType: 'properties',
        entityId: propertyId,
        category: 'photos',
        filename
    });

    if (hasPhotoContent) {
        const buffer = Buffer.from(data_url.slice(data_url.indexOf(',') + 1), 'base64');
        if (!buffer.length) return res.status(400).json({ error: 'The photo file is empty.' });
        try {
            await StorageService.uploadBuffer({
                objectKey: safeKey,
                buffer,
                contentType: mime_type || 'image/jpeg',
                requireStorage: true
            });
        } catch (error) {
            console.error('[Property photo storage unavailable]', error.name);
            return res.status(503).json({ error: 'Photo storage is unavailable. Try again later.' });
        }
    }

    try {
        const { rows } = await pool.query(
            `INSERT INTO core.property_photos
              (property_id, filename, original_filename, file_size_bytes, mime_type, tag, caption, description, photo_date, data_url, storage_provider, object_key, uploaded_by, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
             RETURNING *`,
            [
                propertyId,
                filename,
                original_filename || filename,
                file_size_bytes || 0,
                mime_type || 'image/jpeg',
                tag || 'General',
                caption || description || null,
                description || caption || null,
                photo_date || new Date().toISOString().split('T')[0],
                data_url || null,
                storage_provider,
                safeKey,
                uploaded_by,
                status
            ]
        );

        // Mirror automatically into core.vault_files for centralized Media Vault visibility
        await pool.query(
            `INSERT INTO core.vault_files
              (filename, original_filename, file_size_bytes, mime_type, category, tag, description, object_key, storage_provider, data_url, linked_property_id, uploaded_by)
             VALUES ($1, $2, $3, $4, 'Photos', $5, $6, $7, $8, $9, $10, $11)
             ON CONFLICT DO NOTHING`,
            [
                filename,
                original_filename || filename,
                file_size_bytes || 0,
                mime_type || 'image/jpeg',
                tag || 'General',
                caption || description || null,
                safeKey,
                storage_provider,
                data_url || null,
                propertyId,
                uploaded_by
            ]
        ).catch(e => console.warn('[Vault Mirror Warn]', e.message));

        db.logAudit({
            actor: uploaded_by || 'USER_WEB',
            action: 'PHOTO_UPLOADED_S3',
            entityType: 'PROPERTY_PHOTO',
            entityId: rows[0].id,
            redactedDiff: { property_id: propertyId, filename, object_key: safeKey, storage_provider: 'S3' }
        });
        db.persist();

        res.status(201).json(rows[0]);
    } catch (err) {
        console.error('[Photos POST Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

apiRouter.delete('/properties/:propertyId/photos/:photoId', async (req, res) => {
    const { propertyId, photoId } = req.params;
    try {
        const { rows } = await pool.query(
            `SELECT object_key FROM core.property_photos WHERE id = $1 AND property_id = $2`,
            [photoId, propertyId]
        );
        if (rows.length > 0 && rows[0].object_key) {
            await StorageService.deleteObject({ objectKey: rows[0].object_key }).catch(e => console.warn('[S3 Delete Warn]', e.message));
            await pool.query(`DELETE FROM core.vault_files WHERE object_key = $1`, [rows[0].object_key]).catch(e => console.warn('[Vault Delete Mirror Warn]', e.message));
        }

        await pool.query(
            `DELETE FROM core.property_photos WHERE id = $1 AND property_id = $2`,
            [photoId, propertyId]
        );
        res.json({ success: true });
    } catch (err) {
        console.error('[Photos DELETE Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// 4c. Property Documents & S3 Storage
// ============================================================================
apiRouter.get('/properties/:propertyId/documents', async (req, res) => {
    const { propertyId } = req.params;
    try {
        const { rows } = await pool.query(
            `SELECT * FROM core.property_documents WHERE property_id = $1 ORDER BY created_at DESC`,
            [propertyId]
        );
        res.json({ total: rows.length, documents: rows });
    } catch (err) {
        console.error('[Documents GET Error]', err.message);
        res.json({ total: 0, documents: [] });
    }
});

// S3 Presigned Upload Authorization URL for Property Documents
apiRouter.post('/properties/:propertyId/documents/upload-url', async (req, res) => {
    const { propertyId } = req.params;
    const { filename, content_type = 'application/pdf', file_size_bytes = 0 } = req.body;
    if (!filename) return res.status(400).json({ error: 'filename is required' });

    try {
        const presigned = await StorageService.getPresignedUploadUrl({
            entityType: 'properties',
            entityId: propertyId,
            category: 'documents',
            filename,
            contentType: content_type,
            fileSizeBytes: file_size_bytes
        });
        res.json(presigned);
    } catch (err) {
        console.error('[Document Upload URL Error]', err.message);
        res.status(400).json({ error: err.message });
    }
});

// S3 Presigned Download/View URL for Property Documents (supports ?disposition=inline or ?disposition=attachment)
apiRouter.get(['/properties/:propertyId/documents/:docId/download-url', '/properties/:propertyId/documents/:docId/preview-url'], async (req, res) => {
    const { propertyId, docId } = req.params;
    const disposition = req.query.disposition || (req.path.includes('preview-url') ? 'inline' : 'inline');
    try {
        const { rows } = await pool.query(
            `SELECT id, property_id, title, category, filename, object_key, storage_provider, data_url, mime_type, file_size_bytes FROM core.property_documents WHERE id = $1 AND property_id = $2`,
            [docId, propertyId]
        );
        if (rows.length === 0) return res.status(404).json({ error: 'Document not found' });

        const doc = rows[0];
        const objectKey = doc.object_key || `properties/${propertyId}/documents/${doc.filename || 'document.pdf'}`;
        const presigned = await StorageService.getPresignedDownloadUrl({
            objectKey,
            filename: doc.filename,
            disposition,
            contentType: doc.mime_type || (doc.filename && doc.filename.endsWith('.pdf') ? 'application/pdf' : undefined)
        });
        res.json({
            ...presigned,
            doc_id: doc.id,
            title: doc.title,
            filename: doc.filename,
            category: doc.category,
            file_size_bytes: doc.file_size_bytes,
            data_url: doc.data_url,
            mime_type: doc.mime_type
        });
    } catch (err) {
        console.error('[Document Download URL Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/properties/:propertyId/documents', async (req, res) => {
    const { propertyId } = req.params;
    const {
        title,
        category,
        filename,
        file_size_bytes,
        mime_type,
        data_url,
        object_key,
        storage_provider = 'S3',
        uploaded_by = 'HushHawk Staff',
        status = 'UPLOADED'
    } = req.body;

    if (!title && !filename) return res.status(400).json({ error: 'Title or filename is required' });

    const safeFilename = filename || title || 'document.pdf';
    const safeKey = object_key || StorageService.buildObjectKey({
        entityType: 'properties',
        entityId: propertyId,
        category: 'documents',
        filename: safeFilename
    });

    try {
        const { rows } = await pool.query(
            `INSERT INTO core.property_documents
              (property_id, title, category, filename, file_size_bytes, mime_type, data_url, storage_provider, object_key, uploaded_by, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             RETURNING *`,
            [
                propertyId,
                title || safeFilename,
                category || 'Other',
                safeFilename,
                file_size_bytes || 0,
                mime_type || (safeFilename.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream'),
                data_url || null,
                storage_provider,
                safeKey,
                uploaded_by,
                status
            ]
        );

        // Upload buffer to S3 Private Vault if base64 data_url is supplied
        if (data_url && typeof data_url === 'string' && data_url.includes('base64,')) {
            try {
                const base64Data = data_url.split('base64,')[1];
                const buffer = Buffer.from(base64Data, 'base64');
                await StorageService.uploadBuffer({
                    objectKey: safeKey,
                    buffer,
                    contentType: mime_type || 'application/pdf',
                    metadata: {
                        propertyId,
                        category: category || 'Documents',
                        uploadedBy: uploaded_by
                    }
                });
            } catch (s3Err) {
                console.warn('[Property Document S3 Buffer Upload Warn]', s3Err.message);
            }
        }

        // Mirror automatically into core.vault_files for centralized Media Vault visibility
        await pool.query(
            `INSERT INTO core.vault_files
              (filename, original_filename, file_size_bytes, mime_type, category, tag, description, object_key, storage_provider, data_url, linked_property_id, uploaded_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             ON CONFLICT DO NOTHING`,
            [
                safeFilename,
                safeFilename,
                file_size_bytes || 0,
                mime_type || 'application/pdf',
                category || 'Documents',
                'Property Document',
                title || safeFilename,
                safeKey,
                storage_provider,
                data_url || null,
                propertyId,
                uploaded_by
            ]
        ).catch(e => console.warn('[Vault Mirror Warn]', e.message));

        db.logAudit({
            actor: uploaded_by || 'USER_WEB',
            action: 'DOCUMENT_UPLOADED_S3',
            entityType: 'PROPERTY_DOCUMENT',
            entityId: rows[0].id,
            redactedDiff: { property_id: propertyId, title: title || safeFilename, object_key: safeKey, storage_provider: 'S3' }
        });
        db.persist();

        res.status(201).json(rows[0]);
    } catch (err) {
        console.error('[Documents POST Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

apiRouter.delete('/properties/:propertyId/documents/:docId', async (req, res) => {
    const { propertyId, docId } = req.params;
    try {
        const { rows } = await pool.query(
            `SELECT object_key FROM core.property_documents WHERE id = $1 AND property_id = $2`,
            [docId, propertyId]
        );
        if (rows.length > 0 && rows[0].object_key) {
            await StorageService.deleteObject({ objectKey: rows[0].object_key }).catch(e => console.warn('[S3 Delete Warn]', e.message));
            await pool.query(`DELETE FROM core.vault_files WHERE object_key = $1`, [rows[0].object_key]).catch(e => console.warn('[Vault Delete Mirror Warn]', e.message));
        }

        await pool.query(
            `DELETE FROM core.property_documents WHERE id = $1 AND property_id = $2`,
            [docId, propertyId]
        );
        res.json({ success: true });
    } catch (err) {
        console.error('[Documents DELETE Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// 4d. Central Media & File Vault (Hybrid S3 & RDS Storage)
// ============================================================================

// 1. Get Vault Configuration
apiRouter.get('/vault/config', (req, res) => {
    const allowed = [
        'Photos',
        'Documents',
        'Contracts',
        'Inspections',
        'Marketing',
        'Blueprints',
        'Title & Escrow',
        'Receipts'
    ];
    res.json({
        ok: true,
        storage: StorageService.getConfig(),
        allowedCategories: allowed,
        categories: allowed
    });
});

// 2. Vault Presigned Upload URL
apiRouter.post('/vault/upload-url', async (req, res) => {
    const { filename, content_type, file_size_bytes = 0, category = 'files' } = req.body || {};
    if (!filename) return res.status(400).json({ error: 'filename is required' });

    try {
        const presigned = await StorageService.getPresignedUploadUrl({
            entityType: 'vault',
            entityId: 'admin',
            category: category.toLowerCase().replace(/[^a-z0-9]/g, '-'),
            filename,
            contentType: content_type || 'application/octet-stream',
            fileSizeBytes: file_size_bytes
        });
        res.json(presigned);
    } catch (err) {
        console.error('[Vault Upload URL Error]', err.message);
        res.status(400).json({ error: err.message });
    }
});

// 3. List All Vault Files & Photos
apiRouter.get('/vault/files', async (req, res) => {
    try {
        const { type, category, q, property_id } = req.query;
        let queryStr = `
            SELECT 
                v.id,
                v.filename,
                v.original_filename,
                v.file_size_bytes,
                v.mime_type,
                v.category,
                v.tag,
                v.description,
                v.object_key,
                v.storage_provider,
                v.data_url,
                v.linked_property_id,
                v.uploaded_by,
                v.created_at,
                v.updated_at,
                p.address_line1 as property_address,
                p.city as property_city,
                p.state_code as property_state,
                p.postal_code as property_zip,
                p.parcel_raw as property_parcel
            FROM core.vault_files v
            LEFT JOIN core.properties p ON v.linked_property_id = p.property_id
            WHERE 1=1
        `;
        const params = [];

        if (property_id) {
            params.push(property_id);
            queryStr += ` AND v.linked_property_id = $${params.length}`;
        }
        if (category && category !== 'All') {
            params.push(category);
            queryStr += ` AND v.category = $${params.length}`;
        }
        if (type === 'photos') {
            queryStr += ` AND v.mime_type LIKE 'image/%'`;
        } else if (type === 'documents') {
            queryStr += ` AND (v.mime_type NOT LIKE 'image/%' OR v.category IN ('Documents', 'Contracts', 'Title & Escrow', 'Blueprints'))`;
        }
        if (q) {
            params.push(`%${q.toLowerCase()}%`);
            queryStr += ` AND (
                LOWER(v.filename) LIKE $${params.length} OR
                LOWER(COALESCE(v.original_filename, '')) LIKE $${params.length} OR
                LOWER(COALESCE(v.description, '')) LIKE $${params.length} OR
                LOWER(COALESCE(v.tag, '')) LIKE $${params.length} OR
                LOWER(COALESCE(p.address_line1, '')) LIKE $${params.length}
            )`;
        }

        queryStr += ` ORDER BY v.created_at DESC`;

        const { rows } = await pool.query(queryStr, params);
        res.json({ total: rows.length, files: rows });
    } catch (err) {
        console.error('[Vault GET Files Error]', err.message);
        res.json({ total: 0, files: [] });
    }
});

// 4. Register Uploaded Vault File
apiRouter.post('/vault/files', async (req, res) => {
    const {
        filename,
        original_filename,
        file_size_bytes = 0,
        mime_type = 'application/octet-stream',
        category = 'Photos',
        tag = 'General',
        description,
        object_key,
        storage_provider = 'S3',
        data_url,
        linked_property_id,
        uploaded_by = 'Main Administrator'
    } = req.body || {};

    if (!filename) return res.status(400).json({ error: 'filename is required' });

    const safeKey = object_key || StorageService.buildObjectKey({
        entityType: 'vault',
        entityId: 'admin',
        category: category.toLowerCase().replace(/[^a-z0-9]/g, '-'),
        filename
    });

    try {
        const { rows } = await pool.query(
            `INSERT INTO core.vault_files
              (filename, original_filename, file_size_bytes, mime_type, category, tag, description, object_key, storage_provider, data_url, linked_property_id, uploaded_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             RETURNING *`,
            [
                filename,
                original_filename || filename,
                file_size_bytes,
                mime_type,
                category,
                tag,
                description || null,
                safeKey,
                storage_provider,
                data_url || null,
                linked_property_id || null,
                uploaded_by
            ]
        );

        const newFile = rows[0];

        // If binary base64 data_url is supplied, persist directly into AWS S3 Private Vault buffer
        if (data_url && typeof data_url === 'string' && data_url.includes('base64,')) {
            try {
                const base64Data = data_url.split('base64,')[1];
                const buffer = Buffer.from(base64Data, 'base64');
                await StorageService.uploadBuffer({
                    objectKey: safeKey,
                    buffer,
                    contentType: mime_type,
                    metadata: {
                        category,
                        uploadedBy: uploaded_by || 'Main Administrator',
                        originalFilename: original_filename || filename
                    }
                });
            } catch (s3Err) {
                console.warn('[Vault S3 Buffer Persist Warn]', s3Err.message);
            }
        }

        // If linked to a property, mirror into property_photos or property_documents
        if (linked_property_id) {
            if (mime_type.startsWith('image/')) {
                await pool.query(
                    `INSERT INTO core.property_photos
                      (property_id, filename, original_filename, file_size_bytes, mime_type, tag, caption, data_url, storage_provider, object_key, uploaded_by, status)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'UPLOADED')
                     ON CONFLICT DO NOTHING`,
                    [
                        linked_property_id,
                        filename,
                        original_filename || filename,
                        file_size_bytes,
                        mime_type,
                        tag,
                        description || original_filename,
                        data_url || null,
                        storage_provider,
                        safeKey,
                        uploaded_by
                    ]
                ).catch(e => console.warn('[Property Photo Mirror Warn]', e.message));
            } else {
                await pool.query(
                    `INSERT INTO core.property_documents
                      (property_id, title, category, filename, file_size_bytes, mime_type, data_url, storage_provider, object_key, uploaded_by, status)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'UPLOADED')
                     ON CONFLICT DO NOTHING`,
                    [
                        linked_property_id,
                        original_filename || filename,
                        category,
                        filename,
                        file_size_bytes,
                        mime_type,
                        data_url || null,
                        storage_provider,
                        safeKey,
                        uploaded_by
                    ]
                ).catch(e => console.warn('[Property Document Mirror Warn]', e.message));
            }
        }

        db.logAudit({
            actor: uploaded_by || 'ADMIN_USER',
            action: 'VAULT_FILE_UPLOADED',
            entityType: 'VAULT_FILE',
            entityId: newFile.id,
            redactedDiff: { filename, mime_type, category, object_key: safeKey, linked_property_id }
        });
        db.persist();

        // Operational Notification in RDS
        await pool.query(
            `INSERT INTO ops.notifications (title, body, category, is_read, metadata)
             VALUES ($1, $2, 'vault', false, $3)`,
            [
                `Vault File Stored: ${original_filename || filename}`,
                `Stored ${category} (${(file_size_bytes / 1024).toFixed(1)} KB) in AWS S3 Private Vault.${linked_property_id ? ' Linked to property.' : ''}`,
                JSON.stringify({ file_id: newFile.id, filename, object_key: safeKey, linked_property_id })
            ]
        ).catch(e => console.warn('[Vault Notif Warn]', e.message));

        res.status(201).json(newFile);
    } catch (err) {
        console.error('[Vault POST File Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

// 5. Assign Vault File/Image to Property
apiRouter.post('/vault/files/:id/assign-property', async (req, res) => {
    const { id } = req.params;
    const { property_id, tag, caption } = req.body || {};
    if (!property_id) return res.status(400).json({ error: 'property_id is required' });

    try {
        const fileRes = await pool.query('SELECT * FROM core.vault_files WHERE id = $1', [id]);
        if (fileRes.rows.length === 0) return res.status(404).json({ error: 'Vault file not found' });
        const file = fileRes.rows[0];

        const propRes = await pool.query('SELECT * FROM core.properties WHERE property_id = $1', [property_id]);
        if (propRes.rows.length === 0) return res.status(404).json({ error: 'Property not found' });
        const property = propRes.rows[0];

        // Update vault file link
        await pool.query(
            'UPDATE core.vault_files SET linked_property_id = $1, tag = COALESCE($2, tag), updated_at = now() WHERE id = $3',
            [property_id, tag, id]
        );

        // Mirror to property photos or documents
        if (file.mime_type && file.mime_type.startsWith('image/')) {
            await pool.query(
                `INSERT INTO core.property_photos
                  (property_id, filename, original_filename, file_size_bytes, mime_type, tag, caption, data_url, storage_provider, object_key, uploaded_by, status)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'UPLOADED')`,
                [
                    property_id,
                    file.filename,
                    file.original_filename || file.filename,
                    file.file_size_bytes,
                    file.mime_type,
                    tag || file.tag || 'General',
                    caption || file.description || file.original_filename,
                    file.data_url,
                    file.storage_provider,
                    file.object_key,
                    file.uploaded_by
                ]
            );
        } else {
            await pool.query(
                `INSERT INTO core.property_documents
                  (property_id, title, category, filename, file_size_bytes, mime_type, data_url, storage_provider, object_key, uploaded_by, status)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'UPLOADED')`,
                [
                    property_id,
                    caption || file.original_filename || file.filename,
                    file.category || 'Documents',
                    file.filename,
                    file.file_size_bytes,
                    file.mime_type,
                    file.data_url,
                    file.storage_provider,
                    file.object_key,
                    file.uploaded_by
                ]
            );
        }

        db.logAudit({
            actor: 'MAIN_ADMIN',
            action: 'VAULT_FILE_ASSIGNED_TO_PROPERTY',
            entityType: 'VAULT_FILE',
            entityId: id,
            redactedDiff: { file_id: id, property_id, address: property.address_line1 }
        });
        db.persist();

        res.json({
            success: true,
            message: `File assigned to property ${property.address_line1}`,
            property: {
                property_id: property.property_id,
                address_line1: property.address_line1,
                city: property.city,
                state_code: property.state_code
            }
        });
    } catch (err) {
        console.error('[Vault Assign Property Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

// 6. Get Vault Presigned Download/Preview URL
apiRouter.get(['/vault/files/:id/download-url', '/vault/files/:id/preview-url'], async (req, res) => {
    const { id } = req.params;
    const disposition = req.query.disposition || 'inline';
    try {
        const { rows } = await pool.query('SELECT * FROM core.vault_files WHERE id = $1', [id]);
        if (rows.length === 0) return res.status(404).json({ error: 'Vault file not found' });
        const file = rows[0];

        const presigned = await StorageService.getPresignedDownloadUrl({
            objectKey: file.object_key,
            filename: file.original_filename || file.filename,
            disposition,
            contentType: file.mime_type,
            expiresInSeconds: 3600
        });

        res.json({
            ...presigned,
            file_id: file.id,
            filename: file.original_filename || file.filename,
            original_filename: file.original_filename,
            category: file.category,
            file_size_bytes: file.file_size_bytes,
            mime_type: file.mime_type,
            data_url: file.data_url
        });
    } catch (err) {
        console.error('[Vault Download URL Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

// 7. Delete Vault File
apiRouter.delete('/vault/files/:id', async (req, res) => {
    const { id } = req.params;
    try {
        const { rows } = await pool.query('SELECT * FROM core.vault_files WHERE id = $1', [id]);
        if (rows.length > 0 && rows[0].object_key) {
            await StorageService.deleteObject({ objectKey: rows[0].object_key }).catch(e => console.warn('[S3 Delete Warn]', e.message));
            await pool.query(`DELETE FROM core.vault_files WHERE object_key = $1`, [rows[0].object_key]).catch(e => console.warn('[Vault Delete Mirror Warn]', e.message));
        }

        await pool.query('DELETE FROM core.vault_files WHERE id = $1', [id]);

        db.logAudit({
            actor: 'MAIN_ADMIN',
            action: 'VAULT_FILE_DELETED',
            entityType: 'VAULT_FILE',
            entityId: id,
            redactedDiff: { file_id: id }
        });
        db.persist();

        res.json({ success: true, message: 'File deleted cleanly from vault' });
    } catch (err) {
        console.error('[Vault DELETE Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

// 8. Vault Aggregate Metrics
apiRouter.get('/vault/stats', async (req, res) => {
    try {
        const countRes = await pool.query(`
            SELECT 
                count(*) as total_files,
                count(CASE WHEN mime_type LIKE 'image/%' THEN 1 END) as total_photos,
                count(CASE WHEN mime_type NOT LIKE 'image/%' THEN 1 END) as total_documents,
                count(CASE WHEN linked_property_id IS NOT NULL THEN 1 END) as linked_files,
                COALESCE(sum(file_size_bytes), 0) as total_bytes
            FROM core.vault_files
        `);
        const catRes = await pool.query(`
            SELECT category, count(*) as count
            FROM core.vault_files
            GROUP BY category
            ORDER BY count DESC
        `);

        res.json({
            ok: true,
            summary: countRes.rows[0],
            categories: catRes.rows
        });
    } catch (err) {
        console.error('[Vault Stats Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// 4d. Property Expenses
// ============================================================================
apiRouter.get('/properties/:propertyId/expenses', async (req, res) => {
    const { propertyId } = req.params;
    try {
        const { rows } = await pool.query(
            `SELECT * FROM core.property_expenses WHERE property_id = $1 ORDER BY expense_date DESC, created_at DESC`,
            [propertyId]
        );
        res.json({ total: rows.length, expenses: rows });
    } catch (err) {
        console.error('[Expenses GET Error]', err.message);
        res.json({ total: 0, expenses: [] });
    }
});

apiRouter.post('/properties/:propertyId/expenses', async (req, res) => {
    const { propertyId } = req.params;
    const { category, description, amount, expense_date, vendor } = req.body;
    if (!category || !amount) return res.status(400).json({ error: 'Category and amount are required' });
    try {
        const { rows } = await pool.query(
            `INSERT INTO core.property_expenses
              (property_id, category, description, amount, expense_date, vendor)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *`,
            [
                propertyId,
                category,
                description || '',
                Number(amount) || 0,
                expense_date || new Date().toISOString().split('T')[0],
                vendor || 'Unknown Vendor'
            ]
        );
        res.status(201).json(rows[0]);
    } catch (err) {
        console.error('[Expenses POST Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

apiRouter.delete('/properties/:propertyId/expenses/:expenseId', async (req, res) => {
    const { propertyId, expenseId } = req.params;
    try {
        await pool.query(
            `DELETE FROM core.property_expenses WHERE id = $1 AND property_id = $2`,
            [expenseId, propertyId]
        );
        res.json({ success: true });
    } catch (err) {
        console.error('[Expenses DELETE Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// 4e. Property Contractors
// ============================================================================
apiRouter.get('/properties/:propertyId/contractors', async (req, res) => {
    const { propertyId } = req.params;
    try {
        const { rows } = await pool.query(
            `SELECT * FROM core.property_contractors WHERE property_id = $1 ORDER BY created_at DESC`,
            [propertyId]
        );
        res.json({ total: rows.length, contractors: rows });
    } catch (err) {
        console.error('[Contractors GET Error]', err.message);
        res.json({ total: 0, contractors: [] });
    }
});

apiRouter.post('/properties/:propertyId/contractors', async (req, res) => {
    const { propertyId } = req.params;
    const { name, trade, phone, status } = req.body;
    if (!name || !trade) return res.status(400).json({ error: 'Name and trade are required' });
    try {
        const { rows } = await pool.query(
            `INSERT INTO core.property_contractors
              (property_id, name, trade, phone, status)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *`,
            [
                propertyId,
                name,
                trade,
                phone || '',
                status || 'Active On Site'
            ]
        );
        res.status(201).json(rows[0]);
    } catch (err) {
        console.error('[Contractors POST Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

apiRouter.delete('/properties/:propertyId/contractors/:contractorId', async (req, res) => {
    const { propertyId, contractorId } = req.params;
    try {
        await pool.query(
            `DELETE FROM core.property_contractors WHERE id = $1 AND property_id = $2`,
            [contractorId, propertyId]
        );
        res.json({ success: true });
    } catch (err) {
        console.error('[Contractors DELETE Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// 4f. Property Tasks & Timeline
// ============================================================================
apiRouter.get('/properties/:propertyId/tasks', async (req, res) => {
    const { propertyId } = req.params;
    try {
        const { rows } = await pool.query(
            `SELECT * FROM core.tasks WHERE linked_entity_id = $1 ORDER BY created_at DESC`,
            [propertyId]
        );
        res.json({ total: rows.length, tasks: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/properties/:propertyId/tasks', async (req, res) => {
    const { propertyId } = req.params;
    const { title, priority = 'Medium', due_date, due_time, category = 'General' } = req.body;
    if (!title) return res.status(400).json({ error: 'Title is required' });
    try {
        const { rows: [task] } = await pool.query(
            `INSERT INTO core.tasks (title, priority, due_date, due_time, category, status, is_completed, linked_entity_id, linked_entity_type, owner_id)
             VALUES ($1, $2, $3, $4, $5, 'PENDING', false, $6, 'PROPERTY', $7) RETURNING *`,
            [title, priority, due_date ? new Date(due_date) : null, due_time || null, category, propertyId, actorName(req)]);
        await audit(pool, { actor: actorName(req), action: 'TASK_CREATED', entityType: 'TASK', entityId: task.task_id, diff: { title, propertyId } });
        res.status(201).json(task);
    } catch (err) {
        res.status(err.code === '23503' || err.code === '22P02' ? 400 : 500).json({ error: err.message });
    }
});

apiRouter.get('/properties/:propertyId/timeline', async (req, res) => {
    const { propertyId } = req.params;
    try {
        const timeline = [];
        // Fetch property details
        const propRes = await pool.query('SELECT * FROM core.properties WHERE property_id = $1', [propertyId]);
        if (propRes.rows.length) {
            const p = propRes.rows[0];
            timeline.push({
                type: 'CREATED',
                title: 'Property Record Created',
                description: `${p.address_line1} entered into HushHawk database.`,
                timestamp: p.created_at || new Date().toISOString(),
                badge: 'System',
                icon: 'home'
            });
        }
        // Photos
        const photoRes = await pool.query('SELECT count(*) as count, max(created_at) as latest FROM core.property_photos WHERE property_id = $1', [propertyId]);
        if (photoRes.rows[0]?.count > 0) {
            timeline.push({
                type: 'PHOTOS',
                title: `${photoRes.rows[0].count} Photos Uploaded`,
                description: `High-resolution site photos securely stored in S3/RDS.`,
                timestamp: photoRes.rows[0].latest,
                badge: 'Media',
                icon: 'camera'
            });
        }
        // Docs
        const docRes = await pool.query('SELECT * FROM core.property_documents WHERE property_id = $1 ORDER BY created_at DESC LIMIT 5', [propertyId]);
        for (const doc of docRes.rows) {
            timeline.push({
                type: 'DOCUMENT',
                title: `Document Uploaded: ${doc.title}`,
                description: `Category: ${doc.category} (${doc.filename})`,
                timestamp: doc.created_at,
                badge: 'Docs',
                icon: 'file'
            });
        }
        // Contractors
        const contRes = await pool.query('SELECT * FROM core.property_contractors WHERE property_id = $1 ORDER BY created_at DESC LIMIT 5', [propertyId]);
        for (const c of contRes.rows) {
            timeline.push({
                type: 'CONTRACTOR',
                title: `Contractor Assigned: ${c.name}`,
                description: `Trade: ${c.trade} • Status: ${c.status}`,
                timestamp: c.created_at,
                badge: 'Field',
                icon: 'user'
            });
        }
        // Expenses
        const expRes = await pool.query('SELECT sum(amount) as total, count(*) as count, max(created_at) as latest FROM core.property_expenses WHERE property_id = $1', [propertyId]);
        if (expRes.rows[0]?.count > 0) {
            timeline.push({
                type: 'EXPENSE',
                title: `Renovation Budget Tracked`,
                description: `${expRes.rows[0].count} expenses logged totaling $${Number(expRes.rows[0].total).toLocaleString()}.`,
                timestamp: expRes.rows[0].latest,
                badge: 'Finance',
                icon: 'dollar'
            });
        }

        timeline.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        res.json({ total: timeline.length, timeline });
    } catch (err) {
        console.error('[Timeline Error]', err.message);
        res.json({ total: 0, timeline: [] });
    }
});

apiRouter.post('/properties', async (req, res) => {
    try {
        const { parcel_raw, county_code, address_line1, city, state_code, postal_code, assessed_value, property_type, legal_description } = req.body || {};
        if (!county_code || !parcel_raw || !String(parcel_raw).trim()) {
            return res.status(400).json({ error: 'county_code and parcel_raw are required. Save the lead first if the parcel is not known yet.' });
        }
        const parcelRaw = String(parcel_raw).trim(); // stays text: leading zeros and punctuation preserved
        const parcelMatch = normalizeParcelMatch(parcelRaw);
        const result = await withTransaction(async client => {
            const { rows: [county] } = await client.query('SELECT county_id FROM ref.counties WHERE county_code = $1', [String(county_code).toUpperCase()]);
            if (!county) throw Object.assign(new Error(`County '${county_code}' is not in the county registry.`), { status: 400 });
            const { rows: [existing] } = await client.query('SELECT property_id FROM core.properties WHERE county_id = $1 AND parcel_match = $2', [county.county_id, parcelMatch]);
            if (existing) return { id: existing.property_id, created: false };
            const { rows: [row] } = await client.query(
                `INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, city, state_code, postal_code, property_type, legal_description, assessed_value)
                 VALUES ($1,$2,$3,$4,$5,coalesce($6,'FL'),$7,$8,$9,$10) RETURNING property_id`,
                [county.county_id, parcelRaw, parcelMatch, address_line1 || null, city || null, state_code || null, postal_code || null,
                 property_type || null, legal_description || null, assessed_value === undefined || assessed_value === '' ? null : Number(assessed_value)]);
            await emitOutbox(client, { aggregateType: 'PROPERTY', aggregateId: row.property_id, eventType: 'PROPERTY_CREATED', payload: {} });
            await audit(client, { actor: actorName(req), action: 'PROPERTY_CREATED', entityType: 'PROPERTY', entityId: row.property_id, diff: { parcel_raw: parcelRaw, county_code } });
            return { id: row.property_id, created: true };
        });
        const [prop] = await CrownKeyService.loadProperties('WHERE p.property_id = $1', [result.id]);
        res.status(result.created ? 201 : 200).json({ ...(await CrownKeyService.enrichProperty(prop)), already_existed: !result.created });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// ============================================================================
// 5. People & Businesses (Person 360)
// ============================================================================
apiRouter.get('/people', async (req, res) => {
    try {
        const limit = Math.min(Number(req.query.limit) || 500, 2000);
        const q = req.query.q ? likeTerm(String(req.query.q)) : null;
        const { rows } = await pool.query(
            `SELECT pe.*, coalesce((SELECT jsonb_agg(jsonb_build_object('property_id', pr.property_id, 'parcel_raw', pr.parcel_raw, 'address_line1', pr.address_line1))
                                     FROM rel.entity_relationships r JOIN core.properties pr ON pr.property_id = r.to_entity_id
                                     WHERE r.from_entity_id = pe.person_id AND r.relationship_type = 'OWNS' AND r.verification_status = 'CONFIRMED'), '[]'::jsonb) AS owned_properties
             FROM core.people pe WHERE ($1::text IS NULL OR full_name ILIKE $1 OR primary_phone ILIKE $1 OR primary_email ILIKE $1)
             ORDER BY created_at DESC LIMIT ${limit}`, [q]);
        res.json({ total: rows.length, people: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/people/:id', async (req, res) => {
    try {
        const { rows: [person] } = await pool.query('SELECT * FROM core.people WHERE person_id = $1', [req.params.id]);
        if (!person) return res.status(404).json({ error: 'Person not found' });
        const [{ rows: owned }, { rows: interactions }, { rows: roles }] = await Promise.all([
            pool.query(`SELECT p.*, c.county_code FROM rel.entity_relationships r JOIN core.properties p ON p.property_id = r.to_entity_id JOIN ref.counties c ON c.county_id = p.county_id
                        WHERE r.from_entity_id = $1 AND r.relationship_type = 'OWNS' AND r.verification_status = 'CONFIRMED'`, [person.person_id]),
            pool.query('SELECT * FROM core.interactions WHERE person_id = $1 ORDER BY occurred_at DESC LIMIT 200', [person.person_id]),
            pool.query('SELECT role_code FROM core.contact_roles WHERE person_id = $1', [person.person_id])
        ]);
        res.json({ person, roles: roles.map(r => r.role_code), properties: await CrownKeyService.enrichProperties(owned), interactions });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/businesses', async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT * FROM core.businesses ORDER BY created_at DESC LIMIT 2000');
        res.json({ total: rows.length, businesses: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/people', async (req, res) => {
    try {
        const { first_name, last_name, full_name, primary_phone, primary_email, mailing_address, roles = [] } = req.body || {};
        const name = (full_name || `${first_name || ''} ${last_name || ''}`).trim();
        if (!name) return res.status(400).json({ error: 'A name is required.' });
        const person = await withTransaction(async client => {
            const { rows: [row] } = await client.query(
                `INSERT INTO core.people (full_name, first_name, last_name, primary_phone, primary_email, mailing_address) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
                [name, first_name || null, last_name || null, primary_phone || null, primary_email ? String(primary_email).trim().toLowerCase() : null, mailing_address || null]);
            for (const role of roles) await client.query('INSERT INTO core.contact_roles (person_id, role_code) VALUES ($1,$2) ON CONFLICT DO NOTHING', [row.person_id, role]);
            await audit(client, { actor: actorName(req), action: 'PERSON_CREATED', entityType: 'PERSON', entityId: row.person_id, diff: { roles } });
            return row;
        });
        res.status(201).json({ person });
    } catch (err) {
        res.status(err.code === '23503' ? 400 : 500).json({ error: err.code === '23503' ? 'Unknown role code.' : err.message });
    }
});

apiRouter.post('/businesses', async (req, res) => {
    try {
        const { legal_name, entity_type, jurisdiction, registration_id, registered_agent, status } = req.body || {};
        if (!legal_name || !jurisdiction) return res.status(400).json({ error: 'legal_name and jurisdiction are required.' });
        const business = await withTransaction(async client => {
            const { rows: [row] } = await client.query(
                `INSERT INTO core.businesses (legal_name, entity_type, jurisdiction, registration_id, status, registered_agent)
                 VALUES ($1, coalesce($2,'LLC'), $3, $4, coalesce($5,'ACTIVE'), $6) RETURNING *`,
                [legal_name, entity_type || null, jurisdiction, registration_id || null, status || null, registered_agent || null]);
            await audit(client, { actor: actorName(req), action: 'BUSINESS_CREATED', entityType: 'BUSINESS', entityId: row.business_id, diff: { legal_name } });
            return row;
        });
        res.status(201).json({ business });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// 6. Pillar Events (atomic numbering, evidence, verification)
// ============================================================================
apiRouter.get('/events', async (req, res) => {
    try {
        const events = await EventService.list({ propertyId: req.query.propertyId || null, pillarCode: req.query.pillar || null, limit: req.query.limit, offset: req.query.offset });
        res.json({ total: events.length, events });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/events', async (req, res) => {
    try {
        const b = req.body || {};
        const result = await EventService.recordPillarEvent({
            propertyId: b.propertyId || b.property_id, pillarCode: b.pillarCode || b.pillar_code,
            caseReference: b.caseReference || b.case_reference, externalEventId: b.externalEventId || b.external_event_id,
            eventStatus: b.eventStatus || b.event_status || 'OPEN', verificationStatus: b.verificationStatus || b.verification_status || 'NEEDS_REVIEW',
            eventDate: b.eventDate || b.event_date || null, filingAmount: b.filingAmount ?? b.filing_amount ?? null,
            sourceRecordId: b.sourceRecordId || b.source_record_id || null, evidenceNotes: b.evidenceNotes || b.notes || null, actor: actorName(req)
        });
        res.status(result.isNew ? 201 : 200).json(result);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

apiRouter.patch('/events/:id/status', async (req, res) => {
    try {
        const { eventStatus, verificationStatus, reason } = req.body || {};
        res.json(await EventService.updateStatus({ eventId: req.params.id, eventStatus, verificationStatus, reason, actor: actorName(req) }));
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

apiRouter.get('/events/:id/evidence', async (req, res) => {
    try {
        res.json({ evidence: await EventService.evidence(req.params.id) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// 7. Leads & CRM Pipeline
// ============================================================================
apiRouter.get('/leads', async (req, res) => {
    try {
        res.json({ leads: await CrmService.getLeads({ limit: req.query.limit, offset: req.query.offset }) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

const SELLER_STATUS = {
    NEW: 'New', CONTACTED: 'Contacted', QUALIFIED: 'Qualified', APPOINTMENT: 'Appointment', OFFER: 'Offer Made',
    CONTRACT: 'Under Contract', CLOSED: 'Closed', FOLLOW_UP: 'Follow Up', LOST: 'Lost'
};
const numberOrNull = v => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

apiRouter.get('/seller-leads', async (req, res) => {
    try {
        // Every lead is returned with its kind so the page can filter; non-sellers are marked, never silently dropped.
        const leads = await CrmService.getLeads({ limit: req.query.limit || 2000 });
        const rows = leads.map(l => {
            const meta = l.metadata || {};
            const prop = l.property;
            const sourceName = l.source_name || l.first_source_code || 'Unknown';
            // Underwriting figures are shown only when a person entered them; nothing is estimated here.
            return {
                id: l.lead_id,
                crownKey: l.crownKey,
                name: l.person?.full_name || '',
                address: prop?.address_line1 || (typeof meta.address === 'string' && !meta.address.includes('@') ? meta.address : ''),
                city: prop?.city || meta.city || '',
                zip: prop?.postal_code || meta.zip || '',
                county: prop?.county_name || meta.county || '',
                propertyId: l.property_id || null,
                signals: [...new Set((l.events || []).map(e => e.pillar_code))],
                phone: l.person?.primary_phone || '',
                email: l.person?.primary_email || '',
                source: sourceName,
                lead_source: l.first_source_code,
                sourceDetail: l.source_detail || '',
                kindporch: meta.kindporch ? { id: meta.kindporch.id, considering: meta.kindporch.considering, cameFrom: meta.kindporch.cameFrom, agreedTo: meta.kindporch.agreedTo } : null,
                leadSourceBadge: sourceName,
                status: SELLER_STATUS[l.status] || l.status,
                date: l.created_at ? new Date(l.created_at).toISOString().split('T')[0] : '',
                arv: numberOrNull(meta.arv),
                repairs: numberOrNull(meta.repairs),
                mao: numberOrNull(meta.mao),
                equity: numberOrNull(meta.equity),
                tags: [prop?.county_code, sourceName, l.lead_kind === 'NEEDS_REVIEW' ? 'Needs review' : null].filter(Boolean),
                leadKind: l.lead_kind,
                leadKindReason: l.lead_kind_reason || '',
                leadKindSetBy: l.lead_kind_set_by && l.lead_kind_set_by !== 'rule' ? l.lead_kind_set_by : null,
                type: prop?.property_type || '',
                photo: '',
                score: l.priority_score,
                assignee: l.assigned_user_id || '',
                notes: meta.notes || '',
                property_pending: !l.property_id
            };
        });
        res.json({ leads: rows, total: rows.length, timestamp: new Date().toISOString() });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

async function resolveSourceCode(input) {
    const value = String(input || '').trim();
    if (!value) return null;
    const { rows: [row] } = await pool.query(
        `SELECT source_code FROM ref.lead_sources WHERE source_code = upper($1) OR lower(source_name) = lower($1) LIMIT 1`, [value]);
    return row?.source_code || null;
}

apiRouter.post('/leads', async (req, res) => {
    try {
        const b = req.body || {};
        const actor = actorName(req);
        if (b.name || b.address) {
            // Quick-add from the Seller Leads screen. The property stays pending until a parcel is verified.
            const sourceCode = await resolveSourceCode(b.sourceCode || b.source);
            if (!sourceCode) return res.status(400).json({ error: 'Choose a valid lead source.' });
            if (!b.name || !String(b.name).trim()) return res.status(400).json({ error: 'Seller name is required.' });
            const lead = await CrmService.createLead({
                sourceCode, sourceDetail: b.sourceDetail || null, contactMethod: b.contactMethod || null, platformCode: b.platformCode || null,
                medium: b.medium || null, campaignId: b.campaignId || null, actor,
                person: { name: b.name, phone: b.phone, email: b.email },
                metadata: { address: b.address || null, zip: b.zip || null, city: b.city || null, arv: b.arv ?? null, repairs: b.repairs ?? null, mao: b.mao ?? null, equity: b.equity ?? null }
            });
            let podio = { pushed: false };
            if (configured('PODIO_CLIENT_ID', 'PODIO_APP_TOKEN')) {
                const item = await PodioSyncService.createLeadInPodio({ fullName: b.name, phone: b.phone, email: b.email, address: b.address, source: sourceCode, notes: 'Created in HushHawk', leadId: lead.lead_id });
                podio = item?.item_id ? { pushed: true, itemId: item.item_id } : { pushed: false, error: 'Podio did not accept the lead. It is saved in HushHawk.' };
            }
            return res.status(201).json({ success: true, id: lead.lead_id, lead_id: lead.lead_id, crownKey: 'Property pending', status: 'New', source_code: sourceCode, podio });
        }
        const lead = await CrmService.createLead({
            ...b, sourceCode: b.sourceCode || b.first_source_code, contactMethod: b.contactMethod || b.contact_method,
            propertyId: b.propertyId || b.property_id || null, eventIds: b.eventIds || [], actor
        });
        res.status(201).json(lead);
    } catch (err) {
        res.status(err.status || (err.code === '23503' ? 400 : 500)).json({ error: err.message });
    }
});

// Bulk lead ingestion (CSV, TSV, or JSON array)
apiRouter.post('/leads/import', async (req, res) => {
    try {
        const { data, sourceCode, listName } = req.body || {};
        const result = await LeadImportService.processImport({ data, sourceCode, actor: actorName(req), defaultListName: listName || 'Skip-Trace Batch' });
        res.status(201).json(result);
    } catch (err) {
        res.status(err.status || 400).json({ error: err.message });
    }
});

// Administrator-only removal of a mistaken import
apiRouter.post('/leads/purge-test-batch', async (req, res) => {
    try {
        if (!req.user?.isAdmin) return res.status(403).json({ error: 'Administrator access is required.' });
        const { lead_ids, property_ids, person_ids } = req.body || {};
        res.json(await LeadImportService.purgeBatch({ leadIds: lead_ids || [], propertyIds: property_ids || [], personIds: person_ids || [], actor: actorName(req) }));
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// Link a lead to a property already in the directory (or unlink it with propertyId null).
apiRouter.patch('/leads/:id/property', async (req, res) => {
    try {
        const propertyId = req.body?.propertyId || null;
        if (propertyId && !/^[0-9a-f-]{36}$/i.test(String(propertyId))) return res.status(400).json({ error: 'Pick a property from the list.' });
        if (propertyId) {
            const { rows: [p] } = await pool.query('SELECT 1 FROM core.properties WHERE property_id = $1', [propertyId]);
            if (!p) return res.status(404).json({ error: 'That property is not in the directory.' });
        }
        const { rows: [before] } = await pool.query('SELECT property_id FROM core.leads WHERE lead_id = $1', [req.params.id]).catch(() => ({ rows: [] }));
        if (!before) return res.status(404).json({ error: 'Lead not found.' });
        await pool.query('UPDATE core.leads SET property_id = $2, updated_at = now() WHERE lead_id = $1', [req.params.id, propertyId]);
        await audit(pool, { actor: actorName(req), action: 'LEAD_PROPERTY_LINKED', entityType: 'LEAD', entityId: req.params.id, diff: { from: before.property_id, to: propertyId } });
        res.json({ ok: true, leadId: req.params.id, propertyId });
    } catch (err) {
        res.status(err.code === '22P02' ? 400 : 500).json({ error: err.message });
    }
});

// Bulk actions from the Seller Leads page. Texts and emails are only queued in Outreach for review; nothing is sent from here.
apiRouter.post('/seller-leads/bulk', async (req, res) => {
    try {
        const b = req.body || {};
        const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(String))].filter(id => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 500) : [];
        if (!ids.length) return res.status(400).json({ error: 'Select at least one lead.' });
        const { rows: leads } = await pool.query(
            `SELECT l.lead_id, l.property_id, pe.full_name, pe.primary_phone, pe.primary_email, p.address_line1
             FROM core.leads l LEFT JOIN core.people pe USING (person_id) LEFT JOIN core.properties p USING (property_id) WHERE l.lead_id = ANY($1::uuid[])`, [ids]);
        const actor = actorName(req), done = [], skipped = [];
        if (b.action === 'stage') {
            for (const l of leads) {
                try { await CrmService.updateLeadStage({ leadId: l.lead_id, newStage: String(b.stage || ''), reason: b.reason || 'Bulk change', actor }); done.push(l.lead_id); }
                catch (e) { if (e.status === 400 && !done.length && /Invalid stage|lost reason/i.test(e.message)) return res.status(400).json({ error: e.message }); skipped.push({ id: l.lead_id, why: e.message }); }
            }
        } else if (b.action === 'assign') {
            const userId = b.userId || null;
            if (userId) {
                const { rows: [u] } = await pool.query('SELECT 1 FROM core.users WHERE user_id::text = $1', [String(userId)]);
                if (!u) return res.status(404).json({ error: 'That team member was not found.' });
            }
            const { rows } = await pool.query('UPDATE core.leads SET assigned_user_id = $2, updated_at = now() WHERE lead_id = ANY($1::uuid[]) RETURNING lead_id', [leads.map(l => l.lead_id), userId]);
            rows.forEach(r => done.push(r.lead_id));
        } else if (b.action === 'text' || b.action === 'email') {
            const isText = b.action === 'text', msg = String(isText ? b.message || '' : b.body || '').trim(), subject = String(b.subject || '').trim();
            if (!msg) return res.status(400).json({ error: isText ? 'Write the text first.' : 'Write the email first.' });
            if (!isText && !subject) return res.status(400).json({ error: 'Add a subject.' });
            for (const l of leads) {
                const to = isText ? l.primary_phone : l.primary_email;
                if (!to) { skipped.push({ id: l.lead_id, why: isText ? 'no phone' : 'no email' }); continue; }
                const name = l.full_name || '', first = name.split(/\s+/)[0] || 'there';
                const fill = t => t.replace(/\{first_name\}/gi, first).replace(/\{name\}/gi, name || 'there').replace(/\{address\}/gi, l.address_line1 || 'your property');
                const id = (isText ? 'txt-' : 'em-') + crypto.randomUUID();
                if (isText) await pool.query(`INSERT INTO core.outreach_texts (id, contact_name, phone, property_address, property_id, recommended_template, status, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,'QUEUED',now(),now())`,
                    [id, name, to, l.address_line1 || null, l.property_id || null, fill(msg).slice(0, 1000)]);
                else await pool.query(`INSERT INTO core.outreach_emails (id, recipient_name, recipient_role, email, subject, property_address, property_id, body_snippet, status, created_at, updated_at) VALUES ($1,$2,'Seller',$3,$4,$5,$6,$7,'QUEUED',now(),now())`,
                    [id, name, to, fill(subject).slice(0, 300), l.address_line1 || null, l.property_id || null, fill(msg).slice(0, 4000)]);
                done.push(l.lead_id);
            }
        } else return res.status(400).json({ error: 'Pick a bulk action.' });
        await audit(pool, { actor, action: 'SELLER_LEADS_BULK_' + String(b.action).toUpperCase(), entityType: 'LEAD', entityId: crypto.randomUUID(), diff: { count: done.length, skipped: skipped.length, stage: b.stage, userId: b.userId } });
        res.json({ ok: true, action: b.action, done: done.length, skipped, queuedOnly: b.action === 'text' || b.action === 'email' });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

apiRouter.patch('/leads/:id/kind', async (req, res) => {
    try {
        res.json(await LeadClassifierService.setKind({ leadId: req.params.id, kind: req.body?.kind, reason: req.body?.reason, actor: actorName(req) }));
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

apiRouter.post('/leads/classify', async (req, res) => {
    try {
        res.json(await LeadClassifierService.classifyAll());
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.patch('/leads/:id/stage', async (req, res) => {
    try {
        const { stage, reason } = req.body || {};
        res.json(await CrmService.updateLeadStage({ leadId: req.params.id, newStage: stage, reason, actor: actorName(req) }));
    } catch (err) {
        res.status(err.status || 400).json({ error: err.message });
    }
});

// Later responses are touchpoints on the same lead: first_source_code never changes.
apiRouter.post('/leads/:id/touchpoints', async (req, res) => {
    try {
        const b = req.body || {};
        res.status(201).json(await CrmService.addTouchpoint({ leadId: req.params.id, sourceCode: b.sourceCode || null, contactMethod: b.contactMethod, direction: b.direction,
            platformCode: b.platformCode, medium: b.medium, campaignId: b.campaignId, evidence: b.evidence, notes: b.notes, actor: actorName(req) }));
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// ============================================================================
// Podio CRM Coexistence & Inbound Webhook Receiver
// ============================================================================
apiRouter.post('/webhooks/podio', async (req, res) => {
    try {
        const body = req.body || {};
        const type = body.type || req.query.type;
        const hook_id = body.hook_id || req.query.hook_id;
        const code = body.code || req.query.code;
        const item_id = body.item_id || req.query.item_id;
        const app_id = body.app_id || req.query.app_id;

        // 1. Podio Handshake Verification (Auto-validate with Podio API)
        if (type === 'hook.verify') {
            console.log(`[Podio Webhook] Verification handshake received for hook: ${hook_id}, code: ${code}`);
            try {
                const auth = await PodioService.authenticateApp(PodioSyncService.LEADS_APP_ID, PodioSyncService.APP_TOKEN);
                await PodioService.validateWebhook(auth.access_token, hook_id, code);
                console.log(`[Podio Webhook] Hook ${hook_id} successfully validated and activated in Podio!`);
            } catch (vErr) {
                console.warn('[Podio Webhook Validation Warn]:', vErr.message);
            }
            return res.json({ status: 'VERIFIED', hook_id, code, message: 'Podio webhook endpoint verified and activated successfully' });
        }

        // 2. Podio Item Deletion Webhook
        if (type === 'item.delete') {
            const externalItemId = String(item_id || req.body.item_id || '');
            console.log(`[Podio Webhook] Processing item.delete for Item #${externalItemId}...`);
            if (externalItemId) {
                try {
                    if (!await PodioSyncService.isItemDeleted(externalItemId)) {
                        console.warn(`[Podio Webhook] Item #${externalItemId} still exists in Podio; nothing was removed.`);
                        return res.status(200).json({ ok: true, type: 'DELETE', item_id: externalItemId, status: 'IGNORED_STILL_EXISTS' });
                    }
                } catch (checkErr) {
                    console.warn('[Podio Webhook] Deletion could not be confirmed with Podio:', checkErr.message);
                    return res.status(200).json({ ok: false, type: 'DELETE', item_id: externalItemId, status: 'NOT_CONFIRMED' });
                }
                try {
                    // Check external sync map
                    const mapRes = await pool.query(
                        `SELECT internal_entity_type, internal_uuid FROM crm.external_sync_map WHERE external_system = 'PODIO' AND external_item_id = $1`,
                        [externalItemId]
                    );
                    if (mapRes.rows.length > 0) {
                        const { internal_entity_type, internal_uuid } = mapRes.rows[0];
                        if (internal_entity_type === 'LEAD') {
                            await pool.query(`UPDATE core.leads SET status = 'LOST', updated_at = NOW() WHERE lead_id = $1`, [internal_uuid]);
                        }
                        await pool.query(
                            `DELETE FROM crm.external_sync_map WHERE external_system = 'PODIO' AND external_item_id = $1`,
                            [externalItemId]
                        );
                    }
                    // Remove from buyers and contacts if present
                    await pool.query(`DELETE FROM crm.cash_buyers WHERE id = $1`, ['b-' + externalItemId]);
                    await pool.query(`DELETE FROM crm.seller_contacts WHERE id = $1`, ['c-' + externalItemId]);
                    await pool.query(`DELETE FROM crm.deal_funnel WHERE id = $1`, ['off-' + externalItemId]);
                } catch (delErr) {
                    console.warn(`[Podio Webhook Delete Warn]:`, delErr.message);
                }
            }
            return res.status(200).json({ ok: true, type: 'DELETE', item_id: externalItemId, status: 'PROCESSED' });
        }

        // 3. Item create/update: fetch the live item and apply the same rules as the scheduled sync.
        if (type === 'item.create' || type === 'item.update') {
            const externalItemId = String(item_id || req.body.item?.item_id || '');
            if (!externalItemId) return res.status(200).json({ ok: true, notice: 'No item_id in webhook payload' });

            const synced = await PodioSyncService.syncItem(app_id, externalItemId);
            if (synced.type === 'LEAD') {
                if (type === 'item.create' && synced.stored) {
                    const { rows: [map] } = await pool.query(
                        `SELECT internal_uuid FROM crm.external_sync_map WHERE external_system = 'PODIO' AND internal_entity_type = 'LEAD' AND external_item_id = $1`, [externalItemId]);
                    if (map) await AutomationService.onLeadSaved('podio_lead', { leadId: map.internal_uuid, eventId: externalItemId, target: null });
                }
                return res.status(synced.stored ? 200 : 502).json({ ok: synced.stored, type: 'LEAD', item_id: externalItemId });
            }
            if (synced.type === 'PROPERTY') return res.status(200).json({ ok: synced.result !== 'failed', type: 'PROPERTY', item_id: externalItemId, result: synced.result });

            const item = synced.item;
            const appIdStr = synced.appId;
            const field = label => item?.fields?.find(f => f.label.toLowerCase() === label.toLowerCase())?.values?.[0]?.value;
            const textOf = v => (v && typeof v === 'object' ? v.text : v) || '';
            const A = PodioSyncService.APPS;

            if (appIdStr === A.CASH_BUYERS.id) {
                const entityName = field('Entity Name') || item.title;
                if (!entityName) return res.status(200).json({ ok: true, notice: 'Cash buyer has no name yet' });
                const criteria = String(field('About Cash Buyer/Criteria') || '').replace(/<[^>]+>/g, ' ').trim();
                const propType = textOf(field('Type Of Property Buyer is Looking For?'));
                await pool.query(
                    `INSERT INTO crm.cash_buyers (id, full_name, company, phone, email, buy_box, status, created_at)
                     VALUES ($1,$2,$2,$3,$4,$5,NULL,NOW())
                     ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, company = EXCLUDED.company, phone = EXCLUDED.phone, email = EXCLUDED.email, buy_box = EXCLUDED.buy_box`,
                    ['b-' + externalItemId, entityName, field('Phone #(s)') || null, field('Email ID(s)') || null, [propType, criteria].filter(Boolean).join(' · ') || null]);
                return res.status(200).json({ ok: true, type: 'BUYER', item_id: externalItemId });
            }
            if (appIdStr === A.CONTACTS.id) {
                if (!item.title) return res.status(200).json({ ok: true, notice: 'Contact has no name yet' });
                await pool.query(
                    `INSERT INTO crm.seller_contacts (id, seller_name, phone, email, property_address, lead_status, lead_score, created_at)
                     VALUES ($1,$2,$3,$4,NULL,NULL,NULL,NOW())
                     ON CONFLICT (id) DO UPDATE SET seller_name = EXCLUDED.seller_name, phone = EXCLUDED.phone, email = EXCLUDED.email`,
                    ['c-' + externalItemId, item.title, field('Phone #(s)') || null, field('Email ID(s)') || null]);
                return res.status(200).json({ ok: true, type: 'CONTACT', item_id: externalItemId });
            }
            if (appIdStr === A.OFFERS.id) {
                const price = parseFloat(field('Purchase Price'));
                const address = field('Legal Description') || item.title;
                if (!address || !(price > 0)) return res.status(200).json({ ok: true, notice: 'Offer is missing an address or price; waiting for Podio to be completed' });
                await pool.query(
                    `INSERT INTO crm.deal_funnel (id, code, milestone_index, address, seller, buy_price, fee, days_in_stage, source, notes, created_at, updated_at)
                     VALUES ($1,$2,3,$3,$4,$5,0,0,'Podio Offers',$6,NOW(),NOW())
                     ON CONFLICT (id) DO UPDATE SET buy_price = EXCLUDED.buy_price, notes = EXCLUDED.notes, updated_at = NOW()`,
                    ['off-' + externalItemId, `OFF-${externalItemId}`, address, item.title || address, price,
                     [`Status: ${textOf(field('STATUS'))}`, field('Notes')].filter(Boolean).join(' | ')]);
                return res.status(200).json({ ok: true, type: 'OFFER', item_id: externalItemId });
            }
            if (appIdStr === A.FEEDS.id) {
                const auth = await PodioService.authenticateApp(PodioSyncService.LEADS_APP_ID, PodioSyncService.APP_TOKEN);
                await PodioSyncService.ensureMessagePlatforms();
                const saved = await PodioSyncService.ingestFeedItem(item, auth.access_token);
                return res.status(200).json({ ok: true, type: 'COMMUNICATION', item_id: externalItemId, matched: saved.matched, threadId: saved.threadId });
            }
            return res.status(200).json({ ok: true, notice: `Podio app ${appIdStr} is not mapped to a HushHawk workspace.` });
        }

        // 4. Comments become notes on the lead they belong to; nothing is invented.
        if (type === 'comment.create') {
            const commentValue = String(req.body.value || req.body.comment || '').trim();
            const itemId = String(item_id || req.body.item_id || '');
            if (commentValue && itemId) {
                const { rows: [map] } = await pool.query(
                    `SELECT internal_uuid FROM crm.external_sync_map WHERE external_system = 'PODIO' AND internal_entity_type = 'LEAD' AND external_item_id = $1`, [itemId]);
                if (map) {
                    await pool.query(
                        `INSERT INTO core.interactions (lead_id, person_id, property_id, method, direction, actor_id, result, notes)
                         SELECT l.lead_id, l.person_id, l.property_id, 'OTHER', 'INBOUND', 'Podio comment', 'NOTE', $2 FROM core.leads l WHERE l.lead_id = $1`,
                        [map.internal_uuid, `[Podio comment] ${commentValue.slice(0, 1000)}`]);
                    return res.status(201).json({ ok: true, message: 'Podio comment recorded on the lead' });
                }
            }
        }

        res.json({ ok: true, received: true });
    } catch (err) {
        console.error('[Podio Webhook Error]', err);
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/integrations/podio/register-all-webhooks', async (req, res) => {
    try {
        const webhookUrl = signedWebhookUrl('/api/v1/webhooks/podio');
        const results = await PodioSyncService.registerAllWebhooks(webhookUrl);
        res.json({ success: true, webhookUrl, results });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// smrtPhone Direct Webhook & Telephony Engine
// ============================================================================
apiRouter.post('/webhooks/smrtphone', async (req, res) => {
    try {
        console.log('[smrtPhone Webhook] Received payload:', JSON.stringify(req.body).slice(0, 200));
        const result = await SmrtPhoneService.handleWebhook(req.body);
        await pool.query(
            `INSERT INTO audit.audit_events (actor, action, entity_type, entity_id, request_id, redacted_diff)
             VALUES ('smrtPhone', 'SMRTPHONE_WEBHOOK', 'INTEGRATION', gen_random_uuid(), $1, '{}'::jsonb)`,
            [crypto.randomUUID()]
        ).catch(() => {});
        res.status(201).json(result);
    } catch (err) {
        console.error('[smrtPhone Webhook Error]', err.message);
        res.status(err.status || 500).json({ error: err.message });
    }
});

// Leads from the KindPorch website
apiRouter.post('/webhooks/kindporch', async (req, res) => {
    const check = KindPorchService.verify(req.get('x-kindporch-secret'));
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    try {
        const result = await KindPorchService.receiveLead(req.body);
        res.status(result.created ? 201 : 200).json(result);
    } catch (err) {
        if (!err.status) console.error('[KindPorch Webhook Error]', err.message);
        res.status(err.status || 500).json({ error: err.status ? err.message : 'The lead could not be saved.' });
    }
});

apiRouter.get('/webhooks/meta', (req, res) => {
    const check = MetaService.verifyHandshake(req.query);
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    res.status(200).type('text/plain').send(check.challenge);
});

apiRouter.post('/webhooks/meta', async (req, res) => {
    const check = MetaService.verifySignature(req.rawBody, req.get('x-hub-signature-256'));
    if (!check.ok) return res.status(check.status).json({ error: check.error });
    try {
        const result = await MetaService.handleWebhook(req.body);
        res.status(200).json({ received: true, ...result });
    } catch (err) {
        console.error('[Meta Webhook Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/integrations/meta/status', (req, res) => {
    res.json({ ...MetaService.status(), webhookUrl: publicWebhookUrl('/api/v1/webhooks/meta'), channels: Object.keys(META_PLATFORMS) });
});

apiRouter.get('/admin/backups', async (req, res) => {
    try { res.json(await BackupService.status()); } catch (err) { res.status(500).json({ error: err.message }); }
});

apiRouter.post('/admin/backups/run', async (req, res) => {
    try { res.status(201).json(await BackupService.run({ actor: actorName(req) })); } catch (err) { res.status(503).json({ error: `Backup failed: ${err.message}` }); }
});

apiRouter.get('/integrations/smrtphone/status', async (req, res) => {
    const ready = configured('PUBLIC_API_URL', 'WEBHOOK_SECRET');
    let lastEventAt = null;
    try {
        const { rows: [row] } = await pool.query("SELECT max(created_at) AS at FROM audit.audit_events WHERE action = 'SMRTPHONE_WEBHOOK'");
        lastEventAt = row?.at || null;
    } catch { /* status stays null when the audit table is unavailable */ }
    res.json({
        ok: ready,
        service: 'smrtPhone webhook receiver',
        status: ready ? 'READY' : 'NOT_CONFIGURED',
        webhookUrl: publicWebhookUrl('/api/v1/webhooks/smrtphone'),
        lastEventAt
    });
});

apiRouter.get('/carrier/status', async (req, res) => {
    await CarrierDispatchService.refreshMailState();
    res.json(CarrierDispatchService.getCarrierStatus());
});

apiRouter.get('/integrations/smrtphone/active-call', (req, res) => {
    const call = SmrtPhoneService.getActiveCall();
    res.json({ ok: true, activeCall: call });
});

apiRouter.post('/integrations/smrtphone/dismiss-call', (req, res) => {
    const result = SmrtPhoneService.dismissActiveCall();
    res.json(result);
});

apiRouter.post('/integrations/smrtphone/simulate-call', (req, res) => {
    return res.status(410).json({
        error: 'Simulation endpoints are disabled in production environment. Real-time calls are synchronized via official smrtPhone webhooks.'
    });
});

// ============================================================================
// BatchLeads Inbound Webhook & Automated Lead Ingestion Engine
// ============================================================================
const handleBatchLeadsWebhook = async (req, res) => {
    if (req.method === 'GET' || req.method === 'HEAD') {
        return res.status(200).json({
            ok: true,
            status: 'READY',
            service: 'BatchLeads Webhook Ingestion Gateway',
            endpoint: '/api/v1/integrations/batchleads/webhook',
            timestamp: new Date().toISOString()
        });
    }
    try {
        console.log('[BatchLeads Webhook] Received payload:', JSON.stringify(req.body).slice(0, 500));
        const result = await BatchLeadsService.ingestWebhook(req.body);
        res.status(201).json(result);
    } catch (err) {
        console.error('[BatchLeads Webhook Error]', err);
        res.status(400).json({ error: err.message });
    }
};

apiRouter.all('/integrations/batchleads/webhook', handleBatchLeadsWebhook);
apiRouter.all('/webhooks/batchleads', handleBatchLeadsWebhook);

apiRouter.get('/integrations/batchleads/status', async (req, res) => {
    const ready = configured('PUBLIC_API_URL', 'WEBHOOK_SECRET');
    let lastLeadAt = null;
    try {
        const { rows: [row] } = await pool.query("SELECT max(created_at) AS at FROM core.leads WHERE first_source_code = 'BATCHLEADS'");
        lastLeadAt = row?.at || null;
    } catch { /* leave null */ }
    res.json({
        ok: ready,
        service: 'BatchLeads webhook receiver',
        status: ready ? 'READY' : 'NOT_CONFIGURED',
        webhookUrl: publicWebhookUrl('/api/v1/integrations/batchleads/webhook'),
        dedicatedSourceCode: 'BATCHLEADS',
        lastLeadAt
    });
});

apiRouter.get('/integrations/podio/status', async (req, res) => {
    try {
        const force = req.query.force === 'true' || req.query.refresh === 'true';
        const status = await PodioSyncService.getStatus(force);
        res.json(status);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/integrations/podio/apps', (req, res) => {
    res.json({
        ok: true,
        workspace: 'Elite Homes USA Group LLC',
        spaceId: 10347996,
        totalApps: Object.keys(PodioSyncService.APPS).length,
        apps: PodioSyncService.APPS
    });
});

apiRouter.post('/integrations/podio/sync-all', async (req, res) => {
    try {
        const summary = await PodioSyncService.syncAll();
        res.json(summary);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

const podioReady = () => configured('PODIO_CLIENT_ID', 'PODIO_APP_TOKEN', 'PODIO_APP_ID');
const notConfigured = (res, key) => res.json({ total: 0, [key]: [], configured: false, notice: 'Podio is not configured, so there is nothing to read.' });

apiRouter.get('/acquisitions/offers', async (req, res) => {
    try {
        if (!podioReady()) return notConfigured(res, 'offers');
        const offers = await PodioSyncService.syncOffers();
        res.json({ total: offers.length, offers });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/offers', async (req, res) => {
    try {
        if (!podioReady()) return notConfigured(res, 'offers');
        const offers = await PodioSyncService.syncOffers();
        res.json({ total: offers.length, offers });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/dispositions/whiteboard', async (req, res) => {
    try {
        if (!podioReady()) return notConfigured(res, 'deals');
        const whiteboard = await PodioSyncService.syncWhiteboard();
        res.json({ total: whiteboard.length, deals: whiteboard });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/integrations/podio/sync', async (req, res) => {
    try {
        const [propsCount, leadsCount] = await Promise.all([
            PodioSyncService.syncProperties(),
            PodioSyncService.syncLeads()
        ]);
        await HealthService.recordSync('podio', true).catch(() => {});
        res.json({
            success: true,
            ok: true,
            propertiesSynced: propsCount,
            leadsSynced: leadsCount,
            message: `Podio synchronization complete: ${leadsCount} leads and ${propsCount} properties synchronized.`
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/integrations/podio/sync-communications', async (req, res) => {
    try {
        const count = await PodioSyncService.syncCommunications();
        res.json({
            success: true,
            ok: true,
            syncedCount: count,
            synced: count,
            message: `Podio communications synchronized live (${count} feeds refreshed)`
        });
    } catch (err) {
        res.status(502).json({ error: err.message });
    }
});

// ============================================================================
// Podio Direct API Connection & Sync
// ============================================================================
apiRouter.post('/integrations/podio/connect', async (req, res) => {
    try {
        const { appId, appToken, username, password } = req.body;
        let authResult;

        if (appId && appToken) {
            authResult = await PodioService.authenticateApp(appId, appToken);
        } else if (username && password) {
            authResult = await PodioService.authenticateUser(username, password);
        } else {
            return res.status(400).json({ error: 'Provide either (appId + appToken) or (username + password)' });
        }

        const accessToken = authResult.access_token;
        const webhookUrl = signedWebhookUrl('/api/v1/webhooks/podio');

        let webhookRegistered = false;
        if (appId) {
            try {
                await PodioService.registerWebhook(accessToken, appId, webhookUrl);
                webhookRegistered = true;
            } catch (wErr) {
                console.warn('[Podio Webhook Registration]', wErr.message);
            }
        }

        db.data.settings = db.data.settings || {};
        db.data.settings.podio = {
            applicationName: 'Hush Hawk Integration',
            clientId: PodioService.CLIENT_ID,
            status: 'CONNECTED',
            webhookUrl,
            appId: appId || null,
            lastConnected: new Date().toISOString()
        };
        db.persist();

        res.json({
            ok: true,
            message: 'Successfully authenticated with Podio API',
            webhookRegistered,
            podio: db.data.settings.podio
        });
    } catch (err) {
        console.error('[Podio Connect Error]', err.message);
        res.status(400).json({ error: err.message });
    }
});

// Interactions
// Everything said and done with one seller, newest first: texts and emails from the conversation desk, logged calls and notes,
// and (for a deal) its offers and stage moves. Matched by phone (last 10 digits), email, address, lead or deal.
apiRouter.get('/activity', async (req, res) => {
    try {
        const digits = v => String(v || '').replace(/\D/g, '').slice(-10);
        const q = req.query || {};
        const phone = digits(q.phone).length === 10 ? digits(q.phone) : null;
        const email = String(q.email || '').trim().toLowerCase().includes('@') ? String(q.email).trim().toLowerCase() : null;
        const address = String(q.address || '').split(',')[0].trim().toLowerCase() || null; // matched on the street line
        const leadId = /^[0-9a-f-]{36}$/i.test(String(q.leadId || '')) ? q.leadId : null;
        const limit = Math.min(Number(q.limit) || 100, 300);
        if (!phone && !email && !address && !leadId && !q.dealId) return res.json({ items: [] });
        const items = [];
        const { rows: msgs } = await pool.query(
            `SELECT m.id, m.sender_type, m.sender_name, m.content, m.sent_at, t.platform_id, t.contact_name
               FROM core.conversation_desk_messages m JOIN core.conversation_desk_threads t ON t.id = m.thread_id
              WHERE ($1::text IS NOT NULL AND right(regexp_replace(coalesce(t.contact_phone, ''), '[^0-9]', '', 'g'), 10) = $1)
                 OR ($2::text IS NOT NULL AND lower(t.contact_email) = $2)
                 OR ($3::text IS NOT NULL AND lower(trim(split_part(t.property_address, ',', 1))) = $3)
              ORDER BY m.sent_at DESC LIMIT $4`, [phone, email, address, limit]);
        msgs.filter(m => !isInternalAlert(m.content)).forEach(m => items.push({ id: 'msg-' + m.id, at: m.sent_at, kind: m.platform_id === 'email' ? 'email' : /sms|text|podio/i.test(m.platform_id) ? 'text' : /smrtphone|call/i.test(m.platform_id) ? 'call' : m.platform_id || 'message',
            direction: /agent|user|team|outbound/i.test(m.sender_type) ? 'out' : 'in', from: m.sender_name, text: readable(m.content) }));
        const { rows: acts } = await pool.query(
            `SELECT i.interaction_id, i.method, i.direction, i.actor_id, i.result, i.notes, i.occurred_at
               FROM core.interactions i LEFT JOIN core.people pe ON pe.person_id = i.person_id LEFT JOIN core.properties pr ON pr.property_id = i.property_id
              WHERE ($1::uuid IS NOT NULL AND i.lead_id = $1)
                 OR ($2::text IS NOT NULL AND right(regexp_replace(coalesce(pe.primary_phone, ''), '[^0-9]', '', 'g'), 10) = $2)
                 OR ($3::text IS NOT NULL AND lower(pe.primary_email) = $3)
                 OR ($5::text IS NOT NULL AND lower(trim(split_part(pr.address_line1, ',', 1))) = $5)
              ORDER BY i.occurred_at DESC LIMIT $4`, [leadId, phone, email, limit, address]);
        // The same message is kept in the conversation and in the log; it is listed once.
        const twin = a => items.some(m => m.id.startsWith('msg-') && m.kind === String(a.method).toLowerCase() && (m.direction === 'out') === (a.direction === 'OUTBOUND') && Math.abs(new Date(m.at) - new Date(a.occurred_at)) < 120000);
        acts.filter(a => !isInternalAlert(a.notes) && !twin(a)).forEach(a => items.push({ id: 'int-' + a.interaction_id, at: a.occurred_at, kind: String(a.method).toLowerCase(), direction: a.direction === 'OUTBOUND' ? 'out' : 'in',
            from: a.actor_id, text: [a.result, readable(a.notes)].filter(Boolean).join(' – ') || (a.method + (a.direction === 'OUTBOUND' ? ' sent' : ' received')) }));
        if (q.dealId) {
            const { rows: [deal] } = await pool.query('SELECT history, offers FROM crm.deal_funnel WHERE id = $1', [q.dealId]);
            (deal?.history || []).forEach((h, i) => {
                const at = h.timestamp || h.at; if (!at) return;
                const text = h.action === 'SELLER_OFFER' ? `${h.by === 'seller' ? 'Seller countered' : 'Offer ' + String(h.status || 'sent').toLowerCase()} at $${Number(h.amount).toLocaleString('en-US')}${h.note ? ' – ' + h.note : ''}`
                    : h.toMilestone ? `Moved to ${h.toMilestone}${h.notes ? ' – ' + h.notes : ''}` : h.action === 'MILESTONE_TOGGLE' ? `${h.stepName || h.stepKey || 'Closing step'} ${h.completed ? 'completed' : 'reopened'}` : (h.notes || h.action || 'Update');
                items.push({ id: 'h-' + i, at, kind: h.action === 'SELLER_OFFER' ? 'offer' : h.toMilestone ? 'stage' : 'checklist', direction: h.by === 'seller' ? 'in' : 'out', from: h.actor || '', text, amount: h.amount || null, status: h.status || null });
            });
            (deal?.offers || []).forEach(o => items.push({ id: 'bo-' + o.id, at: o.receivedAt, kind: 'buyer-offer', direction: 'in', from: o.buyer, text: `Buyer offer from ${o.buyer}: $${Number(o.amount).toLocaleString('en-US')} (${o.status})` }));
        }
        items.sort((a, b) => new Date(b.at) - new Date(a.at));
        res.json({ items: items.slice(0, limit) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/interactions', async (req, res) => {
    try {
        res.json({ interactions: await CrmService.listInteractions({ leadId: req.query.leadId || null, limit: req.query.limit }) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/interactions', async (req, res) => {
    try {
        const interaction = await CrmService.recordInteraction({ ...req.body, actor: actorName(req) });
        res.status(201).json(interaction);
    } catch (err) {
        res.status(err.status || 400).json({ error: err.message });
    }
});

// Outbound Call Dispatch with Section 14 Compliance Gate & Interaction Logging
apiRouter.post('/calls/dispatch', async (req, res) => {
    try {
        const { recipientPhone, leadId, personId, propertyId, actor = actorName(req), notes = '', templateId = 'tmpl-seller-outreach-v1' } = req.body;
        if (!recipientPhone) {
            return res.status(400).json({ error: 'recipientPhone is required' });
        }

        // 1. Mandatory 6-Step Compliance Gate (Blueprint Section 14)
        const compliance = await ComplianceService.evaluateOutboundRequest({
            channel: 'CALL',
            recipientPhone,
            personId: personId || null,
            user: req.user,
        });

        if (!compliance.allowed) {
            return res.status(403).json({
                error: 'OUTBOUND_CALL_BLOCKED_BY_COMPLIANCE_GATE',
                details: compliance.checks.find(c => !c.passed)?.reason,
                compliance
            });
        }

        // 2. Dispatch Live Call or Provide Click-to-Dial Native Link
        const carrierResult = await CarrierDispatchService.dispatchCall({ to: recipientPhone });

        // 3. Log Interaction to core.interactions (PostgreSQL RDS). Pages that only know the number get the
        // call matched to the person (and their latest lead) by the last 10 digits, so it counts as contact.
        let ids = { leadId: leadId || null, personId: personId || null, propertyId: propertyId || null };
        const tail = String(recipientPhone).replace(/\D/g, '').slice(-10);
        if (!ids.leadId && !ids.personId && tail.length === 10) {
            const { rows: [match] } = await pool.query(
                `SELECT pe.person_id, l.lead_id, l.property_id
                 FROM core.people pe
                 LEFT JOIN LATERAL (SELECT lead_id, property_id FROM core.leads WHERE person_id = pe.person_id ORDER BY created_at DESC LIMIT 1) l ON TRUE
                 WHERE right(regexp_replace(coalesce(pe.primary_phone, ''), '\\D', '', 'g'), 10) = $1
                    OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(pe.phones, '[]'::jsonb)) ph WHERE right(regexp_replace(coalesce(ph->>'raw', ''), '\\D', '', 'g'), 10) = $1)
                 ORDER BY pe.updated_at DESC LIMIT 1`, [tail]);
            if (match) ids = { leadId: match.lead_id || null, personId: match.person_id, propertyId: ids.propertyId || match.property_id || null };
        }
        const interaction = await CrmService.recordInteraction({
            ...ids,
            method: 'CALL',
            direction: 'OUTBOUND',
            actor,
            result: carrierResult.liveCarrier ? 'CALL_BRIDGED' : 'CLICK_TO_DIAL',
            notes: notes || `Outbound phone call initiated to ${recipientPhone} [${carrierResult.provider.toUpperCase()} Status: ${carrierResult.status}]`
        });

        // 4. Emit Operational Notification
        const notifId = crypto.randomUUID();
        await pool.query(
            `INSERT INTO ops.notifications (notification_id, title, body, category, priority, color, icon, is_read, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, false, NOW())`,
            [
                notifId,
                `Outbound Call: ${recipientPhone}`,
                `Call initiated by ${actor} (${carrierResult.provider.toUpperCase()}). Compliance gate passed.`,
                'PIPELINE',
                'LOW',
                'gold',
                'phone'
            ]
        );

        res.status(200).json({
            success: true,
            status: 'CALL_DISPATCHED',
            channel: 'CALL',
            recipientPhone,
            compliance,
            interaction,
            carrier: carrierResult
        });
    } catch (err) {
        console.error('[Call Dispatch Error]', err);
        res.status(500).json({ error: err.message });
    }
});

// Tasks
// Day a task is due (YYYY-MM-DD), from its stored date or a date typed into its due text; time-only text means the day it was made.
const BUSINESS_TZ = 'America/New_York';
const ymdIn = d => new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const businessToday = () => ymdIn(new Date());
function parseDueDay(value) {
    const raw = String(value || '').trim();
    if (!raw || !/\d/.test(raw)) return null;
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(raw);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; const mo = +m[1], d = +m[2]; if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return null; }
    if (/^(today\s+)?\d{1,2}:\d{2}/i.test(raw)) return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : ymdIn(d);
}
function taskDueOn(r) {
    if (r.due_date) return ymdIn(new Date(r.due_date));
    const typed = parseDueDay(r.due_time);
    if (typed) return typed;
    return /today|^\d{1,2}:\d{2}/i.test(String(r.due_time || '')) && r.created_at ? ymdIn(new Date(r.created_at)) : null;
}

apiRouter.get('/tasks', async (req, res) => {
    try {
        try {
            const { rows } = await pool.query(`
                SELECT t.task_id, t.title, t.due_date, t.status, t.owner_id, t.category, t.priority,
                       t.is_completed, t.due_time, t.linked_entity_type, t.linked_entity_id, t.created_at, t.completed_at,
                       t.description AS task_description, t.deal_ref,
                       p.address_line1 as property_address, p.city as property_city, p.parcel_raw,
                       pe.full_name as rep_name, w.contact_email, w.contact_phone, coalesce(lp.full_name, th.contact_name, sc.seller_name) AS contact_name,
                       lpr.address_line1 AS lead_address, lpr.city AS lead_city, coalesce(nullif(th.property_address, ''), sc.property_address) AS thread_address, l.lead_kind
                FROM core.tasks t
                LEFT JOIN core.properties p ON t.linked_entity_id = p.property_id
                LEFT JOIN core.people pe ON t.owner_id = pe.person_id::text
                -- Who the task is about: the lead it was made from, or the address written in it ("Follow up with name@domain.com").
                LEFT JOIN core.leads l ON t.linked_entity_type = 'LEAD' AND l.lead_id = t.linked_entity_id
                LEFT JOIN core.people lp ON lp.person_id = l.person_id
                LEFT JOIN core.properties lpr ON lpr.property_id = l.property_id
                LEFT JOIN LATERAL (SELECT coalesce(nullif(t.contact_email, ''), lp.primary_email, substring(t.title from '[[:alnum:]._%+-]+@[[:alnum:].-]+[.][[:alpha:]]{2,}')) AS email) e ON TRUE
                LEFT JOIN LATERAL (SELECT contact_name, contact_phone, property_address FROM core.conversation_desk_threads WHERE e.email IS NOT NULL AND lower(contact_email) = lower(e.email) ORDER BY last_message_at DESC LIMIT 1) th ON TRUE
                LEFT JOIN LATERAL (SELECT seller_name, phone, property_address FROM crm.seller_contacts WHERE e.email IS NOT NULL AND lower(email) = lower(e.email) ORDER BY (coalesce(phone, '') = ''), updated_at DESC LIMIT 1) sc ON TRUE
                LEFT JOIN LATERAL (SELECT e.email AS contact_email, coalesce(nullif(t.contact_phone, ''), nullif(lp.primary_phone, ''), nullif(th.contact_phone, ''), nullif(sc.phone, '')) AS contact_phone) w ON TRUE
                ORDER BY t.is_completed ASC, t.created_at DESC
            `);
            if (rows && rows.length > 0) {
                const formatted = rows.map(r => {
                    const dueDateStr = r.due_time || (r.due_date ? new Date(r.due_date).toLocaleDateString() : 'Today 5:00 PM');
                    // One rule for "overdue" everywhere (Team & Operations, HawkAI, Tasks): the due day is before today.
                    const dueOn = taskDueOn(r);
                    const done = Boolean(r.is_completed || r.status === 'COMPLETED' || r.status === 'Done');
                    const today = businessToday();
                    const dueStatus = !dueOn ? 'normal' : done ? 'done' : dueOn < today ? 'overdue' : dueOn === today ? 'today' : 'normal';
                    const dealAddress = r.property_address
                        ? `${r.property_address}${r.property_city ? ', ' + r.property_city : ''}`
                        : '';
                    const parcelNumber = r.parcel_raw ? `DUV-${r.parcel_raw}` : '';
                    const assignee = r.rep_name || r.owner_id || '';
                    const initials = assignee.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() || '–';
                    return {
                        id: r.task_id,
                        task_id: r.task_id,
                        title: r.title || 'Untitled Task',
                        description: r.task_description || (r.linked_entity_type ? `${r.linked_entity_type} Task` : ''),
                        status: r.status || 'PENDING',
                        is_completed: Boolean(r.is_completed || r.status === 'COMPLETED' || r.status === 'Done'),
                        done: Boolean(r.is_completed || r.status === 'COMPLETED' || r.status === 'Done'),
                        category: r.category || 'Title & Escrow',
                        priority: r.priority || 'High',
                        dueDate: dueDateStr,
                        dueStatus: dueStatus,
                        deal: r.deal_ref || dealAddress,
                        dealRef: r.deal_ref || null,
                        parcel: parcelNumber,
                        assignee: assignee,
                        repInitials: initials,
                        contactName: r.contact_name || '',
                        contactEmail: r.contact_email || '',
                        contactPhone: r.contact_phone || '',
                        contactAddress: r.lead_address ? [r.lead_address, r.lead_city].filter(Boolean).join(', ') : /\d/.test(r.thread_address || '') ? r.thread_address : '',
                        // Made from an email a system sent (DocuSign, alerts), so there is nobody to call.
                        automated: r.lead_kind === 'AUTOMATED',
                        leadId: r.linked_entity_type === 'LEAD' ? r.linked_entity_id : null,
                        dueOn,
                        dueTime: r.due_time || null,
                        completedAt: r.completed_at || null,
                        created_at: r.created_at
                    };
                });
                return res.json({ total: formatted.length, tasks: formatted });
            }
            return res.json({ total: 0, tasks: [] });
        } catch (dbErr) {
            throw dbErr;
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/tasks', async (req, res) => {
    try {
        const { title, deal, description, category, dueDate, priority, assignee, contactEmail, contactPhone } = req.body || {};
        if (!title || !String(title).trim()) return res.status(400).json({ error: 'Task title is required' });
        const rep = assignee || actorName(req);
        // A real calendar date is kept as a date too, so every page can tell when the task is due.
        const dueDay = parseDueDay(dueDate);
        if (dueDate && String(dueDate).trim() && /\d/.test(String(dueDate)) && !dueDay && !/^(today\s+)?\d{1,2}:\d{2}/i.test(String(dueDate).trim())) {
            return res.status(400).json({ error: 'The due date is not a valid date.' });
        }
        const { rows: [row] } = await pool.query(
            `INSERT INTO core.tasks (title, status, category, priority, is_completed, due_time, due_date, owner_id, description, deal_ref, contact_email, contact_phone)
             VALUES ($1, 'PENDING', $2, $3, false, $4, $5::timestamptz, $6, $7, $8, $9, $10) RETURNING *`,
            [String(title).trim(), category || 'General', priority || 'Medium', dueDate || null, dueDay ? dueDay + 'T12:00:00Z' : null, rep, description ? String(description).trim() : null, deal ? String(deal).trim() : null, String(contactEmail || '').trim() || null, String(contactPhone || '').trim() || null]);
        await audit(pool, { actor: actorName(req), action: 'TASK_CREATED', entityType: 'TASK', entityId: row.task_id, diff: { title: row.title, assignee: rep } });
        const due = row.due_time || '';
        res.status(201).json({
            id: row.task_id, task_id: row.task_id, title: row.title, description: description || '', deal: deal || '', dealRef: row.deal_ref || null, dueOn: dueDay, parcel: '',
            status: row.status, done: false, is_completed: false, category: row.category, priority: row.priority,
            dueDate: due, dueStatus: !dueDay ? 'normal' : dueDay < businessToday() ? 'overdue' : dueDay === businessToday() ? 'today' : 'normal',
            assignee: rep, repInitials: rep.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase(), created_at: row.created_at
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.patch('/tasks/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { done, status, is_completed, assignee } = req.body || {};
        const statusGiven = done !== undefined || is_completed !== undefined || status !== undefined;
        let r;
        if (statusGiven) {
            const isDone = done !== undefined ? Boolean(done) : (is_completed !== undefined ? Boolean(is_completed) : (status === 'COMPLETED' || status === 'Done'));
            const newStatus = isDone ? 'COMPLETED' : (['PENDING', 'IN_PROGRESS', 'WAITING', 'REVIEW', 'CANCELLED'].includes(status) ? status : 'PENDING');
            ({ rows: [r] } = await pool.query(
                `UPDATE core.tasks SET is_completed = $1, status = $2, completed_at = CASE WHEN $1 THEN NOW() ELSE NULL END WHERE task_id::text = $3 RETURNING *`,
                [isDone, newStatus, id]));
            if (!r) return res.status(404).json({ error: 'Task not found' });
            await audit(pool, { actor: actorName(req), action: 'TASK_STATUS_UPDATED', entityType: 'TASK', entityId: r.task_id, diff: { status: r.status } });
        }
        let assigneeName;
        if (assignee !== undefined) {
            const name = String(assignee || '').trim();
            if (!name) return res.status(400).json({ error: 'Assignee name is required' });
            const { rows: people } = await pool.query(`SELECT full_name FROM core.people WHERE lower(full_name) = lower($1) LIMIT 1`, [name]);
            const ownerId = people.length ? people[0].full_name : name; assigneeName = ownerId;
            ({ rows: [r] } = await pool.query(`UPDATE core.tasks SET owner_id = $1 WHERE task_id::text = $2 RETURNING *`, [ownerId, id]));
            if (!r) return res.status(404).json({ error: 'Task not found' });
            await audit(pool, { actor: actorName(req), action: 'TASK_ASSIGNED', entityType: 'TASK', entityId: r.task_id, diff: { assignee: assigneeName || null } });
        }
        // Edit and Reschedule: the wording, the day, and who the task is about.
        const edit = req.body || {}, sets = [], vals = [id];
        const put = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
        if ('title' in edit) { if (!String(edit.title || '').trim()) return res.status(400).json({ error: 'Task title is required' }); put('title', String(edit.title).trim()); }
        if ('description' in edit) put('description', String(edit.description || '').trim() || null);
        if ('contactEmail' in edit) put('contact_email', String(edit.contactEmail || '').trim() || null);
        if ('contactPhone' in edit) put('contact_phone', String(edit.contactPhone || '').trim() || null);
        if ('dueDate' in edit) {
            const day = edit.dueDate ? parseDueDay(edit.dueDate) : null;
            if (edit.dueDate && !day) return res.status(400).json({ error: 'The due date is not a valid date.' });
            put('due_date', day ? day + 'T12:00:00Z' : null); put('due_time', edit.dueDate || null);
        }
        if (sets.length) {
            ({ rows: [r] } = await pool.query(`UPDATE core.tasks SET ${sets.join(', ')} WHERE task_id::text = $1 RETURNING *`, vals));
            if (!r) return res.status(404).json({ error: 'Task not found' });
            await audit(pool, { actor: actorName(req), action: 'TASK_UPDATED', entityType: 'TASK', entityId: r.task_id, diff: { fields: Object.keys(edit) } });
        }
        if (!r) return res.status(400).json({ error: 'Nothing to update' });
        res.json({ id: r.task_id, task_id: r.task_id, title: r.title, status: r.status, is_completed: r.is_completed, done: r.is_completed, ...(assignee !== undefined ? { assignee: assigneeName || null } : {}) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.delete('/tasks/:id', async (req, res) => {
    try {
        const { rows: [r] } = await pool.query('DELETE FROM core.tasks WHERE task_id::text = $1 RETURNING task_id, title', [req.params.id]);
        if (!r) return res.status(404).json({ error: 'Task not found' });
        await audit(pool, { actor: actorName(req), action: 'TASK_DELETED', entityType: 'TASK', entityId: r.task_id, diff: { title: r.title } });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// 7.5. Real-Time Operational Notifications (Escrow, Pipeline, Leads, Compliance)
// ============================================================================
function formatRelativeTime(date) {
    if (!date) return '';
    const diffMs = Date.now() - new Date(date).getTime();
    if (diffMs < 0) return 'Just now';
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins} min${diffMins === 1 ? '' : 's'} ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours} hr${diffHours === 1 ? '' : 's'} ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
}

// Exclude the five demonstration alerts shipped by the original seed.
const demoNotificationIds = [
    'a1000000-0000-0000-0000-000000000001',
    'a2000000-0000-0000-0000-000000000002',
    'a3000000-0000-0000-0000-000000000003',
    'a4000000-0000-0000-0000-000000000004',
    'a5000000-0000-0000-0000-000000000005'
];

apiRouter.get('/notifications', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const { rows: [result] } = await pool.query(`
            WITH live_notifications AS (
                SELECT * FROM ops.notifications WHERE notification_id <> ALL($1::uuid[]) AND (recipient IS NULL OR recipient = $3)
            ), latest AS (
                SELECT * FROM live_notifications
                WHERE NOT $2::boolean OR is_read = false
                ORDER BY created_at DESC, notification_id DESC
                LIMIT 50
            )
            SELECT
                (SELECT count(*)::int FROM live_notifications WHERE is_read = false) AS unread_count,
                coalesce(json_agg(latest ORDER BY latest.created_at DESC, latest.notification_id DESC), '[]') AS notifications
            FROM latest
        `, [demoNotificationIds, req.query.unread_only === 'true', actorName(req)]);

        res.json({
            total: result.notifications.length,
            unread_count: result.unread_count,
            notifications: result.notifications.map(n => ({
                id: n.notification_id,
                notification_id: n.notification_id,
                title: n.title,
                body: n.body,
                category: n.category,
                priority: n.priority,
                color: n.color,
                icon: n.icon,
                action_url: n.action_url,
                is_read: n.is_read,
                read_at: n.read_at,
                created_at: n.created_at,
                time: formatRelativeTime(n.created_at)
            }))
        });
    } catch (err) {
        console.error('[Notifications GET Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/notifications', async (req, res) => {
    try {
        const {
            title,
            body,
            category = 'SYSTEM',
            priority = 'NORMAL',
            color = 'blue',
            icon = 'bell',
            action_url = null,
            metadata = {}
        } = req.body || {};

        if (!title || !body) {
            return res.status(400).json({ error: 'title and body are required' });
        }

        const notification_id = crypto.randomUUID();
        const insertRes = await pool.query(
            `INSERT INTO ops.notifications 
             (notification_id, title, body, category, priority, color, icon, action_url, metadata, is_read, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, false, NOW())
             RETURNING *`,
            [notification_id, title, body, category, priority, color, icon, action_url, metadata]
        );

        const row = insertRes.rows[0];
        res.status(201).json({
            notification: {
                id: row.notification_id,
                ...row,
                time: 'Just now'
            }
        });
    } catch (err) {
        console.error('[Notifications POST Error]', err.message);
        res.status(500).json({ error: err.message });
    }
});

apiRouter.patch('/notifications/:id/read', async (req, res) => {
    try {
        const { id } = req.params;
        await pool.query(
            `UPDATE ops.notifications SET is_read = true, read_at = NOW() WHERE notification_id = $1`,
            [id]
        );
        res.json({ success: true, notification_id: id });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/notifications/mark-all-read', async (req, res) => {
    try {
        await pool.query(`UPDATE ops.notifications SET is_read = true, read_at = NOW() WHERE is_read = false AND (recipient IS NULL OR recipient = $1)`, [actorName(req)]);
        res.json({ success: true, message: 'All notifications marked as read' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.delete('/notifications/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await pool.query(`DELETE FROM ops.notifications WHERE notification_id = $1`, [id]);
        res.json({ success: true, deleted_id: id });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/notifications/clear-all', async (req, res) => {
    try {
        await pool.query(`DELETE FROM ops.notifications WHERE recipient IS NULL OR recipient = $1`, [actorName(req)]);
        res.json({ success: true, message: 'All notifications cleared' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// 8. Human Review Loop (identity candidates)
// ============================================================================
apiRouter.get('/review/queue', async (req, res) => {
    try {
        res.json({ queue: await IdentityService.getReviewQueue({ status: req.query.status || null, limit: req.query.limit }) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/review/decision', async (req, res) => {
    try {
        const { candidateId, decision, reason } = req.body || {};
        res.json(await IdentityService.submitDecision({ candidateId, decision, reason, actor: actorName(req) }));
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

apiRouter.post('/review/reverse', async (req, res) => {
    try {
        if (!req.user?.isAdmin) return res.status(403).json({ error: 'Administrator access is required to reverse a decision.' });
        const { decisionId, reversalReason } = req.body || {};
        res.json(await IdentityService.reverseDecision({ decisionId, reversalReason, actor: actorName(req) }));
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// ============================================================================
// 9. Connectors, imports and raw evidence
// ============================================================================
const sendError = (res, err) => res.status(err.status || 500).json({ error: err.message });

apiRouter.get('/connectors', async (req, res) => {
    try { res.json({ connectors: await ConnectorService.getRegistry() }); } catch (err) { sendError(res, err); }
});

apiRouter.post('/connectors', async (req, res) => {
    try {
        if (!req.user?.isAdmin) return res.status(403).json({ error: 'Administrator access is required.' });
        res.status(201).json(await ConnectorService.upsertConnector(req.body, actorName(req)));
    } catch (err) { sendError(res, err); }
});

apiRouter.post('/connectors/:id/approval', async (req, res) => {
    try { res.json(await ConnectorService.setApproval(req.params.id, req.body || {}, actorName(req))); } catch (err) { sendError(res, err); }
});

apiRouter.post('/connectors/:id/run', async (req, res) => {
    try { res.json({ success: true, run: await ConnectorService.runConnector(req.params.id, { actor: actorName(req) }) }); } catch (err) { sendError(res, err); }
});

apiRouter.get('/connectors/runs', async (req, res) => {
    try { res.json({ runs: await ConnectorService.listRuns(req.query.limit) }); } catch (err) { sendError(res, err); }
});

apiRouter.get('/raw/source-records', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT source_record_id, source_system, jurisdiction, source_external_id, observed_at, source_url, payload_hash, parser_version
             FROM raw.source_records ORDER BY observed_at DESC LIMIT $1 OFFSET $2`, [Math.min(Number(req.query.limit) || 200, 1000), Number(req.query.offset) || 0]);
        res.json({ records: rows });
    } catch (err) { sendError(res, err); }
});

// Manual / pushed imports: records are already in the canonical shape.
apiRouter.post('/imports', async (req, res) => {
    try {
        const { records, countyCode, sourceSystem, importType } = req.body || {};
        res.status(201).json(await ConnectorService.ingest({ records, countyCode, sourceSystem, importType: importType || 'EVENT', actor: actorName(req) }));
    } catch (err) { sendError(res, err); }
});

apiRouter.get('/imports', async (req, res) => {
    try { res.json({ imports: await ConnectorService.listImports(req.query.limit) }); } catch (err) { sendError(res, err); }
});

apiRouter.get('/imports/:id', async (req, res) => {
    try { res.json(await ConnectorService.getImport(req.params.id)); } catch (err) { sendError(res, err); }
});

// ============================================================================
// 10. Relationship graph (Postgres projection + Neo4j sync status)
// ============================================================================
apiRouter.get('/graph/projection', async (req, res) => {
    try { res.json(await GraphService.getGraphProjection({ filterEntityId: req.query.entityId || null, limit: req.query.limit })); } catch (err) { sendError(res, err); }
});

apiRouter.get('/graph/reconciliation', async (req, res) => {
    try { res.json(await GraphService.runReconciliation()); } catch (err) { sendError(res, err); }
});

apiRouter.post('/graph/sync', async (req, res) => {
    try { res.json(await GraphService.syncOutbox()); } catch (err) { sendError(res, err); }
});

// ============================================================================
// 11. Compliance gate and suppression
// ============================================================================
apiRouter.post('/compliance/evaluate', async (req, res) => {
    try {
        const b = req.body || {};
        res.json(await ComplianceService.evaluateOutboundRequest({ channel: b.channel, recipientPhone: b.recipientPhone, recipientEmail: b.recipientEmail,
            recipientAddress: b.recipientAddress, personId: b.personId, campaignId: b.campaignId, user: req.user }));
    } catch (err) { sendError(res, err); }
});

apiRouter.get('/compliance/suppression', async (req, res) => {
    try { res.json({ records: await ComplianceService.listSuppression() }); } catch (err) { sendError(res, err); }
});

apiRouter.post('/compliance/suppression/import', async (req, res) => {
    try {
        const b = req.body || {};
        const entries = Array.isArray(b.entries) ? b.entries : String(b.text || '').split(/[\r\n,;]+/).map(s => s.trim()).filter(Boolean);
        res.status(201).json(await ComplianceService.importSuppression({ entries, reason: b.reason, source: b.source, actor: actorName(req) }));
    } catch (err) { sendError(res, err); }
});

apiRouter.post('/compliance/suppression', async (req, res) => {
    try {
        const b = req.body || {};
        res.status(201).json(await ComplianceService.addSuppression({ type: b.type, value: b.value, reason: b.reason, source: b.source, actor: actorName(req) }));
    } catch (err) { sendError(res, err); }
});

// ============================================================================
// 12. Dictionaries, governance and audit (admin)
// ============================================================================
apiRouter.get('/admin/pillars', async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT * FROM ref.pillars ORDER BY pillar_code');
        res.json({ total: rows.length, pillars: rows });
    } catch (err) { sendError(res, err); }
});

// Activation is a deliberate administrator action and is audited: nothing is enabled automatically.
apiRouter.patch('/admin/pillars/:code', async (req, res) => {
    try {
        const { review_status, production_enabled } = req.body || {};
        if (review_status && !['APPROVED', 'NEEDS_REVIEW', 'PROPOSED', 'RETIRED'].includes(review_status)) return res.status(400).json({ error: 'Invalid review_status.' });
        const row = await withTransaction(async client => {
            const { rows: [before] } = await client.query('SELECT * FROM ref.pillars WHERE pillar_code = $1 FOR UPDATE', [req.params.code]);
            if (!before) throw Object.assign(new Error('Pillar not found.'), { status: 404 });
            const status = review_status || before.review_status;
            const enabled = production_enabled === undefined ? before.production_enabled : Boolean(production_enabled);
            if (enabled && status !== 'APPROVED') throw Object.assign(new Error('Only an APPROVED pillar can be enabled in production.'), { status: 400 });
            const { rows: [after] } = await client.query('UPDATE ref.pillars SET review_status = $2, production_enabled = $3 WHERE pillar_code = $1 RETURNING *', [req.params.code, status, enabled]);
            await audit(client, { actor: actorName(req), action: 'PILLAR_GOVERNANCE_CHANGED', entityType: 'PILLAR', entityId: crypto.randomUUID(),
                diff: { pillar: req.params.code, before: { review_status: before.review_status, production_enabled: before.production_enabled }, after: { review_status: status, production_enabled: enabled } } });
            return after;
        });
        res.json(row);
    } catch (err) { sendError(res, err); }
});

apiRouter.get('/admin/counties', async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT * FROM ref.counties ORDER BY county_code');
        res.json({ total: rows.length, counties: rows });
    } catch (err) { sendError(res, err); }
});

apiRouter.get('/admin/lead-sources', async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT * FROM ref.lead_sources ORDER BY source_code');
        res.json({ total: rows.length, lead_sources: rows });
    } catch (err) { sendError(res, err); }
});

apiRouter.get('/admin/dictionaries', async (req, res) => {
    try {
        const [methods, roles, platforms] = await Promise.all([
            pool.query('SELECT * FROM ref.contact_methods ORDER BY method_code'),
            pool.query('SELECT * FROM ref.person_roles ORDER BY role_code'),
            pool.query('SELECT * FROM ref.platforms ORDER BY platform_code')
        ]);
        res.json({ contact_methods: methods.rows, person_roles: roles.rows, platforms: platforms.rows });
    } catch (err) { sendError(res, err); }
});

apiRouter.get('/admin/audit-log', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT * FROM audit.audit_events WHERE ($1::text IS NULL OR entity_type = $1) ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
            [req.query.entityType || null, Math.min(Number(req.query.limit) || 200, 1000), Number(req.query.offset) || 0]);
        res.json({ audit_events: rows });
    } catch (err) { sendError(res, err); }
});

apiRouter.get('/admin/outbox', async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT * FROM ops.outbox_events ORDER BY created_at DESC LIMIT $1', [Math.min(Number(req.query.limit) || 200, 1000)]);
        res.json({ outbox_events: rows });
    } catch (err) { sendError(res, err); }
});

apiRouter.get('/admin/sync-map', async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT * FROM crm.external_sync_map ORDER BY last_sync_at DESC NULLS LAST LIMIT 1000');
        res.json({ sync_map: rows });
    } catch (err) { sendError(res, err); }
});

// ============================================================================
// 13. Reports: unique counts only (a lead linked to four pillars is still one lead)
// ============================================================================
apiRouter.get('/reports/overview', async (req, res) => {
    try {
        const [{ rows: [k] }, { rows: attribution }, { rows: pillars }, { rows: stages }] = await Promise.all([
            pool.query(`SELECT (SELECT count(*) FROM core.leads WHERE lead_kind IN ('SELLER','NEEDS_REVIEW'))::int AS unique_leads,
                               (SELECT count(*) FROM core.leads WHERE lead_kind = 'NEEDS_REVIEW')::int AS leads_needing_review,
                               (SELECT count(*) FROM core.leads WHERE lead_kind IN ('BUSINESS','AUTOMATED','INTERNAL'))::int AS non_seller_contacts,
                               (SELECT count(*) FROM core.properties)::int AS total_properties,
                               (SELECT count(*) FROM core.pillar_events)::int AS total_pillar_events,
                               (SELECT count(*) FROM core.people)::int AS unique_contacts,
                               (SELECT count(*) FROM raw.source_records)::int AS raw_source_evidence,
                               (SELECT count(*) FROM rel.identity_candidates WHERE status = 'PENDING')::int AS pending_human_reviews,
                               (SELECT count(*) FROM crm.suppression_records)::int AS suppressed_contacts,
                               (SELECT count(*) FROM ops.outbox_events WHERE published_at IS NULL)::int AS outbox_pending,
                               coalesce((SELECT extract(epoch FROM now() - min(created_at))::int FROM ops.outbox_events WHERE published_at IS NULL), 0) AS outbox_oldest_pending_seconds`),
            pool.query("SELECT coalesce(first_source_code, 'UNKNOWN') AS key, count(*)::int AS n FROM core.leads WHERE lead_kind IN ('SELLER','NEEDS_REVIEW') GROUP BY 1 ORDER BY n DESC"),
            pool.query('SELECT pillar_code AS key, count(*)::int AS n FROM core.pillar_events GROUP BY 1 ORDER BY n DESC'),
            pool.query("SELECT status AS key, count(*)::int AS n FROM core.leads WHERE lead_kind IN ('SELLER','NEEDS_REVIEW') GROUP BY 1 ORDER BY n DESC")
        ]);
        const toMap = rows => Object.fromEntries(rows.map(r => [r.key, r.n]));
        res.json({ kpis: k, attribution_breakdown: toMap(attribution), pillar_event_breakdown: toMap(pillars), pipeline_stages_breakdown: toMap(stages), generated_at: new Date().toISOString() });
    } catch (err) { sendError(res, err); }
});

// ============================================================================
// 15. Operational CRM Workspaces (Buyers, Contracts, Contacts, Tasks)
// ============================================================================

// --- Cash Buyers (PostgreSQL crm.cash_buyers) ---
const buyerDto = r => ({
    id: r.id, name: r.full_name, company: r.company || '', phone: r.phone || '', email: r.email || '', location: r.location || '',
    zips: r.zips || [], min: r.price_min === null ? null : Number(r.price_min), max: r.price_max === null ? null : Number(r.price_max),
    types: r.property_types || r.buy_box || '', pofVerified: r.pof_verified, notes: r.notes || '', status: r.status || '',
    podioItemId: r.podio_item_id || null, created_at: r.created_at
});

const handleGetBuyers = async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT * FROM crm.cash_buyers ORDER BY created_at DESC');
        res.json({ total: rows.length, buyers: rows.map(buyerDto) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

apiRouter.get('/buyers', handleGetBuyers);
apiRouter.get('/cash-buyers', handleGetBuyers);

const handlePostBuyer = async (req, res) => {
    try {
        const name = req.body.name || req.body.full_name;
        const { company, phone, email, location, zips, min, max, types, notes, pofVerified } = req.body;
        if (!name || !String(name).trim()) return res.status(400).json({ error: 'Name is required' });
        if (!phone && !email) return res.status(400).json({ error: 'A phone number or email is required' });
        const buyerId = 'b-' + crypto.randomUUID();
        const zipList = Array.isArray(zips) ? zips : (typeof zips === 'string' ? zips.split(',').map(z => z.trim()).filter(Boolean) : []);
        const num = v => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

        const { rows: [row] } = await pool.query(
            `INSERT INTO crm.cash_buyers (id, full_name, company, phone, email, location, zips, price_min, price_max, property_types, buy_box, pof_verified, notes)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10,$11,$12) RETURNING *`,
            [buyerId, String(name).trim(), company || null, phone || null, email || null, location || null, zipList, num(min), num(max), types || null, Boolean(pofVerified), notes || null]);
        await audit(pool, { actor: actorName(req), action: 'BUYER_CREATED', entityType: 'BUYER', entityId: crypto.randomUUID(), diff: { buyerId, name } });

        let podio = { pushed: false };
        if (configured('PODIO_CLIENT_ID', 'PODIO_APP_TOKEN')) {
            try {
                const podioBuyer = await PodioSyncService.createCashBuyerInPodio({ name, company, phone, email, criteria: notes || types || '', min, max, propertyType: types, notes: `Created in HushHawk (${buyerId})` });
                if (podioBuyer?.item_id) {
                    await pool.query('UPDATE crm.cash_buyers SET podio_item_id = $2 WHERE id = $1', [buyerId, String(podioBuyer.item_id)]);
                    podio = { pushed: true, podioItemId: podioBuyer.item_id };
                }
            } catch (pBuyerErr) {
                podio = { pushed: false, error: pBuyerErr.message };
            }
        }
        res.status(201).json({ ...buyerDto(row), podio });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

apiRouter.post('/buyers', handlePostBuyer);
apiRouter.post('/cash-buyers', handlePostBuyer);

const handleDeleteBuyer = async (req, res) => {
    try {
        const { rows: [row] } = await pool.query('DELETE FROM crm.cash_buyers WHERE id = $1 RETURNING id, full_name, podio_item_id', [req.params.id]);
        if (!row) return res.status(404).json({ error: 'Buyer not found' });
        // A buyer that lives in Podio must be removed there too, otherwise the next sync brings it back.
        const podioItemId = row.podio_item_id || (/^b-\d+$/.test(row.id) ? row.id.slice(2) : null);
        let podio = { removed: false };
        if (podioItemId && configured('PODIO_CLIENT_ID', 'PODIO_APP_TOKEN')) {
            try {
                const auth = await PodioService.authenticateApp(PodioSyncService.LEADS_APP_ID, PodioSyncService.APP_TOKEN);
                await PodioService.deleteItem(auth.access_token, podioItemId);
                podio = { removed: true };
            } catch (podioErr) {
                podio = { removed: false, error: podioErr.message };
            }
        }
        await audit(pool, { actor: actorName(req), action: 'BUYER_DELETED', entityType: 'BUYER', entityId: crypto.randomUUID(), diff: { buyerId: row.id, name: row.full_name } });
        res.json({ success: true, deleted: row.id, podio });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

apiRouter.delete('/buyers/:id', handleDeleteBuyer);
apiRouter.delete('/cash-buyers/:id', handleDeleteBuyer);

// ============================================================================
// Deal-Flow Funnel (12 Milestones) Management API (Canonical PostgreSQL RDS)
// ============================================================================
apiRouter.get('/deal-funnel', async (req, res) => {
    try {
        const funnel = await DealFunnelService.getFunnel();
        res.json(funnel);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

const handleAdvanceDeal = async (req, res) => {
    try {
        const { dealId, targetMilestoneIndex, newMilestoneIndex, notes } = req.body;
        if (!dealId) return res.status(400).json({ error: 'dealId is required' });
        const target = targetMilestoneIndex !== undefined ? targetMilestoneIndex : newMilestoneIndex;
        const result = await DealFunnelService.advanceDeal({
            dealId,
            targetMilestoneIndex: target,
            notes,
            actor: actorName(req)
        });
        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
};

apiRouter.patch('/deal-funnel/advance', handleAdvanceDeal);
apiRouter.post('/deal-funnel/advance', handleAdvanceDeal);

apiRouter.post('/deal-funnel/deals', async (req, res) => {
    try {
        const newDeal = await DealFunnelService.createDeal(req.body, actorName(req));
        res.status(201).json(newDeal);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.post('/deal-funnel', async (req, res) => {
    try {
        const newDeal = await DealFunnelService.createDeal(req.body, actorName(req));
        res.status(201).json(newDeal);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// One deal, for pages that are opened with ?deal= (Contracts, Acquisitions).
apiRouter.get('/deal-funnel/deals/:id', async (req, res) => {
    try {
        const { rows: [row] } = await pool.query('SELECT * FROM crm.deal_funnel WHERE id = $1 OR code = $1 LIMIT 1', [req.params.id]);
        if (!row) return res.status(404).json({ ok: false, error: 'Deal not found.' });
        res.json({ ok: true, deal: DealFunnelService.mapRow(row) });
    } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});

apiRouter.put('/deal-funnel/deals/:id', async (req, res) => {
    try {
        const updated = await DealFunnelService.updateDeal(req.params.id, req.body);
        res.json(updated);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.delete('/deal-funnel/deals/:id', async (req, res) => {
    try {
        const deleted = await DealFunnelService.deleteDeal(req.params.id);
        res.json({ success: true, deleted });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// ============================================================================
// Lead Conversation Desk (v2) - 16 Platforms & Realtime Messaging
// ============================================================================
apiRouter.get('/lead-desk/platforms', async (req, res) => {
    try {
        const platforms = await LeadDeskService.getPlatforms();
        res.json({ platforms, total: platforms.length });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/lead-desk/threads', async (req, res) => {
    try {
        const { platform, priority } = req.query;
        const threads = await LeadDeskService.getThreads({ platformId: platform || 'facebook', priority });
        res.json({ threads, total: threads.length });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/lead-desk/threads/:id', async (req, res) => {
    try {
        const thread = await LeadDeskService.getThreadDetail(req.params.id);
        res.json(thread);
    } catch (err) {
        res.status(404).json({ error: err.message });
    }
});

apiRouter.get('/lead-desk/threads/:id/messages', async (req, res) => {
    try {
        const thread = await LeadDeskService.getThreadDetail(req.params.id);
        res.json({ messages: thread.messages || [], total: (thread.messages || []).length });
    } catch (err) {
        res.status(404).json({ error: err.message });
    }
});

apiRouter.post('/lead-desk/threads/:id/messages', async (req, res) => {
    try {
        const { content, senderName, senderType } = req.body;
        const message = await LeadDeskService.sendMessage({
            threadId: req.params.id,
            content,
            senderName: senderName || req.headers['x-actor'] || actorName(req),
            senderType: senderType || 'rep'
        });
        res.status(201).json(message);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.post('/lead-desk/send', async (req, res) => {
    try {
        const { threadId, recipient, recipientPhone, channel, text, content, senderName } = req.body;
        const msgText = text || content;
        if (!msgText) return res.status(400).json({ error: 'Message content is required' });

        if (threadId) {
            const message = await LeadDeskService.sendMessage({
                threadId,
                content: msgText,
                senderName: senderName || actorName(req),
                senderType: 'rep'
            });
            return res.status(201).json(message);
        }

        if (channel === 'email' || req.body.email) {
            const sentEmail = await OutreachActionsService.sendEmail({
                recipientName: req.body.recipientName || null,
                email: req.body.email || recipient,
                subject: req.body.subject,
                body: msgText
            });
            return res.status(201).json(sentEmail);
        } else {
            const sentText = await OutreachActionsService.sendText({
                recipientPhone: recipientPhone || recipient,
                contactName: req.body.contactName || null,
                message: msgText
            });
            return res.status(201).json(sentText);
        }
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.post('/lead-desk/threads/:id/assign', async (req, res) => {
    try {
        const { assignedTo } = req.body;
        const result = await LeadDeskService.assignThread({
            threadId: req.params.id,
            assignedTo: assignedTo || actorName(req)
        });
        res.json({ success: true, thread: result });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.post('/lead-desk/threads/:id/schedule', async (req, res) => {
    try {
        const { dueDate, notes } = req.body;
        const result = await LeadDeskService.scheduleFollowUp({
            threadId: req.params.id,
            dueDate: dueDate || 'Tomorrow',
            notes: notes || 'Scheduled from Conversation Desk'
        });
        res.status(201).json({ success: true, followUp: result });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.get('/lead-desk/sync', async (req, res) => {
    try {
        const { since, platformId } = req.query;
        const syncData = await LeadDeskService.sync({ since, platformId: platformId || 'facebook' });
        res.json(syncData);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// Executive Outreach Action Boxes: SEND MAILERS, CALL, TEXT, EMAIL
// ============================================================================
apiRouter.get('/outreach-actions/summary', async (req, res) => {
    try {
        const summary = await OutreachActionsService.getSummary();
        res.json(summary);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/outreach-actions/mailers', async (req, res) => {
    try {
        const mailers = await OutreachActionsService.getMailersQueue();
        res.json({ total: mailers.length, mailers });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/outreach-actions/mailers/queue', async (req, res) => {
    try {
        const { propertyIds, limit } = req.body;
        const queued = await OutreachActionsService.queueProperties({ propertyIds, limit });
        res.status(201).json({ queued, count: queued.length });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.post('/outreach-actions/mailers/batch', async (req, res) => {
    try {
        const { template, postage, propertyIds } = req.body;
        const result = await OutreachActionsService.createMailerBatch({ template, postage, propertyIds });
        res.status(201).json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.get('/outreach-actions/calls', async (req, res) => {
    try {
        const calls = await OutreachActionsService.getCallsQueue();
        res.json({ total: calls.length, calls });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/outreach-actions/calls/queue', async (req, res) => {
    try {
        const queued = await OutreachActionsService.queueCall(req.body);
        res.status(201).json(queued);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.post('/outreach-actions/calls/log', async (req, res) => {
    try {
        const { callId, contactName, phone, propertyAddress, propertyId, result, notes, nextStep } = req.body;
        const updatedCall = await OutreachActionsService.logCall({
            callId,
            contactName,
            phone,
            propertyAddress,
            propertyId,
            result,
            notes,
            nextStep
        });
        res.json(updatedCall);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.get('/outreach-actions/texts', async (req, res) => {
    try {
        const texts = await OutreachActionsService.getTextsQueue();
        res.json({ total: texts.length, texts });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/outreach-actions/texts/queue', async (req, res) => {
    try {
        const queued = await OutreachActionsService.queueText(req.body);
        res.status(201).json(queued);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.post('/outreach-actions/texts/send', async (req, res) => {
    try {
        const { textId, phone, recipientPhone, contactName, message, propertyId, personId } = req.body;
        const gate = await ComplianceService.evaluateOutboundRequest({ channel: 'TEXT', recipientPhone: recipientPhone || phone, personId: personId || null, user: req.user });
        if (!gate.allowed) return res.status(403).json({ error: 'OUTBOUND_TEXT_BLOCKED_BY_COMPLIANCE_GATE', details: gate.checks.find(c => !c.passed)?.reason, compliance: gate });
        const sentText = await OutreachActionsService.sendText({
            actor: actorName(req),
            textId,
            phone,
            recipientPhone,
            contactName,
            message,
            propertyId
        });
        res.status(201).json(sentText);
    } catch (err) {
        res.status(err.status || 400).json({ error: err.message, carrier: err.carrier });
    }
});

apiRouter.get('/outreach-actions/emails', async (req, res) => {
    try {
        const emails = await OutreachActionsService.getEmailsQueue();
        res.json({ total: emails.length, emails });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/outreach-actions/emails/queue', async (req, res) => {
    try {
        const queued = await OutreachActionsService.queueEmail(req.body);
        res.status(201).json(queued);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.post('/outreach-actions/emails/send', async (req, res) => {
    try {
        const { emailId, recipientName, name, email, subject, body, propertyAddress, propertyId, personId } = req.body;
        const gate = await ComplianceService.evaluateOutboundRequest({ channel: 'EMAIL', recipientEmail: email, personId: personId || null, user: req.user });
        if (!gate.allowed) return res.status(403).json({ error: 'OUTBOUND_EMAIL_BLOCKED_BY_COMPLIANCE_GATE', details: gate.checks.find(c => !c.passed)?.reason, compliance: gate });
        const sentEmail = await OutreachActionsService.sendEmail({
            actor: actorName(req),
            emailId,
            recipientName: recipientName || name,
            email,
            subject,
            body,
            propertyAddress,
            propertyId
        });
        res.status(201).json(sentEmail);
    } catch (err) {
        res.status(err.status || 400).json({ error: err.message, carrier: err.carrier });
    }
});

// --- Wholesale Contracts & Dispositions ---
apiRouter.get('/contracts', async (req, res) => {
    try {
        const pgContracts = await pool.query(`
            SELECT 
                id, code, address, city, state, zip, county,
                COALESCE(NULLIF(to_jsonb(d) ->> 'contract_type', ''), substring(d.notes from 'Contract type: ([A-Za-z -]+)'), CASE WHEN milestone_index >= 10 THEN 'Assignment' ELSE 'PSA' END) as type,
                seller, 
                COALESCE(buyer, '—') as buyer,
                buy_price as "buyPrice",
                fee,
                title_agency as "titleAgency",
                file_number as "fileNumber",
                TO_CHAR(closing_date, 'YYYY-MM-DD') as "closingDate",
                CASE 
                    WHEN milestone_index = 11 THEN 'Closed & Funded'
                    WHEN milestone_index = 10 THEN 'Assignment Executed'
                    WHEN milestone_index >= 8 THEN 'Dispo Launched'
                    WHEN milestone_index >= 6 THEN 'EMD Confirmed'
                    WHEN milestone_index < 4 THEN 'Draft – Not Signed'
                    ELSE 'In Escrow'
                END as status,
                CASE 
                    WHEN milestone_index = 11 THEN 'status-closed'
                    ELSE 'status-escrow'
                END as "statusClass",
                milestone_index as "milestoneIndex",
                NULLIF(email, '') as "sellerEmail",
                to_jsonb(d) -> 'signature' as signature,
                to_jsonb(d) ->> 'inspection_date' as "inspectionDate",
                to_jsonb(d) ->> 'assigned_to' as "assignedTo",
                COALESCE(to_jsonb(d) -> 'offers', '[]'::jsonb) as offers,
                history,
                EXISTS (SELECT 1 FROM crm.cash_buyers b WHERE b.pof_verified AND lower(trim(b.full_name)) = lower(trim(d.buyer))) as "buyerPof",
                prop.property_id as "propertyId",
                ARRAY(SELECT DISTINCT e.pillar_code FROM core.pillar_events e WHERE e.property_id = prop.property_id AND e.verification_status <> 'REJECTED') as signals,
                (SELECT coalesce(s.source_name, l.first_source_code) FROM core.leads l LEFT JOIN ref.lead_sources s ON s.source_code = l.first_source_code
                  WHERE l.status <> 'QUEUED_FOR_SKIP_TRACE' AND (l.property_id = prop.property_id OR l.person_id = d.person_id OR lower(trim(l.metadata->>'address')) = lower(trim(d.address)))
                  ORDER BY l.created_at LIMIT 1) as "leadSource"
            FROM crm.deal_funnel d
            LEFT JOIN LATERAL (
                SELECT pr.property_id FROM core.properties pr
                 WHERE pr.property_id = d.property_id OR (d.property_id IS NULL AND lower(trim(pr.address_line1)) = lower(trim(d.address))) LIMIT 1
            ) prop ON TRUE
            WHERE milestone_index >= 4 OR NULLIF(to_jsonb(d) ->> 'contract_type', '') IS NOT NULL
            ORDER BY milestone_index DESC, created_at DESC
        `);

        const contracts = pgContracts.rows.map(({ history, buyerPof, ...c }) => {
            const deal = { ...c, buyPrice: Number(c.buyPrice) || 0, fee: Number(c.fee) || 0 };
            const stageIndex = reachedStage({ ...deal, buyerPof }, history), group = stageGroupOf(stageIndex);
            return { ...deal, stageIndex, stage: group.name, stageKey: group.key, history, ...closingSteps({ ...deal, buyerPof }, history) };
        });

        res.json({ total: contracts.length, contracts });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/dispositions', async (req, res) => {
    try {
        const pgContracts = await pool.query(`
            SELECT 
                id, code, address, zip, 
                CASE WHEN milestone_index >= 10 THEN 'Assignment' ELSE 'PSA' END as type,
                seller, 
                COALESCE(buyer, '—') as buyer,
                buy_price as "buyPrice",
                fee,
                title_agency as "titleAgency",
                file_number as "fileNumber",
                TO_CHAR(closing_date, 'YYYY-MM-DD') as "closingDate",
                CASE 
                    WHEN milestone_index = 11 THEN 'Closed & Funded'
                    WHEN milestone_index = 10 THEN 'Assignment Executed'
                    WHEN milestone_index >= 8 THEN 'Dispo Launched'
                    WHEN milestone_index >= 6 THEN 'EMD Confirmed'
                    ELSE 'In Escrow'
                END as status,
                CASE 
                    WHEN milestone_index = 11 THEN 'status-closed'
                    ELSE 'status-escrow'
                END as "statusClass",
                milestone_index as "milestoneIndex"
            FROM crm.deal_funnel 
            WHERE milestone_index >= 4
            ORDER BY milestone_index DESC, created_at DESC
        `);

        let contracts = pgContracts.rows.map(c => ({
            ...c,
            buyPrice: Number(c.buyPrice) || 0,
            fee: Number(c.fee) || 0
        }));

        if (!contracts.length) {
            contracts = db.data.crm.contracts || [];
        }

        res.json({ total: contracts.length, dispositions: contracts, contracts });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/contracts', async (req, res) => {
    try {
        const { address, type, seller, buyer, buyPrice, fee, emd, titleAgency, closingDate, fileNumber, city, state, zip, county, dealId, propertyId, draft } = req.body || {};
        if (!address || !String(address).trim()) return res.status(400).json({ error: 'Property address is required' });
        if (!seller || !String(seller).trim()) return res.status(400).json({ error: 'Seller is required' });
        if (!(Number(buyPrice) > 0)) return res.status(400).json({ error: 'A purchase price greater than zero is required' });
        const contractType = String(type || 'PSA').trim().slice(0, 60);

        if (dealId) {
            // The deal already exists (made from Acquisitions): record the contract on it rather than making a second deal.
            const { rows: [row] } = await pool.query(
                `UPDATE crm.deal_funnel SET contract_type = $2, buy_price = $3, seller = COALESCE(NULLIF(seller, ''), $4),
                    closing_date = COALESCE($5::date, closing_date), title_agency = COALESCE($6, title_agency),
                    milestone_index = CASE WHEN $7 THEN greatest(milestone_index, 4) ELSE milestone_index END,
                    history = COALESCE(history, '[]'::jsonb) || $8::jsonb, updated_at = now()
                 WHERE id = $1 RETURNING *`,
                [dealId, contractType, Number(buyPrice), String(seller).trim(), closingDate || null, titleAgency || null, !draft,
                 JSON.stringify([{ action: 'CONTRACT_CREATED', contractType, signed: !draft, actor: actorName(req), timestamp: new Date().toISOString() }])]);
            if (!row) return res.status(404).json({ error: 'Deal not found' });
            await audit(pool, { actor: actorName(req), action: 'CONTRACT_CREATED', entityType: 'DEAL', entityId: crypto.randomUUID(), diff: { dealId, contractType } });
            return res.status(201).json({ ...DealFunnelService.mapRow(row), podio: { pushed: false } });
        }

        // A signed contract is milestone 4 of the deal funnel; the funnel is the single source of truth. A draft waits at Offer Sent (3).
        const deal = await DealFunnelService.createDeal({
            milestoneIndex: draft ? 3 : 4, address, seller, buyer, buyPrice, fee, titleAgency, fileNumber, closingDate, city, state, zip, county,
            source: 'Contract Desk', notes: `Contract type: ${contractType}`, contractType, propertyId
        }, actorName(req));

        let podio = { pushed: false };
        if (Number(emd) >= 0 && emd !== undefined && emd !== '' && configured('PODIO_CLIENT_ID', 'PODIO_APP_TOKEN')) {
            try {
                await PodioSyncService.createOfferInPodio({ address, buyPrice, emd, county: county || '', status: 'Contract Sent', notes: `Drafted from HushHawk (${deal.code})` });
                podio = { pushed: true };
            } catch (pOfferErr) {
                podio = { pushed: false, error: pOfferErr.message };
            }
        }
        res.status(201).json({ ...deal, podio });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.post('/offers', async (req, res) => {
    try {
        const { address, buyPrice, emd, status, notes, leadItemId } = req.body || {};
        if (!address && !leadItemId) {
            return res.status(400).json({ error: 'Property address or leadItemId is required' });
        }
        const offer = await PodioSyncService.createOfferInPodio({
            address,
            buyPrice,
            emd,
            status,
            notes,
            leadItemId
        });
        res.status(201).json({ success: true, offer });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Contracts are deal-funnel rows (milestone 4 and above). Every change is recorded in the deal history and the audit log.
apiRouter.patch('/contracts/:id/milestone', async (req, res) => {
    try {
        const { milestoneIndex, completed } = req.body || {};
        const stepKey = stepKeyOf(req.body || {});
        if (!stepKey) return res.status(400).json({ error: 'Choose a closing step.' });
        if (isFixedStep(stepKey)) return res.status(400).json({ error: stepKey === 'closing_date' ? 'Set the closing date on the contract to complete this step.' : 'The signed purchase contract is always complete.' });
        if (completed && stepNeedsBuyer(stepKey)) {
            const { rows: [found] } = await pool.query('SELECT buyer FROM crm.deal_funnel WHERE id = $1', [req.params.id]);
            if (found && (!found.buyer || found.buyer === '—')) return res.status(400).json({ error: 'Choose the buyer in Dispositions first.' });
        }
        const { rows: [deal] } = await pool.query(
            `UPDATE crm.deal_funnel SET history = coalesce(history, '[]'::jsonb) || $2::jsonb, updated_at = now() WHERE id = $1 RETURNING id`,
            [req.params.id, JSON.stringify([{ action: 'MILESTONE_TOGGLE', stepKey, completed: Boolean(completed), actor: actorName(req), at: new Date().toISOString() }])]);
        if (!deal) return res.status(404).json({ error: 'Contract not found' });
        res.json({ id: deal.id, stepKey, milestoneIndex, completed: Boolean(completed), success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.patch('/contracts/:id', async (req, res) => {
    try {
        const u = req.body || {};
        const num = v => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
        const selected = u.status === 'Buyer Selected';
        const { rows: [deal] } = await pool.query(
            `UPDATE crm.deal_funnel SET
                buyer = coalesce($2, buyer), fee = coalesce($3, fee), title_agency = coalesce($4, title_agency), file_number = coalesce($5, file_number),
                milestone_index = CASE WHEN $6 THEN greatest(milestone_index, 9) ELSE milestone_index END,
                history = CASE WHEN $6 THEN coalesce(history, '[]'::jsonb) || $7::jsonb ELSE history END,
                updated_at = now()
             WHERE id = $1 RETURNING *`,
            [req.params.id, u.buyer || null, num(u.fee), u.titleAgency || null, u.fileNumber || null, selected,
             JSON.stringify([{ action: 'BUYER_SELECTED', buyer: u.buyer || null, actor: actorName(req), at: new Date().toISOString() }])]);
        if (!deal) return res.status(404).json({ error: 'Contract not found' });
        await audit(pool, { actor: actorName(req), action: 'CONTRACT_UPDATED', entityType: 'DEAL', entityId: crypto.randomUUID(), diff: { dealId: deal.id, fields: Object.keys(u) } });
        res.json({ id: deal.id, success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.delete('/contracts/:id', async (req, res) => {
    try {
        const { rows: [deal] } = await pool.query('DELETE FROM crm.deal_funnel WHERE id = $1 RETURNING id, code, address', [req.params.id]);
        if (!deal) return res.status(404).json({ error: 'Contract not found' });
        await audit(pool, { actor: actorName(req), action: 'CONTRACT_DELETED', entityType: 'DEAL', entityId: crypto.randomUUID(), diff: { dealId: deal.id, code: deal.code, address: deal.address } });
        res.json({ success: true, deleted: deal.id });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Sends the deal packet to cash buyers. Each buyer passes the compliance gate and the email transport individually;
// the response reports exactly who was sent, blocked or failed, and nothing is logged as sent unless it was.
// Whether a blast can go out at all, so the page can say so before anyone presses Send.
apiRouter.get('/dispositions/blast/ready', async (req, res) => {
    await CarrierDispatchService.refreshMailState();
    const email = CarrierDispatchService.getCarrierStatus().email;
    const podio = podioDelivers();
    res.json({ ready: Boolean(email.configured || podio), via: email.configured ? email.provider : podio ? 'Podio Feeds' : '' });
});

const DISPO_SETTINGS_KEY = 'dispositions:settings';
apiRouter.get('/dispositions/settings', async (req, res) => {
    try {
        const { rows: [r] } = await pool.query('SELECT value FROM ops.kv_store WHERE key = $1', [DISPO_SETTINGS_KEY]);
        res.json({ settings: r ? r.value : {} });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
apiRouter.put('/dispositions/settings', async (req, res) => {
    try {
        const b = req.body || {}, text = (v, n) => String(v ?? '').slice(0, n);
        const settings = {
            defaultFee: Math.max(0, Number(b.defaultFee) || 0),
            blastScope: b.blastScope === 'all' ? 'all' : 'matched',
            onlyPof: b.onlyPof === true || b.onlyPof === 'true',
            closeDays: [7, 14, 21, 30, 45].includes(Number(b.closeDays)) ? Number(b.closeDays) : '',
            blastSubject: text(b.blastSubject, 200), blastMessage: text(b.blastMessage, 4000)
        };
        await pool.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [DISPO_SETTINGS_KEY, JSON.stringify(settings)]);
        await audit(pool, { actor: actorName(req), action: 'DISPOSITION_SETTINGS_SAVED', entityType: 'SETTINGS', entityId: crypto.randomUUID(), diff: settings });
        res.json({ ok: true, settings });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/dispositions/blast', async (req, res) => {
    try {
        const { address, fee, price, message, buyerIds } = req.body || {};
        const customSubject = String(req.body?.subject || '').trim().slice(0, 200);
        if (!address || !String(address).trim()) return res.status(400).json({ error: 'The property address is required.' });
        const { rows: buyers } = await pool.query(
            `SELECT * FROM crm.cash_buyers WHERE email IS NOT NULL AND email <> '' AND ($1::text[] IS NULL OR id = ANY($1)) ORDER BY created_at LIMIT 200`,
            [Array.isArray(buyerIds) && buyerIds.length ? buyerIds : null]);
        if (!buyers.length) return res.status(400).json({ error: 'No cash buyers with an email address were found.' });

        const lines = customSubject && message ? [] : [`New off-market opportunity: ${address}`];
        if (lines.length && Number(price) > 0) lines.push(`Price: $${Number(price).toLocaleString('en-US')}`);
        if (lines.length && Number(fee) > 0) lines.push(`Assignment fee: $${Number(fee).toLocaleString('en-US')}`);
        if (message) { if (lines.length) lines.push(''); lines.push(String(message).slice(0, 8000)); }
        const text = lines.join('\n');

        const results = [];
        for (const buyer of buyers) {
            const gate = await ComplianceService.evaluateOutboundRequest({ channel: 'EMAIL', recipientEmail: buyer.email, user: req.user });
            if (!gate.allowed) {
                results.push({ buyerId: buyer.id, email: buyer.email, outcome: 'BLOCKED', reason: gate.checks.find(c => !c.passed)?.reason });
                continue;
            }
            const sent = await DeliveryService.email({ to: buyer.email, subject: customSubject || `Off-market deal: ${address}`, text, leadName: buyer.company || buyer.full_name, propertyAddress: address });
            if (!sent.success) {
                results.push({ buyerId: buyer.id, email: buyer.email, outcome: 'FAILED', reason: sent.error });
                continue;
            }
            await pool.query(
                `INSERT INTO core.interactions (method, direction, actor_id, result, notes) VALUES ('EMAIL','OUTBOUND',$1,'SENT',$2)`,
                [actorName(req), `Deal blast for ${address} sent to ${buyer.company || buyer.full_name} (${buyer.email})`]);
            results.push({ buyerId: buyer.id, email: buyer.email, outcome: 'SENT' });
        }
        const sentCount = results.filter(r => r.outcome === 'SENT').length;
        await audit(pool, { actor: actorName(req), action: 'DISPOSITION_BLAST', entityType: 'DISPOSITION', entityId: crypto.randomUUID(), diff: { address, attempted: buyers.length, sent: sentCount } });
        const firstWhy = results.find(r => r.outcome !== 'SENT')?.reason;
        res.status(sentCount ? 200 : 502).json({ success: sentCount > 0, attempted: buyers.length, sent: sentCount, results, dispatchedAt: new Date().toISOString(),
            ...(sentCount ? {} : { error: 'No email was sent. ' + (firstWhy || 'Check the email setup.') }) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Contacts Rolodex (Podio App 30087414 Live Sync with PostgreSQL) ---
// A contact is one person: two phones and emails, a role, a linked company, several segments, social links and an owner.
const SOCIALS = ['facebook', 'linkedin', 'whatsapp'];
// Default cadence for asking a contact for missing details; staff can set 1-5 asks, 1-30 days apart, when the first ask goes out.
const INFO_ASK_MAX = 3, INFO_ASK_GAP_DAYS = 3;
// What a contact did for us this month, in Eastern time: outreach, replies and the deals it led to.
const RESULT_KINDS = { Opportunity: 'OPPORTUNITY', Referral: 'REFERRAL', Deal: 'DEAL_LINK', Contract: 'CONTRACT', Closed: 'CLOSED_DEAL' };
async function networkMonth() {
    const { rows: [m] } = await pool.query(`
        WITH s AS (SELECT date_trunc('month', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York' AS start),
             k AS (SELECT right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) p1, right(regexp_replace(coalesce(phone2, ''), '\\D', '', 'g'), 10) p2,
                          lower(coalesce(email, '')) e1, lower(coalesce(email2, '')) e2 FROM crm.seller_contacts),
             th AS (SELECT t.id FROM core.conversation_desk_threads t
                    WHERE EXISTS (SELECT 1 FROM k WHERE (length(right(regexp_replace(coalesce(t.contact_phone, ''), '\\D', '', 'g'), 10)) = 10 AND right(regexp_replace(coalesce(t.contact_phone, ''), '\\D', '', 'g'), 10) IN (k.p1, k.p2))
                                                     OR (coalesce(t.contact_email, '') <> '' AND lower(t.contact_email) IN (k.e1, k.e2)))),
             inbox AS (SELECT count(*) FILTER (WHERE m.sender_type <> 'lead')::int out_n, count(*) FILTER (WHERE m.sender_type = 'lead')::int in_n
                       FROM core.conversation_desk_messages m, s WHERE m.thread_id IN (SELECT id FROM th) AND m.sent_at >= s.start),
             own AS (SELECT count(*) FILTER (WHERE direction = 'OUTBOUND' AND coalesce(kind, '') <> 'MESSAGE')::int out_n, count(*) FILTER (WHERE direction = 'INBOUND')::int in_n,
                            count(*) FILTER (WHERE kind = 'OPPORTUNITY')::int opp, count(*) FILTER (WHERE kind = 'REFERRAL')::int ref, count(*) FILTER (WHERE kind = 'DEAL_LINK')::int deals,
                            count(*) FILTER (WHERE kind = 'CONTRACT')::int contracts, count(*) FILTER (WHERE kind = 'CLOSED_DEAL')::int closed
                     FROM crm.contact_activity a, s WHERE a.at >= s.start)
        SELECT inbox.out_n + own.out_n AS outreach, inbox.in_n + own.in_n AS responses, own.opp, own.ref, own.deals, own.contracts, own.closed FROM inbox, own`);
    return { outreach: m.outreach, responses: m.responses, opportunities: m.opp, referrals: m.ref, dealsLinked: m.deals, contracts: m.contracts, closed: m.closed,
        // A deal counts toward the 2-5 target once it is linked, under contract or closed; the furthest stage is what matters, so take the largest.
        sourced: Math.max(m.deals, m.contracts, m.closed), target: { min: 2, max: 5 } };
}
const digits10 = v => String(v || '').replace(/\D/g, '').slice(-10);
const contactDto = (row, act = {}) => {
    const name = row.seller_name || [row.first_name, row.last_name].filter(Boolean).join(' ');
    const socials = row.socials && typeof row.socials === 'object' ? row.socials : {};
    return {
        id: row.id, name, firstName: row.first_name || '', lastName: row.last_name || '', role: row.role || '',
        company: row.company || '', companyId: row.company_id || null, type: row.contact_type || '', segments: row.segments || [],
        phone: row.phone || '', phone2: row.phone2 || '', email: row.email || '', email2: row.email2 || '', office: row.office_address || '',
        extra: Array.isArray(row.extra_values) ? row.extra_values : [], socials: Object.fromEntries(SOCIALS.map(k => [k, socials[k] && socials[k].url ? { url: socials[k].url, status: socials[k].status || 'Linked' } : null])),
        opportunity: row.opportunity || '', infoCadence: { max: row.info_ask_max || INFO_ASK_MAX, gapDays: row.info_ask_gap_days || INFO_ASK_GAP_DAYS, fixed: Boolean(row.info_ask_max) },
        relStatus: row.relationship_status || '', owner: row.owner_name || '', nextFollowUp: row.next_follow_up ? ymdIn(new Date(row.next_follow_up)) : null,
        photo: row.photo || '', optedOut: Boolean(row.opted_out),
        tags: row.tags || [], property: row.property_address || '', status: row.lead_status || '',
        initials: name.split(' ').filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 2),
        lastTouch: [act.lastOutreach, act.lastReply, row.updated_at || row.created_at].filter(Boolean).map(d => new Date(d)).sort((a, b) => b - a)[0] || null,
        lastOutreach: act.lastOutreach || null, lastReply: act.lastReply || null, dealsThisMonth: act.dealsThisMonth || 0,
        notes: row.notes || '', created_at: row.created_at,
        // DocuSign, alerts and other systems saved as a seller before they were filtered. A person's own category wins.
        automated: isAutomatedSender(row.email) && !row.phone && ['', 'seller'].includes(String(row.contact_type || '').toLowerCase())
    };
};
// What a contact is still missing, so the team can ask for it.
// A full name like "John Smith" counts as first and last name even when the two fields were never filled in separately.
const contactMissing = c => { const parts = String(c.name || '').trim().split(/\s+/).filter(Boolean); return [!c.firstName && !c.lastName && !parts.length ? 'name' : null,
    !c.firstName && !parts.length ? 'first name' : null, !c.lastName && parts.length < 2 ? 'last name' : null,
    !c.phone ? 'phone' : null, !c.email ? 'email' : null, /agent|realtor|broker|lender|loan|legal|attorney|law|title|wholesal|contractor|vendor/i.test([c.type, ...(c.segments || [])].join(' ')) && !c.company ? 'business name' : null].filter(Boolean); };

// Last outreach and last reply for every contact: its own history plus the inbox threads that share one of its phones or emails.
async function contactActivitySummary(ids = null) {
    const { rows } = await pool.query(`
        WITH k AS (SELECT id, right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) p1, right(regexp_replace(coalesce(phone2, ''), '\\D', '', 'g'), 10) p2,
                          lower(coalesce(email, '')) e1, lower(coalesce(email2, '')) e2 FROM crm.seller_contacts WHERE $1::text[] IS NULL OR id = ANY($1)),
             th AS (SELECT id, right(regexp_replace(coalesce(contact_phone, ''), '\\D', '', 'g'), 10) p, lower(coalesce(contact_email, '')) e FROM core.conversation_desk_threads),
             msg AS (SELECT k.id, max(m.sent_at) FILTER (WHERE m.sender_type = 'lead') reply, max(m.sent_at) FILTER (WHERE m.sender_type <> 'lead') outreach
                     FROM k JOIN th ON (length(th.p) = 10 AND th.p IN (k.p1, k.p2)) OR (th.e <> '' AND th.e IN (k.e1, k.e2))
                     JOIN core.conversation_desk_messages m ON m.thread_id = th.id GROUP BY k.id),
             act AS (SELECT contact_id id, max(at) FILTER (WHERE direction = 'INBOUND') reply, max(at) FILTER (WHERE direction = 'OUTBOUND') outreach,
                            count(*) FILTER (WHERE kind IN ('DEAL_LINK', 'CONTRACT', 'CLOSED_DEAL') AND at >= date_trunc('month', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York')::int deals
                     FROM crm.contact_activity WHERE $1::text[] IS NULL OR contact_id = ANY($1) GROUP BY contact_id)
        SELECT k.id, greatest(msg.outreach, act.outreach) AS last_outreach, greatest(msg.reply, act.reply) AS last_reply, coalesce(act.deals, 0) AS deals
        FROM k LEFT JOIN msg ON msg.id = k.id LEFT JOIN act ON act.id = k.id
        WHERE msg.id IS NOT NULL OR act.id IS NOT NULL`, [ids]);
    return Object.fromEntries(rows.map(r => [r.id, { lastOutreach: r.last_outreach, lastReply: r.last_reply, dealsThisMonth: r.deals }]));
}

// Find or make the company record for a typed company name, so coworkers link to one company instead of copies.
async function companyIdFor(name, client = pool) {
    const n = String(name || '').trim();
    if (!n) return null;
    const { rows: [row] } = await client.query(`INSERT INTO crm.contact_companies (id, name) VALUES ('co-' || md5(lower($1)), $1)
        ON CONFLICT (id) DO UPDATE SET updated_at = crm.contact_companies.updated_at RETURNING id`, [n]);
    return row.id;
}

// Turns the form's fields into column values. Only the fields sent are changed.
function contactColumns(b) {
    const out = {};
    const text = v => (v == null ? null : String(v).trim().slice(0, 500) || null);
    const map = { name: 'seller_name', firstName: 'first_name', lastName: 'last_name', role: 'role', company: 'company', type: 'contact_type', phone: 'phone', phone2: 'phone2',
        email: 'email', email2: 'email2', office: 'office_address', property: 'property_address', notes: 'notes', relStatus: 'relationship_status', owner: 'owner_name' };
    for (const [k, col] of Object.entries(map)) if (k in b) out[col] = text(b[k]);
    if ('notes' in b && b.notes != null) out.notes = String(b.notes).trim().slice(0, 5000) || null;
    if (!('name' in b) && ('firstName' in b || 'lastName' in b)) out.seller_name = [text(b.firstName), text(b.lastName)].filter(Boolean).join(' ') || null;
    if ('tagsInput' in b) out.tags = Array.isArray(b.tagsInput) ? b.tagsInput.map(String) : String(b.tagsInput || '').split(',').map(t => t.trim()).filter(Boolean);
    if ('segments' in b) out.segments = (Array.isArray(b.segments) ? b.segments : []).map(s => String(s).trim().slice(0, 60)).filter(Boolean).slice(0, 12);
    if ('extra' in b) out.extra_values = JSON.stringify((Array.isArray(b.extra) ? b.extra : []).map(x => ({ label: String(x?.label || '').trim().slice(0, 60), value: String(x?.value || '').trim().slice(0, 300) })).filter(x => x.value).slice(0, 12));
    if ('socials' in b) {
        const s = b.socials || {};
        out.socials = JSON.stringify(Object.fromEntries(SOCIALS.filter(k => s[k] && String(s[k].url || s[k]).trim()).map(k => {
            const url = String(s[k].url || s[k]).trim().slice(0, 300);
            if (!/^https:\/\//i.test(url)) { const e = new Error(`The ${k} link must start with https://`); e.status = 400; throw e; }
            return [k, { url, status: String(s[k].status || 'Linked').slice(0, 30) }];
        })));
    }
    if ('nextFollowUp' in b) out.next_follow_up = b.nextFollowUp ? parseDueDay(b.nextFollowUp) : null;
    if ('photo' in b) {
        const p = String(b.photo || '');
        if (p && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p)) { const e = new Error('The photo must be a PNG, JPEG or WebP image.'); e.status = 400; throw e; }
        if (p.length > 200000) { const e = new Error('The photo is too large. Use a smaller picture.'); e.status = 400; throw e; }
        out.photo = p || null;
    }
    if ('optedOut' in b) out.opted_out = Boolean(b.optedOut);
    if ('opportunity' in b) {
        const o = String(b.opportunity || '').trim();
        if (o && !['High', 'Medium', 'Low'].includes(o)) { const e = new Error('Deal potential must be High, Medium or Low.'); e.status = 400; throw e; }
        out.opportunity = o || null;
    }
    return out;
}

apiRouter.get('/contacts', async (req, res) => {
    try {
        const [{ rows }, act, { rows: companies }, month] = await Promise.all([
            pool.query('SELECT * FROM crm.seller_contacts ORDER BY created_at DESC LIMIT 5000'),
            contactActivitySummary(),
            pool.query('SELECT id, name, office_address, phone, email, website FROM crm.contact_companies ORDER BY name LIMIT 5000'),
            networkMonth()
        ]);
        const contacts = rows.map(r => contactDto(r, act[r.id])).map(c => ({ ...c, missing: contactMissing(c) }));
        res.json({ total: rows.length, contacts, companies, month });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/contacts', async (req, res) => {
    try {
        const b = req.body || {};
        const cols = contactColumns(b);
        if (!cols.seller_name) return res.status(400).json({ error: 'Name is required' });
        if (!cols.phone && !cols.email) return res.status(400).json({ error: 'A phone number or email is required' });
        // The same phone or email is the same person: say so instead of making a second record.
        const { rows: [dupe] } = await pool.query(`SELECT id, seller_name FROM crm.seller_contacts
            WHERE ($1 <> '' AND $1 IN (right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10), right(regexp_replace(coalesce(phone2, ''), '\\D', '', 'g'), 10)))
               OR ($2 <> '' AND $2 IN (lower(coalesce(email, '')), lower(coalesce(email2, '')))) LIMIT 1`, [digits10(cols.phone).length === 10 ? digits10(cols.phone) : '', String(cols.email || '').toLowerCase()]);
        if (dupe) return res.status(409).json({ error: `${dupe.seller_name || 'A contact'} already has this phone or email. Open that contact and add the new details there.`, contactId: dupe.id });
        cols.company_id = await companyIdFor(cols.company);
        const keys = Object.keys(cols);
        const { rows: [row] } = await pool.query(
            `INSERT INTO crm.seller_contacts (id, ${keys.join(', ')}) VALUES ($1, ${keys.map((_, i) => '$' + (i + 2)).join(', ')}) RETURNING *`,
            ['sel-' + crypto.randomUUID(), ...keys.map(k => cols[k])]);
        await audit(pool, { actor: actorName(req), action: 'CONTACT_CREATED', entityType: 'CONTACT', entityId: crypto.randomUUID(), diff: { contactId: row.id, name: row.seller_name } });
        const c = contactDto(row);
        res.status(201).json({ ...c, missing: contactMissing(c) });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

apiRouter.patch('/contacts/:id', async (req, res) => {
    try {
        const b = req.body || {};
        if ('name' in b && !String(b.name || '').trim()) return res.status(400).json({ error: 'Name is required' });
        const cols = contactColumns(b);
        if ('company' in b) cols.company_id = await companyIdFor(cols.company);
        const keys = Object.keys(cols);
        if (!keys.length) return res.status(400).json({ error: 'Nothing to update' });
        const { rows: [row] } = await pool.query(`UPDATE crm.seller_contacts SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`, [req.params.id, ...keys.map(k => cols[k])]);
        if (!row) return res.status(404).json({ error: 'Contact not found' });
        await audit(pool, { actor: actorName(req), action: 'CONTACT_UPDATED', entityType: 'CONTACT', entityId: crypto.randomUUID(), diff: { contactId: row.id, fields: Object.keys(b).filter(k => k !== 'photo') } });
        const act = (await contactActivitySummary([row.id]))[row.id];
        const c = contactDto(row, act);
        res.json({ ...c, missing: contactMissing(c) });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// The company profile: its own details and every contact linked to it.
apiRouter.patch('/contact-companies/:id', async (req, res) => {
    try {
        const b = req.body || {}, map = { name: 'name', office: 'office_address', phone: 'phone', email: 'email', website: 'website' }, sets = [], vals = [req.params.id];
        if ('name' in b && !String(b.name || '').trim()) return res.status(400).json({ error: 'The company needs a name.' });
        for (const [k, col] of Object.entries(map)) if (k in b) { vals.push(String(b[k] || '').trim().slice(0, 300) || null); sets.push(`${col} = $${vals.length}`); }
        if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
        const { rows: [row] } = await pool.query(`UPDATE crm.contact_companies SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`, vals);
        if (!row) return res.status(404).json({ error: 'Company not found' });
        if ('name' in b) await pool.query('UPDATE crm.seller_contacts SET company = $2, updated_at = now() WHERE company_id = $1', [row.id, row.name]);
        await audit(pool, { actor: actorName(req), action: 'CONTACT_COMPANY_UPDATED', entityType: 'CONTACT', entityId: crypto.randomUUID(), diff: { companyId: row.id, fields: Object.keys(b) } });
        res.json(row);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

// Everything that happened with a contact, newest first: logged outreach, replies, inbox messages on any of its numbers or emails, and tasks.
apiRouter.get('/contacts/:id/activity', async (req, res) => {
    try {
        const { rows: [c] } = await pool.query('SELECT * FROM crm.seller_contacts WHERE id = $1', [req.params.id]);
        if (!c) return res.status(404).json({ error: 'Contact not found' });
        const phones = [c.phone, c.phone2].map(digits10).filter(p => p.length === 10), emails = [c.email, c.email2].map(e => String(e || '').toLowerCase().trim()).filter(Boolean);
        const [own, inbox, tasks] = await Promise.all([
            pool.query('SELECT id::text, at, channel, direction, kind, actor, note, outcome, deal_ref FROM crm.contact_activity WHERE contact_id = $1 ORDER BY at DESC LIMIT 300', [c.id]),
            pool.query(`SELECT m.id, m.sent_at AS at, t.platform_id, m.sender_type, m.sender_name, left(m.content, 300) AS content, t.id AS thread_id, m.attachments
                        FROM core.conversation_desk_messages m JOIN core.conversation_desk_threads t ON t.id = m.thread_id
                        WHERE right(regexp_replace(coalesce(t.contact_phone, ''), '\\D', '', 'g'), 10) = ANY($1) OR lower(coalesce(t.contact_email, '')) = ANY($2)
                        ORDER BY m.sent_at DESC LIMIT 300`, [phones, emails]),
            pool.query(`SELECT task_id::text AS id, created_at AS at, title, status, due_time, owner_id FROM core.tasks
                        WHERE (contact_email IS NOT NULL AND lower(contact_email) = ANY($2)) OR right(regexp_replace(coalesce(contact_phone, ''), '\\D', '', 'g'), 10) = ANY($1)
                        ORDER BY created_at DESC LIMIT 100`, [phones, emails])
        ]);
        const channelName = p => (p === 'email' ? 'Email' : p === 'smrtphone' ? 'Call' : 'Text');
        const items = [
            ...own.rows.map(r => ({ id: 'a-' + r.id, at: r.at, channel: r.channel, direction: r.direction, kind: r.kind, by: r.actor, text: r.note || '', outcome: r.outcome, deal: r.deal_ref })),
            ...inbox.rows.map(r => ({ id: 'm-' + r.id, at: r.at, channel: channelName(r.platform_id), direction: r.sender_type === 'lead' ? 'INBOUND' : 'OUTBOUND', kind: 'MESSAGE', by: r.sender_name, text: readable(r.content).replace(/\s+/g, ' ').trim().slice(0, 200),
                attachments: CommFiles.present(r.content, r.attachments).attachments.slice(0, 10), threadId: r.thread_id })),
            ...tasks.rows.map(r => ({ id: 't-' + r.id, at: r.at, channel: 'Task', direction: 'NOTE', kind: 'TASK', by: r.owner_id, text: r.title + (r.due_time ? ' (due ' + r.due_time + ')' : ''), outcome: r.status }))
        ].sort((a, b) => new Date(b.at) - new Date(a.at));
        const last = dir => items.find(i => i.direction === dir)?.at || null;
        // Closed deals with this contact (Dec 24 notes, item 12): one star each, counted only once a deal has actually closed.
        const linked = own.rows.filter(r => r.kind === 'DEAL_LINK' && r.deal_ref).map(r => r.deal_ref);
        const closedDeals = own.rows.filter(r => r.kind === 'CLOSED_DEAL' && r.deal_ref).map(r => ({ address: r.deal_ref, at: r.at, source: 'logged' }));
        if (linked.length) {
            const { rows: done } = await pool.query(`SELECT code, address, coalesce(closing_date::timestamptz, updated_at) AS at FROM crm.deal_funnel
                WHERE milestone_index >= 11 AND (code = ANY($1) OR address = ANY($1) OR EXISTS (SELECT 1 FROM unnest($1::text[]) x WHERE x LIKE code || ' ·%'))`, [linked]);
            for (const d of done) if (!closedDeals.some(x => x.address.toLowerCase().includes(String(d.address || '').toLowerCase()))) closedDeals.push({ address: d.address, at: d.at, source: 'deal', code: d.code });
        }
        closedDeals.sort((a, b) => new Date(b.at) - new Date(a.at));
        res.json({ items, closedDeals, lastOutreach: last('OUTBOUND'), lastReply: last('INBOUND'), lastConversation: items.find(i => i.kind === 'MESSAGE')?.at || null,
            nextFollowUp: c.next_follow_up ? ymdIn(new Date(c.next_follow_up)) : null });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Log a call, text, email, social message, reply or deal link with its outcome.
const ACTIVITY_CHANNELS = ['Call', 'Text', 'Email', 'Facebook', 'LinkedIn', 'WhatsApp', 'Meeting', 'Letter', 'Note', 'Deal', 'Opportunity', 'Referral', 'Contract', 'Closed'];
apiRouter.post('/contacts/:id/activity', async (req, res) => {
    try {
        const b = req.body || {};
        const channel = ACTIVITY_CHANNELS.find(c => c.toLowerCase() === String(b.channel || '').toLowerCase());
        if (!channel) return res.status(400).json({ error: 'Pick how it happened: ' + ACTIVITY_CHANNELS.join(', ') + '.' });
        const direction = ['OUTBOUND', 'INBOUND', 'NOTE'].includes(String(b.direction || '').toUpperCase()) ? String(b.direction).toUpperCase() : 'OUTBOUND';
        const result = RESULT_KINDS[channel] || null;
        const kind = result || String(b.kind || '').toUpperCase().replace(/[^A-Z_]/g, '').slice(0, 30) || null;
        if (['DEAL_LINK', 'CONTRACT', 'CLOSED_DEAL'].includes(kind) && !String(b.deal || '').trim()) return res.status(400).json({ error: 'Name the deal or property.' });
        const at = b.at ? new Date(b.at) : new Date();
        if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 864e5) return res.status(400).json({ error: 'The date is not valid.' });
        const { rows: [row] } = await pool.query(`INSERT INTO crm.contact_activity (contact_id, at, channel, direction, kind, actor, note, outcome, deal_ref)
            SELECT id, $2, $3, $4, $5, $6, $7, $8, $9 FROM crm.seller_contacts WHERE id = $1 RETURNING id::text, at`,
            [req.params.id, at, channel, result ? 'NOTE' : direction, kind, actorName(req), String(b.note || '').trim().slice(0, 2000) || null, String(b.outcome || '').trim().slice(0, 200) || null, String(b.deal || '').trim().slice(0, 200) || null]);
        if (!row) return res.status(404).json({ error: 'Contact not found' });
        if (direction === 'INBOUND' || result) await pool.query('UPDATE crm.seller_contacts SET updated_at = now() WHERE id = $1', [req.params.id]);
        res.status(201).json({ ok: true, id: row.id, at: row.at });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Ask a contact for the details their profile is missing, or for other people at their company. Staff pick what to ask for and
// the cadence (1-5 asks, 1-30 days apart) on the first ask; it is then fixed for that contact. It never runs after they reply,
// opt out, or the profile is complete. Every ask goes through the compliance gate and is logged.
const INFO_ASKABLE = ['first name', 'last name', 'business name', 'email', 'phone', 'company contacts'];
apiRouter.post('/contacts/:id/request-info', async (req, res) => {
    try {
        const { rows: [row] } = await pool.query('SELECT * FROM crm.seller_contacts WHERE id = $1', [req.params.id]);
        if (!row) return res.status(404).json({ error: 'Contact not found' });
        const c = contactDto(row), b = req.body || {};
        const gaps = contactMissing(c).filter(m => m !== 'name');
        const picked = Array.isArray(b.ask) ? b.ask.map(x => String(x).toLowerCase()).filter(x => INFO_ASKABLE.includes(x)) : null;
        // Only ask for what is really missing, plus company contacts when the staff member asked for them.
        const missing = picked ? picked.filter(x => x === 'company contacts' || gaps.includes(x)) : gaps;
        const channel = String(req.body?.channel || (c.phone ? 'TEXT' : 'EMAIL')).toUpperCase() === 'EMAIL' ? 'EMAIL' : 'TEXT';
        const stop = why => res.status(409).json({ error: why, stopped: true });
        if (c.optedOut) return stop(`${c.name || 'This contact'} opted out, so no request is sent.`);
        if (!missing.length) return stop(picked ? 'Those details are already on file. Nothing to ask for.' : 'This profile is complete. Nothing to ask for.');
        if (channel === 'TEXT' && !c.phone) return stop('There is no phone number to text.');
        if (channel === 'EMAIL' && !c.email) return stop('There is no email address to write to.');
        const { rows: asks } = await pool.query("SELECT at FROM crm.contact_activity WHERE contact_id = $1 AND kind = 'INFO_REQUEST' ORDER BY at", [c.id]);
        const bound = (x, lo, hi, d) => { const n = Math.round(Number(x)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
        // The cadence is set by the first ask and cannot be stretched later.
        const maxAsks = row.info_ask_max || (asks.length ? INFO_ASK_MAX : bound(b.maxAsks, 1, 5, INFO_ASK_MAX));
        const gapDays = row.info_ask_gap_days || (asks.length ? INFO_ASK_GAP_DAYS : bound(b.gapDays, 1, 30, INFO_ASK_GAP_DAYS));
        if (asks.length >= maxAsks) return stop(`Already asked ${asks.length} times. The sequence has ended.`);
        if (asks.length && Date.now() - new Date(asks[asks.length - 1].at).getTime() < gapDays * 864e5) return stop(`The last ask was under ${gapDays} days ago. Try again later.`);
        if (asks.length) {
            const since = (await contactActivitySummary([c.id]))[c.id]?.lastReply;
            if (since && new Date(since) > new Date(asks[0].at)) return stop(`${c.name || 'They'} replied after the first ask, so the sequence stopped.`);
        }
        const firstName = c.firstName || (c.name || '').split(' ')[0] || 'there';
        const details = missing.filter(m => m !== 'company contacts').map(m => (m === 'phone' ? 'best phone number' : m === 'email' ? 'email address' : m));
        const want = [details.join(', '), missing.includes('company contacts') ? 'the name and number of anyone else at your company we should know' : ''].filter(Boolean).join(', and ');
        const message = `Hi ${firstName}, this is ${actorName(req)} with Elite Homes USA Group. To keep your details right in our records, could you reply with your ${want}? Reply STOP to opt out.`;
        const gate = await ComplianceService.evaluateOutboundRequest({ channel, recipientPhone: channel === 'TEXT' ? c.phone : undefined, recipientEmail: channel === 'EMAIL' ? c.email : undefined, user: req.user });
        if (!gate.allowed) return res.status(403).json({ error: gate.checks.find(x => !x.passed)?.reason || 'Blocked by the compliance check.' });
        let outcome;
        if (channel === 'TEXT') {
            await OutreachActionsService.sendText({ actor: actorName(req), recipientPhone: c.phone, contactName: c.name, message });
            outcome = 'SENT';
        } else {
            const sent = await DeliveryService.email({ to: c.email, subject: 'Quick question about your contact details', text: message, leadName: c.name });
            if (!sent.success) return res.status(502).json({ error: 'The email was not sent: ' + (sent.error || 'check the email setup.') });
            outcome = 'SENT';
        }
        if (!row.info_ask_max) await pool.query('UPDATE crm.seller_contacts SET info_ask_max = $2, info_ask_gap_days = $3 WHERE id = $1', [c.id, maxAsks, gapDays]);
        await pool.query(`INSERT INTO crm.contact_activity (contact_id, channel, direction, kind, actor, note, outcome) VALUES ($1, $2, 'OUTBOUND', 'INFO_REQUEST', $3, $4, $5)`,
            [c.id, channel === 'TEXT' ? 'Text' : 'Email', actorName(req), `Asked for: ${want} (ask ${asks.length + 1} of ${maxAsks}, every ${gapDays} days)`, outcome]);
        res.status(201).json({ ok: true, channel, ask: asks.length + 1, of: maxAsks, gapDays, asked: missing });
    } catch (err) {
        res.status(err.status || 502).json({ error: err.message });
    }
});

apiRouter.delete('/contacts/:id', async (req, res) => {
    try {
        const { rows: [row] } = await pool.query('DELETE FROM crm.seller_contacts WHERE id = $1 RETURNING id, seller_name', [req.params.id]);
        if (!row) return res.status(404).json({ error: 'Contact not found' });
        await audit(pool, { actor: actorName(req), action: 'CONTACT_DELETED', entityType: 'CONTACT', entityId: crypto.randomUUID(), diff: { contactId: row.id, name: row.seller_name } });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Skip Tracing (Podio App 30087425 Cold Leads Live Sync) ---
apiRouter.get('/skip-tracing', async (req, res, next) => {
    try {
        const [leads, queued] = await Promise.all([
            podioReady() ? PodioSyncService.syncColdLeads() : Promise.resolve([]),
            pool.query(`SELECT lead.lead_id AS id, property.address_line1 AS address,
                    property.postal_code AS zip, person.full_name AS "ownerName"
                FROM core.leads lead JOIN core.properties property USING (property_id)
                LEFT JOIN core.people person USING (person_id)
                WHERE lead.status = 'QUEUED_FOR_SKIP_TRACE'
                ORDER BY lead.created_at DESC`)
        ]);
        const traces = [
            ...leads.map(lead => ({
                id: lead.id, ownerName: lead.name, address: lead.address,
                primaryPhone: lead.phone, email: lead.email, source: 'Podio'
            })),
            ...queued.rows.map(lead => ({ ...lead, ownerName: lead.ownerName ?? 'Owner unavailable', source: 'County queue' })),
            ...(db.data.crm.skip_traces || []).filter(trace => trace.source === 'Internal lookup')
        ];
        res.json({ total: traces.length, traces });
    } catch (error) {
        next(error);
    }
});

apiRouter.post('/skip-tracing', async (req, res, next) => {
    try {
        const { ownerName, address, zip } = req.body;
        if (typeof ownerName !== 'string' || !ownerName.trim() || typeof address !== 'string' || !address.trim()) {
            return res.status(400).json({ error: 'Owner name and street address are required.' });
        }
        const street = address.split(',')[0].trim();
        const result = await pool.query(
            `SELECT DISTINCT person.primary_phone, person.primary_email, property.property_id
             FROM core.properties property JOIN core.leads lead USING (property_id)
             JOIN core.people person USING (person_id)
             WHERE lower(property.address_line1) = lower($1)
               AND lower(person.full_name) = lower($2)
               AND ($3 = '' OR property.postal_code = $3)
             LIMIT 2`, [street, ownerName.trim(), typeof zip === 'string' ? zip.trim() : '']
        );
        const match = result.rows.length === 1 ? result.rows[0] : null;
        const trace = {
            id: crypto.randomUUID(), ownerName: ownerName.trim(), address, zip,
            primaryPhone: match?.primary_phone ?? null, email: match?.primary_email ?? null,
            property_id: match?.property_id ?? null, source: 'Internal lookup',
            created_at: new Date().toISOString()
        };
        (db.data.crm.skip_traces ||= []).unshift(trace);
        db.persist();
        res.status(201).json(trace);
    } catch (error) {
        next(error);
    }
});

// The queue as a BatchLeads upload list. Traces run inside BatchLeads; their results come back through the BatchLeads webhook.
apiRouter.get('/skip-tracing/queue-export', async (req, res, next) => {
    try {
        const { rows } = await pool.query(
            `SELECT person.full_name AS "ownerName", property.address_line1 AS address, property.city,
                    COALESCE(property.state_code, 'FL') AS state, property.postal_code AS zip,
                    county.county_name AS county, property.parcel_raw AS parcel
             FROM core.leads lead JOIN core.properties property USING (property_id)
             JOIN ref.counties county ON county.county_id = property.county_id
             LEFT JOIN core.people person ON person.person_id = lead.person_id
             WHERE lead.status = 'QUEUED_FOR_SKIP_TRACE'
             ORDER BY lead.created_at DESC`);
        res.json({ total: rows.length, rows, webhookUrl: publicWebhookUrl('/api/v1/integrations/batchleads/webhook') });
    } catch (error) {
        next(error);
    }
});

// SkipBuddy candidates: every property with its owner of record, recorded signals and whether we already hold a phone and email.
apiRouter.get('/skip-tracing/candidates', async (req, res) => {
    try {
        const county = typeof req.query.county === 'string' && /^[A-Z]{2,5}$/.test(req.query.county) ? req.query.county : null;
        const pillar = typeof req.query.pillar === 'string' && /^[A-Z]{2,6}$/.test(req.query.pillar) ? req.query.pillar : null;
        const days = Math.max(0, Math.min(3650, Number(req.query.days) || 0));
        const { rows } = await pool.query(
            `SELECT p.property_id, p.address_line1, p.city, p.state_code, p.postal_code, p.parcel_raw, p.metadata, p.created_at, c.county_code, c.county_name,
                    coalesce((SELECT array_agg(DISTINCT e.pillar_code) FROM core.pillar_events e WHERE e.property_id = p.property_id AND e.verification_status <> 'REJECTED'), '{}') AS pillars,
                    (SELECT max(coalesce(e.event_date::timestamptz, e.created_at)) FROM core.pillar_events e WHERE e.property_id = p.property_id) AS last_signal,
                    (SELECT bool_or(pe.primary_phone IS NOT NULL AND pe.primary_phone <> '') FROM core.leads l JOIN core.people pe ON pe.person_id = l.person_id WHERE l.property_id = p.property_id) AS has_phone,
                    (SELECT bool_or(pe.primary_email IS NOT NULL AND pe.primary_email <> '') FROM core.leads l JOIN core.people pe ON pe.person_id = l.person_id WHERE l.property_id = p.property_id) AS has_email,
                    (SELECT max(pe.updated_at) FROM core.leads l JOIN core.people pe ON pe.person_id = l.person_id WHERE l.property_id = p.property_id AND (pe.primary_phone IS NOT NULL OR pe.primary_email IS NOT NULL)) AS contact_updated,
                    EXISTS (SELECT 1 FROM core.leads l WHERE l.property_id = p.property_id AND l.status = 'QUEUED_FOR_SKIP_TRACE') AS queued
             FROM core.properties p JOIN ref.counties c ON c.county_id = p.county_id
             WHERE ($1::text IS NULL OR c.county_code = $1)
               AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM core.pillar_events e WHERE e.property_id = p.property_id AND e.pillar_code = $2))
               AND ($3::int = 0 OR p.created_at >= now() - make_interval(days => $3::int) OR EXISTS (SELECT 1 FROM core.pillar_events e WHERE e.property_id = p.property_id AND coalesce(e.event_date::timestamptz, e.created_at) >= now() - make_interval(days => $3::int)))
             ORDER BY p.created_at DESC LIMIT 2000`, [county, pillar, days]);
        const staleBefore = Date.now() - 90 * 86400000;
        const records = rows.map(r => {
            const missing = [!r.has_phone && 'Phone', !r.has_email && 'Email'].filter(Boolean);
            const stale = !missing.length && r.contact_updated && new Date(r.contact_updated).getTime() < staleBefore;
            return {
                propertyId: r.property_id, address: r.address_line1 || r.parcel_raw, city: [r.city, r.state_code, r.postal_code].filter(Boolean).join(', '),
                county: r.county_name || r.county_code, countyCode: r.county_code, parcel: r.parcel_raw,
                owner: (r.metadata || {}).county_owner_of_record || null, signals: r.pillars || [],
                contactStatus: missing.length === 2 ? 'Missing' : missing.length ? 'Partial' : stale ? 'Need Refresh' : 'Current',
                missing, lastTraced: r.contact_updated, queued: r.queued
            };
        });
        const { rows: counties } = await pool.query('SELECT county_code AS code, county_name AS name FROM ref.counties ORDER BY county_name');
        res.json({ total: records.length, records, counties });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/skip-tracing/batch', (req, res) => {
    res.status(503).json({ error: 'Traces are run in BatchLeads. Use "Export queue for BatchLeads", upload the file there, and the results arrive here automatically.' });
});

// --- Facebook Leads: real leads whose first source is Facebook ---
const FB_STAGE = { NEW: 'New Ingested', CONTACTED: 'Contacted', QUALIFIED: 'Qualified', OFFER: 'Offer Made', CONTRACT: 'Under Contract', CLOSED: 'Closed', FOLLOW_UP: 'Follow Up', LOST: 'Lost' };

const fbLeadDto = l => {
    const meta = l.metadata || {};
    return {
        id: l.lead_id, name: l.full_name || '', phone: l.primary_phone || '', email: l.primary_email || '',
        address: l.address_line1 || meta.address || '', parcelId: l.parcel_raw || '', campaign: meta.campaign || l.source_detail || '',
        motivationScore: l.priority_score, stage: meta.pushedToPipeline ? 'Pushed to Pipeline' : (FB_STAGE[l.status] || l.status),
        submittedTime: l.created_at, askingPrice: meta.askingPrice ?? null, arv: meta.arv ?? null, timeframe: meta.timeframe || '',
        reason: meta.reason || '', notes: meta.notes || '', created_at: l.created_at
    };
};

apiRouter.get('/facebook-leads', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT l.*, pe.full_name, pe.primary_phone, pe.primary_email, pr.address_line1, pr.parcel_raw
             FROM core.leads l LEFT JOIN core.people pe USING (person_id) LEFT JOIN core.properties pr ON pr.property_id = l.property_id
             WHERE l.first_source_code IN ('FB','IG','SOCAD','SOCIAL') ORDER BY l.created_at DESC LIMIT 2000`);
        res.json({ total: rows.length, leads: rows.map(fbLeadDto) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// New Facebook leads arrive through the Podio sync / webhooks (source mapped from Podio) or are added by hand.
apiRouter.post('/facebook-leads/sync', async (req, res) => {
    try {
        if (!configured('PODIO_CLIENT_ID', 'PODIO_APP_TOKEN')) return res.status(503).json({ error: 'Podio is not configured, so there is nothing to sync.' });
        const before = await pool.query(`SELECT count(*)::int AS n FROM core.leads WHERE first_source_code = 'FB'`);
        const synced = await PodioSyncService.syncLeads();
        const after = await pool.query(`SELECT count(*)::int AS n FROM core.leads WHERE first_source_code = 'FB'`);
        res.json({ success: true, polledCount: synced, newLeads: Math.max(0, after.rows[0].n - before.rows[0].n), timestamp: new Date().toISOString() });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/facebook-leads', async (req, res) => {
    try {
        const { name, phone, email, address, campaign, timeframe, askingPrice, reason, notes } = req.body || {};
        if (!name || !String(name).trim()) return res.status(400).json({ error: 'Name is required' });
        const lead = await CrmService.createLead({
            sourceCode: 'FB', sourceDetail: campaign || null, contactMethod: 'WEBFORM', platformCode: 'FB', medium: 'PAID', actor: actorName(req),
            person: { name, phone, email },
            metadata: { campaign: campaign || null, timeframe: timeframe || null, askingPrice: askingPrice === undefined || askingPrice === '' ? null : Number(askingPrice), reason: reason || null, notes: notes || null, address: address || null }
        });
        res.status(201).json({ id: lead.lead_id, name, phone: phone || '', email: email || '', address: address || '', campaign: campaign || '', stage: FB_STAGE.NEW, created_at: lead.created_at });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

apiRouter.patch('/facebook-leads/:id', async (req, res) => {
    try {
        const { stage, notes } = req.body || {};
        const { rows: [lead] } = await pool.query(
            `SELECT l.*, pe.full_name, pe.primary_phone, pe.primary_email, pr.address_line1 FROM core.leads l
             LEFT JOIN core.people pe USING (person_id) LEFT JOIN core.properties pr ON pr.property_id = l.property_id WHERE l.lead_id = $1`, [req.params.id]);
        if (!lead) return res.status(404).json({ error: 'Lead not found' });
        if (notes !== undefined) {
            await pool.query(`UPDATE core.leads SET metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('notes', $2::text), updated_at = now() WHERE lead_id = $1`, [lead.lead_id, notes]);
        }
        if (stage === 'Pushed to Pipeline') {
            const meta = lead.metadata || {};
            const address = lead.address_line1 || meta.address;
            if (!address) return res.status(400).json({ error: 'The lead needs a property address before it can enter the deal pipeline.' });
            await DealFunnelService.createDeal({
                id: 'funnel-fb-' + lead.lead_id, milestoneIndex: 0, address, seller: lead.full_name || 'Unnamed seller', phone: lead.primary_phone, email: lead.primary_email,
                buyPrice: meta.askingPrice, source: 'Facebook', notes: 'Pushed from Facebook Leads'
            }, actorName(req));
            await pool.query(`UPDATE core.leads SET metadata = coalesce(metadata, '{}'::jsonb) || '{"pushedToPipeline": true}'::jsonb, updated_at = now() WHERE lead_id = $1`, [lead.lead_id]);
        }
        const { rows: [fresh] } = await pool.query(
            `SELECT l.*, pe.full_name, pe.primary_phone, pe.primary_email, pr.address_line1, pr.parcel_raw FROM core.leads l
             LEFT JOIN core.people pe USING (person_id) LEFT JOIN core.properties pr ON pr.property_id = l.property_id WHERE l.lead_id = $1`, [req.params.id]);
        res.json(fbLeadDto(fresh));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Follow Ups (core.outreach_calls) ---
const FOLLOW_UP_DUE = `to_char(due_at, 'YYYY-MM-DD') AS due_on, coalesce(due_at < (now() AT TIME ZONE 'America/New_York')::date, false) AS is_overdue`;
/** Accepts YYYY-MM-DD or MM/DD/YYYY; undefined when not given, null to clear, false when it is not a real date. */
const followUpDate = value => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const text = String(value).trim();
    const us = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const iso = us ? `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : text.slice(0, 10);
    const parsed = new Date(`${iso}T00:00:00Z`);
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso) ? iso : false;
};
const followUpDto = r => {
    const seller = r.contact_name || '';
    return {
        id: r.id, seller, address: r.property_address || '', parcelId: r.parcel_raw || '', phone: r.phone || '', email: r.email || '',
        cadenceStage: r.cadence_stage || '', motivation: r.priority === 'High' || r.priority === 'Overdue' ? 'Hot' : '', channel: 'Call',
        lastOffer: null, arv: null, dueDate: r.due_on || '', overdue: Boolean(r.is_overdue), dueUrgency: r.priority === 'Overdue' || r.is_overdue ? 'urgent' : 'medium',
        attemptCount: r.attempt_count || 0, done: r.status === 'COMPLETED',
        activityCount: r.activity_count || 0, assignedRep: r.assigned_to || '', repInitials: seller.split(' ').filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 2),
        status: r.status, notes: r.notes || '', created_at: r.created_at
    };
};

apiRouter.get('/follow-ups', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT c.*, ${FOLLOW_UP_DUE}, p.parcel_raw, (SELECT count(*)::int FROM core.interactions i WHERE c.property_id IS NOT NULL AND i.property_id = c.property_id) AS activity_count
             FROM core.outreach_calls c LEFT JOIN core.properties p ON c.property_id = p.property_id
             WHERE c.status <> 'COMPLETED'
             ORDER BY CASE c.priority WHEN 'Overdue' THEN 1 WHEN 'High' THEN 2 ELSE 3 END, c.created_at ASC`);
        const followUps = rows.map(followUpDto);
        res.json({ total: followUps.length, followUps });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/follow-ups', async (req, res) => {
    try {
        const seller = req.body.seller || req.body.name;
        const address = req.body.address || req.body.property_address;
        const { phone, cadenceStage, priority, notes, propertyId } = req.body || {};
        if (!seller) return res.status(400).json({ error: 'A contact name is required.' });
        const due = followUpDate(req.body.dueDate);
        if (due === false) return res.status(400).json({ error: 'Enter the due date as MM/DD/YYYY.' });
        const { rows: [row] } = await pool.query(
            `INSERT INTO core.outreach_calls (id, contact_name, phone, property_address, property_id, cadence_stage, priority, notes, due_at, email, assigned_to, status, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'PENDING',NOW()) RETURNING *, ${FOLLOW_UP_DUE}`,
            ['call-' + crypto.randomUUID(), seller, phone || '', address || null, propertyId || null, cadenceStage || null, ['High', 'Overdue', 'Normal'].includes(priority) ? priority : 'Normal', notes || null, due || null, String(req.body.email || '').trim() || null, String(req.body.assignedRep || '').trim() || (await nextOwner())]);
        await audit(pool, { actor: actorName(req), action: 'FOLLOW_UP_CREATED', entityType: 'FOLLOW_UP', entityId: crypto.randomUUID(), diff: { followUpId: row.id } });
        res.status(201).json(followUpDto(row));
    } catch (err) {
        res.status(err.code === '22P02' || err.code === '23503' ? 400 : 500).json({ error: err.message });
    }
});

apiRouter.patch('/follow-ups/:id', async (req, res) => {
    try {
        const { priority, notes, cadenceStage, done, attemptCount } = req.body || {};
        const status = done === undefined ? req.body?.status : (done ? 'COMPLETED' : 'PENDING');
        const due = followUpDate(req.body?.dueDate);
        if (due === false) return res.status(400).json({ error: 'Enter the due date as MM/DD/YYYY.' });
        const { rows: [row] } = await pool.query(
            `UPDATE core.outreach_calls SET status = coalesce($2, status), priority = coalesce($3, priority), notes = coalesce($4, notes),
               cadence_stage = coalesce($5, cadence_stage), due_at = CASE WHEN $6 THEN $7::date ELSE due_at END,
               attempt_count = coalesce($8, attempt_count), email = coalesce($9, email), assigned_to = coalesce($10, assigned_to), phone = coalesce($11, phone), updated_at = now() WHERE id = $1 RETURNING *, ${FOLLOW_UP_DUE}`,
            [req.params.id, ['PENDING', 'COMPLETED'].includes(status) ? status : null, ['High', 'Overdue', 'Normal'].includes(priority) ? priority : null, notes ?? null, cadenceStage ?? null, due !== undefined, due ?? null,
                Number.isInteger(attemptCount) && attemptCount >= 0 ? attemptCount : null, req.body?.email || null, req.body?.assignedRep || null, req.body?.phone || null]);
        if (!row) return res.status(404).json({ error: 'Follow-up not found' });
        res.json(followUpDto(row));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.delete('/follow-ups/:id', async (req, res) => {
    try {
        const { rows: [row] } = await pool.query('DELETE FROM core.outreach_calls WHERE id = $1 RETURNING id, contact_name', [req.params.id]);
        if (!row) return res.status(404).json({ error: 'Follow-up not found' });
        await audit(pool, { actor: actorName(req), action: 'FOLLOW_UP_DELETED', entityType: 'FOLLOW_UP', entityId: crypto.randomUUID(), diff: { followUpId: row.id, name: row.contact_name } });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Direct Mail ---
apiRouter.get('/direct-mail', async (req, res) => {
    try {
        let directMail = db.data.crm.direct_mail || [];
        // Filter out leftover test suites / test runs
        directMail = directMail.filter(b => b && b.batchCode && !b.batchCode.startsWith('DM-TEST-'));
        const counts = await DirectMailTrackerService.getBatchScanCounts();
        const mailBatches = directMail.map(batch => ({
            ...batch,
            scans: counts.get(batch.batchCode)?.scans ?? 0,
            conversions: counts.get(batch.batchCode)?.conversions ?? 0
        }));
        res.json({ total: mailBatches.length, mailBatches });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/direct-mail', async (req, res) => {
    try {
        const { name, audience, zips, format, quantity, dropDate, costPerPiece } = req.body;
        const actor = actorName(req);
        if (!name) return res.status(400).json({ error: 'Batch name is required' });
        if (!audience || !zips || !format) return res.status(400).json({ error: 'Audience, ZIP codes and format are required' });

        const batchId = Date.now();
        const batchUuid = crypto.randomUUID();
        const batchCode = `DM-${new Date().getUTCFullYear()}-${batchUuid.slice(0, 8).toUpperCase()}`;
        const qty = Number(quantity || req.body.count || 500);
        if (!Number.isSafeInteger(qty) || qty < 1) return res.status(400).json({ error: 'Quantity must be a positive whole number' });
        // The per-piece price comes from the print vendor quote the user enters; it is never assumed.
        const unitCost = costPerPiece === undefined || costPerPiece === '' ? null : Number(costPerPiece);
        if (unitCost !== null && !(unitCost >= 0)) return res.status(400).json({ error: 'costPerPiece must be a non-negative number' });
        const cost = unitCost === null ? null : Math.round(qty * unitCost * 100) / 100;

        const newBatch = {
            id: batchId,
            batch_uuid: batchUuid,
            batchCode,
            name,
            audience,
            zips,
            format,
            quantity: qty,
            cost,
            calls: 0,
            responseRate: '0.00',
            status: 'Draft',
            statusClass: 'status-draft',
            dropDate: dropDate || null,
            created_at: new Date().toISOString()
        };

        if (!db.data.crm.direct_mail) db.data.crm.direct_mail = [];
        db.data.crm.direct_mail.unshift(newBatch);
        db.persist();

        // Audit Trail in PostgreSQL RDS
        try {
            await pool.query(
                `INSERT INTO audit.audit_events (audit_id, actor, action, entity_type, entity_id, request_id, redacted_diff, created_at)
                 VALUES ($1, $2, 'DIRECT_MAIL_BATCH_CREATED', 'DIRECT_MAIL_BATCH', $3, $4, $5, NOW())`,
                [crypto.randomUUID(), actor, batchUuid, crypto.randomUUID(), JSON.stringify({ batchCode, name, quantity: qty, cost })]
            );
        } catch (auditErr) {
            console.warn('[Direct Mail Audit Warn]', auditErr.message);
        }

        // Operational Notification in PostgreSQL RDS
        try {
            await pool.query(
                `INSERT INTO ops.notifications (notification_id, title, body, category, priority, color, icon, is_read, created_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, false, NOW())`,
                [
                    crypto.randomUUID(),
                    `Direct Mail Batch Saved: ${batchCode}`,
                    `${qty} planned pieces (${newBatch.format}) for ${newBatch.zips}.`,
                    'PIPELINE',
                    'MEDIUM',
                    'gold',
                    'mail'
                ]
            );
        } catch (notifErr) {
            console.warn('[Direct Mail Notif Warn]', notifErr.message);
        }

        res.status(201).json(newBatch);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// Intelligent Direct Mail & CrownKey QR Scanner Tracking
// ============================================================================
const mailTrackingUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mailTrackingKey = /^[a-z0-9]+(?:-[a-z0-9]+){2,}$/i;

function validMailTrackingKey(key) {
    return typeof key === 'string' && key.length <= 100 && mailTrackingKey.test(key);
}

apiRouter.head('/track/qr/:code', (_req, res) => res.set('Cache-Control', 'no-store').status(204).end());

apiRouter.get('/track/qr/:code', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const pieceId = req.query.piece;
    if (!validMailTrackingKey(req.params.code) ||
        (pieceId !== undefined && (typeof pieceId !== 'string' || !mailTrackingUuid.test(pieceId)))) {
        return res.status(400).send('Invalid mailer link.');
    }
    try {
        const result = await DirectMailTrackerService.recordScan(req.params.code, {
            pieceId,
            ip: req.ip,
            userAgent: req.get('user-agent'),
            city: req.get('x-vercel-ip-city'),
            region: req.get('x-vercel-ip-country-region')
        });
        if (!result) return res.status(404).send('Mail piece unavailable.');
        if (req.get('accept')?.includes('application/json')) {
            return res.json({ ok: true, tracked: true, scan: result, destinationUrl: result.ctaUrl });
        }
        res.redirect(result.ctaUrl);
    } catch (err) {
        console.error('[QR Scan Track Error]', err.message);
        res.status(503).send('Mail tracking is temporarily unavailable.');
    }
});

function sendMailOfferPage(res, status, title, content) {
    res.set({
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
    });
    res.status(status).type('html').send(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${title} | HushHawk</title>
<style>body{font:1rem system-ui;background:#f4f5f7;color:#102034;margin:0;padding:2rem 1rem}main{background:white;max-width:30rem;margin:auto;padding:2rem;border-radius:.5rem}label{display:block;margin:1rem 0}input:not([type=checkbox]){display:block;box-sizing:border-box;width:100%;padding:.65rem}button{background:#102034;color:white;padding:.75rem 1rem;border:0;border-radius:.25rem;font:inherit}</style>
<main><p>HushHawk Acquisitions</p><h1>${title}</h1>${content}</main></html>`);
}

function showMailCallbackForm(res, status = 200) {
    const error = status === 400 ? '<p>Please enter a name and valid phone number and confirm that we may contact you.</p>' : '';
    sendMailOfferPage(res, status, 'Request a callback', `${error}
<p>Leave your contact details to discuss the mailer you received.</p>
<form method="post">
<label>Name<input name="name" autocomplete="name" maxlength="100" required></label>
<label>Phone<input name="phone" type="tel" autocomplete="tel" maxlength="30" required></label>
<label><input type="checkbox" name="consent" value="yes" required> HushHawk may call me about this mailer.</label>
<button type="submit">Request callback</button>
</form>`);
}

apiRouter.get('/track/offer/:scanId', async (req, res) => {
    if (!mailTrackingUuid.test(req.params.scanId)) return res.sendStatus(404);
    const { rows: [scan] } = await pool.query(
        'SELECT converted_at FROM core.direct_mail_scans WHERE scan_id = $1', [req.params.scanId]
    );
    if (!scan) return res.sendStatus(404);
    if (scan.converted_at) return sendMailOfferPage(res, 200, 'Request received', '<p>Thank you for contacting HushHawk.</p>');
    showMailCallbackForm(res);
});

apiRouter.post('/track/offer/:scanId', urlencoded({ extended: false, limit: '2kb', parameterLimit: 3 }), async (req, res) => {
    if (!mailTrackingUuid.test(req.params.scanId)) return res.sendStatus(404);
    const { name, phone, consent } = req.body || {};
    const digits = typeof phone === 'string' && /^[+()\d .-]{7,30}$/.test(phone) ? phone.replace(/\D/g, '') : '';
    if (typeof name !== 'string' || !name.trim() || name.length > 100 ||
        digits.length < 10 || digits.length > 15 || consent !== 'yes') {
        return showMailCallbackForm(res, 400);
    }
    if (!(await DirectMailTrackerService.recordCallbackRequest(req.params.scanId, name.trim(), digits))) {
        return res.sendStatus(404);
    }
    res.redirect(303, req.originalUrl.split('?')[0]);
});

apiRouter.post('/direct-mail/track-scan', async (req, res) => {
    const { crownKey, pieceId, city, region } = req.body || {};
    if (!validMailTrackingKey(crownKey) ||
        (pieceId != null && (typeof pieceId !== 'string' || !mailTrackingUuid.test(pieceId)))) {
        return res.status(400).json({ error: 'A valid CrownKey and optional mail piece ID are required' });
    }
    const result = await DirectMailTrackerService.recordScan(crownKey, {
        pieceId, ip: req.ip, userAgent: req.get('user-agent'), city, region
    });
    if (!result) return res.status(404).json({ error: 'Mail piece unavailable' });
    res.status(201).json(result);
});

apiRouter.get('/direct-mail/stats-by-pillar', async (req, res) => {
    try {
        const stats = await DirectMailTrackerService.getStatsByPillar();
        res.json({ ok: true, stats });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/direct-mail/generate-piece', async (req, res) => {
    const { countyCode, pillarCode, identifier, address, ownerName, trackingPhone, batchCode, propertyId } = req.body || {};
    if (![countyCode, pillarCode, identifier, address].every(value => typeof value === 'string' && value.trim()) ||
        !validMailTrackingKey(`${countyCode}-${pillarCode}-${identifier}`) ||
        !Object.hasOwn(DirectMailTrackerService.PILLAR_MAP, pillarCode.toUpperCase()) ||
        (propertyId != null && (typeof propertyId !== 'string' || !mailTrackingUuid.test(propertyId)))) {
        return res.status(400).json({ error: 'A valid county, pillar, identifier and recipient address are required' });
    }
    const origin = new URL(process.env.DIRECT_MAIL_PUBLIC_URL || 'https://hushhawk-kohl.vercel.app').origin;
    const piece = await DirectMailTrackerService.generatePiece({
        countyCode, pillarCode, identifier, address: address.trim(), ownerName, trackingPhone,
        batchCode: batchCode || undefined, propertyId, origin
    });
    res.status(201).json({ ok: true, piece });
});

// ============================================================================
// In-house mailing: our own letters and envelopes, printed and packed by us
// ============================================================================
const mailUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mailFail = (res, err) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    console.error('[DirectMail]', err.message);
    if (/credential|region|bucket|NoSuchKey|AccessDenied/i.test(`${err.name} ${err.message}`)) return res.status(503).json({ error: 'The letter files could not be reached in file storage. Check the AWS S3 connection.' });
    res.status(500).json({ error: 'The mailing request could not be completed.' });
};
const pillarList = value => (Array.isArray(value) ? value : String(value || '').split(',')).map(s => String(s).trim().toUpperCase()).filter(s => /^[A-Z]{2,6}$/.test(s));

apiRouter.get('/direct-mail/inhouse/status', async (req, res) => {
    try {
        const templates = await InHouseMail.listTemplates();
        res.json({ touches: Object.entries(InHouseMail.TOUCHES).map(([n, name]) => ({
            touch: Number(n), name,
            letter: templates.find(x => x.touch === Number(n) && x.kind === 'LETTER' && x.variant === 'A' && !x.pillar_code) || null,
            letterB: templates.find(x => x.touch === Number(n) && x.variant === 'B') || null,
            envelope: templates.find(x => x.touch === Number(n) && x.kind === 'ENVELOPE') || null
        })), signals: InHouseMail.MAIL_SIGNALS.map(s => ({ ...s, letters: [1, 2, 3].map(t => templates.find(x => x.touch === t && x.pillar_code === s.code) || null) })),
        maxPiecesPerRun: InHouseMail.MAX_PIECES_PER_RUN });
    } catch (err) { mailFail(res, err); }
});

apiRouter.get('/direct-mail/inhouse/identity', async (req, res) => {
    try { res.json({ identity: await InHouseMail.getIdentity() }); } catch (err) { mailFail(res, err); }
});

apiRouter.put('/direct-mail/inhouse/identity', async (req, res) => {
    try { res.json({ identity: await InHouseMail.saveIdentity(req.body || {}, actorName(req)) }); } catch (err) { mailFail(res, err); }
});

apiRouter.get('/direct-mail/inhouse/designs/preview', async (req, res) => {
    try {
        const kind = String(req.query.kind || 'LETTER').toUpperCase();
        if (![1, 2, 3].includes(Number(req.query.touch)) || !['LETTER', 'ENVELOPE'].includes(kind)) return res.status(400).json({ error: 'Choose a touch (1-3) and letter or envelope.' });
        const pdf = await InHouseMail.designPreview({ touch: req.query.touch, kind });
        res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="design.pdf"', 'Cache-Control': 'no-store' }).send(Buffer.from(pdf));
    } catch (err) { mailFail(res, err); }
});

apiRouter.post('/direct-mail/inhouse/designs/apply', async (req, res) => {
    try { res.status(201).json(await InHouseMail.applyDesigns({ touches: req.body?.touches, actor: actorName(req) })); } catch (err) { mailFail(res, err); }
});

apiRouter.post('/direct-mail/inhouse/templates/upload-url', async (req, res) => {
    try {
        const { touch, kind, filename, contentType, size, pillar } = req.body || {};
        const signal = String(pillar || '').toUpperCase();
        if (signal && !InHouseMail.MAIL_SIGNALS.some(s => s.code === signal)) return res.status(400).json({ error: 'Unknown signal for a letter.' });
        if (![1, 2, 3].includes(Number(touch)) || !['LETTER', 'ENVELOPE'].includes(String(kind).toUpperCase())) return res.status(400).json({ error: 'Choose a touch (1-3) and letter or envelope.' });
        if (!['application/pdf', 'image/png', 'image/jpeg'].includes(contentType)) return res.status(400).json({ error: 'Upload a PDF, PNG or JPG.' });
        if (Number(size) > 12 * 1024 * 1024) return res.status(400).json({ error: 'The file is over 12 MB.' });
        const presigned = await StorageService.getPresignedUploadUrl({ entityType: 'mail-templates', category: `touch-${Number(touch)}-${String(kind).toLowerCase()}${signal ? `-${signal.toLowerCase()}` : ''}`, filename: filename || 'template', contentType, fileSizeBytes: Number(size) || 0 });
        res.json(presigned);
    } catch (err) { mailFail(res, err); }
});

apiRouter.post('/direct-mail/inhouse/templates', async (req, res) => {
    try {
        const { touch, kind, variant, pillar, objectKey, filename, size } = req.body || {};
        const row = await InHouseMail.registerTemplate({ touch, kind, variant, pillar, objectKey, filename, size, actor: actorName(req) });
        res.status(201).json({ template: { templateId: row.template_id, touch: row.touch, kind: row.kind, variant: row.variant, pillar: row.pillar_code, filename: row.filename, pages: row.pages } });
    } catch (err) { mailFail(res, err); }
});

apiRouter.delete('/direct-mail/inhouse/letter-b/:touch', async (req, res) => {
    try { res.json(await InHouseMail.removeLetterB(req.params.touch, actorName(req))); } catch (err) { mailFail(res, err); }
});

apiRouter.delete('/direct-mail/inhouse/signal-letter/:touch/:pillar', async (req, res) => {
    try { res.json(await InHouseMail.removeSignalLetter(req.params.touch, req.params.pillar, actorName(req))); } catch (err) { mailFail(res, err); }
});

// Target list builder: saved lists, where the mail went, and what happens when somebody answers.
apiRouter.get('/direct-mail/inhouse/lists', async (req, res) => {
    try { res.json({ lists: await InHouseMail.listSavedLists() }); } catch (err) { mailFail(res, err); }
});
apiRouter.post('/direct-mail/inhouse/lists', async (req, res) => {
    try { res.status(201).json({ list: await InHouseMail.saveList({ ...(req.body || {}), actor: actorName(req) }) }); } catch (err) { mailFail(res, err); }
});
apiRouter.delete('/direct-mail/inhouse/lists/:id', async (req, res) => {
    try {
        if (!mailUuid.test(req.params.id)) return res.status(400).json({ error: 'Invalid list.' });
        res.json(await InHouseMail.deleteList(req.params.id, actorName(req)));
    } catch (err) { mailFail(res, err); }
});
apiRouter.get('/direct-mail/inhouse/coverage', async (req, res) => {
    try { res.json(await InHouseMail.coverage()); } catch (err) { mailFail(res, err); }
});
apiRouter.get('/direct-mail/inhouse/followup', async (req, res) => {
    try {
        const { rows } = await pool.query("SELECT full_name FROM core.users WHERE upper(status) = 'ACTIVE' ORDER BY full_name");
        res.json({ followup: await InHouseMail.getFollowup(), team: rows.map(r => r.full_name) });
    } catch (err) { mailFail(res, err); }
});
apiRouter.put('/direct-mail/inhouse/followup', async (req, res) => {
    try { res.json({ followup: await InHouseMail.saveFollowup(req.body || {}, actorName(req)) }); } catch (err) { mailFail(res, err); }
});

apiRouter.put('/direct-mail/inhouse/templates/:id/placement', async (req, res) => {
    try {
        if (!mailUuid.test(req.params.id)) return res.status(400).json({ error: 'Invalid template.' });
        res.json({ placement: await InHouseMail.savePlacement(req.params.id, req.body || {}, actorName(req)) });
    } catch (err) { mailFail(res, err); }
});

apiRouter.get('/direct-mail/inhouse/preview', async (req, res) => {
    try {
        const kind = String(req.query.kind || 'LETTER').toUpperCase();
        if (![1, 2, 3].includes(Number(req.query.touch)) || !['LETTER', 'ENVELOPE'].includes(kind)) return res.status(400).json({ error: 'Choose a touch (1-3) and letter or envelope.' });
        const pdf = await InHouseMail.buildPreview({ touch: req.query.touch, kind, variant: req.query.variant, pillar: req.query.pillar });
        res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="preview.pdf"', 'Cache-Control': 'no-store' }).send(Buffer.from(pdf));
    } catch (err) { mailFail(res, err); }
});

const mailFilters = value => { if (!value) return {}; if (typeof value === 'object') return value; try { return JSON.parse(String(value).slice(0, 4000)); } catch { return {}; } };

apiRouter.get('/direct-mail/inhouse/audience', async (req, res) => {
    try {
        const audience = await InHouseMail.buildAudience({ touch: req.query.touch, pillars: pillarList(req.query.pillars), gapDays: req.query.gapDays ?? 14, includePossible: req.query.includePossible === '1', filters: mailFilters(req.query.filters) });
        const { eligible, ...summary } = audience;
        res.json({ ...summary, sample: eligible.slice(0, 50).map(e => ({ propertyId: e.propertyId, crownKey: e.crownKey, pillar: e.pillar, pillarName: e.pillarName, ownerName: e.ownerName, mailing: e.mailing.lines.join(', '), propertyAddress: e.propertyAddress })) });
    } catch (err) { mailFail(res, err); }
});

apiRouter.post('/direct-mail/inhouse/runs', async (req, res) => {
    try {
        const b = req.body || {};
        const run = await InHouseMail.createRun({ touch: b.touch, pillars: pillarList(b.pillars), gapDays: b.gapDays ?? 14, includePossible: Boolean(b.includePossible), limit: b.limit, label: b.label, filters: mailFilters(b.filters), abTest: b.abTest === true, actor: actorName(req) });
        res.status(201).json({ run });
    } catch (err) { mailFail(res, err); }
});

apiRouter.get('/direct-mail/inhouse/runs', async (req, res) => {
    try { res.json({ runs: await InHouseMail.listRuns() }); } catch (err) { mailFail(res, err); }
});

apiRouter.get('/direct-mail/inhouse/runs/:id/download/:what', async (req, res) => {
    try {
        const { id, what } = req.params;
        if (!mailUuid.test(id) || !['package.zip', 'letters.pdf', 'envelopes.pdf', 'mailing_list.csv'].includes(what)) return res.status(404).json({ error: 'Not found.' });
        const { rows: [run] } = await pool.query('SELECT * FROM crm.mail_runs WHERE run_id = $1', [id]);
        if (!run) return res.status(404).json({ error: 'Run not found.' });
        const pieces = await InHouseMail.loadRunPieces(id);
        const base = `${run.run_code}_T${run.touch}`;
        const inline = req.query.inline === '1';
        const send = (type, name, body) => res.set({ 'Content-Type': type, 'Content-Disposition': `${inline && type === 'application/pdf' ? 'inline' : 'attachment'}; filename="${name}"`, 'Cache-Control': 'no-store' }).send(Buffer.from(body));
        if (what === 'mailing_list.csv') return send('text/csv; charset=utf-8', `${base}_mailing_list.csv`, InHouseMail.buildMailingListCsv(pieces));
        const templates = await InHouseMail.loadRunTemplates(run, pieces);
        if (what === 'letters.pdf') return send('application/pdf', `${base}_letters.pdf`, await InHouseMail.buildLettersPdf(pieces, templates.letter, templates.letterB, templates.letters));
        if (what === 'envelopes.pdf') return send('application/pdf', `${base}_envelopes.pdf`, await InHouseMail.buildEnvelopesPdf(pieces, templates.envelope));
        await audit(pool, { actor: actorName(req), action: 'MAIL_RUN_PACKAGE_DOWNLOADED', entityType: 'MAIL_RUN', entityId: id, diff: { pieces: pieces.length } });
        return send('application/zip', `${base}.zip`, await InHouseMail.buildPackage({ run, pieces, ...templates }));
    } catch (err) { mailFail(res, err); }
});

apiRouter.post('/direct-mail/inhouse/runs/:id/mailed', async (req, res) => {
    try {
        if (!mailUuid.test(req.params.id)) return res.status(400).json({ error: 'Invalid run.' });
        res.json(await InHouseMail.markMailed(req.params.id, actorName(req)));
    } catch (err) { mailFail(res, err); }
});

apiRouter.post('/direct-mail/inhouse/pieces/status', async (req, res) => {
    try { res.json(await InHouseMail.setPieceStatus({ mailpieceId: req.body?.mailpieceId, status: req.body?.status, actor: actorName(req) })); } catch (err) { mailFail(res, err); }
});

apiRouter.get('/direct-mail/inhouse/tracking', async (req, res) => {
    try {
        const summary = await InHouseMail.trackingSummary();
        // Live counts for the next touches, after a fresh check
        const next = {};
        for (const t of [2, 3]) { const a = await InHouseMail.buildAudience({ touch: t }); next[t] = a.eligibleCount; }
        res.json({ ...summary, eligibleAfterFreshCheck: next });
    } catch (err) { mailFail(res, err); }
});

apiRouter.post('/direct-mail/simulate-scan', (req, res) => {
    res.status(410).json({ error: 'Simulated scans are disabled for Direct Mail reporting' });
});

// --- County Data Operations (client layout) ---
const COUNTY_PILLARS = [
    ['FC', 'Foreclosure', ['FC', 'PFC']], ['PRB', 'Probate', ['PRB']], ['TAX', 'Tax Delinquency', ['TAX', 'TCERT', 'TDEED']], ['CODE', 'Code Violations / Municipal', ['CODE', 'ML']],
    ['PERMIT', 'Permits', ['PERMIT']], ['OWN', 'Ownership Changes', ['ABS', 'OOS', 'OWN']], ['EVI', 'Evictions / Civil', ['EVI', 'CIV']], ['VAC', 'Vacant / Condition', ['VAC']],
    ['DIV', 'Divorce / Life Events', ['DIV']], ['INH', 'Inherited / Estate', ['INH']]
];
async function countyScanSummary() {
    const { rows: [r] } = await pool.query("SELECT value, updated_at FROM ops.kv_store WHERE key = 'county-scan:last'");
    return r ? { ...r.value, at: r.value.at || r.updated_at } : null;
}

apiRouter.get('/county-data/overview', async (req, res) => {
    try {
        const [{ rows: counties }, { rows: events }, { rows: [tot] }, last, stored] = await Promise.all([
            pool.query(`SELECT c.county_code AS code, c.county_name AS name, count(p.property_id)::int AS records,
                               max((p.metadata->>'roll_checked_at')::timestamptz) AS last_scan, max(p.updated_at) AS last_update,
                               (array_remove(array_agg(DISTINCT initcap(p.city)), NULL))[1:4] AS cities
                        FROM ref.counties c LEFT JOIN core.properties p ON p.county_id = c.county_id
                        GROUP BY c.county_code, c.county_name ORDER BY count(p.property_id) DESC, c.county_name`),
            pool.query(`SELECT c.county_code AS code, e.pillar_code, count(*)::int AS n,
                               count(*) FILTER (WHERE e.created_at >= now() - interval '7 days')::int AS recent
                        FROM core.pillar_events e JOIN core.properties p USING (property_id) JOIN ref.counties c ON c.county_id = p.county_id
                        WHERE e.verification_status <> 'REJECTED' GROUP BY c.county_code, e.pillar_code`),
            pool.query(`SELECT (SELECT count(*)::int FROM core.properties) AS properties,
                               (SELECT count(*)::int FROM core.properties WHERE updated_at >= now() - interval '7 days') AS updated7,
                               (SELECT count(*)::int FROM core.properties WHERE created_at >= now() - interval '7 days') AS added7`),
            countyScanSummary(),
            loadStoredSettings().catch(() => ({}))
        ]);
        const byCounty = code => Object.fromEntries(COUNTY_PILLARS.map(([key, , codes]) => [key, events.filter(e => e.code === code && codes.includes(e.pillar_code)).reduce((s, e) => s + e.n, 0)]));
        const registry = counties.map(c => ({ ...c, pillars: byCounty(c.code), signals: events.filter(e => e.code === c.code).reduce((s, e) => s + e.n, 0) }));
        const totalSignals = events.reduce((s, e) => s + e.n, 0);
        const categories = COUNTY_PILLARS.map(([key, label, codes]) => {
            const n = events.filter(e => codes.includes(e.pillar_code)).reduce((s, e) => s + e.n, 0);
            return { key, label, codes, count: n, pct: totalSignals ? Math.round((n / totalSignals) * 1000) / 10 : 0 };
        });
        const active = registry.filter(c => c.records > 0);
        res.json({
            kpis: { counties: counties.length, activeCounties: active.length, records: tot.properties, added7: tot.added7, updated7: tot.updated7, signals: totalSignals,
                lastScan: last ? last.at : (registry.map(c => c.last_scan).filter(Boolean).sort().pop() || null),
                sourceHealth: last && last.checked + (last.failedCount || 0) > 0 ? Math.round((last.checked / (last.checked + (last.failedCount || 0))) * 1000) / 10 : null },
            categories, totalSignals, registry, lastScan: last, focus: countyFocus(stored, registry),
            lastUpdate: registry.map(c => c.last_update).filter(Boolean).map(d => new Date(d).toISOString()).sort().pop() || null, generatedAt: new Date().toISOString()
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Priority counties are the team's choice (saved in ops.app_settings 'countyFocus'). Until one is saved, the primary county
// from Settings is used, else Duval. A county that only has a stray record is never promoted to priority on its own.
function countyFocus(stored, registry) {
    const codes = new Set(registry.map(c => c.code));
    const saved = stored?.countyFocus?.codes;
    if (Array.isArray(saved)) return saved.filter(c => codes.has(c));
    const primary = String(stored?.general?.primaryCounty || '').toLowerCase().replace(/ county$/, '').trim();
    const hit = primary && registry.find(c => c.code.toLowerCase() === primary || c.name.toLowerCase().replace(/ county$/, '') === primary);
    return hit ? [hit.code] : codes.has('DUV') ? ['DUV'] : [];
}

apiRouter.put('/county-data/focus', async (req, res) => {
    try {
        const list = Array.isArray(req.body?.codes) ? req.body.codes.map(c => String(c).toUpperCase().slice(0, 8)) : null;
        if (!list) return res.status(400).json({ error: 'Send the list of priority county codes.' });
        const { rows } = await pool.query('SELECT county_code FROM ref.counties WHERE county_code = ANY($1::text[])', [list]);
        const known = new Set(rows.map(r => r.county_code)), codes = [...new Set(list.filter(c => known.has(c)))];
        await pool.query(`INSERT INTO ops.app_settings (key, value, updated_by, updated_at) VALUES ('countyFocus', $1, $2, now())
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [JSON.stringify({ codes }), actorName(req)]);
        res.json({ ok: true, focus: codes });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Runs the county roll check now (the same job the scheduler runs every 12 hours) and keeps a summary for the page.
let countyScanRunning = false;
apiRouter.post('/county-data/scan', async (req, res) => {
    if (countyScanRunning) return res.status(409).json({ error: 'A county scan is already running.' });
    countyScanRunning = true;
    try {
        const counties = Array.isArray(req.body?.counties) ? req.body.counties.filter(c => typeof c === 'string' && /^[A-Za-z]{2,6}$/.test(c)).slice(0, 67) : [];
        const result = await CountyRollService.refreshAll({ actor: actorName(req), counties });
        const summary = { at: new Date().toISOString(), counties: counties.length ? counties : 'all', checked: result.checked, eventsCreated: result.eventsCreated, eventsResolved: result.eventsResolved, notOnRoll: result.notOnRoll, failedCount: result.failed.length, by: actorName(req) };
        await pool.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ('county-scan:last', $1::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(summary)]);
        await audit(pool, { actor: actorName(req), action: 'COUNTY_SCAN_RUN', entityType: 'COUNTY_DATA', entityId: crypto.randomUUID(), diff: summary });
        res.json(summary);
    } catch (err) {
        res.status(502).json({ error: `The county scan could not finish: ${err.message}` });
    } finally {
        countyScanRunning = false;
    }
});

// --- County Data board (County Intelligence layout): signals, sales, Hawk Radar, watch, review and follow-ups ---
const intelFail = (res, err) => res.status(err.status || 500).json({ error: err.message });
apiRouter.get('/county/board', async (req, res) => {
    try { res.json(await CountyIntelService.board({ county: req.query.county, reader: actorName(req) })); } catch (err) { intelFail(res, err); }
});
apiRouter.get('/county/categories', (req, res) => res.json(CountyIntelService.categories()));
apiRouter.get('/county/signals', async (req, res) => {
    try { res.json({ signals: await CountyIntelService.signals({ county: req.query.county, category: req.query.category, limit: req.query.limit }) }); } catch (err) { intelFail(res, err); }
});
apiRouter.get('/county/sources', async (req, res) => {
    try { res.json({ sources: await CountyIntelService.sources(req.query.county) }); } catch (err) { intelFail(res, err); }
});
apiRouter.get('/county/alerts', async (req, res) => {
    try { const alerts = await CountyIntelService.alerts(actorName(req), req.query.county); res.json({ unread: alerts.filter(a => !a.read).length, alerts }); } catch (err) { intelFail(res, err); }
});
apiRouter.post('/county/alerts/read', async (req, res) => {
    try { res.json(await CountyIntelService.markRead(actorName(req), req.body || {})); } catch (err) { intelFail(res, err); }
});
// Properties page (Dec 28 layout): library, property desk, comparison board, favorites and team collections. Real records only.
const deskFail = (res, err) => res.status(err.status || 500).json({ error: err.message });
apiRouter.get('/property-desk/library', async (req, res) => {
    try { res.json(await PropertyDeskService.library(actorName(req))); } catch (err) { deskFail(res, err); }
});
apiRouter.post('/property-desk/covers', async (req, res) => {
    try { res.json(await PropertyDeskService.covers(req.body?.ids)); } catch (err) { deskFail(res, err); }
});
apiRouter.post('/property-desk/favorites/import', async (req, res) => {
    try { res.json(await PropertyDeskService.importFavorites(req.body?.ids, actorName(req))); } catch (err) { deskFail(res, err); }
});
apiRouter.get('/property-desk/collections', async (req, res) => {
    try { res.json({ collections: await PropertyDeskService.collections() }); } catch (err) { deskFail(res, err); }
});
apiRouter.post('/property-desk/collections', async (req, res) => {
    try { res.status(201).json(await PropertyDeskService.createCollection(req.body?.name, actorName(req))); } catch (err) { deskFail(res, err); }
});
apiRouter.put('/property-desk/collections/:cid', async (req, res) => {
    try { res.json(await PropertyDeskService.toggleCollection(req.params.cid, req.body?.property_id, req.body?.add !== false)); } catch (err) { deskFail(res, err); }
});
apiRouter.get('/property-desk/:id', async (req, res) => {
    try { res.json(await PropertyDeskService.desk(req.params.id, actorName(req))); } catch (err) { deskFail(res, err); }
});
apiRouter.patch('/property-desk/:id', async (req, res) => {
    try { res.json({ desk: await PropertyDeskService.save(req.params.id, req.body || {}, actorName(req)) }); } catch (err) { deskFail(res, err); }
});
apiRouter.put('/property-desk/:id/diligence', async (req, res) => {
    try { res.json({ diligence: await PropertyDeskService.diligence(req.params.id, req.body || {}, actorName(req)) }); } catch (err) { deskFail(res, err); }
});
apiRouter.post('/property-desk/:id/entries', async (req, res) => {
    try { res.status(201).json(await PropertyDeskService.addEntry(req.params.id, req.body || {}, actorName(req))); } catch (err) { deskFail(res, err); }
});
apiRouter.put('/property-desk/:id/favorite', async (req, res) => {
    try { res.json(await PropertyDeskService.setFavorite(req.params.id, actorName(req), req.body?.star !== false)); } catch (err) { deskFail(res, err); }
});
// SkipHawk (Dec 29 layout): identity and relationship research on county parcels. Real records only; every decision is kept.
const skipFail = (res, err) => res.status(err.status || 500).json({ error: err.message });
const skip = fn => async (req, res) => { try { res.json(await fn(req)); } catch (err) { skipFail(res, err); } };
// Legal Partners (Alex's Legal Partner Network kit): HushHawk's referral desk (administrators) and each firm's own portal.
// A firm login reaches only /legal-partners/portal (see requireSession); its firm comes from the session, never from the request.
const legal = fn => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (err) { if (!err.status) console.error('[Legal Partners]', err.message); res.status(err.status || 500).json({ error: err.status ? err.message : 'Something went wrong. Try again.' }); }
};
const firmOf = req => { if (!req.user.legalFirmId) throw Object.assign(new Error('This page is for partner law firms.'), { status: 403 }); return req.user.legalFirmId; };
apiRouter.get('/legal-partners/admin', legal(() => LegalPartnerService.admin()));
// Letter Studio samples: staff only (a firm login cannot reach this path), named files only.
apiRouter.get('/legal-partners/letters/:file', (req, res) => {
    const name = String(req.params.file || '');
    if (!LETTER_FILES.includes(name)) return res.status(404).json({ error: 'That sample was not found.' });
    if (req.query.download === '1') res.attachment(name);
    res.set('Cache-Control', 'private, max-age=300');
    res.sendFile(fileURLToPath(new URL(name, LETTER_DIR)), err => { if (err && !res.headersSent) res.status(404).json({ error: 'That sample was not found.' }); });
});
apiRouter.post('/legal-partners/firms', legal(req => LegalPartnerService.saveFirm(null, req.body || {}, req.user)));
apiRouter.put('/legal-partners/firms/:id', legal(req => LegalPartnerService.saveFirm(req.params.id, req.body || {}, req.user)));
apiRouter.post('/legal-partners/firms/:id/access', legal(req => LegalPartnerService.firmAccess(req.params.id, req.body?.op, req.user)));
apiRouter.put('/legal-partners/firms/:id/routes', legal(req => LegalPartnerService.routes(req.params.id, req.body || {}, req.user.name, false)));
apiRouter.post('/legal-partners/firms/:id/logins', legal(req => LegalPartnerService.createLogin(req.params.id, req.body || {}, req.user)));
apiRouter.post('/legal-partners/firms/:id/logins/:userId', legal(req => LegalPartnerService.loginAccess(req.params.id, req.params.userId, req.body?.op, req.user)));
apiRouter.post('/legal-partners/inquiries', legal(req => LegalPartnerService.inquiry(req.body || {}, req.user)));
apiRouter.post('/legal-partners/calls', legal(req => LegalPartnerService.logCall(req.body || {}, req.user)));
apiRouter.post('/legal-partners/mail', legal(req => LegalPartnerService.addMail(req.body || {}, req.user)));
apiRouter.put('/legal-partners/mail/:id', legal(req => LegalPartnerService.setMailStatus(req.params.id, req.body?.status, req.user)));
apiRouter.post('/legal-partners/leads/:id', legal(req => LegalPartnerService.act(req.params.id, req.body || {}, req.user)));
apiRouter.get('/legal-partners/portal', legal(req => LegalPartnerService.portal(firmOf(req))));
apiRouter.post('/legal-partners/portal/leads/:id', legal(req => LegalPartnerService.act(req.params.id, req.body || {}, req.user, firmOf(req))));
apiRouter.put('/legal-partners/portal/routes', legal(req => LegalPartnerService.routes(firmOf(req), req.body || {}, req.user.name + ' (firm)', true)));
// Deal Analyzer (Alex's Auto Analyzer kit): saved analyses, team defaults, review decisions and Deal Memory.
apiRouter.get('/deal-desk/settings', skip(() => DealDeskService.settings()));
apiRouter.put('/deal-desk/settings/:key', skip(req => DealDeskService.saveSetting(req.params.key, req.body || {}, req.user)));
apiRouter.get('/deal-desk/saved', skip(() => DealDeskService.saved()));
apiRouter.get('/deal-desk/incoming', skip(() => DealDeskService.incoming()));
apiRouter.get('/deal-desk/queue', skip(() => DealDeskService.queue()));
apiRouter.get('/deal-desk/outcomes', skip(() => DealDeskService.outcomes()));
apiRouter.get('/deal-desk/:propertyId/analysis', skip(req => DealDeskService.analysis(req.params.propertyId)));
apiRouter.put('/deal-desk/:propertyId/analysis', skip(req => DealDeskService.saveAnalysis(req.params.propertyId, req.body || {}, actorName(req))));
apiRouter.get('/deal-desk/:propertyId/reviews', skip(req => DealDeskService.reviews(req.params.propertyId)));
apiRouter.post('/deal-desk/:propertyId/reviews', skip(req => DealDeskService.review(req.params.propertyId, req.body || {}, actorName(req))));
apiRouter.get('/deal-desk/:propertyId/memory', skip(req => DealDeskService.memory(req.params.propertyId)));
apiRouter.post('/deal-desk/:propertyId/memory', skip(req => DealDeskService.lock(req.params.propertyId, req.body || {}, actorName(req))));
apiRouter.post('/deal-desk/memory/:memoryId/actuals', skip(req => DealDeskService.actuals(req.params.memoryId, req.body || {}, actorName(req))));

// Device alerts (Web Push) for the installed app on computers and phones.
apiRouter.get('/push/key', skip(async () => ({ publicKey: await PushService.publicKey() })));
apiRouter.post('/push/subscribe', skip(req => PushService.subscribe(req.user, req.body || {}, req.get('user-agent'))));
apiRouter.post('/push/unsubscribe', skip(req => PushService.unsubscribe(req.user, (req.body || {}).endpoint)));
apiRouter.post('/push/test', skip(req => PushService.test(req.user)));

// Foreclosure signal (FORE), from Alex's Duval foreclosure field guide. Imports are batches in the guide's CSV templates.
apiRouter.get('/foreclosure/summary', skip(() => ForeclosureService.summary()));
apiRouter.get('/foreclosure/signals', skip(async () => ({ signals: await ForeclosureService.signals() })));
apiRouter.get('/foreclosure/cases', skip(req => ForeclosureService.cases(req.query)));
apiRouter.get('/foreclosure/cases/:id', skip(req => ForeclosureService.case(req.params.id)));
apiRouter.post('/foreclosure/cases/:id/actions', skip(req => ForeclosureService.act(req.params.id, req.body || {}, actorName(req))));
apiRouter.get('/foreclosure/report', skip(() => ForeclosureService.report()));
const foreAdmin = fn => async (req, res) => { if (!req.user?.isAdmin) return res.status(403).json({ error: 'Only an administrator can load foreclosure files.' }); return skip(fn)(req, res); };
apiRouter.post('/foreclosure/import/events', foreAdmin(req => ForeclosureService.importEvents(req.body || {}, actorName(req))));
apiRouter.post('/foreclosure/import/clerk-civil', foreAdmin(req => ClerkCivilService.importCases(req.body || {}, actorName(req))));
apiRouter.post('/foreclosure/import/manifest', foreAdmin(req => ForeclosureService.importManifest(req.body || {}, actorName(req))));
apiRouter.post('/foreclosure/check-snapshot', skip(req => ForeclosureService.checkSnapshot((req.body || {}).csv)));
apiRouter.get('/skip-hawk/summary', skip(req => SkipHawkService.summary(req.query.zip)));
apiRouter.get('/skip-hawk/start', skip(() => SkipHawkService.start()));
apiRouter.get('/skip-hawk/search', skip(req => SkipHawkService.search(req.query)));
apiRouter.get('/skip-hawk/directory', skip(req => SkipHawkService.directory(req.query.q, req.query.page)));
apiRouter.get('/skip-hawk/reviews', skip(async () => ({ reviews: await SkipHawkService.reviews() })));
apiRouter.get('/skip-hawk/events', skip(async () => ({ events: await SkipHawkService.events() })));
apiRouter.get('/skip-hawk/sources', skip(() => SkipHawkService.sources()));
apiRouter.get('/skip-hawk/reverse', skip(req => SkipHawkService.reverse(req.query).then(results => ({ results }))));
apiRouter.get('/skip-hawk/queue', skip(() => SkipHawkService.queue()));
apiRouter.post('/skip-hawk/queue', skip(req => (req.body?.untraced ? SkipHawkService.enqueueUntraced(req.body.zip, actorName(req)) : SkipHawkService.enqueue(req.body?.items, actorName(req)))));
apiRouter.delete('/skip-hawk/queue/:county/:parcel', skip(req => SkipHawkService.dequeue(req.params.county, req.params.parcel, actorName(req))));
apiRouter.get('/skip-hawk/queue/export', async (req, res) => {
    try {
        const csv = await SkipHawkService.queueCsv(actorName(req));
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="skip-hawk-trace-queue-${new Date().toISOString().slice(0, 10)}.csv"`);
        res.send(csv);
    } catch (err) { skipFail(res, err); }
});
apiRouter.get('/skip-hawk/file/:county/:parcel', skip(req => SkipHawkService.file(req.params.county, req.params.parcel)));
apiRouter.post('/skip-hawk/file/:county/:parcel/people', skip(req => SkipHawkService.addPerson(req.params.county, req.params.parcel, req.body || {}, actorName(req))));
apiRouter.post('/skip-hawk/file/:county/:parcel/decisions', skip(req => SkipHawkService.decide(req.params.county, req.params.parcel, req.body || {}, actorName(req))));
apiRouter.post('/skip-hawk/file/:county/:parcel/contacts', skip(req => SkipHawkService.addContact(req.params.county, req.params.parcel, req.body || {}, actorName(req))));
apiRouter.delete('/skip-hawk/file/:county/:parcel/contacts/:id', skip(req => SkipHawkService.removeContact(req.params.county, req.params.parcel, req.params.id, req.query.reason, actorName(req))));
apiRouter.post('/skip-hawk/file/:county/:parcel/addresses', skip(req => SkipHawkService.chooseAddress(req.params.county, req.params.parcel, req.body || {}, actorName(req))));
apiRouter.post('/skip-hawk/file/:county/:parcel/notes', skip(req => SkipHawkService.addNote(req.params.county, req.params.parcel, req.body?.body, actorName(req))));
apiRouter.get('/county/properties/:id', async (req, res) => {
    try { res.json(await CountyIntelService.file(req.params.id, actorName(req))); } catch (err) { intelFail(res, err); }
});
apiRouter.put('/county/properties/:id/watch', async (req, res) => {
    try { res.json(await CountyIntelService.setWatch(req.params.id, actorName(req), req.body?.watch !== false)); } catch (err) { intelFail(res, err); }
});
apiRouter.put('/county/properties/:id/review', async (req, res) => {
    try { res.json(await CountyIntelService.setReviewed(req.params.id, actorName(req), req.body?.reviewed !== false)); } catch (err) { intelFail(res, err); }
});
apiRouter.post('/county/properties/:id/follow-up', async (req, res) => {
    try { res.status(201).json(await CountyIntelService.followUp(req.params.id, actorName(req), req.body || {})); } catch (err) { intelFail(res, err); }
});
apiRouter.post('/county/auctions', async (req, res) => {
    try { res.status(201).json(await CountyIntelService.addSale(actorName(req), req.body || {})); } catch (err) { intelFail(res, err); }
});
apiRouter.patch('/county/auctions/:id', async (req, res) => {
    try { res.json(await CountyIntelService.changeSale(req.params.id, actorName(req), req.body || {})); } catch (err) { intelFail(res, err); }
});

// --- County Lead Finder (Phase 2): every parcel of a county from the state roll, scored ---
const parcelCounty = v => String(v || 'DUV').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
apiRouter.get('/county-parcels/summary', async (req, res) => {
    try { res.json(await CountyParcelService.summary(parcelCounty(req.query.county))); }
    catch (err) { res.status(500).json({ error: err.message }); }
});
apiRouter.get('/county-parcels', async (req, res) => {
    try {
        const county = parcelCounty(req.query.county);
        const opts = { signals: String(req.query.signals || '').split(',').filter(Boolean), type: String(req.query.type || ''), min: req.query.min, zip: String(req.query.zip || ''),
            q: String(req.query.q || '').slice(0, 80), hideAdded: req.query.hideAdded === '1', limit: req.query.format === 'csv' ? Math.min(Number(req.query.limit) || 5000, 5000) : req.query.limit, offset: req.query.offset };
        const { total, rows } = await CountyParcelService.list(county, opts);
        if (req.query.format !== 'csv') return res.json({ county, total, rows, signals: PARCEL_SIGNALS });
        const label = Object.fromEntries(PARCEL_SIGNALS.map(s => [s.code, s.label]));
        const cell = v => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
        const head = ['Score', 'Parcel', 'Address', 'City', 'ZIP', 'Owner', 'Owner Mailing Address', 'Property Type', 'Subtype', 'Just Value', 'Homestead', 'Year Built', 'Living Area', 'Signals', 'Why'];
        const lines = rows.map(r => [r.score, r.parcel_id, r.address_line1, r.city, r.postal_code, r.owner_name, r.owner_mailing, r.property_type, r.property_subtype, r.just_value, r.homestead ? 'Yes' : 'No',
            r.year_built, r.living_area, r.signals.map(c => label[c] || c).join('; '), r.reasons.join(' ')].map(cell).join(','));
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${county.toLowerCase()}_lead_list_${new Date().toISOString().slice(0, 10)}.csv"`);
        res.send([head.join(','), ...lines].join('\n'));
    } catch (err) { res.status(500).json({ error: err.message }); }
});
apiRouter.post('/county-parcels/pull', async (req, res) => {
    try {
        const county = parcelCounty(req.body?.county);
        const { pullId, job } = await CountyParcelService.start(county, { actor: actorName(req) });
        job.catch(error => console.error(`[County lead finder] ${county} pull failed:`, error.message));
        await audit(pool, { actor: actorName(req), action: 'COUNTY_PARCELS_PULL_STARTED', entityType: 'COUNTY_DATA', entityId: pullId, diff: { county } });
        res.status(202).json({ started: true, pullId, county });
    } catch (err) { res.status(err.status || 500).json({ error: err.message }); }
});
apiRouter.post('/county-parcels/add', async (req, res) => {
    try {
        const county = parcelCounty(req.body?.county);
        const parcels = Array.isArray(req.body?.parcels) ? req.body.parcels : [];
        if (parcels.length > 100) return res.status(400).json({ error: 'Add up to 100 parcels at a time.' });
        res.json(await CountyParcelService.addToProperties(county, parcels, { actor: actorName(req) }));
    } catch (err) { res.status(err.status || 500).json({ error: err.message }); }
});

// Tax delinquent list: the tax collector's Delinquent Accounts report, exported by a person (the site forbids automated downloads) and
// uploaded here in parts. Each part is plain CSV text with the header row.
apiRouter.get('/county-parcels/tax-list', async (req, res) => {
    try { res.json(await TaxDelinquentService.status(parcelCounty(req.query.county))); } catch (err) { res.status(err.status || 500).json({ error: err.message }); }
});
apiRouter.post('/county-parcels/tax-list', async (req, res) => {
    try { res.status(201).json(await TaxDelinquentService.start({ countyCode: parcelCounty(req.body?.county), fileName: req.body?.fileName, actor: actorName(req) })); }
    catch (err) { res.status(err.status || 500).json({ error: err.message }); }
});
const csvBody = textBody({ type: ['text/csv', 'text/plain'], limit: '4mb' });
apiRouter.post('/county-parcels/tax-list/:id/part', csvBody, async (req, res) => {
    try {
        if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ error: 'Upload not found.' });
        if (typeof req.body !== 'string' || !req.body.trim()) return res.status(400).json({ error: 'Send the CSV text as text/csv.' });
        res.json(await TaxDelinquentService.addPart(req.params.id, req.body));
    } catch (err) { res.status(err.status || 500).json({ error: err.message }); }
});
apiRouter.post('/county-parcels/tax-list/:id/finish', async (req, res) => {
    try {
        if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ error: 'Upload not found.' });
        res.json(await TaxDelinquentService.finish(req.params.id, { actor: actorName(req) }));
    } catch (err) { res.status(err.status || 500).json({ error: err.message }); }
});

// --- County Records ---
apiRouter.get('/county-records', async (req, res) => {
    try {
        // One row per registered property. Owner and mailing address are the county roll's own (stored when the parcel was found);
        // distress labels come from recorded events only. Value, equity and filing amounts are shown only when they exist.
        const { rows } = await pool.query(`
            SELECT p.property_id, p.parcel_raw, p.parcel_match, p.address_line1, p.city, p.postal_code, p.assessed_value, p.legal_description, p.property_type,
                   p.metadata, p.created_at, c.county_code, c.county_name,
                   coalesce((SELECT array_agg(DISTINCT e.pillar_code ORDER BY e.pillar_code) FROM core.pillar_events e WHERE e.property_id = p.property_id), '{}') AS pillars,
                   (SELECT max(e.filing_amount) FROM core.pillar_events e WHERE e.property_id = p.property_id AND e.pillar_code IN ('TAX', 'TCERT', 'TDEED', 'FC', 'PFC')) AS delinquent_amount,
                   (SELECT max(e.event_date) FROM core.pillar_events e WHERE e.property_id = p.property_id) AS last_filing_date,
                   contact.primary_phone AS owner_phone, contact.primary_email AS owner_email
            FROM core.properties p
            LEFT JOIN ref.counties c ON p.county_id = c.county_id
            LEFT JOIN LATERAL (SELECT pe.primary_phone, pe.primary_email FROM core.leads l JOIN core.people pe ON pe.person_id = l.person_id
                               WHERE l.property_id = p.property_id ORDER BY l.created_at LIMIT 1) contact ON TRUE
            ORDER BY p.created_at DESC`);
        const LABELS = { FC: 'Foreclosure', PFC: 'Pre-Foreclosure', TAX: 'Tax Delinquency', TCERT: 'Tax Certificate', TDEED: 'Tax Deed', CODE: 'Code Violation', PRB: 'Probate / Estate',
            INH: 'Inherited', VAC: 'Vacant Property', ML: 'Municipal Lien', EVI: 'Eviction', ABS: 'Absentee Owner', OOS: 'Out-of-State Owner' };
        const records = rows.map(r => {
            const meta = r.metadata || {};
            const assessed = Number(r.assessed_value) || null;
            const pillars = r.pillars || [];
            const labels = pillars.map(code => LABELS[code] || code);
            const ownerType = pillars.includes('OOS') ? 'Out-of-State Owner' : pillars.includes('ABS') ? 'Absentee Owner' : (meta.owner_mailing ? 'Owner Occupied' : null);
            const first = pillars[0];
            return {
                id: r.property_id,
                crownKey: `${r.county_code}-${r.parcel_raw}`,
                parcel: r.parcel_raw || r.parcel_match,
                address: r.address_line1 || '',
                city: r.city || '',
                county: r.county_name || r.county_code || '',
                zip: r.postal_code || '',
                owner: meta.county_owner_of_record || null,
                ownerType,
                mailingAddress: meta.owner_mailing || null,
                assessedValue: assessed,
                estimatedValue: null,
                equity: null,
                equityPercent: null,
                legalDescription: r.legal_description || null,
                distress: labels.length ? labels.join(', ') : null,
                distressClass: first ? `distress-${first.toLowerCase()}` : '',
                delinquentAmount: r.delinquent_amount ? Number(r.delinquent_amount) : null,
                lastFiling: r.last_filing_date ? new Date(r.last_filing_date).toISOString().split('T')[0] : null,
                skipStatus: r.owner_phone ? 'Enriched' : 'Unskipped',
                status: 'Active Record',
                tags: labels,
                phone: r.owner_phone || null,
                email: r.owner_email || null
            };
        });
        res.json({ total: records.length, records });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Push County Records into Real Skip-Tracing Pipeline (PostgreSQL)
apiRouter.post('/county-records/push-to-skip-trace', async (req, res) => {
    try {
        const { recordIds = [], records = [] } = req.body;
        const targetIds = recordIds.length ? recordIds : (Array.isArray(records) ? records.map(r => r.id) : []);
        if (!targetIds.length) return res.status(400).json({ error: 'No records selected for skip tracing' });

        const insertedLeads = [];
        const now = new Date();
        const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        for (const id of targetIds) {
            if (typeof id !== 'string' || !UUID_REGEX.test(id)) continue;
            const leadId = crypto.randomUUID();
            const { rowCount } = await pool.query(
                // A parcel waiting for a trace has no owner contact yet, so it is not counted as a seller lead until one is found.
                `INSERT INTO core.leads (lead_id, property_id, first_source_code, status, created_at, lead_kind, lead_kind_reason, lead_kind_set_by, lead_kind_set_at)
                 SELECT $1, property_id, 'COUNTY', 'QUEUED_FOR_SKIP_TRACE', $3, 'AUTOMATED', 'County record waiting for a skip trace', 'system', now()
                 FROM core.properties WHERE property_id = $2
                   AND NOT EXISTS (SELECT 1 FROM core.leads q WHERE q.property_id = $2 AND q.status = 'QUEUED_FOR_SKIP_TRACE')`,
                [leadId, id, now]
            );
            if (!rowCount) continue;
            insertedLeads.push(leadId);
        }


        // Audit log
        db.logAudit({
            actor: actorName(req),
            action: 'COUNTY_RECORDS_PUSHED_TO_SKIP_TRACE',
            entityType: 'SKIP_TRACE_QUEUE',
            entityId: `BATCH-${Date.now()}`,
            redactedDiff: { count: insertedLeads.length }
        });

        const already = targetIds.length - insertedLeads.length;
        res.status(200).json({
            ok: true,
            pushedCount: insertedLeads.length,
            skippedCount: already,
            message: `${insertedLeads.length} ${insertedLeads.length === 1 ? 'property' : 'properties'} added to the skip-trace queue.${already ? ` ${already} already waiting or not found.` : ''}`
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Communications (Real PostgreSQL Database) ---
// A file attached to a synced message. Only files that belong to a stored message can be fetched, so this cannot be
// used to read other Podio files. Images and PDFs open in the browser; everything else downloads.
// The same file through a signed path (pictures, video players and links in the browser cannot send the sign-in).
apiRouter.get('/pf/:fileId/:day/:sig/:name', (req, res) => {
    if (!CommFiles.podioLinkValid(req.params.fileId, req.params.day, req.params.sig)) return res.status(404).type('text/plain').send('This file link has expired. Open the conversation again.');
    return servePodioFile(req, res);
});
apiRouter.get('/communications/attachments/:fileId', (req, res) => servePodioFile(req, res));
async function servePodioFile(req, res) {
    const fileId = Number(req.params.fileId);
    if (!Number.isSafeInteger(fileId) || fileId <= 0) return res.status(400).json({ error: 'Invalid file.' });
    try {
        const { rows: [owner] } = await pool.query(
            `SELECT a->>'name' AS name, a->>'mimetype' AS mimetype FROM core.conversation_desk_messages m, jsonb_array_elements(coalesce(m.attachments, '[]'::jsonb)) a
             WHERE (a->>'fileId')::bigint = $1 LIMIT 1`, [fileId]);
        if (!owner) return res.status(404).json({ error: 'That file is not attached to any message.' });
        const upstream = await fetchPodioFile(fileId);
        const type = CommFiles.typeOf(owner.name, owner.mimetype);
        const inline = !req.query.download && CommFiles.opensInline(type);
        const name = CommFiles.cleanName(owner.name);
        const length = Number(upstream.headers.get('content-length')) || 0;
        if (length > CommFiles.COMM_FILE_LIMIT) return res.status(413).json({ error: 'The file is too large to show here. Open it in Podio.' });
        // Streamed through, so a long video is never held in memory.
        res.set({ 'Content-Type': type, 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name}"`, ...(length ? { 'Content-Length': String(length) } : {}), 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'" });
        await pipelineStream(Readable.fromWeb(upstream.body), res);
    } catch (err) {
        console.error('[Attachment Error]', err.message);
        if (!res.headersSent) res.status(502).json({ error: 'The file could not be loaded from Podio.' }); else res.destroy();
    }
}

// One shared formatter: creating a new one per message cost about 70 ms per request.
const deskTimeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/New_York' });

apiRouter.get('/communications', async (req, res) => {
    try {
        const threadsQuery = `
            SELECT 
                t.id,
                t.platform_id,
                t.contact_name,
                t.contact_phone,
                t.contact_email,
                t.property_id,
                t.property_address,
                t.property_city,
                t.property_state,
                t.property_zip,
                t.property_specs,
                t.lead_score,
                t.priority,
                t.status,
                t.unread_count,
                t.last_message_preview,
                t.last_message_at,
                t.mailbox,
                p.parcel_raw
            FROM core.conversation_desk_threads t
            LEFT JOIN core.properties p ON t.property_id = p.property_id
            ORDER BY t.last_message_at DESC NULLS LAST
        `;
        const { rows: threadsRows } = await pool.query(threadsQuery);

        const threadIds = threadsRows.map(r => r.id);
        const [members, { rows: stateRows }] = await Promise.all([teamMembers(), pool.query('SELECT key, value FROM ops.kv_store WHERE key LIKE $1', [COMM_STATE_PREFIX + '%'])]);
        const states = new Map(stateRows.map(r => [r.key.slice(COMM_STATE_PREFIX.length), r.value || {}])), told = {}, hidden = new Set();
        let messagesByThread = {};
        if (threadIds.length > 0) {
            const msgsQuery = `
                SELECT id, thread_id, sender_type, sender_name, content, links, attachments, sent_at
                FROM core.conversation_desk_messages
                WHERE thread_id = ANY($1)
                ORDER BY sent_at ASC
            `;
            const { rows: msgs } = await pool.query(msgsQuery, [threadIds]);
            for (const m of msgs) {
                // Alerts to our own team are not part of the conversation; only what they say about the lead is used.
                if (m.sender_type !== 'lead' && isInternalAlert(m.content)) { told[m.thread_id] = { ...told[m.thread_id], ...Object.fromEntries(Object.entries(alertDetails(m.content)).filter(([, v]) => v)) }; hidden.add(m.thread_id); continue; }
                if (!messagesByThread[m.thread_id]) messagesByThread[m.thread_id] = [];
                messagesByThread[m.thread_id].push({
                    id: m.id,
                    sender: m.sender_type === 'lead' ? 'contact' : 'rep',
                    name: m.sender_name,
                    ...(({ text, attachments, links }) => ({ text: readable(text), attachments, links }))(CommFiles.present(m.content, m.attachments, m.links)),
                    time: deskTimeFormat.format(new Date(m.sent_at)),
                    at: m.sent_at,
                    outgoing: m.sender_type !== 'lead'
                });
            }
        }

        // A conversation made only of alerts is not a conversation.
        const threads = threadsRows.filter(t => messagesByThread[t.id] || !hidden.has(t.id)).map((t, i) => {
            const list = messagesByThread[t.id] || [], last = list[list.length - 1], state = states.get(t.id) || {}, sentBy = [...list].reverse().find(m => m.outgoing && members.some(p => p.name === m.name))?.name;
            const waiting = Boolean(last?.outgoing), automated = isAutomatedSender(t.contact_email);
            let commType = 'SMS';
            if (t.platform_id === 'smrtphone' || t.platform_id === 'calls') commType = 'Calls';
            else if (t.platform_id === 'email' || t.platform_id === 'gmail') commType = 'Email';
            else if (['zillow', 'trulia', 'homesdotcom', 'realtor'].includes(t.platform_id)) commType = 'Buyers';
            else if (t.platform_id === 'podio') commType = 'Podio';
            else if (['facebook', 'instagram', 'messenger', 'whatsapp', 'meta'].includes(t.platform_id)) commType = 'Social';

            return {
                id: t.id,
                contact: t.contact_name,
                phone: t.contact_phone || told[t.id]?.phone || '',
                email: t.contact_email,
                address: t.property_address || told[t.id]?.address || '',
                property_id: t.property_id,
                parcelId: t.parcel_raw,
                type: commType,
                role: t.status || '',
                source: t.platform_id ? t.platform_id.toUpperCase() : 'CRM',
                lastMessage: last ? last.text.slice(0, 200) : readable(t.last_message_preview),
                lastAt: last?.at || t.last_message_at,
                automated,
                // Who handles it, and the next follow-up: three days after our last message when nobody has answered or picked another day.
                assignedRep: state.owner || sentBy || (members.length ? members[threadIds.indexOf(t.id) % members.length].name : ''),
                followUpOn: state.followUpOn || (waiting ? new Date(new Date(last.at).getTime() + 3 * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) : null),
                doneAt: state.done || 0,
                note: state.note || '',
                time: t.last_message_at ? deskTimeFormat.format(new Date(t.last_message_at)) : '',
                unread: (t.unread_count || 0) > 0,
                // Read and answered are separate (Dec 24 notes, item 16): when they last wrote, when we last answered, and what the team marked.
                mailbox: t.mailbox || '',
                lastInAt: [...list].reverse().find(m => !m.outgoing)?.at || null,
                lastOutAt: [...list].reverse().find(m => m.outgoing && !/^Not sent –/.test(m.text || ''))?.at || null,
                reviewedAt: state.reviewed || 0,
                snoozeUntil: state.snoozeUntil || 0,
                autoSnoozed: state.autoSnoozed || 0,
                spam: state.spam || '',
                // Junk review: anything the team marked as spam, plus automated senders nobody has moved to the inbox.
                junk: state.spam === 'spam' || (automated && state.spam !== 'relevant'),
                screen: (state.spam === 'spam' || (automated && state.spam !== 'relevant')) ? screenJunk(list.filter(m => !m.outgoing).slice(-5).map(m => m.text)) : null,
                messages: messagesByThread[t.id] || []
            };
        });

        const { rows: [names] } = await pool.query("SELECT value FROM ops.kv_store WHERE key = 'comm-mailboxes'");
        res.json({ total: threads.length, threads, mailboxes: names?.value || {} });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Shared conversation state (owner, snooze, completed, activity log), so the whole team sees the same inbox.
const COMM_STATE_PREFIX = 'comm-state:';
const commStateAllowed = async req => {
    const session = await getAuthenticatedSession(req);
    return session && session.user.permissions.includes('/communications') ? session : null;
};

apiRouter.get('/communications/state', async (req, res) => {
    try {
        if (!(await commStateAllowed(req))) return res.status(403).json({ ok: false, error: 'Your role cannot open Communications.' });
        const { rows } = await pool.query('SELECT key, value FROM ops.kv_store WHERE key LIKE $1', [COMM_STATE_PREFIX + '%']);
        res.json({ ok: true, states: Object.fromEntries(rows.map(r => [r.key.slice(COMM_STATE_PREFIX.length), r.value])) });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

apiRouter.put('/communications/state/:threadId', async (req, res) => {
    try {
        if (!(await commStateAllowed(req))) return res.status(403).json({ ok: false, error: 'Your role cannot change Communications.' });
        const id = String(req.params.threadId || '').slice(0, 120);
        const { rows: [thread] } = await pool.query('SELECT id FROM core.conversation_desk_threads WHERE id = $1', [id]);
        if (!thread) return res.status(404).json({ ok: false, error: 'Conversation not found.' });
        const body = req.body || {}, patch = {};
        if (body.read === true) {
            await pool.query('UPDATE core.conversation_desk_threads SET unread_count = 0 WHERE id = $1 AND unread_count > 0', [id]);
            // Read is not answered: the 60-second safeguard starts now (backend/src/services/commFollowUp.js).
            patch.readAt = Date.now();
        }
        if (body.unread === true) { await pool.query('UPDATE core.conversation_desk_threads SET unread_count = greatest(unread_count, 1) WHERE id = $1', [id]); patch.readAt = 0; }
        if (body.reviewed === true) { patch.reviewed = Date.now(); patch.readAt = 0; }
        if ('spam' in body) {
            if (!['spam', 'relevant', ''].includes(body.spam)) return res.status(400).json({ ok: false, error: 'Choose spam, relevant or clear.' });
            patch.spam = body.spam; patch.spamBy = actorName(req);
        }
        if ('owner' in body) patch.owner = String(body.owner || '').trim().slice(0, 120);
        if ('snoozeUntil' in body) patch.snoozeUntil = Number(body.snoozeUntil) > 0 ? Number(body.snoozeUntil) : 0;
        if ('done' in body) patch.done = Number(body.done) > 0 ? Number(body.done) : 0;
        if ('note' in body) patch.note = String(body.note || '').trim().slice(0, 500);
        if ('followUpOn' in body) {
            if (body.followUpOn && !parseDueDay(body.followUpOn)) return res.status(400).json({ ok: false, error: 'Choose a valid follow-up date.' });
            patch.followUpOn = body.followUpOn ? parseDueDay(body.followUpOn) : null;
        }
        const logText = typeof body.logText === 'string' ? body.logText.trim().slice(0, 200) : '';
        const key = COMM_STATE_PREFIX + id;
        const state = await withTransaction(async client => {
            const { rows: [cur] } = await client.query('SELECT value FROM ops.kv_store WHERE key = $1 FOR UPDATE', [key]);
            const prev = cur?.value || {};
            const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
            const entries = Array.isArray(body.log) ? body.log.filter(x => x && typeof x.text === 'string').slice(-20)
                .map(x => ({ text: str(x.text, 200), by: str(x.by, 120), at: str(x.at, 40), when: str(x.when, 40) })) : [];
            let log = Array.isArray(prev.log) ? prev.log : entries;
            if (logText) log = [...log, { text: logText, by: actorName(req), at: new Date().toISOString() }];
            const next = { ...prev, ...patch, log: log.slice(-20) };
            await client.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, now())
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [key, JSON.stringify(next)]);
            return next;
        });
        res.json({ ok: true, state });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// Names for our own mailboxes (Acquisitions, Title & Closings, ...), shown as tabs above the inbox. Administrators set them.
apiRouter.put('/communications/mailboxes', async (req, res) => {
    try {
        const session = await getAuthenticatedSession(req);
        if (!session) return res.status(401).json({ error: 'Sign in again.' });
        if (!session.user.isAdmin) return res.status(403).json({ error: 'Only an administrator can name mailboxes.' });
        const names = {};
        for (const [addr, name] of Object.entries(req.body?.names || {}).slice(0, 50)) {
            const a = String(addr).trim().toLowerCase(), n = String(name || '').trim().slice(0, 40);
            if (a.includes('@') && n) names[a] = n;
        }
        await pool.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ('comm-mailboxes', $1::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(names)]);
        res.json({ ok: true, mailboxes: names });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Files and voice notes for Communications: stored privately and sent as short links on our own site that keep
// working (small files also go as real email attachments). A file from a received email (Podio) can be forwarded too.
async function commAttachments(files) {
    const list = [];
    for (const f of (Array.isArray(files) ? files : []).slice(0, 10)) {
        if (f && Number(f.fileId) > 0) {
            const fileId = Number(f.fileId);
            const { rows: [owner] } = await pool.query(`SELECT a->>'name' AS name, a->>'mimetype' AS mimetype FROM core.conversation_desk_messages m, jsonb_array_elements(coalesce(m.attachments, '[]'::jsonb)) a WHERE (a->>'fileId')::bigint = $1 LIMIT 1`, [fileId]);
            if (!owner) return { error: 'A forwarded file could not be found.', list };
            const upstream = await fetchPodioFile(fileId).catch(() => null);
            if (!upstream) return { error: `${owner.name || 'A file'} could not be loaded from Podio.`, list };
            const buf = Buffer.from(await upstream.arrayBuffer());
            if (buf.length > 25 * 1024 * 1024) return { error: `${owner.name} is over 25 MB. Download it and attach it again, or share a link.`, list };
            list.push(await CommFiles.storeBuffer(owner.name, owner.mimetype, buf));
            continue;
        }
        const key = String(f?.key || '');
        if (!/^comm-files\/[0-9a-f-]{36}\/[^/]{1,120}$/.test(key)) return { error: 'An attachment could not be found. Attach it again.', list };
        const name = key.split('/').pop();
        list.push({ key, name, type: CommFiles.typeOf(name, f.type), size: Number(f.size) || 0 });
    }
    return { list };
}

const commSession = async (req, res) => {
    const session = await getAuthenticatedSession(req);
    if (!session || !session.user.permissions.includes('/communications')) { res.status(403).json({ error: 'Your role cannot send files from Communications.' }); return null; }
    return session;
};

// Small files and voice notes in one request (under 700 KB, the web server's limit).
apiRouter.post('/communications/files', async (req, res) => {
    try {
        if (!(await commSession(req, res))) return;
        const name = CommFiles.cleanName(req.body?.name);
        const buffer = Buffer.from(String(req.body?.data || ''), 'base64');
        if (!buffer.length) return res.status(400).json({ error: 'The file is empty.' });
        if (!process.env.AWS_ACCESS_KEY_ID) return res.status(503).json({ error: 'File storage is not connected yet.' });
        res.status(201).json(await CommFiles.storeBuffer(name, req.body?.type, buffer));
    } catch (err) { res.status(500).json({ error: 'The file could not be stored: ' + err.message }); }
});

// Larger files (photos, documents, videos up to 100 MB) arrive in pieces under 1 MB.
apiRouter.post('/communications/files/start', async (req, res) => {
    try {
        if (!(await commSession(req, res))) return;
        if (!process.env.AWS_ACCESS_KEY_ID) return res.status(503).json({ error: 'File storage is not connected yet.' });
        const out = await CommFiles.startUpload(req.body || {});
        res.status(out.error ? 400 : 201).json(out);
    } catch (err) { res.status(500).json({ error: 'The upload could not start: ' + err.message }); }
});
apiRouter.put('/communications/files/:uploadId/:index', rawBody({ type: () => true, limit: CommFiles.CHUNK_LIMIT + 1024 }), async (req, res) => {
    try {
        if (!(await commSession(req, res))) return;
        const out = await CommFiles.putChunk(req.params.uploadId, req.params.index, req.body);
        res.status(out.error ? 400 : 200).json(out);
    } catch (err) { res.status(500).json({ error: 'A piece of the file could not be saved: ' + err.message }); }
});
apiRouter.post('/communications/files/:uploadId/finish', async (req, res) => {
    try {
        if (!(await commSession(req, res))) return;
        const out = await CommFiles.finishUpload(req.params.uploadId);
        res.status(out.error ? 400 : 201).json(out);
    } catch (err) { res.status(500).json({ error: 'The file could not be stored: ' + err.message }); }
});

// Opens a stored file for the team (signed in): a fresh 5-minute storage link each time, so it never runs out.
apiRouter.get('/communications/file', async (req, res) => {
    try {
        const url = await CommFiles.freshUrl(String(req.query.key || ''), { download: Boolean(req.query.download) });
        if (!url) return res.status(404).json({ error: 'File not found.' });
        res.set('Cache-Control', 'private, no-store').redirect(302, url);
    } catch (err) { res.status(502).json({ error: 'The file could not be opened.' }); }
});

// The short link in an email or text (public, but only works with the signature we made for that one file).
apiRouter.get('/f/:id/:sig/:name', async (req, res) => {
    try {
        const key = CommFiles.keyFromLink(req.params.id, req.params.sig, req.params.name);
        const url = key && await CommFiles.freshUrl(key, { download: Boolean(req.query.download) });
        if (!url) return res.status(404).type('text/plain').send('This file link is not valid.');
        res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }).redirect(302, url);
    } catch (err) { res.status(502).type('text/plain').send('The file could not be opened right now.'); }
});

// Compose, Reply All and Forward: an email to addresses typed in, one email to each. Each lands in that person's email history.
apiRouter.post('/communications/compose', async (req, res) => {
    try {
        const session = await getAuthenticatedSession(req);
        if (!session || !session.user.permissions.includes('/communications')) return res.status(403).json({ error: 'Your role cannot send messages from Communications.' });
        const to = [...new Set(String(req.body?.to || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
        if (!to.length || to.length > 5 || to.some(a => !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(a))) return res.status(400).json({ error: 'Enter 1 to 5 valid email addresses. Your draft was kept.' });
        const subject = String(req.body?.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
        let text = String(req.body?.text || '').trim();
        if (!subject || !text || text.length > 20000) return res.status(400).json({ error: 'Enter a subject and a message. Your draft was kept.' });
        const attached = await commAttachments(req.body.files);
        if (attached.error) return res.status(400).json({ error: attached.error + ' Your draft was kept.' });
        const body = CommFiles.outgoingBody(text, attached.list), mailFiles = await CommFiles.graphAttachments(attached.list);
        const sent = [], failed = [];
        for (const addr of to) {
            const carrier = await DeliveryService.email({ to: addr, subject, text: body.plain, html: body.html, attachments: mailFiles });
            if (!carrier?.success) { failed.push({ to: addr, error: carrier?.error || 'Not accepted.' }); continue; }
            const tid = await channelThread('email', addr, { contact_name: addr });
            await pool.query(`INSERT INTO core.conversation_desk_messages (id, thread_id, sender_type, sender_name, content, sent_at, attachments) VALUES ($1, $2, 'agent', $3, $4, now(), $5::jsonb)`,
                [carrier.itemId ? `msg-podio-${carrier.itemId}` : `msg-${crypto.randomUUID()}`, tid, session.user.name, `Subject: ${subject} — ${text}`, JSON.stringify(attached.list)]).catch(() => {});
            await pool.query('UPDATE core.conversation_desk_threads SET last_message_preview = $2, last_message_at = now(), updated_at = now() WHERE id = $1', [tid, `Subject: ${subject}`.slice(0, 200)]).catch(() => {});
            sent.push(addr);
        }
        if (!sent.length) return res.status(503).json({ error: `Not sent. ${failed[0].error} Your draft was kept.`, failed });
        res.status(201).json({ accepted: true, sent, failed });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Contact details written in a person's messages, checked against Contacts so nothing is duplicated (item 21).
apiRouter.get('/communications/details', async (req, res) => {
    try { res.json(await detailsFor(String(req.query.threads || '').split(',').map(x => x.trim()).filter(Boolean))); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

// The property a person's conversations are about, matched from the addresses in their messages to the county roll.
apiRouter.get('/communications/property', async (req, res) => {
    try {
        const ids = String(req.query.threads || '').split(',').map(s => s.trim()).filter(Boolean);
        res.json({ ...(await propertyFor(ids, String(req.query.address || ''))), from: senders() });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

apiRouter.post('/communications/messages', async (req, res, next) => {
    try {
        const session = await getAuthenticatedSession(req);
        if (!session) return res.status(401).json({ error: 'Sign in again to send a message.' });
        if (!session.user.permissions.includes('/communications')) {
            return res.status(403).json({ error: 'Your role cannot send messages from Communications.' });
        }
        const { threadId, text } = req.body;
        let message = typeof text === 'string' ? text.trim() : '';
        // Files and voice notes are kept privately; the message carries a download link that works for 7 days.
        const attached = await commAttachments(req.body.files);
        if (attached.error) return res.status(400).json({ error: attached.error + ' Your draft was kept.' });
        if ((!message && !attached.list.length) || message.length > 10000) {
            return res.status(400).json({ error: 'Enter a message of 1 to 10,000 characters.' });
        }
        const { rows: [thread] } = await pool.query(
            'SELECT property_id, contact_name, property_address, contact_phone, contact_email, platform_id FROM core.conversation_desk_threads WHERE id = $1',
            [threadId]
        );
        if (!thread) return res.status(404).json({ error: 'Conversation not found.' });
        let isEmail = ['email', 'gmail'].includes(thread.platform_id) || (!thread.contact_phone && Boolean(thread.contact_email));
        let to = isEmail ? thread.contact_email : thread.contact_phone, historyThread = threadId;
        // The Email and Text panels each answer in their own channel: a text from someone we only emailed goes to their phone and into their text thread.
        const channel = ['email', 'text'].includes(req.body.channel) ? req.body.channel : '';
        if (channel && !META_PLATFORMS[thread.platform_id] && (channel === 'email') !== isEmail) {
            isEmail = channel === 'email';
            const person = await personContact({ email: thread.contact_email, phone: thread.contact_phone });
            to = isEmail ? thread.contact_email || person?.email || person?.email2 : thread.contact_phone || person?.phone || person?.phone2;
            if (!to) return res.status(409).json({ error: `${thread.contact_name || 'This contact'} has no ${isEmail ? 'email address' : 'phone number'} on file. Add it in Contacts first. Your draft was kept.` });
            // Made only once the message is really sent, so a failed send leaves no empty conversation behind.
            historyThread = await channelThread(channel, to, thread, { create: false });
        }
        if (!to && !META_PLATFORMS[thread.platform_id]) return res.status(409).json({ error: 'This contact has no address or number for the selected channel.' });
        // Nothing goes to anyone but the person shown on screen.
        if (!sameRecipient(req.body.expectTo, to)) {
            return res.status(409).json({ error: `Not sent. This reply would go to ${to}, not ${String(req.body.expectTo).slice(0, 120)}. Reopen the conversation and try again. Your draft was kept.` });
        }

        // A reply keeps the subject of the message it answers.
        let subject = String(req.body.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
        if (isEmail && !subject) {
            const { rows } = await pool.query(`SELECT content FROM core.conversation_desk_messages WHERE thread_id = $1 AND content LIKE 'Subject: %' ORDER BY (sender_type = 'lead') DESC, sent_at DESC LIMIT 5`, [historyThread]);
            const original = rows.filter(r => !isInternalAlert(r.content)).map(r => /^Subject:\s*([\s\S]{1,200}?)\s+—\s/.exec(r.content)?.[1]).find(Boolean);
            subject = original ? (/^re:/i.test(original) ? readable(original) : `Re: ${readable(original)}`) : 'Your property';
        }
        const body = CommFiles.outgoingBody(message, attached.list);
        const carrier = await (META_PLATFORMS[thread.platform_id] ? MetaService.sendToThread(threadId, body.plain) : isEmail
            ? DeliveryService.email({ to, subject, text: body.plain, html: body.html, attachments: await CommFiles.graphAttachments(attached.list), leadName: thread.contact_name, propertyAddress: thread.property_address })
            : DeliveryService.text({ to, message: body.plain, leadName: thread.contact_name, propertyAddress: thread.property_address }));
        if (!carrier?.success) {
            return res.status(503).json({ error: carrier?.provider === 'meta' && carrier.error ? `${carrier.error} Your draft was kept.` : `${carrier?.error || 'The delivery provider could not accept this message.'} Your draft was kept.` });
        }

        if (!historyThread) historyThread = await channelThread(channel, to, thread);
        // Sent through Podio: keep Podio's item number, so the copy that comes back is the same message and not a second one.
        const feedItem = carrier.itemId || null;
        const id = feedItem ? `msg-podio-${feedItem}` : `msg-${crypto.randomUUID()}`;
        const now = new Date();
        let historySaved = false;
        try {
            await pool.query(
                `WITH saved AS (
                    INSERT INTO core.conversation_desk_messages (id, thread_id, sender_type, sender_name, content, sent_at, attachments)
                    VALUES ($1, $2, 'agent', $3, $4, $5, $11::jsonb)
                    ON CONFLICT (id) DO UPDATE SET sender_name = EXCLUDED.sender_name RETURNING id
                 ), updated AS (
                    UPDATE core.conversation_desk_threads
                    SET last_message_preview = $4, last_message_at = $5, updated_at = $5
                    WHERE id = $2 AND (last_message_at IS NULL OR last_message_at <= $5)
                 )
                 INSERT INTO core.interactions (property_id, method, direction, actor_id, result, notes, occurred_at, interaction_id)
                 SELECT $6, $7, 'OUTBOUND', $8, 'ACCEPTED', $9, $5, $10::uuid FROM saved ON CONFLICT (interaction_id) DO NOTHING`,
                [id, historyThread, session.user.name, message, now, thread.property_id,
                    thread.platform_id === 'whatsapp' ? 'WHATSAPP' : META_PLATFORMS[thread.platform_id] ? 'DM' : isEmail ? 'EMAIL' : 'TEXT', session.user.id, `Accepted by ${carrier.provider}`, feedItem ? PodioSyncService.feedInteractionId(feedItem) : crypto.randomUUID(), JSON.stringify(attached.list)]
            );
            historySaved = true;
        } catch (error) {
            console.error('[Communications history unavailable]', error.message);
        }
        return res.status(historySaved ? 201 : 202).json({ accepted: true, historySaved, threadId: historyThread, to });
    } catch (error) {
        next(error);
    }
});

// ============================================================================
// TEAM CHAT & PROPERTY LAYER MESSENGER (every signed-in team member)
// ============================================================================

apiRouter.get('/chat/threads', async (req, res) => {
    try {
        const activeUser = actorName(req);
        let threads = [];
        try {
            const query = `
                SELECT 
                    t.id, t.title, t.thread_type, t.property_id, t.crownkey, t.created_by,
                    t.last_message_text, t.last_message_at, t.last_message_sender, t.created_at, t.updated_at,
                    p.address_line1, p.city, p.state_code, p.postal_code, p.parcel_raw,
                    COUNT(m.id) FILTER (WHERE m.sender_name <> $1 AND NOT ($1 = ANY(m.read_by)) AND NOT ('*' = ANY(m.read_by))) AS unread_count,
                    COUNT(m.id) AS total_messages
                FROM core.partner_chat_threads t
                LEFT JOIN core.properties p ON t.property_id = p.property_id
                LEFT JOIN core.partner_chat_messages m ON t.id = m.thread_id
                GROUP BY t.id, p.address_line1, p.city, p.state_code, p.postal_code, p.parcel_raw
                ORDER BY t.last_message_at DESC NULLS LAST, t.updated_at DESC
            `;
            const { rows } = await pool.query(query, [activeUser]);
            threads = rows.map(r => ({
                id: r.id,
                title: r.title,
                thread_type: r.thread_type,
                property_id: r.property_id,
                crownkey: r.crownkey,
                created_by: r.created_by,
                last_message_text: r.last_message_text,
                last_message_at: r.last_message_at,
                last_message_sender: r.last_message_sender,
                unread_count: parseInt(r.unread_count || '0', 10),
                total_messages: parseInt(r.total_messages || '0', 10),
                property: r.property_id ? {
                    property_id: r.property_id,
                    address: r.address_line1,
                    city: r.city,
                    state: r.state_code,
                    zip: r.postal_code,
                    parcel: r.parcel_raw
                } : null
            }));
        } catch (dbErr) {
            throw dbErr;
        }

        const { rows: team } = await pool.query(`SELECT full_name FROM core.users WHERE status = 'ACTIVE' AND full_name <> $1 ORDER BY full_name`, [activeUser]);
        const totalUnread = threads.reduce((acc, t) => acc + (t.unread_count || 0), 0);

        res.json({
            ok: true,
            active_user: activeUser,
            partner_user: team[0]?.full_name || '',
            participants: team.map(t => t.full_name),
            total_unread: totalUnread,
            threads
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/chat/threads', async (req, res) => {
    try {
        const { title, thread_type, property_id, created_by } = req.body;
        const sender = created_by || actorName(req);

        // If thread for property already exists, return existing
        if (property_id) {
            const existing = await pool.query(
                `SELECT * FROM core.partner_chat_threads WHERE property_id = $1 LIMIT 1`,
                [property_id]
            );
            if (existing.rows.length > 0) {
                return res.json({ ok: true, thread: existing.rows[0], created: false });
            }
        }

        // Fetch property details for crownkey & title
        let propTitle = title;
        let crownkey = 'ALL-PARTNER-CHANNEL';
        if (property_id) {
            const propRes = await pool.query(
                `SELECT address_line1, city, state_code, postal_code, parcel_raw FROM core.properties WHERE property_id = $1`,
                [property_id]
            );
            if (propRes.rows.length > 0) {
                const p = propRes.rows[0];
                propTitle = `${p.address_line1}, ${p.city} ${p.state_code}`;
                crownkey = `DUV-${p.parcel_raw || p.address_line1}`;
            }
        }

        const insertQuery = `
            INSERT INTO core.partner_chat_threads 
                (title, thread_type, property_id, crownkey, created_by, last_message_text, last_message_at, last_message_sender)
            VALUES ($1, $2, $3, $4, $5, $6, now(), $7)
            RETURNING *
        `;
        const { rows } = await pool.query(insertQuery, [
            propTitle || 'New Conversation',
            property_id ? 'property' : (thread_type || 'general'),
            property_id || null,
            crownkey,
            sender,
            'Thread created',
            sender
        ]);

        res.status(201).json({ ok: true, thread: rows[0], created: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/chat/threads/:threadId/messages', async (req, res) => {
    try {
        const { threadId } = req.params;
        const activeUser = actorName(req);

        // Fetch thread
        const threadRes = await pool.query(`
            SELECT t.*, p.address_line1, p.city, p.state_code, p.postal_code, p.parcel_raw
            FROM core.partner_chat_threads t
            LEFT JOIN core.properties p ON t.property_id = p.property_id
            WHERE t.id = $1
        `, [threadId]);

        if (threadRes.rows.length === 0) {
            return res.status(404).json({ error: 'Thread not found' });
        }

        // Fetch messages
        const msgsRes = await pool.query(`
            SELECT * FROM core.partner_chat_messages
            WHERE thread_id = $1
            ORDER BY created_at ASC
        `, [threadId]);

        // Auto-mark as read for activeUser
        await pool.query(`
            UPDATE core.partner_chat_messages
            SET read_by = array_append(read_by, $2)
            WHERE thread_id = $1 AND NOT ($2 = ANY(read_by)) AND NOT ('*' = ANY(read_by))
        `, [threadId, activeUser]);

        res.json({
            ok: true,
            thread: threadRes.rows[0],
            messages: msgsRes.rows
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/chat/threads/:threadId/messages', async (req, res) => {
    try {
        const { threadId } = req.params;
        const {
            sender_name,
            sender_role,
            message_text,
            tag,
            attachments,
            reply_to_id,
            reply_to_sender,
            reply_to_text
        } = req.body;
        if (!message_text || !message_text.trim()) {
            return res.status(400).json({ error: 'Message text is required' });
        }

        const sender = actorName(req);
        const role = req.user?.roleName || req.user?.role || null;

        // Get thread for property_id & title
        const threadRes = await pool.query(`SELECT * FROM core.partner_chat_threads WHERE id = $1`, [threadId]);
        if (threadRes.rows.length === 0) {
            return res.status(404).json({ error: 'Thread not found' });
        }
        const thread = threadRes.rows[0];

        // Insert message
        const insertMsg = `
            INSERT INTO core.partner_chat_messages
                (thread_id, sender_id, sender_name, sender_role, message_text, property_id, tag, attachments, read_by, reply_to_id, reply_to_sender, reply_to_text)
            VALUES ($1, $13, $2, $3, $4, $5, $6, $7, ARRAY[$8]::text[], $9, $10, $11)
            RETURNING *
        `;
        const { rows: msgRows } = await pool.query(insertMsg, [
            threadId,
            sender,
            role,
            message_text.trim(),
            thread.property_id || null,
            tag || null,
            JSON.stringify(attachments || []),
            sender,
            reply_to_id || null,
            reply_to_sender || null,
            reply_to_text || null,
            req.user?.id || null
        ]);

        // Update thread
        await pool.query(`
            UPDATE core.partner_chat_threads
            SET last_message_text = $1, last_message_at = now(), last_message_sender = $2, updated_at = now()
            WHERE id = $3
        `, [message_text.trim(), sender, threadId]);

        // If tagged to property, record into core.interactions
        if (thread.property_id) {
            try {
                await pool.query(`
                    INSERT INTO core.interactions
                        (interaction_id, property_id, method, direction, actor_id, result, notes, occurred_at)
                    VALUES
                        (gen_random_uuid(), $1, 'TEXT', 'OUTBOUND', $2, 'RECORDED', $3, now())
                `, [
                    thread.property_id,
                    sender,
                    `[Partner iMessage] ${sender}: ${message_text.slice(0, 300)}`
                ]);
            } catch (intErr) {
                console.warn('[Partner Chat Interaction Warn]', intErr.message);
            }
        }

        // Emit real-time operational notification
        try {
            await pool.query(`
                INSERT INTO ops.notifications (title, body, category, is_read, metadata)
                VALUES ($1, $2, 'PARTNER_CHAT', false, $3)
            `, [
                `New message from ${sender} (${thread.title})`,
                message_text.slice(0, 120),
                JSON.stringify({ threadId, property_id: thread.property_id, sender })
            ]);
        } catch (notifErr) {
            console.warn('[Notification insert warn]', notifErr.message);
        }

        res.status(201).json({
            ok: true,
            message: msgRows[0]
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.patch('/chat/threads/:threadId/read', async (req, res) => {
    try {
        const { threadId } = req.params;
        const activeUser = actorName(req);

        await pool.query(`
            UPDATE core.partner_chat_messages
            SET read_by = array_append(read_by, $2)
            WHERE thread_id = $1 AND NOT ($2 = ANY(read_by)) AND NOT ('*' = ANY(read_by))
        `, [threadId, activeUser]);

        res.json({ ok: true, threadId, user_name: activeUser });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.delete('/chat/messages/:messageId', async (req, res) => {
    try {
        const { messageId } = req.params;
        const msgRes = await pool.query(`SELECT thread_id, property_id FROM core.partner_chat_messages WHERE id = $1`, [messageId]);
        if (msgRes.rows.length === 0) {
            return res.status(404).json({ error: 'Message not found' });
        }
        const { thread_id: threadId } = msgRes.rows[0];

        // Delete message
        await pool.query(`DELETE FROM core.partner_chat_messages WHERE id = $1`, [messageId]);

        // Recalculate latest message in thread
        const lastMsgRes = await pool.query(`
            SELECT message_text, sender_name, created_at 
            FROM core.partner_chat_messages 
            WHERE thread_id = $1 
            ORDER BY created_at DESC 
            LIMIT 1
        `, [threadId]);

        if (lastMsgRes.rows.length > 0) {
            await pool.query(`
                UPDATE core.partner_chat_threads
                SET last_message_text = $1, last_message_sender = $2, last_message_at = $3, updated_at = now()
                WHERE id = $4
            `, [lastMsgRes.rows[0].message_text, lastMsgRes.rows[0].sender_name, lastMsgRes.rows[0].created_at, threadId]);
        } else {
            await pool.query(`
                UPDATE core.partner_chat_threads
                SET last_message_text = NULL, last_message_sender = NULL, updated_at = now()
                WHERE id = $1
            `, [threadId]);
        }

        res.json({ ok: true, deleted_id: messageId, threadId });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/chat/presence', async (req, res) => {
    try {
        const { rows } = await pool.query(`
            SELECT u.full_name AS user_name, u.full_name, coalesce(r.name, u.role) AS role, pp.last_active_at, pp.current_device,
                   CASE WHEN pp.last_active_at > now() - interval '5 minutes' THEN coalesce(pp.status, 'online') ELSE 'offline' END AS status
            FROM core.users u
            LEFT JOIN core.roles r ON r.role_key = u.role
            LEFT JOIN core.partner_presence pp ON pp.user_name = u.full_name
            WHERE u.status = 'ACTIVE' ORDER BY u.full_name`);
        res.json({ ok: true, presence: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/chat/presence', async (req, res) => {
    try {
        const { status, current_device } = req.body || {};
        await pool.query(`
            INSERT INTO core.partner_presence (user_name, full_name, status, role, last_active_at, current_device)
            VALUES ($1, $1, $2, $3, now(), $4)
            ON CONFLICT (user_name) DO UPDATE SET status = EXCLUDED.status, last_active_at = now(), current_device = coalesce(EXCLUDED.current_device, core.partner_presence.current_device)`,
            [actorName(req), ['online', 'away', 'offline'].includes(status) ? status : 'online', req.user?.roleName || req.user?.role || null, current_device || null]);
        res.json({ ok: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/chat/search-properties', async (req, res) => {
    try {
        const q = (req.query.q || '').trim();
        let query = `
            SELECT p.property_id, p.address_line1, p.city, p.state_code, p.postal_code, p.parcel_raw,
                   t.id as existing_thread_id
            FROM core.properties p
            LEFT JOIN core.partner_chat_threads t ON p.property_id = t.property_id
        `;
        let params = [];
        if (q) {
            query += ` WHERE p.address_line1 ILIKE $1 OR p.city ILIKE $1 OR p.parcel_raw ILIKE $1 OR p.postal_code ILIKE $1 `;
            params.push(`%${q}%`);
        }
        query += ` ORDER BY p.address_line1 ASC LIMIT 15`;
        const { rows } = await pool.query(query, params);
        res.json({ ok: true, properties: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/properties/:propertyId/partner-chat', async (req, res) => {
    try {
        const { propertyId } = req.params;
        const threadRes = await pool.query(`
            SELECT * FROM core.partner_chat_threads WHERE property_id = $1 LIMIT 1
        `, [propertyId]);

        if (threadRes.rows.length === 0) {
            return res.json({ ok: true, thread: null, messages: [] });
        }

        const thread = threadRes.rows[0];
        const msgsRes = await pool.query(`
            SELECT * FROM core.partner_chat_messages WHERE thread_id = $1 ORDER BY created_at ASC
        `, [thread.id]);

        res.json({
            ok: true,
            thread,
            messages: msgsRes.rows
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Calendar Events ---
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Dates are calendar days (YYYY-MM-DD) and are never converted through a timezone.
function describeDay(isoDate) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return { dayNum: String(d), month: MONTH_NAMES[m - 1].toUpperCase(), dateString: `${DAY_NAMES[weekday]}, ${MONTH_NAMES[m - 1]} ${d}` };
}

/** Repeat rule for a calendar event: { freq: daily|weekly|biweekly|monthly, until: YYYY-MM-DD|null } or null. */
function cleanRepeat(r) {
    if (!r || !r.freq) return null;
    if (!['daily', 'weekly', 'biweekly', 'monthly'].includes(r.freq)) return new Error('Repeat must be daily, weekly, biweekly or monthly.');
    if (r.until && !/^\d{4}-\d{2}-\d{2}$/.test(String(r.until))) return new Error('Repeat "until" must be YYYY-MM-DD.');
    return { freq: r.freq, until: r.until || null };
}

apiRouter.get('/calendar', (req, res) => {
    // Canceled meetings stay on record for Meeting History (?include=canceled) but leave every calendar view.
    const all = req.query.include === 'canceled';
    const events = db.data.crm.calendar_events.filter(e => all || e.status !== 'Canceled').sort((a, b) => `${a.date} ${a.sortTime || ''}`.localeCompare(`${b.date} ${b.sortTime || ''}`));
    res.json({ total: events.length, events });
});

/** The parts of an appointment about people and sending, cleaned. Only the keys that were given are returned. */
function calendarExtras(b, current = {}) {
    const out = {}, bad = message => Object.assign(new Error(message), { status: 400 });
    if ('contactEmail' in b) { out.contactEmail = String(b.contactEmail || '').trim(); if (out.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(out.contactEmail)) throw bad('That email address is not valid.'); }
    if ('meetingUrl' in b) { out.meetingUrl = String(b.meetingUrl || '').trim(); if (out.meetingUrl && !/^https:\/\/[^\s]+$/i.test(out.meetingUrl)) throw bad('The meeting link must start with https://'); }
    if ('propertyId' in b) out.propertyId = /^[0-9a-f-]{36}$/i.test(String(b.propertyId || '')) ? b.propertyId : null;
    if ('reminders' in b) { out.reminders = cleanMinutes(b.reminders); if (JSON.stringify(out.reminders) !== JSON.stringify(current.reminders)) out.reminders_set_at = new Date().toISOString(); }
    if ('remindBy' in b) out.remindBy = ['email', 'text'].includes(b.remindBy) ? b.remindBy : '';
    if ('meetingApp' in b) out.meetingApp = String(b.meetingApp || '').slice(0, 30);
    if ('durationMinutes' in b) out.durationMinutes = Math.min(Math.max(Math.round(Number(b.durationMinutes)) || 60, 5), 600);
    if ('sendChannels' in b) { out.clientChannels = (Array.isArray(b.sendChannels) ? b.sendChannels : []).filter(c => c === 'email' || c === 'text'); out.clientReminders = Boolean(b.clientReminders) && out.clientChannels.length > 0; }
    return out;
}
const senderOf = async req => (await teamMembers(actorName(req))).find(m => m.name === actorName(req)) || { name: actorName(req) };

/** What the seller or client would receive. Nothing is sent. */
apiRouter.post('/calendar/preview', async (req, res) => {
    try {
        const b = req.body || {}, kind = ['new', 'changed', 'cancelled'].includes(b.kind) ? b.kind : 'new';
        const message = composeMessage({ ...b, inviteToken: b.inviteToken || (kind === 'cancelled' ? null : 'link-is-added-when-sent') }, kind, await senderOf(req));
        res.json({ ...message, to: { email: b.contactEmail || '', text: b.phone || '' } });
    } catch (err) { res.status(err.status || 500).json({ error: err.message }); }
});

/** Sends the current details of an appointment to its seller or client. kind: new | changed | cancelled. */
apiRouter.post('/calendar/events/:id/send', async (req, res) => {
    try {
        const event = db.data.crm.calendar_events.find(e => e.id === req.params.id);
        if (!event) return res.status(404).json({ error: 'Appointment not found' });
        const channels = (Array.isArray(req.body?.channels) ? req.body.channels : []).filter(c => c === 'email' || c === 'text');
        if (!channels.length) return res.status(400).json({ error: 'Choose email or text.' });
        const results = await AppointmentService.notify(event, { kind: ['new', 'changed', 'cancelled'].includes(req.body?.kind) ? req.body.kind : 'new', channels, sender: await senderOf(req), user: req.user });
        res.json({ event, results });
    } catch (err) { res.status(err.status || 500).json({ error: err.message }); }
});

apiRouter.post('/calendar', async (req, res) => {
    try {
        const { title, type, date, time, address, rep, notes, contactName, phone, lockbox, parcelId, repeat } = req.body || {};
        const repeatRule = cleanRepeat(repeat);
        if (repeatRule instanceof Error) return res.status(400).json({ error: repeatRule.message });
        if (!title || !String(title).trim()) return res.status(400).json({ error: 'Title is required' });
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return res.status(400).json({ error: 'A date in YYYY-MM-DD format is required' });
        if (Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return res.status(400).json({ error: 'That date is not valid' });
        if (!time || !String(time).trim()) return res.status(400).json({ error: 'A time is required' });
        const extras = calendarExtras(req.body || {}), channels = extras.clientChannels || [];
        if (channels.includes('email') && !extras.contactEmail) return res.status(400).json({ error: 'Add an email address, or turn off sending by email.' });
        if (channels.includes('text') && !phone) return res.status(400).json({ error: 'Add a phone number, or turn off sending by text.' });
        if (channels.length && !easternInstant(date, time)) return res.status(400).json({ error: 'Choose a start time first.' });
        if (extras.meetingApp === 'zoom') { const m = await Zoom.create({ topic: title, date, time, durationMinutes: extras.durationMinutes || 60 }); extras.meetingUrl = m.joinUrl; extras.zoomMeetingId = m.id; }
        else if (extras.meetingApp === 'meet') { const m = await CalendarSync.createMeet({ title, date, time, durationMinutes: extras.durationMinutes || 60, notes }); extras.meetingUrl = m.joinUrl; extras.googleEventId = m.externalId; }
        else if (extras.meetingApp === 'webex') { const m = await CalendarSync.createWebex({ title, date, time, durationMinutes: extras.durationMinutes || 60, notes }); extras.meetingUrl = m.joinUrl; extras.webexMeetingId = m.externalId; }
        else if (extras.meetingApp === 'jitsi') extras.meetingUrl = `https://meet.jit.si/EliteHomesUSA-${crypto.randomBytes(6).toString('hex')}`;
        else if (extras.meetingApp === 'teams') extras.meetingUrl = await TeamsLink.require();

        const event = {
            id: crypto.randomUUID(), date, ...describeDay(date), time: String(time).trim(), title: String(title).trim(),
            address: address || '', parcelId: parcelId || '', type: type || '', rep: rep || actorName(req), contactName: contactName || '',
            phone: phone || '', lockbox: lockbox || '', notes: notes || '', repeat: repeatRule, completed: false, created_by: actorName(req), created_at: new Date().toISOString(), ...extras
        };
        db.data.crm.calendar_events.unshift(event);
        db.persist();
        // The appointment is part of its property's history.
        if (event.propertyId) await pool.query(`INSERT INTO core.interactions (property_id, lead_id, method, direction, actor_id, result, notes, occurred_at)
            SELECT p.property_id, (SELECT lead_id FROM core.leads WHERE property_id = p.property_id ORDER BY created_at DESC LIMIT 1), 'MEETING', 'OUTBOUND', $2, 'SCHEDULED', $3, now() FROM core.properties p WHERE p.property_id = $1`,
            [event.propertyId, actorName(req), `${event.title} on ${event.dateString} at ${event.time}${event.contactName ? ' with ' + event.contactName : ''}`]).catch(e => console.error('[Calendar] property history not saved:', e.message));
        if (channels.length) await AppointmentService.notify(event, { kind: 'new', channels, sender: await senderOf(req), user: req.user });
        // Video meetings are posted to the team Slack channel (when SLACK_WEBHOOK_URL is set). This never blocks the save.
        Slack.announce(event, easternInstant(date, time)).catch(() => {});
        db.logAudit({ actor: actorName(req), action: 'CALENDAR_EVENT_CREATED', entityType: 'CALENDAR_EVENT', entityId: event.id, redactedDiff: { title: event.title, date } });
        res.status(201).json(event);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

apiRouter.patch('/calendar/events/:id', async (req, res) => {
    const event = db.data.crm.calendar_events.find(e => e.id === req.params.id);
    if (!event) return res.status(404).json({ error: 'Appointment not found' });
    try {
        const b = req.body || {}, extras = calendarExtras(b, event);
        // A meeting saved without a link gets one when an app is chosen.
        if (!event.meetingUrl && !extras.meetingUrl && extras.meetingApp === 'zoom') { const m = await Zoom.create({ topic: b.title || event.title, date: b.date || event.date, time: b.time || event.time, durationMinutes: extras.durationMinutes || event.durationMinutes || 60 }); extras.meetingUrl = m.joinUrl; extras.zoomMeetingId = m.id; }
        else if (!event.meetingUrl && !extras.meetingUrl && extras.meetingApp === 'meet') { const m = await CalendarSync.createMeet({ title: b.title || event.title, date: b.date || event.date, time: b.time || event.time, durationMinutes: extras.durationMinutes || event.durationMinutes || 60, notes: b.notes ?? event.notes }); extras.meetingUrl = m.joinUrl; extras.googleEventId = m.externalId; }
        else if (!event.meetingUrl && !extras.meetingUrl && extras.meetingApp === 'webex') { const m = await CalendarSync.createWebex({ title: b.title || event.title, date: b.date || event.date, time: b.time || event.time, durationMinutes: extras.durationMinutes || event.durationMinutes || 60, notes: b.notes ?? event.notes }); extras.meetingUrl = m.joinUrl; extras.webexMeetingId = m.externalId; }
        else if (!event.meetingUrl && !extras.meetingUrl && extras.meetingApp === 'jitsi') extras.meetingUrl = `https://meet.jit.si/EliteHomesUSA-${crypto.randomBytes(6).toString('hex')}`;
        else if (!event.meetingUrl && !extras.meetingUrl && extras.meetingApp === 'teams') extras.meetingUrl = await TeamsLink.require();
        Object.assign(event, extras);
    } catch (err) { return res.status(err.status || 500).json({ error: err.message }); }
    for (const key of ['title', 'time', 'address', 'rep', 'notes', 'contactName', 'phone', 'lockbox', 'type', 'completed']) {
        if (req.body && key in req.body) event[key] = req.body[key];
    }
    if (req.body && 'repeat' in req.body) {
        const rule = cleanRepeat(req.body.repeat);
        if (rule instanceof Error) return res.status(400).json({ error: rule.message });
        event.repeat = rule;
    }
    if (req.body?.date) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(req.body.date)) return res.status(400).json({ error: 'A date in YYYY-MM-DD format is required' });
        Object.assign(event, { date: req.body.date, ...describeDay(req.body.date) });
    }
    db.persist();
    res.json(event);
});

// Cancel a meeting (Dec 24 notes, item 26): it stays on record with status Canceled for Meeting History, its outside copies
// (Zoom, Meet, Webex, Google/Outlook/Zoho Calendar) are removed, the participants get a cancellation by email and/or text and the
// organizer gets a HushHawk notification. Every delivery is recorded on the meeting with its status.
apiRouter.post('/calendar/events/:id/cancel', async (req, res) => {
    try {
        const event = db.data.crm.calendar_events.find(e => e.id === req.params.id);
        if (!event) return res.status(404).json({ error: 'Appointment not found' });
        if (event.status === 'Canceled') return res.status(409).json({ error: 'This meeting is already canceled.' });
        const channels = (Array.isArray(req.body?.channels) ? req.body.channels : []).filter(c => c === 'email' || c === 'text');
        const reason = String(req.body?.reason || '').trim().slice(0, 300);
        Object.assign(event, { status: 'Canceled', canceledAt: new Date().toISOString(), canceledBy: actorName(req), cancelReason: reason });
        db.persist();
        const outside = await CalendarSync.removeOutside(event).catch(e => ({ removed: [], failed: [{ app: 'Outside apps', error: e.message }] }));
        const participants = channels.length ? await AppointmentService.notify(event, { kind: 'cancelled', channels, sender: await senderOf(req), user: req.user }) : [];
        const organizer = event.rep || event.created_by || actorName(req);
        const orgEntry = { id: crypto.randomUUID(), at: new Date().toISOString(), kind: 'cancelled', channel: 'notification', to: organizer, by: actorName(req) };
        try {
            await pool.query(`INSERT INTO ops.notifications (title, body, category, is_read, metadata) VALUES ($1, $2, 'calendar', false, $3)`,
                ['Meeting canceled: ' + event.title, `${event.title} on ${event.dateString || event.date} at ${event.time} was canceled by ${actorName(req)}.${reason ? ' Reason: ' + reason : ''}`,
                    JSON.stringify({ eventId: event.id, organizer })]);
            orgEntry.status = 'SENT'; orgEntry.via = 'HushHawk notification';
        } catch (e) { orgEntry.status = 'FAILED'; orgEntry.error = String(e.message).slice(0, 240); }
        event.sends = [...(event.sends || []), orgEntry].slice(-40);
        event.cancelNotices = [orgEntry, ...participants].map(x => ({ to: x.to, channel: x.channel, status: x.status, error: x.error || '' }));
        db.persist();
        db.logAudit({ actor: actorName(req), action: 'CALENDAR_EVENT_CANCELED', entityType: 'CALENDAR_EVENT', entityId: event.id, redactedDiff: { title: event.title, reason, removedFrom: outside.removed, notRemoved: outside.failed.map(f => f.app), notices: event.cancelNotices } });
        res.json({ event, notices: event.cancelNotices, removedFrom: outside.removed, notRemoved: outside.failed });
    } catch (err) { res.status(err.status || 500).json({ error: err.message }); }
});

// Deleting an appointment also deletes its outside copies (the Zoom, Meet or Webex meeting and the Google, Outlook or Zoho Calendar events).
// HushHawk's own copy is always removed; the answer lists any outside copy that could not be, so it can be removed by hand.
apiRouter.delete('/calendar/events/:id', async (req, res) => {
    const index = db.data.crm.calendar_events.findIndex(e => e.id === req.params.id);
    if (index < 0) return res.status(404).json({ error: 'Appointment not found' });
    const [removed] = db.data.crm.calendar_events.splice(index, 1);
    db.persist();
    const outside = await CalendarSync.removeOutside(removed).catch(e => ({ removed: [], failed: [{ app: 'Outside apps', error: e.message }] }));
    db.logAudit({ actor: actorName(req), action: 'CALENDAR_EVENT_DELETED', entityType: 'CALENDAR_EVENT', entityId: removed.id, redactedDiff: { title: removed.title, removedFrom: outside.removed, notRemoved: outside.failed.map(f => f.app) } });
    res.json({ success: true, removedFrom: outside.removed, notRemoved: outside.failed });
});

// ============================================================================
// Team Management, Role-Based Access Control (RBAC) & Audit Trails
// ============================================================================

async function getAuthenticatedSession(req) {
    const token = req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    const session = await RbacService.getSession(token);
    return session ? { token, user: session.user } : null;
}

async function requireTeamAdmin(req, res, next) {
    res.set('Cache-Control', 'no-store');
    try {
        const session = await getAuthenticatedSession(req);
        if (!session) return res.status(401).json({ error: 'Sign in again to continue.' });
        if (!session.user.isAdmin) return res.status(403).json({ error: 'Administrator access is required.' });
        req.teamActor = session.user;
        next();
    } catch (error) {
        next(error);
    }
}

apiRouter.use(['/roles', '/rbac', '/team', '/audit'], requireTeamAdmin);

// 1. Roles & Section Permissions
const handleGetRoles = async (req, res) => {
    try {
        const roles = await RbacService.getRoles();
        res.json({ total: roles.length, roles });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

const handleCreateRole = async (req, res) => {
    try {
        const { name, description, permissions } = req.body;
        const role = await RbacService.createRole({ name, description, permissions, actor: req.teamActor });
        res.status(201).json({ success: true, role });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
};

const handleUpdateRole = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, description, permissions } = req.body;
        const role = await RbacService.updateRole(id, { name, description, permissions, actor: req.teamActor });
        res.json({ success: true, role });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
};

const handleDeleteRole = async (req, res) => {
    try {
        const { id } = req.params;
        const actor = req.teamActor;
        const result = await RbacService.deleteRole(id, actor);
        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
};

apiRouter.get('/roles', handleGetRoles);
apiRouter.get('/rbac/roles', handleGetRoles);
apiRouter.post('/roles', handleCreateRole);
apiRouter.post('/rbac/roles', handleCreateRole);
apiRouter.put('/roles/:id', handleUpdateRole);
apiRouter.put('/rbac/roles/:id', handleUpdateRole);
apiRouter.delete('/roles/:id', handleDeleteRole);
apiRouter.delete('/rbac/roles/:id', handleDeleteRole);

apiRouter.get('/rbac/sections', (req, res) => {
    res.json({
        total: ALL_SECTIONS.length,
        sections: ALL_SECTIONS
    });
});

// 2. Team Members Management
apiRouter.get('/team', async (req, res) => {
    try {
        const members = await RbacService.getTeamMembers();
        res.json({ total: members.length, members });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/team', async (req, res) => {
    try {
        const { name, email, phone, role, password, permissions } = req.body;
        const newMember = await RbacService.createTeamMember({
            name,
            email,
            phone,
            role,
            password,
            permissions,
            actor: req.teamActor
        });
        res.status(201).json(newMember);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.patch('/team/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const updated = await RbacService.updateTeamMember(id, { ...req.body, actor: req.teamActor });
        res.json({ success: true, member: updated });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.put('/team/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const updated = await RbacService.updateTeamMember(id, { ...req.body, actor: req.teamActor });
        res.json({ success: true, member: updated });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// Password Change & Reset Endpoints
apiRouter.post('/team/:id/password', async (req, res) => {
    try {
        const { id } = req.params;
        const { password, autoGenerate } = req.body;
        const result = await RbacService.updatePassword(id, { password, autoGenerate, actor: req.teamActor });
        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

apiRouter.delete('/team/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const actor = req.teamActor;
        const result = await RbacService.deleteTeamMember(id, actor);
        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 3. Authentication Endpoint
apiRouter.post('/auth/login', loginRateLimit, async (req, res) => {
    try {
        const { email, password } = req.body;
        if (accountLocked(email)) return res.status(429).json({ ok: false, error: 'Too many failed sign-ins for this account. Try again in 15 minutes.' });
        let result;
        try {
            result = await RbacService.authenticate({ email, password });
        } catch (err) {
            recordLoginFailure(email);
            throw err;
        }
        clearLoginFailures(email);
        res.json({ ok: true, ...result });
    } catch (err) {
        res.status(401).json({ ok: false, error: err.message });
    }
});

// 4. Activity Logs & Audit Trail (Admin Only)
apiRouter.get('/audit/logs', async (req, res) => {
    try {
        const result = await RbacService.getActivityLogs(req.query);
        res.json({ ok: true, ...result });
    } catch (err) {
        res.status(500).json({ ok: false, error: err.message });
    }
});

apiRouter.post('/auth/logout', async (req, res, next) => {
    try {
        const session = await getAuthenticatedSession(req);
        if (session) await RbacService.signOut(session.token, session.user);
        res.sendStatus(204);
    } catch (error) {
        next(error);
    }
});

// ============================================================================
// Dashboard Live Metrics
// ============================================================================
apiRouter.get('/dashboard/metrics', async (req, res) => {
    try {
        const money = n => '$' + Math.round(Number(n) || 0).toLocaleString('en-US');
        const [{ rows: [lead] }, { rows: [contact] }, { rows: [buyers] }, { rows: [funnel] }, { rows: counties }] = await Promise.all([
            pool.query(`SELECT count(*) FILTER (WHERE lead_kind IN ('SELLER','NEEDS_REVIEW'))::int AS total, count(*)::int AS everyone,
                               count(*) FILTER (WHERE lead_kind = 'SELLER')::int AS sellers, count(*) FILTER (WHERE lead_kind = 'NEEDS_REVIEW')::int AS review,
                               count(*) FILTER (WHERE lead_kind = 'BUSINESS')::int AS business, count(*) FILTER (WHERE lead_kind = 'AUTOMATED')::int AS automated,
                               count(*) FILTER (WHERE lead_kind = 'INTERNAL')::int AS internal,
                               count(*) FILTER (WHERE lost_reason = 'Removed in Podio')::int AS removed_in_podio,
                               count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM crm.external_sync_map m WHERE m.internal_uuid = core.leads.lead_id AND m.external_system = 'PODIO'))::int AS only_here FROM core.leads`),
            pool.query(`SELECT count(DISTINCT lead_id) FILTER (WHERE direction = 'OUTBOUND')::int AS contacted FROM core.interactions WHERE lead_id IS NOT NULL`),
            pool.query('SELECT count(*)::int AS total FROM crm.cash_buyers'),
            pool.query(`SELECT count(*) FILTER (WHERE milestone_index = 2)::int AS appointments, count(*) FILTER (WHERE milestone_index = 3)::int AS offers,
                               count(*) FILTER (WHERE milestone_index BETWEEN 4 AND 7)::int AS contracts, count(*) FILTER (WHERE milestone_index BETWEEN 8 AND 10)::int AS dispo,
                               coalesce(sum(fee) FILTER (WHERE milestone_index >= 4), 0) AS revenue,
                               round(avg(buy_price) FILTER (WHERE buy_price > 0)) AS avg_mao, round(avg(arv) FILTER (WHERE arv > 0)) AS avg_arv
                        FROM crm.deal_funnel`),
            pool.query(`SELECT c.county_name AS name, count(p.property_id)::int AS count FROM ref.counties c
                        LEFT JOIN core.properties p ON p.county_id = c.county_id GROUP BY c.county_name ORDER BY count DESC, c.county_name`)
        ]);
        const contactRate = lead.total ? `${Math.round((contact.contacted / lead.total) * 100)}%` : '0%';
        res.json({
            metrics: [
                { iconKey: 'users', label: 'Total Seller Leads', value: String(lead.total), change: 'Live', href: '/seller-leads',
                  note: `of ${lead.everyone} contacts · ${lead.everyone - lead.total} not sellers`,
                  help: `${lead.sellers} confirmed sellers and ${lead.review} contacts to review are counted. Not counted: ${lead.business} business contacts, ${lead.automated} automated senders and ${lead.internal} internal or test records. The ${lead.everyone} contacts are everything synced from Podio, including contacts since deleted there (kept as Lost, never erased), plus ${lead.only_here} created only in HushHawk. Change a contact's type on the Seller Leads page.` },
                { iconKey: 'phone', label: 'Contact Rate', value: contactRate, change: 'Live', href: '/communications' },
                { iconKey: 'calendar', label: 'Appointments Set', value: String(funnel.appointments), change: 'Live', href: '/calendar' },
                { iconKey: 'file', label: 'Offers Pending', value: String(funnel.offers), change: 'Live', href: '/acquisitions' },
                { iconKey: 'handshake', label: 'Under Contract', value: String(funnel.contracts), change: 'Live', href: '/contracts' },
                { iconKey: 'badgeDollar', label: 'Assignment Revenue', value: money(funnel.revenue), change: 'Live', href: '/analytics' },
                { iconKey: 'calculator', label: 'Avg. MAO', value: funnel.avg_mao ? money(funnel.avg_mao) : '—', change: 'Live', href: '/deal-analyzer' },
                { iconKey: 'house', label: 'Avg. ARV', value: funnel.avg_arv ? money(funnel.avg_arv) : '—', change: 'Live', href: '/deal-analyzer' },
                { iconKey: 'users', label: 'Cash Buyer Matches', value: String(buyers.total), change: 'Live', href: '/cash-buyers' },
                { iconKey: 'dollar', label: 'Dispo Opportunities', value: String(funnel.dispo), change: 'Live', href: '/dispositions' }
            ],
            signals: [
                { code: 'LEADS', label: 'Lead flow', value: String(lead.total), change: 'Live' },
                { code: 'BUYERS', label: 'Cash buyers', value: String(buyers.total), change: 'Live' },
                { code: 'CONTRACT', label: 'Under contract', value: String(funnel.contracts), change: 'Live' },
                { code: 'YIELD', label: 'Assignment revenue', value: money(funnel.revenue), change: 'Live' },
                { code: 'DEALS', label: 'Dispo opportunities', value: String(funnel.dispo), change: 'Live' }
            ],
            countyIntelligence: counties.map(c => ({ name: c.name, count: String(c.count) }))
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// Dashboard overview for the client's Dec 2026 layout: one call, real data only.
// ============================================================================
const PILLAR_NAMES = { FC: 'Foreclosure', PFC: 'Pre-Foreclosure', TAX: 'Tax Delinquent', TCERT: 'Tax Certificate', TDEED: 'Tax Deed', CODE: 'Code Violation', PRB: 'Probate',
    INH: 'Inherited Property', VAC: 'Vacant', ML: 'Municipal Lien', EVI: 'Eviction', DIV: 'Divorce', ABS: 'Absentee Owner', OOS: 'Out-of-State Owner' };
const pillarName = c => PILLAR_NAMES[c] || c;

// A short fingerprint of the live data. Open pages ask for it every few seconds and reload only when it changes.
apiRouter.get('/live', async (req, res) => {
    try {
        const { rows: [r] } = await pool.query(
            `SELECT (SELECT count(*) || ':' || coalesce(max(sent_at)::text, '') FROM core.conversation_desk_messages) AS messages,
                    (SELECT coalesce(sum(unread_count), 0)::text FROM core.conversation_desk_threads) AS unread,
                    (SELECT count(*) || ':' || coalesce(max(updated_at)::text, '') FROM core.leads) AS leads,
                    (SELECT count(*) || ':' || coalesce(max(updated_at)::text, '') FROM crm.deal_funnel) AS deals,
                    (SELECT count(*) FROM core.properties) || ':' || (SELECT count(*) FROM crm.seller_contacts) || ':' || (SELECT count(*) FROM crm.cash_buyers) || ':' || (SELECT count(*) FROM core.tasks WHERE coalesce(is_completed, false) = false) AS records`);
        const { rows: [sync] } = await pool.query(`SELECT value FROM ops.kv_store WHERE key = 'sync:podio'`);
        res.set('Cache-Control', 'no-store');
        res.json({ stamp: crypto.createHash('md5').update(JSON.stringify(r)).digest('hex'), podio: { configured: configured('PODIO_CLIENT_ID', 'PODIO_APP_TOKEN'), lastSyncAt: sync?.value?.at || null, ok: sync ? sync.value.ok !== false : null } });
    } catch (err) {
        console.error('[Live]', err.message);
        res.status(500).json({ error: 'Live status is not available.' });
    }
});

// Generate Documents: when an AI key is set, the AI reads the request (typed or spoken) and says which document,
// which transaction to look up, and any buyer, seller, price or fee it names. It never writes contract terms; the
// team's own templates fill the document. Without a key, or if the AI does not answer, the page uses its own rules.
const DOC_KEYS = ['PSA', 'Option', 'Assignment', 'Wholesale', 'Owner Finance', 'Subject-To', 'Novation', 'Joint Venture', 'Lease Option', 'Addendum', 'Cancellation'];
apiRouter.post('/documents/understand', async (req, res) => {
    try {
        const text = String((req.body || {}).text || '').trim().slice(0, 300);
        if (text.length < 2) return res.status(400).json({ error: 'Say which document you need and the property or person.' });
        if (!aiModelConfigured()) return res.json({ engine: 'rules' });
        const system = `You read a request from a real-estate wholesaling team for a document. Reply with JSON only, no other text:
{"document": one of ${JSON.stringify(DOC_KEYS)} or null, "search": the street address, person's name, deal code, file number or parcel number to look the transaction up by (short, no document words) or null, "buyer": buyer or assignee name or null, "seller": seller name or null, "price": purchase price as a number or null, "fee": assignment fee as a number or null}
Use only what the request says. Never guess names, addresses or numbers.`;
        const out = await callGenerativeLLM(system, text, {}, { timeoutMs: 12000 });
        const m = out && /\{[\s\S]*\}/.exec(out);
        if (!m) return res.json({ engine: 'rules' });
        let j; try { j = JSON.parse(m[0]); } catch { return res.json({ engine: 'rules' }); }
        const str = v => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 120) : null);
        const num = v => { const n = Number(String(v ?? '').replace(/[$,\s]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };
        res.json({ engine: 'ai', model: aiModelName(), document: DOC_KEYS.includes(j.document) ? j.document : null,
            search: str(j.search), buyer: str(j.buyer), seller: str(j.seller), price: num(j.price), fee: num(j.fee) });
    } catch (err) {
        console.warn('[Generate Documents] AI read failed, using rules:', err.message);
        res.json({ engine: 'rules' });
    }
});

// Generate Documents (Dec 24 notes, item 6): find the transaction a request is about, by property, person, file number,
// parcel number or owner, and return what is needed to fill the document. Nothing is generated until the team reviews it.
apiRouter.get('/documents/find', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim().slice(0, 120);
        if (q.length < 2) return res.json({ matches: [] });
        const like = '%' + q.replace(/[%_\\]/g, m => '\\' + m) + '%', digits = q.replace(/\D/g, '');
        const [{ rows: deals }, { rows: props }] = await Promise.all([
            pool.query(`SELECT d.id, d.code, d.address, d.city, d.state, d.zip, d.seller, d.phone, d.email, d.buyer, d.buy_price, d.fee, d.title_agency, d.file_number, d.closing_date, d.inspection_date,
                               d.milestone_index, d.contract_type, p.parcel_raw
                        FROM crm.deal_funnel d LEFT JOIN core.properties p ON p.property_id = d.property_id
                        WHERE d.address ILIKE $1 OR d.code ILIKE $1 OR d.file_number ILIKE $1 OR d.seller ILIKE $1 OR d.buyer ILIKE $1 OR d.email ILIKE $1
                           OR p.parcel_raw ILIKE $1 OR ($2 <> '' AND length($2) >= 6 AND regexp_replace(coalesce(p.parcel_raw, ''), '\D', '', 'g') LIKE '%' || $2 || '%')
                        ORDER BY d.updated_at DESC NULLS LAST LIMIT 8`, [like, digits]),
            pool.query(`SELECT p.property_id, p.address_line1, p.city, p.state_code, p.postal_code, p.parcel_raw, p.metadata->>'owner_name' AS owner
                        FROM core.properties p
                        WHERE p.address_line1 ILIKE $1 OR p.parcel_raw ILIKE $1 OR p.metadata->>'owner_name' ILIKE $1
                           OR ($2 <> '' AND length($2) >= 6 AND regexp_replace(coalesce(p.parcel_raw, ''), '\D', '', 'g') LIKE '%' || $2 || '%')
                        LIMIT 6`, [like, digits])
        ]);
        const seen = new Set(deals.map(d => String(d.address || '').toLowerCase()));
        const matches = [
            ...deals.map(d => ({ kind: 'deal', id: d.id, label: d.address, sub: [d.code, stageGroupOf(d.milestone_index).name, d.seller && 'Seller ' + d.seller].filter(Boolean).join(' · '),
                deal: { id: d.id, code: d.code, address: d.address, city: d.city, state: d.state, zip: d.zip, seller: d.seller, buyer: d.buyer, buyPrice: Number(d.buy_price) || null, fee: Number(d.fee) || null,
                    titleAgency: d.title_agency, fileNumber: d.file_number, closingDate: d.closing_date, inspectionDate: d.inspection_date, parcel: d.parcel_raw, contractType: d.contract_type } })),
            ...props.filter(p => !seen.has(String(p.address_line1 || '').toLowerCase())).map(p => ({ kind: 'property', id: p.property_id, label: p.address_line1, sub: ['No deal yet', p.parcel_raw && 'Parcel ' + p.parcel_raw, p.owner && 'Owner ' + p.owner].filter(Boolean).join(' · '),
                deal: { address: p.address_line1, city: p.city, state: p.state_code, zip: p.postal_code, seller: p.owner || '', parcel: p.parcel_raw } }))
        ];
        res.json({ matches });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Title & Escrow workspace (Dec 24 notes, item 1): every deal in escrow or with title, its title company, contact,
// escrow deposit, estimated closing, settlement statement (HUD) and what is still outstanding before closing.
const ESCROW_PREFIX = 'escrow:';
const ESCROW_DEPOSIT = ['Not received', 'Received', 'Verified'];
const ESCROW_HUD = ['Not received', 'Preliminary received', 'Approved'];
apiRouter.get('/title-escrow', async (req, res) => {
    try {
        const [{ rows: deals }, { rows: extra }, { rows: titleContacts }] = await Promise.all([
            pool.query(`SELECT id, code, address, city, state, zip, milestone_index, seller, phone, email, buyer, buy_price, fee, title_agency, file_number, closing_date, assigned_to, inspection_date, history, created_at
                        FROM crm.deal_funnel WHERE milestone_index >= 4 AND milestone_index < 11 ORDER BY closing_date NULLS LAST, created_at DESC`),
            pool.query('SELECT key, value FROM ops.kv_store WHERE key LIKE $1', [ESCROW_PREFIX + '%']),
            pool.query(`SELECT seller_name, company, phone, email FROM crm.seller_contacts WHERE company IS NOT NULL AND (contact_type ILIKE '%title%' OR company ILIKE '%title%')`).catch(() => ({ rows: [] }))
        ]);
        const ext = new Map(extra.map(r => [r.key.slice(ESCROW_PREFIX.length), r.value || {}]));
        const rows = deals.map(d => {
            const deal = { milestoneIndex: d.milestone_index, buyer: d.buyer, titleAgency: d.title_agency, closingDate: d.closing_date };
            const stage = reachedStage(deal, d.history), steps = closingSteps({ ...deal, milestoneIndex: stage }, d.history).milestones, e = ext.get(d.id) || {};
            const tc = d.title_agency ? titleContacts.find(c => String(c.company).toLowerCase() === String(d.title_agency).toLowerCase()) : null;
            const emd = steps.find(s => s.key === 'emd');
            const outstanding = [...steps.filter(s => !s.completed).map(s => ({ text: s.name, source: 'step', detail: s.detail || '' })),
                ...(Array.isArray(e.requirements) ? e.requirements.filter(r => !r.done).map(r => ({ text: r.text, source: 'custom' })) : [])];
            return {
                id: d.id, code: d.code, address: d.address, city: [d.city, [d.state, d.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '),
                stage: stageGroupOf(stage).name, inEscrow: stage >= 6 && stage < 8,
                titleCompany: d.title_agency || '', fileNumber: d.file_number || '',
                agent: d.assigned_to || '',
                contact: { name: e.contactName || tc?.seller_name || '', phone: e.contactPhone || tc?.phone || '', email: e.contactEmail || tc?.email || '' },
                seller: d.seller || '', buyer: d.buyer || '', price: Number(d.buy_price) || null, fee: Number(d.fee) || null,
                deposit: { amount: Number(e.depositAmount) || null, status: e.depositStatus || (emd?.completed ? 'Received' : 'Not received') },
                closingDate: d.closing_date, hud: { status: e.hudStatus || 'Not received', link: e.hudLink || '' },
                requirements: Array.isArray(e.requirements) ? e.requirements : [], outstanding, notes: e.notes || '', updatedBy: e.updatedBy || '', updatedAt: e.updatedAt || null
            };
        });
        res.json({ rows, depositStatuses: ESCROW_DEPOSIT, hudStatuses: ESCROW_HUD });
    } catch (err) { res.status(500).json({ error: err.message }); }
});
apiRouter.put('/title-escrow/:id', async (req, res) => {
    try {
        const session = await getAuthenticatedSession(req);
        if (!session) return res.status(401).json({ error: 'Sign in again to save.' });
        const { rows: [deal] } = await pool.query('SELECT id FROM crm.deal_funnel WHERE id = $1', [req.params.id]);
        if (!deal) return res.status(404).json({ error: 'Deal not found.' });
        const b = req.body || {}, t = (v, n = 200) => String(v ?? '').trim().slice(0, n);
        if (b.depositStatus && !ESCROW_DEPOSIT.includes(b.depositStatus)) return res.status(400).json({ error: 'Pick a deposit status from the list.' });
        if (b.hudStatus && !ESCROW_HUD.includes(b.hudStatus)) return res.status(400).json({ error: 'Pick a settlement statement status from the list.' });
        if (b.hudLink && !/^https?:\/\//i.test(String(b.hudLink))) return res.status(400).json({ error: 'The settlement statement link must start with http.' });
        const { rows: [old] } = await pool.query('SELECT value FROM ops.kv_store WHERE key = $1', [ESCROW_PREFIX + deal.id]);
        const v = { ...(old?.value || {}) };
        for (const k of ['contactName', 'contactPhone', 'contactEmail', 'depositStatus', 'hudStatus', 'hudLink']) if (k in b) v[k] = t(b[k], k === 'hudLink' ? 1000 : 200);
        if ('notes' in b) v.notes = t(b.notes, 4000);
        if ('depositAmount' in b) { const n = Number(String(b.depositAmount).replace(/[$,\s]/g, '')); v.depositAmount = b.depositAmount === '' || b.depositAmount == null ? null : Number.isFinite(n) && n >= 0 ? n : v.depositAmount; }
        if ('requirements' in b) v.requirements = (Array.isArray(b.requirements) ? b.requirements : []).slice(0, 40).map(r => ({ text: t(r?.text, 200), done: Boolean(r?.done), by: r?.done ? t(r.by || session.user.name, 80) : '' })).filter(r => r.text);
        v.updatedBy = session.user.name; v.updatedAt = new Date().toISOString();
        await pool.query(`INSERT INTO ops.kv_store (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [ESCROW_PREFIX + deal.id, JSON.stringify(v)]);
        await audit(pool, { actor: session.user.name, action: 'ESCROW_UPDATED', entityType: 'DEAL', entityId: crypto.randomUUID(), diff: { dealId: deal.id, fields: Object.keys(b) } }).catch(() => {});
        res.json({ ok: true, escrow: v });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Work These First: a lead marked Complete leaves the active list; who signed it off, and when, is kept for 90 days.
const WORK_DONE_KEY = 'dashboard-work-done';
async function workDoneList() {
    const { rows: [r] } = await pool.query('SELECT value FROM ops.kv_store WHERE key = $1', [WORK_DONE_KEY]).catch(() => ({ rows: [] }));
    const cutoff = Date.now() - 90 * 86400000;
    return (Array.isArray(r?.value) ? r.value : []).filter(x => x && x.id && new Date(x.at).getTime() >= cutoff);
}
async function saveWorkDone(list) {
    await pool.query(`INSERT INTO ops.kv_store (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [WORK_DONE_KEY, JSON.stringify(list.slice(-2000))]);
}
apiRouter.get('/dashboard/work/history', async (req, res) => {
    try { const days = Math.min(90, Math.max(1, Number(req.query.days) || 30)), from = Date.now() - days * 86400000; res.json({ days, items: (await workDoneList()).filter(x => new Date(x.at).getTime() >= from).reverse() }); }
    catch (err) { res.status(500).json({ error: err.message }); }
});
apiRouter.post('/dashboard/work/:id/complete', async (req, res) => {
    try {
        const session = await getAuthenticatedSession(req);
        if (!session) return res.status(401).json({ error: 'Sign in again to complete this item.' });
        const id = String(req.params.id).slice(0, 120), b = req.body || {};
        const list = (await workDoneList()).filter(x => x.id !== id);
        const item = { id, lead: String(b.lead || '').slice(0, 200), owner: String(b.owner || '').slice(0, 200), action: String(b.action || '').slice(0, 60), by: session.user.name, at: new Date().toISOString() };
        list.push(item); await saveWorkDone(list);
        await audit(pool, { actor: session.user.name, action: 'WORK_ITEM_COMPLETED', entityType: 'LEAD', entityId: crypto.randomUUID(), diff: { leadId: id, lead: item.lead } }).catch(() => {});
        res.status(201).json(item);
    } catch (err) { res.status(500).json({ error: err.message }); }
});
apiRouter.delete('/dashboard/work/:id/complete', async (req, res) => {
    try {
        const session = await getAuthenticatedSession(req);
        if (!session) return res.status(401).json({ error: 'Sign in again.' });
        const list = await workDoneList(), id = String(req.params.id);
        if (!list.some(x => x.id === id)) return res.status(404).json({ error: 'Not in the completed list.' });
        await saveWorkDone(list.filter(x => x.id !== id));
        await audit(pool, { actor: session.user.name, action: 'WORK_ITEM_REOPENED', entityType: 'LEAD', entityId: crypto.randomUUID(), diff: { leadId: id } }).catch(() => {});
        res.json({ ok: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Messages & Calls on the dashboard (Dec 24 notes, item 8, Option A): per mailbox, how many are unread and how many need a reply.
// Same rules as the Communications filters, so each number matches the list it opens.
const MISSED_CALL = /missed|no answer|voicemail/i;
const channelOf = p => (['email', 'gmail'].includes(p) ? 'email' : ['smrtphone', 'calls'].includes(p) ? 'calls' : ['facebook', 'instagram', 'messenger', 'whatsapp', 'meta'].includes(p) ? 'social' : 'text');
async function commCounts(db = pool) {
    const [{ rows: threads }, { rows: msgs }, { rows: stateRows }, { rows: [names] }] = await Promise.all([
        db.query('SELECT id, platform_id, mailbox, contact_email, contact_phone, unread_count FROM core.conversation_desk_threads'),
        db.query('SELECT thread_id, sender_type, sent_at, left(content, 300) AS content FROM core.conversation_desk_messages ORDER BY sent_at ASC'),
        db.query('SELECT key, value FROM ops.kv_store WHERE key LIKE $1', [COMM_STATE_PREFIX + '%']),
        db.query("SELECT value FROM ops.kv_store WHERE key = 'comm-mailboxes'")
    ]);
    const states = new Map(stateRows.map(r => [r.key.slice(COMM_STATE_PREFIX.length), r.value || {}]));
    const per = new Map();
    for (const m of msgs) {
        const incoming = m.sender_type === 'lead';
        if (!incoming && (isInternalAlert(m.content) || /^Not sent –/.test(readable(m.content)))) continue;
        const x = per.get(m.thread_id) || { lastIn: 0, lastOut: 0, last: '' };
        const at = new Date(m.sent_at).getTime() || 0;
        if (incoming) x.lastIn = Math.max(x.lastIn, at); else x.lastOut = Math.max(x.lastOut, at);
        x.last = readable(m.content); per.set(m.thread_id, x);
    }
    // Counted per person, as Communications shows one row per person: two conversations with the same email or phone count once.
    const person = t => (t.contact_email ? 'e:' + String(t.contact_email).toLowerCase().trim() : '') || (String(t.contact_phone || '').replace(/\D/g, '').slice(-10) ? 'p:' + String(t.contact_phone).replace(/\D/g, '').slice(-10) : 't:' + t.id);
    const bucket = () => ({ unread: new Set(), needsReply: new Set(), total: new Set() });
    const out = { email: new Map(), text: bucket(), calls: { missed: 0, total: 0 }, social: bucket() };
    const mailNames = names?.value || {};
    for (const t of threads) {
        const st = states.get(t.id) || {}, m = per.get(t.id);
        if (!m) continue;
        const junk = st.spam === 'spam' || (isAutomatedSender(t.contact_email) && st.spam !== 'relevant');
        if (junk) continue;
        const unread = (t.unread_count || 0) > 0;
        const needsReply = Boolean(m.lastIn) && m.lastOut < m.lastIn && Math.max(st.reviewed || 0, st.done || 0) < m.lastIn;
        const ch = channelOf(t.platform_id);
        if (ch === 'email') {
            const addr = t.mailbox || '';
            const row = out.email.get(addr) || { addr, name: mailNames[addr] || (addr || 'Main inbox'), ...bucket() };
            row.total.add(person(t)); if (unread) row.unread.add(person(t)); if (needsReply) row.needsReply.add(person(t)); out.email.set(addr, row);
        } else if (ch === 'calls') { out.calls.total++; if (MISSED_CALL.test(m.last)) out.calls.missed++; }
        else { const b = out[ch]; b.total.add(person(t)); if (unread) b.unread.add(person(t)); if (needsReply) b.needsReply.add(person(t)); }
    }
    const sizes = b => ({ unread: b.unread.size, needsReply: b.needsReply.size, total: b.total.size });
    out.text = sizes(out.text); out.social = sizes(out.social);
    const mailboxes = [...out.email.values()].map(r => ({ addr: r.addr, name: r.name, ...sizes(r) })).sort((a, b) => b.unread - a.unread || a.name.localeCompare(b.name));
    return { mailboxes, emailUnread: mailboxes.reduce((n, r) => n + r.unread, 0), emailNeedsReply: mailboxes.reduce((n, r) => n + r.needsReply, 0), text: out.text, calls: out.calls, social: out.social };
}

apiRouter.get('/dashboard/overview', async (req, res) => {
    try {
        const [props, deals, leads, followUps, threads, events, radar, recent, pillarCounts] = await Promise.all([
            pool.query(`SELECT count(*)::int AS total, coalesce(sum(assessed_value), 0) AS value, count(*) FILTER (WHERE bal IS NOT NULL AND assessed_value > 0)::int AS with_loan,
                               coalesce(sum(assessed_value - bal) FILTER (WHERE bal IS NOT NULL AND assessed_value > 0), 0) AS equity
                        FROM (SELECT assessed_value, CASE WHEN metadata->>'loan_balance' ~ '^[0-9]+([.][0-9]+)?$' THEN (metadata->>'loan_balance')::numeric END AS bal FROM core.properties) p`),
            pool.query(`SELECT id, code, address, city, state, milestone_index, closing_date, created_at, coalesce(days_in_stage, 0) AS days_in_stage, buyer, title_agency, inspection_date, history
                        FROM crm.deal_funnel ORDER BY milestone_index DESC, created_at DESC`),
            pool.query(`SELECT l.lead_id, l.status, l.created_at, l.first_source_code, coalesce(s.source_name, l.first_source_code, 'Unknown') AS source,
                               pe.full_name, pe.primary_phone, pe.primary_email, p.address_line1, p.city,
                               coalesce((SELECT array_agg(DISTINCT e.pillar_code) FROM core.pillar_events e WHERE e.property_id = l.property_id AND e.verification_status <> 'REJECTED'), '{}') AS pillars
                        FROM core.leads l LEFT JOIN core.people pe ON pe.person_id = l.person_id
                        LEFT JOIN core.properties p ON p.property_id = l.property_id
                        LEFT JOIN ref.lead_sources s ON s.source_code = l.first_source_code
                        WHERE l.lead_kind IN ('SELLER', 'NEEDS_REVIEW') ORDER BY l.created_at DESC LIMIT 300`),
            pool.query(`SELECT count(*)::int AS n FROM core.tasks WHERE coalesce(is_completed, false) = false`).catch(() => ({ rows: [{ n: 0 }] })),
            pool.query(`SELECT platform_id, count(*)::int AS threads, coalesce(sum(unread_count), 0)::int AS unread FROM core.conversation_desk_threads GROUP BY platform_id`),
            pool.query(`SELECT e.pillar_code, e.property_id, coalesce(e.event_date::timestamptz, e.created_at) AS at, p.address_line1, p.city
                        FROM core.pillar_events e JOIN core.properties p USING (property_id)
                        WHERE e.verification_status <> 'REJECTED' ORDER BY coalesce(e.event_date::timestamptz, e.created_at) DESC LIMIT 200`),
            pool.query(`SELECT p.property_id, p.address_line1, p.city, c.county_name, array_agg(DISTINCT e.pillar_code) AS pillars, max(coalesce(e.event_date::timestamptz, e.created_at)) AS latest
                        FROM core.pillar_events e JOIN core.properties p USING (property_id) LEFT JOIN ref.counties c ON c.county_id = p.county_id
                        WHERE e.verification_status IN ('CONFIRMED', 'POSSIBLE') GROUP BY p.property_id, p.address_line1, p.city, c.county_name
                        ORDER BY count(DISTINCT e.pillar_code) DESC, max(coalesce(e.event_date::timestamptz, e.created_at)) DESC LIMIT 50`),
            pool.query(`SELECT m.id, m.thread_id, m.sender_type, m.sent_at, left(m.content, 400) AS content, t.contact_name, t.contact_email, t.contact_phone, t.platform_id, t.unread_count,
                               coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(m.attachments) = 'array' THEN m.attachments END), 0)::int AS files
                        FROM core.conversation_desk_messages m JOIN core.conversation_desk_threads t ON t.id = m.thread_id ORDER BY m.sent_at DESC NULLS LAST LIMIT 80`),
            // Every recorded signal, counted in full (the feed above only carries the newest 200).
            pool.query(`SELECT pillar_code, count(*)::int AS n FROM core.pillar_events WHERE verification_status <> 'REJECTED' GROUP BY pillar_code`)
        ]);
        const queue = await commCounts().catch(err => { console.error('[Dashboard messages]', err.message); return null; });
        // Reply, Send Text and Return Call open that person's own conversation (Dec 24 notes, item 5), never a general inbox.
        const { rows: convs } = await pool.query('SELECT id, platform_id, contact_email, contact_phone, mailbox FROM core.conversation_desk_threads ORDER BY last_message_at DESC NULLS LAST');
        const last10 = v => String(v || '').replace(/\D/g, '').slice(-10);
        const convFor = (email, phone, want) => {
            const e = String(email || '').toLowerCase(), ph = last10(phone);
            const isMail = c => ['email', 'gmail'].includes(c.platform_id);
            const byMail = e ? convs.find(c => isMail(c) && String(c.contact_email || '').toLowerCase() === e) : null;
            const byPhone = ph.length === 10 ? convs.find(c => !isMail(c) && last10(c.contact_phone) === ph) : null;
            const c = want === 'email' ? (byMail || byPhone) : (byPhone || byMail);
            return c ? { threadId: c.id, channel: isMail(c) ? 'email' : 'text', to: isMail(c) ? c.contact_email : c.contact_phone, mailbox: c.mailbox || '' } : null;
        };
        const now = Date.now();
        // Steps ticked in Contracts count here too, so this page and Contracts always agree.
        const D = deals.rows.map(d => {
            const deal = { milestoneIndex: d.milestone_index, buyer: d.buyer, titleAgency: d.title_agency, closingDate: d.closing_date };
            return { ...d, milestone_index: reachedStage(deal, d.history), done: Object.fromEntries(closingSteps(deal, d.history).milestones.map(s => [s.key, s.completed])) };
        });
        const in30 = d => d.closing_date && new Date(d.closing_date).getTime() - now <= 30 * 86400000 && new Date(d.closing_date).getTime() >= now - 86400000;
        const open = D.filter(d => d.milestone_index < 11);
        const contractStage = D.filter(d => d.milestone_index >= 4 && d.milestone_index < 6);
        const escrow = D.filter(d => d.milestone_index >= 6 && d.milestone_index < 8);
        const title = D.filter(d => d.milestone_index >= 8 && d.milestone_index < 11);
        const closingSoon = open.filter(in30);
        const stalled = open.filter(d => d.milestone_index >= 4 && Number(d.days_in_stage) >= 14);
        // Same stage names as Acquisitions, Contracts and Dispositions (closingSteps.js).
        const stageOf = m => stageGroupOf(m).name;
        const steps = d => [{ name: 'Contract', done: d.milestone_index >= 4 }, { name: 'Earnest', done: d.done.emd }, { name: 'Inspection', done: d.milestone_index >= 7 || Boolean(d.inspection_date && new Date(d.inspection_date).getTime() < now) }, { name: 'Title', done: d.done.title_search }, { name: 'Closing', done: d.milestone_index >= 11 }];

        // Work these first: newest sellers, most signals first. Priority is a plain rule, shown so the team can trust it.
        // Direct mail is checked before email, so a mailed lead gets an offer and not a reply.
        const nextAction = src => /direct.?mail|postcard|letter/i.test(src) ? 'Send Offer' : /e-?mail/i.test(src) ? 'Reply' : /sms|text/i.test(src) ? 'Send Text' : /call|phone|voice/i.test(src) ? 'Return Call' : 'Contact Now';
        const work = leads.rows.map(l => {
            const ageH = (now - new Date(l.created_at).getTime()) / 3600000;
            const pillars = l.pillars || [];
            const priority = pillars.length >= 2 || ageH <= 48 ? 'Urgent' : String(l.status).toUpperCase() === 'NEW' ? 'High' : 'Medium';
            return { id: l.lead_id, priority, source: l.source, lead: l.address_line1 || l.primary_email || l.primary_phone || '—', city: l.city || '',
                owner: l.full_name || '—', signals: pillars.map(pillarName), status: l.status, nextAction: nextAction(l.source), createdAt: l.created_at,
                email: l.primary_email || '', phone: l.primary_phone || '', conversation: convFor(l.primary_email, l.primary_phone, /reply|offer/i.test(nextAction(l.source)) ? 'email' : 'text') };
        });
        const rank = { Urgent: 0, High: 1, Medium: 2 };
        const doneIds = new Set((await workDoneList()).map(x => x.id));
        for (let i = work.length - 1; i >= 0; i--) if (doneIds.has(work[i].id)) work.splice(i, 1);
        work.sort((a, b) => rank[a.priority] - rank[b.priority] || new Date(b.createdAt) - new Date(a.createdAt));

        const byPillar = {}; pillarCounts.rows.forEach(e => { byPillar[e.pillar_code] = e.n; });
        const platform = id => threads.rows.find(r => r.platform_id === id) || { threads: 0, unread: 0 };
        res.json({
            kpis: {
                totalProperties: props.rows[0].total, activeDeals: open.filter(d => d.milestone_index >= 1).length, underContract: contractStage.length,
                inEscrow: escrow.length, inTitle: title.length, closing30: closingSoon.length, totalValue: Number(props.rows[0].value) || 0,
                // Which stage the closings are in, so the number can be matched to the boxes beside it.
                closing30By: Object.entries(closingSoon.reduce((a, d) => { const n = stageOf(d.milestone_index); a[n] = (a[n] || 0) + 1; return a; }, {})).map(([name, count]) => ({ name, count })),
                // County value minus the loan balance, only for properties whose loan balance has been entered.
                totalEquity: props.rows[0].with_loan ? Number(props.rows[0].equity) : null, equityKnown: props.rows[0].with_loan
            },
            work: {
                counts: { actNow: work.filter(w => w.priority !== 'Medium').length, newLeads: work.filter(w => String(w.status).toUpperCase() === 'NEW').length,
                    followUps: followUps.rows[0].n, offerReady: work.filter(w => /OFFER/i.test(w.status)).length },
                rows: work.slice(0, 40)
            },
            deals: {
                // Total Under Contract: every current property under contract, whatever its stage (Dec 24 notes, item 2).
                counts: { inEscrow: escrow.length, inTitle: title.length, underContract: contractStage.length, totalUnderContract: contractStage.length + escrow.length + title.length, closingSoon: closingSoon.length, stalled: stalled.length },
                rows: open.filter(d => d.milestone_index >= 4).slice(0, 60).map(d => ({ id: d.id, address: d.address, city: `${d.city || ''}${d.state ? ', ' + d.state : ''}`,
                    status: stageOf(d.milestone_index), steps: steps(d), targetClose: d.closing_date }))
            },
            messages: {
                email: platform('email'), text: platform('podio'), calls: platform('smrtphone'), queue,
                recent: recent.rows.filter(m => !isInternalAlert(m.content)).slice(0, 12).map(m => ({
                    id: m.id, threadId: m.thread_id, contact: m.contact_name || m.contact_email || m.contact_phone || 'Unknown contact', incoming: m.sender_type === 'lead',
                    kind: m.platform_id === 'email' ? 'Email' : m.platform_id === 'smrtphone' ? 'Call' : 'Text', unread: m.unread_count > 0, files: m.files, at: m.sent_at,
                    text: readable(m.content).replace(/^Subject:\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 160)
                })),
                total: threads.rows.reduce((s, r) => s + r.threads, 0), unread: threads.rows.reduce((s, r) => s + r.unread, 0)
            },
            liveData: {
                total: pillarCounts.rows.reduce((s, e) => s + e.n, 0), byPillar: Object.entries(byPillar).map(([code, n]) => ({ code, name: pillarName(code), count: n })).sort((a, b) => b.count - a.count),
                feed: events.rows.slice(0, 20).map(e => ({ id: e.property_id, code: e.pillar_code, label: pillarName(e.pillar_code), address: e.address_line1 || '—', city: e.city || '', at: e.at }))
            },
            radar: {
                // High priority: more than one signal, or a time-sensitive one (foreclosure, tax deed or tax sale, probate).
                highPriority: radar.rows.filter(r => r.pillars.length >= 2 || r.pillars.some(c => ['FC', 'PFC', 'TDEED', 'TCERT', 'TAX', 'PRB'].includes(c))).length, multipleSignals: radar.rows.filter(r => r.pillars.length >= 2).length,
                newMatches: radar.rows.filter(r => r.latest && now - new Date(r.latest).getTime() <= 30 * 86400000).length, total: radar.rows.length,
                // Signal score: 60 + 12 for each distinct recorded signal, capped at 99. It only reflects recorded signals.
                rows: radar.rows.slice(0, 12).map(r => ({ id: r.property_id, address: r.address_line1 || '—', city: r.city || '', county: r.county_name || '', signals: r.pillars.map(pillarName), score: Math.min(99, 60 + 12 * r.pillars.length) }))
            }
        });
    } catch (err) {
        console.error('[Dashboard overview]', err.message);
        res.status(500).json({ error: 'The dashboard could not be loaded.' });
    }
});

// ============================================================================
// System Settings API
// ============================================================================
const SETTINGS_SECTIONS = ['general', 'underwriting'];
const configured = (...names) => names.every(n => Boolean(process.env[n]));

// ============================================================================
// Outside-account connectors (e-signature, OCR, calendar sync, Zoom, AI summaries).
// Each answers 503 with the missing server settings until its credentials are set.
// ============================================================================
const sendHttpError = (res, err) => res.status(err?.status || 500).json({ ok: false, error: err?.message || 'Request failed.' });

apiRouter.get('/integration-capabilities', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(integrationCapabilities());
});

apiRouter.post('/esign/send', async (req, res) => {
    try {
        const { contractId, title, subject, message, signers, files } = req.body || {};
        const contract = contractId ? (await pool.query('SELECT id, address, city FROM crm.deal_funnel WHERE id = $1', [contractId])).rows[0] : null;
        if (contractId && !contract) return res.status(404).json({ ok: false, error: 'Contract not found.' });
        const result = await ESign.send({ title: title || (contract && `Contract – ${contract.address}`), subject, message, signers, files });
        if (contract) await saveContractSignature(contract.id, { ...result, sentBy: actorName(req) });
        db.logAudit({ actor: actorName(req), action: 'ESIGN_SENT', entityType: 'CONTRACT', entityId: contractId || result.requestId, redactedDiff: { requestId: result.requestId, signers: (result.signers || []).length } });
        res.status(201).json({ ok: true, signature: result });
    } catch (err) { sendHttpError(res, err); }
});

apiRouter.get('/esign/:requestId/status', async (req, res) => {
    try {
        const { rows: [contract] } = await pool.query("SELECT id, code, address, property_id, to_jsonb(d) -> 'signature' AS signature FROM crm.deal_funnel d WHERE to_jsonb(d) -> 'signature' ->> 'requestId' = $1", [req.params.requestId]);
        const known = (contract && contract.signature) || {};
        // Ask the service the request was sent with (SignNow or Dropbox Sign), not whichever is switched on now.
        const result = await ESign.status(req.params.requestId, { provider: known.provider, signers: known.signers, sentAt: known.sentAt });
        let saved = { ...known, ...result };
        if (contract && result && result.complete && !saved.signedFileId) {
            try {
                const pdf = await ESign.files(req.params.requestId, known.provider || result.provider);
                const fileId = await saveSignedCopy({ deal: contract, pdf, actor: actorName(req) });
                saved = { ...saved, signedFileId: fileId, signedSavedAt: new Date().toISOString() };
            } catch (e) { saved = { ...saved, signedFileError: e.message }; }
        }
        if (contract) await saveContractSignature(contract.id, saved);
        res.json({ ok: true, signature: saved });
    } catch (err) { sendHttpError(res, err); }
});

// The signed PDF goes into the Document Center (Contracts folder), linked to the deal's property, and is noted in the deal history.
async function saveSignedCopy({ deal, pdf, actor }) {
    const safeAddr = String(deal.address || 'contract').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'contract';
    const filename = `Signed-${safeAddr}-${deal.code || deal.id}.pdf`;
    const objectKey = StorageService.buildObjectKey({ entityType: 'vault', entityId: 'admin', category: 'contracts', filename });
    let stored = 'S3', dataUrl = null;
    try { await StorageService.uploadBuffer({ objectKey, buffer: pdf, contentType: 'application/pdf', metadata: { category: 'Contracts', uploadedBy: actor, originalFilename: filename } }); }
    catch (e) { stored = 'DATABASE'; dataUrl = 'data:application/pdf;base64,' + pdf.toString('base64'); }
    const { rows: [file] } = await pool.query(
        `INSERT INTO core.vault_files (filename, original_filename, file_size_bytes, mime_type, category, tag, description, object_key, storage_provider, data_url, linked_property_id, uploaded_by)
         VALUES ($1, $1, $2, 'application/pdf', 'Contracts', 'Signed', $3, $4, $5, $6, $7, $8) RETURNING id`,
        [filename, pdf.length, `Signed contract for ${deal.address} (deal ${deal.code || deal.id})`, objectKey, stored, dataUrl, deal.property_id || null, actor]);
    await pool.query(`UPDATE crm.deal_funnel SET history = COALESCE(history, '[]'::jsonb) || $2::jsonb, updated_at = now() WHERE id = $1`,
        [deal.id, JSON.stringify([{ action: 'SIGNED_COPY_SAVED', fileId: file.id, filename, actor, timestamp: new Date().toISOString() }])]);
    return file.id;
}

apiRouter.post('/ocr/scan', async (req, res) => {
    try {
        const { base64, contentType, name } = req.body || {};
        const result = await Ocr.scan({ base64, contentType });
        db.logAudit({ actor: actorName(req), action: 'OCR_SCANNED', entityType: 'DOCUMENT', entityId: crypto.randomUUID(), redactedDiff: { name: name || null, lines: result.lineCount } });
        res.json({ ok: true, name: name || null, ...result });
    } catch (err) { sendHttpError(res, err); }
});

async function requireAdminSession(req) {
    const session = await getAuthenticatedSession(req);
    if (!session) throw new HttpError(401, 'Sign in again to continue.');
    if (!session.user.isAdmin) throw new HttpError(403, 'Only an administrator can connect or disconnect the company calendar.');
    return session.user;
}

// The team's standing Teams link (free plan). Everyone signed in can read it; only an administrator changes it.
apiRouter.get('/meetings/teams-link', async (req, res) => {
    try { const v = await TeamsLink.get(); res.json({ url: v?.url || '', setBy: v?.setBy || null, at: v?.at || null, plan: 'free' }); } catch (err) { sendHttpError(res, err); }
});
// Whether meeting messages go to the team Slack channel (the webhook itself never leaves the server).
apiRouter.get('/meetings/slack', (req, res) => res.json({ connected: Slack.configured(), channel: '#meetings', reminderMinutes: SLACK_REMINDER_MINUTES }));
apiRouter.put('/meetings/teams-link', async (req, res) => {
    try {
        const user = await requireAdminSession(req);
        const v = await TeamsLink.set(req.body?.url, user.name);
        db.logAudit({ actor: user.name, action: 'TEAMS_LINK_SET', entityType: 'SETTING', entityId: 'meetings:teams-link', redactedDiff: { set: Boolean(v) } });
        res.json({ url: v?.url || '', setBy: v?.setBy || null, at: v?.at || null, plan: 'free' });
    } catch (err) { sendHttpError(res, err); }
});

/** Connections that are broken now (Google, Outlook, Zoho, Webex, Zoom), with a plain reason and what fixes it. Shown as a pop-up. */
apiRouter.get('/connections/problems', async (req, res) => {
    try { res.set('Cache-Control', 'no-store'); res.json({ ok: true, problems: await ConnectionHealth.problems() }); } catch (err) { sendHttpError(res, err); }
});

/** Checks every connection now instead of waiting for the daily check (administrator). */
apiRouter.post('/connections/check', async (req, res) => {
    try { await requireAdminSession(req); const results = await ConnectionHealth.checkAll(); res.json({ ok: true, results, problems: await ConnectionHealth.problems() }); } catch (err) { sendHttpError(res, err); }
});

apiRouter.get('/calendar-sync/status', async (req, res) => {
    try { res.set('Cache-Control', 'no-store'); res.json({ ok: true, providers: await CalendarSync.status() }); } catch (err) { sendHttpError(res, err); }
});

apiRouter.get('/calendar-sync/:provider/connect-url', async (req, res) => {
    try {
        const user = await requireAdminSession(req);
        res.json({ ok: true, url: await CalendarSync.startUrl(req.params.provider, user.name || user.email || actorName(req)) });
    } catch (err) { sendHttpError(res, err); }
});

apiRouter.get('/calendar-sync/:provider/callback', async (req, res) => {
    try {
        if (req.query.error) throw new HttpError(400, String(req.query.error_description || req.query.error).slice(0, 200));
        // Zoho adds the account's region (accounts-server); it is checked before anything is sent there.
        const out = await CalendarSync.finish(req.params.provider, { code: String(req.query.code || ''), state: String(req.query.state || ''), accountsServer: req.query['accounts-server'] ? String(req.query['accounts-server']) : '' });
        db.logAudit({ actor: out.actor || 'Calendar sign-in', action: 'CALENDAR_CONNECTED', entityType: 'INTEGRATION', entityId: req.params.provider, redactedDiff: { provider: req.params.provider } });
        res.redirect(302, out.provider === 'webex' ? '/video-meetings?synced=webex' : `/calendar?synced=${encodeURIComponent(out.provider)}`);
    } catch (err) {
        res.redirect(302, `${req.params.provider === 'webex' ? '/video-meetings' : '/calendar'}?sync_error=${encodeURIComponent(err.message)}`);
    }
});

apiRouter.post('/calendar-sync/:provider/disconnect', async (req, res) => {
    try {
        await requireAdminSession(req);
        const out = await CalendarSync.disconnect(req.params.provider);
        db.logAudit({ actor: actorName(req), action: 'CALENDAR_DISCONNECTED', entityType: 'INTEGRATION', entityId: req.params.provider, redactedDiff: {} });
        res.json({ ok: true, ...out });
    } catch (err) { sendHttpError(res, err); }
});

// Calendar links (iCal / .ics): Facebook events, Google, Outlook, Apple and Calendly calendars, read only.
apiRouter.get('/calendar-links', async (req, res) => {
    try { res.set('Cache-Control', 'no-store'); res.json({ ok: true, links: await CalendarLinks.list() }); } catch (err) { sendHttpError(res, err); }
});
apiRouter.post('/calendar-links', async (req, res) => {
    try {
        const user = await requireAdminSession(req);
        const link = await CalendarLinks.add({ name: req.body?.name, url: req.body?.url }, user.name || user.email || actorName(req));
        db.logAudit({ actor: user.name || actorName(req), action: 'CALENDAR_LINK_ADDED', entityType: 'INTEGRATION', entityId: link.id, redactedDiff: { name: link.name, source: link.source, host: link.host } });
        res.status(201).json({ ok: true, link });
    } catch (err) { sendHttpError(res, err); }
});
apiRouter.delete('/calendar-links/:id', async (req, res) => {
    try {
        const user = await requireAdminSession(req);
        const out = await CalendarLinks.remove(String(req.params.id));
        db.logAudit({ actor: user.name || actorName(req), action: 'CALENDAR_LINK_REMOVED', entityType: 'INTEGRATION', entityId: out.removed, redactedDiff: {} });
        res.json({ ok: true, ...out });
    } catch (err) { sendHttpError(res, err); }
});
apiRouter.get('/calendar-links/events', async (req, res) => {
    try { res.json({ ok: true, ...(await CalendarLinks.events({ from: req.query.from, to: req.query.to })) }); } catch (err) { sendHttpError(res, err); }
});

apiRouter.get('/calendar-sync/:provider/events', async (req, res) => {
    try { res.json({ ok: true, events: await CalendarSync.events(req.params.provider, { from: req.query.from, to: req.query.to }) }); } catch (err) { sendHttpError(res, err); }
});

apiRouter.post('/calendar-sync/:provider/push', async (req, res) => {
    try {
        const ev = db.data.crm.calendar_events.find(e => e.id === req.body?.eventId);
        if (!ev) return res.status(404).json({ ok: false, error: 'Appointment not found.' });
        const out = await CalendarSync.push(req.params.provider, ev, req.body?.timeZone);
        ev.synced = { ...(ev.synced || {}), [req.params.provider]: { externalId: out.externalId, link: out.link, at: new Date().toISOString() } };
        db.persist();
        res.json({ ok: true, ...out });
    } catch (err) { sendHttpError(res, err); }
});

apiRouter.post('/meetings/zoom', async (req, res) => {
    try {
        const { topic, date, time, durationMinutes, agenda, timeZone, contactName, phone, address } = req.body || {};
        const meeting = await Zoom.create({ topic, date, time, durationMinutes, agenda, timeZone });
        let event = null;
        if (date && time) {
            event = {
                id: crypto.randomUUID(), date, ...describeDay(date), time: String(time).trim(), title: String(topic).trim(), address: address || '', parcelId: '', type: 'Video Meeting',
                rep: actorName(req), contactName: contactName || '', phone: phone || '', lockbox: '', notes: [agenda, `Zoom: ${meeting.joinUrl}`].filter(Boolean).join('\n'),
                meetingUrl: meeting.joinUrl, zoomMeetingId: meeting.id, completed: false, created_by: actorName(req), created_at: new Date().toISOString()
            };
            db.data.crm.calendar_events.unshift(event);
            db.persist();
        }
        db.logAudit({ actor: actorName(req), action: 'ZOOM_MEETING_CREATED', entityType: 'MEETING', entityId: meeting.id, redactedDiff: { topic: meeting.topic } });
        res.status(201).json({ ok: true, meeting, event });
    } catch (err) { sendHttpError(res, err); }
});

apiRouter.get('/meetings/zoom/upcoming', async (req, res) => {
    try { res.json({ ok: true, meetings: await Zoom.upcoming() }); } catch (err) { sendHttpError(res, err); }
});

apiRouter.get('/meetings/zoom/recordings', async (req, res) => {
    try { res.json({ ok: true, recordings: await Zoom.recordings({ from: req.query.from, to: req.query.to }) }); } catch (err) { sendHttpError(res, err); }
});

apiRouter.get('/meetings/zoom/transcript', async (req, res) => {
    try { res.json({ ok: true, ...(await Zoom.transcript(String(req.query.uuid || ''))) }); } catch (err) { sendHttpError(res, err); }
});

// HawkAI suggested reply + sentiment for one conversation. Nothing is sent; the rep reviews and sends it.
apiRouter.post('/communications/suggest-reply', async (req, res) => {
    try {
        const caps = integrationCapabilities();
        if (!caps.ai.configured) throw new HttpError(503, 'Suggested replies need an AI key. Set GEMINI_API_KEY or OPENAI_API_KEY on the server.');
        const b = req.body || {};
        const msgs = (Array.isArray(b.messages) ? b.messages : []).slice(-12).map(m => ({ from: m.outgoing ? 'us' : 'them', channel: String(m.kind || ''), text: String(m.text || '').slice(0, 1500) }));
        if (!msgs.length) throw new HttpError(400, 'No messages in this conversation yet.');
        const system = 'You help a real-estate acquisitions rep reply to a homeowner or buyer. Reply ONLY with JSON: {"reply": "<a short, friendly, professional reply under 70 words, no placeholders, never promise a price>", "sentiment": "Positive" | "Neutral" | "Negative", "reason": "<one short sentence>"}.';
        const text = await callGenerativeLLM(system, `Write the next reply to ${String(b.contact || 'the contact').slice(0, 80)}${b.address ? ' about ' + String(b.address).slice(0, 120) : ''}.`, { conversation: msgs }, { timeoutMs: 25000 });
        if (!text) throw new HttpError(502, 'The AI service did not answer. Check the AI key on the Settings page.');
        let out;
        try { out = JSON.parse(String(text).replace(/^```(json)?|```$/gim, '').trim()); } catch { out = { reply: String(text).trim(), sentiment: null, reason: '' }; }
        res.json({ ok: true, reply: String(out.reply || '').trim(), sentiment: ['Positive', 'Neutral', 'Negative'].includes(out.sentiment) ? out.sentiment : null, reason: out.reason || '' });
    } catch (err) { sendHttpError(res, err); }
});

apiRouter.post('/meetings/zoom/summary', async (req, res) => {
    try {
        const caps = integrationCapabilities();
        if (!caps.ai.configured) throw new HttpError(503, 'Meeting summaries need an AI key. Set GEMINI_API_KEY or OPENAI_API_KEY on the server.');
        const t = await Zoom.transcript(String(req.body?.uuid || ''));
        if (!t.text.trim()) throw new HttpError(404, 'The transcript is empty.');
        const system = 'You summarize real-estate acquisition meetings for a wholesaling team. Reply in plain text with three sections: "Summary" (3-5 sentences), "Decisions" (bullets) and "Action items" (bullets, each starting with the owner\'s name if it was said). Use only what the transcript says; write "None stated" when a section has nothing.';
        const text = await callGenerativeLLM(system, `Summarize the meeting "${t.topic}".`, { transcript: t.text.slice(0, 60000) }, { timeoutMs: 45000 });
        if (!text) throw new HttpError(502, 'The AI service did not return a summary. Check the AI key on the Settings page.');
        res.json({ ok: true, topic: t.topic, start: t.start, summary: text });
    } catch (err) { sendHttpError(res, err); }
});


async function saveContractSignature(id, signature) {
    try {
        await pool.query('UPDATE crm.deal_funnel SET signature = $2::jsonb, updated_at = now() WHERE id = $1', [id, JSON.stringify(signature)]);
    } catch (e) {
        if (e.code === '42703') throw new HttpError(503, 'The signature request was sent, but the server database needs migration 034 to remember it.');
        throw e;
    }
}
const needsMigration = (res, e) => (e?.code === '42703' || e?.code === '42P01'
    ? res.status(503).json({ ok: false, error: 'This needs the latest database update (migration 034). Ask the developer to run it.' })
    : res.status(e?.status || 500).json({ ok: false, error: e.message }));
const cleanDate = v => (v && /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : null);

// Contract details that are not part of the funnel stages.
apiRouter.patch('/contracts/:id/details', async (req, res) => {
    try {
        const b = req.body || {};
        if (b.inspectionDate && !cleanDate(b.inspectionDate)) return res.status(400).json({ ok: false, error: 'Inspection date must be YYYY-MM-DD.' });
        const { rows: [row] } = await pool.query(
            `UPDATE crm.deal_funnel SET
                inspection_date = CASE WHEN $2 THEN $3::date ELSE inspection_date END,
                assigned_to = CASE WHEN $4 THEN NULLIF($5, '') ELSE assigned_to END,
                updated_at = now()
             WHERE id = $1 RETURNING id, inspection_date, assigned_to`,
            [req.params.id, 'inspectionDate' in b, cleanDate(b.inspectionDate), 'assignedTo' in b, String(b.assignedTo || '').trim().slice(0, 120)]);
        if (!row) return res.status(404).json({ ok: false, error: 'Contract not found.' });
        await audit(pool, { actor: actorName(req), action: 'CONTRACT_DETAILS_UPDATED', entityType: 'DEAL', entityId: crypto.randomUUID(), diff: { dealId: row.id, fields: Object.keys(b) } });
        res.json({ ok: true, id: row.id, inspectionDate: row.inspection_date ? new Date(row.inspection_date).toISOString().slice(0, 10) : null, assignedTo: row.assigned_to });
    } catch (e) { needsMigration(res, e); }
});

// Offers and counters with the seller. Each one is a version in the deal history; the latest accepted or sent amount is the deal's purchase price.
const SELLER_OFFER_STATUS = ['Sent', 'Countered', 'Accepted', 'Declined', 'Withdrawn'];
apiRouter.post('/deal-funnel/deals/:id/seller-offers', async (req, res) => {
    try {
        const b = req.body || {};
        const amount = Number(String(b.amount ?? '').replace(/[$,]/g, ''));
        const status = SELLER_OFFER_STATUS.includes(b.status) ? b.status : 'Sent';
        if (!(amount > 0)) return res.status(400).json({ ok: false, error: 'Offer amount must be more than 0.' });
        const by = b.by === 'seller' ? 'seller' : 'us';
        const entry = { action: 'SELLER_OFFER', amount, status, by, note: String(b.note || '').slice(0, 500), timestamp: new Date().toISOString(), actor: actorName(req) };
        const { rows: [row] } = await pool.query(
            `UPDATE crm.deal_funnel SET history = COALESCE(history, '[]'::jsonb) || $2::jsonb,
                buy_price = CASE WHEN $3 THEN $4 ELSE buy_price END, updated_at = now()
             WHERE id = $1 RETURNING *`,
            [req.params.id, JSON.stringify([entry]), by === 'us' && status !== 'Declined' && status !== 'Withdrawn' || status === 'Accepted', amount]);
        if (!row) return res.status(404).json({ ok: false, error: 'Deal not found.' });
        await audit(pool, { actor: actorName(req), action: 'SELLER_OFFER_RECORDED', entityType: 'DEAL', entityId: crypto.randomUUID(), diff: { dealId: req.params.id, amount, status, by } });
        res.status(201).json({ ok: true, entry, deal: DealFunnelService.mapRow(row) });
    } catch (e) { needsMigration(res, e); }
});

// Buyer offers on a deal.
apiRouter.post('/deal-funnel/deals/:id/offers', async (req, res) => {
    try {
        const b = req.body || {};
        const amount = Number(String(b.amount ?? '').replace(/[$,]/g, ''));
        if (!String(b.buyer || '').trim()) return res.status(400).json({ ok: false, error: 'Buyer name is required.' });
        if (!(amount > 0)) return res.status(400).json({ ok: false, error: 'Offer amount must be more than 0.' });
        const offer = {
            id: crypto.randomUUID(), buyer: String(b.buyer).trim().slice(0, 120), buyerId: b.buyerId || null, amount,
            emd: Number(String(b.emd ?? '').replace(/[$,]/g, '')) || null, closeDays: Number(b.closeDays) || null,
            financing: String(b.financing || 'Cash').slice(0, 40), note: String(b.note || '').slice(0, 500),
            status: 'Pending', receivedAt: new Date().toISOString(), createdBy: actorName(req)
        };
        const { rows: [row] } = await pool.query(`UPDATE crm.deal_funnel SET offers = COALESCE(offers, '[]'::jsonb) || $2::jsonb, updated_at = now() WHERE id = $1 RETURNING offers`, [req.params.id, JSON.stringify([offer])]);
        if (!row) return res.status(404).json({ ok: false, error: 'Deal not found.' });
        await audit(pool, { actor: actorName(req), action: 'OFFER_RECORDED', entityType: 'DEAL', entityId: crypto.randomUUID(), diff: { dealId: req.params.id, amount } });
        res.status(201).json({ ok: true, offer, offers: row.offers });
    } catch (e) { needsMigration(res, e); }
});

apiRouter.patch('/deal-funnel/deals/:id/offers/:offerId', async (req, res) => {
    try {
        const status = String(req.body?.status || '');
        if (!['Pending', 'Accepted', 'Countered', 'Declined', 'Withdrawn'].includes(status)) return res.status(400).json({ ok: false, error: 'Unknown offer status.' });
        const { rows: [deal] } = await pool.query('SELECT offers FROM crm.deal_funnel WHERE id = $1', [req.params.id]);
        if (!deal) return res.status(404).json({ ok: false, error: 'Deal not found.' });
        const offers = (deal.offers || []).map(o => (o.id === req.params.offerId ? { ...o, status, decidedAt: new Date().toISOString(), decidedBy: actorName(req) } : o));
        if (!offers.some(o => o.id === req.params.offerId)) return res.status(404).json({ ok: false, error: 'Offer not found.' });
        await pool.query('UPDATE crm.deal_funnel SET offers = $2::jsonb, updated_at = now() WHERE id = $1', [req.params.id, JSON.stringify(offers)]);
        res.json({ ok: true, offers });
    } catch (e) { needsMigration(res, e); }
});

apiRouter.delete('/deal-funnel/deals/:id/offers/:offerId', async (req, res) => {
    try {
        const { rows: [deal] } = await pool.query('SELECT offers FROM crm.deal_funnel WHERE id = $1', [req.params.id]);
        if (!deal) return res.status(404).json({ ok: false, error: 'Deal not found.' });
        const offers = (deal.offers || []).filter(o => o.id !== req.params.offerId);
        await pool.query('UPDATE crm.deal_funnel SET offers = $2::jsonb, updated_at = now() WHERE id = $1', [req.params.id, JSON.stringify(offers)]);
        res.json({ ok: true, offers });
    } catch (e) { needsMigration(res, e); }
});

// Company expenses and marketing spend.
apiRouter.get('/company-expenses', async (req, res) => {
    try {
        const from = cleanDate(req.query.from), to = cleanDate(req.query.to);
        const { rows } = await pool.query(
            `SELECT expense_id AS id, TO_CHAR(spent_on, 'YYYY-MM-DD') AS "spentOn", category, amount::float AS amount, source, vendor, note, created_by AS "createdBy"
             FROM crm.company_expenses WHERE ($1::date IS NULL OR spent_on >= $1) AND ($2::date IS NULL OR spent_on <= $2) ORDER BY spent_on DESC, created_at DESC LIMIT 2000`, [from, to]);
        res.json({ ok: true, expenses: rows, total: rows.reduce((a, r) => a + r.amount, 0) });
    } catch (e) { needsMigration(res, e); }
});

apiRouter.post('/company-expenses', async (req, res) => {
    try {
        const b = req.body || {};
        const amount = Number(String(b.amount ?? '').replace(/[$,]/g, ''));
        if (!cleanDate(b.spentOn)) return res.status(400).json({ ok: false, error: 'Date must be YYYY-MM-DD.' });
        if (!String(b.category || '').trim()) return res.status(400).json({ ok: false, error: 'Category is required.' });
        if (!(amount >= 0) || Number.isNaN(amount)) return res.status(400).json({ ok: false, error: 'Amount must be a number.' });
        const { rows: [row] } = await pool.query(
            `INSERT INTO crm.company_expenses (spent_on, category, amount, source, vendor, note, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)
             RETURNING expense_id AS id, TO_CHAR(spent_on, 'YYYY-MM-DD') AS "spentOn", category, amount::float AS amount, source, vendor, note`,
            [b.spentOn, String(b.category).trim().slice(0, 60), amount, String(b.source || '').trim().slice(0, 80) || null, String(b.vendor || '').trim().slice(0, 120) || null, String(b.note || '').slice(0, 500) || null, actorName(req)]);
        await audit(pool, { actor: actorName(req), action: 'EXPENSE_RECORDED', entityType: 'EXPENSE', entityId: row.id, diff: { amount, category: row.category } });
        res.status(201).json({ ok: true, expense: row });
    } catch (e) { needsMigration(res, e); }
});

apiRouter.delete('/company-expenses/:id', async (req, res) => {
    try {
        const { rowCount } = await pool.query('DELETE FROM crm.company_expenses WHERE expense_id::text = $1', [req.params.id]);
        if (!rowCount) return res.status(404).json({ ok: false, error: 'Expense not found.' });
        await audit(pool, { actor: actorName(req), action: 'EXPENSE_DELETED', entityType: 'EXPENSE', entityId: req.params.id, diff: {} });
        res.json({ ok: true });
    } catch (e) { needsMigration(res, e); }
});

// Team-wide annual goal (shared by everyone instead of saved per browser).
apiRouter.get('/team-goal', async (req, res) => {
    try {
        const { rows: [row] } = await pool.query("SELECT value, updated_by, updated_at FROM ops.app_settings WHERE key = 'team_goal'");
        res.json({ ok: true, goal: row?.value || null, updatedBy: row?.updated_by || null, updatedAt: row?.updated_at || null });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

apiRouter.put('/team-goal', async (req, res) => {
    try {
        const session = await getAuthenticatedSession(req);
        if (!session?.user?.isAdmin) return res.status(403).json({ ok: false, error: 'Only an administrator can change the team goal.' });
        const b = req.body || {};
        const goal = { year: Number(b.year) || new Date().getFullYear(), deals: Number(b.deals) || null, revenue: Number(b.revenue) || null };
        if (!goal.deals && !goal.revenue) return res.status(400).json({ ok: false, error: 'Enter a deals goal or a revenue goal.' });
        await pool.query(`INSERT INTO ops.app_settings (key, value, updated_by, updated_at) VALUES ('team_goal', $1, $2, now())
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [JSON.stringify(goal), actorName(req)]);
        res.json({ ok: true, goal });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

async function loadStoredSettings() {
    const { rows } = await pool.query('SELECT key, value FROM ops.app_settings');
    return Object.fromEntries(rows.map(r => [r.key, r.value]));
}

function extraIntegrationStatuses(mk, cal = {}) {
    const c = integrationCapabilities();
    const need = list => `Set ${list.join(', ')}`;
    // Calendars: say Connected (and to which account) once someone has signed in, not just that the app keys are set.
    const calText = p => (cal[p]?.connected ? `Connected${cal[p].account ? ` (${cal[p].account})` : ''}` : 'Ready, not connected yet');
    return [
        mk('AI Assistant (HawkAI)', 'sparkles', c.ai.configured, c.ai.provider || 'Configured', need(c.ai.missing), 'HawkAI answers and meeting summaries.', null),
        mk(`${c.esign.configured ? c.esign.provider : 'SignNow'} (E-signature)`, 'pen', c.esign.configured, c.esign.testMode ? 'Configured (test mode)' : 'Configured (live)', need(c.esign.missing), 'Send for Signature on Contracts.', null),
        mk('AWS Textract (Scan & OCR)', 'scan', c.ocr.configured, 'Enabled', need(c.ocr.missing), 'Reads text from scanned documents.', null),
        mk('Google Calendar', 'calendar', c.google.configured, calText('google'), need(c.google.missing), 'Two-way calendar sync.', c.google.configured ? CalendarSync.redirectUri('google') : null),
        mk('Outlook (Microsoft 365)', 'calendar', c.microsoft.configured, calText('microsoft'), need(c.microsoft.missing), 'Two-way calendar sync.', c.microsoft.configured ? CalendarSync.redirectUri('microsoft') : null),
        mk('Zoho Calendar', 'calendar', c.zoho.configured, calText('zoho'), need(c.zoho.missing), 'Two-way calendar sync.', c.zoho.configured ? CalendarSync.redirectUri('zoho') : null),
        mk('Zoom Meetings', 'video', c.zoom.configured, 'Configured', need(c.zoom.missing), 'Create meetings, recordings and transcripts.', null)
    ];
}

/** Podio Feeds can deliver texts and emails when no direct carrier is set (see deliveryService.js). */

function integrationStatuses(pgOnline, s3Config, cal) {
    const carrier = CarrierDispatchService.getCarrierStatus();
    const viaPodio = podioDelivers();
    const mk = (name, icon, ok, okText, offText, description, endpoint) => ({
        name, icon, description, endpoint, enabled: ok,
        status: ok ? 'active' : 'warn', statusText: ok ? okText : offText
    });
    return [
        mk('PostgreSQL Core Database', 'database', pgOnline, 'Connected', 'Unreachable',
            'CrownKey registry, events, leads and audit trail.', null),
        mk('Amazon S3 Private Vault', 'database', s3Config.status === 'CONFIGURED', 'Configured', 'Not configured',
            'Private bucket for photos, deeds and documents.', s3Config.bucket ? `s3://${s3Config.bucket}` : null),
        mk('Podio CRM Sync', 'refresh', configured('PODIO_CLIENT_ID', 'PODIO_APP_TOKEN'), 'Credentials configured', 'Credentials missing',
            'Two-way sync plus webhook listener.', publicWebhookUrl('/api/v1/webhooks/podio')),
        mk('SMS & Voice', 'phone', Boolean(carrier?.sms?.configured) || viaPodio || podioTexts(), carrier?.sms?.configured ? 'Twilio (direct)' : viaPodio ? 'Via Podio Feeds' : 'Via Podio + smrtPhone (Leads only)', 'Not configured',
            'Outbound texts (Twilio, or Podio\'s own SEND TEXT on the person\'s Lead, sent with smrtPhone). Calls go through smrtPhone.', null),
        mk('Email Delivery', 'mail', Boolean(carrier?.email?.configured) || viaPodio || podioEmails(), carrier?.email?.configured ? (carrier.email.provider || 'Configured') : viaPodio ? 'Via Podio Feeds' : 'Via Podio (Leads only)', 'Not configured',
            'Outbound email (SendGrid or SMTP, or Podio\'s own SEND EMAIL on the person\'s Lead when neither is set).', null),
        mk('smrtPhone Webhook', 'phone', configured('PUBLIC_API_URL', 'WEBHOOK_SECRET'), 'Webhook endpoint ready', 'Set PUBLIC_API_URL and WEBHOOK_SECRET',
            'Inbound call and SMS events.', publicWebhookUrl('/api/v1/webhooks/smrtphone')),
        mk('BatchLeads Webhook', 'zap', configured('PUBLIC_API_URL', 'WEBHOOK_SECRET'), 'Webhook endpoint ready', 'Set PUBLIC_API_URL and WEBHOOK_SECRET',
            'Tag-push lead ingestion.', publicWebhookUrl('/api/v1/integrations/batchleads/webhook')),
        ...extraIntegrationStatuses(mk, cal)
    ];
}

/** What the documents and photos on file add up to. Left out (not zero) when it cannot be counted. */
async function storageUsed() {
    const { rows: [u] } = await pool.query(
        `SELECT coalesce(sum(b), 0)::float AS "usedBytes", count(*)::int AS "fileCount" FROM (
            SELECT file_size_bytes::bigint AS b FROM core.vault_files UNION ALL SELECT file_size_bytes FROM core.property_photos UNION ALL SELECT file_size_bytes FROM core.property_documents) f`
    ).catch(() => ({ rows: [{}] }));
    return u;
}

apiRouter.get('/settings', async (req, res) => {
    try {
        const stored = await loadStoredSettings();
        const s3Config = StorageService.getConfig();
        const pg = await checkDatabaseHealth();
        res.json({
            general: { entityName: '', titleCompany: '', titleEmail: '', primaryCounty: '', ein: '', ...(stored.general || {}) },
            underwriting: { maoDiscount: null, minSpread: null, defaultEmd: null, inspectionDays: null, requireProofOfFunds: false, ...(stored.underwriting || {}) },
            platformLinks: stored.platformLinks || {},
            security: {
                s3Bucket: s3Config.bucket, s3Region: s3Config.region, s3Encryption: s3Config.encryption, s3Status: s3Config.status
            },
            podio: { appId: process.env.PODIO_APP_ID || null, configured: configured('PODIO_CLIENT_ID', 'PODIO_APP_TOKEN') },
            storage: { ...s3Config, ...(await storageUsed()) },
            integrations: integrationStatuses(pg.status === 'ONLINE', s3Config, await CalendarSync.status().catch(() => ({})), await CarrierDispatchService.refreshMailState())
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/settings', async (req, res) => {
    try {
        const entries = SETTINGS_SECTIONS.filter(k => req.body && typeof req.body[k] === 'object' && req.body[k] !== null);
        // Links to the company's own pages (Facebook, Yelp…). Only the named platforms change; an empty link removes one.
        const links = req.body?.platformLinks;
        const changes = links && typeof links === 'object' && !Array.isArray(links) ? Object.entries(links) : [];
        for (const [name, url] of changes) {
            if (!name || name.length > 60 || typeof url !== 'string' || url.length > 500) return res.status(400).json({ error: 'That page link is not valid.' });
            if (url) {
                let parsed = null;
                try { parsed = new URL(url); } catch { /* reported below */ }
                if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) return res.status(400).json({ error: 'Enter a full web address that starts with https://' });
            }
        }
        if (!entries.length && !changes.length) return res.status(400).json({ error: 'Provide general and/or underwriting settings.' });
        if (changes.length) {
            const set = Object.fromEntries(changes.filter(([, url]) => url)), removed = changes.filter(([, url]) => !url).map(([name]) => name);
            await pool.query(
                `INSERT INTO ops.app_settings (key, value, updated_by, updated_at) VALUES ('platformLinks', $1, $2, now())
                 ON CONFLICT (key) DO UPDATE SET value = (coalesce(ops.app_settings.value, '{}'::jsonb) || EXCLUDED.value) - $3::text[], updated_by = EXCLUDED.updated_by, updated_at = now()`,
                [JSON.stringify(set), actorName(req), removed]);
        }
        for (const key of entries) {
            await pool.query(
                `INSERT INTO ops.app_settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
                 ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
                [key, JSON.stringify(req.body[key]), actorName(req)]
            );
        }
        res.json({ ok: true, saved: changes.length ? [...entries, 'platformLinks'] : entries });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Live Integration Diagnostics: every result is measured or read from real configuration.
const INTEGRATION_TESTS = {
    postgres: { name: 'PostgreSQL Core Database', run: async () => { await pool.query('SELECT 1'); return 'Query succeeded.'; } },
    podio: {
        name: 'Podio CRM',
        run: async () => {
            if (!configured('PODIO_CLIENT_ID', 'PODIO_APP_TOKEN')) throw new Error('PODIO_CLIENT_ID / PODIO_APP_TOKEN are not set.');
            await PodioService.authenticateApp(PodioSyncService.LEADS_APP_ID, PodioSyncService.APP_TOKEN);
            return 'Podio authentication succeeded.';
        }
    },
    s3: {
        name: 'Amazon S3 Vault',
        run: async () => {
            const cfg = StorageService.getConfig();
            if (cfg.status !== 'CONFIGURED') throw new Error('S3 credentials or bucket are not configured.');
            return `Bucket ${cfg.bucket} is configured.`;
        }
    },
    carriers: {
        name: 'SMS / Email carriers',
        run: async () => {
            await CarrierDispatchService.refreshMailState();
            const c = CarrierDispatchService.getCarrierStatus(), podio = podioDelivers(), podioMail = podioEmails(), podioText = podioTexts();
            if (!c.sms.configured && !c.email.configured && !podio && !podioMail && !podioText) throw new Error('No SMS or email carrier is configured, and Podio Feeds is not set up.');
            const via = (direct, provider) => (direct ? provider : podio ? 'via Podio Feeds' : 'not configured');
            const mail = c.email.configured || podio ? via(c.email.configured, c.email.provider) : podioMail ? 'via Podio (Leads only)' : 'not configured';
            const sms = c.sms.configured || podio ? via(c.sms.configured, c.sms.provider) : podioText ? 'via Podio + smrtPhone (Leads only)' : 'not configured';
            return `SMS: ${sms}; Email: ${mail}.`;
        }
    },
    ai: {
        name: 'AI Assistant',
        run: async () => {
            if (!integrationCapabilities().ai.configured) throw new Error('GEMINI_API_KEY or OPENAI_API_KEY is not set.');
            const text = await callGenerativeLLM('Reply with the single word OK.', 'ping', {}, { timeoutMs: 20000 });
            if (!text) throw new Error('The AI service did not answer. Check the key and model name.');
            return 'The AI service answered.';
        }
    },
    esign: { name: 'E-signature', run: () => ESign.test() },
    ocr: { name: 'AWS Textract', run: () => Ocr.test() },
    zoom: { name: 'Zoom', run: () => Zoom.test() },
    slack: { name: 'Slack', run: () => Slack.test() },
    calendar: {
        name: 'Calendar sync',
        run: async () => {
            const st = await CalendarSync.status();
            const on = Object.values(st).filter(p => p.connected);
            if (!on.length) throw new Error(Object.values(st).some(p => p.configured) ? 'App credentials are set but no calendar is connected yet. Use Connect on the Calendar page.' : 'Set ZOHO_CLIENT_ID/SECRET, GOOGLE_CLIENT_ID/SECRET or MS_CLIENT_ID/SECRET.');
            for (const p of Object.keys(st).filter(k => st[k].connected)) await CalendarSync.accessToken(p);
            return `Connected: ${on.map(p => `${p.label}${p.account ? ` (${p.account})` : ''}`).join(', ')}.`;
        }
    },
    webhooks: {
        name: 'Inbound webhooks',
        run: async () => {
            if (!configured('PUBLIC_API_URL', 'WEBHOOK_SECRET')) throw new Error('PUBLIC_API_URL and WEBHOOK_SECRET must be set.');
            return 'Webhook URL and secret are configured.';
        }
    }
};

async function runIntegrationTest(key) {
    const test = INTEGRATION_TESTS[key];
    const t0 = Date.now();
    try {
        const message = await test.run();
        return { key, name: test.name, ok: true, status: 'active', statusText: message, latencyMs: Date.now() - t0 };
    } catch (e) {
        return { key, name: test.name, ok: false, status: 'error', statusText: e.message, latencyMs: Date.now() - t0 };
    }
}

// Sends one test message to the team Slack channel (administrators only), so the channel can be checked on purpose.
apiRouter.post('/integrations/slack/send-test', async (req, res) => {
    try {
        const user = await requireAdminSession(req);
        if (!Slack.configured()) throw new HttpError(409, 'Set SLACK_WEBHOOK_URL on the server first.');
        await Slack.post(`:white_check_mark: HushHawk is connected to this channel. New video meetings and ${SLACK_REMINDER_MINUTES}-minute reminders will be posted here. (Test sent by ${String(user.name || 'an administrator').replace(/[<>|]/g, ' ')})`);
        res.json({ ok: true });
    } catch (err) { sendHttpError(res, err); }
});

apiRouter.post('/integrations/test-all', async (req, res) => {
    const results = await Promise.all(Object.keys(INTEGRATION_TESTS).map(runIntegrationTest));
    res.json({ ok: results.every(r => r.ok), testedAt: new Date().toISOString(), results });
});

apiRouter.post('/integrations/test/:name', async (req, res) => {
    const needle = req.params.name.toLowerCase();
    const alias = { database: 'postgres', rds: 'postgres', vault: 's3', sms: 'carriers', twilio: 'carriers', email: 'carriers', carrier: 'carriers', smrtphone: 'webhooks', batchleads: 'webhooks', hawkai: 'ai', assistant: 'ai', dropbox: 'esign', signature: 'esign', textract: 'ocr', google: 'calendar', outlook: 'calendar' };
    const key = Object.keys(INTEGRATION_TESTS).find(k => needle.includes(k)) || Object.entries(alias).find(([k]) => needle.includes(k))?.[1];
    if (!key) return res.status(404).json({ ok: false, error: `Unknown integration '${req.params.name}'.` });
    const r = await runIntegrationTest(key);
    res.json({ ok: r.ok, name: r.name, latencyMs: r.latencyMs, status: r.status, message: r.statusText });
});

// ============================================================================
// Automations
// ============================================================================
async function requireAutomationAccess(req, res, next) {
    try {
        const session = await getAuthenticatedSession(req);
        if (!session) return res.status(401).json({ error: 'Sign in again to use Automations.' });

        if (!session.user.permissions.includes('/automations')) {
            return res.status(403).json({ error: 'Your role does not have access to Automations.' });
        }
        req.automationActor = session.user.name;
        next();
    } catch (err) {
        next(err);
    }
}

apiRouter.use('/automations', requireAutomationAccess);

function sendAutomationError(res, error) {
    if (!error.status) console.error('[Automations]', error.message);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Automations is temporarily unavailable.' });
}

apiRouter.get('/automations', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const result = await AutomationService.list();
        res.json({ ...result, legacyRules: (db.data.automations || []).map(rule => rule.name).filter(Boolean) });
    } catch (error) {
        sendAutomationError(res, error);
    }
});

apiRouter.post('/automations', async (req, res) => {
    try {
        res.status(201).json(await AutomationService.create(req.body || {}));
    } catch (error) {
        sendAutomationError(res, error);
    }
});

apiRouter.patch('/automations/:id', async (req, res) => {
    try {
        res.json(await AutomationService.update(req.params.id, req.body || {}));
    } catch (error) {
        sendAutomationError(res, error);
    }
});

apiRouter.delete('/automations/:id', async (req, res) => {
    try {
        await AutomationService.archive(req.params.id);
        res.json({ ok: true });
    } catch (error) {
        sendAutomationError(res, error);
    }
});

apiRouter.put('/automation-controls', async (req, res) => {
    try {
        const session = await getAuthenticatedSession(req);
        if (!session?.user?.isAdmin) return res.status(403).json({ ok: false, error: 'Only an administrator can change automation controls.' });
        const { rows: [prev] } = await pool.query("SELECT value FROM ops.app_settings WHERE key = 'automation_controls'");
        const value = { ...(prev?.value || {}), autoPause: Boolean(prev?.value?.autoPause), inactiveDays: prev?.value?.inactiveDays ?? DEFAULT_INACTIVE_DAYS };
        if (req.body && 'autoPause' in req.body) value.autoPause = Boolean(req.body.autoPause);
        // Whole-number settings: [field, lowest, highest, message].
        for (const [field, lo, hi, message] of [
            ['inactiveDays', 1, 365, 'Inactive days must be a whole number from 1 to 365.'],
            ['minutesPerRun', 1, 240, 'Minutes saved per run must be a whole number from 1 to 240.'],
            ['hourlyRate', 1, 1000, 'Hourly rate must be a whole number of dollars from 1 to 1000.']]) {
            if (!req.body || !(field in req.body)) continue;
            const raw = req.body[field], n = typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : NaN;
            if (!Number.isInteger(n) || n < lo || n > hi) return res.status(400).json({ ok: false, error: message });
            value[field] = n;
        }
        await pool.query(`INSERT INTO ops.app_settings (key, value, updated_by, updated_at) VALUES ('automation_controls', $1, $2, now())
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [JSON.stringify(value), actorName(req)]);
        res.json({ ok: true, controls: value });
    } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

apiRouter.post('/automations/:id/execute', async (req, res) => {
    try {
        const run = await AutomationService.runManual(req.params.id, req.automationActor);
        res.status(run.status === 'succeeded' ? 200 : 422).json(run);
    } catch (error) {
        sendAutomationError(res, error);
    }
});

// ============================================================================
// Marketing Campaigns API (Real PostgreSQL Lead Aggregation)
// ============================================================================
apiRouter.get('/marketing', async (req, res) => {
    try {
        // Lead counts per first source, with dictionary names. Spend only appears where a campaign for that channel has a budget entered.
        const { rows } = await pool.query(
            `SELECT l.first_source_code AS code, coalesce(s.source_name, l.first_source_code, 'Unknown') AS channel, count(*)::int AS leads,
                    count(*) FILTER (WHERE l.status IN ('CONTRACT','CLOSED'))::int AS contracts
             FROM core.leads l LEFT JOIN ref.lead_sources s ON s.source_code = l.first_source_code
             WHERE l.lead_kind IN ('SELLER','NEEDS_REVIEW')
             GROUP BY l.first_source_code, s.source_name ORDER BY leads DESC`);
        const campaigns = db.data.marketing_campaigns || [];
        const spendFor = name => campaigns.filter(c => String(c.channel || '').toLowerCase() === String(name).toLowerCase()).reduce((sum, c) => sum + (Number(c.spend) || 0), 0);
        const money = v => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const channelStats = rows.map(r => {
            const spend = spendFor(r.channel);
            return {
                channel: r.channel, source_code: r.code, leads: r.leads, contracts: r.contracts,
                spend: spend > 0 ? money(spend) : '—', cpl: spend > 0 && r.leads ? money(spend / r.leads) : '—', roi: '—'
            };
        });
        res.json({ campaigns, channelStats, total: campaigns.length });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.post('/marketing', (req, res) => {
    try {
        if (!db.data.marketing_campaigns) db.data.marketing_campaigns = [];
        if (!req.body.name || !String(req.body.name).trim() || !req.body.channel) return res.status(400).json({ error: 'A campaign name and channel are required.' });
        const campaign = {
            id: 'm-' + Date.now(),
            name: req.body.name,
            channel: req.body.channel,
            targetAudience: req.body.targetAudience || '',
            spend: Number(req.body.budget ?? req.body.spend ?? 0) || 0,
            leads: 0,
            cpl: 0,
            contracts: 0,
            roi: 0,
            status: 'Active',
            dateRange: '',
            createdAt: new Date().toISOString()
        };
        db.data.marketing_campaigns.unshift(campaign);
        db.persist();
        res.status(201).json(campaign);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.patch('/marketing/:id', (req, res) => {
    try {
        const { id } = req.params;
        const updates = req.body || {};
        const campaigns = db.data.marketing_campaigns || [];
        const camp = campaigns.find(c => c.id === id);
        if (!camp) return res.status(404).json({ error: 'Campaign not found' });

        Object.assign(camp, updates, { id: camp.id });
        db.persist();
        res.json(camp);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.delete('/marketing/:id', (req, res) => {
    const campaigns = db.data.marketing_campaigns || [];
    const index = campaigns.findIndex(c => c.id === req.params.id);
    if (index < 0) return res.status(404).json({ error: 'Campaign not found' });
    const [removed] = campaigns.splice(index, 1);
    db.persist();
    db.logAudit({ actor: actorName(req), action: 'CAMPAIGN_DELETED', entityType: 'CAMPAIGN', entityId: removed.id, redactedDiff: { name: removed.name } });
    res.json({ success: true });
});

// ============================================================================
// Deal Analyzer API
// ============================================================================
apiRouter.get('/deal-analysis', (req, res) => {
    try {
        const analyses = db.data.deal_analyses || [];
        res.json({ analyses, total: analyses.length });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

apiRouter.get('/deal-analysis', (req, res) => {
    const list = (db.data.deal_analyses || []).slice(0, 50);
    res.json({ total: list.length, analyses: list });
});

apiRouter.post('/deal-analysis', (req, res) => {
    try {
        if (!db.data.deal_analyses) db.data.deal_analyses = [];
        const analysis = {
            id: 'DA-' + Date.now(),
            ...req.body,
            savedAt: new Date().toISOString()
        };
        db.data.deal_analyses.unshift(analysis);
        db.persist();
        res.status(201).json(analysis);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// Analytics & Reporting Aggregation API (Canonical PostgreSQL RDS)
// ============================================================================
apiRouter.get('/analytics', async (req, res) => {
    try {
        let totalLeads = 0;
        let totalContracts = 0;
        let totalClosed = 0;
        let totalRevenue = 0;
        let avgSpread = 0;
        let buyersCount = 0;
        let funnelCounts = { qualified: 0, offers: 0, assigned: 0 };

        try {
            const [leadsCount, funnelStats, buyersStat] = await Promise.all([
                pool.query("SELECT count(*)::int as count FROM core.leads WHERE lead_kind IN ('SELLER','NEEDS_REVIEW')"),
                pool.query(`
                    SELECT 
                        count(*)::int as total_deals,
                        count(*) FILTER (WHERE milestone_index >= 4)::int as contracts_count,
                        count(*) FILTER (WHERE milestone_index = 11)::int as closed_count,
                        COALESCE(sum(fee), 0)::numeric as total_revenue,
                        COALESCE(avg(fee), 0)::numeric as avg_spread
                    FROM crm.deal_funnel
                `),
                pool.query('SELECT count(*)::int as count FROM crm.cash_buyers')
            ]);

            totalLeads = leadsCount.rows[0]?.count || 0;
            const fRow = funnelStats.rows[0];
            totalContracts = fRow?.contracts_count || 0;
            totalClosed = fRow?.closed_count || 0;
            totalRevenue = Number(fRow?.total_revenue) || 0;
            avgSpread = Math.round(Number(fRow?.avg_spread) || 0);
            buyersCount = buyersStat.rows[0]?.count || 0;
            const { rows: [steps] } = await pool.query(
                `SELECT (SELECT count(*) FROM core.leads WHERE lead_kind IN ('SELLER','NEEDS_REVIEW') AND status IN ('QUALIFIED','APPOINTMENT','OFFER','CONTRACT','CLOSED'))::int AS qualified,
                        (SELECT count(*) FROM core.leads WHERE lead_kind IN ('SELLER','NEEDS_REVIEW') AND status IN ('OFFER','CONTRACT','CLOSED'))::int AS offers,
                        (SELECT count(*) FROM crm.deal_funnel WHERE milestone_index >= 9)::int AS assigned,
                        ((SELECT count(*) FROM core.direct_mail_pieces WHERE mailed_at IS NOT NULL)
                         + (SELECT count(DISTINCT coalesce(person_id, lead_id, interaction_id)) FROM core.interactions WHERE direction = 'OUTBOUND' AND method IN ('CALL','TEXT','EMAIL') AND actor_id IS DISTINCT FROM 'Podio Feeds'))::int AS reached`);
            funnelCounts = steps;
        } catch (dbErr) {
            return res.status(500).json({ error: dbErr.message });
        }

        // Submarkets dynamic query from real properties
        let submarkets = [];
        try {
            const subRes = await pool.query(`
                SELECT zip, count(*)::int AS deals, coalesce(sum(buy_price), 0) AS volume, coalesce(round(avg(fee) FILTER (WHERE fee > 0)), 0) AS avg_spread
                FROM crm.deal_funnel WHERE zip IS NOT NULL AND zip <> ''
                GROUP BY zip ORDER BY deals DESC LIMIT 5`);
            submarkets = subRes.rows.map(r => ({ area: r.zip, deals: r.deals, volume: Number(r.volume), avgSpread: Number(r.avg_spread) }));
        } catch (_) {}

        res.json({
            kpis: {
                totalRevenue: totalRevenue,
                contractsUnderEscrow: totalContracts,
                avgAssignmentSpread: avgSpread,
                dispoSpeedDays: null
            },
            funnel: [
                { label: 'Total Inbound Raw Leads', value: totalLeads },
                { label: 'Qualified Sellers', value: funnelCounts.qualified },
                { label: 'Offers Presented', value: funnelCounts.offers },
                { label: 'Executed Purchase Contracts (PSA)', value: totalContracts },
                { label: 'Assigned to Cash Buyers', value: funnelCounts.assigned },
                { label: 'Closed & Escrow Wire Disbursed', value: totalClosed }
            ],
            reached: funnelCounts.reached ?? null,
            leaderboard: [],
            submarkets
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ============================================================================
// HAWKAI: Dedicated Admin AI Copilot Intelligence Routes (Enterprise Authenticated)
// ============================================================================
function verifyHawkAIAuth(req) {
    // requireSession has already validated the Bearer token; HawkAI is limited to administrators.
    return Boolean(req.user && req.user.isAdmin);
}

apiRouter.post('/ai/query', async (req, res) => {
    try {
        if (!verifyHawkAIAuth(req)) {
            return res.status(401).json({
                ok: false,
                error: 'Unauthorized: HawkAI Copilot requires an active authenticated administrator session.'
            });
        }
        const { query: userQuery, history, clientHour, timeZone } = req.body || {};
        const result = await processAdminAIQuery(userQuery, { history, clientHour, timeZone });
        await recordHawkActivity(req, userQuery, result).catch(e => console.warn('[HawkAI] Activity not saved:', e.message));
        res.json({
            ok: true,
            ...result,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        console.error('[HawkAI Error]', err);
        res.status(500).json({ ok: false, error: err.message });
    }
});

// HawkAI keeps its recent questions and a per-month count, so Recent AI Activity and Usage survive a page refresh.
const HAWK_ACTIVITY_KEY = 'hawkai:activity';
const hawkMonthKey = (d = new Date()) => `hawkai:usage:${d.toISOString().slice(0, 7)}`;
async function recordHawkActivity(req, query, result) {
    const q = String(query || '').trim();
    if (!q) return;
    const who = (req.user && (req.user.name || req.user.email)) || 'Team member';
    const item = { at: new Date().toISOString(), who, text: q.slice(0, 140), engine: result?.engine || 'built-in' };
    await pool.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, now())
        ON CONFLICT (key) DO UPDATE SET value = (jsonb_build_array($3::jsonb) || COALESCE(ops.kv_store.value, '[]'::jsonb)) - 20, updated_at = now()`,
        [HAWK_ACTIVITY_KEY, JSON.stringify([item]), JSON.stringify(item)]);
    await pool.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ($1, '{"requests":1}'::jsonb, now())
        ON CONFLICT (key) DO UPDATE SET value = jsonb_build_object('requests', COALESCE((ops.kv_store.value->>'requests')::int, 0) + 1), updated_at = now()`,
        [hawkMonthKey()]);
}
apiRouter.get('/ai/activity', async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT key, value FROM ops.kv_store WHERE key = ANY($1)', [[HAWK_ACTIVITY_KEY, hawkMonthKey()]]);
        const byKey = Object.fromEntries(rows.map(r => [r.key, r.value]));
        const list = Array.isArray(byKey[HAWK_ACTIVITY_KEY]) ? byKey[HAWK_ACTIVITY_KEY] : [];
        res.json({ activity: list.slice(0, 10), monthRequests: Number(byKey[hawkMonthKey()]?.requests || 0),
            aiModel: aiModelConfigured(), model: aiModelName() });
    } catch (err) {
        res.status(500).json({ error: 'HawkAI activity is not available.' });
    }
});

// Which engine writes HawkAI's answers: an AI model when GEMINI_API_KEY or OPENAI_API_KEY is set, the built-in answers otherwise.
apiRouter.get('/ai/status', (req, res) => {
    res.json({ ok: true, aiModel: aiModelConfigured(), model: aiModelName() });
});

apiRouter.get('/ai/quick-prompts', (req, res) => {
    if (!verifyHawkAIAuth(req)) {
        return res.status(401).json({
            ok: false,
            error: 'Unauthorized: HawkAI Copilot requires an active authenticated administrator session.'
        });
    }
    res.json({
        ok: true,
        prompts: [
            { label: 'Missing Data Audit', query: 'Which leads are missing phone or email addresses?' },
            { label: 'Recent Audit Trail', query: 'Show me the audit trail and what changed recently' },
            { label: 'Pending Tasks Matrix', query: 'What tasks are pending or high priority?' },
            { label: 'System Blueprint Rules', query: 'Explain the CrownKey standard and non-merge rules' },
            { label: 'Executive Portfolio', query: 'Give me an executive summary of our active portfolio' }
        ]
    });
});

apiRouter.get('/ai/data-audit', async (req, res) => {
    try {
        if (!verifyHawkAIAuth(req)) {
            return res.status(401).json({
                ok: false,
                error: 'Unauthorized: HawkAI Copilot requires an active authenticated administrator session.'
            });
        }
        const audit = await getMissingDataAudit();
        res.json({ ok: true, data: audit });
    } catch (err) {
        res.status(500).json({ ok: false, error: err.message });
    }
});
