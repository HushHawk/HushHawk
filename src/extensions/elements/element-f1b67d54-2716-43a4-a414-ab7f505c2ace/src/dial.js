/**
 * Places a phone call the HushHawk way: the server checks the do-not-contact list and logs the call
 * (matched to the contact by phone), then the device dialer opens. A blocked number is not dialed.
 * If the server cannot be reached the dialer still opens, as a plain phone link would.
 */
export async function dial(phone, extra = {}) {
    const tel = String(phone || '').replace(/[^\d+]/g, '');
    if (!tel) return;
    try {
        const r = await fetch('/api/v1/calls/dispatch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipientPhone: tel, ...extra }) });
        const j = await r.json().catch(() => ({}));
        if (r.status === 403) { window.alert('Call not placed: ' + (j.details || 'this number is on the do-not-contact list.')); return; }
        if (j.carrier && j.carrier.liveCarrier && j.carrier.success) { window.alert('Calling ' + tel + ' through the company phone line.'); return; }
    } catch (e) { /* server unreachable: fall through to the dialer */ }
    window.location.href = 'tel:' + tel;
}
