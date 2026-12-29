/**
 * Skip Hawk (Dec 29 layout from Alex's "Skip Hawk" kit): identity and relationship research on the county parcels.
 *
 * Real records only. The deed owner, co-owners, the "care of" name on the tax bill and possible relatives (other parcels whose tax bill
 * goes to the same address under the same surname) are read from the county property roll. Phones and emails come from seller leads,
 * BatchLeads results and what the team records here, each with its source and date. Nothing is guessed: a possible link stays
 * "Pending" until someone reviews it with a reason, and every decision is kept (a newer one supersedes the older, never deletes it).
 */
import crypto from 'node:crypto';
import { pool, audit } from '../store/pgClient.js';
import { PARCEL_SIGNALS } from './countyParcelService.js';

const fail = (status, message) => Object.assign(new Error(message), { status });
const clean = (v, n = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const COUNTY = /^[A-Z]{2,5}$/;
const PARCEL = /^[0-9A-Z][0-9A-Z.\- ]{2,40}$/i;
const UUID = /^[0-9a-f-]{36}$/i;
const SELLER = ['EST', 'TAX', 'OOS', 'ABS', 'OLD', 'LOT'];
const SIGNAL = Object.fromEntries(PARCEL_SIGNALS.map(s => [s.code, s]));
const PAGE = 8;

export const RELATIONS = ['Spouse', 'Mother', 'Father', 'Sister', 'Brother', 'Adult son', 'Adult daughter', 'Aunt', 'Uncle', 'Cousin', 'Grandparent',
    'Grandchild', 'Niece', 'Nephew', 'Other relative', 'Co-owner', 'Trustee', 'Attorney', 'Personal representative'];
export const KINDS = ['Phone', 'Email', 'Website', 'Facebook', 'Instagram', 'LinkedIn', 'Other social'];
const STATES = ['Reported', 'Historical', 'Candidate'];
const LEVEL = { Spouse: 1, Mother: 1, Father: 1, Sister: 1, Brother: 1, 'Adult son': 1, 'Adult daughter': 1, 'Co-owner': 1, Aunt: 2, Uncle: 2, Grandparent: 2, Grandchild: 2, Niece: 2, Nephew: 2, Cousin: 3 };

const COMPANY = /\b(LLC|L L C|INC|CORP|CORPORATION|COMPANY|CO|LTD|LP|LLLP|PARTNERS|PARTNERSHIP|HOLDINGS|PROPERTIES|INVESTMENTS?|BANK|MORTGAGE|FUND|TRUST|GROUP|ENTERPRISES?|REALTY|HOMES|VENTURES|CAPITAL|ASSOCIATES|SERVICES)\b/;
const TAIL = /\s+\b(LIFE ESTATE|LIFE EST|LIFE|ESTATE|EST|HEIRS?|ET AL|ETAL|ET UX|ET VIR|JTRS|JTWROS|TRUSTEES?|TRS?|TTEE|H\/W|H\/E|DECEASED|DECD)\b\.?$/;

const title = s => String(s || '').toLowerCase().replace(/\b([a-z])([a-z']*)/g, (m, a, b) => a.toUpperCase() + b).replace(/\b(Llc|Inc|Lp|Ii|Iii|Iv|Jr|Sr|Po|Fl|Ne|Nw|Se|Sw)\b/g, w => (w.length <= 3 ? w.toUpperCase() : w)).replace(/\bJR\b/, 'Jr').replace(/\bSR\b/, 'Sr');
const digits = v => String(v || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
const urlKey = v => String(v || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[?#]/)[0].replace(/\/+$/, '');
export const normContact = (kind, v) => (kind === 'Phone' ? digits(v) : kind === 'Email' ? String(v || '').trim().toLowerCase() : urlKey(v));
const fmtPhone = v => { const d = digits(v); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : clean(v, 40); };
const keyOf = (c, p) => `${c}|${p}`;

/** "STANCIK JERRY S & DIANE L LIFE" → [{ name: 'Jerry S Stancik', estate: false }, { name: 'Diane L Stancik' }]. Companies stay whole. */
export function deedNames(owner) {
    const raw = clean(owner, 200).toUpperCase();
    if (!raw) return [];
    if (COMPANY.test(raw)) return [{ name: title(raw), company: true, estate: false, raw }];
    const parts = raw.split(/\s*(?:&|;|\bAND\b)\s*/).map(s => s.trim()).filter(Boolean);
    let surname = '';
    return parts.map((p, n) => {
        let s = p, estate = false;
        while (TAIL.test(s)) { if (/EST|HEIR|DEC/.test(s.match(TAIL)[0])) estate = true; s = s.replace(TAIL, '').trim(); }
        const w = s.split(' ').filter(Boolean);
        if (!w.length) return null;
        let first, last;
        if (n === 0 || w.length >= 3) { last = w[0]; first = w.slice(1).join(' '); if (n === 0) surname = last; }
        else { last = surname; first = w.join(' '); }
        const name = title([first, last].filter(Boolean).join(' '));
        return { name, last: title(last), first: title(first.split(' ')[0] || ''), estate, company: false, raw: p };
    }).filter(Boolean);
}

/** The tax-bill address, without the "C/O name," prefix; and that name, which the roll lists as the person the bill goes to. */
function mailingParts(m) {
    const s = clean(m, 300);
    const co = s.match(/^C\/O\s+([^,]+),\s*(.*)$/i);
    const rest = co ? co[2] : s;
    const bits = rest.split(',').map(x => x.trim()).filter(Boolean);
    let zip = '', st = '', town = '';
    if (/^\d{4,5}(-\d{4})?$/.test(bits.at(-1) || '')) zip = bits.pop().slice(0, 5).padStart(5, '0');
    if (/^[A-Z]{2}$/i.test(bits.at(-1) || '')) st = bits.pop().toUpperCase();
    if (bits.length >= 2) town = bits.pop();
    const tail = [title(town), [st, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const street = bits.length ? title(bits.join(', ')) : tail, city = bits.length ? tail : '';
    return { careOf: co ? title(co[1]) : '', street, city, full: rest };
}

const signalRows = (codes, roll) => (codes || []).filter(c => SIGNAL[c]).map(c => ({
    code: c, label: SIGNAL[c].label, hint: SIGNAL[c].hint, seller: SELLER.includes(c), source: `County property roll${roll ? ' ' + roll : ''}`, date: null
}));

/** Latest decision per person in a file. */
async function decisionsFor(c, p) {
    const { rows } = await pool.query(`SELECT person_key, status, reason, actor, created_at FROM crm.skip_decisions WHERE county_code = $1 AND parcel_id = $2 ORDER BY created_at DESC, id DESC`, [c, p]);
    const latest = new Map();
    for (const r of rows) if (!latest.has(r.person_key)) latest.set(r.person_key, r);
    return { latest, log: rows };
}

let summaryCache = null;
/** Totals per ZIP, read once every 20 minutes (the roll changes weekly at most). */
async function zipTotals() {
    if (summaryCache && Date.now() - summaryCache.at < 20 * 60000) return summaryCache.rows;
    const { rows } = await pool.query(`SELECT county_code, postal_code AS zip, count(*)::int AS total,
            count(*) FILTER (WHERE (SELECT count(*) FROM unnest(signals) s WHERE s = ANY($1)) >= 2)::int AS multi
        FROM intel.county_parcels WHERE on_roll AND excluded IS NULL AND postal_code ~ '^[0-9]{5}$' GROUP BY 1, 2`, [SELLER]);
    summaryCache = { at: Date.now(), rows };
    return rows;
}

/** Parcel keys that have at least one phone or email on file (Skip Hawk contacts or a seller lead with a phone/email on the matched property). */
async function tracedSet() {
    const { rows } = await pool.query(`
        SELECT DISTINCT county_code, parcel_id, NULL::text AS zip FROM crm.skip_contacts WHERE removed_at IS NULL AND kind IN ('Phone', 'Email')
        UNION
        SELECT DISTINCT cp.county_code, cp.parcel_id, cp.postal_code FROM core.properties pr
          JOIN intel.county_parcels cp ON cp.parcel_id = pr.parcel_raw
          JOIN core.leads l ON l.property_id = pr.property_id JOIN core.people pe ON pe.person_id = l.person_id
         WHERE coalesce(pe.primary_phone, '') <> '' OR coalesce(pe.primary_email, '') <> ''`);
    return rows;
}

async function pendingPeople() {
    const { rows } = await pool.query(`SELECT sp.county_code, sp.parcel_id, sp.person_id, sp.full_name, sp.relation, sp.source, cp.postal_code AS zip, cp.address_line1,
            coalesce(d.status, 'Pending') AS status
        FROM crm.skip_people sp LEFT JOIN intel.county_parcels cp ON cp.county_code = sp.county_code AND cp.parcel_id = sp.parcel_id
        LEFT JOIN LATERAL (SELECT status FROM crm.skip_decisions d WHERE d.county_code = sp.county_code AND d.parcel_id = sp.parcel_id AND d.person_key = 'add:' || sp.person_id ORDER BY created_at DESC, id DESC LIMIT 1) d ON true`);
    return rows;
}

async function log(c, p, action, detail, actor) {
    await pool.query('INSERT INTO crm.skip_events (county_code, parcel_id, action, detail, actor) VALUES ($1,$2,$3,$4,$5)', [c, p, action, clean(detail, 400) || null, actor]);
}

function checkKey(c, p) {
    const county = String(c || '').toUpperCase(), parcel = String(p || '').trim();
    if (!COUNTY.test(county) || !PARCEL.test(parcel)) throw fail(400, 'Unknown parcel.');
    return [county, parcel];
}

async function parcelRow(c, p) {
    const { rows: [r] } = await pool.query(`SELECT cp.*, pr.property_id AS prop_id FROM intel.county_parcels cp
        LEFT JOIN core.properties pr ON pr.parcel_raw = cp.parcel_id WHERE cp.county_code = $1 AND cp.parcel_id = $2 LIMIT 1`, [c, p]);
    if (!r) throw fail(404, 'This parcel is not on the county roll.');
    return r;
}

const listRow = r => ({
    county: r.county_code, parcel: r.parcel_id, street: title(r.address_line1) || r.parcel_id, city: title(r.city), zip: r.postal_code,
    owner: (deedNames(r.owner_name)[0] || {}).name || title(r.owner_name), signals: (r.signals || []).filter(s => SELLER.includes(s)).length, score: r.score
});

export class SkipHawkService {
    static async summary(zip) {
        const z = /^\d{5}$/.test(zip || '') ? zip : null;
        const [zips, traced, pend, people] = await Promise.all([zipTotals(), tracedSet(), pendingPeople(), pool.query(`SELECT count(DISTINCT pe.person_id)::int AS n
            FROM core.leads l JOIN core.people pe ON pe.person_id = l.person_id JOIN core.properties pr ON pr.property_id = l.property_id
            JOIN intel.county_parcels cp ON cp.parcel_id = pr.parcel_raw WHERE ($1::text IS NULL OR cp.postal_code = $1)`, [z])]);
        const inZip = zips.filter(r => !z || r.zip === z);
        const total = inZip.reduce((a, r) => a + r.total, 0), multi = inZip.reduce((a, r) => a + r.multi, 0);
        let tracedN = traced.length;
        if (z) {
            const need = traced.filter(t => !t.zip).map(t => t.parcel_id);
            const { rows } = need.length ? await pool.query('SELECT parcel_id, postal_code FROM intel.county_parcels WHERE parcel_id = ANY($1)', [need]) : { rows: [] };
            const zipOf = new Map(rows.map(r => [r.parcel_id, r.postal_code]));
            tracedN = traced.filter(t => (t.zip || zipOf.get(t.parcel_id)) === z).length;
        }
        const live = pend.filter(x => x.status !== 'Rejected' && (!z || x.zip === z));
        const byZip = new Map();
        for (const r of zips) byZip.set(r.zip, (byZip.get(r.zip) || 0) + r.total);
        const counties = [...new Set(zips.map(r => r.county_code))];
        return {
            zip: z || 'All ZIPs', total, traced: tracedN, multi, linked: people.rows[0].n + live.length, pending: live.filter(x => x.status === 'Pending').length,
            zips: [...byZip.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([code, n]) => ({ zip: code, total: n })),
            counties: (await pool.query('SELECT county_code AS code, county_name AS name FROM ref.counties WHERE county_code = ANY($1) ORDER BY county_name', [counties])).rows
        };
    }

    /** First file to show: the last one the team worked on, else a parcel the team already has in Properties, else the top-ranked parcel. */
    static async start() {
        const { rows: [e] } = await pool.query('SELECT county_code, parcel_id FROM crm.skip_events ORDER BY created_at DESC LIMIT 1');
        if (e) return { county: e.county_code, parcel: e.parcel_id };
        const { rows: [p] } = await pool.query(`SELECT cp.county_code, cp.parcel_id FROM core.properties pr JOIN intel.county_parcels cp ON cp.parcel_id = pr.parcel_raw
            WHERE cp.on_roll ORDER BY (SELECT count(*) FROM core.leads l WHERE l.property_id = pr.property_id) DESC, cp.score DESC LIMIT 1`);
        if (p) return { county: p.county_code, parcel: p.parcel_id };
        const { rows: [t] } = await pool.query('SELECT county_code, parcel_id FROM intel.county_parcels WHERE on_roll AND excluded IS NULL ORDER BY score DESC LIMIT 1');
        return t ? { county: t.county_code, parcel: t.parcel_id } : null;
    }

    /** Paged parcel list. kind: all | traced | multi | pending. q: street, owner (either name order) or parcel ID. */
    static async search({ q = '', kind = 'all', zip = '', page = 0 } = {}) {
        const z = /^\d{5}$/.test(zip || '') ? zip : null, off = Math.max(0, Math.min(5000, Number(page) || 0)) * PAGE;
        const term = clean(q, 80).toUpperCase().replace(/[^A-Z0-9 .\-#&]/g, '');
        if (kind === 'traced' || kind === 'pending') {
            const keys = kind === 'traced' ? (await tracedSet()).map(t => [t.county_code, t.parcel_id]) : (await pendingPeople()).filter(x => x.status === 'Pending').map(x => [x.county_code, x.parcel_id]);
            const uniq = [...new Map(keys.map(k => [k.join('|'), k])).values()];
            if (!uniq.length) return { total: 0, page: 0, size: PAGE, rows: [] };
            const { rows } = await pool.query(`SELECT * FROM intel.county_parcels WHERE (county_code, parcel_id) IN (SELECT * FROM unnest($1::text[], $2::text[]))
                AND ($3::text IS NULL OR postal_code = $3) AND ($4 = '' OR address_line1 LIKE $4 || '%' OR owner_name LIKE '%' || $4 || '%' OR parcel_id LIKE $4 || '%') ORDER BY score DESC, address_line1`,
            [uniq.map(k => k[0]), uniq.map(k => k[1]), z, term]);
            return { total: rows.length, page: off / PAGE, size: PAGE, rows: rows.slice(off, off + PAGE).map(listRow) };
        }
        const multi = kind === 'multi';
        const where = [`on_roll`, `excluded IS NULL`], args = [];
        const arg = v => { args.push(v); return '$' + args.length; };
        if (z) where.push(`postal_code = ${arg(z)}`);
        if (multi) where.push(`(SELECT count(*) FROM unnest(signals) s WHERE s = ANY(${arg(SELLER)})) >= 2`);
        if (term) {
            const words = term.split(' ').filter(Boolean), alt = words.length >= 2 ? [words.at(-1), ...words.slice(0, -1)].join(' ') : term;
            where.push(`(address_line1 LIKE ${arg(term + '%')} OR parcel_id LIKE ${arg(term.replace(/[^0-9A-Z]/g, '') + '%')} OR owner_name LIKE ${arg(term + '%')} OR owner_name LIKE ${arg(alt + '%')})`);
        }
        const sql = where.join(' AND ');
        const cap = 2000;
        const [{ rows }, { rows: [{ n }] }] = await Promise.all([
            pool.query(`SELECT * FROM intel.county_parcels WHERE ${sql} ORDER BY score DESC, address_line1 LIMIT ${PAGE} OFFSET ${off}`, args),
            term ? pool.query(`SELECT count(*)::int AS n FROM (SELECT 1 FROM intel.county_parcels WHERE ${sql} LIMIT ${cap + 1}) x`, args)
                : Promise.resolve({ rows: [{ n: null }] })
        ]);
        let total = n;
        if (total === null) { const s = await this.summary(z); total = multi ? s.multi : s.total; }
        return { total: Math.min(total, term ? cap : total), more: term && total > cap, page: off / PAGE, size: PAGE, rows: rows.map(listRow) };
    }

    /** One property file: parcel, signals, people in the file (with review state), contacts, addresses, notes and history. */
    static async file(c0, p0) {
        const [c, p] = checkKey(c0, p0);
        const r = await parcelRow(c, p);
        const names = deedNames(r.owner_name), mail = mailingParts(r.owner_mailing);
        const [{ latest, log: decisions }, contacts, addrs, added, notes, events, leads, others, links, queued, county, pillars] = await Promise.all([
            decisionsFor(c, p),
            pool.query('SELECT id, person_key, kind, value, source, state, seen_on, created_by, created_at FROM crm.skip_contacts WHERE county_code = $1 AND parcel_id = $2 AND removed_at IS NULL ORDER BY created_at', [c, p]),
            pool.query('SELECT id, person_key, street, city, source, selected, created_by, created_at FROM crm.skip_addresses WHERE county_code = $1 AND parcel_id = $2 ORDER BY created_at DESC', [c, p]),
            pool.query('SELECT * FROM crm.skip_people WHERE county_code = $1 AND parcel_id = $2 ORDER BY created_at', [c, p]),
            pool.query('SELECT id, body, created_by, created_at FROM crm.skip_notes WHERE county_code = $1 AND parcel_id = $2 ORDER BY created_at DESC LIMIT 100', [c, p]),
            pool.query('SELECT action, detail, actor, created_at FROM crm.skip_events WHERE county_code = $1 AND parcel_id = $2 ORDER BY created_at DESC LIMIT 100', [c, p]),
            r.prop_id ? pool.query(`SELECT pe.person_id, pe.full_name, pe.first_name, pe.last_name, pe.primary_phone, pe.primary_email, pe.phones, pe.emails, pe.mailing_address, pe.updated_at, l.first_source_code, l.created_at AS lead_at
                FROM core.leads l JOIN core.people pe ON pe.person_id = l.person_id WHERE l.property_id = $1 ORDER BY l.created_at`, [r.prop_id]) : { rows: [] },
            r.owner_name ? pool.query(`SELECT county_code, parcel_id, address_line1, city, postal_code FROM intel.county_parcels WHERE county_code = $1 AND owner_name = $2 AND on_roll AND parcel_id <> $3 ORDER BY address_line1 LIMIT 25`, [c, r.owner_name, p]) : { rows: [] },
            r.owner_mailing && names[0] && !names[0].company ? pool.query(`SELECT county_code, parcel_id, owner_name, address_line1, city, postal_code FROM intel.county_parcels
                WHERE county_code = $1 AND owner_mailing = $2 AND on_roll AND owner_name <> $3 AND owner_name LIKE $4 ORDER BY owner_name LIMIT 6`, [c, r.owner_mailing, r.owner_name, names[0].raw.split(' ')[0] + ' %']) : { rows: [] },
            pool.query('SELECT added_by, added_at, done_at FROM crm.skip_queue WHERE county_code = $1 AND parcel_id = $2', [c, p]),
            pool.query('SELECT county_name FROM ref.counties WHERE county_code = $1', [c]),
            r.prop_id ? pool.query(`SELECT e.pillar_code, coalesce(rp.pillar_name, e.pillar_code) AS name, e.event_date, e.case_reference, e.event_status, e.created_at FROM core.pillar_events e
                LEFT JOIN ref.pillars rp USING (pillar_code) WHERE e.property_id = $1 AND e.verification_status <> 'REJECTED' ORDER BY coalesce(e.event_date, e.created_at::date) DESC`, [r.prop_id]) : { rows: [] }
        ]);
        const roll = r.roll_year ? String(r.roll_year) : '';
        const rollSrc = `${county.rows[0]?.county_name || c} property roll${roll ? ' ' + roll : ''}`;
        const people = [];
        const push = x => {
            const d = latest.get(x.key);
            people.push({ ...x, status: d ? d.status : x.status, reason: d?.reason || '', reviewedBy: d?.actor || '', reviewedAt: d?.created_at || null, level: x.level ?? LEVEL[x.role] ?? 1 });
        };
        names.forEach((nm, n) => push({
            key: n ? 'co:' + n : 'owner', name: nm.name, role: n ? 'Co-owner' : 'Owner', company: nm.company, estate: nm.estate, origin: 'roll',
            source: rollSrc, evidence: `The ${rollSrc} lists "${title(r.owner_name)}" as the owner of parcel ${p}.`, status: 'Documented', via: n ? 'owner' : null, level: n ? 1 : 0
        }));
        if (!names.length) push({ key: 'owner', name: 'Owner not on the roll', role: 'Owner', origin: 'roll', source: rollSrc, evidence: 'The roll lists no owner name for this parcel.', status: 'Documented', level: 0 });
        if (mail.careOf) push({
            key: 'rep', name: mail.careOf, role: 'Care of', origin: 'roll', source: rollSrc, via: 'owner', level: 1,
            evidence: `The tax bill for this parcel goes "care of" ${mail.careOf}. That names who receives the owner's mail, not a family relationship.`, status: 'Documented'
        });
        for (const o of links.rows) {
            const nm = deedNames(o.owner_name)[0];
            if (!nm || people.some(x => x.name === nm.name)) continue;
            push({
                key: `mail:${o.county_code}:${o.parcel_id}`, name: nm.name, role: 'Possible relative', origin: 'roll', via: 'owner', level: 1,
                source: `${rollSrc} · same tax-bill address`, parcel: { county: o.county_code, parcel: o.parcel_id, street: title(o.address_line1) },
                evidence: `${nm.name} owns ${title(o.address_line1)} (parcel ${o.parcel_id}) and that tax bill goes to the same address as this owner's, under the same surname. A shared address alone does not prove a family relationship.`,
                status: 'Pending'
            });
        }
        const ownerName = (names[0] || {}).raw || '';
        const contactsByKey = {};
        const addC = (key, x) => (contactsByKey[key] ||= []).push(x);
        for (const l of leads.rows) {
            const first = clean(l.first_name || String(l.full_name || '').split(' ')[0]).toUpperCase(), last = clean(l.last_name || String(l.full_name || '').split(' ').at(-1)).toUpperCase();
            const isOwner = first && last && ownerName.includes(last) && ownerName.includes(first);
            const key = isOwner ? 'owner' : 'lead:' + l.person_id;
            if (!isOwner && !people.some(x => x.key === key)) push({ key, name: title(l.full_name), role: 'Lead contact', origin: 'lead', via: 'owner', level: 1, source: 'Seller lead record', evidence: `${title(l.full_name)} is the contact on a seller lead for this property (added ${new Date(l.lead_at).toISOString().slice(0, 10)}). The lead does not say how they are related to the owner.`, status: 'Documented' });
            const seen = new Date(l.updated_at || l.lead_at).toISOString().slice(0, 10);
            const phones = [l.primary_phone, ...(Array.isArray(l.phones) ? l.phones.map(x => (typeof x === 'string' ? x : x?.number || x?.phone)) : [])].filter(Boolean);
            const emails = [l.primary_email, ...(Array.isArray(l.emails) ? l.emails.map(x => (typeof x === 'string' ? x : x?.email || x?.address)) : [])].filter(Boolean);
            for (const v of [...new Set(phones.map(digits))].filter(d => d.length >= 10)) addC(key, { id: null, kind: 'Phone', value: fmtPhone(v), source: 'Seller lead', state: 'Reported', seen, by: 'Lead record' });
            for (const v of [...new Set(emails.map(e => String(e).trim().toLowerCase()))]) addC(key, { id: null, kind: 'Email', value: v, source: 'Seller lead', state: 'Reported', seen, by: 'Lead record' });
            if (l.mailing_address) addC(key, { id: null, kind: 'Mailing', value: clean(l.mailing_address), source: 'Seller lead', state: 'Reported', seen, by: 'Lead record' });
        }
        for (const a of added.rows) push({
            key: 'add:' + a.person_id, name: a.full_name, role: a.relation, origin: 'team', via: a.via_key || 'owner', source: a.source, reference: a.reference || '',
            evidence: a.evidence || '', status: 'Pending', addedBy: a.created_by, addedAt: a.created_at
        });
        for (const x of contacts.rows) addC(x.person_key, { id: x.id, kind: x.kind, value: x.kind === 'Phone' ? fmtPhone(x.value) : x.value, source: x.source, state: x.state, seen: x.seen_on ? new Date(x.seen_on).toISOString().slice(0, 10) : new Date(x.created_at).toISOString().slice(0, 10), by: x.created_by });
        const pick = {};
        for (const a of addrs.rows) if (a.selected && !pick[a.person_key]) pick[a.person_key] = { street: a.street, city: a.city, source: a.source, by: a.created_by, at: a.created_at };
        for (const x of people) {
            x.contacts = contactsByKey[x.key] || [];
            const book = [];
            if (x.key === 'owner' && r.owner_mailing) book.push({ street: mail.street, city: mail.city, source: rollSrc + ' · tax-bill address', date: roll ? roll + '-01-01' : null, purpose: 'Mailing' });
            if (x.key.startsWith('mail:')) book.push({ street: mail.street, city: mail.city, source: rollSrc + ' · tax-bill address', date: roll ? roll + '-01-01' : null, purpose: 'Mailing' });
            for (const k of x.contacts.filter(k => k.kind === 'Mailing')) book.push({ street: k.value, city: '', source: k.source, date: k.seen, purpose: 'Mailing' });
            for (const a of addrs.rows.filter(a => a.person_key === x.key)) if (!book.some(b => b.street.toUpperCase() === a.street.toUpperCase())) book.push({ street: a.street, city: a.city, source: a.source, date: new Date(a.created_at).toISOString().slice(0, 10), purpose: 'Mailing' });
            x.addresses = book;
            x.mailing = pick[x.key] || (book[0] ? { street: book[0].street, city: book[0].city, source: book[0].source, auto: true } : null);
            x.contacts = x.contacts.filter(k => k.kind !== 'Mailing');
        }
        const owner = people[0];
        const fore = await pool.query(`SELECT c.case_id, e.signal_id, s.label, e.effective_date::text AS effective_date, e.entered_date::text AS entered_date, e.created_at FROM fore.cases c
            JOIN LATERAL (SELECT signal_id, effective_date, entered_date, created_at FROM fore.events x WHERE x.case_id = c.case_id AND x.signal_id IS NOT NULL
              ORDER BY coalesce(x.effective_date, x.entered_date) DESC NULLS LAST, x.id DESC LIMIT 1) e ON true
            LEFT JOIN fore.signal_map s ON s.signal_id = e.signal_id WHERE c.county_code = $1 AND c.parcel_id = $2`, [c, p]).catch(() => ({ rows: [] }));
        const foreRows = fore.rows.map(f => ({ code: 'FORE', label: 'Foreclosure · ' + (f.label || f.signal_id), hint: 'Case ' + f.case_id, seller: true, source: 'Duval Clerk',
            caseId: f.case_id, date: f.effective_date || f.entered_date || new Date(f.created_at).toISOString().slice(0, 10) }));
        const sigs = foreRows.concat(signalRows(r.signals, roll)).concat(pillars.rows.filter(e => !(r.signals || []).includes(e.pillar_code)).map(e => ({
            code: e.pillar_code, label: e.name, hint: e.case_reference ? 'Case ' + e.case_reference : '', seller: true, source: 'Recorded event', date: e.event_date ? new Date(e.event_date).toISOString().slice(0, 10) : new Date(e.created_at).toISOString().slice(0, 10)
        })));
        return {
            county: c, parcel: p, countyName: county.rows[0]?.county_name || c, propertyId: r.prop_id || null,
            street: title(r.address_line1) || p, city: title(r.city), zip: r.postal_code, state: 'FL',
            facts: { beds: r.bedrooms, baths: r.bathrooms, sqft: r.living_area, lot: r.lot_sqft, year: r.year_built, type: r.property_subtype || r.property_type, value: r.just_value, homestead: r.homestead, lastSaleYear: r.last_sale_year, lastSalePrice: r.last_sale_price, roll: r.roll_year },
            ownerRaw: title(r.owner_name), mailing: mail, residence: r.homestead ? `${title(r.address_line1)}, ${title(r.city)}, FL ${r.postal_code}` : null,
            signals: sigs, sellerSignals: sigs.filter(s => s.seller).length, score: r.score,
            people, ownerKey: owner?.key || 'owner',
            identity: others.rows.map(o => ({ county: o.county_code, parcel: o.parcel_id, street: title(o.address_line1), city: title(o.city), zip: o.postal_code })),
            notes: notes.rows, events: events.rows, decisions, queued: queued.rows[0] || null,
            traced: people.some(x => x.contacts.some(k => k.kind === 'Phone' || k.kind === 'Email'))
        };
    }

    static async addPerson(c0, p0, b, actor) {
        const [c, p] = checkKey(c0, p0);
        await parcelRow(c, p);
        const name = clean(b.name, 120), relation = RELATIONS.includes(b.relation) ? b.relation : null, source = clean(b.source, 200);
        if (name.length < 3) throw fail(400, 'Enter the person’s full name.');
        if (!relation) throw fail(400, 'Choose how they are related.');
        if (source.length < 3) throw fail(400, 'Add the source or record number that connects them.');
        const via = /^(owner|co:\d+|rep|add:[0-9a-f-]{36}|mail:[A-Z]{2,5}:[0-9A-Z.\- ]+|lead:[0-9a-f-]{36})$/i.test(b.via || '') ? b.via : 'owner';
        const { rows: [row] } = await pool.query(`INSERT INTO crm.skip_people (county_code, parcel_id, full_name, relation, via_key, source, reference, evidence, created_by)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING person_id`, [c, p, name, relation, via, source, clean(b.reference, 200) || null, clean(b.evidence, 900) || null, actor]);
        await log(c, p, 'Connection added for review', `${name} · ${relation} · ${source}`, actor);
        await audit(pool, { actor, action: 'SKIP_PERSON_ADDED', entityType: 'PARCEL', entityId: row.person_id, diff: { county: c, parcel: p, relation } });
        return { key: 'add:' + row.person_id };
    }

    static async decide(c0, p0, b, actor) {
        const [c, p] = checkKey(c0, p0);
        const status = ['Documented', 'Pending', 'Rejected'].includes(b.status) ? b.status : null, reason = clean(b.reason, 600), key = clean(b.key, 120);
        if (!status) throw fail(400, 'Choose confirm, reject or reopen.');
        if (reason.length < 4) throw fail(400, 'Add a review note or the reference that supports this decision.');
        if (!/^(add:[0-9a-f-]{36}|mail:[A-Z]{2,5}:[0-9A-Z.\- ]+)$/i.test(key)) throw fail(400, 'Only added people and possible links can be reviewed. Deed owners come from the county roll.');
        if (key.startsWith('add:')) { const { rowCount } = await pool.query('SELECT 1 FROM crm.skip_people WHERE person_id = $1 AND county_code = $2 AND parcel_id = $3', [key.slice(4), c, p]); if (!rowCount) throw fail(404, 'That person is not in this file.'); }
        if (status === 'Documented') {
            const f = await this.file(c, p), x = f.people.find(y => y.key === key);
            if (!x) throw fail(404, 'That person is not in this file.');
            const chain = this.chain(f.people, key).slice(0, -1).filter(y => y.status !== 'Documented');
            if (chain.length) throw fail(409, `Confirm ${chain[0].name} first. ${x.name} connects to the owner through them.`);
        }
        await pool.query('INSERT INTO crm.skip_decisions (county_code, parcel_id, person_key, status, reason, actor) VALUES ($1,$2,$3,$4,$5,$6)', [c, p, key, status, reason, actor]);
        await log(c, p, { Documented: 'Link confirmed', Rejected: 'Link rejected', Pending: 'Review reopened' }[status], reason, actor);
        await audit(pool, { actor, action: 'SKIP_LINK_' + status.toUpperCase(), entityType: 'PARCEL', entityId: key.startsWith('add:') ? key.slice(4) : crypto.randomUUID(), diff: { county: c, parcel: p, key, reason } });
        return { ok: true };
    }

    /** People from the owner down to key, following "connects through". */
    static chain(people, key) {
        const by = new Map(people.map(x => [x.key, x])), out = [];
        let x = by.get(key), guard = 0;
        while (x && guard++ < 12) { out.unshift(x); if (!x.via || x.key === 'owner') break; x = by.get(x.via); }
        if (out[0]?.key !== 'owner' && by.get('owner')) out.unshift(by.get('owner'));
        return out;
    }

    static async addContact(c0, p0, b, actor) {
        const [c, p] = checkKey(c0, p0);
        await parcelRow(c, p);
        const kind = KINDS.includes(b.kind) ? b.kind : null, value = clean(b.value, 300), source = clean(b.source, 200), key = clean(b.key, 120);
        if (!kind) throw fail(400, 'Choose a channel.');
        const norm = normContact(kind, value);
        if (kind === 'Phone' && norm.length !== 10) throw fail(400, 'Enter a 10-digit US phone number.');
        if (kind === 'Email' && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(value)) throw fail(400, 'Enter a valid email address.');
        if (kind !== 'Phone' && kind !== 'Email' && norm.length < 4) throw fail(400, 'Enter the profile or website address.');
        if (source.length < 3) throw fail(400, 'Add where this came from (source or permission reference).');
        if (!key) throw fail(400, 'Choose a person.');
        const seen = /^\d{4}-\d{2}-\d{2}$/.test(b.seen || '') && new Date(b.seen) <= new Date() ? b.seen : null;
        const { rows: dup } = await pool.query('SELECT 1 FROM crm.skip_contacts WHERE county_code = $1 AND parcel_id = $2 AND person_key = $3 AND kind = $4 AND norm = $5 AND removed_at IS NULL', [c, p, key, kind, norm]);
        if (dup.length) throw fail(409, 'This identifier is already on the profile.');
        await pool.query(`INSERT INTO crm.skip_contacts (county_code, parcel_id, person_key, kind, value, norm, source, state, seen_on, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [c, p, key, kind, kind === 'Email' ? value.toLowerCase() : value, norm, source, STATES.includes(b.state) ? b.state : 'Reported', seen, actor]);
        await log(c, p, `${kind} added`, `${kind === 'Phone' ? fmtPhone(value) : value} · ${source}`, actor);
        return { ok: true };
    }

    static async removeContact(c0, p0, id, reason, actor) {
        const [c, p] = checkKey(c0, p0);
        if (!UUID.test(id || '')) throw fail(400, 'Unknown identifier.');
        if (clean(reason).length < 3) throw fail(400, 'Add a reason for removing it.');
        const { rows: [x] } = await pool.query('UPDATE crm.skip_contacts SET removed_at = now() WHERE id = $1 AND county_code = $2 AND parcel_id = $3 AND removed_at IS NULL RETURNING kind, value', [id, c, p]);
        if (!x) throw fail(404, 'That identifier is not on this profile.');
        await log(c, p, `${x.kind} removed`, `${x.value} · ${clean(reason)}`, actor);
        return { ok: true };
    }

    static async chooseAddress(c0, p0, b, actor) {
        const [c, p] = checkKey(c0, p0);
        const street = clean(b.street, 200), city = clean(b.city, 120), key = clean(b.key, 120), source = clean(b.source, 200) || 'Team review';
        if (street.length < 4) throw fail(400, 'Enter the street address.');
        if (!key) throw fail(400, 'Choose a person.');
        await pool.query('UPDATE crm.skip_addresses SET selected = false WHERE county_code = $1 AND parcel_id = $2 AND person_key = $3', [c, p, key]);
        await pool.query('INSERT INTO crm.skip_addresses (county_code, parcel_id, person_key, street, city, source, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)', [c, p, key, street, city, source, actor]);
        await log(c, p, 'Mailing address selected', `${street}${city ? ', ' + city : ''} · ${source}`, actor);
        return { ok: true };
    }

    static async addNote(c0, p0, body, actor) {
        const [c, p] = checkKey(c0, p0);
        const text = String(body ?? '').trim().slice(0, 2000);
        if (text.length < 2) throw fail(400, 'Write the note first.');
        await parcelRow(c, p);
        await pool.query('INSERT INTO crm.skip_notes (county_code, parcel_id, body, created_by) VALUES ($1,$2,$3,$4)', [c, p, text, actor]);
        await log(c, p, 'Case note saved', text.slice(0, 160), actor);
        return { ok: true };
    }

    static async queue() {
        const traced = new Set((await tracedSet()).map(t => keyOf(t.county_code, t.parcel_id)));
        const { rows } = await pool.query(`SELECT q.county_code, q.parcel_id, q.added_by, q.added_at, q.done_at, cp.address_line1, cp.city, cp.postal_code, cp.owner_name, cp.owner_mailing, cp.score, cp.signals
            FROM crm.skip_queue q LEFT JOIN intel.county_parcels cp USING (county_code, parcel_id) ORDER BY q.added_at DESC LIMIT 500`);
        const items = rows.map(r => ({ ...listRow(r), addedBy: r.added_by, addedAt: r.added_at, done: !!r.done_at || traced.has(keyOf(r.county_code, r.parcel_id)), doneAt: r.done_at }));
        return { waiting: items.filter(x => !x.done), done: items.filter(x => x.done) };
    }

    static async enqueue(list, actor) {
        let added = 0;
        for (const it of (Array.isArray(list) ? list : []).slice(0, 50)) {
            const [c, p] = checkKey(it.county, it.parcel);
            const { rowCount } = await pool.query(`INSERT INTO crm.skip_queue (county_code, parcel_id, added_by) SELECT $1, $2, $3 WHERE EXISTS (SELECT 1 FROM intel.county_parcels WHERE county_code = $1 AND parcel_id = $2)
                ON CONFLICT (county_code, parcel_id) DO UPDATE SET done_at = NULL, added_by = EXCLUDED.added_by, added_at = now() WHERE crm.skip_queue.done_at IS NOT NULL`, [c, p, actor]);
            if (rowCount) { added++; await log(c, p, 'Added to trace queue', null, actor); }
        }
        return { added };
    }

    /** The ten top-ranked parcels in the ZIP with no phone or email on file and not already waiting. */
    static async enqueueUntraced(zip, actor) {
        const z = /^\d{5}$/.test(zip || '') ? zip : null;
        const traced = (await tracedSet()).map(t => keyOf(t.county_code, t.parcel_id));
        const { rows } = await pool.query(`SELECT county_code, parcel_id FROM intel.county_parcels cp WHERE on_roll AND excluded IS NULL AND ($1::text IS NULL OR postal_code = $1)
            AND NOT EXISTS (SELECT 1 FROM crm.skip_queue q WHERE q.county_code = cp.county_code AND q.parcel_id = cp.parcel_id AND q.done_at IS NULL)
            AND NOT (county_code || '|' || parcel_id = ANY($2)) ORDER BY score DESC LIMIT 10`, [z, traced]);
        return this.enqueue(rows.map(r => ({ county: r.county_code, parcel: r.parcel_id })), actor);
    }

    static async dequeue(c0, p0, actor) {
        const [c, p] = checkKey(c0, p0);
        const { rowCount } = await pool.query('DELETE FROM crm.skip_queue WHERE county_code = $1 AND parcel_id = $2 AND done_at IS NULL', [c, p]);
        if (rowCount) await log(c, p, 'Removed from trace queue', null, actor);
        return { ok: true };
    }

    /** CSV for BatchLeads: owner, property address and the tax-bill mailing address of every parcel waiting. */
    static async queueCsv(actor) {
        const { waiting } = await this.queue();
        if (!waiting.length) throw fail(400, 'The trace queue is empty.');
        const { rows } = await pool.query(`SELECT county_code, parcel_id, owner_name, owner_mailing, address_line1, city, postal_code FROM intel.county_parcels WHERE (county_code, parcel_id) IN (SELECT * FROM unnest($1::text[], $2::text[]))`,
            [waiting.map(w => w.county), waiting.map(w => w.parcel)]);
        const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const lines = [['First Name', 'Last Name', 'Owner (as on deed)', 'Property Address', 'Property City', 'Property State', 'Property Zip', 'Mailing Address', 'Mailing City', 'Mailing State', 'Mailing Zip', 'Parcel ID'].map(q).join(',')];
        for (const r of rows) {
            const n = deedNames(r.owner_name)[0] || {}, m = String(r.owner_mailing || '').replace(/^C\/O[^,]*,\s*/i, '').split(',').map(s => s.trim());
            const tail = m.length > 2 ? m.slice(-3) : ['', '', ''];
            lines.push([n.company ? '' : n.first, n.company ? '' : n.last, r.owner_name, r.address_line1, r.city, 'FL', r.postal_code, m.slice(0, Math.max(1, m.length - 3)).join(' '), tail[0], tail[1], tail[2], r.parcel_id].map(q).join(','));
        }
        await audit(pool, { actor, action: 'SKIP_QUEUE_EXPORTED', entityType: 'SKIP_TRACE_QUEUE', entityId: crypto.randomUUID(), diff: { count: rows.length } });
        return lines.join('\r\n') + '\r\n';
    }

    /** Reverse Skip: who in our records has this phone, email, website or profile, or this name. */
    static async reverse({ kind = 'Phone', value = '', first = '', last = '' } = {}) {
        const k = ['Phone', 'Email', 'Website', 'Social'].includes(kind) ? kind : 'Phone';
        const norm = normContact(k === 'Social' ? 'Other social' : k, value);
        const out = [];
        if (k === 'Phone' && norm.length && norm.length < 10) throw fail(400, 'Enter a 10-digit phone number.');
        if (norm.length >= 4) {
            const kinds = k === 'Social' ? ['Facebook', 'Instagram', 'LinkedIn', 'Other social'] : [k];
            const { rows } = await pool.query(`SELECT sc.county_code, sc.parcel_id, sc.person_key, sc.kind, sc.source, cp.address_line1, cp.owner_name FROM crm.skip_contacts sc
                LEFT JOIN intel.county_parcels cp USING (county_code, parcel_id) WHERE sc.removed_at IS NULL AND sc.norm = $1 AND sc.kind = ANY($2) LIMIT 50`, [norm, kinds]);
            for (const r of rows) out.push({ county: r.county_code, parcel: r.parcel_id, key: r.person_key, name: null, street: title(r.address_line1), owner: (deedNames(r.owner_name)[0] || {}).name, match: `${r.kind} · ${r.source}`, exact: true });
            if (k === 'Phone' || k === 'Email') {
                const { rows: pe } = await pool.query(k === 'Phone'
                    ? `SELECT DISTINCT ON (pe.person_id) pe.person_id, pe.full_name, cp.county_code, cp.parcel_id, cp.address_line1 FROM core.people pe
                        LEFT JOIN core.leads l ON l.person_id = pe.person_id LEFT JOIN core.properties pr ON pr.property_id = l.property_id LEFT JOIN intel.county_parcels cp ON cp.parcel_id = pr.parcel_raw
                       WHERE right(regexp_replace(coalesce(pe.primary_phone, ''), '\\D', '', 'g'), 10) = $1 OR pe.phones::text LIKE '%' || $1 || '%' LIMIT 50`
                    : `SELECT DISTINCT ON (pe.person_id) pe.person_id, pe.full_name, cp.county_code, cp.parcel_id, cp.address_line1 FROM core.people pe
                        LEFT JOIN core.leads l ON l.person_id = pe.person_id LEFT JOIN core.properties pr ON pr.property_id = l.property_id LEFT JOIN intel.county_parcels cp ON cp.parcel_id = pr.parcel_raw
                       WHERE lower(pe.primary_email) = $1 OR lower(pe.emails::text) LIKE '%"' || $1 || '"%' LIMIT 50`, [norm]);
                for (const r of pe) out.push({ county: r.county_code, parcel: r.parcel_id, key: null, name: title(r.full_name), street: title(r.address_line1) || 'No property linked', match: `${k} · Seller lead`, exact: true, personId: r.person_id });
            }
        }
        const f = clean(first, 40).toUpperCase().replace(/[^A-Z' -]/g, ''), l = clean(last, 40).toUpperCase().replace(/[^A-Z' -]/g, '');
        if (k === 'Social' && f.length >= 2 && l.length >= 2) {
            const { rows } = await pool.query(`SELECT county_code, parcel_id, owner_name, address_line1 FROM intel.county_parcels WHERE on_roll AND owner_name LIKE $1 ORDER BY score DESC LIMIT 30`, [`${l} ${f}%`]);
            for (const r of rows) out.push({ county: r.county_code, parcel: r.parcel_id, key: 'owner', name: (deedNames(r.owner_name)[0] || {}).name, street: title(r.address_line1), match: 'Name on deed', exact: false });
            const { rows: sp } = await pool.query(`SELECT person_id, county_code, parcel_id, full_name FROM crm.skip_people WHERE upper(full_name) LIKE $1 LIMIT 20`, [`%${f}%${l}%`]);
            for (const r of sp) out.push({ county: r.county_code, parcel: r.parcel_id, key: 'add:' + r.person_id, name: r.full_name, street: '', match: 'Name in a property file', exact: false });
        }
        const seen = new Set();
        return out.filter(x => { const id = [x.county, x.parcel, x.key, x.name, x.personId].join('|'); if (seen.has(id)) return false; seen.add(id); return true; }).sort((a, b) => Number(b.exact) - Number(a.exact)).slice(0, 50);
    }

    /** People directory: seller-lead contacts and everyone the team added to a file. */
    static async directory(q = '', page = 0) {
        const term = clean(q, 60).toLowerCase(), off = Math.max(0, Number(page) || 0) * PAGE;
        const { rows } = await pool.query(`
            SELECT * FROM (
              SELECT DISTINCT ON (pe.person_id) pe.full_name AS name, 'Seller lead' AS role, cp.county_code, cp.parcel_id, cp.address_line1, NULL::text AS key,
                     (coalesce(pe.primary_phone, '') <> '') AS phone, (coalesce(pe.primary_email, '') <> '') AS email, 'Documented' AS status
                FROM core.people pe JOIN core.leads l ON l.person_id = pe.person_id LEFT JOIN core.properties pr ON pr.property_id = l.property_id
                LEFT JOIN intel.county_parcels cp ON cp.parcel_id = pr.parcel_raw
              UNION ALL
              SELECT sp.full_name, sp.relation, sp.county_code, sp.parcel_id, cp.address_line1, 'add:' || sp.person_id, false, false,
                     coalesce((SELECT status FROM crm.skip_decisions d WHERE d.county_code = sp.county_code AND d.parcel_id = sp.parcel_id AND d.person_key = 'add:' || sp.person_id ORDER BY created_at DESC, id DESC LIMIT 1), 'Pending')
                FROM crm.skip_people sp LEFT JOIN intel.county_parcels cp ON cp.county_code = sp.county_code AND cp.parcel_id = sp.parcel_id
            ) x WHERE status <> 'Rejected' AND ($1 = '' OR lower(name) LIKE '%' || $1 || '%' OR lower(coalesce(address_line1, '')) LIKE '%' || $1 || '%') ORDER BY name`, [term]);
        return { total: rows.length, page: off / PAGE, size: PAGE, rows: rows.slice(off, off + PAGE).map(r => ({ name: title(r.name), role: r.role, county: r.county_code, parcel: r.parcel_id, street: title(r.address_line1), key: r.key, phone: r.phone, email: r.email, status: r.status })) };
    }

    static async reviews() {
        const rows = (await pendingPeople()).filter(x => x.status === 'Pending');
        return rows.map(r => ({ county: r.county_code, parcel: r.parcel_id, key: 'add:' + r.person_id, name: r.full_name, role: r.relation, source: r.source, street: title(r.address_line1) }));
    }

    static async events() {
        const { rows } = await pool.query(`SELECT e.county_code, e.parcel_id, e.action, e.detail, e.actor, e.created_at, cp.address_line1 FROM crm.skip_events e
            LEFT JOIN intel.county_parcels cp USING (county_code, parcel_id) ORDER BY e.created_at DESC LIMIT 100`);
        return rows.map(r => ({ county: r.county_code, parcel: r.parcel_id, action: r.action, detail: r.detail, actor: r.actor, at: r.created_at, street: title(r.address_line1) }));
    }

    static async sources() {
        const [{ rows: pulls }, { rows: [lead] }, { rows: [team] }] = await Promise.all([
            pool.query(`SELECT DISTINCT ON (p.county_code) p.county_code, c.county_name, p.finished_at, p.rows_read FROM intel.county_pulls p LEFT JOIN ref.counties c USING (county_code) WHERE p.status = 'DONE' ORDER BY p.county_code, p.finished_at DESC`),
            pool.query(`SELECT count(DISTINCT pe.person_id)::int AS people, count(*) FILTER (WHERE coalesce(pe.primary_phone, '') <> '')::int AS phones FROM core.people pe JOIN core.leads l ON l.person_id = pe.person_id`),
            pool.query(`SELECT (SELECT count(*) FROM crm.skip_people)::int AS people, (SELECT count(*) FROM crm.skip_contacts WHERE removed_at IS NULL)::int AS contacts, (SELECT count(*) FROM crm.skip_decisions)::int AS decisions`)
        ]);
        return { pulls, lead, team };
    }
}
