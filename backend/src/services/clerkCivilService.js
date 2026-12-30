/**
 * Duval Clerk civil case file (CivilNewCase<start>-<end>.xml, the Clerk's bulk sample of Dec 2026) -> the Foreclosure desk.
 *
 * The browser reads the Clerk's XML (too big to upload whole) and sends only the foreclosure cases. Here each case becomes events in
 * the field guide's Event_Import shape and goes through ForeclosureService.importEvents, so the same batch rules apply: all or nothing,
 * a replayed file adds nothing, a batch ID is used once. What the file can and cannot prove:
 *  - FileDate is the complaint filing (FORE-01).
 *  - A dismissal disposition is an exit to review (FORE-17).
 *  - "Disposed by judge / default / trial" is kept as a note with no stage code: the file does not show a final judgment or a sale date,
 *    so the docket must be checked before the case moves to Judgment.
 *  - The parcel joins only for a homestead case whose defendant address matches exactly one parcel on the county roll. Any other match
 *    is written as a suggestion for review, because a defendant's address can be a mailing address, not the property.
 */
import { pool } from '../store/pgClient.js';
import { ForeclosureService, EVENT_HEADERS } from './foreclosureService.js';

export const SOURCE = 'Duval Clerk civil file';
const fail = (status, message) => Object.assign(new Error(message), { status });
const t = (v, n = 300) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s ? s.slice(0, n) : ''; };
export const isForeclosure = type => /foreclos/i.test(String(type || ''));
const PARTY_ROLES = /^(PLAINTIFF|DEFENDANT|COUNTER|3RD PARTY|THIRD PARTY|INTERVENOR)/i;

/** The date part of a Clerk timestamp in Jacksonville time (2025-11-15T20:18:52-05:00 -> 2025-11-15). Empty when unknown. Pure. */
export function etDate(v) {
    const s = String(v || '').trim();
    if (!s) return '';
    const d = new Date(s);
    if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1900) return '';
    return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

