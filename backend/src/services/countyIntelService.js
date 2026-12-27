/**
 * County Data Operations: the board behind the County Data page (Alex's County Intelligence layout, Dec 27 2026 kit).
 *
 * Everything here is read from real records: signal events on tracked properties, the county roll (intel.county_parcels), the tax
 * collector upload, and sales the team or a feed records in intel.county_auctions. A category with no connected source says so and
 * shows no number. Watch, review and Hawk Radar read state are kept per person.
 */
import { pool, withTransaction, audit } from '../store/pgClient.js';
import { CountyParcelService } from './countyParcelService.js';

// The kit's 12 categories (signals.json) with the HushHawk signal codes that feed each one, and the roll signals that count for it.
const PLANNED_COUNTIES = [['DUV', 'Duval County'], ['STJ', 'St. Johns County'], ['CLY', 'Clay County'], ['VOL', 'Volusia County'], ['FLAG', 'Flagler County'], ['PUT', 'Putnam County']];

export const COUNTY_CATEGORIES = [
    { key: 'foreclosure', label: 'Foreclosure', codes: ['FC', 'PFC', 'REO', 'SHORT'], roll: [], source: 'clerk' },
    { key: 'probate', label: 'Probate & estate', codes: ['PRB', 'INH', 'ESTATE', 'DEATH'], roll: [], source: 'clerk' },
    { key: 'taxes', label: 'Property taxes', codes: ['TAX', 'TCERT'], roll: ['TAX'], source: 'tax' },
    { key: 'taxdeed', label: 'Tax deeds', codes: ['TDEED'], roll: [], source: 'taxdeed' },
    { key: 'code', label: 'Code violations', codes: ['CODE', 'ABAND', 'VAC', 'STR', 'SQUAT'], roll: [], source: 'code' },
    { key: 'liens', label: 'Liens', codes: ['HOA', 'ML', 'MECH', 'COMLIEN'], roll: [], source: 'records' },
    { key: 'permits', label: 'Permits', codes: ['INSPECT', 'PERMIT'], roll: [], source: 'permits' },
    { key: 'ownership', label: 'Ownership', codes: ['OWN'], roll: [], source: 'records' },
    { key: 'civil', label: 'Civil cases', codes: ['EVI', 'EVICT', 'DIV', 'BANKR', 'CIV'], roll: [], source: 'clerk' },
    { key: 'unsafe', label: 'Unsafe structures', codes: ['UNSAFE', 'CONDEMN', 'DEMO', 'FIRE', 'ROOF', 'PROPDAM'], roll: [], source: 'code' },
    { key: 'owner', label: 'Owner profile', codes: ['ABS', 'OOS'], roll: ['ABS', 'OOS', 'CORP'], source: 'roll' },
    { key: 'land', label: 'Land & equity', codes: ['EQH'], roll: ['LOT'], source: 'roll' }
];
const CATEGORY_OF = Object.fromEntries(COUNTY_CATEGORIES.flatMap((c, i) => c.codes.map(code => [code, i])));
export const categoryOf = code => CATEGORY_OF[code] ?? null;

// Official portals (Duval). Connected means HushHawk reads it today; the rest are linked for manual checks until a feed is approved.
const DUVAL_SOURCES = [
    { key: 'clerk', office: 'Clerk of Courts', covers: 'Court cases and probate', url: 'https://core.duvalclerk.com/' },
    { key: 'foreclose', office: 'Clerk of Courts', covers: 'Foreclosure auctions', url: 'https://www.duval.realforeclose.com/' },
    { key: 'taxdeed', office: 'Clerk of Courts', covers: 'Tax deed auctions', url: 'https://www.duval.realtaxdeed.com/' },
    { key: 'records', office: 'Official Records', covers: 'Recorded documents', url: 'https://www.duvalclerk.gov/how-do-i/search-for/official-records' },
    { key: 'tax', office: 'Tax Collector', covers: 'Taxes and certificate reports', url: 'https://taxcollector.jacksonville.gov/about-us/data-requests-and-reports' },
    { key: 'code', office: 'City of Jacksonville', covers: 'Municipal code compliance', url: 'https://www.jacksonville.gov/departments/neighborhoods/municipal-code-compliance' },
    { key: 'permits', office: 'City of Jacksonville', covers: 'Building permits and inspections', url: 'https://jaxepics.coj.net/' },
    { key: 'roll', office: 'Property Appraiser', covers: 'Parcel and ownership data', url: 'https://www.jacksonville.gov/departments/property-appraiser/data-offerings' }
];
const SALE_TYPES = { FORECLOSURE: 'Foreclosure', TAX_DEED: 'Tax deed' };
const OPEN_SALE = ['SCHEDULED', 'RESCHEDULED'];
const ALERT_DAYS = 30;

