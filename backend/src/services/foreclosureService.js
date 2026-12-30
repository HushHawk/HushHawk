/**
 * Foreclosure signal (FORE), Duval first, built from Alex's "Duval foreclosure field guide" (Dec 28 2026).
 *
 * Files arrive as the guide's CSV templates (Event_Import, Document_Manifest) from an approved source: a Clerk subscription file,
 * a permitted export or a reviewed upload. Nothing is scraped. Rules from the guide:
 *  - one batch per source and window; only a complete batch is written, and only a complete batch moves the checkpoint
 *  - IDs stay text (leading zeros), unknown dates stay empty, nothing is filled with zero
 *  - the same event from the same source and version is stored once, so a replayed batch adds nothing
 *  - every case keeps its full court number; a case joins a parcel only when its RE# resolves on the county roll
 *  - stage comes from the events, never from the court header (CLOSED alone says nothing about the sale)
 */
import crypto from 'node:crypto';
import { pool, audit } from '../store/pgClient.js';
import { parseCsv } from './taxDelinquentService.js';
import { renderCrownKey } from '../../../packages/crownkey/index.js';

const fail = (status, message) => Object.assign(new Error(message), { status });
const clean = (v, n = 500) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n); return t || null; };
const COUNTY = 'DUV';
const PAGE = 25;

export const EVENT_HEADERS = ['case_id', 'case_alias', 'court_status', 'parcel_RE', 'crownkey', 'event_id', 'signal_id', 'raw_description', 'effective_date', 'entered_date',
    'recorded_at', 'sale_occurrence', 'previous_sale_at', 'sale_at', 'sale_status', 'source', 'source_url', 'source_locator', 'version', 'observed_at', 'review_reason'];
export const MANIFEST_HEADERS = ['batch_id', 'case_id', 'source', 'source_url', 'line_id', 'document_id', 'attachment_id', 'raw_label', 'image_state', 'expected_pages',
    'observed_pages', 'status', 'file_path', 'sha256', 'version', 'reviewer', 'reason'];
export const DOC_STATUS = ['verified', 'pending', 'restricted', 'missing', 'failed', 'no_image_listed'];

/** The eight Signals > Foreclosure views from page 14 of the guide. */
export const VIEWS = [
    ['review', 'Needs Review'], ['pre', 'Pre-Foreclosure'], ['judgment', 'Judgment'], ['auction', 'Auction Scheduled'],
    ['hold', 'Hold'], ['pending_title', 'Pending Title'], ['title_filed', 'Title Filed'], ['closed', 'Closed']
];
const VIEW_NAME = Object.fromEntries(VIEWS);

const CASE_ID = /^[0-9A-Z][0-9A-Z\-]{5,60}$/i;
const SIGNAL_ID = /^FORE-\d{2}$/;

/** A date-only value: YYYY-MM-DD or M/D/YYYY. Empty is unknown (null). Anything else, including zeros, is an error. */
export function dateOnly(v) {
    const t = String(v ?? '').trim();
    if (!t) return { ok: true, value: null };
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/), y, mo, d;
    if (m) [, y, mo, d] = m; else if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [, mo, d, y] = m; else return { ok: false };
    const n = new Date(Date.UTC(+y, +mo - 1, +d));
    if (+y < 1900 || n.getUTCMonth() !== +mo - 1 || n.getUTCDate() !== +d) return { ok: false };
    return { ok: true, value: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
}

/** A timestamp. The original text is kept as supplied (with its offset); empty is unknown. */
export function stamp(v) {
    const t = String(v ?? '').trim();
    if (!t) return { ok: true, value: null, raw: null };
    if (/^0+([-/:. T]0+)*$/.test(t)) return { ok: false };
    const n = new Date(t);
    if (Number.isNaN(n.getTime()) || n.getUTCFullYear() < 1900) return { ok: false };
    return { ok: true, value: n.toISOString(), raw: t };
}

const whole = v => { const t = String(v ?? '').trim(); if (!t) return { ok: true, value: null }; return /^\d{1,6}$/.test(t) ? { ok: true, value: +t } : { ok: false }; };

/** Reads CSV text into objects keyed by the template headers. Throws when a required header is missing. */
export function readTable(textIn, headers) {
    const rows = parseCsv(textIn);
    if (!rows.length) return [];
    const head = rows[0].map(h => String(h).trim());
    const lower = head.map(h => h.toLowerCase());
    const missing = headers.filter(h => !lower.includes(h.toLowerCase()));
    if (missing.length) throw fail(400, `The file is missing these columns: ${missing.join(', ')}. Use the template headers.`);
    return rows.slice(1).map((r, i) => {
        const o = { _line: i + 2 };
        headers.forEach(h => { o[h] = String(r[lower.indexOf(h.toLowerCase())] ?? ''); });
        return o;
    });
}

