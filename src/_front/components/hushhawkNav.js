// The HushHawk sidebar, grouped exactly as the client's UI layout (Dec 2026). One list used by every page shell.
export const NAV_GROUPS = [
  // Alex, Dec 31 2026: Dashboard first on its own, then Communications, then Data & Property, with his tab names.
  // Everything below those shows "Coming soon".
  { label: '', items: [
    { name: 'Dashboard', path: '/home' }
  ] },
  { label: 'Communications', items: [
    { name: 'Emails & Text', path: '/communications' },
    { name: 'Contact', path: '/contacts' },
    { name: 'Video and Meeting', path: '/video-meetings' },
    { name: 'Calendar and Scheduling', path: '/calendar' }
  ] },
  { label: 'Data & Property', items: [
    { name: 'County Data', path: '/county-data' },
    // Alex, Dec 30 2026: the new Foreclosure tab sits under County Data.
    { name: 'Foreclosure', path: '/county-data?view=foreclosure', sub: true },
    { name: 'Properties', path: '/properties' },
    { name: 'SkipHawk', path: '/skip-tracing' },
    { name: 'Deal Analyzer', path: '/deal-analyzer' }
  ] },
  { label: 'Command Center', items: [
    { name: 'HawkAI', path: '/hawkai' }
  ] },
  { label: 'Acquisitions', items: [
    { name: 'Seller Leads', path: '/seller-leads' },
    { name: 'Acquisitions', path: '/acquisitions' },
    { name: 'Follow-Ups', path: '/follow-ups' }
  ] },
  { label: 'Dispositions', items: [
    { name: 'Dispositions', path: '/dispositions' },
    { name: 'Cash Buyers', path: '/cash-buyers' }
  ] },
  { label: 'Marketing & Growth', items: [
    { name: 'Marketing & Automation', path: '/marketing' },
    { name: 'Digital Intelligence & Growth', path: '/digital-intelligence', small: true },
    { name: 'Direct Mail', path: '/direct-mail' }
  ] },
  { label: 'Operations', items: [
    { name: 'Document Center', path: '/document-center' },
    { name: 'Contracts', path: '/contracts' },
    { name: 'Title & Escrow', path: '/title-escrow' },
    { name: 'Tasks', path: '/tasks' },
    { name: 'Automations', path: '/automations' },
    { name: 'Team & Operations', path: '/team' }
  ] },
  { label: 'Admin & Insights', items: [
    { name: 'Analytics', path: '/analytics' },
    { name: 'Settings', path: '/settings' }
  ] },
  // A separate product, kept apart from the control board (Alex, Dec 30 2026).
  { label: 'Products', product: true, items: [
    { name: 'Legal Partners', path: '/team?view=legal-partners' }
  ] }
];

// Older addresses that now live inside a new section, so the right sidebar entry lights up.
export const PATH_ALIASES = { '/': '/home', '/vault': '/document-center', '/facebook-leads': '/digital-intelligence' };

export function normalizePath(path) {
  const clean = String(path || '/').split('?')[0].toLowerCase().replace(/\/+$/, '') || '/';
  return PATH_ALIASES[clean] || clean;
}

export function findNavItem(path) {
  const p = normalizePath(path);
  const q = String(path || '').includes('?') ? String(path).slice(String(path).indexOf('?')) : (typeof window !== 'undefined' ? window.location.search : '');
  for (const group of NAV_GROUPS) {
    const sub = group.items.find(i => i.path.includes('?') && p === normalizePath(i.path) && q.includes(i.path.split('?')[1]));
    if (sub) return { group, item: sub };
  }
  for (const group of NAV_GROUPS) {
    const item = group.items.find(i => !i.path.includes('?') && (p === i.path || p.startsWith(i.path + '/')));
    if (item) return { group, item };
  }
  return null;
}

// TEMPORARY (Dec 22 2026): the team is testing HushHawk one area at a time, so only these pages are open.
// Every other page is grayed out in the sidebar and sends people to Communications.
// To open everything again, set OPEN_PATHS = null.
// Dec 30 2026 (Alex): only Communications, Properties and County Data are open, plus the Legal Partners product.
// Every other tab shows "Coming soon", is grayed out and cannot be clicked. To open everything again, set OPEN_PATHS = null.
// Later Dec 30 (Alex): everything under the Data & Property and Communications groups is back on, and Foreclosure is open under County Data.
// Dec 31 (Alex): Dashboard is back on.
export const OPEN_PATHS = ['/home', '/communications', '/properties', '/county-data', '/skip-tracing', '/deal-analyzer', '/contacts', '/video-meetings', '/calendar', '/team?view=legal-partners'];
// Items under an open page that are still coming (same page, different view).
const SOON_ITEMS = [];
export const TESTING_HOME = '/communications';
const ALWAYS_OPEN = ['/login', '/forgot-password', '/signup', '/404'];

// path may carry its query (?view=...): a view listed with its query is open only with that query.
export function isPathOpen(path) {
  if (!OPEN_PATHS) return true;
  const raw = String(path || '/'), p = normalizePath(raw);
  const query = raw.includes('?') ? raw.slice(raw.indexOf('?')) : (typeof window !== 'undefined' && raw === window.location.pathname ? window.location.search : '');
  const under = list => list.some(o => {
    if (o.includes('?')) return p === normalizePath(o) && query.includes(o.split('?')[1]);
    return p === o || p.startsWith(o + '/');
  });
  return under(ALWAYS_OPEN) || under(OPEN_PATHS);
}

/** A sidebar entry that can be clicked (an open page that is not one of its "coming soon" views). */
export function isItemOpen(itemPath) {
  return !SOON_ITEMS.includes(itemPath) && isPathOpen(itemPath);
}