const code6 = v => String(v || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || null;
const day = v => (v ? new Date(v).toISOString().slice(0, 10) : null);
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(v));
export class CountyIntelError extends Error { constructor(status, message) { super(message); this.status = status; } }

async function sourceStatus(county) {
    const code = county || 'DUV';
    const [{ rows: [roll] }, { rows: [tax] }, { rows: sales }] = await Promise.all([
        pool.query(`SELECT max(finished_at) AS at FROM intel.county_pulls WHERE county_code = $1 AND status = 'DONE'`, [code]),
        pool.query(`SELECT max(finished_at) AS at FROM intel.tax_imports WHERE county_code = $1 AND status = 'DONE'`, [code]).catch(() => ({ rows: [{}] })),
        pool.query(`SELECT sale_type, source_system, max(updated_at) AS at FROM intel.county_auctions WHERE county_code = $1 GROUP BY 1, 2`, [code])
    ]);
    const saleFeed = t => sales.find(s => s.sale_type === t && s.source_system !== 'MANUAL');
    const state = {
        roll: roll?.at ? { connected: true, at: roll.at, how: 'Florida statewide roll' } : null,
        tax: tax?.at ? { connected: true, at: tax.at, how: 'Delinquent Accounts upload' } : null,
        foreclose: saleFeed('FORECLOSURE') ? { connected: true, at: saleFeed('FORECLOSURE').at, how: 'Auction feed' } : null,
        taxdeed: saleFeed('TAX_DEED') ? { connected: true, at: saleFeed('TAX_DEED').at, how: 'Auction feed' } : null
    };
    const list = code === 'DUV' ? DUVAL_SOURCES : DUVAL_SOURCES.filter(s => s.key === 'roll' || s.key === 'tax').map(s => ({ ...s, url: null }));
    return list.map(s => ({ ...s, connected: Boolean(state[s.key]?.connected), lastRead: state[s.key]?.at || null, how: state[s.key]?.how || null }));
}

/** Signal events, newest first, with property, category and source. */
async function readEvents({ county, since, propertyId, limit = 400 } = {}) {
    const args = [], where = [`e.verification_status <> 'REJECTED'`];
    const arg = v => { args.push(v); return '$' + args.length; };
    if (county) where.push(`c.county_code = ${arg(county)}`);
    if (since) where.push(`e.created_at >= ${arg(since)}`);
    if (propertyId) where.push(`e.property_id = ${arg(propertyId)}`);
    const { rows } = await pool.query(`SELECT e.event_id, e.property_id, e.pillar_code, coalesce(pl.pillar_name, e.pillar_code) AS pillar_name, e.case_reference,
            e.event_status, e.verification_status, to_char(e.event_date, 'YYYY-MM-DD') AS event_date, e.filing_amount::float8 AS amount, e.created_at,
            p.address_line1 AS address, initcap(p.city) AS city, p.parcel_raw AS parcel, c.county_code, c.county_name
        FROM core.pillar_events e JOIN core.properties p USING (property_id) JOIN ref.counties c ON c.county_id = p.county_id
        LEFT JOIN ref.pillars pl ON pl.pillar_code = e.pillar_code
        WHERE ${where.join(' AND ')} ORDER BY e.created_at DESC LIMIT ${Math.min(Number(limit) || 400, 2000)}`, args);
    return rows.map(r => ({ ...r, category: categoryOf(r.pillar_code) }));
}

async function readSales({ county, propertyId, includeClosed = true } = {}) {
    const args = [], where = ['true'];
    const arg = v => { args.push(v); return '$' + args.length; };
    if (county) where.push(`a.county_code = ${arg(county)}`);
    if (propertyId) where.push(`a.property_id = ${arg(propertyId)}`);
    if (!includeClosed) where.push(`a.status IN ('SCHEDULED', 'RESCHEDULED')`);
    const { rows } = await pool.query(`SELECT a.sale_id, a.county_code, a.property_id, a.parcel_id, coalesce(p.address_line1, a.address) AS address, a.sale_type, a.case_number,
            to_char(a.sale_date, 'YYYY-MM-DD') AS sale_date, to_char(a.previous_sale_date, 'YYYY-MM-DD') AS previous_sale_date, a.status, a.source_system,
            a.source_url, a.reminder_task_id, a.created_by, a.created_at, a.updated_at,
            (SELECT max(created_at) FROM intel.county_auction_changes ch WHERE ch.sale_id = a.sale_id AND ch.kind IN ('RESCHEDULED', 'CANCELED')) AS changed_at
        FROM intel.county_auctions a LEFT JOIN core.properties p USING (property_id)
        WHERE ${where.join(' AND ')} ORDER BY a.sale_date NULLS LAST, a.created_at DESC LIMIT 1000`, args);
    return rows.map(r => ({ ...r, type: SALE_TYPES[r.sale_type] }));
}

