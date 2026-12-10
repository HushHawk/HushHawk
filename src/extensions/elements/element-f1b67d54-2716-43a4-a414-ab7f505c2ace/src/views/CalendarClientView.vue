<template>
  <div class="cx-page cal">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="calendar" /></span>
      <div><h1>Calendar &amp; Scheduling</h1><p>Company calendar · appointments · deadlines · closings · reminders</p></div>
      <div class="cal-sub">Operations Scheduling Command Center</div>
      <div class="cx-title-actions">
        <span class="cx-chip green"><HhIcon name="checkCircle" /> HushHawk calendar live</span>
        <button class="cx-btn" disabled title="Google Calendar sync needs the client's Google account"><HhIcon name="globe" /> Google Calendar</button>
        <button class="cx-btn" disabled title="Outlook sync needs the client's Microsoft account"><HhIcon name="mail" /> Outlook</button>
        <button class="cx-btn gold" @click="openNew()"><HhIcon name="plus" /> New Event</button>
      </div>
    </div>

    <div class="cal-kpis">
      <div v-for="k in kpis" :key="k.l" class="cx-panel cal-kpi" :class="k.c"><HhIcon :name="k.i" :size="26" /><div><span>{{ k.l }}</span><strong>{{ k.v }}</strong></div></div>
    </div>

    <div class="cal-bar">
      <div class="cx-tabs flat"><button v-for="s in scopes" :key="s.k" :class="{ on: scope === s.k }" @click="scope = s.k"><HhIcon :name="s.i" /> {{ s.l }}</button></div>
      <div class="cx-tabs flat"><button :class="{ on: mode === 'week' }" @click="mode = 'week'">Week</button><button :class="{ on: mode === 'agenda' }" @click="mode = 'agenda'"><HhIcon name="list" /> Agenda</button></div>
    </div>

    <div class="cal-grid">
      <div class="cal-side">
        <div class="cx-panel light cal-mini">
          <div class="cal-mini-head"><button class="cx-btn sm" @click="moveMonth(-1)"><HhIcon name="arrowLeft" /></button><b>{{ monthTitle }}</b><button class="cx-btn sm" @click="moveMonth(1)"><HhIcon name="arrowRight" /></button></div>
          <div class="cal-mini-grid"><span v-for="d in ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']" :key="d" class="h">{{ d }}</span>
            <button v-for="d in monthDays" :key="d.key" :class="{ out: !d.in, today: d.today, wk: d.inWeek, dot: d.has }" @click="weekStart = startOfWeek(d.t)">{{ d.n }}</button></div>
        </div>
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="layers" /></span><div><h3>Calendars</h3></div></div>
          <label v-for="c in kinds" :key="c.k" class="cal-kind"><input type="checkbox" v-model="shown" :value="c.k" /><i :class="c.k"></i>{{ c.l }}<em>{{ all.filter(e => e.kind === c.k).length }}</em></label></div>
        <div class="cx-panel cal-ai"><div class="cx-head"><span class="cx-ico"><HhIcon name="sparkles" /></span><div><h3>HawkAI™ Scheduling</h3></div></div>
          <ul class="cx-list"><li><HhIcon :name="conflicts ? 'alert' : 'checkCircle'" :class="conflicts ? 'cx-down' : 'cx-up'" /> {{ conflicts ? conflicts + ' time conflict' + (conflicts > 1 ? 's' : '') + ' this week' : 'No conflicts this week' }}</li><li><HhIcon name="checkCircle" class="cx-up" /> {{ weekDeadlines }} deadline{{ weekDeadlines === 1 ? '' : 's' }} this week</li><li><HhIcon name="checkCircle" class="cx-up" /> {{ overdueItems.length }} overdue item{{ overdueItems.length === 1 ? '' : 's' }}</li></ul></div>
      </div>

      <div class="cx-panel light cal-main">
        <div class="cal-main-head"><button class="cx-btn sm" @click="weekStart -= 7 * D"><HhIcon name="arrowLeft" /></button><HhIcon name="calendar" :size="22" /><h2>Week of {{ weekTitle }}</h2><button class="cx-btn sm" @click="weekStart += 7 * D"><HhIcon name="arrowRight" /></button><button class="cx-btn sm blue" @click="weekStart = startOfWeek(Date.now())">Today</button></div>
        <div v-if="mode === 'week'" class="cal-week">
          <div class="cal-hours"><span class="corner"></span><span class="allday">All day</span><span v-for="h in hours" :key="h">{{ hourLabel(h) }}</span></div>
          <div v-for="d in weekDays" :key="d.t" class="cal-day" :class="{ today: d.today }" @dblclick="openNew(d.iso)">
            <header><b>{{ d.wd }}</b><small>{{ d.label }}</small></header>
            <div class="allday"><button v-for="e in d.allDay" :key="e.id" class="cal-ev" :class="e.kind" @click="sel = e"><HhIcon :name="kindIcon(e.kind)" /> {{ e.title }}</button></div>
            <div class="cal-slots"><i v-for="h in hours" :key="h"></i>
              <button v-for="e in d.timed" :key="e.id" class="cal-ev abs" :class="[e.kind, { on: sel && sel.id === e.id }]" :style="{ top: (e.min - hours[0] * 60) * px + 'px', height: Math.max(28, e.dur * px - 2) + 'px' }" @click="sel = e"><b><HhIcon :name="kindIcon(e.kind)" /> {{ e.title }}</b><small>{{ e.time }}</small></button></div>
          </div>
        </div>
        <ul v-else class="cal-agenda"><li v-for="e in upcoming30" :key="e.id" @click="sel = e"><i :class="e.kind"></i><b>{{ dayLabel(e.t) }}</b><span>{{ e.time || 'All day' }}</span><em>{{ e.title }}</em><small>{{ e.where }}</small></li><li v-if="!upcoming30.length" class="cx-muted">Nothing in the next 30 days.</li></ul>
        <div class="cal-glance"><span><HhIcon name="barChart" /> This week at a glance</span><b>{{ wk('appt') }}</b> Appointments <b>{{ wk('deadline') }}</b> Deadlines <b>{{ wk('closing') }}</b> Closings <b>{{ wk('task') }}</b> Tasks</div>
      </div>

      <div class="cal-side">
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="bell" /></span><div><h3>Upcoming &amp; Reminders</h3></div></div>
          <div class="cx-tabs flat cal-up-tabs"><button :class="{ on: upTab === 7 }" @click="upTab = 7">Next 7 Days</button><button :class="{ on: upTab === 30 }" @click="upTab = 30">Next 30 Days</button><button :class="{ on: upTab === 0 }" class="red" @click="upTab = 0">Overdue ({{ overdueItems.length }})</button></div>
          <ul class="cal-up"><li v-for="e in upList.slice(0, 6)" :key="e.id" @click="sel = e"><HhIcon :name="kindIcon(e.kind)" :class="e.kind" /><div><b>{{ e.title }}</b><small>{{ e.where || kindName(e.kind) }}</small></div><span>{{ dayLabel(e.t) }}<small>{{ e.time }}</small></span></li><li v-if="!upList.length" class="cx-muted">Nothing here.</li></ul></div>
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="calendar" /></span><div><h3>Selected Event Details</h3></div></div>
          <div v-if="!sel" class="cx-empty">Click an event to see its details.</div>
          <template v-else>
            <div class="cal-sel" :class="sel.kind"><b>{{ sel.title }}</b><small>{{ sel.where || kindName(sel.kind) }}</small></div>
            <dl class="cal-dl"><dt><HhIcon name="user" /> Responsible</dt><dd>{{ sel.who || '—' }}</dd><dt><HhIcon name="calendar" /> Date &amp; Time</dt><dd>{{ dayLabel(sel.t) }}{{ sel.time ? ' · ' + sel.time : '' }}</dd><dt><HhIcon name="tag" /> Type</dt><dd>{{ kindName(sel.kind) }}</dd><dt v-if="sel.notes"><HhIcon name="info" /> Notes</dt><dd v-if="sel.notes">{{ sel.notes }}</dd></dl>
            <div class="cal-sel-btns"><button class="cx-btn sm" @click="go(sel.kind === 'closing' || sel.kind === 'deadline' ? '/contracts' : '/acquisitions')"><HhIcon name="home" /> View Deal</button><button class="cx-btn sm" @click="go('/tasks')"><HhIcon name="checkSquare" /> View Tasks</button><button v-if="sel.src === 'event'" class="cx-btn sm red" :disabled="busy" @click="remove(sel)"><HhIcon name="trash" /> Delete</button></div>
          </template>
        </div>
      </div>
    </div>

    <div v-if="form" class="cal-modal" @click.self="form = null">
      <form class="cx-panel cal-form" @submit.prevent="save">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="plus" /></span><div><h3>New Event</h3></div><div class="cx-head-right"><button type="button" class="cx-btn sm" @click="form = null"><HhIcon name="x" /></button></div></div>
        <label class="cx-field">Title<input v-model="form.title" required placeholder="Seller meeting – 9102 San Jose Blvd" /></label>
        <div class="cal-two"><label class="cx-field">Type<select v-model="form.type"><option v-for="c in kinds.filter(k => k.k !== 'task')" :key="c.k" :value="c.k">{{ c.l }}</option></select></label><label class="cx-field">Responsible<input v-model="form.rep" /></label></div>
        <div class="cal-two"><label class="cx-field">Date<input v-model="form.date" type="date" required /></label><label class="cx-field">Time<input v-model="form.time" type="time" required /></label></div>
        <label class="cx-field">Address<input v-model="form.address" /></label>
        <label class="cx-field">Notes<input v-model="form.notes" /></label>
        <button class="cx-btn gold block" :disabled="busy"><HhIcon name="save" /> Save Event</button>
      </form>
    </div>
    <p v-if="notice" class="cal-notice">{{ notice }}</p>
  </div>
