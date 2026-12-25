import { pool } from '../store/pgClient.js';
import { isInternalAlert } from './emailContent.js';

/**
 * Keeps unanswered messages from being missed (Dec 24 notes, items 16 and 22):
 *  - Read and answered are tracked apart. A message that needs a reply and was opened but not answered within 60 seconds
 *    goes back to unread, unless someone marked it reviewed / no reply needed.
 *  - A message still unanswered after 18 hours moves to Snoozed / Outstanding follow-up, and the assigned person gets
 *    one reminder an hour (8 AM–8 PM Eastern) listing what is waiting, until it is answered, completed or dismissed.
 */
export const COMM_STATE_PREFIX = 'comm-state:';
const REMINDERS_KEY = 'comm-reminders:last';
const READ_GRACE_MS = 60_000, SNOOZE_AFTER_MS = 18 * 3600_000, REMIND_EVERY_MS = 3600_000, LOOK_BACK_MS = 30 * 86400_000;

/** Who still owes a reply: they wrote last, and nobody answered, completed or reviewed it since. */
export function waitingOnUs({ lastIn, lastOut }, state = {}) {
    if (!lastIn || (lastOut && lastOut >= lastIn)) return false;
    if (state.spam === 'spam') return false;
    return !((state.reviewed || 0) >= lastIn || (state.done || 0) >= lastIn);
}

const easternHour = now => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(now));

async function saveState(id, state) {
    await pool.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [COMM_STATE_PREFIX + id, JSON.stringify(state)]);
}
const logged = (state, text, at) => ({ ...state, log: [...(Array.isArray(state.log) ? state.log : []), { text, by: 'HushHawk', at: new Date(at).toISOString() }].slice(-20) });

/** One pass; the scheduler runs it every 30 seconds. Returns what it changed, for logs and tests. */
export async function runCommFollowUps(now = Date.now()) {
    const since = new Date(now - LOOK_BACK_MS);
    const [{ rows: msgs }, { rows: stateRows }, { rows: threads }] = await Promise.all([
        pool.query(`SELECT m.thread_id, m.sender_type, m.sender_name, m.sent_at, left(m.content, 400) AS content FROM core.conversation_desk_messages m
                    JOIN core.conversation_desk_threads t ON t.id = m.thread_id WHERE t.last_message_at >= $1`, [since]),
        pool.query('SELECT key, value FROM ops.kv_store WHERE key LIKE $1', [COMM_STATE_PREFIX + '%']),
        pool.query('SELECT id, contact_name, unread_count FROM core.conversation_desk_threads WHERE last_message_at >= $1', [since])
    ]);
    const states = new Map(stateRows.map(r => [r.key.slice(COMM_STATE_PREFIX.length), r.value || {}]));
    const times = new Map();
    for (const m of msgs) {
        const t = times.get(m.thread_id) || { lastIn: 0, lastOut: 0, sentBy: '' }, at = new Date(m.sent_at).getTime();
        if (m.sender_type === 'lead') t.lastIn = Math.max(t.lastIn, at);
        else if (!isInternalAlert(m.content) && !/^Not sent –/.test(m.content || '') && at >= t.lastOut) { t.lastOut = at; t.sentBy = m.sender_name || ''; }
        times.set(m.thread_id, t);
    }
    const changed = { unreadAgain: [], snoozed: [], reminded: [] }, waiting = new Map();
    for (const th of threads) {
        const t = times.get(th.id); if (!t) continue;
        let state = states.get(th.id) || {};
        if (!waitingOnUs(t, state)) continue;
        // 60-second safeguard: opened after it arrived, still unanswered a minute later.
        if (state.readAt && state.readAt >= t.lastIn && now - state.readAt >= READ_GRACE_MS && !(th.unread_count > 0)) {
            await pool.query('UPDATE core.conversation_desk_threads SET unread_count = 1 WHERE id = $1 AND unread_count = 0', [th.id]);
            state = logged({ ...state, readAt: 0 }, 'Marked unread again: opened but not answered within 60 seconds', now);
            await saveState(th.id, state); changed.unreadAgain.push(th.id);
        }
        // 18 hours without a reply: Snoozed / Outstanding follow-up, kept in the full log.
        if (now - t.lastIn >= SNOOZE_AFTER_MS) {
            if (!((state.autoSnoozed || 0) >= t.lastIn)) {
                state = logged({ ...state, autoSnoozed: t.lastIn }, 'Moved to Snoozed / Outstanding follow-up: no reply after 18 hours', now);
                await saveState(th.id, state); changed.snoozed.push(th.id);
            }
            const who = state.owner || t.sentBy || '';
            if (!waiting.has(who)) waiting.set(who, []);
            waiting.get(who).push(th.contact_name || 'Unknown');
        }
    }
    // One reminder an hour per person, during working hours only.
    const hour = easternHour(new Date(now));
    if (waiting.size && hour >= 8 && hour < 20) {
        const { rows: [r] } = await pool.query('SELECT value FROM ops.kv_store WHERE key = $1', [REMINDERS_KEY]);
        const last = r?.value || {};
        for (const [who, names] of waiting) {
            if (now - (last[who || '*'] || 0) < REMIND_EVERY_MS) continue;
            const list = names.slice(0, 5).join(', ') + (names.length > 5 ? ` and ${names.length - 5} more` : '');
            await pool.query(`INSERT INTO ops.notifications (title, body, category, priority, color, icon, action_url, recipient) VALUES ($1, $2, 'COMMUNICATIONS', 'HIGH', 'red', 'messages', '/communications?status=Snoozed', $3)`,
                [`${names.length} ${names.length === 1 ? 'message is' : 'messages are'} waiting over 18 hours`, `Still unanswered: ${list}. Reply, mark complete or mark reviewed.`, who || null]);
            last[who || '*'] = now; changed.reminded.push(who || 'everyone');
        }
        await pool.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [REMINDERS_KEY, JSON.stringify(last)]);
    }
    return changed;
}
