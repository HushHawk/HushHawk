/**
 * @file backend/src/services/integrationHub.js
 * Connectors for outside accounts the client signs up for. Each one is switched on by its
 * environment variables alone (see docs/INTEGRATIONS_SETUP.md); until they are set, every call
 * fails with a 503 that names exactly which variables are missing. Nothing here is simulated.
 *
 *  - E-signature ........ Dropbox Sign (DROPBOX_SIGN_API_KEY)
 *  - OCR ................. AWS Textract (TEXTRACT_ENABLED=true + the AWS keys already used for S3)
 *  - Calendar sync ....... Google Calendar (GOOGLE_CLIENT_ID/SECRET) and Microsoft 365 (MS_CLIENT_ID/SECRET)
 *  - Video meetings ...... Zoom Server-to-Server OAuth (ZOOM_ACCOUNT_ID/CLIENT_ID/CLIENT_SECRET)
 */
import crypto from 'crypto';
import { TextractClient, DetectDocumentTextCommand } from '@aws-sdk/client-textract';
import { pool } from '../store/pgClient.js';
import { HttpError } from './eventService.js';

const env = name => String(process.env[name] || '').trim();
const missing = (...names) => names.filter(n => !env(n));

function requireEnv(label, ...names) {
    const gone = missing(...names);
    if (gone.length) throw new HttpError(503, `${label} is not connected yet. Set ${gone.join(', ')} on the server.`);
}

