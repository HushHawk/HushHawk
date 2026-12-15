// The property types HushHawk uses everywhere, each with its own subtypes.
// The same file is copied to the frontend (src/extensions/.../views/propertyTypes.js); a test keeps the two identical.
export const PROPERTY_TYPES = [
    { key: 'single-family', label: 'Single-Family', subtypes: ['Detached house', 'Patio / zero-lot-line home', 'Modular home', 'House with ADU / in-law suite', 'Tiny home'] },
    { key: 'multifamily', label: 'Multifamily', subtypes: ['Duplex', 'Triplex', 'Fourplex', 'Apartment building (5–20 units)', 'Apartment complex (21+ units)'] },
    { key: 'condo-townhome', label: 'Condo / Townhome', subtypes: ['Condominium', 'Townhouse', 'Villa', 'Co-op', 'Rowhouse'] },
    { key: 'mobile-manufactured', label: 'Mobile / Manufactured', subtypes: ['Mobile home on owned land', 'Mobile home in a park (leased lot)', 'Single-wide manufactured', 'Double-wide manufactured', 'Mobile home / RV park'] },
    { key: 'commercial', label: 'Commercial', subtypes: ['Office', 'Retail', 'Restaurant', 'Hotel / motel', 'Self-storage', 'Medical office', 'Gas station / auto'] },
    { key: 'industrial', label: 'Industrial', subtypes: ['Warehouse', 'Flex space', 'Manufacturing', 'Distribution center', 'Cold storage'] },
    { key: 'mixed-use', label: 'Mixed-Use', subtypes: ['Retail with apartments above', 'Office with apartments', 'Live-work unit', 'Mixed-use building'] },
    { key: 'land', label: 'Land', subtypes: ['Residential lot', 'Commercial lot', 'Infill lot', 'Acreage', 'Agricultural / farm'] }
];

const byLabel = new Map(PROPERTY_TYPES.map(t => [t.label, t]));
export const typeByLabel = label => byLabel.get(label) || null;

/** Florida DOR land-use code (000–099) → [type, subtype]; anything unknown stays unset. */
function fromLandUse(code) {
    const n = Number(code);
    if (!Number.isFinite(n) || String(code).trim() === '') return null;
    const exact = { 0: ['Land', 'Residential lot'], 1: ['Single-Family', 'Detached house'], 2: ['Mobile / Manufactured', 'Mobile home on owned land'], 3: ['Multifamily', 'Apartment complex (21+ units)'],
        4: ['Condo / Townhome', 'Condominium'], 5: ['Condo / Townhome', 'Co-op'], 8: ['Multifamily', null], 10: ['Land', 'Commercial lot'], 11: ['Commercial', 'Retail'], 12: ['Mixed-Use', 'Mixed-use building'],
        17: ['Commercial', 'Office'], 18: ['Commercial', 'Office'], 19: ['Commercial', 'Medical office'], 21: ['Commercial', 'Restaurant'], 22: ['Commercial', 'Restaurant'], 26: ['Commercial', 'Gas station / auto'],
        28: ['Mobile / Manufactured', 'Mobile home / RV park'], 39: ['Commercial', 'Hotel / motel'], 40: ['Land', 'Commercial lot'], 48: ['Industrial', 'Warehouse'], 49: ['Industrial', 'Flex space'] };
    if (exact[n]) return exact[n];
    if (n >= 10 && n <= 39) return ['Commercial', null];
    if (n >= 41 && n <= 49) return ['Industrial', n === 41 || n === 42 ? 'Manufacturing' : null];
    if (n >= 50 && n <= 69) return ['Land', 'Agricultural / farm'];
    return null;
}

/** Older free-text values ("SFH", "Multi-Family (Duplex)", "Vacant Land"…) → [type, subtype]. */
function fromText(text) {
    const s = String(text || '').toLowerCase();
    if (!s) return null;
    for (const t of PROPERTY_TYPES) if (s === t.label.toLowerCase()) return [t.label, null];
    if (/duplex/.test(s)) return ['Multifamily', 'Duplex'];
    if (/triplex/.test(s)) return ['Multifamily', 'Triplex'];
    if (/four ?plex|quadplex/.test(s)) return ['Multifamily', 'Fourplex'];
    if (/multi|apartment/.test(s)) return ['Multifamily', null];
    if (/town ?h/.test(s)) return ['Condo / Townhome', 'Townhouse'];
    if (/condo/.test(s)) return ['Condo / Townhome', 'Condominium'];
    if (/co-?op/.test(s)) return ['Condo / Townhome', 'Co-op'];
    if (/mobile|manufactured/.test(s)) return ['Mobile / Manufactured', null];
    if (/mixed/.test(s)) return ['Mixed-Use', null];
    if (/industrial|warehouse/.test(s)) return ['Industrial', null];
    if (/commercial|retail|office/.test(s)) return ['Commercial', null];
    if (/land|lot|acre/.test(s)) return ['Land', null];
    if (/^sf|single/.test(s)) return ['Single-Family', 'Detached house'];
    return null;
}

/** A property's type and subtype: what the team chose, else read from the stored type or the county land-use code. */
export function propertyTypeOf(p) {
    const m = (p && p.metadata) || {};
    if (byLabel.has(m.property_class)) return { type: m.property_class, subtype: m.property_subtype || '', chosen: true };
    const guess = fromText(p && p.property_type) || fromLandUse(m.land_use_code);
    return guess ? { type: guess[0], subtype: guess[1] || '', chosen: false } : { type: '', subtype: '', chosen: false };
}

/** The types named in free text such as a buyer's buy box ("SFR, duplex, land") — each comma or slash part is read on its own. */
export function typesInText(text) {
    const out = new Set();
    String(text || '').split(/[,;/&]|\band\b/i).forEach(part => { const g = fromText(part.trim()) || (/\bsfr?\b/i.test(part) ? ['Single-Family'] : null); if (g) out.add(g[0]); });
    return [...out];
}
