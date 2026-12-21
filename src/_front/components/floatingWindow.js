// Turns a fixed-position panel into a floating window: drag it by its title bar, it stays inside the screen,
// remembers where it was put (per window), and the one last touched comes to the front.
// Double-clicking the title bar puts the window back in its default corner.
let topZ = 2000010;

const clamp = (v, min, max) => Math.min(Math.max(v, min), Math.max(min, max));

export function floatWindow(el, handle, storageKey) {
    if (!el || !handle || el.__floating) return () => {};
    el.__floating = true;

    const place = (left, top) => {
        // Layout size, not the on-screen box, so an opening animation (scale/slide) does not skew the limits.
        const w = el.offsetWidth, h = el.offsetHeight;
        const x = clamp(left, 8, window.innerWidth - Math.min(w, window.innerWidth) - 8);
        const y = clamp(top, 8, window.innerHeight - Math.min(h, window.innerHeight) - 8);
        el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto';
        el.classList.add('hh-moved');
        return { x, y };
    };
    const reset = () => {
        ['left', 'top', 'right', 'bottom'].forEach(k => { el.style[k] = ''; });
        el.classList.remove('hh-moved');
        try { localStorage.removeItem(storageKey); } catch (e) { /* private mode */ }
    };
    const front = () => { el.style.zIndex = String(++topZ); };

    // Desktop only: on phones the windows stay full-screen sheets.
    const desktop = () => window.innerWidth > 768;
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
        if (saved && desktop()) requestAnimationFrame(() => place(saved.x, saved.y));
    } catch (e) { /* ignore a bad saved position */ }

    let start = null;
    const onMove = e => {
        if (!start) return;
        start.moved = start.moved || Math.abs(e.clientX - start.cx) + Math.abs(e.clientY - start.cy) > 4;
        if (start.moved) start.pos = place(start.x + e.clientX - start.cx, start.y + e.clientY - start.cy);
    };
    const onUp = () => {
        if (start && start.pos) { try { localStorage.setItem(storageKey, JSON.stringify(start.pos)); } catch (e) { /* ignore */ } }
        start = null;
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        el.classList.remove('hh-dragging');
    };
    const onDown = e => {
        front();
        if (!desktop() || e.button !== 0 || e.target.closest('button, input, select, textarea, a, [contenteditable="true"]')) return;
        const r = el.getBoundingClientRect();
        start = { cx: e.clientX, cy: e.clientY, x: r.left, y: r.top, moved: false };
        el.classList.add('hh-dragging');
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        e.preventDefault();
    };
    const onDbl = e => { if (!e.target.closest('button, input, select, textarea, a')) reset(); };
    const onResize = () => { if (el.classList.contains('hh-moved')) { const r = el.getBoundingClientRect(); place(r.left, r.top); } };
    const onWindowDown = () => front();

    handle.style.cursor = 'move';
    handle.addEventListener('pointerdown', onDown);
    handle.addEventListener('dblclick', onDbl);
    el.addEventListener('pointerdown', onWindowDown, true);
    window.addEventListener('resize', onResize);
    front();

    return () => {
        handle.removeEventListener('pointerdown', onDown);
        handle.removeEventListener('dblclick', onDbl);
        el.removeEventListener('pointerdown', onWindowDown, true);
        window.removeEventListener('resize', onResize);
        onUp();
        el.__floating = false;
    };
}

/**
 * A launcher docked on the right edge, in the strip every page leaves free for it, so it never covers a button or a card.
 * Drag it up or down; the place is remembered. A drag never counts as a click.
 */
export function dockLauncher(el, storageKey) {
    if (!el || el.__docked) return;
    el.__docked = true;
    const place = y => { el.style.top = clamp(y, 70, window.innerHeight - el.offsetHeight - 8) + 'px'; el.style.bottom = 'auto'; };
    try { const y = Number(localStorage.getItem(storageKey)); if (y > 0) requestAnimationFrame(() => place(y)); } catch (e) { /* private mode */ }
    el.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        const from = e.clientY, top = el.getBoundingClientRect().top; let moved = false;
        const move = m => { if (!moved && Math.abs(m.clientY - from) < 5) return; moved = true; el.classList.add('hh-dragging'); place(top + m.clientY - from); };
        const up = () => {
            document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); el.classList.remove('hh-dragging');
            if (!moved) return;
            try { localStorage.setItem(storageKey, String(Math.round(el.getBoundingClientRect().top))); } catch (x) { /* ignore */ }
            el.addEventListener('click', c => { c.stopPropagation(); c.preventDefault(); }, { capture: true, once: true });
            setTimeout(() => el.dispatchEvent(new Event('hh-drag-end')), 0);
        };
        document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
    });
}
