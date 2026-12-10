<template>
  <div class="cx-page cn">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="fileSign" /></span>
      <div><h1>Contracts</h1><p>Agreement management &amp; execution center</p></div>
      <div class="cn-motto">Track <i></i> Execute <i></i> Close</div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="showNew = !showNew"><HhIcon name="plus" /> New Contract</button>
        <button class="cx-btn gold" @click="go('/document-center')"><HhIcon name="upload" /> Import</button>
        <button class="cx-btn gold" @click="go('/document-center')"><HhIcon name="list" /> Templates</button>
      </div>
    </div>

    <form v-if="showNew" class="cx-panel cn-new" @submit.prevent="create">
      <label class="cx-field">Property address<input v-model="nf.address" required placeholder="1234 Oakridge Ave" /></label>
      <label class="cx-field">City<input v-model="nf.city" placeholder="Jacksonville" /></label>
      <label class="cx-field">Contract type<select v-model="nf.type"><option>PSA</option><option>Assignment</option><option>Lease Option</option><option>Owner Finance</option><option>Subject-To</option></select></label>
      <label class="cx-field">Seller<input v-model="nf.seller" required /></label>
      <label class="cx-field">Purchase price ($)<input v-model.number="nf.buyPrice" type="number" min="0" /></label>
      <label class="cx-field">Closing date<input v-model="nf.closingDate" type="date" /></label>
      <button class="cx-btn gold" :disabled="busy"><HhIcon name="save" /> Save Contract</button>
    </form>

    <div class="cn-kpis">
      <div class="cn-kpi hi"><HhIcon name="layers" :size="34" /><div><span>Active Agreements</span><strong>{{ active.length }}</strong></div></div>
      <div class="cn-kpi"><HhIcon name="pen" :size="34" /><div><span>Awaiting Signatures</span><strong>{{ awaiting.length }}</strong></div></div>
      <div class="cn-kpi"><HhIcon name="calendar" :size="34" /><div><span>Closing This Week</span><strong>{{ dueWeek.length }}</strong></div></div>
      <div class="cn-kpi"><HhIcon name="alert" :size="34" /><div><span>At Risk / Past Due</span><strong>{{ atRisk.length }}</strong></div></div>
    </div>

    <div class="cx-panel cn-filters">
      <label class="cn-search"><HhIcon name="search" /><input v-model="q" placeholder="Search by property, party, contract type, or code…" /></label>
      <select v-model="fType" class="cx-input"><option value="">All Contract Types</option><option v-for="t in types" :key="t">{{ t }}</option></select>
      <select v-model="fStatus" class="cx-input"><option value="">All Statuses</option><option v-for="s in statuses" :key="s">{{ s }}</option></select>
      <button class="cx-btn" @click="q = ''; fType = ''; fStatus = ''"><HhIcon name="refresh" /> Reset</button>
    </div>

    <div class="cn-grid">
      <div class="cx-panel light cn-table">
        <div class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>Property / Deal</th><th>Contract Type</th><th>Status</th><th>Price</th><th>Closing Date</th><th>Parties</th></tr></thead>
          <tbody><tr v-for="c in pageRows" :key="c.id" :class="{ on: sel && sel.id === c.id }" @click="sel = c">
            <td><div class="cn-prop"><span><HhIcon name="home" /></span><div><b>{{ c.address }}</b><small>{{ [c.city, c.state].filter(Boolean).join(', ') || c.code }}</small></div></div></td>
            <td><span class="cn-type">{{ c.type || 'PSA' }}</span></td>
            <td><span class="cx-chip" :class="statusCls(c)"><HhIcon :name="statusIcon(c)" /> {{ c.status }}</span></td>
            <td>{{ money(c.buyPrice) }}</td><td>{{ c.closingDate ? day(c.closingDate) : '—' }}</td><td class="cn-parties">{{ c.seller }}<small>{{ c.buyer && c.buyer !== '—' ? '→ ' + c.buyer : 'No buyer yet' }}</small></td></tr>
            <tr v-if="!pageRows.length"><td colspan="6" class="cx-muted">{{ loaded ? 'No contracts match.' : 'Loading contracts…' }}</td></tr></tbody></table></div>
        <div class="cn-foot"><span>Showing {{ filtered.length ? (page - 1) * 5 + 1 : 0 }}–{{ Math.min(page * 5, filtered.length) }} of {{ filtered.length }} contracts</span><span><button class="cx-btn sm" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" /></button> <button class="cx-btn sm" :disabled="page * 5 >= filtered.length" @click="page++"><HhIcon name="arrowRight" /></button></span></div>
      </div>

      <div class="cx-panel cn-detail">
        <div v-if="!sel" class="cx-empty">Select a contract.</div>
        <template v-else>
          <div class="cn-top"><span class="cn-photo"><HhIcon name="home" :size="30" /></span><div><h2>{{ sel.address }}</h2><p>{{ [sel.city, sel.state, sel.zip].filter(Boolean).join(', ') || sel.code }}</p>
            <div class="cn-badges"><span class="cn-pill">{{ typeName(sel.type) }}</span><span class="cx-chip" :class="statusCls(sel)"><HhIcon :name="statusIcon(sel)" /> {{ sel.status }}</span></div></div></div>
          <h4><HhIcon name="pen" /> Signature Status</h4>
          <ul class="cn-sig"><li><HhIcon :name="sel.milestoneIndex >= 4 ? 'checkCircle' : 'clock'" :class="sel.milestoneIndex >= 4 ? 'cx-up' : 'cx-gold'" /> Seller signature <em>{{ sel.milestoneIndex >= 4 ? 'Signed' : 'Pending' }}</em></li>
            <li><HhIcon :name="sel.milestoneIndex >= 10 ? 'checkCircle' : 'clock'" :class="sel.milestoneIndex >= 10 ? 'cx-up' : 'cx-gold'" /> Buyer / assignee signature <em>{{ sel.milestoneIndex >= 10 ? 'Signed' : sel.buyer && sel.buyer !== '—' ? 'Pending' : 'No buyer yet' }}</em></li></ul>
          <h4><HhIcon name="file" /> Key Terms</h4>
          <dl class="cn-terms"><dt>Purchase Price</dt><dd>{{ money(sel.buyPrice) }}</dd><dt>Assignment Fee</dt><dd>{{ money(sel.fee) }}</dd><dt>Title Agency</dt><dd>{{ sel.titleAgency || '—' }}</dd><dt>Closing Date</dt><dd>{{ sel.closingDate ? day(sel.closingDate) : 'Not set' }}</dd></dl>
          <h4><HhIcon name="checkSquare" /> Milestones</h4>
          <ul class="cn-ms"><li v-for="(m, i) in sel.milestones || []" :key="m.name"><button :disabled="busy || i === 0" :title="i === 0 ? 'Executed contract' : 'Mark ' + (m.completed ? 'not done' : 'done')" @click="toggleMs(i, m)"><HhIcon :name="m.completed ? 'checkSquare' : 'dot'" :class="m.completed ? 'cx-up' : 'cx-muted'" /></button>{{ m.name }}</li></ul>
          <div class="cn-btns"><button class="cx-btn" @click="go('/document-center')"><HhIcon name="file" /> View Agreement</button><button class="cx-btn" @click="go('/document-center')"><HhIcon name="folder" /> Documents ({{ (sel.docs || []).length }})</button><button class="cx-btn" @click="go('/acquisitions')"><HhIcon name="clock" /> Activity</button></div>
        </template>
      </div>
    </div>

    <p v-if="notice" class="cn-notice">{{ notice }}</p>
    <div class="cx-panel cn-actions">
      <button class="cx-btn gold" disabled title="Needs an e-signature account (DocuSign or Dropbox Sign) – waiting on the client"><HhIcon name="pen" /> Send for Signature</button>
      <button class="cx-btn" @click="go('/document-center')"><HhIcon name="plus" /> Add Addendum</button>
      <button class="cx-btn" @click="go(sel && sel.milestoneIndex >= 8 ? '/dispositions' : '/acquisitions')"><HhIcon name="handshake" /> Open Deal</button>
      <button class="cx-btn" :disabled="!sel || busy" @click="deadline"><HhIcon name="calendar" /> Set Deadline / Reminder</button>
    </div>
  </div>
