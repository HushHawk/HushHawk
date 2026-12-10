<template>
  <div class="cx-page to">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="users" /></span>
      <div><h1>Team &amp; Operations</h1><p>Workflow · accountability · performance · deal flow</p></div>
      <div class="to-sub">Company Operations Command Center</div>
      <div class="cx-title-actions">
        <button class="cx-btn" @click="go('/team?classic=1')"><HhIcon name="userPlus" /> Manage Team</button>
        <button class="cx-btn gold" @click="go('/tasks')"><HhIcon name="clipboard" /> Open Tasks</button>
      </div>
    </div>

    <div class="to-kpis">
      <div class="cx-panel to-exec"><HhIcon name="barChart" :size="30" /><div><b>Executive Summary</b><small>Company operational health</small></div></div>
      <div v-for="k in kpis" :key="k.l" class="cx-panel to-kpi" :class="k.c"><HhIcon :name="k.i" :size="26" /><div><span>{{ k.l }}</span><strong>{{ k.v }}</strong><small v-if="k.s">{{ k.s }}</small></div></div>
    </div>

    <div class="cx-panel to-flow">
      <div class="to-flow-lbl"><HhIcon name="workflow" :size="26" /><div><b>End-to-End Workflow</b><small>Deal pipeline</small></div></div>
      <template v-for="(s, i) in stages" :key="s.l"><div class="to-stage" :class="{ last: i === stages.length - 1 }"><header><HhIcon :name="s.i" /> {{ i + 1 }}. {{ s.l }}</header><strong>{{ s.v }}</strong><small>{{ s.s }}</small></div><HhIcon v-if="i < stages.length - 1" name="arrowRight" class="to-arrow" /></template>
    </div>

    <div class="to-grid">
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="refresh" /></span><div><h3>Job Handoff Tracker</h3><p>Every deal and open task, who owns it and what is next</p></div>
          <div class="cx-head-right"><select v-model="fOwner" class="cx-input sm"><option value="">All owners</option><option v-for="m in owners" :key="m">{{ m }}</option></select></div></div>
        <div class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>Job</th><th>Property / Task</th><th>Stage</th><th>Owner</th><th>Next</th><th>Due</th><th>SLA</th></tr></thead>
          <tbody><tr v-for="j in jobsPage" :key="j.id" :class="{ on: sel && sel.id === j.id }" @click="sel = j"><td class="to-code">{{ j.code }}</td><td><b>{{ j.title }}</b></td><td><span class="cx-chip" :class="j.stageCls">{{ j.stage }}</span></td><td>{{ j.owner || '—' }}</td><td class="to-next"><HhIcon name="arrowRight" /> {{ j.next }}</td><td>{{ j.dueLabel }}</td>
            <td><span class="cx-chip" :class="j.sla === 'Overdue' ? 'red' : j.sla === 'Due soon' ? 'yellow' : 'green'"><HhIcon :name="j.sla === 'On time' ? 'checkCircle' : 'alert'" /> {{ j.sla }}</span></td></tr>
            <tr v-if="!jobs.length"><td colspan="7" class="cx-muted">{{ loaded ? 'No open jobs.' : 'Loading…' }}</td></tr></tbody></table></div>
        <div class="to-foot"><span>Showing {{ jobs.length ? (page - 1) * per + 1 : 0 }}–{{ Math.min(page * per, jobs.length) }} of {{ jobs.length }} jobs</span><span><button class="cx-btn sm" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" /></button> <button class="cx-btn sm" :disabled="page * per >= jobs.length" @click="page++"><HhIcon name="arrowRight" /></button></span></div>
      </div>

      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="map" /></span><div><h3>Deal Journey</h3><p>Full story</p></div>
          <div class="cx-head-right"><select v-model="dealId" class="cx-input sm"><option v-for="d in deals" :key="d.id" :value="d.id">{{ d.code }} – {{ d.address }}</option></select></div></div>
        <div v-if="!deal" class="cx-empty">No deals under contract yet.</div>
        <div v-else class="to-journey">
          <div class="to-deal"><span class="to-deal-ico"><HhIcon name="home" :size="34" /></span><b>{{ deal.code }}</b><small>{{ deal.address }}{{ deal.city ? ', ' + deal.city : '' }}</small><span class="cx-chip green">{{ deal.status }}</span>
            <dl><dt>Type</dt><dd>{{ deal.type }}</dd><dt>Purchase</dt><dd>{{ money(deal.buyPrice) }}</dd><dt>Fee</dt><dd>{{ deal.fee ? money(deal.fee) : '—' }}</dd><dt>Seller</dt><dd>{{ deal.seller || '—' }}</dd></dl></div>
          <ol class="to-steps"><li v-for="(m, i) in deal.milestones" :key="i" :class="{ done: m.completed, cur: !m.completed && (i === 0 || deal.milestones[i - 1].completed) }"><i><HhIcon :name="m.completed ? 'check' : 'dot'" /></i><div><b>{{ m.name }}</b><small>{{ m.completed ? m.detail : (!m.completed && (i === 0 || deal.milestones[i - 1].completed)) ? 'In progress' : 'Pending' }}</small></div></li></ol>
        </div>
      </div>
    </div>

    <div class="to-bottom">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3>Workload &amp; Capacity</h3></div></div>
        <div class="to-cap"><div class="to-ring" :style="{ '--p': capacity }"><strong>{{ capacity }}%</strong><small>Team load</small></div>
          <div class="to-bars"><b>Open work by team member</b><div v-for="w in workload" :key="w.who" class="to-bar"><span>{{ w.who }}</span><i><em :style="{ width: w.pct + '%' }"></em></i><b>{{ w.open }}</b></div><small>Total team: {{ members.length }} · {{ members.filter(m => m.status === 'Active').length }} active</small></div></div></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="alert" /></span><div><h3>Bottlenecks &amp; Exceptions</h3></div></div>
        <table class="cx-table light"><thead><tr><th>Issue</th><th>Count</th><th>Impact</th></tr></thead><tbody><tr v-for="b in bottlenecks" :key="b.l"><td>{{ b.l }}</td><td><b>{{ b.n }}</b></td><td><span class="cx-chip" :class="b.n === 0 ? 'green' : b.hi ? 'red' : 'yellow'">{{ b.n === 0 ? 'Clear' : b.hi ? 'High' : 'Medium' }}</span></td></tr></tbody></table></div>
      <div class="cx-panel to-ai"><div class="cx-head"><span class="cx-ico"><HhIcon name="sparkles" /></span><div><h3>HawkAI™ Recommendations</h3></div></div>
        <ul class="cx-list"><li v-for="r in recs" :key="r"><HhIcon name="checkCircle" class="cx-up" /> {{ r }}</li></ul></div>
    </div>
  </div>