</template>

<script>
const D = 864e5;
const sod = t => { const x = new Date(t); x.setHours(0, 0, 0, 0); return x.getTime(); };
const KINDS = [{ k: 'appt', l: 'Appointments', i: 'users' }, { k: 'meeting', l: 'Team Meetings', i: 'messages' }, { k: 'inspection', l: 'Inspections', i: 'search' }, { k: 'deadline', l: 'Contract Deadlines', i: 'alert' }, { k: 'closing', l: 'Closings', i: 'flag' }, { k: 'task', l: 'Follow-Ups & Tasks', i: 'checkSquare' }];
const kindOf = t => { t = String(t || '').toLowerCase(); return /inspect|walk/.test(t) ? 'inspection' : /deadline|emd|expire/.test(t) ? 'deadline' : /clos/.test(t) ? 'closing' : /team|meeting|standup|review/.test(t) ? 'meeting' : KINDS.some(k => k.k === t) ? t : 'appt'; };
const parseTime = s => { const m = String(s || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i); if (!m) return null; let h = +m[1]; const mm = +(m[2] || 0), ap = (m[3] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return h * 60 + mm; };
export default {
  name: 'CalendarClientView',
  emits: ['navigate'],
  data: () => ({ D, events: [], tasks: [], contracts: [], weekStart: 0, month: 0, mode: 'week', scope: 'company', shown: KINDS.map(k => k.k), upTab: 7, sel: null, form: null, notice: '', busy: false, px: 0.9 }),
  computed: {
    kinds() { return KINDS; },
    scopes() { return [{ k: 'company', l: 'Company Calendar', i: 'users' }, { k: 'closing', l: 'Closing Calendar', i: 'handshake' }, { k: 'deadline', l: 'Deadline Calendar', i: 'calendar' }]; },
    hours() { return [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]; },
    all() {
      const ev = this.events.map(e => { const t = sod(e.date + 'T00:00:00'), min = parseTime(e.time); return { id: 'e' + e.id, rid: e.id, src: 'event', t, min, dur: 60, time: e.time, title: e.title, kind: kindOf(e.type || e.title), where: e.address, who: e.rep, notes: e.notes }; });
      const tk = this.tasks.filter(x => !x.done && x.dueDate).map(x => ({ id: 't' + x.id, src: 'task', t: sod(x.dueDate), min: null, time: '', title: x.title, kind: /contract|deadline/i.test(x.category) ? 'deadline' : 'task', where: x.deal, who: x.assignee, notes: x.description }));
      const cl = this.contracts.filter(c => c.closingDate).map(c => ({ id: 'c' + c.id, src: 'contract', t: sod(c.closingDate), min: null, time: '', title: 'Closing – ' + c.address, kind: 'closing', where: c.address, who: c.titleAgency || '', notes: c.code }));
      return [...ev, ...tk, ...cl];
    },
    visible() { const scope = this.scope === 'company' ? null : this.scope; return this.all.filter(e => this.shown.includes(e.kind) && (!scope || e.kind === scope)); },
    weekDays() {
      const today = sod(Date.now());
      return Array.from({ length: 7 }, (_, i) => { const t = this.weekStart + i * D, d = new Date(t), items = this.visible.filter(e => e.t === t);
        return { t, today: t === today, iso: d.toISOString().slice(0, 10), wd: d.toLocaleDateString('en-US', { weekday: 'short' }), label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), allDay: items.filter(e => e.min == null), timed: items.filter(e => e.min != null) }; });
    },
    weekTitle() { const a = new Date(this.weekStart), b = new Date(this.weekStart + 6 * D), m = d => d.toLocaleDateString('en-US', { month: 'long' }); return m(a) + ' ' + a.getDate() + ' – ' + (a.getMonth() === b.getMonth() ? '' : m(b) + ' ') + b.getDate() + ', ' + b.getFullYear(); },
    monthTitle() { return new Date(this.month).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); },
    monthDays() {
      const m = new Date(this.month), first = new Date(m.getFullYear(), m.getMonth(), 1), start = sod(first.getTime() - first.getDay() * D), today = sod(Date.now()), has = new Set(this.visible.map(e => e.t));
      return Array.from({ length: 42 }, (_, i) => { const t = start + i * D, d = new Date(t); return { key: t, t, n: d.getDate(), in: d.getMonth() === m.getMonth(), today: t === today, inWeek: t >= this.weekStart && t < this.weekStart + 7 * D, has: has.has(t) }; });
    },
    inWeek() { return this.visible.filter(e => e.t >= this.weekStart && e.t < this.weekStart + 7 * D); },
    overdueItems() { const n = sod(Date.now()); return this.all.filter(e => e.t < n && e.src !== 'event' && e.kind !== 'closing').sort((a, b) => a.t - b.t); },
    upcoming30() { const n = sod(Date.now()); return this.visible.filter(e => e.t >= n && e.t < n + 30 * D).sort((a, b) => a.t - b.t || (a.min || 0) - (b.min || 0)); },
    upList() { const n = sod(Date.now()); return this.upTab === 0 ? this.overdueItems : this.all.filter(e => e.t >= n && e.t < n + this.upTab * D).sort((a, b) => a.t - b.t); },
    conflicts() { let c = 0; this.weekDays.forEach(d => { const t = d.timed.slice().sort((a, b) => a.min - b.min); for (let i = 1; i < t.length; i++) if (t[i].min < t[i - 1].min + t[i - 1].dur) c++; }); return c; },
    weekDeadlines() { return this.inWeek.filter(e => e.kind === 'deadline').length; },
    kpis() {
      const n = sod(Date.now()), c = k => this.all.filter(e => e.kind === k && e.t >= n).length;
      return [{ l: 'Total Upcoming', v: this.all.filter(e => e.t >= n).length, i: 'calendar', c: 'hi' }, { l: 'Action Needed', v: this.overdueItems.length, i: 'alert', c: 'r' }, { l: 'Appointments', v: c('appt'), i: 'users' }, { l: 'Deadlines', v: c('deadline'), i: 'file' },
        { l: 'Closings', v: c('closing'), i: 'handshake' }, { l: 'Team Meetings', v: c('meeting'), i: 'messages' }, { l: 'Tasks Due', v: c('task'), i: 'checkSquare' }, { l: 'This Week', v: this.inWeek.length, i: 'target' }];
    }
  },
  created() { this.weekStart = this.startOfWeek(Date.now()); this.month = sod(Date.now()); },
  async mounted() { await this.load(); },
  methods: {
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [e, t, c] = await Promise.all([J('/api/v1/calendar'), J('/api/v1/tasks'), J('/api/v1/contracts')]);
      this.events = (e && e.events) || []; this.tasks = (t && t.tasks) || []; this.contracts = (c && c.contracts) || [];
      if (!this.sel) this.sel = this.upcoming30[0] || null;
    },
    go(p) { this.$emit('navigate', p); },
    startOfWeek(t) { const d = new Date(sod(t)); return d.getTime() - d.getDay() * D; },
    moveMonth(n) { const d = new Date(this.month); this.month = new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); },
    hourLabel(h) { return (h % 12 || 12) + ':00 ' + (h < 12 ? 'AM' : 'PM'); },
    kindIcon(k) { return (KINDS.find(x => x.k === k) || KINDS[0]).i; },
    kindName(k) { return (KINDS.find(x => x.k === k) || KINDS[0]).l; },
    dayLabel(t) { return new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); },
    wk(k) { return this.inWeek.filter(e => e.kind === k).length; },
    openNew(iso) { this.form = { title: '', type: 'appt', rep: '', date: iso || new Date().toISOString().slice(0, 10), time: '10:00', address: '', notes: '' }; },
    async save() {
      const f = this.form, [h, m] = f.time.split(':').map(Number), time = (h % 12 || 12) + ':' + String(m).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM');
      this.busy = true; this.notice = '';
      try { const r = await fetch('/api/v1/calendar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, time, type: f.type }) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); this.form = null; this.notice = 'Event saved.'; await this.load(); this.weekStart = this.startOfWeek(new Date(f.date + 'T00:00:00').getTime()); }
      catch (e) { this.notice = 'Not saved: ' + e.message; }
      this.busy = false;
    },
    async remove(e) {
      if (!window.confirm('Delete "' + e.title + '"? This cannot be undone.')) return;
      this.busy = true; try { const r = await fetch('/api/v1/calendar/events/' + e.rid, { method: 'DELETE' }); if (!r.ok) throw new Error('HTTP ' + r.status); this.sel = null; this.notice = 'Event deleted.'; await this.load(); } catch (err) { this.notice = 'Not deleted: ' + err.message; } this.busy = false;
    }
  }
};
</script>

