<template>
  <div class="cx-page dp">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="tag" /></span>
      <div><h1>Dispositions</h1><p>Sell contracted properties, manage buyer offers, assignments, and closing to maximize profits.</p></div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="go('/contracts')"><HhIcon name="plus" /> Add to Disposition</button>
        <button class="cx-btn" @click="go('/acquisitions')"><HhIcon name="upload" /> Import Deal</button>
        <button class="cx-btn" :disabled="!sel || busy" @click="blast"><HhIcon name="megaphone" /> Buyer Blast</button>
        <button class="cx-btn" @click="go('/settings')"><HhIcon name="settings" /> Disp Settings</button>
      </div>
    </div>

    <div class="cx-panel cx-kpis">
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="home" /></span><div><strong>{{ deals.length }}</strong><span>Active Inventory</span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="users" /></span><div><strong>{{ matched.length }}</strong><span>Matched Buyers <small class="cx-up">of {{ buyers.length }} · {{ verified }} POF</small></span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="file" /></span><div><strong>{{ allOffers.length }}</strong><span>Offers Received <small class="cx-up">{{ allOffers.filter(o => o.status === 'Pending').length }} pending</small></span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="coins" /></span><div><strong>{{ deposits.length }}</strong><span>Deposits Pending</span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="barChart" /></span><div><strong>{{ money(sum(deals, 'fee')) }}</strong><span>Projected Assignment Fees</span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="calendar" /></span><div><strong>{{ closings.length }}</strong><span>Scheduled Closings <small class="cx-down">(Next 30 Days)</small></span></div></div>
    </div>

    <div class="cx-panel">
      <div class="cx-head"><span class="cx-ico"><HhIcon name="target" /></span><div><h3>Disposition Pipeline ({{ deals.length }} Deals)</h3></div></div>
      <div class="dp-pipe">
        <button v-for="(st, i) in stages" :key="st.key" class="dp-stage" :class="{ on: stage === st.key, first: i === 0 }" @click="stage = stage === st.key ? '' : st.key; page = 1">
          <HhIcon :name="st.icon" :size="24" /><span><small>{{ st.label }} ({{ st.items.length }})</small><b>{{ money(sum(st.items, 'buyPrice')) }}</b></span>
          <i v-if="i < stages.length - 1"><HhIcon name="chevronRight" /></i>
        </button>
      </div>
    </div>

    <div class="cx-row dp-main">
      <div class="cx-panel light dp-inv">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="layers" /></span><div><h3>Contract Inventory ({{ list.length }})</h3></div></div>
        <input v-model="q" class="cx-input dp-search" placeholder="Search by address, county, status, or buyer…" />
        <div class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>Property</th><th>Contract</th><th>ARV</th><th>Spread</th><th>Status</th></tr></thead>
          <tbody><tr v-for="d in pageRows" :key="d.id" :class="{ on: sel && sel.id === d.id }" @click="sel = d"><td><b>{{ d.address }}</b><small>{{ d.city || d.code }}</small></td><td>{{ money(d.buyPrice) }}</td><td>{{ d.arv ? money(d.arv) : '—' }}</td><td>{{ d.arv ? money(d.arv - d.buyPrice) : '—' }}</td><td><span class="cx-chip" :class="stageOf(d).cls">{{ stageOf(d).label }}</span></td></tr>
            <tr v-if="!pageRows.length"><td colspan="5" class="cx-muted">{{ loaded ? 'No contracts in this stage.' : 'Loading…' }}</td></tr></tbody></table></div>
        <div class="dp-pager"><span>Showing {{ list.length ? (page - 1) * 5 + 1 : 0 }}–{{ Math.min(page * 5, list.length) }} of {{ list.length }}</span><span><button class="cx-btn sm" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" /></button><button class="cx-btn sm" :disabled="page * 5 >= list.length" @click="page++"><HhIcon name="arrowRight" /></button></span></div>
      </div>

      <div class="cx-panel light dp-deal">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="tag" /></span><div><h3>Selected Deal{{ sel ? ': ' + sel.address : '' }}</h3></div></div>
        <div v-if="!sel" class="cx-empty">Select a contract from the inventory.</div>
        <template v-else>
          <div class="dp-prop"><div class="dp-photo"><HhIcon name="home" :size="36" /></div>
            <div><h4>{{ sel.address }}</h4><p>{{ [sel.city, sel.state, sel.zip].filter(Boolean).join(', ') || 'Jacksonville, FL' }}</p><p class="cx-muted">{{ sel.code }} · {{ sel.type || 'PSA' }}</p>
              <button class="cx-btn gold sm" @click="go('/properties')">View in Properties <HhIcon name="arrowUpRight" /></button></div></div>
          <div class="dp-two">
            <div><h5><HhIcon name="coins" /> Deal Financials</h5><dl><dt>Contract Price</dt><dd>{{ money(sel.buyPrice) }}</dd><dt>Asking Price</dt><dd>{{ money(sel.buyPrice + sel.fee) }}</dd><dt>Assignment Spread</dt><dd class="cx-up">{{ money(sel.fee) }}</dd><dt>Best Offer</dt><dd>{{ bestOffer ? money(bestOffer.amount) : 'None yet' }}</dd><dt>Buyer</dt><dd>{{ sel.buyer && sel.buyer !== '—' ? sel.buyer : 'Not chosen' }}</dd><dt>ROI on Spread</dt><dd>{{ sel.buyPrice && sel.fee ? ((sel.fee / sel.buyPrice) * 100).toFixed(1) + '%' : '—' }}</dd></dl></div>
            <div><h5><HhIcon name="info" /> Property Insights</h5><dl><dt>ARV</dt><dd>{{ sel.arv ? money(sel.arv) : '—' }}</dd><dt>Est. Repair</dt><dd>{{ sel.repairs ? money(sel.repairs) : '—' }}</dd><dt>Contract Status</dt><dd>{{ sel.status || stageOf(sel).label }}</dd><dt>Time to Close</dt><dd>{{ sel.closingDate ? daysTo(sel.closingDate) : 'No date' }}</dd><dt>Strategy</dt><dd>{{ sel.arv && sel.repairs && sel.arv - sel.buyPrice - sel.repairs > sel.fee * 2 ? 'Flip or Assign' : 'Assign' }}</dd><dt>Title</dt><dd>{{ sel.titleAgency || 'Not opened' }}</dd><dt>Closing</dt><dd>{{ sel.closingDate ? day(sel.closingDate) : 'Not set' }}</dd></dl></div>
          </div>
        </template>
      </div>

      <div class="dp-col">
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="tag" /></span><div><h3>Buyer Offers &amp; Ranking ({{ offers.length }})</h3></div><div class="cx-head-right"><button class="cx-btn sm gold" :disabled="!sel || busy" @click="of = of ? null : { buyer: '', amount: '', emd: '', closeDays: '', financing: 'Cash' }"><HhIcon :name="of ? 'x' : 'plus'" /> {{ of ? 'Cancel' : 'Record Offer' }}</button></div></div>
          <form v-if="of" class="dp-of" @submit.prevent="addOffer">
            <label>Buyer<input v-model.trim="of.buyer" class="cx-input" list="dp-buyers" required placeholder="Buyer name" /></label><datalist id="dp-buyers"><option v-for="b in buyers" :key="b.id" :value="b.name" /></datalist>
            <label>Offer ($)<input v-model="of.amount" class="cx-input" inputmode="decimal" required /></label>
            <label>EMD ($)<input v-model="of.emd" class="cx-input" inputmode="decimal" /></label>
            <label>Close (days)<input v-model="of.closeDays" class="cx-input" type="number" min="1" /></label>
            <label>Funds<select v-model="of.financing" class="cx-input"><option>Cash</option><option>Hard Money</option><option>Conventional</option><option>Other</option></select></label>
            <button class="cx-btn gold sm" :disabled="busy"><HhIcon name="save" /> Save</button>
          </form>
          <div class="cx-table-wrap"><table class="cx-table light dp-bt"><colgroup><col style="width:26px"><col><col style="width:21%"><col style="width:17%"><col style="width:20%"><col style="width:58px"></colgroup><thead><tr><th>#</th><th>Buyer</th><th>Offer</th><th>EMD</th><th>Status</th><th></th></tr></thead>
            <tbody><tr v-for="(o, i) in offers" :key="o.id"><td><b class="dp-rank" :title="['Best offer', '2nd choice', 'Backup'][i] || ''">{{ i + 1 }}</b></td><td><b>{{ o.buyer }}</b><small>{{ [o.financing, o.closeDays ? o.closeDays + ' days' : ''].filter(Boolean).join(' · ') }}</small></td><td>{{ money(o.amount) }}</td><td>{{ o.emd ? money(o.emd) : '—' }}</td>
              <td><span class="cx-chip" :class="{ Accepted: 'green', Declined: 'gray', Withdrawn: 'gray', Countered: 'blue' }[o.status] || 'yellow'">{{ o.status }}</span></td>
              <td><select class="dp-ofact" :disabled="busy" title="Change status" :value="''" @change="offerStatus(o, $event.target.value); $event.target.value = ''"><option value="" disabled>⋯</option><option v-for="st in ['Accepted', 'Countered', 'Declined', 'Withdrawn', 'Pending']" :key="st" :value="st">{{ st }}</option><option value="delete">Delete</option></select></td></tr>
              <tr v-if="!offers.length"><td colspan="6" class="cx-muted">{{ sel ? 'No buyer offers recorded for this deal yet.' : 'Select a deal.' }}</td></tr></tbody></table></div>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3 ref="matchHead">Matched Buyers ({{ matched.length }})</h3></div></div>
          <div class="cx-table-wrap"><table class="cx-table light dp-bt"><colgroup><col style="width:26px"><col><col style="width:26%"><col style="width:34px"><col style="width:66px"></colgroup><thead><tr><th>#</th><th>Buyer</th><th>Range</th><th>POF</th><th></th></tr></thead>
            <tbody><tr v-for="(b, i) in matched.slice(0, 5)" :key="b.id"><td><b class="dp-rank">{{ i + 1 }}</b></td><td><b>{{ b.name }}</b><small>{{ b.email || b.phone }}</small></td><td>{{ range(b) }}</td><td><HhIcon :name="b.pofVerified ? 'checkCircle' : 'dot'" :class="b.pofVerified ? 'cx-up' : 'cx-muted'" /></td>
              <td><button class="cx-btn sm" :class="{ green: sel && sel.buyer === b.name }" :disabled="!sel || busy" @click="chooseBuyer(b)">{{ sel && sel.buyer === b.name ? 'Chosen' : 'Choose' }}</button></td></tr>
              <tr v-if="!matched.length"><td colspan="5" class="cx-muted">No buyers match these filters.</td></tr></tbody></table></div>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="filter" /></span><div><h3>Buyer Matching Filters</h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="mf = { type: '', pof: '', min: '', area: '', entity: '', close: '' }">Reset</button></div></div>
          <div class="dp-filters">
            <label>Buyer type<select v-model="mf.type" class="cx-input"><option value="">All types</option><option v-for="t in buyerTypes" :key="t">{{ t }}</option></select></label>
            <label>Funding<select v-model="mf.pof" class="cx-input"><option value="">All</option><option value="1">Proof of funds verified</option></select></label>
            <label>Min offer ($)<input v-model.number="mf.min" type="number" min="0" class="cx-input" placeholder="Any amount" /></label>
            <label title="Buyers whose recorded offers close within this time">Close by<select v-model="mf.close" class="cx-input"><option value="">Any time</option><option v-for="n in [7, 14, 21, 30, 45]" :key="n" :value="n">{{ n }} days</option></select></label>
            <label>Entity<select v-model="mf.entity" class="cx-input"><option value="">All</option><option value="company">Company / LLC</option><option value="person">Individual</option></select></label>
            <label>Area or ZIP<input v-model.trim="mf.area" class="cx-input" :placeholder="sel && sel.zip ? 'e.g. ' + sel.zip : 'e.g. 32209'" /></label>
            <button class="cx-btn gold dp-find" @click="$refs.matchHead && $refs.matchHead.scrollIntoView({ behavior: 'smooth', block: 'center' })"><HhIcon name="search" /> Find Matching Buyers ({{ matched.length }})</button>
          </div>
        </div>
      </div>

      <div class="cx-panel light dp-ready">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="checkCircle" /></span><div><h3>Closing Readiness</h3></div><div class="cx-head-right"><span class="cx-chip green">{{ readyPct }}%</span></div></div>
        <ul class="dp-check"><li v-for="m in readiness" :key="m.name"><HhIcon :name="m.completed ? 'checkSquare' : 'dot'" :class="m.completed ? 'cx-up' : 'cx-muted'" /><span>{{ m.name }}</span><em :class="m.completed ? 'cx-up' : ''">{{ m.detail || (m.completed ? 'Complete' : 'Pending') }}</em></li>
          <li v-if="!readiness.length" class="cx-muted">Select a contract to see its closing checklist.</li></ul>
        <div class="dp-next"><b>Next Action:</b><span>{{ nextAction }}</span></div>
      </div>
    </div>

    <div v-if="compare" class="dp-modal" @click.self="compare = false">
      <div class="cx-panel light dp-cmp">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="barChart" /></span><div><h3>Compare Offers – {{ sel.address }}</h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="compare = false"><HhIcon name="x" /></button></div></div>
        <div v-if="!offers.length" class="cx-empty">No offers recorded on this deal yet. Use Record Offer in Buyer Offers &amp; Ranking.</div>
        <table v-else class="cx-table light"><thead><tr><th>Rank</th><th>Buyer</th><th>Offer</th><th>Spread over contract</th><th>EMD</th><th>Close</th><th>Funds</th><th>Status</th></tr></thead>
          <tbody><tr v-for="(o, i) in offers" :key="'c' + o.id" :class="{ on: i === 0 }"><td>{{ ['Best offer', '2nd choice', 'Backup'][i] || '#' + (i + 1) }}</td><td><b>{{ o.buyer }}</b></td><td>{{ money(o.amount) }}</td><td :class="o.amount - sel.buyPrice > 0 ? 'cx-up' : 'cx-down'">{{ money(o.amount - sel.buyPrice) }}</td><td>{{ o.emd ? money(o.emd) : '—' }}</td><td>{{ o.closeDays ? o.closeDays + ' days' : '—' }}</td><td>{{ o.financing || '—' }}</td><td>{{ o.status }}</td></tr></tbody></table>
      </div>
    </div>
    <p v-if="notice" class="dp-notice">{{ notice }}</p>
    <div class="dp-actions">
      <button class="cx-btn gold" @click="go('/document-center')"><HhIcon name="layers" /> Build Buyer Package</button>
      <button class="cx-btn blue" :disabled="!sel || busy" @click="blast"><HhIcon name="send" /> Send to Buyers</button>
      <button class="cx-btn" :disabled="!sel" :title="offers.length ? 'Compare the offers on this deal side by side' : 'No offers recorded on this deal yet'" @click="compare = true"><HhIcon name="barChart" /> Compare Offers</button>
      <button class="cx-btn gold" @click="go('/contracts')"><HhIcon name="fileSign" /> Create Assignment</button>
    </div>
  </div>
