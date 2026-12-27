import crypto from 'crypto';
import { withTransaction, audit } from '../store/pgClient.js';
import { CrmService } from './crmService.js';
import { HttpError } from './eventService.js';

const ACTOR = 'KindPorch website';
const text = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const hash = v => crypto.createHash('sha256').update(String(v || '')).digest();

/**
 * Receives leads from the KindPorch website. They are saved under their own source (KINDPORCH) and are not copied to Podio.
 * Sending the same lead again updates it; a detail the team changed here is kept.
 */
export class KindPorchService {
    /** KindPorch has its own secret, so it can be replaced without touching the other webhooks. Fails closed when it is not configured. */
    static verify(supplied) {
        const secret = process.env.KINDPORCH_WEBHOOK_SECRET;
        if (!secret) return { ok: false, status: 503, error: 'The KindPorch connection is not configured on the server.' };
        if (!supplied || !crypto.timingSafeEqual(hash(supplied), hash(secret))) return { ok: false, status: 401, error: 'Invalid KindPorch secret.' };
        return { ok: true };
    }

    static async receiveLead(body) {
        const b = body && typeof body === 'object' ? body : {};
        const id = text(b.id, 80), name = text(b.name, 80), phone = text(b.phone, 20), email = text(b.email, 120).toLowerCase(), full = text(b.address);
        if (b.brand !== 'KindPorch' || !/^[\w-]{8,80}$/.test(id)) throw new HttpError(400, 'This is not a KindPorch lead.');
        if (!name && !phone && !email) throw new HttpError(400, 'A name, phone or email is required.');
        const agreedTo = (Array.isArray(b.agreed_to) ? b.agreed_to : []).map(x => text(x, 20)).filter(Boolean).slice(0, 6);
        // "12 MAIN ST, JACKSONVILLE, FL 32202"
        const parts = full.match(/^(.+?),\s*([^,]+),\s*FL\s+(\d{5})$/i);
        const kindporch = {
            id, phone, email, name, address: full, considering: text(b.considering, 80), rating: text(b.rating, 20), cameFrom: text(b.source, 120), campaign: text(b.campaign, 120),
            agreedTo, consent: text(b.consent, 400), notes: text(b.notes, 3000), receivedAt: text(b.received_at, 40)
        };
        const place = { address: parts ? parts[1] : full || null, city: parts ? parts[2] : null, zip: parts ? parts[3] : null };
        return withTransaction(async client => {
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['kindporch:' + id]);
            const { rows: [old] } = await client.query(`SELECT lead_id, person_id, metadata FROM core.leads WHERE metadata->'kindporch'->>'id' = $1`, [id]);
            if (!old) {
                const lead = await CrmService.createLead({
                    db: client, actor: ACTOR, sourceCode: 'KINDPORCH', sourceDetail: kindporch.cameFrom || null, contactMethod: /calling agent/i.test(kindporch.consent) ? 'CALL' : 'WEBFORM',
                    priorityScore: Number.isFinite(b.score) ? b.score : null, person: { name: name || email || phone, phone: phone || null, email: email || null },
                    notes: kindporch.notes || null, metadata: { ...place, kindporch }
                });
                return { created: true, leadId: lead.lead_id, status: lead.status };
            }
            const before = old.metadata.kindporch || {};
            // A detail follows KindPorch only while it still holds what KindPorch sent last time.
            if (old.person_id) {
                await client.query(
                    `UPDATE core.people SET
                        primary_phone = CASE WHEN $2 <> '' AND coalesce(primary_phone,'') = $3 THEN $2 ELSE primary_phone END,
                        primary_email = CASE WHEN $4 <> '' AND coalesce(primary_email,'') = $5 THEN $4 ELSE primary_email END,
                        full_name = CASE WHEN $6 <> '' AND full_name IN ($7, $5, $3) THEN $6 ELSE full_name END
                     WHERE person_id = $1`, [old.person_id, phone, before.phone || '', email, before.email || '', name, before.name || '']);
            }
            const next = { ...(before.address !== full ? place : {}), kindporch };
            const { rows: [lead] } = await client.query(
                `UPDATE core.leads SET metadata = metadata || $2::jsonb, updated_at = now() WHERE lead_id = $1 RETURNING lead_id, status`, [old.lead_id, JSON.stringify(next)]);
            await audit(client, { actor: ACTOR, action: 'LEAD_UPDATED', entityType: 'LEAD', entityId: lead.lead_id, diff: { source: 'KINDPORCH' } });
            return { created: false, leadId: lead.lead_id, status: lead.status };
        });
    }
}
