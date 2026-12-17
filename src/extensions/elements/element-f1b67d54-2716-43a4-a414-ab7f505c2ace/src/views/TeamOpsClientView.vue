<template>
  <div class="cx-page to">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="users" /></span>
      <div><h1>Team &amp; Operations</h1><p>Workflow · accountability · performance · deal flow</p></div>
      <div class="to-sub">Company Operations Command Center</div>
      <div class="cx-title-actions">
        <label class="to-range"><HhIcon name="calendar" /><select v-model="range" class="cx-input" title="Jobs completed and scorecards count work in this period. Open work always shows in full."><option v-for="r in ranges" :key="r.k" :value="r.k">{{ r.l }}</option></select></label><template v-if="range === 'custom'"><input v-model="from" type="date" class="cx-input sm" aria-label="From" /><input v-model="to" type="date" class="cx-input sm" aria-label="To" /></template>
        <div class="cx-tabs flat"><button :class="{ on: view === 'exec' }" @click="view = 'exec'">Executive View</button><button :class="{ on: view === 'mine' }" :disabled="!me" :title="me ? '' : 'Sign-in name not found'" @click="view = 'mine'">My Performance</button></div>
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

    <div class="cx-panel to-scores">
      <div class="to-flow-lbl"><HhIcon name="barChart" :size="26" /><div><b>Department Scorecards</b><small>Each stage vs. the one before it</small></div></div>
      <div v-for="d in scorecards" :key="d.l" class="to-score"><header><HhIcon :name="d.i" /> {{ d.l }}</header>
        <div class="to-score-row"><span>{{ d.a }}</span><b>{{ d.v }}</b></div>
        <div class="to-score-bar"><i><em :style="{ width: d.p + '%' }"></em></i><b>{{ d.p }}%</b></div>
        <small>{{ d.s }}</small></div>
    </div>

    <div class="to-grid">
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="refresh" /></span><div><h3>Job Handoff Tracker</h3><p>Every deal and open task, who owns it and what is next</p></div>
          <div class="cx-head-right"><select v-model="fDept" class="cx-input sm"><option value="">All departments</option><option v-for="d in depts" :key="d">{{ d }}</option></select><select v-model="fStage" class="cx-input sm"><option value="">All stages</option><option v-for="st in stageList" :key="st">{{ st }}</option></select><select v-model="fOwner" class="cx-input sm"><option value="">All owners</option><option v-for="m in owners" :key="m">{{ m }}</option></select></div></div>
        <div class="cx-table-wrap"><table class="cx-table light to-jt"><colgroup><col style="width:74px"><col><col style="width:112px"><col style="width:130px"><col style="width:84px"><col style="width:62px"><col style="width:92px"><col style="width:96px"><col style="width:150px"></colgroup><thead><tr><th>Job</th><th>Property / Task</th><th>Stage</th><th>Owner</th><th>Next Department</th><th>Due</th><th>SLA</th><th>Completion</th><th>Blocker / Notes</th></tr></thead>
          <tbody><tr v-for="j in jobsPage" :key="j.id" :class="{ on: sel && sel.id === j.id }" @click="sel = j"><td class="to-code">{{ j.code }}</td><td><b>{{ j.title }}</b></td><td><span class="cx-chip" :class="j.stageCls">{{ j.stage }}</span></td><td>{{ j.owner || '—' }}</td><td class="to-next"><HhIcon name="arrowRight" /> {{ j.next }}</td><td>{{ j.dueLabel }}</td>
            <td><span class="cx-chip" :class="j.sla === 'Overdue' ? 'red' : j.sla === 'Due soon' ? 'yellow' : 'green'"><HhIcon :name="j.sla === 'On time' ? 'checkCircle' : 'alert'" /> {{ j.sla }}</span></td>
            <td><div class="to-pct"><i><em :style="{ width: j.pct + '%' }"></em></i><small>{{ j.pct }}%</small></div></td><td class="to-blk">{{ j.blocker || '—' }}</td></tr>
            <tr v-if="!jobs.length"><td colspan="9" class="cx-muted">{{ loaded ? 'No open jobs.' : 'Loading…' }}</td></tr></tbody></table></div>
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
          <div class="to-bars"><b>Workload by Department</b><div v-for="w in deptLoad" :key="'d' + w.who" class="to-bar"><span>{{ w.who }}</span><i><em :style="{ width: w.pct + '%' }"></em></i><b>{{ w.open }}</b></div>
            <b>Open work by team member</b><div v-for="w in workload" :key="w.who" class="to-bar"><span>{{ w.who }}</span><i><em :style="{ width: w.pct + '%' }"></em></i><b>{{ w.open }}</b></div><small>Total team: {{ members.length }} · {{ members.filter(m => m.status === 'Active').length }} active</small></div></div></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="alert" /></span><div><h3>Bottlenecks &amp; Exceptions</h3></div></div>
        <table class="cx-table light"><thead><tr><th>Issue</th><th>Count</th><th>Impact</th></tr></thead><tbody><tr v-for="b in bottlenecks" :key="b.l" :title="'Open ' + b.l.toLowerCase()" @click="go(b.to)"><td>{{ b.l }}</td><td><b>{{ b.n }}</b></td><td><span class="cx-chip" :class="b.n === 0 ? 'green' : b.hi ? 'red' : 'yellow'">{{ b.n === 0 ? 'Clear' : b.hi ? 'High' : 'Medium' }}</span></td></tr></tbody></table></div>
      <div class="cx-panel to-ai"><div class="cx-head"><span class="cx-ico"><HhIcon name="sparkles" /></span><div><h3>HawkAI™ Recommendations</h3></div></div>
        <ul class="cx-list"><li v-for="r in recs" :key="r"><HhIcon name="checkCircle" class="cx-up" /> {{ r }}</li></ul></div>
    </div>
  </div>
