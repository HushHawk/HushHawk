/**
 * @file backend/src/services/integrationHub.js
 * Connectors for outside accounts the client signs up for. Each one is switched on by its
 * environment variables alone (see docs/INTEGRATIONS_SETUP.md); until they are set, every call
 * fails with a 503 that names exactly which variables are missing. Nothing here is simulated.
 *
 *  - E-signature ........ SignNow (SIGNNOW_API_KEY), or Dropbox Sign (DROPBOX_SIGN_API_KEY). SignNow wins when both are set.
 *  - OCR ................. AWS Textract (TEXTRACT_ENABLED=true + the AWS keys already used for S3)
 *  - Calendar sync ....... Google Calendar (GOOGLE_CLIENT_ID/SECRET), Microsoft 365 (MS_CLIENT_ID/SECRET) and Zoho Calendar (ZOHO_CLIENT_ID/SECRET)
 *  - Video meetings ...... Zoom Server-to-Server OAuth (ZOOM_ACCOUNT_ID/CLIENT_ID/CLIENT_SECRET)
 */
import crypto from 'crypto';
import { TextractClient, DetectDocumentTextCommand } from '@aws-sdk/client-textract';
import { pool } from '../store/pgClient.js';
import { HttpError } from './eventService.js';
import { Slack } from './slackService.js';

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
        const msg = body?.error?.error_msg || body?.error?.message || body?.errors?.[0]?.message || body?.error_description || body?.message || body?.error || body?.raw || res.statusText;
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

/**
 * Microsoft Teams on the free plan: Microsoft lets only paid work accounts create meetings from outside,
 * so the team keeps one standing Teams meeting link (made once in Teams, Meet, Create a meeting link).
 * A meeting saved with Teams gets that link.
 */
