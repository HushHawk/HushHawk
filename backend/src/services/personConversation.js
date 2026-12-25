import { pool } from '../store/pgClient.js';
import { PodioSyncService } from './podioSyncService.js';

/**
 * One person, every channel: finds the property a conversation is about (from the addresses in its messages, matched to the
 * county roll) and the right email thread or text thread for a reply, so the Email and Text panels each answer in their own channel.
 */
const SUFFIX = { STREET: 'ST', ST: 'ST', AVENUE: 'AVE', AVE: 'AVE', ROAD: 'RD', RD: 'RD', DRIVE: 'DR', DR: 'DR', LANE: 'LN', LN: 'LN', COURT: 'CT', CT: 'CT',
    BOULEVARD: 'BLVD', BLVD: 'BLVD', PLACE: 'PL', PL: 'PL', CIRCLE: 'CIR', CIR: 'CIR', TERRACE: 'TER', TER: 'TER', PARKWAY: 'PKWY', PKWY: 'PKWY', TRAIL: 'TRL', TRL: 'TRL',
    HIGHWAY: 'HWY', HWY: 'HWY', WAY: 'WAY' };
const DIR = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W' };
const ADDRESS = /\b(\d{1,6})\s+((?:[A-Za-z0-9']+\.?\s+){1,4}?)(Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Court|Ct|Boulevard|Blvd|Place|Pl|Circle|Cir|Terrace|Ter|Parkway|Pkwy|Trail|Trl|Highway|Hwy|Way)\b\.?([^\n\d]{0,40}?\b(3\d{4})\b)?/gi;
const digits10 = v => String(v || '').replace(/\D/g, '').slice(-10);

/** "4038 Lockhart Drive" → "4038 LOCKHART DR", the way the county roll writes it. */
export function normalizeStreet(num, words, suffix) {
    const mid = String(words).replace(/\./g, '').trim().split(/\s+/).filter(Boolean).map(w => DIR[w.toUpperCase()] || w.toUpperCase());
    return [num, ...mid, SUFFIX[String(suffix).toUpperCase()] || String(suffix).toUpperCase()].join(' ');
}

/** Street addresses in the texts, newest text first, each once. A ZIP written right after the street is kept with it. */
export function findAddresses(texts) {
    const seen = new Map();
    for (const text of texts) {
        for (const m of String(text || '').matchAll(ADDRESS)) {
            const street = normalizeStreet(m[1], m[2], m[3]);
            if (!seen.has(street)) seen.set(street, { street, zip: m[5] || '' });
            else if (!seen.get(street).zip && m[5]) seen.get(street).zip = m[5];
        }
    }
    return [...seen.values()];
}

const mapsUrl = p => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${p.address}, ${p.city || ''} FL ${p.zip || ''}`.replace(/\s+/g, ' ').trim());

/** The parcel for one street. Two parcels with the same street in different ZIPs and no ZIP to tell them apart is no match. */
export async function lookupParcel({ street, zip = '' }, db = pool) {
    const { rows } = await db.query(
        `SELECT parcel_id, address_line1, city, postal_code, living_area, bedrooms, bathrooms, year_built FROM intel.county_parcels
         WHERE address_line1 = $1 AND ($2 = '' OR postal_code LIKE $2 || '%') ORDER BY (county_code = 'DUV') DESC LIMIT 5`, [street, zip]);
    if (!rows.length || new Set(rows.map(r => String(r.postal_code || '').slice(0, 5))).size > 1) return null;
    const r = rows[0], num = v => (v == null || v === '' ? null : Number(v));
    const p = { address: r.address_line1, city: r.city || '', zip: String(r.postal_code || '').slice(0, 5), parcelId: r.parcel_id, livingArea: num(r.living_area), beds: num(r.bedrooms), baths: num(r.bathrooms), yearBuilt: num(r.year_built) };
    return { ...p, mapsUrl: mapsUrl(p) };
}

/** The property for a person's conversations: the linked address first, then addresses in their messages, newest first. */
export async function propertyFor(threadIds, pick = '', db = pool) {
    const ids = [...new Set((threadIds || []).map(String).filter(Boolean))].slice(0, 20);
    if (!ids.length) return { property: null, options: [] };
    const [{ rows: threads }, { rows: msgs }] = await Promise.all([
        db.query('SELECT property_address FROM core.conversation_desk_threads WHERE id = ANY($1)', [ids]),
        db.query('SELECT content FROM core.conversation_desk_messages WHERE thread_id = ANY($1) ORDER BY sent_at DESC LIMIT 400', [ids])
    ]);
    const found = findAddresses([...threads.map(t => t.property_address), ...msgs.map(m => m.content)]).slice(0, 10);
    const options = [];
    for (const a of found) { const p = await lookupParcel(a, db); if (p && !options.some(o => o.parcelId === p.parcelId)) options.push(p); }
    const want = String(pick || '').trim().toUpperCase();
    return { property: options.find(o => want && (o.address === want || o.parcelId === pick)) || options[0] || null, options };
}

/** The Contacts record for a phone or email, so a person's email and phone are known together. */
export async function personContact({ email = '', phone = '' }, db = pool) {
    const e = String(email || '').trim().toLowerCase(), p = digits10(phone);
    if (!e && !p) return null;
    const { rows: [c] } = await db.query(
        `SELECT id, seller_name, company, phone, phone2, email, email2 FROM crm.seller_contacts
         WHERE ($1 <> '' AND (lower(email) = $1 OR lower(email2) = $1))
            OR ($2 <> '' AND (right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = $2 OR right(regexp_replace(coalesce(phone2, ''), '\\D', '', 'g'), 10) = $2))
         ORDER BY created_at DESC LIMIT 1`, [e, p]);
    return c || null;
}

/** Where a reply in this channel belongs: the person's own email thread or text thread, made if they have none yet. */
export async function channelThread(channel, to, base, { create = true } = {}, db = pool) {
    const email = channel === 'email';
    const { rows: [hit] } = await db.query(email
        ? `SELECT id FROM core.conversation_desk_threads WHERE lower(contact_email) = lower($1) AND platform_id IN ('email', 'gmail') ORDER BY last_message_at DESC NULLS LAST LIMIT 1`
        : `SELECT id FROM core.conversation_desk_threads WHERE right(regexp_replace(coalesce(contact_phone, ''), '\\D', '', 'g'), 10) = $1 AND platform_id NOT IN ('email', 'gmail') ORDER BY last_message_at DESC NULLS LAST LIMIT 1`,
    [email ? to : digits10(to)]);
    if (hit) return hit.id;
    if (!create) return null;
    const id = PodioSyncService.threadIdFor(email ? String(to).trim().toLowerCase() : String(to).replace(/\D/g, ''));
    await PodioSyncService.ensureMessagePlatforms();
    await db.query(
        `INSERT INTO core.conversation_desk_threads (id, platform_id, contact_name, contact_phone, contact_email, property_id, property_address, property_city, property_state, status, unread_count, last_message_preview, last_message_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, '', '', 'Active', 0, '', now(), now(), now()) ON CONFLICT (id) DO NOTHING`,
        [id, email ? 'email' : 'podio', base.contact_name || to, email ? base.contact_phone || null : to, email ? to : base.contact_email || null, base.property_id || null, base.property_address || '']);
    return id;
}

/** True when what the person saw on screen ("To: …") is where the message is really going. */
export function sameRecipient(expected, to) {
    const a = String(expected || '').trim(), b = String(to || '').trim();
    if (!a) return true;
    if (a.includes('@') || b.includes('@')) return a.toLowerCase() === b.toLowerCase();
    return digits10(a) !== '' && digits10(a) === digits10(b);
}

/** What the panels show on their "From" line: the mailbox and the number replies really go out from. */
export function senders() {
    const email = process.env.SENDGRID_FROM_EMAIL || (String(process.env.SMTP_USER || '').includes('@') ? process.env.SMTP_USER : '') || process.env.PODIO_OUTBOUND_EMAIL || PodioSyncService.OUTBOUND_EMAIL || '';
    const text = process.env.TWILIO_PHONE_NUMBER || process.env.PODIO_OUTBOUND_PHONE || '';
    return { email: email || 'Company mailbox (through Podio)', text: text || 'Main line (smrtPhone through Podio)' };
}

/**
 * Contact recognition (Dec 24 notes, item 21): phones, emails, links, companies and addresses written in the person's own
 * messages, checked against Contacts. A value already on their record is skipped; one that belongs to another contact is
 * flagged for review instead of being added, so a profile is never duplicated or mixed up.
 */
const COMPANY = /\b([A-Z][\w&'.-]*(?:\s+[A-Z][\w&'.-]*){0,4}\s+(?:LLC|L\.L\.C\.|Inc\.?|Corp\.?|Co\.|Company|Construction|Realty|Properties|Homes|Group|Title|Law|Lending|Mortgage|Investments|Holdings|Roofing|Contracting))\b/g;
export function extractDetails(texts) {
    const out = { phone: new Set(), email: new Set(), link: new Set(), company: new Set() };
    for (const raw of texts) {
        const t = String(raw || '');
        for (const m of t.matchAll(/(?:\+?1[\s.-]?)?\(?\b(\d{3})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})\b/g)) out.phone.add(`(${m[1]}) ${m[2]}-${m[3]}`);
        for (const m of t.matchAll(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g)) out.email.add(m[0].toLowerCase());
        for (const m of t.matchAll(/https?:\/\/[^\s<>"')]+/g)) out.link.add(m[0].replace(/[.,;:]+$/, ''));
        for (const m of t.matchAll(COMPANY)) out.company.add(m[1].trim());
    }
    return { phones: [...out.phone], emails: [...out.email], links: [...out.link].slice(0, 10), companies: [...out.company].slice(0, 5), addresses: findAddresses(texts).map(a => a.street).slice(0, 5) };
}

export async function detailsFor(threadIds, db = pool) {
    const ids = [...new Set((threadIds || []).map(String).filter(Boolean))].slice(0, 20);
    if (!ids.length) return { contact: null, found: [] };
    const [{ rows: threads }, { rows: msgs }] = await Promise.all([
        db.query('SELECT contact_email, contact_phone FROM core.conversation_desk_threads WHERE id = ANY($1)', [ids]),
        db.query(`SELECT content FROM core.conversation_desk_messages WHERE thread_id = ANY($1) AND sender_type = 'lead' ORDER BY sent_at DESC LIMIT 200`, [ids])
    ]);
    let contact = null;
    for (const t of threads) { contact = await personContact({ email: t.contact_email, phone: t.contact_phone }, db); if (contact) break; }
    const own = { phones: new Set([...threads.map(t => digits10(t.contact_phone)), digits10(contact?.phone), digits10(contact?.phone2)].filter(Boolean)),
        emails: new Set([...threads.map(t => String(t.contact_email || '').toLowerCase()), String(contact?.email || '').toLowerCase(), String(contact?.email2 || '').toLowerCase()].filter(Boolean)) };
    const ourLines = new Set([process.env.PODIO_OUTBOUND_PHONE, process.env.TWILIO_PHONE_NUMBER].map(digits10).filter(Boolean));
    const ourMail = new Set([process.env.PODIO_OUTBOUND_EMAIL, process.env.SENDGRID_FROM_EMAIL].filter(Boolean).map(e => e.toLowerCase()));
    const d = extractDetails(msgs.map(m => m.content)), found = [];
    for (const p of d.phones) {
        const k = digits10(p); if (own.phones.has(k) || ourLines.has(k)) continue;
        const other = await personContact({ phone: p }, db);
        found.push({ kind: 'phone', value: p, status: other ? 'other-contact' : 'new', otherName: other?.seller_name || '' });
    }
    for (const e of d.emails) {
        if (own.emails.has(e) || ourMail.has(e) || /no-?reply|notifications?@|mailer-daemon/i.test(e)) continue;
        const other = await personContact({ email: e }, db);
        found.push({ kind: 'email', value: e, status: other ? 'other-contact' : 'new', otherName: other?.seller_name || '' });
    }
    for (const c of d.companies) if (!contact?.company || contact.company.toLowerCase() !== c.toLowerCase()) found.push({ kind: 'company', value: c, status: 'new' });
    for (const a of d.addresses) found.push({ kind: 'address', value: a, status: 'info' });
    for (const l of d.links) found.push({ kind: 'link', value: l, status: 'info' });
    return { contact: contact ? { id: contact.id, name: contact.seller_name, phone2: contact.phone2 || '', email2: contact.email2 || '', company: contact.company || '' } : null, found: found.slice(0, 20) };
}
