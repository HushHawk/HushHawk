/**
 * Comparable sales for a saved property. The state's map service can take 20 to 40 seconds the first time an area is asked for, so an answer is
 * saved, a saved answer is shown at once even when a newer sales file is in, and the scheduler prepares answers before anybody opens the page.
 */
import { pool } from '../store/pgClient.js';
import { CountyFilesService, FILE_COUNTIES } from './countyFilesService.js';
import { ParcelLookupService } from './parcelLookupService.js';

const KEY = 'comps2:', FRESH_DAYS = 7, working = new Map();

/** One lookup per property at a time; a second request waits for the first. */
function compute(p, file) {
    if (!working.has(p.property_id)) working.set(p.property_id, look(p, file).finally(() => working.delete(p.property_id)));
    return working.get(p.property_id);
}

async function look(p, file) {
    let sqft = Number(p.metadata?.living_area_sqft) || 0, useCode = p.metadata?.land_use_code || null, yearBuilt = p.metadata?.year_built || null;
    if (!sqft || !useCode) {
        const roll = await ParcelLookupService.fetchRollRecord(p.county_code, p.parcel_raw);
        if (roll) { sqft = sqft || roll.TOT_LVG_AR || 0; useCode = roll.DOR_UC || null; yearBuilt = roll.ACT_YR_BLT || null; }
    }
    const subject = { address: [p.address_line1, p.city, p.postal_code].filter(Boolean).join(', '), parcelId: p.parcel_raw, sqft, useCode, yearBuilt, assessedValue: Number(p.assessed_value) || null };
    const where = await ParcelLookupService.geocode([p.address_line1, p.city, 'FL', p.postal_code].filter(Boolean).join(', '));
    if (!where) return { subject, comps: [], estimate: null, reason: 'The address could not be located on the map.', source: 'County property appraiser roll' };
    const result = await ParcelLookupService.fetchComps({ lat: where.lat, lon: where.lon, countyCode: p.county_code, useCode, sqft, parcelId: p.parcel_raw,
        countySales: file ? ids => CountyFilesService.salesOf(p.county_code, ids) : null });
    if (result.comps.length) {
        const homes = await CountyFilesService.homes(p.county_code, result.comps.map(c => c.parcelId));
        for (const c of result.comps) { const h = homes.get(c.parcelId); c.beds = h?.bedrooms || null; c.baths = h?.bathrooms || null; }
    }
    const out = { subject, ...result, generatedAt: new Date().toISOString(), salesUpdated: file?.fileDate || null, salesThrough: file?.newestSale || result.comps[0]?.soldDate || null,
        source: file ? 'Qualified sales from the Duval County Property Appraiser monthly sales file and the state roll' : 'Qualified sales on the county property appraiser roll (Florida Department of Revenue statewide layer)' };
    await pool.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [KEY + p.property_id, JSON.stringify(out)]);
    return out;
}

const SELECT = `SELECT p.property_id, p.parcel_raw, p.address_line1, p.city, p.postal_code, p.assessed_value, p.metadata, c.county_code FROM core.properties p JOIN ref.counties c USING (county_id)`;
const fileFor = code => (FILE_COUNTIES.includes(code) ? CountyFilesService.lastLoad(code, 'SALES') : null);

export class CompsService {
    /** Null when there is no such property. `updating` means a newer answer is being prepared behind the one returned. */
    static async forProperty(propertyId, { refresh = false } = {}) {
        const { rows: [p] } = await pool.query(`${SELECT} WHERE p.property_id = $1`, [propertyId]);
        if (!p) return null;
        const file = await fileFor(p.county_code);
        if (!refresh) {
            const { rows: [hit] } = await pool.query(`SELECT value, updated_at > now() - interval '${FRESH_DAYS} days' AND ($2::timestamptz IS NULL OR updated_at > $2) AS fresh FROM ops.kv_store WHERE key = $1`, [KEY + propertyId, file?.loadedAt || null]);
            if (hit && !hit.fresh) compute(p, file).catch(e => console.error('[Comps]', e.message));
            if (hit) return { ...hit.value, cached: true, updating: !hit.fresh };
        }
        return compute(p, file);
    }

    /** Prepares missing or outdated answers, one at a time, for the properties with a lead or deal first. Stops after `limit`, or after three failures in a row. */
    static async prepare(limit = 40) {
        const { rows } = await pool.query(`${SELECT} LEFT JOIN ops.kv_store k ON k.key = '${KEY}' || p.property_id
            WHERE c.county_code = ANY($1) AND coalesce(p.address_line1, '') <> '' AND (k.key IS NULL OR k.updated_at < now() - interval '${FRESH_DAYS - 1} days'
                OR k.updated_at < (SELECT max(finished_at) FROM intel.county_file_loads f WHERE f.county_code = c.county_code AND f.kind = 'SALES' AND f.status = 'DONE'))
            ORDER BY (EXISTS (SELECT 1 FROM crm.deal_funnel d WHERE d.property_id = p.property_id)) DESC, (EXISTS (SELECT 1 FROM core.leads l WHERE l.property_id = p.property_id)) DESC, p.updated_at DESC NULLS LAST LIMIT $2`, [FILE_COUNTIES, limit]);
        let done = 0, failed = 0;
        for (const p of rows) {
            try { await compute(p, await fileFor(p.county_code)); done++; failed = 0; } catch (e) { console.error('[Comps]', p.property_id, e.message); if (++failed === 3) break; }
        }
        return done;
    }
}
