<template>
  <div class="cx-page fu">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="calendarCheck" /></span>
      <div><h1>Follow-Ups</h1><p>Keep relationships active. Move deals forward.</p></div>
      <div class="fu-motto">Contact <i></i> Follow Up <i></i> Negotiate <i></i> Close</div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="addFollowUp"><HhIcon name="plus" /> Add Follow-Up</button>
        <button class="cx-btn" @click="go('/hawkai')"><HhIcon name="zap" /> HawkAI Review</button>
      </div>
    </div>

    <div class="cx-panel fu-filters">
      <label class="fu-search"><HhIcon name="search" /><input v-model="q" placeholder="Search follow-ups by name, property, or note…" /></label>
      <label class="fu-sel"><HhIcon name="filter" /><select v-model="fType"><option value="">Type: All</option><option value="call">Call queue</option><option value="task">Tasks</option><option value="reply">Waiting for reply</option></select></label>
      <label class="fu-sel"><HhIcon name="flag" /><select v-model="fPri"><option value="">Priority: All</option><option>High</option><option>Normal</option></select></label>
      <label class="fu-sel"><HhIcon name="user" /><select v-model="fOwner"><option value="">Owner: All</option><option v-for="o in owners" :key="o">{{ o }}</option></select></label>
      <label class="fu-sel"><HhIcon name="phone" /><select v-model="fCat"><option value="">Contact Type: All</option><option v-for="c in contactTypes" :key="c">{{ c }}</option></select></label>
      <label class="fu-sel"><HhIcon name="calendar" /><select v-model="fDue"><option value="">Due: Any</option><option value="overdue">Overdue</option><option value="today">Today</option><option value="week">Next 7 days</option></select></label>
    </div>

    <div class="fu-grid">
      <div class="fu-buckets">
        <button v-for="b in buckets" :key="b.key" class="fu-bucket" :class="[b.key, { on: bucket === b.key }]" @click="bucket = b.key; page = 1">
          <span><HhIcon :name="b.icon" /> {{ b.label }}</span><strong>{{ b.items.length }}</strong><small>{{ b.sub }}</small><HhIcon name="chevronRight" class="fu-chev" />
        </button>
      </div>

      <div class="cx-panel light fu-list">
        <div class="fu-list-head"><HhIcon :name="current.icon" /> {{ current.label }} ({{ filtered.length }})</div>
        <div v-if="!loaded" class="cx-empty">Loading follow-ups…</div>
        <div v-else-if="!filtered.length" class="cx-empty"><b>Nothing here.</b><br>{{ current.empty }}</div>
        <ul v-else>
          <li v-for="it in pageItems" :key="it.id" :class="{ on: sel && sel.id === it.id }" @click="sel = it">
            <span class="fu-th"><HhIcon :name="it.kind === 'reply' ? 'mail' : 'home'" /></span>
            <div class="fu-who"><b>{{ it.name }}</b><small>{{ it.address || it.sub }}</small></div>
            <div class="fu-when"><span class="cx-chip" :class="it.chip.cls">{{ it.chip.label }}</span><small :class="{ late: it.overdue }"><HhIcon name="calendar" /> {{ it.whenLabel }}</small></div>
          </li>
        </ul>
        <div class="fu-pager"><span>Showing {{ filtered.length ? (page - 1) * per + 1 : 0 }}–{{ Math.min(page * per, filtered.length) }} of {{ filtered.length }}</span>
          <span><button class="cx-btn sm" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" /></button><b>{{ page }}</b><button class="cx-btn sm" :disabled="page * per >= filtered.length" @click="page++"><HhIcon name="arrowRight" /></button></span></div>
      </div>

      <div class="cx-panel light fu-detail">
        <div v-if="!sel" class="cx-empty">Select a follow-up to see the person, the last conversation and the next step.</div>
        <template v-else>
          <div class="fu-person">
            <div class="fu-photo"><HhIcon :name="sel.kind === 'reply' ? 'user' : 'home'" :size="34" /></div>
            <div><h2>{{ sel.name }}</h2><p>{{ sel.address || sel.sub }}</p>
              <div class="fu-chips"><span class="cx-chip blue">{{ sel.kindLabel }}</span><span v-if="sel.category" class="cx-chip purple">{{ sel.category }}</span><span class="cx-chip" :class="sel.high ? 'red' : 'gray'">{{ sel.high ? 'High Priority' : 'Normal Priority' }}</span></div></div>
            <button class="cx-btn sm fu-edit" :disabled="sel.kind === 'reply' || busy" :title="sel.kind === 'reply' ? 'Replies are edited in Communications' : 'Edit this follow-up'" @click="startEdit"><HhIcon name="edit" /> Edit</button>
          </div>
          <form v-if="ef" class="fu-ef" @submit.prevent="saveEdit">
            <template v-if="sel.kind === 'task'"><label>Assigned to<input v-model="ef.assignee" class="cx-input" placeholder="Team member" /></label></template>
            <template v-else><label>Priority<select v-model="ef.priority" class="cx-input"><option>High</option><option>Normal</option></select></label><label class="fu-ef-wide">Notes<textarea v-model="ef.notes" rows="2" class="cx-input"></textarea></label></template>
            <div class="fu-ef-btns"><button class="cx-btn gold sm" :disabled="busy"><HhIcon name="save" /> Save</button><button type="button" class="cx-btn sm" @click="ef = null">Cancel</button></div>
          </form>
          <div class="fu-acts">
            <a class="cx-btn gold" :class="{ dis: !sel.phone }" :href="sel.phone ? 'tel:' + sel.phone : undefined" @click.prevent="dialPhone(sel.phone)"><HhIcon name="phone" /> Call</a>
            <button class="cx-btn gold" :disabled="!sel.phone || busy" :title="sel.phone ? '' : 'No phone number on file'" @click="sendText"><HhIcon name="message" /> Text</button>
            <a class="cx-btn gold" :class="{ dis: !sel.email }" :href="sel.email ? 'mailto:' + sel.email : undefined"><HhIcon name="mail" /> Email</a>
            <button class="cx-btn gold" :disabled="sel.kind === 'reply' || busy" @click="reschedule"><HhIcon name="calendar" /> Reschedule</button>
            <button class="cx-btn gold" :disabled="sel.kind === 'reply' || busy" @click="complete"><HhIcon name="checkCircle" /> Complete</button>
          </div>
          <p v-if="notice" class="fu-notice">{{ notice }}</p>
          <div class="fu-cols">
            <div class="fu-left">
              <div class="fu-card"><h4><HhIcon name="target" /> What We're Following Up On</h4>
                <p>{{ sel.notes || sel.title || 'No note on this follow-up. Add context with Edit.' }}</p>
                <ul class="fu-facts"><li v-if="sel.address"><HhIcon name="home" /> {{ sel.address }}</li><li v-if="sel.due"><HhIcon name="calendar" /> Due {{ day(sel.due) }}<b v-if="sel.overdue" class="late"> (overdue)</b></li><li v-if="sel.created"><HhIcon name="plus" /> Created {{ dt(sel.created) }}</li><li v-if="sel.category"><HhIcon name="tag" /> {{ sel.category }}</li></ul>
                <div class="fu-links"><button v-if="sel.address" class="cx-btn sm" @click="go('/properties?address=' + encodeURIComponent(sel.address))"><HhIcon name="home" /> Open Property</button><button v-if="thread" class="cx-btn sm" @click="go('/communications?thread=' + encodeURIComponent(thread.id))"><HhIcon name="messages" /> Open in Communications</button></div></div>
              <div class="fu-card"><h4><HhIcon name="message" /> Conversation <em>{{ convo.length ? convo.length + ' messages' : '' }}</em></h4>
                <ul v-if="convo.length" class="fu-convo"><li v-for="(m, i) in convo" :key="i" :class="m.out ? 'out' : 'in'"><small><b>{{ m.out ? 'Sent' : (m.from || sel.name) }}</b> · {{ dt(m.at) }}</small><p>{{ m.text }}</p></li></ul>
                <p v-else class="cx-muted">No messages with this contact yet.</p></div>
              <div class="fu-card ai"><h4><HhIcon name="sparkles" /> HawkAI Suggested Next Step</h4><p>{{ suggestion }}</p>
                <button class="cx-btn gold sm" @click="takeAction"><HhIcon name="play" /> Take Action</button></div>
            </div>
            <div class="fu-right">
              <div class="fu-card"><h4><HhIcon name="user" /> Contact Info</h4>
                <ul class="cx-list"><li><HhIcon name="phone" /> {{ sel.phone || 'No phone on file' }}</li><li><HhIcon name="mail" /> {{ sel.email || 'No email on file' }}</li><li><HhIcon name="user" /> {{ sel.owner || 'Unassigned' }}</li></ul></div>
              <div class="fu-card"><h4><HhIcon name="clock" /> Past Activity <em v-if="actLoading">Loading…</em></h4>
                <ul class="fu-tl" v-if="timeline.length"><li v-for="(t, i) in timeline" :key="i"><i :class="t.cls"><HhIcon :name="t.icon" :size="11" /></i><b>{{ t.title }}</b><span v-if="t.text" class="fu-tl-text">{{ t.text }}</span><small>{{ dt(t.at) }}</small></li></ul>
                <p v-else class="cx-muted">No activity recorded yet.</p></div>
            </div>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script>