</template>

<script>
const TYPE = { PSA: 'Purchase Agreement', Assignment: 'Assignment Agreement' };
export default {
  name: 'ContractsClientView',
  emits: ['navigate'],
  data: () => ({ contracts: [], loaded: false, q: '', fType: '', fStatus: '', page: 1, sel: null, showNew: false, nf: { address: '', city: '', type: 'PSA', seller: '', buyPrice: '', closingDate: '' }, notice: '', busy: false }),
  computed: {
    types() { return [...new Set(this.contracts.map(c => c.type).filter(Boolean))]; },
    statuses() { return [...new Set(this.contracts.map(c => c.status).filter(Boolean))]; },
    active() { return this.contracts.filter(c => c.milestoneIndex < 11); },
    awaiting() { return this.contracts.filter(c => c.milestoneIndex < 10 && c.buyer && c.buyer !== '—'); },
    dueWeek() { const n = Date.now(); return this.contracts.filter(c => c.closingDate && new Date(c.closingDate) >= n - 864e5 && new Date(c.closingDate) <= n + 7 * 864e5); },
    atRisk() { const n = Date.now() - 864e5; return this.contracts.filter(c => c.milestoneIndex < 11 && c.closingDate && new Date(c.closingDate) < n); },
    filtered() { const q = this.q.trim().toLowerCase(); return this.contracts.filter(c => (!this.fType || c.type === this.fType) && (!this.fStatus || c.status === this.fStatus) && (!q || [c.address, c.city, c.seller, c.buyer, c.type, c.code].join(' ').toLowerCase().includes(q))); },
    pageRows() { return this.filtered.slice((this.page - 1) * 5, this.page * 5); }
  },
  async mounted() { await this.load(); },
  methods: {
    async load() {
      const r = await fetch('/api/v1/contracts').then(x => (x.ok ? x.json() : null)).catch(() => null);
      this.contracts = ((r && r.contracts) || []).map(c => ({ ...c, buyPrice: Number(c.buyPrice) || 0, fee: Number(c.fee) || 0 }));
      this.loaded = true; this.sel = (this.sel && this.contracts.find(c => c.id === this.sel.id)) || this.contracts[0] || null;
    },
    go(p) { this.$emit('navigate', p); },
    typeName(t) { return TYPE[t] || t || 'Purchase Agreement'; },
    statusCls(c) { return c.milestoneIndex >= 11 ? 'gray' : c.milestoneIndex >= 10 ? 'green' : c.milestoneIndex >= 7 ? 'blue' : c.milestoneIndex >= 4 ? 'green' : 'yellow'; },
    statusIcon(c) { return c.milestoneIndex >= 4 ? 'checkCircle' : 'clock'; },
    money(n) { n = Number(n) || 0; return n ? '$' + Math.round(n).toLocaleString('en-US') : '—'; },
    day(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { await fn(); this.notice = ok; await this.load(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    create() { const f = this.nf; this.run(async () => { await this.call('/api/v1/contracts', 'POST', { ...f, closingDate: f.closingDate || null }); this.showNew = false; this.nf = { address: '', city: '', type: 'PSA', seller: '', buyPrice: '', closingDate: '' }; }, 'Contract saved for ' + f.address + '.'); },
    toggleMs(i, m) {
      const idx = [4, 6, 7, 10, 11][i]; if (idx == null) return;
      const target = m.completed ? idx - 1 : idx;
      if (!window.confirm((m.completed ? 'Reopen "' : 'Mark "') + m.name + (m.completed ? '"? The deal moves back a stage.' : '" as done? The deal moves forward to this stage.'))) return;
      this.run(() => this.call('/api/v1/deal-funnel/advance', 'POST', { dealId: this.sel.id, targetMilestoneIndex: target, notes: m.name + (m.completed ? ' reopened' : ' completed') }), m.name + (m.completed ? ' reopened.' : ' marked done.'));
    },
    deadline() {
      const s = this.sel, what = window.prompt('Reminder for ' + s.address + ':', 'Inspection period ends'); if (!what) return;
      const due = window.prompt('Due date (MM/DD/YYYY):', new Date(Date.now() + 3 * 864e5).toLocaleDateString('en-US')); if (!due) return;
      this.run(() => this.call('/api/v1/tasks', 'POST', { title: what + ' – ' + s.address, category: 'Contract', priority: 'High', dueDate: due, deal: s.code }), 'Reminder set for ' + due + '.');
    }
  }
};
</script>

<style scoped>
.cn-motto { display: flex; align-items: center; gap: 10px; padding-left: 20px; border-left: 1px solid rgba(233, 196, 106, .5); font-size: 20px; color: #fff; } .cn-motto i { width: 5px; height: 5px; border-radius: 50%; background: var(--cx-gold); }
.cn-new { display: grid; grid-template-columns: 2fr 1fr 1fr 1fr 1fr 1fr auto; gap: 10px; align-items: end; }
.cn-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
.cn-kpi { display: flex; align-items: center; gap: 18px; padding: 16px 22px; border-radius: 14px; border: 1px solid var(--cx-line); background: linear-gradient(180deg, rgba(16, 36, 70, .95), rgba(8, 20, 42, .95)); color: var(--cx-gold); }
.cn-kpi span { display: block; font-size: 15px; font-weight: 700; color: #fff; } .cn-kpi strong { font-size: 36px; font-weight: 800; color: #fff; line-height: 1.1; }
.cn-kpi.hi { border-color: #e9c46a; box-shadow: 0 0 24px -8px rgba(233, 196, 106, .55); }
.cn-filters { display: grid; grid-template-columns: 1fr 240px 220px auto; gap: 12px; padding: 10px 14px; }
.cn-search { display: flex; align-items: center; gap: 8px; padding: 0 12px; border-radius: 10px; background: #fff; color: #33445e; } .cn-search input { flex: 1; height: 38px; border: 0; outline: none; background: transparent !important; font: 500 13.5px 'Plus Jakarta Sans', sans-serif; color: #13213a; }
.cn-grid { display: grid; grid-template-columns: 1fr 440px; gap: 12px; align-items: start; }
.cn-table { padding: 0; overflow: hidden; } .cn-table tbody tr { cursor: pointer; } .cn-table tbody tr.on td { background: #fff6dc; }
.cn-prop { display: flex; gap: 10px; align-items: center; } .cn-prop > span { flex: none; width: 52px; height: 38px; border-radius: 7px; display: grid; place-items: center; background: linear-gradient(145deg, #dfe8f6, #c4d3ea); color: #2c4c7c; } .cn-prop b { display: block; font-size: 13.5px; color: #0c1a33; } .cn-prop small { color: #4a5a75; font-size: 12px; }
.cn-type { display: inline-block; padding: 4px 12px; border-radius: 99px; background: #e8eef8; color: #13213a; font-weight: 700; font-size: 12px; }
.cn-parties { font-size: 12.5px; } .cn-parties small { display: block; color: #5b6b86; }
.cn-foot { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; color: #4a5a75; font-size: 13px; }
.cn-detail { display: flex; flex-direction: column; gap: 10px; }
.cn-top { display: flex; gap: 14px; } .cn-top h2 { margin: 0; font-family: 'Playfair Display', Georgia, serif; font-size: 24px; color: #fff; } .cn-top p { margin: 2px 0 8px; color: var(--cx-sub); font-size: 13px; }
.cn-photo { flex: none; width: 110px; height: 82px; border-radius: 10px; display: grid; place-items: center; background: linear-gradient(145deg, #1d3a66, #0b1c38); color: #8fb6ea; border: 1px solid var(--cx-line); }
.cn-badges { display: flex; gap: 8px; flex-wrap: wrap; } .cn-pill { padding: 4px 12px; border-radius: 99px; border: 1px solid rgba(110, 170, 240, .6); color: #cfe2ff; font-size: 12.5px; font-weight: 700; }
.cn-detail h4 { margin: 6px 0 0; padding-top: 10px; border-top: 1px solid var(--cx-line); display: flex; gap: 8px; align-items: center; font-size: 16px; color: #fff; } .cn-detail h4 .hh-icon { color: var(--cx-gold); }
.cn-sig, .cn-ms { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; } .cn-sig li, .cn-ms li { display: flex; gap: 8px; align-items: center; font-size: 13.5px; color: #dbe5f5; } .cn-sig em { margin-left: auto; font-style: normal; color: #fff; font-size: 12.5px; }
.cn-ms button { background: none; border: 0; padding: 0; cursor: pointer; display: grid; } .cn-ms button:disabled { cursor: default; }
.cn-terms { display: grid; grid-template-columns: auto 1fr auto 1fr; gap: 5px 10px; margin: 0; font-size: 13px; } .cn-terms dt { color: var(--cx-sub); } .cn-terms dd { margin: 0; font-weight: 800; color: #fff; }
.cn-btns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 6px; } .cn-btns .cx-btn { border-color: rgba(233, 196, 106, .6); }
.cn-actions { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; padding: 12px 16px; } .cn-actions .cx-btn { padding: 13px; font-size: 15px; } .cn-actions .cx-btn:not(.gold) { border-color: rgba(233, 196, 106, .6); }
.cn-notice { margin: 0; padding: 8px 12px; border-radius: 10px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 13px; }
@media (max-width: 1350px) { .cn-grid { grid-template-columns: 1fr; } .cn-new { grid-template-columns: 1fr 1fr 1fr; } .cn-motto { display: none; } }
</style>
