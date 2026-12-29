/**
 * Deal Analyzer (Alex's Auto Analyzer kit, Dec 29 2026). The analysis math runs in the page; the server keeps the team's saved analysis per property
 * (with a revision check so two people cannot overwrite each other), the workspace presets and comparable rules, management review decisions
 * and Deal Memory plans with their recorded actuals. Decisions and actuals are only ever added, never changed.
 */
import crypto from 'node:crypto';
import { pool, audit } from '../store/pgClient.js';
import { HttpError } from './eventService.js';

// Same starting values as the kit's engine.js and pipeline.js.
export const PRESETS = { buy: 55, buyer: 65, netRepair: 0, spread: 7500, fee: 1500, step: 2, closing: 3000, sell: 6, carry: 12000, profit: 25000, down: 25, rate: 6.75, term: 30, cash: 200, dscr: 1.2, vac: 5, manage: 8, reserve: 7, other: 0, yield: 8, odown: 10, orate: 4, oterm: 30, balloon: 5 };
export const RULES = { radius: 0.5, days: 120, size: 15, minimum: 3, maximum: 5, range: 25, bed: 1, auto: 1, repairRate: 24, buffer: 0 };
const PCT = ['buy', 'buyer', 'step', 'sell', 'down', 'rate', 'vac', 'manage', 'reserve', 'yield', 'odown', 'orate'];
const UUID = /^[0-9a-f-]{36}$/i;
const num = (v, name) => { const x = Number(v); if (v === '' || v === null || v === undefined || !Number.isFinite(x) || x < 0 || x > 1e8) throw new HttpError(400, `${name} must be a number from 0 to 100,000,000.`); return x; };
const text = (v, max, name) => { const t = String(v ?? '').trim(); if (!t) throw new HttpError(400, `${name} is required.`); if (t.length > max) throw new HttpError(400, `${name} is limited to ${max} characters.`); return t; };
const id = (v, name = 'Property') => { if (!UUID.test(String(v || ''))) throw new HttpError(400, `${name} is not valid.`); return v; };

function cleanPresets(b) {
    const a = Object.fromEntries(Object.keys(PRESETS).map(k => [k, num(b?.[k], k)]));
    a.netRepair = a.netRepair ? 1 : 0;
    if (PCT.some(k => a[k] > 100)) throw new HttpError(400, 'Percentages must be between 0 and 100.');
    if (a.buy > a.buyer || a.balloon > a.oterm || a.term < 1 || a.oterm < 1 || a.yield <= 0 || a.dscr <= 0 || a.term > 60 || a.oterm > 60 || a.balloon > 60 || ![a.term, a.oterm, a.balloon].every(Number.isInteger))
        throw new HttpError(400, 'Check acquisition vs buyer percentages and balloon vs loan term.');
    return a;
}
function cleanRules(b) {
    const a = Object.fromEntries(Object.keys(RULES).map(k => [k, num(b?.[k], k)]));
    a.auto = a.auto ? 1 : 0;
    if (!a.radius || !a.days || a.minimum < 3 || a.maximum > 5 || a.minimum > a.maximum || !['minimum', 'maximum', 'bed', 'days'].every(k => Number.isInteger(a[k])) || a.size > 100 || a.range > 100 || a.buffer > 100)
        throw new HttpError(400, 'Use a positive radius and days. Select 3 to 5 whole comparable records and a whole bedroom tolerance.');
    return a;
}

async function settingRow(key) {
    const { rows: [r] } = await pool.query('SELECT data, version, updated_by, updated_at FROM crm.deal_desk_settings WHERE key = $1', [key]);
    return r || null;
}

export class DealDeskService {
    static async settings() {
        const [p, r] = await Promise.all([settingRow('presets'), settingRow('rules')]);
        return { presets: { ...PRESETS, ...(p?.data || {}) }, rules: { ...RULES, ...(r?.data || {}) }, standard: { presets: PRESETS, rules: RULES },
            presetsVersion: p?.version || 0, rulesVersion: r?.version || 0, presetsBy: p?.updated_by || null, presetsAt: p?.updated_at || null, rulesBy: r?.updated_by || null, rulesAt: r?.updated_at || null };
    }

