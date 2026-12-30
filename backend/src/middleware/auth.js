import crypto from 'crypto';
import { RbacService } from '../services/rbacService.js';
import { LegalPartnerService } from '../services/legalPartnerService.js';

/**
 * Paths (relative to the /api or /api/v1 mount) that are reachable without a user session.
 * Webhook paths are NOT open: they are protected by verifyWebhook() below.
 */
// /webhooks/kindporch checks its own secret in the route.
// /webhooks/meta is public because Meta cannot send our secret; the route itself checks Meta's verify token (GET) and HMAC signature (POST).
const PUBLIC_EXACT = new Set(['/health', '/auth/login', '/auth/get-session', '/webhooks/meta', '/webhooks/kindporch']);
const PUBLIC_PREFIXES = ['/track/']; // mailer QR landing pages visited by property owners
// Calendar sign-in returns here from Google/Microsoft/Zoho without a HushHawk token; the single-use OAuth state proves who started it.
// /f/... is a file link sent in an email or text; it only opens the one file its signature was made for (commFiles.js).
const PUBLIC_PATTERNS = [/^\/calendar-sync\/(google|microsoft|zoho|webex)\/callback$/, /^\/f\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{16,64}\/[^/]{1,400}$/, /^\/pf\/\d{1,15}\/\d{5,6}\/[A-Za-z0-9_-]{16,64}\/[^/]{1,400}$/];
const WEBHOOK_PATTERNS = [
    /^\/webhooks\/(podio|smrtphone|batchleads)$/,
    /^\/integrations\/batchleads\/webhook$/
];

/**
 * Which sections of the app (as listed in a role's permissions) may use which part of the API. Built from the API calls each page makes.
 * Administrators bypass this. A path that matches no rule (dashboard, notifications, chat, search, outreach actions, health, auth) is open
 * to every signed-in user. Shared data areas list every section whose page needs them.
 */
export const SECTION_RULES = [
    [/^\/(seller-leads|leads)(\/|$)/, ['/seller-leads', '/acquisitions', '/home', '/deal-analyzer']],
    [/^\/properties(\/|$)/, ['/properties', '/vault', '/deal-analyzer', '/home']],
    [/^\/vault(\/|$)/, ['/vault', '/properties', '/contracts']],
    [/^\/deal-funnel(\/|$)/, ['/acquisitions', '/home', '/dispositions', '/contracts']],
    [/^\/deal-analysis(\/|$)/, ['/deal-analyzer', '/seller-leads']],
    [/^\/deal-desk(\/|$)/, ['/deal-analyzer']],
    [/^\/dispositions(\/|$)/, ['/dispositions']],
    [/^\/(buyers|cash-buyers)(\/|$)/, ['/cash-buyers', '/dispositions']],
    [/^\/marketing(\/|$)/, ['/marketing']],
    [/^\/contracts(\/|$)/, ['/contracts', '/dispositions']],
    [/^\/follow-ups(\/|$)/, ['/follow-ups']],
    [/^\/(analytics|reports)(\/|$)/, ['/analytics', '/home']],
    [/^\/automations(\/|$)/, ['/automations']],
    [/^\/calendar(\/|$)/, ['/calendar']],
    [/^\/(communications|lead-desk)(\/|$)/, ['/communications', '/home']],
    [/^\/contacts(\/|$)/, ['/contacts']],
    [/^\/skip-tracing(\/|$)/, ['/skip-tracing']],
    [/^\/facebook-leads(\/|$)/, ['/facebook-leads', '/home']],
    [/^\/direct-mail(\/|$)/, ['/direct-mail']],
    [/^\/tasks(\/|$)/, ['/tasks', '/properties', '/home']],
    [/^\/county-records(\/|$)/, ['/county-data', '/properties', '/home']],
    [/^\/(team|rbac|roles|audit)(\/|$)/, ['/team']],
    [/^\/integrations(\/|$)/, ['/settings', '/communications', '/home']],
    [/^\/(connectors|imports|events|review|graph|compliance)(\/|$)/, ['/settings']]
];

export function sectionsFor(path) {
    return SECTION_RULES.find(([pattern]) => pattern.test(path))?.[1] || null;
}