async function propertyStates(ids) {
    if (!ids.length) return new Map();
    const { rows } = await pool.query('SELECT * FROM ops.county_property_state WHERE property_id = ANY($1::uuid[])', [ids]);
    return new Map(rows.map(r => [r.property_id, r]));
}

// Hawk Radar: a signal event or a sale change in the last 30 days is an alert. Reading one is per person; review is a separate step.
function alertsFrom(events, changes, reads) {
    const out = [
        ...events.map(e => ({ key: 'event:' + e.event_id, propertyId: e.property_id, kind: 'New signal', title: e.pillar_name, address: e.address, county: e.county_name,
            category: e.category, at: e.created_at })),
        ...changes.map(c => ({ key: 'sale:' + c.change_id, propertyId: c.property_id, kind: c.kind === 'RESCHEDULED' ? 'Date changed' : c.kind === 'CANCELED' ? 'Sale canceled' : c.kind === 'SOLD' ? 'Sold at auction' : 'Sale date set',
            title: c.kind === 'RESCHEDULED' ? `${c.previous_date || 'No date'} → ${c.new_date}` : `${SALE_TYPES[c.sale_type]} sale${c.new_date ? ' · ' + c.new_date : ''}`,
            address: c.address, county: c.county_name, category: c.sale_type === 'TAX_DEED' ? 3 : 0, at: c.created_at }))
    ];
    return out.map(a => ({ ...a, read: reads.has(a.key) })).sort((a, b) => new Date(b.at) - new Date(a.at));
}

async function readAlerts(reader, county) {
    const since = new Date(Date.now() - ALERT_DAYS * 864e5).toISOString();
    const [events, { rows: changes }, { rows: reads }] = await Promise.all([
        readEvents({ county, since, limit: 300 }),
        pool.query(`SELECT ch.change_id, ch.kind, to_char(ch.previous_date, 'YYYY-MM-DD') AS previous_date, to_char(ch.new_date, 'YYYY-MM-DD') AS new_date, ch.created_at,
                a.property_id, a.sale_type, coalesce(p.address_line1, a.address) AS address, c.county_name
            FROM intel.county_auction_changes ch JOIN intel.county_auctions a USING (sale_id) LEFT JOIN core.properties p ON p.property_id = a.property_id
            LEFT JOIN ref.counties c ON c.county_code = a.county_code
            WHERE ch.created_at >= $1 AND ($2::text IS NULL OR a.county_code = $2) ORDER BY ch.created_at DESC LIMIT 300`, [since, county || null]),
        pool.query('SELECT alert_key FROM ops.county_alert_reads WHERE reader = $1', [reader])
    ]);
    return alertsFrom(events, changes, new Set(reads.map(r => r.alert_key)));
}

export class CountyIntelService {
    static categories() { return COUNTY_CATEGORIES.map(({ key, label, codes, roll, source }, i) => ({ i, key, label, codes, roll, source })); }

