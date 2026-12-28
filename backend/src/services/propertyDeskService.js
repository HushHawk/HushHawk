/**
 * Properties page (Dec 28 layout from Alex's "HushHawk · Properties" prototype): the library, the property desk and the comparison board.
 * Everything here is real: the county record, deals, County Data watches, tasks, photos, cached comparable sales and rent, logged activity and
 * the team's due diligence findings. Nothing is estimated here; values the page shows as estimates come from the comps and rent services.
 */
import { pool, audit } from '../store/pgClient.js';
import { StorageService } from './storageService.js';

export const DESK_STATUSES = ['Research', 'Active deal', 'Watching'];
export const DILIGENCE = ['Recorded sale & date', 'Assessed value & tax year', 'Annual taxes & exemptions', 'Deed, title & lien review', 'Zoning & permitted use',
    'Flood zone & insurance', 'Roof, HVAC & permits', 'Occupancy & lease expiry', 'Contract rent & expenses', 'Condition & repair scope'];
const KINDS = ['Email', 'Text', 'Call', 'Note'];
const ID = /^[0-9a-f-]{36}$/i;
const fail = (status, message) => Object.assign(new Error(message), { status });
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const clean = (v, n = 200) => String(v ?? '').trim().slice(0, n);

/** Cached comparable-sale estimates and rents for every property, read once: { comps: id → { arv, count }, rent: id → rent, zip: zip → rent }. */
async function marketCache() {
    const { rows } = await pool.query(`SELECT key, value->'estimate'->>'arv' AS arv, value->'estimate'->>'count' AS n, value->>'rent' AS rent, updated_at
        FROM ops.kv_store WHERE key LIKE 'comps2:%' OR (key LIKE 'rent:%' AND key <> 'rent:zip-index') ORDER BY updated_at`);
    const comps = new Map(), rent = new Map();
    for (const r of rows) {
        if (r.key.startsWith('comps2:')) comps.set(r.key.slice(7), { arv: num(r.arv), count: num(r.n) || 0 });
        else if (num(r.rent)) rent.set(r.key.split(':')[1], num(r.rent));
    }
    const { rows: [z] } = await pool.query(`SELECT value->'zips' AS zips FROM ops.kv_store WHERE key = 'rent:zip-index'`);
    return { comps, rent, zip: z?.zips || {} };
}

const ROWS = `
    WITH deal AS (SELECT DISTINCT ON (property_id) property_id, arv, repairs, buy_price, milestone_index FROM crm.deal_funnel WHERE property_id IS NOT NULL ORDER BY property_id, updated_at DESC),
         task AS (SELECT linked_entity_id AS property_id, min(due_date) AS due, count(*)::int AS open FROM core.tasks
                  WHERE linked_entity_type = 'PROPERTY' AND NOT coalesce(is_completed, false) AND coalesce(status, '') NOT IN ('COMPLETED', 'DONE', 'CANCELLED') GROUP BY 1),
         photo AS (SELECT DISTINCT ON (property_id) property_id, id AS cover_id, count(*) OVER (PARTITION BY property_id)::int AS photos FROM core.property_photos ORDER BY property_id, photo_date DESC NULLS LAST, created_at DESC)
    SELECT p.property_id, p.address_line1, p.city, p.state_code, p.postal_code, p.parcel_raw, p.assessed_value, p.property_type, p.legal_description, p.metadata, p.created_at, p.updated_at,
           c.county_code, c.county_name, d.arv AS deal_arv, d.repairs AS deal_repairs, d.buy_price AS deal_price, d.milestone_index,
           coalesce(cardinality(s.watchers), 0) > 0 AS watched, f.property_id IS NOT NULL AS star, t.due, coalesce(t.open, 0) AS open_tasks,
           ph.cover_id, coalesce(ph.photos, 0) AS photos
    FROM core.properties p JOIN ref.counties c USING (county_id)
    LEFT JOIN deal d ON d.property_id = p.property_id LEFT JOIN ops.county_property_state s ON s.property_id = p.property_id
    LEFT JOIN crm.property_favorites f ON f.property_id = p.property_id AND f.reader = $1
    LEFT JOIN task t ON t.property_id = p.property_id LEFT JOIN photo ph ON ph.property_id = p.property_id`;

