import { Router } from 'express';
import crypto from 'node:crypto';
import { pool, audit } from '../store/pgClient.js';
import { db } from '../store/database.js';
import { actorName } from '../middleware/auth.js';
import { teamMembers } from '../services/teamDirectory.js';
import { RentService } from '../services/rentService.js';
import { isAutomatedSender } from '../services/leadClassifierService.js';
import { inviteFile } from '../services/appointmentService.js';

/** Pick-from-a-list lookups used by the Calendar, Video Meetings, Follow-Ups and the Deal Analyzer. */
export const lookupRouter = Router();

const like = q => `%${q.replace(/[\\%_]/g, m => `\\${m}`)}%`;
const street = a => String(a || '').split(',')[0].trim().toLowerCase().replace(/\s+/g, ' ');
const digits = v => String(v || '').replace(/\D/g, '').slice(-10);
const mail = v => (String(v || '').includes('@') ? String(v).trim() : '');
const title = s => String(s || '').toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(Nw|Ne|Sw|Se)\b/g, d => d.toUpperCase());

/** Contacts, sellers on deals, people on leads and people we have a conversation with as one list; the same person found in several places is one entry. */
async function findContacts({ q = null, address = null, propertyId = null, limit = 12 }) {
    const params = [q ? like(q) : null, address ? street(address) : null, propertyId, q && digits(q).length >= 4 ? `%${digits(q)}%` : null];
    const line = col => `lower(regexp_replace(trim(split_part(coalesce(${col}, ''), ',', 1)), '\\s+', ' ', 'g'))`;
    const tel = col => `regexp_replace(coalesce(${col}, ''), '\\D', '', 'g')`;
    const [contacts, people, deals, talks] = await Promise.all([
        pool.query(`SELECT id, seller_name AS name, phone, email, property_address AS address, contact_type AS type FROM crm.seller_contacts
            WHERE ($1::text IS NOT NULL AND (seller_name ILIKE $1 OR email ILIKE $1 OR property_address ILIKE $1)) OR ($4::text IS NOT NULL AND ${tel('phone')} LIKE $4)
               OR ($2::text IS NOT NULL AND ${line('property_address')} = $2) OR ($3::uuid IS NOT NULL AND ${line('property_address')} = (SELECT ${line('address_line1')} FROM core.properties WHERE property_id = $3)) ORDER BY updated_at DESC LIMIT 25`, params),
        pool.query(`SELECT pe.person_id, pe.full_name AS name, pe.primary_phone AS phone, pe.primary_email AS email, pe.phones, pe.emails, l.lead_id, p.property_id, concat_ws(', ', p.address_line1, p.city) AS address, pe.is_suppressed
            FROM core.people pe LEFT JOIN LATERAL (SELECT lead_id, property_id, lead_kind FROM core.leads WHERE person_id = pe.person_id ORDER BY (property_id IS NULL), created_at DESC LIMIT 1) l ON TRUE LEFT JOIN core.properties p ON p.property_id = l.property_id
            WHERE coalesce(l.lead_kind, '') NOT IN ('AUTOMATED', 'INTERNAL') AND (($1::text IS NOT NULL AND (pe.full_name ILIKE $1 OR pe.primary_email ILIKE $1 OR p.address_line1 ILIKE $1)) OR ($4::text IS NOT NULL AND ${tel('pe.primary_phone')} LIKE $4)
               OR ($2::text IS NOT NULL AND ${line('p.address_line1')} = $2) OR ($3::uuid IS NOT NULL AND p.property_id = $3)) ORDER BY pe.updated_at DESC LIMIT 25`, params),
        pool.query(`SELECT id, seller AS name, phone, email, property_id, concat_ws(', ', address, city) AS address FROM crm.deal_funnel
            WHERE coalesce(seller, '') <> '' AND (($1::text IS NOT NULL AND (seller ILIKE $1 OR email ILIKE $1 OR address ILIKE $1)) OR ($4::text IS NOT NULL AND ${tel('phone')} LIKE $4)
               OR ($2::text IS NOT NULL AND ${line('address')} = $2) OR ($3::uuid IS NOT NULL AND property_id = $3)) ORDER BY updated_at DESC LIMIT 25`, params),
        pool.query(`SELECT id, contact_name AS name, contact_phone AS phone, contact_email AS email, property_id, property_address AS address FROM core.conversation_desk_threads
            WHERE (coalesce(contact_phone, '') <> '' OR coalesce(contact_email, '') <> '') AND (($1::text IS NOT NULL AND (contact_name ILIKE $1 OR contact_email ILIKE $1 OR property_address ILIKE $1)) OR ($4::text IS NOT NULL AND ${tel('contact_phone')} LIKE $4)
               OR ($2::text IS NOT NULL AND ${line('property_address')} = $2) OR ($3::uuid IS NOT NULL AND property_id = $3)) ORDER BY last_message_at DESC LIMIT 25`, params)
    ]);
    const out = [];
    const add = row => {
        const name = String(row.name || '').trim(); if (!name || name === '—') return;
        const phones = row.phones.filter(p => digits(p.number).length === 10), emails = row.emails.filter(Boolean), at = street(row.address);
        const same = out.find(o => o.name.toLowerCase() === name.toLowerCase() && ((at && street(o.address) === at) || o.phones.some(p => phones.some(x => digits(x.number) === digits(p.number))) || o.emails.some(e => emails.some(x => x.toLowerCase() === e.toLowerCase())) || !at || !o.address));
        const target = same || { name, phones: [], emails: [], address: '', propertyId: null, contactId: null, personId: null, dealId: null, leadId: null, doNotContact: false, type: '' };
        for (const p of phones) if (!target.phones.some(x => digits(x.number) === digits(p.number))) target.phones.push(p);
        for (const e of emails) if (!target.emails.some(x => x.toLowerCase() === e.toLowerCase())) target.emails.push(e);
        target.address ||= row.address || ''; target.propertyId ||= row.propertyId || null; target.type ||= row.type || '';
        for (const k of ['contactId', 'personId', 'dealId', 'leadId', 'threadId']) target[k] ||= row[k] || null;
        target.doNotContact ||= Boolean(row.doNotContact);
        if (!same) out.push(target);
    };
    people.rows.forEach(r => add({ name: r.name, address: r.address, propertyId: r.property_id, personId: r.person_id, leadId: r.lead_id, doNotContact: r.is_suppressed,
        phones: [{ number: r.phone || '', source: 'On file' }, ...(Array.isArray(r.phones) ? r.phones : []).map(x => ({ number: typeof x === 'string' ? x : x?.formatted || x?.raw || x?.number || '', source: ['Skip trace', x?.type].filter(Boolean).join(' · ') }))],
        emails: [mail(r.email), ...(Array.isArray(r.emails) ? r.emails : []).map(x => mail(typeof x === 'string' ? x : x?.address || x?.email))] }));
    contacts.rows.filter(r => r.phone || !isAutomatedSender(r.email)).forEach(r => add({ name: r.name, address: r.address, contactId: r.id, type: r.type, phones: [{ number: r.phone || '', source: 'Contacts' }], emails: [mail(r.email)] }));
    deals.rows.forEach(r => add({ name: r.name, address: r.address, propertyId: r.property_id, dealId: r.id, phones: [{ number: r.phone || '', source: 'Contract' }], emails: [mail(r.email)] }));
    talks.rows.filter(r => !isAutomatedSender(r.email) && !/^(unknown|lead contact|\+?[\d\s().-]+$)/i.test(r.name)).forEach(r => add({ name: r.name, address: /^\d/.test(r.address || '') ? r.address : '', propertyId: r.property_id, threadId: r.id, phones: [{ number: r.phone || '', source: 'Conversation' }], emails: [mail(r.email)] }));
    // While typing a name: names that start with it, then a later word that does, then matches inside a name, then email or address only.
    if (q) { const w = q.toLowerCase(), rank = c => { const n = c.name.toLowerCase(); return n.startsWith(w) ? 0 : n.includes(' ' + w) ? 1 : n.includes(w) ? 2 : 3; }; out.sort((a, b) => rank(a) - rank(b)); }
    return out.slice(0, limit).map(c => ({ ...c, key: c.contactId || c.personId || c.dealId || c.threadId || c.name, email: c.emails[0] || '', phone: c.phones[0]?.number || '' }));
}

