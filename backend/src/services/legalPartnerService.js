/**
 * Legal Partners (Alex's Legal Partner Network kit, pilot 7, Dec 30 2026).
 *
 * Every homeowner inquiry reaches HushHawk first (a firm's campaign line or intake email, a QR form, a search ad). HushHawk screens it and
 * sends it only to the one firm the homeowner named, and only when the homeowner asked for that firm's callback. The firm signs in to its
 * own portal, acknowledges the referral, keeps its follow-ups and posts approved closing milestones. HushHawk controls property links,
 * closing updates and withdrawal. A firm never sees an address, property ID, screening note, offer or another firm's records (it sees only
 * the note HushHawk writes for it); private
 * legal work stays in the firm's own system. Calls, texts and emails that reach a firm's designated campaign line or intake email are
 * captured as inquiries automatically and held until staff confirm what the homeowner asked for. Real records only: nothing here is sample data.
 */
import crypto from 'node:crypto';
import { pool } from '../store/pgClient.js';
import { HttpError } from './eventService.js';

export const SOURCES = ['Mailer call', 'Email', 'QR form', 'Paid search', 'Text message', 'Other'];
export const TOPICS = ['Probate or estate', 'Foreclosure or default', 'Title or deed problem', 'Landlord or tenant', 'Other legal question'];
export const CALLBACK = ['Mornings', 'Afternoons', 'Evenings', 'Any time'];
export const CLOSING = ['Review pending', 'Waiting on client', 'Waiting on Elite', 'Ready to close', 'Closing scheduled', 'Closing complete'];
export const TASKS = ['Call homeowner', 'Confirm consultation', 'Check availability', 'Follow up after meeting'];
export const CREATIVES = ['Letter', 'Firm insert', 'Reminder', 'Postcard'];
const STAGES = ['', 'Referral acknowledged', 'Consultation scheduled', 'Client retained', 'Matter closed', 'Prior relationship flagged', 'Referral declined'];
// Which stage a firm may move to from each stage (kit portal.py).
const NEXT = [[1, 5, 6], [2, 5, 6], [3, 6], [4], [], [], []];
// The event titles a firm may see on its own referrals. Closing milestones only while closing updates are shared.
const FIRM_EVENTS = new Set(['Named firm callback authorized', 'Note for the firm updated', 'Delivered to firm inbox', ...STAGES.filter(Boolean), 'Follow-up scheduled', 'Follow-up completed', 'No answer · retry in 1 day', 'No answer · retry in 2 days', 'No answer · retry in 3 days']);

const bad = (message, status = 400) => new HttpError(status, message);
const clean = (v, max, label, required = false) => {
    if (v === undefined || v === null || String(v).trim() === '') { if (required) throw bad(label + ' is required.'); return null; }
    const s = String(v).trim();
    if (s.length > max || [...s].some(ch => ch < ' ' && ch !== '\n')) throw bad(`${label} must be at most ${max} characters.`);
    return s;
};
const pick = (v, list, label) => { if (!list.includes(v)) throw bad('Choose a ' + label + '.'); return v; };
const bool = v => v === true;
const phoneOf = v => { const s = clean(v, 40, 'Phone'); if (s && (!/^[+\d(][\d\s().+-]{6,}$/.test(s) || digits(s).length < 7)) throw bad('Enter a valid phone number.'); return s; };
const emailOf = v => { const s = clean(v, 254, 'Email'); if (s && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw bad('Enter a valid email address.'); return s ? s.toLowerCase() : null; };
const uuid = (v, label) => { if (!/^[0-9a-f-]{36}$/i.test(String(v || ''))) throw bad(label + ' was not found.', 404); return String(v); };
const digits = v => String(v || '').replace(/\D/g, '').slice(-10);
// Easy to read aloud and type: 16 letters and digits with no look-alikes (no l, 1, I, 0, O), in groups of four. About 79 bits.
const PW_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const readablePassword = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => PW_CHARS[crypto.randomInt(PW_CHARS.length)]).join('')).join('-');
const initials = name => String(name || '').replace(/&/g, ' ').split(/\s+/).filter(w => /^[A-Za-z]/.test(w) && !/^(law|llc|pa|pllc|group|firm|of|the|and)$/i.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'LF';

async function tx(fn) {
    const client = await pool.connect();
    try { await client.query('BEGIN'); const out = await fn(client); await client.query('COMMIT'); return out; }
    catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
    finally { client.release(); }
}
const log = (c, firmId, actor, action) => c.query('INSERT INTO legal.activity (firm_id, actor, action) VALUES ($1, $2, $3)', [firmId || null, actor, action.slice(0, 300)]);
const event = (c, leadId, actor, byName, title) => c.query('INSERT INTO legal.lead_events (lead_id, actor, by_name, title) VALUES ($1, $2, $3, $4)', [leadId, actor, byName || null, title]);

const ET = 'America/New_York';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: ET });
const monthKey = d => new Date(d).toLocaleDateString('en-CA', { timeZone: ET }).slice(0, 7);
function lastMonths(n = 6) {
    const [y, m] = today().split('-').map(Number), out = [];
    for (let i = n - 1; i >= 0; i--) { const d = new Date(Date.UTC(y, m - 1 - i, 1)); out.push(d.toISOString().slice(0, 7)); }
    return out;
}
const daysUntil = due => due ? Math.round((Date.parse(String(due).slice(0, 10) + 'T00:00:00Z') - Date.parse(today() + 'T00:00:00Z')) / 864e5) : null;

