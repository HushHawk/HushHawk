/** Which outside accounts are connected on the server (see backend integrationHub.js). */
const KEYS = ['esign', 'ocr', 'zoom', 'ai', 'google', 'microsoft'];

export async function loadCaps() {
  try {
    const r = await fetch('/api/v1/integration-capabilities');
    if (r.ok) return await r.json();
  } catch (e) { /* falls through to offline */ }
  return Object.fromEntries(KEYS.map(k => [k, { configured: false, offline: true, missing: [] }]));
}

/** Tooltip for a button that needs an outside account. */
export function capTitle(cap, readyText, accountText) {
  if (!cap) return 'Checking the connection…';
  if (cap.offline) return 'Available after the latest server update is deployed';
  if (cap.configured) return readyText;
  return accountText + ' Set ' + (cap.missing || []).join(', ') + ' on the server.';
}
