import { pool, withTransaction, audit } from '../store/pgClient.js';
import { ConnectorService } from './connectorService.js';
import { PARCEL_SIGNALS } from './countyParcelService.js';

/**
 * Tax delinquency from the county tax collector's public "Delinquent Accounts" report (county-taxes.net, Reports, Real Estate).
 * The site's terms forbid automated downloads, so a person exports the CSV and uploads it here. Large files arrive in parts; each part
 * is a complete CSV with the header row. Every row is stored as the report gave it. When the upload is finished, accounts it no longer
 * lists are marked cleared, matched parcels get the TAX signal in the lead finder, and properties already in HushHawk get a Tax
 * Delinquency event with the report row as evidence.
 */
export const TAX_SOURCE = 'TAX-COLLECTOR-CSV';
const REASON = 'Unpaid property taxes';

/** Splits CSV text into rows of cells. Handles quoted cells with commas, doubled quotes and line breaks. Pure. */
export function parseCsv(text) {
    const rows = []; let row = [], cell = '', quoted = false;
    const s = String(text || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (quoted) {
            if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
            else cell += c;
        } else if (c === '"') quoted = true;
        else if (c === ',') { row.push(cell); cell = ''; }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && s[i + 1] === '\n') i++;
            row.push(cell); cell = '';
            if (row.some(v => v.trim() !== '')) rows.push(row);
            row = [];
        } else cell += c;
    }
    row.push(cell);
    if (row.some(v => v.trim() !== '')) rows.push(row);
    return rows;
}

const key = h => String(h || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const money = v => { const t = String(v ?? '').replace(/[$,\s]/g, ''); if (!t) return null; const neg = /^\(.*\)$/.test(t); const n = Number(t.replace(/[()]/g, '')); return Number.isFinite(n) ? (neg ? -n : n) : null; };
const text = v => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t || null; };
const yes = v => { const t = String(v ?? '').trim().toLowerCase(); return t ? ['y', 'yes', 'true', '1', 't'].includes(t) : null; };
const pick = (o, ...names) => { for (const n of names) if (o[n] != null && String(o[n]).trim() !== '') return o[n]; return null; };
/** The account number with letters and digits only, the way parcels are matched. */
export const accountKey = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Turns one part of the report into account rows. Rows with nothing owed or no account number are skipped and counted.
 * Returns { rows, read, skipped } or throws when the header does not look like the report.
 */
export function readReport(csvText) {
    const cells = parseCsv(csvText);
    if (cells.length < 1) return { rows: [], read: 0, skipped: 0 };
    const head = cells[0].map(key);
    if (!head.includes('account_number') || !(head.includes('balance_amount') || head.includes('balance'))) {
        throw Object.assign(new Error('This file does not look like the tax collector\'s Delinquent Accounts report: it needs the account_number and balance_amount columns.'), { status: 400 });
    }
    const out = new Map(); let skipped = 0;
    for (const line of cells.slice(1)) {
        const o = Object.fromEntries(head.map((h, i) => [h, line[i] ?? '']));
        const account = text(o.account_number), balance = money(pick(o, 'balance_amount', 'balance'));
        if (!account || !accountKey(account) || !(balance > 0)) { skipped++; continue; }
        const taxYear = Number(String(pick(o, 'tax_year', 'roll_year') || '').replace(/\D/g, '').slice(0, 4)) || 0;
        const row = {
            account_key: accountKey(account), tax_year: taxYear, account_number: account, alternate_key: text(o.alternate_key), balance, total_tax: money(o.total_tax),
            balance_status: text(o.balance_status), owner_name: text(o.owner_name), owner_address: text(o.owner_address), situs_address: text(o.situs_address),
            certificate_number: text(o.certificate_number), cert_status: text(o.cert_status), deed_status: text(o.deed_status), bankrupt: yes(o.bankrupt), litigation: yes(o.litigation), raw: o
        };
        const k = row.account_key + '|' + row.tax_year, prev = out.get(k);
        if (prev) { prev.balance += balance; prev.raw = { ...prev.raw, also: [...(prev.raw.also || []), o] }; } // the same account and year twice: the amounts add up
        else out.set(k, row);
    }
    return { rows: [...out.values()], read: cells.length - 1, skipped };
}