function firmDto(f, logins = []) {
    return {
        id: f.firm_id, name: f.name, initials: initials(f.name), contactName: f.contact_name || '', phone: f.phone || '', email: f.email || '',
        campaignLine: f.campaign_line || '', intakeEmail: f.intake_email || '', status: f.status, available: f.available,
        allowMail: f.allow_mail, allowEmail: f.allow_email, permissionAt: f.permission_at, createdAt: f.created_at,
        logins: logins.filter(u => u.legal_firm_id === f.firm_id).map(u => ({ id: u.user_id, name: u.full_name, email: u.email, active: u.status === 'ACTIVE', lastLoginAt: u.last_login_at }))
    };
}

function leadDto(l, events, firmNames) {
    const due = daysUntil(l.due_date);
    return {
        id: l.lead_id, ref: l.ref, firmId: l.firm_id, firm: firmNames[l.firm_id] || '', name: l.name, phone: l.phone || '', email: l.email || '',
        source: l.source, topic: l.topic || '', callbackPref: l.callback_pref || '', note: l.note || '', firmNote: l.firm_note || '', captured: l.captured, legalOk: l.legal_ok, eliteOk: l.elite_ok,
        shareClosing: l.share_closing, propertyId: l.property_id, propertyAddress: l.address || '', linked: l.linked, hold: l.hold, state: l.state,
        task: l.task || '', due, dueDate: l.due_date, owner: l.owner || '', threadId: l.thread_id || '', version: l.version, createdAt: l.created_at,
        events: events.filter(e => e.lead_id === l.lead_id).map(e => ({ actor: e.actor, by: e.by_name || '', title: e.title, at: e.at }))
    };
}

/** Totals for one firm (or every firm), from recorded mail pieces, calls and referrals. */
function reach(mail, calls, leads, firmId) {
    const m = firmId ? mail.filter(p => p.firm_id === firmId) : mail;
    const c = firmId ? calls.filter(x => x.firm_id === firmId) : calls;
    const asked = c.filter(x => x.asked);
    const sentLeads = new Set(leads.filter(l => l.delivered && (!firmId || l.firm_id === firmId)).map(l => l.lead_id));
    const callers = new Set(asked.map(x => x.firm_id + ':' + digits(x.caller)));
    const sent = new Set(asked.filter(x => x.lead_id && sentLeads.has(x.lead_id)).map(x => x.firm_id + ':' + digits(x.caller)));
    return { mail: m.length, addresses: new Set(m.map(p => p.address.toLowerCase())).size, delivered: m.filter(p => p.status === 'Delivered').length, calls: c.length, asked: callers.size, sent: sent.size };
}

async function loadAll(client, firmId = null) {
    const where = firmId ? 'WHERE l.firm_id = $1' : '';
    const args = firmId ? [firmId] : [];
    const [firms, leads, events, mail, calls, logins] = await Promise.all([
        client.query(`SELECT * FROM legal.firms ${firmId ? 'WHERE firm_id = $1' : ''} ORDER BY created_at`, args),
        client.query(`SELECT l.*, l.due_date::text AS due_date, EXISTS (SELECT 1 FROM legal.lead_events e WHERE e.lead_id = l.lead_id AND e.title = 'Delivered to firm inbox') AS delivered,
                             nullif(concat_ws(', ', p.address_line1, p.city), '') AS address
                      FROM legal.leads l LEFT JOIN core.properties p ON p.property_id = l.property_id ${where} ORDER BY l.created_at DESC`, args),
        client.query(`SELECT e.* FROM legal.lead_events e JOIN legal.leads l USING (lead_id) ${where} ORDER BY e.at, e.event_id`, args),
        client.query(`SELECT m.piece_id, m.firm_id, m.address, m.creative, m.status, m.piece_ref, m.sent_on::text AS sent_on FROM legal.mail_pieces m ${firmId ? 'WHERE m.firm_id = $1' : ''} ORDER BY m.sent_on DESC, m.piece_id DESC`, args),
        client.query(`SELECT * FROM legal.calls ${firmId ? 'WHERE firm_id = $1' : ''} ORDER BY at DESC`, args),
        firmId ? { rows: [] } : client.query('SELECT user_id, full_name, email, status, last_login_at, legal_firm_id FROM core.users WHERE legal_firm_id IS NOT NULL ORDER BY created_at')
    ]);
    return { firms: firms.rows, leads: leads.rows, events: events.rows, mail: mail.rows, calls: calls.rows, logins: logins.rows };
}