/** Checks one Event_Import row. Returns { row } or { error }. Pure. */
export function checkEvent(o, batchSource, signals) {
    const problems = [];
    const caseId = String(o.case_id || '').trim().toUpperCase();
    if (!CASE_ID.test(caseId)) problems.push('case_id is missing or not a court number');
    const eventId = clean(o.event_id, 120);
    if (!eventId) problems.push('event_id is missing');
    const sig = String(o.signal_id || '').trim().toUpperCase();
    if (sig && (!SIGNAL_ID.test(sig) || !signals.has(sig))) problems.push(`signal_id ${sig} is not in Signal_Map`);
    const eff = dateOnly(o.effective_date), ent = dateOnly(o.entered_date);
    if (!eff.ok) problems.push('effective_date is not a date');
    if (!ent.ok) problems.push('entered_date is not a date');
    const rec = stamp(o.recorded_at), prev = stamp(o.previous_sale_at), sale = stamp(o.sale_at), seen = stamp(o.observed_at);
    if (!rec.ok) problems.push('recorded_at is not a timestamp');
    if (!prev.ok) problems.push('previous_sale_at is not a timestamp');
    if (!sale.ok) problems.push('sale_at is not a timestamp');
    if (!seen.ok) problems.push('observed_at is not a timestamp');
    const occ = whole(o.sale_occurrence);
    if (!occ.ok) problems.push('sale_occurrence is not a whole number');
    const source = clean(o.source, 80) || batchSource;
    if (problems.length) return { error: `Row ${o._line}: ${problems.join('; ')}` };
    return {
        row: {
            case_id: caseId, case_alias: clean(o.case_alias, 80), court_status: clean(o.court_status, 40), parcel_re: clean(o.parcel_RE, 40), event_id: eventId,
            signal_id: sig || null, raw_description: clean(o.raw_description, 2000), effective_date: eff.value, entered_date: ent.value,
            recorded_raw: rec.raw, recorded_at: rec.value, sale_occurrence: occ.value, previous_sale_at: prev.value, sale_at: sale.value,
            sale_status: clean(o.sale_status, 40), source, source_url: clean(o.source_url, 1000), source_locator: clean(o.source_locator, 300),
            version: clean(o.version, 40) || '', observed_at: seen.value, review_reason: clean(o.review_reason, 1000)
        }
    };
}

/** Checks one Document_Manifest row. Pure. A row can be "verified" only with page counts that agree, a SHA-256, source and case. */
export function checkDocument(o, batchSource) {
    const problems = [];
    const caseId = String(o.case_id || '').trim().toUpperCase();
    if (!CASE_ID.test(caseId)) problems.push('case_id is missing or not a court number');
    const line = clean(o.line_id, 40);
    if (!line) problems.push('line_id is missing');
    const status = String(o.status || '').trim().toLowerCase().replace(/\s+/g, '_');
    if (!DOC_STATUS.includes(status)) problems.push(`status must be one of ${DOC_STATUS.join(', ')}`);
    const exp = whole(o.expected_pages), obs = whole(o.observed_pages);
    if (!exp.ok) problems.push('expected_pages is not a whole number');
    if (!obs.ok) problems.push('observed_pages is not a whole number');
    const sha = clean(o.sha256, 64);
    if (sha && !/^[0-9a-f]{64}$/i.test(sha)) problems.push('sha256 is not 64 hex characters');
    const source = clean(o.source, 80) || batchSource;
    if (status === 'verified') {
        if (exp.value == null || obs.value == null || exp.value !== obs.value) problems.push('verified needs expected and observed pages that match');
        if (!sha && String(o.file_path || '').trim()) problems.push('verified with a stored file needs its SHA-256');
    }
    if (status === 'no_image_listed' && (String(o.file_path || '').trim() || obs.value)) problems.push('no_image_listed cannot carry a file or pages');
    if (problems.length) return { error: `Row ${o._line}: ${problems.join('; ')}` };
    return {
        row: {
            case_id: caseId, source, source_url: clean(o.source_url, 1000), line_id: line, document_id: clean(o.document_id, 40), attachment_id: clean(o.attachment_id, 40) || '',
            raw_label: clean(o.raw_label, 300), image_state: clean(o.image_state, 120), expected_pages: exp.value, observed_pages: obs.value, status,
            file_path: clean(o.file_path, 500), sha256: sha ? sha.toLowerCase() : null, version: clean(o.version, 40) || '', reviewer: clean(o.reviewer, 120), reason: clean(o.reason, 1000)
        }
    };
}

/** Stage of a case from its events (oldest first) and hold flag. Pure. */
export function stageOf(events, hold = false) {
    const codes = events.map(e => e.signal_id).filter(Boolean);
    const last = list => { for (let i = events.length - 1; i >= 0; i--) if (list.includes(events[i].signal_id)) return events[i]; return null; };
    const pause = last(['FORE-16', 'FORE-17']);
    if (hold || pause?.signal_id === 'FORE-16') return 'hold';
    if (pause?.signal_id === 'FORE-17') return 'closed';
    if (codes.includes('FORE-19')) return 'title_filed';
    if (codes.includes('FORE-18')) return 'pending_title';
    const sale = last(['FORE-11', 'FORE-13', 'FORE-14', 'FORE-15']);
    if (sale && sale.signal_id !== 'FORE-14') return 'auction';
    if (codes.includes('FORE-10')) return 'judgment';
    if (codes.some(c => +c.slice(5) <= 9)) return 'pre';
    return 'review';
}

/** The sale that is current: the latest schedule, notice or reset that a cancellation has not followed. Pure. */
export function currentSale(events) {
    let cur = null;
    for (const e of events) {
        if (['FORE-11', 'FORE-13', 'FORE-15'].includes(e.signal_id) && e.sale_at) cur = e;
        if (e.signal_id === 'FORE-14') cur = null;
    }
    return cur ? { at: cur.sale_at, previous: cur.previous_sale_at, status: cur.sale_status, signal: cur.signal_id } : null;
}

