import { pool, withTransaction, audit, emitOutbox } from '../store/pgClient.js';
import { PARCEL_LAYER, DOR_COUNTY_TO_CODE, ParcelLookupService } from './parcelLookupService.js';
import { CountyRollService } from './countyRollService.js';
import { propertyTypeOf } from './propertyTypes.js';
import { normalizeParcelMatch } from '../../../packages/crownkey/index.js';

/**
 * Phase 2 lead finder. Reads every parcel of a county from the Florida statewide parcel data (the county property appraiser's roll as
 * filed with FL DOR), works out the signals the roll itself shows, and scores each parcel so the team gets a ranked list of likely
 * sellers. Signals here are read from the roll only; foreclosure, tax, code and probate filings come from other sources and are not
 * guessed; tax delinquency is added from the uploaded tax collector list (taxDelinquentService). The state roll carries only the last two years of sales and no fiduciary names for these counties, so years of ownership
 * cannot be read from it. The parcels live in intel.county_parcels; the ones the team picks are added to Properties.
 */
const FIELDS = 'OBJECTID,PARCEL_ID,PHY_ADDR1,PHY_CITY,PHY_ZIPCD,OWN_NAME,OWN_ADDR1,OWN_ADDR2,OWN_CITY,OWN_STATE,OWN_ZIPCD,FIDU_NAME,DOR_UC,JV,JV_HMSTD,ACT_YR_BLT,TOT_LVG_AR,LND_SQFOOT,SALE_PRC1,SALE_YR1,ASMNT_YR';

export const PARCEL_SIGNALS = [
    { code: 'EST', label: 'Estate / Heirs Owner', weight: 30, hint: 'The owner of record is an estate or heirs, which often means an inherited house.' },
    { code: 'TAX', label: 'Tax Delinquent', weight: 25, hint: 'The tax collector lists unpaid property taxes on this parcel (from the uploaded Delinquent Accounts report).' },
    { code: 'OOS', label: 'Out-of-State Owner', weight: 20, hint: 'The tax bill goes to an address outside Florida.' },
    { code: 'ABS', label: 'Absentee Owner', weight: 15, hint: 'The tax bill goes to another ZIP and there is no homestead exemption.' },
    { code: 'OLD', label: 'Built Before 1960', weight: 5, hint: 'An older home, more likely to need repairs.' },
    { code: 'LOT', label: 'Vacant Lot', weight: 5, hint: 'Vacant residential land.' },
    { code: 'NEW', label: 'Bought in Last 2 Years', weight: -15, hint: 'Sold in the last two years, so the owner is less likely to sell again soon.' },
    { code: 'CORP', label: 'Company Owner', weight: -10, hint: 'Owned by a company, usually an investor rather than a motivated seller.' }
];
const counting = new Map();
const BY_CODE = Object.fromEntries(PARCEL_SIGNALS.map(s => [s.code, s]));

