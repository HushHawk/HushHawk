<template>
  <div class="cx-page an">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="barChart" /></span>
      <div><h1>Analytics</h1><p>Executive performance · profitability · source quality · pipeline</p></div>
      <div class="cx-title-actions">
        <select v-model="range" class="cx-input"><option value="12">Last 12 months</option><option value="6">Last 6 months</option><option value="3">Last 3 months</option></select>
        <label class="an-toggle"><input v-model="realOnly" type="checkbox" /> Hide system / auto senders</label>
        <button class="cx-btn" @click="exportCsv"><HhIcon name="download" /> Export</button>
      </div>
    </div>

    <div class="an-kpis">
      <div v-for="k in kpis" :key="k.l" class="cx-panel an-kpi" :class="k.c"><HhIcon :name="k.i" :size="30" /><div><span>{{ k.l }}</span><strong>{{ k.v }}</strong><small>{{ k.s }}</small></div></div>
    </div>

    <div class="an-row">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="barChart" /></span><div><h3>Monthly Leads vs. Under Contract</h3></div></div>
        <div class="an-chart"><div v-for="m in months" :key="m.k" class="an-col"><div class="an-bars"><i :style="{ height: (m.leads / maxM) * 100 + '%' }"><em v-if="m.leads">{{ m.leads }}</em></i><i class="g" :style="{ height: (m.uc / maxM) * 100 + '%' }"></i></div><small>{{ m.l }}</small></div></div>
        <div class="an-legend"><span><i></i> Leads</span><span><i class="g"></i> Under contract</span></div></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="filter" /></span><div><h3>Lead-to-Contract-to-Close Funnel</h3></div></div>
        <div class="an-funnel"><div v-for="(f, i) in funnel" :key="f.label" class="an-f" :style="{ width: 100 - i * 7 + '%' }"><b>{{ f.value }}</b><span>{{ f.label }}</span></div></div>
        <div class="an-rates"><span>Lead → Contract <b>{{ pct(stage(3), stage(0)) }}</b></span><span>Contract → Close <b>{{ pct(stage(5), stage(3)) }}</b></span><span class="hi">Overall <b>{{ pct(stage(5), stage(0)) }}</b></span></div></div>
    </div>

    <div class="an-row3">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="megaphone" /></span><div><h3>Marketing Source Performance</h3></div></div>
        <table class="cx-table light"><thead><tr><th>Source</th><th>Leads</th><th>Contacted+</th><th>Contracts</th><th>Conv.</th></tr></thead>
          <tbody><tr v-for="s in sources" :key="s.k"><td><b>{{ s.k }}</b></td><td>{{ s.n }}</td><td>{{ s.worked }}</td><td>{{ s.uc }}</td><td>{{ pct(s.uc, s.n) }}</td></tr></tbody>
          <tfoot><tr><td>Total</td><td>{{ leads.length }}</td><td>{{ sources.reduce((a, s) => a + s.worked, 0) }}</td><td>{{ sources.reduce((a, s) => a + s.uc, 0) }}</td><td>{{ pct(sources.reduce((a, s) => a + s.uc, 0), leads.length) }}</td></tr></tfoot></table></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="activity" /></span><div><h3>Lead Status Mix</h3></div></div>
        <div class="an-mix"><div class="an-donut" :style="{ background: donut }"><strong>{{ leads.length }}</strong><small>Leads</small></div>
          <ul><li v-for="(s, i) in statuses" :key="s.k"><i :style="{ background: colors[i % colors.length] }"></i>{{ s.k }}<b>{{ s.n }}</b><small>{{ pct(s.n, leads.length) }}</small></li></ul></div></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3>Team Performance</h3></div></div>
        <table class="cx-table light"><thead><tr><th>Member</th><th>Leads</th><th>Tasks done</th><th>Open</th></tr></thead>
          <tbody><tr v-for="(t, i) in team" :key="t.who"><td><span class="an-rank">{{ i + 1 }}</span> {{ t.who }}</td><td>{{ t.leads }}</td><td>{{ t.done }}</td><td>{{ t.open }}</td></tr><tr v-if="!team.length"><td colspan="4" class="cx-muted">No assigned work yet.</td></tr></tbody></table></div>
    </div>

    <div class="an-row">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="coins" /></span><div><h3>Deals &amp; Pipeline</h3></div></div>
        <table class="cx-table light"><thead><tr><th>Deal</th><th>Status</th><th>Purchase</th><th>Assignment Fee</th><th>Closing</th></tr></thead>
          <tbody><tr v-for="d in deals" :key="d.id"><td><b>{{ d.address }}</b><small class="an-sub">{{ d.code }}</small></td><td><span class="cx-chip green">{{ d.status }}</span></td><td>{{ money(d.buyPrice) }}</td><td>{{ d.fee ? money(d.fee) : '—' }}</td><td>{{ d.closingDate || 'Not set' }}</td></tr><tr v-if="!deals.length"><td colspan="5" class="cx-muted">No deals yet.</td></tr></tbody></table></div>
      <div class="cx-panel an-ai"><div class="cx-head"><span class="cx-ico"><HhIcon name="sparkles" /></span><div><h3>HawkAI™ Insight</h3><p>Bottlenecks &amp; recommended actions</p></div></div>
        <ul class="an-ins"><li v-for="r in insights" :key="r.t"><HhIcon :name="r.i" :class="r.c" :size="20" /><div><b>{{ r.t }}</b><small>{{ r.s }}</small></div><button class="cx-btn sm gold" @click="go(r.to)">Take Action <HhIcon name="arrowRight" /></button></li></ul></div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'AnalyticsClientView',
  emits: ['navigate'],
  data: () => ({ allLeads: [], tasks: [], deals: [], funnel: [], kp: {}, range: '12', realOnly: true, colors: ['#1d5ead', '#d6a446', '#1d9a55', '#7d55d8', '#d9473f', '#0f9bb5'] }),
  computed: {
    leads() { const from = new Date(); from.setMonth(from.getMonth() - Number(this.range) + 1, 1); from.setHours(0, 0, 0, 0); return this.allLeads.filter(l => (!this.realOnly || l.leadKind !== 'AUTOMATED') && (!l.date || new Date(l.date + 'T00:00:00') >= from)); },
    isUC() { return l => /contract|closed|won/i.test(l.status); },
    kpis() {
      const fees = this.deals.reduce((a, d) => a + (Number(d.fee) || 0), 0), pipe = this.deals.reduce((a, d) => a + (Number(d.buyPrice) || 0), 0), uc = this.leads.filter(this.isUC).length;
      return [{ l: 'Leads', v: this.leads.length, s: 'in the selected range', i: 'inbox', c: 'hi' }, { l: 'Under Contract', v: uc, s: this.pct(uc, this.leads.length) + ' of leads', i: 'fileSign' }, { l: 'Realized Revenue', v: this.money(this.kp.totalRevenue || 0), s: 'closed & disbursed', i: 'dollar' },
        { l: 'Projected Fees', v: this.money(fees), s: 'assignment fees in pipeline', i: 'trendingUp' }, { l: 'Pipeline Value', v: this.money(pipe), s: this.deals.length + ' deal(s) under contract', i: 'coins' }, { l: 'Avg. Days to Sell', v: this.kp.dispoSpeedDays == null ? '—' : this.kp.dispoSpeedDays, s: 'once a deal closes', i: 'calendar' }];
    },
    months() {
      const out = [], now = new Date();
      for (let i = Number(this.range) - 1; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1), k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), L = this.leads.filter(l => (l.date || '').startsWith(k)); out.push({ k, l: d.toLocaleDateString('en-US', { month: 'short' }), leads: L.length, uc: L.filter(this.isUC).length }); }
      return out;
    },
    maxM() { return Math.max(1, ...this.months.map(m => m.leads)); },
    sources() { const m = {}; this.leads.forEach(l => { const k = l.source || 'Unknown'; m[k] = m[k] || { k, n: 0, worked: 0, uc: 0 }; m[k].n++; if (!/^new$/i.test(l.status)) m[k].worked++; if (this.isUC(l)) m[k].uc++; }); return Object.values(m).sort((a, b) => b.n - a.n); },
    statuses() { const m = {}; this.leads.forEach(l => { m[l.status || 'Unknown'] = (m[l.status || 'Unknown'] || 0) + 1; }); return Object.entries(m).map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n); },
    donut() { let a = 0; const t = this.leads.length || 1; return 'radial-gradient(closest-side, #fff 64%, transparent 66% 100%), conic-gradient(' + (this.statuses.map((s, i) => { const b = a + (s.n / t) * 100, seg = this.colors[i % this.colors.length] + ' ' + a + '% ' + b + '%'; a = b; return seg; }).join(', ') || '#e3e9f3 0 100%') + ')'; },
    team() { const m = {}; const g = w => (m[w] = m[w] || { who: w, leads: 0, done: 0, open: 0 }); this.leads.forEach(l => { if (l.assignee) g(l.assignee).leads++; }); this.tasks.forEach(t => { if (t.assignee) { if (t.done) g(t.assignee).done++; else g(t.assignee).open++; } }); return Object.values(m).sort((a, b) => b.done + b.leads - (a.done + a.leads)); },
    insights() {
      const r = [], L = this.leads, fresh = L.filter(l => /^new$/i.test(l.status)).length;
      if (fresh) r.push({ i: 'alert', c: 'cx-down', t: fresh + ' leads still marked New', s: 'Nobody has contacted them yet. Work them from Seller Leads.', to: '/seller-leads' });
      const top = this.sources[0]; if (top && L.length && top.n / L.length > 0.5) r.push({ i: 'alert', c: 'cx-down', t: 'Source concentration', s: top.k + ' brings ' + this.pct(top.n, L.length) + ' of leads. Add other channels.', to: '/marketing' });
      const unassigned = L.filter(l => !l.assignee).length; if (unassigned) r.push({ i: 'info', c: 'cx-blue', t: unassigned + ' leads with no owner', s: 'Assign them so follow-up is tracked.', to: '/seller-leads' });
      if (this.deals.some(d => !d.closingDate)) r.push({ i: 'trendingUp', c: 'cx-up', t: 'Set closing dates', s: 'Deals without a closing date cannot be forecast.', to: '/contracts' });
      return r.slice(0, 4);
    }
  },
  async mounted() {
    const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [l, t, c, a] = await Promise.all([J('/api/v1/seller-leads'), J('/api/v1/tasks'), J('/api/v1/contracts'), J('/api/v1/analytics')]);
    this.allLeads = (l && l.leads) || []; this.tasks = (t && t.tasks) || []; this.deals = (c && c.contracts) || []; this.funnel = (a && a.funnel) || []; this.kp = (a && a.kpis) || {};
  },
  methods: {
    go(p) { this.$emit('navigate', p); },
    stage(i) { return this.funnel[i] ? this.funnel[i].value : 0; },
    pct(a, b) { return b ? ((a / b) * 100).toFixed(1).replace(/\.0$/, '') + '%' : '0%'; },
    money(v) { v = Number(v) || 0; return v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : '$' + v.toLocaleString('en-US'); },
    exportCsv() {
      const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const rows = [['Source', 'Leads', 'Contacted or later', 'Under contract'], ...this.sources.map(s => [s.k, s.n, s.worked, s.uc]), [], ['Month', 'Leads', 'Under contract'], ...this.months.map(m => [m.k, m.leads, m.uc])];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'hushhawk-analytics.csv'; a.click();
    }
  }
};
</script>

