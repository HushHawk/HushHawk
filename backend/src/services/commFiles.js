/**
 * Files in Communications: every photo, document, voice note and video that is sent or received.
 *
 * - Big files are uploaded in pieces under 1 MB, because the web server in front of the API refuses larger requests.
 * - What goes out in an email is a short link on our own site that never runs out (it hands out a fresh storage link
 *   each time it is opened). The old 7-day storage links were long, broke in some mail programs and died after a week.
 * - Each message's files are described the same way for the screen, wherever they came from: Podio (received email
 *   and texts), files we uploaded, or old storage links written into the text of a sent message.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import os from 'node:os';
import path from 'node:path';
import { StorageService } from './storageService.js';

export const COMM_FILE_LIMIT = 100 * 1024 * 1024; // per file
export const CHUNK_LIMIT = 900 * 1024;
export const GRAPH_ATTACH_LIMIT = 3 * 1024 * 1024; // files sent as real email attachments, in total; larger ones go as links
const KEY_RE = /^comm-files\/([0-9a-f-]{36})\/([^/]{1,120})$/;
// On the server /tmp is memory, so pieces of a big file wait on disk in the home folder instead.
const TMP = process.env.COMM_UPLOAD_DIR || path.join(process.env.NODE_ENV === 'production' ? os.homedir() : os.tmpdir(), '.hh-comm-uploads');

const EXT_TYPES = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', bmp: 'image/bmp', svg: 'image/svg+xml',
    mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', avi: 'video/x-msvideo', mkv: 'video/x-matroska', '3gp': 'video/3gpp',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', aac: 'audio/aac', amr: 'audio/amr',
    pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    txt: 'text/plain', rtf: 'application/rtf', zip: 'application/zip'
};

export function typeOf(name, given) {
    const g = String(given || '').toLowerCase();
    if (/^[\w.+-]+\/[\w.+-]+$/.test(g) && g !== 'application/octet-stream') return g;
    const ext = String(name || '').toLowerCase().split('.').pop();
    return EXT_TYPES[ext] || 'application/octet-stream';
}

export function kindOf(type) {
    const t = String(type || '');
    if (/^image\/(jpeg|png|gif|webp|bmp)$/.test(t)) return 'image';
    if (/^image\//.test(t)) return 'file'; // HEIC and SVG are not shown inline
    if (/^video\//.test(t)) return 'video';
    if (/^audio\//.test(t)) return 'audio';
    if (t === 'application/pdf') return 'pdf';
    return 'file';
}

/** Types a browser may open in place of downloading. Everything else downloads. */
export function opensInline(type) { return /^(image\/(jpeg|png|gif|webp|bmp)|video\/(mp4|webm|quicktime)|audio\/(mpeg|mp4|wav|ogg|aac|webm)|application\/pdf|text\/plain)$/i.test(String(type || '')); }

export function cleanName(name) { return String(name || 'file').replace(/[^\w.\- ()]/g, '_').replace(/^\.+/, '').slice(0, 120) || 'file'; }

function secret() {
    const s = process.env.FILE_LINK_SECRET || process.env.AWS_SECRET_ACCESS_KEY || process.env.WEBHOOK_SECRET || '';
    if (!s) throw new Error('File links are not available: no signing secret is configured.');
    return s;
}
const sign = (id, name) => crypto.createHmac('sha256', secret()).update(`comm-file:${id}/${name}`).digest('base64url').slice(0, 32);

const safely = fn => { try { return fn(); } catch { return null; } };
const pathName = n => encodeURIComponent(n).replace(/\(/g, '%28').replace(/\)/g, '%29');

/** The signed path of a stored file (no sign-in needed: pictures, players and links in the browser cannot send one). */
export function linkPath(key) {
    const m = KEY_RE.exec(String(key || ''));
    return m ? `/api/v1/f/${m[1]}/${sign(m[1], m[2])}/${pathName(m[2])}` : null;
}

