/**
 * In-house mailing. We print and pack our own mail, so there is no mail vendor here.
 * - Each touch (1 first outreach, 2 follow-up, 3 final courtesy) has one uploaded letter and one matching envelope.
 * - The audience is checked (owner of record, deliverable mailing address, response, opt-out, returned mail, duplicates, touch order).
 * - A run gives every piece a unique mailpiece ID and response token, then produces a ZIP: a sorted mailing list (CSV),
 *   the letters (PDF) and the envelopes (PDF) in the same order, so each letter meets its envelope at the packing machine.
 */
import crypto from 'crypto';
import QRCode from 'qrcode';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { zipSync, strToU8 } from 'fflate';
import { pool, withTransaction, audit } from '../store/pgClient.js';
import { StorageService } from './storageService.js';
import { HttpError } from './eventService.js';
import { PROPERTY_TYPES, propertyTypeOf } from './propertyTypes.js';
import { CrmService } from './crmService.js';
import { buildEnvelopeDesign, buildLetterDesign, normalizeIdentity, DESIGN_PLACEMENT, DESIGN_TOUCHES } from './mailDesignService.js';

export const TOUCHES = { 1: 'First outreach', 2: 'Follow-up', 3: 'Final courtesy' };
export const MAX_PIECES_PER_RUN = 1500;
// The pillar that decides how a property is filed when it has more than one signal (most urgent first).
const PILLAR_PRIORITY = ['FC', 'PFC', 'REO', 'TAX', 'TCERT', 'TDEED', 'PRB', 'INH', 'DIV', 'CODE', 'ML', 'EVI', 'VAC', 'OOS', 'ABS'];
const PILLAR_LABELS = { FC: 'Foreclosure', PFC: 'Pre-Foreclosure', TAX: 'Tax Delinquency', TCERT: 'Tax Certificate', TDEED: 'Tax Deed', CODE: 'Code Violation', PRB: 'Probate / Estate',
    INH: 'Inherited', VAC: 'Vacant Property', ML: 'Municipal Lien', EVI: 'Eviction', ABS: 'Absentee Owner', OOS: 'Out-of-State Owner', DIV: 'Divorce', REO: 'Lender-Owned (REO)' };
/** The 15 signals that mail goes out for. Each can have its own Outreach 1, 2 and 3 letter (45 in all). */
export const MAIL_SIGNALS = PILLAR_PRIORITY.map(code => ({ code, name: PILLAR_LABELS[code] }));
const signalCode = value => {
    const code = String(value || '').trim().toUpperCase();
    if (!code) return null;
    if (!PILLAR_PRIORITY.includes(code)) throw new HttpError(400, 'Unknown signal for a letter.');
    return code;
};
const IN = 72; // PDF points per inch
const DEFAULT_ENVELOPE = { widthIn: 9.5, heightIn: 4.125 };
const LETTER_PAGE = { widthIn: 8.5, heightIn: 11 };
const ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const pillarLabel = code => PILLAR_LABELS[code] || code;

/** Replaces this when testing, so templates can come from memory. */
export const templateStore = {
    load: objectKey => StorageService.getObjectBuffer({ objectKey }),
    save: (objectKey, buffer) => StorageService.uploadBuffer({ objectKey, buffer, contentType: 'application/pdf', requireStorage: true })
};

// ---------- addresses ----------
export function parseMailingAddress(raw) {
    const text = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!text) return null;
    const parts = text.split(',').map(s => s.trim()).filter(Boolean);
    // "STREET, CITY, ST 12345" (state and ZIP together, as we print and save it)
    const combined = parts.length >= 3 && /^([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?)$/.exec(parts[parts.length - 1]);
    if (combined) {
        const city = parts[parts.length - 2];
        const street = parts.slice(0, -2).join(', ');
        if (street && city) return { street, city, state: combined[1].toUpperCase(), zip: combined[2], lines: [street, `${city}, ${combined[1].toUpperCase()} ${combined[2]}`] };
    }
    if (parts.length >= 3) {
        const zip = parts[parts.length - 1];
        const state = parts[parts.length - 2];
        if (/^\d{5}(-\d{4})?$/.test(zip) && /^[A-Za-z]{2}$/.test(state)) {
            const city = parts[parts.length - 3];
            const street = parts.slice(0, -3).join(', ');
            if (street && city) return { street, city, state: state.toUpperCase(), zip, lines: [street, `${city}, ${state.toUpperCase()} ${zip}`] };
        }
    }
    return null; // not a deliverable address we can print in the standard layout
}

// ---------- target filters ----------
const COMPANY_NAME = /\b(LLC|L\.L\.C|INC|CORP|CORPORATION|COMPANY|CO|LP|LLP|LTD|BANK|ASSOCIATION|ASSN|CHURCH|CITY OF|COUNTY OF|STATE OF|HOLDINGS|PROPERTIES|INVESTMENTS?|PARTNERS|PARTNERSHIP|HOMES|REALTY|GROUP|ENTERPRISES)\b/i;
const codeList = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(',')).map(x => String(x).trim().toUpperCase()).filter(x => /^[A-Z]{2,6}$/.test(x)))].slice(0, 80);
const amount = v => { const n = Number(String(v ?? '').replace(/[$,\s]/g, '')); return String(v ?? '').trim() !== '' && Number.isFinite(n) && n >= 0 ? n : null; };

/** Keeps only the filters we know, so a saved list or a request can never carry anything else. */
export function cleanFilters(raw = {}) {
    const f = raw && typeof raw === 'object' ? raw : {};
    const ownerType = String(f.ownerType || '').toUpperCase(), ownerPlace = String(f.ownerPlace || '').toUpperCase();
    return {
        pillars: codeList(f.pillars), excludePillars: codeList(f.excludePillars), counties: codeList(f.counties),
        propertyTypes: [...new Set((Array.isArray(f.propertyTypes) ? f.propertyTypes : []).map(x => String(x).trim().slice(0, 80)).filter(Boolean))].slice(0, 30),
        minValue: amount(f.minValue), maxValue: amount(f.maxValue),
        ownedYears: f.ownedYears === '' || f.ownedYears == null ? null : Math.max(0, Math.min(100, Math.round(Number(f.ownedYears)) || 0)) || null,
        ownerType: ['INDIVIDUAL', 'COMPANY'].includes(ownerType) ? ownerType : '',
        ownerPlace: ['IN_STATE', 'OUT_OF_STATE', 'OWNER_OCCUPIED', 'ABSENTEE'].includes(ownerPlace) ? ownerPlace : '',
        excludeContactedDays: Math.max(0, Math.min(365, Math.round(Number(f.excludeContactedDays)) || 0)) || null
    };
}

