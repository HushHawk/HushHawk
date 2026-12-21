import { pool } from '../store/pgClient.js';

/**
 * Rent for one property.
 *   1. RentCast (RENTCAST_API_KEY): real nearby rental listings and an estimate. Each lookup is one paid request, so an answer is kept 30 days.
 *   2. Without a key, or when RentCast has nothing: the typical asking rent for the ZIP from Zillow's public rent index (updated monthly).
 *      It is a ZIP average, not a comp, and is always labelled that way.
 */
const ZORI = 'https://files.zillowstatic.com/research/public_csvs/zori/Zip_zori_uc_sfrcondomfr_sm_month.csv';
const RENTCAST = 'https://api.rentcast.io/v1/avm/rent/long-term';
const DAY = 86400000;

const kvGet = async (key, maxAgeMs) => {
    const { rows: [r] } = await pool.query('SELECT value, updated_at FROM ops.kv_store WHERE key = $1', [key]);
    return r && Date.now() - new Date(r.updated_at).getTime() < maxAgeMs ? r.value : null;
};
const kvSet = (key, value) => pool.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [key, JSON.stringify(value)]);

/** Splits one CSV line; the index has quoted names with commas in them. */
export const csvCells = line => (`${line},`.match(/("([^"]|"")*"|[^,]*),/g) || []).map(c => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));

/** { month, zips } for Florida from the index's lines. */
export function readRentIndex(lines) {
    let header = null; const zips = {};
    for (const line of lines) {
        const c = csvCells(line);
        if (!header) { header = c; continue; }
        const i = header.length - 1;
        if (c[header.indexOf('State')] !== 'FL') continue;
        const v = Number(c[i]) || Number(c[i - 1]);
        if (v > 0) zips[c[header.indexOf('RegionName')]] = Math.round(v);
    }
    return { month: header ? header[header.length - 1].slice(0, 7) : null, zips };
}

export class RentService {
    static hasRentCast() { return Boolean(process.env.RENTCAST_API_KEY); }

    static async zipIndex() {
        const kept = await kvGet('rent:zip-index', 15 * DAY);
        if (kept) return kept;
        const res = await fetch(ZORI, { signal: AbortSignal.timeout(60000) });
        if (!res.ok) throw new Error(`The rent index answered HTTP ${res.status}.`);
        const index = readRentIndex((await res.text()).split(/\r?\n/).filter((l, i) => i === 0 || l.includes(',FL,')));
        if (!index.month || !Object.keys(index.zips).length) throw new Error('The rent index could not be read.');
        await kvSet('rent:zip-index', index);
        return index;
    }

    static async rentCast({ address, city, state, zip, type, beds, baths, sqft }) {
        const q = new URLSearchParams({ address: [address, city, state || 'FL', zip].filter(Boolean).join(', '), compCount: '15' });
        if (type) q.set('propertyType', type);
        if (beds) q.set('bedrooms', String(beds)); if (baths) q.set('bathrooms', String(baths)); if (sqft) q.set('squareFootage', String(sqft));
        const res = await fetch(`${RENTCAST}?${q}`, { headers: { 'X-Api-Key': process.env.RENTCAST_API_KEY, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
        if (res.status === 401 || res.status === 403) throw new Error('RentCast did not accept the key.');
        if (res.status === 429) throw new Error('The RentCast monthly limit is used up.');
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`RentCast answered HTTP ${res.status}.`);
        const j = await res.json();
        return {
            source: 'rentcast', sourceName: 'RentCast rental listings', rent: Math.round(j.rent) || null, low: Math.round(j.rentRangeLow) || null, high: Math.round(j.rentRangeHigh) || null,
            comps: (j.comparables || []).map(c => ({ address: c.formattedAddress || c.addressLine1 || '', rent: Math.round(c.price) || null, beds: c.bedrooms ?? null, baths: c.bathrooms ?? null, sqft: c.squareFootage ?? null,
                distance: Number.isFinite(c.distance) ? Math.round(c.distance * 100) / 100 : null, listed: c.lastSeenDate || c.listedDate || null })).filter(c => c.rent)
        };
    }

    static async forProperty(p, { refresh = false } = {}) {
        const key = `rent:${p.id}:${p.beds || ''}:${p.baths || ''}:${p.sqft || ''}`;
        let problem = '';
        if (this.hasRentCast()) {
            const kept = refresh ? null : await kvGet(key, 30 * DAY);
            if (kept) return { ...kept, cached: true };
            try {
                const found = await this.rentCast(p);
                if (found && (found.rent || found.comps.length)) { const out = { ...found, updatedAt: new Date().toISOString() }; await kvSet(key, out); return out; }
                problem = 'RentCast has no rentals near this address.';
            } catch (error) { problem = error.message; }
        }
        const zip = String(p.zip || '').slice(0, 5);
        const index = await this.zipIndex();
        const rent = index.zips[zip] || null;
        return { source: 'zip', sourceName: 'Zillow Observed Rent Index', zip, month: index.month, rent, comps: [], updatedAt: index.month, needsKey: !this.hasRentCast(), problem,
            note: rent ? `Typical asking rent for ZIP ${zip}. It is an average for all homes there, not nearby rentals.` : `No rent figure is published for ZIP ${zip || '(missing)'}.` };
    }
}