    /** The overview board for one county (or all of Florida when county is empty). */
    static async board({ county, reader }) {
        const code = code6(county);
        const [{ rows: counties }, events, sales, alerts, sources, { rows: [tracked] }, { rows: stored }] = await Promise.all([
            pool.query(`SELECT c.county_code AS code, c.county_name AS name, count(p.property_id)::int AS records,
                    (SELECT count(*)::int FROM core.pillar_events e JOIN core.properties pp USING (property_id) WHERE pp.county_id = c.county_id AND e.verification_status <> 'REJECTED') AS signals
                FROM ref.counties c LEFT JOIN core.properties p ON p.county_id = c.county_id GROUP BY c.county_id, c.county_code, c.county_name ORDER BY c.county_name`),
            readEvents({ county: code }),
            readSales({ county: code }),
            readAlerts(reader, code),
            sourceStatus(code),
            pool.query(`SELECT count(*)::int AS n FROM core.properties p JOIN ref.counties c USING (county_id) WHERE ($1::text IS NULL OR c.county_code = $1)`, [code]),
            pool.query(`SELECT value FROM ops.app_settings WHERE key = 'countyFocus'`)
        ]);
        // Roll counts are read once per pull and saved, so this is quick after the first read.
        const rollCodes = code ? [code] : (await pool.query('SELECT DISTINCT county_code FROM intel.county_pulls WHERE status = $1', ['DONE'])).rows.map(r => r.county_code);
        const rolls = await Promise.all(rollCodes.map(c => CountyParcelService.summary(c).catch(() => null)));
        const loadedRolls = rolls.filter(r => r && r.parcels > 0);
        const rollCount = sig => loadedRolls.reduce((n, r) => n + (r.signals.find(s => s.code === sig)?.count || 0), 0);
        const sourceOn = new Set(sources.filter(s => s.connected).map(s => s.key));

        // One pipeline row per property with at least one signal or sale.
        const byProperty = new Map();
        const row = (id, base) => { if (!byProperty.has(id)) byProperty.set(id, { propertyId: id, address: base.address, city: base.city || null, county: base.county_name || null, countyCode: base.county_code, events: [], sales: [] }); return byProperty.get(id); };
        events.forEach(e => row(e.property_id, e).events.push(e));
        const names = Object.fromEntries(counties.map(c => [c.code, c.name]));
        sales.filter(s => s.property_id).forEach(s => row(s.property_id, { ...s, county_name: names[s.county_code] }).sales.push(s));
        const states = await propertyStates([...byProperty.keys()]);
        const unreadBy = new Map(); alerts.filter(a => !a.read).forEach(a => unreadBy.set(a.propertyId, (unreadBy.get(a.propertyId) || 0) + 1));
        const today = day(new Date());
        const pipeline = [...byProperty.values()].map(p => {
            const st = states.get(p.propertyId), open = p.sales.filter(s => OPEN_SALE.includes(s.status) && s.sale_date && s.sale_date >= today).sort((a, b) => a.sale_date.localeCompare(b.sale_date))[0];
            const latestAt = [...p.events.map(e => e.created_at), ...p.sales.map(s => s.changed_at || s.updated_at)].map(d => new Date(d)).sort((a, b) => b - a)[0] || null;
            const latest = p.events[0] ? p.events[0].pillar_name : p.sales[0] ? `${p.sales[0].type} sale ${p.sales[0].status.toLowerCase()}` : '';
            const canceled = p.sales.some(s => s.status === 'CANCELED') && !open;
            return {
                propertyId: p.propertyId, address: p.address, city: p.city, county: p.county, countyCode: p.countyCode,
                signals: p.events.length + p.sales.length, categories: [...new Set([...p.events.map(e => e.category), ...p.sales.map(s => (s.sale_type === 'TAX_DEED' ? 3 : 0))].filter(c => c != null))],
                latest, latestAt, nextSale: open ? { date: open.sale_date, type: open.type, status: open.status } : null, canceled,
                watching: Boolean(st?.watchers?.includes(reader)), watchers: st?.watchers?.length || 0,
                reviewed: Boolean(st?.reviewed_at && latestAt && new Date(st.reviewed_at) >= latestAt), reviewedBy: st?.reviewed_by || null,
                unread: unreadBy.get(p.propertyId) || 0
            };
        }).sort((a, b) => new Date(b.latestAt || 0) - new Date(a.latestAt || 0));

        const openSales = sales.filter(s => OPEN_SALE.includes(s.status) && s.sale_date && s.sale_date >= today);
        const since30 = Date.now() - 30 * 864e5;
        const categories = COUNTY_CATEGORIES.map((c, i) => {
            const props = new Set(pipeline.filter(p => p.categories.includes(i)).map(p => p.propertyId)).size;
            const roll = c.roll.length && loadedRolls.length ? c.roll.reduce((n, s) => n + rollCount(s), 0) : null;
            const hasSource = c.source === 'roll' ? loadedRolls.length > 0 : c.source === 'tax' ? sourceOn.has('tax') : (c.source === 'clerk' && i === 0) ? sourceOn.has('foreclose') : c.source === 'taxdeed' ? sourceOn.has('taxdeed') : false;
            return { i, key: c.key, label: c.label, properties: props, roll: roll && roll > 0 ? roll : null, connected: hasSource || props > 0, sourceConnected: hasSource };
        });
        const parcelsBy = Object.fromEntries(rolls.filter(Boolean).map(r => [r.county, r.parcels]));
        const saved = stored[0]?.value?.codes;
        const focus = Array.isArray(saved) && saved.length ? saved : ['DUV'];
        // The kit's Northeast Florida list, then any other county with records. A county with no data yet says Planned.
        const priority = [...new Set([...focus, ...PLANNED_COUNTIES.map(([k]) => k), ...Object.keys(parcelsBy).filter(k => parcelsBy[k] > 0), ...counties.filter(c => c.records > 0).map(c => c.code)])]
            .map(k => counties.find(c => c.code === k) || (PLANNED_COUNTIES.find(([pk]) => pk === k) ? { code: k, name: PLANNED_COUNTIES.find(([pk]) => pk === k)[1], records: 0, signals: 0 } : null)).filter(Boolean)
            .map(c => ({ code: c.code, name: c.name, records: c.records, signals: c.signals, parcels: parcelsBy[c.code] ?? null,
                status: focus.includes(c.code) ? 'Primary' : parcelsBy[c.code] ? 'Roll loaded' : c.records > 0 ? 'Records only' : 'Planned' }));
        return {
            county: code, countyName: code ? (names[code] || code) : 'Florida', generatedAt: new Date().toISOString(),
            metrics: {
                signals: events.length + sales.length, tracked: tracked.n,
                foreclosures: openSales.filter(s => s.sale_type === 'FORECLOSURE').length, taxDeeds: openSales.filter(s => s.sale_type === 'TAX_DEED').length,
                dateChanges: sales.filter(s => s.status === 'RESCHEDULED' && s.changed_at && new Date(s.changed_at) >= since30).length,
                canceled: sales.filter(s => s.status === 'CANCELED' && s.changed_at && new Date(s.changed_at) >= since30).length,
                due72: openSales.filter(s => (Date.parse(s.sale_date) - Date.parse(today)) / 864e5 <= 3).length,
                saleFeeds: { foreclosure: sourceOn.has('foreclose'), taxDeed: sourceOn.has('taxdeed') }
            },
            categories, priority, counties: counties.map(c => ({ code: c.code, name: c.name, records: c.records, signals: c.signals, parcels: parcelsBy[c.code] ?? null })),
            pipeline, sales: sales.map(s => ({ ...s, county: names[s.county_code] || s.county_code })),
            alerts: { unread: alerts.filter(a => !a.read).length, recent: alerts.slice(0, 60) }, sources,
            rolls: loadedRolls.map(r => ({ county: r.county, parcels: r.parcels, eligible: r.eligible, rollYear: r.roll_year, updated: r.updated }))
        };
    }