/** One library row: the fields every view of the page uses. */
function shape(r, market) {
    const m = r.metadata || {}, desk = m.desk || {}, comps = market.comps.get(r.property_id);
    const derived = r.milestone_index != null && r.milestone_index < 11 ? 'Active deal' : r.watched ? 'Watching' : 'Research';
    const asIs = num(desk.as_is) ?? num(r.assessed_value), repairs = num(desk.repairs) ?? (num(r.deal_repairs) || null);
    const arv = num(desk.arv) ?? (num(r.deal_arv) || null) ?? comps?.arv ?? null;
    const rent = market.rent.get(r.property_id) ?? num(market.zip[String(r.postal_code || '').slice(0, 5)]);
    return {
        id: r.property_id, street: r.address_line1 || '', city: r.city || '', state: r.state_code || 'FL', zip: String(r.postal_code || '').slice(0, 5), county: (r.county_name || '').replace(/ County$/, ''), countyCode: r.county_code,
        parcel: r.parcel_raw || '', owner: clean(desk.contact_name) || m.county_owner_of_record || '', countyOwner: m.county_owner_of_record || '',
        type: m.property_class || r.property_type || '', beds: num(m.bedrooms), baths: num(m.bathrooms), sqft: num(m.living_area_sqft), lot: num(m.lot_sqft), year: num(m.year_built),
        condition: desk.condition || m.condition || '', value: asIs, assessed: num(r.assessed_value), repairs, arv, arvSource: num(desk.arv) != null ? 'Team' : num(r.deal_arv) ? 'Deal' : comps?.arv ? 'Closed sales' : '',
        rent, rentSource: market.rent.has(r.property_id) ? 'Rentals' : rent ? 'ZIP index' : '', spread: arv != null && asIs != null && repairs != null ? arv - asIs - repairs : null,
        status: DESK_STATUSES.includes(desk.status) ? desk.status : derived, statusSet: DESK_STATUSES.includes(desk.status), star: r.star, due: r.due, openTasks: r.open_tasks,
        coverId: r.cover_id, photos: r.photos, diligence: desk.diligence || {}, phone: clean(desk.contact_phone, 40), email: clean(desk.contact_email, 120),
        created: r.created_at, updated: r.updated_at
    };
}