function series(leads, events, months, a, b) {
    const by = (rows, key) => months.map(mo => rows.filter(r => monthKey(r[key]) === mo).length);
    return { months, a: by(a(leads, events), 'at'), b: by(b(leads, events), 'at') };
}

// Letter Studio (Alex's V9 kit): four sample letters for homeowners who already asked, for HushHawk staff only. Nothing is mailed from here.
export const LETTER_FILES = ['Letter0.pdf', 'Letter1.pdf', 'Letter2.pdf', 'Letter3.pdf', 'Proof0.png', 'Proof1.png', 'Proof2.png', 'Proof3.png', 'Correspondence.pdf'];
export const LETTER_DIR = new URL('../../assets/legal-letters/', import.meta.url);

export class LegalPartnerService {
    static options() { return { sources: SOURCES, topics: TOPICS, callback: CALLBACK, closing: CLOSING, tasks: TASKS, creatives: CREATIVES }; }

    /** Everything the HushHawk team sees. */
    static async admin() {
        const d = await loadAll(pool);
        const names = Object.fromEntries(d.firms.map(f => [f.firm_id, f.name]));
        const leads = d.leads.map(l => leadDto(l, d.events, names));
        const delivered = d.events.filter(e => e.title === 'Delivered to firm inbox');
        const firstSource = leads.reduce((acc, l) => { acc[l.source] = (acc[l.source] || 0) + 1; return acc; }, {});
        const months = lastMonths();
        return {
            options: this.options(),
            firms: d.firms.map(f => {
                const mine = leads.filter(l => l.firmId === f.firm_id);
                return { ...firmDto(f, d.logins), sent: mine.filter(l => l.events.some(e => e.title === 'Delivered to firm inbox')).length,
                    confirmed: mine.filter(l => l.state >= 1 && l.state <= 4).length, retained: mine.filter(l => l.state === 3 || l.state === 4).length,
                    closed: mine.filter(l => l.state === 4).length, reach: reach(d.mail, d.calls, d.leads, f.firm_id) };
            }),
            leads,
            reach: reach(d.mail, d.calls, d.leads, null),
            sources: SOURCES.map(s => ({ source: s, count: firstSource[s] || 0 })),
            series: series(leads, d.events, months, (l) => l.map(x => ({ at: x.createdAt })), () => delivered),
            mail: d.mail.map(p => ({ id: p.piece_id, firmId: p.firm_id, firm: names[p.firm_id] || '', address: p.address, creative: p.creative, sentOn: p.sent_on, status: p.status, ref: p.piece_ref || '' })),
            calls: d.calls.map(c => ({ id: c.call_id, firmId: c.firm_id, firm: names[c.firm_id] || '', caller: c.caller, asked: c.asked, leadRef: (d.leads.find(l => l.lead_id === c.lead_id) || {}).ref || '', note: c.note || '', at: c.at })),
            activity: (await pool.query(`SELECT a.*, f.name AS firm FROM legal.activity a LEFT JOIN legal.firms f USING (firm_id) ORDER BY a.at DESC LIMIT 300`)).rows
                .map(a => ({ at: a.at, actor: a.actor, action: a.action, firm: a.firm || '' })),
            today: today()
        };
    }

    /** What one firm's login sees: only its own delivered referrals and permitted fields. */
    static async portal(firmId) {
        const d = await loadAll(pool, firmId);
        const f = d.firms[0];
        if (!f) throw bad('Your firm was not found.', 404);
        if (f.status !== 'Active') throw bad('Your firm\'s access is paused. Contact HushHawk.', 403);
        const names = { [f.firm_id]: f.name };
        const leads = d.leads.filter(l => l.firm_id === firmId && l.state >= 0 && l.legal_ok).map(l => {
            const x = leadDto(l, d.events, names);
            const closingOn = l.share_closing && l.linked && l.state < 5;
            return { id: x.id, ref: x.ref, name: x.name, phone: x.phone, email: x.email, source: x.source, callbackPref: x.callbackPref, firmNote: x.firmNote, state: x.state,
                task: x.task, due: x.due, dueDate: x.dueDate, owner: x.owner, version: x.version, closingEnabled: closingOn, createdAt: x.createdAt,
                events: x.events.filter(e => FIRM_EVENTS.has(e.title) || (closingOn && CLOSING.includes(e.title))).map(e => ({ actor: e.actor, title: e.title, at: e.at })) };
        });
        const months = lastMonths();
        const all = d.events.filter(e => leads.some(l => l.id === e.lead_id));
        return {
            options: { tasks: TASKS, closing: CLOSING.slice(0, 4) },
            firm: { id: f.firm_id, name: f.name, initials: initials(f.name), phone: f.phone || '', campaignLine: f.campaign_line || '', intakeEmail: f.intake_email || '', available: f.available, allowMail: f.allow_mail, allowEmail: f.allow_email, permissionAt: f.permission_at },
            leads,
            reach: reach(d.mail, d.calls, d.leads, firmId),
            series: series(leads, all, months, (l, e) => e.filter(x => x.title === 'Delivered to firm inbox'), (l, e) => e.filter(x => x.title === 'Client retained')),
            activity: (await pool.query('SELECT at, actor, action FROM legal.activity WHERE firm_id = $1 ORDER BY at DESC LIMIT 200', [firmId])).rows,
            today: today()
        };
    }