/** The reason a property is outside the target filters, or null when it fits. Missing data never counts as a match. */
export function filterReason(r, f, now = Date.now()) {
    const meta = r.metadata || {}, codes = r.pillars || [], value = r.assessed_value == null ? null : Number(r.assessed_value);
    if (f.counties.length && !f.counties.includes(r.county_code)) return 'Outside the counties chosen';
    if (f.propertyTypes.length && !f.propertyTypes.includes(propertyTypeOf(r).type) && !f.propertyTypes.includes(r.property_type)) return 'Outside the property types chosen';
    if (f.excludePillars.some(c => codes.includes(c))) return 'Has a signal you excluded';
    if (f.minValue != null || f.maxValue != null) {
        if (value == null) return 'No county value on record to compare';
        if ((f.minValue != null && value < f.minValue) || (f.maxValue != null && value > f.maxValue)) return 'Outside the value range';
    }
    if (f.ownedYears) {
        if (!meta.last_sale_date) return 'No last-sale date on the county record';
        if (now - new Date(`${meta.last_sale_date}-01`.slice(0, 10)).getTime() < f.ownedYears * 365.25 * 86400000) return `Owned less than ${f.ownedYears} years`;
    }
    const owner = String(meta.county_owner_of_record || '');
    if (f.ownerType && owner && (f.ownerType === 'COMPANY') !== COMPANY_NAME.test(owner)) return f.ownerType === 'COMPANY' ? 'Owner is a person' : 'Owner is a company';
    if (f.ownerPlace) {
        const m = parseMailingAddress(meta.owner_mailing);
        if (m) {
            const away = m.state !== 'FL', site = String(r.postal_code || '').slice(0, 5), absent = away || Boolean(site && m.zip.slice(0, 5) !== site);
            if (f.ownerPlace === 'OUT_OF_STATE' && !away) return 'Owner lives in Florida';
            if (f.ownerPlace === 'IN_STATE' && away) return 'Owner lives outside Florida';
            if (f.ownerPlace === 'ABSENTEE' && !absent) return 'Owner lives in the same ZIP';
            if (f.ownerPlace === 'OWNER_OCCUPIED' && absent) return 'Owner lives elsewhere';
        }
    }
    if (f.excludeContactedDays && r.last_contact && now - new Date(r.last_contact).getTime() < f.excludeContactedDays * 86400000) return `Contacted in the last ${f.excludeContactedDays} days`;
    return null;
}

// ---------- audience ----------
function primaryPillar(codes) {
    for (const code of PILLAR_PRIORITY) if (codes.includes(code)) return code;
    return codes[0] || null;
}

/**
 * Who can receive this touch right now, and why everyone else cannot.
 * Touch 1: never mailed. Touch 2 / 3: the previous touch was mailed at least `gapDays` ago.
 * Anyone who is already a lead, opted out, had mail returned, or was already sent this touch is left out.
 */
export async function buildAudience({ touch, pillars = [], gapDays = 14, includePossible = false, filters = {} } = {}) {
    touch = Number(touch);
    const target = cleanFilters(filters);
    if (target.pillars.length) pillars = pillars?.length ? pillars.filter(p => target.pillars.includes(p)) : target.pillars;
    if (![1, 2, 3].includes(touch)) throw new HttpError(400, 'touch must be 1, 2 or 3.');
    gapDays = Math.max(0, Math.min(365, Number(gapDays) || 0));
    const statuses = includePossible ? ['CONFIRMED', 'POSSIBLE'] : ['CONFIRMED'];

    const { rows } = await pool.query(
        `SELECT p.property_id, p.parcel_raw, p.address_line1, p.city, p.state_code, p.postal_code, p.property_type, p.assessed_value, p.metadata, c.county_code, c.county_name,
                (SELECT max(i.occurred_at) FROM core.interactions i WHERE i.property_id = p.property_id AND i.method <> 'MAIL') AS last_contact,
                coalesce((SELECT array_agg(e.pillar_code ORDER BY e.pillar_code) FROM core.pillar_events e
                          WHERE e.property_id = p.property_id AND e.verification_status = ANY($1) AND e.event_status <> 'HISTORICAL'), '{}') AS pillars,
                (SELECT e.event_number FROM core.pillar_events e WHERE e.property_id = p.property_id AND e.verification_status = ANY($1) ORDER BY e.event_date DESC NULLS LAST, e.event_number DESC LIMIT 1) AS latest_event,
                EXISTS (SELECT 1 FROM core.leads l WHERE l.property_id = p.property_id AND l.status <> 'QUEUED_FOR_SKIP_TRACE') AS is_lead,
                EXISTS (SELECT 1 FROM core.direct_mail_pieces m JOIN core.direct_mail_scans s USING (piece_id) WHERE m.property_id = p.property_id AND s.cta_converted) AS responded,
                EXISTS (SELECT 1 FROM core.direct_mail_pieces m WHERE m.property_id = p.property_id AND m.status IN ('RETURNED', 'OPTED_OUT')) AS blocked,
                (SELECT status FROM core.direct_mail_pieces m WHERE m.property_id = p.property_id AND m.touch = $2) AS this_touch_status,
                (SELECT m.status || '|' || coalesce(m.mailed_at::text, '') FROM core.direct_mail_pieces m WHERE m.property_id = p.property_id AND m.touch = $2 - 1) AS previous_touch
         FROM core.properties p JOIN ref.counties c ON c.county_id = p.county_id
         ORDER BY c.county_code, p.parcel_raw`, [statuses, touch]);

    const reasons = {};
    const skip = reason => { reasons[reason] = (reasons[reason] || 0) + 1; };
    const eligible = [];
    const seenOwnerAddress = new Set();
    const cutoff = Date.now() - gapDays * 86400000;
    const wanted = new Set((pillars || []).map(s => String(s).toUpperCase()).filter(Boolean));

    for (const r of rows) {
        const meta = r.metadata || {};
        const codes = r.pillars || [];
        if (!codes.length) { skip('No recorded event (signal) on this property'); continue; }
        const pillar = wanted.size ? PILLAR_PRIORITY.concat(codes).find(code => wanted.has(code) && codes.includes(code)) : primaryPillar(codes);
        if (!pillar) { skip('Outside the pillars chosen'); continue; }
        const outside = filterReason(r, target);
        if (outside) { skip(outside); continue; }
        const owner = String(meta.county_owner_of_record || '').trim();
        if (!owner) { skip('Owner not matched to the parcel (no county owner of record)'); continue; }
        const mailing = parseMailingAddress(meta.owner_mailing);
        if (!mailing) { skip('No deliverable mailing address'); continue; }
        if (r.blocked) { skip('Opted out or mail was returned'); continue; }
        if (r.is_lead) { skip('Already a lead in the pipeline'); continue; }
        if (r.responded) { skip('Responded to earlier mail'); continue; }
        if (r.this_touch_status) { skip(`Already sent this touch`); continue; }
        if (touch > 1) {
            const [prevStatus, prevAt] = String(r.previous_touch || '|').split('|');
            if (!prevStatus) { skip(`Touch ${touch - 1} has not been sent`); continue; }
            if (prevStatus !== 'MAILED') { skip(`Touch ${touch - 1} is printed but not marked as mailed`); continue; }
            if (prevAt && new Date(prevAt).getTime() > cutoff) { skip(`Waiting ${gapDays} days after touch ${touch - 1}`); continue; }
        }
        const dupKey = `${owner.toUpperCase()}|${mailing.lines.join('|').toUpperCase()}`;
        if (seenOwnerAddress.has(dupKey)) { skip('Same owner and address as another property (mailed once)'); continue; }
        seenOwnerAddress.add(dupKey);
        eligible.push({
            propertyId: r.property_id, countyCode: r.county_code, parcel: r.parcel_raw, pillar, pillarName: pillarLabel(pillar),
            crownKey: `${r.county_code}-${r.parcel_raw}-${pillar}-${String(r.latest_event || 1).padStart(3, '0')}`,
            ownerName: owner, mailing, propertyAddress: [r.address_line1, r.city, r.state_code, r.postal_code].filter(Boolean).join(', ')
        });
    }
    eligible.sort((a, b) => PILLAR_PRIORITY.indexOf(a.pillar) - PILLAR_PRIORITY.indexOf(b.pillar) || a.crownKey.localeCompare(b.crownKey));

    const byPillar = {};
    eligible.forEach(e => { byPillar[e.pillar] = (byPillar[e.pillar] || 0) + 1; });
    const checks = [
        { key: 'owner', label: 'Owner ↔ parcel', detail: 'County ownership record matches the parcel', total: rows.length, failed: rows.length - rows.filter(r => (r.metadata || {}).county_owner_of_record).length },
        { key: 'address', label: 'Mailing address', detail: 'Street, city, state and ZIP are present', total: rows.length, failed: rows.filter(r => !parseMailingAddress((r.metadata || {}).owner_mailing)).length },
        { key: 'suppression', label: 'Suppression review', detail: 'Response, opt-out, duplicate, returned mail', total: rows.length, failed: (reasons['Opted out or mail was returned'] || 0) + (reasons['Responded to earlier mail'] || 0) + (reasons['Already a lead in the pipeline'] || 0) + (reasons['Same owner and address as another property (mailed once)'] || 0) }
    ];
    const tally = (key, label) => { const m = new Map(); rows.forEach(r => { if (r[key]) { const x = m.get(r[key]) || { key: r[key], label: r[label], count: 0 }; x.count++; m.set(r[key], x); } }); return [...m.values()].sort((a, b) => b.count - a.count); };
    const signals = {};
    rows.forEach(r => new Set(r.pillars || []).forEach(c => { signals[c] = (signals[c] || 0) + 1; }));
    const choices = { counties: tally('county_code', 'county_name'), propertyTypes: PROPERTY_TYPES.map(t => ({ key: t.label, label: t.label, count: rows.filter(r => propertyTypeOf(r).type === t.label).length })), signals: Object.entries(signals).map(([key, count]) => ({ key, label: pillarLabel(key), count })).sort((a, b) => b.count - a.count) };
    return { touch, touchName: TOUCHES[touch], gapDays, includePossible, filters: target, choices, registered: rows.length, eligibleCount: eligible.length, byPillar, reasons, checks, eligible };
}