const TEAMS_KEY = 'meetings:teams-link';
const TEAMS_URL = /^https:\/\/(teams\.live\.com\/meet\/[A-Za-z0-9?=&._-]+|teams\.microsoft\.com\/(l\/meetup-join|meet)\/[^\s<>"]+)$/;
export const TeamsLink = {
    async get() { const v = await kvGet(TEAMS_KEY); return v?.url ? v : null; },
    async set(url, actor) {
        const clean = String(url || '').trim();
        if (!clean) { await kvSet(TEAMS_KEY, {}); return null; }
        if (!TEAMS_URL.test(clean)) throw new HttpError(400, 'Paste a Teams meeting link (https://teams.live.com/meet/... or https://teams.microsoft.com/...).');
        const v = { url: clean, setBy: actor || 'Administrator', at: new Date().toISOString() };
        await kvSet(TEAMS_KEY, v);
        return v;
    },
    async require() {
        const v = await TeamsLink.get();
        if (!v) throw new HttpError(409, 'Save the team Teams link first: Video Meetings, Microsoft Teams tile.');
        return v.url;
    }
};

// --------------------------------------------------------------------------
// E-signature: Dropbox Sign
// --------------------------------------------------------------------------
const DS_BASE = 'https://api.hellosign.com/v3';
const dsAuth = () => 'Basic ' + Buffer.from(env('DROPBOX_SIGN_API_KEY') + ':').toString('base64');

const DropboxSign = {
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
        return DropboxSign.shape(body.signature_request);
    },

    async status(requestId) {
        requireEnv('E-signature (Dropbox Sign)', 'DROPBOX_SIGN_API_KEY');
        const body = await readJson(await fetch(`${DS_BASE}/signature_request/${encodeURIComponent(requestId)}`, { headers: { Authorization: dsAuth() }, signal: AbortSignal.timeout(15000) }), 'Dropbox Sign');
        return DropboxSign.shape(body.signature_request);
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
// E-signature: SignNow (API key from the SignNow API dashboard > Apps and Keys > API Keys; used as a Bearer token)
// One host for development and live apps; an app in development mode adds SignNow's own limits, not a test flag here.
// --------------------------------------------------------------------------
const SN_BASE = 'https://api.signnow.com';
const snHead = (extra = {}) => ({ Authorization: `Bearer ${env('SIGNNOW_API_KEY')}`, Accept: 'application/json', ...extra });
const SN_LABEL = 'E-signature (SignNow)';
let snSender = null;

const SignNow = {
    configured: () => !missing('SIGNNOW_API_KEY').length,
    provider: 'SignNow',

    async me() {
        requireEnv(SN_LABEL, 'SIGNNOW_API_KEY');
        return readJson(await fetch(`${SN_BASE}/user`, { headers: snHead(), signal: AbortSignal.timeout(15000) }), 'SignNow');
    },

    async test() {
        const u = await SignNow.me();
        return `Signed in as ${u?.primary_email || (u?.emails || [])[0] || 'the API account'}.`;
    },

    /** Invites must come "from" the SignNow account's own email. */
    async sender() {
        if (env('SIGNNOW_SENDER_EMAIL')) return env('SIGNNOW_SENDER_EMAIL');
        if (!snSender) { const u = await SignNow.me(); snSender = u?.primary_email || (u?.emails || [])[0] || null; }
        if (!snSender) throw new HttpError(502, 'SignNow did not say which email the account uses. Set SIGNNOW_SENDER_EMAIL on the server.');
        return snSender;
    },

    /** Uploads the document, then sends each signer a free-form invite (they sign anywhere on it; no fields needed). */
    async send({ title, subject, message, signers, files }) {
        requireEnv(SN_LABEL, 'SIGNNOW_API_KEY');
        const people = (signers || []).filter(s => s?.email && /.+@.+\..+/.test(s.email));
        if (!people.length) throw new HttpError(400, 'Add at least one signer with a valid email.');
        if (!files?.length) throw new HttpError(400, 'Attach the document to be signed.');
        if (files.length > 1) throw new HttpError(400, 'SignNow signs one document at a time. Attach a single PDF.');
        const from = await SignNow.sender();
        const f = files[0];
        const name = String(title || f.name || 'Contract').slice(0, 255);
        const form = new FormData();
        form.append('file', new Blob([Buffer.from(f.base64, 'base64')], { type: f.contentType || 'application/pdf' }), f.name || 'contract.pdf');
        form.append('name', name);
        const doc = await readJson(await fetch(`${SN_BASE}/document`, { method: 'POST', headers: snHead(), body: form, signal: AbortSignal.timeout(60000) }), 'SignNow');
        if (!doc?.id) throw new HttpError(502, 'SignNow did not return the uploaded document.');
        const sent = [];
        for (const s of people) {
            const body = { to: s.email.trim(), from, subject: String(subject || title || 'Please sign').slice(0, 100) };
            if (message) body.message = String(message).slice(0, 200);
            try {
                await SignNow.invite(doc.id, body);
                sent.push(s);
            } catch (e) {
                if (!sent.length) throw e; // nothing went out: report the real reason
                throw new HttpError(502, `Sent to ${sent.map(x => x.email).join(', ')}, but not to ${s.email}: ${e.message}`);
            }
        }
        return SignNow.shape({ id: doc.id, document_name: name }, people, new Date().toISOString());
    },

    /** Lower SignNow plans refuse a custom subject or message (error 65582); then the standard SignNow invite is sent. */
    async invite(documentId, body) {
        const post = b => fetch(`${SN_BASE}/document/${encodeURIComponent(documentId)}/invite`, { method: 'POST', headers: snHead({ 'Content-Type': 'application/json' }), body: JSON.stringify(b), signal: AbortSignal.timeout(30000) });
        let res = await post(body);
        if (res.status === 400 && (body.subject || body.message)) {
            const text = await res.clone().text();
            if (/65582|subscription plan to personali[sz]e/i.test(text)) res = await post({ to: body.to, from: body.from });
        }
        return readJson(res, 'SignNow');
    },

    /** Who has signed: free-form signers show up in the document's signatures (and as the fulfiller of signed fields). */
    async status(documentId, known = {}) {
        requireEnv(SN_LABEL, 'SIGNNOW_API_KEY');
        const d = await readJson(await fetch(`${SN_BASE}/document/${encodeURIComponent(documentId)}`, { headers: snHead(), signal: AbortSignal.timeout(15000) }), 'SignNow');
        return SignNow.shape(d, known.signers || [], known.sentAt);
    },

    /** The signed document, with every signature in place, as one PDF. */
    async files(documentId) {
        requireEnv(SN_LABEL, 'SIGNNOW_API_KEY');
        const res = await fetch(`${SN_BASE}/document/${encodeURIComponent(documentId)}/download?type=collapsed`, { headers: snHead({ Accept: 'application/pdf' }), signal: AbortSignal.timeout(60000) });
        if (!res.ok) throw new HttpError(502, `SignNow did not return the signed file (HTTP ${res.status}).`);
        return Buffer.from(await res.arrayBuffer());
    },

    shape(d, signers, sentAt) {
        if (!d) return null;
        const signedBy = new Map();
        for (const s of d.signatures || []) if (s?.email) signedBy.set(String(s.email).toLowerCase(), s.created ? new Date(Number(s.created) * 1000).toISOString() : null);
        for (const f of d.fields || []) if (f?.fulfiller && /signature|initials/i.test(f.type || '')) { const k = String(f.fulfiller).toLowerCase(); if (!signedBy.has(k)) signedBy.set(k, null); }
        const declined = new Set((d.field_invites || []).filter(i => /declin/i.test(i.status || '') || i.is_full_declined).map(i => String(i.email || '').toLowerCase()));
        const list = (signers.length ? signers : (d.field_invites || []).map(i => ({ name: i.email, email: i.email }))).map(s => {
            const k = String(s.email || '').toLowerCase();
            return { name: s.name || s.email, email: s.email, status: signedBy.has(k) ? 'signed' : declined.has(k) ? 'declined' : 'awaiting_signature', signedAt: signedBy.get(k) || null };
        });
        return {
            provider: 'signnow', requestId: d.id, title: d.document_name || null, testMode: false,
            complete: list.length > 0 && list.every(s => s.status === 'signed'), declined: list.some(s => s.status === 'declined'),
            detailsUrl: null, sentAt: sentAt || (d.created ? new Date(Number(d.created) * 1000).toISOString() : new Date().toISOString()), signers: list
        };
    }
};

/** The e-signature service in use: SignNow when its key is set, otherwise Dropbox Sign. Status and files follow the service a request was sent with. */
const esignFor = provider => (provider === 'signnow' ? SignNow : provider === 'dropbox_sign' ? DropboxSign : (SignNow.configured() ? SignNow : DropboxSign));
export const ESign = {
    configured: () => SignNow.configured() || DropboxSign.configured(),
    get provider() { return esignFor().provider; },
    test: () => esignFor().test(),
    send: args => esignFor().send(args),
    status: (requestId, known = {}) => esignFor(known.provider).status(requestId, known),
    files: (requestId, provider) => esignFor(provider).files(requestId),
    shape: r => DropboxSign.shape(r)
};
export { SignNow as _SignNowForTests };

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
        // Mail.Send lets HushHawk send email as the connected work mailbox (no SMTP password, works with MFA).
        scope: 'offline_access openid email Calendars.ReadWrite User.Read Mail.Send',
        extra: { prompt: 'select_account' },
        id: () => env('MS_CLIENT_ID'), secret: () => env('MS_CLIENT_SECRET')
    },
    // Zoho keeps each account in one region (US, EU, India...). The sign-in returns that region's accounts server,
    // which is kept with the connection and used for every token after; the calendar API host follows it.
    zoho: {
        label: 'Zoho Calendar', vars: ['ZOHO_CLIENT_ID', 'ZOHO_CLIENT_SECRET'],
        authUrl: 'https://accounts.zoho.com/oauth/v2/auth', tokenUrl: 'https://accounts.zoho.com/oauth/v2/token',
        scope: 'ZohoCalendar.calendar.READ,ZohoCalendar.event.ALL',
        extra: { access_type: 'offline', prompt: 'consent' },
        id: () => env('ZOHO_CLIENT_ID'), secret: () => env('ZOHO_CLIENT_SECRET')
    },
    // Webex is a meeting service, not a calendar: the connection is used only to create Webex meetings.
    webex: {
        label: 'Webex', vars: ['WEBEX_CLIENT_ID', 'WEBEX_CLIENT_SECRET'], video: true,
        authUrl: 'https://webexapis.com/v1/authorize', tokenUrl: 'https://webexapis.com/v1/access_token',
        scope: 'spark:people_read meeting:schedules_read meeting:schedules_write',
        extra: {},
        id: () => env('WEBEX_CLIENT_ID'), secret: () => env('WEBEX_CLIENT_SECRET')
    }
};

/** Only a real Zoho accounts server may receive the client secret and the sign-in code. */
export function zohoAccountsServer(raw) {
    if (!raw) return 'https://accounts.zoho.com';
    let u;
    try { u = new URL(String(raw)); } catch { throw new HttpError(400, 'Zoho returned an unknown sign-in region.'); }
    if (u.protocol !== 'https:' || u.port || u.pathname.replace(/\/+$/, '') || u.search || !/^accounts\.(zoho|zohocloud)\.[a-z]{2,4}(\.[a-z]{2})?$/.test(u.hostname)) throw new HttpError(400, 'Zoho returned an unknown sign-in region.');
    return `https://${u.hostname}`;
}
/** accounts.zoho.eu -> https://calendar.zoho.eu/api/v1 (ZOHO_CALENDAR_API overrides it). */
export function zohoCalendarBase(accountsServer) {
    if (env('ZOHO_CALENDAR_API')) return env('ZOHO_CALENDAR_API').replace(/\/+$/, '');
    const host = new URL(accountsServer || 'https://accounts.zoho.com').hostname.replace(/^accounts\./, 'calendar.');
    return `https://${host}/api/v1`;
}
const tokenCache = new Map(); // provider -> { token, until }: Zoho allows only 10 new access tokens per 10 minutes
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
        const out = {}, health = await ConnectionHealth.all();
        for (const p of Object.keys(CAL)) {
            const stored = await kvGet(calKey(p)).catch(() => null), problem = stored?.token && health[p]?.ok === false ? health[p] : null;
            out[p] = { label: CAL[p].label, configured: CalendarSync.configured(p), connected: Boolean(stored?.token) && !problem, problem, account: stored?.account || null, connectedAt: stored?.connectedAt || null, missing: missing(...CAL[p].vars) };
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

    async finish(p, { code, state, accountsServer }) {
        const c = calProvider(p);
        const saved = state ? await kvGet(`integration:oauth_state:${state}`) : null;
        if (state) await kvDel(`integration:oauth_state:${state}`);
        if (!saved || saved.p !== p || Date.now() - saved.at > 15 * 60 * 1000) throw new HttpError(400, 'This sign-in link expired. Start the connection again from the Calendar page.');
        const region = p === 'zoho' ? { accountsServer: zohoAccountsServer(accountsServer) } : {};
        const tok = await CalendarSync.tokenRequest(c, { grant_type: 'authorization_code', code, redirect_uri: redirectUri(p) }, region);
        if (!tok.refresh_token) throw new HttpError(400, `${c.label} did not return offline access. Remove HushHawk from the account's connected apps and connect again.`);
        tokenCache.delete(p);
        const account = await CalendarSync.whoAmI(p, tok.access_token, region).catch(() => null);
        const mail = p === 'microsoft' && /(^|\s)(https:\/\/graph\.microsoft\.com\/)?Mail\.Send(\s|$)/i.test(String(tok.scope || ''));
        await kvSet(calKey(p), { token: seal({ refresh: tok.refresh_token }), account, connectedAt: new Date().toISOString(), connectedBy: saved.actor, ...(p === 'microsoft' ? { mail } : {}), ...region });
        await ConnectionHealth.markOk(p);
        return { provider: p, account, actor: saved.actor };
    },

    async disconnect(p) { calProvider(p); tokenCache.delete(p); await kvDel(calKey(p)); await ConnectionHealth.markOk(p); return { provider: p, connected: false }; },

    async tokenRequest(c, params, region = {}) {
        const url = c === CAL.zoho ? `${zohoAccountsServer(region.accountsServer)}/oauth/v2/token` : c.tokenUrl;
        const res = await fetch(url, {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ client_id: c.id(), client_secret: c.secret(), ...(c === CAL.microsoft ? { scope: c.scope } : {}), ...params }),
            signal: AbortSignal.timeout(15000)
        });
        return readJson(res, c.label);
    },

    async accessToken(p) {
        const c = calProvider(p);
        requireEnv(c.label, ...c.vars);
        const hit = tokenCache.get(p);
        if (hit && hit.until > Date.now()) return hit.token;
        const stored = await kvGet(calKey(p));
        const secret = unseal(stored?.token);
        if (!secret?.refresh) throw new HttpError(409, `${c.label} is not connected. Use Connect on the Calendar page.`);
        let tok;
        try {
            tok = await CalendarSync.tokenRequest(c, { grant_type: 'refresh_token', refresh_token: secret.refresh }, stored);
            // Zoho answers a refused sign-in with 200 and an error field
            if (!tok?.access_token) throw new HttpError(400, `${c.label}: ${tok?.error || 'no access token was returned'}`);
        } catch (err) { await ConnectionHealth.report(p, err); throw err; }
        if (tok.refresh_token && tok.refresh_token !== secret.refresh) await kvSet(calKey(p), { ...stored, token: seal({ refresh: tok.refresh_token }) });
        const life = Number(tok.expires_in) > 0 ? Number(tok.expires_in) : 3600;
        tokenCache.set(p, { token: tok.access_token, until: Date.now() + Math.max(60, life - 120) * 1000 });
        return tok.access_token;
    },

    /** Zoho calls go to the region the account signed in from, to its default calendar (found once, then kept). */
    async zoho(path, { method = 'GET', query, headers = {} } = {}) {
        const token = await CalendarSync.accessToken('zoho');
        const stored = await kvGet(calKey('zoho'));
        const base = zohoCalendarBase(stored?.accountsServer);
        let uid = stored?.calendarUid;
        if (!uid) {
            const b = await readJson(await fetch(`${base}/calendars`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) }), 'Zoho Calendar');
            const cal = (b?.calendars || []).find(x => x.isdefault) || (b?.calendars || [])[0];
            if (!cal?.uid) throw new HttpError(502, 'Zoho Calendar has no calendar on this account.');
            uid = cal.uid;
            await kvSet(calKey('zoho'), { ...stored, calendarUid: uid, calendarName: cal.name || null });
        }
        const q = query ? `?${new URLSearchParams(query)}` : '';
        return readJson(await fetch(`${base}/calendars/${encodeURIComponent(uid)}${path}${q}`, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(20000) }), 'Zoho Calendar');
    },

    async whoAmI(p, token, region = {}) {
        if (p === 'zoho') {
            const b = await readJson(await fetch(`${zohoCalendarBase(region.accountsServer)}/calendars`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) }), 'Zoho Calendar');
            const cal = (b?.calendars || []).find(x => x.isdefault) || (b?.calendars || [])[0];
            return cal?.name ? `${cal.name} calendar` : null;
        }
        if (p === 'google') {
            const b = await readJson(await fetch('https://www.googleapis.com/calendar/v3/calendars/primary', { headers: { Authorization: `Bearer ${token}` } }), 'Google Calendar');
            return b?.id || null;
        }
        if (p === 'webex') {
            const b = await readJson(await fetch('https://webexapis.com/v1/people/me', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) }), 'Webex');
            return (b?.emails || [])[0] || b?.displayName || null;
        }
        const b = await readJson(await fetch('https://graph.microsoft.com/v1.0/me', { headers: { Authorization: `Bearer ${token}` } }), 'Microsoft 365');
        return b?.mail || b?.userPrincipalName || null;
    },

    /** Events between two ISO dates, shaped like the HushHawk calendar. */
    async events(p, { from, to }) {
        if (CAL[p]?.video) return [];
        if (p === 'zoho') return CalendarSync.zohoEvents(new Date(from || Date.now() - 7 * 864e5), new Date(to || Date.now() + 60 * 864e5));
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

    /** Zoho lists at most 31 days per request, so longer ranges are read in pieces. */
    async zohoEvents(from, to) {
        const out = [], seen = new Set();
        for (let s = new Date(from); s < to; s = new Date(s.getTime() + 30 * 864e5)) {
            const e = new Date(Math.min(to.getTime(), s.getTime() + 30 * 864e5));
            const b = await CalendarSync.zoho('/events', { query: { range: JSON.stringify({ start: zohoDay(s), end: zohoDay(e) }) } });
            for (const x of b?.events || []) {
                const key = `${x.uid}|${x.dateandtime?.start || x.start || ''}`;
                if (seen.has(key) || /cancel|delet/i.test(x.estatus || '')) continue;
                seen.add(key);
                const st = parseZohoTime(x.dateandtime?.start || x.start), en = parseZohoTime(x.dateandtime?.end || x.end);
                out.push(shapeExternal('zoho', x.uid, x.title, st, en, Boolean(x.isallday), x.location, x.viewEventURL, x.app_data?.meetingdata?.meetinglink));
            }
        }
        return out;
    },

    /**
     * Creates a Google Meet link by adding the meeting to the connected Google Calendar with a Meet conference
     * (Calendar API, conferenceDataVersion=1). Uses the calendar connection made on the Calendar page; no password is stored.
     */
    async createMeet({ title, date, time, durationMinutes = 60, notes = '', timeZone } = {}) {
        const token = await CalendarSync.accessToken('google');
        const tz = timeZone || env('OUTREACH_TIMEZONE') || 'America/New_York';
        const minutes = Math.min(Math.max(Number(durationMinutes) || 60, 5), 600);
        const body = {
            summary: String(title || 'Meeting').slice(0, 250), description: [notes, 'Scheduled from HushHawk'].filter(Boolean).join('\n'),
            start: { dateTime: toLocalIso(date, time), timeZone: tz }, end: { dateTime: toLocalIso(date, time, minutes), timeZone: tz },
            conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } }
        };
        const b = await readJson(await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1', {
            method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) }), 'Google Calendar');
        const joinUrl = b.hangoutLink || (b.conferenceData?.entryPoints || []).find(e => e.entryPointType === 'video')?.uri;
        if (!joinUrl) throw new HttpError(502, 'Google Calendar saved the meeting but did not create a Meet link. Check that Google Meet is allowed on this Google account.');
        return { joinUrl, externalId: b.id, calendarLink: b.htmlLink || null };
    },

    /** Schedules a Webex meeting on the connected Webex account and returns its join link. With no date it starts in two minutes. */
    async createWebex({ title, date, time, durationMinutes = 60, notes = '', timeZone } = {}) {
        const token = await CalendarSync.accessToken('webex');
        const tz = timeZone || env('OUTREACH_TIMEZONE') || 'America/New_York';
        const minutes = Math.min(Math.max(Number(durationMinutes) || 60, 10), 600);
        // Webex wants the wall-clock time in the meeting's timezone ("2027-01-15 14:30:00") next to that timezone; a UTC time is refused.
        const start = date ? zonedToUtc(toLocalIso(date, time), tz) : new Date(Date.now() + 2 * 60000);
        const end = new Date(start.getTime() + minutes * 60000);
        const body = { title: String(title || 'Meeting').slice(0, 128), agenda: [notes, 'Scheduled from HushHawk'].filter(Boolean).join('\n').slice(0, 1300), start: wallClock(start, tz), end: wallClock(end, tz), timezone: tz };
        const b = await readJson(await fetch('https://webexapis.com/v1/meetings', {
            method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }), 'Webex');
        if (!b?.webLink) throw new HttpError(502, 'Webex saved the meeting but did not return a join link.');
        return { joinUrl: b.webLink, externalId: b.id || null, meetingNumber: b.meetingNumber || null };
    },

    /**
     * Removes the outside copies of a HushHawk appointment: the Zoom, Google Meet or Webex meeting made for it, and the events it was
     * added to in Google, Outlook or Zoho Calendar. Never throws: each copy is tried on its own and the result says which went and which did not.
     * A copy that is already gone (404/410) counts as removed.
     */
    async removeOutside(ev = {}) {
        const jobs = [];
        if (ev.zoomMeetingId) jobs.push(['Zoom', () => Zoom.api(`/meetings/${encodeURIComponent(ev.zoomMeetingId)}`, { method: 'DELETE' })]);
        if (ev.webexMeetingId) jobs.push(['Webex', () => CalendarSync.deleteAt('webex', `https://webexapis.com/v1/meetings/${encodeURIComponent(ev.webexMeetingId)}`, 'Webex')]);
        const googleIds = new Set([ev.googleEventId, ev.synced?.google?.externalId].filter(Boolean));
        for (const id of googleIds) jobs.push(['Google Calendar', () => CalendarSync.deleteAt('google', `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(id)}`, 'Google Calendar')]);
        if (ev.synced?.microsoft?.externalId) jobs.push(['Outlook Calendar', () => CalendarSync.deleteAt('microsoft', `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(ev.synced.microsoft.externalId)}`, 'Outlook Calendar')]);
        if (ev.synced?.zoho?.externalId) jobs.push(['Zoho Calendar', async () => {
            const uid = encodeURIComponent(ev.synced.zoho.externalId);
            let etag;
            try { etag = (await CalendarSync.zoho(`/events/${uid}`))?.events?.[0]?.etag; } catch (e) { if (e.status === 400 && /not found|invalid.*uid|does not exist/i.test(e.message)) return; throw e; }
            if (etag == null) return; // already gone
            await CalendarSync.zoho(`/events/${uid}`, { method: 'DELETE', headers: { etag: String(etag) } });
        }]);
        const removed = [], failed = [];
        for (const [app, run] of jobs) {
            try { await run(); removed.push(app); }
            catch (e) { if (/\b(404|410)\b|not found|does not exist/i.test(e.message)) removed.push(app); else failed.push({ app, error: String(e.message || e).slice(0, 300) }); }
        }
        return { removed: [...new Set(removed)], failed };
    },

    /** DELETE on a connected provider's API. 204, 404 and 410 all mean the copy is gone. */
    async deleteAt(p, url, label) {
        const token = await CalendarSync.accessToken(p);
        const res = await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
        if (res.ok || res.status === 404 || res.status === 410) return;
        await readJson(res, label);
    },

    /** Pushes a HushHawk appointment ({title,date,time,address,notes}) to the connected calendar. */
    async push(p, ev, timeZone) {
        if (CAL[p]?.video) throw new HttpError(400, `${CAL[p].label} makes meetings; it has no calendar to add events to.`);
        if (p === 'zoho') {
            const tz = timeZone || env('OUTREACH_TIMEZONE') || 'America/New_York';
            const desc = [ev.notes, ev.contactName && `Contact: ${ev.contactName}`, ev.phone && `Phone: ${ev.phone}`, 'Added from HushHawk'].filter(Boolean).join('\n');
            const eventdata = { title: String(ev.title || 'Appointment').slice(0, 255), dateandtime: { timezone: tz, start: zohoUtc(zonedToUtc(toLocalIso(ev.date, ev.time), tz)), end: zohoUtc(zonedToUtc(toLocalIso(ev.date, ev.time, 60), tz)) }, description: desc.slice(0, 10000) };
            if (ev.address) eventdata.location = String(ev.address).slice(0, 255);
            const b = await CalendarSync.zoho('/events', { method: 'POST', query: { eventdata: JSON.stringify(eventdata) } });
            const made = (b?.events || [])[0];
            if (!made?.uid) throw new HttpError(502, 'Zoho Calendar did not confirm the new event.');
            return { provider: p, externalId: made.uid, link: made.viewEventURL || null };
        }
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

/** Zoho day for a range: 20261210. */
/**
 * Email through the connected Microsoft 365 mailbox (Microsoft Graph sendMail). Used before SMTP, because
 * Microsoft 365 mailboxes with MFA refuse SMTP password sign-in. The sender is the mailbox that was connected.
 */
export const OutlookMail = {
    async state() {
        if (!CalendarSync.configured('microsoft')) return { ready: false, account: null };
        const stored = await kvGet(calKey('microsoft')).catch(() => null);
        return { ready: Boolean(stored?.token && stored.mail), account: stored?.account || null };
    },
    async send({ to, subject, text, html, attachments = [] }) {
        const recipients = String(to || '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
        if (!recipients.length) throw new HttpError(400, 'An email address is required.');
        const token = await CalendarSync.accessToken('microsoft');
        const message = {
            subject: String(subject || ''),
            body: { contentType: 'HTML', content: html || `<p>${String(text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')}</p>` },
            toRecipients: recipients.map(address => ({ emailAddress: { address } })),
            ...(Array.isArray(attachments) && attachments.length ? { attachments } : {})
        };
        const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
            method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ message, saveToSentItems: true }), signal: AbortSignal.timeout(20000)
        });
        if (res.status !== 202) {
            const b = await res.json().catch(() => ({}));
            const err = new HttpError(502, `Outlook did not send the email: ${b?.error?.message || res.status}`);
            if (res.status === 401 || res.status === 403) await ConnectionHealth.report('microsoft', err).catch(() => {});
            throw err;
        }
        return { ok: true };
    }
};