</template>

<script>
const D = 864e5, sod = t => { const x = new Date(t); x.setHours(0, 0, 0, 0); return x.getTime(); };
export default {
  name: 'TeamOpsClientView',
  emits: ['navigate'],
  data: () => ({ members: [], tasks: [], deals: [], funnel: [], loaded: false, fOwner: '', page: 1, per: 6, sel: null, dealId: '' }),
  computed: {
    open() { return this.tasks.filter(t => !t.done); },
    overdue() { const n = sod(Date.now()); return this.open.filter(t => t.dueDate && sod(t.dueDate) < n); },
    onTime() { return this.open.length ? Math.round(((this.open.length - this.overdue.length) / this.open.length) * 100) : 100; },
    capacity() { const act = this.members.filter(m => m.status === 'Active').length || 1; return Math.min(100, Math.round((this.open.length / (act * 10)) * 100)); },
    kpis() {
      const done = this.tasks.filter(t => t.done).length;
      return [{ l: 'Operational Health', v: this.onTime + '%', i: 'activity', s: 'work on time' }, { l: 'Active Deals', v: this.deals.length, i: 'layers' }, { l: 'Jobs Completed', v: done, i: 'checkCircle', c: 'g' }, { l: 'Overdue Work', v: this.overdue.length, i: 'alert', c: this.overdue.length ? 'r' : '' },
        { l: 'Open Work', v: this.open.length, i: 'target', s: 'tasks in progress or to do' }, { l: 'Pipeline Value', v: this.money(this.deals.reduce((a, d) => a + (d.buyPrice || 0), 0)), i: 'coins' }, { l: 'Team Capacity', v: this.capacity + '%', i: 'users', s: this.members.length + ' members' }];
    },
    stages() {
      const f = i => (this.funnel[i] ? this.funnel[i].value : 0), pct = (a, b) => (b ? ' (' + Math.round((a / b) * 100) + '%)' : '');
      return [{ l: 'Lead Intake', i: 'megaphone', v: f(0) + ' Leads', s: 'All sources' }, { l: 'Qualification', i: 'search', v: f(1) + ' Qualified' + pct(f(1), f(0)), s: 'Motivated sellers' }, { l: 'Acquisitions', i: 'handshake', v: f(2) + ' Offers', s: 'Presented' },
        { l: 'Contracts', i: 'fileSign', v: f(3) + ' Executed', s: 'PSA signed' }, { l: 'Dispositions', i: 'users', v: f(4) + ' Assigned', s: 'To cash buyers' }, { l: 'Closing', i: 'flag', v: f(5) + ' Closed', s: 'Funds disbursed' }];
    },
    owners() { return [...new Set([...this.members.map(m => m.name), ...this.tasks.map(t => t.assignee).filter(Boolean)])]; },
    jobs() {
      const n = sod(Date.now()), next = ['Acquisitions', 'Acquisitions', 'Contracts', 'Contracts', 'Dispositions', 'Dispositions', 'Dispositions', 'Closing', 'Closing', 'Closing', 'Closing', 'Complete'];
      const dl = this.deals.map(d => { const due = d.closingDate ? sod(d.closingDate) : null; return { id: d.id, code: d.code, title: d.address, stage: 'Contracts', stageCls: 'blue', owner: d.titleAgency || '', next: next[d.milestoneIndex] || 'Dispositions', due, deal: d }; });
      const tk = this.open.map(t => ({ id: t.id, code: 'TK-' + String(t.id).slice(-4).toUpperCase(), title: t.title, stage: t.category || 'Task', stageCls: /lead|acq/i.test(t.category) ? 'green' : /dispo/i.test(t.category) ? 'purple' : 'yellow', owner: t.assignee, next: t.status === 'IN_PROGRESS' ? 'Finish' : 'Start', due: t.dueDate ? sod(t.dueDate) : null }));
      return [...dl, ...tk].filter(j => !this.fOwner || j.owner === this.fOwner).map(j => ({ ...j, dueLabel: j.due == null ? '—' : new Date(j.due).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), sla: j.due == null ? 'On time' : j.due < n ? 'Overdue' : j.due < n + 2 * D ? 'Due soon' : 'On time' }))
        .sort((a, b) => ({ Overdue: 0, 'Due soon': 1, 'On time': 2 }[a.sla] - { Overdue: 0, 'Due soon': 1, 'On time': 2 }[b.sla]));
    },
    jobsPage() { return this.jobs.slice((this.page - 1) * this.per, this.page * this.per); },
    deal() { return this.deals.find(d => d.id === this.dealId) || null; },
    workload() { const m = {}; this.open.forEach(t => { const w = t.assignee || 'Unassigned'; m[w] = (m[w] || 0) + 1; }); const max = Math.max(1, ...Object.values(m)); return Object.entries(m).map(([who, open]) => ({ who, open, pct: Math.round((open / max) * 100) })); },
    bottlenecks() {
      return [{ l: 'Overdue tasks', n: this.overdue.length, hi: true }, { l: 'Deals with no closing date', n: this.deals.filter(d => !d.closingDate).length, hi: true }, { l: 'Deals with no buyer yet', n: this.deals.filter(d => !d.buyer || d.buyer === '—').length },
        { l: 'Deals with no title agency', n: this.deals.filter(d => !d.titleAgency).length }, { l: 'Unassigned tasks', n: this.open.filter(t => !t.assignee).length }];
    },
    recs() {
      const r = [];
      if (this.overdue.length) r.push('Clear ' + this.overdue.length + ' overdue task' + (this.overdue.length > 1 ? 's' : '') + ' first – start with "' + this.overdue[0].title + '".');
      const nb = this.deals.filter(d => !d.buyer || d.buyer === '—'); if (nb.length) r.push('Match a cash buyer to ' + nb[0].address + ' in Dispositions.');
      const nc = this.deals.filter(d => !d.closingDate); if (nc.length) r.push('Set a closing date and title agency on ' + nc.length + ' deal' + (nc.length > 1 ? 's' : '') + ' so the timeline can be tracked.');
      if (!r.length) r.push('Everything is on track. Keep feeding new leads into qualification.');
      return r;
    }
  },
  watch: { fOwner() { this.page = 1; } },
  async mounted() {
    const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [m, t, c, a] = await Promise.all([J('/api/v1/team'), J('/api/v1/tasks'), J('/api/v1/contracts'), J('/api/v1/analytics')]);
    this.members = (m && m.members) || []; this.tasks = (t && t.tasks) || []; this.deals = (c && c.contracts) || []; this.funnel = (a && a.funnel) || [];
    this.dealId = this.deals[0] ? this.deals[0].id : ''; this.loaded = true;
  },
  methods: {
    go(p) { this.$emit('navigate', p); },
    money(v) { v = Number(v) || 0; return v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : '$' + v.toLocaleString('en-US'); }
  }
};
</script>