<style scoped>
.cal-sub { padding-left: 18px; border-left: 1px solid rgba(233, 196, 106, .5); font-size: 17px; color: #fff; }
.cal-kpis { display: grid; grid-template-columns: repeat(8, 1fr); gap: 8px; }
.cal-kpi { display: flex; align-items: center; gap: 10px; padding: 10px 12px; color: var(--cx-gold); } .cal-kpi span { display: block; font-size: 12px; font-weight: 700; color: #fff; white-space: nowrap; } .cal-kpi strong { font-size: 24px; font-weight: 800; color: #fff; line-height: 1.1; }
.cal-kpi.hi { border-color: #e9c46a; } .cal-kpi.r .hh-icon { color: #ff6b66; }
.cal-bar { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.cal-grid { display: grid; grid-template-columns: 250px minmax(0, 1fr) 320px; gap: 12px; align-items: start; }
.cal-side { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.cal-mini-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; } .cal-mini-head b { font-size: 15px; color: #0c1a33; }
.cal-mini-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; text-align: center; }
.cal-mini-grid .h { font-size: 11px; font-weight: 700; color: #5b6b86; } .cal-mini-grid button { position: relative; height: 28px; border: 0; border-radius: 6px; background: none; font: 600 12.5px 'Plus Jakarta Sans', sans-serif; color: #13213a; cursor: pointer; }
.cal-mini-grid button.out { color: #a8b3c6; } .cal-mini-grid button.wk { background: #e3edfb; } .cal-mini-grid button.today { background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; }
.cal-mini-grid button.dot::after { content: ''; position: absolute; left: 50%; bottom: 2px; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: #1d5ead; }
.cal-kind { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 13px; color: #13213a; cursor: pointer; } .cal-kind em { margin-left: auto; font-style: normal; color: #5b6b86; font-size: 12px; }
.cal-kind i, .cal-agenda i { width: 10px; height: 10px; border-radius: 50%; }
.appt { --k: #1d5ead; } .meeting { --k: #7d55d8; } .inspection { --k: #0f9bb5; } .deadline { --k: #d9473f; } .closing { --k: #d6a446; } .task { --k: #e98a2a; }
.cal-kind i, .cal-agenda i { background: var(--k); }
.cal-ai { border-color: rgba(233, 196, 106, .55); } .cal-ai .cx-list li { font-size: 12.5px; }
.cal-main { padding: 12px; }
.cal-main-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; color: #1d5ead; } .cal-main-head h2 { margin: 0 auto 0 4px; font-family: 'Playfair Display', Georgia, serif; font-size: 22px; color: #0c1a33; }
.cal-week { display: grid; grid-template-columns: 64px repeat(7, minmax(0, 1fr)); border: 1px solid #d6e0ee; border-radius: 10px; overflow: hidden; }
.cal-hours { display: flex; flex-direction: column; background: #f3f6fb; } .cal-hours span { height: 54px; font-size: 11px; color: #4a5a75; padding: 2px 6px; text-align: right; box-sizing: border-box; } .cal-hours .corner { height: 44px; } .cal-hours .allday { height: 40px; display: flex; align-items: center; justify-content: flex-end; font-weight: 700; }
.cal-day { border-left: 1px solid #e3e9f3; min-width: 0; } .cal-day header { height: 44px; display: flex; flex-direction: column; align-items: center; justify-content: center; background: linear-gradient(180deg, #17407a, #0e2c58); color: #fff; } .cal-day header b { font-size: 14px; } .cal-day header small { font-size: 11px; color: #cfe2ff; }
.cal-day.today header { background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; } .cal-day.today header small { color: #3a2a08; } .cal-day.today { background: #fffaf0; }
.cal-day .allday { height: 40px; padding: 3px; box-sizing: border-box; overflow: auto; border-bottom: 1px solid #d6e0ee; display: flex; flex-direction: column; gap: 2px; }
.cal-slots { position: relative; } .cal-slots > i { display: block; height: 54px; border-bottom: 1px dashed #e8edf5; box-sizing: border-box; }
.cal-ev { display: flex; flex-direction: column; gap: 1px; padding: 3px 6px; border: 0; border-left: 3px solid var(--k); border-radius: 6px; background: color-mix(in srgb, var(--k) 14%, #fff); color: #0c1a33; font: 600 11px 'Plus Jakarta Sans', sans-serif; text-align: left; cursor: pointer; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cal-ev.abs { position: absolute; left: 3px; right: 3px; } .cal-ev b { font-size: 11px; display: flex; gap: 3px; align-items: center; overflow: hidden; } .cal-ev small { font-size: 10.5px; color: #4a5a75; } .cal-ev.on { box-shadow: 0 0 0 2px #e9c46a; } .cal-ev .hh-icon { color: var(--k); flex: none; }
.cal-agenda { list-style: none; margin: 0; padding: 0; } .cal-agenda li { display: grid; grid-template-columns: 12px 130px 80px 1fr auto; gap: 10px; align-items: center; padding: 9px 6px; border-bottom: 1px solid #e3e9f3; font-size: 13px; color: #13213a; cursor: pointer; } .cal-agenda em { font-style: normal; font-weight: 700; } .cal-agenda small { color: #5b6b86; }
.cal-glance { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 10px; padding: 10px 14px; border-radius: 10px; background: linear-gradient(90deg, #0e2c58, #17407a); color: #dbe5f5; font-size: 13px; } .cal-glance span { display: flex; gap: 6px; align-items: center; font-weight: 700; color: #fff; margin-right: auto; } .cal-glance b { font-size: 18px; color: var(--cx-gold); margin-left: 8px; }
.cal-up-tabs button { padding: 5px 10px; font-size: 11.5px; } .cal-up-tabs button.red { border-color: rgba(239, 83, 80, .5); }
.cal-up { list-style: none; margin: 8px 0 0; padding: 0; } .cal-up li { display: flex; gap: 10px; align-items: center; padding: 7px 0; border-bottom: 1px solid #e3e9f3; cursor: pointer; } .cal-up li > .hh-icon { color: var(--k); font-size: 17px; } .cal-up div { flex: 1; min-width: 0; } .cal-up b { display: block; font-size: 12.5px; color: #0c1a33; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .cal-up small { display: block; font-size: 11px; color: #5b6b86; } .cal-up span { text-align: right; font-size: 11.5px; color: #13213a; white-space: nowrap; }
.cal-sel { padding: 10px 12px; border-radius: 10px; border-left: 4px solid var(--k); background: color-mix(in srgb, var(--k) 12%, #fff); } .cal-sel b { display: block; font-size: 16px; color: #0c1a33; } .cal-sel small { color: #33445e; }
.cal-dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 10px; margin: 10px 0; font-size: 12.5px; color: #13213a; } .cal-dl dt { display: flex; gap: 6px; align-items: center; font-weight: 700; } .cal-dl dt .hh-icon { color: #1d5ead; } .cal-dl dd { margin: 0; }
.cal-sel-btns { display: flex; gap: 6px; flex-wrap: wrap; }
.cal-modal { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; background: rgba(3, 10, 24, .65); backdrop-filter: blur(3px); }
.cal-form { width: 440px; display: flex; flex-direction: column; gap: 10px; } .cal-two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.cal-notice { margin: 0; padding: 8px 12px; border-radius: 10px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 13px; }
@media (max-width: 1600px) { .cal-kpis { grid-template-columns: repeat(4, 1fr); } .cal-grid { grid-template-columns: 230px minmax(0, 1fr); } .cal-grid > .cal-side:last-child { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; } .cal-sub { display: none; } }
</style>