/** Texts, emails and calls about one property from every place the app records them, newest first. */
async function activity(id) {
    const match = `(x.property_id = $1 OR lower(regexp_replace(trim(split_part(x.property_address, ',', 1)), '\\s+', ' ', 'g')) = (SELECT lower(regexp_replace(trim(split_part(nullif(address_line1, ''), ',', 1)), '\\s+', ' ', 'g')) FROM core.properties WHERE property_id = $1))`;
    const q = (sql, label) => pool.query(sql, [id]).then(r => r.rows).catch(e => { console.error('[PropertyDesk]', label, e.message); return []; });
    const [own, calls, texts, emails, desk] = await Promise.all([
        q(`SELECT entry_id::text AS id, kind, coalesce(direction, 'Logged') AS dir, person, message AS msg, happened_at AS at, created_by AS by FROM crm.property_desk_entries WHERE property_id = $1`, 'entries'),
        q(`SELECT id, 'Call' AS kind, 'Outgoing' AS dir, contact_name AS person, coalesce(nullif(notes, ''), cadence_stage) AS msg, coalesce(last_call_at, updated_at) AS at FROM core.outreach_calls x
           WHERE ${match} AND (last_call_at IS NOT NULL OR status = 'COMPLETED')`, 'calls'),
        q(`SELECT id, 'Text' AS kind, CASE WHEN status = 'REPLIED' THEN 'Incoming' ELSE 'Outgoing' END AS dir, contact_name AS person,
                  CASE WHEN status = 'REPLIED' THEN coalesce(last_inbound_snippet, 'Replied') ELSE 'Text sent to ' || phone END AS msg, updated_at AS at FROM core.outreach_texts x
           WHERE ${match} AND status IN ('SENT', 'REPLIED')`, 'texts'),
        q(`SELECT id, 'Email' AS kind, 'Outgoing' AS dir, recipient_name AS person, subject || coalesce(' · ' || nullif(body_snippet, ''), '') AS msg, updated_at AS at FROM core.outreach_emails x
           WHERE ${match} AND status = 'SENT'`, 'emails'),
        q(`SELECT m.id, x.platform_id AS platform, CASE WHEN m.sender_type = 'lead' THEN 'Incoming' ELSE 'Outgoing' END AS dir, CASE WHEN m.sender_type = 'lead' THEN x.contact_name ELSE m.sender_name END AS person,
                  m.content AS msg, m.sent_at AS at FROM core.conversation_desk_messages m JOIN core.conversation_desk_threads x ON x.id = m.thread_id
           WHERE ${match} ORDER BY m.sent_at DESC LIMIT 60`, 'messages')
    ]);
    const kindOf = p => (/mail/i.test(p) ? 'Email' : /call|voice|phone/i.test(p) ? 'Call' : 'Text');
    const all = [...own.map(e => ({ ...e, source: 'Logged' })), ...calls.map(e => ({ ...e, source: 'Dialer' })), ...texts.map(e => ({ ...e, source: 'Texts' })), ...emails.map(e => ({ ...e, source: 'Email' })),
        ...desk.map(e => ({ ...e, kind: kindOf(e.platform || ''), source: e.platform ? e.platform[0].toUpperCase() + e.platform.slice(1) : 'Messages' }))];
    return all.filter(e => e.msg).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 80);
}

export class PropertyDeskService {
    /** Every property as a library row, newest change first. */
    static async library(reader) {
        const [market, { rows }] = await Promise.all([marketCache(), pool.query(`${ROWS} ORDER BY p.updated_at DESC NULLS LAST`, [reader])]);
        return { statuses: DESK_STATUSES, diligence: DILIGENCE, properties: rows.map(r => shape(r, market)) };
    }

    /** The desk for one property: its row, its logged and recorded activity, the next open follow-up and the team's notes. */
    static async desk(id, reader) {
        if (!ID.test(id)) throw fail(400, 'Invalid property.');
        const [market, { rows: [r] }] = await Promise.all([marketCache(), pool.query(`${ROWS} WHERE p.property_id = $2`, [reader, id])]);
        if (!r) throw fail(404, 'Property not found');
        const [logs, tasks] = await Promise.all([activity(id),
            pool.query(`SELECT task_id, title, due_date, priority, owner_id, status FROM core.tasks WHERE linked_entity_type = 'PROPERTY' AND linked_entity_id = $1
                AND NOT coalesce(is_completed, false) AND coalesce(status, '') NOT IN ('COMPLETED', 'DONE', 'CANCELLED') ORDER BY due_date NULLS LAST, created_at LIMIT 5`, [id]).then(x => x.rows)]);
        const m = r.metadata || {};
        return { property: { ...shape(r, market), legal: r.legal_description || null, mailing: m.owner_mailing || null, compsCount: market.comps.get(id)?.count || 0 },
            logs: logs.filter(l => l.kind !== 'Note'), notes: logs.filter(l => l.kind === 'Note'), task: tasks[0] || null, tasks, diligence: DILIGENCE, statuses: DESK_STATUSES };
    }