    static async signals({ county, category, limit = 500 }) {
        const events = await readEvents({ county: code6(county), limit });
        return category == null || category === '' ? events : events.filter(e => e.category === Number(category));
    }

    static async alerts(reader, county) { return readAlerts(reader, code6(county)); }

    static async markRead(reader, { keys = [], propertyId = null, all = false, county = null }) {
        let list = Array.isArray(keys) ? keys.map(String).filter(k => /^(event|sale):[0-9a-f-]{36}$/.test(k)).slice(0, 500) : [];
        if (propertyId || all) {
            const alerts = await readAlerts(reader, code6(county));
            list = list.concat(alerts.filter(a => !a.read && (all || a.propertyId === propertyId)).map(a => a.key));
        }
        if (!list.length) return { marked: 0 };
        const { rowCount } = await pool.query(`INSERT INTO ops.county_alert_reads (alert_key, reader) SELECT unnest($1::text[]), $2 ON CONFLICT DO NOTHING`, [[...new Set(list)], reader]);
        return { marked: rowCount };
    }

    static async setWatch(propertyId, reader, watch) {
        await this.mustExist(propertyId);
        const { rows: [r] } = await pool.query(`INSERT INTO ops.county_property_state (property_id, watchers) VALUES ($1, CASE WHEN $3 THEN ARRAY[$2::text] ELSE '{}'::text[] END)
            ON CONFLICT (property_id) DO UPDATE SET watchers = CASE WHEN $3 THEN (SELECT array_agg(DISTINCT w) FROM unnest(ops.county_property_state.watchers || $2::text) w)
                ELSE array_remove(ops.county_property_state.watchers, $2::text) END, updated_at = now() RETURNING watchers`, [propertyId, reader, Boolean(watch)]);
        return { watching: r.watchers.includes(reader), watchers: r.watchers.length };
    }

