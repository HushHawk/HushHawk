<template>
  <div class="cx-page acq">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="handshake" /></span>
      <div><h1>Acquisitions</h1><p>Manage qualified opportunities, offers, contracts, and due diligence to secure deals.</p></div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="$emit('add')"><HhIcon name="plus" /> Add Acquisition</button>
        <button class="cx-btn" @click="go('/seller-leads')"><HhIcon name="upload" /> Import Deal</button>
        <button class="cx-btn" @click="go('/acquisitions?classic=1')"><HhIcon name="layers" /> Pipeline View</button>
        <button class="cx-btn" @click="go('/settings')"><HhIcon name="settings" /> Acq Settings</button>
      </div>
    </div>

    <div class="cx-panel cx-kpis">
      <div class="cx-kpi" title="Seller leads marked Qualified or further along (Appointment, Offer, Contract, Closed). Team & Operations counts the same way."><span class="cx-kpi-ico"><HhIcon name="barChart" /></span><div><strong>{{ qualifiedCount }}</strong><span>Qualified Sellers <small class="acq-note">Running total. {{ qualifiedNow }} in the Qualified column now</small></span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="file" /></span><div><strong>{{ offers.length }}</strong><span>Offers Outstanding <b class="cx-gold">{{ money(sum(offers, 'price')) }}</b></span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="pen" /></span><div><strong>{{ signed.length }}</strong><span>Contracts Signed <b class="cx-gold">{{ money(sum(signed, 'price')) }}</b></span></div></div>
      <div class="cx-kpi" title="The sum of the assignment fees on open deals. Enter the fee on the contract in Contracts."><span class="cx-kpi-ico"><HhIcon name="coins" /></span><div><strong>{{ withFee.length ? money(projectedProfit) : 'Not set' }}</strong><span>Projected Assignment Profit <small v-if="feeNote" class="acq-note">{{ feeNote }}</small></span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="calendar" /></span><div><strong>{{ deadlines.length }}</strong><span>Critical Deadlines <small class="cx-down">(Next 14 Days)</small></span></div></div>
    </div>

    <div class="cx-panel">
      <div class="cx-head"><span class="cx-ico"><HhIcon name="target" /></span><div><h3>Acquisition Pipeline ({{ columns.reduce((a, c) => a + c.items.length, 0) }} Active)</h3></div>
        <div class="cx-head-right"><div class="cx-tabs flat"><button class="on"><HhIcon name="grid" /> Pipeline</button><button @click="go('/acquisitions?classic=1')"><HhIcon name="list" /> List</button><button @click="go('/county-data')"><HhIcon name="mapPin" /> Map</button><button @click="go('/calendar')"><HhIcon name="calendar" /> Calendar</button></div><select v-model="period" class="cx-input acq-period" title="Show deals added in this period"><option value="all">All time</option><option value="month">This month</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></div></div>
      <div v-if="!loaded" class="cx-empty">Loading your pipeline…</div>
      <div v-else class="acq-board">
        <div v-for="(c, ci) in columns" :key="c.key" class="acq-col">
          <div class="acq-col-head"><HhIcon :name="c.icon" /><div><b>{{ c.label }} ({{ c.items.length }})</b><span>{{ money(sum(c.items, 'price')) }}</span></div></div>
          <ul>
            <li v-for="it in (open[c.key] ? c.items : c.items.slice(0, 2))" :key="it.id" :class="{ on: sel && sel.id === it.id }" @click="pick(it)">
              <span class="acq-th"><HhIcon name="home" /></span><div><b>{{ it.address }}</b><small>{{ c.priceLabel }}: {{ it.price ? money(it.price) : '—' }}</small><em class="acq-stage" :title="it.kind === 'deal' ? 'Deal stage (the same name the Dashboard shows)' : 'Seller lead status'">{{ it.kind === 'deal' ? it.stage : 'Lead · ' + it.status }}</em></div>
            </li>
            <li v-if="!c.items.length" class="acq-none">No deals here yet</li>
          </ul>
          <button v-if="c.items.length > 2" class="acq-all" @click="open = { ...open, [c.key]: !open[c.key] }">{{ open[c.key] ? 'Show less' : 'View All (' + c.items.length + ')' }} <HhIcon name="arrowRight" /></button>
          <i v-if="ci < columns.length - 1" class="acq-arrow"><HhIcon name="chevronRight" /></i>
        </div>
      </div>
    </div>

    <div class="cx-row acq-main">
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="layers" /></span><div><h3>Acquisition Workspace</h3></div><div class="cx-head-right"><span v-if="sel" class="cx-chip" :class="sel.kind === 'deal' ? 'blue' : 'orange'">{{ sel.kind === 'deal' ? (sel.code || 'Deal') + ' · ' + sel.stage : 'Seller lead' }}</span></div></div>
        <div v-if="!sel" class="cx-empty">Select a deal in the pipeline above to work it here.</div>
        <template v-else>
          <div class="acq-prop">
            <div class="acq-photo"><HhIcon name="home" :size="40" /></div>
            <div class="acq-prop-info">
              <h4><HhIcon name="home" /> {{ sel.address }}</h4><p>{{ [sel.city, sel.state, sel.zip].filter(Boolean).join(', ') || 'Jacksonville, FL' }}</p>
              <div class="acq-prop-btns">
                <button class="cx-btn gold sm" :title="sel.propertyId ? 'Open the linked property record' : 'Find ' + sel.address + ' in Properties'" @click="openProperty">Open Property <HhIcon name="arrowUpRight" /></button>
                <a class="cx-btn gold sm" :href="'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(sel.address + ' ' + (sel.city || 'Jacksonville FL'))" target="_blank" rel="noopener"><HhIcon name="mapPin" /> View on Map</a>
              </div>
            </div>
          </div>
          <div class="acq-links">
            <div><HhIcon name="user" :size="22" /><span><small>Linked Seller Lead</small><b>{{ sel.seller || 'Not recorded' }}</b><em v-if="sel.phone">{{ sel.phone }}</em></span></div>
            <HhIcon name="link" class="cx-muted" />
            <div><HhIcon name="file" :size="22" /><span><small>Property Record</small><b>{{ sel.propertyId ? (sel.code || 'Linked') : 'Not linked' }}</b></span></div>
          </div>
          <div class="acq-fin">
            <h5><HhIcon name="barChart" /> Deal Financials</h5>
            <dl>
              <dt>Purchase Offer</dt><dd>{{ money(sel.price) }}</dd><dt>ARV (After Repair)</dt><dd>{{ money(sel.arv) }}</dd>
              <dt>Est. Rehab</dt><dd>{{ money(sel.repairs) }}</dd><dt>Est. Sale Price</dt><dd>{{ money(salePrice) }}</dd>
              <dt>Closing Costs (Est. 3%)</dt><dd>{{ money(closing) }}</dd><dt>Projected Gross Margin</dt><dd :class="margin >= 0 ? 'cx-up' : 'cx-down'">{{ sel.arv ? money(margin) : '—' }}</dd>
              <dt>Holding (3 Months)</dt><dd>{{ money(holding) }}</dd><dt>Projected ROI</dt><dd :class="roi >= 0 ? 'cx-up' : 'cx-down'">{{ sel.arv && basis ? roi.toFixed(1) + '%' : '—' }}</dd>
              <dt class="tot">Total Basis</dt><dd class="tot">{{ money(basis) }}</dd><dt class="tot">Max Offer (70% Rule)</dt><dd class="tot">{{ sel.arv ? money(mao) : '—' }}</dd>
            </dl>
            <button class="cx-btn gold block" @click="go(sel.propertyId ? '/deal-analyzer?property=' + sel.propertyId : '/deal-analyzer')"><HhIcon name="calculator" /> Deal Analyzer / Calculator <HhIcon name="arrowRight" /></button>
          </div>
        </template>
      </div>

      <div class="acq-mid">
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="messages" /></span><div><h3>Negotiation History &amp; Offers</h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="go('/communications')">View All <HhIcon name="arrowRight" /></button></div></div>
          <div v-if="sel" class="cx-tabs flat acq-histtabs"><button v-for="t in histTabs" :key="t.k" :class="{ on: histTab === t.k }" @click="histTab = t.k">{{ t.l }} ({{ countOf(t.k) }})</button></div>
          <div v-if="activityLoading" class="cx-empty">Loading conversations and offers…</div>
          <ul v-else-if="timeline.length" class="acq-tl"><li v-for="h in timeline" :key="h.id"><i :class="h.kind"></i><b>{{ when(h.at) }}</b><span><em class="acq-kind">{{ kindName(h) }}</em> {{ h.text }}</span></li></ul>
          <div v-else class="cx-empty">{{ sel ? 'Nothing recorded here yet. Offers you create, counters, texts, emails and calls with this seller show here.' : 'Select a deal to see its history.' }}</div>
        </div>
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="file" /></span><div><h3>Offer Versions</h3></div><div class="cx-head-right"><button v-if="sel" class="cx-btn sm" :disabled="busy" @click="openForm('offer')"><HhIcon name="plus" /> Offer / Counter</button></div></div>
          <div class="acq-ver">
            <div class="acq-ver-row head"><span>Version</span><span>Date</span><span>Amount</span><span>Status</span></div>
            <div v-for="(o, i) in offerVersions" :key="i" class="acq-ver-row"><span>V{{ i + 1 }}<small>{{ o.by === 'seller' ? 'Seller' : 'Us' }}</small></span><span>{{ when(o.at, { zone: false }) }}</span><b>{{ money(o.amount) }}</b><span><span class="cx-chip" :class="statusCls(o.status)">{{ o.status }}</span></span></div>
            <div v-if="!offerVersions.length" class="cx-muted acq-ver-none">No offer recorded yet. Use Create Offer to send the first one.</div>
          </div>
        </div>
        <div class="cx-panel acq-ai">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="sparkles" /></span><div><h3>HawkAI Deal Insight</h3></div><div class="cx-head-right"><span class="cx-tag">AI</span></div></div>
          <ul v-if="sel && sel.arv" class="cx-list">
            <li><HhIcon name="checkCircle" class="cx-up" /> Deal Rating: <b :class="rating.cls">{{ rating.label }} ({{ rating.score }}/100)</b></li>
            <li><HhIcon name="checkCircle" class="cx-up" /> Equity Spread: <b>{{ money(sel.arv - sel.price - sel.repairs) }} ({{ spreadPct.toFixed(1) }}%)</b></li>
            <li><HhIcon name="checkCircle" class="cx-up" /> Offer vs 70% rule: <b>{{ sel.price <= mao ? 'Within' : 'Above' }} max offer</b></li>
            <li><HhIcon name="checkCircle" class="cx-up" /> Recommendation: <b>{{ rating.next }}</b></li>
          </ul>
          <div v-else class="cx-empty">Add the ARV and repair estimate for this deal (in Deal Analyzer or Contracts) and HawkAI will score it.</div>
        </div>
      </div>

      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="clipboard" /></span><div><h3>Contract &amp; Due Diligence</h3></div></div>
        <div class="cx-table-wrap"><table class="cx-table"><thead><tr><th></th><th>Item</th><th>Status</th><th>Due</th><th>Owner</th></tr></thead>
          <tbody><tr v-for="c in checklist" :key="c.item" :class="{ 'acq-link': c.open }" :title="c.open ? 'Open the contract' : ''" @click="c.open && c.open()"><td><button v-if="c.tick" class="acq-tick" :disabled="busy" :title="c.done ? 'Reopen' : 'Mark the insurance policy as confirmed'" :aria-label="c.done ? 'Reopen insurance' : 'Mark insurance done'" @click.stop="tickInsurance(!c.done)"><HhIcon :name="c.done ? 'checkSquare' : 'square'" :class="c.done ? 'cx-up' : ''" /></button><HhIcon v-else :name="c.done ? 'checkSquare' : 'dot'" :class="c.done ? 'cx-up' : 'cx-muted'" /></td><td>{{ c.item }} <HhIcon v-if="c.open" name="arrowUpRight" :size="12" class="cx-gold" /></td><td><span class="cx-chip" :class="c.cls">{{ c.status }}</span></td><td>{{ c.due }}</td><td>{{ c.owner }}</td></tr></tbody></table></div>
        <div class="acq-dd"><span>Due Diligence Progress</span><div class="acq-bar"><i :style="{ width: ddPct + '%' }"></i></div><b>{{ ddPct }}%</b></div>
        <p v-if="sel && sel.kind === 'lead'" class="cx-muted">This is still a seller lead. Create an offer to open a deal file and start the checklist.</p>
      </div>
    </div>

    <p v-if="notice" class="acq-notice">{{ notice }}</p>
    <div class="acq-actions">
      <button class="cx-btn gold" :disabled="!sel || busy" @click="openForm('offer')"><HhIcon name="file" /> Create Offer</button>
      <button class="cx-btn gold" :disabled="!sel || busy" :title="sel ? 'Write the contract for ' + sel.address + ' with the deal filled in' : ''" @click="createContract"><HhIcon name="fileSign" /> Create Contract</button>
      <button class="cx-btn blue" :disabled="!sel || sel.kind !== 'deal' || busy" :title="sel && sel.kind !== 'deal' ? 'Create an offer first to open a deal file' : 'Send the contract for e-signature'" @click="go('/contracts?id=' + encodeURIComponent(sel.id) + '&sign=1')"><HhIcon name="pen" /> Send for Signature</button>
      <button class="cx-btn" :disabled="!sel || busy" @click="openForm('task')"><HhIcon name="checkSquare" /> Add Task</button>
      <button class="cx-btn acq-dispo" :disabled="!sel || sel.kind !== 'deal' || busy" :title="sel && sel.kind !== 'deal' ? 'Create an offer first to open a deal file' : ''" @click="openForm('dispo')"><HhIcon name="swap" /> Send to Dispositions</button>
    </div>

    <div v-if="form" class="acq-modal" @click.self="form = null">
      <form class="cx-panel acq-form" @submit.prevent="submitForm">
        <div class="cx-head"><span class="cx-ico"><HhIcon :name="form.kind === 'offer' ? 'file' : form.kind === 'task' ? 'checkSquare' : 'swap'" /></span><div><h3>{{ formTitle }}</h3><p>{{ sel.address }}</p></div><div class="cx-head-right"><button type="button" class="cx-btn sm" aria-label="Close" @click="form = null"><HhIcon name="x" /></button></div></div>
        <template v-if="form.kind === 'offer'">
          <div class="acq-two">
            <label class="cx-field">Amount ($)<input v-model="form.amount" required inputmode="numeric" placeholder="85000" /></label>
            <label class="cx-field">Who made it<select v-model="form.by"><option value="us">We offered</option><option value="seller">Seller countered</option></select></label>
          </div>
          <label class="cx-field">Status<select v-model="form.status"><option>Sent</option><option>Countered</option><option>Accepted</option><option>Declined</option><option>Withdrawn</option></select></label>
          <label class="cx-field">Note<input v-model="form.note" placeholder="Terms, closing time, what the seller said…" /></label>
          <p v-if="sel.kind === 'lead'" class="cx-muted">This opens a deal file for the lead at Offer Sent.</p>
        </template>
        <template v-else-if="form.kind === 'task'">
          <label class="cx-field">Task<input v-model="form.title" required /></label>
          <div class="acq-two">
            <label class="cx-field">Due date<input v-model="form.due" type="date" required /></label>
            <label class="cx-field">Priority<select v-model="form.priority"><option>High</option><option>Medium</option><option>Low</option></select></label>
          </div>
          <label class="cx-field">Details<input v-model="form.note" placeholder="Optional" /></label>
          <p class="cx-muted">The task shows in Tasks and Team &amp; Operations, linked to {{ sel.code || sel.address }}.</p>
        </template>
        <template v-else>
          <p>Move <b>{{ sel.address }}</b> to Dispositions so it can be marketed to cash buyers? Nothing is sent to buyers until you send a Buyer Blast yourself.</p>
        </template>
        <button class="cx-btn gold" :disabled="busy"><HhIcon :name="form.kind === 'dispo' ? 'swap' : 'save'" /> {{ busy ? 'Saving…' : form.kind === 'offer' ? 'Save Offer' : form.kind === 'task' ? 'Add Task' : 'Send to Dispositions' }}</button>
      </form>
    </div>
  </div>