</template>

<script>
import { taskDueDay } from './taskDue.js';
const D = 864e5, sod = t => { const x = new Date(t); x.setHours(0, 0, 0, 0); return x.getTime(); };
// Same stage names, in the same order, as Acquisitions, Contracts and the Dashboard (backend closingSteps.js).
const STAGE_NAMES = ['New Lead', 'Contacted', 'Appointment Set', 'Offer Sent', 'Under Contract', 'In Escrow', 'Dispositions', 'Assignment', 'Closed'];
const stageIdx = m => { m = Number(m) || 0; return m <= 3 ? m : m <= 5 ? 4 : m <= 7 ? 5 : m <= 9 ? 6 : m === 10 ? 7 : 8; };
const stageCls = st => { const i = STAGE_NAMES.indexOf(st); return i < 0 ? 'yellow' : i <= 3 ? 'green' : i <= 5 ? 'blue' : i <= 7 ? 'purple' : 'gray'; };
// A task with no deal is placed by what it is about.
const TASK_STAGE = [[/clos|wire|disburs|funded/i, 'Closed'], [/assign/i, 'Assignment'], [/dispo|buyer|blast/i, 'Dispositions'], [/escrow|title|emd|earnest|inspect|survey/i, 'In Escrow'], [/contract|psa|sign/i, 'Under Contract'], [/offer|counter/i, 'Offer Sent'], [/appoint|walkthrough|walk-through|visit/i, 'Appointment Set'], [/follow|call|text|contact|reach/i, 'Contacted'], [/lead|skip|mail|market|county|research|new/i, 'New Lead']];
export default {
  name: 'TeamOpsClientView',
  emits: ['navigate'],
  data: () => ({ members: [], tasks: [], deals: [], funnel: [], loaded: false, view: 'exec', range: 'all', from: '', to: '', me: '', fStage: '', fOwner: '', fDept: '', page: 1, per: 6, sel: null, dealId: '' }),
  computed: {
    live() { return this.deals.filter(d => Number(d.milestoneIndex) < 11); },
    mine() { const me = this.me.toLowerCase(); return this.view === 'mine' && me ? this.tasks.filter(t => (t.assignee || '').toLowerCase() === me) : this.tasks; },
    ranges: () => [{ k: 'all', l: 'All time' }, { k: 'week', l: 'This week' }, { k: 'month', l: 'This month' }, { k: '30', l: 'Last 30 days' }, { k: 'quarter', l: 'This quarter' }, { k: 'year', l: 'This year' }, { k: 'custom', l: 'Custom dates' }],
    span() {
      const n = new Date(), t = sod(n), y = n.getFullYear(), m = n.getMonth();
      if (this.range === 'custom') return [this.from ? sod(this.from + 'T00:00:00') : 0, this.to ? sod(this.to + 'T00:00:00') + D : Infinity];
      return [{ all: 0, week: t - n.getDay() * D, month: new Date(y, m, 1).getTime(), 30: t - 29 * D, quarter: new Date(y, Math.floor(m / 3) * 3, 1).getTime(), year: new Date(y, 0, 1).getTime() }[this.range], Infinity];
    },
    doneIn() { return this.mine.filter(t => t.done && this.inSpan(t.completedAt || t.created_at)); },
    open() { return this.mine.filter(t => !t.done); },
    overdue() { const n = sod(Date.now()); return this.open.filter(t => t.due != null && t.due < n); },
    onTime() { return this.open.length ? Math.round(((this.open.length - this.overdue.length) / this.open.length) * 100) : 100; },
    capacity() { const act = this.members.filter(m => m.status === 'Active').length || 1; return Math.min(100, Math.round((this.open.length / (act * 10)) * 100)); },
    kpis() {
      const done = this.doneIn.length;
      return [{ l: 'Operational Health', v: this.onTime + '%', i: 'activity', s: 'work on time' }, { l: 'Active Deals', v: this.live.length, i: 'layers' }, { l: 'Jobs Completed', v: done, i: 'checkCircle', c: 'g', s: this.range === 'all' ? '' : this.ranges.find(r => r.k === this.range).l.toLowerCase() }, { l: 'Overdue Work', v: this.overdue.length, i: 'alert', c: this.overdue.length ? 'r' : '' },
        { l: 'SLA Adherence', v: this.open.length ? Math.round(((this.open.length - this.overdue.length) / this.open.length) * 100) + '%' : '—', i: 'target', s: '(Goal: ≥ 95%)', c: this.open.length && (this.open.length - this.overdue.length) / this.open.length < 0.95 ? 'r' : 'g' },
        { l: 'Revenue Impact', v: this.money(this.live.reduce((a, d) => a + (Number(d.fee) || 0), 0)), i: 'coins', s: 'assignment fees in active deals' }, { l: 'Team Capacity', v: this.capacity + '%', i: 'users', s: this.members.length + ' members' }];
    },
    stages() {
      const f = i => (this.funnel[i] ? this.funnel[i].value : 0), pct = (a, b) => (b ? ' (' + Math.round((a / b) * 100) + '%)' : '');
      return [{ l: 'Lead Intake', i: 'megaphone', v: f(0) + ' Leads', s: 'All sources' }, { l: 'Qualification', i: 'search', v: f(1) + ' Qualified' + pct(f(1), f(0)), s: 'Motivated sellers' }, { l: 'Acquisitions', i: 'handshake', v: f(2) + ' Offers', s: 'Presented' },
        { l: 'Contracts', i: 'fileSign', v: f(3) + ' Executed', s: 'PSA signed' }, { l: 'Dispositions', i: 'users', v: f(4) + ' Assigned', s: 'To cash buyers' }, { l: 'Closing', i: 'flag', v: f(5) + ' Closed', s: 'Funds disbursed' }];
    },
    owners() { return [...new Set([...this.members.map(m => m.name), ...this.tasks.map(t => t.assignee).filter(Boolean)])]; },
    jobs() {
      const n = sod(Date.now()), next = ['Acquisitions', 'Acquisitions', 'Contracts', 'Contracts', 'Dispositions', 'Dispositions', 'Dispositions', 'Closing', 'Closing', 'Closing', 'Closing', 'Complete'];
      const dl = this.live.map(d => { const due = d.closingDate ? sod(d.closingDate) : null; const ms = d.milestones || [], left = ms.find(m => !m.completed); const st = d.stage || STAGE_NAMES[Math.min(STAGE_NAMES.length - 1, stageIdx(d.milestoneIndex))]; return { id: d.id, code: d.code, title: d.address, stage: st, dept: this.deptOfStage(st), stageCls: stageCls(st), owner: d.assignedTo || d.titleAgency || '', next: next[d.milestoneIndex] || 'Dispositions', due, deal: d, pct: ms.length ? Math.round((ms.filter(m => m.completed).length / ms.length) * 100) : 0, blocker: left ? 'Waiting on: ' + left.name : '' }; });
      const tk = this.open.map(t => { const st = this.taskStage(t); return { id: t.id, code: 'TK-' + String(t.id).slice(-4).toUpperCase(), title: t.title, stage: st, category: t.category || 'Task', stageCls: stageCls(st), owner: t.assignee, next: t.status === 'IN_PROGRESS' ? 'Finish' : 'Start', due: t.due, dept: this.deptOf(t.category), pct: { PENDING: 0, IN_PROGRESS: 50, WAITING: 50, REVIEW: 80 }[t.status] || 0, blocker: t.status === 'WAITING' ? 'Waiting on someone' : t.status === 'REVIEW' ? 'In review' : (t.description || '').slice(0, 60) }; });
      return [...(this.view === 'mine' ? [] : dl), ...tk].filter(j => (!this.fOwner || j.owner === this.fOwner) && (!this.fStage || j.stage === this.fStage) && (!this.fDept || j.dept === this.fDept)).map(j => ({ ...j, dueLabel: j.due == null ? '—' : new Date(j.due).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), sla: j.due == null ? 'On time' : j.due < n ? 'Overdue' : j.due < n + 2 * D ? 'Due soon' : 'On time' }))
        .sort((a, b) => ({ Overdue: 0, 'Due soon': 1, 'On time': 2 }[a.sla] - { Overdue: 0, 'Due soon': 1, 'On time': 2 }[b.sla]));
    },
    stageList() { const extra = this.open.map(t => this.taskStage(t)).filter(x => !STAGE_NAMES.includes(x)); return [...STAGE_NAMES, ...new Set(extra)]; },
    scorecards() {
      const f = i => (this.funnel[i] ? this.funnel[i].value : 0), pc = (a, b) => (b ? Math.min(100, Math.round((a / b) * 100)) : 0);
      const data = [...this.open, ...this.doneIn].filter(t => /data|research|verify|title|deed/i.test(t.category + ' ' + t.title)), dataDone = data.filter(t => t.done).length;
      return [{ l: 'Marketing', i: 'megaphone', a: 'Qualified / leads', v: f(1) + ' / ' + f(0), p: pc(f(1), f(0)), s: 'Lead → qualified seller' },
        { l: 'Acquisitions', i: 'handshake', a: 'Contracts / offers', v: f(3) + ' / ' + f(2), p: pc(f(3), f(2)), s: 'Offer → signed contract' },
        { l: 'Dispositions', i: 'layers', a: 'Assigned / contracts', v: f(4) + ' / ' + f(3), p: pc(f(4), f(3)), s: 'Contract → buyer assigned' },
        { l: 'Data / Research', i: 'database', a: 'Checks done', v: dataDone + ' / ' + data.length, p: pc(dataDone, data.length), s: 'Title, deed & data tasks' },
        { l: 'Closing', i: 'flag', a: 'Closed / assigned', v: f(5) + ' / ' + f(4), p: pc(f(5), f(4)), s: 'Assigned → funded' }];
    },
    jobsPage() { return this.jobs.slice((this.page - 1) * this.per, this.page * this.per); },
    deal() { return this.deals.find(d => d.id === this.dealId) || null; },
    depts: () => ['Marketing', 'Acquisitions', 'Contracts', 'Dispositions', 'Data', 'Closing', 'General'],
    deptLoad() { const m = {}; this.jobs.forEach(j => { const k = j.dept || 'General'; m[k] = (m[k] || 0) + 1; }); const max = Math.max(1, ...Object.values(m)); return Object.entries(m).map(([who, open]) => ({ who, open, pct: Math.round((open / max) * 100) })).sort((a, b) => b.open - a.open); },
    workload() { const m = {}; this.open.forEach(t => { const w = t.assignee || 'Unassigned'; m[w] = (m[w] || 0) + 1; }); const max = Math.max(1, ...Object.values(m)); return Object.entries(m).map(([who, open]) => ({ who, open, pct: Math.round((open / max) * 100) })); },
    bottlenecks() {
      return [{ l: 'Overdue tasks', to: '/tasks', n: this.overdue.length, hi: true }, { l: 'Deals with no closing date', to: '/contracts', n: this.live.filter(d => !d.closingDate).length, hi: true }, { l: 'Deals with no buyer yet', to: '/dispositions', n: this.live.filter(d => !d.buyer || d.buyer === '—').length },
        { l: 'Deals with no title agency', to: '/contracts', n: this.live.filter(d => !d.titleAgency).length }, { l: 'Unassigned tasks', to: '/tasks', n: this.open.filter(t => !t.assignee).length }];
    },
    recs() {
      const r = [];
      if (this.overdue.length) r.push('Clear ' + this.overdue.length + ' overdue task' + (this.overdue.length > 1 ? 's' : '') + ' first – start with "' + this.overdue[0].title + '".');
      const nb = this.live.filter(d => !d.buyer || d.buyer === '—'); if (nb.length) r.push('Match a cash buyer to ' + nb[0].address + ' in Dispositions.');
      const nc = this.live.filter(d => !d.closingDate); if (nc.length) r.push('Set a closing date and title agency on ' + nc.length + ' deal' + (nc.length > 1 ? 's' : '') + ' so the timeline can be tracked.');
      if (!r.length) r.push('Everything is on track. Keep feeding new leads into qualification.');
      return r;
    }
  },
  watch: { fOwner() { this.page = 1; }, fStage() { this.page = 1; }, fDept() { this.page = 1; }, view() { this.page = 1; } },
  async mounted() {
    const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [m, t, c, a] = await Promise.all([J('/api/v1/team'), J('/api/v1/tasks'), J('/api/v1/contracts'), J('/api/v1/analytics')]);
    this.members = (m && m.members) || []; this.tasks = ((t && t.tasks) || []).map(x => ({ ...x, due: taskDueDay(x) })); this.deals = (c && c.contracts) || []; this.funnel = (a && a.funnel) || [];
    this.dealId = ((this.live[0] || this.deals[0]) || {}).id || ''; this.loaded = true;
    try { const s = JSON.parse(sessionStorage.getItem('hushhawk_session') || localStorage.getItem('hushhawk_session') || 'null'); const u = s && (s.user || s); this.me = (u && u.name) || ''; } catch (e) { /* ignore */ }
  },
  methods: {
    inSpan(v) { if (this.range === 'all') return true; const t = new Date(v || NaN).getTime(); return t >= this.span[0] && t < this.span[1]; },
    taskStage(t) {
      const ref = t.dealRef && this.deals.find(d => d.id === t.dealRef || d.code === t.dealRef);
      if (ref && ref.stage) return ref.stage;
      const c = [t.category, t.title].join(' ');
      const hit = TASK_STAGE.find(([re]) => re.test(c));
      return hit ? hit[1] : (t.category || 'Task');
    },
    deptOfStage(st) { return { 'New Lead': 'Marketing', Contacted: 'Acquisitions', 'Appointment Set': 'Acquisitions', 'Offer Sent': 'Acquisitions', 'Under Contract': 'Contracts', 'In Escrow': 'Contracts', Dispositions: 'Dispositions', Assignment: 'Dispositions', Closed: 'Closing' }[st] || 'Contracts'; },
    deptOf(c) { c = String(c || ''); return /market|mail|campaign/i.test(c) ? 'Marketing' : /lead|acq|offer|follow/i.test(c) ? 'Acquisitions' : /contract|title|escrow/i.test(c) ? 'Contracts' : /dispo|buyer/i.test(c) ? 'Dispositions' : /data|skip|county|research/i.test(c) ? 'Data' : /clos/i.test(c) ? 'Closing' : 'General'; },
    go(p) { this.$emit('navigate', p); },
    money(v) { v = Number(v) || 0; return v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : '$' + v.toLocaleString('en-US'); }
  }
};
</script>

