// Device notifications (Web Push, RFC 8030 / 8291 / 8292) with Node's own crypto, no extra package.
// Every alert the app writes to ops.notifications is also pushed to the computers and phones that turned
// alerts on, so the team hears about it with the app closed.
import crypto from 'node:crypto';
import { pool } from '../store/pgClient.js';
import { HttpError } from './eventService.js';

const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
const SUBJECT = () => process.env.PUSH_CONTACT || 'https://www.hushhawkai.com';

/** Only the browser push services may be called, so a subscription can never point the server somewhere else. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/, /\.push\.apple\.com$/];
export function allowedEndpoint(endpoint) {
    try { const u = new URL(endpoint); return u.protocol === 'https:' && PUSH_HOSTS.some(r => r.test(u.hostname)); } catch (e) { return false; }
}

let keys = null;
async function vapid() {
    if (keys) return keys;
    let { rows: [row] } = await pool.query('SELECT public_key, private_jwk FROM ops.push_keys WHERE id = 1');
    if (!row) {
        const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
        const pub = publicKey.export({ format: 'jwk' });
        const raw = Buffer.concat([Buffer.from([4]), unb64u(pub.x), unb64u(pub.y)]);
        await pool.query('INSERT INTO ops.push_keys (id, public_key, private_jwk) VALUES (1, $1, $2) ON CONFLICT (id) DO NOTHING', [b64u(raw), JSON.stringify(privateKey.export({ format: 'jwk' }))]);
        ({ rows: [row] } = await pool.query('SELECT public_key, private_jwk FROM ops.push_keys WHERE id = 1'));
    }
    keys = { publicKey: row.public_key, privateKey: crypto.createPrivateKey({ key: row.private_jwk, format: 'jwk' }) };
    return keys;
}

/** The VAPID token that proves the push came from this server (RFC 8292). */
function vapidToken(endpoint, privateKey) {
    const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
    const body = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT() }));
    const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: privateKey, dsaEncoding: 'ieee-p1363' });
    return `${head}.${body}.${b64u(sig)}`;
}

/** Encrypts a payload for one device (RFC 8291, aes128gcm). Exported for the round-trip test. */
export function encrypt(payload, p256dh, authSecret, { salt = crypto.randomBytes(16), ecdh = null } = {}) {
    const uaPublic = unb64u(p256dh), auth = unb64u(authSecret);
    const local = ecdh || crypto.createECDH('prime256v1');
    if (!ecdh) local.generateKeys();
    const asPublic = local.getPublicKey();
    const shared = local.computeSecret(uaPublic);
    const ikm = hmac(hmac(auth, shared), Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])])).subarray(0, 32);
    const prk = hmac(salt, ikm);
    const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16);
    const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12);
    const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
    const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
    const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
    return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, body]);
}

/** Sends one push. Returns 'ok', 'gone' (the device turned alerts off) or 'failed'. */
async function deliver(sub, message, urgent) {
    const k = await vapid();
    const res = await fetch(sub.endpoint, {
        method: 'POST',
        headers: { TTL: '86400', Urgency: urgent ? 'high' : 'normal', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
            Authorization: `vapid t=${vapidToken(sub.endpoint, k.privateKey)}, k=${k.publicKey}` },
        body: encrypt(JSON.stringify(message), sub.p256dh, sub.auth),
        signal: AbortSignal.timeout(10000)
    }).catch(() => null);
    if (res && res.status >= 200 && res.status < 300) {
        await pool.query('UPDATE ops.push_subscriptions SET last_ok_at = now(), failures = 0 WHERE endpoint = $1', [sub.endpoint]);
        return 'ok';
    }
    if (res && (res.status === 404 || res.status === 410)) {
        await pool.query('DELETE FROM ops.push_subscriptions WHERE endpoint = $1', [sub.endpoint]);
        return 'gone';
    }
    await pool.query('UPDATE ops.push_subscriptions SET failures = failures + 1 WHERE endpoint = $1', [sub.endpoint]);
    await pool.query('DELETE FROM ops.push_subscriptions WHERE endpoint = $1 AND failures >= 20', [sub.endpoint]);
    return 'failed';
}