/** The short link sent in emails and texts. Opens the file; add ?download=1 to save it. */
export function publicLink(key) {
    const p = linkPath(key);
    if (!p) return null;
    const origin = String(process.env.PUBLIC_APP_ORIGIN || process.env.PUBLIC_API_URL || 'https://www.hushhawkai.com').replace(/\/+$/, '');
    return origin + p;
}

// A file from Podio (received email or text): a signed path that works for about a week, renewed every time the
// conversation is opened. Only files that belong to a stored message are served (checked by the route).
const podioSign = (fileId, day) => crypto.createHmac('sha256', secret()).update(`podio-file:${fileId}:${day}`).digest('base64url').slice(0, 32);
export function podioPath(fileId, name) {
    const id = Number(fileId);
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    const day = Math.floor(Date.now() / 864e5) + 7;
    return `/api/v1/pf/${id}/${day}/${podioSign(id, day)}/${pathName(cleanName(name))}`;
}
export function podioLinkValid(fileId, day, sig) {
    const id = Number(fileId), d = Number(day);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isInteger(d) || d < Math.floor(Date.now() / 864e5)) return false;
    const want = Buffer.from(podioSign(id, d)), got = Buffer.from(String(sig || ''));
    return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/** The storage key for a short link, or null when the link was not made by us. */
export function keyFromLink(id, sig, name) {
    const key = `comm-files/${id}/${name}`;
    if (!KEY_RE.test(key)) return null;
    const want = Buffer.from(sign(id, name)), got = Buffer.from(String(sig || ''));
    return want.length === got.length && crypto.timingSafeEqual(want, got) ? key : null;
}

/** A fresh storage link for one file (5 minutes), opened in the browser or downloaded. */
export async function freshUrl(key, { download = false } = {}) {
    const m = KEY_RE.exec(String(key || ''));
    if (!m) return null;
    const name = m[2], type = typeOf(name);
    const signed = await StorageService.getPresignedDownloadUrl({ objectKey: key, filename: name, disposition: download || !opensInline(type) ? 'attachment' : 'inline', contentType: type, expiresInSeconds: 300 });
    return signed?.download_url || signed?.url || null;
}

// ---- Uploads in pieces --------------------------------------------------------------------------------------------

async function sweep() {
    const dirs = await fs.readdir(TMP).catch(() => []);
    const old = Date.now() - 2 * 3600e3;
    await Promise.all(dirs.map(async d => { const st = await fs.stat(path.join(TMP, d)).catch(() => null); if (st && st.mtimeMs < old) await fs.rm(path.join(TMP, d), { recursive: true, force: true }); }));
}

export async function startUpload({ name, type, size }) {
    const total = Number(size);
    if (!Number.isSafeInteger(total) || total <= 0) return { error: 'The file is empty.' };
    if (total > COMM_FILE_LIMIT) return { error: `Files can be up to ${COMM_FILE_LIMIT / 1024 / 1024} MB. For a bigger video, share a link to it.` };
    await sweep();
    const id = crypto.randomUUID(), clean = cleanName(name), dir = path.join(TMP, id);
    await fs.mkdir(dir, { recursive: true });
    const meta = { name: clean, type: typeOf(clean, type), size: total, parts: Math.ceil(total / CHUNK_LIMIT) };
    await fs.writeFile(path.join(dir, 'meta.json'), JSON.stringify(meta));
    return { uploadId: id, chunkSize: CHUNK_LIMIT, parts: meta.parts };
}

const uploadDir = id => (/^[0-9a-f-]{36}$/.test(String(id || '')) ? path.join(TMP, id) : null);