    static async saveFirm(id, b, user) {
        const name = clean(b.name, 120, 'Firm name', true);
        const row = [name, clean(b.contactName, 120, 'Contact'), phoneOf(b.phone), emailOf(b.email), phoneOf(b.campaignLine), emailOf(b.intakeEmail)];
        return tx(async c => {
            const dupe = await c.query('SELECT firm_id FROM legal.firms WHERE lower(name) = lower($1) AND firm_id IS DISTINCT FROM $2', [name, id]);
            if (dupe.rows.length) throw bad('A firm with that name already exists.', 409);
            let firm;
            if (id) {
                ({ rows: [firm] } = await c.query(`UPDATE legal.firms SET name = $1, contact_name = $2, phone = $3, email = $4, campaign_line = $5, intake_email = $6, updated_at = now()
                    WHERE firm_id = $7 RETURNING *`, [...row, uuid(id, 'Firm')]));
                if (!firm) throw bad('Firm was not found.', 404);
                await log(c, firm.firm_id, user.name, 'Firm details updated · ' + name);
            } else {
                ({ rows: [firm] } = await c.query(`INSERT INTO legal.firms (name, contact_name, phone, email, campaign_line, intake_email, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`, [...row, user.name]));
                await log(c, firm.firm_id, user.name, 'Firm added · ' + name);
            }
            return firmDto(firm);
        });
    }

    /** Pause or restore a firm, or end its sessions. Pausing blocks sign-in and new referrals and ends every session. */
    static async firmAccess(id, op, user) {
        uuid(id, 'Firm');
        if (!['pause', 'resume', 'end-sessions'].includes(op)) throw bad('Unknown action.');
        return tx(async c => {
            const { rows: [f] } = await c.query('SELECT * FROM legal.firms WHERE firm_id = $1 FOR UPDATE', [id]);
            if (!f) throw bad('Firm was not found.', 404);
            if (op !== 'end-sessions') await c.query('UPDATE legal.firms SET status = $1, updated_at = now() WHERE firm_id = $2', [op === 'pause' ? 'Paused' : 'Active', id]);
            const ended = await c.query('DELETE FROM core.user_sessions WHERE user_id IN (SELECT user_id FROM core.users WHERE legal_firm_id = $1)', [id]);
            await log(c, id, user.name, { pause: 'Access paused', resume: 'Access restored', 'end-sessions': 'Sessions ended' }[op] + ' · ' + f.name + (ended.rowCount ? ' · ' + ended.rowCount + ' session(s) ended' : ''));
            return { ok: true, ended: ended.rowCount };
        });
    }

    /** A firm login. The password is made here and shown once to the administrator to pass on privately. */
    static async createLogin(firmId, b, user) {
        uuid(firmId, 'Firm');
        const name = clean(b.name, 120, 'Name', true), email = emailOf(b.email);
        if (!email) throw bad('Email is required.');
        const password = readablePassword();
        return tx(async c => {
            const { rows: [f] } = await c.query('SELECT name FROM legal.firms WHERE firm_id = $1', [firmId]);
            if (!f) throw bad('Firm was not found.', 404);
            const taken = await c.query('SELECT 1 FROM core.users WHERE lower(email) = $1', [email]);
            if (taken.rows.length) throw bad('That email already has a HushHawk login.', 409);
            const { rows: [u] } = await c.query(`INSERT INTO core.users (full_name, email, role, password_hash, legal_firm_id)
                VALUES ($1, $2, 'LAW_FIRM', crypt($3, gen_salt('bf', 10)), $4) RETURNING user_id`, [name, email, password, firmId]);
            await log(c, firmId, user.name, 'Firm login created · ' + email);
            return { id: u.user_id, email, password };
        });
    }

