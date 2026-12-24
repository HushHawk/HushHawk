<template>
  <div class="cx-page cal" ref="root" :class="{ full }">
    <div v-if="hov && hov.link" class="cal-pop" :class="{ up: hovUp }" :style="{ left: hovX + 'px', top: hovY + 'px' }" @mouseenter="hoverKeep" @mouseleave="hoverOff"><b>{{ hov.title }}</b><small>{{ dayLabel(hov.t) }}{{ hov.time ? ' · ' + hov.time : '' }}</small><a class="cal-join" :href="hov.link" target="_blank" rel="noopener" @click="hov = null"><HhIcon name="video" /> {{ joinLabel(hov) }}</a><button class="cx-btn sm" @click="pickEv(hov)"><HhIcon name="info" /> Details</button></div>
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="calendar" /></span>
      <div><h1>Calendar &amp; Scheduling</h1><p>Company calendar · appointments · deadlines · closings · reminders</p></div>
      <div class="cal-sub">Operations Scheduling Command Center</div>
      <div class="cx-title-actions">
        <span class="cx-chip green"><HhIcon name="checkCircle" /> HushHawk calendar live</span>
        <button v-for="p in syncButtons" :key="p.k" class="cx-btn" :class="{ green: p.connected, red: p.problem }" :disabled="busy || !p.configured" :title="p.title" @click="syncClick(p)"><HhIcon :name="p.problem ? 'alert' : p.connected ? 'checkCircle' : p.icon" /> {{ p.l }}</button>
        <button class="cx-btn" :class="{ green: links.length }" title="Add a Facebook, Google, Outlook, Apple or Calendly calendar by its iCal link" @click="showLinks = !showLinks"><HhIcon name="link" /> Calendar Links ({{ links.length }})</button>
        <button class="cx-btn gold" @click="openNew()"><HhIcon name="plus" /> New Event</button>
      </div>
    </div>

    <!-- Calendar links: any calendar shared as an iCal (.ics) address, Facebook events included. Read only; re-read every 10 minutes. -->
    <div v-if="showLinks" class="cx-panel cal-links">
      <div class="cx-head"><span class="cx-ico"><HhIcon name="link" /></span><div><h3>Connected Calendars</h3><p>Paste a calendar's iCal link. Its events show here, refreshed every 10 minutes. HushHawk only reads them.</p></div></div>
      <ul v-if="links.length" class="cal-link-list">
        <li v-for="l in links" :key="l.id"><b>{{ l.name }}</b><span class="cx-chip" :class="l.lastError ? 'red' : 'green'">{{ l.lastError ? 'Not reading' : l.source }}</span>
          <small>{{ l.host }} · added {{ new Date(l.addedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) }}{{ l.addedBy ? ' by ' + l.addedBy : '' }}<template v-if="l.lastError"> · {{ l.lastError }}</template></small>
          <button class="cx-btn sm" :disabled="busy" @click="removeLink(l)"><HhIcon name="trash" /> Remove</button></li>
      </ul>
      <form class="cal-link-form" @submit.prevent="addLink">
        <label>Name<input v-model="linkForm.name" class="cx-input" maxlength="60" placeholder="Facebook events" /></label>
        <label class="wide">iCal link<input v-model="linkForm.url" class="cx-input" type="url" required placeholder="webcal://www.facebook.com/events/ical/upcoming/?uid=…" autocomplete="off" /></label>
        <button class="cx-btn gold" :disabled="busy || !linkForm.url"><HhIcon name="plus" /> {{ busy ? 'Checking…' : 'Add Calendar' }}</button>
      </form>
      <details class="cal-link-help"><summary>Where do I find the link?</summary><ul>
        <li><b>Facebook:</b> Events → Your events → ⋯ → <i>Add to calendar</i> / <i>Export events</i> → copy the “Upcoming events” link.</li>
        <li><b>Google Calendar:</b> Settings → your calendar → Integrate calendar → <i>Secret address in iCal format</i>.</li>
        <li><b>Outlook / Microsoft 365:</b> Settings → Calendar → Shared calendars → <i>Publish a calendar</i> → copy the ICS link.</li>
        <li><b>Apple iCloud:</b> Calendar app → share the calendar → <i>Public Calendar</i> → copy the link.</li>
        <li><b>Calendly:</b> Integrations → Calendar connections, or any “Subscribe” (.ics) link.</li>
      </ul><p class="cx-muted">A private link works like a password: HushHawk stores it encrypted and never shows it again.</p></details>
    </div>

    <div class="cal-kpis">
      <div v-for="k in kpis" :key="k.l" class="cx-panel cal-kpi" :class="k.c"><HhIcon :name="k.i" :size="26" /><div><span>{{ k.l }}</span><strong>{{ k.v }}</strong><small>{{ k.n }}</small></div></div>
    </div>

    <div class="cal-bar">
      <div class="cx-tabs flat"><button v-for="s in scopes" :key="s.k" :class="{ on: scope === s.k }" @click="scope = s.k"><HhIcon :name="s.i" /> {{ s.l }}</button></div>
      <div class="cx-tabs flat"><button v-for="m in modes" :key="m.k" :class="{ on: mode === m.k }" @click="mode = m.k"><HhIcon v-if="m.i" :name="m.i" /> {{ m.l }}</button></div>
    </div>

    <div class="cal-grid">
      <div class="cal-side">
        <div class="cx-panel light cal-mini">
          <div class="cal-mini-head"><button class="cx-btn sm" @click="moveMonth(-1)"><HhIcon name="arrowLeft" /></button><b>{{ monthTitle }}</b><button class="cx-btn sm" @click="moveMonth(1)"><HhIcon name="arrowRight" /></button></div>
          <div class="cal-mini-grid"><span v-for="d in ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']" :key="d" class="h">{{ d }}</span>
            <button v-for="d in monthDays" :key="d.key" :class="{ out: !d.in, today: d.today, wk: d.inWeek, dot: d.has }" @click="pick(d.t)">{{ d.n }}</button></div>
        </div>
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="layers" /></span><div><h3>Calendars <small class="cx-muted">(Show/Hide)</small></h3></div></div>
          <label class="cal-kind" :title="me ? 'Events and tasks where ' + me + ' is responsible' : 'Sign-in name not found'"><input type="checkbox" v-model="showMine" :disabled="!me" /><i class="mine"></i>My Schedule<em>{{ mineCount }}</em></label>
          <label v-for="c in kinds" :key="c.k" class="cal-kind"><input type="checkbox" v-model="shown" :value="c.k" /><i :class="c.k"></i>{{ c.l }}<em>{{ all.filter(e => e.kind === c.k).length }}</em></label></div>
        <div class="cx-panel cal-ai"><div class="cx-head"><span class="cx-ico"><HhIcon name="sparkles" /></span><div><h3>HawkAI™ Scheduling</h3></div></div>
          <ul class="cx-list"><li><HhIcon :name="conflicts ? 'alert' : 'checkCircle'" :class="conflicts ? 'cx-down' : 'cx-up'" /> {{ conflicts ? conflicts + ' time conflict' + (conflicts > 1 ? 's' : '') + ' this week' : 'No conflicts this week' }}</li><li><HhIcon name="checkCircle" class="cx-up" /> {{ weekDeadlines }} deadline{{ weekDeadlines === 1 ? '' : 's' }} this week</li><li><HhIcon name="checkCircle" class="cx-up" /> {{ overdueItems.length }} overdue item{{ overdueItems.length === 1 ? '' : 's' }}</li></ul>
          <button class="cx-btn gold block" @click="recs = !recs">{{ recs ? 'Hide' : 'View' }} Recommendations ({{ advice.length }}) <HhIcon :name="recs ? 'chevronUp' : 'chevronRight'" /></button>
          <ul v-if="recs" class="cal-advice"><li v-for="a in advice" :key="a.t"><span>{{ a.t }}</span><button v-if="a.e" class="cx-btn sm" @click="pick(a.e.t); sel = a.e">Show</button><button v-else-if="a.go" class="cx-btn sm" @click="go(a.go)">Open</button></li></ul></div>
        <div class="cx-panel cal-next"><div class="cx-head"><span class="cx-ico"><HhIcon name="video" /></span><div><h3>Next Meetings</h3></div></div>
          <ul v-if="nextMeetings.length" class="cal-next-list"><li v-for="e in nextMeetings" :key="e.id"><button class="cal-next-t" @click="pick(e.t); pickEv(e)"><b>{{ e.title }}</b><small>{{ dayLabel(e.t) }}{{ e.time ? ' · ' + e.time : '' }}</small></button><a v-if="e.link" class="cal-join sm" :href="e.link" target="_blank" rel="noopener"><HhIcon name="video" /> {{ joinLabel(e) }}</a></li></ul>
          <p v-else class="cal-next-none">No meetings in the next 14 days. <button class="cx-btn sm" @click="openNew()"><HhIcon name="plus" /> Schedule one</button></p></div>
      </div>

      <div class="cx-panel light cal-main">
        <div class="cal-main-head"><button class="cx-btn sm" :disabled="mode === 'agenda' || mode === 'timeline'" @click="nav(-1)"><HhIcon name="arrowLeft" /></button><HhIcon name="calendar" :size="22" /><h2>{{ headTitle }}</h2><button class="cx-btn sm" :disabled="mode === 'agenda' || mode === 'timeline'" @click="nav(1)"><HhIcon name="arrowRight" /></button><button class="cx-btn sm blue" @click="goToday">Today</button><button class="cx-btn sm" :title="full ? 'Exit full screen' : 'Full screen'" :aria-label="full ? 'Exit full screen' : 'Full screen'" @click="toggleFull"><HhIcon :name="full ? 'minimize' : 'maximize'" /></button></div>
        <div v-if="mode === 'week' || mode === 'day'" class="cal-week" :class="{ one: mode === 'day' }">
          <div class="cal-hours"><span class="corner"></span><span class="allday">All day</span><span v-for="h in hours" :key="h">{{ hourLabel(h) }}</span></div>
          <div v-for="d in cols" :key="d.t" class="cal-day" :class="{ today: d.today }" @dblclick="openNew(d.iso)">
            <header><b>{{ d.wd }}</b><small>{{ d.label }}</small></header>
            <div class="allday"><button v-for="e in d.allDay" :key="e.id" class="cal-ev wrap" :class="e.kind" :title="e.title" @click="pickEv(e)" @mouseenter="hoverOn(e, $event)" @mouseleave="hoverOff"><span><HhIcon :name="kindIcon(e.kind)" /> {{ e.title }}</span></button></div>
            <div class="cal-slots"><i v-for="h in hours" :key="h"></i>
              <button v-for="e in d.timed" :key="e.id" class="cal-ev abs" :class="[e.kind, { on: sel && sel.id === e.id }]" :style="{ top: (e.min - hours[0] * 60) * px + 'px', minHeight: Math.max(28, e.dur * px - 2) + 'px' }" :title="e.title + ' · ' + e.time" @click="pickEv(e)" @mouseenter="hoverOn(e, $event)" @mouseleave="hoverOff"><b><HhIcon :name="kindIcon(e.kind)" /> {{ e.title }}</b><small>{{ e.time }}</small></button></div>
          </div>
        </div>
        <div v-else-if="mode === 'month'" class="cal-month">
          <span v-for="d in ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']" :key="d" class="h">{{ d }}</span>
          <div v-for="d in monthGrid" :key="d.t" class="cal-mday" :class="{ out: !d.in, today: d.today }" @dblclick="openNew(new Date(d.t).toISOString().slice(0, 10))">
            <b @click="pick(d.t); mode = 'day'">{{ d.n }}</b>
            <button v-for="e in d.items.slice(0, 3)" :key="e.id" class="cal-ev" :class="e.kind" :title="e.title" @click="pickEv(e)" @mouseenter="hoverOn(e, $event)" @mouseleave="hoverOff"><HhIcon :name="kindIcon(e.kind)" /> {{ e.title }}</button>
            <em v-if="d.items.length > 3" @click="pick(d.t); mode = 'day'">+{{ d.items.length - 3 }} more</em>
          </div>
        </div>
        <div v-else-if="mode === 'timeline'" class="cal-tl">
          <div v-for="g in timeline" :key="g.t" class="cal-tl-day"><b>{{ dayLabel(g.t) }}</b>
            <ul><li v-for="e in g.items" :key="e.id" :class="e.kind" @click="pickEv(e)"><i></i><span>{{ e.time || 'All day' }}</span><em><HhIcon :name="kindIcon(e.kind)" /> {{ e.title }}</em><small>{{ e.where || kindName(e.kind) }}{{ e.who ? ' · ' + e.who : '' }}</small></li></ul></div>
          <p v-if="!timeline.length" class="cx-muted">Nothing in the next 30 days.</p>
        </div>
        <ul v-else class="cal-agenda"><li v-for="e in upcoming30" :key="e.id" @click="pickEv(e)"><i :class="e.kind"></i><b>{{ dayLabel(e.t) }}</b><span>{{ e.time || 'All day' }}</span><em>{{ e.title }}</em><small>{{ e.where }}</small></li><li v-if="!upcoming30.length" class="cx-muted">Nothing in the next 30 days.</li></ul>
        <div class="cal-glance"><span><HhIcon name="barChart" /> This week at a glance</span><b>{{ wk('appt') }}</b> Appointments <b>{{ wk('deadline') }}</b> Deadlines <b>{{ wk('closing') }}</b> Closings <b>{{ wk('task') }}</b> Tasks</div>
      </div>

      <div class="cal-side">
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="bell" /></span><div><h3>Upcoming Events &amp; Reminders</h3></div></div>
          <div class="cx-tabs flat cal-up-tabs"><button :class="{ on: upTab === 7 }" @click="upTab = 7">Next 7 Days</button><button :class="{ on: upTab === 30 }" @click="upTab = 30">Next 30 Days</button><button :class="{ on: upTab === 0 }" class="red" @click="upTab = 0">Overdue ({{ overdueItems.length }})</button></div>
          <ul class="cal-up"><li v-for="e in upList.slice(0, 6)" :key="e.id" @click="pickEv(e)"><HhIcon :name="kindIcon(e.kind)" :class="e.kind" /><div><b>{{ e.title }}</b><small>{{ e.where || kindName(e.kind) }}</small></div><span>{{ dayLabel(e.t) }}<small>{{ e.time }}</small></span></li><li v-if="!upList.length" class="cx-muted">Nothing here.</li></ul>
          <button class="cx-btn sm block" @click="mode = 'agenda'">View All Upcoming Events ({{ upcoming30.length }}) <HhIcon name="arrowRight" /></button></div>
        <div ref="details" class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="calendar" /></span><div><h3>Selected Event Details</h3></div></div>
          <div v-if="!sel" class="cx-empty">Click an event to see its details.</div>
          <template v-else>
            <div class="cal-sel" :class="sel.kind"><b>{{ sel.title }}</b><small>{{ sel.where || kindName(sel.kind) }}</small></div>
            <a v-if="sel.link" class="cal-join" :href="sel.link" target="_blank" rel="noopener"><HhIcon name="video" /> {{ joinLabel(sel) }} <small>{{ sel.link.replace(/^https?:\/\//, '') }}</small></a><dl class="cal-dl"><dt><HhIcon name="user" /> Responsible</dt><dd>{{ sel.who || '—' }}</dd><dt><HhIcon name="calendar" /> Date &amp; Time</dt><dd>{{ dayLabel(sel.t) }}{{ sel.time ? ' · ' + sel.time : '' }}</dd><dt><HhIcon name="tag" /> Type</dt><dd>{{ kindName(sel.kind) }}</dd><template v-if="sel.raw"><dt v-if="sel.raw.contactName"><HhIcon name="users" /> Client</dt><dd v-if="sel.raw.contactName">{{ [sel.raw.contactName, sel.raw.contactEmail, sel.raw.phone].filter(Boolean).join(' · ') }}</dd><dt v-if="(sel.raw.reminders || []).length"><HhIcon name="bell" /> Reminder</dt><dd v-if="(sel.raw.reminders || []).length">{{ sel.raw.reminders.map(minutesText).join(', ') }} before</dd><dt v-if="sentLine(sel.raw)"><HhIcon name="send" /> Client told</dt><dd v-if="sentLine(sel.raw)" :class="sentLine(sel.raw).ok ? 'cal-ok' : 'cal-bad'">{{ sentLine(sel.raw).text }}</dd></template><dt v-if="sel.notes"><HhIcon name="info" /> Notes</dt><dd v-if="sel.notes">{{ sel.notes }}</dd></dl>
            <div class="cal-sel-btns"><button class="cx-btn sm" @click="go(sel.kind === 'closing' || sel.kind === 'deadline' ? '/contracts' : '/acquisitions')"><HhIcon name="home" /> View Deal</button><button class="cx-btn sm" @click="go('/tasks')"><HhIcon name="checkSquare" /> View Tasks</button><button v-if="sel.src === 'event'" class="cx-btn sm" :disabled="busy" @click="openEdit(sel)"><HhIcon name="edit" /> Edit Event</button><button v-for="p in syncButtons.filter(x => x.connected && sel.src === 'event')" :key="p.k" class="cx-btn sm" :disabled="busy || pushedTo(sel, p.k)" :title="pushedTo(sel, p.k) ? 'Already added' : 'Add this event to ' + p.l" @click="push(sel, p)"><HhIcon :name="pushedTo(sel, p.k) ? 'check' : 'upload'" /> {{ pushedTo(sel, p.k) ? 'In ' + p.short : 'Add to ' + p.short }}</button><button v-if="sel.src === 'event'" class="cx-btn sm red" :disabled="busy" @click="remove(sel)"><HhIcon name="trash" /> Delete</button></div>
          </template>
        </div>
      </div>
    </div>

    <EventForm v-if="form" :event="form.event" :start="form.start" :booked="events" :types="kinds.filter(k => k.k !== 'task').map(k => ({ k: k.k, l: k.l }))" @close="form = null" @saved="onSaved" />
    <p v-if="notice" class="cal-notice" role="status">{{ notice }}</p>
    <ConnectionAlert />
  </div>
</template>

<script>
import { taskDueDay } from './taskDue.js';
import { apiSend } from '@/_front/helpers/apiSend.js';
import { outsideCopiesNote } from './outsideCopies.js';
import EventForm from './EventForm.vue';
import ConnectionAlert from './ConnectionAlert.vue';
import { people, sentLine, minutesText } from './appointments.js';
const D = 864e5;
const sod = t => { const x = new Date(t); x.setHours(0, 0, 0, 0); return x.getTime(); };
const KINDS = [{ k: 'appt', l: 'Property Appointments', i: 'users' }, { k: 'meeting', l: 'Team Meetings', i: 'messages' }, { k: 'inspection', l: 'Inspections', i: 'search' }, { k: 'deadline', l: 'Contract Deadlines', i: 'alert' }, { k: 'closing', l: 'Closings', i: 'flag' }, { k: 'task', l: 'Follow-Ups & Tasks', i: 'checkSquare' }, { k: 'company', l: 'Company Events', i: 'building' }];
// Two-way calendar connections. Zoho first: it is the calendar the team uses.
const SYNC_PROVIDERS = [{ k: 'zoho', l: 'Zoho Calendar', short: 'Zoho', icon: 'calendar', vars: 'ZOHO_CLIENT_ID and ZOHO_CLIENT_SECRET' }, { k: 'google', l: 'Google Calendar', short: 'Google', icon: 'globe', vars: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET' }, { k: 'microsoft', l: 'Outlook', short: 'Outlook', icon: 'mail', vars: 'MS_CLIENT_ID and MS_CLIENT_SECRET' }];
const syncLabel = k => (SYNC_PROVIDERS.find(p => p.k === k) || { l: 'The calendar' }).l;
const kindOf = t => { t = String(t || '').toLowerCase(); return /company|holiday|office|all.hands/.test(t) ? 'company' : /inspect|walk/.test(t) ? 'inspection' : /deadline|emd|expire/.test(t) ? 'deadline' : /clos/.test(t) ? 'closing' : /team|meeting|standup|review/.test(t) ? 'meeting' : KINDS.some(k => k.k === t) ? t : 'appt'; };
const parseTime = s => { const m = String(s || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i); if (!m) return null; let h = +m[1]; const mm = +(m[2] || 0), ap = (m[3] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return h * 60 + mm; };
export default {
  name: 'CalendarClientView',
  components: { EventForm, ConnectionAlert },
  emits: ['navigate'],
  data: () => ({ D, events: [], tasks: [], contracts: [], me: '', focus: 0, weekStart: 0, month: 0, mode: 'week', scope: 'company', shown: KINDS.map(k => k.k), upTab: 7, sel: null, form: null, notice: '', busy: false, sync: {}, ext: [], links: [], showLinks: false, linkForm: { name: '', url: '' }, px: 0.9, showMine: true, recs: false, full: false, hov: null, hovX: 0, hovY: 0, hovT: 0, hovUp: true }),
  computed: {
    kinds() { return KINDS; },
    syncButtons() {
      return SYNC_PROVIDERS.map(p => { const st = this.sync[p.k] || {}; return { ...p, ...st, title: !this.sync[p.k] ? 'Checking the connection…' : st.offline ? 'Available after the latest server update is deployed' : st.problem ? 'Disconnected: ' + st.problem.reason + ' Click to connect again (administrator).' : st.connected ? 'Connected' + (st.account ? ' as ' + st.account : '') + '. Its events show on this calendar. Click to disconnect.' : st.configured ? 'Connect the company ' + p.l + ' (administrator)' : 'Needs the ' + p.l + ' app keys. Set ' + p.vars + ' on the server.' }; });
    },
    scopes() { return [{ k: 'mine', l: 'My Calendar', i: 'user' }, { k: 'company', l: 'Company Calendar', i: 'users' }, { k: 'closing', l: 'Closing Calendar', i: 'handshake' }, { k: 'property', l: 'Property Calendar', i: 'home' }, { k: 'deadline', l: 'Deadline Calendar', i: 'calendar' }]; },
    modes() { return [{ k: 'day', l: 'Day' }, { k: 'week', l: 'Week' }, { k: 'month', l: 'Month' }, { k: 'agenda', l: 'Agenda' }, { k: 'timeline', l: 'Timeline', i: 'list' }]; },
    hours() { return [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]; },
    all() {
      const ev = this.events.flatMap(e => { const t0 = sod(e.date + 'T00:00:00'), min = parseTime(e.time), base = { rid: e.id, src: 'event', min, dur: 60, time: e.time, title: e.title, kind: kindOf(e.type || e.title), where: e.address, who: e.rep, notes: e.notes, synced: e.synced || {}, link: e.meetingUrl || null, repeat: e.repeat || null, raw: e };
        return this.occurrences(t0, e.repeat).map((t, i) => ({ ...base, id: 'e' + e.id + (i ? '-' + i : ''), t })); });
      const ex = this.ext.map(x => { const d = x.allDay ? new Date(x.date + 'T00:00:00') : new Date(x.start), min = x.allDay ? null : d.getHours() * 60 + d.getMinutes(); return { id: 'x' + x.id, src: x.provider, t: sod(d.getTime()), min, dur: x.end && !x.allDay ? Math.max(15, (new Date(x.end) - d) / 6e4) : 60, time: x.allDay ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), title: x.title, kind: x.meetingUrl ? 'meeting' : 'appt', where: x.address, who: x.provider === 'link' ? x.source : syncLabel(x.provider), notes: '', link: x.meetingUrl || x.link }; });
      const tk = this.tasks.filter(x => !x.done).map(x => ({ x, t: taskDueDay(x) })).filter(o => o.t != null).map(({ x, t }) => ({ id: 't' + x.id, src: 'task', t, min: null, time: '', title: x.title, kind: /contract|deadline/i.test(x.category) ? 'deadline' : 'task', where: x.deal, who: x.assignee, notes: x.description }));
      const cl = this.contracts.filter(c => c.closingDate).map(c => ({ id: 'c' + c.id, src: 'contract', t: sod(c.closingDate), min: null, time: '', title: 'Closing – ' + c.address, kind: 'closing', where: c.address, who: c.titleAgency || '', notes: c.code }));
      return [...ev, ...ex, ...tk, ...cl];
    },
    visible() {
      const me = (this.me || '').toLowerCase(), ok = e => { switch (this.scope) { case 'mine': return !!me && this.isMine(e); case 'closing': return e.kind === 'closing'; case 'deadline': return e.kind === 'deadline'; case 'property': return !!e.where; default: return true; } };
      return this.all.filter(e => this.shown.includes(e.kind) && ok(e) && (this.showMine || this.scope === 'mine' || !this.isMine(e)));
    },
    mineCount() { return this.all.filter(this.isMine).length; },
    // Plain rules over what is really on the calendar. Nothing is moved unless somebody moves it.
    advice() {
      const n = sod(Date.now()), out = [], soon = this.all.filter(e => e.t >= n && e.t < n + 14 * D), days = {};
      soon.filter(e => e.min != null).forEach(e => { (days[e.t] = days[e.t] || []).push(e); });
      Object.values(days).forEach(list => {
        list.sort((a, b) => a.min - b.min);
        for (let i = 1; i < list.length; i++) {
          const a = list[i - 1], b = list[i], gap = b.min - (a.min + a.dur);
          if (gap < 0) out.push({ t: '"' + b.title + '" overlaps "' + a.title + '" on ' + this.dayLabel(b.t) + '. Move one of them.', e: b });
          else if (gap < 30 && a.where && b.where && a.where !== b.where) out.push({ t: 'Only ' + gap + ' minutes to get from ' + a.where + ' to ' + b.where + ' on ' + this.dayLabel(b.t) + '.', e: b });
        }
        if (list.length >= 5) { const free = [1, 2, 3].map(k => list[0].t + k * D).find(t => { const w = new Date(t).getDay(); return w && w < 6 && !days[t]; }); out.push({ t: this.dayLabel(list[0].t) + ' has ' + list.length + ' timed events.' + (free ? ' ' + this.dayLabel(free) + ' is open.' : ''), e: list[0] }); }
      });
      soon.filter(e => e.kind === 'closing' && !e.who).forEach(e => out.push({ t: e.title + ' is on ' + this.dayLabel(e.t) + ' with no title agency on file.', go: '/contracts' }));
      const alone = soon.filter(e => e.src === 'event' && !e.who); if (alone.length) out.push({ t: alone.length + ' upcoming event' + (alone.length > 1 ? 's have' : ' has') + ' nobody responsible. Start with "' + alone[0].title + '".', e: alone[0] });
      if (this.overdueItems.length) out.push({ t: this.overdueItems.length + ' task' + (this.overdueItems.length > 1 ? 's are' : ' is') + ' past due. Reschedule or complete ' + (this.overdueItems.length > 1 ? 'them.' : 'it.'), go: '/tasks' });
      const noDate = this.contracts.filter(c => !c.closingDate && Number(c.milestoneIndex) < 11); if (noDate.length) out.push({ t: noDate.length + ' contract' + (noDate.length > 1 ? 's have' : ' has') + ' no closing date, so ' + (noDate.length > 1 ? 'they are' : 'it is') + ' missing from this calendar.', go: '/contracts' });
      return out.length ? out.slice(0, 8) : [{ t: 'Nothing to change in the next two weeks.' }];
    },
    allDayH() { const most = Math.max(0, ...this.cols.map(d => d.allDay.length)); return this.mode === 'day' ? Math.max(40, most * 30 + 8) + 'px' : (most ? Math.min(190, most * 78 + 8) : 40) + 'px'; },
    cols() { return this.mode === 'day' ? this.weekDays.filter(d => d.t === this.focus) : this.weekDays; },
    monthGrid() {
      const m = new Date(this.month), first = new Date(m.getFullYear(), m.getMonth(), 1), start = sod(first.getTime() - first.getDay() * D), today = sod(Date.now());
      return Array.from({ length: 42 }, (_, i) => { const t = start + i * D, d = new Date(t); return { t, n: d.getDate(), in: d.getMonth() === m.getMonth(), today: t === today, items: this.visible.filter(e => e.t === t).sort((a, b) => (a.min || 0) - (b.min || 0)) }; });
    },
    timeline() { const g = {}; this.upcoming30.forEach(e => { (g[e.t] = g[e.t] || []).push(e); }); return Object.keys(g).map(Number).sort((a, b) => a - b).map(t => ({ t, items: g[t] })); },
    headTitle() { return this.mode === 'day' ? new Date(this.focus).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : this.mode === 'month' ? this.monthTitle : this.mode === 'week' ? 'Week of ' + this.weekTitle : 'Next 30 days'; },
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
    nextMeetings() { const now = Date.now(), n = sod(now); return this.all.filter(e => e.t >= n && e.t < n + 14 * D && (e.link || e.kind === 'meeting') && (e.t + ((e.min == null ? 1440 : e.min + (e.dur || 60)) * 6e4)) > now).sort((a, b) => a.t - b.t || (a.min || 0) - (b.min || 0)).slice(0, 4); },
    upcoming30() { const n = sod(Date.now()); return this.visible.filter(e => e.t >= n && e.t < n + 30 * D).sort((a, b) => a.t - b.t || (a.min || 0) - (b.min || 0)); },
    upList() { const n = sod(Date.now()); return this.upTab === 0 ? this.overdueItems : this.all.filter(e => e.t >= n && e.t < n + this.upTab * D).sort((a, b) => a.t - b.t); },
    conflicts() { let c = 0; this.weekDays.forEach(d => { const t = d.timed.slice().sort((a, b) => a.min - b.min); for (let i = 1; i < t.length; i++) if (t[i].min < t[i - 1].min + t[i - 1].dur) c++; }); return c; },
    weekDeadlines() { return this.inWeek.filter(e => e.kind === 'deadline').length; },
    kpis() {
      const n = sod(Date.now()), ahead = this.all.filter(e => e.t >= n), c = k => ahead.filter(e => e.kind === k).length;
      const open = this.all.filter(e => e.src === 'task').length, late = this.overdueItems.length, wk = this.inWeek.length;
      return [{ l: 'Upcoming Events', v: ahead.length, n: 'Today onward, tasks included', i: 'calendar', c: 'hi' }, { l: 'Overdue Tasks', v: late, n: 'Past due, not in Upcoming', i: 'alert', c: 'r' }, { l: 'Appointments', v: c('appt'), n: 'Upcoming', i: 'users' }, { l: 'Deadlines', v: c('deadline'), n: 'Upcoming', i: 'file' },
        { l: 'Closings', v: c('closing'), n: 'Upcoming', i: 'handshake' }, { l: 'Team Meetings', v: c('meeting'), n: 'Upcoming', i: 'messages' }, { l: 'Follow-Ups & Tasks', v: open, n: `${late} overdue + ${open - late > 0 ? open - late : 0} upcoming`, i: 'checkSquare' }, { l: 'Shown This Week', v: wk, n: 'Sun to Sat, all types', i: 'target' }];
    }
  },
  created() { this.weekStart = this.startOfWeek(Date.now()); this.month = sod(Date.now()); this.focus = sod(Date.now()); try { const s = JSON.parse(sessionStorage.getItem('hushhawk_session') || localStorage.getItem('hushhawk_session') || 'null'); const u = s && (s.user || s); this.me = (u && u.name) || ''; } catch (e) { /* ignore */ } },
  async mounted() {
    document.addEventListener('fullscreenchange', this.onFull);
    await this.load();
    const qs = new URLSearchParams(window.location.search), q = qs.get('new');
    if (q) { this.openNew(qs.get('date') || undefined); const s = { type: KINDS.some(k => k.k === q) ? q : 'appt', date: qs.get('date') || '' }; ['title', 'address', 'notes'].forEach(k => { if (qs.get(k)) s[k] = qs.get(k).slice(0, 300); }); this.form = { start: s }; }
    if (qs.get('synced')) this.notice = syncLabel(qs.get('synced')) + ' is connected. Its events now show on this calendar.';
    if (qs.get('sync_error')) this.notice = 'Calendar not connected: ' + qs.get('sync_error');
    // Shown once: drop ?synced / ?sync_error from the address so a reload or bookmark does not show the notice again.
    if (qs.has('synced') || qs.has('sync_error')) { qs.delete('synced'); qs.delete('sync_error'); const rest = qs.toString(); window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash); }
    this.loadSync();
  },
  beforeUnmount() { document.removeEventListener('fullscreenchange', this.onFull); clearTimeout(this.hovT); },
  methods: {
    isMine(e) { return Boolean(this.me) && people(e.who).some(n => n.toLowerCase() === this.me.toLowerCase()); },
    sentLine, minutesText,
    onSaved(ev, note) { this.form = null; this.notice = note; this.load().then(() => { if (ev && ev.date) this.pick(sod(ev.date + 'T00:00:00')); this.sel = this.all.find(x => ev && x.rid === ev.id) || this.sel; }); },
    onFull() { this.full = Boolean(document.fullscreenElement); },
    async toggleFull() { try { if (document.fullscreenElement) await document.exitFullscreen(); else await this.$refs.root.requestFullscreen(); } catch (e) { this.notice = 'This browser did not allow full screen.'; } },
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [e, t, c] = await Promise.all([J('/api/v1/calendar'), J('/api/v1/tasks'), J('/api/v1/contracts')]);
      this.events = (e && e.events) || []; this.tasks = (t && t.tasks) || []; this.contracts = (c && c.contracts) || [];
      if (!this.sel) this.sel = this.upcoming30[0] || null;
    },
    go(p) { this.$emit('navigate', p); },
    occurrences(t0, r) {
      if (!r || !r.freq) return [t0];
      const until = r.until ? sod(r.until + 'T00:00:00') : t0 + 365 * D, out = [], d0 = new Date(t0);
      for (let i = 0; i < 400; i++) {
        const t = r.freq === 'monthly' ? sod(new Date(d0.getFullYear(), d0.getMonth() + i, d0.getDate()).getTime()) : t0 + i * (r.freq === 'daily' ? 1 : r.freq === 'biweekly' ? 14 : 7) * D;
        if (t > until) break; out.push(t);
      }
      return out;
    },
    async loadSync() {
      const r = await fetch('/api/v1/calendar-sync/status').then(x => (x.ok ? x.json() : null)).catch(() => null);
      this.sync = (r && r.providers) || Object.fromEntries(SYNC_PROVIDERS.map(p => [p.k, { configured: false, offline: true }]));
      const from = new Date(Date.now() - 45 * D).toISOString(), to = new Date(Date.now() + 120 * D).toISOString(), out = [];
      for (const p of Object.keys(this.sync).filter(k => this.sync[k].connected)) {
        const j = await fetch('/api/v1/calendar-sync/' + p + '/events?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to)).then(x => x.json()).catch(() => null);
        if (j && j.ok) out.push(...j.events); else this.notice = 'Could not read ' + syncLabel(p) + ': ' + ((j && j.error) || 'no answer');
      }
      // Calendar links (iCal): Facebook, Google, Outlook, Apple, Calendly.
      const [l, le] = await Promise.all([fetch('/api/v1/calendar-links').then(x => (x.ok ? x.json() : null)).catch(() => null), fetch('/api/v1/calendar-links/events?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to)).then(x => (x.ok ? x.json() : null)).catch(() => null)]);
      this.links = (l && l.links) || [];
      if (le && le.ok) { out.push(...le.events); if (le.errors && le.errors.length) this.notice = 'Could not read ' + le.errors.map(e => e.name).join(', ') + ': ' + le.errors[0].error; }
      this.ext = out;
    },
    async addLink() {
      this.busy = true; this.notice = '';
      try {
        const r = await fetch('/api/v1/calendar-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.linkForm) }), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        this.notice = j.link.name + ' is connected (' + j.link.upcoming + ' events in the next 6 months).'; this.linkForm = { name: '', url: '' };
        await this.loadSync();
      } catch (e) { this.notice = 'Calendar not added: ' + e.message; }
      this.busy = false;
    },
    async removeLink(l) {
      if (!window.confirm('Remove ' + l.name + '? Its events stop showing here; nothing is deleted from that calendar.')) return;
      this.busy = true;
      try { const r = await fetch('/api/v1/calendar-links/' + encodeURIComponent(l.id), { method: 'DELETE' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); this.notice = l.name + ' removed.'; await this.loadSync(); } catch (e) { this.notice = 'Not removed: ' + e.message; }
      this.busy = false;
    },
    async syncClick(p) {
      if (!p.connected) {
        this.busy = true;
        try { const r = await fetch('/api/v1/calendar-sync/' + p.k + '/connect-url'); const j = await r.json().catch(() => ({})); if (!r.ok || !j.url) throw new Error(j.error || 'HTTP ' + r.status); window.location.href = j.url; } catch (e) { this.notice = 'Could not start the connection: ' + e.message; this.busy = false; }
        return;
      }
      if (!window.confirm('Disconnect ' + p.l + (p.account ? ' (' + p.account + ')' : '') + '? Its events stop showing here; nothing is deleted.')) return;
      this.busy = true;
      try { const r = await fetch('/api/v1/calendar-sync/' + p.k + '/disconnect', { method: 'POST' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); this.notice = p.l + ' disconnected.'; await this.loadSync(); } catch (e) { this.notice = 'Not disconnected: ' + e.message; }
      this.busy = false;
    },
    pushedTo(e, k) { return Boolean((e.synced && e.synced[k]) || (k === 'google' && e.raw && e.raw.googleEventId)); },
    pickEv(e) { this.sel = e; this.hov = null; this.$nextTick(() => { const el = this.$refs.details; if (!el || !el.scrollIntoView) return; const r = el.getBoundingClientRect(); if (r.top >= 0 && r.bottom <= window.innerHeight) return; const y0 = r.top; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => { if (Math.abs(el.getBoundingClientRect().top - y0) < 2) el.scrollIntoView({ block: 'center' }); }, 350); }); },
    hoverOn(e, ev) { clearTimeout(this.hovT); if (!e.link) { this.hov = null; return; } const r = ev.currentTarget.getBoundingClientRect(), w = 240; this.hovX = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)); this.hovY = r.top > 150 ? r.top - 6 : r.bottom + 6; this.hovUp = r.top > 150; this.hov = e; },
    hoverKeep() { clearTimeout(this.hovT); },
    hoverOff() { clearTimeout(this.hovT); this.hovT = setTimeout(() => { this.hov = null; }, 250); },
    joinLabel(e) { const app = (e.raw && e.raw.meetingApp) || '', u = String(e.link || ''); const n = app === 'meet' || /meet\.google\.com/.test(u) ? 'Google Meet' : app === 'zoom' || /zoom\.us/.test(u) ? 'Zoom' : /jit\.si/.test(u) ? 'Elite Room' : /teams\.microsoft/.test(u) ? 'Teams' : /webex/.test(u) ? 'Webex' : 'Meeting'; return 'Join ' + n; },
    async push(e, p) {
      this.busy = true;
      try { const r = await fetch('/api/v1/calendar-sync/' + p.k + '/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ eventId: e.rid, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); this.notice = '"' + e.title + '" added to ' + p.l + '.'; await this.load(); this.sel = this.all.find(x => x.id === e.id) || null; } catch (err) { this.notice = 'Not added: ' + err.message; }
      this.busy = false;
    },
    pick(t) { this.focus = t; this.weekStart = this.startOfWeek(t); const d = new Date(t); this.month = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); },
    nav(n) { if (this.mode === 'day') this.pick(this.focus + n * D); else if (this.mode === 'month') this.moveMonth(n); else { this.weekStart += n * 7 * D; this.focus = this.weekStart; } },
    goToday() { this.pick(sod(Date.now())); },
    startOfWeek(t) { const d = new Date(sod(t)); return d.getTime() - d.getDay() * D; },
    moveMonth(n) { const d = new Date(this.month); this.month = new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); },
    hourLabel(h) { return (h % 12 || 12) + ':00 ' + (h < 12 ? 'AM' : 'PM'); },
    kindIcon(k) { return (KINDS.find(x => x.k === k) || KINDS[0]).i; },
    kindName(k) { return (KINDS.find(x => x.k === k) || KINDS[0]).l; },
    dayLabel(t) { return new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); },
    wk(k) { return this.inWeek.filter(e => e.kind === k).length; },
    openNew(iso) { this.form = { start: { date: iso || '' } }; },
    openEdit(e) { const src = this.events.find(x => x.id === e.rid); if (src) this.form = { event: src, start: { type: kindOf(src.type || src.title) } }; },
    async remove(e) {
      if (!window.confirm('Delete "' + e.title + '"? This cannot be undone.')) return;
      const told = [...new Set(((e.raw && e.raw.sends) || []).filter(x => x.status === 'SENT' && x.kind !== 'cancelled').map(x => x.channel))];
      const tell = told.length && e.t >= sod(Date.now()) && window.confirm((e.raw.contactName || 'The client') + ' was sent this appointment. Send them a cancellation by ' + told.join(' and ') + '?\n\nOK sends it. Cancel deletes the event without telling them.');
      this.busy = true; let note = '';
      try {
        if (tell) { const r = await apiSend('/api/v1/calendar/events/' + e.rid + '/send', 'POST', { kind: 'cancelled', channels: told }), bad = r.results.filter(x => x.status !== 'SENT'); if (bad.length) throw new Error('the cancellation was not sent (' + bad[0].error + '). The event is still here'); note = ' Cancellation sent to ' + r.results.map(x => x.to).join(' and ') + '.'; }
        const del = await apiSend('/api/v1/calendar/events/' + e.rid, 'DELETE'); this.sel = null; this.notice = 'Event deleted.' + note + outsideCopiesNote(del); await this.load();
      } catch (err) { this.notice = 'Not deleted: ' + err.message; }
      this.busy = false;
    }
  }
};
</script>

<style scoped>
.cx-btn.red { border-color: #c0392b; color: #c0392b; }
.cal.full { overflow: auto; padding: 14px; background: #061226; } .cal-kind i.mine { background: #12305e; }
.cal-ai .cx-btn.block { margin-top: 8px; } .cal-advice { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 8px; } .cal-advice li { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; line-height: 1.4; } .cal-advice span { min-width: 0; overflow-wrap: anywhere; } .cal-advice button { flex: none; }
.cal-sub { padding-left: 18px; border-left: 1px solid rgba(233, 196, 106, .5); font-size: 17px; color: #fff; }
.cal-kpis { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 8px; }
.cal-kpi { display: flex; align-items: center; gap: 10px; padding: 10px 12px; color: var(--cx-gold); } .cal-kpi span { display: block; font-size: 12px; font-weight: 700; color: #fff; white-space: nowrap; } .cal-kpi strong { font-size: 24px; font-weight: 800; color: #fff; line-height: 1.1; }
.cal-kpi small { display: block; font-size: 11px; line-height: 1.25; color: #b9c9e2; } .cal-kpi > div { min-width: 0; } .cal-kpi span { white-space: normal !important; }
.cal-ok { color: #147a43; } .cal-bad { color: #b42320; } .cal-dl dd { overflow-wrap: anywhere; }
.cal-ev.wrap { white-space: normal; flex: none; overflow: visible; overflow-wrap: anywhere; line-height: 1.25; } .cal-ev.abs b { white-space: normal; align-items: flex-start; line-height: 1.2; }
.cal-kpi.hi { border-color: #e9c46a; } .cal-kpi.r .hh-icon { color: #ff6b66; }
.cal-bar { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.cal-grid { display: grid; grid-template-columns: 250px minmax(0, 1fr) 320px; gap: 12px; align-items: start; }
.cal-side { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.cal-mini-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; } .cal-mini-head b { font-size: 15px; color: #0c1a33; }
.cal-mini-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; text-align: center; }
.cal-mini-grid .h { font-size: 11px; font-weight: 700; color: #5b6b86; } .cal-mini-grid button { position: relative; height: 28px; border: 0; border-radius: 6px; background: none; font: 600 12.5px 'Inter', sans-serif; color: #13213a; cursor: pointer; }
.cal-mini-grid button.out { color: #a8b3c6; } .cal-mini-grid button.wk { background: #e3edfb; } .cal-mini-grid button.today { background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; }
.cal-mini-grid button.dot::after { content: ''; position: absolute; left: 50%; bottom: 2px; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: #1d5ead; }
.cal-kind { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 13px; color: #13213a; cursor: pointer; } .cal-kind em { margin-left: auto; font-style: normal; color: #5b6b86; font-size: 12px; }
.cal-kind i, .cal-agenda i { width: 10px; height: 10px; border-radius: 50%; }
.appt { --k: #1d5ead; } .meeting { --k: #7d55d8; } .inspection { --k: #0f9bb5; } .deadline { --k: #d9473f; } .closing { --k: #d6a446; } .task { --k: #e98a2a; } .company { --k: #6b7a90; }
.cal-kind i, .cal-agenda i { background: var(--k); }
.cal-ai { border-color: rgba(233, 196, 106, .55); } .cal-ai .cx-list li { font-size: 12.5px; }
.cal-main { padding: 12px; }
.cal-main-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; color: #1d5ead; } .cal-main-head h2 { margin: 0 auto 0 4px; font-family: 'Inter', Arial, sans-serif; font-weight: 800; letter-spacing: -.01em; font-size: 22px; color: #0c1a33; }
.cal-week { display: grid; grid-template-columns: 64px repeat(7, minmax(0, 1fr)); border: 1px solid #d6e0ee; border-radius: 10px; overflow: hidden; }
.cal-hours { display: flex; flex-direction: column; background: #f3f6fb; } .cal-hours span { height: 54px; font-size: 11px; color: #4a5a75; padding: 2px 6px; text-align: right; box-sizing: border-box; } .cal-hours .corner { height: 44px; } .cal-hours .allday { height: v-bind(allDayH); display: flex; align-items: center; justify-content: flex-end; font-weight: 700; }
.cal-day { border-left: 1px solid #e3e9f3; min-width: 0; } .cal-day header { height: 44px; display: flex; flex-direction: column; align-items: center; justify-content: center; background: linear-gradient(180deg, #17407a, #0e2c58); color: #fff; } .cal-day header b { font-size: 14px; } .cal-day header small { font-size: 11px; color: #cfe2ff; }
.cal-day.today header { background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; } .cal-day.today header small { color: #3a2a08; } .cal-day.today { background: #fffaf0; }
.cal-day .allday { height: v-bind(allDayH); padding: 3px; box-sizing: border-box; overflow: auto; border-bottom: 1px solid #d6e0ee; display: flex; flex-direction: column; gap: 2px; }
.cal-slots { position: relative; } .cal-slots > i { display: block; height: 54px; border-bottom: 1px dashed #e8edf5; box-sizing: border-box; }
.cal-ev { display: flex; flex-direction: column; gap: 1px; padding: 3px 6px; border: 0; border-left: 3px solid var(--k); border-radius: 6px; background: color-mix(in srgb, var(--k) 14%, #fff); color: #0c1a33; font: 600 11px 'Inter', sans-serif; text-align: left; cursor: pointer; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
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
@media (max-width: 1600px) { .cal-kpis { grid-template-columns: repeat(4, minmax(0, 1fr)); } .cal-grid { grid-template-columns: 230px minmax(0, 1fr); } .cal-grid > .cal-side:last-child { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; } .cal-sub { display: none; } }

.cal-week.one { grid-template-columns: 64px 1fr !important; }
.cal-month { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.cal-month .h { text-align: center; font-size: 12px; font-weight: 800; color: #12305e; padding: 4px 0; }
.cal-mday { min-height: 92px; padding: 4px; border-radius: 8px; border: 1px solid #dde5f1; background: #fff; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.cal-mday.out { background: #f4f6fa; opacity: .6; } .cal-mday.today { border-color: #d6a446; box-shadow: inset 0 0 0 1px #d6a446; }
.cal-mday > b { font-size: 12px; color: #0c1a33; cursor: pointer; } .cal-mday .cal-ev { font-size: 10.5px; padding: 2px 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; }
.cal-mday em { font-style: normal; font-size: 10.5px; color: #1d5ead; cursor: pointer; }
.cal-tl { display: flex; flex-direction: column; gap: 12px; max-height: 640px; overflow: auto; }
.cal-tl-day > b { display: block; font-size: 13px; color: #12305e; margin-bottom: 6px; }
.cal-tl ul { list-style: none; margin: 0; padding: 0 0 0 10px; border-left: 2px solid #d6e0ee; display: flex; flex-direction: column; gap: 6px; }
.cal-tl li { position: relative; display: grid; grid-template-columns: 74px 1fr; gap: 2px 10px; padding: 6px 10px; border-radius: 8px; background: #f7f9fd; cursor: pointer; }
.cal-tl li i { position: absolute; left: -17px; top: 11px; width: 10px; height: 10px; border-radius: 50%; background: var(--k, #1d5ead); border: 2px solid #fff; }
.cal-tl li span { font-size: 12px; font-weight: 700; color: #4a5a75; } .cal-tl li em { font-style: normal; font-size: 13px; font-weight: 700; color: #0c1a33; display: flex; gap: 5px; align-items: center; } .cal-tl li small { grid-column: 2; font-size: 11.5px; color: #4a5a75; }
.cal-links { display: flex; flex-direction: column; gap: 10px; } .cal-link-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.cal-link-list li { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(148, 163, 184, .25); } .cal-link-list small { flex: 1 1 260px; color: #94a3b8; font-size: 12px; min-width: 0; overflow-wrap: anywhere; }
.cal-link-form { display: grid; grid-template-columns: minmax(140px, 1fr) minmax(220px, 3fr) auto; gap: 8px; align-items: end; } .cal-link-form label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #cbd5e1; min-width: 0; }
.cal-link-help { font-size: 12.5px; color: #cbd5e1; } .cal-link-help summary { cursor: pointer; color: #e9c46a; } .cal-link-help ul { margin: 6px 0; padding-left: 18px; display: flex; flex-direction: column; gap: 3px; } .cal-link-help p { margin: 4px 0 0; font-size: 12px; }
@media (max-width: 760px) { .cal-link-form { grid-template-columns: 1fr; } }

/* Event text is never cut off: a timed card grows to fit its whole title and time, and month cells wrap instead of trimming. */
.cal-ev.abs { white-space: normal; overflow: visible; height: auto; z-index: 1; overflow-wrap: anywhere; } .cal-ev.abs b { overflow: visible; } .cal-ev.abs:hover, .cal-ev.abs.on { z-index: 3; box-shadow: 0 4px 12px rgba(12, 26, 51, .18); }
.cal-mday .cal-ev { white-space: normal !important; overflow: visible !important; text-overflow: clip !important; overflow-wrap: anywhere; line-height: 1.25; }

.cal-join { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 8px 0; padding: 10px 12px; border-radius: 10px; background: linear-gradient(90deg, #d6a446, #e9c46a); color: #0c1a33; font: 700 13px 'Inter', sans-serif; text-decoration: none; } .cal-join:hover { filter: brightness(1.05); } .cal-join small { font-weight: 500; font-size: 11.5px; color: #3a3020; overflow-wrap: anywhere; }

/* Hover card on a meeting: Join right away, or jump to its details. */
.cal-pop { position: fixed; z-index: 60; width: 240px; box-sizing: border-box; padding: 10px; border-radius: 12px; background: #fff; border: 1px solid #d6e0ee; box-shadow: 0 10px 28px rgba(12, 26, 51, .25); display: flex; flex-direction: column; gap: 6px; } .cal-pop.up { transform: translateY(-100%); }
.cal-pop > b { font: 700 13px 'Inter', sans-serif; color: #0c1a33; overflow-wrap: anywhere; } .cal-pop > small { font-size: 11.5px; color: #4a5a75; } .cal-pop .cal-join { margin: 2px 0 0; justify-content: center; } .cal-pop .cx-btn { justify-content: center; }

/* Left column: Next Meetings fills the space under HawkAI Scheduling. */
.cal-next { flex: 1 1 0; min-height: 120px; overflow: auto; display: flex; flex-direction: column; gap: 8px; } .cal-next > .cx-btn.block { margin-top: auto; justify-content: center; }
.cal-next-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; } .cal-next-list li { display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 10px; background: rgba(255, 255, 255, .04); border: 1px solid rgba(148, 163, 184, .22); }
.cal-next-t { display: flex; flex-direction: column; gap: 2px; border: 0; padding: 0; background: none; text-align: left; cursor: pointer; color: inherit; } .cal-next-t b { font: 700 12.5px 'Inter', sans-serif; overflow-wrap: anywhere; } .cal-next-t small { font-size: 11.5px; opacity: .75; }
.cal-join.sm { margin: 0; padding: 6px 10px; font-size: 12px; justify-content: center; } .cal-next-none { margin: 0; font-size: 12.5px; opacity: .75; }
</style>
