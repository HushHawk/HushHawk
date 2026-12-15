/**
 * Calendar links: any calendar that can be shared as an iCal (.ics) address shows on the HushHawk calendar.
 * That covers Facebook events ("Export events" link), Google Calendar ("Secret address in iCal format"),
 * Outlook / Microsoft 365 ("Publish a calendar" ICS link), Apple iCloud (public calendar link) and Calendly.
 * Links are read only, re-read every 10 minutes, and stored encrypted because a private feed address is a password.
 */
import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import { HttpError } from './eventService.js';
import { sealSecret, unsealSecret, kvGet, kvSet } from './integrationHub.js';

const KEY = 'calendar:links';
const MAX_LINKS = 20;
const MAX_BYTES = 5 * 1024 * 1024;
const CACHE_MS = 10 * 60 * 1000;
const DEFAULT_TZ = 'America/New_York';
const cache = new Map(); // id -> { at, events, error }

// ---------------------------------------------------------------- where a link comes from
export function sourceOf(host) {
    const h = String(host || '').toLowerCase();
    if (/(^|\.)facebook\.com$/.test(h)) return 'Facebook';
    if (/(^|\.)google\.com$/.test(h)) return 'Google Calendar';
    if (/(outlook|office365|office|live|hotmail)\.(com|net)$/.test(h)) return 'Outlook';
    if (/(^|\.)icloud\.com$/.test(h)) return 'Apple Calendar';
    if (/(^|\.)calendly\.com$/.test(h)) return 'Calendly';
    return 'Calendar link';
}

// ---------------------------------------------------------------- safe fetching (no private network addresses)
function privateAddress(ip) {
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
    }
    const x = ip.toLowerCase();
    return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80') || x.startsWith('::ffff:') && privateAddress(x.slice(7));
}