async function readJson(res, label) {
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text.slice(0, 300) }; }
    if (!res.ok) {
        const msg = body?.error?.error_msg || body?.error?.message || body?.error_description || body?.message || body?.error || body?.raw || res.statusText;
        throw new HttpError(res.status === 401 || res.status === 403 ? 502 : (res.status >= 500 ? 502 : 400), `${label}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
    }
    return body;
}

// --------------------------------------------------------------------------
// Encrypted key/value storage for OAuth tokens (ops.kv_store)
// --------------------------------------------------------------------------
function cipherKey() {
    const secret = env('INTEGRATION_SECRET') || env('WEBHOOK_SECRET');
    if (!secret) throw new HttpError(503, 'Set INTEGRATION_SECRET on the server so account tokens can be stored encrypted.');
    return crypto.createHash('sha256').update(secret).digest();
}
function seal(obj) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', cipherKey(), iv);
    const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
    return { v: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}
function unseal(box) {
    if (!box?.data) return null;
    const d = crypto.createDecipheriv('aes-256-gcm', cipherKey(), Buffer.from(box.iv, 'base64'));
    d.setAuthTag(Buffer.from(box.tag, 'base64'));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]).toString('utf8'));
}
async function kvGet(key) {
    const { rows: [row] } = await pool.query('SELECT value FROM ops.kv_store WHERE key = $1', [key]);
    return row?.value || null;
}
async function kvSet(key, value) {
    await pool.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, now())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [key, JSON.stringify(value)]);
}
async function kvDel(key) { await pool.query('DELETE FROM ops.kv_store WHERE key = $1', [key]); }

// Shared with the calendar-link service, which keeps private calendar feed addresses encrypted the same way.
export { seal as sealSecret, unseal as unsealSecret, kvGet, kvSet };

// --------------------------------------------------------------------------
// E-signature: Dropbox Sign
// --------------------------------------------------------------------------
const DS_BASE = 'https://api.hellosign.com/v3';
const dsAuth = () => 'Basic ' + Buffer.from(env('DROPBOX_SIGN_API_KEY') + ':').toString('base64');

export const ESign = {
    configured: () => !missing('DROPBOX_SIGN_API_KEY').length,
    provider: 'Dropbox Sign',

    async test() {
        requireEnv('E-signature (Dropbox Sign)', 'DROPBOX_SIGN_API_KEY');
        const body = await readJson(await fetch(`${DS_BASE}/account`, { headers: { Authorization: dsAuth() }, signal: AbortSignal.timeout(15000) }), 'Dropbox Sign');
        return `Signed in as ${body?.account?.email_address || 'the API account'}.`;
    },

    /** files: [{ name, contentType, base64 }], signers: [{ name, email }] */
    async send({ title, subject, message, signers, files }) {
        requireEnv('E-signature (Dropbox Sign)', 'DROPBOX_SIGN_API_KEY');
        const people = (signers || []).filter(s => s?.email && /.+@.+\..+/.test(s.email));
        if (!people.length) throw new HttpError(400, 'Add at least one signer with a valid email.');
        if (!files?.length) throw new HttpError(400, 'Attach the document to be signed.');
        const form = new FormData();
        form.append('title', String(title || 'Contract').slice(0, 255));
        form.append('subject', String(subject || title || 'Please sign').slice(0, 255));
        if (message) form.append('message', String(message).slice(0, 5000));
        if (env('DROPBOX_SIGN_TEST_MODE') !== 'false') form.append('test_mode', '1'); // live signing needs DROPBOX_SIGN_TEST_MODE=false on a paid plan
        people.forEach((s, i) => {
            form.append(`signers[${i}][email_address]`, s.email.trim());
            form.append(`signers[${i}][name]`, String(s.name || s.email).trim());
            form.append(`signers[${i}][order]`, String(i));
        });
        files.forEach((f, i) => form.append(`file[${i}]`, new Blob([Buffer.from(f.base64, 'base64')], { type: f.contentType || 'application/pdf' }), f.name || `document-${i + 1}.pdf`));
        const body = await readJson(await fetch(`${DS_BASE}/signature_request/send`, { method: 'POST', headers: { Authorization: dsAuth() }, body: form, signal: AbortSignal.timeout(60000) }), 'Dropbox Sign');
        return ESign.shape(body.signature_request);
    },

    async status(requestId) {
        requireEnv('E-signature (Dropbox Sign)', 'DROPBOX_SIGN_API_KEY');
        const body = await readJson(await fetch(`${DS_BASE}/signature_request/${encodeURIComponent(requestId)}`, { headers: { Authorization: dsAuth() }, signal: AbortSignal.timeout(15000) }), 'Dropbox Sign');
        return ESign.shape(body.signature_request);
    },

    /** The signed document as one PDF (only once every signer has signed). */
    async files(requestId) {
        requireEnv('E-signature (Dropbox Sign)', 'DROPBOX_SIGN_API_KEY');
        const res = await fetch(`${DS_BASE}/signature_request/files/${encodeURIComponent(requestId)}?file_type=pdf`, { headers: { Authorization: dsAuth() }, signal: AbortSignal.timeout(60000) });
        if (!res.ok) throw new HttpError(502, `Dropbox Sign did not return the signed file (HTTP ${res.status}).`);
        return Buffer.from(await res.arrayBuffer());
    },

    shape(r) {
        if (!r) return null;
        return {
            provider: 'dropbox_sign', requestId: r.signature_request_id, title: r.title, testMode: Boolean(r.test_mode),
            complete: Boolean(r.is_complete), declined: Boolean(r.is_declined), detailsUrl: r.details_url || null,
            sentAt: r.created_at ? new Date(r.created_at * 1000).toISOString() : new Date().toISOString(),
            signers: (r.signatures || []).map(s => ({ name: s.signer_name, email: s.signer_email_address, status: s.status_code, signedAt: s.signed_at ? new Date(s.signed_at * 1000).toISOString() : null }))
        };
    }
};

// --------------------------------------------------------------------------
// OCR: AWS Textract (synchronous text detection: PNG, JPEG, single-page PDF/TIFF up to 10 MB)
// --------------------------------------------------------------------------
let textract = null;
export const Ocr = {
    configured: () => env('TEXTRACT_ENABLED') === 'true' && (env('AWS_USE_INSTANCE_ROLE') === 'true' || !missing('AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY').length),
    provider: 'AWS Textract',
    client() {
        if (env('TEXTRACT_ENABLED') !== 'true') throw new HttpError(503, 'Scan & OCR is not connected yet. Set TEXTRACT_ENABLED=true on the server (the AWS user also needs the textract:DetectDocumentText permission).');
        // With AWS_USE_INSTANCE_ROLE=true the AWS SDK uses the EC2 instance's IAM role instead of access keys.
        if (env('AWS_USE_INSTANCE_ROLE') !== 'true') requireEnv('Scan & OCR (AWS Textract)', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY');
        textract ||= new TextractClient({ region: env('TEXTRACT_REGION') || env('AWS_REGION') || 'us-east-1' });
        return textract;
    },
    async scan({ base64, contentType }) {
        const bytes = Buffer.from(String(base64 || ''), 'base64');
        if (!bytes.length) throw new HttpError(400, 'Choose a file to scan.');
        if (bytes.length > 10 * 1024 * 1024) throw new HttpError(400, 'The file is larger than 10 MB. Scan one page at a time.');
        if (contentType && !/^(image\/(png|jpe?g|tiff)|application\/pdf)$/i.test(contentType)) throw new HttpError(400, 'Scan & OCR reads PNG, JPEG, TIFF or a one-page PDF.');
        let out;
        try {
            out = await Ocr.client().send(new DetectDocumentTextCommand({ Document: { Bytes: bytes } }));
        } catch (e) {
            if (e instanceof HttpError) throw e;
            const msg = e?.name === 'UnsupportedDocumentException' ? 'Textract could not read this file. Multi-page PDFs must be scanned one page at a time.' : `AWS Textract: ${e.message}`;
            throw new HttpError(e?.name === 'AccessDeniedException' ? 502 : 400, msg);
        }
        const lines = (out.Blocks || []).filter(b => b.BlockType === 'LINE').map(b => ({ text: b.Text, confidence: Math.round(b.Confidence || 0) }));
        const avg = lines.length ? Math.round(lines.reduce((a, l) => a + l.confidence, 0) / lines.length) : 0;
        return { provider: 'aws_textract', pages: out.DocumentMetadata?.Pages || 1, lineCount: lines.length, confidence: avg, text: lines.map(l => l.text).join('\n'), lines };
    },
    async test() {
        Ocr.client();
        return 'Textract is enabled. Scan a document to confirm the AWS permission.';
    }
};

// --------------------------------------------------------------------------
// Calendar sync: Google Calendar and Microsoft 365 (one company calendar per provider)
// --------------------------------------------------------------------------
const CAL = {
    google: {
        label: 'Google Calendar', vars: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
        authUrl: 'https://accounts.google.com/o/oauth2/v2/auth', tokenUrl: 'https://oauth2.googleapis.com/token',
        scope: 'https://www.googleapis.com/auth/calendar.events openid email',
        extra: { access_type: 'offline', prompt: 'consent' },
        id: () => env('GOOGLE_CLIENT_ID'), secret: () => env('GOOGLE_CLIENT_SECRET')
    },
    microsoft: {
        label: 'Outlook (Microsoft 365)', vars: ['MS_CLIENT_ID', 'MS_CLIENT_SECRET'],
        get authUrl() { return `https://login.microsoftonline.com/${env('MS_TENANT_ID') || 'common'}/oauth2/v2.0/authorize`; },
        get tokenUrl() { return `https://login.microsoftonline.com/${env('MS_TENANT_ID') || 'common'}/oauth2/v2.0/token`; },
        scope: 'offline_access openid email Calendars.ReadWrite User.Read',
        extra: { prompt: 'select_account' },
        id: () => env('MS_CLIENT_ID'), secret: () => env('MS_CLIENT_SECRET')
    }
};
const calKey = p => `integration:calendar:${p}`;
function calProvider(p) {
    const c = CAL[p];
    if (!c) throw new HttpError(404, 'Unknown calendar provider.');
    return c;
}
function redirectUri(p) {
    const base = (env('PUBLIC_APP_ORIGIN') || env('PUBLIC_API_URL')).replace(/\/+$/, '');
    if (!base) throw new HttpError(503, 'Set PUBLIC_APP_ORIGIN on the server so the sign-in page knows where to return.');
    return `${base.replace(/\/api(\/v1)?$/, '')}/api/v1/calendar-sync/${p}/callback`;
}

