export const navigation = [
  { name: 'Dashboard', icon: 'house', path: '/home' },
  { name: 'Properties', icon: 'house', path: '/properties' },
  { name: 'Media Vault', icon: 'file', path: '/vault' },
  { name: 'Seller Leads', icon: 'users', path: '/seller-leads' },
  { name: 'Acquisitions', icon: 'handshake', path: '/acquisitions' },
  { name: 'Dispositions', icon: 'badgeDollar', path: '/dispositions' },
  { name: 'Cash Buyers', icon: 'users', path: '/cash-buyers' },
  { name: 'Marketing', icon: 'megaphone', path: '/marketing' },
  { name: 'County Data', icon: 'database', path: '/county-data' },
  { name: 'Skip Tracing', icon: 'search', path: '/skip-tracing' },
  { name: 'Contracts', icon: 'file', path: '/contracts' },
  { name: 'Follow Ups', icon: 'tasks', path: '/follow-ups' },
  { name: 'Analytics', icon: 'chart', path: '/analytics' },
  { name: 'Team', icon: 'users', path: '/team' },
  { name: 'Settings', icon: 'settings', path: '/settings' },
  { name: 'Communications', icon: 'mail', path: '/communications' },
  { name: 'Tasks', icon: 'tasks', path: '/tasks' },
  { name: 'Calendar', icon: 'calendar', path: '/calendar' },
  { name: 'Contacts', icon: 'user', path: '/contacts' },
  { name: 'Automations', icon: 'zap', path: '/automations' },
  { name: 'Facebook Leads', icon: 'megaphone', path: '/facebook-leads' },
  { name: 'Direct Mail', icon: 'mail', path: '/direct-mail' },
  { name: 'Deal Analyzer', icon: 'calculator', path: '/deal-analyzer' },
  { name: 'HawkAI', icon: 'zap', path: '/hawkai' },
  { name: 'Digital Intelligence & Growth', icon: 'megaphone', path: '/digital-intelligence' },
  { name: 'Video Meetings', icon: 'calendar', path: '/video-meetings' },
  { name: 'Document Center', icon: 'file', path: '/document-center' },
  { name: 'Title & Escrow', icon: 'landmark', path: '/title-escrow' }
];

// New sections a role can open when it already has the older section they grew out of.
export const DERIVED_ACCESS = {
  '/hawkai': ['/home'],
  '/digital-intelligence': ['/facebook-leads', '/marketing'],
  '/video-meetings': ['/calendar', '/communications'],
  '/document-center': ['/vault', '/properties', '/contracts'],
  '/title-escrow': ['/contracts']
};