import { dial } from '../dial.js';
import { taskDueDay } from './taskDue.js';
import { when, day as dayText } from '@/_front/helpers/when.js';
const DAY = 864e5;
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
export default {
  name: 'FollowUpsClientView',
  emits: ['navigate'],
  data: () => ({ calls: [], tasks: [], threads: [], loaded: false, bucket: 'first', sel: null, q: '', fType: '', fPri: '', fOwner: '', fCat: '', fDue: '', page: 1, per: 5, notice: '', busy: false, ef: null, acts: [], actLoading: false }),
  computed: {
    items() {
      const today = startOfDay(Date.now());
      const calls = this.calls.map(c => ({ id: 'c-' + c.id, rid: c.id, kind: 'call', kindLabel: 'Call queue', name: c.seller || 'Seller', address: c.address, phone: c.phone, email: c.email, notes: c.notes, owner: c.assignedRep, high: ['High', 'Overdue'].includes(c.priority) || c.motivation === 'Hot', overdue: c.dueUrgency === 'urgent', due: c.dueDate ? startOfDay(c.dueDate + 'T12:00:00') : today, created: c.created_at, category: c.cadenceStage }));
      const tasks = this.tasks.filter(t => !t.done).map(t => { const d = taskDueDay(t); return { id: 't-' + t.id, rid: t.id, kind: 'task', kindLabel: 'Task', name: t.title, sub: t.deal || t.description || '', address: t.deal || '', notes: t.description, owner: t.assignee, high: /high|urgent/i.test(t.priority || ''), overdue: d != null && d < today, due: d, created: t.created_at, category: t.category, title: t.title, priority: t.priority }; });
      const replies = this.threads.filter(t => { const m = (t.messages || [])[t.messages.length - 1]; return m && m.sender !== 'contact'; }).map(t => { const m = t.messages[t.messages.length - 1]; return { id: 'r-' + t.id, kind: 'reply', kindLabel: 'Waiting for reply', name: t.contact, sub: t.type + ' sent – no response', address: t.address, phone: t.phone, email: t.email, notes: '', high: false, overdue: false, due: null, sentAt: m.sentAt || m.time, thread: t }; });
      return [...calls, ...tasks, ...replies].map(it => ({ ...it, ...this.whenOf(it, today) }));
    },
    buckets() {
      const today = startOfDay(Date.now()), act = this.items.filter(i => i.kind !== 'reply');
      return [
        { key: 'first', label: 'Work These First', icon: 'flame', sub: 'High priority · overdue', empty: 'No overdue or high-priority follow-ups.', items: act.filter(i => i.high || i.overdue) },
        { key: 'today', label: 'Due Today', icon: 'calendar', sub: 'Follow-ups due today', empty: 'Nothing due today.', items: act.filter(i => !i.overdue && i.due != null && i.due >= today && i.due < today + DAY) },
        { key: 'upcoming', label: 'Upcoming', icon: 'refresh', sub: 'Next 7 days', empty: 'Nothing scheduled for the next 7 days.', items: act.filter(i => i.due != null && i.due >= today + DAY && i.due < today + 8 * DAY) },
        { key: 'reply', label: 'Waiting for Reply', icon: 'messages', sub: 'Outreach sent · no response', empty: 'Every conversation has a reply.', items: this.items.filter(i => i.kind === 'reply') }
      ];
    },
    current() { return this.buckets.find(b => b.key === this.bucket) || this.buckets[0]; },
    contactTypes() { return [...new Set(this.items.map(i => i.category || i.kindLabel).filter(Boolean))]; },
    owners() { return [...new Set(this.items.map(i => i.owner).filter(Boolean))]; },
    filtered() {
      const q = this.q.trim().toLowerCase(), today = startOfDay(Date.now());
      return this.current.items.filter(i => (!q || [i.name, i.address, i.notes, i.sub].join(' ').toLowerCase().includes(q))
        && (!this.fType || i.kind === this.fType) && (!this.fPri || (this.fPri === 'High') === i.high) && (!this.fOwner || i.owner === this.fOwner) && (!this.fCat || (i.category || i.kindLabel) === this.fCat)
        && (!this.fDue || (this.fDue === 'overdue' ? i.overdue : this.fDue === 'today' ? i.due >= today && i.due < today + DAY : i.due != null && i.due < today + 8 * DAY)));
    },
    pageItems() { return this.filtered.slice((this.page - 1) * this.per, this.page * this.per); },
    thread() {
      const s = this.sel; if (!s) return null; if (s.thread) return s.thread;
      const p = (s.phone || '').replace(/\D/g, '').slice(-10), e = (s.email || '').toLowerCase(), n = (s.name || '').toLowerCase();
      return this.threads.find(t => (p && (t.phone || '').replace(/\D/g, '').slice(-10) === p) || (e && (t.email || '').toLowerCase() === e) || (n && (t.contact || '').toLowerCase() === n)) || null;
    },
    convo() {
      const t = this.thread; if (!t) return [];
      return (t.messages || []).map(m => ({ at: m.at || m.sentAt || m.time, text: String(m.text || ''), out: m.sender !== 'contact', from: m.name || '' })).reverse();
    },
    lastMsg() { const m = this.thread && (this.thread.messages || []).slice(-1)[0]; return m ? { at: m.sentAt || m.time, text: String(m.text || '').slice(0, 260) } : null; },
    timeline() {
      const out = [];
      const label = { email: 'Email', text: 'Text', call: 'Call', sms: 'Text', note: 'Note', other: 'Note', meeting: 'Meeting', mail: 'Mail' };
      this.acts.forEach(a => out.push({ title: (label[a.kind] || 'Activity') + (a.direction === 'in' ? ' received' : ' sent'), text: String(a.text || '').slice(0, 160), at: a.at, icon: a.kind === 'email' ? 'mail' : a.kind === 'call' ? 'phone' : a.direction === 'in' ? 'inbox' : 'send', cls: a.direction === 'in' ? 'g' : 'b' }));
      if (!this.acts.length) ((this.thread && this.thread.messages) || []).slice(-6).reverse().forEach(m => out.push({ title: (m.sender === 'contact' ? 'Reply received' : 'Message sent') + ' (' + (this.thread.type || 'Message') + ')', text: String(m.text || '').slice(0, 160), at: m.at || m.sentAt || m.time, icon: m.sender === 'contact' ? 'inbox' : 'send', cls: m.sender === 'contact' ? 'g' : 'b' }));
      if (this.sel && this.sel.created) out.push({ title: this.sel.kindLabel + ' created', at: this.sel.created, icon: 'plus', cls: 'n' });
      return out.sort((a, b) => new Date(b.at) - new Date(a.at));
    },
    suggestion() {
      const s = this.sel; if (!s) return '';
      if (s.kind === 'reply') return `No reply yet from ${s.name}. Try a different channel – a short call or text usually gets a faster answer than another email.`;
      if (s.kind === 'task') return s.overdue ? `This task is overdue (was due ${this.day(s.due)}). Do it today, then mark it complete – or reschedule it so the team sees the real date.` : `Work this task, log the outcome, and mark it complete.`;
      if (s.overdue) return `This is overdue. Call ${s.name} today, confirm their timeline, and log the outcome so the deal keeps moving.`;
      if (s.high) return `High-priority seller. Send a written offer summary and book a 10-minute call to walk through terms.`;
      return `Check in with ${s.name}, confirm motivation and timeline, then set the next follow-up date.`;
    }
  },
  watch: { bucket() { this.sel = this.filtered[0] || null; }, q() { this.page = 1; }, sel(v, old) { if (!v || !old || v.id !== old.id) this.loadActs(); } },
  async mounted() {
    await this.load();
    const want = new URLSearchParams(window.location.search).get('id');
    const hit = want && this.items.find(i => i.rid === want || i.id === want);
    if (hit) { const b = this.buckets.find(x => x.items.some(i => i.id === hit.id)); if (b) this.bucket = b.key; this.$nextTick(() => { this.sel = hit; }); }
    this.$nextTick(() => { const el = this.$el && this.$el.querySelector && this.$el.querySelector('.fu-grid'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); });
  },
  methods: {
    dialPhone(phone) { if (phone) dial(phone); },
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [f, t, c] = await Promise.all([J('/api/v1/follow-ups'), J('/api/v1/tasks'), J('/api/v1/communications')]);
      this.calls = (f && f.followUps) || []; this.tasks = (t && t.tasks) || []; this.threads = (c && c.threads) || [];
      this.loaded = true;
      if (!this.current.items.length) { const b = this.buckets.find(x => x.items.length); if (b) this.bucket = b.key; }
      this.sel = (this.sel && this.filtered.find(i => i.id === this.sel.id)) || this.filtered[0] || null;
    },
    whenOf(it, today) {
      if (it.kind === 'reply') return { chip: { label: 'No Reply', cls: 'purple' }, whenLabel: 'Sent ' + this.dt(it.sentAt) };
      if (it.overdue) return { chip: { label: 'Overdue', cls: 'red' }, whenLabel: 'Was due ' + this.day(it.due) };
      if (it.due != null && it.due < today + DAY) return { chip: { label: 'Due Today', cls: 'yellow' }, whenLabel: 'Today' };
      return { chip: { label: it.kind === 'call' ? 'Call' : 'Follow Up', cls: 'blue' }, whenLabel: it.due ? this.day(it.due) : 'No date' };
    },
    go(p) { this.$emit('navigate', p); },
    async loadActs() {
      const s = this.sel; this.acts = []; if (!s) return;
      const qs = new URLSearchParams(); if (s.phone) qs.set('phone', s.phone); if (s.email) qs.set('email', s.email); if (s.address) qs.set('address', s.address);
      if (![...qs.keys()].length) return;
      this.actLoading = true;
      try { const r = await fetch('/api/v1/activity?limit=40&' + qs.toString()); const j = await r.json(); if (this.sel && this.sel.id === s.id) this.acts = j.items || []; } catch (e) { this.acts = []; } finally { this.actLoading = false; }
    },
    dt(v) { return v ? when(v) : ''; },
    day(v) { if (v == null || v === '') return ''; const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : dayText(d); },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { await fn(); this.notice = ok; await this.load(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    addFollowUp() {
      const title = window.prompt('What needs to happen? (e.g. "Call John Peterson about offer")'); if (!title) return;
      const due = window.prompt('Due date (MM/DD/YYYY):', new Date(Date.now() + DAY).toLocaleDateString('en-US')); if (due === null) return;
      this.run(() => this.call('/api/v1/tasks', 'POST', { title, category: 'Follow-Up', dueDate: due, priority: 'High' }), 'Follow-up added.');
    },
    sendText() {
      const s = this.sel, msg = window.prompt('Text to ' + s.name + ' (' + s.phone + '):', 'Hi ' + String(s.name).split(' ')[0] + ', just following up on your property. Do you have a few minutes today?'); if (!msg) return;
      this.run(() => this.call('/api/v1/outreach-actions/texts/send', 'POST', { recipientPhone: s.phone, contactName: s.name, message: msg }), 'Text sent to ' + s.phone + '.');
    },
    reschedule() {
      const s = this.sel, due = window.prompt('New due date for "' + s.name + '" (MM/DD/YYYY):', new Date(Date.now() + 2 * DAY).toLocaleDateString('en-US')); if (!due) return;
      this.run(async () => {
        if (s.kind === 'call') { await this.call('/api/v1/follow-ups/' + s.rid, 'PATCH', { dueDate: due }); return; }
        await this.call('/api/v1/tasks', 'POST', { title: s.kind === 'task' ? s.title : 'Follow up: ' + s.name + (s.address ? ' – ' + s.address : ''), category: 'Follow-Up', dueDate: due, priority: s.high ? 'High' : 'Medium', description: s.notes || '' });
        if (s.kind === 'task') await this.call('/api/v1/tasks/' + s.rid, 'PATCH', { done: true });
      }, 'Rescheduled to ' + due + '.');
    },
    startEdit() { const s = this.sel; this.ef = s.kind === 'task' ? { assignee: s.owner || '' } : { priority: s.high ? 'High' : 'Normal', notes: s.notes || '' }; },
    saveEdit() {
      const s = this.sel, f = this.ef;
      this.run(async () => { if (s.kind === 'task') await this.call('/api/v1/tasks/' + s.rid, 'PATCH', { assignee: f.assignee }); else await this.call('/api/v1/follow-ups/' + s.rid, 'PATCH', { priority: f.priority, notes: f.notes }); this.ef = null; }, 'Follow-up updated.');
    },
    complete() {
      const s = this.sel; if (!window.confirm('Mark "' + s.name + '" as done?')) return;
      this.run(() => (s.kind === 'task' ? this.call('/api/v1/tasks/' + s.rid, 'PATCH', { done: true }) : this.call('/api/v1/follow-ups/' + s.rid, 'PATCH', { status: 'COMPLETED' })), 'Marked as done.');
    },
    takeAction() { const s = this.sel; if (s.phone && s.kind !== 'reply') dial(s.phone); else this.go('/communications'); }
  }
};
</script>

<style scoped>
.fu-facts { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 3px; font-size: 12.5px; } .fu-facts li { display: flex; gap: 6px; align-items: center; } .fu-facts .late { color: #c0392b; }
.fu-links { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.fu-convo { list-style: none; margin: 0; padding: 0; max-height: 320px; overflow: auto; display: flex; flex-direction: column; gap: 6px; }
.fu-convo li { padding: 7px 9px; border-radius: 8px; font-size: 12.5px; } .fu-convo li.in { background: #eef3fb; } .fu-convo li.out { background: #fff4d6; margin-left: 18px; }
.fu-convo small { display: block; color: #4a5a75; font-size: 11px; } .fu-convo p { margin: 3px 0 0; white-space: pre-wrap; word-break: break-word; }
.fu-tl-text { display: block; font-size: 11.5px; color: #4a5a75; }
.fu-motto { display: flex; align-items: center; gap: 10px; padding-left: 18px; margin-left: 8px; border-left: 1px solid rgba(233, 196, 106, .5); font-size: 17px; color: #e8eef8; font-weight: 500; }
.fu-motto i { width: 5px; height: 5px; border-radius: 50%; background: var(--cx-gold); }
.fu-filters { display: grid; grid-template-columns: 2fr repeat(4, 1fr); gap: 10px; padding: 10px 12px; }
.fu-search, .fu-sel { display: flex; align-items: center; gap: 8px; padding: 0 12px; border-radius: 10px; border: 1px solid rgba(130, 170, 230, .3); background: rgba(6, 18, 40, .9); color: var(--cx-gold); }
.fu-search input, .fu-sel select { flex: 1; min-width: 0; height: 38px; border: 0; background: transparent; color: #eef3fb; font: 500 13px 'Inter', sans-serif; outline: none; }
.fu-sel select option { color: #111; }
.fu-grid { display: grid; grid-template-columns: 230px 1fr 1.65fr; gap: 12px; align-items: start; }
.fu-buckets { display: flex; flex-direction: column; gap: 10px; }
.fu-bucket { position: relative; text-align: left; padding: 14px 16px; border-radius: 14px; border: 1px solid var(--cx-line); background: linear-gradient(180deg, rgba(16, 36, 70, .95), rgba(8, 20, 42, .95)); color: #fff; cursor: pointer; transition: border-color .15s, transform .15s; }
.fu-bucket:hover { transform: translateY(-1px); border-color: rgba(233, 196, 106, .6); }
.fu-bucket span { display: flex; gap: 8px; align-items: center; font-weight: 700; font-size: 15px; } .fu-bucket span .hh-icon { color: var(--cx-gold); font-size: 18px; }
.fu-bucket strong { display: block; font-size: 34px; font-weight: 800; line-height: 1.15; margin-top: 4px; } .fu-bucket small { color: var(--cx-sub); font-size: 12px; }
.fu-bucket .fu-chev { position: absolute; right: 14px; top: 50%; transform: translateY(-50%); color: var(--cx-sub); }
.fu-bucket.on { border-color: #e9c46a; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; box-shadow: 0 10px 24px -14px rgba(233, 196, 106, .8); }
.fu-bucket.on span .hh-icon, .fu-bucket.on small, .fu-bucket.on .fu-chev { color: #3a2a08; }
.fu-list { padding: 0; overflow: hidden; }
.fu-list-head { display: flex; gap: 8px; align-items: center; padding: 14px 16px; font-size: 18px; font-weight: 700; color: #fff; background: linear-gradient(180deg, #17407a, #0e2c58); }
.fu-list-head .hh-icon { color: var(--cx-gold); }
.fu-list ul { list-style: none; margin: 0; padding: 0; }
.fu-list li { display: flex; gap: 10px; align-items: center; padding: 12px 14px; border-bottom: 1px solid #e3e9f3; cursor: pointer; }
.fu-list li:hover { background: #f3f6fb; } .fu-list li.on { background: #fff6dc; }
.fu-th { flex: none; width: 52px; height: 42px; border-radius: 8px; display: grid; place-items: center; background: linear-gradient(145deg, #dfe8f6, #c9d7ec); color: #2c4c7c; font-size: 18px; }
.fu-who { flex: 1; min-width: 0; } .fu-who b { display: block; color: #0c1a33; font-size: 14px; } .fu-who small { display: block; color: #4a5a75; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fu-when { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; } .fu-when small { font-size: 11.5px; color: #4a5a75; display: flex; gap: 4px; align-items: center; } .fu-when small.late { color: #b42320; }
.fu-list .cx-empty { margin: 14px; }
.fu-pager { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; color: #4a5a75; font-size: 13px; }
.fu-pager span { display: flex; gap: 8px; align-items: center; } .fu-pager b { display: grid; place-items: center; width: 30px; height: 28px; border-radius: 8px; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; }
.fu-person { display: flex; gap: 14px; align-items: center; }
.fu-photo { flex: none; width: 140px; height: 86px; border-radius: 10px; display: grid; place-items: center; background: linear-gradient(145deg, #dfe8f6, #c4d3ea); color: #2c4c7c; }
.fu-person h2 { margin: 0; font-family: 'Inter', Arial, sans-serif; font-weight: 800; letter-spacing: -.01em; font-size: 22px; line-height: 1.2; color: #0c1a33; } .fu-person p { margin: 2px 0 8px; color: #33445e; font-size: 14px; }
.fu-chips { display: flex; gap: 6px; flex-wrap: wrap; }
.fu-acts { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin: 14px 0; }
.fu-acts .cx-btn { padding: 11px 8px; font-size: 14px; } .fu-acts .dis { opacity: .45; pointer-events: none; }
.fu-notice { margin: 0 0 10px; padding: 8px 12px; border-radius: 10px; background: #fff6dc; border: 1px solid #ecd28f; color: #6b4f0e; font-size: 13px; }
.fu-cols { display: grid; grid-template-columns: 1.4fr 1fr; gap: 12px; }
.fu-left, .fu-right { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.fu-card { padding: 12px 14px; border-radius: 12px; border: 1px solid #d6e0ee; background: #fff; }
.fu-card h4 { display: flex; gap: 8px; align-items: center; margin: 0 0 6px; font-size: 15px; color: #0c1a33; } .fu-card h4 .hh-icon { color: #1d5ead; } .fu-card h4 em { margin-left: auto; font-style: normal; font-weight: 500; font-size: 12px; color: #4a5a75; }
.fu-card p { margin: 0; color: #33445e; font-size: 13px; line-height: 1.5; }
.fu-card.ai { background: linear-gradient(180deg, #fff9e6, #fff2c8); border-color: #ecd28f; } .fu-card.ai h4 .hh-icon { color: #b8861b; } .fu-card.ai .cx-btn { margin-top: 10px; float: right; }
.fu-card .cx-list li { color: #13213a; font-size: 13px; } .fu-card .cx-list .hh-icon { color: #1d5ead; }
.fu-tl { list-style: none; margin: 0; padding: 0 0 0 4px; display: flex; flex-direction: column; gap: 10px; }
.fu-tl li { position: relative; padding-left: 26px; } .fu-tl b { display: block; font-size: 13px; color: #0c1a33; } .fu-tl small { font-size: 11.5px; color: #4a5a75; }
.fu-tl i { position: absolute; left: 0; top: 1px; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; color: #fff; background: #7d8aa3; } .fu-tl i.g { background: #1d9a55; } .fu-tl i.b { background: #1d5ead; }
@media (max-width: 1300px) { .fu-grid { grid-template-columns: 200px 1fr; } .fu-detail { grid-column: 1 / -1; } .fu-motto { display: none; } }
.fu-edit { margin-left: auto; align-self: flex-start; }
.fu-ef { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; margin: 8px 0; padding: 10px; border-radius: 10px; background: #f3f6fb; } .fu-ef label { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; font-weight: 700; color: #4a5a75; } .fu-ef-wide { flex: 1 1 100%; } .fu-ef-btns { display: flex; gap: 6px; }
</style>
