import { createInflateRaw } from 'node:zlib';
import { Readable } from 'node:stream';
import { pool } from '../store/pgClient.js';

/**
 * The county property appraiser's own monthly files. The state roll that comps used before is published once a year, so it stops in
 * spring; Duval publishes every recorded sale and every building's bedrooms and bathrooms each month.
 *   SALES  fixed-width text, one row type per record kind; 00003 is a sale.
 *   HOMES  pipe-delimited text; 00007 is a building's bedroom / bathroom count.
 * Each file is about 95 MB zipped and up to 1 GB unzipped, so it is read as a stream and never held in memory.
 */
const PAGE = 'https://www.jacksonville.gov/departments/property-appraiser/data-offerings';
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; HushHawk CRM)' };
const FILES = {
    SALES: /href="([^"]*REAL-ESTATE-SALES-FIXED-FORMAT[^"]*?-(\d{2})-(\d{2})-(20\d{2})[^"]*\.zip[^"]*)"/gi,
    HOMES: /href="([^"]*REAL-ESTATE-PIPE-DELIMITED-TEXT-UNCERTIFIED-AS-OF-(\d{2})-(\d{2})-(20\d{2})[^"]*\.zip[^"]*)"/gi
};
export const FILE_COUNTIES = ['DUV'];
const KEEP_MONTHS = 30;
const BATCH = 2000;

/** The newest file of a kind on the county page: { url, date } or null. */
export function newestFile(html, kind) {
    const found = [...String(html).matchAll(FILES[kind])].map(m => ({ url: new URL(m[1].replace(/&amp;/g, '&'), PAGE).href, date: `${m[4]}-${m[2]}-${m[3]}` }));
    return found.sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}

const usDate = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim()); return m ? `${m[3]}-${m[1]}-${m[2]}` : null; };

/** One fixed-width sale row, or null when it is not a qualified sale ('01') of an improved property. */
export function parseSale(line) {
    if (!line.startsWith('00003') || line.slice(88, 90) !== '01' || line[90] !== 'I') return null;
    const saleDate = usDate(line.slice(95, 105)), price = Number(line.slice(130, 157).trim());
    if (!saleDate || !(price >= 10000)) return null;
    return { parcel_id: line.slice(5, 17).trim(), book: line.slice(72, 80).trim(), page: line.slice(80, 88).trim(), sale_date: saleDate, price };
}

/** One pipe-delimited bedroom or bathroom row: { parcel, building, field, value } or null. */
export function parseHome(line) {
    if (!line.startsWith('00007|')) return null;
    const c = line.split('|'), field = c[3] === 'BR' ? 'bedrooms' : c[3] === 'BT' ? 'bathrooms' : null, value = Number(c[5]);
    return field && Number.isFinite(value) ? { parcel: c[1].trim(), building: c[2], field, value } : null;
}

/** Lines of the single text file inside a zip, read as it downloads. */
export async function* zipLines(source) {
    const input = Readable.from(source)[Symbol.asyncIterator]();
    let head = Buffer.alloc(0), start = null;
    while (start === null) {
        const { value, done } = await input.next();
        if (done) throw new Error('The county file ended before its header.');
        head = Buffer.concat([head, Buffer.from(value)]);
        if (head.length >= 30) {
            if (head.readUInt32LE(0) !== 0x04034b50) throw new Error('The county file is not a zip.');
            if (head.readUInt16LE(8) !== 8) throw new Error('The county zip uses an unsupported compression.');
            const at = 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
            if (head.length >= at) start = at;
        }
    }
    const raw = Readable.from((async function* () {
        yield head.subarray(start);
        for (;;) { const { value, done } = await input.next(); if (done) return; yield Buffer.from(value); }
    })());
    const inflate = createInflateRaw();
    raw.on('error', e => inflate.destroy(e));
    raw.pipe(inflate);
    let rest = '';
    for await (const chunk of inflate) {
        const lines = (rest + chunk.toString('latin1')).split('\n');
        rest = lines.pop();
        for (const line of lines) yield line.endsWith('\r') ? line.slice(0, -1) : line;
    }
    if (rest) yield rest.replace(/\r$/, '');
}

const running = new Set();

