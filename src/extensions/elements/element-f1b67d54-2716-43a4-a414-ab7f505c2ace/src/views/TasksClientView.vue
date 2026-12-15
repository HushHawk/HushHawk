<template>
  <div class="cx-page tk">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="clipboard" /></span>
      <div><h1>Tasks</h1><p>Get work done. Keep deals moving. Hold everyone accountable.</p></div>
      <div class="tk-sub">Task Management Command Center</div>
      <div class="cx-title-actions">
        <div class="cx-tabs flat"><button v-for="v in views" :key="v.k" :class="{ on: view === v.k }" @click="view = v.k">{{ v.l }}</button></div>
        <button class="cx-btn gold" :disabled="busy" @click="newTask()"><HhIcon name="plus" /> New Task</button>
      </div>
    </div>

    <div class="tk-kpis">
      <div v-for="k in kpis" :key="k.l" class="cx-panel tk-kpi" :class="k.c"><HhIcon :name="k.i" :size="30" /><div><span>{{ k.l }}</span><strong>{{ k.v }}</strong></div></div>
    </div>

    <div class="cx-panel tk-filters">
      <label class="tk-search"><HhIcon name="search" /><input v-model="q" placeholder="Search tasks by title, deal, or note…" /></label>
      <select v-model="fStatus" class="cx-input"><option value="">Status: All</option><option value="open">Open</option><option value="PENDING">To do</option><option value="IN_PROGRESS">In progress</option><option value="WAITING">Waiting on</option><option value="REVIEW">Review</option><option value="COMPLETED">Completed</option></select>
      <select v-model="fCat" class="cx-input"><option value="">Category: All</option><option v-for="c in categories" :key="c">{{ c }}</option></select>
      <select v-model="fWho" class="cx-input"><option value="">Assigned To: All</option><option v-for="a in assignees" :key="a">{{ a }}</option></select>
      <select v-model="fPri" class="cx-input"><option value="">Priority: All</option><option>High</option><option>Medium</option><option>Low</option></select>
      <select v-model="fDue" class="cx-input"><option value="">Due Date: Any</option><option value="over">Overdue</option><option value="today">Today</option><option value="week">Next 7 days</option><option value="none">No date</option></select>
      <button class="cx-btn" @click="q = fStatus = fCat = fWho = fPri = fDue = ''"><HhIcon name="refresh" /> Reset</button>
    </div>

    <div class="tk-grid">
      <div class="tk-side">
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="user" /></span><div><h3>My Task Summary</h3></div></div>
          <ul class="tk-sum"><li><HhIcon name="clipboard" /> Open Tasks <b>{{ open.length }}</b></li><li class="y"><HhIcon name="calendar" /> Due Today <b>{{ today.length }}</b></li><li class="r"><HhIcon name="alert" /> Overdue <b>{{ overdue.length }}</b></li><li><HhIcon name="refresh" /> In Progress <b>{{ inProg.length }}</b></li><li class="g"><HhIcon name="checkSquare" /> Completed <b>{{ done.length }}</b></li></ul></div>
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="zap" /></span><div><h3>Quick Actions</h3></div></div>
          <div class="tk-qa"><button class="cx-btn gold" @click="newTask()"><HhIcon name="plus" /> New Task</button><button class="cx-btn gold" @click="go('/communications')"><HhIcon name="mail" /> Create Task from Message</button><button class="cx-btn gold" @click="newTask('Call back – ', 'Follow-Up')"><HhIcon name="phone" /> Create Task from Call</button><button class="cx-btn gold" @click="newTask('Follow up with ', 'Follow-Up')"><HhIcon name="refresh" /> Create Follow-Up Task</button><button class="cx-btn gold" :disabled="busy" @click="bulkAssign"><HhIcon name="users" /> Bulk Assign Tasks</button></div></div>
      </div>

      <div class="cx-panel light tk-list">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="star" /></span><div><h3>Priority Tasks ({{ filtered.length }})</h3></div></div>
        <ul><li v-for="t in pageRows" :key="t.id" :class="{ done: t.done }">
          <button class="tk-check" :disabled="busy" :title="t.done ? 'Reopen' : 'Mark complete'" @click="setDone(t, !t.done)"><HhIcon :name="t.done ? 'checkSquare' : 'dot'" /></button>
          <span class="tk-ico"><HhIcon :name="iconFor(t)" /></span>
          <div class="tk-t"><b>{{ t.title }}</b><small>{{ t.deal || t.description || t.category }}{{ t.assignee ? ' · ' + t.assignee : '' }}</small></div>
          <div class="tk-when"><span class="cx-chip" :class="priCls(t)">{{ t.priority || 'Normal' }}</span><small :class="{ late: isOverdue(t) }"><HhIcon name="calendar" /> {{ dueLabel(t) }}</small></div>
          <select v-if="!t.done" class="tk-stage" :disabled="busy" title="Task stage" :value="stageOf(t)" @change="setStage(t, $event.target.value)"><option v-for="g in stages" :key="g.k" :value="g.k">{{ g.l }}</option></select>
        </li><li v-if="!pageRows.length" class="tk-empty">{{ loaded ? 'No tasks match.' : 'Loading tasks…' }}</li></ul>
        <div class="tk-foot"><span>Showing {{ filtered.length ? (page - 1) * per + 1 : 0 }}–{{ Math.min(page * per, filtered.length) }} of {{ filtered.length }}</span><span><button class="cx-btn sm" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" /></button> <button class="cx-btn sm" :disabled="page * per >= filtered.length" @click="page++"><HhIcon name="arrowRight" /></button></span></div>
      </div>

      <div class="tk-mid">
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="layers" /></span><div><h3>Task Pipeline</h3></div></div>
          <div class="tk-pipe"><div v-for="c in pipeline" :key="c.l" class="tk-col" :class="c.c"><header><b>{{ c.l }}</b><strong>{{ c.items.length }}</strong></header><span v-for="t in c.items.slice(0, 4)" :key="t.id">{{ t.title }}</span><em v-if="c.items.length > 4">+{{ c.items.length - 4 }} more</em><em v-if="!c.items.length">None</em></div></div></div>
        <div class="tk-two">
          <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="barChart" /></span><div><h3>Task Performance</h3></div></div>
            <dl class="tk-perf"><dt>Tasks Created</dt><dd>{{ tasks.length }}</dd><dt>Tasks Completed</dt><dd>{{ done.length }}</dd><dt>Completion Rate</dt><dd class="cx-up">{{ rate }}%</dd><dt>Avg. Time to Complete</dt><dd>{{ avgDays }}</dd><dt>Open &gt; 7 Days</dt><dd :class="aging ? 'cx-down' : ''">{{ aging }}</dd><dt>Overdue Rate</dt><dd :class="overdue.length ? 'cx-down' : ''">{{ open.length ? Math.round((overdue.length / open.length) * 100) : 0 }}%</dd></dl></div>
          <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3>{{ view === 'company' ? 'Department Workload' : 'Team Workload' }}</h3></div></div>
            <table class="cx-table light tk-wl"><colgroup><col><col style="width:46px"><col style="width:62px"><col style="width:46px"></colgroup><thead><tr><th>{{ view === 'company' ? 'Department' : 'Member' }}</th><th>Open</th><th>Overdue</th><th>Done</th></tr></thead><tbody><tr v-for="w in workload" :key="w.who"><td><b>{{ w.who }}</b></td><td>{{ w.open }}</td><td :class="w.over ? 'cx-down' : ''">{{ w.over }}</td><td>{{ w.done }}</td></tr></tbody></table></div>
        </div>
      </div>

      <div class="tk-side">
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="calendar" /></span><div><h3>Today's Schedule</h3></div></div>
          <div class="tk-day"><button class="cx-btn sm" @click="shift(-1)"><HhIcon name="arrowLeft" /></button><b>{{ dayTitle }}</b><button class="cx-btn sm" @click="shift(1)"><HhIcon name="arrowRight" /></button></div>
          <ul class="tk-sched"><li v-for="e in schedule" :key="e.id"><i></i><b>{{ e.time || 'All day' }}</b><span>{{ e.title }}</span></li><li v-if="!schedule.length" class="cx-muted">Nothing scheduled.</li></ul>
          <button class="cx-btn sm block" @click="go('/calendar')">Open Calendar <HhIcon name="arrowRight" /></button></div>
        <div class="cx-panel tk-ai"><div class="cx-head"><span class="cx-ico"><HhIcon name="sparkles" /></span><div><h3>HawkAI™ Task Assistant</h3></div></div>
          <ul class="cx-list"><li><HhIcon name="checkCircle" class="cx-up" /> {{ today.length }} task{{ today.length === 1 ? '' : 's' }} due today.</li><li><HhIcon name="checkCircle" class="cx-up" /> {{ overdue.length }} overdue – follow up now.</li><li v-if="overdue[0]"><HhIcon name="arrowRight" class="cx-gold" /> Next: {{ overdue[0].title }}</li></ul>
          <button v-if="overdue[0]" class="cx-btn gold sm block" @click="start(overdue[0])"><HhIcon name="play" /> Take Action</button></div>
      </div>
    </div>

    <p v-if="notice" class="tk-notice">{{ notice }}</p>
    <div class="tk-bottom">
      <div class="cx-panel"><div class="cx-head"><span class="cx-ico"><HhIcon name="settings" /></span><div><h3>Automated Task Rules</h3></div><div class="cx-head-right"><span class="cx-chip green">{{ automations.length }} rules</span></div></div>
        <div class="tk-rules"><span v-for="(r, i) in rules" :key="i"><HhIcon :name="r.i" /><b>{{ r.t }}</b><small>{{ r.s }}</small></span></div></div>
      <div class="cx-panel"><div class="cx-head"><span class="cx-ico"><HhIcon name="barChart" /></span><div><h3>Task Reports &amp; Insights</h3></div></div>
        <div class="tk-reports"><button class="cx-btn" @click="go('/team')"><HhIcon name="users" /> Team Performance</button><button class="cx-btn" title="Shows the overdue tasks, oldest first" @click="showAging"><HhIcon name="clock" /> Task Aging</button><button class="cx-btn" @click="view = 'company'"><HhIcon name="pieChart" /> Department Breakdown</button><button class="cx-btn" @click="exportCsv"><HhIcon name="download" /> Task History (CSV)</button></div></div>
    </div>
  </div>
