// The HushHawk sidebar, grouped exactly as the client's UI layout (Dec 2026). One list used by every page shell.
export const NAV_GROUPS = [
  { label: 'Command Center', items: [
    { name: 'Dashboard', path: '/home' },
    { name: 'HawkAI', path: '/hawkai' }
  ] },
  { label: 'Data & Property', items: [
    { name: 'Properties', path: '/properties' },
    { name: 'County Data', path: '/county-data' },
    { name: 'Foreclosure', path: '/county-data?view=foreclosure' },
    { name: 'Skip Hawk', path: '/skip-tracing' },
    { name: 'Deal Analyzer', path: '/deal-analyzer' }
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
  { label: 'Communications', items: [
    { name: 'Contacts', path: '/contacts' },
    { name: 'Communications', path: '/communications' },
    { name: 'Video Meetings', path: '/video-meetings' },
    { name: 'Calendar & Scheduling', path: '/calendar' }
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
export const OPEN_PATHS = null; // testing mode off: every tab is open again (put the list back to pause tabs)
export const TESTING_HOME = '/communications';
const ALWAYS_OPEN = ['/login', '/forgot-password', '/signup', '/404'];

export function isPathOpen(path) {
  if (!OPEN_PATHS) return true;
  const p = normalizePath(path);
  const under = list => list.some(o => p === o || p.startsWith(o + '/'));
  return under(ALWAYS_OPEN) || under(OPEN_PATHS);
}