export function zohoDay(d) { return new Date(d).toISOString().slice(0, 10).replace(/-/g, ''); }
/** Zoho UTC time: 20261210T193000Z. */
export function zohoUtc(d) { return new Date(d).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z'; }
/** "20261210" (all day), "20261210T143000Z" or "20261210T143000+0530" -> ISO string (or "2026-12-10" for a day). */
export function parseZohoTime(s) {
    const m = String(s || '').match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z|[+-]\d{4})?)?$/);
    if (!m) return s || null;
    if (!m[4]) return `${m[1]}-${m[2]}-${m[3]}`;
    const off = !m[7] || m[7] === 'Z' ? 'Z' : `${m[7].slice(0, 3)}:${m[7].slice(3)}`;
    return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${off}`).toISOString();
}
/** "2026-12-10T14:30:00" read as wall-clock time in timeZone -> the real moment (Date). */
/** A moment as wall-clock time in a timezone: "2027-01-15 14:30:00". */
export function wallClock(d, timeZone) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(d)).map(x => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
export function zonedToUtc(localIso, timeZone) {
    const guess = new Date(localIso + 'Z');
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(guess).map(x => [x.type, x.value]));
    const seen = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    const first = new Date(guess.getTime() - (seen - guess.getTime()));
    const p2 = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(first).map(x => [x.type, x.value]));
    const seen2 = Date.UTC(+p2.year, +p2.month - 1, +p2.day, +p2.hour, +p2.minute, +p2.second);
    return new Date(first.getTime() - (seen2 - guess.getTime()));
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
        let b;
        try { b = await readJson(res, 'Zoom'); if (!b?.access_token) throw new HttpError(400, 'Zoom: no access token was returned'); }
        catch (err) { await ConnectionHealth.report('zoom', err); throw err; }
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
        esign: { configured: ESign.configured(), provider: ESign.provider, testMode: !SignNow.configured() && env('DROPBOX_SIGN_TEST_MODE') !== 'false', missing: ESign.configured() ? [] : ['SIGNNOW_API_KEY'] },
        ocr: { configured: Ocr.configured(), provider: Ocr.provider, missing: env('TEXTRACT_ENABLED') === 'true' ? (env('AWS_USE_INSTANCE_ROLE') === 'true' ? [] : missing('AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY')) : ['TEXTRACT_ENABLED'] },
        zoom: { configured: Zoom.configured(), provider: Zoom.provider, missing: missing(...ZOOM_VARS) },
        ai: { configured: ai, provider: env('GEMINI_API_KEY') ? 'Google Gemini' : (env('OPENAI_API_KEY') ? 'OpenAI' : null), missing: ai ? [] : ['GEMINI_API_KEY or OPENAI_API_KEY'] },
        google: { configured: CalendarSync.configured('google'), missing: missing(...CAL.google.vars) },
        microsoft: { configured: CalendarSync.configured('microsoft'), missing: missing(...CAL.microsoft.vars) },
        zoho: { configured: CalendarSync.configured('zoho'), missing: missing(...CAL.zoho.vars) }
    };
}


/**
 * Keeps watch on the outside connections (Google, Outlook, Zoho, Webex, Zoom). A connection whose sign-in stops working is marked
 * broken with a plain reason and what fixes it; the Calendar and Video Meetings pages show it as Disconnected with a pop-up, and the
 * team Slack channel is told once. The daily check also renews each sign-in, which keeps sign-ins that expire when unused (Webex: 90 days)
 * alive. Network hiccups and outside outages are not counted as a disconnection.
 */
const HEALTH_KEY = 'connections:health';
const HEALTH_FIX = {
    google: 'An administrator opens Calendar, clicks Google and connects the team Google account again.',
    microsoft: 'An administrator opens Calendar, clicks Outlook and connects the team Microsoft account again.',
    zoho: 'An administrator opens Calendar, clicks Zoho and connects the company Zoho account again.',
    webex: 'An administrator opens Video Meetings, clicks the Webex tile and connects the team Webex account again.',
    zoom: 'Ask your developer to check the Zoom app: it may have been turned off, or its keys changed and need saving on the server again.'
};
const isTemporary = err => ['AbortError', 'TimeoutError'].includes(err?.name) || err instanceof TypeError || /\b5\d\d\b|unavailable|timed? ?out|ECONN|ENOTFOUND|EAI_AGAIN/i.test(String(err?.message || '')) && !/invalid|revoked|expired|unauthori[sz]ed/i.test(String(err?.message || ''));
const plainReason = (label, err) => {
    const m = String(err?.message || err || '');
    if (/invalid_grant|invalid_code|revoked|expired|invalid_token/i.test(m)) return `${label} signed HushHawk out: the sign-in expired or was cancelled (for example the account password changed, or HushHawk was removed from the account's connected apps).`;
    if (/invalid_client|unauthori[sz]ed_client|client/i.test(m)) return `${label} no longer accepts HushHawk's app keys (the app was turned off or its keys changed).`;
    return `${label} stopped accepting HushHawk's sign-in (${m.replace(/^[^:]+:\s*/, '').slice(0, 140)}).`;
};