    static async loginAccess(firmId, userId, op, user) {
        uuid(firmId, 'Firm'); uuid(userId, 'Login');
        if (!['reset', 'disable', 'enable'].includes(op)) throw bad('Unknown action.');
        return tx(async c => {
            const { rows: [u] } = await c.query('SELECT email FROM core.users WHERE user_id = $1 AND legal_firm_id = $2 FOR UPDATE', [userId, firmId]);
            if (!u) throw bad('Login was not found.', 404);
            let password;
            if (op === 'reset') {
                password = readablePassword();
                await c.query("UPDATE core.users SET password_hash = crypt($1, gen_salt('bf', 10)), password_plain = NULL WHERE user_id = $2", [password, userId]);
            } else await c.query('UPDATE core.users SET status = $1 WHERE user_id = $2', [op === 'disable' ? 'SUSPENDED' : 'ACTIVE', userId]);
            await c.query('DELETE FROM core.user_sessions WHERE user_id = $1', [userId]);
            await log(c, firmId, user.name, { reset: 'Password reset', disable: 'Login turned off', enable: 'Login turned on' }[op] + ' · ' + u.email);
            return password ? { password } : { ok: true };
        });
    }

    /** Availability and the firm's permission to put its name on mail and email. Firms change their own; HushHawk can change availability. */
    static async routes(firmId, b, actor, asFirm) {
        uuid(firmId, 'Firm');
        return tx(async c => {
            const { rows: [f] } = await c.query('SELECT * FROM legal.firms WHERE firm_id = $1 FOR UPDATE', [firmId]);
            if (!f) throw bad('Firm was not found.', 404);
            const available = typeof b.available === 'boolean' ? b.available : f.available;
            let mail = f.allow_mail, email = f.allow_email;
            if (asFirm) { if (typeof b.allowMail === 'boolean') mail = b.allowMail; if (typeof b.allowEmail === 'boolean') email = b.allowEmail; }
            const changedPermission = mail !== f.allow_mail || email !== f.allow_email;
            await c.query(`UPDATE legal.firms SET available = $1, allow_mail = $2, allow_email = $3, permission_at = CASE WHEN $4 THEN now() ELSE permission_at END, updated_at = now() WHERE firm_id = $5`,
                [available, mail, email, changedPermission, firmId]);
            await log(c, firmId, actor, `${f.name} · taking referrals ${available ? 'yes' : 'no'}` + (changedPermission ? ` · name on mail ${mail ? 'yes' : 'no'} · on email ${email ? 'yes' : 'no'}` : ''));
            return { ok: true };
        });
    }

    /** A new inquiry received by HushHawk. A repeat from the same person for the same firm and purpose is added to the first record. */
    static async inquiry(b, user) {
        const name = clean(b.name, 120, 'Name', true), phone = phoneOf(b.phone), email = emailOf(b.email);
        if (!phone && !email) throw bad('Add a phone number or an email address.');
        const source = pick(b.source, SOURCES, 'source');
        const legal = bool(b.legalOk), elite = bool(b.eliteOk), share = bool(b.shareClosing);
        if (!legal && !elite) throw bad('Record what the homeowner asked for: a callback from a named firm, a purchase conversation with Elite, or both.');
        if (!bool(b.confirmed)) throw bad('Confirm that the homeowner gave this permission.');
        if (share && !legal) throw bad('Closing updates can only be shared with a firm the homeowner asked to hear from.');
        const topic = b.topic ? pick(b.topic, TOPICS, 'topic') : null, pref = b.callbackPref ? pick(b.callbackPref, CALLBACK, 'callback time') : null;
        const note = clean(b.note, 180, 'Screening note');
        const firmNote = clean(b.firmNote, 600, 'Note for the firm');
        if (firmNote && !legal) throw bad('A note for the firm needs a homeowner who asked for that firm.');
        const threadId = clean(b.threadId, 120, 'Conversation');
        return tx(async c => {
            let firm = null;
            if (legal) {
                ({ rows: [firm] } = await c.query('SELECT * FROM legal.firms WHERE firm_id = $1', [uuid(b.firmId, 'Firm')]));
                if (!firm) throw bad('Choose the firm the homeowner asked for.');
            }
            const { rows: [prior] } = await c.query(`SELECT lead_id, ref FROM legal.leads
                WHERE state <> -2 AND legal_ok = $1 AND firm_id IS NOT DISTINCT FROM $2
                  AND ((right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = $3 AND $3 <> '') OR (lower(email) = $4 AND $4 <> ''))
                ORDER BY created_at LIMIT 1`, [legal, firm?.firm_id || null, digits(phone), email || '']);
            if (prior) {
                await event(c, prior.lead_id, 'HushHawk', user.name, 'Repeat · ' + source);
                await c.query('UPDATE legal.leads SET version = version + 1, updated_at = now() WHERE lead_id = $1', [prior.lead_id]);
                await log(c, firm?.firm_id, user.name, 'Repeat response matched · ' + prior.ref);
                return { repeat: true, id: prior.lead_id, ref: prior.ref };
            }
            const { rows: [l] } = await c.query(`INSERT INTO legal.leads (firm_id, name, phone, email, source, topic, callback_pref, note, legal_ok, elite_ok, share_closing, hold, owner, thread_id, created_by, firm_note)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING lead_id, ref`,
                [firm?.firm_id || null, name, phone, email, source, topic, pref, note, legal, elite, share, legal, null, threadId, user.name, firmNote]);
            await event(c, l.lead_id, 'HushHawk', user.name, 'Inbound · ' + source);
            if (legal) await event(c, l.lead_id, 'HushHawk', user.name, 'Named firm callback authorized');
            if (elite) await event(c, l.lead_id, 'HushHawk', user.name, legal ? 'Elite purchase contact authorized' : 'Purchase inquiry only');
            if (share) await event(c, l.lead_id, 'HushHawk', user.name, 'Closing updates authorized');
            await log(c, firm?.firm_id, user.name, `${l.ref} · ${legal ? 'Screen first' : 'Elite only'} · ${source}`);
            return { repeat: false, id: l.lead_id, ref: l.ref };
        });
    }