/** Signals worth a bell for the team: judgment, sale set or moved, sale held, sale cancelled, title. */
const ALERT_SIGNALS = { 'FORE-10': 'Judgment entered', 'FORE-11': 'Sale notice', 'FORE-13': 'Sale scheduled', 'FORE-14': 'Sale cancelled', 'FORE-15': 'Sale reset',
    'FORE-16': 'Sale held / stayed', 'FORE-17': 'Case exit to review (dismissal, payoff or release)', 'FORE-18': 'Certificate of sale', 'FORE-19': 'Certificate of title' };
const bell = (title, body, priority, color, url, meta) => pool.query(`INSERT INTO ops.notifications (title, body, category, priority, color, icon, action_url, metadata) VALUES ($1, $2, 'FORECLOSURE', $3, $4, 'gavel', $5, $6)`,
    [title.slice(0, 255), body, priority, color, url, JSON.stringify(meta)]);

/** Tells the team about a batch: one bell per case that moved to a key stage, a short summary for the rest, and a warning when a batch is refused. Never blocks the import. */
async function notifyTeam(m, v, counts, alerts) {
    try {
        if (v.status !== 'complete') {
            await bell(`Foreclosure file not loaded: ${m.batchId}`, `${m.source} batch was ${v.status}. ${v.why || ''} Nothing was saved and the checkpoint did not move.`.trim(), 'HIGH', 'red', '/county-data?view=foreclosure', { batch: m.batchId });
            return;
        }
        const latest = new Map();
        for (const r of alerts) if (!latest.has(r.case_id) || String(r.effective_date || '') >= String(latest.get(r.case_id).effective_date || '')) latest.set(r.case_id, r);
        const key = [...latest.values()].filter(r => ALERT_SIGNALS[r.signal_id]);
        for (const r of key.slice(0, 25)) {
            const sale = r.sale_at ? ` Sale ${new Date(r.sale_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })} ET.` : '';
            const urgent = ['FORE-11', 'FORE-13', 'FORE-15', 'FORE-16'].includes(r.signal_id);
            await bell(`Foreclosure · ${ALERT_SIGNALS[r.signal_id]}`, `Case ${r.case_id}${r.parcel_re ? ' · RE# ' + r.parcel_re : ''}.${sale} Source ${r.source}.`, urgent ? 'HIGH' : 'MEDIUM', urgent ? 'gold' : 'blue',
                '/county-data?view=foreclosure&case=' + encodeURIComponent(r.case_id), { case: r.case_id, signal: r.signal_id, batch: m.batchId });
        }
        const rest = latest.size - Math.min(key.length, 25);
        if (rest > 0) await bell('Foreclosure updates loaded', `${rest} more case(s) changed in ${m.batchId} (${counts.new} new, ${counts.updated} updated rows).`, 'NORMAL', 'blue', '/county-data?view=foreclosure', { batch: m.batchId });
    } catch (e) { console.warn('[Foreclosure notify]', e.message); }
}

/** Same content from a replayed file gives the same fingerprint, so it is counted as already on file. */
const fingerprint = values => crypto.createHash('sha256').update(JSON.stringify(values.map(v => v == null ? null : String(v)))).digest('hex');

const order = (a, b) => String(a.effective_date || a.entered_date || '').localeCompare(String(b.effective_date || b.entered_date || '')) || (a.id - b.id);

/** Parcel on the Duval roll for an RE#: exact, letters and digits only, or with the trailing R the roll uses. */
async function matchParcel(re) {
    if (!re) return null;
    const raw = String(re).trim().toUpperCase(), bare = raw.replace(/[^A-Z0-9]/g, '');
    const { rows } = await pool.query(`SELECT parcel_id FROM intel.county_parcels WHERE county_code = $1 AND parcel_id = ANY($2) AND on_roll`, [COUNTY, [raw, bare, bare + 'R']]);
    return rows.length === 1 ? rows[0].parcel_id : null;
}

async function crownkeyFor(client, caseId, parcelId) {
    const { rows } = await client.query(`SELECT case_id FROM fore.cases WHERE county_code = $1 AND parcel_id = $2 ORDER BY first_seen, case_id`, [COUNTY, parcelId]);
    const n = Math.max(1, rows.findIndex(r => r.case_id === caseId) + 1 || rows.length + 1);
    return renderCrownKey({ countyCode: COUNTY, parcelRaw: parcelId, pillarCode: 'FORE', eventNumber: n });
}

function batchMeta(meta, kind) {
    const batchId = clean(meta.batchId, 80), source = clean(meta.source, 80);
    if (!batchId || !/^[\w.\-:]+$/.test(batchId)) throw fail(400, 'Give the batch an ID (letters, numbers, dots, dashes).');
    if (!source) throw fail(400, 'Name the source, for example CORE or Acclaim.');
    const start = stamp(meta.rangeStart), cut = stamp(meta.cutoffAt);
    if (!start.ok || !cut.ok) throw fail(400, 'Window start and cutoff must be dates or timestamps.');
    const exp = meta.expectedRows === '' || meta.expectedRows == null ? null : Number(meta.expectedRows);
    if (exp != null && !(Number.isInteger(exp) && exp >= 0)) throw fail(400, 'Expected rows must be a whole number.');
    const textIn = String(meta.csv || '');
    if (textIn.length > 9e6) throw fail(413, 'The file is over 9 MB. Split the window into smaller batches.');
    return { kind, batchId, source, rangeStart: start.value, cutoffAt: cut.value, expected: exp, text: textIn, fileName: clean(meta.fileName, 200), backfill: !!meta.backfill };
}