<style scoped>
.to-range { display: flex; align-items: center; gap: 6px; color: var(--cx-gold); }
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
@media (max-width: 1700px) { .to-kpis { grid-template-columns: repeat(4, 1fr); } .to-sub { display: none; } .to-flow, .to-scores { flex-wrap: wrap; } .to-flow-lbl { width: 100%; } .to-grid { grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); } .to-journey { grid-template-columns: 1fr; } .to-deal { flex-direction: row; flex-wrap: wrap; gap: 6px 10px; align-items: center; } .to-deal-ico { display: none; } .to-deal dl { width: 100%; grid-template-columns: repeat(4, auto 1fr); } .to-bottom { grid-template-columns: 1fr 1fr; } }
@media (max-width: 1400px) { .to-grid { grid-template-columns: 1fr; } .to-score { flex-basis: 30%; } }
.to-scores { display: flex; align-items: stretch; gap: 8px; }
.to-score { flex: 1; min-width: 150px; padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(233, 196, 106, .35); background: rgba(8, 22, 46, .7); display: flex; flex-direction: column; gap: 4px; }
.to-score header { display: flex; gap: 6px; align-items: center; font-size: 13.5px; font-weight: 800; color: #fff; } .to-score header .hh-icon { color: var(--cx-gold); }
.to-score-row { display: flex; justify-content: space-between; font-size: 12px; color: #dbe5f5; } .to-score-row b { color: #fff; }
.to-score-bar { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: center; } .to-score-bar i { height: 8px; border-radius: 8px; background: rgba(255, 255, 255, .12); overflow: hidden; } .to-score-bar em { display: block; height: 100%; background: linear-gradient(90deg, #23a35a, #2fd47a); } .to-score-bar b { font-size: 12px; color: #fff; }
.to-score small { font-size: 11px; color: var(--cx-sub); }
.to-jt { table-layout: fixed; width: 100%; } .to-jt td, .to-jt th { padding: 7px 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .to-jt td:nth-child(2) b { display: block; overflow: hidden; text-overflow: ellipsis; }
.to-grid .cx-head-right { display: flex; gap: 6px; flex-wrap: nowrap; } .to-grid .cx-head-right select { width: auto; max-width: 150px; }
.to-pct { display: flex; align-items: center; gap: 5px; } .to-pct i { flex: 1; height: 7px; border-radius: 4px; background: #e3e9f3; overflow: hidden; } .to-pct em { display: block; height: 100%; background: #22b45a; } .to-pct small { font-size: 11px; font-weight: 700; }
.to-blk { font-size: 11.5px; color: #4a5a75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px; }
</style>