    /** Workspace presets and comparable rules are shared by the whole team, so only an administrator changes them. */
    static async saveSetting(key, body, user) {
        if (!['presets', 'rules'].includes(key)) throw new HttpError(404, 'Unknown setting.');
        if (!user?.isAdmin) throw new HttpError(403, 'Only an administrator can change the team defaults.');
        const data = key === 'presets' ? cleanPresets(body) : cleanRules(body);
        await pool.query(`INSERT INTO crm.deal_desk_settings (key, data, version, updated_by) VALUES ($1, $2, 1, $3)
            ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, version = crm.deal_desk_settings.version + 1, updated_by = EXCLUDED.updated_by, updated_at = now()`, [key, JSON.stringify(data), user.name || null]);
        await audit(pool, { actor: user.name, action: 'DEAL_DESK_' + key.toUpperCase() + '_SAVED', entityType: 'DEAL_DESK', entityId: crypto.randomUUID(), diff: data });
        return this.settings();
    }

    static async analysis(propertyId) {
        id(propertyId);
        const { rows: [r] } = await pool.query('SELECT data, revision, updated_by, updated_at FROM crm.deal_analyses WHERE property_id = $1', [propertyId]);
        return r ? { data: r.data, revision: r.revision, updatedBy: r.updated_by, updatedAt: r.updated_at } : { data: null, revision: 0 };
    }

    /** `revision` is the one the page loaded; a different one on file means somebody else saved in between. */
    static async saveAnalysis(propertyId, body, actor) {
        id(propertyId);
        const data = body?.data, rev = Number(body?.revision) || 0;
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(400, 'Nothing to save.');
        const raw = JSON.stringify(data);
        if (raw.length > 300000) throw new HttpError(400, 'This analysis is too large to save.');
        for (const k of ['price', 'arv', 'asis', 'repair', 'rent', 'tax', 'ins']) { const x = data.v?.[k]; if (x !== null && x !== undefined) num(x, k); }
        if (![0, 1, 2, 3].includes(data.mode)) throw new HttpError(400, 'Choose a strategy.');
        const { rows: [p] } = await pool.query('SELECT property_id FROM core.properties WHERE property_id = $1', [propertyId]);
        if (!p) throw new HttpError(404, 'Property not found.');
        const { rows: [saved] } = rev
            ? await pool.query('UPDATE crm.deal_analyses SET data = $2, revision = revision + 1, updated_by = $3, updated_at = now() WHERE property_id = $1 AND revision = $4 RETURNING revision, updated_at', [propertyId, raw, actor || null, rev])
            : await pool.query('INSERT INTO crm.deal_analyses (property_id, data, updated_by) VALUES ($1, $2, $3) ON CONFLICT (property_id) DO NOTHING RETURNING revision, updated_at', [propertyId, raw, actor || null]);
        if (!saved) throw new HttpError(409, 'Someone saved this analysis after you opened it. Reopen the property to see their figures.');
        await audit(pool, { actor, action: 'DEAL_ANALYSIS_SAVED', entityType: 'PROPERTY', entityId: propertyId, diff: { revision: saved.revision, mode: data.mode, wholesale: data.wholesale, v: data.v } });
        return { revision: saved.revision, updatedAt: saved.updated_at, updatedBy: actor || null };
    }

    static async saved() {
        const { rows } = await pool.query(`SELECT a.property_id, a.data->'v' AS v, a.data->>'mode' AS mode, a.data->>'wholesale' AS wholesale, a.revision, a.updated_by, a.updated_at,
                p.address_line1, p.city, p.postal_code, p.parcel_raw
            FROM crm.deal_analyses a JOIN core.properties p USING (property_id) ORDER BY a.updated_at DESC LIMIT 200`);
        return { deals: rows.map(r => ({ propertyId: r.property_id, address: r.address_line1, city: r.city, zip: r.postal_code, parcel: r.parcel_raw, price: Number(r.v?.price) || null, arv: Number(r.v?.arv) || null,
            mode: Number(r.mode), wholesale: r.wholesale !== 'false', revision: r.revision, updatedBy: r.updated_by, updatedAt: r.updated_at })) };
    }

    static async reviews(propertyId) {
        id(propertyId);
        const { rows } = await pool.query('SELECT * FROM crm.deal_reviews WHERE property_id = $1 ORDER BY created_at DESC, review_id LIMIT 100', [propertyId]);
        return { reviews: rows.map(shapeReview) };
    }