    /** Working numbers and the contact typed on the desk. An empty value clears that field. */
    static async save(id, body, actor) {
        if (!ID.test(id)) throw fail(400, 'Invalid property.');
        const set = {}, clear = [];
        const put = (k, v) => (v === null || v === '' ? clear.push(k) : (set[k] = v));
        if ('status' in body) { if (body.status && !DESK_STATUSES.includes(body.status)) throw fail(400, 'Choose a status from the list.'); put('status', body.status || null); }
        for (const k of ['as_is', 'repairs', 'arv']) if (k in body) {
            const raw = String(body[k] ?? '').replace(/[$,\s]/g, '');
            if (raw === '') { clear.push(k); continue; }
            const n = Number(raw); if (!Number.isFinite(n) || n < 0 || n > 1e10) throw fail(400, `Enter a valid amount for ${k.replace('_', '-')}.`); set[k] = Math.round(n);
        }
        if ('condition' in body) put('condition', clean(body.condition, 40));
        if ('contact_name' in body) put('contact_name', clean(body.contact_name, 120));
        if ('contact_phone' in body) { const v = clean(body.contact_phone, 40); if (v && v.replace(/\D/g, '').length < 7) throw fail(400, 'Enter a full phone number.'); put('contact_phone', v); }
        if ('contact_email' in body) { const v = clean(body.contact_email, 120); if (v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw fail(400, 'Enter a valid email address.'); put('contact_email', v); }
        if (!Object.keys(set).length && !clear.length) throw fail(400, 'Nothing to save.');
        const { rows: [row] } = await pool.query(`UPDATE core.properties SET metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{desk}', (coalesce(metadata->'desk', '{}'::jsonb) || $2::jsonb) - $3::text[]), updated_at = now()
            WHERE property_id = $1 RETURNING metadata->'desk' AS desk`, [id, JSON.stringify(set), clear]);
        if (!row) throw fail(404, 'Property not found');
        await audit(pool, { actor, action: 'PROPERTY_DESK_UPDATED', entityType: 'PROPERTY', entityId: id, diff: { set, cleared: clear } });
        return row.desk;
    }

    /** The ten due diligence findings. Each keeps who entered it and when; blank means unverified. */
    static async diligence(id, body, actor) {
        if (!ID.test(id)) throw fail(400, 'Invalid property.');
        const { rows: [p] } = await pool.query(`SELECT metadata->'desk'->'diligence' AS d FROM core.properties WHERE property_id = $1`, [id]);
        if (!p) throw fail(404, 'Property not found');
        const before = p.d || {}, out = {}, now = new Date().toISOString();
        DILIGENCE.forEach((_, i) => {
            const k = 'c' + i, v = clean(body?.[k], 160), old = before[k];
            if (!v) return;
            out[k] = old && old.value === v ? old : { value: v, by: actor, at: now };
        });
        await pool.query(`UPDATE core.properties SET metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{desk}', coalesce(metadata->'desk', '{}'::jsonb) || jsonb_build_object('diligence', $2::jsonb)), updated_at = now() WHERE property_id = $1`, [id, JSON.stringify(out)]);
        await audit(pool, { actor, action: 'PROPERTY_DILIGENCE_UPDATED', entityType: 'PROPERTY', entityId: id, diff: { filled: Object.keys(out) } });
        return out;
    }

    /** A call, text, email or note the team logs by hand. */
    static async addEntry(id, b, actor) {
        if (!ID.test(id)) throw fail(400, 'Invalid property.');
        const kind = KINDS.includes(b?.kind) ? b.kind : null, msg = clean(b?.message, 8000);
        if (!kind) throw fail(400, 'Choose Email, Text, Call or Note.');
        if (!msg) throw fail(400, 'Write the message or summary.');
        const at = b.happened_at ? new Date(b.happened_at) : new Date();
        if (Number.isNaN(at.getTime()) || at > new Date(Date.now() + 5 * 60000)) throw fail(400, 'Enter a date and time that has passed.');
        const dir = kind === 'Note' ? null : ['Incoming', 'Outgoing', 'Logged'].includes(b.direction) ? b.direction : 'Logged';
        const { rows: [e] } = await pool.query(`INSERT INTO crm.property_desk_entries (property_id, kind, direction, person, message, happened_at, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING entry_id::text AS id, kind, coalesce(direction, 'Logged') AS dir, person, message AS msg, happened_at AS at, created_by AS by`, [id, kind, dir, clean(b.person, 120) || null, msg, at, actor]);
        return { ...e, source: 'Logged' };
    }

    static async setFavorite(id, reader, star) {
        if (!ID.test(id)) throw fail(400, 'Invalid property.');
        if (star) await pool.query(`INSERT INTO crm.property_favorites (reader, property_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [reader, id]);
        else await pool.query(`DELETE FROM crm.property_favorites WHERE reader = $1 AND property_id = $2`, [reader, id]);
        return { star: Boolean(star) };
    }

    /** Favorites starred on this browser before they were kept on the server. */
    static async importFavorites(ids, reader) {
        const good = (Array.isArray(ids) ? ids : []).filter(x => ID.test(String(x))).slice(0, 2000);
        if (good.length) await pool.query(`INSERT INTO crm.property_favorites (reader, property_id) SELECT $1, p.property_id FROM core.properties p WHERE p.property_id = ANY($2::uuid[]) ON CONFLICT DO NOTHING`, [reader, good]);
        return { imported: good.length };
    }

    /** Signed links to each property's cover photo, for the cards on screen. */
    static async covers(ids) {
        const good = (Array.isArray(ids) ? ids : []).filter(x => ID.test(String(x))).slice(0, 60);
        if (!good.length) return {};
        const { rows } = await pool.query(`SELECT DISTINCT ON (property_id) property_id, id, filename, object_key, data_url FROM core.property_photos WHERE property_id = ANY($1::uuid[]) ORDER BY property_id, photo_date DESC NULLS LAST, created_at DESC`, [good]);
        const out = {};
        await Promise.all(rows.map(async r => {
            try {
                if (r.data_url && String(r.data_url).startsWith('data:image') && String(r.data_url).length < 1.5e6) { out[r.property_id] = r.data_url; return; }
                const s = await StorageService.getPresignedDownloadUrl({ objectKey: r.object_key || `properties/${r.property_id}/photos/${r.filename}` });
                const url = s?.download_url || s?.url; if (url) out[r.property_id] = url;
            } catch (e) { /* no cover */ }
        }));
        return out;
    }

    static async collections() {
        const { rows } = await pool.query(`SELECT collection_id AS id, name, property_ids AS ids, created_by, updated_at FROM crm.property_collections ORDER BY created_at`);
        return rows;
    }

    static async createCollection(name, actor) {
        const n = clean(name, 38);
        if (!n) throw fail(400, 'Name the collection.');
        const { rows: [r] } = await pool.query(`INSERT INTO crm.property_collections (name, created_by) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING RETURNING collection_id AS id, name, property_ids AS ids`, [n, actor]);
        if (!r) throw fail(409, 'A collection with that name already exists.');
        return r;
    }

    static async toggleCollection(cid, propertyId, add) {
        if (!ID.test(cid) || !ID.test(propertyId)) throw fail(400, 'Invalid collection or property.');
        const { rows: [r] } = await pool.query(`UPDATE crm.property_collections SET property_ids = CASE WHEN $3 THEN (SELECT array_agg(DISTINCT x) FROM unnest(property_ids || $2::uuid) x) ELSE array_remove(property_ids, $2::uuid) END, updated_at = now()
            WHERE collection_id = $1 RETURNING collection_id AS id, name, property_ids AS ids`, [cid, propertyId, Boolean(add)]);
        if (!r) throw fail(404, 'Collection not found');
        return r;
    }
}