async function recordBatch(client, m, counts, status, problems, actor) {
    const prev = await client.query('SELECT cutoff_at FROM fore.checkpoints WHERE source = $1', [m.source]);
    await client.query(`INSERT INTO fore.batches (batch_id, kind, source, range_start, cutoff_at, previous_checkpoint, expected_rows, observed_rows, new_records, updated_records,
        repeated_records, rejected_records, unresolved_files, status, problems, file_name, byte_size, sha256, created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
    [m.batchId, m.kind, m.source, m.rangeStart, m.cutoffAt, prev.rows[0]?.cutoff_at || null, m.expected, counts.observed, counts.new, counts.updated, counts.repeated,
        counts.rejected, counts.unresolved || 0, status, JSON.stringify(problems.slice(0, 200)), m.fileName, Buffer.byteLength(m.text), crypto.createHash('sha256').update(m.text).digest('hex'), actor]);
    if (status === 'complete' && m.cutoffAt) {
        await client.query(`INSERT INTO fore.checkpoints (source, cutoff_at, batch_id) VALUES ($1,$2,$3)
            ON CONFLICT (source) DO UPDATE SET cutoff_at = GREATEST(fore.checkpoints.cutoff_at, EXCLUDED.cutoff_at), batch_id = EXCLUDED.batch_id, updated_at = now()`, [m.source, m.cutoffAt, m.batchId]);
    }
}

async function ensureBatchIsNew(batchId) {
    const { rows } = await pool.query('SELECT status FROM fore.batches WHERE batch_id = $1', [batchId]);
    if (rows.length) throw fail(409, `Batch ${batchId} was already recorded (${rows[0].status}). Give a rerun its own batch ID.`);
}

/** Decides whether a checked batch may be written. */
function verdict(m, observed, problems) {
    if (!observed) return { status: 'failed', why: 'The file has no rows. An empty response never replaces good records.' };
    if (problems.length) return { status: 'partial', why: `${problems.length} row(s) were rejected, so nothing was written. Fix them and load the batch again under a new ID.` };
    if (m.expected != null && m.expected !== observed) return { status: 'partial', why: `The provider total says ${m.expected} rows but the file has ${observed}. Nothing was written and the checkpoint did not move.` };
    return { status: 'complete', why: null };
}

export class ForeclosureService {
    static views() { return VIEWS.map(([key, name]) => ({ key, name })); }

    static async signals() {
        const { rows } = await pool.query('SELECT * FROM fore.signal_map ORDER BY sort');
        return rows;
    }

    /** Loads an Event_Import file as one batch. */
    static async importEvents(meta, actor) {
        const m = batchMeta(meta, 'events');
        await ensureBatchIsNew(m.batchId);
        const table = readTable(m.text, EVENT_HEADERS);
        const signals = new Set((await this.signals()).map(s => s.signal_id));
        const checked = table.map(o => checkEvent(o, m.source, signals));
        const problems = checked.filter(c => c.error).map(c => c.error);
        const rows = checked.filter(c => c.row).map(c => c.row);
        const seen = new Set();
        rows.forEach(r => { const k = [r.case_id, r.source, r.event_id, r.version].join('|'); if (seen.has(k)) problems.push(`Event ${r.event_id} on ${r.case_id} appears twice in this file`); seen.add(k); });
        const v = verdict(m, table.length, problems);
        const counts = { observed: table.length, new: 0, updated: 0, repeated: 0, rejected: checked.filter(c => c.error).length };
        let alerts = [];
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            if (v.status === 'complete') {
                // The batch row goes first so events can point at it.
                await recordBatch(client, m, counts, 'complete', [], actor);
                const touched = new Set();
                alerts = [];
                for (const r of rows) {
                    await client.query(`INSERT INTO fore.cases (case_id, county_code) VALUES ($1, $2) ON CONFLICT (case_id) DO NOTHING`, [r.case_id, COUNTY]);
                    await client.query(`UPDATE fore.cases SET court_status = COALESCE($2, court_status), parcel_re = COALESCE(parcel_re, $3),
                        aliases = CASE WHEN $4::text IS NULL OR $4 = ANY(aliases) THEN aliases ELSE array_append(aliases, $4) END, updated_at = now() WHERE case_id = $1`,
                    [r.case_id, r.court_status, r.parcel_re, r.case_alias]);
                    touched.add(r.case_id);
                    const cols = ['signal_id', 'raw_description', 'effective_date', 'entered_date', 'recorded_raw', 'recorded_at', 'sale_occurrence', 'previous_sale_at', 'sale_at', 'sale_status', 'source_url', 'source_locator', 'observed_at', 'review_reason'];
                    const hash = fingerprint(cols.map(c => r[c]));
                    const old = await client.query(`SELECT id, content_hash FROM fore.events WHERE case_id = $1 AND source = $2 AND event_id = $3 AND version = $4`, [r.case_id, r.source, r.event_id, r.version]);
                    if (old.rows.length) {
                        if (old.rows[0].content_hash === hash) { counts.repeated++; continue; }
                        await client.query(`UPDATE fore.events SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, content_hash = $${cols.length + 2}, batch_id = $${cols.length + 3} WHERE id = $1`, [old.rows[0].id, ...cols.map(c => r[c]), hash, m.batchId]);
                        counts.updated++;
                        if (!m.backfill && r.signal_id) alerts.push(r);
                    } else {
                        if (!m.backfill && r.signal_id) alerts.push(r);
                        await client.query(`INSERT INTO fore.events (case_id, event_id, source, version, backfill, batch_id, content_hash, ${cols.join(', ')})
                            VALUES ($1,$2,$3,$4,$5,$6,$7,${cols.map((_, i) => '$' + (i + 8)).join(',')})`, [r.case_id, r.event_id, r.source, r.version, m.backfill, m.batchId, hash, ...cols.map(c => r[c])]);
                        counts.new++;
                    }
                }
                for (const id of touched) await this.relink(client, id);
                await client.query('UPDATE fore.batches SET new_records = $2, updated_records = $3, repeated_records = $4 WHERE batch_id = $1', [m.batchId, counts.new, counts.updated, counts.repeated]);
            } else {
                await recordBatch(client, m, counts, v.status, [v.why, ...problems], actor);
            }
            await client.query('COMMIT');
        } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
        await audit(pool, { actor, action: 'FORE_BATCH_' + v.status.toUpperCase(), entityType: 'FORE_BATCH', entityId: crypto.randomUUID(), diff: { batch: m.batchId, source: m.source, ...counts } });
        cache = null;
        await notifyTeam(m, v, counts, alerts);
        return { batchId: m.batchId, status: v.status, message: v.why || `Loaded: ${counts.new} new, ${counts.updated} updated, ${counts.repeated} already on file.`, ...counts, problems: problems.slice(0, 50) };
    }

    /** Loads a Document_Manifest file as one batch. */
    static async importManifest(meta, actor) {
        const m = batchMeta(meta, 'manifest');
        await ensureBatchIsNew(m.batchId);
        const table = readTable(m.text, MANIFEST_HEADERS);
        const checked = table.map(o => checkDocument(o, m.source));
        const problems = checked.filter(c => c.error).map(c => c.error);
        const rows = checked.filter(c => c.row).map(c => c.row);
        const seen = new Set();
        rows.forEach(r => { const k = [r.case_id, r.source, r.line_id, r.attachment_id, r.version].join('|'); if (seen.has(k)) problems.push(`Line ${r.line_id}${r.attachment_id ? '/' + r.attachment_id : ''} on ${r.case_id} appears twice`); seen.add(k); });
        const v = verdict(m, table.length, problems);
        const counts = { observed: table.length, new: 0, updated: 0, repeated: 0, rejected: checked.filter(c => c.error).length, unresolved: rows.filter(r => ['pending', 'missing', 'failed'].includes(r.status)).length };
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            if (v.status === 'complete') {
                await recordBatch(client, m, counts, 'complete', [], actor);
                const cols = ['source_url', 'document_id', 'raw_label', 'image_state', 'expected_pages', 'observed_pages', 'status', 'file_path', 'sha256', 'reviewer', 'reason'];
                for (const r of rows) {
                    await client.query(`INSERT INTO fore.cases (case_id, county_code) VALUES ($1, $2) ON CONFLICT (case_id) DO NOTHING`, [r.case_id, COUNTY]);
                    const hash = fingerprint(cols.map(c => r[c]));
                    const old = await client.query(`SELECT id, content_hash FROM fore.documents WHERE case_id = $1 AND source = $2 AND line_id = $3 AND attachment_id = $4 AND version = $5`,
                        [r.case_id, r.source, r.line_id, r.attachment_id, r.version]);
                    if (old.rows.length) {
                        if (old.rows[0].content_hash === hash) { counts.repeated++; continue; }
                        await client.query(`UPDATE fore.documents SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, content_hash = $${cols.length + 2}, batch_id = $${cols.length + 3} WHERE id = $1`, [old.rows[0].id, ...cols.map(c => r[c]), hash, m.batchId]);
                        counts.updated++;
                    } else {
                        await client.query(`INSERT INTO fore.documents (batch_id, case_id, source, line_id, attachment_id, version, content_hash, ${cols.join(', ')})
                            VALUES ($1,$2,$3,$4,$5,$6,$7,${cols.map((_, i) => '$' + (i + 8)).join(',')})`, [m.batchId, r.case_id, r.source, r.line_id, r.attachment_id, r.version, hash, ...cols.map(c => r[c])]);
                        counts.new++;
                    }
                }
                await client.query('UPDATE fore.batches SET new_records = $2, updated_records = $3, repeated_records = $4 WHERE batch_id = $1', [m.batchId, counts.new, counts.updated, counts.repeated]);
            } else {
                await recordBatch(client, m, counts, v.status, [v.why, ...problems], actor);
            }
            await client.query('COMMIT');
        } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
        await audit(pool, { actor, action: 'FORE_MANIFEST_' + v.status.toUpperCase(), entityType: 'FORE_BATCH', entityId: crypto.randomUUID(), diff: { batch: m.batchId, source: m.source, ...counts } });
        cache = null;
        return { batchId: m.batchId, status: v.status, message: v.why || `Loaded: ${counts.new} new, ${counts.updated} updated, ${counts.repeated} already on file. ${counts.unresolved} file(s) still unresolved.`, ...counts, problems: problems.slice(0, 50) };
    }

    /** Tries to join a case to its parcel and gives it a CrownKey. */
    static async relink(client, caseId) {
        const { rows: [c] } = await client.query('SELECT case_id, parcel_re, parcel_id, match_state FROM fore.cases WHERE case_id = $1', [caseId]);
        if (!c || c.match_state === 'matched' || !c.parcel_re) return;
        const parcel = await matchParcel(c.parcel_re);
        if (!parcel) { await client.query(`UPDATE fore.cases SET match_state = 'review' WHERE case_id = $1`, [caseId]); return; }
        await client.query(`UPDATE fore.cases SET parcel_id = $2, match_state = 'matched' WHERE case_id = $1`, [caseId, parcel]);
        await client.query('UPDATE fore.cases SET crownkey = $2 WHERE case_id = $1', [caseId, await crownkeyFor(client, caseId, parcel)]);
    }

    /** Every case with its stage, flags and dates. Cached for 30 seconds. */
    static async board() {
        if (cache && Date.now() - cache.at < 30000) return cache.rows;
        const [cases, events, docs] = await Promise.all([
            pool.query(`SELECT c.*, cp.address_line1, cp.city, cp.postal_code, cp.owner_name FROM fore.cases c
                LEFT JOIN intel.county_parcels cp ON cp.county_code = c.county_code AND cp.parcel_id = c.parcel_id`),
            pool.query(`SELECT id, case_id, signal_id, effective_date::text AS effective_date, entered_date::text AS entered_date, sale_at, previous_sale_at, sale_status, review_reason, source, created_at FROM fore.events`),
            pool.query(`SELECT case_id, count(*) FILTER (WHERE status IN ('pending', 'missing', 'failed'))::int AS open, count(*) FILTER (WHERE status = 'restricted')::int AS restricted,
                count(*) FILTER (WHERE status <> 'no_image_listed')::int AS images, count(*) FILTER (WHERE status = 'verified')::int AS verified FROM fore.documents GROUP BY case_id`)
        ]);
        const byCase = new Map();
        for (const e of events.rows) { if (!byCase.has(e.case_id)) byCase.set(e.case_id, []); byCase.get(e.case_id).push(e); }
        const docBy = new Map(docs.rows.map(d => [d.case_id, d]));
        const d10 = v => v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null;
        const rows = cases.rows.map(c => {
            const ev = (byCase.get(c.case_id) || []).sort(order);
            const stage = stageOf(ev, c.hold);
            const sale = currentSale(ev);
            const dd = docBy.get(c.case_id) || { open: 0, restricted: 0, images: 0, verified: 0 };
            const unknown = ev.filter(e => !e.signal_id).length, flagged = ev.filter(e => e.review_reason).length;
            const reasons = [];
            if (c.match_state !== 'matched') reasons.push(c.parcel_re ? 'RE# not found on the roll' : 'No parcel yet');
            if (unknown) reasons.push(`${unknown} event(s) without a stage code`);
            if (flagged) reasons.push(`${flagged} event(s) flagged for review`);
            if (dd.open) reasons.push(`${dd.open} file(s) unresolved`);
            const lastEv = ev[ev.length - 1];
            return {
                caseId: c.case_id, aliases: c.aliases, courtStatus: c.court_status, parcelRe: c.parcel_re, parcelId: c.parcel_id, match: c.match_state, crownkey: c.crownkey,
                street: c.address_line1, city: c.city, zip: c.postal_code, owner: c.owner_name, hold: c.hold, reviewer: c.reviewer,
                stage, stageName: VIEW_NAME[stage], needsReview: reasons.length > 0, reasons, events: ev.length,
                lastChange: lastEv ? d10(lastEv.effective_date || lastEv.entered_date || lastEv.created_at) : null, lastSignal: lastEv?.signal_id || null,
                nextSale: sale?.at || null, priorSale: sale?.previous || null, source: lastEv?.source || null,
                age: lastEv ? Math.floor((Date.now() - new Date(lastEv.created_at).getTime()) / 864e5) : null, unresolvedFiles: dd.open, images: dd.images, verified: dd.verified
            };
        });
        cache = { at: Date.now(), rows };
        return rows;
    }

    /** View counts, freshness of every source and the open inventory size. */
    static async summary() {
        const rows = await this.board();
        const counts = Object.fromEntries(VIEWS.map(([k]) => [k, 0]));
        rows.forEach(r => { if (r.needsReview) counts.review++; if (r.stage !== 'review') counts[r.stage]++; });
        const [sources, last] = await Promise.all([
            pool.query(`SELECT k.source, k.cutoff_at, k.batch_id, k.updated_at FROM fore.checkpoints k ORDER BY k.source`),
            pool.query(`SELECT batch_id, kind, source, status, observed_rows, new_records, updated_records, repeated_records, rejected_records, received_at FROM fore.batches ORDER BY received_at DESC LIMIT 1`)
        ]);
        const soon = rows.filter(r => r.nextSale && new Date(r.nextSale) >= new Date(Date.now() - 864e5) && new Date(r.nextSale) <= new Date(Date.now() + 7 * 864e5)).length;
        return {
            views: VIEWS.map(([key, name]) => ({ key, name, count: counts[key] })), total: rows.length, salesThisWeek: soon,
            sources: sources.rows.map(s => ({ ...s, stale: Date.now() - new Date(s.updated_at).getTime() > 26 * 36e5 })), lastBatch: last.rows[0] || null
        };
    }

    static async cases({ view = 'review', q = '', page = 0 } = {}) {
        const v = VIEW_NAME[view] ? view : 'review';
        const term = String(q || '').trim().toUpperCase();
        let rows = (await this.board()).filter(r => v === 'review' ? r.needsReview : r.stage === v);
        if (term) rows = rows.filter(r => [r.caseId, ...(r.aliases || []), r.parcelRe, r.parcelId, r.street, r.owner, r.crownkey].some(x => x && String(x).toUpperCase().includes(term)));
        rows.sort((a, b) => (v === 'auction' ? String(a.nextSale || '9').localeCompare(String(b.nextSale || '9')) : String(b.lastChange || '').localeCompare(String(a.lastChange || ''))));
        const p = Math.max(0, Number(page) || 0);
        return { view: v, total: rows.length, page: p, size: PAGE, rows: rows.slice(p * PAGE, p * PAGE + PAGE) };
    }

    /** One case: timeline, documents with the reconciliation, property, auction history and the team log. */
    static async case(id) {
        const caseId = String(id || '').trim().toUpperCase();
        const head = (await this.board()).find(r => r.caseId === caseId);
        if (!head) throw fail(404, 'That case is not in HushHawk.');
        const [events, docs, log, parcel, batches, parties] = await Promise.all([
            pool.query(`SELECT e.*, e.effective_date::text AS effective_date, e.entered_date::text AS entered_date, s.label, s.stage_group, s.plain_language, s.interpretation FROM fore.events e LEFT JOIN fore.signal_map s USING (signal_id) WHERE e.case_id = $1`, [caseId]),
            pool.query(`SELECT * FROM fore.documents WHERE case_id = $1 ORDER BY CASE WHEN line_id ~ '^\\d+$' THEN line_id::int END NULLS LAST, line_id, attachment_id`, [caseId]),
            pool.query(`SELECT action, detail, actor, created_at FROM fore.case_log WHERE case_id = $1 ORDER BY created_at DESC LIMIT 100`, [caseId]),
            head.parcelId ? pool.query(`SELECT * FROM intel.county_parcels WHERE county_code = $1 AND parcel_id = $2`, [COUNTY, head.parcelId]) : { rows: [] },
            pool.query(`SELECT DISTINCT b.batch_id, b.source, b.received_at, b.status FROM fore.batches b WHERE b.batch_id IN (SELECT batch_id FROM fore.events WHERE case_id = $1 UNION SELECT batch_id FROM fore.documents WHERE case_id = $1) ORDER BY b.received_at DESC`, [caseId]),
            pool.query(`SELECT role, name, address_line1, address_line2, city, state, zip, attorney, source FROM fore.parties WHERE case_id = $1 ORDER BY CASE WHEN role ILIKE 'plaintiff%' THEN 0 ELSE 1 END, id`, [caseId])
        ]);
        const ev = events.rows.sort(order);
        const listed = docs.rows.filter(d => d.status !== 'no_image_listed');
        const tally = Object.fromEntries(DOC_STATUS.map(s => [s, docs.rows.filter(d => d.status === s).length]));
        const pagesListed = listed.reduce((n, d) => n + (d.expected_pages || 0), 0);
        const pagesVerified = docs.rows.filter(d => d.status === 'verified').reduce((n, d) => n + (d.observed_pages || 0), 0);
        const auction = ev.filter(e => ['FORE-10', 'FORE-11', 'FORE-12', 'FORE-13', 'FORE-14', 'FORE-15', 'FORE-18', 'FORE-19', 'FORE-20'].includes(e.signal_id));
        const p = parcel.rows[0];
        return {
            ...head,
            timeline: ev.map(e => ({
                id: e.id, eventId: e.event_id, signal: e.signal_id, label: e.label || 'Needs a stage code', group: e.stage_group, plain: e.plain_language, check: e.interpretation,
                description: e.raw_description, effective: e.effective_date, entered: e.entered_date, recorded: e.recorded_raw, saleAt: e.sale_at, previousSaleAt: e.previous_sale_at,
                saleStatus: e.sale_status, occurrence: e.sale_occurrence, source: e.source, url: e.source_url, locator: e.source_locator, version: e.version, review: e.review_reason, backfill: e.backfill
            })),
            documents: docs.rows.map(d => ({ line: d.line_id, document: d.document_id, attachment: d.attachment_id, label: d.raw_label, image: d.image_state, expected: d.expected_pages,
                observed: d.observed_pages, status: d.status, source: d.source, url: d.source_url, hash: d.sha256 ? d.sha256.slice(0, 12) : null, reason: d.reason, reviewer: d.reviewer })),
            reconcile: { lines: docs.rows.length, images: listed.length, ...tally, pagesListed, pagesVerified,
                balanced: listed.length === tally.verified + tally.pending + tally.restricted + tally.missing + tally.failed },
            property: p ? { parcel: p.parcel_id, street: p.address_line1, city: p.city, zip: p.postal_code, owner: p.owner_name, mailing: p.owner_mailing, homestead: p.homestead,
                justValue: p.just_value, use: p.property_type, roll: p.roll_year } : null,
            auction: auction.map(e => ({ signal: e.signal_id, label: e.label, effective: e.effective_date, saleAt: e.sale_at, previousSaleAt: e.previous_sale_at, status: e.sale_status, source: e.source })),
            log: log.rows, batches: batches.rows,
            parties: parties.rows.map(r => ({ role: r.role, name: r.name, address: [r.address_line1, r.address_line2, [r.city, r.state, r.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '), attorney: r.attorney, source: r.source }))
        };
    }

    /** Team actions: hold, release, set reviewer, or point the case at an RE# when the feed had none or the wrong one. */
    static async act(id, b = {}, actor) {
        const caseId = String(id || '').trim().toUpperCase();
        const { rows: [c] } = await pool.query('SELECT * FROM fore.cases WHERE case_id = $1', [caseId]);
        if (!c) throw fail(404, 'That case is not in HushHawk.');
        const why = clean(b.reason, 500);
        const action = String(b.action || '');
        if (!why) throw fail(400, 'Say why. Every change on a case is logged with its reason.');
        if (action === 'hold' || action === 'release') {
            await pool.query('UPDATE fore.cases SET hold = $2, updated_at = now() WHERE case_id = $1', [caseId, action === 'hold']);
        } else if (action === 'reviewer') {
            const who = clean(b.reviewer, 120);
            if (!who) throw fail(400, 'Name the reviewer.');
            await pool.query('UPDATE fore.cases SET reviewer = $2, updated_at = now() WHERE case_id = $1', [caseId, who]);
        } else if (action === 'parcel') {
            const re = clean(b.parcel, 40);
            const parcel = await matchParcel(re);
            if (!parcel) throw fail(404, `RE# ${re || ''} is not on the Duval roll. Check the legal description on the Property Appraiser site.`);
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query(`UPDATE fore.cases SET parcel_re = $2, parcel_id = $3, match_state = 'matched', updated_at = now() WHERE case_id = $1`, [caseId, re, parcel]);
                await client.query('UPDATE fore.cases SET crownkey = $2 WHERE case_id = $1', [caseId, await crownkeyFor(client, caseId, parcel)]);
                await client.query('COMMIT');
            } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
        } else throw fail(400, 'Unknown action.');
        await pool.query('INSERT INTO fore.case_log (case_id, action, detail, actor) VALUES ($1,$2,$3,$4)', [caseId, action, [b.reviewer || b.parcel, why].filter(Boolean).join(' · '), actor]);
        await audit(pool, { actor, action: 'FORE_CASE_' + action.toUpperCase(), entityType: 'FORE_CASE', entityId: crypto.randomUUID(), diff: { case: caseId, reason: why } });
        cache = null;
        return this.case(caseId);
    }

    /** Daily coverage report (guide step 47). */
    static async report() {
        const rows = await this.board();
        const [batches, sources] = await Promise.all([
            pool.query(`SELECT batch_id, kind, source, status, range_start, cutoff_at, received_at, expected_rows, observed_rows, new_records, updated_records, repeated_records, rejected_records, unresolved_files, problems, file_name, created_by
                FROM fore.batches WHERE received_at > now() - interval '7 days' ORDER BY received_at DESC LIMIT 100`),
            pool.query('SELECT source, cutoff_at, batch_id, updated_at FROM fore.checkpoints ORDER BY source')
        ]);
        const today = new Date().toISOString().slice(0, 10);
        return {
            batches: batches.rows,
            sources: sources.rows.map(s => ({ ...s, stale: Date.now() - new Date(s.updated_at).getTime() > 26 * 36e5, nextWindowFrom: new Date(new Date(s.cutoff_at).getTime() - 7 * 864e5).toISOString() })),
            totals: {
                cases: rows.length, newToday: rows.filter(r => r.lastChange === today).length,
                unknownTypes: rows.reduce((n, r) => n + (r.reasons.find(x => /stage code/.test(x)) ? 1 : 0), 0),
                unmatchedParcels: rows.filter(r => r.match !== 'matched').length,
                outstandingImages: rows.reduce((n, r) => n + r.unresolvedFiles, 0),
                failures: batches.rows.filter(b => b.status !== 'complete').length,
                repeated: batches.rows.reduce((n, b) => n + b.repeated_records, 0)
            }
        };
    }

    /**
     * The guide's acceptance test (check_snapshot.py) run against what is stored: every line of the reference snapshot must be in
     * the manifest from CORE with the same document, page counts and status, and nothing extra.
     */
    static async checkSnapshot(csvText) {
        const ref = readTable(csvText, ['snapshot', 'case_id', 'line', 'document', 'expected_status', 'expected_pages']);
        if (!ref.length) throw fail(400, 'The snapshot file has no rows.');
        const caseId = ref[0].case_id.trim().toUpperCase();
        const { rows } = await pool.query(`SELECT line_id, document_id, expected_pages, observed_pages, status, source FROM fore.documents WHERE case_id = $1 AND source = 'CORE' AND attachment_id = ''`, [caseId]);
        return compareSnapshot(ref, rows, caseId);
    }
}