export class PushService {
    static async publicKey() { return (await vapid()).publicKey; }

    static async subscribe(user, body = {}, userAgent = '') {
        const s = body.subscription || body;
        const endpoint = String(s.endpoint || '');
        const p256dh = String(s.keys?.p256dh || ''), auth = String(s.keys?.auth || '');
        if (!allowedEndpoint(endpoint)) throw new HttpError(400, 'This browser gave an address that is not a known push service.');
        if (unb64u(p256dh).length !== 65 || unb64u(auth).length !== 16) throw new HttpError(400, 'This browser gave incomplete notification keys.');
        await pool.query(`INSERT INTO ops.push_subscriptions (endpoint, user_id, user_name, p256dh, auth, user_agent) VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, user_name = EXCLUDED.user_name, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent, failures = 0`,
        [endpoint, user?.id ? String(user.id) : null, user?.name || null, p256dh, auth, String(userAgent || '').slice(0, 300)]);
        return { ok: true, devices: await PushService.devices(user) };
    }

    static async unsubscribe(user, endpoint) {
        await pool.query('DELETE FROM ops.push_subscriptions WHERE endpoint = $1 AND (user_id IS NULL OR user_id = $2)', [String(endpoint || ''), user?.id ? String(user.id) : null]);
        return { ok: true, devices: await PushService.devices(user) };
    }

    static async devices(user) {
        const { rows: [r] } = await pool.query('SELECT count(*)::int n FROM ops.push_subscriptions WHERE user_id = $1', [user?.id ? String(user.id) : '']);
        return r.n;
    }

    static async test(user) {
        const { rows } = await pool.query('SELECT * FROM ops.push_subscriptions WHERE user_id = $1', [user?.id ? String(user.id) : '']);
        if (!rows.length) throw new HttpError(400, 'Turn on alerts on this device first.');
        const results = await Promise.all(rows.map(s => deliver(s, { title: 'HushHawk alerts are on', body: 'This device will get team alerts, even with HushHawk closed.', url: '/home', tag: 'hh-test' }, false)));
        return { sent: results.filter(r => r === 'ok').length, devices: rows.length };
    }

    /** Pushes alerts written since the last run. The first run only sets the starting point, so old alerts are never sent. */
    static async dispatch() {
        const { rows: [{ n }] } = await pool.query('SELECT count(*)::int n FROM ops.push_subscriptions');
        await vapid();
        const { rows: [state] } = await pool.query('SELECT last_sent_at::text AS last_sent_at FROM ops.push_keys WHERE id = 1');
        if (!state.last_sent_at || !n) { await pool.query('UPDATE ops.push_keys SET last_sent_at = now() WHERE id = 1'); return { sent: 0 }; }
        const { rows: alerts } = await pool.query(`SELECT notification_id, title, body, priority, action_url, recipient, created_at::text AS ts FROM ops.notifications
            WHERE created_at > $1::timestamptz ORDER BY created_at LIMIT 50`, [state.last_sent_at]);
        if (!alerts.length) return { sent: 0 };
        const { rows: subs } = await pool.query('SELECT * FROM ops.push_subscriptions');
        let sent = 0;
        for (const a of alerts) {
            const to = subs.filter(s => !a.recipient || s.user_name === a.recipient);
            const urgent = ['HIGH', 'URGENT', 'CRITICAL'].includes(String(a.priority || '').toUpperCase());
            const msg = { title: a.title, body: String(a.body || '').slice(0, 300), url: a.action_url || '/home', tag: String(a.notification_id) };
            const r = await Promise.all(to.map(s => deliver(s, msg, urgent)));
            sent += r.filter(x => x === 'ok').length;
        }
        await pool.query('UPDATE ops.push_keys SET last_sent_at = $1::timestamptz WHERE id = 1', [alerts[alerts.length - 1].ts]);
        return { sent, alerts: alerts.length };
    }
}