export class CountyFilesService {
    static async page() {
        const res = await fetch(PAGE, { headers: HEADERS, signal: AbortSignal.timeout(30000) });
        if (!res.ok) throw new Error(`The county data page answered HTTP ${res.status}.`);
        return res.text();
    }

    static async lastLoad(countyCode, kind) {
        const { rows: [r] } = await pool.query(`SELECT to_char(file_date, 'YYYY-MM-DD') AS "fileDate", to_char(newest_sale, 'YYYY-MM-DD') AS "newestSale", finished_at AS "loadedAt", rows_kept AS rows
            FROM intel.county_file_loads WHERE county_code = $1 AND kind = $2 AND status = 'DONE' ORDER BY file_date DESC, finished_at DESC LIMIT 1`, [countyCode, kind]);
        return r || null;
    }

    /** Loads whatever the county has published since the last load. Safe to call often. */
    static async refresh(countyCode = 'DUV') {
        const html = await this.page(), out = {};
        for (const kind of ['SALES', 'HOMES']) {
            const file = newestFile(html, kind);
            if (!file) throw new Error(`The county page no longer lists a ${kind === 'SALES' ? 'sales' : 'building'} file.`);
            const last = await this.lastLoad(countyCode, kind);
            if (last && last.fileDate >= file.date) { out[kind] = 'current'; continue; }
            out[kind] = await this.load(countyCode, kind, file);
        }
        return out;
    }

    static async load(countyCode, kind, file, source = null) {
        const key = countyCode + kind;
        if (running.has(key)) return { status: 'already running' };
        running.add(key);
        const { rows: [{ load_id: loadId }] } = await pool.query('INSERT INTO intel.county_file_loads (county_code, kind, file_url, file_date) VALUES ($1, $2, $3, $4) RETURNING load_id', [countyCode, kind, file.url, file.date]);
        try {
            let body = source;
            if (!body) {
                const res = await fetch(file.url, { headers: HEADERS, signal: AbortSignal.timeout(20 * 60_000) });
                if (!res.ok || !res.body) throw new Error(`The county file answered HTTP ${res.status}.`);
                body = res.body;
            }
            const done = kind === 'SALES' ? await this.loadSales(countyCode, loadId, body) : await this.loadHomes(countyCode, body);
            if (!done.rows) throw new Error('No usable rows were found, so the file layout may have changed. The earlier data was kept.');
            await pool.query(`UPDATE intel.county_file_loads SET status = 'DONE', finished_at = now(), rows_kept = $2, newest_sale = $3 WHERE load_id = $1`, [loadId, done.rows, done.newest || null]);
            return done;
        } catch (error) {
            await pool.query(`UPDATE intel.county_file_loads SET status = 'FAILED', finished_at = now(), error = $2 WHERE load_id = $1`, [loadId, String(error.message).slice(0, 500)]);
            throw error;
        } finally { running.delete(key); }
    }

    static async loadSales(countyCode, loadId, body) {
        const cutoff = new Date(); cutoff.setUTCMonth(cutoff.getUTCMonth() - KEEP_MONTHS);
        const since = cutoff.toISOString().slice(0, 10), today = new Date().toISOString().slice(0, 10);
        let batch = new Map(), rows = 0, newest = null;
        const flush = async () => {
            if (!batch.size) return;
            await pool.query(`INSERT INTO intel.county_sales (county_code, load_id, parcel_id, book, page, sale_date, price)
                SELECT $1, $2, parcel_id, book, page, sale_date, price FROM jsonb_to_recordset($3::jsonb) AS x(parcel_id text, book text, page text, sale_date date, price numeric)
                ON CONFLICT (county_code, parcel_id, book, page, sale_date) DO UPDATE SET price = EXCLUDED.price, load_id = EXCLUDED.load_id`, [countyCode, loadId, JSON.stringify([...batch.values()])]);
            rows += batch.size; batch = new Map();
        };
        for await (const line of zipLines(body)) {
            const s = parseSale(line);
            if (!s || s.sale_date < since || s.sale_date > today) continue;
            if (!newest || s.sale_date > newest) newest = s.sale_date;
            batch.set([s.parcel_id, s.book, s.page, s.sale_date].join('|'), s);
            if (batch.size >= BATCH) await flush();
        }
        await flush();
        // Sales the new file no longer lists (corrected or withdrawn by the county) go, once the new file is fully in.
        if (rows) await pool.query('DELETE FROM intel.county_sales WHERE county_code = $1 AND load_id <> $2', [countyCode, loadId]);
        return { rows, newest };
    }