export const CalendarSync = {
    providers: Object.keys(CAL),
    configured: p => !missing(...calProvider(p).vars).length,
    redirectUri,

    async status() {
        const out = {};
        for (const p of Object.keys(CAL)) {
            const stored = await kvGet(calKey(p)).catch(() => null);
            out[p] = { label: CAL[p].label, configured: CalendarSync.configured(p), connected: Boolean(stored?.token), account: stored?.account || null, connectedAt: stored?.connectedAt || null, missing: missing(...CAL[p].vars) };
        }
        return out;
    },

    /** Returns the provider sign-in URL. state is bound to the session that started it. */
    async startUrl(p, actor) {
        const c = calProvider(p);
        requireEnv(c.label, ...c.vars);
        const state = crypto.randomBytes(18).toString('base64url');
        await kvSet(`integration:oauth_state:${state}`, { p, actor, at: Date.now() });
        const q = new URLSearchParams({ client_id: c.id(), redirect_uri: redirectUri(p), response_type: 'code', scope: c.scope, state, ...c.extra });
        return `${c.authUrl}?${q}`;
    },

    async finish(p, { code, state }) {
        const c = calProvider(p);
        const saved = state ? await kvGet(`integration:oauth_state:${state}`) : null;
        if (state) await kvDel(`integration:oauth_state:${state}`);
        if (!saved || saved.p !== p || Date.now() - saved.at > 15 * 60 * 1000) throw new HttpError(400, 'This sign-in link expired. Start the connection again from the Calendar page.');
        const tok = await CalendarSync.tokenRequest(c, { grant_type: 'authorization_code', code, redirect_uri: redirectUri(p) });
        if (!tok.refresh_token) throw new HttpError(400, `${c.label} did not return offline access. Remove HushHawk from the account's connected apps and connect again.`);
        const account = await CalendarSync.whoAmI(p, tok.access_token).catch(() => null);
        await kvSet(calKey(p), { token: seal({ refresh: tok.refresh_token }), account, connectedAt: new Date().toISOString(), connectedBy: saved.actor });
        return { provider: p, account, actor: saved.actor };
    },

    async disconnect(p) { calProvider(p); await kvDel(calKey(p)); return { provider: p, connected: false }; },

    async tokenRequest(c, params) {
        const res = await fetch(c.tokenUrl, {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ client_id: c.id(), client_secret: c.secret(), ...(c === CAL.microsoft ? { scope: c.scope } : {}), ...params }),
            signal: AbortSignal.timeout(15000)
        });
        return readJson(res, c.label);
    },

    async accessToken(p) {
        const c = calProvider(p);
        requireEnv(c.label, ...c.vars);
        const stored = await kvGet(calKey(p));
        const secret = unseal(stored?.token);
        if (!secret?.refresh) throw new HttpError(409, `${c.label} is not connected. Use Connect on the Calendar page.`);
        const tok = await CalendarSync.tokenRequest(c, { grant_type: 'refresh_token', refresh_token: secret.refresh });
        if (tok.refresh_token && tok.refresh_token !== secret.refresh) await kvSet(calKey(p), { ...stored, token: seal({ refresh: tok.refresh_token }) });
        return tok.access_token;
    },

    async whoAmI(p, token) {
        if (p === 'google') {
            const b = await readJson(await fetch('https://www.googleapis.com/calendar/v3/calendars/primary', { headers: { Authorization: `Bearer ${token}` } }), 'Google Calendar');
            return b?.id || null;
        }
        const b = await readJson(await fetch('https://graph.microsoft.com/v1.0/me', { headers: { Authorization: `Bearer ${token}` } }), 'Microsoft 365');
        return b?.mail || b?.userPrincipalName || null;
    },

    /** Events between two ISO dates, shaped like the HushHawk calendar. */
    async events(p, { from, to }) {
        const token = await CalendarSync.accessToken(p);
        const start = new Date(from || Date.now() - 7 * 864e5).toISOString();
        const end = new Date(to || Date.now() + 60 * 864e5).toISOString();
        if (p === 'google') {
            const q = new URLSearchParams({ timeMin: start, timeMax: end, singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
            const b = await readJson(await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) }), 'Google Calendar');
            return (b.items || []).filter(e => e.status !== 'cancelled').map(e => shapeExternal('google', e.id, e.summary, e.start?.dateTime || e.start?.date, e.end?.dateTime || e.end?.date, !e.start?.dateTime, e.location, e.htmlLink, e.hangoutLink || e.conferenceData?.entryPoints?.[0]?.uri));
        }
        const q = new URLSearchParams({ startDateTime: start, endDateTime: end, $top: '250', $orderby: 'start/dateTime' });
        const b = await readJson(await fetch(`https://graph.microsoft.com/v1.0/me/calendarView?${q}`, { headers: { Authorization: `Bearer ${token}`, Prefer: 'outlook.timezone="UTC"' }, signal: AbortSignal.timeout(20000) }), 'Microsoft 365');
        return (b.value || []).filter(e => !e.isCancelled).map(e => shapeExternal('microsoft', e.id, e.subject, e.start?.dateTime && e.start.dateTime + 'Z', e.end?.dateTime && e.end.dateTime + 'Z', e.isAllDay, e.location?.displayName, e.webLink, e.onlineMeeting?.joinUrl));
    },

    /** Pushes a HushHawk appointment ({title,date,time,address,notes}) to the connected calendar. */
    async push(p, ev, timeZone) {
        const token = await CalendarSync.accessToken(p);
        const startLocal = toLocalIso(ev.date, ev.time);
        const endLocal = toLocalIso(ev.date, ev.time, 60);
        const tz = timeZone || env('OUTREACH_TIMEZONE') || 'America/New_York';
        const desc = [ev.notes, ev.contactName && `Contact: ${ev.contactName}`, ev.phone && `Phone: ${ev.phone}`, 'Added from HushHawk'].filter(Boolean).join('\n');
        if (p === 'google') {
            const body = { summary: ev.title, location: ev.address || undefined, description: desc, start: { dateTime: startLocal, timeZone: tz }, end: { dateTime: endLocal, timeZone: tz } };
            const b = await readJson(await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), 'Google Calendar');
            return { provider: p, externalId: b.id, link: b.htmlLink };
        }
        const body = { subject: ev.title, body: { contentType: 'text', content: desc }, location: { displayName: ev.address || '' }, start: { dateTime: startLocal, timeZone: tz }, end: { dateTime: endLocal, timeZone: tz } };
        const b = await readJson(await fetch('https://graph.microsoft.com/v1.0/me/events', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), 'Microsoft 365');
        return { provider: p, externalId: b.id, link: b.webLink };
    }
};

