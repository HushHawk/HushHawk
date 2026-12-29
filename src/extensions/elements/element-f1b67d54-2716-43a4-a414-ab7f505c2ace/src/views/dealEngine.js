// Deal Analyzer math, unchanged from Alex's Auto Analyzer kit (dist/engine.js and dist/pipeline.js, Dec 29 2026).
// Currency is USD, percent inputs are percentage points, maximum offers round down. Pure functions: the page and the tests share them.

export const defaults = { buy: 55, buyer: 65, netRepair: 0, spread: 7500, fee: 1500, step: 2, closing: 3000, sell: 6, carry: 12000, profit: 25000, down: 25, rate: 6.75, term: 30, cash: 200, dscr: 1.2, vac: 5, manage: 8, reserve: 7, other: 0, yield: 8, odown: 10, orate: 4, oterm: 30, balloon: 5 };

export function pay(r, y) { const m = r / 1200; return m ? m / -Math.expm1(-12 * y * Math.log1p(m)) : 1 / (12 * y); }

export function calc(v, s, mode, wholesale) {
    const { price: p, arv: a, repair: r, rent: h, tax, ins } = v, noi = h * (1 - s.vac / 100) * (1 - s.manage / 100) - h * s.reserve / 100 - (tax + ins) / 12 - s.other;
    const sold = a * s.sell / 100, cost = p + r + s.closing + s.carry + sold, flip = a - cost;
    const debt = Math.max(0, Math.min(noi - s.cash, noi / s.dscr));
    function hold(down, rate, years, months) {
        const loan = p * (1 - down / 100), unit = pay(rate, years), payment = loan * unit, invest = p - loan + r + s.closing;
        return { loan, payment, invest, flow: noi - payment, coverage: payment ? noi / payment : null, coc: invest ? (noi - payment) * 1200 / invest : null, cap: down === 100 ? (noi >= s.cash ? Infinity : 0) : debt / unit / (1 - down / 100), balance: months && months < years * 12 ? payment / pay(rate, years - months / 12) : 0 };
    }
    const bank = hold(s.down, s.rate, s.term, 0), owner = hold(s.odown, s.orate, s.oterm, 12 * s.balloon);
    const basis = s.netRepair ? r : 0; let buyer = a * s.buyer / 100 - basis; const target = a * s.buy / 100 - basis;
    const caps = [bank.cap, a - r - s.closing - s.carry - s.profit - sold, noi * 1200 / s.yield - r - s.closing, owner.cap];
    const policy = buyer; buyer = Math.min(policy, caps[mode]); const limit = buyer - (wholesale ? s.spread + s.fee : 0);
    const hard = Math.max(0, Math.floor(limit + 1e-7)), best = Math.min(hard, Math.max(0, Math.floor(target)));
    const offers = [best, Math.min(hard, best + Math.floor(a * s.step / 100)), Math.min(hard, best + Math.floor(a * s.step / 50)), hard];
    const rentDrop = h * 0.1 * (1 - s.vac / 100) * (1 - s.manage / 100) - h * 0.1 * s.reserve / 100;
    return { policy, cost, sold, flip, noi, bank, owner, hard, buyer, target, offers, spread: buyer - p - s.fee, cap: caps[mode], yield: noi * 1200 / (p + r + s.closing || 1), returns: [bank.flow, flip, noi, owner.flow],
        stress: [bank.flow - rentDrop, flip - a * 0.1 * (1 - s.sell / 100) - r * 0.15, noi - rentDrop, owner.flow - rentDrop][mode] };
}

// Comparable selection (pipeline.js). Rejects the subject, duplicates, missing, stale, mismatched or unsupported records; ranks by proximity, age and size.
export const rules = { radius: 0.5, days: 120, size: 15, minimum: 3, maximum: 5, range: 25, bed: 1, auto: 1, repairRate: 24, buffer: 0 };
export const categories = ['asis', 'arv', 'rent'];
const mid = a => { const x = a.slice().sort((p, q) => p - q); return x.length ? (x[Math.floor(x.length / 2)] + x[Math.floor((x.length - 1) / 2)]) / 2 : null; };
const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const isDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

export function rank(subject, rows, config = {}, asOf = new Date().toISOString().slice(0, 10)) {
    const c = { ...rules, ...config };
    if (!isDate(asOf) || !subject.parcel || !subject.type || !subject.address || !(subject.sq > 0) || !Number.isFinite(subject.beds) || !Array.isArray(rows) || !Object.keys(rules).every(k => Number.isFinite(c[k])) || c.radius <= 0 || c.days < 1 || c.minimum < 3 || c.maximum > 5 || c.minimum > c.maximum || !Number.isInteger(c.minimum) || !Number.isInteger(c.maximum)) throw Error('Incomplete subject or invalid comparison settings');
    const seen = new Set(), rejected = [];
    const pool = rows.map(a => {
        const age = (Date.parse(asOf) - Date.parse(a.date)) / 86400000, delta = Math.abs(a.sq / subject.sq - 1); let reason = '';
        if (!a.parcel || !a.address || !a.source || !a.id || a.parcel === subject.parcel || norm(a.address) === norm(subject.address)) reason = 'Subject or missing ID';
        else if (!['closed', 'lease', 'asking'].includes(a.status) || a.status === 'closed' && (!['asis', 'arv'].includes(a.condition) || a.armLength !== true)) reason = 'Sale or condition unverified';
        else if (!isDate(a.date) || age < 0 || age > c.days) reason = 'Date outside window';
        else if (!Number.isFinite(a.distance) || a.distance < 0 || a.distance > c.radius) reason = 'Outside radius';
        else if (a.type !== subject.type || !Number.isFinite(a.beds) || Math.abs(a.beds - subject.beds) > c.bed || !Number.isFinite(a.sq) || a.sq <= 0 || delta > c.size / 100 + 1e-8) reason = 'Property mismatch';
        else if (!Number.isFinite(a.value) || a.value <= 0) reason = 'Missing price';
        const k = a.status === 'closed' ? a.condition : a.status;
        return { ...a, age, reason, k, score: a.distance / c.radius + age / c.days + delta * 3 };
    }).sort((a, b) => (a.age - b.age) || a.score - b.score || String(a.id).localeCompare(String(b.id))).filter(a => {
        const group = a.status === 'closed' ? 'sold' : a.status, keys = ['id:' + a.source + '|' + a.id, group + '|' + a.parcel, group + '|' + norm(a.address)];
        if (!a.reason && keys.some(k => seen.has(k))) a.reason = 'Duplicate';
        if (a.reason) { rejected.push(a); return false; } keys.forEach(k => seen.add(k)); return true;
    }).sort((a, b) => a.score - b.score);
    const rentType = pool.filter(x => x.k === 'lease').length >= c.minimum ? 'lease' : 'asking';
    const groups = categories.map(k => {
        const used = pool.filter(a => a.k === (k === 'rent' ? rentType : k)).slice(0, c.maximum);
        const values = used.map(a => a.value), m = mid(values), spread = m ? (Math.max(...values) - Math.min(...values)) / m * 100 : 0;
        const reason = used.length < c.minimum ? 'Insufficient records' : spread > c.range ? 'Wide price range' : '';
        return { k, used, value: reason ? null : m, reason, spread };
    });
    return { groups, rentType, rejected, asOf, config: c };
}

export const median = mid;
export const modes = ['Buy & Hold', 'Flip', 'Rental', 'Owner Finance'];
export const types = ['As-is sold', 'Renovated', 'Rentals'];