</template>

<script>
import { when } from '@/_front/helpers/when.js';
// Columns follow the deal stage every page uses (the same names the Dashboard shows); seller leads join by their status.
const COLS = [
  { key: 'qualified', label: 'Qualified', icon: 'checkCircle', stages: [0, 1], leads: ['Qualified'], priceLabel: 'Offer' },
  { key: 'appt', label: 'Appointment Set', icon: 'calendar', stages: [2], leads: ['Appointment'], priceLabel: 'Offer' },
  { key: 'offer', label: 'Offer Sent', icon: 'send', stages: [3], leads: [], priceLabel: 'Offer' },
  { key: 'neg', label: 'Negotiating', icon: 'messages', stages: [], leads: ['Offer Made'], countered: true, priceLabel: 'Offer' },
  { key: 'contract', label: 'Under Contract', icon: 'file', stages: [4, 5], leads: [], priceLabel: 'Contract' },
  { key: 'dd', label: 'In Escrow', icon: 'search', stages: [6, 7], leads: [], priceLabel: 'Contract' },
  { key: 'exit', label: 'Dispositions / Closing', icon: 'flag', stages: [8, 9, 10, 11], leads: [], priceLabel: 'Contract' }
];
const ACTIVE_LEAD = ['Qualified', 'Appointment', 'Offer Made'];
const KIND = { offer: 'Offer', 'buyer-offer': 'Buyer offer', stage: 'Stage', checklist: 'Checklist', text: 'Text', sms: 'Text', email: 'Email', call: 'Call', voicemail: 'Voicemail', note: 'Note' };
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export default {
  name: 'AcquisitionsClient',
  emits: ['navigate', 'add'],
  data: () => ({ deals: [], leads: [], qualifiedCount: 0, loaded: false, sel: null, notice: '', busy: false, open: {}, period: 'all', activity: [], activityLoading: false, histTab: 'all', form: null }),
  computed: {
    items() {
      const d = this.deals.map(x => {
        const offers = (x.history || []).filter(h => h.action === 'SELLER_OFFER');
        return { id: x.id, kind: 'deal', code: x.code, address: x.address || 'No address', city: x.city, state: x.state, zip: x.zip, seller: x.seller, phone: x.phone !== '—' ? x.phone : '', email: x.email !== '—' ? x.email : '',
          price: Number(x.buyPrice) || 0, arv: Number(x.arv) || 0, repairs: Number(x.repairs) || 0, fee: Number(x.fee) || 0, ms: x.stageIndex ?? x.milestoneIndex, stage: x.stage, steps: x.steps || {}, closingDate: x.closingDate,
          history: x.history || [], notes: x.notes, propertyId: x.propertyId, created: x.created_at, countered: offers.length > 0 && offers[offers.length - 1].status === 'Countered' };
      });
      // A lead that already has a deal file (same address) is shown once, as the deal.
      const dealAddr = new Set(d.map(x => String(x.address).trim().toLowerCase()));
      const l = this.leads.filter(x => ACTIVE_LEAD.includes(x.status) && !(x.address && dealAddr.has(String(x.address).trim().toLowerCase()))).map(x => ({ id: 'lead-' + x.id, leadId: x.id, kind: 'lead', address: x.address || x.name || 'Seller lead', city: x.city, zip: x.zip, seller: x.name, phone: x.phone, email: x.email,
        price: Number(x.offer || x.askingPrice) || 0, arv: Number(x.arv) || 0, repairs: Number(x.repairs) || 0, fee: 0, status: x.status, history: [], created: x.date, propertyId: x.propertyId }));
      return [...d, ...l];
    },
    columns() {
      const from = this.period === 'all' ? 0 : this.period === 'month' ? new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime() : Date.now() - Number(this.period) * 864e5;
      const inCol = (c, i) => (i.kind === 'deal' ? (c.countered ? i.ms === 3 && i.countered : c.stages.includes(i.ms) && !(i.ms === 3 && i.countered)) : c.leads.includes(i.status));
      return COLS.map(c => ({ ...c, items: this.items.filter(i => (!from || (i.created && new Date(i.created).getTime() >= from)) && inCol(c, i)) }));
    },
    offers() { return this.items.filter(i => (i.kind === 'deal' && i.ms === 3) || i.status === 'Offer Made'); },
    signed() { return this.items.filter(i => i.kind === 'deal' && i.ms >= 4); },
    qualifiedNow() { return (this.columns.find(c => c.key === 'qualified') || { items: [] }).items.length; },
    feeDeals() { return this.items.filter(i => i.kind === 'deal' && i.ms >= 3); },
    withFee() { return this.items.filter(i => i.fee > 0); },
    feeNote() { const missing = this.feeDeals.filter(i => !(i.fee > 0)).length; return missing ? `Add the assignment fee on ${missing} deal${missing === 1 ? '' : 's'}` : ''; },
    projectedProfit() { return this.items.reduce((a, i) => a + (i.fee || 0), 0); },
    deadlines() { const now = Date.now(), lim = now + 14 * 864e5; return this.items.filter(i => i.closingDate && new Date(i.closingDate).getTime() >= now - 864e5 && new Date(i.closingDate).getTime() <= lim); },
    salePrice() { return this.sel && this.sel.arv ? Math.round(this.sel.arv * 0.965) : 0; },
    closing() { return this.sel ? Math.round((this.sel.price || 0) * 0.03) : 0; },
    holding() { return this.sel ? Math.round((this.sel.price || 0) * 0.009 * 3) : 0; },
    basis() { return this.sel ? (this.sel.price || 0) + (this.sel.repairs || 0) + this.closing + this.holding : 0; },
    margin() { return this.salePrice - this.basis; },
    roi() { return this.basis ? (this.margin / this.basis) * 100 : 0; },
    mao() { return this.sel ? Math.round(this.sel.arv * 0.7 - (this.sel.repairs || 0)) : 0; },
    spreadPct() { const s = this.sel; return s && s.arv ? ((s.arv - s.price - s.repairs) / s.arv) * 100 : 0; },
    rating() {
      const p = this.spreadPct, score = Math.max(5, Math.min(99, Math.round(40 + p * 1.6)));
      return score >= 75 ? { score, label: 'Strong', cls: 'cx-up', next: 'Secure the contract and open due diligence.' }
        : score >= 55 ? { score, label: 'Fair', cls: 'cx-gold', next: 'Negotiate closer to the 70% max offer.' }
        : { score, label: 'Weak', cls: 'cx-down', next: 'Re-check ARV and repairs before offering.' };
    },
    histTabs: () => [{ k: 'all', l: 'All' }, { k: 'offers', l: 'Offers & Counters' }, { k: 'talk', l: 'Conversations' }, { k: 'steps', l: 'Checklist' }],
    // Everything the deal has: the activity feed plus each offer version, so an offer shown under Offer Versions is also in the history.
    history() {
      const have = this.activity.filter(h => ['offer', 'buyer-offer'].includes(h.kind)).length;
      const offers = have ? [] : this.offerVersions.map((o, i) => ({ id: 'ov-' + i, kind: 'offer', at: o.at, text: `V${i + 1} ${o.by === 'seller' ? 'seller counter' : 'our offer'} ${this.money(o.amount)} · ${o.status}` }));
      return [...this.activity, ...offers].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));
    },
    timeline() { return this.history.filter(h => this.inTab(h, this.histTab)).slice(0, 40); },
    offerVersions() {
      const s = this.sel; if (!s) return [];
      const v = (s.history || []).filter(h => h.action === 'SELLER_OFFER').map(h => ({ at: h.timestamp, amount: h.amount, status: h.status, by: h.by }));
      if (!v.length && s.price) v.push({ at: s.created, amount: s.price, status: s.kind === 'deal' && s.ms >= 4 ? 'Accepted' : 'Current', by: 'us' });
      return v;
    },
    insured() { const h = ((this.sel && this.sel.history) || []).filter(x => x.action === 'MILESTONE_TOGGLE' && x.stepKey === 'insurance'); return Boolean(h.length && h[h.length - 1].completed); },
    checklist() {
      const s = this.sel, ms = s && s.kind === 'deal' ? s.ms : -1, st = (ms >= 4 && s.steps) || {}, due = s && s.closingDate ? this.day(s.closingDate) : '—';
      const row = (item, done, active, owner) => ({ item, done, owner, due, status: done ? 'Completed' : active ? 'In Progress' : 'Pending', cls: done ? 'green' : active ? 'blue' : 'gray' });
      const openContract = s && s.kind === 'deal' && ms >= 3 ? () => this.go('/contracts?id=' + encodeURIComponent(s.id)) : null;
      return [{ ...row('Purchase Contract', ms >= 4, ms === 3, 'Acquisitions'), open: openContract }, row('Title Opened', !!st.title_opened, ms === 4, 'Title'), row('Earnest Money Deposit', !!st.emd, ms >= 4, 'Title'),
        row('Inspection & Rehab Scope', !!(s && s.repairs) && ms >= 4, ms === 4, 'Field Team'), row('Title Search / Commitment', !!st.title_search, ms >= 5, 'Title'), { ...row('Insurance', this.insured, ms >= 4, 'Acquisitions'), tick: ms >= 4 && ms < 11 }, row('Buyer / Proof of Funds', !!st.pof, ms >= 8, 'Dispositions'),
        { ...row('Assignment', !!st.assignment, ms === 9, 'Dispositions'), open: ms >= 9 ? openContract : null }, row('Closing & Funding', ms >= 11, ms === 10, 'Title')];
    },
    ddPct() { const c = this.checklist; return Math.round((c.filter(x => x.done).length / c.length) * 100); },
    formTitle() { return this.form ? { offer: 'Offer or Counter', task: 'Add Task', dispo: 'Send to Dispositions' }[this.form.kind] : ''; }
  },
  watch: { sel(now, was) { if (!now || !was || now.id !== was.id) this.loadActivity(); } },
  async mounted() { await this.load(); },
  methods: {
    when,
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [f, l, a] = await Promise.all([J('/api/v1/deal-funnel'), J('/api/v1/seller-leads'), J('/api/v1/analytics')]);
      this.deals = ((f && f.milestones) || []).flatMap(m => m.deals || []);
      this.leads = ((l && l.leads) || []).filter(x => !x.leadKind || ['SELLER', 'NEEDS_REVIEW'].includes(x.leadKind));
      this.qualifiedCount = a && a.funnel && a.funnel[1] ? a.funnel[1].value : this.leads.filter(x => ['Qualified', 'Appointment', 'Offer Made', 'Under Contract', 'Closed'].includes(x.status)).length;
      this.loaded = true;
      const keep = this.sel && this.items.find(i => i.id === this.sel.id);
      const want = !this.sel && new URLSearchParams(window.location.search).get('deal');
      this.sel = keep || (want && this.items.find(i => i.id === want)) || this.items[0] || null;
      if (keep) this.loadActivity();
    },
    pick(it) { this.sel = it; this.histTab = 'all'; },
    async loadActivity() {
      const s = this.sel; this.activity = []; if (!s) return;
      this.activityLoading = true;
      const p = new URLSearchParams();
      if (s.kind === 'deal') p.set('dealId', s.id); else p.set('leadId', s.leadId);
      if (s.phone) p.set('phone', s.phone); if (s.email) p.set('email', s.email); if (s.address) p.set('address', s.address);
      const r = await fetch('/api/v1/activity?' + p.toString()).then(x => (x.ok ? x.json() : null)).catch(() => null);
      if (this.sel !== s) return;
      this.activity = (r && r.items) || []; this.activityLoading = false;
    },
    inTab(h, t) { return t === 'all' || (t === 'offers' ? ['offer', 'buyer-offer'].includes(h.kind) : t === 'steps' ? ['checklist', 'stage'].includes(h.kind) : !['offer', 'buyer-offer', 'checklist', 'stage'].includes(h.kind)); },
    countOf(t) { return this.history.filter(h => this.inTab(h, t)).length; },
    kindName(h) { return (KIND[h.kind] || h.kind) + (['text', 'email', 'call', 'sms'].includes(h.kind) ? (h.direction === 'in' ? ' in' : ' out') : ''); },
    statusCls(s) { return s === 'Accepted' ? 'green' : s === 'Countered' ? 'yellow' : s === 'Declined' || s === 'Withdrawn' ? 'red' : 'blue'; },
    go(p) { this.$emit('navigate', p); },
    openProperty() {
      const s = this.sel;
      this.go(s.propertyId ? '/properties?id=' + encodeURIComponent(s.propertyId) : '/properties?address=' + encodeURIComponent(s.address) + (s.zip ? '&zip=' + encodeURIComponent(s.zip) : ''));
    },
    createContract() {
      const s = this.sel;
      if (s.kind === 'deal') { this.go('/contracts?new=1&deal=' + encodeURIComponent(s.id)); return; }
      const p = new URLSearchParams({ new: '1', address: s.address || '', city: s.city || '', seller: s.seller || '', price: s.price ? String(s.price) : '' });
      if (s.phone) p.set('phone', s.phone); if (s.email) p.set('email', s.email);
      this.go('/contracts?' + p.toString());
    },
    sum(list, k) { return list.reduce((a, i) => a + (Number(i[k]) || 0), 0); },
    money(n) { n = Number(n) || 0; if (!n) return '$0'; return n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US'); },
    day(v) { const d = new Date(String(v).length === 10 ? v + 'T12:00:00' : v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    tickInsurance(completed) {
      this.run(async () => {
        const r = await fetch('/api/v1/contracts/' + encodeURIComponent(this.sel.id) + '/milestone', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stepKey: 'insurance', completed }) });
        const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
      }, completed ? 'Insurance marked as confirmed.' : 'Insurance reopened.');
    },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { await fn(); this.notice = ok; this.form = null; await this.load(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    openForm(kind) {
      const s = this.sel; this.notice = '';
      if (kind === 'offer') this.form = { kind, amount: s.price ? String(s.price) : '', by: 'us', status: 'Sent', note: '' };
      else if (kind === 'task') this.form = { kind, title: 'Follow up on offer', due: iso(new Date(Date.now() + 864e5)), priority: 'High', note: '' };
      else this.form = { kind };
    },
    submitForm() {
      const s = this.sel, f = this.form;
      if (f.kind === 'offer') {
        const n = Number(String(f.amount).replace(/[^0-9.]/g, '')); if (!n) { this.notice = 'Enter an offer amount.'; return; }
        const label = (f.by === 'seller' ? 'Seller counter of $' : 'Offer of $') + n.toLocaleString('en-US');
        this.run(async () => {
          let dealId = s.id;
          if (s.kind === 'lead') {
            const d = await this.call('/api/v1/deal-funnel/deals', 'POST', { address: s.address, city: s.city, zip: s.zip, seller: s.seller || 'Seller', phone: s.phone, email: s.email, buyPrice: n, milestoneIndex: 3, source: 'Seller Leads', propertyId: s.propertyId, notes: label + ' sent' });
            dealId = d.id;
            if (s.status !== 'Offer Made') await this.call('/api/v1/leads/' + encodeURIComponent(s.leadId) + '/stage', 'PATCH', { stage: 'OFFER', reason: label }).catch(() => null);
          } else if (s.ms < 3 && f.by === 'us') await this.call('/api/v1/deal-funnel/advance', 'POST', { dealId, targetMilestoneIndex: 3, notes: label + ' sent' });
          await this.call('/api/v1/deal-funnel/deals/' + encodeURIComponent(dealId) + '/seller-offers', 'POST', { amount: n, status: f.status, by: f.by, note: f.note });
          if (s.kind === 'lead') this.sel = { id: dealId };
        }, label + ' saved (' + f.status + ').');
      } else if (f.kind === 'task') {
        this.run(() => this.call('/api/v1/tasks', 'POST', { title: f.title.trim() + ' – ' + s.address, description: f.note, category: 'Acquisitions', priority: f.priority, dueDate: f.due, deal: s.code || s.address }), 'Task added for ' + this.day(f.due) + '. It shows in Tasks and Team & Operations.');
      } else {
        this.run(() => this.call('/api/v1/deal-funnel/advance', 'POST', { dealId: s.id, targetMilestoneIndex: 8, notes: 'Sent to Dispositions' }), s.address + ' is now in Dispositions.');
      }
    }
  }
};
</script>