export async function putChunk(id, index, buffer) {
    const dir = uploadDir(id);
    const meta = dir && JSON.parse(await fs.readFile(path.join(dir, 'meta.json'), 'utf8').catch(() => 'null'));
    const i = Number(index);
    if (!meta) return { error: 'This upload has expired. Attach the file again.' };
    if (!Number.isInteger(i) || i < 0 || i >= meta.parts) return { error: 'Unknown piece of the file.' };
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > CHUNK_LIMIT) return { error: 'A piece of the file was refused.' };
    await fs.writeFile(path.join(dir, `part-${i}`), buffer);
    return { ok: true };
}

export async function finishUpload(id) {
    const dir = uploadDir(id);
    const meta = dir && JSON.parse(await fs.readFile(path.join(dir, 'meta.json'), 'utf8').catch(() => 'null'));
    if (!meta) return { error: 'This upload has expired. Attach the file again.' };
    // The pieces are joined into one file on disk and streamed to storage, so a big video never sits in memory.
    for (let i = 0; i < meta.parts; i++) if (!(await fs.stat(path.join(dir, `part-${i}`)).catch(() => null))) return { error: 'Part of the file did not arrive. Attach it again.' };
    const whole = path.join(dir, 'whole');
    const out = createWriteStream(whole);
    for (let i = 0; i < meta.parts; i++) await pipeline(createReadStream(path.join(dir, `part-${i}`)), out, { end: false });
    await new Promise((ok, bad) => { out.on('error', bad); out.end(ok); });
    const { size } = await fs.stat(whole);
    if (size !== meta.size) return { error: 'The file did not arrive complete. Attach it again.' };
    const key = `comm-files/${id}/${meta.name}`;
    await StorageService.uploadStream({ objectKey: key, filePath: whole, size, contentType: meta.type });
    await fs.rm(dir, { recursive: true, force: true });
    return { key, name: meta.name, type: meta.type, size: meta.size };
}

/** Stores a file we already hold in memory (a Podio file being forwarded). */
export async function storeBuffer(name, type, buffer) {
    const clean = cleanName(name), key = `comm-files/${crypto.randomUUID()}/${clean}`;
    await StorageService.uploadBuffer({ objectKey: key, buffer, contentType: typeOf(clean, type), requireStorage: true });
    return { key, name: clean, type: typeOf(clean, type), size: buffer.length };
}

// ---- What the screen shows ----------------------------------------------------------------------------------------