<style scoped>
.an-toggle { display: flex; gap: 6px; align-items: center; font-size: 12.5px; color: #dbe5f5; white-space: nowrap; }
.an-kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
.an-kpi { display: flex; gap: 12px; align-items: center; padding: 12px 14px; color: var(--cx-gold); } .an-kpi span { display: block; font-size: 13px; font-weight: 700; color: #fff; } .an-kpi strong { display: block; font-size: 26px; font-weight: 800; color: #fff; line-height: 1.15; } .an-kpi small { font-size: 11px; color: var(--cx-sub); } .an-kpi.hi { border-color: #e9c46a; }
.an-row { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 12px; align-items: start; }
.an-row3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: start; }
.an-chart { display: flex; gap: 6px; align-items: flex-end; height: 200px; padding: 6px 4px 0; border-bottom: 1px solid #d6e0ee; }
.an-col { flex: 1; height: 100%; display: flex; flex-direction: column; align-items: center; } .an-bars { flex: 1; width: 100%; display: flex; gap: 3px; align-items: flex-end; justify-content: center; }
.an-bars i { position: relative; width: 42%; min-height: 2px; border-radius: 5px 5px 0 0; background: linear-gradient(180deg, #2f7fd6, #1a5aa8); } .an-bars i.g { background: linear-gradient(180deg, #2fd47a, #1d9a55); }
.an-bars em { position: absolute; top: -18px; left: 50%; transform: translateX(-50%); font: 700 11px 'Plus Jakarta Sans', sans-serif; color: #0c1a33; font-style: normal; }
.an-col small { padding: 4px 0; font-size: 11px; color: #4a5a75; }
.an-legend { display: flex; gap: 16px; justify-content: center; margin-top: 8px; font-size: 12px; color: #33445e; } .an-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; background: #1d5ead; vertical-align: middle; } .an-legend i.g { background: #1d9a55; }
.an-funnel { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.an-f { display: flex; gap: 10px; justify-content: center; align-items: baseline; padding: 7px 10px; border-radius: 8px; background: linear-gradient(180deg, #17407a, #0e2c58); color: #fff; box-sizing: border-box; } .an-f b { font-size: 18px; color: var(--cx-gold); } .an-f span { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.an-f:last-child { background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; } .an-f:last-child b { color: #1b1408; }
.an-rates { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 10px; } .an-rates span { padding: 8px; border-radius: 9px; border: 1px solid #d6e0ee; text-align: center; font-size: 12px; color: #33445e; } .an-rates b { display: block; font-size: 20px; color: #0c1a33; } .an-rates .hi { background: #fff6dc; border-color: #e9c46a; }
.cx-table tfoot td { font-weight: 800; background: #fff6dc; color: #0c1a33; }
.an-mix { display: flex; gap: 14px; align-items: center; } .an-donut { flex: none; width: 140px; height: 140px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; } .an-donut strong { font-size: 26px; color: #0c1a33; } .an-donut small { font-size: 11px; color: #5b6b86; }
.an-mix ul { list-style: none; margin: 0; padding: 0; flex: 1; display: flex; flex-direction: column; gap: 6px; } .an-mix li { display: flex; gap: 8px; align-items: center; font-size: 12.5px; color: #13213a; } .an-mix li i { width: 10px; height: 10px; border-radius: 3px; } .an-mix li b { margin-left: auto; } .an-mix li small { width: 44px; text-align: right; color: #5b6b86; }
.an-rank { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; font-size: 11px; font-weight: 800; margin-right: 4px; }
.an-sub { display: block; font-size: 11px; color: #5b6b86; }
.an-ai { border-color: rgba(233, 196, 106, .55); }
.an-ins { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; } .an-ins li { display: flex; gap: 10px; align-items: center; padding: 8px 10px; border-radius: 10px; background: rgba(255, 255, 255, .04); border: 1px solid var(--cx-line); }
.an-ins div { flex: 1; min-width: 0; } .an-ins b { display: block; font-size: 13px; color: #fff; } .an-ins small { font-size: 11.5px; color: var(--cx-sub); } .an-ins .cx-blue { color: #6fb2ff; } .an-ins .cx-btn { white-space: nowrap; }
@media (max-width: 1700px) { .an-kpis { grid-template-columns: repeat(3, 1fr); } .an-row3 { grid-template-columns: 1fr 1fr; } .an-row3 > :last-child { grid-column: 1 / -1; } .cx-title-actions { flex-wrap: wrap; } }
</style>