<style scoped>
.acq-tick { border: 0; background: none; color: var(--cx-gold, #e9c46a); cursor: pointer; padding: 2px; }
.acq-board { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 14px; align-items: start; }
.acq-note { display: block; font-size: 11px; line-height: 1.25; font-weight: 500; color: #f6dc95; }
.acq-col { position: relative; display: flex; flex-direction: column; min-width: 0; padding: 10px; border-radius: 12px; border: 1px solid var(--cx-line); background: rgba(8, 22, 46, .7); }
.acq-col-head { display: flex; gap: 8px; align-items: flex-start; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid rgba(233, 196, 106, .35); color: var(--cx-gold); font-size: 18px; }
.acq-col-head b { display: block; font-size: 13px; color: #fff; } .acq-col-head span { font-size: 15px; font-weight: 800; color: #fff; }
.acq-col ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; flex: 1; }
.acq-col li { display: flex; gap: 8px; align-items: center; padding: 6px; border-radius: 9px; cursor: pointer; border: 1px solid transparent; }
.acq-col li:hover, .acq-col li.on { border-color: rgba(233, 196, 106, .55); background: rgba(233, 196, 106, .06); }
.acq-col li b { display: block; font-size: 12px; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .acq-col li small { font-size: 11px; color: var(--cx-sub); }
.acq-col li > div { min-width: 0; }
.acq-th { flex: none; width: 38px; height: 30px; border-radius: 7px; display: grid; place-items: center; background: linear-gradient(145deg, #1d3a66, #0d2140); color: #8fb6ea; }
.acq-none { color: var(--cx-sub); font-size: 11.5px; cursor: default !important; justify-content: center; }
.acq-all { margin-top: 6px; background: none; border: 0; color: #fff; font: 600 12px inherit; cursor: pointer; display: inline-flex; gap: 5px; align-items: center; justify-content: center; }
.acq-arrow { position: absolute; right: -13px; top: 22px; color: var(--cx-gold); font-size: 13px; z-index: 1; }
.acq-main { grid-template-columns: 1.05fr 1fr 1.15fr; }
.acq-mid { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.acq-prop { display: flex; gap: 12px; }
.acq-photo { flex: none; width: 128px; height: 104px; border-radius: 10px; display: grid; place-items: center; color: #8fb6ea; background: linear-gradient(145deg, #1d3a66, #0b1c38); border: 1px solid var(--cx-line); }
.acq-prop-info h4 { margin: 2px 0 2px; font-size: 17px; color: #fff; display: flex; gap: 6px; align-items: center; } .acq-prop-info p { margin: 0 0 10px; color: var(--cx-sub); font-size: 13px; }
.acq-prop-btns { display: flex; gap: 8px; flex-wrap: wrap; }
.acq-links { display: flex; align-items: center; gap: 10px; margin: 12px 0; }
.acq-links > div { flex: 1; display: flex; gap: 10px; align-items: center; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--cx-line); color: var(--cx-gold); min-width: 0; }
.acq-links span { display: flex; flex-direction: column; min-width: 0; } .acq-links small { color: var(--cx-sub); font-size: 11px; } .acq-links b { color: #fff; font-size: 13px; } .acq-links em { font-style: normal; color: var(--cx-sub); font-size: 12px; }
.acq-fin h5 { margin: 0 0 8px; font-size: 14px; color: #fff; display: flex; gap: 6px; align-items: center; } .acq-fin h5 .hh-icon { color: var(--cx-gold); }
.acq-fin dl { display: grid; grid-template-columns: 1fr auto 1fr auto; gap: 5px 10px; margin: 0 0 10px; font-size: 12.5px; }
.acq-fin dt { color: var(--cx-sub); } .acq-fin dd { margin: 0; text-align: right; font-weight: 700; color: #fff; } .acq-fin .tot { font-weight: 800; color: #fff; padding-top: 4px; border-top: 1px solid var(--cx-line); }
.acq-tl { list-style: none; margin: 0; padding: 0 0 0 14px; border-left: 2px solid var(--cx-line); display: flex; flex-direction: column; gap: 8px; }
.acq-tl li { position: relative; font-size: 12.5px; display: flex; gap: 8px; } .acq-tl b { white-space: nowrap; color: #fff; } .acq-tl span { color: var(--cx-sub); }
.acq-tl i { position: absolute; left: -20px; top: 3px; width: 10px; height: 10px; border-radius: 50%; background: #0b1c38; border: 2px solid #5aa7f0; } .acq-tl i.done { background: #2fd47a; border-color: #2fd47a; }
.acq-ai .cx-list li { font-size: 13px; }
.acq-dd { display: flex; align-items: center; gap: 10px; margin-top: 12px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--cx-line); font-size: 13px; }
.acq-bar { flex: 1; height: 10px; border-radius: 99px; background: rgba(255, 255, 255, .08); overflow: hidden; } .acq-bar i { display: block; height: 100%; background: linear-gradient(90deg, #1d9a55, #2fd47a); border-radius: 99px; }
.acq-actions { display: grid; grid-template-columns: repeat(5, 1fr); gap: 14px; }
.acq-actions .cx-btn { padding: 13px; font-size: 15px; }
.acq-dispo { border-color: rgba(233, 196, 106, .7); }
.acq-notice { margin: 0; padding: 8px 12px; border-radius: 10px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 13px; }
@media (max-width: 1500px) { .acq-main { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .acq-main > :last-child { grid-column: 1 / -1; } .acq-main .cx-table td, .acq-main .cx-table th { padding: 6px 6px; } }
@media (max-width: 1300px) { .acq-board { grid-template-columns: repeat(4, minmax(0, 1fr)); } .acq-arrow { display: none; } }
@media (max-width: 1100px) { .acq-board { grid-template-columns: repeat(2, minmax(0, 1fr)); } .acq-actions { grid-template-columns: 1fr 1fr; } }
.acq-period { width: auto; padding: 5px 10px; font-size: 12.5px; margin-left: 8px; }
.acq-ver td:nth-child(2) { white-space: nowrap; }
.acq-stage { display: block; font-style: normal; font-size: 10.5px; color: #9cc7ff; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.acq-histtabs { margin: 0 0 10px; flex-wrap: wrap; } .acq-histtabs button { font-size: 11.5px; padding: 5px 9px; }
.acq-tl { max-height: 320px; overflow: auto; }
.acq-tl span { display: block; } .acq-kind { font-style: normal; font-weight: 700; color: var(--cx-gold); margin-right: 4px; }
.acq-tl i.offer { background: #e9c46a; border-color: #e9c46a; } .acq-tl i.email, .acq-tl i.text, .acq-tl i.call { border-color: #2fd47a; }
.acq-ver { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
.acq-ver-row { display: grid; grid-template-columns: 56px minmax(0, 1.6fr) minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 6px 4px; border-bottom: 1px solid var(--cx-line); color: #dbe5f5; }
.acq-ver-row.head { font-size: 11px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: var(--cx-sub); }
.acq-ver-row small { display: block; font-size: 10.5px; color: var(--cx-sub); } .acq-ver-row b { color: #fff; }
.acq-ver-none { padding: 8px 4px; font-size: 12.5px; }
.acq-link { cursor: pointer; } .acq-link:hover td { background: rgba(233, 196, 106, .08); }
.acq-modal { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(3, 10, 24, .65); backdrop-filter: blur(3px); }
.acq-form { width: 480px; max-width: 94vw; max-height: 92vh; overflow: auto; display: flex; flex-direction: column; gap: 10px; } .acq-form .cx-head p { margin: 2px 0 0; color: var(--cx-sub); font-size: 12.5px; } .acq-form p { margin: 0; color: #dbe5f5; font-size: 13.5px; }
.acq-two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
@media (max-width: 1300px) { .acq-actions { grid-template-columns: repeat(3, 1fr); } }
</style>
