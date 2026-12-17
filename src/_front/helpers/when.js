// One way to show a date and time on every page: the full date and the clock time in the business's own time zone
// (Jacksonville, Eastern Time), so the same email or call shows the same time wherever it appears and whoever looks at it.
export const BUSINESS_TZ = 'America/New_York';

// Timestamps from the server without a zone ("2026-12-07 21:14:00") are UTC.
function toDate(value) {
    if (value === null || value === undefined || value === '') return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value === 'number') return new Date(value);
    let s = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) s = s.replace(' ', 'T') + 'Z';
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
}

/** "Dec 7, 2026, 9:14 PM ET" (or "—"). */
export function when(value, { zone = true } = {}) {
    const d = toDate(value);
    if (!d) return '—';
    const text = d.toLocaleString('en-US', { timeZone: BUSINESS_TZ, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    return zone ? text + ' ET' : text;
}

/** "Dec 7, 2026" (or "—"). A bare date ("2026-12-07") is that calendar day, never shifted. */
export function day(value) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const [y, m, dd] = value.split('-').map(Number);
        return new Date(y, m - 1, dd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
    const d = toDate(value);
    return d ? d.toLocaleDateString('en-US', { timeZone: BUSINESS_TZ, month: 'short', day: 'numeric', year: 'numeric' }) : '—';
}

/** "2 h ago" style text, for a hover title next to the full date and time. */
export function ago(value) {
    const d = toDate(value);
    if (!d) return '';
    const s = Math.round((Date.now() - d.getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    return Math.floor(s / 86400) + ' d ago';
}