const COLS = ['account_key', 'tax_year', 'account_number', 'alternate_key', 'balance', 'total_tax', 'balance_status', 'owner_name', 'owner_address', 'situs_address',
    'certificate_number', 'cert_status', 'deed_status', 'bankrupt', 'litigation', 'raw'];
const TYPES = { tax_year: 'int', balance: 'numeric', total_tax: 'numeric', bankrupt: 'boolean', litigation: 'boolean', raw: 'jsonb' };
const county = v => String(v || 'DUV').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
const usd = n => '$' + Math.round(Number(n) || 0).toLocaleString('en-US');

export class TaxDelinquentService {
    static async start({ countyCode, fileName, actor }) {
        const code = county(countyCode);
        const { rows: [c] } = await pool.query('SELECT 1 FROM ref.counties WHERE county_code = $1', [code]);
        if (!c) throw Object.assign(new Error(`County ${code} is not in the county registry.`), { status: 400 });
        const { rows: [busy] } = await pool.query(`SELECT 1 FROM intel.tax_imports WHERE county_code = $1 AND status = 'RUNNING' AND started_at > now() - interval '30 minutes'`, [code]);
        if (busy) throw Object.assign(new Error('Another tax list upload for this county is still running. Wait for it to finish.'), { status: 409 });
        await pool.query(`UPDATE intel.tax_imports SET status = 'FAILED', finished_at = now(), error = 'Not finished.' WHERE county_code = $1 AND status = 'RUNNING'`, [code]);
        const { rows: [row] } = await pool.query('INSERT INTO intel.tax_imports (county_code, file_name, by_actor) VALUES ($1, $2, $3) RETURNING import_id', [code, text(fileName)?.slice(0, 200) || null, actor]);
        return { importId: row.import_id, county: code };
    }

    static async running(importId) {
        const { rows: [imp] } = await pool.query('SELECT * FROM intel.tax_imports WHERE import_id = $1', [importId]);
        if (!imp) throw Object.assign(new Error('Upload not found.'), { status: 404 });
        if (imp.status !== 'RUNNING') throw Object.assign(new Error('This upload is already closed. Start a new one.'), { status: 409 });
        return imp;
    }

    /** Stores one part of the file. */
    static async addPart(importId, csvText) {
        const imp = await this.running(importId);
        let report;
        try { report = readReport(csvText); }
        catch (error) {
            await pool.query(`UPDATE intel.tax_imports SET status = 'FAILED', finished_at = now(), error = $2 WHERE import_id = $1`, [importId, error.message]);
            throw error;
        }
        for (let i = 0; i < report.rows.length; i += 2000) {
            const batch = report.rows.slice(i, i + 2000);
            await pool.query(
                `INSERT INTO intel.tax_delinquent (county_code, ${COLS.join(', ')}, import_id, seen_at, cleared_at)
                 SELECT $1, ${COLS.join(', ')}, $2, now(), NULL FROM jsonb_to_recordset($3::jsonb) AS x(${COLS.map(c => `${c} ${TYPES[c] || 'text'}`).join(', ')})
                 ON CONFLICT (county_code, account_key, tax_year) DO UPDATE SET ${COLS.slice(2).map(c => `${c} = EXCLUDED.${c}`).join(', ')}, import_id = EXCLUDED.import_id, seen_at = now(), cleared_at = NULL`,
                [imp.county_code, importId, JSON.stringify(batch)]);
        }
        const owed = report.rows.reduce((n, r) => n + r.balance, 0);
        const { rows: [now] } = await pool.query(
            `UPDATE intel.tax_imports SET rows_read = rows_read + $2, rows_kept = rows_kept + $3, rows_skipped = rows_skipped + $4, total_owed = coalesce(total_owed, 0) + $5
             WHERE import_id = $1 RETURNING rows_read, rows_kept, rows_skipped`, [importId, report.read, report.rows.length, report.skipped, owed]);
        return { importId, read: now.rows_read, kept: now.rows_kept, skipped: now.rows_skipped };
    }