/** Endpoints only a SUPER_ADMIN may call. */
const ADMIN_ONLY = [
    { method: 'POST', pattern: /^\/settings$/ },
    { method: 'POST', pattern: /^\/integrations\/(?!podio\/sync)/ }, // any signed-in user may trigger a Podio sync
    { method: 'POST', pattern: /^\/connectors\// },
    { method: 'ALL', pattern: /^\/admin\// },
    { method: 'ALL', pattern: /^\/legal-partners\/(?!portal(\/|$))/ } // the referral desk; firms use /legal-partners/portal
];

export function bearerToken(req) {
    return req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1] || null;
}

function safeEqual(a, b) {
    const left = Buffer.from(String(a || ''));
    const right = Buffer.from(String(b || ''));
    return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/** Webhooks must present WEBHOOK_SECRET via header, ?secret= or a `secret` body field (Podio moves URL parameters into the body). Fails closed when the secret is not configured. */
export function verifyWebhook(req) {
    const secret = process.env.WEBHOOK_SECRET;
    const supplied = req.get('x-webhook-secret') || req.query.secret || req.body?.secret;
    // Transition switch: WEBHOOK_ALLOW_UNSIGNED=true accepts senders that cannot send the secret yet (existing Podio hooks, BatchLeads,
    // smrtPhone). A secret that IS supplied must still be correct. Turn this off once every sender uses the signed URL.
    if (process.env.WEBHOOK_ALLOW_UNSIGNED === 'true' && !supplied) {
        if (!unsignedWarned) { unsignedWarned = true; console.warn('[Webhooks] WEBHOOK_ALLOW_UNSIGNED=true: unsigned webhooks are being accepted. Update the senders and remove this setting.'); }
        return { ok: true, unsigned: true };
    }
    if (!secret) return { ok: false, status: 503, error: 'WEBHOOK_SECRET is not configured on the server.' };
    if (!safeEqual(supplied, secret)) return { ok: false, status: 401, error: 'Invalid webhook secret.' };
    return { ok: true };
}
let unsignedWarned = false;

export function webhookUrl(path) {
    const base = process.env.PUBLIC_API_URL;
    if (!base) throw new Error('PUBLIC_API_URL is not configured.');
    const secret = process.env.WEBHOOK_SECRET;
    if (!secret) throw new Error('WEBHOOK_SECRET is not configured.');
    return `${base.replace(/\/$/, '')}${path}?secret=${encodeURIComponent(secret)}`;
}

/** Router-level gate: every route requires a valid session unless explicitly public or a verified webhook. */
export async function requireSession(req, res, next) {
    const path = req.path;
    if (req.method === 'OPTIONS') return next();
    if (PUBLIC_EXACT.has(path) || PUBLIC_PREFIXES.some(p => path.startsWith(p)) || PUBLIC_PATTERNS.some(p => p.test(path))) return next();

    if (WEBHOOK_PATTERNS.some(p => p.test(path))) {
        const check = verifyWebhook(req);
        console.log(`[Webhooks] ${path} ${check.ok ? (check.unsigned ? 'accepted UNSIGNED' : 'accepted signed') : 'rejected'}`);
        if (req.body && typeof req.body === 'object') delete req.body.secret; // never stored with the payload
        if (!check.ok) return res.status(check.status).json({ error: check.error });
        return next();
    }

    res.set('Cache-Control', 'no-store');
    try {
        const token = bearerToken(req);
        const session = await RbacService.getSession(token);
        if (!session) return res.status(401).json({ error: 'Sign in again to continue.' });
        req.user = session.user;
        req.sessionToken = token;
        // A partner law firm login reaches only its own portal and sign-out, never the rest of HushHawk.
        if (session.user.legalFirmId) {
            if (!/^\/legal-partners\/portal(\/|$)/.test(path) && !/^\/auth\//.test(path)) return res.status(403).json({ error: 'This login is for the Legal Partners portal only.' });
            if (!(await LegalPartnerService.firmActive(session.user.legalFirmId))) return res.status(401).json({ error: 'Your firm\'s access is paused. Contact HushHawk.' });
        }
        // Attribution always comes from the session, never from a client-supplied name.
        if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
            for (const key of ['actor', 'reviewer', 'senderName', 'sender_name', 'created_by', 'user_name']) {
                if (key in req.body) req.body[key] = session.user.name;
            }
        }
        if (!session.user.isAdmin) {
            const needed = sectionsFor(path);
            if (needed && !needed.some(section => (session.user.permissions || []).includes(section))) {
                return res.status(403).json({ error: 'Your role does not include this part of the system.' });
            }
        }
        const adminRule = ADMIN_ONLY.find(r => (r.method === 'ALL' || r.method === req.method) && r.pattern.test(path));
        if (adminRule && !session.user.isAdmin) {
            return res.status(403).json({ error: 'Administrator access is required.' });
        }
        next();
    } catch (error) {
        next(error);
    }
}

/** Display name of the authenticated user, used for audit attribution instead of client-supplied actors. */
export const actorName = req => req.user?.name || 'Unknown user';

/** Webhook URL for display only: never includes the secret. Null when PUBLIC_API_URL is not configured. */
export function publicWebhookUrl(path) {
    const base = process.env.PUBLIC_API_URL;
    return base ? `${base.replace(/\/$/, '')}${path}` : null;
}

// Login attempts are limited per client address to slow down password guessing.
const attempts = new Map();
/** The real caller behind Vercel and nginx; req.ip would be the proxy for everyone. */
export function clientAddress(req) {
    return String(req.get('x-vercel-forwarded-for') || req.get('x-real-ip') || req.ip || 'unknown').split(',')[0].trim();
}
export function loginRateLimit(req, res, next) {
    const key = clientAddress(req);
    const now = Date.now();
    const recent = (attempts.get(key) || []).filter(t => now - t < 15 * 60_000);
    if (recent.length >= 30) return res.status(429).json({ ok: false, error: 'Too many sign-in attempts. Try again in a few minutes.' });
    recent.push(now);
    attempts.set(key, recent);
    next();
}


// Failed sign-ins are also counted per account, whatever address they come from, so rotating addresses cannot be used to guess a password.
const failures = new Map();
const LOCK_AFTER = 5; const LOCK_MS = 15 * 60_000;
const emailKey = email => String(email || '').trim().toLowerCase();
export function accountLocked(email) {
    const f = failures.get(emailKey(email));
    return Boolean(f && f.count >= LOCK_AFTER && Date.now() - f.last < LOCK_MS);
}
export function recordLoginFailure(email) {
    const key = emailKey(email); const f = failures.get(key);
    const fresh = !f || Date.now() - f.last >= LOCK_MS;
    failures.set(key, { count: fresh ? 1 : f.count + 1, last: Date.now() });
}
export function clearLoginFailures(email) { failures.delete(emailKey(email)); }
