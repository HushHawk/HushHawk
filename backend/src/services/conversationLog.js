import crypto from 'node:crypto';
import { pool } from '../store/pgClient.js';
import { PodioSyncService } from './podioSyncService.js';

/** Puts a message we sent into the contact's conversation, so it shows in Communications, Follow-Ups and the activity list. */
export async function logOutbound({ channel, to, name, address, propertyId, subject, text, actor, itemId = null, at = new Date() }) {
    const email = channel === 'EMAIL', key = email ? String(to).trim().toLowerCase() : String(to).replace(/\D/g, '');
    const content = email && subject ? `Subject: ${subject} — ${text}` : String(text);
    await PodioSyncService.ensureMessagePlatforms();
    const { rows: [known] } = await pool.query(
        email ? `SELECT id FROM core.conversation_desk_threads WHERE lower(contact_email) = $1 ORDER BY last_message_at DESC NULLS LAST LIMIT 1`
            : `SELECT id FROM core.conversation_desk_threads WHERE right(regexp_replace(coalesce(contact_phone, ''), '\\D', '', 'g'), 10) = right($1, 10) ORDER BY last_message_at DESC NULLS LAST LIMIT 1`, [key]);
    const threadId = known?.id || PodioSyncService.threadIdFor(key);
    await pool.query(
        `INSERT INTO core.conversation_desk_threads (id, platform_id, contact_name, contact_phone, contact_email, property_id, property_address, property_city, property_state, status, unread_count, last_message_preview, last_message_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, '', '', 'Active', 0, $8, $9, $9, $9)
         ON CONFLICT (id) DO UPDATE SET last_message_preview = EXCLUDED.last_message_preview, last_message_at = greatest(core.conversation_desk_threads.last_message_at, EXCLUDED.last_message_at), updated_at = now(),
           property_address = coalesce(nullif(core.conversation_desk_threads.property_address, ''), EXCLUDED.property_address)`,
        [threadId, email ? 'email' : 'podio', name || to, email ? null : to, email ? to : null, propertyId || null, address || '', content.slice(0, 200), at]);
    // Podio sends its own copy back; with Podio's item number both are the same message.
    const id = itemId ? `msg-podio-${itemId}` : `msg-${crypto.randomUUID()}`;
    await pool.query(
        `INSERT INTO core.conversation_desk_messages (id, thread_id, sender_type, sender_name, content, sent_at, created_at) VALUES ($1, $2, 'agent', $3, $4, $5, $5) ON CONFLICT (id) DO NOTHING`,
        [id, threadId, actor || 'HushHawk', content, at]);
    return { threadId, messageId: id };
}