</template>

<script>
import { taskDueDay } from './taskDue.js';
const D = 864e5, sod = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
export default {
  name: 'TasksClientView',
  emits: ['navigate'],
  data: () => ({ tasks: [], events: [], automations: [], me: '', loaded: false, view: 'all', q: '', fStatus: 'open', fCat: '', fWho: '', fPri: '', fDue: '', page: 1, per: 8, day: sod(Date.now()), notice: '', busy: false }),
  computed: {
    views() { return [{ k: 'mine', l: 'My Tasks' }, { k: 'all', l: 'Team Tasks' }, { k: 'company', l: 'Company View' }]; },
    scoped() { return this.view === 'mine' && this.me ? this.tasks.filter(t => (t.assignee || '').toLowerCase() === this.me.toLowerCase()) : this.tasks; },
    open() { return this.scoped.filter(t => !t.done); }, done() { return this.scoped.filter(t => t.done); }, inProg() { return this.scoped.filter(t => !t.done && t.status === 'IN_PROGRESS'); },
    overdue() { return this.open.filter(t => this.isOverdue(t)); },
    today() { const s = sod(Date.now()); return this.open.filter(t => t.due != null && t.due >= s && t.due < s + D); },
    avgDays() { const c = this.done.filter(t => t.completedAt && t.created_at); if (!c.length) return '—'; const d = c.reduce((a, t) => a + (new Date(t.completedAt) - new Date(t.created_at)), 0) / c.length / D; return d.toFixed(1) + ' days'; },
    aging() { const lim = Date.now() - 7 * D; return this.open.filter(t => t.created_at && new Date(t.created_at).getTime() < lim).length; },
    rate() { return this.scoped.length ? Math.round((this.done.length / this.scoped.length) * 100) : 0; },
    kpis() { return [{ l: 'Total Tasks', v: this.scoped.length, i: 'clipboard', c: 'hi' }, { l: 'Completed (30 Days)', v: this.done.filter(t => !t.completedAt || new Date(t.completedAt) >= Date.now() - 30 * 864e5).length, i: 'checkCircle', c: 'g' }, { l: 'In Progress', v: this.inProg.length, i: 'refresh', c: '' }, { l: 'Overdue', v: this.overdue.length, i: 'alert', c: 'r' }, { l: 'Due Today', v: this.today.length, i: 'calendar', c: '' }, { l: 'Completion Rate', v: this.rate + '%', i: 'target', c: '' }]; },
    categories() { return [...new Set(this.tasks.map(t => t.category).filter(Boolean))]; },
    assignees() { return [...new Set(this.tasks.map(t => t.assignee).filter(Boolean))]; },
    filtered() {
      const q = this.q.trim().toLowerCase(), rank = t => (this.isOverdue(t) ? 0 : /high/i.test(t.priority) ? 1 : 2);
      return this.scoped.filter(t => (!this.fStatus || (this.fStatus === 'open' ? !t.done : t.status === this.fStatus)) && (!this.fCat || t.category === this.fCat) && (!this.fWho || t.assignee === this.fWho) && (!this.fPri || (t.priority || '').toLowerCase() === this.fPri.toLowerCase()) && this.dueOk(t)
        && (!q || [t.title, t.deal, t.description, t.category].join(' ').toLowerCase().includes(q))).sort((a, b) => (a.done - b.done) || rank(a) - rank(b) || (a.due || 9e15) - (b.due || 9e15));
    },
    pageRows() { return this.filtered.slice((this.page - 1) * this.per, this.page * this.per); },
    stages: () => [{ k: 'PENDING', l: 'To do' }, { k: 'IN_PROGRESS', l: 'In progress' }, { k: 'WAITING', l: 'Waiting on' }, { k: 'REVIEW', l: 'Review' }],
    pipeline() { return [{ l: 'To Do', c: 'b', items: this.open.filter(t => !['IN_PROGRESS', 'WAITING', 'REVIEW'].includes(t.status) && !this.isOverdue(t)) }, { l: 'In Progress', c: 'y', items: this.inProg }, { l: 'Waiting On', c: 'p', items: this.open.filter(t => t.status === 'WAITING') }, { l: 'Review', c: 'v', items: this.open.filter(t => t.status === 'REVIEW') }, { l: 'Overdue', c: 'r', items: this.overdue }, { l: 'Complete', c: 'g', items: this.done }]; },
    workload() { const m = {}; this.tasks.forEach(t => { const w = this.view === 'company' ? t.category || 'General' : t.assignee || 'Unassigned'; m[w] = m[w] || { who: w, open: 0, over: 0, done: 0 }; if (t.done) m[w].done++; else { m[w].open++; if (this.isOverdue(t)) m[w].over++; } }); return Object.values(m); },
    dayTitle() { return new Date(this.day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); },
    schedule() { const s = this.day; return this.events.filter(e => e.date && sod(e.date + 'T00:00:00') === s).sort((a, b) => String(a.time).localeCompare(String(b.time))); },
    rules() { return [{ i: 'mail', t: 'New Lead', s: 'Any source' }, { i: 'checkSquare', t: 'Auto-Create Tasks', s: 'Contact, verify, qualify' }, { i: 'home', t: 'Acquisitions', s: 'When qualified' }, { i: 'file', t: 'Contract Tasks', s: 'When offer accepted' }, { i: 'calendar', t: 'Closing Tasks', s: 'When under contract' }]; }
  },
  watch: { q() { this.page = 1; }, fStatus() { this.page = 1; }, fDue() { this.page = 1; }, view() { this.page = 1; } },
  async mounted() {
    try { const s = JSON.parse(sessionStorage.getItem('hushhawk_session') || localStorage.getItem('hushhawk_session') || 'null'); const u = s && (s.user || s); this.me = (u && u.name) || ''; } catch (e) { /* ignore */ }
    await this.load();
  },
  methods: {
    showAging() { this.view = 'all'; this.q = this.fCat = this.fWho = this.fPri = ''; this.fStatus = 'open'; this.fDue = 'over'; this.page = 1; this.$el.querySelector('.tk-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [t, c, a] = await Promise.all([J('/api/v1/tasks'), J('/api/v1/calendar'), J('/api/v1/automations')]);
      this.tasks = ((t && t.tasks) || []).map(x => ({ ...x, due: taskDueDay(x) })); this.events = (c && c.events) || []; this.automations = (a && a.automations) || [];
      this.loaded = true;
    },
    go(p) { this.$emit('navigate', p); },
    dueOk(t) { const s = sod(Date.now()); switch (this.fDue) { case 'over': return this.isOverdue(t); case 'today': return t.due === s; case 'week': return t.due != null && t.due >= s && t.due < s + 7 * D; case 'none': return t.due == null; default: return true; } },
    isOverdue(t) { return !t.done && t.due != null && t.due < sod(Date.now()); },
    dueLabel(t) { if (t.due == null) return 'No date'; const s = sod(Date.now()); return t.due === s ? 'Today' : t.due === s + D ? 'Tomorrow' : new Date(t.due).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); },
    priCls(t) { return /high|urgent/i.test(t.priority) ? 'red' : /low/i.test(t.priority) ? 'green' : 'yellow'; },
    iconFor(t) { const s = (t.title + ' ' + t.category).toLowerCase(); return /call|phone/.test(s) ? 'phone' : /title|contract|sign/.test(s) ? 'file' : /buyer/.test(s) ? 'users' : /email|mail/.test(s) ? 'mail' : /inspect|verify|condition/.test(s) ? 'search' : 'home'; },
    shift(n) { this.day += n * D; },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { await fn(); this.notice = ok; await this.load(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    setDone(t, v) { this.run(() => this.call('/api/v1/tasks/' + t.id, 'PATCH', { done: v }), v ? 'Task completed.' : 'Task reopened.'); },
    stageOf(t) { return ['IN_PROGRESS', 'WAITING', 'REVIEW'].includes(t.status) ? t.status : 'PENDING'; },
    setStage(t, k) { const g = this.stages.find(x => x.k === k); this.run(() => this.call('/api/v1/tasks/' + t.id, 'PATCH', { status: k }), '"' + t.title + '" moved to ' + (g ? g.l : k) + '.').then(() => this.$forceUpdate()); },
    start(t) { this.run(() => this.call('/api/v1/tasks/' + t.id, 'PATCH', { status: 'IN_PROGRESS' }), '"' + t.title + '" is now in progress.'); },
    newTask(prefix = '', cat = 'General') {
      const title = window.prompt('Task title:', prefix); if (!title || title === prefix) return;
      const due = window.prompt('Due date (MM/DD/YYYY):', new Date(Date.now() + D).toLocaleDateString('en-US')); if (due === null) return;
      const pri = window.prompt('Priority (High, Medium, Low):', 'Medium') || 'Medium';
      this.run(() => this.call('/api/v1/tasks', 'POST', { title, category: cat, dueDate: due, priority: pri }), 'Task created.');
    },
    bulkAssign() {
      const list = this.filtered.filter(t => !t.done);
      if (!list.length) { this.notice = 'No open tasks in the current list to assign.'; return; }
      const who = window.prompt('Assign the ' + list.length + ' open task(s) in the current list to (team member name):', this.fWho || this.me || '');
      if (!who || !who.trim()) return;
      this.run(async () => {
        let ok = 0;
        for (const t of list) { const j = await this.call('/api/v1/tasks/' + t.id, 'PATCH', { assignee: who.trim() }); if (j.assignee === undefined) throw new Error('the server needs the latest update before tasks can be reassigned'); ok++; }
        return ok;
      }, list.length + ' task(s) assigned to ' + who.trim() + '.');
    },
    exportCsv() {
      const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const rows = [['Title', 'Category', 'Priority', 'Due', 'Status', 'Assignee', 'Created'], ...this.tasks.map(t => [t.title, t.category, t.priority, t.dueDate, t.status, t.assignee, t.created_at])];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'tasks.csv'; a.click();
    }
  }
};
</script>

<style scoped>
.tk-sub { padding-left: 18px; border-left: 1px solid rgba(233, 196, 106, .5); font-size: 18px; color: #fff; }
.tk-kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
.tk-kpi { display: flex; align-items: center; gap: 14px; padding: 12px 16px; color: var(--cx-gold); } .tk-kpi span { display: block; font-size: 13.5px; font-weight: 700; color: #fff; } .tk-kpi strong { font-size: 28px; font-weight: 800; color: #fff; line-height: 1.1; }
.tk-kpi.hi { border-color: #e9c46a; } .tk-kpi.g .hh-icon { color: #5fe59b; } .tk-kpi.r .hh-icon { color: #ff6b66; }
.tk-filters { display: grid; grid-template-columns: 1.5fr repeat(5, minmax(0, 1fr)) auto; gap: 10px; padding: 10px 14px; }
.tk-search { display: flex; align-items: center; gap: 8px; padding: 0 12px; border-radius: 10px; background: #fff; color: #33445e; } .tk-search input { flex: 1; height: 38px; border: 0; outline: none; background: transparent !important; font: 500 13.5px 'Inter', sans-serif; color: #13213a; }
.tk-grid { display: grid; grid-template-columns: 220px 1.15fr 1.3fr 270px; gap: 12px; align-items: stretch; }
.tk-side, .tk-mid { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
/* Every column fills the row, so no empty space sits under a shorter column: the last card in each grows. */
.tk-side:first-child > .cx-panel:last-child, .tk-side:last-child > .cx-panel:first-child, .tk-mid > .tk-two { flex: 1 1 auto; } .tk-two > .cx-panel { min-height: 0; }
.tk-list { display: flex; flex-direction: column; } .tk-list > ul { flex: 1 1 auto; } .tk-foot { margin-top: auto; padding-top: 10px; }
.tk-sum { list-style: none; margin: 0; padding: 0; } .tk-sum li { display: flex; gap: 8px; align-items: center; padding: 7px 8px; border-radius: 8px; font-size: 13px; color: #13213a; } .tk-sum b { margin-left: auto; } .tk-sum .hh-icon { color: #1d5ead; }
.tk-sum .y { background: #fff6dc; } .tk-sum .r { color: #b42320; } .tk-sum .r .hh-icon { color: #b42320; } .tk-sum .g { background: #e7f8ee; } .tk-sum .g .hh-icon { color: #137a40; }
.tk-qa { display: flex; flex-direction: column; gap: 6px; } .tk-qa .cx-btn { justify-content: flex-start; }
.tk-list ul { list-style: none; margin: 0; padding: 0; }
.tk-list li { display: flex; gap: 8px; align-items: center; padding: 8px 4px; border-bottom: 1px solid #e3e9f3; } .tk-list li.done .tk-t b { text-decoration: line-through; color: #7d8aa3; }
.tk-check { background: none; border: 0; padding: 0; cursor: pointer; color: #1d9a55; display: grid; font-size: 17px; }
.tk-ico { color: #1d5ead; } .tk-t { flex: 1; min-width: 0; } .tk-t b { display: block; font-size: 13px; color: #0c1a33; } .tk-t small { display: block; font-size: 11.5px; color: #4a5a75; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tk-when { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; } .tk-when small { font-size: 11px; color: #4a5a75; display: flex; gap: 3px; align-items: center; } .tk-when small.late { color: #b42320; font-weight: 700; }
.tk-empty { justify-content: center; color: #5b6b86; } .tk-foot { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; color: #4a5a75; }
.tk-pipe { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
.tk-col.p header { background: #ece3fb; color: #4b2a85; } .tk-col.v header { background: #dff3f6; color: #0d5561; }
.tk-stage { flex: none; padding: 5px 6px; border-radius: 7px; border: 1px solid #c9d5e8; background: #fff; color: #13213a; font: 600 12px 'Inter', sans-serif; cursor: pointer; }
.tk-col { display: flex; flex-direction: column; gap: 5px; min-width: 0; } .tk-col header { padding: 8px; border-radius: 9px; text-align: center; } .tk-col header b { display: block; font-size: 12.5px; } .tk-col header strong { font-size: 22px; }
.tk-col span { padding: 6px 8px; border-radius: 7px; border: 1px solid #d6e0ee; background: #fff; font-size: 11.5px; color: #13213a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .tk-col em { font-style: normal; text-align: center; font-size: 11.5px; color: #5b6b86; }
.tk-col.b header { background: #d9e8fb; color: #12305e; } .tk-col.y header { background: #fbeec5; color: #6b4f0e; } .tk-col.r header { background: #fde2e1; color: #8a1b18; } .tk-col.g header { background: #d4f3e1; color: #0f5e31; }
.tk-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 12px; }
.tk-perf { display: grid; grid-template-columns: 1fr auto; gap: 6px 10px; margin: 0; font-size: 13px; color: #13213a; } .tk-perf dd { margin: 0; font-weight: 800; }
.tk-day { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; } .tk-day b { font-size: 13.5px; color: #0c1a33; }
.tk-sched { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 6px; } .tk-sched li { display: flex; gap: 8px; align-items: baseline; font-size: 12.5px; color: #13213a; } .tk-sched i { width: 3px; align-self: stretch; border-radius: 2px; background: #1d5ead; } .tk-sched b { white-space: nowrap; }
.tk-side:last-child > .cx-panel:first-child { display: flex; flex-direction: column; } .tk-side:last-child > .cx-panel:first-child > .cx-btn.block { margin-top: auto; }
.tk-ai { border-color: rgba(233, 196, 106, .55); } .tk-ai .cx-list li { font-size: 12.5px; } .tk-ai .cx-btn { margin-top: 10px; }
.tk-bottom { display: grid; grid-template-columns: 1.6fr 1fr; gap: 12px; }
.tk-rules { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; } .tk-rules span { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 10px 6px; border-radius: 10px; background: #f7f9fd; text-align: center; color: #1d5ead; } .tk-rules b { font-size: 12.5px; color: #0c1a33; } .tk-rules small { font-size: 11px; color: #4a5a75; }
.tk-reports { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.tk-notice { margin: 0; padding: 8px 12px; border-radius: 10px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 13px; }
@media (max-width: 1700px) { .tk-grid { grid-template-columns: 210px minmax(0, 1fr) minmax(0, 1.1fr); } .tk-grid > .tk-side:last-child { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; } }
@media (max-width: 1700px) { .tk-two { grid-template-columns: 1fr; } }
@media (max-width: 1400px) { .tk-grid { grid-template-columns: 1fr 1fr; } .tk-kpis { grid-template-columns: repeat(3, 1fr); } .tk-sub { display: none; } }
.tk-wl { table-layout: fixed; width: 100%; } .tk-wl td, .tk-wl th { padding: 6px 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
