/**
 * Core CrownKey engine acceptance tests. They run against a disposable local Postgres database
 * (npm run db:migrate first) and exercise the real services and HTTP routes.
 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import 'dotenv/config';
import { installTestAuth, assertDisposableDatabase } from './helpers/auth.js';

assertDisposableDatabase();
// Never reach live integrations from tests.
for (const key of ['PODIO_CLIENT_ID', 'PODIO_APP_TOKEN', 'PODIO_APP_ID', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_S3_BUCKET', 'TWILIO_ACCOUNT_SID', 'SENDGRID_API_KEY', 'SMTP_HOST']) process.env[key] = '';
process.env.WEBHOOK_SECRET = 'test-webhook-secret';
process.env.PUBLIC_API_URL = 'https://api.example.test';

const { apiRouter } = await import('../backend/src/routes/api.js');
const { pool } = await import('../backend/src/store/pgClient.js');
const { db } = await import('../backend/src/store/database.js');
await db.load();

let server; let base; let auth;
const run = crypto.randomUUID().slice(0, 8).toUpperCase();
const json = (method, path, body, headers = {}) => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body)
});
const asJson = async response => ({ status: response.status, body: await response.json().catch(() => null) });

before(async () => {
    auth = await installTestAuth();
    const app = express();
    app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf; } }));
    app.use(express.urlencoded({ extended: true }));
    app.use('/api/v1', apiRouter);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = `http://127.0.0.1:${server.address().port}/api/v1`;
});

after(async () => {
    await auth.cleanup();
    server.close();
    await pool.end();
});

async function makeProperty(parcel, county = 'DUV') {
    const { body } = await asJson(await json('POST', '/properties', { county_code: county, parcel_raw: parcel, address_line1: `${run} Test Street` }));
    return body;
}

test('every route requires a session, except health and login', async () => {
    const noAuth = path => fetch(base + path, { headers: { authorization: '' } });
    assert.equal((await noAuth('/health')).status, 200);
    for (const path of ['/properties', '/leads', '/contacts', '/settings', '/events', '/reports/overview']) {
        assert.equal((await fetch(base + path, { headers: { authorization: 'Bearer ' + 'a'.repeat(64) } })).status, 401, path);
    }
    assert.equal((await json('POST', '/admin/reset-database', {}, { authorization: 'Bearer ' + 'a'.repeat(64) })).status, 401);
});

test('webhooks need the shared secret', async () => {
    const bad = await fetch(`${base}/integrations/batchleads/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: '' }, body: '{}' });
    assert.equal(bad.status, 401);
    const wrong = await fetch(`${base}/webhooks/podio?secret=nope`, { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: '' }, body: '{}' });
    assert.equal(wrong.status, 401);
});

test('parcels stay text, county-scoped, and duplicates reuse the property', async () => {
    const parcel = `00${run}-123-000`;
    const first = await makeProperty(parcel);
    assert.equal(first.parcel_raw, parcel);
    assert.equal(first.crownKeyBase, `DUV-${parcel}`);
    const again = await makeProperty(parcel.replace(/-/g, ''));
    assert.equal(again.property_id, first.property_id);
    const otherCounty = await makeProperty(parcel, 'CLY');
    assert.notEqual(otherCounty.property_id, first.property_id, 'same parcel in another county is a different property');
});

test('event numbers: reuse for the same case, new number for a different case, unique under concurrency', async () => {
    const property = await makeProperty(`EVT-${run}-1`);
    const create = async caseReference => asJson(await json('POST', '/events', { propertyId: property.property_id, pillarCode: 'FC', caseReference }));
    const one = await create(`CASE-${run}-A`);
    assert.equal(one.body.isNew, true);
    assert.equal(Number(one.body.event.event_number), 1);
    const repeat = await create(` case-${run}-a `);
    assert.equal(repeat.body.isNew, false);
    assert.equal(Number(repeat.body.event.event_number), 1);
    const results = await Promise.all(Array.from({ length: 15 }, (_, i) => create(`CASE-${run}-P${i}`)));
    const numbers = results.map(r => Number(r.body.event.event_number));
    assert.equal(new Set(numbers).size, 15, 'no number issued twice');
    assert.equal(Math.min(...numbers), 2);
    const detail = await asJson(await json('GET', `/properties/${property.property_id}`));
    assert.equal(detail.body.property.events_count, 16, 'one property, sixteen events');
    assert.equal(detail.body.property.events[0].crownKey, `DUV-EVT-${run}-1-FC-001`);
});

test('verification and governance rules are enforced', async () => {
    const property = await makeProperty(`GOV-${run}-1`);
    const confirmed = await asJson(await json('POST', '/events', { propertyId: property.property_id, pillarCode: 'FC', caseReference: `C-${run}`, verificationStatus: 'CONFIRMED' }));
    assert.equal(confirmed.status, 400, 'CONFIRMED needs evidence');
    const unapproved = await asJson(await json('POST', '/events', { propertyId: property.property_id, pillarCode: 'BANKR', caseReference: `B-${run}` }));
    assert.equal(unapproved.status, 400, 'unapproved pillar is blocked');
    const { rows: [{ count }] } = await pool.query("SELECT count(*)::int FROM ref.pillars WHERE production_enabled");
    assert.equal(count, 29, 'exactly the 29 guide pillars are live');
});

test('a lead is saved before its property is known and keeps its first source', async () => {
    const created = await asJson(await json('POST', '/leads', { name: `Seller ${run}`, phone: '9045550100', address: '1 Pending Rd', source: 'Facebook' }));
    assert.equal(created.status, 201);
    assert.equal(created.body.source_code, 'FB', 'source is not collapsed to MAIL or OTHER');
    assert.equal(created.body.crownKey, 'Property pending');
    const leadId = created.body.lead_id;

    const touch = await asJson(await json('POST', `/leads/${leadId}/touchpoints`, { contactMethod: 'WHATSAPP', platformCode: 'WA' }));
    assert.equal(touch.status, 201);
    const { rows: [lead] } = await pool.query('SELECT first_source_code FROM core.leads WHERE lead_id = $1', [leadId]);
    assert.equal(lead.first_source_code, 'FB');
    const { rows: [{ count }] } = await pool.query('SELECT count(*)::int FROM core.attribution_touchpoints WHERE lead_id = $1', [leadId]);
    assert.equal(count, 2);
    await assert.rejects(() => pool.query("UPDATE core.leads SET first_source_code = 'MAIL' WHERE lead_id = $1", [leadId]), /immutable/);

    const bad = await asJson(await json('POST', '/leads', { name: 'X', source: 'not-a-source' }));
    assert.equal(bad.status, 400);
});

test('seller leads show no invented underwriting numbers', async () => {
    const { body } = await asJson(await json('GET', '/seller-leads'));
    const lead = body.leads.find(l => l.name === `Seller ${run}`);
    assert.ok(lead);
    assert.equal(lead.arv, null);
    assert.equal(lead.mao, null);
    assert.equal(lead.equity, null);
    assert.equal(lead.property_pending, true);
});

test('imports record per-row outcomes and reject bad rows without blocking good ones', async () => {
    const { status, body } = await asJson(await json('POST', '/imports', {
        countyCode: 'DUV', sourceSystem: `TEST-${run}`,
        records: [{ parcel: `IMP-${run}-1`, externalId: `TX-${run}-1`, pillarCode: 'TAX', amount: 1200 }, { parcel: '', externalId: 'missing-parcel' }]
    }));
    assert.equal(status, 201);
    assert.equal(body.created, 1);
    assert.equal(body.rejected, 1);
    const again = await asJson(await json('POST', '/imports', { countyCode: 'DUV', sourceSystem: `TEST-${run}`, records: [{ parcel: `IMP-${run}-1`, externalId: `TX-${run}-1`, pillarCode: 'TAX', amount: 1200 }] }));
    assert.equal(again.body.unchanged, 1, 'the same record imported twice is unchanged');
});

test('compliance gate evaluates real data and blocks suppressed contacts', async () => {
    const phone = `90455${Math.floor(10000 + Math.random() * 89999)}`;
    await json('POST', '/compliance/suppression', { type: 'PHONE', value: phone, reason: 'Owner requested no contact' });
    const { body } = await asJson(await json('POST', '/compliance/evaluate', { channel: 'CALL', recipientPhone: phone }));
    assert.equal(body.allowed, false);
    assert.equal(body.checks[0].passed, false);
    assert.match(body.checks[0].reason, /suppression/i);
    assert.ok(body.checks.every(c => c.passed === false || c.skipped || c.reason), 'every step carries a reason');
});

test('unconfigured carriers report failure instead of pretending to send', async () => {
    const { status, body } = await asJson(await json('POST', '/outreach-actions/emails/send', { email: 'someone@example.test', subject: 'Hi', body: 'Hello' }));
    assert.equal(status, 503);
    assert.equal(body.carrier.status, 'NOT_CONFIGURED');
});

test('settings and integration status are real, not canned', async () => {
    const { body } = await asJson(await json('GET', '/settings'));
    assert.equal(body.general.ein, '');
    assert.equal(body.underwriting.maoDiscount, null);
    const podio = body.integrations.find(i => /Podio/.test(i.name));
    assert.equal(podio.status, 'warn');
    assert.ok(!JSON.stringify(body).includes('rds.amazonaws.com'));
});

test('audit trail is append-only and attributed to the signed-in user', async () => {
    const { rows: [row] } = await pool.query("SELECT actor FROM audit.audit_events WHERE action = 'LEAD_CREATED' ORDER BY created_at DESC LIMIT 1");
    assert.equal(row.actor, 'Test Admin');
    await assert.rejects(() => pool.query("DELETE FROM audit.audit_events WHERE action = 'LEAD_CREATED'"), /append-only/);
});

test('contracts live in the deal funnel: create, assign a buyer, reject unknown ids, delete', async () => {
    const invalid = await asJson(await json('POST', '/contracts', { address: `${run} Oak`, seller: 'S' }));
    assert.equal(invalid.status, 400, 'a price is required');
    const created = await asJson(await json('POST', '/contracts', { address: `${run} Oak Ave`, seller: 'Seller A', buyPrice: 90000, city: 'Jacksonville', state: 'FL', zip: '32202' }));
    assert.equal(created.status, 201);
    const id = created.body.id;
    assert.equal((await asJson(await json('PATCH', `/contracts/${id}`, { buyer: 'Buyer B', status: 'Buyer Selected', fee: 15000 }))).status, 200);
    const list = await asJson(await json('GET', '/contracts'));
    const row = list.body.contracts.find(c => c.id === id);
    assert.equal(row.buyer, 'Buyer B');
    assert.equal(row.milestoneIndex, 9, 'selecting a buyer moves the deal to the buyer-chosen milestone');
    assert.ok(!row.titleAgency, 'no title company is invented');
    assert.equal((await json('PATCH', '/contracts/does-not-exist', {})).status, 404);
    assert.equal((await json('DELETE', `/contracts/${id}`)).status, 200);
});

test('a deal blast reports exactly what happened and never claims a send that did not occur', async () => {
    await pool.query("INSERT INTO crm.cash_buyers (id, full_name, email) VALUES ($1, 'Test Buyer', 'buyer@example.test') ON CONFLICT DO NOTHING", [`b-${run}`]);
    const { status, body } = await asJson(await json('POST', '/dispositions/blast', { address: `${run} Oak Ave` }));
    assert.equal(status, 502, 'no email transport is configured in tests');
    assert.equal(body.sent, 0);
    assert.ok(body.results.every(r => r.outcome !== 'SENT'));
    await pool.query('DELETE FROM crm.cash_buyers WHERE id = $1', [`b-${run}`]);
});

test('the unsigned-webhook transition switch is off by default, and a wrong secret is never accepted', async () => {
    const post = (url, headers = {}) => fetch(`${base}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: '', ...headers }, body: '{}' });
    assert.equal((await post('/webhooks/smrtphone')).status, 401, 'unsigned is rejected by default');
    process.env.WEBHOOK_ALLOW_UNSIGNED = 'true';
    try {
        assert.notEqual((await post('/webhooks/smrtphone')).status, 401, 'unsigned allowed while migrating');
        assert.equal((await post('/webhooks/smrtphone?secret=wrong')).status, 401, 'a wrong secret still fails');
    } finally {
        delete process.env.WEBHOOK_ALLOW_UNSIGNED;
    }
});

test('a lead whose Podio item was deleted is marked LOST with a reason, and live ones are left alone', async () => {
    const { PodioSyncService } = await import('../backend/src/services/podioSyncService.js');
    const mk = async (item, status) => {
        const { rows: [lead] } = await pool.query("INSERT INTO core.leads (first_source_code, source_detail, status) VALUES ('PODIO', 'Podio: test', $1) RETURNING lead_id", [status]);
        await pool.query("INSERT INTO crm.external_sync_map (internal_entity_type, internal_uuid, external_system, external_app_id, external_item_id, status) VALUES ('LEAD', $1, 'PODIO', 'app', $2, 'SYNCED')", [lead.lead_id, item]);
        return lead.lead_id;
    };
    const gone = await mk(`gone-${run}`, 'NEW');
    const alive = await mk(`alive-${run}`, 'NEW');
    const alreadyLost = await mk(`lost-${run}`, 'LOST');
    const changed = await PodioSyncService.markRemovedLeads([`alive-${run}`]);
    assert.ok(changed >= 1);
    const status = async id => (await pool.query('SELECT status, lost_reason FROM core.leads WHERE lead_id = $1', [id])).rows[0];
    assert.deepEqual(await status(gone), { status: 'LOST', lost_reason: 'Removed in Podio' });
    assert.equal((await status(alive)).status, 'NEW');
    assert.equal((await status(alreadyLost)).lost_reason, null, 'a lead that was already LOST is not touched again');
    const { rows: [h] } = await pool.query("SELECT count(*)::int n FROM crm.lead_stage_history WHERE lead_id = $1 AND reason = 'Item deleted in Podio'", [gone]);
    assert.equal(h.n, 1);
});

test('texts and emails hand off to Podio Feeds when no carrier is configured, and fail honestly when neither exists', async () => {
    const { DeliveryService } = await import('../backend/src/services/deliveryService.js');
    const { PodioSyncService } = await import('../backend/src/services/podioSyncService.js');
    const saved = {};
    const keys = ['PODIO_CLIENT_ID', 'PODIO_APP_TOKEN', 'PODIO_APP_ID', 'PODIO_FEEDS_APP_ID', 'PODIO_DELIVERS_MESSAGES', 'PODIO_EMAIL_VIA_LEADS', 'PODIO_TEXT_VIA_LEADS'];
    keys.forEach(k => { saved[k] = process.env[k]; delete process.env[k]; });
    const original = PodioSyncService.sendOutboundCommunication, originalLead = PodioSyncService.emailThroughLead, originalTextLead = PodioSyncService.textThroughLead;
    try {
        const none = await DeliveryService.text({ to: '+15555550100', message: 'hi' });
        assert.equal(none.success, false);
        keys.forEach(k => { process.env[k] = 'x'; });
        delete process.env.PODIO_DELIVERS_MESSAGES;
        // By default emails and texts go out through Podio's SEND EMAIL / SEND TEXT on the person's Lead.
        const leadCalls = [];
        PodioSyncService.emailThroughLead = async args => { leadCalls.push(args); return { success: true, provider: 'podio', status: 'SENT_BY_PODIO', itemId: 77 }; };
        const viaLead = await DeliveryService.email({ to: 'a@example.com', subject: 's', text: 'b' });
        assert.deepEqual([viaLead.success, viaLead.status, leadCalls[0]], [true, 'SENT_BY_PODIO', { to: 'a@example.com', subject: 's', body: 'b' }]);
        PodioSyncService.textThroughLead = async args => { leadCalls.push(args); return { success: true, provider: 'podio', status: 'SENT_BY_PODIO', itemId: 78 }; };
        const textViaLead = await DeliveryService.text({ to: '+15555550100', message: 'hi' });
        assert.deepEqual([textViaLead.success, textViaLead.itemId, leadCalls[1]], [true, 78, { to: '+15555550100', body: 'hi' }]);
        PodioSyncService.emailThroughLead = async () => { throw new Error('down'); };
        const down = await DeliveryService.email({ to: 'a@example.com', subject: 's', text: 'b' });
        assert.deepEqual([down.success, down.status], [false, 'PODIO_REFUSED']);
        process.env.PODIO_EMAIL_VIA_LEADS = 'false'; process.env.PODIO_TEXT_VIA_LEADS = 'false';
        assert.equal((await DeliveryService.text({ to: '+15555550100', message: 'hi' })).success, false, 'turned off, a text is not sent through Podio');
        const logOnly = await DeliveryService.email({ to: 'a@example.com', subject: 's', text: 'b' });
        assert.deepEqual([logOnly.success, logOnly.error], [false, 'Not sent. No email service is connected to HushHawk yet.'], 'Podio only records messages, so nothing is called sent');
        process.env.PODIO_DELIVERS_MESSAGES = 'true';
        const calls = [];
        PodioSyncService.sendOutboundCommunication = async args => { calls.push(args); return { itemId: 4242 }; };
        const text = await DeliveryService.text({ to: '+15555550100', message: 'hi' });
        assert.deepEqual([text.success, text.provider, text.status, text.itemId], [true, 'podio', 'HANDED_TO_PODIO', 4242]);
        const mail = await DeliveryService.email({ to: 'a@example.com', subject: 's', text: 'b' });
        assert.equal(mail.success, true);
        assert.deepEqual(calls.map(c => c.type), ['TEXT', 'EMAIL']);
        assert.ok(calls.every(c => c.recordLocally === false), 'the caller records the interaction, so Podio must not record a second one');
        PodioSyncService.sendOutboundCommunication = async () => { throw new Error('boom'); };
        const refused = await DeliveryService.text({ to: '+15555550100', message: 'hi' });
        assert.deepEqual([refused.success, refused.status], [false, 'PODIO_REFUSED']);
    } finally {
        PodioSyncService.sendOutboundCommunication = original; PodioSyncService.emailThroughLead = originalLead; PodioSyncService.textThroughLead = originalTextLead;
        keys.forEach(k => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });
    }
});

test('email through a Podio Lead: picks SEND EMAIL on the Lead, waits for Podio to record Success, refuses people who are not Leads', async () => {
    const { PodioSyncService } = await import('../backend/src/services/podioSyncService.js');
    const { PodioService } = await import('../backend/src/services/podioService.js');
    const realFetch = globalThis.fetch, realAuth = PodioService.authenticateApp, ids = [PodioSyncService.LEADS_APP_ID, PodioSyncService.FEEDS_APP_ID];
    PodioService.authenticateApp = async () => ({ access_token: 't' });
    PodioSyncService.LEADS_APP_ID = '30087410'; PodioSyncService.FEEDS_APP_ID = '30087421'; PodioSyncService._leadIndex = null;
    const lead = (id, email, contact, phone) => ({ item_id: id, fields: [{ field_id: 269571347, values: [{ value: email }] }, ...(phone ? [{ field_id: 269571346, values: [{ value: phone }] }] : []), ...(contact ? [{ field_id: 269571376, values: [{ value: { item_id: 9 } }] }] : [])] });
    const leads = [lead(1, 'Seller@Example.com', true, '+1 (904) 555-0111'), lead(2, 'nocontact@example.com', false)];
    let put = null, feedStatus = 'Success';
    const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
    globalThis.fetch = async (url, opts = {}) => {
        const u = String(url), ok = body => new Response(JSON.stringify(body));
        if (!u.startsWith('https://api.podio.com')) return realFetch(url, opts);
        if (u.endsWith('/item/app/30087410/filter/')) return ok({ items: leads });
        if (u.endsWith('/item/app/30087422/filter/')) return ok({ items: [{ fields: [{ label: 'smrtPhone Phone #', values: [{ value: '(904) 579-0065' }] }] }] });
        if (u.endsWith('/app/30087410')) return ok({ fields: [{ field_id: 277710413, config: { settings: { options: [{ id: 1, text: 'ellis@elitehomes1.com', status: 'active' }] } } }, { field_id: 277710414, config: { settings: { options: [{ id: 1, text: '+19043030775', status: 'active' }, { id: 2, text: '+19045790065', status: 'active' }] } } }] });
        const m = u.match(/\/item\/(\d+)$/);
        if (m && opts.method === 'PUT') { put = { id: Number(m[1]), ...JSON.parse(opts.body).fields }; return ok({}); }
        if (m) return ok(leads.find(l => l.item_id === Number(m[1])));
        if (u.endsWith('/item/app/30087421/filter/')) return ok({ items: put ? [{ item_id: 555, created_on: now(), fields: put[269571373] === 2
            ? [{ field_id: 269571545, values: [{ value: '+19045550111' }] }, { field_id: 269571546, values: [{ value: `<p>${put[269571372]}</p>` }] }, { field_id: 269571535, values: [{ value: { text: feedStatus } }] }, { field_id: 269571536, values: feedStatus === 'Error' ? [{ value: 'smrtPhone refused' }] : [] }]
            : [{ field_id: 269571555, values: [{ value: 'seller@example.com' }] }, { field_id: 269571556, values: [{ value: put[278561995] }] }, { field_id: 269571535, values: [{ value: { text: feedStatus } }] }] }] : [] });
        throw new Error('unexpected ' + u);
    };
    try {
        const sent = await PodioSyncService.emailThroughLead({ to: 'seller@example.com', subject: 'Your offer', body: 'Hi <you>\n\nSee you', pollMs: 5 });
        assert.deepEqual([sent.success, sent.status, sent.itemId, sent.leadItemId], [true, 'SENT_BY_PODIO', 555, 1]);
        assert.deepEqual([put.id, put[278561995], put[269571372], put[277710413], put[269571373]], [1, 'Your offer', '<p>Hi &lt;you&gt;</p><p>See you</p>', 1, 1]);
        const notLead = await PodioSyncService.emailThroughLead({ to: 'buyer@example.com', subject: 's', body: 'b' });
        assert.deepEqual([notLead.success, notLead.status], [false, 'NOT_A_PODIO_LEAD']);
        put = null;
        const noContact = await PodioSyncService.emailThroughLead({ to: 'nocontact@example.com', subject: 's', body: 'b' });
        assert.deepEqual([noContact.success, noContact.status, put], [false, 'NO_PODIO_CONTACT', null], 'nothing is written to a Lead Podio cannot send from');
        feedStatus = 'Pending';
        const slow = await PodioSyncService.emailThroughLead({ to: 'seller@example.com', subject: 'Later', body: 'b', waitMs: 20, pollMs: 5 });
        assert.deepEqual([slow.success, slow.status], [false, 'PODIO_NOT_CONFIRMED'], 'never called sent until Podio records Success');
        // Texts: found by phone number in any format, SEND TEXT from the team's number, confirmed the same way.
        feedStatus = 'Success';
        const text = await PodioSyncService.textThroughLead({ to: '904-555-0111', body: 'Hi Seller', pollMs: 5 });
        assert.deepEqual([text.success, text.status, put.id, put[269571372], put[277710414], put[269571373]], [true, 'SENT_BY_PODIO', 1, 'Hi Seller', 2, 2], 'sent from the smrtPhone number in Podio Settings');
        feedStatus = 'Error';
        const failed = await PodioSyncService.textThroughLead({ to: '+19045550111', body: 'Again', pollMs: 5 });
        assert.deepEqual([failed.success, failed.error], [false, 'Not sent. Podio tried and reported an error: smrtPhone refused.']);
        assert.equal((await PodioSyncService.textThroughLead({ to: '+19045550199', body: 'x' })).status, 'NOT_A_PODIO_LEAD');
        assert.equal((await PodioSyncService.textThroughLead({ to: '12', body: 'x' })).status, 'NO_ADDRESS');
    } finally {
        globalThis.fetch = realFetch; PodioService.authenticateApp = realAuth; [PodioSyncService.LEADS_APP_ID, PodioSyncService.FEEDS_APP_ID] = ids; PodioSyncService._leadIndex = null;
    }
});

test('parcel lookup accepts only an address-verified parcel', async () => {
    const { sameStreetAddress, ParcelLookupService, DOR_COUNTY_TO_CODE } = await import('../backend/src/services/parcelLookupService.js');
    assert.ok(sameStreetAddress('1636 W 36th St', '1636 W 36TH ST'));
    assert.ok(sameStreetAddress('1411 Wilcox St j', '1411 WILCOX ST'), 'a trailing unit letter is tolerated');
    assert.ok(sameStreetAddress('270 East 46th Street', '270 E 46TH ST'));
    assert.ok(!sameStreetAddress('10725 Meadowlea Dr', '10725 MEADOW LEA CIR N'), 'a different street is never accepted');
    assert.ok(!sameStreetAddress('1636 W 36th St', '1638 W 36TH ST'), 'a different number is never accepted');
    assert.ok(!sameStreetAddress('Maple Ave', 'MAPLE AVE'), 'no street number, no match');

    const realFetch = globalThis.fetch;
    const respond = body => ({ ok: true, status: 200, json: async () => body });
    const attrs = (id, addr, co = 26) => ({ attributes: { CO_NO: co, PARCEL_ID: id, PHY_ADDR1: addr, PHY_CITY: 'JACKSONVILLE', OWN_NAME: 'OWNER', DOR_UC: '001', JV: 100000 } });
    try {
        let features = [attrs('A1', '12 OAK ST'), attrs('B2', '14 OAK ST')];
        globalThis.fetch = async url => String(url).includes('geocoding') ? respond({ result: { addressMatches: [{ coordinates: { x: -81.7, y: 30.3 } }] } }) : respond({ features });
        const hit = await ParcelLookupService._resolve({ line1: '12 Oak St', city: 'Jacksonville', state: 'FL', zip: '32209' });
        assert.deepEqual([hit.found, hit.parcel.parcelId, hit.parcel.countyCode, hit.parcel.propertyType], [true, 'A1', 'DUV', 'Single Family']);
        features = [attrs('B2', '14 OAK ST')];
        const wrong = await ParcelLookupService._resolve({ line1: '12 Oak St', city: 'Jacksonville', state: 'FL' });
        assert.equal(wrong.found, false, 'a neighbouring parcel is not used');
        features = [attrs('A1', '12 OAK ST'), attrs('A2', '12 OAK ST')];
        const ambiguous = await ParcelLookupService._resolve({ line1: '12 Oak St', city: 'Jacksonville', state: 'FL' });
        assert.equal(ambiguous.found, false);
        assert.equal(ambiguous.ambiguous.length, 2);
        features = [attrs('Z9', '12 OAK ST', 99)];
        assert.equal((await ParcelLookupService._resolve({ line1: '12 Oak St', city: 'X', state: 'FL' })).found, false, 'counties HushHawk does not cover are ignored');
        globalThis.fetch = async () => { throw new Error('offline'); };
        const down = await ParcelLookupService._resolve({ line1: '12 Oak St', city: 'X', state: 'FL' });
        assert.deepEqual([down.found, down.retry], [false, true]);
    } finally { globalThis.fetch = realFetch; }
    assert.equal(DOR_COUNTY_TO_CODE[26], 'DUV');
});

test('a lead is linked to a property through the address in its conversation, and only when the parcel is verified', async () => {
    const { LeadLinkService } = await import('../backend/src/services/leadLinkService.js');
    const { ParcelLookupService } = await import('../backend/src/services/parcelLookupService.js');
    assert.deepEqual(LeadLinkService.parseStreet('2323 Soutel Dr d, Jacksonville, FL 32208, USA'), { line1: '2323 Soutel Dr d', city: 'Jacksonville', state: 'FL', zip: '32208' });
    assert.equal(LeadLinkService.parseStreet('Jacksonville Metro, FL'), null, 'a place name is not a street address');

    const email = `link-${run}@example.test`;
    const personId = crypto.randomUUID(); const leadId = crypto.randomUUID(); const threadId = `thr-${run}`;
    const street = `${900000 + Math.floor(Math.random() * 99999)} Linker Test Rd`;
    await pool.query("INSERT INTO core.people (person_id, full_name, primary_email) VALUES ($1, 'Link Test', $2)", [personId, email]);
    await pool.query("INSERT INTO core.leads (lead_id, person_id, first_source_code, source_detail, status) VALUES ($1, $2, 'PODIO', 'Podio: test', 'NEW')", [leadId, personId]);
    await pool.query("INSERT INTO core.conversation_desk_platforms (platform_id, name, color) VALUES ('email', 'Email Center', '#f5cf72') ON CONFLICT (platform_id) DO NOTHING");
    await pool.query("INSERT INTO core.conversation_desk_threads (id, platform_id, contact_name, contact_email, property_address, status) VALUES ($1, 'email', 'Link Test', $2, $3, 'OPEN')", [threadId, email, `${street}, Jacksonville, FL 32209, USA`]);

    const original = ParcelLookupService.resolve;
    try {
        ParcelLookupService.resolve = async () => ({ found: false, reason: 'No parcel near this address has a matching recorded street address.' });
        const miss = await LeadLinkService.linkFromConversations();
        assert.ok(miss.notFound.some(n => n.address.startsWith(street)));
        assert.equal((await pool.query('SELECT property_id FROM core.leads WHERE lead_id = $1', [leadId])).rows[0].property_id, null, 'an unverified address links nothing');
        await pool.query('DELETE FROM ops.kv_store WHERE key LIKE $1', ['parcel-lookup:thread:%']);

        ParcelLookupService.resolve = async parts => ({ found: true, parcel: { parcelId: `LNK${run}`.slice(0, 18), countyCode: 'DUV', propertyType: 'Single Family', justValue: 90000, legalDescription: 'TEST LEGAL', owner: 'TEST OWNER', source: 'test', verification: 'test', raw: { PARCEL_ID: `LNK${run}` }, situsAddress: parts.line1 } });
        const hit = await LeadLinkService.linkFromConversations();
        assert.ok(hit.leadsLinked >= 1);
        const { rows: [lead] } = await pool.query('SELECT l.property_id, p.address_line1 FROM core.leads l JOIN core.properties p USING (property_id) WHERE l.lead_id = $1', [leadId]);
        assert.equal(lead.address_line1, street);
        const { rows: [src] } = await pool.query('SELECT first_source_code FROM core.leads WHERE lead_id = $1', [leadId]);
        assert.equal(src.first_source_code, 'PODIO', 'linking never changes the first source');
    } finally { ParcelLookupService.resolve = original; }
});

test('Meta channels: signed webhooks only, deduplicated, first source kept, replies honest', async () => {
    process.env.META_APP_SECRET = 'meta-test-secret'; process.env.META_VERIFY_TOKEN = 'meta-verify';
    delete process.env.META_PAGE_ACCESS_TOKEN; delete process.env.WHATSAPP_ACCESS_TOKEN; delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    const noAuth = { authorization: '' };
    const sign = raw => `sha256=${crypto.createHmac('sha256', process.env.META_APP_SECRET).update(raw).digest('hex')}`;
    const post = (payload, signature) => { const raw = JSON.stringify(payload); return fetch(`${base}/webhooks/meta`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...noAuth, ...(signature === undefined ? { 'x-hub-signature-256': sign(raw) } : signature ? { 'x-hub-signature-256': signature } : {}) }, body: raw }); };

    const good = await fetch(`${base}/webhooks/meta?hub.mode=subscribe&hub.verify_token=meta-verify&hub.challenge=12345`, { headers: noAuth });
    assert.deepEqual([good.status, await good.text()], [200, '12345']);
    assert.equal((await fetch(`${base}/webhooks/meta?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1`, { headers: noAuth })).status, 403);

    const psid = `psid-${run}`; const mid = `mid-${run}`;
    const payload = { object: 'page', entry: [{ id: 'page', messaging: [{ sender: { id: psid }, recipient: { id: 'page' }, timestamp: Date.now(), message: { mid, text: 'Hi, do you buy houses?' } }] }] };
    assert.equal((await post(payload, 'sha256=bad')).status, 401, 'a wrong signature is refused');
    assert.equal((await post(payload, null)).status, 401, 'no signature is refused');
    const ok = await asJson(await post(payload));
    assert.deepEqual([ok.status, ok.body.messages], [200, 1]);
    const again = await asJson(await post(payload));
    assert.equal(again.body.messages, 0, 'the same message delivered twice is stored once');
    const echo = await asJson(await post({ object: 'page', entry: [{ messaging: [{ sender: { id: 'page' }, message: { mid: `e-${run}`, text: 'ours', is_echo: true } }] }] }));
    assert.equal(echo.body.messages, 0, 'our own echoed messages are not stored as inbound');

    const { rows: [thread] } = await pool.query('SELECT * FROM core.conversation_desk_threads WHERE id = $1', [`messenger:${psid}`]);
    assert.equal(thread.platform_id, 'messenger'); assert.equal(thread.unread_count, 1); assert.equal(thread.property_city, null, 'no invented city');
    const { rows: [lead] } = await pool.query("SELECT first_source_code FROM core.leads WHERE lead_id IN (SELECT lead_id FROM core.leads WHERE source_detail = 'Messenger message' AND metadata->>'externalId' = $1)", [psid]);
    assert.equal(lead.first_source_code, 'FB');

    // WhatsApp from a number that already belongs to a lead: the lead keeps its original first source
    const phone = `1904${Math.floor(1000000 + Math.random() * 8999999)}`;
    const pid = crypto.randomUUID(); const lid = crypto.randomUUID();
    await pool.query("INSERT INTO core.people (person_id, full_name, primary_phone) VALUES ($1, 'Existing Seller', $2)", [pid, `+${phone}`]);
    await pool.query("INSERT INTO core.leads (lead_id, person_id, first_source_code, source_detail, status) VALUES ($1, $2, 'PODIO', 'Podio: test', 'NEW')", [lid, pid]);
    const wa = await asJson(await post({ object: 'whatsapp_business_account', entry: [{ changes: [{ value: { contacts: [{ wa_id: phone, profile: { name: 'Existing Seller' } }], messages: [{ from: phone, id: `wamid-${run}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'Is the offer still open?' } }] } }] }] }));
    assert.equal(wa.body.messages, 1);
    const { rows: leadsForPhone } = await pool.query("SELECT l.first_source_code FROM core.leads l JOIN core.people p USING (person_id) WHERE right(regexp_replace(p.primary_phone, '\\D', '', 'g'), 10) = right($1, 10)", [phone]);
    assert.deepEqual(leadsForPhone.map(r => r.first_source_code), ['PODIO'], 'no duplicate lead, first source unchanged');

    // replies
    const { MetaService } = await import('../backend/src/services/metaService.js');
    const none = await MetaService.sendToThread(`messenger:${psid}`, 'hello');
    assert.deepEqual([none.success, none.status], [false, 'NOT_CONFIGURED']);
    process.env.META_PAGE_ACCESS_TOKEN = 'page-token';
    const realFetch = globalThis.fetch; let sent;
    try {
        globalThis.fetch = async (url, init) => { sent = { url: String(url), body: JSON.parse(init.body) }; return { ok: true, status: 200, json: async () => ({ message_id: 'm_1' }) }; };
        const ok2 = await MetaService.sendToThread(`messenger:${psid}`, 'hello');
        assert.deepEqual([ok2.success, ok2.messageId, sent.body.recipient.id, sent.body.message.text], [true, 'm_1', psid, 'hello']);
        globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'Outside the allowed window' } }) });
        const refused = await MetaService.sendToThread(`messenger:${psid}`, 'hello');
        assert.deepEqual([refused.success, refused.error], [false, 'Outside the allowed window']);
    } finally { globalThis.fetch = realFetch; delete process.env.META_PAGE_ACCESS_TOKEN; }
    delete process.env.META_APP_SECRET;
    assert.equal((await post(payload, 'sha256=anything')).status, 503, 'without an app secret the webhook fails closed');
});

test('leads are classified from evidence, a person\'s choice sticks, and non-sellers stay out of the seller count', async () => {
    const { classifyLead, LeadClassifierService } = await import('../backend/src/services/leadClassifierService.js');
    const internalDomains = ['elitehomes1.com'];
    const k = o => classifyLead({ internalDomains, source: 'EML', ...o }).kind;
    assert.equal(k({ email: 'team@elitehomes1.com', name: 'Someone' }), 'INTERNAL');
    assert.equal(k({ email: 'a@gmail.com', name: 'Darren Test' }), 'INTERNAL', 'a test record');
    assert.equal(k({ email: 'noreply@mycusthelp.net' }), 'AUTOMATED');
    assert.equal(k({ email: 'dse_na4@docusign.net' }), 'AUTOMATED');
    assert.equal(k({ email: 'x@titleamerica.us' }), 'BUSINESS', 'company domain, email only');
    assert.equal(k({ email: 'person@gmail.com' }), 'NEEDS_REVIEW', 'a personal address proves nothing either way');
    assert.equal(k({ email: 'x@titleamerica.us', status: 'CONTRACT' }), 'SELLER', 'the team worked it');
    assert.equal(k({ email: 'x@titleamerica.us', hasProperty: true }), 'SELLER', 'it has a property');
    assert.equal(k({ email: 'x@y.com', source: 'COLD', phone: '+19045550123' }), 'SELLER');

    const mk = async (email, source) => {
        const personId = crypto.randomUUID(); const leadId = crypto.randomUUID();
        await pool.query('INSERT INTO core.people (person_id, full_name, primary_email) VALUES ($1, $2, $3)', [personId, 'Kind Probe', email]);
        await pool.query("INSERT INTO core.leads (lead_id, person_id, first_source_code, source_detail, status) VALUES ($1, $2, $3, 'test', 'NEW')", [leadId, personId, source]);
        return leadId;
    };
    const robot = await mk(`noreply-${run}@docusign.net`, 'EML');
    const unknown = await mk(`maybe-${run}@gmail.com`, 'EML');
    await LeadClassifierService.classifyAll();
    const kind = async id => (await pool.query('SELECT lead_kind, lead_kind_set_by FROM core.leads WHERE lead_id = $1', [id])).rows[0];
    assert.equal((await kind(robot)).lead_kind, 'AUTOMATED');
    assert.equal((await kind(unknown)).lead_kind, 'NEEDS_REVIEW');

    const before = (await asJson(await json('GET', '/dashboard/metrics', undefined, auth.headers))).body;
    await LeadClassifierService.setKind({ leadId: unknown, kind: 'BUSINESS', reason: 'A vendor, checked by hand', actor: 'Tester' });
    await LeadClassifierService.classifyAll();
    assert.deepEqual(await kind(unknown), { lead_kind: 'BUSINESS', lead_kind_set_by: 'Tester' }, 'rules never override a person');
    const bad = await asJson(await json('PATCH', `/leads/${unknown}/kind`, { kind: 'WIZARD' }, auth.headers));
    assert.equal(bad.status, 400);
    const { rows: [counted] } = await pool.query("SELECT count(*)::int n FROM core.leads WHERE lead_kind IN ('SELLER','NEEDS_REVIEW')");
    const { rows: [all] } = await pool.query('SELECT count(*)::int n FROM core.leads');
    assert.ok(counted.n < all.n, 'non-sellers exist and are excluded from the seller count');
    const sellerLeads = (await asJson(await json('GET', '/seller-leads', undefined, auth.headers))).body.leads;
    const row = sellerLeads.find(l => l.id === robot);
    assert.equal(row.leadKind, 'AUTOMATED', 'non-sellers are marked, not silently dropped');
});

test('county roll events: Absentee and Out-of-State follow the approved rules, link to the roll as evidence, and resolve when the roll changes', async () => {
    const { CountyRollService, rollConditions } = await import('../backend/src/services/countyRollService.js');
    const { ParcelLookupService } = await import('../backend/src/services/parcelLookupService.js');
    assert.deepEqual([rollConditions({ PHY_ZIPCD: 32209, OWN_ZIPCD: 32209, OWN_STATE: 'FL' }).ABS, rollConditions({ PHY_ZIPCD: 32209, OWN_ZIPCD: 32209, OWN_STATE: 'FL' }).OOS], [false, false]);
    assert.deepEqual([rollConditions({ PHY_ZIPCD: 32209, OWN_ZIPCD: 33101, OWN_STATE: 'FL' }).ABS, rollConditions({ PHY_ZIPCD: 32209, OWN_ZIPCD: 33101, OWN_STATE: 'FL' }).OOS], [true, false]);
    assert.deepEqual([rollConditions({ PHY_ZIPCD: 32209, OWN_ZIPCD: 10003, OWN_STATE: 'NY' }).ABS, rollConditions({ PHY_ZIPCD: 32209, OWN_ZIPCD: 10003, OWN_STATE: 'NY' }).OOS], [true, true]);
    assert.deepEqual([rollConditions({ PHY_ZIPCD: 32209 }).ABS, rollConditions({ PHY_ZIPCD: 32209 }).OOS], [false, false], 'a missing owner address proves nothing');

    const parcel = `ROLL${run}`;
    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const { rows: [prop] } = await pool.query(
        `INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, state_code, metadata) VALUES ($1, $2, $2, '1 Roll Test St', 'FL', '{"parcel_source":"test"}'::jsonb) RETURNING property_id`, [county.county_id, parcel]);
    const original = ParcelLookupService.fetchRollRecord;
    const status = async code => (await pool.query('SELECT event_status, verification_status FROM core.pillar_events WHERE property_id = $1 AND pillar_code = $2', [prop.property_id, code])).rows;
    try {
        ParcelLookupService.fetchRollRecord = async () => ({ PARCEL_ID: parcel, PHY_ZIPCD: 32209, OWN_NAME: 'ROLL OWNER', OWN_ADDR1: '25 UNION SQ', OWN_CITY: 'NEW YORK', OWN_STATE: 'NY', OWN_ZIPCD: 10003, JV: 50000, ASMNT_YR: 2026 });
        const first = await CountyRollService.refreshAll();
        assert.equal(first.eventsCreated >= 2, true);
        assert.deepEqual(await status('ABS'), [{ event_status: 'OPEN', verification_status: 'CONFIRMED' }]);
        assert.deepEqual(await status('OOS'), [{ event_status: 'OPEN', verification_status: 'CONFIRMED' }]);
        const { rows: [ev] } = await pool.query("SELECT count(*)::int n FROM rel.event_evidence ee JOIN core.pillar_events e USING (event_id) WHERE e.property_id = $1", [prop.property_id]);
        assert.ok(ev.n >= 2, 'each event links to the roll record');
        const again = await CountyRollService.refreshAll();
        assert.equal(again.eventsCreated, 0, 'running again creates nothing new');
        ParcelLookupService.fetchRollRecord = async () => ({ PARCEL_ID: parcel, PHY_ZIPCD: 32209, OWN_NAME: 'ROLL OWNER', OWN_ADDR1: '1 ROLL TEST ST', OWN_CITY: 'JACKSONVILLE', OWN_STATE: 'FL', OWN_ZIPCD: 32209, JV: 50000, ASMNT_YR: 2026 });
        const resolved = await CountyRollService.refreshAll();
        assert.equal(resolved.eventsResolved >= 2, true);
        assert.deepEqual(await status('ABS'), [{ event_status: 'RESOLVED', verification_status: 'CONFIRMED' }], 'the event is resolved, not deleted');
        const { rows: [numbers] } = await pool.query("SELECT count(*)::int n FROM core.pillar_events WHERE property_id = $1", [prop.property_id]);
        assert.equal(numbers.n, 2);
    } finally { ParcelLookupService.fetchRollRecord = original; }
});

test('a role can only use the parts of the API its sections allow; administrators can use all', async () => {
    const { RbacService } = await import('../backend/src/services/rbacService.js');
    const { sectionsFor } = await import('../backend/src/middleware/auth.js');
    const { rows: [role] } = await pool.query("SELECT role_id, permissions FROM core.roles WHERE role_key = 'DIRECT_MAIL_SPECIALIST'");
    assert.ok(role.permissions.includes('/direct-mail') && !role.permissions.includes('/seller-leads'), 'fixture: the role is narrow');
    const email = `dm-${run.toLowerCase()}@example.test`; const password = `pw-${crypto.randomUUID()}`;
    await pool.query(`INSERT INTO core.users (full_name, email, role, status, custom_role_id, password_hash) VALUES ('Mail Only', $1, 'DIRECT_MAIL_SPECIALIST', 'ACTIVE', $2, crypt($3, gen_salt('bf', 10)))`, [email, role.role_id, password]);
    const { token } = await RbacService.authenticate({ email, password });
    const as = path => fetch(`${base}${path}`, { headers: { authorization: `Bearer ${token}` } }).then(r => r.status);
    assert.equal(await as('/direct-mail'), 200);
    assert.equal(await as('/dashboard/metrics'), 200, 'shared pages stay open');
    assert.equal(await as('/health'), 200);
    for (const path of ['/vault/files', '/buyers', '/team', '/contracts', '/connectors', '/marketing', '/dispositions', '/skip-tracing', '/audit/logs', '/imports']) assert.equal(await as(path), 403, `${path} is closed to this role`);
    // The dashboard shows lead and property lists, so a role that has the Home section keeps those two areas.
    assert.ok(role.permissions.includes('/home') && sectionsFor('/seller-leads').includes('/home'));
    assert.equal((await fetch(`${base}/seller-leads`)).status, 200, 'the administrator (default test session) is not restricted');
    assert.equal(sectionsFor('/notifications'), null);
});

test('sign-in is locked per account after repeated failures, and security headers and log redaction are in place', async () => {
    const { clearLoginFailures } = await import('../backend/src/middleware/auth.js');
    const { redactUrl, securityHeaders, sanitizeServerErrors } = await import('../backend/src/middleware/hardening.js');
    const email = `lock-${run.toLowerCase()}@example.test`;
    const attempt = pw => fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: '' }, body: JSON.stringify({ email, password: pw }) }).then(r => r.status);
    for (let i = 0; i < 5; i++) assert.equal(await attempt('wrong'), 401);
    assert.equal(await attempt('wrong'), 429, 'the sixth attempt is locked out');
    clearLoginFailures(email);
    assert.equal(await attempt('wrong'), 401, 'a different account is not affected, and clearing releases the lock');
    clearLoginFailures(email);

    assert.equal(redactUrl('/api/v1/webhooks/podio?secret=abc123&x=1'), '/api/v1/webhooks/podio?secret=[redacted]&x=1');
    assert.equal(redactUrl('/api/v1/webhooks/meta?hub.mode=subscribe&hub.verify_token=zzz'), '/api/v1/webhooks/meta?hub.mode=subscribe&hub.verify_token=[redacted]');
    const headers = {}; securityHeaders({}, { set: h => Object.assign(headers, h) }, () => {});
    assert.equal(headers['X-Content-Type-Options'], 'nosniff'); assert.equal(headers['X-Frame-Options'], 'DENY');

    const previous = process.env.NODE_ENV; process.env.NODE_ENV = 'production';
    try {
        let sent; const res = { statusCode: 500, json: b => { sent = b; return res; } };
        sanitizeServerErrors({ method: 'GET', originalUrl: '/x?secret=s' }, res, () => {});
        res.json({ error: 'relation "core.secret_table" does not exist' });
        assert.match(sent.error, /^Something went wrong on the server\. Reference [0-9a-f]{8}\.$/);
        res.statusCode = 400; res.json({ error: 'Name is required' });
        assert.equal(sent.error, 'Name is required', 'deliberate messages are untouched');
    } finally { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; }
});

test('desk channels report whether messages can really arrive', async () => {
    const { LeadDeskService } = await import('../backend/src/services/leadDeskService.js');
    const keys = ['PODIO_CLIENT_ID', 'PODIO_APP_TOKEN', 'PODIO_FEEDS_APP_ID', 'META_APP_SECRET', 'META_VERIFY_TOKEN', 'META_PAGE_ACCESS_TOKEN', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'];
    const saved = Object.fromEntries(keys.map(k => [k, process.env[k]])); keys.forEach(k => delete process.env[k]);
    try {
        assert.equal(LeadDeskService.connectionFor('email').status, 'NOT_CONNECTED');
        assert.equal(LeadDeskService.connectionFor('messenger').status, 'NOT_CONNECTED');
        assert.equal(LeadDeskService.connectionFor('zillow').status, 'NOT_AVAILABLE');
        assert.equal(LeadDeskService.connectionFor('sms').status, 'NOT_AVAILABLE');
        ['PODIO_CLIENT_ID', 'PODIO_APP_TOKEN', 'PODIO_FEEDS_APP_ID'].forEach(k => { process.env[k] = 'x'; });
        assert.deepEqual(['email', 'podio', 'smrtphone'].map(p => LeadDeskService.connectionFor(p).status), ['CONNECTED', 'CONNECTED', 'CONNECTED']);
        Object.assign(process.env, { META_APP_SECRET: 's', META_VERIFY_TOKEN: 'v', META_PAGE_ACCESS_TOKEN: 't' });
        assert.deepEqual(['messenger', 'instagram', 'facebook', 'whatsapp'].map(p => LeadDeskService.connectionFor(p).status), ['CONNECTED', 'CONNECTED', 'CONNECTED', 'NOT_CONNECTED']);
        const { status, body } = await asJson(await json('GET', '/lead-desk/platforms'));
        assert.equal(status, 200);
        assert.ok(body.platforms.every(p => p.connection && ['CONNECTED', 'NOT_CONNECTED', 'NOT_AVAILABLE'].includes(p.connection.status)));
    } finally { keys.forEach(k => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }); }
});

test('the dashboard seller count explains itself against the total number of contacts', async () => {
    const { status, body } = await asJson(await json('GET', '/dashboard/metrics'));
    assert.equal(status, 200);
    const card = body.metrics.find(m => m.label === 'Total Seller Leads');
    const { rows: [n] } = await pool.query("SELECT count(*)::int everyone, count(*) FILTER (WHERE lead_kind IN ('SELLER','NEEDS_REVIEW'))::int sellers FROM core.leads");
    assert.equal(card.value, String(n.sellers));
    assert.equal(card.note, `of ${n.everyone} contacts · ${n.everyone - n.sellers} not sellers`);
    assert.match(card.help, /business contacts/);
});

test('health reports stale syncs and overdue backups, and repeated job failures raise one alert', async () => {
    const { HealthService } = await import('../backend/src/services/healthService.js');
    const { AlertService } = await import('../backend/src/services/alertService.js');
    const keys = ['PODIO_CLIENT_ID', 'PODIO_APP_TOKEN', 'PODIO_SYNC_INTERVAL_MIN', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'];
    const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
    try {
        keys.forEach(k => delete process.env[k]);
        let c = await HealthService.checks();
        assert.deepEqual([c.podioSync, c.backup, c.degraded], ['NOT_CONFIGURED', 'NOT_CONFIGURED', false]);
        Object.assign(process.env, { PODIO_CLIENT_ID: 'x', PODIO_APP_TOKEN: 'x', PODIO_SYNC_INTERVAL_MIN: '10', AWS_ACCESS_KEY_ID: 'x', AWS_SECRET_ACCESS_KEY: 'x' });
        await pool.query("DELETE FROM ops.kv_store WHERE key IN ('sync:podio', 'backup:last')");
        c = await HealthService.checks();
        assert.deepEqual([c.podioSync, c.backup, c.degraded], ['WAITING', 'WAITING', false]);
        await HealthService.recordSync('podio', true);
        await pool.query(`INSERT INTO ops.kv_store (key, value) VALUES ('backup:last', $1::jsonb)`, [JSON.stringify({ at: new Date().toISOString() })]);
        c = await HealthService.checks();
        assert.deepEqual([c.podioSync, c.backup, c.degraded], ['OK', 'OK', false]);
        await pool.query("UPDATE ops.kv_store SET value = jsonb_set(value, '{at}', to_jsonb(now() - interval '2 hours')::jsonb) WHERE key = 'sync:podio'");
        await pool.query("UPDATE ops.kv_store SET value = jsonb_set(value, '{at}', to_jsonb(now() - interval '2 days')::jsonb) WHERE key = 'backup:last'");
        c = await HealthService.checks();
        assert.deepEqual([c.podioSync, c.backup, c.degraded], ['STALE', 'OVERDUE', true]);
        await HealthService.recordSync('podio', false, new Error('token rejected'));
        assert.equal((await HealthService.checks()).podioSync, 'FAILING');
        const health = await asJson(await json('GET', '/health'));
        assert.equal(health.status, 200); assert.equal(typeof health.body.degraded, 'boolean'); assert.ok(health.body.checks);
    } finally {
        keys.forEach(k => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });
        await pool.query("DELETE FROM ops.kv_store WHERE key IN ('sync:podio', 'backup:last')");
    }

    await pool.query("DELETE FROM ops.kv_store WHERE key = 'alert:job:probe'");
    const before = (await pool.query("SELECT count(*)::int n FROM ops.notifications WHERE title = 'Automatic task failing: probe'")).rows[0].n;
    await AlertService.jobResult('probe', new Error('one')); await AlertService.jobResult('probe', new Error('two'));
    assert.equal((await pool.query("SELECT count(*)::int n FROM ops.notifications WHERE title = 'Automatic task failing: probe'")).rows[0].n, before, 'two failures are not yet an alert');
    await AlertService.jobResult('probe', new Error('three')); await AlertService.jobResult('probe', new Error('four'));
    assert.equal((await pool.query("SELECT count(*)::int n FROM ops.notifications WHERE title = 'Automatic task failing: probe'")).rows[0].n, before + 1, 'the third failure alerts once, not on every failure');
    await AlertService.jobResult('probe', null);
});

test('opt-out replies and imported lists fill the do-not-contact list, and the outbound gate blocks those people', async () => {
    const { isOptOutMessage, ComplianceService } = await import('../backend/src/services/complianceService.js');
    for (const t of ['STOP', 'stop.', 'Unsubscribe', 'Please stop texting me', 'do not call me again', 'Remove me from your list', 'QUIT']) assert.equal(isOptOutMessage(t, 'TEXT'), true, t);
    for (const t of ['Can you stop by tomorrow?', 'What is the end date?', 'I want to cancel the appointment time and move it', 'Yes, interested', '']) assert.equal(isOptOutMessage(t, 'TEXT'), false, t);
    assert.equal(isOptOutMessage('STOP', 'EMAIL'), false, 'a bare keyword is only a text opt-out');
    assert.equal(isOptOutMessage('Footer: to unsubscribe click here. View in browser.', 'EMAIL'), false, 'a newsletter footer is not an opt-out');
    assert.equal(isOptOutMessage('Please unsubscribe me from this list', 'EMAIL'), true);

    const phone = `904${Math.floor(1000000 + Math.random() * 8999999)}`;
    assert.equal(await ComplianceService.recordOptOut({ phone: `+1${phone}`, text: 'STOP' }), 1);
    assert.equal(await ComplianceService.recordOptOut({ phone, text: 'STOP' }), 0, 'the same number is not listed twice');
    const gate = await ComplianceService.evaluateOutboundRequest({ channel: 'TEXT', recipientPhone: phone });
    assert.equal(gate.checks.find(c => c.step === 1).passed, false, 'a 10-digit number matches the stored +1 number');

    const listed = `904${Math.floor(1000000 + Math.random() * 8999999)}`;
    const result = await ComplianceService.importSuppression({ entries: [listed, `(${listed.slice(0, 3)}) ${listed.slice(3, 6)}-${listed.slice(6)}`, 'person@example.test', 'not a number', '123'], reason: 'National Do Not Call registry, test file', actor: 'Tester' });
    assert.deepEqual([result.added, result.alreadyListed, result.rejected.length], [2, 1, 2]);
    const viaApi = await asJson(await json('POST', '/compliance/suppression/import', { text: `${listed}\n905${listed.slice(3)}`, reason: 'second file' }));
    assert.equal(viaApi.status, 201); assert.deepEqual([viaApi.body.added, viaApi.body.alreadyListed], [1, 1]);
    assert.equal((await asJson(await json('POST', '/compliance/suppression/import', { entries: [listed] }))).status, 400, 'a reason is required');
});

test('comparable sales estimate an ARV only from enough similar recent qualified sales', async () => {
    const { ParcelLookupService } = await import('../backend/src/services/parcelLookupService.js');
    const realFetch = globalThis.fetch;
    const now = new Date(Date.UTC(2026, 10, 18));
    const sale = (id, price, sqft, extra = {}) => ({ attributes: { CO_NO: 26, PARCEL_ID: id, PHY_ADDR1: `${id} TEST ST`, PHY_ZIPCD: 32209, DOR_UC: '001', TOT_LVG_AR: sqft, ACT_YR_BLT: 1980, SALE_PRC1: price, SALE_YR1: 2026, SALE_MO1: '03', QUAL_CD1: '01', VI_CD1: 'I', ...extra } });
    try {
        let features = [sale('A', 100000, 1000), sale('B', 120000, 1000), sale('C', 140000, 1000), sale('D', 90000, 1000, { QUAL_CD1: '11' }), sale('E', 500000, 1000, { DOR_UC: '004' }),
            sale('F', 110000, 1000, { SALE_YR1: 2024 }), sale('G', 110000, 2500), sale('SELF', 120000, 1000), sale('H', 15000, 1000), sale('I', 110000, 1000, { VI_CD1: 'V' })];
        globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ features }) });
        const base = { lat: 30.3, lon: -81.7, countyCode: 'DUV', useCode: '001', sqft: 1000, parcelId: 'SELF', now };
        const result = await ParcelLookupService.fetchComps(base);
        assert.deepEqual(result.comps.map(c => c.parcelId).sort(), ['A', 'B', 'C'], 'unqualified, other use, old, wrong size, tiny, vacant and the subject itself are excluded');
        assert.equal(result.estimate.arv, 120000); assert.equal(result.estimate.count, 3); assert.equal(result.estimate.medianPricePerSqft, 120);
        features = features.slice(0, 2);
        const few = await ParcelLookupService.fetchComps(base);
        assert.equal(few.estimate, null, 'two comparables are not enough to estimate'); assert.match(few.reason, /at least 3/);
        const noSqft = await ParcelLookupService.fetchComps({ ...base, sqft: 0 });
        assert.equal(noSqft.estimate, null); assert.match(noSqft.reason, /living area/);
        assert.equal((await ParcelLookupService.fetchComps({ ...base, countyCode: 'XXX' })).estimate, null);
    } finally { globalThis.fetch = realFetch; }
});

test('desk threads carry no invented score or place, and the property card shows only recorded facts', async () => {
    const { LeadDeskService } = await import('../backend/src/services/leadDeskService.js');
    await pool.query("INSERT INTO core.conversation_desk_platforms (platform_id, name, color) VALUES ('podio', 'Podio', '#2686cc') ON CONFLICT (platform_id) DO NOTHING");
    const id = `thr-nodefault-${run}`;
    await pool.query("INSERT INTO core.conversation_desk_threads (id, platform_id, contact_name, property_address) VALUES ($1, 'podio', 'No Defaults', '')", [id]);
    const { rows: [t] } = await pool.query('SELECT lead_score, property_city, property_zip, status FROM core.conversation_desk_threads WHERE id = $1', [id]);
    assert.deepEqual([t.lead_score, t.property_city, t.property_zip, t.status].map(v => v ?? null), [null, null, null, 'Open']);
    const unlinked = await LeadDeskService.getThreadDetail(id);
    assert.equal(unlinked.propertyFacts, ''); assert.equal(unlinked.leadScore, null);

    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const { rows: [prop] } = await pool.query(
        `INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, state_code, property_type, assessed_value, metadata) VALUES ($1, $2, $2, '5 Facts St', 'FL', 'Single Family', 91234, '{"living_area_sqft":1063,"year_built":1950}'::jsonb) RETURNING property_id`, [county.county_id, `FACTS${run}`]);
    await pool.query('UPDATE core.conversation_desk_threads SET property_id = $2 WHERE id = $1', [id, prop.property_id]);
    const linked = await LeadDeskService.getThreadDetail(id);
    assert.equal(linked.propertyFacts, 'Single Family • 1,063 sqft • Built 1950 • County value $91,234');
    assert.equal(linked.propertyImage, null, 'no photo is invented');
});

test('county records show the county roll owner and only recorded distress, with no invented equity or fallbacks', async () => {
    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const parcel = `CTY${run}`;
    const { rows: [prop] } = await pool.query(
        `INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, city, postal_code, state_code, assessed_value, metadata)
         VALUES ($1, $2, $2, '9 County Rd', 'Jacksonville', '32209', 'FL', 80000, '{"county_owner_of_record":"ROLL OWNER","owner_mailing":"1 ELSEWHERE ST, TAMPA, FL, 33601"}'::jsonb) RETURNING property_id`, [county.county_id, parcel]);
    const { EventService } = await import('../backend/src/services/eventService.js');
    const { rows: [src] } = await pool.query("INSERT INTO raw.source_records (source_system, jurisdiction, source_external_id, payload, payload_hash, parser_version) VALUES ('TEST', 'Duval County', $1, '{}'::jsonb, $1, 't') RETURNING source_record_id", [parcel]);
    await EventService.recordPillarEvent({ propertyId: prop.property_id, pillarCode: 'ABS', externalEventId: `T:${parcel}`, verificationStatus: 'CONFIRMED', sourceRecordId: src.source_record_id, actor: 'Tester' });
    const { status, body } = await asJson(await json('GET', '/county-records'));
    assert.equal(status, 200);
    const rec = body.records.find(r => r.parcel === parcel);
    assert.deepEqual([rec.owner, rec.ownerType, rec.distress, rec.mailingAddress], ['ROLL OWNER', 'Absentee Owner', 'Absentee Owner', '1 ELSEWHERE ST, TAMPA, FL, 33601']);
    assert.deepEqual([rec.equity, rec.estimatedValue, rec.equityPercent], [null, null, null]);
    assert.ok(!body.records.some(r => (r.tags || []).includes('High Equity') || /High Equity/.test(r.distress || '')));
    const plain = body.records.find(r => r.owner === null);
    if (plain) assert.equal(plain.ownerType, null, 'no owner claim without a roll record');
});


test('CSV exports write missing values as empty, escape quotes and neutralise spreadsheet formulas', async () => {
    const { csvCell, toCsv } = await import('../src/extensions/elements/element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/csv.js');
    assert.equal(csvCell(null), ''); assert.equal(csvCell(undefined), '');
    assert.equal(csvCell('Jo "JJ" Smith'), '"Jo ""JJ"" Smith"');
    assert.equal(csvCell('=HYPERLINK("http://x")'), '"\'=HYPERLINK(""http://x"")"');
    assert.equal(csvCell('@cmd'), '"\'@cmd"');
    assert.equal(csvCell('-cmd'), '"\'-cmd"');
    assert.equal(csvCell('+19045550100'), '"+19045550100"', 'a phone number is left alone');
    assert.equal(csvCell('-5'), '"-5"', 'a negative number is left alone');
    assert.equal(csvCell(0), '"0"');
    assert.equal(toCsv(['A', 'B'], [['x', null], ['y', 'z']]), '"A","B"\r\n"x",\r\n"y","z"');
});

test('county records pushed to skip tracing are queued, exported for BatchLeads, and not counted as sellers', async () => {
    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const parcel = `SKQ${run}`;
    const { rows: [prop] } = await pool.query(
        `INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, city, postal_code, state_code) VALUES ($1, $2, $2, '7 Queue Ln', 'Jacksonville', '32210', 'FL') RETURNING property_id`, [county.county_id, parcel]);
    const pushed = await asJson(await json('POST', '/county-records/push-to-skip-trace', { recordIds: [prop.property_id] }));
    assert.equal(pushed.status, 200, JSON.stringify(pushed.body));
    const { status, body } = await asJson(await json('GET', '/skip-tracing/queue-export'));
    assert.equal(status, 200);
    const row = body.rows.find(r => r.parcel === parcel);
    assert.deepEqual([row.address, row.city, row.state, row.zip], ['7 Queue Ln', 'Jacksonville', 'FL', '32210']);
    assert.ok(row.county);
    assert.match(body.webhookUrl, /integrations\/batchleads\/webhook$/);
    const sellers = await asJson(await json('GET', '/seller-leads'));
    const queued = sellers.body.leads?.find?.(l => l.address === '7 Queue Ln') || (Array.isArray(sellers.body) ? sellers.body.find(l => l.address === '7 Queue Ln') : null);
    assert.ok(queued && queued.leadKind === 'AUTOMATED', 'a queued parcel is marked, so it is not counted as a seller lead');
    const batch = await json('POST', '/skip-tracing/batch');
    assert.equal(batch.status, 503);
});

test('incoming email: links are kept with their wording, text is complete, unsafe links are dropped', async () => {
    const { extractEmail, safeUrl } = await import('../backend/src/services/emailContent.js');

    // 1. plain text, no links
    assert.deepEqual(extractEmail('Hello there\nSecond line'), { text: 'Hello there\nSecond line', links: [], missing: 0 });
    // 2. one link in HTML, wording preserved
    let r = extractEmail('<p>Deal at <b>1382 Labelle St</b></p><p><a href="https://photos.example.com/deal/1">View property photos</a></p>');
    assert.deepEqual(r.links, [{ text: 'View property photos', url: 'https://photos.example.com/deal/1' }]);
    assert.match(r.text, /Deal at 1382 Labelle St\nView property photos/);
    // 3. several links, duplicates collapsed
    r = extractEmail('<a href="https://a.test/x">One</a> <a href=\'https://b.test/y\'>Two</a> <a href="https://a.test/x">One again</a>');
    assert.deepEqual(r.links.map(l => l.url), ['https://a.test/x', 'https://b.test/y']);
    // 4. a button made from a styled link, with nested markup
    r = extractEmail('<table><tr><td><a href="https://drive.test/f" style="padding:10px"><span><strong>VIEW PHOTOS</strong></span></a></td></tr></table>');
    assert.deepEqual(r.links, [{ text: 'VIEW PHOTOS', url: 'https://drive.test/f' }]);
    // 5. a linked image uses its alt text, or the site name when there is none
    r = extractEmail('<a href="https://img.test/a"><img src="x.png" alt="Front of house"></a><a href="https://www.img.test/b"><img src="y.png"></a>');
    assert.deepEqual(r.links.map(l => l.text), ['Front of house', 'img.test']);
    // 6. unsafe schemes are dropped, mail and phone links are not made clickable
    r = extractEmail('<a href="javascript:alert(1)">bad</a><a href="data:text/html,x">bad2</a><a href="file:///etc/passwd">bad3</a><a href="mailto:a@b.test">mail</a><a href="  JaVaScRiPt:alert(1)">bad4</a><a href="https://ok.test">ok</a>');
    assert.deepEqual(r.links.map(l => l.url), ['https://ok.test/']);
    assert.equal(safeUrl('java\nscript:alert(1)'), null);
    // scripts and styles never reach the text
    r = extractEmail('<style>.a{}</style><script>steal()</script><p>Visible</p>');
    assert.equal(r.text, 'Visible');
    // 7. a long tracking URL is kept whole
    const long = 'https://track.test/c?u=' + 'a'.repeat(300) + '&utm_source=email&x=1&amp;y=2';
    r = extractEmail(`<a href="${long}">Open listing</a>`);
    assert.equal(r.links[0].url, 'https://track.test/c?u=' + 'a'.repeat(300) + '&utm_source=email&x=1&y=2');
    assert.equal(r.links[0].text, 'Open listing');
    // senders that encode twice still give a working address, and a link shown both as a button and as text is listed once
    r = extractEmail('<a href="https://www.dropbox.com/scl/fo/x/y?rlkey=z&amp;amp;st=b&amp;amp;dl=0">https://www.dropbox.com/scl/fo/x/y?rlkey=z&amp;amp;st=b&amp;amp;dl=0</a>');
    assert.deepEqual(r.links, [{ text: 'dropbox.com', url: 'https://www.dropbox.com/scl/fo/x/y?rlkey=z&st=b&dl=0' }]);
    // text emails that write links as [address](address): the brackets go, the address stays once, and the words before it label the link
    r = extractEmail('Cash only.\nView Property Photos: [https://www.dropbox.com/scl/fo/a/b?rlkey=k&st=s&dl=0](https://www.dropbox.com/scl/fo/a/b?rlkey=k&st=s&dl=0)\nReply for access.');
    assert.equal(r.text, 'Cash only.\nView Property Photos: https://www.dropbox.com/scl/fo/a/b?rlkey=k&st=s&dl=0\nReply for access.');
    assert.deepEqual(r.links, [{ text: 'View Property Photos', url: 'https://www.dropbox.com/scl/fo/a/b?rlkey=k&st=s&dl=0' }]);
    r = extractEmail('See [the photos](https://share.test/x) and [https://b.test/y]');
    assert.equal(r.text, 'See the photos and https://b.test/y');
    assert.deepEqual(r.links.map(l => l.text), ['the photos', 'b.test']);
    // a label and its address split across two lines, and bold marks, as some deal emails arrive
    r = extractEmail('1. **$205k list** - [View Deal]\n(https://track.test/tr/cl/AbC_123-x?y=1)\nDone');
    assert.equal(r.text, '1. $205k list - View Deal\nDone');
    assert.deepEqual(r.links, [{ text: 'View Deal', url: 'https://track.test/tr/cl/AbC_123-x?y=1' }]);
    // links the import replaced with placeholders are reported as missing, never shown as a dead link
    r = extractEmail('View photos: [Dropbox link]. Also [See full address, photo gallery](link) and [Analyze a property →](link)');
    assert.equal(r.text, 'View photos: Dropbox link. Also See full address, photo gallery and Analyze a property →');
    assert.equal(r.missing, 3);
    assert.ok(r.links.every(l => l.missing && l.url === null));
    assert.equal(extractEmail('[click](javascript:alert(1))').links.filter(l => l.url).length, 0, 'an unsafe address is never kept');
    // 8. plain-text email with a written-out address
    r = extractEmail('Photos here: https://share.test/album/9.\nThanks');
    assert.deepEqual(r.links, [{ text: 'Photos here', url: 'https://share.test/album/9' }]);
});

test('Podio email feed items keep the full body and links, and an older cut-off message is updated', async () => {
    const { PodioSyncService } = await import('../backend/src/services/podioSyncService.js');
    const { PodioService } = await import('../backend/src/services/podioService.js');
    const itemId = 990000000 + (Date.now() % 1000000);
    const email = `link-test-${Date.now()}@example.test`;
    const html = `<p>${'Deal details. '.repeat(40)}</p><p><a href="https://photos.test/p?utm=1&amp;x=2">View property photos</a></p><a href="javascript:alert(1)">bad</a>`;
    const field = (label, value) => ({ label, values: [{ value }] });
    const item = { item_id: itemId, app_item_id: itemId, title: 'Link Test', created_on: new Date().toISOString(),
        fields: [field('Mode', { text: 'Inbound' }), field('Type', { text: 'Email' }), field('From Email', email), field('From Phone', '+13865550100'), field('Caller Name', 'Link Test'), field('Email Subject', 'Off-market deal'), field('Email Body', html)] };
    const originalFetch = globalThis.fetch, originalAuth = PodioService.authenticateApp;
    PodioService.authenticateApp = async () => ({ access_token: 'test' });
    item.file_count = 1;
    globalThis.fetch = async (url, init) => String(url).startsWith('https://api.podio.com/item/app/')
        ? new Response(JSON.stringify({ items: [item] }), { status: 200, headers: { 'content-type': 'application/json' } })
        : String(url) === `https://api.podio.com/item/${itemId}`
            ? new Response(JSON.stringify({ files: [{ file_id: 555, name: 'deal.pdf', mimetype: 'application/pdf', size: 12345 }] }), { status: 200, headers: { 'content-type': 'application/json' } })
            : originalFetch(url, init);
    try {
        // an older sync stored this email cut off at 180 characters with no links
        await PodioSyncService.syncCommunications(1);
        const { rows: [msg] } = await pool.query('SELECT thread_id, content, links FROM core.conversation_desk_messages WHERE id = $1', [`msg-podio-${itemId}`]);
        assert.ok(msg, 'the email was saved');
        assert.ok(msg.content.length > 400, 'the body is not cut at 180 characters');
        assert.deepEqual(msg.links, [{ text: 'View property photos', url: 'https://photos.test/p?utm=1&x=2' }]);
        const { rows: [emailThread] } = await pool.query('SELECT contact_phone FROM core.conversation_desk_threads WHERE id = $1', [msg.thread_id]);
        assert.equal(emailThread.contact_phone, null, 'our own line on a logged email is not stored as the sender\'s number');
        const { rows: [withFiles] } = await pool.query('SELECT attachments FROM core.conversation_desk_messages WHERE id = $1', [`msg-podio-${itemId}`]);
        assert.deepEqual(withFiles.attachments, [{ fileId: 555, name: 'deal.pdf', mimetype: 'application/pdf', size: 12345 }], 'files on the Podio item are recorded');
        await pool.query("UPDATE core.conversation_desk_messages SET content = 'Subject: Old — cut off', links = NULL WHERE id = $1", [`msg-podio-${itemId}`]);
        await PodioSyncService.syncCommunications(1);
        const detail = await asJson(await json('GET', `/lead-desk/threads/${msg.thread_id}`));
        const shown = detail.body.messages.find(m => m.id === `msg-podio-${itemId}`);
        assert.deepEqual(shown.links, [{ text: 'View property photos', url: 'https://photos.test/p?utm=1&x=2' }]);
        assert.ok(shown.content.length > 400);
        // the Communications page gets the same links
        const comms = await asJson(await json('GET', '/communications'));
        const commsMsg = comms.body.threads.find(th => th.id === msg.thread_id).messages.find(m => m.id === `msg-podio-${itemId}`);
        assert.deepEqual(commsMsg.links, [{ text: 'View property photos', url: 'https://photos.test/p?utm=1&x=2' }]);
    } finally {
        globalThis.fetch = originalFetch; PodioService.authenticateApp = originalAuth;
    }
});

test('in-house mailing: audience checks, runs, touch order, and the letters + envelopes + list package', async () => {
    const Mail = await import('../backend/src/services/inHouseMailService.js');
    const { PDFDocument, StandardFonts } = await import('pdf-lib');
    const { unzipSync, strFromU8 } = await import('fflate');
    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const tag = `MQ${Date.now() % 100000}`;
    const mk = async (parcel, meta, address = '1 Mail St') => {
        const { rows: [p] } = await pool.query(
            `INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, city, postal_code, state_code, metadata) VALUES ($1, $2, $2, $3, 'Jacksonville', '32202', 'FL', $4) RETURNING property_id`,
            [county.county_id, parcel, address, JSON.stringify(meta)]);
        await pool.query("INSERT INTO core.pillar_events (property_id, pillar_code, event_number, verification_status, event_status) VALUES ($1, 'ABS', 1, 'CONFIRMED', 'OPEN')", [p.property_id]);
        return p.property_id;
    };
    const good = { county_owner_of_record: 'ANN OWNER', owner_mailing: '10 Elsewhere St, Tampa, FL, 33601' };
    const a = await mk(`${tag}A`, good, '11 Alpha St');
    const b = await mk(`${tag}B`, { county_owner_of_record: 'BOB OWNER', owner_mailing: '20 Other Rd, Miami, FL, 33101' }, '22 Beta St');
    const noOwner = await mk(`${tag}C`, { owner_mailing: '30 Some Rd, Miami, FL, 33101' });
    const noAddr = await mk(`${tag}D`, { county_owner_of_record: 'NO ADDRESS', owner_mailing: 'PO BOX' });
    const dup = await mk(`${tag}E`, good, '12 Alpha Ct');
    const lead = await mk(`${tag}F`, { county_owner_of_record: 'LEAD OWNER', owner_mailing: '40 Lead Ln, Tampa, FL, 33602' });
    await pool.query("INSERT INTO core.leads (property_id, first_source_code, status, lead_kind) VALUES ($1, 'COUNTY', 'NEW', 'SELLER')", [lead]);
    const mine = [a, b, noOwner, noAddr, dup, lead];

    // addresses
    assert.deepEqual(Mail.parseMailingAddress('10 Elsewhere St, Tampa, FL, 33601').lines, ['10 Elsewhere St', 'Tampa, FL 33601']);
    assert.equal(Mail.parseMailingAddress('PO BOX'), null);
    // the form we save ("STREET, CITY, ST ZIP") must read back the same way
    const saved = Mail.parseMailingAddress('4850 APPLE VALLEY AVE, BEVERLY HILLS, FL 34465');
    assert.deepEqual([saved.street, saved.city, saved.state, saved.zip], ['4850 APPLE VALLEY AVE', 'BEVERLY HILLS', 'FL', '34465']);
    assert.deepEqual(Mail.parseMailingAddress(saved.lines.join(', ')).lines, saved.lines);

    let audience = await Mail.buildAudience({ touch: 1 });
    const eligibleIds = new Set(audience.eligible.map(e => e.propertyId));
    assert.ok(eligibleIds.has(a) && eligibleIds.has(b));
    assert.ok(![noOwner, noAddr, dup, lead].some(id => eligibleIds.has(id)), 'owner, address, duplicate and lead checks hold');
    assert.ok(audience.reasons['Already a lead in the pipeline'] >= 1 && audience.reasons['No deliverable mailing address'] >= 1);
    const keys = audience.eligible.map(e => e.crownKey);
    assert.ok(keys.length >= 2);

    // a run needs both templates for the touch
    await assert.rejects(Mail.createRun({ touch: 1, propertyIds: [a], actor: 't' }), /Upload the First outreach letter/);

    // two small template PDFs held in memory instead of S3
    const makePdf = async (w, h, label) => { const d = await PDFDocument.create(); const pg = d.addPage([w, h]); pg.drawText(label, { x: 20, y: h - 30, size: 14, font: await d.embedFont(StandardFonts.Helvetica) }); return Buffer.from(await d.save()); };
    const store = new Map([['mail-templates/t1-letter.pdf', await makePdf(612, 792, 'LETTER ART')], ['mail-templates/t1-env.pdf', await makePdf(684, 297, 'ENVELOPE ART')], ['mail-templates/bad.pdf', Buffer.from('not a pdf')]]);
    const originalLoad = Mail.templateStore.load;
    Mail.templateStore.load = async key => { if (!store.has(key)) throw new Error('missing'); return store.get(key); };
    try {
        await assert.rejects(Mail.registerTemplate({ touch: 1, kind: 'LETTER', objectKey: 'mail-templates/bad.pdf', filename: 'bad.pdf', actor: 't' }), /PDF, PNG or JPG/);
        await assert.rejects(Mail.registerTemplate({ touch: 1, kind: 'LETTER', objectKey: 'somewhere/else.pdf', filename: 'x.pdf', actor: 't' }), /template area/);
        const letter = await Mail.registerTemplate({ touch: 1, kind: 'LETTER', objectKey: 'mail-templates/t1-letter.pdf', filename: 'first letter.pdf', actor: 't' });
        const env = await Mail.registerTemplate({ touch: 1, kind: 'ENVELOPE', objectKey: 'mail-templates/t1-env.pdf', filename: 'first envelope.pdf', actor: 't' });
        assert.equal(letter.pages, 1);
        const placed = await asJson(await json('PUT', `/direct-mail/inhouse/templates/${env.template_id}/placement`, { addressXIn: 4.1, addressYIn: 1.8, fontPt: 12 }));
        assert.equal(placed.status, 200); assert.equal(placed.body.placement.addressXIn, 4.1);

        const run = await Mail.createRun({ touch: 1, propertyIds: [a, b], label: 'test', actor: 't' });
        assert.equal(run.pieceCount, 2);
        const again = await Mail.buildAudience({ touch: 1 });
        assert.ok(!again.eligible.some(e => [a, b].includes(e.propertyId)), 'nobody is sent the same touch twice');
        assert.ok(again.reasons['Already sent this touch'] >= 2);

        const pkg = await json('GET', `/direct-mail/inhouse/runs/${run.runId}/download/package.zip`);
        assert.equal(pkg.status, 200);
        const files = unzipSync(new Uint8Array(await pkg.arrayBuffer()));
        const names = Object.keys(files).map(n => n.split('/').pop()).sort();
        assert.deepEqual(names, ['README.txt', 'envelopes.pdf', 'letters.pdf', 'mailing_list.csv']);
        const get = n => files[Object.keys(files).find(k => k.endsWith(n))];
        const csv = strFromU8(get('mailing_list.csv'));
        const rows = csv.replace('﻿', '').split('\r\n');
        assert.equal(rows.length, 3);
        assert.match(rows[1], /HH-\d{9}/); assert.match(rows[1], /T1-[A-Z2-9]{4}/);
        assert.ok(csv.includes('ANN OWNER') && csv.includes('BOB OWNER') && csv.includes('Tampa'));
        const cells = rows[1].split('","').map(c => c.replace(/^"|"$/g, ''));
        assert.deepEqual(cells.slice(7, 11), ['10 Elsewhere St', 'Tampa', 'FL', '33601'], 'street, city, state and ZIP are separate columns');
        assert.equal((await PDFDocument.load(get('letters.pdf'))).getPageCount(), 2);
        const envDoc = await PDFDocument.load(get('envelopes.pdf'));
        assert.equal(envDoc.getPageCount(), 2); assert.equal(Math.round(envDoc.getPage(0).getWidth()), 684);
        // the pieces are recorded with the QR address that the scan page understands
        const { rows: pieces } = await pool.query('SELECT mailpiece_id, token, status, qr_tracking_url, touch, crown_key FROM core.direct_mail_pieces WHERE run_id = $1', [run.runId]);
        assert.equal(pieces.length, 2);
        assert.ok(pieces.every(p => p.status === 'PRINTED' && p.touch === 1 && /\/api\/v1\/track\/qr\/DUV-/.test(p.qr_tracking_url)));

        // the QR printed on the letter records a scan for that exact piece (the printed CrownKey is DUV-parcel-PILLAR-001)
        const asked = await json('GET', pieces[0].qr_tracking_url.replace(/^https?:\/\/[^/]+\/api\/v1/, ''), undefined, { Accept: 'application/json' });
        assert.equal(asked.status, 200, 'the QR address is recognised');
        const { rows: [scanned] } = await pool.query('SELECT scans_count FROM core.direct_mail_pieces WHERE mailpiece_id = $1', [pieces[0].mailpiece_id]);
        assert.equal(scanned.scans_count, 1);

        // touch order: nobody gets touch 2 until touch 1 is marked mailed and the gap has passed
        await Mail.markMailed(run.runId, 't').then(r => assert.equal(r.marked, 2));
        assert.ok(!(await Mail.buildAudience({ touch: 2, gapDays: 14 })).eligible.some(e => e.propertyId === a), 'waits for the gap');
        const soon = await Mail.buildAudience({ touch: 2, gapDays: 0 });
        assert.ok(soon.eligible.some(e => e.propertyId === a) && soon.eligible.some(e => e.propertyId === b));
        // returned mail is never mailed again
        await Mail.setPieceStatus({ mailpieceId: pieces[0].mailpiece_id, status: 'RETURNED', actor: 't' });
        const after = await Mail.buildAudience({ touch: 2, gapDays: 0 });
        assert.equal(after.eligible.filter(e => [a, b].includes(e.propertyId)).length, 1);
        await assert.rejects(Mail.setPieceStatus({ mailpieceId: 'HH-000000000', status: 'RETURNED' }), /No mail piece/);

        const preview = await json('GET', '/direct-mail/inhouse/preview?touch=1&kind=ENVELOPE');
        assert.equal(preview.status, 200); assert.equal(preview.headers.get('content-type'), 'application/pdf');
        const tracking = await asJson(await json('GET', '/direct-mail/inhouse/tracking'));
        assert.equal(tracking.status, 200); assert.ok(tracking.body.touches[0].pieces >= 2 && tracking.body.touches[0].mailed + tracking.body.touches[0].problems >= 2 && tracking.body.touches[0].problems >= 1);
    } finally {
        Mail.templateStore.load = originalLoad;
    }
    assert.ok(mine.length === 6);
});

test('premium mail designs: identity, previews, and one-click setup of matching letter and envelope per touch', async () => {
    const Mail = await import('../backend/src/services/inHouseMailService.js');
    const { buildEnvelopeDesign, buildLetterDesign, normalizeIdentity } = await import('../backend/src/services/mailDesignService.js');
    const { PDFDocument } = await import('pdf-lib');

    // identity: nothing is invented, empty fields stay empty, newlines become address lines
    const empty = normalizeIdentity({});
    assert.equal(empty.companyName, 'Elite Homes USA Group'); assert.deepEqual(empty.returnAddress, []); assert.equal(empty.phone, '');
    assert.equal(normalizeIdentity({ website: 'https://example.test' }).website, 'example.test');
    const saved = await asJson(await json('PUT', '/direct-mail/inhouse/identity', { companyName: 'Test Homes LLC', returnAddress: '1 Test Way\nJacksonville, FL 32202\n\n', phone: '(904) 555-0100', website: 'https://test.example', signOff: 'Pat Sender' }));
    assert.equal(saved.status, 200); assert.deepEqual(saved.body.identity.returnAddress, ['1 Test Way', 'Jacksonville, FL 32202']);
    const read = await asJson(await json('GET', '/direct-mail/inhouse/identity'));
    assert.equal(read.body.identity.signOff, 'Pat Sender');

    // every touch gets a #10 envelope and a letter page, with and without an identity
    for (const touch of [1, 2, 3]) {
        const env = await PDFDocument.load(await buildEnvelopeDesign({ touch, identity: read.body.identity }));
        const letter = await PDFDocument.load(await buildLetterDesign({ touch, identity: normalizeIdentity({}) }));
        assert.deepEqual([env.getPageCount(), Math.round(env.getPage(0).getWidth()), Math.round(env.getPage(0).getHeight())], [1, 684, 297]);
        assert.deepEqual([letter.getPageCount(), Math.round(letter.getPage(0).getWidth()), Math.round(letter.getPage(0).getHeight())], [1, 612, 792]);
    }
    const preview = await json('GET', '/direct-mail/inhouse/designs/preview?touch=2&kind=ENVELOPE');
    assert.equal(preview.status, 200); assert.equal(preview.headers.get('content-type'), 'application/pdf');
    assert.equal((await json('GET', '/direct-mail/inhouse/designs/preview?touch=9&kind=LETTER')).status, 400);

    // one-click setup with templates held in memory instead of S3
    const store = new Map();
    const original = { load: Mail.templateStore.load, save: Mail.templateStore.save };
    Mail.templateStore.load = async key => { if (!store.has(key)) throw new Error('missing'); return store.get(key); };
    Mail.templateStore.save = async (key, buf) => { store.set(key, buf); };
    try {
        const applied = await asJson(await json('POST', '/direct-mail/inhouse/designs/apply', { touches: [2, 3] }));
        assert.equal(applied.status, 201); assert.equal(applied.body.applied.length, 4);
        const status = await asJson(await json('GET', '/direct-mail/inhouse/status'));
        for (const n of [2, 3]) {
            const row = status.body.touches.find(t => t.touch === n);
            assert.match(row.letter.filename, /premium letter/); assert.match(row.envelope.filename, /premium envelope/);
            assert.equal(row.letter.placement.printName, true); assert.equal(row.envelope.placement.addressXIn, 3.95);
        }
        assert.equal((await asJson(await json('POST', '/direct-mail/inhouse/designs/apply', { touches: [] }))).status, 400);
        // applying again replaces the active pair, so there is still exactly one letter and one envelope per touch
        await json('POST', '/direct-mail/inhouse/designs/apply', { touches: [2] });
        const { rows } = await pool.query("SELECT count(*)::int n FROM crm.mail_templates WHERE touch = 2 AND active");
        assert.equal(rows[0].n, 2);
    } finally {
        Mail.templateStore.load = original.load; Mail.templateStore.save = original.save;
    }
});

test('email attachments: placeholders are tidied, files are kept, and only attached files can be fetched', async () => {
    const { extractEmail } = await import('../backend/src/services/emailContent.js');
    const r = extractEmail('Hello<br/><br/>[cid:378ef5af-6b49]<br/><br/>P: (850) 561-5730<br/>[facebook icon] [twitter icon] [linkedin icon]<br/>Attachments:<br/>image.png<br/>image.png<br/>report.pdf<br/>');
    assert.equal(r.text, 'Hello\n\nP: (850) 561-5730');
    // the download route refuses files that are not attached to a stored message
    assert.equal((await json('GET', '/communications/attachments/123456789')).status, 404);
    assert.equal((await json('GET', '/communications/attachments/abc')).status, 400);
    const thread = `th-att-${Date.now()}`;
    await pool.query("INSERT INTO core.conversation_desk_threads (id, platform_id, contact_name, property_address) VALUES ($1, 'email', 'Att Test', '')", [thread]);
    await pool.query(`INSERT INTO core.conversation_desk_messages (id, thread_id, sender_type, sender_name, content, sent_at, attachments) VALUES ($1, $2, 'lead', 'Att Test', 'see file', now(), $3)`,
        [`${thread}-m`, thread, JSON.stringify([{ fileId: 987654321, name: 'photo.jpg', mimetype: 'image/jpeg', size: 50000 }])]);
    const comms = await asJson(await json('GET', '/communications'));
    const m = comms.body.threads.find(t => t.id === thread).messages[0];
    const [att] = m.attachments;
    assert.deepEqual({ ...att, url: undefined, download: undefined }, { fileId: 987654321, name: 'photo.jpg', type: 'image/jpeg', kind: 'image', size: 50000, url: undefined, download: undefined });
    // A signed path, because a picture in the browser cannot send the sign-in; it opens without one, a changed one does not.
    assert.match(att.url, /^\/api\/v1\/pf\/987654321\/\d+\/[\w-]{32}\/photo\.jpg$/);
    assert.equal(att.download, att.url + '?download=1');
    const signedOpen = await fetch(base + att.url.replace('/api/v1', ''));
    assert.notEqual(signedOpen.status, 401, 'no sign-in needed');
    const tampered = await fetch(base + att.url.replace('/api/v1', '').replace('/987654321/', '/987654322/'));
    assert.equal(tampered.status, 404);
    const desk = await asJson(await json('GET', `/lead-desk/threads/${thread}`));
    assert.equal(desk.body.messages[0].attachments[0].name, 'photo.jpg');
});

test('dashboard overview returns the client layout sections from real data', async () => {
    const { status, body } = await asJson(await json('GET', '/dashboard/overview'));
    assert.equal(status, 200, JSON.stringify(body));
    for (const k of ['kpis', 'work', 'deals', 'messages', 'liveData', 'radar']) assert.ok(body[k], `${k} is present`);
    assert.equal(typeof body.kpis.totalProperties, 'number');
    assert.equal(body.kpis.totalEquity, null, 'equity is not invented');
    assert.ok(Array.isArray(body.work.rows) && Array.isArray(body.deals.rows) && Array.isArray(body.radar.rows));
    assert.ok(body.radar.rows.every(r => r.score >= 60 && r.score <= 99));
});

test('property owner endpoint returns the owner of record and linked contacts', async () => {
    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const { rows: [p] } = await pool.query(`INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, state_code, metadata) VALUES ($1, $2, $2, '3 Owner St', 'FL', '{"county_owner_of_record":"OWNER LLC","owner_mailing":"9 Mail Rd, Tampa, FL, 33601"}'::jsonb) RETURNING property_id`, [county.county_id, `OWN${Date.now() % 100000}`]);
    const { rows: [pe] } = await pool.query("INSERT INTO core.people (full_name, primary_phone, primary_email) VALUES ('Pat Owner', '(904) 555-0199', 'pat@example.test') RETURNING person_id");
    await pool.query("INSERT INTO core.leads (property_id, person_id, first_source_code, status) VALUES ($1, $2, 'COUNTY', 'NEW')", [p.property_id, pe.person_id]);
    const r = await asJson(await json('GET', `/properties/${p.property_id}/owner`));
    assert.equal(r.status, 200);
    assert.equal(r.body.ownerOfRecord, 'OWNER LLC');
    assert.deepEqual(r.body.contacts[0].phones, ['(904) 555-0199']);
    assert.deepEqual(r.body.contacts[0].emails, ['pat@example.test']);
    assert.equal((await json('GET', '/properties/not-a-uuid/owner')).status, 400);
});


test('SkipBuddy candidates show contact status, and queuing twice does not duplicate', async () => {
    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const { rows: [p] } = await pool.query(`INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, state_code, metadata) VALUES ($1, $2, $2, '4 Trace Ave', 'FL', '{"county_owner_of_record":"TRACE OWNER"}'::jsonb) RETURNING property_id`, [county.county_id, `TRC${Date.now() % 100000}`]);
    const r = await asJson(await json('GET', '/skip-tracing/candidates'));
    assert.equal(r.status, 200);
    const rec = r.body.records.find(x => x.propertyId === p.property_id);
    assert.equal(rec.contactStatus, 'Missing'); assert.deepEqual(rec.missing, ['Phone', 'Email']); assert.equal(rec.owner, 'TRACE OWNER');
    assert.ok(r.body.counties.some(c => c.code === 'DUV'));
    await json('POST', '/county-records/push-to-skip-trace', { recordIds: [p.property_id] });
    await json('POST', '/county-records/push-to-skip-trace', { recordIds: [p.property_id] });
    const { rows } = await pool.query("SELECT count(*)::int n FROM core.leads WHERE property_id = $1 AND status = 'QUEUED_FOR_SKIP_TRACE'", [p.property_id]);
    assert.equal(rows[0].n, 1, 'queued once');
    const again = await asJson(await json('GET', '/skip-tracing/candidates'));
    assert.equal(again.body.records.find(x => x.propertyId === p.property_id).queued, true);
});

test('county data overview counts records and signals per county and category', async () => {
    const { status, body } = await asJson(await json('GET', '/county-data/overview'));
    assert.equal(status, 200, JSON.stringify(body));
    assert.ok(body.kpis.counties >= 1 && typeof body.kpis.records === 'number');
    assert.equal(body.categories.length, 10);
    const sum = body.categories.reduce((s, c) => s + c.count, 0);
    assert.ok(sum <= body.totalSignals, 'categories never count more than the recorded signals');
    const duv = body.registry.find(c => c.code === 'DUV');
    assert.ok(duv && typeof duv.pillars.FC === 'number');
});

test('owner inactivity fires once per quiet seller lead and skips leads with recent contact', async () => {
    const { AutomationService } = await import('../backend/src/services/automationService.js');
    const created = await asJson(await json('POST', '/automations', { name: `Inactive ${run}`, trigger_code: 'owner_inactive', action_code: 'notification', action_text: 'Owner went quiet' }));
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const ruleId = created.body.rule_id;
    try {
        const { rows: [quiet] } = await pool.query("INSERT INTO core.leads (first_source_code, source_detail, status, lead_kind, created_at) VALUES ('PODIO', 'Podio: quiet', 'NEW', 'SELLER', now() - interval '40 days') RETURNING lead_id");
        const { rows: [active] } = await pool.query("INSERT INTO core.leads (first_source_code, source_detail, status, lead_kind, created_at) VALUES ('PODIO', 'Podio: active', 'NEW', 'SELLER', now() - interval '40 days') RETURNING lead_id");
        await pool.query("INSERT INTO core.interactions (lead_id, method, direction, actor_id, result, occurred_at) VALUES ($1, 'CALL', 'OUTBOUND', 'test', 'Talked', now() - interval '2 days')", [active.lead_id]);
        const { rows: [business] } = await pool.query("INSERT INTO core.leads (first_source_code, source_detail, status, lead_kind, created_at) VALUES ('PODIO', 'Podio: vendor', 'NEW', 'BUSINESS', now() - interval '40 days') RETURNING lead_id");
        const runsFor = async id => (await pool.query("SELECT count(*)::int n FROM ops.automation_runs WHERE rule_id = $1 AND event_key LIKE $2", [ruleId, `owner_inactive:${id}:%`])).rows[0].n;

        await AutomationService.checkInactiveLeads();
        assert.equal(await runsFor(quiet.lead_id), 1, 'quiet seller lead fires');
        assert.equal(await runsFor(active.lead_id), 0, 'recent contact does not fire');
        assert.equal(await runsFor(business.lead_id), 0, 'business contacts are not seller leads');
        await AutomationService.checkInactiveLeads();
        assert.equal(await runsFor(quiet.lead_id), 1, 'same quiet stretch fires only once');

        const controls = await asJson(await json('PUT', '/automation-controls', { inactiveDays: 0 }));
        assert.equal(controls.status, 400);
        const set = await asJson(await json('PUT', '/automation-controls', { inactiveDays: 45 }));
        assert.equal(set.body.controls.inactiveDays, 45);
        assert.equal(set.body.controls.autoPause, false, 'changing days keeps auto-pause as it was');
        const rates = await asJson(await json('PUT', '/automation-controls', { minutesPerRun: 12, hourlyRate: 55 }));
        assert.equal(rates.status, 200, JSON.stringify(rates.body));
        assert.equal(rates.body.controls.inactiveDays, 45, 'changing rates keeps the inactivity days');
        assert.equal((await asJson(await json('PUT', '/automation-controls', { hourlyRate: true }))).status, 400);
        assert.equal((await asJson(await json('PUT', '/automation-controls', { minutesPerRun: 2.5 }))).status, 400);
        const listed = await asJson(await json('GET', '/automations'));
        assert.equal(listed.body.controls.minutesPerRun, 12);
        assert.equal(listed.body.controls.hourlyRate, 55);
    } finally {
        await json('PUT', '/automation-controls', { inactiveDays: 30, minutesPerRun: 5, hourlyRate: 40 });
        await pool.query('UPDATE ops.automation_rules SET enabled = false WHERE rule_id = $1', [ruleId]);
    }
});

test('communications state is shared through the server and records who changed it', async () => {
    const threadId = `state-${run}`;
    await pool.query("INSERT INTO core.conversation_desk_threads (id, platform_id, contact_name, contact_phone, property_address, status) VALUES ($1, 'podio', 'State Test', '+19045550100', '1 State Test St, Jacksonville, FL', 'OPEN')", [threadId]);
    const snoozed = await asJson(await json('PUT', `/communications/state/${threadId}`, { snoozeUntil: Date.now() + 86400e3, logText: 'Snoozed until tomorrow' }));
    assert.equal(snoozed.status, 200, JSON.stringify(snoozed.body));
    assert.equal(snoozed.body.state.log.at(-1).by, 'Test Admin');
    await json('PUT', `/communications/state/${threadId}`, { owner: 'Dana', logText: 'Assigned to Dana' });
    const all = await asJson(await json('GET', '/communications/state'));
    const st = all.body.states[threadId];
    assert.equal(st.owner, 'Dana');
    assert.ok(st.snoozeUntil > Date.now(), 'earlier snooze kept when assigning');
    assert.deepEqual(st.log.map(e => e.text), ['Snoozed until tomorrow', 'Assigned to Dana']);
    const missing = await asJson(await json('PUT', '/communications/state/no-such-thread', { done: Date.now() }));
    assert.equal(missing.status, 404);
});

test('a call placed from a page is checked, logged and matched to the seller by phone', async () => {
    const phone = `90466${Math.floor(10000 + Math.random() * 89999)}`;
    const personId = crypto.randomUUID();
    await pool.query("INSERT INTO core.people (person_id, full_name, phones) VALUES ($1, 'Dial Test', $2)", [personId, JSON.stringify([{ raw: `(${phone.slice(0, 3)}) ${phone.slice(3, 6)}-${phone.slice(6)}` }])]);
    const { rows: [lead] } = await pool.query("INSERT INTO core.leads (person_id, first_source_code, source_detail, status, lead_kind) VALUES ($1, 'PODIO', 'Podio: dial', 'NEW', 'SELLER') RETURNING lead_id", [personId]);

    // Calling hours are enforced (8:00-20:00 New York by default); open them so the test passes at any hour.
    const hours = [process.env.OUTREACH_START_HOUR, process.env.OUTREACH_END_HOUR];
    process.env.OUTREACH_START_HOUR = '0'; process.env.OUTREACH_END_HOUR = '24';
    let placed;
    try { placed = await asJson(await json('POST', '/calls/dispatch', { recipientPhone: `+1${phone}` })); } finally {
        if (hours[0] === undefined) delete process.env.OUTREACH_START_HOUR; else process.env.OUTREACH_START_HOUR = hours[0];
        if (hours[1] === undefined) delete process.env.OUTREACH_END_HOUR; else process.env.OUTREACH_END_HOUR = hours[1];
    }
    assert.equal(placed.status, 200, JSON.stringify(placed.body));
    assert.equal(placed.body.carrier.nativeUri, `tel:+1${phone}`);
    const { rows: [logged] } = await pool.query("SELECT lead_id, person_id, method, result FROM core.interactions WHERE interaction_id = $1", [placed.body.interaction.interaction_id]);
    assert.equal(logged.lead_id, lead.lead_id, 'matched to the seller lead by phone');
    assert.equal(logged.person_id, personId);
    assert.equal(logged.method, 'CALL');

    await json('POST', '/compliance/suppression', { type: 'PHONE', value: phone, reason: 'Owner asked not to be called' });
    const blocked = await asJson(await json('POST', '/calls/dispatch', { recipientPhone: phone }));
    assert.equal(blocked.status, 403, 'a do-not-contact number is not dialed');
});

test('follow-ups keep their due date, attempts and completion, and can be removed', async () => {
    const created = await asJson(await json('POST', '/follow-ups', { seller: 'Follow Test', phone: '9045550142', dueDate: '01/05/2020' }));
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.dueDate, '2020-01-05');
    assert.equal(created.body.overdue, true);
    const id = created.body.id;

    const moved = await asJson(await json('PATCH', `/follow-ups/${id}`, { dueDate: '2099-03-01', attemptCount: 2 }));
    assert.deepEqual([moved.body.dueDate, moved.body.overdue, moved.body.attemptCount], ['2099-03-01', false, 2]);
    const noted = await asJson(await json('PATCH', `/follow-ups/${id}`, { notes: 'Left a voicemail' }));
    assert.deepEqual([noted.body.dueDate, noted.body.attemptCount, noted.body.notes], ['2099-03-01', 2, 'Left a voicemail'], 'other fields are untouched');
    assert.equal((await asJson(await json('PATCH', `/follow-ups/${id}`, { dueDate: '02/30/2026' }))).status, 400);

    assert.equal((await asJson(await json('PATCH', `/follow-ups/${id}`, { done: true }))).body.done, true);
    assert.equal((await asJson(await json('PATCH', `/follow-ups/${id}`, { done: false }))).body.done, false);
    assert.equal((await asJson(await json('DELETE', `/follow-ups/${id}`))).status, 200);
    assert.equal((await asJson(await json('DELETE', `/follow-ups/${id}`))).status, 404);
});

test('a campaign can be removed and its id cannot be overwritten', async () => {
    const created = await asJson(await json('POST', '/marketing', { name: `Campaign ${run}`, channel: 'Direct Mail', budget: 100 }));
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const { id } = created.body;
    assert.equal((await asJson(await json('PATCH', `/marketing/${id}`, { id: 'other', budget: 250 }))).body.id, id);
    assert.equal((await asJson(await json('DELETE', `/marketing/${id}`))).status, 200);
    assert.equal((await asJson(await json('DELETE', `/marketing/${id}`))).status, 404);
});

test('contract milestones stay ticked until the deal moves, and moves are recorded under the signed-in user', async () => {
    const deal = await asJson(await json('POST', '/contracts', { address: `${run} Milestone Way`, seller: 'Mia Seller', buyPrice: 100000 }));
    assert.equal(deal.status, 201, JSON.stringify(deal.body));
    const contract = async () => (await asJson(await json('GET', '/contracts'))).body.contracts.find(c => c.id === deal.body.id);
    const done = async () => (await contract()).milestones.filter(m => m.completed).map(m => m.key);
    const tick = body => json('PATCH', `/contracts/${deal.body.id}/milestone`, body);
    assert.equal((await contract()).milestones.length, 8);
    assert.deepEqual(await done(), ['purchase']);
    await tick({ milestoneIndex: 2, completed: true });
    assert.deepEqual(await done(), ['purchase', 'title_opened', 'title_search'], 'the old position numbers still work, and a finished title search means title is open');
    assert.equal((await tick({ stepKey: 'nope', completed: true })).status, 400);
    assert.equal((await tick({ stepKey: 'closing_date', completed: true })).status, 400, 'the date itself completes this step');

    // Ticking everything can not make a deal with no buyer and no closing date look ready.
    for (const stepKey of ['emd', 'title_opened', 'insurance']) assert.equal((await tick({ stepKey, completed: true })).status, 200);
    for (const stepKey of ['pof', 'assignment', 'final_docs']) assert.equal((await tick({ stepKey, completed: true })).status, 400, 'needs a buyer');
    // ticks saved before this rule existed do not count either
    await pool.query("UPDATE crm.deal_funnel SET history = history || $2::jsonb WHERE id = $1", [deal.body.id, JSON.stringify([{ action: 'MILESTONE_TOGGLE', milestoneIndex: 3, completed: true }, { action: 'MILESTONE_TOGGLE', milestoneIndex: 4, completed: true }])]);
    let c = await contract();
    assert.equal(c.readyToClose, false);
    assert.deepEqual(c.milestones.filter(m => !m.completed).map(m => m.key), ['assignment', 'pof', 'closing_date', 'final_docs']);
    assert.equal(c.insurance.completed, true);
    await pool.query("UPDATE crm.deal_funnel SET buyer = 'Ready Buyer', closing_date = current_date + 10 WHERE id = $1", [deal.body.id]);
    assert.equal((await contract()).readyToClose, false, 'proof of funds is still open');
    // every page reads the same steps: a tick in Contracts shows in Acquisitions and on the Dashboard
    const funnelDeal = (await asJson(await json('GET', '/deal-funnel'))).body.milestones.flatMap(m => m.deals).find(d => d.id === deal.body.id);
    assert.deepEqual([funnelDeal.steps.emd, funnelDeal.steps.pof], [true, false]);
    const dash = (await asJson(await json('GET', '/dashboard/overview'))).body.deals.rows.find(d => d.id === deal.body.id);
    assert.equal(dash.steps.find(x => x.name === 'Earnest').done, true);
    assert.equal(dash.status, 'In Escrow');
    assert.equal((await tick({ stepKey: 'pof', completed: true })).status, 200);
    assert.equal((await contract()).readyToClose, true);

    await json('PATCH', '/deal-funnel/advance', { dealId: deal.body.id, targetMilestoneIndex: 6, actor: 'Someone Else' });
    c = await contract();
    assert.equal(c.milestones.find(m => m.key === 'title_search').completed, false, 'the stage decides its own steps again');
    assert.equal(c.milestones.find(m => m.key === 'emd').completed, true);
    assert.equal(c.milestones.find(m => m.key === 'pof').completed, true, 'steps that are not stages stay ticked');
    const { rows: [{ history }] } = await pool.query('SELECT history FROM crm.deal_funnel WHERE id = $1', [deal.body.id]);
    assert.equal(history.at(-1).actor, 'Test Admin');
});

test('Podio webhooks: the secret is accepted from the body, and a delete is confirmed with Podio first', async () => {
    const { PodioService } = await import('../backend/src/services/podioService.js');
    const post = body => fetch(`${base}/webhooks/podio`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', authorization: '' }, body: new URLSearchParams(body) });
    assert.equal((await post({ type: 'hook.test' })).status, 401);
    assert.equal((await post({ type: 'hook.test', secret: 'wrong' })).status, 401);

    const itemId = String(Date.now());
    await pool.query("INSERT INTO crm.cash_buyers (id, full_name) VALUES ($1, 'Delete Test')", [`b-${itemId}`]);
    const exists = async () => (await pool.query('SELECT 1 FROM crm.cash_buyers WHERE id = $1', [`b-${itemId}`])).rows.length === 1;
    const { authenticateApp, getItem } = PodioService;
    const remove = async () => (await (await post({ type: 'item.delete', item_id: itemId, secret: process.env.WEBHOOK_SECRET })).json()).status;
    try {
        PodioService.authenticateApp = async () => ({ access_token: 't' });
        PodioService.getItem = async () => ({ item_id: itemId });
        assert.equal(await remove(), 'IGNORED_STILL_EXISTS');
        PodioService.getItem = async () => { throw new Error('Podio Get Item Failed [HTTP 500]: down'); };
        assert.equal(await remove(), 'NOT_CONFIRMED');
        assert.ok(await exists(), 'kept until Podio confirms');
        PodioService.getItem = async () => { throw new Error('Podio Get Item Failed [HTTP 410]: gone'); };
        assert.equal(await remove(), 'PROCESSED');
        assert.ok(!await exists());
    } finally { Object.assign(PodioService, { authenticateApp, getItem }); }
});

test('property details: only known fields are saved, values are checked, and an empty value clears one', async () => {
    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const { rows: [p] } = await pool.query(
        `INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, city, metadata) VALUES ($1, $2, $2, '5 Facts Way', 'Jacksonville', '{"owner_mailing":"keep me"}') RETURNING property_id`, [county.county_id, `FACT${run}`]);
    const save = body => json('PATCH', `/properties/${p.property_id}/facts`, body).then(asJson);
    const ok = await save({ bedrooms: '3', lot_sqft: '7,500', zoning: 'RLD-60', repair_level: 'Light', loan_balance: '$120,000', last_sale_date: '2012-06-01', owner_mailing: 'hacked' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual([ok.body.metadata.bedrooms, ok.body.metadata.lot_sqft, ok.body.metadata.zoning, ok.body.metadata.loan_balance, ok.body.metadata.owner_mailing], [3, 7500, 'RLD-60', 120000, 'keep me']);
    assert.equal((await save({ zoning: '' })).body.metadata.zoning, undefined);
    for (const bad of [{ bedrooms: 'three' }, { repair_level: 'Awful' }, { last_sale_date: '2999-01-01' }, { listed_on: 'yesterday' }, { owner_mailing: 'x' }, {}]) assert.equal((await save(bad)).status, 400, JSON.stringify(bad));
    assert.equal((await asJson(await json('PATCH', `/properties/${crypto.randomUUID()}/facts`, { bedrooms: 1 }))).status, 404);
});

test('automations: a Yes / No condition picks the side, every step runs, and a failing step leaves nothing behind', async () => {
    const { AutomationService, conditionMet } = await import('../backend/src/services/automationService.js');
    const rule = { name: `Branch ${run}`, trigger_code: 'podio_lead', action_code: 'notification', action_text: `Yes alert ${run}`,
        condition: { field: 'city', op: 'is', value: 'Jacksonville' }, steps: [{ action: 'task', text: `Yes task ${run}`, days: 3 }], else_steps: [{ action: 'task', text: `No task ${run}`, days: 0 }] };
    const bad = over => json('POST', '/automations', { ...rule, ...over }).then(r => r.status);
    assert.equal(await bad({ trigger_code: 'manual' }), 400, 'a manual run has nothing to check');
    assert.equal(await bad({ condition: { field: 'password', op: 'is', value: 'x' } }), 400);
    assert.equal(await bad({ condition: { field: 'score', op: 'gt', value: 'lots' } }), 400);
    assert.equal(await bad({ steps: [{ action: 'email', text: 'x' }] }), 400);
    assert.equal(await bad({ steps: Array(7).fill(rule.steps[0]) }), 400);
    const created = await asJson(await json('POST', '/automations', rule));
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const ruleId = created.body.rule_id;
    try {
        const lead = async city => (await pool.query("INSERT INTO core.leads (first_source_code, status, lead_kind, metadata) VALUES ('PODIO', 'NEW', 'SELLER', $1) RETURNING lead_id", [JSON.stringify({ city })])).rows[0].lead_id;
        const fire = async city => { const leadId = await lead(city); await AutomationService.onLeadSaved('podio_lead', { leadId, eventId: crypto.randomUUID(), target: null }); return leadId; };
        const runOf = async () => (await pool.query('SELECT status, branch, steps_done FROM ops.automation_runs WHERE rule_id = $1 ORDER BY created_at DESC LIMIT 1', [ruleId])).rows[0];
        const tasks = async leadId => (await pool.query('SELECT title, round(extract(epoch FROM due_date - now()) / 86400)::int AS days FROM core.tasks WHERE linked_entity_id = $1', [leadId])).rows;
        const yes = await fire('jacksonville');
        assert.deepEqual(await runOf(), { status: 'succeeded', branch: 'yes', steps_done: 2 });
        assert.deepEqual(await tasks(yes), [{ title: `Yes task ${run}`, days: 3 }]);
        const no = await fire('Ocala');
        assert.deepEqual(await runOf(), { status: 'succeeded', branch: 'no', steps_done: 1 });
        assert.deepEqual(await tasks(no), [{ title: `No task ${run}`, days: 0 }]);
        assert.equal((await runOf()).branch, 'no');
        const edited = await asJson(await json('PATCH', `/automations/${ruleId}`, { ...rule, condition: null }));
        assert.equal(edited.status, 200, JSON.stringify(edited.body));
        assert.deepEqual([edited.body.condition, edited.body.else_steps, edited.body.steps.length], [null, [], 1], 'removing the condition removes the No side');
    } finally { await pool.query('UPDATE ops.automation_rules SET enabled = false WHERE rule_id = $1', [ruleId]); }
    // a fact we do not have never counts as a match
    assert.equal(conditionMet({ field: 'value', op: 'lt', value: 100 }, { value: null }), false);
    assert.equal(conditionMet({ field: 'county', op: 'is', value: 'duval county' }, { county: 'Duval' }), true);
    assert.equal(conditionMet({ field: 'signal', op: 'contains', value: 'FC' }, { signal: ['TAX', 'FC'] }), true);
    assert.equal(conditionMet({ field: 'owner_out_of_state', op: 'yes' }, { owner_out_of_state: null }), false);
});

test('direct mail: target filters, saved lists, A/B letters, coverage, and callback follow-up that is off until switched on', async () => {
    const Mail = await import('../backend/src/services/inHouseMailService.js');
    const { PDFDocument } = await import('pdf-lib');
    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const tag = `AB${Date.now() % 100000}`;
    const mk = async (n, value, mailing, extra = {}) => {
        const { rows: [p] } = await pool.query(
            `INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, city, postal_code, state_code, assessed_value, metadata) VALUES ($1, $2, $2, $3, 'Jacksonville', '32299', 'FL', $4, $5) RETURNING property_id`,
            [county.county_id, `${tag}${n}`, `${n} Split St`, value, JSON.stringify({ county_owner_of_record: `OWNER ${n}`, owner_mailing: mailing, ...extra })]);
        await pool.query("INSERT INTO core.pillar_events (property_id, pillar_code, event_number, verification_status, event_status) VALUES ($1, 'ABS', 1, 'CONFIRMED', 'OPEN')", [p.property_id]);
        return p.property_id;
    };
    const ids = [];
    for (let n = 1; n <= 4; n++) ids.push(await mk(n, 100000 + n * 10000, `${n} Peach Rd, Atlanta, GA, 30301`));
    const pricey = await mk(8, 900000, '8 Peach Rd, Atlanta, GA, 30301'), local = await mk(9, 120000, '9 Bay St, Tampa, FL, 33601'), unknown = await mk(7, null, '7 Peach Rd, Atlanta, GA, 30301');
    const filters = { maxValue: 200000, ownerPlace: 'OUT_OF_STATE' };
    const found = new Set((await Mail.buildAudience({ touch: 1, filters })).eligible.map(e => e.propertyId));
    assert.ok(ids.every(id => found.has(id)));
    assert.ok(![pricey, local, unknown].some(id => found.has(id)), 'too expensive, in state, and no value on record are left out');

    const list = await asJson(await json('POST', '/direct-mail/inhouse/lists', { name: `List ${run}`, touch: 1, filters }));
    assert.ok([200, 201].includes(list.status), JSON.stringify(list.body));
    const lists = (await asJson(await json('GET', '/direct-mail/inhouse/lists'))).body.lists, mine = lists.find(l => l.name === `List ${run}`);
    assert.equal(mine.filters.maxValue, 200000);
    assert.equal((await json('DELETE', `/direct-mail/inhouse/lists/${mine.list_id || mine.id}`)).status, 200);

    const doc = await PDFDocument.create(); doc.addPage([612, 792]).drawText('ART', { x: 20, y: 700 }); const art = Buffer.from(await doc.save());
    const originalLoad = Mail.templateStore.load; Mail.templateStore.load = async () => art;
    try {
        const reg = (kind, variant) => Mail.registerTemplate({ touch: 1, kind, variant, objectKey: `mail-templates/${tag}-${kind}-${variant}.pdf`, filename: 'x.pdf', actor: 't' });
        await reg('LETTER', 'A'); await reg('ENVELOPE', 'A');
        await Mail.removeLetterB(1, 't').catch(() => {});
        await assert.rejects(Mail.createRun({ touch: 1, propertyIds: ids, abTest: true, actor: 't' }), /letter B|version B/i);
        await reg('LETTER', 'B');
        await assert.rejects(reg('ENVELOPE', 'B'));
        const made = await Mail.createRun({ touch: 1, propertyIds: ids, abTest: true, actor: 't' });
        const { rows: pieces } = await pool.query('SELECT variant, qr_tracking_url, mailpiece_id FROM core.direct_mail_pieces WHERE run_id = $1', [made.runId]);
        assert.deepEqual([pieces.filter(p => p.variant === 'A').length, pieces.filter(p => p.variant === 'B').length], [2, 2]);
        assert.equal((await json('GET', `/direct-mail/inhouse/runs/${made.runId}/download/package.zip`)).status, 200);
        assert.equal((await json('GET', '/direct-mail/inhouse/preview?touch=1&kind=LETTER&variant=B')).status, 200);
        await Mail.markMailed(made.runId, 't');
        const tracking = (await asJson(await json('GET', '/direct-mail/inhouse/tracking'))).body;
        assert.ok(tracking.variants && tracking.channels, 'A/B results and channel counts are reported');
        assert.equal((await json('GET', '/direct-mail/inhouse/coverage')).status, 200);

        // Asking for a callback creates nothing until the switches are on.
        const { DirectMailTrackerService } = await import('../backend/src/services/directMailTrackerService.js');
        const callback = async (piece, name, phone) => {
            const path = piece.qr_tracking_url.replace(/^https?:\/\/[^/]+\/api\/v1/, '');
            await json('GET', path, undefined, { Accept: 'application/json' });
            const { rows: [scan] } = await pool.query('SELECT s.scan_id FROM core.direct_mail_scans s JOIN core.direct_mail_pieces m USING (piece_id) WHERE m.mailpiece_id = $1 ORDER BY s.scanned_at DESC LIMIT 1', [piece.mailpiece_id]);
            assert.ok(scan, 'the scan is recorded for that piece');
            await DirectMailTrackerService.recordCallbackRequest(scan.scan_id, name, phone);
        };
        const leads = async phone => (await pool.query("SELECT lead_id FROM core.leads WHERE metadata->>'phone' = $1", [phone])).rows;
        assert.deepEqual([(await Mail.getFollowup()).leads, (await Mail.getFollowup()).tasks], [false, false]);
        await callback(pieces[0], 'Off Owner', '9045550101');
        assert.equal((await leads('9045550101')).length, 0);
        const on = await asJson(await json('PUT', '/direct-mail/inhouse/followup', { leads: true, tasks: true }));
        assert.equal(on.status, 200, JSON.stringify(on.body));
        await callback(pieces[1], 'On Owner', '9045550102');
        const [lead] = await leads('9045550102');
        assert.ok(lead, 'a seller lead is created');
        assert.equal((await pool.query('SELECT 1 FROM core.tasks WHERE linked_entity_id = $1', [lead.lead_id])).rowCount, 1);
    } finally {
        await json('PUT', '/direct-mail/inhouse/followup', { leads: false, tasks: false, assign: false });
        await Mail.removeLetterB(1, 't').catch(() => {});
        Mail.templateStore.load = originalLoad;
    }
});

test('platform center: page links save one at a time, bad links are refused, and a lead keeps the platform it came from', async () => {
    const links = async () => (await asJson(await json('GET', '/settings'))).body.platformLinks;
    const save = body => json('POST', '/settings', { platformLinks: body }).then(asJson);
    try {
        assert.equal((await save({ Yelp: 'https://biz.yelp.com/ours' })).status, 200);
        assert.equal((await save({ BBB: 'https://www.bbb.org/ours' })).status, 200);
        assert.deepEqual(await links(), { Yelp: 'https://biz.yelp.com/ours', BBB: 'https://www.bbb.org/ours' });
        for (const bad of ['javascript:alert(1)', 'not a link', 5]) assert.equal((await save({ Yelp: bad })).status, 400);
        assert.equal((await save({ Yelp: '' })).status, 200);
        assert.deepEqual(await links(), { BBB: 'https://www.bbb.org/ours' });
        // Platforms with a lead source of their own use it; the others are saved as "Other" with the platform name.
        for (const [sourceCode, sourceDetail] of [['FB', 'Facebook'], ['IG', 'Instagram'], ['YT', 'YouTube'], ['TT', 'TikTok'], ['LI', 'LinkedIn'], ['X', 'X'], ['SNAP', 'Snapchat'], ['PINT', 'Pinterest'], ['REDDIT', 'Reddit'], ['NEXT', 'Nextdoor'], ['QUORA', 'Quora'], ['THREADS', 'Threads'], ['PPC', 'Google'], ['DISCORD', 'Discord'], ['TELEGRAM', 'Telegram'], ['WHATSAPP', 'WhatsApp'], ['EML', 'Email'], ['SMS', 'SMS'], ['WEB', 'Website Chat'], ['OTHER', 'Yelp']]) {
            const made = await asJson(await json('POST', '/leads', { name: `${run} ${sourceDetail}`, sourceCode, sourceDetail }));
            assert.equal(made.status, 201, `${sourceDetail}: ${JSON.stringify(made.body)}`);
            const row = (await asJson(await json('GET', '/seller-leads'))).body.leads.find(l => l.id === made.body.id);
            assert.deepEqual([row.lead_source, row.sourceDetail], [sourceCode, sourceDetail]);
        }
    } finally {
        await pool.query("DELETE FROM ops.app_settings WHERE key = 'platformLinks'");
    }
});

test('Podio messages: an instant notice reaches the inbox at once, is logged once, links to the lead, and turns the conversation unread', async () => {
    const { PodioSyncService } = await import('../backend/src/services/podioSyncService.js');
    const { PodioService } = await import('../backend/src/services/podioService.js');
    const email = `instant-${run}@example.test`.toLowerCase(), base1 = 880000000 + (Date.now() % 1000000);
    const lead = await asJson(await json('POST', '/leads', { name: 'Instant Seller', email, source: 'WEB' }));
    assert.equal(lead.status, 201, JSON.stringify(lead.body));
    const field = (label, value) => ({ label, values: [{ value }] });
    const item = (id, text, mode = 'Inbound') => ({ item_id: id, app_item_id: id, title: 'x', app: { app_id: PodioSyncService.APPS.FEEDS.id }, created_on: new Date().toISOString(),
        fields: [field('Mode', { text: mode }), field('Type', { text: 'Email' }), field('From Email', email), field('To Email', email), field('Caller Name', 'Instant Seller'), field('Email Subject', 'Hi'), field('Email Body', `<p>${text}</p>`)] });
    const items = new Map([1, 2].map(n => [String(base1 + n), item(base1 + n, `Message ${n}`)]));
    const { authenticateApp, getItem } = PodioService;
    const notify = (id, type = 'item.create') => fetch(`${base}/webhooks/podio`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', authorization: '' }, body: new URLSearchParams({ type, item_id: String(id), secret: process.env.WEBHOOK_SECRET }) }).then(asJson);
    const stamp = async () => (await asJson(await json('GET', '/live'))).body.stamp;
    try {
        PodioService.authenticateApp = async () => ({ access_token: 't' });
        PodioService.getItem = async (t, id) => items.get(String(id));
        const before1 = await stamp();
        const first = await notify(base1 + 1);
        assert.deepEqual([first.status, first.body.type, first.body.matched], [200, 'COMMUNICATION', true], JSON.stringify(first.body));
        assert.notEqual(await stamp(), before1, 'open pages are told that something changed');
        const threadId = first.body.threadId;
        const thread = async () => (await pool.query('SELECT unread_count FROM core.conversation_desk_threads WHERE id = $1', [threadId])).rows[0].unread_count;
        assert.equal(await thread(), 1);
        const read = await asJson(await json('PUT', `/communications/state/${threadId}`, { read: true }));
        assert.deepEqual([read.status, await thread()], [200, 0]);
        await notify(base1 + 1, 'item.update');
        assert.equal(await thread(), 0, 'an edit of a known message is not a new message');
        assert.equal((await notify(base1 + 2)).body.threadId, threadId);
        assert.equal(await thread(), 1, 'a new reply turns it unread again');
        const { rows: log } = await pool.query('SELECT lead_id FROM core.interactions WHERE lead_id = $1', [lead.body.lead_id]);
        assert.equal(log.length, 2, 'each message is on the lead once');
        const dash = await asJson(await json('GET', '/dashboard/overview'));
        const shown = dash.body.messages.recent.find(m => m.id === `msg-podio-${base1 + 2}`);
        assert.deepEqual([shown.threadId, shown.kind, shown.incoming, shown.unread, /Message 2/.test(shown.text)], [threadId, 'Email', true, true, true]);
    } finally { Object.assign(PodioService, { authenticateApp, getItem }); }
});

test('Podio message history: a full check reads every page', async () => {
    const { PodioSyncService } = await import('../backend/src/services/podioSyncService.js');
    const { PodioService } = await import('../backend/src/services/podioService.js');
    const start = 870000000 + (Date.now() % 1000000), total = 103, realFetch = globalThis.fetch, { authenticateApp } = PodioService;
    const field = (label, value) => ({ label, values: [{ value }] });
    const all = Array.from({ length: total }, (_, i) => ({ item_id: start + i, created_on: '2026-08-01 10:00:00', fields: [field('Mode', { text: 'Inbound' }), field('Type', { text: 'Text Message' }), field('From Phone', '+13865550177'), field('Text Message', `old ${i}`)] }));
    PodioService.authenticateApp = async () => ({ access_token: 't' });
    globalThis.fetch = async (url, init) => {
        if (!String(url).startsWith('https://api.podio.com/item/app/')) return realFetch(url, init);
        const q = new URL(url).searchParams, o = Number(q.get('offset'));
        return new Response(JSON.stringify({ items: all.slice(o, o + Number(q.get('limit'))) }), { status: 200 });
    };
    try {
        assert.equal(await PodioSyncService.syncCommunications(100), 100);
        assert.equal(await PodioSyncService.syncCommunications(100, { full: true }), total);
        const { rows: [{ n }] } = await pool.query('SELECT count(*)::int n FROM core.conversation_desk_messages WHERE id = ANY($1::text[])', [all.map(i => `msg-podio-${i.item_id}`)]);
        assert.equal(n, total);
    } finally { globalThis.fetch = realFetch; Object.assign(PodioService, { authenticateApp }); }
});

test('leads and Podio: a lead sent to Podio comes back as the same lead, and a stage set here is kept until Podio changes it', async () => {
    const { PodioSyncService, podioSourceOption } = await import('../backend/src/services/podioSyncService.js');
    const { PodioService } = await import('../backend/src/services/podioService.js');
    const { CrmService } = await import('../backend/src/services/crmService.js');
    assert.deepEqual(['FB', 'Facebook', 'WEB', 'SMS', 'COLD', 'IG', 'BATCHLEADS', ''].map(podioSourceOption), [4, 4, 3, 2, 1, 7, 7, 7]);
    const { authenticateApp, createItem } = PodioService; const sent = [];
    const itemId = 860000000 + (Date.now() % 1000000), name = `Round Trip ${run}`;
    const created = await CrmService.createLead({ sourceCode: 'FB', person: { name }, actor: 'Test' });
    try {
        PodioService.authenticateApp = async () => ({ access_token: 't' });
        PodioService.createItem = async (t, app, fields) => { sent.push(fields); return { item_id: itemId }; };
        const item = await PodioSyncService.createLeadInPodio({ fullName: name, source: 'FB', notes: 'Created in HushHawk', leadId: created.lead_id });
        assert.equal(item.item_id, itemId);
        assert.match(sent[0][269571357], new RegExp(`HushHawk ref ${created.lead_id}`));
        assert.equal(sent[0][269571355], 4);
        PodioService.createItem = async () => { throw new Error('Podio says no'); };
        assert.equal(await PodioSyncService.createLeadInPodio({ fullName: name, leadId: created.lead_id }), null);
    } finally { Object.assign(PodioService, { authenticateApp, createItem }); }
    const back = (id, status, notes) => PodioSyncService.upsertLeadItem({ item_id: id, created_on: '2026-12-01 10:00:00', last_event_on: '2026-12-01 10:00:00',
        fields: [{ label: 'Full Name', type: 'calculation', values: [{ value: name }] }, { label: 'Status', type: 'category', values: [{ value: { text: status } }] }, { label: 'Notes', type: 'text', values: [{ value: notes || '' }] }] });
    const rows = async () => (await pool.query('SELECT l.lead_id, l.status FROM core.leads l JOIN core.people p USING (person_id) WHERE p.full_name = $1', [name])).rows;
    assert.ok(await back(itemId, 'New Untouched'));
    assert.deepEqual(await rows(), [{ lead_id: created.lead_id, status: 'NEW' }], 'no second copy');
    await pool.query("UPDATE core.leads SET status = 'QUALIFIED' WHERE lead_id = $1", [created.lead_id]);
    await back(itemId, 'New Untouched');
    assert.equal((await rows())[0].status, 'QUALIFIED', 'the stage set in HushHawk is kept');
    await back(itemId, 'Offer Signed/Under Contract');
    assert.equal((await rows())[0].status, 'CONTRACT', 'a change made in Podio comes in');
    // Podio's notice can arrive before the link is saved; the reference in Notes identifies the lead.
    const second = await CrmService.createLead({ sourceCode: 'WEB', person: { name: `${name} B` }, actor: 'Test' });
    await back(itemId + 1, 'New Untouched', `<p>Created in HushHawk · HushHawk ref ${second.lead_id}</p>`);
    const { rows: [map] } = await pool.query("SELECT internal_uuid FROM crm.external_sync_map WHERE external_system = 'PODIO' AND external_item_id = $1", [String(itemId + 1)]);
    assert.equal(map.internal_uuid, second.lead_id);
});

test('BatchLeads: a pushed lead is saved and sent to Podio with fields Podio knows; a repeat push is not sent twice', async () => {
    const { PodioSyncService } = await import('../backend/src/services/podioSyncService.js');
    const { BatchLeadsService } = await import('../backend/src/services/batchLeadsService.js');
    const { createLeadInPodio } = PodioSyncService; const sent = [];
    PodioSyncService.createLeadInPodio = async lead => { sent.push(lead); return { item_id: 777 }; };
    Object.assign(process.env, { PODIO_CLIENT_ID: 'x', PODIO_APP_TOKEN: 'x' });
    const push = { id: `BL${run}`, address: '9 Batch Rd', city: 'Jacksonville', state: 'FL', zip: '32202', county: 'Duval', apn: `BLP${run}`, owner_name: 'Bea Batch', phones: ['9045550133'], email: 'bea@example.test', lists: ['Absentee'] };
    try {
        const first = await BatchLeadsService.ingestWebhook(push);
        assert.deepEqual([first.isNewLead, first.podioItemId, first.podioError], [true, 777, null]);
        assert.deepEqual([sent[0].fullName, sent[0].phone, sent[0].address, sent[0].leadId], ['Bea Batch', '9045550133', '9 Batch Rd, Jacksonville, FL 32202', first.leadId]);
        assert.equal((await BatchLeadsService.ingestWebhook(push)).isNewLead, false);
        assert.equal(sent.length, 1);
        PodioSyncService.createLeadInPodio = async () => null;
        const refused = await BatchLeadsService.ingestWebhook({ ...push, id: `BL2${run}`, apn: `BLQ${run}` });
        assert.match(refused.podioError, /did not accept/);
    } finally {
        PodioSyncService.createLeadInPodio = createLeadInPodio;
        delete process.env.PODIO_CLIENT_ID; delete process.env.PODIO_APP_TOKEN;
    }
});

// ---------------------------------------------------------------- client update notes (Dec 15)
test('property types: one shared list, saved with a subtype, and old values are read into it', async () => {
    const fs = await import('node:fs');
    const backendCopy = fs.readFileSync(new URL('../backend/src/services/propertyTypes.js', import.meta.url), 'utf8');
    const frontendCopy = fs.readFileSync(new URL('../src/extensions/elements/element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/views/propertyTypes.js', import.meta.url), 'utf8');
    assert.equal(frontendCopy, backendCopy, 'the frontend copy of propertyTypes.js must match the backend one');
    const { PROPERTY_TYPES, propertyTypeOf, typesInText } = await import('../backend/src/services/propertyTypes.js');
    assert.deepEqual(PROPERTY_TYPES.map(t => t.label), ['Single-Family', 'Multifamily', 'Condo / Townhome', 'Mobile / Manufactured', 'Commercial', 'Industrial', 'Mixed-Use', 'Land']);
    assert.ok(PROPERTY_TYPES.every(t => t.subtypes.length >= 4));
    assert.deepEqual(propertyTypeOf({ property_type: 'SFH' }), { type: 'Single-Family', subtype: 'Detached house', chosen: false });
    assert.equal(propertyTypeOf({ property_type: 'Multi-Family (Duplex)' }).subtype, 'Duplex');
    assert.equal(propertyTypeOf({ metadata: { land_use_code: '004' } }).type, 'Condo / Townhome');
    assert.deepEqual(typesInText('SFR, duplex / land'), ['Single-Family', 'Multifamily', 'Land']);

    const p = await makeProperty(`${run}-PT1`);
    const bad = await asJson(await json('PATCH', `/properties/${p.property_id}/facts`, { property_class: 'Multifamily', property_subtype: 'Warehouse' }));
    assert.equal(bad.status, 400);
    const ok = await asJson(await json('PATCH', `/properties/${p.property_id}/facts`, { property_class: 'Multifamily', property_subtype: 'Triplex' }));
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.property_type, 'Multifamily');
    assert.equal(ok.body.metadata.property_subtype, 'Triplex');
    assert.deepEqual(propertyTypeOf({ property_type: ok.body.property_type, metadata: ok.body.metadata }), { type: 'Multifamily', subtype: 'Triplex', chosen: true });
});

test('county data: priority counties are chosen by the team, and the registry carries update times and cities', async () => {
    const first = await asJson(await json('GET', '/county-data/overview'));
    assert.equal(first.status, 200);
    assert.ok(first.body.generatedAt);
    assert.ok(Array.isArray(first.body.focus));
    const saved = await asJson(await json('PUT', '/county-data/focus', { codes: ['DUV', 'NOPE'] }));
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.focus, ['DUV']);
    const after = await asJson(await json('GET', '/county-data/overview'));
    assert.deepEqual(after.body.focus, ['DUV']);
    const duval = after.body.registry.find(c => c.code === 'DUV');
    assert.ok(duval && 'last_update' in duval && Array.isArray(duval.cities));
    assert.equal((await json('PUT', '/county-data/focus', {})).status, 400);
});

test('county board (Dec 27 kit): signals fill the 12 categories, a sale keeps both dates and one reminder, a cancel closes it, and Hawk Radar reads are per person', async () => {
    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const run = Date.now() % 1000000;
    const { rows: [p] } = await pool.query(`INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, city, state_code) VALUES ($1, $2, $2, '606 Board Test Dr', 'Jacksonville', 'FL') RETURNING property_id`, [county.county_id, `CB${run}`]);
    await pool.query("INSERT INTO core.pillar_events (property_id, pillar_code, event_number, verification_status, event_status) VALUES ($1, 'FC', 1, 'NEEDS_REVIEW', 'OPEN'), ($1, 'ABS', 1, 'CONFIRMED', 'OPEN')", [p.property_id]);
    const board = await asJson(await json('GET', '/county/board?county=DUV'));
    assert.equal(board.status, 200, JSON.stringify(board.body));
    assert.equal(board.body.categories.length, 12);
    const row = board.body.pipeline.find(x => x.propertyId === p.property_id);
    assert.ok(row, 'the property is in the signal pipeline');
    assert.deepEqual(row.categories.sort(), [0, 10]);
    assert.ok(row.unread >= 2);
    assert.equal(board.body.categories[0].properties >= 1, true);
    assert.equal(board.body.categories[1].connected, board.body.categories[1].properties > 0, 'a category with no source and no signal says so');
    assert.ok(board.body.sources.some(s => s.key === 'foreclose' && s.url.startsWith('https://')));

    // Opening the property reads its alerts for this person; the review stays open until Mark reviewed.
    const file = await asJson(await json('GET', `/county/properties/${p.property_id}`));
    assert.equal(file.status, 200);
    assert.equal(file.body.events.length, 2);
    assert.equal(file.body.reviewedAt, null);
    const afterOpen = await asJson(await json('GET', '/county/alerts?county=DUV'));
    assert.ok(afterOpen.body.alerts.filter(a => a.propertyId === p.property_id).every(a => a.read));

    // A sale: recorded once, a new date keeps both and moves the one reminder, a cancel closes the sale and the reminder.
    const sale = await asJson(await json('POST', '/county/auctions', { propertyId: p.property_id, type: 'Foreclosure', date: '2031-01-08' }));
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    assert.equal((await json('POST', '/county/auctions', { propertyId: p.property_id, type: 'Foreclosure', date: '2031-01-09' })).status, 409);
    assert.equal((await json('POST', '/county/auctions', { propertyId: p.property_id, type: 'Foreclosure', date: 'soon' })).status, 400);
    assert.equal((await json('PATCH', `/county/auctions/${sale.body.saleId}`, { action: 'reschedule' })).status, 400);
    assert.equal((await json('PATCH', `/county/auctions/${sale.body.saleId}`, { action: 'reschedule', date: '2030-12-29' })).status, 200);
    const dateAlert = (await asJson(await json('GET', '/county/alerts?county=DUV'))).body.alerts.find(a => a.propertyId === p.property_id && a.kind === 'Date changed');
    assert.ok(dateAlert && !dateAlert.read && dateAlert.title === '2031-01-08 → 2030-12-29');
    const moved = await asJson(await json('GET', `/county/properties/${p.property_id}`));
    const s = moved.body.sales[0];
    assert.equal(s.status, 'RESCHEDULED');
    assert.equal(s.sale_date, '2030-12-29');
    assert.equal(s.previous_sale_date, '2031-01-08');
    assert.deepEqual(s.changes.map(c => c.kind), ['SCHEDULED', 'RESCHEDULED']);
    const { rows: reminders } = await pool.query("SELECT status, to_char(due_date, 'YYYY-MM-DD') AS due FROM core.tasks WHERE linked_entity_id = $1 AND title LIKE 'Foreclosure sale%'", [p.property_id]);
    assert.equal(reminders.length, 1, 'one reminder per sale');
    assert.equal(reminders[0].due, '2030-12-29');
    assert.equal((await json('PATCH', `/county/auctions/${sale.body.saleId}`, { action: 'cancel' })).status, 200);
    assert.equal((await json('PATCH', `/county/auctions/${sale.body.saleId}`, { action: 'cancel' })).status, 409);
    const { rows: [closed] } = await pool.query("SELECT status FROM core.tasks WHERE linked_entity_id = $1 AND title LIKE 'Foreclosure sale%'", [p.property_id]);
    assert.equal(closed.status, 'CANCELLED');
    const later = await asJson(await json('GET', '/county/board?county=DUV'));
    assert.ok(!later.body.sales.some(x => x.property_id === p.property_id && ['SCHEDULED', 'RESCHEDULED'].includes(x.status)), 'a canceled sale leaves the upcoming lists');

    // Follow-up, watch and review.
    assert.equal((await json('POST', `/county/properties/${p.property_id}/follow-up`, { task: '', due: '' })).status, 400);
    const task = await asJson(await json('POST', `/county/properties/${p.property_id}/follow-up`, { task: 'Verify the canceled sale with the clerk', due: '2030-12-20', team: 'Research' }));
    assert.equal(task.status, 201);
    assert.equal(task.body.owner_id, 'Research');
    const watched = await asJson(await json('PUT', `/county/properties/${p.property_id}/watch`, { watch: true }));
    assert.equal(watched.body.watching, true);
    assert.equal((await asJson(await json('PUT', `/county/properties/${p.property_id}/watch`, { watch: false }))).body.watching, false);
    assert.equal((await json('PUT', `/county/properties/${p.property_id}/review`, { reviewed: true })).status, 200);
    const reviewed = (await asJson(await json('GET', '/county/board?county=DUV'))).body.pipeline.find(x => x.propertyId === p.property_id);
    assert.equal(reviewed.reviewed, true);
    assert.equal(reviewed.unread, 0);
    assert.equal((await json('GET', '/county/properties/not-an-id')).status, 400);
});

test('calendar links: iCal feeds are read with time zones, repeats and exclusions; unsafe links are refused', async () => {
    const { parseIcs, normalizeUrl, sourceOf } = await import('../backend/src/services/calendarLinkService.js');
    const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nSUMMARY:Open house\\, Soutel\r\nDTSTART;TZID=America/New_York:20261218T100000\r\nDTEND;TZID=America/New_York:20261218T113000\r\nEND:VEVENT\r\n'
        + 'BEGIN:VEVENT\r\nUID:w\r\nSUMMARY:Team call\r\nDTSTART:20261201T150000Z\r\nDURATION:PT30M\r\nRRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=6\r\nEXDATE:20261203T150000Z\r\nEND:VEVENT\r\n'
        + 'BEGIN:VEVENT\r\nUID:c\r\nSTATUS:CANCELLED\r\nSUMMARY:Gone\r\nDTSTART:20261219T150000Z\r\nEND:VEVENT\r\nEND:VCALENDAR';
    const ev = parseIcs(ics, { from: Date.UTC(2026, 10, 1), to: Date.UTC(2027, 0, 1), source: 'Facebook', linkId: 't' });
    assert.equal(ev.find(e => e.title === 'Open house, Soutel').start, '2026-12-18T15:00:00.000Z');
    assert.equal(ev.filter(e => e.title === 'Team call').length, 5);
    assert.ok(!ev.some(e => e.title === 'Gone'));
    assert.equal(sourceOf('www.facebook.com'), 'Facebook');
    assert.equal(normalizeUrl('webcal://www.facebook.com/events/ical/upcoming/?uid=1&key=k').protocol, 'https:');
    assert.throws(() => normalizeUrl('http://example.com/cal.ics'));
    const local = await asJson(await json('POST', '/calendar-links', { name: 'x', url: 'https://127.0.0.1/cal.ics' }));
    assert.equal(local.status, 400);
    const list = await asJson(await json('GET', '/calendar-links'));
    assert.equal(list.status, 200);
    assert.ok(Array.isArray(list.body.links));
});

test('HawkAI says which engine answered, and uses its built-in answers when no AI key is set', async () => {
    delete process.env.GEMINI_API_KEY; delete process.env.OPENAI_API_KEY;
    const st = await asJson(await json('GET', '/ai/status'));
    assert.equal(st.status, 200);
    assert.equal(st.body.aiModel, false);
    const r = await asJson(await json('POST', '/ai/query', { query: 'What tasks are pending?', history: [{ role: 'user', text: 'hi' }] }));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.engine, 'built-in');
    assert.ok(r.body.answer);
    // The question is kept, newest first, and counted for this month, so the HawkAI page shows it after a refresh.
    const act = await asJson(await json('GET', '/ai/activity'));
    assert.equal(act.status, 200);
    assert.equal(act.body.activity[0].text, 'What tasks are pending?');
    assert.equal(act.body.activity[0].engine, 'built-in');
    assert.ok(act.body.monthRequests >= 1);
    assert.equal(act.body.aiModel, false);
});

test('county lead finder: roll rows are scored with reasons, listed by filters, exported, and added to Properties', async () => {
    const { scoreParcel, parcelRecord, saveParcels } = await import('../backend/src/services/countyParcelService.js');
    const base = { PHY_ADDR1: '12 OAK ST', PHY_CITY: 'JACKSONVILLE', PHY_ZIPCD: 32205, OWN_ZIPCD: '32205', OWN_STATE: 'FL', DOR_UC: '001', JV: 150000, JV_HMSTD: 0, ACT_YR_BLT: 1975, SALE_YR1: 0, ASMNT_YR: 2026 };
    const estate = scoreParcel({ ...base, OWN_NAME: 'SMITH MARY ESTATE', OWN_STATE: 'GA', OWN_CITY: 'ATLANTA', OWN_ZIPCD: '30301', ACT_YR_BLT: 1950 }, { year: 2026 });
    assert.deepEqual(estate.signals, ['EST', 'OOS', 'OLD']);
    assert.equal(estate.score, 55);
    assert.equal(estate.reasons.length, 3);
    const home = scoreParcel({ ...base, OWN_NAME: 'JONES TOM', OWN_ZIPCD: '32099', JV_HMSTD: 150000 });
    assert.ok(!home.signals.includes('ABS'), 'a homesteaded owner is not absentee');
    assert.deepEqual(scoreParcel({ ...base, OWN_NAME: 'ACME HOMES LLC', OWN_ZIPCD: '32099', SALE_YR1: 2026 }, { year: 2026 }).signals, ['ABS', 'NEW', 'CORP']);
    assert.equal(scoreParcel({ ...base, OWN_NAME: 'ACME HOMES LLC' }).score, 0);
    assert.ok(scoreParcel({ ...base, OWN_NAME: 'CITY OF JACKSONVILLE' }).excluded);
    assert.ok(scoreParcel({ ...base, OWN_NAME: 'DOE JOHN', DOR_UC: '086' }).excluded);
    assert.ok(!scoreParcel({ ...base, OWN_NAME: 'ACME REAL ESTATE LLC' }).signals.includes('EST'));

    const p1 = `T${run}A`, p2 = `T${run}B`, p3 = `T${run}C`;
    const zip = '3' + String(Date.now()).slice(-4);
    await saveParcels([
        parcelRecord('DUV', { ...base, PARCEL_ID: p1, PHY_ZIPCD: zip, OWN_NAME: 'SMITH MARY ESTATE', OWN_STATE: 'GA', OWN_ZIPCD: '30301' }),
        parcelRecord('DUV', { ...base, PARCEL_ID: p2, PHY_ZIPCD: zip, OWN_NAME: 'JONES TOM', OWN_ZIPCD: '32099' }),
        parcelRecord('DUV', { ...base, PARCEL_ID: p3, PHY_ZIPCD: zip, OWN_NAME: 'STATE OF FLORIDA' }),
        parcelRecord('DUV', { ...base, PARCEL_ID: p3, PHY_ZIPCD: zip, OWN_NAME: 'STATE OF FLORIDA' })
    ]);
    const list = await asJson(await json('GET', `/county-parcels?county=DUV&zip=${zip}`));
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.rows.map(r => r.parcel_id), [p1, p2], 'ranked by score, public land left out');
    const est = await asJson(await json('GET', `/county-parcels?county=DUV&zip=${zip}&signals=EST`));
    assert.deepEqual(est.body.rows.map(r => r.parcel_id), [p1]);
    const sum = await asJson(await json('GET', '/county-parcels/summary?county=DUV'));
    assert.equal(sum.status, 200);
    assert.ok(sum.body.parcels >= 3 && sum.body.signals.find(s => s.code === 'EST').count >= 1);
    const csv = await json('GET', `/county-parcels?county=DUV&zip=${zip}&format=csv`);
    assert.match(csv.headers.get('content-type'), /text\/csv/);
    const text = await csv.text();
    assert.ok(text.startsWith('Score,Parcel') && text.includes('Estate / Heirs Owner'));

    const realFetch = globalThis.fetch;
    globalThis.fetch = (url, opts) => String(url).includes('arcgis.com') ? Promise.reject(new Error('offline in tests')) : realFetch(url, opts);
    try {
        const added = await asJson(await json('POST', '/county-parcels/add', { county: 'DUV', parcels: [p1, 'NOPE'] }));
        assert.equal(added.status, 200, JSON.stringify(added.body));
        assert.equal(added.body.added, 1);
        assert.equal(added.body.failed.length, 1);
        const again = await asJson(await json('POST', '/county-parcels/add', { county: 'DUV', parcels: [p1] }));
        assert.equal(again.body.existing, 1);
    } finally { globalThis.fetch = realFetch; }
    const { rows: [prop] } = await pool.query(`SELECT p.metadata FROM core.properties p JOIN intel.county_parcels c ON c.property_id = p.property_id WHERE c.parcel_id = $1`, [p1]);
    assert.equal(prop.metadata.lead_score, 55 - 5);
    assert.deepEqual(prop.metadata.lead_signals, ['EST', 'OOS']);
    const hidden = await asJson(await json('GET', `/county-parcels?county=DUV&zip=${zip}&hideAdded=1`));
    assert.deepEqual(hidden.body.rows.map(r => r.parcel_id), [p2]);
    assert.equal((await json('POST', '/county-parcels/pull', { county: 'MIA' })).status, 400);
    const ai = await asJson(await json('POST', '/ai/query', { query: 'Show me the best leads in Duval' }));
    assert.equal(ai.status, 200);
    assert.match(ai.body.answer, /Duval County/);
});

test('county lead finder: a pull that stops part way continues from the last parcel saved', async () => {
    const { CountyParcelService, pullSettings } = await import('../backend/src/services/countyParcelService.js');
    const ids = Array.from({ length: 1200 }, (_, i) => 9_000_000 + i);
    let failBatch = true, batches = 0;
    const realFetch = globalThis.fetch, retry = { ...pullSettings };
    pullSettings.retryMs = 1; pullSettings.tries = 2;
    globalThis.fetch = async (url, opts) => {
        if (!String(url).includes('arcgis.com')) return realFetch(url, opts);
        const p = new URLSearchParams(String(opts.body));
        if (p.get('returnIdsOnly')) return new Response(JSON.stringify({ objectIds: ids }));
        batches++;
        const want = p.get('objectIds').split(',').map(Number);
        if (failBatch && want[0] === ids[500]) throw new Error('timeout');
        return new Response(JSON.stringify({ features: want.map(id => ({ attributes: { OBJECTID: id, PARCEL_ID: `R${run}${id}`, OWN_NAME: 'DOE JANE', PHY_ZIPCD: 32003, OWN_ZIPCD: '32003', OWN_STATE: 'FL', DOR_UC: '001', ASMNT_YR: 2026 } })) }));
    };
    try {
        const first = await CountyParcelService.start('CLY', { actor: 'test' });
        await assert.rejects(first.job, /timeout/);
        const { rows: [stopped] } = await pool.query('SELECT status, rows_read, last_object_id FROM intel.county_pulls WHERE pull_id = $1', [first.pullId]);
        assert.equal(stopped.status, 'FAILED');
        assert.equal(stopped.rows_read, 500);
        assert.equal(Number(stopped.last_object_id), ids[499]);
        failBatch = false; batches = 0;
        const second = await CountyParcelService.start('CLY', { actor: 'test' });
        const done = await second.job;
        assert.equal(done.resumed, true);
        assert.equal(done.parcels, 1200);
        assert.equal(batches, 2, 'only the two missing batches were read again');
        const { rows: [{ n }] } = await pool.query(`SELECT count(*)::int AS n FROM intel.county_parcels WHERE county_code = 'CLY' AND parcel_id LIKE $1 AND on_roll`, [`R${run}%`]);
        assert.equal(n, 1200);
        // The page's numbers come from one saved count and match the table; the second visit does not read the table again.
        await pool.query(`UPDATE intel.county_parcels SET score = 45, signals = '{EST,OLD}', property_type = 'Condo' WHERE county_code = 'CLY' AND parcel_id IN ($1, $2)`, [`R${run}${ids[0]}`, `R${run}${ids[1]}`]);
        await pool.query(`UPDATE intel.county_parcels SET excluded = 'x' WHERE county_code = 'CLY' AND parcel_id = $1`, [`R${run}${ids[2]}`]);
        const direct = async w => (await pool.query(`SELECT count(*)::int AS n FROM intel.county_parcels WHERE county_code = 'CLY' AND on_roll ${w}`)).rows[0].n;
        const s = await CountyParcelService.summary('CLY');
        assert.deepEqual([s.parcels, s.eligible, s.hot, s.bands.s40], [await direct(''), await direct('AND excluded IS NULL'), await direct('AND excluded IS NULL AND score >= 40'), await direct('AND excluded IS NULL AND score >= 40 AND score < 60')]);
        assert.equal(s.signals.find(x => x.code === 'EST').count, await direct(`AND excluded IS NULL AND 'EST' = ANY(signals)`));
        assert.equal(s.types.find(t => t.type === 'Condo').n, await direct(`AND excluded IS NULL AND property_type = 'Condo'`));
        assert.equal(s.roll_year, 2026); assert.ok(!Number.isNaN(new Date(s.updated).getTime()));
        for (const f of [{}, { min: 40 }, { signals: ['EST', 'OLD'] }, { type: 'Condo' }, { type: 'Condo', min: 60 }]) {
            const l = await CountyParcelService.list('CLY', { ...f, limit: 5000 }); assert.equal(l.total, l.rows.length, JSON.stringify(f));
        }
        await pool.query(`UPDATE intel.county_parcels SET excluded = NULL WHERE county_code = 'CLY' AND parcel_id = $1`, [`R${run}${ids[2]}`]);
        assert.equal((await CountyParcelService.summary('CLY')).eligible, s.eligible, 'saved until the next pull');
    } finally { globalThis.fetch = realFetch; Object.assign(pullSettings, retry); }
});

test('go-live fixes: one stage list, lead property link, bulk actions only queue messages, follow-up without phone, disposition settings', async () => {
    const { stageGroupOf, STAGE_GROUPS } = await import('../backend/src/services/closingSteps.js');
    assert.deepEqual(STAGE_GROUPS.map(g => g.name), ['New Lead', 'Contacted', 'Appointment Set', 'Offer Sent', 'Under Contract', 'In Escrow', 'Dispositions', 'Assignment', 'Closed']);
    assert.equal(stageGroupOf(5).name, 'Under Contract');
    assert.equal(stageGroupOf(11).name, 'Closed');

    const prop = await makeProperty(`GL-${run}`);
    const lead = await asJson(await json('POST', '/leads', { name: `Golive ${run}`, phone: '9045550177', email: `golive-${run.toLowerCase()}@example.com`, address: '7 Golive Rd', source: 'Facebook' }));
    assert.equal(lead.status, 201);
    const leadId = lead.body.lead_id;

    const linked = await asJson(await json('PATCH', `/leads/${leadId}/property`, { propertyId: prop.property_id }));
    assert.equal(linked.status, 200);
    const { rows: [l1] } = await pool.query('SELECT property_id FROM core.leads WHERE lead_id = $1', [leadId]);
    assert.equal(l1.property_id, prop.property_id);
    assert.equal((await json('PATCH', `/leads/${leadId}/property`, { propertyId: crypto.randomUUID() })).status, 404, 'unknown property is refused');

    const staged = await asJson(await json('POST', '/seller-leads/bulk', { action: 'stage', stage: 'QUALIFIED', ids: [leadId] }));
    assert.equal(staged.status, 200);
    assert.equal(staged.body.done, 1);
    assert.equal((await json('POST', '/seller-leads/bulk', { action: 'stage', stage: 'NOT_A_STAGE', ids: [leadId] })).status, 400);

    const texted = await asJson(await json('POST', '/seller-leads/bulk', { action: 'text', message: 'Hi {first_name}, about {address}', ids: [leadId] }));
    assert.equal(texted.status, 200);
    assert.equal(texted.body.queuedOnly, true, 'bulk text is only queued for review');
    const { rows: queued } = await pool.query("SELECT status, recommended_template FROM core.outreach_texts WHERE phone LIKE '%5550177%' ORDER BY created_at DESC LIMIT 1");
    assert.equal(queued.length, 1);
    assert.match(queued[0].recommended_template, /^Hi Golive, about /);
    assert.notEqual(String(queued[0].status).toUpperCase(), 'SENT');

    const fu = await asJson(await json('POST', '/follow-ups', { seller: `Golive ${run}`, address: '7 Golive Rd', notes: 'Call back about the offer' }));
    assert.equal(fu.status, 201, 'a follow-up does not need a phone number');

    const saved = await asJson(await json('PUT', '/dispositions/settings', { defaultFee: 12000, blastScope: 'all', onlyPof: true, closeDays: 14, blastSubject: 'New deal', blastMessage: 'Details inside' }));
    assert.equal(saved.status, 200);
    const read = await asJson(await json('GET', '/dispositions/settings'));
    assert.equal(read.body.settings.defaultFee, 12000);
    assert.equal(read.body.settings.blastScope, 'all');
    const ready = await asJson(await json('GET', '/dispositions/blast/ready'));
    assert.equal(typeof ready.body.ready, 'boolean');
});

// ---------------------------------------------------------------- December 20 fix list
test('county sales file: only qualified improved sales are read, and the newest file link is chosen', async () => {
    const { parseSale, parseHome, newestFile, CountyFilesService } = await import('../backend/src/services/countyFilesService.js');
    const { deflateRawSync } = await import('node:zlib');
    const row = ({ parcel, date, price, qual = '01', vi = 'I', book = '20001' }) => {
        const c = Array(160).fill(' '); const put = (at, v) => [...v].forEach((x, i) => { c[at + i] = x; });
        put(0, '00003'); put(5, parcel); put(72, book); put(80, '00012'); put(88, qual); put(90, vi); put(95, date); put(130, String(price)); return c.join('');
    };
    const recent = new Date(Date.now() - 40 * 86400000), us = `${String(recent.getUTCMonth() + 1).padStart(2, '0')}/${String(recent.getUTCDate()).padStart(2, '0')}/${recent.getUTCFullYear()}`;
    assert.equal(parseSale(row({ parcel: '0358170000R', date: us, price: 185000 })).price, 185000);
    assert.equal(parseSale(row({ parcel: '0358170000R', date: us, price: 185000, qual: '11' })), null);
    assert.equal(parseSale(row({ parcel: '0358170000R', date: us, price: 185000, vi: 'V' })), null);
    assert.deepEqual(parseHome('00007|0358170000R|1|BR|Bedrooms|3.00'), { parcel: '0358170000R', building: '1', field: 'bedrooms', value: 3 });
    const page = 'href="/x/DCPAO-REAL-ESTATE-SALES-FIXED-FORMAT-TEXT-FILE-11-01-2026.zip?a=1" href="/x/DCPAO-REAL-ESTATE-SALES-FIXED-FORMAT-TEXT-FILE-12-01-2026.zip?a=1&amp;b=2"';
    assert.equal(newestFile(page, 'SALES').date, '2026-12-01');
    const zip = text => { const name = Buffer.from('a.txt'), data = deflateRawSync(Buffer.from(text)), h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt16LE(name.length, 26); return [Buffer.concat([h, name]).subarray(0, 20), Buffer.concat([h, name]).subarray(20), data]; };
    const parcel = `T${run}R`.slice(0, 12).padEnd(12, 'X');
    const out = await CountyFilesService.load('TST', 'SALES', { url: 'test', date: '2026-12-01' }, zip([row({ parcel, date: us, price: 150000 }), row({ parcel, date: us, price: 150000 }), row({ parcel, date: '01/05/2001', price: 9000000 })].join('\r\n') + '\r\n'));
    assert.equal(out.rows, 1);
    assert.equal((await CountyFilesService.salesOf('TST', [parcel]))[0].price, 150000);
    // A file that cannot be read keeps the earlier sales.
    await assert.rejects(CountyFilesService.load('TST', 'SALES', { url: 'test', date: '2027-01-01' }, zip('nothing useful\n')));
    assert.equal((await CountyFilesService.salesOf('TST', [parcel])).length, 1);
    assert.equal((await CountyFilesService.lastLoad('TST', 'SALES')).fileDate, '2026-12-01');
    await pool.query(`DELETE FROM intel.county_sales WHERE county_code = 'TST'`);
});

test('county bedrooms and bathrooms fill a property that has none, and never replace typed numbers', async () => {
    const p = await makeProperty(`77${run.slice(0, 5)}R`);
    const parcel = p.parcel_raw || `77${run.slice(0, 5)}R`;
    await pool.query(`INSERT INTO intel.county_parcels (county_code, parcel_id, bedrooms, bathrooms) VALUES ('DUV', $1, 3, 1) ON CONFLICT DO NOTHING`, [parcel]);
    await pool.query(`UPDATE core.properties SET metadata = coalesce(metadata, '{}'::jsonb) || '{"bedrooms":4}'::jsonb WHERE property_id = $1`, [p.property_id]);
    const { body } = await asJson(await json('GET', `/properties/${p.property_id}`));
    assert.equal(body.property.metadata.bedrooms, 4);
    assert.equal(Number(body.property.metadata.bathrooms), 1);
    await pool.query(`DELETE FROM intel.county_parcels WHERE parcel_id = $1`, [parcel]);
});

test('rent index is read by ZIP, with quoted names', async () => {
    const { readRentIndex } = await import('../backend/src/services/rentService.js');
    const index = readRentIndex(['RegionID,RegionName,State,City,Metro,2026-10-31,2026-11-30', '1,32208,FL,Jacksonville,"Jacksonville, FL",1340.2,1357.4', '2,10001,NY,New York,"New York, NY",4000,4100']);
    assert.deepEqual(index, { month: '2026-11', zips: { 32208: 1357 } });
});

test('text is cleaned and team alerts are kept out of a contact\'s conversation and history', async () => {
    const { readable, isInternalAlert, alertDetails } = await import('../backend/src/services/emailContent.js');
    assert.equal(readable('[Podio Feeds #1963] <p>Tom &amp;amp; Ann</p>'), 'Tom & Ann');
    const alert = 'Hi Dejon,New Lead at 12 Oak St! Call Tyler P at +19045551234 immediately!';
    assert.ok(isInternalAlert(alert)); assert.ok(isInternalAlert('Hi Dejon,New Lead at ! Call x@y.com at +19045551234 immediately!'));
    assert.ok(!isInternalAlert('Hi, please call me about my house'));
    assert.deepEqual(alertDetails(alert), { address: '12 Oak St', name: 'Tyler P', phone: '+19045551234' });
    const email = `tyler-${run.toLowerCase()}@example.test`, id = `th-${run}`;
    await pool.query(`INSERT INTO core.conversation_desk_platforms (platform_id, name, color) VALUES ('email', 'Email', '#d4a928') ON CONFLICT DO NOTHING`);
    await pool.query(`INSERT INTO core.conversation_desk_threads (id, platform_id, contact_name, contact_email, property_address, last_message_at) VALUES ($1, 'email', 'Tyler P', $2, '', now())`, [id, email]);
    await pool.query(`INSERT INTO core.conversation_desk_messages (id, thread_id, sender_type, sender_name, content, sent_at) VALUES ($1, $3, 'agent', 'Dejon', '<p>Hello &amp; thanks</p>', now() - interval '5 days'), ($2, $3, 'agent', 'Podio user', $4, now())`, [`m1-${run}`, `m2-${run}`, id, alert]);
    const { body } = await asJson(await json('GET', '/communications'));
    const t = body.threads.find(x => x.id === id);
    assert.equal(t.messages.length, 1); assert.equal(t.messages[0].text, 'Hello & thanks');
    assert.equal(t.phone, '+19045551234'); assert.equal(t.address, '12 Oak St');
    assert.ok(t.assignedRep, 'has someone responsible'); assert.match(t.followUpOn, /^\d{4}-\d{2}-\d{2}$/);
    const act = await asJson(await json('GET', `/activity?email=${encodeURIComponent(email)}`));
    assert.deepEqual(act.body.items.map(i => i.text), ['Hello & thanks']);
    // The day can be moved, and the thread remembers it.
    assert.equal((await json('PUT', `/communications/state/${id}`, { followUpOn: '2030-01-05' })).status, 200);
    assert.equal((await asJson(await json('GET', '/communications'))).body.threads.find(x => x.id === id).followUpOn, '2030-01-05');
    // A task named after the email knows the email and the conversation's phone.
    const task = await asJson(await json('POST', '/tasks', { title: `Follow up with ${email}`, category: 'Follow-Up' }));
    const listed = (await asJson(await json('GET', '/tasks'))).body.tasks.find(x => x.id === task.body.id);
    assert.equal(listed.contactEmail, email); assert.equal(listed.contactName, 'Tyler P');
    assert.equal((await json('PATCH', `/tasks/${task.body.id}`, { dueDate: '2030-02-01', title: 'Moved' })).status, 200);
    assert.equal((await asJson(await json('GET', '/tasks'))).body.tasks.find(x => x.id === task.body.id).dueOn, '2030-02-01');
});

test('search finds contracts, contacts and buyers as well as properties', async () => {
    await pool.query(`INSERT INTO crm.deal_funnel (id, code, milestone_index, address, seller) VALUES ($1, $1, 4, $2, 'Sam Seller')`, [`d-${run}`, `${run} Deal Road`]);
    await pool.query(`INSERT INTO crm.cash_buyers (id, full_name) VALUES ($1, $2)`, [`b-${run}`, `Buyer ${run}`]);
    await json('POST', '/contacts', { name: `Contact ${run}`, email: `c-${run}@example.test` });
    const types = (await asJson(await json('GET', `/search?q=${run}`))).body.results.map(r => r.type);
    for (const t of ['CONTRACT', 'BUYER', 'CONTACT']) assert.ok(types.includes(t), t);
});

test('address lookup brings the seller, and an email typed for them is saved to the contact', async () => {
    const address = `${run.slice(0, 4)}9 Lookup Lane`;
    await json('POST', '/contacts', { name: `Lena ${run}`, phone: '9045550147', property: `${address}, Jacksonville`, type: 'Seller' });
    const p = (await asJson(await json('POST', '/properties', { county_code: 'DUV', parcel_raw: `88${run.slice(0, 5)}R`, address_line1: address }))).body;
    const found = (await asJson(await json('GET', `/lookup/addresses?q=${encodeURIComponent(address.slice(0, 9))}`))).body.addresses.find(a => a.propertyId === p.property_id);
    assert.equal(found.sellers[0].name, `Lena ${run}`); assert.equal(found.sellers[0].email, '');
    assert.equal((await json('POST', '/lookup/contact', { contactId: found.sellers[0].contactId, email: 'not an email' })).status, 400);
    assert.equal((await json('POST', '/lookup/contact', { contactId: found.sellers[0].contactId, email: `lena-${run}@example.test` })).status, 200);
    const again = (await asJson(await json('GET', `/lookup/contacts?q=${encodeURIComponent('Lena ' + run)}`))).body.contacts[0];
    assert.equal(again.email, `lena-${run}@example.test`);
});

test('appointments: nothing is sent unless sending is on, times are Eastern, and a reminder goes out once', async () => {
    const { AppointmentService, easternInstant, composeMessage } = await import('../backend/src/services/appointmentService.js');
    assert.equal(easternInstant('2026-12-22', '2:00 PM').toISOString(), '2026-12-22T19:00:00.000Z');
    assert.equal(easternInstant('2026-07-01', '12:15 AM').toISOString(), '2026-07-01T04:15:00.000Z');
    const m = composeMessage({ date: '2026-12-22', time: '2:00 PM', contactName: 'Ann', address: '1 Oak St' }, 'new', { name: 'Dejon', phone: '904' });
    assert.equal(m.subject, 'Your appointment on Tuesday, Dec 22');
    assert.match(m.text, /^Hi Ann,\n\nYour appointment is set for Tuesday, December 22 at 2:00 PM ET\.\nAddress: 1 Oak St\n\nIf you need to change the time, reply to this email\.\n\nDejon\n904$/);

    const at = new Date(Date.now() + 40 * 60000), date = at.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), time = at.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
    const quiet = await asJson(await json('POST', '/calendar', { title: `Quiet ${run}`, date, time, contactEmail: 'ann@example.test' }));
    assert.equal(quiet.status, 201); assert.equal(quiet.body.sends, undefined);
    assert.equal((await json('POST', '/calendar', { title: 'x', date, time, sendChannels: ['email'] })).status, 400, 'no address to send to');
    // No provider in tests: the failure is kept on the event, not hidden.
    const sent = await asJson(await json('POST', '/calendar', { title: `Loud ${run}`, date, time, contactEmail: 'ann@example.test', sendChannels: ['email'], type: 'Video Meeting', meetingApp: 'jitsi', rep: 'Test Admin', reminders: [60, 15], clientReminders: true }));
    assert.equal(sent.body.sends[0].status, 'FAILED'); assert.match(sent.body.meetingUrl, /^https:\/\/meet\.jit\.si\/EliteHomesUSA-[0-9a-f]{12}$/);
    assert.equal((await fetch(`${base}/track/invite/${sent.body.inviteToken}`, { headers: { authorization: '' } })).status, 200);

    db.data.crm.calendar_events.find(e => e.id === sent.body.id).reminders_set_at = new Date(Date.now() - 2 * 86400000).toISOString();
    assert.equal((await AppointmentService.runReminders()).team, 1, 'the one hour reminder is due');
    assert.equal((await AppointmentService.runReminders()).team, 0, 'and is not repeated');
    const last = db.data.crm.calendar_events.find(e => e.id === sent.body.id).sends.at(-1);
    assert.deepEqual([last.kind, last.error], ['reminder', 'Not sent. No email service is connected to HushHawk yet.'], 'the client reminder passes the permission check and reaches the mail service');
    const { rows } = await pool.query('SELECT recipient FROM ops.notifications WHERE title LIKE $1', [`%Loud ${run}`]);
    assert.deepEqual(rows, [{ recipient: 'Test Admin' }]);
    db.data.crm.calendar_events = db.data.crm.calendar_events.filter(e => !e.title.endsWith(run)); db.persist();
});

test('Duval parcel numbers match the state roll in either format', async () => {
    const { rollParcel } = await import('../backend/src/services/parcelLookupService.js');
    assert.equal(rollParcel('DUV', '035817-0000'), '0358170000R');
    assert.equal(rollParcel('DUV', '0358170000R'), '0358170000R');
    assert.equal(rollParcel('CLA', '12-34-56'), '12-34-56');
});

test('the shared login is marked, so the Both option covers only the team, and its reminders still reach it', async () => {
    const { teamMembers } = await import('../backend/src/services/teamDirectory.js');
    const email = `shared-${crypto.randomUUID()}@example.test`;
    await pool.query(`INSERT INTO core.users (full_name, email, role, status, password_hash) VALUES ('Main Administrator', $1, 'SUPER_ADMIN', 'ACTIVE', 'x')`, [email]);
    try {
        const main = list => list.find(m => m.email === email);
        assert.equal(main(await teamMembers()), undefined, 'not offered to other people');
        assert.equal(main(await teamMembers('Main Administrator')).shared, true, 'offered to itself, marked as shared');
        assert.equal(main(await teamMembers('*')).email, email, 'a reminder can find its address');
        assert.ok((await teamMembers('*')).some(m => !m.shared));
    } finally { await pool.query('DELETE FROM core.users WHERE email = $1', [email]); }
});

test('after a restart the background jobs take turns, and a slow or failing one does not stop the rest', async () => {
    const { createScheduler } = await import('../backend/src/services/jobScheduler.js');
    const wait = ms => new Promise(r => setTimeout(r, ms)), log = [], results = [];
    let active = 0, most = 0;
    const schedule = createScheduler({ firstDelayMs: 20, turnLimitMs: 150, onResult: async (name, error) => { results.push([name, error?.message || null]); } });
    const job = (name, ms, fail) => async () => { active++; most = Math.max(most, active); log.push(name); await wait(ms); active--; if (fail) throw new Error('no'); };
    schedule('one', 60_000, job('one', 30));
    schedule('two', 60_000, job('two', 30, true));
    schedule('three', 60_000, job('three', 30));
    let urgent = 0;
    schedule('urgent', 60_000, async () => { urgent = log.length; await wait(1); }, { now: true });
    await wait(250);
    assert.deepEqual(log, ['one', 'two', 'three']);
    assert.equal(most, 1, 'only one at a time');
    assert.ok(urgent <= 1, 'an urgent job does not wait for a turn');
    assert.deepEqual(results.find(r => r[0] === 'two'), ['two', 'no']);
    schedule('stuck', 60_000, () => wait(600)); schedule('next', 60_000, async () => { log.push('next'); });
    await wait(300);
    assert.ok(log.includes('next'), 'the next job starts when one takes too long');
    let ticks = 0; schedule('often', 40, async () => { ticks++; });
    await wait(250); assert.ok(ticks >= 3, 'and jobs keep repeating');
});

test('a new event opens on the next free hour in Eastern time, never in the past', async () => {
    const { nextSlot } = await import('../src/extensions/elements/element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/views/appointments.js');
    const at = iso => new Date(iso), noon = at('2026-12-21T16:45:00Z'); // 11:45 AM Eastern
    assert.deepEqual(nextSlot('', [], noon), { date: '2026-12-21', time: '12:00' });
    assert.deepEqual(nextSlot('', [{ date: '2026-12-21', time: '12:00 PM' }, { date: '2026-12-21', time: '1:30 PM' }], noon), { date: '2026-12-21', time: '14:00' }, 'booked hours are skipped');
    assert.deepEqual(nextSlot('', [], at('2026-12-21T11:00:00Z')), { date: '2026-12-21', time: '09:00' }, 'early morning starts at 9');
    assert.deepEqual(nextSlot('', [], at('2026-12-22T01:00:00Z')), { date: '2026-12-22', time: '10:00' }, 'in the evening, the next day');
    assert.deepEqual(nextSlot('2026-12-21', [], at('2026-12-21T23:30:00Z')), { date: '2026-12-21', time: '19:00' }, 'a picked day is kept');
    assert.deepEqual(nextSlot('2026-12-28', [], noon), { date: '2026-12-28', time: '10:00' });
    assert.deepEqual(nextSlot('', [], at('2026-07-01T14:10:00Z')), { date: '2026-07-01', time: '11:00' }, 'summer time');
});

test('picking an address finds the person we already text about it, or the owner on the county record', async () => {
    const run = crypto.randomUUID().slice(0, 6), street = `${Math.floor(10000 + Math.random() * 80000)} Zq${run} Rd`;
    const { rows: [county] } = await pool.query(`SELECT county_id FROM ref.counties WHERE county_code = 'DUV'`);
    const { rows: [p] } = await pool.query(`INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, city, state_code, metadata) VALUES ($1, $2, $2, $3, 'Jacksonville', 'FL', '{"county_owner_of_record":"BRADFORD KEITHE"}') RETURNING property_id`, [county.county_id, `T${run}`.toUpperCase(), street]);
    const look = async () => (await asJson(await json('GET', `/lookup/addresses?q=${encodeURIComponent(street)}`))).body.addresses.find(a => a.propertyId === p.property_id);
    const first = (await look()).sellers;
    assert.deepEqual(first.map(s => [s.name, s.ownerOnRecord, s.email]), [['Bradford Keithe', true, '']]);
    const { rows: [platform] } = await pool.query('SELECT platform_id FROM core.conversation_desk_platforms LIMIT 1');
    const id = `th-${run}`;
    await pool.query(`INSERT INTO core.conversation_desk_threads (id, platform_id, contact_name, contact_phone, property_address) VALUES ($1, $2, $3, '+15715550147', $4), ($1 || 'x', $2, 'Alerts', NULL, $4)`, [id, platform.platform_id, `Keithe ${run}`, `${street}, Jacksonville, FL 32208, USA`]);
    await pool.query(`UPDATE core.conversation_desk_threads SET contact_email = 'no-reply@example.test' WHERE id = $1 || 'x'`, [id]);
    try {
        const seller = (await look()).sellers;
        assert.deepEqual(seller.map(s => [s.name, s.phone]), [[`Keithe ${run}`, '+15715550147']], 'the person, not the automatic sender');
        const owner = (await asJson(await json('GET', `/properties/${p.property_id}/owner`))).body;
        assert.deepEqual(owner.contacts.map(c => [c.name, c.phones]), [[`Keithe ${run}`, ['+15715550147']]]);
        assert.equal(owner.ownerOfRecord, 'BRADFORD KEITHE');
    } finally { await pool.query('DELETE FROM core.conversation_desk_threads WHERE id LIKE $1', [id + '%']); }
});

test('contact search puts names that start with the text first and leaves out automatic senders', async () => {
    const run = 'zz' + crypto.randomUUID().slice(0, 5);
    await json('POST', '/contacts', { name: `Kelly ${run}`, email: `${run}ell@example.test`, type: 'Seller' });
    await json('POST', '/contacts', { name: `${run}ell Moss`, email: `m-${run}@example.test`, type: 'Seller' });
    await json('POST', '/contacts', { name: `${run}ell Alerts`, email: `no-reply@${run}.test`, type: 'Seller' });
    await json('POST', '/contacts', { name: `Kelly2 ${run}`, email: `${run}ell2@example.test`, type: 'Seller' });
    const names = (await asJson(await json('GET', `/lookup/contacts?q=${run}ell`))).body.contacts.map(c => c.name);
    assert.equal(names[0], `${run}ell Moss`); assert.equal(names.length, 3); assert.ok(!names.some(n => /Alerts/.test(n)));
    const all = (await asJson(await json('GET', '/contacts'))).body.contacts.filter(c => c.name.includes(run));
    assert.deepEqual(all.filter(c => c.automated).map(c => c.name), [`${run}ell Alerts`]);
});

test('a task made from an automatic sender is marked, so it is not listed as a person to call', async () => {
    const { rows: [lead] } = await pool.query(`INSERT INTO core.leads (status, lead_kind) VALUES ('NEW', 'AUTOMATED') RETURNING lead_id`);
    const { rows: [real] } = await pool.query(`INSERT INTO core.leads (status, lead_kind) VALUES ('NEW', 'SELLER') RETURNING lead_id`);
    const ids = []; for (const l of [lead, real]) ids.push((await pool.query(`INSERT INTO core.tasks (title, linked_entity_type, linked_entity_id) VALUES ('Qualify lead', 'LEAD', $1) RETURNING task_id`, [l.lead_id])).rows[0].task_id);
    const tasks = (await asJson(await json('GET', '/tasks'))).body.tasks;
    assert.deepEqual(ids.map(id => tasks.find(t => t.id === id).automated), [true, false]);
});

test('SignNow sends a contract with the API key, tracks who signed, and older Dropbox Sign requests stay with Dropbox Sign', async () => {
    const hub = await import('../backend/src/services/integrationHub.js');
    const realFetch = globalThis.fetch, calls = [];
    const reply = (body, status = 200, type = 'application/json') => new Response(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), { status, headers: { 'Content-Type': type } });
    let signatures = [];
    process.env.SIGNNOW_API_KEY = 'sn-test-key';
    try {
        globalThis.fetch = async (url, init = {}) => {
            const u = String(url); calls.push({ u, method: init.method || 'GET', auth: init.headers?.Authorization, body: init.body });
            if (u === 'https://api.signnow.com/user') return reply({ primary_email: 'title@oakberry1.example' });
            if (u === 'https://api.signnow.com/document' && init.method === 'POST') return reply({ id: 'doc123' });
            if (u === 'https://api.signnow.com/document/doc123/invite') return JSON.parse(init.body).subject ? reply({ errors: [{ code: 65582, message: 'Upgrade your subscription plan to personalize invite subject and message.' }] }, 400) : reply({ result: 'success', id: 'inv1' });
            if (u === 'https://api.signnow.com/document/doc123') return reply({ id: 'doc123', document_name: 'Contract', signatures, fields: [], field_invites: [] });
            if (u === 'https://api.signnow.com/document/doc123/download?type=collapsed') return reply(new Uint8Array([37, 80, 68, 70]), 200, 'application/pdf');
            if (u.startsWith('https://api.hellosign.com/v3/signature_request/ds9')) return reply({ signature_request: { signature_request_id: 'ds9', is_complete: false, signatures: [] } });
            return reply({ error: 'unexpected ' + u }, 500);
        };
        assert.equal(hub.ESign.configured(), true);
        assert.equal(hub.ESign.provider, 'SignNow');
        const signers = [{ name: 'Seller One', email: 'seller1@example.test' }, { name: 'Buyer Two', email: 'buyer2@example.test' }];
        const sent = await hub.ESign.send({ title: 'Contract – 1 Main St', subject: 'Please sign', message: 'Thanks', signers, files: [{ name: 'c.pdf', contentType: 'application/pdf', base64: Buffer.from('%PDF').toString('base64') }] });
        assert.deepEqual([sent.provider, sent.requestId, sent.complete, sent.signers.map(s => s.status)], ['signnow', 'doc123', false, ['awaiting_signature', 'awaiting_signature']]);
        const invites = calls.filter(c => c.u.endsWith('/invite'));
        const accepted = invites.map(c => JSON.parse(c.body)).filter(b => !b.subject);
        assert.deepEqual(accepted.map(b => [b.to, b.from]), [['seller1@example.test', 'title@oakberry1.example'], ['buyer2@example.test', 'title@oakberry1.example']], 'one free-form invite per signer, from the account email; a plan without custom text gets the plain invite');
        assert.equal(invites.length, 4, 'each signer: first with the subject, then without it');
        assert.ok(calls.every(c => !c.u.includes('signnow') || c.auth === 'Bearer sn-test-key'), 'the API key is the Bearer token; no password anywhere');
        await assert.rejects(hub.ESign.send({ signers, files: [{ base64: 'AA==' }, { base64: 'AA==' }] }), /one document/);

        signatures = [{ email: 'Seller1@example.test', created: '1766400000' }];
        const half = await hub.ESign.status('doc123', { provider: 'signnow', signers, sentAt: sent.sentAt });
        assert.deepEqual([half.complete, half.signers.map(s => s.status)], [false, ['signed', 'awaiting_signature']]);
        signatures.push({ email: 'buyer2@example.test', created: '1766400100' });
        const done = await hub.ESign.status('doc123', { provider: 'signnow', signers });
        assert.equal(done.complete, true);
        assert.equal((await hub.ESign.files('doc123', 'signnow')).toString(), '%PDF');

        process.env.DROPBOX_SIGN_API_KEY = 'ds-key';
        const old = await hub.ESign.status('ds9', { provider: 'dropbox_sign' });
        assert.equal(old.provider, 'dropbox_sign', 'a request sent with Dropbox Sign is checked with Dropbox Sign');
        assert.equal(hub.integrationCapabilities().esign.provider, 'SignNow', 'SignNow wins when both keys are set');
    } finally { globalThis.fetch = realFetch; delete process.env.SIGNNOW_API_KEY; delete process.env.DROPBOX_SIGN_API_KEY; }
});

test('Zoho Calendar connects in the account\'s own region, reads events in 31-day pieces, and adds appointments at the right time', async () => {
    const hub = await import('../backend/src/services/integrationHub.js');
    // Only a real Zoho accounts server may get the client secret.
    assert.equal(hub.zohoAccountsServer('https://accounts.zoho.eu'), 'https://accounts.zoho.eu');
    assert.equal(hub.zohoAccountsServer('https://accounts.zoho.com.au'), 'https://accounts.zoho.com.au');
    assert.equal(hub.zohoAccountsServer(''), 'https://accounts.zoho.com');
    for (const bad of ['https://evil.example', 'https://accounts.zoho.com.evil.example', 'http://accounts.zoho.eu', 'https://accounts.zoho.eu/steal', 'https://accounts.zoho.eu:8443']) assert.throws(() => hub.zohoAccountsServer(bad), /unknown sign-in region/, bad);
    assert.equal(hub.zohoCalendarBase('https://accounts.zoho.eu'), 'https://calendar.zoho.eu/api/v1');
    assert.equal(hub.parseZohoTime('20261210T143000+0530'), '2026-12-10T09:00:00.000Z');
    assert.equal(hub.parseZohoTime('20261210T143000Z'), '2026-12-10T14:30:00.000Z');
    assert.equal(hub.parseZohoTime('20261210'), '2026-12-10');
    assert.equal(hub.zonedToUtc('2026-12-10T14:30:00', 'America/New_York').toISOString(), '2026-12-10T19:30:00.000Z', 'winter: ET is UTC-5');
    assert.equal(hub.zonedToUtc('2026-07-10T14:30:00', 'America/New_York').toISOString(), '2026-07-10T18:30:00.000Z', 'summer: ET is UTC-4');

    const realFetch = globalThis.fetch, calls = [];
    const reply = body => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    process.env.ZOHO_CLIENT_ID = 'zoho-id'; process.env.ZOHO_CLIENT_SECRET = 'zoho-secret';
    try {
        globalThis.fetch = async (url, init = {}) => {
            const u = String(url); calls.push({ u, method: init.method || 'GET', body: init.body ? String(init.body) : '', auth: init.headers?.Authorization });
            if (u === 'https://accounts.zoho.eu/oauth/v2/token') return reply(String(init.body).includes('authorization_code') ? { access_token: 'a1', refresh_token: 'r1', expires_in: 3600 } : { access_token: 'a2', expires_in: 3600 });
            if (u === 'https://calendar.zoho.eu/api/v1/calendars') return reply({ calendars: [{ uid: 'other', name: 'Other' }, { uid: 'cal1', name: 'Team', isdefault: true }] });
            if (u.startsWith('https://calendar.zoho.eu/api/v1/calendars/cal1/events?range=')) return reply({ events: [{ uid: 'e1@zoho.com', title: 'Walkthrough', isallday: false, dateandtime: { timezone: 'America/New_York', start: '20261210T100000-0500', end: '20261210T110000-0500' }, viewEventURL: 'https://calendar.zoho.eu/zc/viewevent/x' }] });
            if (u.startsWith('https://calendar.zoho.eu/api/v1/calendars/cal1/events?eventdata=')) return reply({ events: [{ uid: 'new1@zoho.com', viewEventURL: 'https://calendar.zoho.eu/zc/viewevent/new1', estatus: 'added' }] });
            return new Response(JSON.stringify({ error: 'unexpected ' + u }), { status: 500 });
        };
        const url = new URL(await hub.CalendarSync.startUrl('zoho', 'Admin'));
        assert.equal(url.origin + url.pathname, 'https://accounts.zoho.com/oauth/v2/auth');
        assert.deepEqual([url.searchParams.get('access_type'), url.searchParams.get('scope'), url.searchParams.get('redirect_uri')], ['offline', 'ZohoCalendar.calendar.READ,ZohoCalendar.event.ALL', 'https://api.example.test/api/v1/calendar-sync/zoho/callback']);
        await assert.rejects(hub.CalendarSync.finish('zoho', { code: 'c', state: url.searchParams.get('state'), accountsServer: 'https://evil.example' }), /unknown sign-in region/);
        assert.ok(!calls.some(c => c.u.includes('evil')), 'nothing was sent to the wrong server');
        const state2 = new URL(await hub.CalendarSync.startUrl('zoho', 'Admin')).searchParams.get('state');
        const out = await hub.CalendarSync.finish('zoho', { code: 'c', state: state2, accountsServer: 'https://accounts.zoho.eu' });
        assert.equal(out.account, 'Team calendar');
        assert.equal((await hub.CalendarSync.status()).zoho.connected, true);

        const events = await hub.CalendarSync.events('zoho', { from: '2026-12-01T00:00:00Z', to: '2027-02-15T00:00:00Z' });
        assert.equal(calls.filter(c => c.u.includes('/events?range=')).length, 3, '76 days is read in three pieces');
        assert.deepEqual([events.length, events[0].title, events[0].start, events[0].provider], [1, 'Walkthrough', '2026-12-10T15:00:00.000Z', 'zoho'], 'the same event in two pieces shows once');
        const pushed = await hub.CalendarSync.push('zoho', { title: 'Seller visit', date: '2026-12-10', time: '2:30 PM', address: '1 Main St' }, 'America/New_York');
        assert.deepEqual(pushed, { provider: 'zoho', externalId: 'new1@zoho.com', link: 'https://calendar.zoho.eu/zc/viewevent/new1' });
        const sentEvent = JSON.parse(new URL(calls.find(c => c.u.includes('eventdata=')).u).searchParams.get('eventdata'));
        assert.deepEqual([sentEvent.dateandtime.start, sentEvent.dateandtime.end, sentEvent.location], ['20261210T193000Z', '20261210T203000Z', '1 Main St']);
        assert.equal(calls.filter(c => c.u.endsWith('/oauth/v2/token') && c.body.includes('refresh_token')).length, 1, 'one access token is reused (Zoho limits new tokens)');
        assert.ok(calls.filter(c => c.u.includes('calendar.zoho.eu/api/v1/calendars/')).every(c => c.auth === 'Bearer a2'));
    } finally {
        globalThis.fetch = realFetch;
        await hub.CalendarSync.disconnect('zoho').catch(() => {});
        delete process.env.ZOHO_CLIENT_ID; delete process.env.ZOHO_CLIENT_SECRET;
    }
});

test('email goes out through the connected Microsoft 365 mailbox (Graph, no SMTP password), and only when that mailbox allowed sending', async () => {
    const hub = await import('../backend/src/services/integrationHub.js');
    const { CarrierDispatchService } = await import('../backend/src/services/carrierDispatchService.js');
    const realFetch = globalThis.fetch, calls = [];
    const reply = (body, status = 200) => new Response(status === 202 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    let grantedScope = 'openid email Calendars.ReadWrite User.Read Mail.Send';
    process.env.MS_CLIENT_ID = 'ms-id'; process.env.MS_CLIENT_SECRET = 'ms-secret';
    try {
        globalThis.fetch = async (url, init = {}) => {
            const u = String(url); calls.push({ u, method: init.method || 'GET', body: init.body ? String(init.body) : '', auth: init.headers?.Authorization });
            if (u === 'https://login.microsoftonline.com/common/oauth2/v2.0/token') return reply(String(init.body).includes('authorization_code') ? { access_token: 'm1', refresh_token: 'mr1', expires_in: 3600, scope: grantedScope } : { access_token: 'm2', expires_in: 3600 });
            if (u === 'https://graph.microsoft.com/v1.0/me') return reply({ mail: 'darren@hushhawk.example' });
            if (u === 'https://graph.microsoft.com/v1.0/me/sendMail') return reply(null, 202);
            return new Response(JSON.stringify({ error: 'unexpected ' + u }), { status: 500 });
        };
        const url = new URL(await hub.CalendarSync.startUrl('microsoft', 'Admin'));
        assert.ok(url.searchParams.get('scope').split(' ').includes('Mail.Send'), 'the Outlook sign-in asks for permission to send mail');
        await hub.CalendarSync.finish('microsoft', { code: 'c', state: url.searchParams.get('state') });
        assert.deepEqual(await hub.OutlookMail.state(), { ready: true, account: 'darren@hushhawk.example' });

        const sent = await CarrierDispatchService.dispatchEmail({ to: 'buyer@example.test', subject: 'Deal packet', text: 'Hi <there>\nSee attached' });
        assert.deepEqual([sent.success, sent.provider, sent.from], [true, 'outlook', 'darren@hushhawk.example']);
        const mail = calls.find(c => c.u.endsWith('/me/sendMail'));
        const msg = JSON.parse(mail.body);
        assert.equal(mail.auth, 'Bearer m2');
        assert.deepEqual([msg.message.subject, msg.message.toRecipients[0].emailAddress.address, msg.saveToSentItems], ['Deal packet', 'buyer@example.test', true]);
        assert.equal(msg.message.body.content, '<p>Hi &lt;there><br>See attached</p>', 'plain text is escaped and line breaks are kept');
        await CarrierDispatchService.refreshMailState();
        assert.deepEqual([CarrierDispatchService.getCarrierStatus().email.configured, CarrierDispatchService.getCarrierStatus().email.provider], [true, 'Outlook (darren@hushhawk.example)']);

        // A sign-in that did not grant Mail.Send (for example an admin refused it) does not claim email works.
        await hub.CalendarSync.disconnect('microsoft');
        grantedScope = 'openid email Calendars.ReadWrite User.Read';
        const state2 = new URL(await hub.CalendarSync.startUrl('microsoft', 'Admin')).searchParams.get('state');
        await hub.CalendarSync.finish('microsoft', { code: 'c', state: state2 });
        assert.equal((await hub.OutlookMail.state()).ready, false);
        const before = calls.filter(c => c.u.endsWith('/me/sendMail')).length;
        const notSent = await CarrierDispatchService.dispatchEmail({ to: 'buyer@example.test', subject: 'x', text: 'y' });
        assert.equal(notSent.provider === 'outlook', false);
        assert.equal(calls.filter(c => c.u.endsWith('/me/sendMail')).length, before, 'nothing was sent through Outlook');
    } finally {
        globalThis.fetch = realFetch;
        await hub.CalendarSync.disconnect('microsoft').catch(() => {});
        await CarrierDispatchService.refreshMailState();
        delete process.env.MS_CLIENT_ID; delete process.env.MS_CLIENT_SECRET;
    }
});

test('each of the 15 signals can have its own Outreach 1-3 letter; a signal without one uses the general letter', async () => {
    const Mail = await import('../backend/src/services/inHouseMailService.js');
    const { PDFDocument } = await import('pdf-lib');
    assert.equal(Mail.MAIL_SIGNALS.length, 15);
    assert.ok(['DIV', 'REO', 'FC', 'ABS'].every(c => Mail.MAIL_SIGNALS.some(s => s.code === c)));
    const page = async (w, h) => { const d = await PDFDocument.create(); d.addPage([w, h]).drawText('ART', { x: 20, y: h - 40 }); return Buffer.from(await d.save()); };
    const art = { letter: await page(612, 792), env: await page(684, 297) };
    const originalLoad = Mail.templateStore.load; Mail.templateStore.load = async key => (key.includes('env') ? art.env : art.letter);
    try {
        const tag = crypto.randomUUID().slice(0, 8);
        const general = await Mail.registerTemplate({ touch: 2, kind: 'LETTER', objectKey: `mail-templates/${tag}-general.pdf`, filename: 'general.pdf', actor: 't' });
        const fc = await Mail.registerTemplate({ touch: 2, kind: 'LETTER', pillar: 'fc', objectKey: `mail-templates/${tag}-fc.pdf`, filename: 'foreclosure T2.pdf', actor: 't' });
        assert.equal(fc.pillar_code, 'FC');
        await assert.rejects(Mail.registerTemplate({ touch: 2, kind: 'ENVELOPE', pillar: 'FC', objectKey: `mail-templates/${tag}-env.pdf`, filename: 'e.pdf', actor: 't' }), /Only a letter/);
        await assert.rejects(Mail.registerTemplate({ touch: 2, kind: 'LETTER', pillar: 'NOPE', objectKey: `mail-templates/${tag}-x.pdf`, filename: 'x.pdf', actor: 't' }), /Unknown signal/);
        // the signal letter does not replace the general one, and the general one does not replace the signal letter
        const active = await Mail.activeTemplates(2);
        assert.equal(active.letter.template_id, general.template_id);
        assert.equal(active.signalLetters.FC.template_id, fc.template_id);

        const status = (await asJson(await json('GET', '/direct-mail/inhouse/status'))).body;
        assert.equal(status.signals.length, 15);
        assert.equal(status.signals.find(s => s.code === 'FC').letters[1].filename, 'foreclosure T2.pdf');
        assert.equal(status.touches.find(t => t.touch === 2).letter.filename, 'general.pdf');
        const pv = await json('GET', '/direct-mail/inhouse/preview?touch=2&kind=LETTER&pillar=FC'); assert.equal(pv.status, 200, await pv.clone().text());

        // printing: a foreclosure piece gets the foreclosure letter, a probate piece the general one
        const signal = { bytes: art.letter, placement: {} }, plain = { bytes: await page(500, 700), placement: {} };
        const piece = (pillar, letterTemplateId) => ({ pillar, pillarName: pillar, letterTemplateId, ownerName: 'O', mailing: { street: 'S', city: 'C', state: 'FL', zip: '32000', lines: ['S', 'C, FL 32000'] }, crownKey: 'K', mailpieceId: 'HH-1', token: 'T', touch: 2, trackingUrl: 'https://x/y' });
        const pdf = await PDFDocument.load(await Mail.buildLettersPdf([piece('FC', fc.template_id), piece('PRB', null)], plain, null, { [fc.template_id]: signal }));
        assert.deepEqual(pdf.getPages().map(p => Math.round(p.getWidth())), [612, 500]);
        await assert.rejects(Mail.buildLettersPdf([piece('PRB', null)], null, null, {}), /no letter for PRB/);

        assert.equal((await json('DELETE', '/direct-mail/inhouse/signal-letter/2/FC')).status, 200);
        assert.equal((await Mail.activeTemplates(2)).signalLetters.FC, undefined);
        assert.equal((await json('DELETE', '/direct-mail/inhouse/signal-letter/2/FC')).status, 404);
    } finally { Mail.templateStore.load = originalLoad; }
});

test('contacts: a company with two contacts, two phones and emails, several segments, a channel link, info requests and a long-gap reply', async () => {
    const tag = crypto.randomUUID().slice(0, 6), stamp = String(Date.now()).slice(-6), num = n => '904' + stamp + n;
    const firm = `Example Law ${tag}`;
    const a = await asJson(await json('POST', '/contacts', { firstName: 'Alex', lastName: 'Morgan', role: 'Attorney', company: firm, type: 'Legal', phone: num(1), email: `alex-${tag}@example.test` }));
    assert.equal(a.status, 201, JSON.stringify(a.body));
    assert.equal(a.body.name, 'Alex Morgan');
    const b = await asJson(await json('POST', '/contacts', { name: 'Chris Reed', company: firm.toUpperCase(), type: 'Legal', email: `chris-${tag}@example.test` }));
    assert.equal(b.status, 201);
    assert.ok(a.body.companyId && a.body.companyId === b.body.companyId, 'both contacts link to one company record');

    // one person, two phones, two emails, two segments; the second phone cannot start a duplicate record
    const p = await asJson(await json('POST', '/contacts', { firstName: 'Maya', lastName: 'Reed', type: 'Realtor', phone: num(2), phone2: num(3), email: `maya-${tag}@example.test`, email2: `office-${tag}@example.test`,
        segments: ['Active agents / Realtors', 'Brokers / brokerages'], socials: { linkedin: { url: 'https://www.linkedin.com/in/example' } } }));
    assert.equal(p.status, 201, JSON.stringify(p.body));
    assert.deepEqual(p.body.segments, ['Active agents / Realtors', 'Brokers / brokerages']);
    assert.equal(p.body.socials.linkedin.url, 'https://www.linkedin.com/in/example');
    assert.equal(p.body.socials.facebook, null);
    const dupe = await asJson(await json('POST', '/contacts', { name: 'Maya R', phone: '(' + num(3).slice(0, 3) + ') ' + num(3).slice(3) }));
    assert.equal(dupe.status, 409);
    assert.equal(dupe.body.contactId, p.body.id);
    assert.equal((await json('PATCH', '/contacts/' + p.body.id, { socials: { facebook: 'http://facebook.com/x' } })).status, 400);

    // a contact reached long ago who replies much later keeps both events in one history
    assert.equal((await json('POST', `/contacts/${p.body.id}/activity`, { channel: 'Call', direction: 'OUTBOUND', at: '2024-08-01T15:00:00Z', note: 'Intro call' })).status, 201);
    assert.equal((await json('POST', `/contacts/${p.body.id}/activity`, { channel: 'Email', direction: 'INBOUND', at: '2026-08-01T15:00:00Z', note: 'Replied with a referral' })).status, 201);
    assert.equal((await json('POST', `/contacts/${p.body.id}/activity`, { channel: 'Deal', deal: '123 Example Ave' })).status, 201);
    const hist = (await asJson(await json('GET', `/contacts/${p.body.id}/activity`))).body;
    assert.ok(hist.items.some(i => i.text === 'Intro call') && hist.items.some(i => i.text === 'Replied with a referral'));
    assert.equal(new Date(hist.lastOutreach).toISOString(), '2024-08-01T15:00:00.000Z');
    assert.equal(new Date(hist.lastReply).toISOString(), '2026-08-01T15:00:00.000Z');
    const list = (await asJson(await json('GET', '/contacts'))).body;
    const maya = list.contacts.find(c => c.id === p.body.id);
    assert.equal(maya.dealsThisMonth, 1);
    assert.equal(new Date(maya.lastReply).toISOString(), '2026-08-01T15:00:00.000Z');
    assert.ok(list.companies.some(c => c.id === a.body.companyId));
    assert.equal(list.contacts.filter(c => c.companyId === a.body.companyId).length, 2);

    // incomplete profile: the ask is refused when nothing was sent, stops after a reply, and never runs past three asks
    const thin = await asJson(await json('POST', '/contacts', { name: 'Jordan', phone: num(4) }));
    assert.ok(thin.body.missing.includes('last name') && thin.body.missing.includes('email'));
    assert.ok(!thin.body.missing.includes('first name'), 'a one-word name still counts as a first name');
    assert.ok(!b.body.missing.includes('first name') && !b.body.missing.includes('last name'), 'a full name counts as first and last name');
    const first = await json('POST', `/contacts/${thin.body.id}/request-info`, { channel: 'TEXT' });
    assert.ok([403, 502].includes(first.status), 'no carrier in tests, so nothing is sent: ' + first.status);
    const { rows: none } = await pool.query("SELECT 1 FROM crm.contact_activity WHERE contact_id = $1 AND kind = 'INFO_REQUEST'", [thin.body.id]);
    assert.equal(none.length, 0, 'a failed ask is not logged as sent');
    await pool.query("INSERT INTO crm.contact_activity (contact_id, at, channel, direction, kind, outcome) VALUES ($1, now() - interval '9 days', 'Text', 'OUTBOUND', 'INFO_REQUEST', 'SENT')", [thin.body.id]);
    await json('POST', `/contacts/${thin.body.id}/activity`, { channel: 'Text', direction: 'INBOUND', note: 'Here is my email' });
    const afterReply = await asJson(await json('POST', `/contacts/${thin.body.id}/request-info`, { channel: 'TEXT' }));
    assert.equal(afterReply.status, 409);
    assert.match(afterReply.body.error, /replied/);
    await pool.query("INSERT INTO crm.contact_activity (contact_id, at, channel, direction, kind, outcome) SELECT $1, now() - interval '5 days', 'Text', 'OUTBOUND', 'INFO_REQUEST', 'SENT' FROM generate_series(1, 2)", [thin.body.id]);
    assert.match((await asJson(await json('POST', `/contacts/${thin.body.id}/request-info`, {}))).body.error, /3 times/);
    await json('PATCH', '/contacts/' + thin.body.id, { optedOut: true });
    assert.match((await asJson(await json('POST', `/contacts/${thin.body.id}/request-info`, {}))).body.error, /opted out/);
    // deal potential is stored and checked; results this month count toward the 2-5 target and show in the month totals
    assert.equal((await json('PATCH', '/contacts/' + a.body.id, { opportunity: 'Huge' })).status, 400);
    assert.equal((await asJson(await json('PATCH', '/contacts/' + a.body.id, { opportunity: 'High' }))).body.opportunity, 'High');
    assert.equal((await json('POST', `/contacts/${a.body.id}/activity`, { channel: 'Contract' })).status, 400, 'a contract names its deal');
    for (const ch of ['Opportunity', 'Referral']) assert.equal((await json('POST', `/contacts/${a.body.id}/activity`, { channel: ch, note: ch })).status, 201);
    assert.equal((await json('POST', `/contacts/${a.body.id}/activity`, { channel: 'Contract', deal: '9 Example Ct' })).status, 201);
    const after = (await asJson(await json('GET', '/contacts'))).body;
    assert.ok(after.month.opportunities >= 1 && after.month.referrals >= 1 && after.month.contracts >= 1 && after.month.dealsLinked >= 1, JSON.stringify(after.month));
    assert.equal(after.contacts.find(c => c.id === a.body.id).dealsThisMonth, 1);
    assert.deepEqual(after.month.target, { min: 2, max: 5 });

    // the ask cadence is set by the first ask and bounded: a new contact asks for company contacts with a 1-ask limit
    const solo = await asJson(await json('POST', '/contacts', { firstName: 'Sam', lastName: 'Chen', company: firm, type: 'Legal', phone: num(5), email: `sam-${tag}@example.test` }));
    assert.equal(solo.body.infoCadence.fixed, false);
    assert.match((await asJson(await json('POST', `/contacts/${solo.body.id}/request-info`, { ask: ['email'] }))).body.error, /already on file/);
    await pool.query("UPDATE crm.seller_contacts SET info_ask_max = 1, info_ask_gap_days = 7 WHERE id = $1", [solo.body.id]);
    await pool.query("INSERT INTO crm.contact_activity (contact_id, at, channel, direction, kind, outcome) VALUES ($1, now() - interval '30 days', 'Text', 'OUTBOUND', 'INFO_REQUEST', 'SENT')", [solo.body.id]);
    assert.match((await asJson(await json('POST', `/contacts/${solo.body.id}/request-info`, { ask: ['company contacts'], maxAsks: 5 }))).body.error, /1 times/, 'a later ask cannot raise the limit');
    await assert.rejects(pool.query('UPDATE crm.seller_contacts SET info_ask_max = 9 WHERE id = $1', [solo.body.id]), 'more than 5 asks is refused by the database');
});

test('tax list upload: parts, parcel match with the R suffix, TAX signal and score, cleared accounts, events on known properties', async () => {
    const { readReport, parseCsv } = await import('../backend/src/services/taxDelinquentService.js');
    assert.deepEqual(parseCsv('a,"b, c","d ""e"""\n1,2,3'), [['a', 'b, c', 'd "e"'], ['1', '2', '3']]);
    assert.throws(() => readReport('foo,bar\n1,2'), /Delinquent Accounts/);
    const tag = String(run).replace(/\D/g, '').slice(-6).padStart(6, '0');
    const [p1, p2, p3] = [1, 2, 3].map(i => `9${tag}00${i}`); // 10 digits, as Duval account numbers are without the dash
    await pool.query(`INSERT INTO intel.county_parcels (county_code, parcel_id, owner_name, signals, reasons, score) VALUES
        ('DUV', $1, 'A', '{ABS}', '{"absentee"}', 15), ('DUV', $2, 'B', '{}', '{}', 0), ('DUV', $3, 'C', '{}', '{}', 0)
        ON CONFLICT (county_code, parcel_id) DO UPDATE SET signals = EXCLUDED.signals, reasons = EXCLUDED.reasons, score = EXCLUDED.score`, [p1 + 'R', p2 + 'R', p3 + 'R']);
    const known = await makeProperty(p2 + 'R');
    const head = 'roll_year,tax_year,account_number,total_tax,balance_status,balance_amount,owner_name,situs_address,certificate_number,cert_status';
    const acct = p => `${p.slice(0, 6)}-${p.slice(6)}`;
    const upload = async (...parts) => {
        const start = await asJson(await json('POST', '/county-parcels/tax-list', { county: 'DUV', fileName: 'delinquent.csv' }));
        assert.equal(start.status, 201, JSON.stringify(start.body));
        for (const part of parts) {
            const r = await fetch(`${base}/county-parcels/tax-list/${start.body.importId}/part`, { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: part });
            assert.equal(r.status, 200, await r.clone().text());
        }
        return asJson(await json('POST', `/county-parcels/tax-list/${start.body.importId}/finish`, {}));
    };
    const first = await upload(`${head}\n2025,2024,${acct(p1)},900,UNPAID,"$1,250.40",A,1 X ST,,\n2025,2023,${acct(p1)},800,UNPAID,500,A,1 X ST,2024-123,SOLD`,
        `${head}\n2025,2024,${acct(p2)},700,UNPAID,700,B,2 X ST,,\n2025,2024,999999-9999,1,PAID,0,Z,9 X ST,,`);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.skipped, 1, 'a row with nothing owed is skipped');
    assert.ok(first.body.matched >= 2);
    const parcel = async id => (await pool.query("SELECT signals, reasons, score FROM intel.county_parcels WHERE county_code = 'DUV' AND parcel_id = $1", [id])).rows[0];
    const a = await parcel(p1 + 'R');
    assert.deepEqual(a.signals, ['ABS', 'TAX']);
    assert.equal(a.score, 40, 'absentee 15 + tax 25');
    assert.match(a.reasons[1], /\$1,750 owed for 2023–2024, tax certificate sold\./);
    assert.ok((await parcel(p2 + 'R')).signals.includes('TAX'));
    assert.deepEqual((await parcel(p3 + 'R')).signals, []);
    const ev = await pool.query("SELECT pillar_code, filing_amount FROM core.pillar_events WHERE property_id = $1 AND pillar_code = 'TAX'", [known.property_id]);
    assert.equal(ev.rows.length, 1, 'a property already in HushHawk gets a Tax Delinquency event');
    assert.equal(Number(ev.rows[0].filing_amount), 700);
    const list = await asJson(await json('GET', '/county-parcels?county=DUV&signals=TAX&q=' + p1));
    assert.equal(list.body.rows[0].parcel_id, p1 + 'R');

    // the next list no longer has p1 (paid): its signal comes off and its score drops back
    const second = await upload(`${head}\n2026,2025,${acct(p2)},700,UNPAID,710,B,2 X ST,,`);
    assert.ok(second.body.cleared >= 2, JSON.stringify(second.body));
    const paid = await parcel(p1 + 'R');
    assert.deepEqual([paid.signals, paid.reasons, paid.score], [['ABS'], ['absentee'], 15]);
    const status = await asJson(await json('GET', '/county-parcels/tax-list?county=DUV'));
    assert.equal(status.body.last.status, 'DONE');
    assert.equal(status.body.openAccounts, 1);
    const bad = await asJson(await json('POST', '/county-parcels/tax-list', { county: 'DUV' }));
    const wrong = await fetch(`${base}/county-parcels/tax-list/${bad.body.importId}/part`, { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: 'name,amount\nx,1' });
    assert.equal(wrong.status, 400);
    assert.equal((await json('POST', `/county-parcels/tax-list/${bad.body.importId}/finish`, {})).status, 409, 'a failed upload cannot be finished');
});

test('Google Meet: a meeting saved with Google Meet gets a Meet link from the connected Google Calendar', async () => {
    const { CalendarSync } = await import('../backend/src/services/integrationHub.js');
    const real = { token: CalendarSync.accessToken, fetch: globalThis.fetch };
    let sent = null;
    CalendarSync.accessToken = async () => 'test-token';
    globalThis.fetch = async (url, init) => {
        if (String(url).startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events')) {
            sent = { url: String(url), body: JSON.parse(init.body), auth: new Headers(init.headers).get('authorization') };
            return new Response(JSON.stringify({ id: 'g-evt-1', htmlLink: 'https://calendar.google.com/x', hangoutLink: 'https://meet.google.com/abc-defg-hij' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return real.fetch(url, init);
    };
    try {
        const made = await asJson(await json('POST', '/calendar', { title: `Meet ${run}`, date: '2027-01-15', time: '2:30 PM', type: 'Video Meeting', meetingApp: 'meet', durationMinutes: 45 }));
        assert.equal(made.status, 201, JSON.stringify(made.body));
        assert.equal(made.body.meetingUrl, 'https://meet.google.com/abc-defg-hij');
        assert.equal(made.body.googleEventId, 'g-evt-1');
        assert.match(sent.url, /conferenceDataVersion=1/);
        assert.equal(sent.auth, 'Bearer test-token');
        assert.equal(sent.body.conferenceData.createRequest.conferenceSolutionKey.type, 'hangoutsMeet');
        assert.deepEqual([sent.body.start.dateTime, sent.body.end.dateTime], ['2027-01-15T14:30:00', '2027-01-15T15:15:00']);
    } finally { CalendarSync.accessToken = real.token; globalThis.fetch = real.fetch; }
    // without a Google connection the save is refused with a clear message instead of making a meeting with no link
    const off = await asJson(await json('POST', '/calendar', { title: `Meet off ${run}`, date: '2027-01-15', time: '3 PM', meetingApp: 'meet' }));
    assert.ok(off.status >= 400, JSON.stringify(off.body));
    assert.match(off.body.error, /Google Calendar/);
});

test('Webex: a meeting saved with Webex gets a Webex link from the connected Webex account', async () => {
    const { CalendarSync } = await import('../backend/src/services/integrationHub.js');
    const real = { token: CalendarSync.accessToken, fetch: globalThis.fetch };
    let sent = null;
    CalendarSync.accessToken = async p => (p === 'webex' ? 'wx-token' : real.token(p));
    globalThis.fetch = async (url, init) => {
        if (String(url) === 'https://webexapis.com/v1/meetings') {
            sent = { body: JSON.parse(init.body), auth: new Headers(init.headers).get('authorization') };
            return new Response(JSON.stringify({ id: 'wx-1', meetingNumber: '2551234567', webLink: 'https://elite.webex.com/meet/j.php?MTID=abc' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return real.fetch(url, init);
    };
    try {
        const made = await asJson(await json('POST', '/calendar', { title: `Webex ${run}`, date: '2027-01-15', time: '2:30 PM', type: 'Video Meeting', meetingApp: 'webex', durationMinutes: 45 }));
        assert.equal(made.status, 201, JSON.stringify(made.body));
        assert.equal(made.body.meetingUrl, 'https://elite.webex.com/meet/j.php?MTID=abc');
        assert.equal(made.body.webexMeetingId, 'wx-1');
        assert.equal(sent.auth, 'Bearer wx-token');
        // Webex takes New York wall-clock time next to the timezone (a UTC time is refused); 45 minutes long
        assert.deepEqual([sent.body.start, sent.body.end, sent.body.timezone], ['2027-01-15 14:30:00', '2027-01-15 15:15:00', 'America/New_York']);
    } finally { CalendarSync.accessToken = real.token; globalThis.fetch = real.fetch; }
    // Webex is a meeting service: it never lists calendar events or takes pushed appointments
    assert.deepEqual(await CalendarSync.events('webex', {}), []);
    await assert.rejects(() => CalendarSync.push('webex', { title: 'x', date: '2027-01-15' }), /makes meetings/);
    // without a Webex connection the save is refused with a clear message
    const off = await asJson(await json('POST', '/calendar', { title: `Webex off ${run}`, date: '2027-01-15', time: '3 PM', meetingApp: 'webex' }));
    assert.ok(off.status >= 400, JSON.stringify(off.body));
    assert.match(off.body.error, /Webex/);
});

test('Deleting a meeting in HushHawk also deletes its Zoom meeting and its Google and Zoho Calendar copies; a copy that cannot be removed is named', async () => {
    const { CalendarSync, Zoom } = await import('../backend/src/services/integrationHub.js');
    const real = { token: CalendarSync.accessToken, zoho: CalendarSync.zoho, fetch: globalThis.fetch, zcreate: Zoom.create, zapi: Zoom.api };
    const calls = [];
    Zoom.create = async () => ({ id: 'z-77', joinUrl: 'https://us06web.zoom.us/j/77' });
    Zoom.api = async (path, init = {}) => { calls.push(`zoom ${init.method || 'GET'} ${path}`); return null; };
    CalendarSync.accessToken = async p => (p === 'google' ? 'g-token' : real.token(p));
    CalendarSync.zoho = async (path, o = {}) => {
        calls.push(`zoho ${o.method || 'GET'} ${path}${o.headers?.etag ? ' etag=' + o.headers.etag : ''}`);
        if (o.method === 'POST') return { events: [{ uid: 'zo-1', viewEventURL: 'https://calendar.zoho.com/e/1' }] };
        if (o.method === 'DELETE') return {};
        return { events: [{ uid: 'zo-1', etag: 1798000000 }] };
    };
    let googleFails = false;
    globalThis.fetch = async (url, init = {}) => {
        const u = String(url);
        if (u.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary/events')) {
            if (init.method === 'POST') return new Response(JSON.stringify({ id: 'g-1', htmlLink: 'https://calendar.google.com/e/1' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            calls.push(`google ${init.method} ${u.split('/').pop()}`);
            return googleFails ? new Response(JSON.stringify({ error: { message: 'Backend Error' } }), { status: 500, headers: { 'Content-Type': 'application/json' } }) : new Response(null, { status: 204 });
        }
        return real.fetch(url, init);
    };
    try {
        const made = await asJson(await json('POST', '/calendar', { title: `Zoom delete ${run}`, date: '2027-02-10', time: '11 AM', type: 'Video Meeting', meetingApp: 'zoom' }));
        assert.equal(made.status, 201, JSON.stringify(made.body));
        for (const p of ['google', 'zoho']) assert.equal((await asJson(await json('POST', `/calendar-sync/${p}/push`, { eventId: made.body.id }))).status, 200);
        const del = await asJson(await json('DELETE', `/calendar/events/${made.body.id}`));
        assert.equal(del.status, 200, JSON.stringify(del.body));
        assert.deepEqual(del.body.removedFrom.sort(), ['Google Calendar', 'Zoho Calendar', 'Zoom']);
        assert.deepEqual(del.body.notRemoved, []);
        assert.ok(calls.includes('zoom DELETE /meetings/z-77'), calls.join('\n'));
        assert.ok(calls.includes('google DELETE g-1'), calls.join('\n'));
        assert.ok(calls.includes('zoho DELETE /events/zo-1 etag=1798000000'), calls.join('\n')); // Zoho wants the event's etag
        // when an outside app refuses, HushHawk's own copy still goes and the answer names the app to clean up by hand
        googleFails = true;
        const again = await asJson(await json('POST', '/calendar', { title: `Google fails ${run}`, date: '2027-02-11', time: '9 AM' }));
        await json('POST', '/calendar-sync/google/push', { eventId: again.body.id });
        const del2 = await asJson(await json('DELETE', `/calendar/events/${again.body.id}`));
        assert.equal(del2.status, 200);
        assert.deepEqual(del2.body.removedFrom, []);
        assert.equal(del2.body.notRemoved[0].app, 'Google Calendar');
        assert.match(del2.body.notRemoved[0].error, /Backend Error/);
        assert.equal((await asJson(await json('GET', '/calendar'))).body.events.some(e => e.id === again.body.id), false);
        // a plain appointment with no outside copy deletes as before
        const plain = await asJson(await json('POST', '/calendar', { title: `Plain ${run}`, date: '2027-02-12', time: '9 AM' }));
        const del3 = await asJson(await json('DELETE', `/calendar/events/${plain.body.id}`));
        assert.deepEqual([del3.status, del3.body.removedFrom, del3.body.notRemoved], [200, [], []]);
    } finally { Object.assign(CalendarSync, { accessToken: real.token, zoho: real.zoho }); Object.assign(Zoom, { create: real.zcreate, api: real.zapi }); globalThis.fetch = real.fetch; }
});

test('Connections: a sign-in the provider refuses shows as Disconnected with the reason and fix, posts one Slack alert, and clears on reconnect; outages do not count', async () => {
    const hub = await import('../backend/src/services/integrationHub.js');
    const { CalendarSync, ConnectionHealth, kvSet, kvGet, sealSecret } = hub;
    const realEnv = { id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET, hook: process.env.SLACK_WEBHOOK_URL };
    const real = { tokenRequest: CalendarSync.tokenRequest, fetch: globalThis.fetch, stored: await kvGet('integration:calendar:google'), health: await kvGet('connections:health') };
    const posts = [];
    Object.assign(process.env, { GOOGLE_CLIENT_ID: 'test-id', GOOGLE_CLIENT_SECRET: 'test-secret', SLACK_WEBHOOK_URL: 'https://hooks.slack.com/services/T000/B000/test' });
    globalThis.fetch = async (url, init) => { if (String(url).startsWith('https://hooks.slack.com/')) { posts.push(JSON.parse(init.body).text); return new Response('ok', { status: 200 }); } return real.fetch(url, init); };
    let answer = () => { throw Object.assign(new Error('Google Calendar: invalid_grant'), { status: 400 }); };
    CalendarSync.tokenRequest = async () => answer();
    try {
        await kvSet('connections:health', {});
        await kvSet('integration:calendar:google', { token: sealSecret({ refresh: 'old-refresh' }), account: 'team calendar', connectedAt: new Date().toISOString() });
        // an outage is not a disconnection
        answer = () => { throw Object.assign(new TypeError('fetch failed'), {}); };
        assert.equal((await ConnectionHealth.checkAll()).google, 'check failed (temporary)');
        assert.equal((await asJson(await json('GET', '/connections/problems'))).body.problems.length, 0);
        // a refused sign-in is
        answer = () => { throw Object.assign(new Error('Google Calendar: invalid_grant'), { status: 400 }); };
        assert.equal((await ConnectionHealth.checkAll()).google, 'disconnected');
        await ConnectionHealth.checkAll(); // still broken the next day: no second Slack message
        await new Promise(r => setTimeout(r, 50));
        const probs = (await asJson(await json('GET', '/connections/problems'))).body.problems;
        assert.equal(probs.length, 1);
        assert.equal(probs[0].key, 'google');
        assert.match(probs[0].reason, /signed HushHawk out/);
        assert.match(probs[0].fix, /Calendar/);
        const st = (await asJson(await json('GET', '/calendar-sync/status'))).body.providers.google;
        assert.equal(st.connected, false);
        assert.match(st.problem.reason, /expired or was cancelled/);
        assert.equal(posts.length, 1, posts.join('\n'));
        assert.match(posts[0], /Google Calendar is disconnected/);
        // once the sign-in works again (reconnect, or the daily renewal succeeds) the problem clears
        answer = () => ({ access_token: 'fresh', expires_in: 3600 });
        assert.equal((await ConnectionHealth.checkAll()).google, 'ok');
        assert.equal((await asJson(await json('GET', '/connections/problems'))).body.problems.length, 0);
        assert.equal((await asJson(await json('GET', '/calendar-sync/status'))).body.providers.google.connected, true);
    } finally {
        CalendarSync.tokenRequest = real.tokenRequest; globalThis.fetch = real.fetch;
        await kvSet('integration:calendar:google', real.stored || null); await kvSet('connections:health', real.health || {});
        for (const [k, v] of [['GOOGLE_CLIENT_ID', realEnv.id], ['GOOGLE_CLIENT_SECRET', realEnv.secret], ['SLACK_WEBHOOK_URL', realEnv.hook]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    }
});

test('Slack: a scheduled video meeting is posted to the team channel, with a 15-minute reminder sent once; nothing posts without a webhook', async () => {
    const { Slack } = await import('../backend/src/services/slackService.js');
    const { AppointmentService } = await import('../backend/src/services/appointmentService.js');
    const real = { fetch: globalThis.fetch, hook: process.env.SLACK_WEBHOOK_URL };
    const posts = [];
    globalThis.fetch = async (url, init) => {
        if (String(url).startsWith('https://hooks.slack.com/')) { posts.push(JSON.parse(init.body).text); return new Response('ok', { status: 200 }); }
        return real.fetch(url, init);
    };
    try {
        // no webhook: nothing is posted and the check says what to set
        delete process.env.SLACK_WEBHOOK_URL;
        await assert.rejects(() => Slack.test(), /SLACK_WEBHOOK_URL/);
        const quiet = await asJson(await json('POST', '/calendar', { title: `Quiet ${run}`, date: '2027-02-01', time: '10:00 AM', meetingUrl: 'https://meet.jit.si/EliteHomesUSA-abc', meetingApp: 'jitsi' }));
        assert.equal(quiet.status, 201, JSON.stringify(quiet.body));
        await new Promise(r => setTimeout(r, 50));
        assert.equal(posts.length, 0);
        // a webhook that is not Slack's is refused
        process.env.SLACK_WEBHOOK_URL = 'https://example.com/hook';
        assert.equal(Slack.configured(), false);
        process.env.SLACK_WEBHOOK_URL = 'https://hooks.slack.com/services/T000/B000/xyz';
        assert.match(await Slack.test(), /webhook is set/);
        const st = await asJson(await json('GET', '/meetings/slack'));
        assert.deepEqual([st.body.connected, st.body.channel], [true, '#meetings']);
        assert.ok(!JSON.stringify(st.body).includes('hooks.slack.com'));
        // a video meeting is announced with its join link; markup in the title cannot make its own link
        const made = await asJson(await json('POST', '/calendar', { title: `Walkthrough <https://evil.test|click> ${run}`, date: '2027-02-01', time: '2:30 PM', meetingUrl: 'https://meet.jit.si/EliteHomesUSA-def', meetingApp: 'jitsi', rep: 'Dejon Ellis' }));
        assert.equal(made.status, 201, JSON.stringify(made.body));
        await new Promise(r => setTimeout(r, 50));
        assert.equal(posts.length, 1);
        assert.match(posts[0], /New meeting/);
        assert.match(posts[0], /Mon, Feb 1 at 2:30 PM ET/);
        assert.match(posts[0], /<https:\/\/meet\.jit\.si\/EliteHomesUSA-[\w-]+\|Join on Elite Meeting Room>/); // the server names the Elite room itself
        assert.doesNotMatch(posts[0], /<https:\/\/evil/);
        // a meeting with no link is not posted
        await asJson(await json('POST', '/calendar', { title: `No link ${run}`, date: '2027-02-01', time: '3 PM' }));
        await new Promise(r => setTimeout(r, 50));
        assert.equal(posts.length, 1);
        // 15 minutes before: one reminder, and only once even if the timer runs again
        const at = new Date('2027-02-01T19:30:00Z'); // 2:30 PM New York
        posts.length = 0;
        await AppointmentService.runReminders(new Date(at.getTime() - 14 * 60000));
        await AppointmentService.runReminders(new Date(at.getTime() - 13 * 60000));
        const mine = posts.filter(t => t.includes(run) && t.includes('Walkthrough'));
        assert.equal(mine.length, 1, JSON.stringify(posts));
        assert.match(mine[0], /Starting in 15 minutes/);
    } finally {
        globalThis.fetch = real.fetch;
        if (real.hook === undefined) delete process.env.SLACK_WEBHOOK_URL; else process.env.SLACK_WEBHOOK_URL = real.hook;
    }
});

test('Teams (free plan): the team saves one standing Teams link, and a meeting saved with Teams gets it', async () => {
    // before a link is saved, Teams meetings are refused with a clear message
    await json('PUT', '/meetings/teams-link', { url: '' });
    const early = await asJson(await json('POST', '/calendar', { title: `Teams early ${run}`, date: '2027-03-01', time: '10:00 AM', meetingApp: 'teams' }));
    assert.equal(early.status, 409);
    assert.match(early.body.error, /Teams link/);
    // only Teams addresses are accepted
    const bad = await asJson(await json('PUT', '/meetings/teams-link', { url: 'https://evil.test/meet/123' }));
    assert.equal(bad.status, 400);
    const link = 'https://teams.live.com/meet/9300000000000?p=TestOnlyLink';
    const saved = await asJson(await json('PUT', '/meetings/teams-link', { url: link }));
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal((await asJson(await json('GET', '/meetings/teams-link'))).body.url, link);
    // a new meeting with Teams gets the standing link
    const made = await asJson(await json('POST', '/calendar', { title: `Teams meeting ${run}`, date: '2027-03-01', time: '11:00 AM', meetingApp: 'teams' }));
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal(made.body.meetingUrl, link);
    assert.equal(made.body.meetingApp, 'teams');
    await json('PUT', '/meetings/teams-link', { url: '' });
});

test('Webex: the sign-in return address works without a HushHawk session and sends problems back to Video Meetings', async () => {
    // Webex returns the browser here with only code and state; the login check must let it through like Google's.
    const r = await fetch(base + '/calendar-sync/webex/callback?code=x&state=not-a-real-state', { headers: { authorization: '' }, redirect: 'manual' });
    assert.equal(r.status, 302);
    assert.match(r.headers.get('location'), /^\/video-meetings\?sync_error=/);
});

test('one person, every channel: the property comes from their messages, and each panel replies only to the person on screen', async () => {
    const { findAddresses, sameRecipient, propertyFor } = await import('../backend/src/services/personConversation.js');
    assert.deepEqual(findAddresses(['Can you look at 4038 Lockhart Drive, Jacksonville FL 32210?', 'also 1863 E 27th St']).map(a => [a.street, a.zip]), [['4038 LOCKHART DR', '32210'], ['1863 E 27TH ST', '']]);
    assert.equal(sameRecipient('(904) 555-0101', '+19045550101'), true);
    assert.equal(sameRecipient('pat@example.com', 'other@example.com'), false);
    assert.equal(sameRecipient('', 'anyone@example.com'), true);

    const word = 'Zq' + run.replace(/\d/g, '').slice(0, 4).toLowerCase() + 'x', street = `4038 ${word.toUpperCase()} DR`, phone = '904' + String(Date.now()).slice(-7);
    await pool.query(`INSERT INTO intel.county_parcels (county_code, parcel_id, address_line1, city, postal_code, living_area, bedrooms, bathrooms) VALUES ('DUV', $1, $2, 'JACKSONVILLE', '32210', 1482, 3, 2)`, [`PC-${run}`, street]);
    const email = `pc-${run.toLowerCase()}@example.com`, thread = `th-pc-${run}`;
    await pool.query("INSERT INTO core.conversation_desk_threads (id, platform_id, contact_name, contact_email, property_address, status) VALUES ($1, 'email', 'Jamie Panel', $2, '', 'OPEN')", [thread, email]);
    await pool.query(`INSERT INTO core.conversation_desk_messages (id, thread_id, sender_type, sender_name, content, sent_at) VALUES ($1, $2, 'lead', 'Jamie Panel', $3, now())`, [`m-pc-${run}`, thread, `Subject: Estimate — The roof at 4038 ${word} Drive needs work.`]);
    await pool.query('INSERT INTO crm.seller_contacts (id, seller_name, email, phone) VALUES ($1, $2, $3, $4)', [`ct-pc-${run}`, 'Jamie Panel', email, phone]);

    const found = await asJson(await json('GET', `/communications/property?threads=${thread}`));
    assert.equal(found.status, 200);
    assert.equal(found.body.property.address, street);
    assert.deepEqual([found.body.property.zip, found.body.property.livingArea, found.body.property.beds, found.body.property.baths], ['32210', 1482, 3, 2]);
    assert.ok(found.body.from.email && found.body.from.text);
    assert.equal((await propertyFor([`th-none-${run}`])).property, null);

    // A reply that would reach someone other than the person on screen is refused, and nothing is sent.
    const wrong = await asJson(await json('POST', '/communications/messages', { threadId: thread, text: 'Hello', channel: 'email', expectTo: 'someone-else@example.com' }));
    assert.equal(wrong.status, 409);
    assert.match(wrong.body.error, /would go to .*not someone-else@example.com.*draft was kept/);
    // A text from the email conversation goes to the phone on their Contacts record; a send that fails leaves no empty text conversation.
    const text = await asJson(await json('POST', '/communications/messages', { threadId: thread, text: 'Hi Jamie', channel: 'text', expectTo: phone }));
    assert.notEqual(text.status, 409, JSON.stringify(text.body));
    const { rows } = await pool.query(`SELECT id FROM core.conversation_desk_threads WHERE contact_phone = $1`, [phone]);
    if (text.status >= 400) assert.equal(rows.length, 0);
    else assert.equal(rows.length, 1);
    await pool.query('DELETE FROM core.conversation_desk_messages WHERE thread_id = $1', [thread]);
    await pool.query('DELETE FROM core.conversation_desk_threads WHERE id = $1 OR contact_phone = $2', [thread, phone]);
    await pool.query('DELETE FROM crm.seller_contacts WHERE email = $1', [email]);
    await pool.query('DELETE FROM intel.county_parcels WHERE parcel_id = $1', [`PC-${run}`]);
});

test('Dec 24 notes: spam screening never opens links, and a reply is owed only when they wrote last and nobody answered or reviewed it', async () => {
    const { screenJunk } = await import('../backend/src/services/junkScreen.js');
    const { waitingOnUs } = await import('../backend/src/services/commFollowUp.js');
    assert.equal(screenJunk('You are a lottery winner! Verify your account to claim the prize: https://x.example').color, 'red');
    assert.equal(screenJunk('Would you make a cash offer on 4038 Lockhart Drive, Jacksonville FL 32210?').color, 'green');
    assert.equal(screenJunk('Hello there').color, 'amber');
    for (const t of ['prize winner verify your account', 'cash offer on 12 Main St', 'hi']) assert.match(screenJunk(t).reason, /Links and attachments were not opened\.$/);
    assert.equal(waitingOnUs({ lastIn: 10, lastOut: 5 }), true);
    assert.equal(waitingOnUs({ lastIn: 10, lastOut: 12 }), false);
    assert.equal(waitingOnUs({ lastIn: 10, lastOut: 5 }, { reviewed: 11 }), false);
    assert.equal(waitingOnUs({ lastIn: 10, lastOut: 5 }, { spam: 'spam' }), false);
});

test('Dec 24 notes: Work These First Complete keeps 30 days of sign-offs, and reopening brings the item back', async () => {
    const id = `work-${run}`;
    const done = await asJson(await json('POST', `/dashboard/work/${id}/complete`, { title: 'Call Sam' }));
    assert.equal(done.status, 201, JSON.stringify(done.body));
    let hist = await asJson(await json('GET', '/dashboard/work/history?days=30'));
    assert.equal(hist.status, 200);
    const item = (hist.body.items || []).find(x => x.id === id);
    assert.ok(item && item.by && item.at, JSON.stringify(hist.body).slice(0, 300));
    assert.equal((await asJson(await json('DELETE', `/dashboard/work/${id}/complete`))).status, 200);
    hist = await asJson(await json('GET', '/dashboard/work/history?days=30'));
    assert.equal((hist.body.items || []).some(x => x.id === id), false);
});

test('Dec 24 notes: Title & Escrow lists in-escrow deals with outstanding items and saves the escrow file; documents are found by address', async () => {
    const id = `d-te-${run}`, address = `${run} Escrow Lane`;
    await pool.query(`INSERT INTO crm.deal_funnel (id, code, milestone_index, address, seller, title_agency) VALUES ($1, $1, 6, $2, 'Tia Seller', 'First Coast Title')`, [id, address]);
    try {
        const list = await asJson(await json('GET', '/title-escrow'));
        assert.equal(list.status, 200);
        const row = list.body.rows.find(d => d.id === id);
        assert.ok(row, 'the in-escrow deal is listed');
        assert.ok(row.outstanding.length > 0);
        const bad = await asJson(await json('PUT', `/title-escrow/${id}`, { depositStatus: 'Maybe' }));
        assert.equal(bad.status, 400);
        const saved = await asJson(await json('PUT', `/title-escrow/${id}`, { contactName: 'Pat Closer', depositAmount: 5000, depositStatus: 'Received', requirements: [{ text: 'HOA estoppel letter', done: false }] }));
        assert.equal(saved.status, 200, JSON.stringify(saved.body));
        const again = (await asJson(await json('GET', '/title-escrow'))).body.rows.find(d => d.id === id);
        assert.equal(again.contact.name, 'Pat Closer');
        assert.equal(again.deposit.status, 'Received');
        assert.equal(again.inEscrow, true);
        assert.ok(again.outstanding.some(o => /HOA estoppel/.test(o.text)));
        const found = await asJson(await json('GET', `/documents/find?q=${encodeURIComponent(address)}`));
        assert.equal(found.status, 200);
        assert.equal(found.body.matches[0].kind, 'deal');
        assert.equal(found.body.matches[0].deal.seller, 'Tia Seller');
        // Without an AI key the request reader hands back to the page's own rules; an empty request is refused.
        const read = await asJson(await json('POST', '/documents/understand', { text: `Assignment for ${address} to Pat Buyer` }));
        assert.equal(read.status, 200);
        if (!process.env.OPENAI_API_KEY && !process.env.GEMINI_API_KEY) assert.equal(read.body.engine, 'rules');
        assert.equal((await json('POST', '/documents/understand', { text: '' })).status, 400);
    } finally {
        await pool.query('DELETE FROM crm.deal_funnel WHERE id = $1', [id]);
        await pool.query('DELETE FROM ops.kv_store WHERE key = $1', [`escrow:${id}`]);
    }
});

test('Dec 24 notes: a contact earns one star per closed deal, and a linked deal adds a star only once it closes', async () => {
    const contact = `ct-star-${run}`, deal = `d-star-${run}`, address = `${run} Star Court`;
    await pool.query('INSERT INTO crm.seller_contacts (id, seller_name, email) VALUES ($1, $2, $3)', [contact, 'Star Person', `star-${run.toLowerCase()}@example.com`]);
    await pool.query(`INSERT INTO crm.deal_funnel (id, code, milestone_index, address, seller) VALUES ($1, $1, 6, $2, 'Star Person')`, [deal, address]);
    try {
        assert.equal((await asJson(await json('POST', `/contacts/${contact}/activity`, { channel: 'Deal', deal: `${deal} · ${address}`, note: 'From the email of Dec 19' }))).status, 201);
        let act = await asJson(await json('GET', `/contacts/${contact}/activity`));
        assert.equal(act.body.closedDeals.length, 0, 'not closed yet, no star');
        await pool.query('UPDATE crm.deal_funnel SET milestone_index = 11 WHERE id = $1', [deal]);
        assert.equal((await asJson(await json('POST', `/contacts/${contact}/activity`, { channel: 'Closed', deal: '9 Other St' }))).status, 201);
        act = await asJson(await json('GET', `/contacts/${contact}/activity`));
        assert.deepEqual(act.body.closedDeals.map(d => d.address).sort(), [address, '9 Other St'].sort());
    } finally {
        await pool.query('DELETE FROM crm.contact_activity WHERE contact_id = $1', [contact]);
        await pool.query('DELETE FROM crm.seller_contacts WHERE id = $1', [contact]);
        await pool.query('DELETE FROM crm.deal_funnel WHERE id = $1', [deal]);
    }
});

test('Dec 24 notes: a canceled meeting stays in history as Canceled, leaves the calendar, and the organizer notice is recorded', async () => {
    const id = crypto.randomUUID();
    db.data.crm.calendar_events.unshift({ id, date: '2030-01-07', time: '9:00 AM', title: `Cancel test ${run}`, rep: 'Dejon Ellis', contactName: 'Jamie Lee', created_at: new Date().toISOString() });
    try {
        const r = await asJson(await json('POST', `/calendar/events/${id}/cancel`, { channels: [], reason: 'Moved' }));
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.event.status, 'Canceled');
        assert.equal(r.body.notices[0].channel, 'notification');
        assert.equal(r.body.notices[0].to, 'Dejon Ellis');
        assert.equal((await asJson(await json('POST', `/calendar/events/${id}/cancel`, {}))).status, 409);
        const cal = await asJson(await json('GET', '/calendar'));
        assert.equal(cal.body.events.some(e => e.id === id), false);
        const all = await asJson(await json('GET', '/calendar?include=canceled'));
        assert.equal(all.body.events.find(e => e.id === id).status, 'Canceled');
    } finally {
        const i = db.data.crm.calendar_events.findIndex(e => e.id === id); if (i >= 0) db.data.crm.calendar_events.splice(i, 1);
    }
});

test('KindPorch leads: own secret, own source, one lead per request, team edits kept', async () => {
    const secret = 'kp-' + crypto.randomUUID(), id = 'kp-' + crypto.randomUUID();
    const send = (body, key = secret) => json('POST', '/webhooks/kindporch', body, { authorization: '', ...(key ? { 'x-kindporch-secret': key } : {}) }).then(asJson);
    const lead = { id, brand: 'KindPorch', name: 'Kind Person', phone: '+19045550123', email: '', address: '12 MAIN ST, JACKSONVILLE, FL 32202', considering: 'Keeping my home', score: 65, source: 'Facebook', agreed_to: ['call'], consent: 'contact-v3', notes: 'Call after 5' };
    delete process.env.KINDPORCH_WEBHOOK_SECRET;
    assert.equal((await send(lead)).status, 503);
    process.env.KINDPORCH_WEBHOOK_SECRET = secret;
    assert.equal((await send(lead, null)).status, 401);
    assert.equal((await send(lead, process.env.WEBHOOK_SECRET)).status, 401);
    assert.equal((await send({ ...lead, brand: 'Other' })).status, 400);
    assert.equal((await send({ ...lead, name: '', phone: '' })).status, 400);
    const both = await Promise.all([send(lead), send(lead)]);
    assert.deepEqual(both.map(r => r.status).sort(), [200, 201]);
    assert.equal(both[0].body.leadId, both[1].body.leadId);
    const leadId = both[0].body.leadId;
    const find = async () => (await asJson(await json('GET', '/seller-leads'))).body.leads.filter(l => l.kindporch?.id === id);
    let rows = await find();
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].source, rows[0].lead_source, rows[0].address, rows[0].city, rows[0].zip, rows[0].leadKind, rows[0].score, rows[0].notes], ['KindPorch', 'KINDPORCH', '12 MAIN ST', 'JACKSONVILLE', '32202', rows[0].leadKind, 65, 'Call after 5']);
    // KindPorch may correct what it sent, but never what the team changed here.
    await pool.query(`UPDATE core.people SET full_name = 'Team Name' WHERE person_id = (SELECT person_id FROM core.leads WHERE lead_id = $1)`, [leadId]);
    assert.equal((await send({ ...lead, name: 'New Name', phone: '+19045550124' })).status, 200);
    rows = await find();
    assert.deepEqual([rows.length, rows[0].name, rows[0].phone], [1, 'Team Name', '+19045550124']);
    delete process.env.KINDPORCH_WEBHOOK_SECRET;
});

test('Properties page (Dec 28 layout): library rows, desk numbers and spread, due diligence, logged activity, favorites and team collections', async () => {
    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const tag = `PD${Date.now() % 1000000}`;
    const { rows: [p] } = await pool.query(`INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, city, state_code, postal_code, assessed_value, metadata)
        VALUES ($1, $2, $2, '3541 Desk Test Ave', 'Jacksonville', 'FL', '32209', 169000, '{"bedrooms":3,"bathrooms":2,"living_area_sqft":1352,"county_owner_of_record":"CARTER JAMES R"}') RETURNING property_id`, [county.county_id, tag]);
    const id = p.property_id;
    try {
        const lib = await asJson(await json('GET', '/property-desk/library'));
        assert.equal(lib.status, 200, JSON.stringify(lib.body));
        const row = lib.body.properties.find(x => x.id === id);
        assert.ok(row, 'the property is in the library');
        assert.equal(row.status, 'Research');
        assert.equal(row.value, 169000);
        assert.equal(row.owner, 'CARTER JAMES R');
        assert.equal(row.spread, null, 'no spread until repairs and ARV are known');
        assert.equal(lib.body.diligence.length, 10);

        assert.equal((await json('PATCH', `/property-desk/${id}`, { status: 'Sold' })).status, 400);
        assert.equal((await json('PATCH', `/property-desk/${id}`, { contact_email: 'nope' })).status, 400);
        const saved = await asJson(await json('PATCH', `/property-desk/${id}`, { status: 'Active deal', repairs: '$42,000', arv: '285000', contact_phone: '(904) 555-0101' }));
        assert.equal(saved.status, 200, JSON.stringify(saved.body));
        let desk = await asJson(await json('GET', `/property-desk/${id}`));
        assert.equal(desk.body.property.status, 'Active deal');
        assert.equal(desk.body.property.spread, 285000 - 169000 - 42000);
        assert.equal(desk.body.property.arvSource, 'Team');
        assert.equal(desk.body.property.phone, '(904) 555-0101');

        const dd = await asJson(await json('PUT', `/property-desk/${id}/diligence`, { c7: 'Vacant per owner, Dec 27', c0: '' }));
        assert.equal(dd.status, 200);
        assert.deepEqual(Object.keys(dd.body.diligence), ['c7']);
        assert.equal(dd.body.diligence.c7.value, 'Vacant per owner, Dec 27');

        assert.equal((await json('POST', `/property-desk/${id}/entries`, { kind: 'Fax', message: 'x' })).status, 400);
        assert.equal((await json('POST', `/property-desk/${id}/entries`, { kind: 'Call', message: 'x', happened_at: '2099-01-01T00:00' })).status, 400);
        assert.equal((await json('POST', `/property-desk/${id}/entries`, { kind: 'Call', direction: 'Outgoing', person: 'James Carter', message: 'Discussed repairs' })).status, 201);
        assert.equal((await json('POST', `/property-desk/${id}/entries`, { kind: 'Note', message: 'Roof replaced 2019' })).status, 201);
        desk = await asJson(await json('GET', `/property-desk/${id}`));
        assert.equal(desk.body.logs[0].msg, 'Discussed repairs');
        assert.equal(desk.body.notes[0].msg, 'Roof replaced 2019');
        assert.equal(desk.body.property.diligence.c7.value, 'Vacant per owner, Dec 27');

        assert.equal((await asJson(await json('PUT', `/property-desk/${id}/favorite`, { star: true }))).body.star, true);
        assert.equal((await asJson(await json('GET', '/property-desk/library'))).body.properties.find(x => x.id === id).star, true);
        await json('PUT', `/property-desk/${id}/favorite`, { star: false });

        const col = await asJson(await json('POST', '/property-desk/collections', { name: `Review ${tag}` }));
        assert.equal(col.status, 201);
        assert.equal((await json('POST', '/property-desk/collections', { name: `Review ${tag}` })).status, 409);
        const added = await asJson(await json('PUT', `/property-desk/collections/${col.body.id}`, { property_id: id, add: true }));
        assert.deepEqual(added.body.ids, [id]);
        assert.deepEqual((await asJson(await json('PUT', `/property-desk/collections/${col.body.id}`, { property_id: id, add: false }))).body.ids, []);
        await pool.query('DELETE FROM crm.property_collections WHERE collection_id = $1', [col.body.id]);
        assert.equal((await json('GET', '/property-desk/not-an-id')).status, 400);
    } finally {
        await pool.query('DELETE FROM core.properties WHERE property_id = $1', [id]);
    }
});

test('SkipHawk (Dec 29 layout): deed names, possible links, reviewed connections, contacts, Reverse Skip, queue and notes', async () => {
    const { deedNames } = await import('../backend/src/services/skipHawkService.js');
    assert.deepEqual(deedNames('STANCIK JERRY S & DIANE L LIFE').map(x => x.name), ['Jerry S Stancik', 'Diane L Stancik']);
    assert.equal(deedNames('TRUITT INEZ J ESTATE')[0].estate, true);
    assert.equal(deedNames('R & V PROPERTIES LLC').length, 1, 'a company stays one owner');
    const tag = `SH${Date.now() % 1000000}`, A = `${tag}A`, B = `${tag}B`, C = `${tag}C`;
    const mail = `77 ${tag} TEST LN, JACKSONVILLE, FL, 32209`;
    await pool.query(`INSERT INTO intel.county_parcels (county_code, parcel_id, address_line1, city, postal_code, owner_name, owner_mailing, signals, score, roll_year) VALUES
        ('DUV', $1, '3541 SKIP TEST AVE', 'JACKSONVILLE', '32209', 'ZQCARTER JAMES R & MARY', $4, '{ABS,OLD,NEW}', 40, 2026),
        ('DUV', $2, '12 OTHER TEST ST', 'JACKSONVILLE', '32209', 'ZQCARTER ERIC', $4, '{}', 5, 2026),
        ('DUV', $3, '9 CARE TEST RD', 'JACKSONVILLE', '32209', 'ZQSMITH ANN ESTATE', 'C/O ZQ HELPER, 1 MAIN ST, JACKSONVILLE, FL, 32207', '{EST}', 30, 2026)`, [A, B, C, mail]);
    const base = `/skip-hawk/file/DUV/${A}`;
    try {
        let f = await asJson(await json('GET', base));
        assert.equal(f.status, 200, JSON.stringify(f.body));
        assert.deepEqual(f.body.people.slice(0, 2).map(x => [x.name, x.role, x.status]), [['James R Zqcarter', 'Owner', 'Documented'], ['Mary Zqcarter', 'Co-owner', 'Documented']]);
        const link = f.body.people.find(x => x.key === `mail:DUV:${B}`);
        assert.ok(link, 'same tax-bill address and surname is a possible link');
        assert.equal(link.status, 'Pending');
        assert.equal(f.body.mailing.street, `77 ${tag.charAt(0)}${tag.slice(1).toLowerCase()} Test Ln`);
        assert.equal(f.body.sellerSignals, 2, 'NEW lowers the score and is not a seller signal');
        const care = await asJson(await json('GET', `/skip-hawk/file/DUV/${C}`));
        assert.equal(care.body.people.find(x => x.key === 'rep').name, 'Zq Helper');
        assert.equal(care.body.people[0].estate, true);

        assert.equal((await json('POST', `${base}/decisions`, { key: link.key, status: 'Documented', reason: '' })).status, 400);
        assert.equal((await json('POST', `${base}/decisions`, { key: 'owner', status: 'Rejected', reason: 'not allowed' })).status, 400);
        assert.equal((await json('POST', `${base}/people`, { name: 'Linda Reed', relation: 'Aunt' })).status, 400);
        const aunt = await asJson(await json('POST', `${base}/people`, { name: 'Linda Reed', relation: 'Aunt', source: 'Family notice 2024-118' }));
        const cousin = await asJson(await json('POST', `${base}/people`, { name: 'Marcus Reed', relation: 'Cousin', source: 'Family notice 2024-118', via: aunt.body.key }));
        const blocked = await asJson(await json('POST', `${base}/decisions`, { key: cousin.body.key, status: 'Documented', reason: 'Notice names him' }));
        assert.equal(blocked.status, 409, 'the cousin cannot be confirmed before the aunt');
        assert.match(blocked.body.error, /Linda Reed/);
        assert.equal((await json('POST', `${base}/decisions`, { key: aunt.body.key, status: 'Documented', reason: 'Probate filing lists her' })).status, 200);
        assert.equal((await json('POST', `${base}/decisions`, { key: cousin.body.key, status: 'Documented', reason: 'Notice names him' })).status, 200);
        assert.equal((await json('POST', `${base}/decisions`, { key: aunt.body.key, status: 'Rejected', reason: 'Wrong Linda' })).status, 200);
        f = await asJson(await json('GET', base));
        assert.equal(f.body.people.find(x => x.key === aunt.body.key).status, 'Rejected');
        assert.equal(f.body.decisions.length, 3, 'earlier decisions stay in the log');

        assert.equal((await json('POST', `${base}/contacts`, { key: 'owner', kind: 'Phone', value: '555', source: 'Owner call' })).status, 400);
        assert.equal((await json('POST', `${base}/contacts`, { key: 'owner', kind: 'Phone', value: '(904) 555-0101' })).status, 400, 'a source is required');
        assert.equal((await json('POST', `${base}/contacts`, { key: 'owner', kind: 'Phone', value: '(904) 555-0101', source: 'Owner call Dec 29' })).status, 200);
        assert.equal((await json('POST', `${base}/contacts`, { key: 'owner', kind: 'Phone', value: '904.555.0101', source: 'again' })).status, 409);
        f = await asJson(await json('GET', base));
        assert.equal(f.body.people[0].contacts[0].value, '(904) 555-0101');
        assert.equal(f.body.traced, true);
        const rev = await asJson(await json('GET', '/skip-hawk/reverse?kind=Phone&value=9045550101'));
        assert.ok(rev.body.results.some(r => r.parcel === A && r.exact));
        const byName = await asJson(await json('GET', '/skip-hawk/reverse?kind=Social&value=&first=James&last=Zqcarter'));
        assert.ok(byName.body.results.some(r => r.parcel === A && !r.exact));
        const id = f.body.people[0].contacts[0].id;
        assert.equal((await json('DELETE', `${base}/contacts/${id}`)).status, 400, 'removing needs a reason');
        assert.equal((await json('DELETE', `${base}/contacts/${id}?reason=Wrong%20number`)).status, 200);

        assert.equal((await json('POST', `${base}/addresses`, { key: 'owner', street: '1 New St', city: 'Jacksonville, FL 32209', source: 'Owner confirmed' })).status, 200);
        assert.equal((await asJson(await json('GET', base))).body.people[0].mailing.street, '1 New St');
        assert.equal((await json('POST', `${base}/notes`, { body: '' })).status, 400);
        assert.equal((await json('POST', `${base}/notes`, { body: 'Called county clerk' })).status, 200);

        assert.equal((await asJson(await json('POST', '/skip-hawk/queue', { items: [{ county: 'DUV', parcel: A }] }))).body.added, 1);
        const q = await asJson(await json('GET', '/skip-hawk/queue'));
        assert.ok(q.body.waiting.some(x => x.parcel === A));
        const csv = await json('GET', '/skip-hawk/queue/export').then(r => r.text());
        assert.match(csv, /ZQCARTER JAMES R & MARY/);
        assert.equal((await json('DELETE', `/skip-hawk/queue/DUV/${A}`)).status, 200);

        const s = await asJson(await json('GET', '/skip-hawk/summary?zip=32209'));
        assert.equal(s.status, 200, JSON.stringify(s.body));
        assert.ok(s.body.total >= 3 && s.body.pending >= 0);
        const found = await asJson(await json('GET', `/skip-hawk/search?q=${encodeURIComponent('James Zqcarter')}`));
        assert.ok(found.body.rows.some(r => r.parcel === A), 'owner search works in either name order');
        const ev = await asJson(await json('GET', '/skip-hawk/events'));
        assert.ok(ev.body.events.some(e => e.parcel === A && e.action === 'Case note saved'));
        assert.equal((await json('GET', '/skip-hawk/file/DUV/NOPE-NOT-THERE')).status, 404);
    } finally {
        for (const t of ['skip_people', 'skip_decisions', 'skip_contacts', 'skip_addresses', 'skip_notes', 'skip_queue', 'skip_events']) await pool.query(`DELETE FROM crm.${t} WHERE parcel_id = ANY($1)`, [[A, B, C]]);
        await pool.query('DELETE FROM intel.county_parcels WHERE parcel_id = ANY($1)', [[A, B, C]]);
    }
});

test('Foreclosure (FORE, Duval field guide): complete batches only, replay adds nothing, stages, parcel link, CrownKey and the snapshot check', async () => {
    const { stageOf, dateOnly, compareSnapshot } = await import('../backend/src/services/foreclosureService.js');
    assert.equal(dateOnly('').value, null, 'unknown stays empty');
    assert.equal(dateOnly('0').ok, false, 'never a zero date');
    assert.equal(dateOnly('12/17/2026').value, '2026-12-17');
    assert.equal(stageOf([{ signal_id: 'FORE-01' }, { signal_id: 'FORE-10' }, { signal_id: 'FORE-13' }]), 'auction');
    assert.equal(stageOf([{ signal_id: 'FORE-10' }, { signal_id: 'FORE-13' }, { signal_id: 'FORE-14' }]), 'judgment', 'a cancelled sale falls back to the judgment');
    assert.equal(stageOf([{ signal_id: 'FORE-13' }, { signal_id: 'FORE-16' }]), 'hold');
    assert.equal(stageOf([{ signal_id: 'FORE-16' }, { signal_id: 'FORE-17' }]), 'closed');
    assert.equal(stageOf([{ signal_id: 'FORE-18' }, { signal_id: 'FORE-19' }]), 'title_filed');

    const tag = `FC${Date.now() % 1000000}`, parcel = `${tag}0000R`, caseId = `16-2026-CA-${tag}-AXXX-MA`;
    await pool.query(`INSERT INTO intel.county_parcels (county_code, parcel_id, address_line1, city, postal_code, owner_name, roll_year) VALUES ('DUV', $1, '7 FORE TEST DR', 'JACKSONVILLE', '32210', 'ZQFORE OWEN', 2026)`, [parcel]);
    const H = 'case_id,case_alias,court_status,parcel_RE,crownkey,event_id,signal_id,raw_description,effective_date,entered_date,recorded_at,sale_occurrence,previous_sale_at,sale_at,sale_status,source,source_url,source_locator,version,observed_at,review_reason';
    const row = (ev, sig, eff, extra = {}) => [caseId, '2026-CA-' + tag, 'OPEN', `${tag}-0000`, '', ev, sig, `"${sig} test, with comma"`, eff, eff, '', extra.occ || '', '', extra.sale || '', extra.status || '', 'CORE', '', 'D' + ev, '1', '', ''].join(',');
    const good = [H, row('3', 'FORE-01', '2026-01-02'), row('4', 'FORE-02', '2026-01-05'), row('37', 'FORE-10', '2026-12-17'),
        row('40', 'FORE-11', '2026-12-22', { occ: 1, sale: '2027-02-02T11:00:00-05:00', status: 'scheduled' })].join('\n');
    const load = async (batchId, csv, extra = {}) => asJson(await json('POST', '/foreclosure/import/events', { batchId, source: 'CORE', csv, cutoffAt: '2026-12-28T00:00:00Z', ...extra }));
    try {
        const bad = await load(`${tag}-bad`, good + '\n' + row('41', 'FORE-99', '0'));
        assert.equal(bad.status, 200, JSON.stringify(bad.body));
        assert.equal(bad.body.status, 'partial', 'one bad row stops the whole batch');
        assert.equal(bad.body.rejected, 1);
        assert.equal((await pool.query('SELECT count(*)::int n FROM fore.events WHERE case_id = $1', [caseId])).rows[0].n, 0, 'nothing written from a partial batch');
        assert.equal((await pool.query(`SELECT count(*)::int n FROM fore.checkpoints WHERE batch_id = $1`, [`${tag}-bad`])).rows[0].n, 0);
        const short = await load(`${tag}-short`, good, { expectedRows: 5 });
        assert.equal(short.body.status, 'partial', 'provider total must match');
        assert.equal((await load(`${tag}-empty`, H)).body.status, 'failed', 'an empty file never replaces records');

        const ok = await load(`${tag}-1`, good);
        assert.equal(ok.body.status, 'complete', JSON.stringify(ok.body));
        assert.equal(ok.body.new, 4);
        const bells = (await pool.query(`SELECT title, priority, action_url FROM ops.notifications WHERE metadata->>'case' = $1`, [caseId])).rows;
        assert.equal(bells.length, 1, 'one bell per case, for its latest key step');
        assert.equal(bells[0].title, 'Foreclosure · Sale notice');
        assert.equal(bells[0].priority, 'HIGH');
        assert.ok((await pool.query(`SELECT 1 FROM ops.notifications WHERE metadata->>'batch' = $1`, [`${tag}-bad`])).rows.length, 'a refused batch warns the team');
        assert.equal((await load(`${tag}-1`, good)).status, 409, 'the same batch ID cannot load twice');
        const replay = await load(`${tag}-2`, good);
        assert.equal(replay.body.repeated, 4, 'a replayed batch adds nothing');
        assert.equal(replay.body.new, 0);
        assert.equal((await pool.query(`SELECT count(*)::int n FROM ops.notifications WHERE metadata->>'case' = $1`, [caseId])).rows[0].n, 1, 'a replay rings no new bell');

        let c = await asJson(await json('GET', `/foreclosure/cases/${caseId}`));
        assert.equal(c.status, 200, JSON.stringify(c.body));
        assert.equal(c.body.stage, 'auction');
        assert.equal(c.body.parcelId, parcel, 'RE# with a dash resolves to the roll parcel');
        assert.equal(c.body.crownkey, `DUV-${parcel}-FORE-001`);
        assert.equal(c.body.timeline.length, 4);
        assert.equal(c.body.timeline[0].description, 'FORE-01 test, with comma');
        assert.equal(c.body.timeline[3].recorded, null, 'unknown recorded time stays empty');
        assert.equal(new Date(c.body.nextSale).toISOString(), '2027-02-02T16:00:00.000Z', 'sale time keeps its offset');

        const sum = await asJson(await json('GET', '/foreclosure/summary'));
        assert.equal(sum.body.views.length, 8);
        assert.ok(sum.body.views.find(v => v.key === 'auction').count >= 1);
        const list = await asJson(await json('GET', `/foreclosure/cases?view=auction&q=${tag}`));
        assert.equal(list.body.rows[0].caseId, caseId);

        assert.equal((await json('POST', `/foreclosure/cases/${caseId}/actions`, { action: 'hold' })).status, 400, 'a reason is required');
        c = await asJson(await json('POST', `/foreclosure/cases/${caseId}/actions`, { action: 'hold', reason: 'Bankruptcy filing seen on docket' }));
        assert.equal(c.body.stage, 'hold');
        c = await asJson(await json('POST', `/foreclosure/cases/${caseId}/actions`, { action: 'release', reason: 'Stay lifted' }));
        assert.equal(c.body.stage, 'auction');
        assert.equal(c.body.log.length, 2);

        const MH = 'batch_id,case_id,source,source_url,line_id,document_id,attachment_id,raw_label,image_state,expected_pages,observed_pages,status,file_path,sha256,version,reviewer,reason';
        const man = [MH, `,${caseId},CORE,,1,,,Case classification,,,,no_image_listed,,,,,`, `,${caseId},CORE,,2,D2,,Cover sheet,Ready to view,3,3,verified,,,,,`,
            `,${caseId},CORE,,3,D3,,Complaint,Ready to view,26,,pending,,,,,`].join('\n');
        const m1 = await asJson(await json('POST', '/foreclosure/import/manifest', { batchId: `${tag}-m1`, source: 'CORE', csv: man }));
        assert.equal(m1.body.status, 'complete', JSON.stringify(m1.body));
        assert.equal(m1.body.unresolved, 1);
        c = await asJson(await json('GET', `/foreclosure/cases/${caseId}`));
        assert.equal(c.body.reconcile.images, 2);
        assert.equal(c.body.reconcile.balanced, true);
        assert.ok(c.body.needsReview, 'an unresolved file keeps the case in Needs Review');
        const wrongVerify = await asJson(await json('POST', '/foreclosure/import/manifest', { batchId: `${tag}-m2`, source: 'CORE', csv: [MH, `,${caseId},CORE,,4,D4,,Notice,,2,1,verified,,,,,`].join('\n') }));
        assert.equal(wrongVerify.body.status, 'partial', 'verified needs matching page counts');

        const snap = 'snapshot,case_id,line,document,expected_status,expected_pages\n' + [`2026-12-28,${caseId},1,,no_image_listed,`, `2026-12-28,${caseId},2,D2,listed,3`, `2026-12-28,${caseId},3,D3,listed,26`].join('\n');
        const chk = await asJson(await json('POST', '/foreclosure/check-snapshot', { csv: snap }));
        assert.equal(chk.body.ok, false, 'D3 is still pending, so the check fails');
        assert.deepEqual(chk.body.errors, ['Line 3 requires observed_pages=26', 'Line 3 requires status=verified']);
        assert.equal(compareSnapshot([{ line: '1', document: '', expected_pages: '' }], [{ line_id: '1', document_id: '', expected_pages: null, observed_pages: null, status: 'no_image_listed' }], 'X').ok, true);

        const rep = await asJson(await json('GET', '/foreclosure/report'));
        assert.ok(rep.body.totals.failures >= 3);
        const sh = await asJson(await json('GET', `/skip-hawk/file/DUV/${parcel}`));
        assert.ok(sh.body.signals.some(s => s.code === 'FORE' && s.caseId === caseId), 'the case shows on the SkipHawk property file');
    } finally {
        await pool.query(`DELETE FROM ops.notifications WHERE metadata->>'case' = $1 OR metadata->>'batch' LIKE $2`, [caseId, tag + '%']);
        await pool.query('DELETE FROM fore.case_log WHERE case_id = $1', [caseId]);
        await pool.query('DELETE FROM fore.events WHERE case_id = $1', [caseId]);
        await pool.query('DELETE FROM fore.documents WHERE case_id = $1', [caseId]);
        await pool.query('DELETE FROM fore.cases WHERE case_id = $1', [caseId]);
        await pool.query(`DELETE FROM fore.checkpoints WHERE batch_id LIKE $1`, [tag + '%']);
        await pool.query(`DELETE FROM fore.batches WHERE batch_id LIKE $1`, [tag + '%']);
        await pool.query(`DELETE FROM intel.county_parcels WHERE county_code = 'DUV' AND parcel_id = $1`, [parcel]);
    }
});

test('Device alerts (Web Push): payload encryption round-trips, only push services are accepted, old alerts are never sent', async () => {
    const crypto = await import('node:crypto');
    const { encrypt, allowedEndpoint, PushService } = await import('../backend/src/services/pushService.js');
    const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
    // The receiving browser's side of RFC 8291, written out separately to check the sender.
    const ua = crypto.createECDH('prime256v1'); ua.generateKeys();
    const authSecret = crypto.randomBytes(16);
    const msg = JSON.stringify({ title: 'Foreclosure · Sale notice', body: 'Case 16-2026-CA-000063-AXXX-MA' });
    const box = encrypt(msg, b64u(ua.getPublicKey()), b64u(authSecret));
    const salt = box.subarray(0, 16), idlen = box[20], asPublic = box.subarray(21, 21 + idlen), body = box.subarray(21 + idlen);
    assert.equal(box.readUInt32BE(16), 4096);
    const shared = ua.computeSecret(asPublic);
    const ikm = hmac(hmac(authSecret, shared), Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPublic, Buffer.from([1])])).subarray(0, 32);
    const prk = hmac(salt, ikm);
    const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'binary')).subarray(0, 16);
    const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'binary')).subarray(0, 12);
    const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
    d.setAuthTag(body.subarray(body.length - 16));
    const plain = Buffer.concat([d.update(body.subarray(0, body.length - 16)), d.final()]);
    assert.equal(plain[plain.length - 1], 2, 'last-record delimiter');
    assert.equal(plain.subarray(0, -1).toString(), msg);

    assert.ok(allowedEndpoint('https://fcm.googleapis.com/fcm/send/abc'));
    assert.ok(allowedEndpoint('https://web.push.apple.com/QWERTY'));
    assert.ok(!allowedEndpoint('https://169.254.169.254/latest'), 'never an arbitrary address');
    assert.ok(!allowedEndpoint('http://fcm.googleapis.com/x'), 'https only');

    const key = await asJson(await json('GET', '/push/key'));
    assert.equal(Buffer.from(key.body.publicKey.replace(/-/g, '+').replace(/_/g, '/'), 'base64').length, 65);
    const bad = await asJson(await json('POST', '/push/subscribe', { subscription: { endpoint: 'https://evil.example/x', keys: { p256dh: b64u(ua.getPublicKey()), auth: b64u(authSecret) } } }));
    assert.equal(bad.status, 400);
    assert.equal((await json('POST', '/push/test')).status, 400, 'no device yet');
    const endpoint = `https://fcm.googleapis.com/fcm/send/test-${Date.now()}`;
    try {
        const ok = await asJson(await json('POST', '/push/subscribe', { subscription: { endpoint, keys: { p256dh: b64u(ua.getPublicKey()), auth: b64u(authSecret) } } }));
        assert.equal(ok.status, 200, JSON.stringify(ok.body));
        assert.equal(ok.body.devices, 1);
        await pool.query('UPDATE ops.push_keys SET last_sent_at = NULL WHERE id = 1');
        assert.equal((await PushService.dispatch()).sent, 0, 'the first run only sets the starting point');
        assert.ok((await pool.query('SELECT last_sent_at FROM ops.push_keys WHERE id = 1')).rows[0].last_sent_at);
        const off = await asJson(await json('POST', '/push/unsubscribe', { endpoint }));
        assert.equal(off.body.devices, 0);
    } finally {
        await pool.query('DELETE FROM ops.push_subscriptions WHERE endpoint = $1', [endpoint]);
    }
});

test('Deal Analyzer (Auto Analyzer kit): page-24 math, comparable rules, saved analysis with revision check, reviews and Deal Memory', async () => {
    const { calc, rank, defaults: s } = await import('../src/extensions/elements/element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/views/dealEngine.js');
    const v = { price: 150000, arv: 250000, repair: 35000, rent: 2050, tax: 2400, ins: 1800 };
    const f = calc(v, s, 1, true);
    assert.deepEqual(f.offers, [137500, 142500, 147500, 151000], 'kit offer ladder');
    assert.equal(f.flip, 35000); assert.equal(f.buyer, 160000); assert.equal(f.spread, 8500);
    assert.equal(calc({ ...v, price: f.buyer }, s, 1, false).stress, -3750, 'buyer downside at the ceiling');
    assert.equal(calc(v, s, 1, false).hard, 160000, 'direct purchase skips the spread');

    const subject = { parcel: 'SUBJ', type: 'Single Family', address: '1 Test St', sq: 1450, beds: 3 };
    const sale = (i, extra = {}) => ({ id: 'c' + i, parcel: 'P' + i, address: (100 + i) + ' Comp Ln', sq: 1450, beds: 3, distance: 0.1 * (i + 1), date: '2026-12-01', value: 250000 + i * 1000, source: 'County qualified sale', status: 'closed', armLength: true, condition: 'arv', type: 'Single Family', ...extra });
    const scan = rank(subject, [sale(0), sale(1), sale(2), sale(3, { parcel: 'SUBJ' }), sale(4, { condition: 'unknown' }), sale(5, { distance: 2 })], {}, '2026-12-29');
    assert.equal(scan.groups[1].used.length, 3);
    assert.equal(scan.groups[1].value, 251000, 'median of accepted sales');
    assert.equal(scan.groups[0].reason, 'Insufficient records', 'no as-is sales without a recorded condition');
    assert.equal(scan.rejected.length, 3, 'subject, unknown condition and outside radius are excluded');

    const { rows: [county] } = await pool.query("SELECT county_id FROM ref.counties WHERE county_code = 'DUV'");
    const tag = `DA${Date.now() % 1000000}`;
    const { rows: [p] } = await pool.query(`INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, city, state_code, postal_code, metadata)
        VALUES ($1, $2, $2, '1000 Analyzer Test St', 'Jacksonville', 'FL', '32202', '{"bedrooms":3,"bathrooms":2,"living_area_sqft":1450}') RETURNING property_id`, [county.county_id, tag]);
    const id = p.property_id;
    try {
        const st = await asJson(await json('GET', '/deal-desk/settings'));
        assert.equal(st.status, 200); assert.equal(st.body.presets.buy, 55); assert.equal(st.body.rules.radius, 0.5);
        assert.equal((await json('PUT', '/deal-desk/settings/presets', { ...s, buy: 70 })).status, 400, 'acquisition above buyer percentage');

        assert.equal((await asJson(await json('GET', `/deal-desk/${id}/analysis`))).body.revision, 0);
        const data = { v: { ...v, sq: 1450, beds: 3, baths: 2 }, mode: 1, wholesale: true, signature: 'x' };
        const first = await asJson(await json('PUT', `/deal-desk/${id}/analysis`, { data, revision: 0 }));
        assert.equal(first.status, 200, JSON.stringify(first.body)); assert.equal(first.body.revision, 1);
        assert.equal((await json('PUT', `/deal-desk/${id}/analysis`, { data, revision: 0 })).status, 409, 'a second first save is refused');
        assert.equal((await asJson(await json('PUT', `/deal-desk/${id}/analysis`, { data: { ...data, mode: 0 }, revision: 1 }))).body.revision, 2);
        assert.equal((await json('PUT', `/deal-desk/${id}/analysis`, { data, revision: 1 })).status, 409, 'stale revision');
        assert.equal((await json('PUT', `/deal-desk/${id}/analysis`, { data: { ...data, v: { price: -5 } }, revision: 2 })).status, 400);
        assert.ok((await asJson(await json('GET', '/deal-desk/saved'))).body.deals.some(d => d.propertyId === id));

        const sig = 'a'.repeat(64);
        const base = { reviewer: 'DE', note: 'Comps checked', checks: [true, true, false], signature: sig, price: 150000, hard: 151000, mode: 1, route: 'Wholesale', after: null };
        assert.equal((await json('POST', `/deal-desk/${id}/reviews`, { ...base, status: 'Reviewed' })).status, 400, 'all checks are required');
        assert.equal((await json('POST', `/deal-desk/${id}/reviews`, { ...base, status: 'Reviewed', checks: [true, true, true], price: 160000 })).status, 400, 'price above the limit');
        const held = await asJson(await json('POST', `/deal-desk/${id}/reviews`, { ...base, status: 'On hold' }));
        assert.equal(held.status, 200, JSON.stringify(held.body));
        assert.equal((await json('POST', `/deal-desk/${id}/reviews`, { ...base, status: 'In review' })).status, 409, 'a decision recorded in between');
        const ok = await asJson(await json('POST', `/deal-desk/${id}/reviews`, { ...base, status: 'Reviewed', checks: [true, true, true], after: held.body.id }));
        assert.equal(ok.status, 200);
        const q = (await asJson(await json('GET', '/deal-desk/queue'))).body.queue.find(x => x.propertyId === id);
        assert.equal(q.status, 'Reviewed'); assert.equal(q.changed, true, 'saved analysis has a different fingerprint');

        assert.equal((await json('POST', `/deal-desk/${id}/memory`, { type: 1, plan: { price: 150000 }, snapshot: {} })).status, 400, 'every plan figure is needed');
        const lock = await asJson(await json('POST', `/deal-desk/${id}/memory`, { type: 1, plan: { price: 150000, repairs: 35000, exit: 250000, expenses: 30000, days: 90 }, snapshot: { v }, limit: 151000 }));
        assert.equal(lock.status, 200, JSON.stringify(lock.body));
        assert.equal((await json('POST', `/deal-desk/memory/${lock.body.id}/actuals`, { data: { price: 148000, repairs: 41500, exit: 247000, expenses: 32500, days: 121 }, note: '' })).status, 400, 'a reason is required');
        const act = await asJson(await json('POST', `/deal-desk/memory/${lock.body.id}/actuals`, { data: { price: 148000, repairs: 41500, exit: 247000, expenses: 32500, days: 121 }, note: 'Closing statement', after: null }));
        assert.equal(act.status, 200, JSON.stringify(act.body));
        const rec = act.body.book[0], a = rec.revisions[0];
        assert.equal(a.exit - a.price - a.repairs - a.expenses, 25000, 'kit worked example: profit falls from 35,000 to 25,000');
        assert.equal((await json('POST', `/deal-desk/memory/${lock.body.id}/actuals`, { data: { ...a, repairs: 41000 }, note: 'Corrected invoice', after: null })).status, 409, 'stale correction');
        assert.equal((await asJson(await json('POST', `/deal-desk/memory/${lock.body.id}/actuals`, { data: { price: 148000, repairs: 41000, exit: 247000, expenses: 32500, days: 121 }, note: 'Corrected invoice', after: a.id }))).body.book[0].revisions.length, 2);
        const out = (await asJson(await json('GET', '/deal-desk/outcomes'))).body.outcomes.filter(o => o.propertyId === id);
        assert.equal(out.length, 1); assert.equal(out[0].a.repairs, 41000, 'the latest correction counts');
        assert.equal((await asJson(await json('GET', '/deal-desk/incoming'))).status, 200);
    } finally {
        await pool.query('DELETE FROM core.properties WHERE property_id = $1', [id]);
    }
});

test('Communications files: storage links in old messages become files, short links keep working and only for their file, big files arrive in pieces', async () => {
    const C = await import('../backend/src/services/commFiles.js');
    const old = 'Testing123\n\nAttachments (links work for 7 days):\n• icon.png: https://bucket.s3.us-east-2.amazonaws.com/comm-files/71b20589-9cb2-4667-bb50-faadb75f4920/icon.png?X-Amz-Algorithm=AWS4&X-Amz-Signature=abc\n• walk.mov: https://bucket.s3.us-east-2.amazonaws.com/comm-files/81b20589-9cb2-4667-bb50-faadb75f4920/walk.mov?X-Amz-Signature=abc';
    const shown = C.present(old, [{ fileId: 12, name: 'Contract.PDF', mimetype: 'application/pdf', size: 2048 }], [{ text: 'Tour', url: 'https://youtu.be/abc' }]);
    assert.equal(shown.text, 'Testing123', 'no storage address is left in the text');
    assert.deepEqual(shown.attachments.map(a => [a.name, a.kind]), [['Contract.PDF', 'pdf'], ['icon.png', 'image'], ['walk.mov', 'video']]);
    assert.ok(shown.attachments.every(a => /^\/api\/v1\/p?f\//.test(a.url) && a.download === a.url + '?download=1'));
    assert.equal(shown.links.length, 1);
    process.env.FILE_LINK_SECRET = 'test-file-link-secret';
    const key = 'comm-files/91b20589-9cb2-4667-bb50-faadb75f4920/Offer (final).pdf';
    const link = C.publicLink(key);
    assert.ok(!/[()\s]/.test(link), 'no spaces or brackets that break in mail programs');
    const again = C.present(`Here\n\nAttachments:\n• Offer (final).pdf: ${link}`);
    assert.equal(again.text, 'Here'); assert.equal(again.attachments[0].key, key);
    const [, id, sig, name] = /\/f\/([^/]+)\/([^/]+)\/(.+)$/.exec(link);
    assert.equal(C.keyFromLink(id, sig, decodeURIComponent(name)), key);
    assert.equal(C.keyFromLink(id, sig, 'other.pdf'), null, 'a signature opens only its own file');
    const out = C.outgoingBody('See the photos', [{ key, name: 'Offer (final).pdf' }]);
    assert.ok(out.plain.includes(link) && out.html.includes(`href="${link}"`) && !out.plain.includes('amazonaws'));

    // The short link answers without signing in; a forged one is refused.
    const forged = await fetch(`${base}/f/${id}/${'A'.repeat(32)}/${name}`, { redirect: 'manual' });
    assert.equal(forged.status, 404);
    // Pieces: start, a piece, finish. Storage is not connected in tests, so the start is refused there.
    const start = await json('POST', '/communications/files/start', { name: 'walk.mov', type: 'video/quicktime', size: 3 * 1024 * 1024 });
    assert.equal(start.status, 503);
    const big = await C.startUpload({ name: 'too big.mp4', size: C.COMM_FILE_LIMIT + 1 });
    assert.match(big.error, /100 MB/);
    const up = await C.startUpload({ name: '../walk tour.mov', type: '', size: 1000 });
    assert.equal(up.parts, 1);
    assert.match((await C.putChunk(up.uploadId, 3, Buffer.alloc(10))).error, /Unknown piece/);
    assert.equal((await C.putChunk(up.uploadId, 0, Buffer.alloc(1000))).ok, true);
    assert.match((await C.putChunk('../../etc', 0, Buffer.alloc(1))).error, /expired/);
    assert.equal(C.typeOf('walk tour.mov'), 'video/quicktime'); assert.equal(C.kindOf(C.typeOf('scan.heic')), 'file');
});

test('Legal Partners (V7 kit): referral only to the named firm, firm logins see only their own permitted fields, withdrawal and pause work', async () => {
    const { RbacService } = await import('../backend/src/services/rbacService.js');
    const firmA = (await asJson(await json('POST', '/legal-partners/firms', { name: `Testa Law ${run}`, campaignLine: '(904) 555-0160', intakeEmail: `intake-a-${run.toLowerCase()}@example.test` }))).body;
    const firmB = (await asJson(await json('POST', '/legal-partners/firms', { name: `Fictio Legal ${run}` }))).body;
    assert.ok(firmA.id && firmB.id);
    assert.equal((await json('POST', '/legal-partners/firms', { name: `testa law ${run}` })).status, 409, 'one record per firm');

    // Permission is required, and closing updates only with a firm callback.
    assert.equal((await json('POST', '/legal-partners/inquiries', { name: 'Testa Homeowner', phone: '(904) 555-0199', source: 'Mailer call', legalOk: true, firmId: firmA.id })).status, 400);
    assert.equal((await json('POST', '/legal-partners/inquiries', { name: 'Testa Homeowner', phone: '(904) 555-0199', source: 'Mailer call', eliteOk: true, shareClosing: true, confirmed: true })).status, 400);
    const made = (await asJson(await json('POST', '/legal-partners/inquiries', { name: 'Testa Homeowner', phone: '(904) 555-0199', source: 'Mailer call', legalOk: true, firmId: firmA.id, shareClosing: true, callbackPref: 'Mornings', note: 'Asked about probate timing', firmNote: 'Wants a morning call about the house', confirmed: true }))).body;
    assert.match(made.ref, /^HH-\d+$/);
    const repeat = (await asJson(await json('POST', '/legal-partners/inquiries', { name: 'Testa Homeowner', phone: '904-555-0199', source: 'QR form', legalOk: true, firmId: firmA.id, confirmed: true }))).body;
    assert.equal(repeat.repeat, true); assert.equal(repeat.ref, made.ref, 'a repeat joins the first record');
    const eliteOnly = (await asJson(await json('POST', '/legal-partners/inquiries', { name: 'Fictio Seller', email: `seller-${run.toLowerCase()}@example.test`, source: 'Email', eliteOk: true, confirmed: true }))).body;

    const lead = async id => (await asJson(await json('GET', '/legal-partners/admin'))).body.leads.find(l => l.id === id);
    let l = await lead(made.id);
    assert.equal(l.hold, true);
    const act = async (op, extra = {}) => { const cur = await lead(made.id); return json('POST', `/legal-partners/leads/${made.id}`, { op, version: cur.version, ...extra }); };
    assert.equal((await act('send')).status, 422, 'screen before sending');
    assert.equal((await json('POST', `/legal-partners/leads/${made.id}`, { op: 'qualify', version: 1 })).status, 409, 'a stale tab is refused');
    assert.equal((await act('qualify', { note: 'Screened' })).status, 200);
    assert.equal((await act('send')).status, 200);
    assert.equal((await json('POST', `/legal-partners/leads/${eliteOnly.id}`, { op: 'send', version: (await lead(eliteOnly.id)).version })).status, 422, 'purchase-only inquiries stay with Elite');
    const prop = await makeProperty(`LP${run}`);
    assert.equal((await act('link', { propertyId: prop.property_id })).status, 200);

    // Firm logins: one per firm, managed here, never on the Team page.
    const loginA = (await asJson(await json('POST', `/legal-partners/firms/${firmA.id}/logins`, { name: 'Testa Attorney', email: `atty-a-${run.toLowerCase()}@example.test` }))).body;
    const loginB = (await asJson(await json('POST', `/legal-partners/firms/${firmB.id}/logins`, { name: 'Fictio Attorney', email: `atty-b-${run.toLowerCase()}@example.test` }))).body;
    assert.match(loginA.password, /^[a-km-np-z2-9]{4}(-[a-km-np-z2-9]{4}){3}$/, 'passwords are easy to read and type');
    assert.ok(!(await RbacService.getTeamMembers()).some(m => m.email === loginA.email), 'firm logins stay off the team list');
    const tokenA = (await RbacService.authenticate({ email: loginA.email, password: loginA.password })).token;
    const tokenB = (await RbacService.authenticate({ email: loginB.email, password: loginB.password })).token;
    const as = (token, method, path, body) => fetch(base + path, { method, headers: { authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

    for (const path of ['/legal-partners/admin', '/seller-leads', '/dashboard/metrics', '/communications', '/notifications', '/properties']) assert.equal((await as(tokenA, 'GET', path)).status, 403, `${path} is closed to a firm login`);
    const portalA = await (await as(tokenA, 'GET', '/legal-partners/portal')).json();
    const portalB = await (await as(tokenB, 'GET', '/legal-partners/portal')).json();
    assert.equal(portalA.leads.length, 1); assert.equal(portalB.leads.length, 0, 'another firm sees nothing');
    const mine = portalA.leads[0];
    assert.equal(mine.ref, made.ref); assert.equal(mine.callbackPref, 'Mornings'); assert.equal(mine.firmNote, 'Wants a morning call about the house', 'the firm sees the note written for it');
    for (const hidden of ['note', 'propertyId', 'propertyAddress', 'firmId']) assert.ok(!(hidden in mine), `${hidden} is not shared`);
    assert.ok(!JSON.stringify(portalA).includes('probate') && !JSON.stringify(portalA).includes(`${run} Test Street`), 'no screening note or address');
    assert.ok(!mine.events.some(e => /Screening|Repeat|property/i.test(e.title)));

    const firmAct = (token, op, extra = {}) => as(token, 'GET', '/legal-partners/portal').then(r => r.json()).then(p => as(token, 'POST', `/legal-partners/portal/leads/${made.id}`, { op, version: (p.leads[0] || { version: 0 }).version, ...extra }));
    assert.equal((await as(tokenB, 'POST', `/legal-partners/portal/leads/${made.id}`, { op: 'stage', value: 1, version: mine.version })).status, 404, 'another firm cannot touch it');
    assert.equal((await firmAct(tokenA, 'task', { task: 'Call homeowner', due: 1, owner: 'Intake desk' })).status, 422, 'acknowledge first');
    assert.equal((await firmAct(tokenA, 'stage', { value: 1 })).status, 200);
    assert.equal((await firmAct(tokenA, 'stage', { value: 4 })).status, 422, 'no skipping to closed');
    assert.equal((await firmAct(tokenA, 'task', { task: 'Call homeowner', due: 1, owner: 'Intake desk' })).status, 200);
    assert.equal((await firmAct(tokenA, 'clearance', { value: 'Ready to close' })).status, 200);
    assert.equal((await act('elite', { value: 'Waiting on client' })).status, 200);
    assert.equal((await act('firmnote', { note: 'Homeowner is free after 10am' })).status, 200);
    assert.equal((await json('POST', `/legal-partners/leads/${eliteOnly.id}`, { op: 'firmnote', note: 'x', version: (await lead(eliteOnly.id)).version })).status, 422, 'no firm note without a firm callback');
    let p = await (await as(tokenA, 'GET', '/legal-partners/portal')).json();
    assert.equal(p.leads[0].due, 1); assert.ok(p.leads[0].events.some(e => e.title === 'Waiting on client'));
    assert.equal(p.leads[0].firmNote, 'Homeowner is free after 10am'); assert.ok(p.leads[0].events.some(e => e.title === 'Note for the firm updated'));

    // V8 kit: No answer keeps the same owner and reschedules the callback; the attempt is kept in the history.
    assert.equal((await firmAct(tokenA, 'retry', { days: 5 })).status, 422, 'retry is tomorrow, in 2 days or in 3 days');
    assert.equal((await act('retry', { days: 2 })).status, 403, 'only the firm logs its own call result');
    assert.equal((await firmAct(tokenA, 'retry', { days: 2 })).status, 200);
    p = await (await as(tokenA, 'GET', '/legal-partners/portal')).json();
    assert.deepEqual([p.leads[0].due, p.leads[0].owner, p.leads[0].task], [2, 'Intake desk', 'Call homeowner']);
    assert.ok(p.leads[0].events.some(e => e.title === 'No answer · retry in 2 days'));

    // V9 kit: Letter Studio samples are for HushHawk staff only, named files only.
    const proof = await json('GET', '/legal-partners/letters/Proof0.png');
    assert.equal(proof.status, 200); assert.match(proof.headers.get('content-type'), /image\/png/);
    const pdf = await json('GET', '/legal-partners/letters/Letter2.pdf?download=1');
    assert.equal(pdf.status, 200); assert.match(pdf.headers.get('content-disposition') || '', /attachment/);
    assert.equal((await json('GET', '/legal-partners/letters/secret.txt')).status, 404);
    assert.equal((await json('GET', '/legal-partners/letters/..%2F..%2Fpackage.json')).status, 404);
    assert.equal((await as(tokenA, 'GET', '/legal-partners/letters/Proof0.png')).status, 403, 'a firm login cannot open Letter Studio');
    assert.equal((await fetch(base + '/legal-partners/letters/Proof0.png', { headers: { authorization: '' } })).status, 401, 'nobody signed out can open it');

    // Stopping closing updates keeps the referral but hides closing history; withdrawing removes it.
    assert.equal((await act('unshare')).status, 200);
    p = await (await as(tokenA, 'GET', '/legal-partners/portal')).json();
    assert.equal(p.leads.length, 1); assert.equal(p.leads[0].closingEnabled, false);
    assert.ok(!p.leads[0].events.some(e => ['Waiting on client', 'Ready to close'].includes(e.title)));
    assert.equal((await act('withdraw')).status, 200);
    p = await (await as(tokenA, 'GET', '/legal-partners/portal')).json();
    assert.equal(p.leads.length, 0, 'a withdrawn referral leaves the portal');

    // Calls count but never send; mail needs the firm's approval of its name.
    assert.equal((await json('POST', '/legal-partners/calls', { firmId: firmA.id, caller: '(904) 555-0199', asked: true })).status, 200);
    assert.equal((await json('POST', '/legal-partners/mail', { firmId: firmA.id, address: `1 ${run} Way, Jacksonville, FL`, creative: 'Letter', sentOn: '2026-12-03' })).status, 400);
    assert.equal((await as(tokenA, 'PUT', '/legal-partners/portal/routes', { allowMail: true })).status, 200);
    assert.equal((await json('POST', '/legal-partners/mail', { firmId: firmA.id, address: `1 ${run} Way, Jacksonville, FL`, creative: 'Letter', sentOn: '2026-12-03' })).status, 200);
    p = await (await as(tokenA, 'GET', '/legal-partners/portal')).json();
    assert.deepEqual([p.reach.mail, p.reach.calls, p.reach.asked], [1, 1, 1]);
    assert.ok(!JSON.stringify(p).includes(`${run} Way`), 'mailing addresses stay at HushHawk');

    // Pausing a firm signs its logins out and blocks them.
    assert.equal((await json('POST', `/legal-partners/firms/${firmA.id}/access`, { op: 'pause' })).status, 200);
    assert.equal((await as(tokenA, 'GET', '/legal-partners/portal')).status, 401);
    await assert.rejects(RbacService.getSession(tokenA).then(s => { if (!s) throw new Error('ended'); }));
    assert.equal((await as(tokenB, 'GET', '/legal-partners/portal')).status, 200, 'the other firm stays signed in');
    const log = (await asJson(await json('GET', '/legal-partners/admin'))).body.activity;
    assert.ok(log.some(a => /Access paused/.test(a.action)) && log.some(a => /Referral access withdrawn/.test(a.action)));
});

test('Legal Partners: calls, texts and emails on a firm\'s designated line become held inquiries the firm cannot see until confirmed and sent', async () => {
    const { RbacService } = await import('../backend/src/services/rbacService.js');
    const { PodioSyncService } = await import('../backend/src/services/podioSyncService.js');
    const { LegalPartnerService } = await import('../backend/src/services/legalPartnerService.js');
    const box = `intake-cap-${run.toLowerCase()}@example.test`;
    const firm = (await asJson(await json('POST', '/legal-partners/firms', { name: `Capture Law ${run}`, campaignLine: '(904) 555-0170', intakeEmail: box }))).body;
    const field = (label, value) => ({ label, values: [{ value }] });
    const itemId = 900000000 + Math.floor(Math.random() * 90000000);
    await PodioSyncService.ingestFeedItem({ item_id: itemId, created_on: new Date().toISOString(), title: 'Capta Caller', fields: [
        field('Mode', { text: 'Inbound' }), field('Type', { text: 'Text Message' }), field('From Phone', '(904) 555-0177'), field('To Phone', '+1 904-555-0170'), field('Text Message', 'I got your letter, please call me')] }, null);
    let leads = (await asJson(await json('GET', '/legal-partners/admin'))).body.leads.filter(l => l.firmId === firm.id);
    assert.equal(leads.length, 1, 'a text to the campaign line becomes an inquiry');
    const cap = leads[0];
    assert.deepEqual([cap.captured, cap.legalOk, cap.eliteOk, cap.state, cap.source], [true, false, false, -1, 'Text message']);
    assert.ok(cap.events.some(e => /Captured from Capture Law/.test(e.title)));

    // A second message from the same person joins the record; an old message, another line or an opt-out does not create one.
    await PodioSyncService.ingestFeedItem({ item_id: itemId + 1, created_on: new Date().toISOString(), title: 'Capta Caller', fields: [
        field('Mode', { text: 'Inbound' }), field('Type', { text: 'Call' }), field('From Phone', '904.555.0177'), field('To Phone', '9045550170'), field('Call Summary', 'Missed call')] }, null);
    await PodioSyncService.ingestFeedItem({ item_id: itemId + 2, created_on: new Date(Date.now() - 10 * 864e5).toISOString(), title: 'Old Caller', fields: [
        field('Mode', { text: 'Inbound' }), field('Type', { text: 'Text Message' }), field('From Phone', '(904) 555-0178'), field('To Phone', '(904) 555-0170'), field('Text Message', 'hello')] }, null);
    await PodioSyncService.ingestFeedItem({ item_id: itemId + 3, created_on: new Date().toISOString(), title: 'Other Line', fields: [
        field('Mode', { text: 'Inbound' }), field('Type', { text: 'Text Message' }), field('From Phone', '(904) 555-0179'), field('To Phone', '(904) 555-0999'), field('Text Message', 'hello')] }, null);
    await PodioSyncService.ingestFeedItem({ item_id: itemId + 4, created_on: new Date().toISOString(), title: 'Stop Caller', fields: [
        field('Mode', { text: 'Inbound' }), field('Type', { text: 'Text Message' }), field('From Phone', '(904) 555-0180'), field('To Phone', '(904) 555-0170'), field('Text Message', 'STOP')] }, null);
    await PodioSyncService.ingestFeedItem({ item_id: itemId + 5, created_on: new Date().toISOString(), title: 'Mailo Owner', fields: [
        field('Mode', { text: 'Inbound' }), field('Type', { text: 'Email' }), field('From Email', `mailo-${run.toLowerCase()}@example.test`), field('To Email', box.toUpperCase()), field('Email Subject', 'Your letter'), field('Email Body', 'Please call me')] }, null);
    leads = (await asJson(await json('GET', '/legal-partners/admin'))).body.leads.filter(l => l.firmId === firm.id);
    assert.equal(leads.length, 2, 'repeat joined, old, other-line and opt-out messages ignored, email captured');
    assert.ok(leads.find(l => l.id === cap.id).events.some(e => e.title === 'Repeat · Mailer call'));
    assert.equal(leads.find(l => l.id !== cap.id).source, 'Email');
    assert.equal(await LegalPartnerService.capture({ toPhone: '(904) 555-0170', fromPhone: '(904) 555-0170' }), null, 'our own line is not a homeowner');

    // The firm sees nothing until staff record permission, screen and send it.
    const login = (await asJson(await json('POST', `/legal-partners/firms/${firm.id}/logins`, { name: 'Capta Attorney', email: `atty-cap-${run.toLowerCase()}@example.test` }))).body;
    const token = (await RbacService.authenticate({ email: login.email, password: login.password })).token;
    const portal = async () => (await fetch(base + '/legal-partners/portal', { headers: { authorization: `Bearer ${token}` } })).json();
    assert.equal((await portal()).leads.length, 0);
    const lead = async () => (await asJson(await json('GET', '/legal-partners/admin'))).body.leads.find(l => l.id === cap.id);
    const act = async (op, extra = {}) => json('POST', `/legal-partners/leads/${cap.id}`, { op, version: (await lead()).version, ...extra });
    assert.equal((await act('qualify', { note: 'x' })).status, 422, 'permission first');
    assert.equal((await act('send')).status, 422);
    assert.equal((await act('confirm', { legalOk: true })).status, 422, 'the permission must be confirmed');
    assert.equal((await act('confirm', { legalOk: true, confirmed: true, name: 'Capta Owner', callbackPref: 'Evenings' })).status, 200);
    assert.equal((await act('confirm', { legalOk: true, confirmed: true })).status, 422, 'only once');
    assert.equal((await portal()).leads.length, 0, 'still at HushHawk until screened and sent');
    assert.equal((await act('firmnote', { note: 'Call after 6pm' })).status, 200);
    assert.equal((await act('qualify', { note: 'Screened' })).status, 200);
    assert.equal((await act('send')).status, 200);
    const seen = (await portal()).leads;
    assert.equal(seen.length, 1); assert.equal(seen[0].name, 'Capta Owner'); assert.equal(seen[0].firmNote, 'Call after 6pm');
    assert.ok(!JSON.stringify(seen).includes('Screened'));
});

test('Foreclosure: the Duval Clerk civil file loads foreclosure cases with parties, links a parcel only when sure, and replays safely', async () => {
    const { etDate, street, eventsFor } = await import('../backend/src/services/clerkCivilService.js');
    assert.equal(etDate('2025-11-15T20:18:52.863-05:00'), '2025-11-15');
    assert.equal(etDate('2026-12-01T01:30:00Z'), '2026-11-30', 'the date is read in Jacksonville time');
    assert.equal(etDate(''), '');
    assert.equal(street('14595 Bradley Max Court Apt 4'), '14595 BRADLEY MAX CT');
    assert.equal(street('PO Box 590959'), '');

    const n = run.replace(/\D/g, '').slice(-6).padStart(6, '1');
    const roadA = `${n} TESTA HOME DR`, roadB = `${n} FICTIO RENTAL CT`;
    await pool.query(`INSERT INTO intel.county_parcels (county_code, parcel_id, address_line1, city, postal_code) VALUES ('DUV', $1, $2, 'JACKSONVILLE', '32218'), ('DUV', $3, $4, 'JACKSONVILLE', '32218')`,
        [`CF${n}A`, roadA, `CF${n}B`, roadB]);
    const party = (role, name, address1, zip = '32218-0856') => ({ id: String(Math.floor(Math.random() * 1e8)), role, name, address1, address2: '', city: 'JACKSONVILLE', state: 'FL', zip, attorney: role === 'PLAINTIFF' ? 'Testa Counsel' : '' });
    const mk = (id, type, extra = {}) => ({ caseId: id, caseNumber: `16-2026-CA-${id.slice(-6)}-AXXX-MA`, caseType: type, department: 'Circuit Civil', division: 'CV-A', fileDate: '2026-12-01T10:00:00-05:00', ...extra });
    const cases = [
        mk(`9${n}1`, 'Homestead Residential Foreclosure - $50,001 - $249,999', { parties: [party('PLAINTIFF', 'TESTA MORTGAGE BANK', '1 BANK PLAZA', '33701'), party('DEFENDANT', 'FICTIO OWNER', `${roadA.replace('DR', 'DRIVE')}`), party('DEFENDANT', 'UNKNOWN TENANT', roadA), party('MEDIATOR', 'SOME MEDIATOR', '1 X ST')] }),
        mk(`9${n}2`, 'Non-Homestead Residential Foreclosure $50,001 -  $249,999', { disposition: 'Dismissed Before Hearing - Other', dispositionDate: '2026-12-03T09:00:00-05:00', parties: [party('PLAINTIFF', 'TESTA LENDER LLC', '2 BANK PLAZA', '33701'), party('DEFENDANT', 'FICTIO LANDLORD', roadB)] }),
        mk(`9${n}3`, 'MORTGAGE/LIEN FORECLOSURE - UP TO $15000', { disposition: 'DISPOSED BY DEFAULT', dispositionDate: '2026-12-04T09:00:00-05:00', nextEventDate: '2027-01-12T09:00:00-05:00', parties: [party('PLAINTIFF', 'TESTA HOA', '3 HOA WAY', '32256'), party('DEFENDANT', 'FICTIO MEMBER', '1 NOWHERE LN', '32099')] }),
        mk(`9${n}4`, 'DISSOLUTION OF MARRIAGE', { parties: [party('PETITIONER', 'NOT LOADED', '1 A ST')] })
    ];
    const batchId = `CLERK-CIVIL-T${n}`;
    const send = (id = batchId, list = cases) => json('POST', '/foreclosure/import/clerk-civil', { batchId: id, fileName: 'CivilNewCase20261130-20261206.xml', rangeStart: '2026-11-30T05:00:00Z', cutoffAt: '2026-12-07T04:59:00Z', backfill: true, cases: list });
    const first = (await asJson(await send())).body;
    assert.equal(first.status, 'complete', first.message);
    assert.deepEqual([first.cases, first.linked, first.suggested], [3, 1, 1], 'only foreclosure cases; homestead match linked, non-homestead only suggested');
    assert.equal(first.parties, 7, 'plaintiffs, defendants and the unknown tenant; no mediator');

    const kase = async id => (await asJson(await json('GET', `/foreclosure/cases/${encodeURIComponent(id)}`))).body;
    const a = await kase(cases[0].caseNumber);
    assert.equal(a.parcelId, `CF${n}A`); assert.equal(a.stage, 'pre');
    assert.ok(a.timeline.some(e => e.signal === 'FORE-01' && e.effective === '2026-12-01' && /Plaintiff: TESTA MORTGAGE BANK/.test(e.description)));
    assert.equal(a.parties.length, 3); assert.equal(a.parties[0].role, 'PLAINTIFF'); assert.equal(a.parties[0].attorney, 'Testa Counsel');
    const b = await kase(cases[1].caseNumber);
    assert.equal(b.parcelId, null, 'a non-homestead address match is not linked'); assert.equal(b.stage, 'closed', 'dismissal is an exit');
    assert.ok(b.timeline.some(e => /Possible parcel CF\d+B/.test(e.review || '')));
    const c = await kase(cases[2].caseNumber);
    assert.equal(c.stage, 'pre', 'a disposition alone does not prove a judgment');
    assert.ok(c.timeline.some(e => !e.signal && /Clerk disposition: DISPOSED BY DEFAULT/.test(e.description)));
    assert.ok(c.timeline.some(e => e.effective === '2027-01-12' && /Next court event/.test(e.description)));
    assert.equal((await json('GET', `/foreclosure/cases/${encodeURIComponent('16-2026-CA-' + cases[3].caseId.slice(-6) + '-AXXX-MA')}`)).status, 404, 'other case types are not loaded');

    assert.equal((await send()).status, 409, 'a batch ID is used once');
    const again = (await asJson(await send(batchId + '-R'))).body;
    assert.equal(again.status, 'complete'); assert.equal(again.new, 0, 'a replayed file adds nothing');
    assert.equal((await kase(cases[0].caseNumber)).parties.length, 3, 'parties are replaced, not doubled');
    assert.equal((await send(batchId + '-X', [cases[3]])).status, 400, 'a file with no foreclosure cases is refused');
});