    /** Closes the upload: clears accounts it no longer lists, tags parcels and records events on properties already in HushHawk. */
    static async finish(importId, { actor }) {
        const imp = await this.running(importId);
        try {
            if (!imp.rows_kept) throw Object.assign(new Error('No rows with a balance owed were found in this file.'), { status: 400 });
            const { rowCount: cleared } = await pool.query(
                'UPDATE intel.tax_delinquent SET cleared_at = now() WHERE county_code = $1 AND cleared_at IS NULL AND import_id IS DISTINCT FROM $2', [imp.county_code, importId]);
            const matched = await this.applySignals(imp.county_code);
            const events = await this.recordEvents(imp.county_code, actor).catch(error => ({ error: error.message }));
            const { rows: [done] } = await pool.query(
                `UPDATE intel.tax_imports SET status = 'DONE', finished_at = now(), matched = $2, cleared = $3 WHERE import_id = $1 RETURNING *`, [importId, matched, cleared]);
            await withTransaction(client => audit(client, { actor, action: 'TAX_LIST_IMPORTED', entityType: 'COUNTY_DATA', entityId: importId,
                diff: { county: imp.county_code, rows: done.rows_kept, matched, cleared, events } }));
            return { ...this.shape(done), events };
        } catch (error) {
            await pool.query(`UPDATE intel.tax_imports SET status = 'FAILED', finished_at = now(), error = $2 WHERE import_id = $1`, [importId, error.message]).catch(() => {});
            throw error;
        }
    }

    /**
     * Puts the TAX signal on every parcel with an open delinquent account and takes it off the rest, then rescores those parcels with the
     * same weights the lead finder uses. Returns how many parcels carry the signal. Also run after a full parcel pull, which rewrites signals.
     */
    static async applySignals(countyCode) {
        const code = county(countyCode);
        const weights = JSON.stringify(PARCEL_SIGNALS.map(s => ({ code: s.code, weight: s.weight })));
        return withTransaction(async client => {
            const { rows: off } = await client.query(
                `UPDATE intel.county_parcels SET signals = array_remove(signals, 'TAX'), reasons = ARRAY(SELECT r FROM unnest(reasons) r WHERE r NOT LIKE '${REASON}%')
                 WHERE county_code = $1 AND 'TAX' = ANY(signals) RETURNING parcel_id`, [code]);
            // Parcel ids on the state roll are the account number, sometimes with an R after it (Duval: 1009910000R).
            const { rows: on } = await client.query(
                `WITH t AS (SELECT account_key, sum(balance) AS owed, min(nullif(tax_year, 0)) AS y1, max(nullif(tax_year, 0)) AS y2,
                                   bool_or(cert_status IS NOT NULL OR certificate_number IS NOT NULL) AS cert, bool_or(deed_status IS NOT NULL) AS deed
                            FROM intel.tax_delinquent WHERE county_code = $1 AND cleared_at IS NULL GROUP BY account_key),
                      k AS (SELECT account_key AS pid, * FROM t UNION ALL SELECT account_key || 'R', * FROM t)
                 UPDATE intel.county_parcels p SET signals = array_append(p.signals, 'TAX'),
                   reasons = array_append(p.reasons, '${REASON}: ' || '$' || to_char(round(k.owed), 'FM999,999,999') || ' owed'
                     || CASE WHEN k.y1 IS NULL THEN '' WHEN k.y1 = k.y2 THEN ' for ' || k.y1 ELSE ' for ' || k.y1 || '–' || k.y2 END
                     || CASE WHEN k.deed THEN ', tax deed in progress' WHEN k.cert THEN ', tax certificate sold' ELSE '' END || '.')
                 FROM k WHERE p.county_code = $1 AND p.parcel_id = k.pid AND NOT ('TAX' = ANY(p.signals)) RETURNING p.parcel_id`, [code]);
            const touched = [...new Set([...off, ...on].map(r => r.parcel_id))];
            if (touched.length) {
                await client.query(
                    `UPDATE intel.county_parcels p SET score = CASE WHEN p.excluded IS NOT NULL THEN 0 ELSE greatest(0, least(100,
                       (SELECT coalesce(sum(w.weight), 0) FROM unnest(p.signals) s JOIN jsonb_to_recordset($3::jsonb) AS w(code text, weight int) ON w.code = s))) END
                     WHERE p.county_code = $1 AND p.parcel_id = ANY($2::text[])`, [code, touched, weights]);
            }
            await client.query('DELETE FROM ops.kv_store WHERE key = $1', ['county-parcel-groups:' + code]); // the lead finder counts again
            return on.length;
        });
    }