    static async setReviewed(propertyId, reader, reviewed) {
        await this.mustExist(propertyId);
        await pool.query(`INSERT INTO ops.county_property_state (property_id, reviewed_at, reviewed_by) VALUES ($1, CASE WHEN $3 THEN now() END, CASE WHEN $3 THEN $2::text END)
            ON CONFLICT (property_id) DO UPDATE SET reviewed_at = EXCLUDED.reviewed_at, reviewed_by = EXCLUDED.reviewed_by, updated_at = now()`, [propertyId, reader, Boolean(reviewed)]);
        if (reviewed) await this.markRead(reader, { propertyId });
        await audit(pool, { actor: reader, action: reviewed ? 'COUNTY_PROPERTY_REVIEWED' : 'COUNTY_PROPERTY_REOPENED', entityType: 'PROPERTY', entityId: propertyId, diff: {} });
        return { reviewed: Boolean(reviewed) };
    }

    static async mustExist(propertyId) {
        if (!/^[0-9a-f-]{36}$/i.test(String(propertyId || ''))) throw new CountyIntelError(400, 'Choose a property.');
        const { rows: [p] } = await pool.query(`SELECT p.property_id, p.address_line1, p.parcel_raw, c.county_code FROM core.properties p JOIN ref.counties c USING (county_id) WHERE p.property_id = $1`, [propertyId]);
        if (!p) throw new CountyIntelError(404, 'Property not found.');
        return p;
    }