const zip5 = v => String(v ?? '').replace(/\D/g, '').slice(0, 5);
const clean = v => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s || null; };
const ESTATE = /\b(EST|ESTATE|HEIRS?|DECEASED|DEC'?D|DECD)\b/;
const NOT_ESTATE = /\b(REAL ESTATE|ESTATES|LIFE EST(ATE)?|LLC|INC|CORP)\b/;
const COMPANY = /\b(LLC|L L C|INC|CORP|CORPORATION|COMPANY|LTD|LP|LLLP|PARTNERS|PARTNERSHIP|HOLDINGS|PROPERTIES|INVESTMENTS?|BANK|MORTGAGE|FUND)\b/;
const PUBLIC = /\b(CITY OF|COUNTY|STATE OF|UNITED STATES|SCHOOL BOARD|HOUSING AUTH|AUTHORITY|JEA|CHURCH|MINISTR(Y|IES)|DIOCESE|CONGREGATION|ASSOCIATION|ASSN|HOMEOWNERS|OWNERS ASSOC|CONDOMINIUM|DEPT OF|DEPARTMENT OF|BOARD OF|TRUSTEES OF THE INTERNAL|RAILROAD|RAILWAY|CSX|FLORIDA POWER|CEMETERY|UNIVERSITY|COLLEGE)\b/;

/** Signals, reasons, score and exclusion for one roll row. Pure, so it is easy to test. */
export function scoreParcel(row, { year = new Date().getFullYear() } = {}) {
    const owner = String(row.OWN_NAME || '').toUpperCase().replace(/\s+/g, ' ').trim();
    const siteZip = zip5(row.PHY_ZIPCD), ownerZip = zip5(row.OWN_ZIPCD);
    const ownerState = String(row.OWN_STATE || '').trim().toUpperCase();
    const homestead = Number(row.JV_HMSTD) > 0;
    const use = Number(row.DOR_UC);
    const saleYear = Number(row.SALE_YR1) > 1800 ? Number(row.SALE_YR1) : null;
    const built = Number(row.ACT_YR_BLT) > 1700 ? Number(row.ACT_YR_BLT) : null;
    const held = saleYear ? year - saleYear : null;
    const signals = [], reasons = [];
    const add = (code, reason) => { signals.push(code); reasons.push(reason); };

    let excluded = null;
    if (Number.isFinite(use) && use >= 70) excluded = 'Government, church or other institutional land';
    else if (PUBLIC.test(owner)) excluded = 'Owned by a government body, church or association';
    else if (!owner) excluded = 'No owner on the roll';

    const company = COMPANY.test(owner);
    if (ESTATE.test(owner) && !NOT_ESTATE.test(owner)) add('EST', `Owner of record "${clean(row.OWN_NAME)}" is an estate or heirs.`);
    const outOfState = Boolean(ownerState && ownerState !== 'FL' && ownerState !== 'FLORIDA');
    if (outOfState) add('OOS', `Tax bill goes to ${[clean(row.OWN_CITY), ownerState].filter(Boolean).join(', ')}, outside Florida.`);
    const absentee = !homestead && Boolean(siteZip && ownerZip && siteZip !== ownerZip);
    if (absentee && !outOfState) add('ABS', `Tax bill goes to ZIP ${ownerZip}, not the property's ZIP ${siteZip}, and there is no homestead exemption.`);
    if (held != null && held <= 2) add('NEW', `Sold in ${saleYear}${Number(row.SALE_PRC1) > 100 ? ' for $' + Number(row.SALE_PRC1).toLocaleString('en-US') : ''}.`);
    if (built && built < 1960 && use >= 1 && use <= 9) add('OLD', `Built in ${built}.`);
    if (use === 0) add('LOT', 'Vacant residential lot.');
    if (company) add('CORP', `Owner "${clean(row.OWN_NAME)}" is a company.`);

    const raw = signals.reduce((sum, code) => sum + BY_CODE[code].weight, 0);
    const score = excluded ? 0 : Math.max(0, Math.min(100, raw));
    return { signals, reasons, score, excluded, homestead };
}

/** The database row for one roll record. */
export function parcelRecord(countyCode, row, opts) {
    const s = scoreParcel(row, opts);
    const t = propertyTypeOf({ metadata: { land_use_code: row.DOR_UC } });
    const mailing = [clean(row.OWN_ADDR1), clean(row.OWN_ADDR2), clean(row.OWN_CITY), clean(row.OWN_STATE), zip5(row.OWN_ZIPCD) || null].filter(Boolean).join(', ');
    return {
        county_code: countyCode, parcel_id: String(row.PARCEL_ID).trim(), address_line1: clean(row.PHY_ADDR1), city: clean(row.PHY_CITY), postal_code: zip5(row.PHY_ZIPCD) || null,
        owner_name: clean(row.OWN_NAME), owner_mailing: mailing || null, owner_state: clean(row.OWN_STATE), land_use_code: row.DOR_UC == null ? null : String(row.DOR_UC).padStart(3, '0'),
        property_type: t.type || null, property_subtype: t.subtype || null, just_value: Number(row.JV) || null, homestead: s.homestead,
        year_built: Number(row.ACT_YR_BLT) > 1700 ? Number(row.ACT_YR_BLT) : null, living_area: Number(row.TOT_LVG_AR) || null, lot_sqft: Number(row.LND_SQFOOT) || null,
        last_sale_year: Number(row.SALE_YR1) > 1800 ? Number(row.SALE_YR1) : null, last_sale_price: Number(row.SALE_PRC1) || null, roll_year: Number(row.ASMNT_YR) || null,
        signals: s.signals, reasons: s.reasons, score: s.score, excluded: s.excluded
    };
}

const COLUMNS = ['county_code', 'parcel_id', 'address_line1', 'city', 'postal_code', 'owner_name', 'owner_mailing', 'owner_state', 'land_use_code', 'property_type', 'property_subtype',
    'just_value', 'homestead', 'year_built', 'living_area', 'lot_sqft', 'last_sale_year', 'last_sale_price', 'roll_year', 'signals', 'reasons', 'score', 'excluded'];
const TYPES = { just_value: 'numeric', last_sale_price: 'numeric', homestead: 'boolean', year_built: 'int', living_area: 'int', lot_sqft: 'int', last_sale_year: 'int', roll_year: 'int', score: 'int', signals: 'text[]', reasons: 'text[]' };

export async function saveParcels(records, client = pool) {
    const unique = [...new Map(records.filter(r => r.parcel_id).map(r => [r.county_code + '|' + r.parcel_id, r])).values()];
    if (!unique.length) return 0;
    await client.query(
        `INSERT INTO intel.county_parcels (${COLUMNS.join(', ')}, seen_at, on_roll)
         SELECT ${COLUMNS.join(', ')}, now(), TRUE FROM jsonb_to_recordset($1::jsonb) AS x(${COLUMNS.map(c => `${c} ${TYPES[c] || 'text'}`).join(', ')})
         ON CONFLICT (county_code, parcel_id) DO UPDATE SET ${COLUMNS.slice(2).map(c => `${c} = EXCLUDED.${c}`).join(', ')}, seen_at = now(), on_roll = TRUE`,
        [JSON.stringify(unique)]);
    return unique.length;
}

const running = new Map();
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Retry timing for the state service; tests shorten it. */
export const pullSettings = { tries: 6, retryMs: 5000 };

async function query(params, tries = pullSettings.tries) {
    for (let i = 1; ; i++) {
        try {
            const body = new URLSearchParams({ ...params, returnGeometry: 'false', f: 'json' });
            const res = await fetch(`${PARCEL_LAYER}/query`, { method: 'POST', body, signal: AbortSignal.timeout(90000) });
            if (!res.ok) throw new Error(`HTTP ${res.status} from the state parcel service`);
            const data = await res.json();
            if (data.error) throw new Error(`State parcel service: ${data.error.message || 'error'} ${(data.error.details || []).join(' ')}`.trim());
            return data;
        } catch (error) {
            if (i >= tries) throw error;
            await sleep(pullSettings.retryMs * i);
        }
    }
}
const BATCH = 500;

export class CountyParcelService {
    static countyNumber(code) { return Object.entries(DOR_COUNTY_TO_CODE).find(([, c]) => c === code)?.[0] || null; }
    static isRunning(code) { return running.has(code); }

    /** Starts a full pull of a county in the background. Resolves with the pull id once it has started. */
    static async start(countyCode, { actor = 'Scheduler' } = {}) {
        const code = String(countyCode || '').toUpperCase();
        const countyNo = this.countyNumber(code);
        if (!countyNo) throw Object.assign(new Error(`${code || 'That county'} is not covered by the state parcel data yet.`), { status: 400 });
        if (running.has(code)) throw Object.assign(new Error('This county is already being pulled.'), { status: 409 });
        // A pull left RUNNING by a restart is closed first, so the status is honest.
        await pool.query(`UPDATE intel.county_pulls SET status = 'FAILED', finished_at = now(), error = 'Stopped by a server restart.' WHERE county_code = $1 AND status = 'RUNNING'`, [code]);
        const { rows: [pull] } = await pool.query('INSERT INTO intel.county_pulls (county_code, by_actor) VALUES ($1, $2) RETURNING pull_id, started_at', [code, actor]);
        const job = this.run(code, countyNo, pull).finally(() => running.delete(code));
        running.set(code, job);
        return { pullId: pull.pull_id, job };
    }

    /**
     * Reads the county's parcel ids once, then the parcels 500 at a time by id. Progress is saved after every batch, so when a run stops
     * part way (the state service times out, the server restarts) the next run continues after the last parcel saved, as long as the
     * stopped run is less than two days old.
     */
    static async run(code, countyNo, pull) {
        try {
            const { rows: [prev] } = await pool.query(
                `SELECT pull_id, started_at, chain_started_at, rows_read, last_object_id FROM intel.county_pulls
                 WHERE county_code = $1 AND pull_id <> $2 ORDER BY started_at DESC LIMIT 1`, [code, pull.pull_id]);
            const resume = prev && prev.last_object_id > 0 && Date.now() - new Date(prev.started_at).getTime() < 48 * 3600_000
                && !(await pool.query(`SELECT 1 FROM intel.county_pulls WHERE pull_id = $1 AND status = 'DONE'`, [prev.pull_id])).rows.length;
            const chainStart = resume ? (prev.chain_started_at || prev.started_at) : pull.started_at;
            const ids = ((await query({ where: `CO_NO=${Number(countyNo)}`, returnIdsOnly: 'true' })).objectIds || []).sort((x, y) => x - y);
            if (!ids.length) throw new Error('The state parcel service returned no parcels for this county.');
            let at = resume ? ids.findIndex(id => id > Number(prev.last_object_id)) : 0;
            if (at < 0) at = ids.length;
            let read = resume ? Math.min(Number(prev.rows_read) || 0, at) : 0;
            await pool.query('UPDATE intel.county_pulls SET expected = $2, chain_started_at = $3, rows_read = $4 WHERE pull_id = $1', [pull.pull_id, ids.length, chainStart, read]);
            for (; at < ids.length; at += BATCH) {
                const batch = ids.slice(at, at + BATCH);
                const data = await query({ objectIds: batch.join(','), outFields: FIELDS });
                const rows = (data.features || []).map(f => f.attributes);
                await saveParcels(rows.filter(r => r.PARCEL_ID).map(r => parcelRecord(code, r)));
                read += rows.length;
                await pool.query('UPDATE intel.county_pulls SET rows_read = $2, last_object_id = $3 WHERE pull_id = $1', [pull.pull_id, read, batch[batch.length - 1]]);
            }
            // Parcels the roll no longer lists (merged or split) are kept but leave the lead lists.
            await pool.query('UPDATE intel.county_parcels SET on_roll = FALSE WHERE county_code = $1 AND seen_at < $2', [code, chainStart]);
            // The pull rewrote every parcel's signals from the roll; tax delinquency comes from the uploaded tax list, so it goes back on.
            await import('./taxDelinquentService.js').then(m => m.TaxDelinquentService.applySignals(code)).catch(error => console.error(`[County lead finder] ${code} tax signals:`, error.message));
            await pool.query(`UPDATE intel.county_pulls SET status = 'DONE', finished_at = now(), rows_read = $2 WHERE pull_id = $1`, [pull.pull_id, read]);
            await audit(pool, { actor: 'County lead finder', action: 'COUNTY_PARCELS_PULLED', entityType: 'COUNTY_DATA', entityId: pull.pull_id, diff: { county: code, parcels: read, resumed: Boolean(resume) } }).catch(() => {});
            return { county: code, parcels: read, resumed: Boolean(resume) };
        } catch (error) {
            await pool.query(`UPDATE intel.county_pulls SET status = 'FAILED', finished_at = now(), error = $2 WHERE pull_id = $1`, [pull.pull_id, error.message]).catch(() => {});
            throw error;
        }
    }

    /** The latest pull of each county, newest first. */
    static async pulls(code) {
        const { rows } = await pool.query(
            `SELECT DISTINCT ON (county_code) county_code, pull_id, started_at, finished_at, status, expected, rows_read, error, by_actor
             FROM intel.county_pulls WHERE ($1::text IS NULL OR county_code = $1) ORDER BY county_code, started_at DESC`, [code || null]);
        return rows;
    }

    static async lastGoodPull(code) {
        const { rows: [row] } = await pool.query(`SELECT finished_at FROM intel.county_pulls WHERE county_code = $1 AND status = 'DONE' ORDER BY finished_at DESC LIMIT 1`, [code]);
        return row ? row.finished_at : null;
    }

    /**
     * How many parcels there are of each kind. Counting half a million rows takes seconds and slows every other page, so it is one pass on
     * one connection, saved until the next full pull.
     */
    static async groups(code) {
        const key = 'county-parcel-groups:' + code, pulled = await this.lastGoodPull(code), stamp = pulled ? new Date(pulled).toISOString() : null;
        const { rows: [saved] } = await pool.query('SELECT value FROM ops.kv_store WHERE key = $1', [key]);
        if (stamp && saved?.value?.stamp === stamp) return saved.value.groups;
        if (saved && running.has(code)) return saved.value.groups; // the old numbers stand until the new pull is in
        if (!counting.has(code)) counting.set(code, withTransaction(async client => {
            await client.query('SET LOCAL max_parallel_workers_per_gather = 0');
            const { rows: read } = await client.query(`SELECT excluded IS NULL AS ok, coalesce(property_type, 'Other') AS type, signals,
                    CASE WHEN score >= 60 THEN 60 WHEN score >= 40 THEN 40 WHEN score >= 20 THEN 20 ELSE 0 END AS band,
                    count(*)::int AS n, count(property_id)::int AS added, max(roll_year) AS roll_year, max(seen_at) AS seen
                FROM intel.county_parcels WHERE county_code = $1 AND on_roll GROUP BY 1, 2, 3, 4`, [code]);
            const rows = JSON.parse(JSON.stringify(read)); // the same shape whether it was just read or saved
            if (stamp) await client.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [key, JSON.stringify({ stamp, groups: rows })]);
            return rows;
        }).finally(() => counting.delete(code)));
        return counting.get(code);
    }

    static async summary(code) {
        const [groups, pulls, { rows: [{ added }] }] = await Promise.all([this.groups(code), this.pulls(code),
            pool.query(`SELECT count(*)::int AS added FROM core.properties p JOIN ref.counties c USING (county_id) JOIN intel.county_parcels cp ON cp.county_code = c.county_code AND cp.parcel_id IN (p.parcel_raw, regexp_replace(upper(p.parcel_raw), '[^A-Z0-9]', '', 'g'), regexp_replace(upper(p.parcel_raw), '[^A-Z0-9]', '', 'g') || 'R')
                WHERE c.county_code = $1 AND cp.property_id = p.property_id AND cp.on_roll`, [code])]);
        const sum = (list, f = g => g.n) => list.reduce((n, g) => n + f(g), 0), ok = groups.filter(g => g.ok), latest = k => groups.map(g => g[k]).filter(v => v != null).sort().pop() ?? null;
        const totals = { parcels: sum(groups), eligible: sum(ok), hot: sum(ok.filter(g => g.band >= 40)), added, roll_year: latest('roll_year'), updated: latest('seen') };
        const tally = f => { const m = new Map(); ok.forEach(g => f(g).forEach(k => m.set(k, (m.get(k) || 0) + g.n))); return [...m]; };
        const bySignal = tally(g => g.signals || []).map(([c, n]) => ({ code: c, n })), byType = tally(g => [g.type]).map(([type, n]) => ({ type, n })).sort((a, b) => b.n - a.n);
        const bands = [{ s60: sum(ok.filter(g => g.band === 60)), s40: sum(ok.filter(g => g.band === 40)), s20: sum(ok.filter(g => g.band === 20)) }];
        const counts = Object.fromEntries(bySignal.map(r => [r.code, r.n]));
        return {
            county: code, covered: Boolean(this.countyNumber(code)), ...totals, running: running.has(code), pull: pulls[0] || null,
            signals: PARCEL_SIGNALS.map(s => ({ code: s.code, label: s.label, hint: s.hint, weight: s.weight, count: counts[s.code] || 0 })),
            types: byType, bands: bands[0]
        };
    }

    /** One page of the ranked list. Filters: signal codes (all must match), property type, minimum score, ZIP, free text on address or owner. */
    static async list(code, { signals = [], type = '', min = 0, zip = '', q = '', hideAdded = false, limit = 50, offset = 0 } = {}) {
        const where = ['county_code = $1', 'on_roll', 'excluded IS NULL'], args = [code];
        const arg = v => { args.push(v); return `$${args.length}`; };
        const codes = signals.filter(s => BY_CODE[s]);
        if (codes.length) where.push(`signals @> ${arg(codes)}::text[]`);
        if (type) where.push(`coalesce(property_type, 'Other') = ${arg(type)}`);
        if (Number(min) > 0) where.push(`score >= ${arg(Number(min))}`);
        if (zip) where.push(`postal_code = ${arg(zip5(zip))}`);
        if (q) where.push(`(address_line1 ILIKE ${arg('%' + String(q).trim() + '%')} OR owner_name ILIKE $${args.length} OR parcel_id ILIKE $${args.length})`);
        if (hideAdded) where.push('property_id IS NULL');
        const lim = Math.min(Math.max(Number(limit) || 50, 1), 5000), off = Math.max(Number(offset) || 0, 0);
        // The usual filters are counted from the saved groups. Only a ZIP, a typed search or an unusual score has to read the table.
        const known = !zip && !q && !hideAdded && [0, 20, 40, 60].includes(Number(min) || 0);
        const [total, { rows }] = await Promise.all([
            known ? this.groups(code).then(all => all.filter(g => g.ok && (!type || g.type === type) && g.band >= (Number(min) || 0) && codes.every(c => (g.signals || []).includes(c))).reduce((n, g) => n + g.n, 0))
                : pool.query(`SELECT count(*)::int AS total FROM intel.county_parcels WHERE ${where.join(' AND ')}`, args).then(x => x.rows[0].total),
            pool.query(`SELECT * FROM intel.county_parcels WHERE ${where.join(' AND ')} ORDER BY score DESC, just_value DESC NULLS LAST, parcel_id LIMIT ${lim} OFFSET ${off}`, args)
        ]);
        return { total, rows };
    }

    /** The top of the list, for HawkAI. */
    static async top(code, n = 15) {
        const { rows } = await pool.query(
            `SELECT parcel_id, address_line1, city, postal_code, owner_name, property_type, just_value, score, signals, reasons FROM intel.county_parcels
             WHERE county_code = $1 AND on_roll AND excluded IS NULL AND property_id IS NULL ORDER BY score DESC, just_value DESC NULLS LAST LIMIT $2`, [code, n]);
        return rows;
    }

    /**
     * Adds picked parcels to Properties. Each one gets the roll facts and its lead score in metadata; the absentee and out-of-state events
     * are then recorded by the county roll check from the live roll record, the same way as any other property.
     */
    static async addToProperties(code, parcelIds, { actor = 'County lead finder' } = {}) {
        const ids = [...new Set((parcelIds || []).map(String))].slice(0, 100);
        if (!ids.length) throw Object.assign(new Error('Pick at least one parcel.'), { status: 400 });
        const { rows: parcels } = await pool.query('SELECT * FROM intel.county_parcels WHERE county_code = $1 AND parcel_id = ANY($2)', [code, ids]);
        const result = { added: 0, existing: 0, failed: [] };
        for (const p of parcels) {
            try {
                const created = await withTransaction(async client => {
                    const { rows: [county] } = await client.query('SELECT county_id, county_name FROM ref.counties WHERE county_code = $1', [code]);
                    if (!county) throw new Error(`County ${code} is not in the county registry.`);
                    const match = normalizeParcelMatch(p.parcel_id);
                    const { rows: [found] } = await client.query('SELECT property_id FROM core.properties WHERE county_id = $1 AND parcel_match = $2', [county.county_id, match]);
                    if (found) return { id: found.property_id, created: false, county };
                    const meta = {
                        parcel_source: 'Florida DOR statewide cadastral (county property appraiser roll)', parcel_verification: 'Picked from the county lead finder by parcel number',
                        parcel_resolved_at: new Date().toISOString(), county_owner_of_record: p.owner_name, owner_mailing: p.owner_mailing,
                        lead_score: p.score, lead_signals: p.signals, lead_reasons: p.reasons, added_from: 'County lead finder',
                        ...(p.land_use_code ? { land_use_code: p.land_use_code } : {}), ...(p.year_built ? { year_built: p.year_built } : {}), ...(p.living_area ? { living_area_sqft: p.living_area } : {}),
                        ...(p.lot_sqft ? { lot_sqft: p.lot_sqft } : {}), ...(p.last_sale_price ? { last_sale_price: Number(p.last_sale_price) } : {}), ...(p.last_sale_year ? { last_sale_date: `${p.last_sale_year}-01` } : {})
                    };
                    const { rows: [row] } = await client.query(
                        `INSERT INTO core.properties (county_id, parcel_raw, parcel_match, address_line1, city, state_code, postal_code, property_type, assessed_value, metadata)
                         VALUES ($1,$2,$3,$4,$5,'FL',$6,$7,$8,$9) RETURNING property_id`,
                        [county.county_id, p.parcel_id, match, p.address_line1, p.city, p.postal_code, p.property_type, p.just_value, JSON.stringify(meta)]);
                    await emitOutbox(client, { aggregateType: 'PROPERTY', aggregateId: row.property_id, eventType: 'PROPERTY_CREATED', payload: {} });
                    await audit(client, { actor, action: 'PROPERTY_CREATED', entityType: 'PROPERTY', entityId: row.property_id, diff: { parcel_raw: p.parcel_id, county_code: code, from: 'County lead finder', score: p.score } });
                    return { id: row.property_id, created: true, county };
                });
                await pool.query('UPDATE intel.county_parcels SET property_id = $3 WHERE county_code = $1 AND parcel_id = $2', [code, p.parcel_id, created.id]);
                if (created.created) {
                    result.added++;
                    const roll = await ParcelLookupService.fetchRollRecord(code, p.parcel_id).catch(() => null);
                    if (roll) await CountyRollService.applyRoll({ prop: { property_id: created.id, parcel_raw: p.parcel_id, county_code: code, county_name: created.county.county_name }, row: roll, actor, summary: { eventsCreated: 0, eventsResolved: 0, eventsReopened: 0 } }).catch(() => {});
                } else result.existing++;
            } catch (error) {
                result.failed.push({ parcel: p.parcel_id, error: error.message });
            }
        }
        const missing = ids.filter(id => !parcels.some(p => p.parcel_id === id));
        for (const id of missing) result.failed.push({ parcel: id, error: 'Not in the county parcel list.' });
        return result;
    }
}