<style scoped>
.to-sub { padding-left: 18px; border-left: 1px solid rgba(233, 196, 106, .5); font-size: 17px; color: #fff; }
.to-kpis { display: grid; grid-template-columns: 1.2fr repeat(7, 1fr); gap: 8px; }
.to-exec { display: flex; gap: 10px; align-items: center; border-color: #e9c46a; color: var(--cx-gold); } .to-exec b { display: block; color: #fff; font-size: 15px; } .to-exec small { color: var(--cx-sub); font-size: 11.5px; }
.to-kpi { display: flex; gap: 10px; align-items: center; padding: 10px 12px; color: var(--cx-gold); } .to-kpi span { display: block; font-size: 12px; font-weight: 700; color: #fff; white-space: nowrap; } .to-kpi strong { display: block; font-size: 22px; font-weight: 800; color: #fff; line-height: 1.15; } .to-kpi small { font-size: 10.5px; color: var(--cx-sub); }
.to-kpi.g .hh-icon { color: #5fe59b; } .to-kpi.r .hh-icon { color: #ff6b66; }
.to-flow { display: flex; align-items: center; gap: 8px; } .to-flow-lbl { display: flex; gap: 10px; align-items: center; min-width: 170px; color: var(--cx-gold); } .to-flow-lbl b { display: block; color: #fff; font-size: 15px; } .to-flow-lbl small { color: var(--cx-sub); font-size: 11.5px; }
.to-stage { flex: 1; min-width: 0; border-radius: 10px; overflow: hidden; background: #fff; text-align: center; } .to-stage header { display: flex; gap: 6px; justify-content: center; align-items: center; padding: 6px; background: linear-gradient(180deg, #17407a, #0e2c58); color: #fff; font-weight: 700; font-size: 13px; } .to-stage header .hh-icon { color: var(--cx-gold); }
.to-stage strong { display: block; padding: 6px 4px 0; font-size: 14px; color: #0c1a33; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .to-stage small { display: block; padding-bottom: 6px; font-size: 11px; color: #5b6b86; }
.to-stage.last header { background: linear-gradient(180deg, #23a35a, #127a3e); } .to-arrow { color: var(--cx-gold); flex: none; }
.to-grid { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 12px; align-items: start; }
.to-code { font-weight: 700; color: #1d5ead; white-space: nowrap; } .to-next { white-space: nowrap; font-size: 12.5px; } .to-next .hh-icon { color: #b8861b; }
.cx-table tbody tr { cursor: pointer; }
.to-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; font-size: 12.5px; color: #4a5a75; }
.to-journey { display: grid; grid-template-columns: 170px 1fr; gap: 14px; }
.to-deal { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; } .to-deal-ico { width: 100%; height: 86px; display: grid; place-items: center; border-radius: 10px; background: linear-gradient(135deg, #17407a, #0e2c58); color: var(--cx-gold); }
.to-deal b { font-size: 16px; color: #0c1a33; } .to-deal small { font-size: 12px; color: #33445e; } .to-deal dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 8px; margin: 6px 0 0; font-size: 12px; color: #13213a; } .to-deal dt { color: #5b6b86; } .to-deal dd { margin: 0; font-weight: 700; }
.to-steps { list-style: none; margin: 0; padding: 0; position: relative; } .to-steps li { position: relative; display: flex; gap: 10px; padding-bottom: 10px; }
.to-steps li:not(:last-child)::before { content: ''; position: absolute; left: 10px; top: 22px; bottom: 0; width: 2px; background: #d6e0ee; } .to-steps li.done::before { background: #1d9a55; }
.to-steps i { flex: none; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: #e3e9f3; color: #8b97ab; font-size: 13px; } .to-steps .done i { background: #1d9a55; color: #fff; } .to-steps .cur i { background: #1d5ead; color: #fff; box-shadow: 0 0 0 4px rgba(29, 94, 173, .18); }
.to-steps b { display: block; font-size: 12.5px; color: #0c1a33; } .to-steps small { font-size: 11px; color: #5b6b86; } .to-steps .cur small { color: #1d5ead; font-weight: 700; }
.to-bottom { display: grid; grid-template-columns: 1.1fr 1fr 1fr; gap: 12px; }
.to-cap { display: flex; gap: 16px; align-items: center; }
.to-ring { flex: none; width: 118px; height: 118px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; background: radial-gradient(closest-side, #fff 76%, transparent 78% 100%), conic-gradient(#1d9a55 calc(var(--p) * 1%), #e3e9f3 0); } .to-ring strong { font-size: 24px; color: #0c1a33; } .to-ring small { font-size: 11px; color: #5b6b86; }
.to-bars { flex: 1; display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; color: #13213a; } .to-bars > small { color: #5b6b86; }
.to-bar { display: grid; grid-template-columns: 120px 1fr 26px; gap: 8px; align-items: center; } .to-bar span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .to-bar i { height: 9px; border-radius: 9px; background: #e3e9f3; overflow: hidden; } .to-bar em { display: block; height: 100%; background: linear-gradient(90deg, #23a35a, #2fd47a); }
.to-ai { border-color: rgba(233, 196, 106, .55); } .to-ai .cx-list li { font-size: 13px; }
@media (max-width: 1700px) { .to-kpis { grid-template-columns: repeat(4, 1fr); } .to-sub { display: none; } .to-flow { flex-wrap: wrap; } .to-flow-lbl { width: 100%; } .to-grid { grid-template-columns: 1fr; } .to-bottom { grid-template-columns: 1fr 1fr; } }
</style>