    /** The property file: facts from the roll, every signal and sale with its history, the owner's other parcels, recorded sales and follow-ups. */
    static async file(propertyId, reader) {
        const p = await this.mustExist(propertyId);
        const parcelKey = String(p.parcel_raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const cols = `parcel_id, address_line1, city, postal_code, owner_name, owner_mailing, owner_state, property_type, just_value::float8 AS just_value, homestead,
                    year_built, living_area, lot_sqft, last_sale_year, last_sale_price::float8 AS last_sale_price, roll_year, signals, reasons, score`;
        // Two indexed lookups instead of one OR (which scanned the whole roll): the linked parcel first, then the parcel number.
        const findParcel = async () => {
            const { rows: [linked] } = await pool.query(`SELECT ${cols} FROM intel.county_parcels WHERE property_id = $1 AND county_code = $2 LIMIT 1`, [propertyId, p.county_code]);
            if (linked || !parcelKey) return linked || null;
            const { rows: [byNumber] } = await pool.query(`SELECT ${cols} FROM intel.county_parcels WHERE county_code = $1 AND parcel_id IN ($2, $2 || 'R') ORDER BY parcel_id LIMIT 1`, [p.county_code, parcelKey]);
            return byNumber || null;
        };
        const withParcel = findParcel().then(async parcel => {
            const [portfolio, history] = await Promise.all([
                parcel?.owner_name ? pool.query(`SELECT parcel_id, address_line1, initcap(city) AS city, just_value::float8 AS just_value, property_id, signals FROM intel.county_parcels
                    WHERE county_code = $1 AND owner_name = $2 AND on_roll ORDER BY just_value DESC NULLS LAST LIMIT 26`, [p.county_code, parcel.owner_name]).then(r => r.rows) : [],
                parcel ? pool.query(`SELECT to_char(sale_date, 'YYYY-MM-DD') AS sale_date, price::float8 AS price, book, page FROM intel.county_sales WHERE county_code = $1 AND parcel_id = $2 ORDER BY sale_date DESC LIMIT 10`,
                    [p.county_code, parcel.parcel_id]).then(r => r.rows).catch(() => []) : []
            ]);
            return { parcel, portfolio, history };
        });
        const [{ parcel, portfolio, history }, events, sales, { rows: changes }, { rows: tasks }, states, { rows: [prop] }, sources] = await Promise.all([
            withParcel,
            readEvents({ propertyId }),
            readSales({ propertyId }),
            pool.query(`SELECT ch.change_id, ch.sale_id, ch.kind, to_char(ch.previous_date, 'YYYY-MM-DD') AS previous_date, to_char(ch.new_date, 'YYYY-MM-DD') AS new_date, ch.note, ch.actor, ch.created_at
                FROM intel.county_auction_changes ch JOIN intel.county_auctions a USING (sale_id) WHERE a.property_id = $1 ORDER BY ch.created_at`, [propertyId]),
            pool.query(`SELECT task_id, title, description, status, owner_id, to_char(due_date, 'YYYY-MM-DD') AS due, category, created_at FROM core.tasks
                WHERE linked_entity_type = 'PROPERTY' AND linked_entity_id = $1 ORDER BY created_at DESC LIMIT 20`, [propertyId]),
            propertyStates([propertyId]),
            pool.query(`SELECT p.property_id, p.address_line1 AS address, initcap(p.city) AS city, p.postal_code, p.parcel_raw AS parcel, p.property_type,
                p.assessed_value::float8 AS assessed_value, c.county_code, c.county_name FROM core.properties p JOIN ref.counties c USING (county_id) WHERE p.property_id = $1`, [propertyId]),
            sourceStatus(p.county_code)
        ]);
        // Opening the file reads this property's alerts: its signal events and sale changes are already loaded, so no full alert scan is needed.
        const keys = [...events.map(e => 'event:' + e.event_id), ...changes.map(c => 'sale:' + c.change_id)];
        if (keys.length) await this.markRead(reader, { keys });
        const st = states.get(propertyId);
        return {
            property: prop, parcel: parcel || null, events, sales: sales.map(s => ({ ...s, changes: changes.filter(c => c.sale_id === s.sale_id) })),
            tasks, portfolio: portfolio.filter(x => x.parcel_id !== parcel?.parcel_id), sales_history: history,
            watching: Boolean(st?.watchers?.includes(reader)), reviewedAt: st?.reviewed_at || null, reviewedBy: st?.reviewed_by || null, assignedTeam: st?.assigned_team || null,
            sources
        };
    }

    static async followUp(propertyId, reader, { task, due, team, notes }) {
        const p = await this.mustExist(propertyId);
        const title = String(task || '').trim().slice(0, 125);
        if (!title) throw new CountyIntelError(400, 'Add a task and due date.');
        if (!isDay(due)) throw new CountyIntelError(400, 'Add a task and due date.');
        const owner = String(team || '').trim().slice(0, 60) || reader;
        return withTransaction(async client => {
            const { rows: [t] } = await client.query(`INSERT INTO core.tasks (title, status, category, priority, is_completed, due_date, owner_id, description, linked_entity_type, linked_entity_id)
                VALUES ($1, 'PENDING', 'County Data', 'Medium', false, $2::date + time '12:00', $3, $4, 'PROPERTY', $5) RETURNING task_id, title, to_char(due_date, 'YYYY-MM-DD') AS due, owner_id, status`,
                [title, due, owner, String(notes || '').trim().slice(0, 2000) || `${p.address_line1 || p.parcel_raw} · County Data follow-up`, propertyId]);
            await client.query(`INSERT INTO ops.county_property_state (property_id, assigned_team, watchers) VALUES ($1, $2, ARRAY[$3::text])
                ON CONFLICT (property_id) DO UPDATE SET assigned_team = EXCLUDED.assigned_team, watchers = (SELECT array_agg(DISTINCT w) FROM unnest(ops.county_property_state.watchers || $3::text) w), updated_at = now()`,
                [propertyId, owner, reader]);
            await audit(client, { actor: reader, action: 'TASK_CREATED', entityType: 'TASK', entityId: t.task_id, diff: { title, assignee: owner, from: 'County Data' } });
            return t;
        });
    }

    /** Records a sale the team verified on the official auction calendar. One reminder task is made for it. */
    static async addSale(reader, { propertyId, type, date, caseNumber, url }) {
        const p = await this.mustExist(propertyId);
        const saleType = type === 'TAX_DEED' || type === 'Tax deed' ? 'TAX_DEED' : type === 'FORECLOSURE' || type === 'Foreclosure' ? 'FORECLOSURE' : null;
        if (!saleType) throw new CountyIntelError(400, 'Choose Foreclosure or Tax deed.');
        if (!isDay(date)) throw new CountyIntelError(400, 'Enter the sale date.');
        const link = url && /^https:\/\//.test(String(url)) ? String(url).slice(0, 400) : (saleType === 'TAX_DEED' && p.county_code === 'DUV' ? 'https://www.duval.realtaxdeed.com/' : p.county_code === 'DUV' ? 'https://www.duval.realforeclose.com/' : null);
        return withTransaction(async client => {
            const { rows: [open] } = await client.query(`SELECT sale_id FROM intel.county_auctions WHERE property_id = $1 AND sale_type = $2 AND status IN ('SCHEDULED', 'RESCHEDULED')`, [propertyId, saleType]);
            if (open) throw new CountyIntelError(409, 'This property already has an open sale of this type. Change its date instead.');
            const { rows: [t] } = await client.query(`INSERT INTO core.tasks (title, status, category, priority, is_completed, due_date, owner_id, description, linked_entity_type, linked_entity_id)
                VALUES ($1, 'PENDING', 'County Data', 'High', false, $2::date + time '12:00', $3, $4, 'PROPERTY', $5) RETURNING task_id`,
                [`${SALE_TYPES[saleType]} sale · ${p.address_line1 || p.parcel_raw}`, date, reader, 'Confirm the sale notice, parcel and start time with the clerk.', propertyId]);
            const { rows: [s] } = await client.query(`INSERT INTO intel.county_auctions (county_code, property_id, parcel_id, address, sale_type, case_number, sale_date, status, source_system, source_url, reminder_task_id, created_by)
                VALUES ($1, $2, $3, $4, $5, $6, $7, 'SCHEDULED', 'MANUAL', $8, $9, $10) RETURNING sale_id`,
                [p.county_code, propertyId, p.parcel_raw, p.address_line1, saleType, String(caseNumber || '').trim().slice(0, 60) || null, date, link, t.task_id, reader]);
            await client.query(`INSERT INTO intel.county_auction_changes (sale_id, kind, new_date, actor, note) VALUES ($1, 'SCHEDULED', $2, $3, 'Recorded from the official auction calendar')`, [s.sale_id, date, reader]);
            await audit(client, { actor: reader, action: 'COUNTY_SALE_RECORDED', entityType: 'PROPERTY', entityId: propertyId, diff: { saleType, date } });
            return { saleId: s.sale_id, reminderTaskId: t.task_id };
        });
    }

    /** A new date keeps both dates and moves the one reminder; a cancel closes the active sale and its reminder. */
    static async changeSale(saleId, reader, { action, date, note }) {
        if (!/^[0-9a-f-]{36}$/i.test(String(saleId || ''))) throw new CountyIntelError(400, 'Choose a sale.');
        return withTransaction(async client => {
            const { rows: [s] } = await client.query(`SELECT *, to_char(sale_date, 'YYYY-MM-DD') AS day FROM intel.county_auctions WHERE sale_id = $1 FOR UPDATE`, [saleId]);
            if (!s) throw new CountyIntelError(404, 'Sale not found.');
            if (!OPEN_SALE.includes(s.status)) throw new CountyIntelError(409, 'This sale is already closed.');
            const why = String(note || '').trim().slice(0, 300) || null;
            if (action === 'reschedule') {
                if (!isDay(date)) throw new CountyIntelError(400, 'Enter the new sale date.');
                if (date === s.day) throw new CountyIntelError(400, 'That is the current sale date.');
                await client.query(`UPDATE intel.county_auctions SET previous_sale_date = sale_date, sale_date = $2, status = 'RESCHEDULED', updated_at = now() WHERE sale_id = $1`, [saleId, date]);
                await client.query(`INSERT INTO intel.county_auction_changes (sale_id, kind, previous_date, new_date, note, actor) VALUES ($1, 'RESCHEDULED', $2, $3, $4, $5)`, [saleId, s.day, date, why, reader]);
                if (s.reminder_task_id) await client.query(`UPDATE core.tasks SET due_date = $2::date + time '12:00', description = $3 WHERE task_id = $1 AND status <> 'COMPLETED'`,
                    [s.reminder_task_id, date, `Sale moved from ${s.day} to ${date}. Confirm the revised date with the clerk.`]);
            } else if (action === 'cancel' || action === 'sold') {
                const kind = action === 'cancel' ? 'CANCELED' : 'SOLD';
                await client.query(`UPDATE intel.county_auctions SET status = $2, updated_at = now() WHERE sale_id = $1`, [saleId, kind]);
                await client.query(`INSERT INTO intel.county_auction_changes (sale_id, kind, previous_date, note, actor) VALUES ($1, $2, $3, $4, $5)`, [saleId, kind, s.day, why, reader]);
                if (s.reminder_task_id) await client.query(`UPDATE core.tasks SET status = 'CANCELLED', is_completed = false WHERE task_id = $1 AND status IN ('PENDING', 'IN_PROGRESS')`, [s.reminder_task_id]);
            } else throw new CountyIntelError(400, 'Choose a new date or cancel.');
            await audit(client, { actor: reader, action: 'COUNTY_SALE_' + action.toUpperCase(), entityType: 'PROPERTY', entityId: s.property_id || saleId, diff: { from: s.day, to: date || null } });
            return { ok: true };
        });
    }

    static sources(county) { return sourceStatus(code6(county)); }
}