const S3_LINK = /https:\/\/[a-z0-9.-]+\.amazonaws\.com\/(comm-files\/[0-9a-f-]{36}\/[^\s?#]+)(\?[^\s]*)?/gi;
const SHORT_LINK = /https?:\/\/[^\s/]+\/api\/v1\/f\/([0-9a-f-]{36})\/([A-Za-z0-9_-]{16,64})\/([^\s?#]+)(\?[^\s]*)?/gi;
const ATTACH_BLOCK = /\n*Attachments(?: \(links work for 7 days\))?:\n((?:[•*-] [^\n]*(?:\n|$))+)/g;

function fromKey(key, extra = {}) {
    const m = KEY_RE.exec(key);
    if (!m) return null;
    const name = m[2], type = typeOf(name, extra.type);
    // Without a signing secret the list still loads; the file then opens through the signed-in route.
    const signed = safely(() => linkPath(key));
    const q = encodeURIComponent(key);
    const url = signed || `/api/v1/communications/file?key=${q}`, download = signed ? `${signed}?download=1` : `${url}&download=1`;
    return { name, type, kind: kindOf(type), size: Number(extra.size) || null, key, url, download };
}

function fromPodio(f) {
    const type = typeOf(f.name, f.mimetype);
    const signed = safely(() => podioPath(f.fileId, f.name));
    const url = signed || `/api/v1/communications/attachments/${Number(f.fileId)}`, download = signed ? `${signed}?download=1` : `${url}?download=1`;
    return { name: String(f.name || 'file'), type, kind: kindOf(type), size: Number(f.size) || null, fileId: Number(f.fileId), url, download };
}

const safeDecode = s => { try { return decodeURIComponent(s); } catch { return s; } };

/**
 * One message's text and files as shown on screen. Storage links written into the text become files under the
 * message (and leave the text), so nobody sees a long storage address and nothing stops working after 7 days.
 */
export function present(content, attachments, links = []) {
    const out = [], seen = new Set();
    const add = a => { if (!a) return; const id = a.key || `podio:${a.fileId}`; if (seen.has(id)) return; seen.add(id); out.push(a); };
    for (const a of Array.isArray(attachments) ? attachments : []) {
        if (!a || typeof a !== 'object') continue;
        if (a.fileId) add(fromPodio(a));
        else if (a.key) add(fromKey(String(a.key), a));
    }
    let text = String(content || '');
    text = text.replace(ATTACH_BLOCK, (block, lines) => {
        const kept = [];
        for (const line of lines.split('\n').filter(Boolean)) {
            const s3 = new RegExp(S3_LINK.source, 'i').exec(line), short = new RegExp(SHORT_LINK.source, 'i').exec(line);
            if (s3) add(fromKey(safeDecode(s3[1])));
            else if (short) add(fromKey(`comm-files/${short[1]}/${safeDecode(short[3])}`));
            else kept.push(line);
        }
        return kept.length ? '\n' + kept.join('\n') : '';
    });
    text = text.replace(S3_LINK, (all, key) => { const a = fromKey(safeDecode(key)); add(a); return a ? `[${a.name}]` : all; });
    text = text.replace(SHORT_LINK, (all, id, sig, name) => { const a = fromKey(`comm-files/${id}/${safeDecode(name)}`); add(a); return a ? `[${a.name}]` : all; });
    // Links found in the email's HTML: our own file links become files; every other link stays a link.
    const kept = [];
    for (const l of Array.isArray(links) ? links : []) {
        const u = String(l?.url || '');
        const s3 = new RegExp(S3_LINK.source, 'i').exec(u), short = new RegExp(SHORT_LINK.source, 'i').exec(u);
        if (s3) add(fromKey(safeDecode(s3[1])));
        else if (short) add(fromKey(`comm-files/${short[1]}/${safeDecode(short[3])}`));
        else kept.push(l);
    }
    return { text: text.trim(), attachments: out.slice(0, 40), links: kept };
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const linkify = s => esc(s).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, u => `<a href="${u}">${u}</a>`);

/** The text and HTML of an outgoing message, with each file as a short link that keeps working. */
export function outgoingBody(text, files) {
    const list = (files || []).map(f => ({ name: f.name, link: publicLink(f.key) })).filter(f => f.link);
    const plain = list.length ? `${text ? text + '\n\n' : ''}Attachments:\n${list.map(f => `• ${f.name}: ${f.link}`).join('\n')}` : text;
    const html = `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.5">${linkify(text || '').replace(/\n/g, '<br>')}`
        + (list.length ? `<p style="margin-top:16px"><b>Attachments</b></p><ul>${list.map(f => `<li><a href="${f.link}">${esc(f.name)}</a> &nbsp;<a href="${f.link}?download=1" style="color:#666">(download)</a></li>`).join('')}</ul>` : '')
        + '</div>';
    return { plain, html };
}

/** Real email attachments for the smaller files (all together up to 3 MB); the rest stay as links. */
export async function graphAttachments(files) {
    const out = [];
    let total = 0;
    for (const f of files || []) {
        if (!f.key || !f.size || total + f.size > GRAPH_ATTACH_LIMIT) continue;
        const buf = await StorageService.getObjectBuffer({ objectKey: f.key, maxBytes: GRAPH_ATTACH_LIMIT }).catch(() => null);
        if (!buf) continue;
        total += buf.length;
        out.push({ '@odata.type': '#microsoft.graph.fileAttachment', name: f.name, contentType: typeOf(f.name, f.type), contentBytes: buf.toString('base64') });
    }
    return out;
}