    static async loadHomes(countyCode, body) {
        let rows = 0, batch = [], cur = null;
        const flush = async () => {
            if (!batch.length) return;
            await pool.query(`UPDATE intel.county_parcels p SET bedrooms = x.bedrooms, bathrooms = x.bathrooms
                FROM jsonb_to_recordset($2::jsonb) AS x(parcel text, bedrooms numeric, bathrooms numeric)
                WHERE p.county_code = $1 AND p.parcel_id = x.parcel AND (p.bedrooms IS DISTINCT FROM x.bedrooms OR p.bathrooms IS DISTINCT FROM x.bathrooms)`, [countyCode, JSON.stringify(batch)]);
            rows += batch.length; batch = [];
        };
        for await (const line of zipLines(body)) {
            const h = parseHome(line);
            if (!h) continue;
            if (!cur || cur.parcel !== h.parcel) { if (cur) { batch.push(cur); if (batch.length >= BATCH) await flush(); } cur = { parcel: h.parcel, bedrooms: null, bathrooms: null }; }
            cur[h.field] = (cur[h.field] || 0) + h.value; // several buildings on one parcel add up
        }
        if (cur) batch.push(cur);
        await flush();
        return { rows };
    }

    /** Puts the county's bedrooms and bathrooms on registered properties that have none. A number a person typed is never replaced. */
    static async fillProperties(propertyId = null) {
        const { rowCount } = await pool.query(`WITH found AS (
                SELECT p.property_id, x.bedrooms, x.bathrooms FROM core.properties p JOIN ref.counties c USING (county_id)
                JOIN LATERAL (SELECT cp.bedrooms, cp.bathrooms FROM intel.county_parcels cp WHERE cp.county_code = c.county_code
                    AND cp.parcel_id IN (p.parcel_raw, regexp_replace(upper(p.parcel_raw), '[^A-Z0-9]', '', 'g'), regexp_replace(upper(p.parcel_raw), '[^A-Z0-9]', '', 'g') || 'R')
                    AND (cp.bedrooms > 0 OR cp.bathrooms > 0) LIMIT 1) x ON TRUE
                WHERE ($1::uuid IS NULL OR p.property_id = $1) AND (NOT coalesce(p.metadata, '{}'::jsonb) ? 'bedrooms' OR NOT coalesce(p.metadata, '{}'::jsonb) ? 'bathrooms'))
            UPDATE core.properties p SET metadata = jsonb_strip_nulls(jsonb_build_object('bedrooms', found.bedrooms, 'bathrooms', found.bathrooms)) || coalesce(p.metadata, '{}'::jsonb), updated_at = now()
            FROM found WHERE found.property_id = p.property_id
              AND ((found.bedrooms > 0 AND NOT coalesce(p.metadata, '{}'::jsonb) ? 'bedrooms') OR (found.bathrooms > 0 AND NOT coalesce(p.metadata, '{}'::jsonb) ? 'bathrooms'))`, [propertyId]);
        return rowCount;
    }

    /** Qualified sales of the given parcels, newest first. */
    static async salesOf(countyCode, parcelIds) {
        if (!parcelIds.length) return [];
        const { rows } = await pool.query(`SELECT parcel_id, to_char(sale_date, 'YYYY-MM-DD') AS sale_date, price::float8 AS price FROM intel.county_sales
            WHERE county_code = $1 AND parcel_id = ANY($2) ORDER BY sale_date DESC`, [countyCode, parcelIds]);
        return rows;
    }

    /** Bedrooms and bathrooms on the county record, keyed by parcel. */
    static async homes(countyCode, parcelIds) {
        const { rows } = await pool.query(`SELECT parcel_id, bedrooms::float8 AS bedrooms, bathrooms::float8 AS bathrooms, living_area FROM intel.county_parcels WHERE county_code = $1 AND parcel_id = ANY($2)`, [countyCode, parcelIds]);
        return new Map(rows.map(r => [r.parcel_id, r]));
    }
}