// ---------- templates ----------
const isPdf = buf => buf.length > 4 && buf.subarray(0, 5).toString('latin1') === '%PDF-';
const isPng = buf => buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const isJpg = buf => buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;

export async function inspectTemplate(buf) {
    if (isPdf(buf)) {
        const doc = await PDFDocument.load(buf, { ignoreEncryption: false });
        const page = doc.getPage(0);
        return { type: 'application/pdf', pages: doc.getPageCount(), widthPt: page.getWidth(), heightPt: page.getHeight() };
    }
    if (isPng(buf) || isJpg(buf)) return { type: isPng(buf) ? 'image/png' : 'image/jpeg', pages: 1 };
    throw new HttpError(400, 'The file must be a PDF, PNG or JPG.');
}

export async function registerTemplate({ touch, kind, variant = 'A', pillar = null, objectKey, filename, size, actor }) {
    touch = Number(touch); kind = String(kind || '').toUpperCase(); variant = String(variant || 'A').toUpperCase(); pillar = signalCode(pillar);
    if (pillar && (kind !== 'LETTER' || variant !== 'A')) throw new HttpError(400, 'Only a letter can be set for a signal.');
    if (variant !== 'A' && !(variant === 'B' && kind === 'LETTER')) throw new HttpError(400, 'Only a letter can have a version B.');
    if (![1, 2, 3].includes(touch) || !['LETTER', 'ENVELOPE'].includes(kind)) throw new HttpError(400, 'Choose a touch (1-3) and letter or envelope.');
    if (!objectKey || !String(objectKey).startsWith('mail-templates/')) throw new HttpError(400, 'The file was not uploaded to the template area.');
    let buf;
    try { buf = await templateStore.load(objectKey); } catch (error) { throw new HttpError(400, `The uploaded file could not be read: ${error.message}`); }
    const info = await inspectTemplate(buf).catch(error => { throw error instanceof HttpError ? error : new HttpError(400, `That PDF could not be opened (${error.message}). If it is password-protected, remove the password and upload it again.`); });
    return withTransaction(async client => {
        // Version B and signal letters start with the general letter's placement, so the name and address print in the same place.
        const { rows: [a] } = variant === 'B' || pillar ? await client.query("SELECT placement FROM crm.mail_templates WHERE touch = $1 AND kind = 'LETTER' AND variant = 'A' AND pillar_code IS NULL AND active", [touch]) : { rows: [] };
        const placement = a?.placement || {};
        await client.query('UPDATE crm.mail_templates SET active = FALSE WHERE touch = $1 AND kind = $2 AND variant = $3 AND pillar_code IS NOT DISTINCT FROM $4 AND active', [touch, kind, variant, pillar]);
        const { rows: [row] } = await client.query(
            `INSERT INTO crm.mail_templates (touch, kind, filename, content_type, object_key, size_bytes, pages, uploaded_by, variant, placement, pillar_code)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`, [touch, kind, String(filename || 'file').slice(0, 200), info.type, objectKey, Number(size) || buf.length, info.pages, actor || null, variant, JSON.stringify(placement), pillar]);
        await audit(client, { actor, action: 'MAIL_TEMPLATE_UPLOADED', entityType: 'MAIL_TEMPLATE', entityId: row.template_id, diff: { touch, kind, variant, pillar, filename: row.filename, pages: info.pages } });
        return row;
    });
}

export async function listTemplates() {
    const { rows } = await pool.query('SELECT template_id, touch, kind, variant, pillar_code, filename, content_type, pages, placement, uploaded_by, created_at FROM crm.mail_templates WHERE active ORDER BY touch, kind, variant, pillar_code NULLS FIRST');
    return rows;
}

/** Ends the A/B test for a touch: new runs use only letter A. Runs already built keep both letters. */
export async function removeLetterB(touch, actor) {
    const { rows: [row] } = await pool.query("UPDATE crm.mail_templates SET active = FALSE WHERE touch = $1 AND kind = 'LETTER' AND variant = 'B' AND active RETURNING template_id", [Number(touch) || 0]);
    if (!row) throw new HttpError(404, 'This letter has no version B.');
    await audit(pool, { actor, action: 'MAIL_LETTER_B_REMOVED', entityType: 'MAIL_TEMPLATE', entityId: row.template_id, diff: { touch: Number(touch) } });
    return { ok: true };
}