const SUFFIX = { STREET: 'ST', AVENUE: 'AVE', DRIVE: 'DR', ROAD: 'RD', BOULEVARD: 'BLVD', COURT: 'CT', LANE: 'LN', PLACE: 'PL', CIRCLE: 'CIR', TERRACE: 'TER', PARKWAY: 'PKWY', TRAIL: 'TRL', HIGHWAY: 'HWY', WAY: 'WAY' };
const DIRS = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W' };
/** A street line in the county roll's style: upper case, short suffixes, no unit. Empty for a PO box. Pure. */
export function street(line) {
    let s = String(line || '').toUpperCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s || /^(P\s?O\s?BOX|POST OFFICE BOX|BOX)\b/.test(s) || !/^\d/.test(s)) return '';
    s = s.replace(/\s+(APT|UNIT|STE|SUITE|LOT|BLDG|#)\s*.*$/, '').replace(/\s+#\S*$/, '');
    return s.split(' ').map(w => SUFFIX[w] || DIRS[w] || w).join(' ');
}

const csvCell = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

/** Event_Import rows for one Clerk case. parcel is { re, address, sure } or null. observedAt is the batch cutoff. Pure. */
export function eventsFor(c, parcel, observedAt) {
    const caseId = t(c.caseNumber, 60).toUpperCase();
    const plaintiff = (c.parties || []).find(p => /^PLAINTIFF/i.test(p.role));
    const base = { case_id: caseId, case_alias: c.caseId ? 'Clerk ' + t(c.caseId, 20) : '', court_status: c.disposition ? 'Disposed' : 'Open', parcel_RE: parcel && parcel.sure ? parcel.re : '',
        source: SOURCE, version: '', observed_at: observedAt || '' };
    const hint = parcel && !parcel.sure ? `Possible parcel ${parcel.re} at ${parcel.address} (a defendant's address; confirm it is the property before linking).` : '';
    const rows = [{ ...base, event_id: `CNC-${c.caseId}-filed`, signal_id: 'FORE-01', effective_date: etDate(c.fileDate),
        raw_description: [t(c.caseType, 200), plaintiff ? 'Plaintiff: ' + plaintiff.name : '', t(c.department, 60) ? `${t(c.department, 60)} ${t(c.division, 30)}`.trim() : ''].filter(Boolean).join(' · '),
        review_reason: [parcel && parcel.sure ? `Parcel found by the defendant's address (${parcel.address}) on a homestead case.` : '', hint].filter(Boolean).join(' ') }];
    if (c.disposition) {
        const dismissed = /dismiss/i.test(c.disposition);
        rows.push({ ...base, event_id: `CNC-${c.caseId}-disposition`, signal_id: dismissed ? 'FORE-17' : '', effective_date: etDate(c.dispositionDate),
            raw_description: 'Clerk disposition: ' + t(c.disposition, 300),
            review_reason: dismissed ? 'Confirm on the docket what the dismissal covers before closing the lead.'
                : 'The Clerk file says the case was disposed but does not show the judgment or a sale date. Check the docket before moving it to Judgment.' });
    }
    if (c.nextEventDate) rows.push({ ...base, event_id: `CNC-${c.caseId}-next-${etDate(c.nextEventDate)}`, signal_id: '', effective_date: etDate(c.nextEventDate),
        raw_description: 'Next court event (type not given in the Clerk file)', review_reason: 'Check the docket for what is set on this date.' });
    return rows;
}

export function toCsv(rows) {
    return [EVENT_HEADERS.join(','), ...rows.map(r => EVENT_HEADERS.map(h => csvCell(r[h])).join(','))].join('\n');
}

/** One parcel for a set of defendant addresses: exactly one roll parcel at the street and ZIP, else null. */
async function findParcel(parties) {
    const keys = [];
    for (const p of parties) {
        if (!/^DEFENDANT/i.test(p.role)) continue;
        const s = street(p.address1), zip = String(p.zip || '').slice(0, 5);
        if (s && /^\d{5}$/.test(zip) && !keys.some(k => k.s === s && k.zip === zip)) keys.push({ s, zip });
    }
    const found = new Map();
    for (const k of keys) {
        const { rows } = await pool.query(`SELECT parcel_id, address_line1 FROM intel.county_parcels WHERE county_code = 'DUV' AND on_roll AND address_line1 = $1 AND postal_code = $2 LIMIT 3`, [k.s, k.zip]);
        if (rows.length === 1) found.set(rows[0].parcel_id, `${rows[0].address_line1} ${k.zip}`);
    }
    if (found.size !== 1) return null;
    const [[re, address]] = [...found];
    return { re, address };
}

export class ClerkCivilService {
    /**
     * body: { batchId, fileName, rangeStart, cutoffAt, backfill, cases: [{ caseId, caseNumber, caseType, department, division, fileDate,
     * disposition, dispositionDate, nextEventDate, parties: [{ id, role, name, address1, address2, city, state, zip, attorney }] }] }
     */
    static async importCases(b, actor) {
        const cases = Array.isArray(b.cases) ? b.cases.filter(c => isForeclosure(c.caseType)) : [];
        if (!cases.length) throw fail(400, 'No foreclosure cases were found in this file.');
        if (cases.length > 5000) throw fail(413, 'Over 5,000 foreclosure cases. Load a shorter window.');
        const bad = cases.filter(c => !/^[0-9A-Z][0-9A-Z\-]{5,60}$/i.test(String(c.caseNumber || '').trim()) || !/^\d{1,12}$/.test(String(c.caseId || '')));
        if (bad.length) throw fail(400, `${bad.length} case(s) have no court case number or Clerk ID. Nothing was loaded.`);
        const cutoff = b.cutoffAt ? new Date(b.cutoffAt) : null;
        const observed = cutoff && !Number.isNaN(cutoff.getTime()) ? cutoff.toISOString() : '';
        const rows = [], partyRows = [];
        let linked = 0, suggested = 0;
        for (const c of cases) {
            const parties = (Array.isArray(c.parties) ? c.parties : []).filter(p => PARTY_ROLES.test(String(p.role || '')) && t(p.name)).slice(0, 80);
            const hit = await findParcel(parties);
            const sure = Boolean(hit) && /^homestead/i.test(String(c.caseType).trim());
            if (hit) sure ? linked++ : suggested++;
            rows.push(...eventsFor({ ...c, parties }, hit ? { ...hit, sure } : null, observed));
            for (const p of parties) partyRows.push([t(c.caseNumber, 60).toUpperCase(), t(p.id, 20), t(p.role, 40), t(p.name, 200), t(p.address1, 200), t(p.address2, 200), t(p.city, 80), t(p.state, 20), t(p.zip, 12), t(p.attorney, 200)]);
        }
        const result = await ForeclosureService.importEvents({ batchId: b.batchId, source: SOURCE, rangeStart: b.rangeStart, cutoffAt: b.cutoffAt, expectedRows: rows.length,
            backfill: Boolean(b.backfill), csv: toCsv(rows), fileName: b.fileName }, actor);
        if (result.status === 'complete') {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                const ids = [...new Set(partyRows.map(r => r[0]))];
                await client.query('DELETE FROM fore.parties WHERE source = $1 AND case_id = ANY($2)', [SOURCE, ids]);
                for (const r of partyRows) {
                    await client.query(`INSERT INTO fore.parties (case_id, source, party_ref, role, name, address_line1, address_line2, city, state, zip, attorney, batch_id)
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`, [r[0], SOURCE, r[1] || null, r[2], r[3], r[4] || null, r[5] || null, r[6] || null, r[7] || null, r[8] || null, r[9] || null, result.batchId]);
                }
                await client.query('COMMIT');
            } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
        }
        return { ...result, cases: cases.length, parties: partyRows.length, linked, suggested };
    }
}