function shapeExternal(provider, id, title, start, end, allDay, location, link, meetingUrl) {
    const s = start ? new Date(start) : null;
    return { id: `${provider}:${id}`, provider, external: true, title: title || '(no title)', start: s ? s.toISOString() : null, end: end ? new Date(end).toISOString() : null, allDay: Boolean(allDay), date: allDay ? String(start).slice(0, 10) : null, address: location || '', link: link || null, meetingUrl: meetingUrl || null };
}

/** "2026-12-10" + "2:30 PM" (or "14:30") -> "2026-12-10T14:30:00" (+minutes). */
function toLocalIso(date, time, plusMinutes = 0) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) throw new HttpError(400, 'The appointment has no valid date.');
    const m = String(time || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m\.?)?$/i);
    let h = m ? Number(m[1]) : 9;
    const min = m?.[2] ? Number(m[2]) : 0;
    if (m?.[3]) { const pm = /^p/i.test(m[3]); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
    const d = new Date(Date.UTC(...date.split('-').map((v, i) => Number(v) - (i === 1 ? 1 : 0)), h, min + plusMinutes));
    return d.toISOString().slice(0, 19);
}

// --------------------------------------------------------------------------
// Video meetings: Zoom Server-to-Server OAuth
// --------------------------------------------------------------------------
let zoomToken = null;
const ZOOM_VARS = ['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET'];
export const Zoom = {
    configured: () => !missing(...ZOOM_VARS).length,
    provider: 'Zoom',
    async token() {
        requireEnv('Zoom', ...ZOOM_VARS);
        if (zoomToken && zoomToken.exp > Date.now() + 60000) return zoomToken.value;
        const res = await fetch(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(env('ZOOM_ACCOUNT_ID'))}`, {
            method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(`${env('ZOOM_CLIENT_ID')}:${env('ZOOM_CLIENT_SECRET')}`).toString('base64') }, signal: AbortSignal.timeout(15000)
        });
        const b = await readJson(res, 'Zoom');
        zoomToken = { value: b.access_token, exp: Date.now() + (b.expires_in || 3600) * 1000 };
        return zoomToken.value;
    },
    async api(path, init = {}) {
        const token = await Zoom.token();
        const res = await fetch(`https://api.zoom.us/v2${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) }, signal: AbortSignal.timeout(20000) });
        if (res.status === 204) return null;
        return readJson(res, 'Zoom');
    },
    user: () => encodeURIComponent(env('ZOOM_USER') || 'me'),
    async test() { const u = await Zoom.api(`/users/${Zoom.user()}`); return `Connected to the Zoom account of ${u.email || u.id}.`; },

    async create({ topic, date, time, durationMinutes, agenda, timeZone }) {
        if (!topic) throw new HttpError(400, 'A meeting topic is required.');
        const start = date ? toLocalIso(date, time) : undefined;
        const b = await Zoom.api(`/users/${Zoom.user()}/meetings`, {
            method: 'POST',
            body: JSON.stringify({ topic: String(topic).slice(0, 200), type: start ? 2 : 1, start_time: start, timezone: timeZone || env('OUTREACH_TIMEZONE') || 'America/New_York', duration: Number(durationMinutes) || 30, agenda: agenda ? String(agenda).slice(0, 2000) : undefined, settings: { auto_recording: env('ZOOM_AUTO_RECORD') === 'false' ? 'none' : 'cloud', join_before_host: true } })
        });
        return { id: String(b.id), topic: b.topic, start: b.start_time || null, joinUrl: b.join_url, startUrl: b.start_url, password: b.password || null };
    },

    async upcoming() {
        const b = await Zoom.api(`/users/${Zoom.user()}/meetings?type=upcoming&page_size=100`);
        return (b.meetings || []).map(m => ({ id: String(m.id), topic: m.topic, start: m.start_time || null, duration: m.duration, joinUrl: m.join_url }));
    },

    async recordings({ from, to }) {
        const f = (from ? new Date(from) : new Date(Date.now() - 30 * 864e5)).toISOString().slice(0, 10);
        const t = (to ? new Date(to) : new Date()).toISOString().slice(0, 10);
        const b = await Zoom.api(`/users/${Zoom.user()}/recordings?from=${f}&to=${t}&page_size=100`);
        return (b.meetings || []).map(m => ({
            uuid: m.uuid, id: String(m.id), topic: m.topic, start: m.start_time, duration: m.duration, shareUrl: m.share_url || null,
            files: (m.recording_files || []).map(r => ({ id: r.id, type: r.file_type, recordingType: r.recording_type, size: r.file_size, playUrl: r.play_url || null, status: r.status })),
            hasTranscript: (m.recording_files || []).some(r => r.file_type === 'TRANSCRIPT')
        }));
    },

    /** Transcript text for one recorded meeting (VTT cues collapsed to "Speaker: text" lines). */
    async transcript(meetingUuid) {
        const id = encodeURIComponent(encodeURIComponent(meetingUuid)); // Zoom requires double-encoding for UUIDs with / or //
        const b = await Zoom.api(`/meetings/${id}/recordings`);
        const file = (b.recording_files || []).find(r => r.file_type === 'TRANSCRIPT');
        if (!file?.download_url) throw new HttpError(404, 'This recording has no transcript. Turn on "Audio transcript" in the Zoom cloud recording settings.');
        const res = await fetch(file.download_url, { headers: { Authorization: `Bearer ${await Zoom.token()}` }, signal: AbortSignal.timeout(30000) });
        if (!res.ok) throw new HttpError(502, `Zoom: transcript download failed (${res.status}).`);
        const vtt = await res.text();
        const lines = vtt.split(/\r?\n/).filter(l => l && !/^WEBVTT/.test(l) && !/^\d+$/.test(l) && !/-->/.test(l));
        return { topic: b.topic, start: b.start_time, text: lines.join('\n') };
    }
};

export function integrationCapabilities() {
    const ai = Boolean(env('GEMINI_API_KEY') || env('OPENAI_API_KEY'));
    return {
        esign: { configured: ESign.configured(), provider: ESign.provider, testMode: env('DROPBOX_SIGN_TEST_MODE') !== 'false', missing: missing('DROPBOX_SIGN_API_KEY') },
        ocr: { configured: Ocr.configured(), provider: Ocr.provider, missing: env('TEXTRACT_ENABLED') === 'true' ? (env('AWS_USE_INSTANCE_ROLE') === 'true' ? [] : missing('AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY')) : ['TEXTRACT_ENABLED'] },
        zoom: { configured: Zoom.configured(), provider: Zoom.provider, missing: missing(...ZOOM_VARS) },
        ai: { configured: ai, provider: env('GEMINI_API_KEY') ? 'Google Gemini' : (env('OPENAI_API_KEY') ? 'OpenAI' : null), missing: ai ? [] : ['GEMINI_API_KEY or OPENAI_API_KEY'] },
        google: { configured: CalendarSync.configured('google'), missing: missing(...CAL.google.vars) },
        microsoft: { configured: CalendarSync.configured('microsoft'), missing: missing(...CAL.microsoft.vars) }
    };
}