    /** Properties already in HushHawk with an open account get a Tax Delinquency event, with the report row stored as evidence. */
    static async recordEvents(countyCode, actor) {
        const code = county(countyCode);
        const { rows } = await pool.query(
            `SELECT p.parcel_raw, t.account_key, min(t.account_number) AS account_number, sum(t.balance) AS owed, max(nullif(t.tax_year, 0)) AS tax_year, jsonb_agg(t.raw) AS rows
             FROM core.properties p JOIN ref.counties c USING (county_id)
             JOIN intel.tax_delinquent t ON t.county_code = c.county_code AND t.cleared_at IS NULL
               AND t.account_key = regexp_replace(regexp_replace(upper(p.parcel_raw), '[^A-Z0-9]', '', 'g'), 'R$', '')
             WHERE c.county_code = $1 GROUP BY p.parcel_raw, t.account_key LIMIT 5000`, [code]);
        if (!rows.length) return { created: 0, updated: 0, unchanged: 0, rejected: 0 };
        const records = rows.map(r => ({ parcel: r.parcel_raw, externalId: `TAX-${r.account_key}`, caseReference: r.account_number, pillarCode: 'TAX',
            amount: Number(r.owed), filingDate: r.tax_year ? `${r.tax_year}-01-01` : null, payload: { source: 'Tax collector Delinquent Accounts report', rows: r.rows } }));
        const { created, updated, unchanged, rejected } = await ConnectorService.ingest({ records, countyCode: code, sourceSystem: TAX_SOURCE, importType: 'EVENT', actor });
        return { created, updated, unchanged, rejected };
    }

    static shape(r) {
        return r && { importId: r.import_id, county: r.county_code, fileName: r.file_name, status: r.status, startedAt: r.started_at, finishedAt: r.finished_at,
            rows: r.rows_kept, read: r.rows_read, skipped: r.rows_skipped, matched: r.matched, cleared: r.cleared, totalOwed: r.total_owed == null ? null : Number(r.total_owed), error: r.error, by: r.by_actor };
    }

    /** The latest upload of a county and how many accounts are open now. */
    static async status(countyCode) {
        const code = county(countyCode);
        const [{ rows: [last] }, { rows: [open] }] = await Promise.all([
            pool.query('SELECT * FROM intel.tax_imports WHERE county_code = $1 ORDER BY started_at DESC LIMIT 1', [code]),
            pool.query(`SELECT count(DISTINCT account_key)::int AS accounts, coalesce(sum(balance), 0) AS owed FROM intel.tax_delinquent WHERE county_code = $1 AND cleared_at IS NULL`, [code])]);
        return { county: code, last: this.shape(last) || null, openAccounts: open.accounts, openOwed: Number(open.owed), owedText: usd(open.owed) };
    }
}