lookupRouter.get('/team-members', async (req, res) => {
    try {
        const me = actorName(req), members = await teamMembers(me);
        res.json({ me, members: members.map(m => ({ name: m.name, email: m.email || '', phone: m.phone || '', shared: Boolean(m.shared) })) });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

lookupRouter.get('/lookup/contacts', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim(), address = String(req.query.address || '').trim(), propertyId = /^[0-9a-f-]{36}$/i.test(String(req.query.propertyId || '')) ? req.query.propertyId : null;
        if (q.length < 2 && !address && !propertyId) return res.json({ contacts: [] });
        res.json({ contacts: await findContacts({ q: q.length >= 2 ? q : null, address: address || null, propertyId }) });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

/** Addresses while typing: registered properties first, then contracts, then every county parcel. Each comes with its seller when we know one. */
lookupRouter.get('/lookup/addresses', async (req, res) => {
    try {
        const q = String(req.query.q || '').trim().replace(/\s+/g, ' ');
        if (q.length < 3) return res.json({ addresses: [] });
        const [props, deals, parcels] = await Promise.all([
            pool.query(`SELECT property_id, address_line1, city, state_code, postal_code, metadata->>'county_owner_of_record' AS owner FROM core.properties WHERE address_line1 ILIKE $1 ORDER BY (address_line1 ILIKE $2) DESC, updated_at DESC LIMIT 8`, [like(q), like(q).slice(1)]),
            pool.query(`SELECT property_id, address, city, state, zip FROM crm.deal_funnel WHERE address ILIKE $1 ORDER BY updated_at DESC LIMIT 6`, [like(q)]),
            /^\d/.test(q) ? pool.query(`SELECT address_line1, city, postal_code, property_id, owner_name AS owner FROM intel.county_parcels WHERE address_line1 LIKE $1 ORDER BY address_line1 LIMIT 8`, [like(q.toUpperCase()).slice(1)]) : { rows: [] }
        ]);
        const seen = new Set(), list = [];
        const add = (line, city, state, zip, propertyId, source, owner = '') => { const k = street(line); if (!k || seen.has(k)) return; seen.add(k); list.push({ line1: line, full: [line, city, [state || 'FL', zip].filter(Boolean).join(' ')].filter(Boolean).join(', '), propertyId: propertyId || null, source, owner: title(owner) }); };
        props.rows.forEach(r => add(r.address_line1, r.city, r.state_code, r.postal_code, r.property_id, 'Property', r.owner));
        deals.rows.forEach(r => add(r.address.split(',')[0], r.city, r.state, r.zip, r.property_id, 'Contract'));
        parcels.rows.forEach(r => add(title(r.address_line1), title(r.city), 'FL', r.postal_code, r.property_id, 'County record', r.owner));
        const top = list.slice(0, 10);
        await Promise.all(top.map(async a => { a.sellers = await findContacts({ address: a.line1, propertyId: a.propertyId, limit: 5 });
            // Nobody on file yet: the owner on the county record is the seller, and an email typed for them is saved as a new contact.
            if (!a.sellers.length && a.owner) a.sellers = [{ key: 'owner', name: a.owner, type: 'Owner on record', ownerOnRecord: true, phones: [], emails: [], phone: '', email: '', address: a.full, propertyId: a.propertyId, contactId: null, personId: null, dealId: null, leadId: null, doNotContact: false }];
        }));
        res.json({ addresses: top });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

/** Saves an email address or phone number to the contact it belongs to; a name we do not know yet becomes a contact. */
lookupRouter.post('/lookup/contact', async (req, res) => {
    try {
        const b = req.body || {}, email = String(b.email || '').trim(), phone = String(b.phone || '').trim(), name = String(b.name || '').trim(), uuid = v => (/^[0-9a-f-]{36}$/i.test(String(v || '')) ? v : null);
        if (!email && !phone) return res.status(400).json({ error: 'Enter an email address or a phone number.' });
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ error: 'That email address is not valid.' });
        if (phone && digits(phone).length !== 10) return res.status(400).json({ error: 'Enter a 10-digit phone number.' });
        let saved = 0;
        if (b.contactId) saved += (await pool.query(`UPDATE crm.seller_contacts SET email = coalesce(nullif($2, ''), email), phone = coalesce(nullif($3, ''), phone), updated_at = now() WHERE id = $1`, [String(b.contactId), email, phone])).rowCount;
        if (uuid(b.personId)) saved += (await pool.query(`UPDATE core.people SET primary_email = coalesce(nullif($2, ''), primary_email), primary_phone = coalesce(nullif($3, ''), primary_phone), updated_at = now() WHERE person_id = $1`, [b.personId, email.toLowerCase(), phone])).rowCount;
        if (b.dealId) saved += (await pool.query(`UPDATE crm.deal_funnel SET email = coalesce(nullif(email, ''), nullif($2, '')), phone = coalesce(nullif(phone, ''), nullif($3, '')), updated_at = now() WHERE id = $1`, [String(b.dealId), email, phone])).rowCount;
        // A conversation that only had the email gets the phone number too, and the other way round.
        if (email && phone) await pool.query(`UPDATE core.conversation_desk_threads SET contact_phone = coalesce(nullif(contact_phone, ''), $2) WHERE lower(contact_email) = lower($1)`, [email, phone]);
        if (!saved) {
            if (!name) return res.status(400).json({ error: 'A name is required.' });
            await pool.query(`INSERT INTO crm.seller_contacts (id, seller_name, phone, email, property_address, contact_type) VALUES ($1, $2, $3, $4, $5, 'Seller')`, ['sel-' + crypto.randomUUID(), name, phone || null, email || null, String(b.address || '').trim() || null]);
        }
        await audit(pool, { actor: actorName(req), action: saved ? 'CONTACT_UPDATED' : 'CONTACT_CREATED', entityType: 'CONTACT', entityId: crypto.randomUUID(), diff: { name, fields: [email && 'email', phone && 'phone'].filter(Boolean) } });
        res.status(saved ? 200 : 201).json({ ok: true, created: !saved });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

lookupRouter.get('/properties/:propertyId/rent', async (req, res) => {
    try {
        if (!/^[0-9a-f-]{36}$/i.test(req.params.propertyId)) return res.status(400).json({ error: 'Invalid property.' });
        const { rows: [p] } = await pool.query('SELECT property_id, address_line1, city, state_code, postal_code, metadata FROM core.properties WHERE property_id = $1', [req.params.propertyId]);
        if (!p) return res.status(404).json({ error: 'Property not found.' });
        const n = (v, d) => { const x = Number(v); return x > 0 ? x : Number(d) || null; }, m = p.metadata || {};
        const kind = /multi|duplex/i.test(m.property_class || m.property_subtype || '') ? 'Multi-Family' : /condo/i.test(m.property_subtype || '') ? 'Condo' : /town/i.test(m.property_subtype || '') ? 'Townhouse' : 'Single Family';
        res.json(await RentService.forProperty({ id: p.property_id, address: p.address_line1, city: p.city, state: p.state_code, zip: p.postal_code, type: kind,
            beds: n(req.query.beds, m.bedrooms), baths: n(req.query.baths, m.bathrooms), sqft: n(req.query.sqft, m.living_area_sqft) }, { refresh: Boolean(req.query.refresh) }));
    } catch (err) { res.status(502).json({ error: `Rent data is unavailable right now: ${err.message}` }); }
});

/** Opened from the "Add it to your calendar" line of a client's email; the random token is the only key. */
lookupRouter.get('/track/invite/:token', (req, res) => {
    const event = /^[a-f0-9]{32}$/.test(req.params.token) ? db.data.crm.calendar_events.find(e => e.inviteToken === req.params.token) : null;
    if (!event) return res.status(404).send('This invitation is no longer available.');
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="appointment.ics"', 'Cache-Control': 'no-store' }).send(inviteFile(event));
});
