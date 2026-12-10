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
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="users" /></span><div><strong>{{ buyers.length }}</strong><span>Cash Buyers <small class="cx-up">{{ verified }} POF verified</small></span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="file" /></span><div><strong>{{ withBuyer.length }}</strong><span>Buyers Chosen</span></div></div>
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
            <div><h5><HhIcon name="coins" /> Deal Financials</h5><dl><dt>Contract Price</dt><dd>{{ money(sel.buyPrice) }}</dd><dt>Asking Price</dt><dd>{{ money(sel.buyPrice + sel.fee) }}</dd><dt>Assignment Fee</dt><dd class="cx-up">{{ money(sel.fee) }}</dd><dt>Buyer</dt><dd>{{ sel.buyer && sel.buyer !== '—' ? sel.buyer : 'Not chosen' }}</dd><dt>ROI on Spread</dt><dd>{{ sel.buyPrice && sel.fee ? ((sel.fee / sel.buyPrice) * 100).toFixed(1) + '%' : '—' }}</dd></dl></div>
            <div><h5><HhIcon name="info" /> Property Insights</h5><dl><dt>ARV</dt><dd>{{ sel.arv ? money(sel.arv) : '—' }}</dd><dt>Est. Repair</dt><dd>{{ sel.repairs ? money(sel.repairs) : '—' }}</dd><dt>Status</dt><dd>{{ sel.status || stageOf(sel).label }}</dd><dt>Title</dt><dd>{{ sel.titleAgency || 'Not opened' }}</dd><dt>Closing</dt><dd>{{ sel.closingDate ? day(sel.closingDate) : 'Not set' }}</dd></dl></div>
          </div>
        </template>
      </div>

      <div class="dp-col">
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3>Buyer Matches &amp; Ranking ({{ matched.length }})</h3></div></div>
          <div class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>#</th><th>Buyer</th><th>Range</th><th>POF</th><th></th></tr></thead>
            <tbody><tr v-for="(b, i) in matched.slice(0, 5)" :key="b.id"><td><b class="dp-rank">{{ i + 1 }}</b></td><td><b>{{ b.name }}</b><small>{{ b.email || b.phone }}</small></td><td>{{ range(b) }}</td><td><HhIcon :name="b.pofVerified ? 'checkCircle' : 'dot'" :class="b.pofVerified ? 'cx-up' : 'cx-muted'" /></td>
              <td><button class="cx-btn sm" :class="{ green: sel && sel.buyer === b.name }" :disabled="!sel || busy" @click="chooseBuyer(b)">{{ sel && sel.buyer === b.name ? 'Chosen' : 'Choose' }}</button></td></tr>
              <tr v-if="!matched.length"><td colspan="5" class="cx-muted">No buyers match these filters.</td></tr></tbody></table></div>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="filter" /></span><div><h3>Buyer Matching Filters</h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="mf = { type: '', pof: '', min: '' }">Reset</button></div></div>
          <div class="dp-filters">
            <select v-model="mf.type" class="cx-input"><option value="">Buyer Type: All</option><option v-for="t in buyerTypes" :key="t">{{ t }}</option></select>
            <select v-model="mf.pof" class="cx-input"><option value="">Funding: All</option><option value="1">POF verified</option></select>
            <input v-model.number="mf.min" type="number" class="cx-input" placeholder="Min budget ($)" />
            <button class="cx-btn gold" @click="go('/cash-buyers')"><HhIcon name="search" /> All Buyers</button>
          </div>
        </div>
      </div>

      <div class="cx-panel light dp-ready">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="checkCircle" /></span><div><h3>Closing Readiness</h3></div><div class="cx-head-right"><span class="cx-chip green">{{ readyPct }}%</span></div></div>
        <ul class="dp-check"><li v-for="m in readiness" :key="m.name"><HhIcon :name="m.completed ? 'checkSquare' : 'dot'" :class="m.completed ? 'cx-up' : 'cx-muted'" /><span>{{ m.name }}</span><em :class="m.completed ? 'cx-up' : ''">{{ m.completed ? (m.detail || 'Complete') : 'Pending' }}</em></li>
          <li v-if="!readiness.length" class="cx-muted">Select a contract to see its closing checklist.</li></ul>
        <div class="dp-next"><b>Next Action:</b><span>{{ nextAction }}</span></div>
      </div>
    </div>

    <p v-if="notice" class="dp-notice">{{ notice }}</p>
    <div class="dp-actions">
      <button class="cx-btn gold" @click="go('/document-center')"><HhIcon name="layers" /> Build Buyer Package</button>
      <button class="cx-btn blue" :disabled="!sel || busy" @click="blast"><HhIcon name="send" /> Send to Buyers</button>
      <button class="cx-btn" @click="go('/cash-buyers')"><HhIcon name="barChart" /> Compare Buyers</button>
      <button class="cx-btn gold" @click="go('/contracts')"><HhIcon name="fileSign" /> Create Assignment</button>
    </div>
  </div>
