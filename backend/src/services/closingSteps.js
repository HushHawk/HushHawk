/**
 * The eight steps between a signed purchase contract and closing, plus the buyer's insurance.
 * A step is done when the deal itself shows it (stage, title agency, closing date, verified buyer) or when somebody ticked it.
 * Steps that need a buyer cannot count as done while no buyer is chosen, and the closing date step follows the date itself,
 * so a deal can never read "ready to close" without them.
 */
export const CLOSING_STEPS = [
    { key: 'purchase', name: 'Purchase Contract', detail: 'Signed & verified', auto: () => true, fixed: true },
    { key: 'assignment', name: 'Assignment Agreement', detail: 'Assigned to cash buyer', auto: d => d.milestoneIndex >= 10, needsBuyer: true },
    { key: 'emd', name: 'EMD Received', detail: 'EMD verified', auto: d => d.milestoneIndex >= 6 },
    { key: 'pof', name: 'Proof of Funds', detail: 'Buyer funds verified', auto: d => Boolean(d.buyerPof), needsBuyer: true },
    { key: 'title_opened', name: 'Title Opened', detail: 'Title agency engaged', auto: d => d.milestoneIndex >= 5 || Boolean(d.titleAgency) },
    { key: 'title_search', name: 'Title Search / Commitment', detail: 'Title cleared', auto: d => d.milestoneIndex >= 7 },
    { key: 'closing_date', name: 'Closing Date Confirmed', detail: 'Date set', auto: d => Boolean(d.closingDate), fixed: true, missing: 'Set the closing date' },
    { key: 'final_docs', name: 'Final Assignment Docs', detail: 'Closed & fee disbursed', auto: d => d.milestoneIndex >= 11, needsBuyer: true }
];
const INSURANCE = { key: 'insurance', name: 'Insurance', detail: 'Policy confirmed', auto: () => false };
// Ticks saved before the steps had names used these positions.
const OLD_POSITIONS = ['purchase', 'emd', 'title_search', 'assignment', 'final_docs'];

/** The step a tick is about, or null when it names no known step. */
export function stepKeyOf({ stepKey, milestoneIndex } = {}) {
    if (stepKey) return [...CLOSING_STEPS, INSURANCE].some(s => s.key === stepKey) ? stepKey : null;
    return Number.isInteger(milestoneIndex) ? OLD_POSITIONS[milestoneIndex] || null : null;
}
export const isFixedStep = key => Boolean(CLOSING_STEPS.find(s => s.key === key)?.fixed);
export const stepNeedsBuyer = key => Boolean(CLOSING_STEPS.find(s => s.key === key)?.needsBuyer);

/** Ticks made by hand. Moving the deal to another stage clears the ones the stage itself decides. */
export function tickedSteps(history) {
    return (Array.isArray(history) ? history : []).reduce((map, h) => {
        if (h.toMilestone) return Object.fromEntries(Object.entries(map).filter(([k]) => !OLD_POSITIONS.includes(k)));
        const key = h.action === 'MILESTONE_TOGGLE' ? stepKeyOf(h) : null;
        return key ? { ...map, [key]: Boolean(h.completed) } : map;
    }, {});
}

/** How far a deal has really got: its stage, or further when the earnest money or title step was ticked by hand. */
export function reachedStage(deal, history) {
    const m = Number(deal.milestoneIndex), done = key => closingSteps(deal, history).milestones.find(s => s.key === key).completed;
    return m < 4 || m >= 7 ? m : done('emd') ? Math.max(m, 6) : m;
}

export function closingSteps(deal, history) {
    const ticks = tickedSteps(history), hasBuyer = Boolean(deal.buyer && deal.buyer !== '—'), closed = deal.milestoneIndex >= 11;
    const build = s => {
        const auto = closed && s.key !== 'insurance' ? true : s.auto(deal);
        const wanted = s.fixed ? auto : ticks[s.key] ?? auto;
        const blocked = wanted && !auto && s.needsBuyer && !hasBuyer ? 'Choose the buyer first' : null;
        const completed = wanted && !blocked;
        return { key: s.key, name: s.name, detail: completed ? s.detail : blocked || s.missing || null, completed, fixed: Boolean(s.fixed), blocked: Boolean(blocked) };
    };
    const milestones = CLOSING_STEPS.map(build);
    // A cleared title search means title was opened: the two rows can never disagree.
    const opened = milestones.find(m => m.key === 'title_opened'), search = milestones.find(m => m.key === 'title_search');
    if (search.completed && !opened.completed) Object.assign(opened, { completed: true, blocked: false, detail: 'Title agency engaged' });
    return { milestones, insurance: build(INSURANCE), readyToClose: !closed && hasBuyer && milestones.filter(m => m.key !== 'final_docs').every(m => m.completed) };
}

/**
 * One name for each stage, used by the Dashboard, Acquisitions, Contracts, Dispositions and Team & Operations,
 * so the same deal never shows two different stages. Pass the stage the deal has reached (reachedStage).
 */
export const STAGE_GROUPS = [
    { key: 'new', name: 'New Lead', from: 0, to: 0 },
    { key: 'contacted', name: 'Contacted', from: 1, to: 1 },
    { key: 'appointment', name: 'Appointment Set', from: 2, to: 2 },
    { key: 'offer', name: 'Offer Sent', from: 3, to: 3 },
    { key: 'contract', name: 'Under Contract', from: 4, to: 5 },
    { key: 'escrow', name: 'In Escrow', from: 6, to: 7 },
    { key: 'dispo', name: 'Dispositions', from: 8, to: 9 },
    { key: 'assignment', name: 'Assignment', from: 10, to: 10 },
    { key: 'closed', name: 'Closed', from: 11, to: 11 }
];
export const stageGroupOf = index => STAGE_GROUPS.find(g => Number(index) >= g.from && Number(index) <= g.to) || STAGE_GROUPS[0];