/** Takes a signal's own letter off: that signal goes back to the general letter for this outreach. Runs already built keep theirs. */
export async function removeSignalLetter(touch, pillar, actor) {
    const code = signalCode(pillar);
    if (!code) throw new HttpError(400, 'Choose a signal.');
    const { rows: [row] } = await pool.query("UPDATE crm.mail_templates SET active = FALSE WHERE touch = $1 AND kind = 'LETTER' AND variant = 'A' AND pillar_code = $2 AND active RETURNING template_id", [Number(touch) || 0, code]);
    if (!row) throw new HttpError(404, 'This signal has no letter of its own for that outreach.');
    await audit(pool, { actor, action: 'MAIL_SIGNAL_LETTER_REMOVED', entityType: 'MAIL_TEMPLATE', entityId: row.template_id, diff: { touch: Number(touch), pillar: code } });
    return { ok: true };
}

const clampIn = (v, max) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(max, Math.round(n * 100) / 100)) : null; };
export function cleanPlacement(kind, body = {}) {
    if (kind === 'ENVELOPE') {
        return { addressXIn: clampIn(body.addressXIn, 20), addressYIn: clampIn(body.addressYIn, 20), fontPt: Math.max(7, Math.min(16, Number(body.fontPt) || 11)), returnNote: false };
    }
    return {
        printName: Boolean(body.printName), nameXIn: clampIn(body.nameXIn, 12), nameYIn: clampIn(body.nameYIn, 20), fontPt: Math.max(7, Math.min(16, Number(body.fontPt) || 11)),
        qr: body.qr === undefined ? true : Boolean(body.qr)
    };
}

export async function savePlacement(templateId, body, actor) {
    const { rows: [t] } = await pool.query('SELECT template_id, kind FROM crm.mail_templates WHERE template_id = $1 AND active', [templateId]);
    if (!t) throw new HttpError(404, 'Template not found.');
    const placement = cleanPlacement(t.kind, body);
    await pool.query('UPDATE crm.mail_templates SET placement = $2 WHERE template_id = $1', [templateId, JSON.stringify(placement)]);
    await audit(pool, { actor, action: 'MAIL_TEMPLATE_PLACEMENT', entityType: 'MAIL_TEMPLATE', entityId: templateId, diff: placement });
    return placement;
}

// ---------- PDFs ----------
async function safeText(font, text) {
    let out = '';
    for (const ch of String(text)) { try { font.widthOfTextAtSize(ch, 10); out += ch; } catch { out += '?'; } }
    return out;
}

async function embedArt(doc, buf, info) {
    if (info.type === 'application/pdf') {
        const indices = Array.from({ length: info.pages }, (_, i) => i);
        const pages = await doc.embedPdf(buf, indices);
        return { kind: 'pdf', pages };
    }
    const image = info.type === 'image/png' ? await doc.embedPng(buf) : await doc.embedJpg(buf);
    return { kind: 'image', image };
}

function drawArt(page, art, index, width, height) {
    if (art.kind === 'pdf') {
        const src = art.pages[index];
        page.drawPage(src, { x: 0, y: 0, width, height });
    } else {
        const scale = Math.min(width / art.image.width, height / art.image.height);
        const w = art.image.width * scale, h = art.image.height * scale;
        page.drawImage(art.image, { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h });
    }
}

function artSize(info, fallbackIn) {
    return info.type === 'application/pdf' ? { width: info.widthPt, height: info.heightPt } : { width: fallbackIn.widthIn * IN, height: fallbackIn.heightIn * IN };
}

/** Default spot for the address on a standard #10 envelope (a little right of centre, lower half). */
function envelopeSpot(width, height, placement) {
    const x = placement.addressXIn ?? Math.round((width / IN) * 0.42 * 100) / 100;
    const y = placement.addressYIn ?? Math.round((height / IN) * 0.46 * 100) / 100;
    return { x: x * IN, topY: y * IN };
}

export async function buildEnvelopesPdf(pieces, envelope) {
    const info = await inspectTemplate(envelope.bytes);
    const size = artSize(info, DEFAULT_ENVELOPE);
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const art = await embedArt(doc, envelope.bytes, info);
    const placement = envelope.placement || {};
    const fontPt = placement.fontPt || 11;
    const spot = envelopeSpot(size.width, size.height, placement);
    for (const piece of pieces) {
        const page = doc.addPage([size.width, size.height]);
        drawArt(page, art, 0, size.width, size.height);
        const lines = [piece.ownerName, ...piece.mailing.lines];
        let y = size.height - spot.topY;
        for (const line of lines) {
            page.drawText(await safeText(font, line.toUpperCase()), { x: spot.x, y, size: fontPt, font, color: rgb(0.05, 0.05, 0.05) });
            y -= fontPt * 1.25;
        }
        page.drawText(await safeText(font, piece.mailpieceId), { x: 14, y: 10, size: 6, font, color: rgb(0.45, 0.45, 0.45) });
    }
    return doc.save();
}

/** `letterB` is only needed for an A/B run: each piece is printed on its own version of the letter. */
export async function buildLettersPdf(pieces, letter, letterB = null, letters = {}) {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const prepare = async source => { const info = await inspectTemplate(source.bytes); return { info, size: artSize(info, LETTER_PAGE), art: await embedArt(doc, source.bytes, info), placement: source.placement || {} }; };
    const versions = { A: letter ? await prepare(letter) : null, B: letterB ? await prepare(letterB) : null };
    const own = {};
    for (const [id, source] of Object.entries(letters || {})) own[id] = await prepare(source);
    for (const piece of pieces) {
        const version = (piece.variant === 'B' && versions.B) || (piece.letterTemplateId && own[piece.letterTemplateId]) || versions.A;
        if (!version) throw new HttpError(409, `There is no letter for ${piece.pillarName || 'this signal'}.`);
        const { info, size, art, placement } = version;
        const fontPt = placement.fontPt || 11;
        for (let i = 0; i < info.pages; i++) {
            const page = doc.addPage([size.width, size.height]);
            drawArt(page, art, i, size.width, size.height);
            if (i !== 0) continue;
            if (placement.printName && placement.nameXIn != null && placement.nameYIn != null) {
                let y = size.height - placement.nameYIn * IN;
                for (const line of [piece.ownerName, `Re: ${piece.propertyAddress}`]) {
                    page.drawText(await safeText(font, line), { x: placement.nameXIn * IN, y, size: fontPt, font, color: rgb(0.1, 0.1, 0.1) });
                    y -= fontPt * 1.3;
                }
            }
            // Response code in the bottom margin: the mailpiece ID, the token the owner can quote, and a QR that records the scan.
            page.drawText(await safeText(font, `${piece.mailpieceId}   ·   ${piece.token}`), { x: 0.5 * IN, y: 0.3 * IN, size: 7, font: bold, color: rgb(0.4, 0.4, 0.4) });
            if (placement.qr !== false && piece.trackingUrl) {
                const png = await QRCode.toBuffer(piece.trackingUrl, { margin: 0, width: 240, errorCorrectionLevel: 'M' });
                const image = await doc.embedPng(png);
                const qr = 0.62 * IN;
                page.drawImage(image, { x: size.width - 0.5 * IN - qr, y: 0.3 * IN, width: qr, height: qr });
            }
        }
    }
    return doc.save();
}