    /** One decision per submit. `after` is the latest decision the reviewer saw, so a decision recorded in between is not hidden. */
    static async review(propertyId, b, actor) {
        id(propertyId);
        const status = String(b?.status || '');
        if (!['On hold', 'In review', 'Reviewed'].includes(status)) throw new HttpError(400, 'Choose a decision.');
        const reviewer = text(b.reviewer, 50, 'Reviewer'), note = text(b.note, 450, 'Decision notes');
        const checks = [0, 1, 2].map(i => Boolean(b.checks?.[i])), signature = String(b.signature || '');
        if (!/^[0-9a-f]{64}$/.test(signature)) throw new HttpError(400, 'The analysis fingerprint is missing.');
        const price = num(b.price, 'Seller price'), hard = num(b.hard, 'Maximum offer'), mode = Number(b.mode), route = b.route === 'Direct' ? 'Direct' : 'Wholesale';
        if (![0, 1, 2, 3].includes(mode)) throw new HttpError(400, 'Choose a strategy.');
        if (status === 'Reviewed' && (!checks.every(Boolean) || !(hard > 0) || price > hard)) throw new HttpError(400, 'Completing a review requires all checks and a price within policy.');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['deal-review:' + propertyId]);
            const { rows: [latest] } = await client.query('SELECT review_id FROM crm.deal_reviews WHERE property_id = $1 ORDER BY created_at DESC, review_id LIMIT 1', [propertyId]);
            if ((latest?.review_id || null) !== (b.after || null)) throw new HttpError(409, 'Review history changed. Reopen the record.');
            const { rows: [row] } = await client.query(`INSERT INTO crm.deal_reviews (property_id, status, reviewer, note, checks, signature, price, hard_limit, mode, route, created_by)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`, [propertyId, status, reviewer, note, JSON.stringify(checks), signature, price, hard, mode, route, actor || null]);
            await audit(client, { actor, action: 'DEAL_REVIEW_' + status.toUpperCase().replace(' ', '_'), entityType: 'PROPERTY', entityId: propertyId, diff: { reviewer, price, hard, mode, route } });
            await client.query('COMMIT');
            return shapeReview(row);
        } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    }

    /** Latest decision per property, with the signature of the analysis saved now so the page can say "Review again". */
    static async queue() {
        const { rows } = await pool.query(`SELECT DISTINCT ON (r.property_id) r.*, p.address_line1, a.data->>'signature' AS saved_signature, a.updated_at AS saved_at
            FROM crm.deal_reviews r JOIN core.properties p USING (property_id) LEFT JOIN crm.deal_analyses a USING (property_id)
            ORDER BY r.property_id, r.created_at DESC, r.review_id`);
        return { queue: rows.map(r => ({ ...shapeReview(r), address: r.address_line1, changed: Boolean(r.saved_signature && r.saved_signature !== r.signature) })).sort((a, b) => String(b.date).localeCompare(String(a.date))) };
    }

    static async memory(propertyId) {
        id(propertyId);
        const { rows } = await pool.query(`SELECT m.*, coalesce((SELECT json_agg(json_build_object('id', x.actual_id, 'data', x.data, 'note', x.note, 'by', x.created_by, 'date', x.created_at) ORDER BY x.created_at, x.actual_id)
                FROM crm.deal_memory_actuals x WHERE x.memory_id = m.memory_id), '[]') AS revisions
            FROM crm.deal_memory m WHERE m.property_id = $1 ORDER BY m.created_at DESC, m.memory_id`, [propertyId]);
        return { book: rows.map(shapeMemory) };
    }

    static async lock(propertyId, b, actor) {
        id(propertyId);
        const type = Number(b?.type);
        if (![0, 1, 2, 3, 4].includes(type)) throw new HttpError(400, 'Choose a plan type.');
        const plan = cleanPlan(type, b.plan);
        const snapshot = b.snapshot && typeof b.snapshot === 'object' ? b.snapshot : null;
        if (!snapshot || JSON.stringify(snapshot).length > 300000) throw new HttpError(400, 'The plan snapshot is missing.');
        const { rows: [p] } = await pool.query('SELECT property_id FROM core.properties WHERE property_id = $1', [propertyId]);
        if (!p) throw new HttpError(404, 'Property not found.');
        const { rows: [row] } = await pool.query(`INSERT INTO crm.deal_memory (property_id, type, plan, snapshot, hard_limit, created_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *, '[]'::json AS revisions`,
            [propertyId, type, JSON.stringify(plan), JSON.stringify(snapshot), Number(b.limit) >= 0 ? Number(b.limit) : null, actor || null]);
        await audit(pool, { actor, action: 'DEAL_MEMORY_LOCKED', entityType: 'PROPERTY', entityId: propertyId, diff: { type, plan } });
        return shapeMemory(row);
    }

    /** Actuals and corrections are appended. `after` is the latest revision the person saw. */
    static async actuals(memoryId, b, actor) {
        id(memoryId, 'Plan');
        const note = text(b?.note, 350, 'What changed');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const { rows: [m] } = await client.query('SELECT memory_id, property_id, type FROM crm.deal_memory WHERE memory_id = $1 FOR UPDATE', [memoryId]);
            if (!m) throw new HttpError(404, 'Plan not found.');
            const data = cleanPlan(m.type, b.data);
            const { rows: [latest] } = await client.query('SELECT actual_id FROM crm.deal_memory_actuals WHERE memory_id = $1 ORDER BY created_at DESC, actual_id DESC LIMIT 1', [memoryId]);
            if ((latest?.actual_id || null) !== (b.after || null)) throw new HttpError(409, 'This record changed. Reopen Deal Memory to refresh.');
            await client.query('INSERT INTO crm.deal_memory_actuals (memory_id, data, note, created_by) VALUES ($1, $2, $3, $4)', [memoryId, JSON.stringify(data), note, actor || null]);
            await audit(client, { actor, action: 'DEAL_MEMORY_ACTUALS', entityType: 'PROPERTY', entityId: m.property_id, diff: { memory: memoryId, ...data, note } });
            await client.query('COMMIT');
        } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
        const { rows: [p] } = await pool.query('SELECT property_id FROM crm.deal_memory WHERE memory_id = $1', [memoryId]);
        return this.memory(p.property_id);
    }

    /** Portfolio: the latest recorded actual per property and plan type, across the team. */
    static async outcomes() {
        const { rows } = await pool.query(`SELECT DISTINCT ON (m.property_id, m.type) m.memory_id, m.property_id, m.type, m.plan, x.data AS actual, x.created_at AS actual_at, p.address_line1, p.postal_code
            FROM crm.deal_memory m JOIN crm.deal_memory_actuals x USING (memory_id) JOIN core.properties p USING (property_id)
            ORDER BY m.property_id, m.type, x.created_at DESC, x.actual_id DESC`);
        return { outcomes: rows.map(r => ({ memoryId: r.memory_id, propertyId: r.property_id, type: r.type, plan: r.plan, a: r.actual, date: r.actual_at, address: r.address_line1, zip: r.postal_code })) };
    }

    /** Incoming deals: open pipeline deals and properties added in the last 60 days, with the figures already prepared for them. */
    static async incoming() {
        const { rows } = await pool.query(`SELECT p.property_id, p.address_line1, p.postal_code, p.created_at, a.data->'v' AS v, a.updated_at AS analyzed_at,
                (k.value->'estimate'->>'arv')::numeric AS county_arv, (SELECT count(*) FROM crm.deal_funnel d WHERE d.property_id = p.property_id) AS deals
            FROM core.properties p LEFT JOIN crm.deal_analyses a USING (property_id) LEFT JOIN ops.kv_store k ON k.key = 'comps2:' || p.property_id
            WHERE coalesce(p.address_line1, '') <> '' AND (p.created_at > now() - interval '60 days' OR EXISTS (SELECT 1 FROM crm.deal_funnel d WHERE d.property_id = p.property_id))
            ORDER BY greatest(p.created_at, coalesce(a.updated_at, p.created_at)) DESC LIMIT 50`);
        return { incoming: rows.map(r => ({ propertyId: r.property_id, address: r.address_line1, zip: r.postal_code, added: r.created_at, inPipeline: Number(r.deals) > 0,
            arv: Number(r.v?.arv) || Number(r.county_arv) || null, rent: Number(r.v?.rent) || null, analyzed: Boolean(r.analyzed_at), analyzedAt: r.analyzed_at })) };
    }
}

const PLAN_KEYS = t => ['price', ...(t === 4 ? [] : ['repairs']), ...(t === 1 || t === 4 ? ['exit', 'expenses'] : ['rentIn', 'operating', 'debt']), 'days'];
function cleanPlan(type, b) {
    if (!b || typeof b !== 'object') throw new HttpError(400, 'Enter the plan figures.');
    return Object.fromEntries(PLAN_KEYS(type).map(k => [k, num(b[k], k)]));
}
function shapeReview(r) {
    return { id: r.review_id, status: r.status, who: r.reviewer, note: r.note, checks: r.checks, signature: r.signature, price: Number(r.price), hard: Number(r.hard_limit), mode: r.mode, route: r.route, by: r.created_by, date: r.created_at, propertyId: r.property_id };
}
function shapeMemory(r) {
    return { id: r.memory_id, type: r.type, plan: r.plan, snapshot: r.snapshot, limit: r.hard_limit === null ? null : Number(r.hard_limit), by: r.created_by, date: r.created_at,
        revisions: (r.revisions || []).map(x => ({ ...x.data, id: x.id, note: x.note, by: x.by, date: x.date })) };
}
