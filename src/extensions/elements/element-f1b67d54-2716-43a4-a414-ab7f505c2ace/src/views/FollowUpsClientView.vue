<template>
  <div class="cx-page fu">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="calendarCheck" /></span>
      <div><h1>Follow-Ups</h1><p>Keep relationships active. Move deals forward.</p></div>
      <div class="fu-motto">Contact <i></i> Follow Up <i></i> Negotiate <i></i> Close</div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="openBox('add')"><HhIcon name="plus" /> Add Follow-Up</button>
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

    <form v-if="box === 'add'" class="cx-panel fu-add" @submit.prevent="saveNew">
      <label class="wide">What needs to happen?<input v-model="b.title" class="cx-input" required placeholder="Call John Peterson about the offer" /></label>
      <label>Contact email (optional)<input v-model="b.email" class="cx-input" type="email" /></label><label>Contact phone (optional)<input v-model="b.phone" class="cx-input" type="tel" /></label>
      <label>Property (optional)<input v-model="b.address" class="cx-input" /></label><label>Due<input v-model="b.date" class="cx-input" type="date" required /></label>
      <label>Assigned to<select v-model="b.owner" class="cx-input"><option v-for="n in names" :key="n">{{ n }}</option></select></label>
      <div class="fu-ef-btns"><button class="cx-btn gold sm" :disabled="busy"><HhIcon name="save" /> Add Follow-Up</button><button type="button" class="cx-btn sm" @click="box = ''">Cancel</button></div>
    </form>

    <div class="fu-buckets">
        <button v-for="b in buckets" :key="b.key" class="fu-bucket" :class="[b.key, { on: bucket === b.key }]" @click="bucket = b.key; page = 1">
          <span><HhIcon :name="b.icon" /> {{ b.label }}</span><strong>{{ b.items.length }}</strong><small>{{ b.sub }}</small>
        </button>
    </div>

    <div v-if="bucket === 'reply'" class="cx-panel fu-stats"><span v-for="x in stats" :key="x.l" :title="x.t"><b>{{ x.v }}</b> {{ x.l }}</span></div>

    <div class="fu-grid">
      <div class="cx-panel light fu-list">
        <div class="fu-list-head"><HhIcon :name="current.icon" /> {{ current.label }} ({{ filtered.length }})</div>
        <div v-if="!loaded" class="cx-empty">Loading follow-ups…</div>
        <div v-else-if="!filtered.length" class="cx-empty"><b>Nothing here.</b><br>{{ current.empty }}</div>
        <ul v-else>
          <li v-for="it in pageItems" :key="it.id" :class="{ on: sel && sel.id === it.id }" @click="sel = it">
            <span class="fu-th"><HhIcon :name="it.kind === 'reply' ? 'mail' : 'home'" /></span>
            <div class="fu-who"><b :title="it.name">{{ it.name }}</b><small>{{ it.sub && it.sub !== it.address ? it.sub : '' }}</small><small>{{ it.address || 'No property address on file' }}</small><em v-if="it.kind === 'reply'">Next: {{ nextStep(it) }}</em></div>
            <div class="fu-when"><span v-if="it.kind !== 'reply'" class="cx-chip" :class="it.chip.cls">{{ it.chip.label }}</span><small :class="{ late: it.overdue && it.kind !== 'reply' }">{{ it.whenLabel }}</small><small v-if="it.kind === 'reply' && it.due" :class="{ late: it.overdue }">Follow up {{ on(it.due) }}</small></div>
          </li>
        </ul>
        <div class="fu-pager"><span>Showing {{ filtered.length ? (page - 1) * per + 1 : 0 }}–{{ Math.min(page * per, filtered.length) }} of {{ filtered.length }}</span>
          <span v-if="pages > 1" class="fu-pages"><button class="cx-btn sm" aria-label="Previous page" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" /></button><button v-for="n in pages" :key="n" class="fu-pg" :class="{ on: n === page }" :aria-current="n === page ? 'page' : undefined" @click="page = n">{{ n }}</button><button class="cx-btn sm" aria-label="Next page" :disabled="page >= pages" @click="page++"><HhIcon name="arrowRight" /></button></span></div>
      </div>

      <div class="cx-panel light fu-detail">
        <div v-if="!sel" class="cx-empty">Select a follow-up to see the person, the last conversation and the next step.</div>
        <template v-else>
          <div class="fu-person">
            <div class="fu-photo"><HhIcon :name="sel.kind === 'reply' ? 'user' : 'home'" :size="34" /></div>
            <div><h2>{{ sel.name }}</h2><p>{{ sel.address || sel.sub }}</p>
              <div class="fu-chips"><span class="cx-chip blue">{{ sel.kindLabel }}</span><span v-if="sel.category" class="cx-chip purple">{{ sel.category }}</span><span class="cx-chip" :class="sel.high ? 'red' : 'gray'">{{ sel.high ? 'High Priority' : 'Normal Priority' }}</span></div></div>
            <button class="cx-btn sm fu-edit" :disabled="busy" @click="startEdit"><HhIcon name="edit" /> Edit</button>
          </div>
          <form v-if="ef" class="fu-ef" @submit.prevent="saveEdit">
            <label v-if="sel.kind === 'task'" class="fu-ef-wide">What needs to happen<input v-model="ef.title" class="cx-input" required /></label>
            <label>Assigned to<select v-model="ef.owner" class="cx-input"><option value="">Unassigned</option><option v-for="n in names" :key="n">{{ n }}</option></select></label>
            <label>Follow up on<input v-model="ef.date" type="date" class="cx-input" /></label>
            <label v-if="sel.kind === 'call'">Priority<select v-model="ef.priority" class="cx-input"><option>High</option><option>Normal</option></select></label>
            <label class="fu-ef-wide">Notes<textarea v-model="ef.notes" rows="2" class="cx-input"></textarea></label>
            <div class="fu-ef-btns"><button class="cx-btn gold sm" :disabled="busy"><HhIcon name="save" /> Save</button><button type="button" class="cx-btn sm" @click="ef = null">Cancel</button></div>
          </form>
          <div class="fu-actions">
            <a class="cx-btn gold" :class="{ dis: !sel.phone }" :href="sel.phone ? 'tel:' + sel.phone : undefined" @click.prevent="dialPhone(sel.phone)"><HhIcon name="phone" /> Call</a>
            <button class="cx-btn gold" :disabled="!sel.phone || busy" :title="sel.phone ? '' : 'No phone number on file'" @click="write('text')"><HhIcon name="message" /> Text</button>
            <button class="cx-btn gold" :disabled="!sel.email || busy" :title="sel.email ? 'Reply to ' + sel.email : 'No email address on file'" @click="write('email')"><HhIcon name="mail" /> Email</button>
            <button class="cx-btn gold" :disabled="busy" @click="openBox('move')"><HhIcon name="calendar" /> Reschedule</button>
            <button class="cx-btn gold" :disabled="busy" @click="complete"><HhIcon name="checkCircle" /> Complete</button>
          </div>
          <p v-if="notice" class="fu-notice" role="status">{{ notice }}</p>
          <p v-if="!sel.phone || !sel.email" class="fu-miss">{{ !sel.phone && !sel.email ? 'No phone number or email on file.' : !sel.phone ? 'No phone number on file, so Call and Text are off.' : 'No email on file, so Email is off.' }} <button v-if="!sel.phone" class="cx-btn sm" @click="openBox('phone')"><HhIcon name="plus" /> Add phone</button> <button v-if="!sel.email" class="cx-btn sm" @click="openBox('email')"><HhIcon name="plus" /> Add email</button></p>
          <form v-if="box === 'phone' || box === 'email'" class="fu-ef" @submit.prevent="saveContact"><label class="fu-ef-wide">{{ box === 'phone' ? 'Phone number' : 'Email address' }} for {{ sel.name }}<input v-model="b.value" class="cx-input" :type="box === 'phone' ? 'tel' : 'email'" required /></label><div class="fu-ef-btns"><button class="cx-btn gold sm" :disabled="busy">Save to contact</button><button type="button" class="cx-btn sm" @click="box = ''">Cancel</button></div></form>
          <form v-if="box === 'move'" class="fu-ef" @submit.prevent="saveMove"><label>New follow-up date<input v-model="b.date" class="cx-input" type="date" required /></label><div class="fu-ef-btns"><button class="cx-btn gold sm" :disabled="busy">Reschedule</button><button type="button" class="cx-btn sm" @click="box = ''">Cancel</button></div></form>
          <form v-if="box === 'write'" ref="write" class="fu-ef fu-write" @submit.prevent="sendMessage">
            <div class="fu-tpl"><b>{{ b.channel === 'email' ? 'Email to ' + sel.email : 'Text to ' + sel.phone }}</b><button v-for="t in templates" :key="t.l" type="button" class="cx-btn sm" @click="useTemplate(t)">{{ t.l }}</button></div>
            <label v-if="b.channel === 'email'" class="fu-ef-wide">Subject<input v-model="b.subject" class="cx-input" :placeholder="replying ? 'Re: the original subject' : ''" :required="!replying" /></label>
            <label class="fu-ef-wide">Message<textarea v-model="b.text" rows="6" class="cx-input" required></textarea></label>
            <small v-if="replying" class="fu-ef-wide">This answers the email shown under Conversation.</small>
            <div class="fu-ef-btns"><button class="cx-btn gold sm" :disabled="busy || !b.text.trim()"><HhIcon name="send" /> {{ busy ? 'Sending…' : b.channel === 'email' ? 'Send Email' : 'Send Text' }}</button><button type="button" class="cx-btn sm" @click="box = ''">Cancel</button></div>
          </form>
          <div class="fu-cols">
            <div class="fu-left">
              <div class="fu-card"><h4><HhIcon name="target" /> What We're Following Up On</h4>
                <p>{{ sel.title && sel.notes ? sel.title + '. ' + sel.notes : sel.notes || sel.title || (sel.kind === 'reply' ? 'Waiting for ' + sel.name + ' to answer our last message.' : 'No note on this follow-up. Add context with Edit.') }}</p>
                <ul class="fu-facts"><li v-if="sel.address"><HhIcon name="home" /> {{ sel.address }}</li><li v-if="sel.due"><HhIcon name="calendar" /> Due {{ on(sel.due) }}<b v-if="sel.overdue" class="late"> (overdue)</b></li><li v-if="sel.created"><HhIcon name="plus" /> Created {{ dt(sel.created) }}</li><li v-if="sel.category"><HhIcon name="tag" /> {{ sel.category }}</li></ul>
                <div class="fu-links"><button v-if="sel.address" class="cx-btn sm" @click="go('/properties?address=' + encodeURIComponent(sel.address))"><HhIcon name="home" /> Open Property</button><button v-if="thread" class="cx-btn sm" @click="go('/communications?thread=' + encodeURIComponent(thread.id))"><HhIcon name="messages" /> Open in Communications</button></div></div>
              <div class="fu-card"><h4><HhIcon name="message" /> Conversation <em>{{ convo.length ? convo.length + (convo.length === 1 ? ' message' : ' messages') : '' }}</em></h4>
                <ul v-if="convo.length" class="fu-convo"><li v-for="(m, i) in convo" :key="i" :class="m.out ? 'out' : 'in'"><small><b>{{ m.label }} {{ m.out ? 'sent' + (m.from ? ' by ' + m.from : '') : 'from ' + (m.from || sel.name) }}</b> · {{ dt(m.at) }}</small><p>{{ m.text }}</p></li></ul>
                <p v-else class="cx-muted">No messages with this contact yet.</p></div>
              <div class="fu-card ai"><h4><HhIcon name="sparkles" /> HawkAI Suggested Next Step</h4><p>{{ plan.t }}</p>
                <button class="cx-btn gold sm" :disabled="busy" @click="takeAction"><HhIcon name="play" /> {{ plan.l }}</button></div>
            </div>
            <div class="fu-right">
              <div class="fu-card"><h4><HhIcon name="user" /> Contact Info</h4>
                <ul class="cx-list"><li><HhIcon name="phone" /> {{ sel.phone || 'No phone on file' }}</li><li><HhIcon name="mail" /> {{ sel.email || 'No email on file' }}</li><li><HhIcon name="user" /> {{ sel.owner || 'Unassigned' }}</li></ul></div>
              <div class="fu-card"><h4><HhIcon name="clock" /> Past Activity <em>{{ actLoading ? 'Loading…' : timeline.length ? timeline.length + (timeline.length === 1 ? ' entry' : ' entries') : '' }}</em></h4>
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
const iso = t => new Date(t).toLocaleDateString('en-CA');
const tail = v => String(v || '').replace(/\D/g, '').slice(-10);
const CHANNEL = { email: 'Email', gmail: 'Email', text: 'Text', sms: 'Text', call: 'Call', dm: 'Message', whatsapp: 'WhatsApp', note: 'Note', other: 'Note', meeting: 'Meeting', mail: 'Mail' };
const TALK = ['Email', 'Text', 'Call', 'Message', 'WhatsApp'];
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
export default {
  name: 'FollowUpsClientView',
  emits: ['navigate'],
  data: () => ({ calls: [], tasks: [], threads: [], loaded: false, bucket: 'first', sel: null, q: '', fType: '', fPri: '', fOwner: '', fCat: '', fDue: '', page: 1, per: 25, notice: '', busy: false, ef: null, box: '', b: {}, members: [], me: '', acts: [], actLoading: false }),
  computed: {
    items() {
      const today = startOfDay(Date.now());
      const calls = this.calls.map(c => ({ id: 'c-' + c.id, rid: c.id, kind: 'call', kindLabel: 'Call queue', name: c.seller || 'Seller', address: c.address, phone: c.phone, email: c.email, notes: c.notes, owner: c.assignedRep, high: ['High', 'Overdue'].includes(c.priority) || c.motivation === 'Hot', overdue: c.dueUrgency === 'urgent', due: c.dueDate ? startOfDay(c.dueDate + 'T12:00:00') : today, created: c.created_at, category: c.cadenceStage }));
      const tasks = this.tasks.filter(t => !t.done && !t.automated).map(t => { const d = taskDueDay(t), who = t.contactName || ''; return { id: 't-' + t.id, rid: t.id, kind: 'task', kindLabel: 'Task', name: who || (t.leadId ? 'Seller name not on file' : t.title), sub: who || t.leadId ? t.title : t.description || '', address: t.contactAddress || t.deal || '', phone: t.contactPhone || '', email: t.contactEmail || '', leadId: t.leadId, notes: t.description, owner: t.assignee, high: /high|urgent/i.test(t.priority || ''), overdue: d != null && d < today, due: d, created: t.created_at, category: t.category, title: t.title, priority: t.priority }; });
      // People we wrote to who have not answered. Automatic senders (DocuSign, alerts) are not people, and a completed row stays away until there is something new.
      const replies = this.threads.filter(t => { const l = t.messages || [], m = l[l.length - 1]; return m && m.outgoing && !t.automated && !(Number(t.doneAt) >= new Date(m.at).getTime()); }).map(t => { const m = t.messages[t.messages.length - 1], due = t.followUpOn ? startOfDay(t.followUpOn + 'T12:00:00') : null, wait = Math.max(0, Math.floor((Date.now() - new Date(m.at)) / DAY));
        return { id: 'r-' + t.id, rid: t.id, kind: 'reply', kindLabel: 'Waiting for reply', name: t.contact || t.email || t.phone || 'Unknown contact', sub: (t.type === 'Email' ? 'Emailed' : t.type === 'Calls' ? 'Called' : 'Texted') + (wait ? ' ' + wait + ' day' + (wait === 1 ? '' : 's') + ' ago' : ' today'), address: t.address, phone: t.phone, email: t.email, notes: t.note, owner: t.assignedRep, high: false, overdue: due != null && due < today, due, wait, sentAt: m.at, thread: t }; }).sort((a, b) => (a.due || 0) - (b.due || 0));
      return [...calls, ...tasks, ...replies].map(it => ({ ...it, ...this.whenOf(it, today) }));
    },
    buckets() {
      const today = startOfDay(Date.now()), act = this.items.filter(i => i.kind !== 'reply');
      return [
        { key: 'first', label: 'Work These First', icon: 'flame', sub: 'High priority · overdue', empty: 'No overdue or high-priority follow-ups.', items: act.filter(i => i.high || i.overdue) },
        { key: 'today', label: 'Due Today', icon: 'calendar', sub: 'Due today, plus people to write to again', empty: 'Nothing due today.', items: this.items.filter(i => i.due != null && i.due < today + DAY && (i.kind === 'reply' || i.due >= today && !i.overdue)) },
        { key: 'upcoming', label: 'Upcoming', icon: 'refresh', sub: 'Next 7 days', empty: 'Nothing scheduled for the next 7 days.', items: this.items.filter(i => i.due != null && i.due >= today + DAY && i.due < today + 8 * DAY) },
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
    pages() { return Math.max(1, Math.ceil(this.filtered.length / this.per)); },
    names() { return [...new Set([...this.members.map(m => m.name), ...this.owners.flatMap(o => o.split(/,\s*/))])]; },
    // Counted from the real conversations: who we wrote to, and who wrote back after it.
    stats() {
      const people = this.threads.filter(t => !t.automated && (t.messages || []).some(m => m.outgoing)), sent = people.reduce((n, t) => n + t.messages.filter(m => m.outgoing).length, 0);
      const back = people.filter(t => { const i = t.messages.findIndex(m => m.outgoing); return t.messages.slice(i + 1).some(m => !m.outgoing); }).length, w = this.items.filter(i => i.kind === 'reply');
      return [{ l: 'messages sent', v: sent, t: 'Every message our team sent' }, { l: 'people contacted', v: people.length, t: 'People our team wrote to or called' }, { l: 'replied', v: back, t: 'People who answered after our first message' }, { l: 'reply rate', v: people.length ? Math.round((back / people.length) * 100) + '%' : '—', t: 'Replied ÷ people contacted' }, { l: 'average days waiting', v: w.length ? Math.round(w.reduce((n, i) => n + i.wait, 0) / w.length) : '—', t: 'For the people who have not answered' }];
    },
    templates() {
      const s = this.sel || {}, first = /^[A-Za-z][A-Za-z'-]+(\s|$)/.test(s.name || '') && !/seller|unknown|lead|caller/i.test(s.name) ? s.name.split(' ')[0] : 'there', place = s.address ? s.address.split(',')[0] : 'your property', me = this.me, end = this.b.channel === 'email' ? '\n\nThank you,\n' + me : ' ' + me;
      return [{ l: 'Checking in', s: 'Checking in about ' + place, t: `Hi ${first}, I wanted to check in about ${place}. Are you still thinking about selling?${end}` }, { l: 'Offer follow-up', s: 'Our offer for ' + place, t: `Hi ${first}, did you get a chance to look at our offer for ${place}? I am happy to go over the numbers with you.${end}` }, { l: 'Set a call', s: 'A quick call about ' + place, t: `Hi ${first}, do you have 10 minutes this week for a call about ${place}? Tell me a day and time that works.${end}` }, { l: 'Last message', s: 'Should I close your file?', t: `Hi ${first}, I have not heard back about ${place}, so I do not want to keep bothering you. If you would still like an offer, just reply and I will pick it up.${end}` }];
    },
    /** An email here answers the thread, so it keeps the original subject. */
    replying() { return this.b.channel === 'email' && Boolean(this.emailThread); },
    emailThread() { const e = String((this.sel && this.sel.email) || '').toLowerCase(); return (e && this.threads.find(t => t.type === 'Email' && String(t.email || '').toLowerCase() === e)) || null; },
    /** Every call, text and email once, newest first. Both history cards read this list. */
    history() {
      const list = this.acts.map(a => ({ at: a.at, label: CHANNEL[a.kind] || 'Activity', out: a.direction !== 'in', from: a.from && !/^[0-9a-f-]{30,}$/i.test(a.from) ? a.from : '', text: String(a.text || '') })), t = this.thread, kind = { Email: 'Email', Calls: 'Call' };
      ((t && t.messages) || []).forEach(m => { if (!list.some(x => x.out === Boolean(m.outgoing) && Math.abs(new Date(x.at) - new Date(m.at)) < 2000)) list.push({ at: m.at, label: kind[t.type] || 'Text', out: Boolean(m.outgoing), from: m.name || '', text: String(m.text || '') }); });
      return list.sort((a, b) => new Date(b.at) - new Date(a.at));
    },
    pageItems() { return this.filtered.slice((this.page - 1) * this.per, this.page * this.per); },
    thread() {
      const s = this.sel; if (!s) return null; if (s.thread) return s.thread;
      const p = tail(s.phone), e = (s.email || '').toLowerCase(), n = (s.name || '').toLowerCase();
      return this.threads.find(t => e && (t.email || '').toLowerCase() === e) || this.threads.find(t => p && tail(t.phone) === p) || this.threads.find(t => n && (t.contact || '').toLowerCase() === n) || null;
    },
    convo() { return this.history.filter(h => TALK.includes(h.label)); },
    timeline() {
      const out = [];
      this.history.forEach(h => out.push({ title: h.label + (h.out ? (h.label === 'Call' ? ' made' : h.label === 'Note' ? '' : /^(Not sent|Error)\b/.test(h.text) ? ' failed' : ' sent') : ' received'), text: h.text.slice(0, 160), at: h.at, icon: h.label === 'Email' ? 'mail' : h.label === 'Call' ? 'phone' : h.out ? 'send' : 'inbox', cls: h.out ? 'b' : 'g' }));
      if (this.sel && this.sel.created) out.push({ title: this.sel.kindLabel + ' created', at: this.sel.created, icon: 'plus', cls: 'n' });
      return out.sort((a, b) => new Date(b.at) - new Date(a.at));
    },
    /** What to do next, from what was tried and when. */
    plan() {
      const s = this.sel; if (!s) return { t: '', l: '' };
      const out = this.convo.filter(h => h.out), n = k => out.filter(h => h.label === k).length, last = out[0], lastIn = this.convo.find(h => !h.out), days = v => { const d = Math.floor((Date.now() - new Date(v)) / DAY); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; };
      const c = k => { const x = n(k); return x ? x + ' ' + k.toLowerCase() + (x === 1 ? '' : 's') : ''; }, tried = ['Email', 'Text', 'Call'].map(c).filter(Boolean).join(', ');
      if (lastIn && (!last || new Date(lastIn.at) > new Date(last.at))) { const ch = lastIn.label === 'Email' && s.email ? 'email' : s.phone ? 'text' : 'email'; return { act: ch, l: ch === 'email' ? 'Write the Reply' : 'Write a Text', t: `${s.name} wrote ${days(lastIn.at)} and we have not answered. Answer that message first.` }; }
      const said = tried ? `Tried so far: ${tried}. The last one was ${days(last.at)}${lastIn ? `, and they last answered ${days(lastIn.at)}` : ', with no answer yet'}. ` : 'Nothing has been sent or logged with this contact yet. ';
      if (last && Date.now() - new Date(last.at) < 2 * DAY) return { act: 'move', l: 'Set the Date', t: said + 'Give them two or three days before writing again.' };
      if (s.phone && !n('Call')) return { act: 'call', l: 'Call Now', t: said + `No call yet, so call ${s.phone} next.` };
      if (s.phone && !n('Text')) return { act: 'text', l: 'Write a Text', t: said + 'No text yet, so send a short one next.' };
      if (!s.phone && n('Email') >= 2) return { act: 'phone', l: 'Add Phone', t: said + 'Email alone is not working. Find a phone number (skip trace) and add it, then call.' };
      if (out.length >= 5 && !lastIn) return { act: s.email ? 'email' : 'text', l: 'Write Last Message', tpl: 3, t: said + 'Send one last message, then complete this follow-up if there is still no answer.' };
      const next = last && last.label === 'Email' && s.phone ? 'text' : s.email ? 'email' : s.phone ? 'text' : 'phone';
      return { act: next, l: next === 'email' ? 'Write an Email' : next === 'text' ? 'Write a Text' : 'Add Phone', t: said + (next === 'phone' ? 'Add a phone number or an email so somebody can reach them.' : `Send a short ${next} next.`) };
    }
  },
  watch: { bucket() { this.sel = this.filtered[0] || null; }, q() { this.page = 1; }, filtered(v) { if (this.page > Math.max(1, Math.ceil(v.length / this.per))) this.page = 1; }, sel(v, old) { if (!v || !old || v.id !== old.id) { this.box = this.box === 'add' ? 'add' : ''; this.ef = null; this.notice = ''; } if (!v || !old || v.id !== old.id) this.loadActs(); } },
  async mounted() {
    await this.load();
    const want = new URLSearchParams(window.location.search).get('id');
    const hit = want && this.items.find(i => i.rid === want || i.id === want);
    if (hit) { const b = this.buckets.find(x => x.items.some(i => i.id === hit.id)); if (b) this.bucket = b.key; this.$nextTick(() => { this.sel = hit; }); }
    this.$nextTick(() => { const el = this.$el && this.$el.querySelector && this.$el.querySelector('.fu-grid'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); });
  },
  methods: {
    /** The next step shown in the list, from this person's own conversation. */
    nextStep(it) {
      if (it.wait < 2) return 'wait until ' + this.on(it.due);
      // The same rules as the HawkAI suggestion, counted over every conversation with this person.
      const p = tail(it.phone), e = String(it.email || '').toLowerCase(), n = { Email: 0, Text: 0, Calls: 0 };
      this.threads.filter(t => t === it.thread || (p && tail(t.phone) === p) || (e && String(t.email || '').toLowerCase() === e)).forEach(t => { n[t.type in n ? t.type : 'Text'] += t.messages.filter(m => m.outgoing).length; });
      if (it.phone && !n.Calls) return 'call';
      if (it.phone && !n.Text) return 'send a text';
      if (!it.phone && n.Email >= 2) return 'find a phone number';
      if (it.thread.type === 'Email' && it.phone) return 'send a text';
      return it.email ? 'send email ' + (n.Email + 1) : it.phone ? 'send a text' : 'find a phone number';
    },
    dialPhone(phone) { if (phone) dial(phone); },
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [f, t, c, m] = await Promise.all([J('/api/v1/follow-ups'), J('/api/v1/tasks'), J('/api/v1/communications'), this.members.length ? null : J('/api/v1/team-members')]);
      if (m) { this.members = m.members || []; this.me = m.me || ''; }
      this.calls = (f && f.followUps) || []; this.tasks = (t && t.tasks) || []; this.threads = (c && c.threads) || [];
      this.loaded = true;
      if (!this.current.items.length) { const b = this.buckets.find(x => x.items.length); if (b) this.bucket = b.key; }
      this.sel = (this.sel && this.filtered.find(i => i.id === this.sel.id)) || this.filtered[0] || null;
    },
    whenOf(it, today) {
      if (it.kind === 'reply') return { chip: { label: 'No Reply', cls: 'purple' }, whenLabel: 'Sent ' + this.day(it.sentAt) };
      if (it.overdue) return { chip: { label: 'Overdue', cls: 'red' }, whenLabel: 'Was due ' + this.on(it.due) };
      if (it.due != null && it.due < today + DAY) return { chip: { label: 'Due Today', cls: 'yellow' }, whenLabel: 'Today' };
      return { chip: { label: it.kind === 'call' ? 'Call' : 'Follow Up', cls: 'blue' }, whenLabel: it.due ? this.on(it.due) : 'No date' };
    },
    go(p) { this.$emit('navigate', p); },
    async loadActs() {
      const s = this.sel; this.acts = []; if (!s) return;
      const qs = new URLSearchParams(); if (s.phone) qs.set('phone', s.phone); if (s.email) qs.set('email', s.email); if (s.leadId) qs.set('leadId', s.leadId); if (s.address && !s.phone && !s.email) qs.set('address', s.address);
      if (![...qs.keys()].length) return;
      this.actLoading = true;
      try { const r = await fetch('/api/v1/activity?limit=200&' + qs.toString()); const j = await r.json(); if (this.sel && this.sel.id === s.id) this.acts = j.items || []; } catch (e) { this.acts = []; } finally { this.actLoading = false; }
    },
    /** A due day is a calendar day, so it reads the same in every time zone. */
    on(v) { return v == null ? '' : new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); },
    dt(v) { return v ? when(v) : ''; },
    day(v) { if (v == null || v === '') return ''; const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : dayText(d); },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.details || j.error || 'HTTP ' + r.status); return j; },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { await fn(); await this.load(); await this.$nextTick(); this.notice = ok; this.loadActs(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    openBox(kind) {
      const s = this.sel || {}; this.ef = null; this.notice = '';
      this.b = kind === 'add' ? { title: '', email: '', phone: '', address: '', date: iso(Date.now() + DAY), owner: this.me || this.names[0] || '' } : kind === 'move' ? { date: iso(Math.max(s.due || 0, Date.now()) + 2 * DAY) } : { value: '' };
      this.box = kind;
    },
    saveNew() {
      const b = this.b;
      this.run(async () => { await this.call('/api/v1/tasks', 'POST', { title: b.title, category: 'Follow-Up', dueDate: b.date, priority: 'High', assignee: b.owner, contactEmail: b.email, contactPhone: b.phone, deal: b.address }); this.box = ''; }, 'Follow-up added for ' + this.on(b.date + 'T12:00:00') + ', assigned to ' + b.owner + '.');
    },
    write(channel) {
      this.ef = null; this.notice = ''; this.b = { channel, subject: '', text: '' }; this.box = 'write';
      this.$nextTick(() => { const el = this.$refs.write; if (el) { el.scrollIntoView({ block: 'nearest' }); el.querySelector('textarea').focus(); } });
    },
    useTemplate(t) { this.b.text = t.t; if (this.b.channel === 'email' && !this.replying) this.b.subject = t.s; },
    sendMessage() {
      const s = this.sel, b = this.b, th = this.emailThread;
      this.run(async () => {
        if (b.channel === 'email' && th) await this.call('/api/v1/communications/messages', 'POST', { threadId: th.id, text: b.text, subject: b.subject });
        else if (b.channel === 'email') await this.call('/api/v1/outreach-actions/emails/send', 'POST', { email: s.email, recipientName: s.name, subject: b.subject, body: b.text, propertyAddress: s.address });
        else await this.call('/api/v1/outreach-actions/texts/send', 'POST', { recipientPhone: s.phone, contactName: s.name, message: b.text });
        this.box = '';
        await this.setDay(s, iso(Date.now() + 3 * DAY));
      }, (b.channel === 'email' ? 'Email sent to ' + s.email : 'Text sent to ' + s.phone) + '. Next follow-up is ' + this.on(Date.now() + 3 * DAY) + ' if there is no answer.');
    },
    setDay(s, date) {
      if (s.kind === 'reply') return this.call('/api/v1/communications/state/' + encodeURIComponent(s.rid), 'PUT', { followUpOn: date, logText: 'Next follow-up set to ' + date });
      return this.call((s.kind === 'call' ? '/api/v1/follow-ups/' : '/api/v1/tasks/') + s.rid, 'PATCH', { dueDate: date });
    },
    saveMove() { const s = this.sel, d = this.b.date; this.run(async () => { await this.setDay(s, d); this.box = ''; }, 'Rescheduled to ' + this.on(d + 'T12:00:00') + '.'); },
    saveContact() {
      const s = this.sel, v = this.b.value.trim(), phone = this.box === 'phone' ? v : s.phone, email = this.box === 'email' ? v : s.email;
      this.run(async () => {
        await this.call('/api/v1/lookup/contact', 'POST', { name: s.name, address: s.address, email, phone });
        if (s.kind === 'task') await this.call('/api/v1/tasks/' + s.rid, 'PATCH', { contactPhone: phone, contactEmail: email });
        if (s.kind === 'call') await this.call('/api/v1/follow-ups/' + s.rid, 'PATCH', { phone, email });
        this.box = '';
      }, 'Saved to the contact.');
    },
    startEdit() { const s = this.sel; this.box = ''; this.ef = { title: s.title || '', owner: s.owner || '', date: s.due ? iso(s.due) : '', priority: s.high ? 'High' : 'Normal', notes: s.notes || '' }; },
    saveEdit() {
      const s = this.sel, f = this.ef;
      this.run(async () => {
        if (s.kind === 'task') await this.call('/api/v1/tasks/' + s.rid, 'PATCH', { title: f.title, description: f.notes, ...(f.owner ? { assignee: f.owner } : {}), ...(f.date !== (s.due ? iso(s.due) : '') ? { dueDate: f.date } : {}) });
        else if (s.kind === 'call') await this.call('/api/v1/follow-ups/' + s.rid, 'PATCH', { priority: f.priority, notes: f.notes, assignedRep: f.owner, dueDate: f.date });
        else await this.call('/api/v1/communications/state/' + encodeURIComponent(s.rid), 'PUT', { owner: f.owner, followUpOn: f.date, note: f.notes, logText: 'Follow-up edited' });
        this.ef = null;
      }, 'Follow-up updated.');
    },
    complete() {
      const s = this.sel; if (!window.confirm('Mark "' + s.name + '" as done?')) return;
      this.run(() => (s.kind === 'task' ? this.call('/api/v1/tasks/' + s.rid, 'PATCH', { done: true }) : s.kind === 'call' ? this.call('/api/v1/follow-ups/' + s.rid, 'PATCH', { status: 'COMPLETED' }) : this.call('/api/v1/communications/state/' + encodeURIComponent(s.rid), 'PUT', { done: Date.now(), logText: 'Follow-up completed' })), s.name + ' is marked as done.');
    },
    takeAction() { const p = this.plan; if (p.act === 'call') dial(this.sel.phone); else if (p.act === 'move' || p.act === 'phone') this.openBox(p.act); else { this.write(p.act); if (p.tpl != null) this.$nextTick(() => this.useTemplate(this.templates[p.tpl])); } }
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
.fu-filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 10px; padding: 10px 12px; }
.fu-search { grid-column: span 2; } .fu-search, .fu-sel { min-width: 0; display: flex; align-items: center; gap: 8px; padding: 0 12px; border-radius: 10px; border: 1px solid rgba(130, 170, 230, .3); background: rgba(6, 18, 40, .9); color: var(--cx-gold); }
.fu-search input, .fu-sel select { flex: 1; min-width: 0; height: 38px; border: 0; background: transparent; color: #eef3fb; font: 500 13px 'Inter', sans-serif; outline: none; }
.fu-sel select option { color: #111; }
.fu-grid { display: grid; grid-template-columns: minmax(320px, 1fr) minmax(0, 1.8fr); gap: 12px; align-items: start; }
.fu-buckets { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.fu-bucket { position: relative; text-align: left; padding: 10px 14px; border-radius: 14px; border: 1px solid var(--cx-line); background: linear-gradient(180deg, rgba(16, 36, 70, .95), rgba(8, 20, 42, .95)); color: #fff; cursor: pointer; transition: border-color .15s, transform .15s; }
.fu-bucket:hover { transform: translateY(-1px); border-color: rgba(233, 196, 106, .6); }
.fu-bucket span { display: flex; gap: 8px; align-items: center; font-weight: 700; font-size: 15px; } .fu-bucket span .hh-icon { color: var(--cx-gold); font-size: 18px; }
.fu-bucket strong { display: block; font-size: 26px; font-weight: 800; line-height: 1.15; margin-top: 4px; } .fu-bucket small { color: var(--cx-sub); font-size: 12px; }
.fu-bucket .fu-chev { position: absolute; right: 14px; top: 50%; transform: translateY(-50%); color: var(--cx-sub); }
.fu-bucket.on { border-color: #e9c46a; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; box-shadow: 0 10px 24px -14px rgba(233, 196, 106, .8); }
.fu-bucket.on span .hh-icon, .fu-bucket.on small, .fu-bucket.on .fu-chev { color: #3a2a08; }
.fu-list { padding: 0; overflow: hidden; }
.fu-list-head { display: flex; gap: 8px; align-items: center; padding: 14px 16px; font-size: 18px; font-weight: 700; color: #fff; background: linear-gradient(180deg, #17407a, #0e2c58); }
.fu-list-head .hh-icon { color: var(--cx-gold); }
.fu-list ul { list-style: none; margin: 0; padding: 0; max-height: max(560px, calc(100vh - 230px)); overflow-y: auto; }
.fu-list li { display: flex; gap: 10px; align-items: center; padding: 9px 12px; border-bottom: 1px solid #e3e9f3; cursor: pointer; }
.fu-list li:hover { background: #f3f6fb; } .fu-list li.on { background: #fff6dc; }
.fu-th { flex: none; width: 36px; height: 34px; border-radius: 8px; display: grid; place-items: center; background: linear-gradient(145deg, #dfe8f6, #c9d7ec); color: #2c4c7c; font-size: 18px; }
.fu-who { flex: 1; min-width: 0; } .fu-who b { display: block; color: #0c1a33; font-size: 14px; } .fu-who b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .fu-who small { display: block; color: #4a5a75; font-size: 12px; overflow-wrap: anywhere; } .fu-who small:empty { display: none; } .fu-who em { display: block; font-style: normal; font-size: 12px; font-weight: 600; color: #1d5ead; }
.fu-when { flex: none; max-width: 42%; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; } .fu-when small { font-size: 11.5px; color: #4a5a75; display: flex; gap: 4px; align-items: center; } .fu-when small.late { color: #b42320; }
.fu-list .cx-empty { margin: 14px; }
.fu-pager { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; color: #4a5a75; font-size: 13px; }
.fu-pager span { display: flex; gap: 8px; align-items: center; } .fu-pages { flex-wrap: wrap; gap: 4px !important; } .fu-pg { display: grid; place-items: center; padding: 0 6px; min-width: 30px; height: 28px; border: 1px solid #c8d4e6; border-radius: 8px; background: #fff; color: #13213a; font: 600 13px 'Inter', sans-serif; cursor: pointer; } .fu-pg.on, .fu-pager b { display: grid; place-items: center; width: 30px; height: 28px; border-radius: 8px; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; }
.fu-person { display: flex; gap: 14px; align-items: center; }
.fu-photo { flex: none; width: 72px; height: 72px; border-radius: 10px; display: grid; place-items: center; background: linear-gradient(145deg, #dfe8f6, #c4d3ea); color: #2c4c7c; }
.fu-person > div { min-width: 0; } .fu-person h2 { overflow-wrap: anywhere; margin: 0; font-family: 'Inter', Arial, sans-serif; font-weight: 800; letter-spacing: -.01em; font-size: 22px; line-height: 1.2; color: #0c1a33; } .fu-person p { margin: 2px 0 8px; color: #33445e; font-size: 14px; }
.fu-chips { display: flex; gap: 6px; flex-wrap: wrap; }
.fu-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 8px; margin: 12px 0; }
.fu-actions .cx-btn { padding: 11px 8px; font-size: 14px; } .fu-actions .dis { opacity: .45; pointer-events: none; }
.fu-notice { margin: 0 0 10px; padding: 8px 12px; border-radius: 10px; background: #fff6dc; border: 1px solid #ecd28f; color: #6b4f0e; font-size: 13px; }
.fu-cols { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 12px; }
.fu-left, .fu-right { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.fu-card { padding: 12px 14px; border-radius: 12px; border: 1px solid #d6e0ee; background: #fff; }
.fu-card h4 { display: flex; gap: 8px; align-items: center; margin: 0 0 6px; font-size: 15px; color: #0c1a33; } .fu-card h4 .hh-icon { color: #1d5ead; } .fu-card h4 em { margin-left: auto; font-style: normal; font-weight: 500; font-size: 12px; color: #4a5a75; }
.fu-card p { margin: 0; color: #33445e; font-size: 13px; line-height: 1.5; }
.fu-card.ai { background: linear-gradient(180deg, #fff9e6, #fff2c8); border-color: #ecd28f; } .fu-card.ai h4 .hh-icon { color: #b8861b; } .fu-card.ai .cx-btn { margin-top: 10px; float: right; }
.fu-card .cx-list li { color: #13213a; font-size: 13px; } .fu-card .cx-list .hh-icon { color: #1d5ead; }
.fu-tl { list-style: none; margin: 0; padding: 0 0 0 4px; display: flex; flex-direction: column; gap: 10px; }
.fu-tl li { position: relative; padding-left: 26px; } .fu-tl b { display: block; font-size: 13px; color: #0c1a33; } .fu-tl small { font-size: 11.5px; color: #4a5a75; }
.fu-tl i { position: absolute; left: 0; top: 1px; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; color: #fff; background: #7d8aa3; } .fu-tl i.g { background: #1d9a55; } .fu-tl i.b { background: #1d5ead; }
.fu-tl { max-height: 420px; overflow: auto; } .fu-tl-text { overflow-wrap: anywhere; } .fu-card .cx-list li { overflow-wrap: anywhere; min-width: 0; }
.fu-stats { display: flex; flex-wrap: wrap; gap: 6px 26px; padding: 10px 16px; color: #dbe5f5; font-size: 13.5px; } .fu-stats b { font-size: 19px; color: #f1c75b; margin-right: 3px; }
.fu-add { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; align-items: end; } .fu-add label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #c6d3e8; min-width: 0; } .fu-add .wide { grid-column: 1 / -1; }
.fu-miss { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 0 0 10px; font-size: 13px; color: #8a3b12; } .fu-tpl { flex: 1 1 100%; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; } .fu-tpl b { flex: 1 1 100%; font-size: 13.5px; color: #0c1a33; overflow-wrap: anywhere; } .fu-write textarea { min-height: 120px; resize: vertical; } .fu-write small { color: #4a5a75; font-size: 12px; }
@media (max-width: 1500px) { .fu-motto { display: none; } } @media (max-width: 1250px) { .fu-cols { grid-template-columns: minmax(0, 1fr); } } @media (max-width: 980px) { .fu-grid { grid-template-columns: minmax(0, 1fr); } .fu-buckets { grid-template-columns: repeat(2, minmax(0, 1fr)); } .fu-list ul { max-height: 420px; } }
@media (max-width: 700px) { .fu-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.fu-edit { margin-left: auto; align-self: flex-start; }
.fu-ef { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-end; margin: 8px 0; padding: 10px; border-radius: 10px; background: #f3f6fb; } .fu-ef label { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; font-weight: 700; color: #4a5a75; } .fu-ef-wide { flex: 1 1 100%; } .fu-ef-btns { display: flex; gap: 6px; }
</style>