export function normalizeUrl(raw) {
    let s = String(raw || '').trim();
    if (/^webcals?:\/\//i.test(s)) s = s.replace(/^webcals?:\/\//i, 'https://');
    let u;
    try { u = new URL(s); } catch { throw new HttpError(400, 'Paste the full calendar link (it starts with https:// or webcal://).'); }
    if (u.protocol !== 'https:') throw new HttpError(400, 'Only secure calendar links (https:// or webcal://) can be added.');
    if (u.username || u.password) throw new HttpError(400, 'Remove the user name and password from the link.');
    return u;
}

async function assertPublicHost(u) {
    if (net.isIP(u.hostname)) { if (privateAddress(u.hostname)) throw new HttpError(400, 'That address is not a public calendar.'); return; }
    const addrs = await dns.lookup(u.hostname, { all: true }).catch(() => []);
    if (!addrs.length) throw new HttpError(400, `Could not find ${u.hostname}. Check the link.`);
    if (addrs.some(a => privateAddress(a.address))) throw new HttpError(400, 'That address is not a public calendar.');
}

async function download(rawUrl) {
    let u = normalizeUrl(rawUrl);
    for (let hop = 0; hop < 4; hop++) {
        await assertPublicHost(u);
        const res = await fetch(u, { redirect: 'manual', headers: { Accept: 'text/calendar, text/plain, */*', 'User-Agent': 'HushHawk-Calendar/1.0' }, signal: AbortSignal.timeout(15000) });
        if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { u = normalizeUrl(new URL(res.headers.get('location'), u).toString()); continue; }
        if (!res.ok) throw new HttpError(res.status === 404 ? 400 : 502, res.status === 404 || res.status === 403 ? 'The calendar link was refused or no longer exists. Copy a fresh link.' : `The calendar site answered ${res.status}.`);
        const len = Number(res.headers.get('content-length') || 0);
        if (len > MAX_BYTES) throw new HttpError(400, 'That calendar is too large to read (over 5 MB).');
        const text = await res.text();
        if (text.length > MAX_BYTES) throw new HttpError(400, 'That calendar is too large to read (over 5 MB).');
        if (!/BEGIN:VCALENDAR/i.test(text)) throw new HttpError(400, 'That link is a web page, not a calendar feed. Use the iCal / .ics link.');
        return text;
    }
    throw new HttpError(400, 'The calendar link redirects too many times.');
}

// ---------------------------------------------------------------- iCalendar parsing
const WIN_TZ = { 'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles', 'US Eastern Standard Time': 'America/Indiana/Indianapolis', 'UTC': 'UTC', 'GMT Standard Time': 'Europe/London' };
const validTz = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } };
const zone = tz => { const t = WIN_TZ[tz] || String(tz || '').replace(/^\/[^/]+\/[^/]+\//, ''); return t && validTz(t) ? t : DEFAULT_TZ; };

function tzOffset(ts, tz) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
        .formatToParts(new Date(ts)).map(x => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ts;
}
/** Wall-clock time in a zone → UTC milliseconds (two passes settle daylight-saving changes). */
export function zonedToUtc(y, mo, d, h, mi, s, tz) {
    const guess = Date.UTC(y, mo, d, h, mi, s);
    let ts = guess - tzOffset(guess, tz);
    ts = guess - tzOffset(ts, tz);
    return ts;
}

const unescapeText = v => String(v || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();

function parseProp(line) {
    const i = line.indexOf(':');
    if (i < 0) return null;
    const [name, ...params] = line.slice(0, i).split(';');
    return { name: name.toUpperCase(), params: Object.fromEntries(params.map(p => { const [k, ...v] = p.split('='); return [k.toUpperCase(), v.join('=').replace(/^"|"$/g, '')]; })), value: line.slice(i + 1) };
}

/** An iCalendar date or date-time → { allDay, wall: [y,mo,d,h,mi,s], tz|utc }. */
function parseWhen(prop) {
    if (!prop) return null;
    const v = prop.value.trim();
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v);
    if (!m) return null;
    const wall = [+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)];
    if (!m[4] || prop.params.VALUE === 'DATE') return { allDay: true, wall };
    return { allDay: false, wall, utc: Boolean(m[7]), tz: m[7] ? 'UTC' : zone(prop.params.TZID) };
}
const toTs = w => (w.allDay ? Date.UTC(w.wall[0], w.wall[1], w.wall[2]) : w.utc ? Date.UTC(...w.wall) : zonedToUtc(...w.wall, w.tz));

function durationMs(v) {
    const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v || '').trim());
    if (!m) return null;
    const ms = (((+m[2] || 0) * 7 + (+m[3] || 0)) * 86400 + (+m[4] || 0) * 3600 + (+m[5] || 0) * 60 + (+m[6] || 0)) * 1000;
    return m[1] === '-' ? -ms : ms;
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Start times (as wall-clock arrays) of a repeating event that fall before `untilTs`; at most 400. */
function expand(start, rule, untilTs, toTsOf) {
    const r = Object.fromEntries(String(rule).split(';').map(p => p.split('=')).map(([k, v]) => [String(k).toUpperCase(), v]));
    const freq = r.FREQ, interval = Math.max(1, +r.INTERVAL || 1), count = +r.COUNT || Infinity;
    const until = r.UNTIL ? toTs(parseWhen({ value: r.UNTIL, params: {} }) || { allDay: true, wall: [9999, 0, 1] }) : Infinity;
    const byDay = r.BYDAY ? r.BYDAY.split(',').map(x => DAYS.indexOf(x.slice(-2))).filter(x => x >= 0) : null;
    if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) return [start.wall];
    const out = [];
    const [y, mo, d, h, mi, s] = start.wall;
    let n = 0;
    for (let step = 0; step < 5000 && out.length < 400 && n < count; step++) {
        let dates;
        if (freq === 'DAILY') dates = [[y, mo, d + step * interval]];
        else if (freq === 'WEEKLY') {
            const base = new Date(Date.UTC(y, mo, d + step * 7 * interval));
            const weekStart = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() - base.getUTCDay()));
            dates = (byDay && byDay.length ? byDay : [new Date(Date.UTC(y, mo, d)).getUTCDay()]).sort((a, b) => a - b)
                .map(wd => [weekStart.getUTCFullYear(), weekStart.getUTCMonth(), weekStart.getUTCDate() + wd]);
        } else if (freq === 'MONTHLY') dates = [[y, mo + step * interval, d]];
        else dates = [[y + step * interval, mo, d]];
        for (const [yy, mm, dd] of dates) {
            const norm = new Date(Date.UTC(yy, mm, dd));
            if (freq === 'MONTHLY' && norm.getUTCDate() !== d) continue; // e.g. the 31st in a short month
            const wall = [norm.getUTCFullYear(), norm.getUTCMonth(), norm.getUTCDate(), h, mi, s];
            const ts = toTsOf(wall);
            if (ts < toTsOf(start.wall)) continue;
            if (ts > until || ts > untilTs || n >= count) return out;
            n++; out.push(wall);
        }
    }
    return out;
}