    /** A call to a campaign line. It is recorded for the totals only; it never sends a record to a firm. */
    static async logCall(b, user) {
        const caller = phoneOf(b.caller);
        if (!caller) throw bad('Enter the caller\'s number.');
        const note = clean(b.note, 180, 'Note');
        return tx(async c => {
            const { rows: [f] } = await c.query('SELECT firm_id, name FROM legal.firms WHERE firm_id = $1', [uuid(b.firmId, 'Firm')]);
            if (!f) throw bad('Choose the firm whose line was called.');
            const { rows: [match] } = await c.query(`SELECT lead_id FROM legal.leads WHERE firm_id = $1 AND state <> -2 AND right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = $2 ORDER BY created_at LIMIT 1`, [f.firm_id, digits(caller)]);
            await c.query('INSERT INTO legal.calls (firm_id, caller, asked, lead_id, note, created_by) VALUES ($1, $2, $3, $4, $5, $6)', [f.firm_id, caller, bool(b.asked), match?.lead_id || null, note, user.name]);
            await log(c, f.firm_id, user.name, 'Call logged without a referral · ' + f.name);
            return { ok: true };
        });
    }

    static async addMail(b, user) {
        const address = clean(b.address, 200, 'Mailing address', true), creative = pick(b.creative, CREATIVES, 'mail piece');
        const sentOn = String(b.sentOn || '');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(sentOn) || Number.isNaN(Date.parse(sentOn))) throw bad('Enter the date it was sent.');
        const status = pick(b.status || 'Sent', ['Sent', 'In transit', 'Delivered', 'Returned'], 'status');
        return tx(async c => {
            const { rows: [f] } = await c.query('SELECT firm_id, name, allow_mail FROM legal.firms WHERE firm_id = $1', [uuid(b.firmId, 'Firm')]);
            if (!f) throw bad('Choose the firm on the mail piece.');
            if (!f.allow_mail) throw bad(f.name + ' has not approved its name on mail yet.');
            await c.query('INSERT INTO legal.mail_pieces (firm_id, address, creative, sent_on, status, piece_ref, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7)',
                [f.firm_id, address, creative, sentOn, status, clean(b.ref, 60, 'Piece ID'), user.name]);
            await log(c, f.firm_id, user.name, 'Mail piece recorded · ' + creative);
            return { ok: true };
        });
    }

    static async setMailStatus(id, status, user) {
        pick(status, ['Sent', 'In transit', 'Delivered', 'Returned'], 'status');
        const { rows: [p] } = await pool.query('UPDATE legal.mail_pieces SET status = $1 WHERE piece_id = $2 RETURNING firm_id', [status, Number(id) || 0]);
        if (!p) throw bad('Mail piece was not found.', 404);
        await log(pool, p.firm_id, user.name, 'Mail piece marked ' + status);
        return { ok: true };
    }

    /**
     * One change to a referral. firmId is set when a firm login acts: it can only touch its own delivered referrals.
     * version must match, so a stale tab cannot overwrite a newer change.
     */
    static async act(leadId, b, user, firmId = null) {
        uuid(leadId, 'Referral');
        const op = String(b.op || '');
        return tx(async c => {
            const { rows: [x] } = await c.query('SELECT l.*, f.status AS firm_status, f.available, f.name AS firm_name FROM legal.leads l LEFT JOIN legal.firms f USING (firm_id) WHERE l.lead_id = $1 FOR UPDATE OF l', [leadId]);
            if (!x || (firmId && (x.firm_id !== firmId || x.state < 0 || !x.legal_ok))) throw bad('Referral was not found.', 404);
            if (b.version !== x.version) throw bad('This referral changed in another window. Refresh to see the latest.', 409);
            const s = x.state, asFirm = Boolean(firmId);
            const need = (ok, msg) => { if (!ok) throw bad(msg, 422); };
            let title, actor = asFirm ? 'Firm' : 'HushHawk';
            const set = {};
            if (!asFirm && op === 'qualify') {
                need(s === -1 && x.legal_ok && x.hold, 'Only a referral waiting for screening can be screened.');
                set.note = clean(b.note, 180, 'Screening note'); set.hold = false; title = 'Screening completed';
            } else if (!asFirm && op === 'confirm') {
                // An inquiry captured from a firm's line: staff record what the homeowner asked for before anything else can happen.
                need(x.captured && s === -1 && !x.legal_ok && !x.elite_ok, 'Only an automatically captured inquiry needs this check.');
                const legal = bool(b.legalOk), elite = bool(b.eliteOk), share = bool(b.shareClosing);
                need(legal || elite, 'Record what the homeowner asked for: a callback from the firm, a purchase conversation with Elite, or both.');
                need(bool(b.confirmed), 'Confirm that the homeowner gave this permission.');
                need(!share || legal, 'Closing updates can only be shared with a firm the homeowner asked to hear from.');
                need(!legal || x.firm_id, 'This inquiry has no firm.');
                Object.assign(set, { legal_ok: legal, elite_ok: elite, share_closing: share, hold: legal });
                if (b.topic) set.topic = pick(b.topic, TOPICS, 'topic');
                if (b.callbackPref) set.callback_pref = pick(b.callbackPref, CALLBACK, 'callback time');
                const nm = clean(b.name, 120, 'Name'); if (nm) set.name = nm;
                title = legal ? 'Named firm callback authorized' : 'Purchase inquiry only';
            } else if (!asFirm && op === 'firmnote') {
                need(s !== -2 && x.legal_ok, 'A note for the firm needs a homeowner who asked for that firm.');
                set.firm_note = clean(b.note, 600, 'Note for the firm'); title = 'Note for the firm updated';
            } else if (!asFirm && op === 'send') {
                need(s === -1 && !x.hold && x.legal_ok, 'Screen the inquiry first. Only a homeowner who asked for this firm can be sent.');
                need(x.firm_status === 'Active' && x.available, x.firm_name + ' is not taking referrals right now.');
                set.state = 0; title = 'Delivered to firm inbox';
            } else if (!asFirm && op === 'link') {
                need(!x.linked && x.share_closing && x.legal_ok, 'A property can be linked only when the homeowner agreed to closing updates.');
                const { rows: [p] } = await c.query('SELECT property_id FROM core.properties WHERE property_id = $1', [uuid(b.propertyId, 'Property')]);
                need(p, 'That property was not found.');
                set.property_id = p.property_id; set.linked = true; title = 'Approved property linked';
            } else if (!asFirm && op === 'unshare') {
                need(x.share_closing, 'Closing updates are already off.'); set.share_closing = false; title = 'Closing updates stopped';
            } else if (!asFirm && op === 'withdraw') {
                need(x.state !== -2, 'Already withdrawn.');
                set.legal_ok = false; set.share_closing = false; set.state = -2; set.due_date = null; title = 'Referral access withdrawn';
            } else if (!asFirm && op === 'elite') {
                need(x.linked && x.share_closing && x.legal_ok && s >= 0, 'Closing updates need a linked property and the homeowner\'s permission.');
                title = pick(b.value, CLOSING, 'closing status'); actor = 'Elite Homes USA';
            } else if (asFirm && op === 'stage') {
                const n = Number(b.value);
                need(NEXT[s] && NEXT[s].includes(n), 'That step is not available for this referral.');
                set.state = n; title = STAGES[n]; if (n >= 3) set.due_date = null;
            } else if (asFirm && op === 'task') {
                need([1, 2, 3].includes(s), 'Acknowledge the referral first.');
                const days = Number(b.due);
                need(Number.isInteger(days) && days >= 0 && days <= 30, 'Choose when it is due (0 to 30 days).');
                set.task = pick(b.task, TASKS, 'follow-up'); set.owner = clean(b.owner, 60, 'Assigned to', true);
                const due = new Date(Date.parse(today() + 'T12:00:00Z') + days * 864e5).toISOString().slice(0, 10);
                set.due_date = due; title = 'Follow-up scheduled';
            } else if (asFirm && op === 'retry') {
                // No answer: the same owner keeps the callback, due again in 1 to 3 days; the attempt stays in the history.
                need(x.due_date !== null && [1, 2, 3].includes(s), 'There is no open follow-up.');
                const days = Number(b.days);
                need([1, 2, 3].includes(days), 'Choose tomorrow, in 2 days or in 3 days.');
                set.task = 'Call homeowner'; set.due_date = new Date(Date.parse(today() + 'T12:00:00Z') + days * 864e5).toISOString().slice(0, 10);
                title = 'No answer · retry in ' + days + (days === 1 ? ' day' : ' days');
            } else if (asFirm && op === 'done') {
                need(x.due_date !== null, 'There is no open follow-up.'); set.due_date = null; title = 'Follow-up completed';
            } else if (asFirm && op === 'clearance') {
                need(x.linked && x.share_closing && s >= 1 && s <= 3, 'Closing updates are not shared for this referral.');
                title = pick(b.value, CLOSING.slice(0, 4), 'closing status');
            } else throw bad('That action is not available.', 403);
            const keys = Object.keys(set);
            await c.query(`UPDATE legal.leads SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}${keys.length ? ', ' : ''}version = version + 1, updated_at = now() WHERE lead_id = $1`, [leadId, ...keys.map(k => set[k])]);
            await event(c, leadId, actor, user.name, title);
            await log(c, x.firm_id, asFirm ? user.name + ' (' + x.firm_name + ')' : user.name, x.ref + ' · ' + title);
            return { ok: true, version: x.version + 1 };
        });
    }

    /**
     * A call, text or email that reached HushHawk. When it came in on a firm's designated campaign line or intake email, it becomes an
     * inquiry for that firm, held for screening with no permission recorded, so the firm sees nothing until staff confirm and send it.
     * A repeat from the same person for the same firm is added to the first record. Returns null when no firm line matches.
     */
    static async capture({ toPhone = null, toEmail = null, fromPhone = null, fromEmail = null, name = '', channel = 'Call', threadId = null }) {
        const line = digits(toPhone), box = String(toEmail || '').trim().toLowerCase();
        if (line.length < 7 && !box.includes('@')) return null;
        const from = digits(fromPhone), mail = String(fromEmail || '').trim().toLowerCase();
        if (from.length < 7 && !mail.includes('@')) return null;
        const { rows: [f] } = await pool.query(`SELECT firm_id, name FROM legal.firms
            WHERE ($1 <> '' AND length($1) >= 7 AND right(regexp_replace(coalesce(campaign_line, ''), '\\D', '', 'g'), 10) = $1) OR ($2 <> '' AND lower(intake_email) = $2)
            ORDER BY created_at LIMIT 1`, [line.length >= 7 ? line : '', box.includes('@') ? box : '']);
        if (!f) return null;
        if (line.length >= 7 && from === line) return null;
        const source = channel === 'Email' ? 'Email' : channel === 'Text' ? 'Text message' : 'Mailer call';
        const via = channel === 'Email' ? 'intake email' : 'campaign line';
        return tx(async c => {
            const { rows: [prior] } = await c.query(`SELECT lead_id, ref FROM legal.leads
                WHERE state <> -2 AND firm_id = $1
                  AND ((right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = $2 AND $2 <> '') OR (lower(email) = $3 AND $3 <> ''))
                ORDER BY created_at LIMIT 1`, [f.firm_id, from.length >= 7 ? from : '', mail.includes('@') ? mail : '']);
            if (prior) {
                await event(c, prior.lead_id, 'HushHawk', 'Automatic capture', 'Repeat · ' + source);
                await c.query('UPDATE legal.leads SET version = version + 1, updated_at = now() WHERE lead_id = $1', [prior.lead_id]);
                await log(c, f.firm_id, 'Automatic capture', 'Repeat response matched · ' + prior.ref);
                return { repeat: true, id: prior.lead_id, ref: prior.ref };
            }
            const who = String(name || '').trim().slice(0, 120) || (from.length >= 7 ? String(fromPhone).trim() : mail);
            const { rows: [l] } = await c.query(`INSERT INTO legal.leads (firm_id, name, phone, email, source, legal_ok, elite_ok, share_closing, hold, captured, thread_id, created_by)
                VALUES ($1, $2, $3, $4, $5, false, false, false, true, true, $6, 'Automatic capture') RETURNING lead_id, ref`,
                [f.firm_id, who, from.length >= 7 ? String(fromPhone).trim().slice(0, 40) : null, mail.includes('@') ? mail.slice(0, 254) : null, source, threadId ? String(threadId).slice(0, 120) : null]);
            await event(c, l.lead_id, 'HushHawk', 'Automatic capture', 'Inbound · ' + source);
            await event(c, l.lead_id, 'HushHawk', 'Automatic capture', `Captured from ${f.name} ${via}`);
            await log(c, f.firm_id, 'Automatic capture', `${l.ref} · Check permission · ${source}`);
            return { repeat: false, id: l.lead_id, ref: l.ref };
        });
    }

    /** Signed-in firm users must belong to an active firm. */
    static async firmActive(firmId) {
        const { rows: [f] } = await pool.query('SELECT status FROM legal.firms WHERE firm_id = $1', [firmId]);
        return f?.status === 'Active';
    }
}