</template>

<script>
export default {
  name: 'DispositionsClientView',
  emits: ['navigate'],
  data: () => ({ deals: [], contracts: [], buyers: [], loaded: false, sel: null, stage: '', q: '', page: 1, mf: { type: '', pof: '', min: '', area: '', entity: '', close: '' }, notice: '', busy: false, of: null, compare: false }),
  computed: {
    stages() {
      const D = this.deals, has = d => d.buyer && d.buyer !== '—';
      return [
        { key: 'ready', label: 'Ready to Market', icon: 'checkCircle', cls: 'green', items: D.filter(d => d.milestoneIndex >= 4 && d.milestoneIndex <= 7) },
        { key: 'marketed', label: 'Marketed', icon: 'calendar', cls: 'blue', items: D.filter(d => d.milestoneIndex === 8 && !has(d)) },
        { key: 'offers', label: 'Buyer Offers', icon: 'tag', cls: 'yellow', items: D.filter(d => d.milestoneIndex === 8 && has(d)) },
        { key: 'selected', label: 'Buyer Selected', icon: 'users', cls: 'purple', items: D.filter(d => d.milestoneIndex === 9) },
        { key: 'assigned', label: 'Assignment Signed', icon: 'send', cls: 'purple', items: D.filter(d => d.milestoneIndex === 10 && !d.closingDate) },
        { key: 'clear', label: 'Clear to Close', icon: 'checkSquare', cls: 'blue', items: D.filter(d => d.milestoneIndex === 10 && d.closingDate) },
        { key: 'closed', label: 'Closed', icon: 'handshake', cls: 'gray', items: D.filter(d => d.milestoneIndex >= 11) }
      ];
    },
    list() {
      const q = this.q.trim().toLowerCase(), base = this.stage ? (this.stages.find(s => s.key === this.stage) || { items: [] }).items : this.deals;
      return base.filter(d => !q || [d.address, d.city, d.county, d.status, d.buyer, d.code].join(' ').toLowerCase().includes(q));
    },
    pageRows() { return this.list.slice((this.page - 1) * 5, this.page * 5); },
    verified() { return this.buyers.filter(b => b.pofVerified).length; },
    withBuyer() { return this.deals.filter(d => d.buyer && d.buyer !== '—'); },
    deposits() { return this.deals.filter(d => d.milestoneIndex >= 4 && d.milestoneIndex < 11 && !(d.steps && d.steps.emd)); },
    closings() { const n = Date.now(); return this.deals.filter(d => d.closingDate && new Date(d.closingDate) >= n - 864e5 && new Date(d.closingDate) <= n + 30 * 864e5); },
    buyerTypes() { return [...new Set(this.buyers.map(b => b.types).filter(Boolean))]; },
    matched() {
      const s = this.sel, f = this.mf;
      return this.buyers.filter(b => (!f.type || b.types === f.type) && (!f.pof || b.pofVerified) && (!f.close || (this.closeSpeed[String(b.name).trim().toLowerCase()] || Infinity) <= f.close) && (!f.entity || (f.entity === 'company') === Boolean(b.company)) && (!f.min || !b.max || b.max >= f.min) && (!f.area || (b.zips || []).some(z => String(z).startsWith(f.area)) || String(b.location || '').toLowerCase().includes(f.area.toLowerCase()))
        && (!s || !s.buyPrice || ((!b.min || b.min <= s.buyPrice + s.fee) && (!b.max || b.max >= s.buyPrice))))
        .sort((a, b) => (b.pofVerified - a.pofVerified) || (s && s.zip && (b.zips || []).includes(s.zip)) - (s && s.zip && (a.zips || []).includes(s.zip)));
    },
    offers() { return ((this.sel && this.sel.offers) || []).slice().sort((a, b) => (a.status === 'Declined' || a.status === 'Withdrawn') - (b.status === 'Declined' || b.status === 'Withdrawn') || b.amount - a.amount); },
    closeSpeed() { const m = {}; this.allOffers.forEach(o => { const k = String(o.buyer || '').trim().toLowerCase(), n = Number(o.closeDays); if (k && n > 0) m[k] = Math.min(m[k] || Infinity, n); }); return m; },
    allOffers() { return this.deals.flatMap(d => d.offers || []); },
    bestOffer() { return this.offers.find(o => o.status !== 'Declined' && o.status !== 'Withdrawn') || null; },
    readiness() { const c = this.sel && this.contracts.find(x => x.id === this.sel.id); return (c && c.milestones) || []; },
    readyPct() { const r = this.readiness; return r.length ? Math.round((r.filter(m => m.completed).length / r.length) * 100) : 0; },
    nextAction() { const n = this.readiness.find(m => !m.completed); if (!this.sel) return '—'; if (this.sel.milestoneIndex >= 11) return 'Closed'; const c = this.contracts.find(x => x.id === this.sel.id); return c && c.readyToClose ? 'Ready to close' : !n ? '—' : !(this.sel.buyer && this.sel.buyer !== '—') && n.key === 'assignment' ? 'Choose the buyer' : n.key === 'closing_date' ? 'Set the closing date' : n.name; }
  },
  async mounted() { await this.load(); },
  methods: {
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [d, c, b] = await Promise.all([J('/api/v1/deal-funnel'), J('/api/v1/contracts'), J('/api/v1/cash-buyers')]);
      this.deals = ((d && d.milestones) || []).flatMap(m => m.deals || []).filter(x => x.milestoneIndex >= 4).map(x => ({ ...x, buyPrice: Number(x.buyPrice) || 0, fee: Number(x.fee) || 0, arv: Number(x.arv) || 0, repairs: Number(x.repairs) || 0 }));
      this.contracts = (c && c.contracts) || []; this.buyers = (b && b.buyers) || [];
      this.loaded = true;
      this.sel = (this.sel && this.deals.find(x => x.id === this.sel.id)) || this.deals[0] || null;
    },
    go(p) { this.$emit('navigate', p); },
    stageOf(d) { return this.stages.find(s => s.items.includes(d)) || { label: d.status || 'Under Contract', cls: 'gray' }; },
    sum(l, k) { return l.reduce((a, x) => a + (Number(x[k]) || 0), 0); },
    money(n) { n = Number(n) || 0; if (!n) return '$0'; return n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US'); },
    day(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); },
    daysTo(v) { const n = Math.ceil((new Date(v + 'T12:00:00') - Date.now()) / 864e5); return n > 0 ? n + ' days' : n === 0 ? 'Today' : Math.abs(n) + ' days ago'; },
    range(b) { return b.min || b.max ? (b.min ? this.money(b.min) : '$0') + '–' + (b.max ? this.money(b.max) : 'any') : 'Any'; },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { const r = await fn(); this.notice = typeof ok === 'function' ? ok(r) : ok; await this.load(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    chooseBuyer(b) { const s = this.sel; if (!window.confirm('Choose ' + b.name + ' as the buyer for ' + s.address + '?')) return; this.run(() => this.call('/api/v1/contracts/' + encodeURIComponent(s.id), 'PATCH', { buyer: b.name, status: 'Buyer Selected' }), b.name + ' chosen as buyer.'); },
    addOffer() {
      const s = this.sel, f = this.of, b = this.buyers.find(x => x.name === f.buyer);
      this.run(async () => { await this.call('/api/v1/deal-funnel/deals/' + encodeURIComponent(s.id) + '/offers', 'POST', { ...f, buyerId: b ? b.id : null }); this.of = null; }, 'Offer from ' + f.buyer + ' recorded.');
    },
    offerStatus(o, st) {
      if (!st) return;
      const base = '/api/v1/deal-funnel/deals/' + encodeURIComponent(this.sel.id) + '/offers/' + encodeURIComponent(o.id);
      if (st === 'delete') { if (window.confirm('Delete the offer from ' + o.buyer + '?')) this.run(() => this.call(base, 'DELETE'), 'Offer deleted.'); return; }
      if (st === 'Accepted' && !window.confirm('Accept ' + o.buyer + "'s offer of " + this.money(o.amount) + ' and choose them as the buyer?')) return;
      this.run(async () => {
        await this.call(base, 'PATCH', { status: st });
        if (st === 'Accepted') await this.call('/api/v1/contracts/' + encodeURIComponent(this.sel.id), 'PATCH', { buyer: o.buyer, status: 'Buyer Selected' });
      }, st === 'Accepted' ? o.buyer + ' accepted and chosen as buyer.' : 'Offer marked ' + st + '.');
    },
    blast() {
      const s = this.sel, ids = this.matched.filter(b => b.email).map(b => b.id);
      if (!ids.length) { this.notice = 'None of the matched buyers has an email address.'; return; }
      if (!window.confirm('Email this deal (' + s.address + ') to ' + ids.length + ' matched buyer(s)?')) return;
      this.run(() => this.call('/api/v1/dispositions/blast', 'POST', { address: s.address, price: s.buyPrice + s.fee, fee: s.fee, buyerIds: ids }), r => 'Deal emailed: ' + ((r.results || []).filter(x => x.outcome === 'SENT').length) + ' sent, ' + ((r.results || []).filter(x => x.outcome !== 'SENT').length) + ' not sent.');
    }
  }
};
</script>

<style scoped>
.dp-pipe { display: grid; grid-template-columns: repeat(7, 1fr); gap: 16px; }
.dp-stage { position: relative; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--cx-line); background: rgba(8, 22, 46, .8); color: #fff; cursor: pointer; text-align: left; transition: border-color .15s; }
.dp-stage .hh-icon { color: var(--cx-gold); } .dp-stage span { display: flex; flex-direction: column; min-width: 0; } .dp-stage small { font-size: 11.5px; color: var(--cx-sub); white-space: nowrap; } .dp-stage b { font-size: 15px; }
.dp-stage:hover { border-color: rgba(233, 196, 106, .6); }
.dp-stage.first { background: linear-gradient(180deg, #1c8a4c, #11683a); border-color: rgba(80, 220, 140, .5); } .dp-stage.first .hh-icon, .dp-stage.first small { color: #e6fff0; }
.dp-stage.on { border-color: #e9c46a; box-shadow: 0 0 0 1px #e9c46a inset; }
.dp-stage > i { position: absolute; right: -15px; top: 50%; transform: translateY(-50%); color: var(--cx-gold); font-size: 13px; }
.dp-main { grid-template-columns: 1.15fr 1fr; }
.dp-col { display: grid; grid-template-columns: 1fr; align-items: start; gap: 12px; min-width: 0; }
.dp-search { margin-bottom: 8px; background: #fff; color: #13213a; border-color: #c9d5e8; }
.dp-inv td b, .dp-col td b { display: block; font-size: 12.5px; } .dp-inv td small, .dp-col td small { color: #5b6b86; font-size: 11px; }
.dp-inv tbody tr { cursor: pointer; } .dp-inv tbody tr.on td { background: #fff6dc; }
.dp-pager { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; color: #4a5a75; font-size: 12px; } .dp-pager span { display: flex; gap: 6px; }
.dp-prop { display: flex; gap: 12px; } .dp-prop h4 { margin: 0; font-size: 17px; color: #0c1a33; } .dp-prop p { margin: 2px 0 6px; color: #33445e; font-size: 12.5px; }
.dp-photo { flex: none; width: 120px; height: 96px; border-radius: 10px; display: grid; place-items: center; background: linear-gradient(145deg, #dfe8f6, #c4d3ea); color: #2c4c7c; }
.dp-two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }
.dp-two h5 { margin: 0 0 6px; font-size: 13px; color: #0c1a33; display: flex; gap: 6px; align-items: center; } .dp-two h5 .hh-icon { color: #b8861b; }
.dp-two dl { display: grid; grid-template-columns: 1fr auto; gap: 4px 8px; margin: 0; font-size: 12px; } .dp-two dt { color: #4a5a75; } .dp-two dd { margin: 0; text-align: right; font-weight: 700; color: #0c1a33; }
.dp-rank { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: #1d5ead; color: #fff; font-size: 11px; }
.dp-filters { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .dp-filters label { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; font-weight: 700; color: #4a5a75; min-width: 0; } .dp-filters .dp-find { grid-column: 1 / -1; } .dp-filters .cx-input { background: #fff; color: #13213a; border-color: #c9d5e8; }
.dp-check { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.dp-check li { display: flex; gap: 8px; align-items: center; font-size: 13px; color: #13213a; } .dp-check em { margin-left: auto; font-style: normal; font-size: 12px; font-weight: 700; color: #5b6b86; }
.dp-next { display: flex; gap: 8px; align-items: center; margin-top: 12px; padding: 10px 12px; border-radius: 10px; background: linear-gradient(90deg, #0e2c58, #17407a); color: #fff; font-size: 13px; } .dp-next b { color: var(--cx-gold); }
.dp-actions { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; } .dp-actions .cx-btn { padding: 13px; font-size: 15px; }
.dp-notice { margin: 0; padding: 8px 12px; border-radius: 10px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 13px; }
@media (max-width: 1350px) { .dp-pipe { grid-template-columns: repeat(4, 1fr); } .dp-stage > i { display: none; } .dp-main { grid-template-columns: 1fr 1fr; } }
.dp-bt { table-layout: fixed; width: 100%; } .dp-bt td, .dp-bt th { padding: 6px 4px; overflow: hidden; text-overflow: ellipsis; } .dp-bt td small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .dp-bt td b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .dp-bt .dp-rank { display: inline-grid; } .dp-bt .cx-btn { padding: 5px 8px; }
.dp-of { display: grid; grid-template-columns: 1.4fr 1fr 1fr .8fr 1fr auto; gap: 6px; align-items: end; padding: 0 0 10px; } .dp-of label { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; font-weight: 700; color: #33445e; min-width: 0; } .dp-of .cx-input { min-width: 0; padding: 6px 8px; font-size: 12.5px; }
.dp-ofact { width: 100%; padding: 4px; border-radius: 6px; border: 1px solid #c9d5e8; background: #fff; font-size: 12px; cursor: pointer; }
.dp-modal { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; background: rgba(3, 10, 24, .65); backdrop-filter: blur(3px); }
.dp-cmp { width: min(900px, 94vw); max-height: 88vh; overflow: auto; } .dp-cmp tr.on td { background: #fff6dc; }
</style>