const csvCell = value => {
    if (value === null || value === undefined) return '';
    let text = String(value);
    if (/^(?:[=@\t\r]|[+-](?![\d.]))/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
};

export function buildMailingListCsv(pieces) {
    const header = ['Mailpiece ID', 'Touch', 'Pillar', 'CrownKey', 'County', 'Parcel', 'Owner Name', 'Mailing Street', 'Mailing City', 'Mailing State', 'Mailing ZIP', 'Property Address', 'Response Token', 'Tracking URL', 'Letter Version'];
    const rows = pieces.map(p => [p.mailpieceId, p.touch, `${p.pillar} - ${p.pillarName}`, p.crownKey, p.countyCode, p.parcel, p.ownerName, p.mailing.street, p.mailing.city, p.mailing.state, p.mailing.zip, p.propertyAddress, p.token, p.trackingUrl, p.variant || 'A']);
    return '﻿' + [header, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
}

/** The whole package for one run: list + letters + envelopes, all in the same order. */
export async function buildPackage({ run, pieces, letter, letterB = null, letters = {}, envelope }) {
    const [lettersPdf, envelopesPdf] = await Promise.all([buildLettersPdf(pieces, letter, letterB, letters), buildEnvelopesPdf(pieces, envelope)]);
    const folder = `${run.run_code}_T${run.touch}`;
    const readme = [
        `HushHawk mailing run ${run.run_code}`,
        `Touch ${run.touch}: ${TOUCHES[run.touch]}`,
        `Pieces: ${pieces.length}`,
        '',
        'letters.pdf and envelopes.pdf are in the same order as mailing_list.csv (by pillar, then CrownKey),',
        'so page N of the envelopes belongs with letter N. Every piece has a mailpiece ID and a response token.',
        'After the pieces go out, open the run in HushHawk and choose "Mark as mailed" so the next touch can be planned.'
    ].join('\n');
    return zipSync({
        [`${folder}/mailing_list.csv`]: strToU8(buildMailingListCsv(pieces)),
        [`${folder}/letters.pdf`]: lettersPdf,
        [`${folder}/envelopes.pdf`]: envelopesPdf,
        [`${folder}/README.txt`]: strToU8(readme)
    }, { level: 1 });
}

// ---------- runs ----------
function newToken(touch) {
    let s = '';
    for (const b of crypto.randomBytes(4)) s += ID_ALPHABET[b % ID_ALPHABET.length];
    return `T${touch}-${s}`;
}

export function trackingOrigin() {
    return String(process.env.PUBLIC_APP_ORIGIN || 'https://hushhawk-kohl.vercel.app').split(',')[0].trim().replace(/\/$/, '');
}

export async function activeTemplates(touch) {
    const { rows } = await pool.query('SELECT * FROM crm.mail_templates WHERE touch = $1 AND active', [touch]);
    const signalLetters = Object.fromEntries(rows.filter(r => r.pillar_code).map(r => [r.pillar_code, r]));
    return { signalLetters, letter: rows.find(r => r.kind === 'LETTER' && r.variant === 'A' && !r.pillar_code) || null, letterB: rows.find(r => r.kind === 'LETTER' && r.variant === 'B') || null, envelope: rows.find(r => r.kind === 'ENVELOPE') || null };
}

export async function createRun({ touch, pillars = [], gapDays = 14, includePossible = false, limit = MAX_PIECES_PER_RUN, propertyIds = null, label = '', filters = {}, abTest = false, actor }) {
    touch = Number(touch);
    const templates = await activeTemplates(touch);
    if ((!templates.letter && !Object.keys(templates.signalLetters).length) || !templates.envelope) {
        throw new HttpError(409, `Upload the ${TOUCHES[touch] || 'touch'} letter and its matching envelope first.`);
    }
    if (abTest && !templates.letterB) throw new HttpError(409, 'Upload version B of this letter before starting an A/B test.');
    const audience = await buildAudience({ touch, pillars, gapDays, includePossible, filters });
    let chosen = audience.eligible;
    if (Array.isArray(propertyIds) && propertyIds.length) { const ids = new Set(propertyIds); chosen = chosen.filter(e => ids.has(e.propertyId)); }
    const cap = Math.max(1, Math.min(MAX_PIECES_PER_RUN, Number(limit) || MAX_PIECES_PER_RUN));
    chosen = chosen.slice(0, cap);
    if (abTest && chosen.length === 1) throw new HttpError(409, 'An A/B test needs at least two pieces.');
    if (!chosen.length) throw new HttpError(409, 'Nobody is eligible for this touch right now.');
    const letterFor = pillar => templates.signalLetters[pillar] || templates.letter;
    const missing = [...new Set(chosen.filter(p => !letterFor(p.pillar)).map(p => p.pillarName))];
    if (missing.length) throw new HttpError(409, `Upload the ${TOUCHES[touch]} letter for ${missing.join(', ')} (or a general letter) first.`);

    const origin = trackingOrigin();
    return withTransaction(async client => {
        const runId = crypto.randomUUID();
        const runCode = `RUN-${new Date().getUTCFullYear()}${String(new Date().getUTCMonth() + 1).padStart(2, '0')}${String(new Date().getUTCDate()).padStart(2, '0')}-${runId.slice(0, 4).toUpperCase()}`;
        await client.query(
            `INSERT INTO crm.mail_runs (run_id, run_code, touch, label, letter_template_id, envelope_template_id, piece_count, options, created_by, letter_b_template_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [runId, runCode, touch, String(label || '').slice(0, 120) || null, templates.letter?.template_id || null, templates.envelope.template_id, chosen.length,
                JSON.stringify({ pillars, gapDays, includePossible, filters: audience.filters, abTest: Boolean(abTest) }), actor || null, abTest ? templates.letterB.template_id : null]);
        for (const [index, piece] of chosen.entries()) {
            const { rows: [{ n }] } = await client.query("SELECT nextval('crm.mail_piece_seq') AS n");
            const mailpieceId = `HH-${String(n).padStart(9, '0')}`;
            const pieceId = crypto.randomUUID();
            const trackingUrl = `${origin}/api/v1/track/qr/${encodeURIComponent(piece.crownKey)}?piece=${pieceId}`;
            let token = newToken(touch);
            for (let attempt = 0; attempt < 5; attempt++) {
                const { rowCount } = await client.query('SELECT 1 FROM core.direct_mail_pieces WHERE token = $1', [token]);
                if (!rowCount) break;
                token = newToken(touch);
            }
            await client.query(
                `INSERT INTO core.direct_mail_pieces (piece_id, batch_code, crown_key, county_code, pillar_code, property_id, address, owner_name, qr_tracking_url, status,
                                                      run_id, touch, mailpiece_id, token, mailing_address, parcel, variant, letter_template_id)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PRINTED', $10, $11, $12, $13, $14, $15, $16, $17)`,
                [pieceId, runCode, piece.crownKey, piece.countyCode, piece.pillar, piece.propertyId, piece.propertyAddress || 'Address unavailable', piece.ownerName, trackingUrl,
                    runId, touch, mailpieceId, token, piece.mailing.lines.join(', '), piece.parcel,
                    // A/B splits only pieces on the general letter; sorted by signal, so every signal is split evenly
                    abTest && !templates.signalLetters[piece.pillar] ? (index % 2 ? 'B' : 'A') : null, letterFor(piece.pillar).template_id]);
        }
        await audit(client, { actor, action: 'MAIL_RUN_CREATED', entityType: 'MAIL_RUN', entityId: runId, diff: { runCode, touch, pieces: chosen.length, pillars, gapDays, abTest: Boolean(abTest) } });
        return { runId, runCode, touch, pieceCount: chosen.length };
    });
}

/** Pieces of a run as the producers need them, in packing order. */
export async function loadRunPieces(runId) {
    const { rows } = await pool.query(
        `SELECT m.piece_id, m.mailpiece_id, m.token, m.touch, m.crown_key, m.county_code, m.pillar_code, m.parcel, m.owner_name, m.mailing_address, m.address, m.qr_tracking_url, m.variant, m.letter_template_id
         FROM core.direct_mail_pieces m WHERE m.run_id = $1`, [runId]);
    const order = code => { const i = PILLAR_PRIORITY.indexOf(code); return i < 0 ? 99 : i; };
    return rows.map(r => {
        const mailing = parseMailingAddress(r.mailing_address) || { street: r.mailing_address, city: '', state: '', zip: '', lines: [r.mailing_address] };
        return { pieceId: r.piece_id, mailpieceId: r.mailpiece_id, token: r.token, touch: r.touch, crownKey: r.crown_key, countyCode: r.county_code, pillar: r.pillar_code, pillarName: pillarLabel(r.pillar_code),
            parcel: r.parcel, ownerName: r.owner_name, mailing, propertyAddress: r.address, trackingUrl: r.qr_tracking_url, variant: r.variant, letterTemplateId: r.letter_template_id };
    }).sort((a, b) => order(a.pillar) - order(b.pillar) || a.crownKey.localeCompare(b.crownKey) || a.mailpieceId.localeCompare(b.mailpieceId));
}

export async function loadRunTemplates(run, pieces = []) {
    const own = [...new Set(pieces.map(p => p.letterTemplateId).filter(id => id && id !== run.letter_template_id))];
    const { rows } = await pool.query('SELECT * FROM crm.mail_templates WHERE template_id = ANY($1::uuid[])', [[run.letter_template_id, run.envelope_template_id, run.letter_b_template_id, ...own].filter(Boolean)]);
    const letterRow = rows.find(r => r.template_id === run.letter_template_id), envelopeRow = rows.find(r => r.template_id === run.envelope_template_id);
    if ((run.letter_template_id && !letterRow) || !envelopeRow || own.some(id => !rows.find(r => r.template_id === id))) throw new HttpError(409, 'The templates for this run are missing.');
    const bRow = run.letter_b_template_id ? rows.find(r => r.template_id === run.letter_b_template_id) : null;
    if (run.letter_b_template_id && !bRow) throw new HttpError(409, 'Version B of the letter for this run is missing.');
    const [letterBytes, envelopeBytes, bBytes] = await Promise.all([letterRow ? templateStore.load(letterRow.object_key) : null, templateStore.load(envelopeRow.object_key), bRow ? templateStore.load(bRow.object_key) : null]);
    const letters = {};
    for (const id of own) { const row = rows.find(r => r.template_id === id); letters[id] = { bytes: await templateStore.load(row.object_key), placement: row.placement }; }
    return { letters, letter: letterRow ? { bytes: letterBytes, placement: letterRow.placement } : null, letterB: bRow ? { bytes: bBytes, placement: bRow.placement } : null, envelope: { bytes: envelopeBytes, placement: envelopeRow.placement } };
}

export async function markMailed(runId, actor) {
    return withTransaction(async client => {
        const { rows: [run] } = await client.query('SELECT run_id, status FROM crm.mail_runs WHERE run_id = $1 FOR UPDATE', [runId]);
        if (!run) throw new HttpError(404, 'Run not found.');
        const { rowCount } = await client.query("UPDATE core.direct_mail_pieces SET status = 'MAILED', mailed_at = now() WHERE run_id = $1 AND status = 'PRINTED'", [runId]);
        await client.query("UPDATE crm.mail_runs SET status = 'MAILED', mailed_at = coalesce(mailed_at, now()) WHERE run_id = $1", [runId]);
        await audit(client, { actor, action: 'MAIL_RUN_MARKED_MAILED', entityType: 'MAIL_RUN', entityId: runId, diff: { pieces: rowCount } });
        return { marked: rowCount };
    });
}

export async function setPieceStatus({ mailpieceId, status, actor }) {
    if (!['RETURNED', 'OPTED_OUT'].includes(status)) throw new HttpError(400, 'status must be RETURNED or OPTED_OUT.');
    const { rows: [piece] } = await pool.query("UPDATE core.direct_mail_pieces SET status = $2 WHERE mailpiece_id = $1 RETURNING piece_id, property_id", [String(mailpieceId || '').trim().toUpperCase(), status]);
    if (!piece) throw new HttpError(404, 'No mail piece has that ID.');
    await audit(pool, { actor, action: `MAIL_PIECE_${status}`, entityType: 'MAIL_PIECE', entityId: piece.piece_id, diff: { mailpieceId, status } });
    return { ok: true };
}

export async function listRuns() {
    const { rows } = await pool.query(
        `SELECT r.run_id, r.run_code, r.touch, r.label, r.piece_count, r.status, r.created_by, r.created_at, r.mailed_at, (r.letter_b_template_id IS NOT NULL) AS ab_test,
                (SELECT count(*)::int FROM core.direct_mail_pieces m WHERE m.run_id = r.run_id AND m.status IN ('RETURNED', 'OPTED_OUT')) AS problems,
                (SELECT count(*)::int FROM core.direct_mail_scans s JOIN core.direct_mail_pieces m USING (piece_id) WHERE m.run_id = r.run_id) AS scans,
                (SELECT count(*)::int FROM core.direct_mail_scans s JOIN core.direct_mail_pieces m USING (piece_id) WHERE m.run_id = r.run_id AND s.cta_converted) AS responses
         FROM crm.mail_runs r ORDER BY r.created_at DESC LIMIT 100`);
    return rows;
}

export async function trackingSummary() {
    const { rows } = await pool.query(
        `SELECT m.touch, count(*)::int AS pieces,
                count(*) FILTER (WHERE m.status = 'MAILED')::int AS mailed,
                count(*) FILTER (WHERE m.status IN ('RETURNED', 'OPTED_OUT'))::int AS problems,
                (SELECT count(*)::int FROM core.direct_mail_scans s JOIN core.direct_mail_pieces x USING (piece_id) WHERE x.touch = m.touch) AS scans,
                (SELECT count(*)::int FROM core.direct_mail_scans s JOIN core.direct_mail_pieces x USING (piece_id) WHERE x.touch = m.touch AND s.cta_converted) AS responses
         FROM core.direct_mail_pieces m WHERE m.touch IS NOT NULL GROUP BY m.touch ORDER BY m.touch`);
    const { rows: pillars } = await pool.query(
        `SELECT pillar_code, touch, count(*)::int AS pieces FROM core.direct_mail_pieces WHERE touch IS NOT NULL GROUP BY pillar_code, touch ORDER BY pillar_code, touch`);
    const touches = [1, 2, 3].map(t => ({ touch: t, name: TOUCHES[t], ...(rows.find(r => r.touch === t) || { pieces: 0, mailed: 0, problems: 0, scans: 0, responses: 0 }) }));
    // Which channel people answered on. Calls, texts and emails count when they come in about a property after its letter was mailed.
    const { rows: [web] } = await pool.query('SELECT count(*)::int AS n FROM core.direct_mail_callback_requests');
    const { rows: inbound } = await pool.query(
        `SELECT i.method, count(DISTINCT i.interaction_id)::int AS n FROM core.interactions i
          WHERE i.direction = 'INBOUND' AND i.method IN ('CALL', 'PHONE', 'VOICEMAIL', 'TEXT', 'SMS', 'EMAIL')
            AND EXISTS (SELECT 1 FROM core.direct_mail_pieces m WHERE m.property_id = i.property_id AND m.mailed_at <= i.occurred_at) GROUP BY i.method`);
    const sum = (...codes) => inbound.filter(r => codes.includes(r.method)).reduce((n, r) => n + r.n, 0);
    const channels = { scans: touches.reduce((n, t) => n + t.scans, 0), webForms: web.n, calls: sum('CALL', 'PHONE', 'VOICEMAIL'), texts: sum('TEXT', 'SMS'), emails: sum('EMAIL') };
    const { rows: variants } = await pool.query(
        `SELECT m.touch, m.variant, count(*)::int AS pieces, count(*) FILTER (WHERE m.mailed_at IS NOT NULL)::int AS mailed,
                count(*) FILTER (WHERE EXISTS (SELECT 1 FROM core.direct_mail_scans s WHERE s.piece_id = m.piece_id))::int AS scanned,
                count(*) FILTER (WHERE EXISTS (SELECT 1 FROM core.direct_mail_scans s WHERE s.piece_id = m.piece_id AND s.cta_converted))::int AS responded
           FROM core.direct_mail_pieces m WHERE m.variant IS NOT NULL GROUP BY m.touch, m.variant ORDER BY m.touch, m.variant`);
    return { channels, variants, touches, totalPieces: touches.reduce((n, t) => n + t.pieces, 0), pillars: pillars.map(p => ({ ...p, pillarName: pillarLabel(p.pillar_code) })) };
}

/** One sample page so the placement can be checked before a real run. Uses the first eligible owner, or clearly marked placeholder text. */
export async function buildPreview({ touch, kind, variant = 'A', pillar = null }) {
    const templates = await activeTemplates(Number(touch));
    const code = signalCode(pillar);
    const row = kind === 'ENVELOPE' ? templates.envelope : code ? templates.signalLetters[code] : variant === 'B' ? templates.letterB : templates.letter;
    if (!row) throw new HttpError(404, 'Upload that template first.');
    const bytes = await templateStore.load(row.object_key);
    const audience = await buildAudience({ touch, pillars: code ? [code] : [] }).catch(() => null);
    const first = audience?.eligible?.[0];
    const sample = first
        ? { ...first, mailpieceId: 'PREVIEW', token: `T${touch}-PREV`, touch: Number(touch), trackingUrl: `${trackingOrigin()}/api/v1/track/qr/${encodeURIComponent(first.crownKey)}` }
        : { ownerName: 'OWNER NAME', mailing: { street: 'MAILING STREET', city: 'CITY', state: 'ST', zip: '00000', lines: ['MAILING STREET', 'CITY, ST 00000'] }, propertyAddress: 'PROPERTY ADDRESS', crownKey: 'COUNTY-PARCEL-PILLAR-001', countyCode: 'CTY', parcel: 'PARCEL', pillar: 'ABS', pillarName: 'Absentee Owner', mailpieceId: 'PREVIEW', token: `T${touch}-PREV`, touch: Number(touch), trackingUrl: `${trackingOrigin()}/api/v1/track/qr/PREVIEW` };
    return kind === 'ENVELOPE'
        ? buildEnvelopesPdf([sample], { bytes, placement: row.placement })
        : buildLettersPdf([sample], { bytes, placement: row.placement });
}


// ---------- mailing identity and the premium designs ----------
export async function getIdentity() {
    const { rows: [row] } = await pool.query('SELECT company_name, return_address, phone, website, sender_name FROM crm.mail_settings WHERE id = 1');
    return normalizeIdentity(row ? { companyName: row.company_name, returnAddress: row.return_address, phone: row.phone, website: row.website, signOff: row.sender_name } : {});
}

export async function saveIdentity(body = {}, actor) {
    const id = normalizeIdentity(body);
    await pool.query(
        `INSERT INTO crm.mail_settings (id, company_name, return_address, phone, website, sender_name, updated_by, updated_at) VALUES (1, $1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (id) DO UPDATE SET company_name = $1, return_address = $2, phone = $3, website = $4, sender_name = $5, updated_by = $6, updated_at = now()`,
        [id.companyName, id.returnAddress.join('\n'), id.phone, id.website, id.signOff, actor || null]);
    await audit(pool, { actor, action: 'MAIL_IDENTITY_SAVED', entityType: 'MAIL_SETTINGS', entityId: crypto.randomUUID(), diff: { companyName: id.companyName, hasAddress: id.returnAddress.length > 0, hasPhone: Boolean(id.phone), hasWebsite: Boolean(id.website) } });
    return id;
}

export async function designPreview({ touch, kind }) {
    touch = Number(touch);
    if (!DESIGN_TOUCHES[touch]) throw new HttpError(400, 'touch must be 1, 2 or 3.');
    const identity = await getIdentity();
    return kind === 'ENVELOPE' ? buildEnvelopeDesign({ touch, identity }) : buildLetterDesign({ touch, identity });
}

/** Creates the premium letter and envelope for each touch from the saved identity and makes them the active templates. */
export async function applyDesigns({ touches = [1, 2, 3], actor }) {
    const wanted = [...new Set((touches || []).map(Number))].filter(n => DESIGN_TOUCHES[n]);
    if (!wanted.length) throw new HttpError(400, 'Choose at least one touch.');
    const identity = await getIdentity();
    const done = [];
    for (const touch of wanted) {
        for (const kind of ['LETTER', 'ENVELOPE']) {
            const bytes = Buffer.from(kind === 'LETTER' ? await buildLetterDesign({ touch, identity }) : await buildEnvelopeDesign({ touch, identity }));
            const objectKey = `mail-templates/premium/touch-${touch}-${kind.toLowerCase()}-${Date.now()}.pdf`;
            await templateStore.save(objectKey, bytes);
            const row = await registerTemplate({ touch, kind, objectKey, filename: `HushHawk premium ${kind.toLowerCase()} (T0${touch}).pdf`, size: bytes.length, actor });
            await savePlacement(row.template_id, DESIGN_PLACEMENT[kind], actor);
            done.push({ touch, kind, templateId: row.template_id });
        }
    }
    return { applied: done };
}

/** Where the mail went: pieces, scans and callbacks by county and by property ZIP code. */
export async function coverage() {
    const query = (key, extra = '') => pool.query(
        `SELECT ${key} AS code${extra}, count(*)::int AS pieces, count(*) FILTER (WHERE m.mailed_at IS NOT NULL)::int AS mailed,
                count(*) FILTER (WHERE EXISTS (SELECT 1 FROM core.direct_mail_scans s WHERE s.piece_id = m.piece_id))::int AS scanned,
                count(*) FILTER (WHERE EXISTS (SELECT 1 FROM core.direct_mail_scans s WHERE s.piece_id = m.piece_id AND s.cta_converted))::int AS responded
           FROM core.direct_mail_pieces m LEFT JOIN core.properties p USING (property_id) LEFT JOIN ref.counties c ON c.county_code = m.county_code
          WHERE m.touch IS NOT NULL AND ${key} IS NOT NULL GROUP BY 1${extra ? ', 2' : ''} ORDER BY pieces DESC LIMIT 60`);
    const [counties, zips, cities] = await Promise.all([query('m.county_code', ', c.county_name AS name'), query('left(p.postal_code, 5)'), query("initcap(nullif(trim(p.city), ''))")]);
    return { counties: counties.rows, zips: zips.rows, cities: cities.rows };
}

// ---------- saved target lists ----------
export async function listSavedLists() {
    const { rows } = await pool.query('SELECT list_id AS id, name, touch, filters, created_by AS "createdBy", updated_at AS "updatedAt" FROM crm.mail_saved_lists ORDER BY lower(name)');
    return rows;
}

/** Saving under a name that already exists updates that list. */
export async function saveList({ name, touch = 1, filters = {}, actor }) {
    const title = String(name || '').trim().slice(0, 80);
    if (!title) throw new HttpError(400, 'Give the list a name.');
    if (![1, 2, 3].includes(Number(touch))) throw new HttpError(400, 'touch must be 1, 2 or 3.');
    const { rows: [row] } = await pool.query(
        `INSERT INTO crm.mail_saved_lists (name, touch, filters, created_by) VALUES ($1, $2, $3, $4)
         ON CONFLICT (lower(name)) DO UPDATE SET name = $1, touch = $2, filters = $3, updated_at = now()
         RETURNING list_id AS id, name, touch, filters, created_by AS "createdBy", updated_at AS "updatedAt"`, [title, Number(touch), JSON.stringify(cleanFilters(filters)), actor || null]);
    await audit(pool, { actor, action: 'MAIL_LIST_SAVED', entityType: 'MAIL_LIST', entityId: row.id, diff: { name: title, touch: row.touch } });
    return row;
}

export async function deleteList(id, actor) {
    const { rows: [row] } = await pool.query('DELETE FROM crm.mail_saved_lists WHERE list_id = $1 RETURNING name', [id]);
    if (!row) throw new HttpError(404, 'That list no longer exists.');
    await audit(pool, { actor, action: 'MAIL_LIST_DELETED', entityType: 'MAIL_LIST', entityId: id, diff: { name: row.name } });
    return { ok: true };
}

// ---------- follow-up switches ----------
const cleanFollowup = v => ({ assign: Boolean(v?.assign), assignTo: String(v?.assignTo || '').trim().slice(0, 120), tasks: Boolean(v?.tasks), leads: Boolean(v?.leads) });

export async function getFollowup() {
    const { rows: [row] } = await pool.query('SELECT followup FROM crm.mail_settings WHERE id = 1');
    return cleanFollowup(row?.followup);
}

export async function saveFollowup(changes = {}, actor) {
    const value = cleanFollowup({ ...(await getFollowup()), ...changes });
    await pool.query(`INSERT INTO crm.mail_settings (id, followup, updated_by, updated_at) VALUES (1, $1, $2, now())
        ON CONFLICT (id) DO UPDATE SET followup = $1, updated_by = $2, updated_at = now()`, [JSON.stringify(value), actor || null]);
    await audit(pool, { actor, action: 'MAIL_FOLLOWUP_SAVED', entityType: 'MAIL_SETTINGS', entityId: crypto.randomUUID(), diff: value });
    return value;
}

/** Somebody filled in the callback form from a letter: do what the follow-up switches say. Returns what was made. */
export async function followUpCallback({ scanId, name, phone }) {
    const sw = await getFollowup();
    if (!sw.leads && !sw.tasks) return { leadId: null, taskId: null, assignee: null };
    const actor = 'Direct Mail';
    return withTransaction(async client => {
        const { rows: [piece] } = await client.query(
            `SELECT m.property_id, m.address, m.mailpiece_id, m.crown_key FROM core.direct_mail_scans s LEFT JOIN core.direct_mail_pieces m USING (piece_id) WHERE s.scan_id = $1`, [scanId]);
        let assignee = null;
        if (sw.assign) {
            // The chosen teammate, or whoever has the fewest open leads right now.
            const { rows: [u] } = await client.query(
                `SELECT u.full_name FROM core.users u WHERE upper(u.status) = 'ACTIVE' AND ($1 = '' OR u.full_name = $1)
                 ORDER BY (SELECT count(*) FROM core.leads l WHERE l.assigned_user_id = u.full_name AND upper(l.status) NOT IN ('CLOSED', 'LOST', 'DEAD')), u.full_name LIMIT 1`, [sw.assignTo]);
            assignee = u?.full_name || null;
        }
        let leadId = null, taskId = null;
        if (piece?.property_id) {
            const { rows: [open] } = await client.query(
                "SELECT lead_id FROM core.leads WHERE property_id = $1 AND status <> 'QUEUED_FOR_SKIP_TRACE' ORDER BY created_at DESC LIMIT 1", [piece.property_id]);
            leadId = open?.lead_id || null;
        }
        if (sw.leads && !leadId) {
            const lead = await CrmService.createLead({
                sourceCode: 'MAIL', sourceDetail: 'Letter callback form', contactMethod: 'WEBFORM', attributionConfidence: 'VERIFIED', attributionEvidence: piece?.mailpiece_id || piece?.crown_key || `Scan ${scanId}`,
                propertyId: piece?.property_id || null, person: { name, phone }, assignedUserId: assignee, notes: 'Asked for a callback from a mailed letter.', metadata: { name, phone, address: piece?.address || null }, actor, db: client
            });
            leadId = lead.lead_id;
        }
        if (sw.tasks) {
            const { rows: [task] } = await client.query(
                `INSERT INTO core.tasks (title, status, category, priority, is_completed, due_date, owner_id, linked_entity_type, linked_entity_id)
                 VALUES ($1, 'PENDING', 'Follow-Up', 'High', false, now() + interval '1 day', $2, $3, $4) RETURNING task_id`,
                [`Call back ${name} (${phone}) about the letter${piece?.address ? ` for ${piece.address}` : ''}`.slice(0, 300), assignee, leadId ? 'LEAD' : null, leadId]);
            taskId = task.task_id;
        }
        return { leadId, taskId, assignee };
    });
}