export const ConnectionHealth = {
    async all() { return (await kvGet(HEALTH_KEY).catch(() => null)) || {}; },
    async save(h) { await kvSet(HEALTH_KEY, h).catch(e => console.error('[Connections] not saved:', e.message)); },

    /** Problems that are open now, for the pop-up. */
    async problems() { return Object.entries(await ConnectionHealth.all()).filter(([, v]) => v.ok === false).map(([key, v]) => ({ key, ...v })); },

    async markOk(key) {
        const h = await ConnectionHealth.all();
        if (!h[key]) return;
        h[key] = { ...h[key], ok: true, reason: null, fixedAt: new Date().toISOString() };
        await ConnectionHealth.save(h);
    },

    /** Records a failed sign-in. Temporary trouble is ignored. Tells Slack the first time a connection breaks. */
    async report(key, err) {
        if (isTemporary(err)) return false;
        const label = key === 'zoom' ? 'Zoom' : (CAL[key]?.label || key);
        const h = await ConnectionHealth.all(), was = h[key];
        if (was?.ok === false) return true; // already known: no second Slack message
        h[key] = { label, ok: false, reason: plainReason(label, err), fix: HEALTH_FIX[key] || 'An administrator connects it again.', since: new Date().toISOString() };
        await ConnectionHealth.save(h);
        console.error(`[Connections] ${label} disconnected:`, String(err?.message || err).slice(0, 200));
        if (Slack.configured()) Slack.post(`:warning: *${label} is disconnected from HushHawk.*\n${h[key].reason}\nTo fix: ${h[key].fix}`).catch(() => {});
        return true;
    },

    /** Renews every connected sign-in now (also run once a day). Returns { key: 'ok' | 'disconnected' | 'skipped' }. */
    async checkAll() {
        const out = {};
        for (const p of Object.keys(CAL)) {
            const stored = await kvGet(calKey(p)).catch(() => null);
            if (!stored?.token || !CalendarSync.configured(p)) { out[p] = 'skipped'; continue; }
            tokenCache.delete(p);
            try { await CalendarSync.accessToken(p); await ConnectionHealth.markOk(p); out[p] = 'ok'; }
            catch (err) { out[p] = (await ConnectionHealth.all())[p]?.ok === false ? 'disconnected' : 'check failed (temporary)'; }
        }
        if (missing(...ZOOM_VARS).length === 0) {
            try { zoomToken = null; await Zoom.token(); await ConnectionHealth.markOk('zoom'); out.zoom = 'ok'; }
            catch (err) { out.zoom = (await ConnectionHealth.all()).zoom?.ok === false ? 'disconnected' : 'check failed (temporary)'; }
        } else out.zoom = 'skipped';
        return out;
    }
};