/** Events between `from` and `to` (ms), shaped like the HushHawk calendar's outside events. */
export function parseIcs(text, { from, to, source, linkId }) {
    const lines = String(text).replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
    const events = [];
    let cur = null;
    for (const line of lines) {
        if (/^BEGIN:VEVENT/i.test(line)) { cur = { exdates: [] }; continue; }
        if (/^END:VEVENT/i.test(line)) { if (cur) events.push(cur); cur = null; continue; }
        if (!cur) continue;
        const p = parseProp(line);
        if (!p) continue;
        if (p.name === 'EXDATE') p.value.split(',').forEach(v => cur.exdates.push({ ...p, value: v }));
        else if (!cur[p.name]) cur[p.name] = p;
    }
    const out = [];
    for (const e of events) {
        if (/CANCELLED/i.test(e.STATUS?.value || '')) continue;
        const start = parseWhen(e.DTSTART);
        if (!start) continue;
        const end = parseWhen(e.DTEND);
        const lenMs = end ? toTs(end) - toTs(start) : durationMs(e.DURATION?.value) ?? (start.allDay ? 86400000 : 3600000);
        const toTsOf = wall => toTs({ ...start, wall });
        const starts = e.RRULE ? expand(start, e.RRULE.value, to, toTsOf) : [start.wall];
        const skip = new Set(e.exdates.map(x => { const w = parseWhen(x); return w ? toTs(w.allDay === start.allDay ? w : { ...start, wall: w.wall }) : null; }).filter(Boolean));
        for (const wall of starts) {
            const ts = toTsOf(wall);
            if (skip.has(ts) || ts + Math.max(lenMs, 0) < from || ts > to) continue;
            const date = start.allDay ? `${wall[0]}-${String(wall[1] + 1).padStart(2, '0')}-${String(wall[2]).padStart(2, '0')}` : null;
            const uid = crypto.createHash('sha1').update(`${linkId}|${e.UID?.value || e.SUMMARY?.value || ''}|${ts}`).digest('hex').slice(0, 16);
            out.push({ id: `link:${linkId}:${uid}`, provider: 'link', source, linkId, external: true, title: unescapeText(e.SUMMARY?.value) || '(no title)',
                start: new Date(ts).toISOString(), end: new Date(ts + Math.max(lenMs, 0)).toISOString(), allDay: start.allDay, date,
                address: unescapeText(e.LOCATION?.value), link: e.URL?.value || null, meetingUrl: null });
            if (out.length >= 2000) return out;
        }
    }
    return out.sort((a, b) => a.start.localeCompare(b.start));
}

// ---------------------------------------------------------------- stored links
async function stored() { const v = await kvGet(KEY).catch(() => null); return Array.isArray(v?.links) ? v.links : []; }
const publicView = l => ({ id: l.id, name: l.name, source: l.source, host: l.host, addedAt: l.addedAt, addedBy: l.addedBy, lastOk: cache.get(l.id)?.okAt || l.lastOk || null, lastError: cache.get(l.id)?.error || null });

export const CalendarLinks = {
    async list() { return (await stored()).map(publicView); },

    async add({ name, url }, actor) {
        const links = await stored();
        if (links.length >= MAX_LINKS) throw new HttpError(400, `Up to ${MAX_LINKS} calendar links can be added.`);
        const u = normalizeUrl(url);
        const text = await download(u.toString());
        const source = sourceOf(u.hostname);
        const now = Date.now();
        const count = parseIcs(text, { from: now - 30 * 864e5, to: now + 180 * 864e5, source, linkId: 'test' }).length;
        if (links.some(l => { try { return unsealSecret(l.url) === u.toString(); } catch { return false; } })) throw new HttpError(409, 'That calendar is already added.');
        const link = { id: crypto.randomUUID(), name: String(name || '').trim().slice(0, 60) || source, source, host: u.hostname, url: sealSecret(u.toString()), addedAt: new Date().toISOString(), addedBy: actor || null, lastOk: new Date().toISOString() };
        await kvSet(KEY, { links: [...links, link] });
        cache.delete(link.id);
        return { ...publicView(link), upcoming: count };
    },

    async remove(id) {
        const links = await stored();
        if (!links.some(l => l.id === id)) throw new HttpError(404, 'That calendar link was not found.');
        await kvSet(KEY, { links: links.filter(l => l.id !== id) });
        cache.delete(id);
        return { removed: id };
    },

    /** Events from every link; a link that fails is reported, the others still show. */
    async events({ from, to }) {
        const a = from ? new Date(from).getTime() : Date.now() - 7 * 864e5, b = to ? new Date(to).getTime() : Date.now() + 60 * 864e5;
        if (!Number.isFinite(a) || !Number.isFinite(b) || b < a || b - a > 400 * 864e5) throw new HttpError(400, 'Pick a date range of at most 400 days.');
        const links = await stored(), events = [], errors = [];
        await Promise.all(links.map(async l => {
            let c = cache.get(l.id);
            if (!c || Date.now() - c.at > CACHE_MS) {
                try { c = { at: Date.now(), text: await download(unsealSecret(l.url)), okAt: new Date().toISOString(), error: null }; }
                catch (err) { c = { at: Date.now(), text: c?.text || null, okAt: c?.okAt || null, error: err.message }; }
                cache.set(l.id, c);
            }
            if (c.error) errors.push({ id: l.id, name: l.name, error: c.error });
            if (c.text) events.push(...parseIcs(c.text, { from: a, to: b, source: l.name, linkId: l.id }));
        }));
        return { events: events.sort((x, y) => x.start.localeCompare(y.start)), errors };
    }
};
