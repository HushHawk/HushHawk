/**
 * Keeps an open page up to date. The server returns a short stamp of the live data; when it changes (a new message or lead
 * from Podio, a lead moved by a teammate), the page's own quiet reload runs. Nothing is requested while the tab is hidden.
 */
const EVERY = 10000;

export function onLive(reload, onStatus = () => {}) {
    let stamp = '', busy = false, stopped = false;
    const check = async () => {
        if (busy || stopped || document.hidden) return;
        busy = true;
        try {
            const r = await fetch('/api/v1/live');
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const j = await r.json();
            const changed = stamp && j.stamp !== stamp;
            if (changed) await reload();
            stamp = j.stamp;
            if (!stopped) onStatus({ ok: true, at: Date.now(), podio: j.podio || {}, changed: Boolean(changed) });
        } catch (e) {
            if (!stopped) onStatus({ ok: false, at: Date.now() });
        } finally { busy = false; }
    };
    const timer = setInterval(check, EVERY);
    document.addEventListener('visibilitychange', check);
    check();
    return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', check); };
}