</template>

<script>
export default {
  name: 'DispositionsClientView',
  emits: ['navigate'],
  data: () => ({ deals: [], contracts: [], buyers: [], loaded: false, sel: null, stage: '', q: '', page: 1, mf: { type: '', pof: '', min: '' }, notice: '', busy: false }),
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
    deposits() { return this.deals.filter(d => d.milestoneIndex >= 4 && d.milestoneIndex < 6); },
    closings() { const n = Date.now(); return this.deals.filter(d => d.closingDate && new Date(d.closingDate) >= n - 864e5 && new Date(d.closingDate) <= n + 30 * 864e5); },
    buyerTypes() { return [...new Set(this.buyers.map(b => b.types).filter(Boolean))]; },
    matched() {
      const s = this.sel, f = this.mf;
      return this.buyers.filter(b => (!f.type || b.types === f.type) && (!f.pof || b.pofVerified) && (!f.min || !b.max || b.max >= f.min)
        && (!s || !s.buyPrice || ((!b.min || b.min <= s.buyPrice + s.fee) && (!b.max || b.max >= s.buyPrice))))
        .sort((a, b) => (b.pofVerified - a.pofVerified) || (s && s.zip && (b.zips || []).includes(s.zip)) - (s && s.zip && (a.zips || []).includes(s.zip)));
    },
    readiness() { const c = this.sel && this.contracts.find(x => x.id === this.sel.id); return (c && c.milestones) || []; },
    readyPct() { const r = this.readiness; return r.length ? Math.round((r.filter(m => m.completed).length / r.length) * 100) : 0; },
    nextAction() { const n = this.readiness.find(m => !m.completed); return n ? n.name : this.sel ? 'Ready to close' : '—'; }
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
    range(b) { return b.min || b.max ? (b.min ? this.money(b.min) : '$0') + '–' + (b.max ? this.money(b.max) : 'any') : 'Any'; },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { const r = await fn(); this.notice = typeof ok === 'function' ? ok(r) : ok; await this.load(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    chooseBuyer(b) { const s = this.sel; if (!window.confirm('Choose ' + b.name + ' as the buyer for ' + s.address + '?')) return; this.run(() => this.call('/api/v1/contracts/' + encodeURIComponent(s.id), 'PATCH', { buyer: b.name, status: 'Buyer Selected' }), b.name + ' chosen as buyer.'); },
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
.dp-col { display: grid; grid-template-columns: 1.3fr 1fr; align-items: start; gap: 12px; min-width: 0; }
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
.dp-filters { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .dp-filters .cx-input { background: #fff; color: #13213a; border-color: #c9d5e8; }
.dp-check { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.dp-check li { display: flex; gap: 8px; align-items: center; font-size: 13px; color: #13213a; } .dp-check em { margin-left: auto; font-style: normal; font-size: 12px; font-weight: 700; color: #5b6b86; }
.dp-next { display: flex; gap: 8px; align-items: center; margin-top: 12px; padding: 10px 12px; border-radius: 10px; background: linear-gradient(90deg, #0e2c58, #17407a); color: #fff; font-size: 13px; } .dp-next b { color: var(--cx-gold); }
.dp-actions { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; } .dp-actions .cx-btn { padding: 13px; font-size: 15px; }
.dp-notice { margin: 0; padding: 8px 12px; border-radius: 10px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 13px; }
@media (max-width: 1350px) { .dp-pipe { grid-template-columns: repeat(4, 1fr); } .dp-stage > i { display: none; } .dp-main { grid-template-columns: 1fr 1fr; } }
</style>