/** Pure port of check_snapshot.py. */
export function compareSnapshot(ref, stored, caseId) {
    const expected = new Map(ref.map(r => [String(r.line).trim(), r]));
    const errors = [], seen = new Set();
    for (const r of stored) {
        const n = String(r.line_id);
        if (seen.has(n) || !expected.has(n)) { errors.push(`Unexpected or duplicate line ${n}`); continue; }
        seen.add(n);
        const t = expected.get(n), pages = String(t.expected_pages || '').trim(), target = pages ? 'verified' : 'no_image_listed';
        const want = [['document_id', String(t.document || '').trim()], ['expected_pages', pages], ['observed_pages', pages], ['status', target]];
        for (const [k, val] of want) if (String(r[k] ?? '') !== val) errors.push(`Line ${n} requires ${k}=${val || '(empty)'}`);
    }
    for (const n of expected.keys()) if (!seen.has(n)) errors.push('Missing line ' + n);
    const listed = ref.filter(r => String(r.expected_pages || '').trim()).length;
    const pages = ref.reduce((s, r) => s + (Number(r.expected_pages) || 0), 0);
    return { caseId, lines: ref.length, listed, pages, ok: errors.length === 0, errors,
        message: errors.length ? `${errors.length} problem(s). Investigate before releasing the case.` : `Metadata matches ${ref.length} lines, ${listed} listed files and ${pages} pages. Verify actual PDFs separately.` };
}

let cache = null;
