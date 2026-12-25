<template>
  <div class="cx-page cm">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="messages" /></span>
      <div><h1>Communications</h1><p>Every call, email, and text connected to the right contact, property, and deal.</p></div>
      <div class="cm-ch"><span v-for="c in channels" :key="c.name" :class="{ off: !c.on }" :title="c.on ? c.name + ' is connected' : c.name + ' is not connected yet'"><HhIcon :name="c.on ? 'checkCircle' : 'alert'" /> {{ c.name }}</span></div>
      <div class="cx-title-actions">
        <button class="cx-btn cm-calls-btn" :class="{ live: activeCall }" aria-label="Live Call" title="Live and recent calls" @click="callsOpen = true"><span v-if="activeCall" class="cm-live-dot"></span><HhIcon v-else name="phone" /> {{ activeCall ? 'Live call now' : 'Live Calls' }} ({{ recentCalls.length }})</button>
      </div>
    </div>

    <!-- Connections for this page, shown here so they work even while Settings is paused for testing. -->
    <div v-if="conn" class="cx-panel cm-conn">
      <div class="cx-head"><span class="cx-ico"><HhIcon name="link" /></span><div><h3>Communication Connections</h3><p>What calls, emails and texts go through. Test any of them here.</p></div>
        <div class="cx-head-right"><button class="cx-btn sm" :disabled="!!testing" @click="testAll"><HhIcon name="refresh" /> Test All</button><button class="cx-btn sm" @click="conn = false"><HhIcon name="x" /></button></div></div>
      <div class="cm-conn-list">
        <div v-for="i in commIntegrations" :key="i.name" class="cm-conn-row">
          <HhIcon :name="i.status === 'active' ? 'checkCircle' : 'alert'" :class="i.status === 'active' ? 'cx-up' : 'cx-gold'" />
          <div><b>{{ i.name }}</b><small>{{ i.statusText }} · {{ i.description }}</small>
            <small v-if="i.endpoint" class="cm-conn-url">{{ i.endpoint }} <button class="cx-btn xs" @click="copy(i.endpoint)">Copy</button></small>
            <small v-if="tests[i.name]" :class="tests[i.name].ok ? 'cx-up' : 'cx-down'">{{ tests[i.name].ok ? '✓ ' : '✗ ' }}{{ tests[i.name].message }}</small></div>
          <button class="cx-btn sm" :disabled="!!testing" @click="testOne(i)">{{ testing === i.name ? 'Testing…' : 'Test' }}</button>
        </div>
        <div v-if="!commIntegrations.length" class="cx-muted">Could not read the connections. Refresh the page and try again.</div>
      </div>
      <p class="cx-muted cm-conn-note">Keys and passwords are kept on the server, not in the browser. To change one, tell the HushHawk team.</p>
    </div>

    <div class="cm-kpis">
      <button v-for="k in kpis" :key="k.label" class="cm-kpi" :class="{ hi: k.hi, on: k.status ? f.status === k.status : k.only && only === k.only }" @click="pickKpi(k)"><span class="cm-kpi-ico"><HhIcon :name="k.icon" :size="24" /></span><div><span>{{ k.label }}</span><strong>{{ k.value }}</strong></div></button>
    </div>

    <Teleport to="body"><div v-if="taskForm" class="cm-pop-bg" @click.self="taskForm = null"><form class="cx-panel cm-pop cm-task" role="dialog" aria-label="Create follow-up task" @submit.prevent="saveTaskForm">
      <h3 class="cm-pop-title"><HhIcon name="checkCircle" /> {{ taskForm.followUp ? 'Create Follow-Up Task' : 'Create Task' }}</h3>
      <label>Task<input v-model="taskForm.title" class="cx-input" required maxlength="200" /></label>
      <label>Description<textarea v-model="taskForm.notes" class="cx-input" rows="3" placeholder="What needs to happen"></textarea></label>
      <div class="cm-task-row"><label>Due date<input v-model="taskForm.date" type="date" class="cx-input" required /></label><label>Time<input v-model="taskForm.time" type="time" class="cx-input" /></label></div>
      <div class="cm-task-row"><label>Priority<select v-model="taskForm.priority" class="cx-input"><option>High</option><option>Medium</option><option>Low</option></select></label>
        <label>Assignee<select v-model="taskForm.assignee" class="cx-input"><option value="">Me</option><option v-for="o in owners" :key="o">{{ o }}</option></select></label></div>
      <label>Contact<input v-model="taskForm.contact" class="cx-input" /></label>
      <label>Property<input v-model="taskForm.property" class="cx-input" placeholder="No property linked" /></label>
      <p class="cx-muted cm-task-tz">Times are Eastern (Jacksonville). The task shows on the Dashboard and in Tasks.</p>
      <div class="cm-task-btns"><button type="button" class="cx-btn" @click="taskForm = null">Cancel</button><button class="cx-btn gold" :disabled="busy || !taskForm.title.trim() || !taskForm.date">{{ busy ? 'Saving…' : 'Create Task' }}</button></div>
      <button type="button" class="cx-btn sm cm-pop-x" title="Close" @click="taskForm = null"><HhIcon name="x" /></button>
    </form></div></Teleport>

    <!-- Live calls: the call happening now (sent by the phone system the moment it rings) and the latest calls, refreshed every 10 seconds. -->
    <Teleport to="body"><div v-if="callsOpen" class="cm-pop-bg" @click.self="callsOpen = false"><div class="cx-panel cm-calls cm-pop" role="dialog" aria-label="Live calls">
      <div class="cm-calls-head"><h3><HhIcon name="phone" /> Live Calls</h3>
        <span class="cx-muted">{{ phoneStatus.lastEventAt ? 'Last call event ' + fmtWhen(phoneStatus.lastEventAt) : 'The phone system has not sent a call yet' }} · updates every 10 seconds</span>
        <button class="cx-btn sm" :class="{ gold: f.channel === 'Calls' }" @click="f.channel = f.channel === 'Calls' ? '' : 'Calls'; callsOpen = false"><HhIcon name="filter" /> {{ f.channel === 'Calls' ? 'Show all messages' : 'Show only calls' }} ({{ callThreads.length }})</button></div>
      <div v-if="activeCall" class="cm-live"><span class="cm-live-dot"></span><b>Live now</b> {{ activeCall.contactName || activeCall.fromNumber }} <small>{{ activeCall.fromNumber }}</small>
        <small v-if="activeCall.propertyAddress">· {{ activeCall.propertyAddress }}</small><small v-if="activeCall.status">· {{ String(activeCall.status).toLowerCase() }}</small><small v-if="activeCall.duration">· {{ activeCall.duration }}</small>
        <a v-if="activeCall.recordingUrl" :href="activeCall.recordingUrl" target="_blank" rel="noopener" class="cx-btn sm"><HhIcon name="play" /> Recording</a></div>
      <!-- Supervisor tools (Dec 24 notes, item 14): shown grayed until the phone system can connect a supervisor with permission and consent. -->
      <div class="cm-super" role="group" aria-label="Supervisor tools (coming soon)"><span>Supervisor</span>
        <button v-for="t in [['eye', 'Listen'], ['message', 'Coach'], ['users', 'Join'], ['swap', 'Transfer']]" :key="t[1]" class="cx-btn sm" disabled :title="t[1] + ': coming soon. Needs supervisor permission and the phone system\'s call-control access.'"><HhIcon :name="t[0]" /> {{ t[1] }}</button>
        <small>Coming soon · supervisor permission and caller consent required</small></div>
      <ul v-if="recentCalls.length" class="cm-call-list">
        <li v-for="c in recentCalls" :key="c.key" @click="openCall(c); callsOpen = false"><span class="cm-chan k-call" :class="{ in: !c.outgoing }"><HhIcon name="phone" /></span>
          <div><b>{{ c.contact }}</b><small>{{ c.outgoing ? 'Outgoing' : 'Incoming' }} · {{ whenOf(c.at, c.time) }}{{ c.duration ? ' · ' + c.duration : '' }}</small><small class="cm-call-note">{{ c.text.slice(0, 70) }}</small></div>
          <audio v-if="c.recordingUrl" :src="c.recordingUrl" controls preload="none" @click.stop></audio></li>
      </ul>
      <p v-else class="cx-muted cm-calls-empty">No calls yet. Calls appear here the moment the phone system reports them.</p>
      <button class="cx-btn sm cm-pop-x" title="Close" @click="callsOpen = false"><HhIcon name="x" /></button>
    </div></div></Teleport>

    <div class="cx-panel cm-bar">
      <label><HhIcon name="signal" /> Channel<select v-model="f.channel" class="cx-input"><option value="">All channels</option><option v-for="c in channelOpts" :key="c.v" :value="c.v">{{ c.l }} ({{ c.n }})</option></select></label>
      <label><HhIcon name="workflow" /> Department<select v-model="f.dept" class="cx-input"><option value="">All</option><option v-for="d in ['Acquisitions', 'Contracts', 'Closing', 'Unassigned']" :key="d">{{ d }}</option></select></label>
      <label><HhIcon name="flag" /> Priority<select v-model="f.pri" class="cx-input"><option value="">All</option><option value="high">High (waiting over 24h)</option><option value="normal">Normal</option></select></label>
      <label><HhIcon name="home" /> Property<select v-model="f.property" class="cx-input"><option value="">All</option><option value="linked">Linked to a property</option><option value="none">No property yet</option></select></label>
      <label><HhIcon name="user" /> Assignee<select v-model="f.owner" class="cx-input"><option value="">All</option><option v-for="o in owners" :key="o">{{ o }}</option></select></label>
      <label><HhIcon name="checkCircle" /> Response Status<select v-model="f.status" class="cx-input"><option value="">All</option><option v-for="o in statusOpts" :key="o">{{ o }}</option></select></label>
      <button class="cx-btn sm cm-reset" @click="resetFilters"><HhIcon name="refresh" /> Reset</button>
      <span class="cm-bar-sp"></span>
      <button class="cx-btn sm" title="Phone, email and text connections (moved here from the page header; they belong to Settings)" @click="openConnections"><HhIcon name="settings" /> Connections</button>
      <button class="cx-btn sm" :disabled="syncing" title="Read the newest messages from Podio now" @click="sync"><HhIcon name="refresh" /> {{ syncing ? 'Syncing…' : 'Podio' }}</button>
      <button class="cx-btn sm" :title="classic ? 'Back to the inbox view' : 'Open the message desk view'" @click="classic = !classic"><HhIcon :name="classic ? 'grid' : 'messages'" /> {{ classic ? 'Inbox' : 'Desk' }}</button>
    </div>

    <Teleport to="body"><div v-if="mboxForm" class="cm-pop-bg" @click.self="mboxForm = null"><form class="cx-panel cm-pop cm-task" role="dialog" aria-label="Name the mailboxes" @submit.prevent="saveMailboxNames">
      <h3 class="cm-pop-title"><HhIcon name="inbox" /> Mailbox names</h3>
      <p class="cx-muted cm-task-tz">Each name becomes a tab above the inbox. Examples: Acquisitions, Marketing &amp; Outreach, Title &amp; Closings, Client Relations.</p>
      <label v-for="m in mailboxTabs" :key="m.addr">{{ m.addr }}<input v-model="mboxForm[m.addr]" class="cx-input" maxlength="40" :placeholder="m.addr" /></label>
      <small v-if="mboxErr" class="cx-down">{{ mboxErr }}</small>
      <div class="cm-task-btns"><button type="button" class="cx-btn" @click="mboxForm = null">Cancel</button><button class="cx-btn gold">Save names</button></div>
      <button type="button" class="cx-btn sm cm-pop-x" title="Close" @click="mboxForm = null"><HhIcon name="x" /></button>
    </form></div></Teleport>
    <Teleport to="body"><div v-if="contactPop" class="cm-pop-bg" @click.self="contactPop = null"><div class="cx-panel cm-pop cm-cpop" role="dialog" :aria-label="contactPop.name">
      <div class="cm-who-main"><span class="cm-big-av">{{ contactPop.initials || initials(contactPop.name) }}</span><div><h3 class="cm-pop-title">{{ contactPop.name }}</h3><small>{{ contactPop.type || 'Contact' }}{{ contactPop.company ? ' · ' + contactPop.company : '' }}</small></div></div>
      <p v-if="contactPop.phone"><HhIcon name="phone" /> {{ contactPop.phone }}</p><p v-if="contactPop.email"><HhIcon name="mail" /> {{ contactPop.email }}</p>
      <p class="cx-muted">No messages with this contact yet.</p>
      <div class="cm-cpop-btns">
        <button class="cx-btn gold" :disabled="!contactPop.phone" @click="dialPhone(contactPop.phone)"><HhIcon name="phone" /> Call</button>
        <a class="cx-btn" :class="{ dis: !contactPop.email }" :href="contactPop.email ? 'mailto:' + contactPop.email : undefined"><HhIcon name="mail" /> Email</a>
        <button class="cx-btn" @click="go('/contacts')"><HhIcon name="users" /> Open in Contacts</button>
      </div>
      <button class="cx-btn sm cm-pop-x" title="Close" @click="contactPop = null"><HhIcon name="x" /></button>
    </div></div></Teleport>
    <div v-if="classic" class="cm-inbox"><CommunicationsView /></div>

    <div v-else class="cm-main">
      <!-- unified inbox -->
      <div class="cx-panel light cm-list">
        <div class="cm-list-head">
          <div v-if="side === 'inbox' && mailboxTabs.length" class="cm-mbox" role="tablist" aria-label="Mailboxes">
            <button role="tab" :class="{ on: !mbox }" @click="mbox = ''">All mailboxes</button>
            <button v-for="m in mailboxTabs" :key="m.addr" role="tab" :class="{ on: mbox === m.addr }" :title="m.addr" @click="mbox = m.addr">{{ m.name }} <em v-if="m.unread">{{ m.unread }}</em></button>
            <button v-if="isAdmin" class="cm-mbox-edit" title="Name the mailboxes" @click="openMailboxNames"><HhIcon name="pen" /></button>
          </div>
          <div class="cm-vtabs">
            <button :class="{ on: side === 'inbox' }" @click="side = 'inbox'"><HhIcon name="inbox" /> Unified Inbox ({{ filtered.length }})</button>
            <button :class="{ on: side === 'contacts' }" @click="openContacts"><HhIcon name="users" /> Contacts{{ contactsLoaded ? ' (' + contactRows.length + ')' : '' }}</button>
          </div>
          <div class="cm-search"><HhIcon name="search" /><input v-model="q" :placeholder="side === 'inbox' ? 'Search conversations, contacts, or properties…' : 'Search contacts by name, phone or email…'" /></div>
        </div>
        <ul v-if="side === 'inbox'" class="cm-vlist">
          <li v-for="t in pageRows" :key="t.id" :class="{ on: sel && personKeys.get(sel.id) === personKeys.get(t.id), unread: groupOf(t).some(x => x.unread) || (groups.get(personKeys.get(t.id)) || []).some(x => x.unread) }" tabindex="0" @click="pick(t)" @keydown.enter="pick(t)">
            <span class="cm-chans"><span v-for="g in groupOf(t)" :key="g.id" class="cm-chan" :class="chanClass(g)" :title="g.type"><HhIcon :name="chanIcon(g)" /></span></span>
            <div class="cm-vl-main">
              <div class="cm-vl-top"><b>{{ personName(t) }}</b><em>{{ whenOf(lastAt(t), t.time) }}</em></div>
              <span class="cm-vl-subj">{{ subject(t) }}</span>
              <small>{{ preview(t) }}</small>
              <div class="cm-vl-meta"><span class="cx-chip" :class="statusOf(t).cls">{{ statusOf(t).label }}</span><span v-if="t.junk && t.screen" class="cm-screen" :class="t.screen.color" :title="t.screen.reason">{{ t.screen.label }}</span><b v-if="sla(t)" class="cm-sla" :class="sla(t).cls" :title="sla(t).title">{{ sla(t).text }}</b><span v-if="t.address" class="cm-vl-addr"><HhIcon name="home" /> {{ t.address }}</span><span v-if="lead(t) && lead(t).assignee" class="cm-av" :title="lead(t).assignee">{{ initials(lead(t).assignee) }}</span></div>
            </div>
          </li>
          <li v-if="!pageRows.length" class="cm-vl-empty">{{ loaded ? 'No conversations match these filters.' : 'Loading conversations…' }}</li>
        </ul>
        <ul v-else class="cm-vlist">
          <li v-for="c in contactRows.slice(0, 60)" :key="c.id" tabindex="0" @click="openContact(c)" @keydown.enter="openContact(c)">
            <span class="cm-big-av sm">{{ c.initials || initials(c.name) }}</span>
            <div class="cm-vl-main">
              <div class="cm-vl-top"><b>{{ c.name || 'Unknown' }}</b><em>{{ c.type || '' }}</em></div>
              <small v-if="c.phone"><HhIcon name="phone" /> {{ c.phone }}</small><small v-if="c.email"><HhIcon name="mail" /> {{ c.email }}</small>
              <div v-if="threadFor(c)" class="cm-vl-meta"><span class="cx-chip blue">Has messages</span></div>
            </div>
          </li>
          <li v-if="!contactRows.length" class="cm-vl-empty">{{ contactsLoaded ? 'No contacts match.' : 'Loading contacts…' }}</li>
        </ul>
        <div v-if="side === 'inbox'" class="cm-pager">
          <span>Showing {{ filtered.length ? (page - 1) * per + 1 : 0 }}–{{ Math.min(page * per, filtered.length) }} of {{ filtered.length }}</span>
          <label title="Rows per page">Rows <select v-model.number="rowsPick" class="cx-input" title="Auto fills the space beside the conversation on big screens"><option :value="0">Auto</option><option :value="8">8</option><option :value="12">12</option><option :value="20">20</option></select></label>
          <div class="cm-pages"><button class="cx-btn sm" :disabled="page <= 1" @click="page--"><HhIcon name="arrowLeft" /></button><b>{{ page }} / {{ pages }}</b><button class="cx-btn sm" :disabled="page >= pages" @click="page++"><HhIcon name="arrowRight" /></button></div>
        </div>
      </div>

      <!-- conversation detail -->
      <div class="cm-detail">
        <div class="cx-panel cm-actions">
          <button class="cx-btn sm" :disabled="!sel || busy" title="Assign this conversation to a team member (creates a task for them)" @click="assign"><HhIcon name="userPlus" /> Assign</button>
          <button class="cx-btn sm" :disabled="!sel || busy" title="Hand off to another department (creates a task)" @click="handoff"><HhIcon name="swap" /> Handoff</button>
          <button class="cx-btn sm" :disabled="!sel" title="Hide from the inbox until a date" @click="snooze"><HhIcon name="clock" /> Snooze</button>
          <button class="cx-btn sm green" :disabled="!sel" @click="markComplete"><HhIcon name="check" /> Mark Complete</button>
          <button class="cx-btn sm" :disabled="!sel" title="Opened and nothing to answer: stops the 60-second safeguard and the 18-hour reminders" @click="markReviewed"><HhIcon name="checkCircle" /> Reviewed</button>
          <button class="cx-btn sm" :disabled="!sel" title="Show it as unread again" @click="markUnread"><HhIcon name="mail" /> Unread</button>
          <button class="cx-btn sm" :disabled="!sel" :title="sel && sel.junk ? 'Move to the inbox' : 'Move to Spam/Junk review'" @click="setSpam(sel && sel.junk ? 'relevant' : 'spam')"><HhIcon name="alert" /> {{ sel && sel.junk ? 'Not spam' : 'Spam' }}</button>
          <button class="cx-btn sm" :disabled="!sel || busy" @click="openTaskForm(false)"><HhIcon name="plus" /> Create Task</button>
          <button class="cx-btn sm" :class="{ 'cx-paused': paused('/calendar') }" title="Opens a new calendar event for this contact" @click="go(sel ? '/calendar?new=task&title=' + encodeURIComponent('Call ' + (sel.contact || '')) + '&address=' + encodeURIComponent(sel.address || '') : '/calendar')"><HhIcon name="calendar" /> Schedule Call</button>
          <button class="cx-btn sm" :class="{ 'cx-paused': paused('/properties') }" :disabled="!sel" @click="go(sel && sel.address ? '/properties?q=' + encodeURIComponent(sel.address) : '/acquisitions')"><HhIcon name="link" /> Link to Deal</button>
        </div>

        <p v-if="!sel && feedback" class="cm-feedback" :class="{ err: sendErr, ok: sendOk }" role="alert">{{ feedback }}</p>
        <div v-if="!sel" class="cx-panel cx-empty">Select a conversation to see the full history.</div>
        <template v-else>
          <!-- One person: their emails and texts side by side, under the property they are about. -->
          <p v-if="feedback" class="cm-feedback" :class="{ err: sendErr, ok: sendOk }" role="status">{{ feedback }} <button type="button" title="Dismiss" @click="feedback = ''"><HhIcon name="x" /></button></p>
          <div v-if="sel.junk" class="cx-panel cm-junk" :class="sel.screen && sel.screen.color">
            <b><HhIcon name="alert" /> Spam/Junk review · HawkAI: {{ sel.screen ? sel.screen.label : 'Review' }}</b>
            <span>{{ sel.screen ? sel.screen.reason : 'Links and attachments are not opened automatically.' }}</span>
            <button class="cx-btn sm green" @click="setSpam('relevant')"><HhIcon name="inbox" /> Move to Inbox</button>
            <button class="cx-btn sm" @click="setSpam('spam')"><HhIcon name="x" /> Confirm spam</button>
          </div>
          <PersonConversation ref="pc" :person="sel" :threads="related" :contact="selContact" :junk="!!sel.junk" @sent="load" />

          <div class="cx-panel light cm-ai">
            <div class="cm-ai-head"><b><HhIcon name="sparkles" /> HawkAI Suggested Reply</b>
              <button class="cx-btn sm" :disabled="aiBusy || !allMsgs.length" @click="suggest"><HhIcon name="sparkles" /> {{ aiBusy ? 'Thinking…' : ai ? 'New suggestion' : 'Suggest reply' }}</button>
              <button v-if="ai && ai.reply" class="cx-btn gold sm" @click="$refs.pc && $refs.pc.setDraft(ai.reply)"><HhIcon name="send" /> Use Reply</button></div>
            <p v-if="ai && ai.reply" class="cm-ai-text">{{ ai.reply }}</p>
            <p v-else class="cx-muted cm-ai-text">{{ aiErr || 'HawkAI drafts a reply from this conversation into the Email or Text box. Nothing is sent until you press Send.' }}</p>
          </div>


          <div class="cm-foot">
            <button class="cx-btn gold cm-fu" :disabled="busy" @click="openTaskForm(true)"><HhIcon name="plus" /> Create Follow-Up Task</button>
          </div>
          <div class="cx-panel cm-audit"><b><HhIcon name="shield" /> Audit History</b>
            <span v-for="(a, i) in convoAudit.slice(0, 3)" :key="i">{{ a.text }} · <em>{{ a.when }}</em></span>
            <span v-if="!convoAudit.length" class="cx-muted">No changes recorded for this conversation yet.</span>
            <template v-if="allAudit"><span v-for="(a, i) in convoAudit.slice(3)" :key="'m' + i">{{ a.text }} · <em>{{ a.when }}</em></span></template>
            <button v-if="convoAudit.length > 3" class="cx-btn sm" @click="allAudit = !allAudit">{{ allAudit ? 'Show Less' : 'View All (' + convoAudit.length + ')' }} <HhIcon :name="allAudit ? 'chevronUp' : 'arrowRight'" /></button></div>
        </template>
      </div>
    </div>
  </div>
</template>

<script>
import { when } from '@/_front/helpers/when.js';
import { onLive } from '../live.js';
import { dial } from '../dial.js';
import { taskDueDay } from './taskDue.js';
import { isPathOpen } from '@/_front/components/hushhawkNav.js';
import CommunicationsView from './CommunicationsView.vue';
import PersonConversation from './PersonConversation.vue';
const digits = v => String(v || '').replace(/\D/g, '').slice(-10);
export default {
  name: 'CommunicationsClientView',
  components: { CommunicationsView, PersonConversation },
  emits: ['navigate'],
  data: () => ({
    taskForm: null,
    shared: false, conn: false, callsOpen: false, replyOpen: false, filtersOpen: false, side: 'inbox', contacts: [], contactsLoaded: false, contactPop: null, testing: '', tests: {}, allAudit: false,
    threads: [], tasks: [], activeCall: null, phoneStatus: {}, leads: [], settings: null, loaded: false, classic: false, syncing: false, busy: false,
    only: '', q: '', f: { channel: '', property: '', owner: '', status: '', dept: '', pri: '' }, local: {}, me: '', ai: null, aiBusy: false, aiErr: '', audits: [], page: 1, per: 8, rowsPick: 0,
    mbox: '', mailboxNames: {}, mboxForm: null, mboxErr: '', isAdmin: false, now: Date.now(),
    statusOpts: ['Unread', 'Read', 'Awaiting Response', 'Responded', 'Snoozed', 'Completed', 'Spam/Junk'],
    sel: null, tl: 'all', msgKey: '', draft: '', sending: false, feedback: '', sendErr: false, sendOk: false,
    quickReplies: [{ label: 'Ask for a call', text: 'Hi {name} — thanks for reaching out. When is a good time for a quick call today?' }, { label: 'Check in', text: 'Hi {name} — following up on our last conversation. Are you still considering selling?' }, { label: 'Offer by email', text: 'Hi {name} — I can send over a written offer. What is the best email for it?' }]
  }),
  computed: {
    integrations() { return (this.settings && this.settings.integrations) || []; },
    // The connections Communications depends on: Podio, email, texts and calls, and the smrtPhone webhook.
    commIntegrations() { return this.integrations.filter(i => /Podio|SMS|Email|smrtPhone/i.test(i.name)); },
    activeIntegrations() { return this.integrations.filter(i => i.status === 'active').length; },
    channels() { const on = n => this.integrations.some(i => i.name.includes(n) && i.status === 'active'); return [{ name: 'Phone', on: on('smrtPhone') }, { name: 'Email', on: on('Email') }, { name: 'Text', on: on('SMS') }]; },
    // Phone, Email and Text are always offered. Texts that come in through Podio count as Text.
    channelOpts() {
      const base = [{ v: 'Calls', l: 'Phone calls' }, { v: 'Email', l: 'Email' }, { v: 'Text', l: 'Text (SMS)' }];
      const extra = [...new Set(this.threads.map(t => t.type).filter(Boolean))].filter(x => !base.some(b => this.chanMatch({ type: x }, b.v))).map(x => ({ v: x, l: x }));
      return [...base, ...extra].map(c => ({ ...c, n: this.threads.filter(t => this.chanMatch(t, c.v)).length }));
    },
    channelNames() { return [...new Set(['Calls', 'Phone', 'Email', 'Text', 'SMS', 'Social', ...this.threads.map(t => t.type).filter(Boolean)])]; },
    leadIndex() { const m = new Map(); this.leads.forEach(l => { if (l.email) m.set(String(l.email).toLowerCase(), l); if (digits(l.phone)) m.set(digits(l.phone), l); }); return m; },
    owners() { return [...new Set(this.threads.map(t => this.ownerOf(t)).filter(Boolean))]; },
    convoAudit() {
      const s = this.sel; if (!s) return [];
      const fmt = d => when(d);
      const L = ((this.local[s.id] || {}).log || []).map(e => (e.at ? { text: e.text + (e.by ? ' · ' + e.by : ''), when: fmt(e.at) } : e));
      const name = String(s.contact || '').toLowerCase();
      const srv = this.audits.filter(a => name && JSON.stringify(a.diff || a.details || '').toLowerCase().includes(name)).map(a => ({ text: String(a.action || '').replace(/_/g, ' ').toLowerCase(), when: when(a.createdAt || a.created_at) }));
      return [...L.slice().reverse(), ...srv];
    },
    dueToday() { const t = new Date(); t.setHours(0, 0, 0, 0); return this.tasks.filter(x => !x.done && taskDueDay(x) === t.getTime()).length; },
    kpis() {
      const T = this.threads;
      return [{ label: 'Unread', icon: 'mail', value: T.filter(t => this.matchStatus(t, 'Unread')).length, status: 'Unread' },
        { label: 'Missed Calls', icon: 'phone', value: T.filter(t => t.type === 'Calls' && /missed|no answer|voicemail/i.test(t.lastMessage || '')).length, only: 'missed' },
        { label: 'Awaiting Our Reply', icon: 'message', value: T.filter(t => this.matchStatus(t, 'Awaiting Response')).length, status: 'Awaiting Response' },
        { label: this.me ? 'Assigned to Me' : 'Assigned', icon: 'users', value: T.filter(t => this.ownerOf(t) && (!this.me || this.ownerOf(t).toLowerCase() === this.me.toLowerCase())).length, only: 'mine' },
        { label: 'Follow-ups Due Today', icon: 'calendar', value: this.dueToday, go: '/follow-ups', hi: true }];
    },
    filtered() {
      const q = this.q.trim().toLowerCase(), f = this.f;
      return this.threads.filter(t => (!q || [t.contact, t.email, t.phone, t.address, t.lastMessage].join(' ').toLowerCase().includes(q))
        && (!f.channel || this.chanMatch(t, f.channel)) && (!f.property || (f.property === 'linked' ? !!t.address : !t.address))
        && (!f.owner || this.ownerOf(t) === f.owner) && this.matchStatus(t, f.status) && (!this.mbox || (this.mbox === '_none' ? !t.mailbox && t.type === 'Email' : t.mailbox === this.mbox))
        && (this.only !== 'missed' || (t.type === 'Calls' && /missed|no answer|voicemail/i.test(t.lastMessage || ''))) && (this.only !== 'mine' || (this.ownerOf(t) && (!this.me || this.ownerOf(t).toLowerCase() === this.me.toLowerCase())))
        && (!f.dept || this.deptOf(t) === f.dept) && (!f.pri || (f.pri === 'high') === this.isHigh(t)))
        .filter((t, i, all) => all.findIndex(x => this.personKeys.get(x.id) === this.personKeys.get(t.id)) === i);
    },
    callThreads() { return this.threads.filter(t => t.type === 'Calls' || (t.messages || []).some(m => m.isCall)); },
    // Every call message across all conversations, newest first.
    recentCalls() {
      const out = [];
      this.threads.forEach(t => (t.messages || []).forEach((m, i) => { if (t.type === 'Calls' || m.isCall) out.push({ key: t.id + ':' + i, thread: t, contact: t.contact || t.phone || 'Unknown', text: this.plain(m.text || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"), at: m.timestamp || m.at || t.time, time: m.time || t.time, outgoing: m.outgoing || m.sender === 'rep', duration: m.duration || '', recordingUrl: m.recordingUrl || '' }); }));
      return out.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0)).slice(0, 8);
    },
    moreCount() { return ['dept', 'pri', 'property'].filter(k => this.f[k]).length; },
    contactRows() {
      const q = this.q.trim().toLowerCase();
      return this.contacts.filter(c => !c.automated && (!q || [c.name, c.phone, c.email, c.company].join(' ').toLowerCase().includes(q)));
    },
    pages() { return Math.max(1, Math.ceil(this.filtered.length / this.per)); },
    pageRows() { return this.filtered.slice((this.page - 1) * this.per, this.page * this.per); },
    // A person is one Contacts record, or one email or phone when they have no record yet.
    mailboxTabs() {
      const m = new Map();
      this.threads.forEach(t => { if (!t.mailbox) return; const x = m.get(t.mailbox) || { addr: t.mailbox, name: this.mailboxNames[t.mailbox] || t.mailbox, unread: 0 }; if (t.unread && !t.junk) x.unread++; m.set(t.mailbox, x); });
      return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
    },
    contactIndex() { const m = new Map(); this.contacts.forEach(c => { [c.email, c.email2].filter(Boolean).forEach(e => m.set(String(e).toLowerCase(), c)); [c.phone, c.phone2].map(digits).filter(Boolean).forEach(p => m.set(p, c)); }); return m; },
    personKeys() {
      const keys = new Map(), link = new Map();
      // Threads that share an email or phone, or match the same contact, are the same person.
      this.threads.forEach(t => {
        const c = this.contactIndex.get(String(t.email || '').toLowerCase()) || this.contactIndex.get(digits(t.phone));
        const ids = [c && 'c:' + c.id, t.email && 'e:' + String(t.email).toLowerCase(), digits(t.phone) && 'p:' + digits(t.phone)].filter(Boolean);
        const k = ids.map(i => link.get(i)).find(Boolean) || ids[0] || 't:' + t.id;
        ids.forEach(i => { if (!link.has(i)) link.set(i, k); });
        keys.set(t.id, k);
      });
      return keys;
    },
    groups() { const g = new Map(); this.threads.forEach(t => { const k = this.personKeys.get(t.id); if (!g.has(k)) g.set(k, []); g.get(k).push(t); }); return g; },
    related() { const s = this.sel; if (!s) return []; return this.groups.get(this.personKeys.get(s.id)) || [s]; },
    selContact() { const s = this.sel; if (!s) return null; for (const t of this.related) { const c = this.contactIndex.get(String(t.email || '').toLowerCase()) || this.contactIndex.get(digits(t.phone)); if (c) return c; } return null; },
    allMsgs() {
      const out = [];
      this.related.forEach(t => (t.messages || []).forEach((m, i) => out.push({ ...m, text: this.plain(m.text), key: t.id + ':' + i, kind: this.kind(t), icon: this.chanIcon(t), cls: this.chanClass(t), outgoing: m.outgoing || m.sender === 'rep' })));
      return out.reverse();
    },
    firstName() { const n = (this.sel && this.sel.contact) || ''; return n.includes('@') ? 'there' : n.split(' ')[0]; },
  },
  watch: {
    rowsPick() { this.fitRows(); },
    sel() { this.queueFit(); },
    loaded() { this.queueFit(); }, q() { this.page = 1; }, f: { deep: true, handler() { this.page = 1; } } },
  async mounted() {
    try { this.local = JSON.parse(localStorage.getItem('hh-comm-state') || '{}') || {}; } catch (e) { this.local = {}; }
    try { this.isAdmin = Boolean((JSON.parse(localStorage.getItem('hushhawk_user') || 'null') || {}).isAdmin); } catch (e) { /* not signed in */ }
    try { const s = JSON.parse(sessionStorage.getItem('hushhawk_session') || localStorage.getItem('hushhawk_session') || 'null'); const u = s && (s.user || s); this.me = (u && u.name) || ''; } catch (e) { /* ignore */ }
    fetch('/api/v1/audit/logs?limit=200').then(r => (r.ok ? r.json() : null)).then(j => { this.audits = (j && (j.logs || j.items || j.rows)) || []; }).catch(() => {});
    await Promise.all([this.load(), this.loadShared(), this.loadCalls()]);
    this.stopLive = onLive(() => Promise.all([this.load(), this.loadShared(), this.loadCalls()]));
    // Rows on Auto: on big screens the list sits beside the conversation, so it shows as many rows as fit
    // next to it instead of leaving empty space underneath.
    window.addEventListener('resize', this.queueFit);
    if (window.ResizeObserver) { this.fitObs = new ResizeObserver(() => this.queueFit()); this.$nextTick(() => { const d = this.$el.querySelector && this.$el.querySelector('.cm-detail'); if (d) this.fitObs.observe(d); }); }
    this.$nextTick(() => this.queueFit());
  },
  beforeUnmount() { clearTimeout(this.recheckT); if (this.stopLive) this.stopLive(); if (this.fitObs) this.fitObs.disconnect(); window.removeEventListener('resize', this.queueFit); },
  methods: {
    dialPhone(phone) { if (phone) dial(phone); },
    go(p) { this.$emit('navigate', p); },
    async openContacts() {
      this.side = 'contacts';
      if (this.contactsLoaded) return;
      const j = await fetch('/api/v1/contacts').then(r => (r.ok ? r.json() : null)).catch(() => null);
      this.contacts = (j && j.contacts) || []; this.contactsLoaded = true;
    },
    threadFor(c) {
      const e = String(c.email || '').toLowerCase(), p = digits(c.phone);
      return this.threads.find(t => (e && String(t.email || '').toLowerCase() === e) || (p && digits(t.phone) === p)) || null;
    },
    // A contact with messages opens that conversation; one without opens a small card with call and email.
    openContact(c) { const t = this.threadFor(c); if (t) this.pick(t); else this.contactPop = c; },
    queueFit() { clearTimeout(this.fitT); this.fitT = setTimeout(() => this.fitRows(), 150); },
    setPer(n) { if (n === this.per) return; const first = (this.page - 1) * this.per; this.per = n; this.page = Math.min(Math.floor(first / n) + 1, this.pages); },
    fitRows() {
      if (this.rowsPick) return this.setPer(this.rowsPick);
      const list = this.$el.querySelector && this.$el.querySelector('.cm-list'), det = this.$el.querySelector && this.$el.querySelector('.cm-detail');
      // Stacked layout (1600px wide or less): the list is above the conversation, so the usual 8 rows.
      if (!list || !det || window.innerWidth <= 1300 || this.side !== 'inbox' || getComputedStyle(this.$el.querySelector('.cm-main')).gridTemplateColumns.split(' ').length < 2) return this.setPer(8);
      const row = list.querySelector('.cm-vlist li'); if (!row) return;
      if (this.pageRows.length < this.per && this.page >= this.pages) return; // the last page is short; leave it
      const rh = row.offsetHeight || 48, gap = det.offsetHeight - list.offsetHeight;
      this.setPer(Math.max(5, Math.min(40, this.per + Math.floor(gap / rh))));
    },
    paused(p) { return !isPathOpen(p); },
    toggleConn() { this.conn = !this.conn; if (this.conn) this.load(); },
    testKey(i) { return /Podio/i.test(i.name) ? 'podio' : /smrtPhone|Webhook/i.test(i.name) ? 'webhooks' : 'carriers'; },
    async testOne(i) {
      this.testing = i.name;
      try {
        const r = await fetch('/api/v1/integrations/test/' + this.testKey(i), { method: 'POST' }), j = await r.json().catch(() => ({}));
        this.tests = { ...this.tests, [i.name]: { ok: Boolean(r.ok && j.ok), message: j.message || j.error || ('HTTP ' + r.status) } };
      } catch (e) { this.tests = { ...this.tests, [i.name]: { ok: false, message: e.message } }; }
      this.testing = '';
    },
    async testAll() { for (const i of this.commIntegrations) await this.testOne(i); },
    copy(t) { try { navigator.clipboard.writeText(t); this.feedback = 'Copied.'; } catch (e) { window.prompt('Copy this:', t); } },
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      // Contacts join a person's email and phone; they load on their own so the inbox never waits for them.
      if (!this.contactsLoaded && !this.contactsLoading) { this.contactsLoading = true; J('/api/v1/contacts').then(k => { if (k) { this.contacts = k.contacts || []; this.contactsLoaded = true; } this.contactsLoading = false; }); }
      const [c, t, s, l] = await Promise.all([J('/api/v1/communications'), J('/api/v1/tasks'), J('/api/v1/settings'), J('/api/v1/seller-leads')]);
      if (!c && this.loaded) return; // a missed refresh keeps what is on screen
      this.threads = (c && c.threads) || []; this.mailboxNames = (c && c.mailboxes) || {}; this.now = Date.now(); this.tasks = (t && t.tasks) || []; this.settings = s; this.leads = (l && l.leads) || []; this.loaded = true;
      if (this.sel) this.sel = this.threads.find(x => x.id === this.sel.id) || null;
      // Links from other pages open one conversation (?thread=) or one channel (?channel=).
      if (!this.linked) {
        this.linked = true;
        const link = new URLSearchParams(window.location.search), ch = link.get('channel'), hit = this.threads.find(x => String(x.id) === link.get('thread'));
        if (ch && this.channelNames.includes(ch)) this.f.channel = ch;
        if (this.statusOpts.includes(link.get('status'))) this.f.status = link.get('status');
        if (link.get('mailbox')) this.mbox = String(link.get('mailbox')).toLowerCase();
        if (link.get('only') === 'missed') this.only = 'missed';
        // A dashboard Reply opens the exact person, channel and thread; the recipient is checked again before sending.
        const focus = link.get('focus');
        if (link.get('thread') && !hit) { this.noAutoPick = true; this.q = link.get('who') || ''; this.feedback = 'That conversation was not found. Showing matches for ' + (link.get('who') || 'this contact') + ' instead. Check the recipient before replying.'; this.sendErr = true; }
        if (hit && focus) this.$nextTick(() => setTimeout(() => { if (this.$refs.pc) { this.$refs.pc.openTab(focus === 'email' ? 'email' : 'text'); this.$refs.pc.$el.querySelector('.pc-panel.pc-' + (focus === 'email' ? 'email' : 'text') + ' textarea')?.focus(); } }, 300));
        if (hit) { this.pick(hit); this.$nextTick(() => { this.page = Math.max(1, Math.floor(this.filtered.indexOf(hit) / this.per) + 1); if (window.innerWidth <= 1600) this.$el.querySelector('.cm-detail')?.scrollIntoView({ block: 'start' }); }); }
      }
      // Never open someone else's conversation in place of the one a link asked for (item 5).
      if (!this.sel && this.threads.length && !this.noAutoPick) this.pick(this.filtered[0] || this.threads[0], true);
    },
    async loadCalls() {
      const J = u => fetch(u, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [a, st] = await Promise.all([J('/api/v1/integrations/smrtphone/active-call'), J('/api/v1/integrations/smrtphone/status')]);
      this.activeCall = (a && a.activeCall) || null; if (st) this.phoneStatus = st;
    },
    openCall(c) { this.pick(c.thread); this.$nextTick(() => { if (this.$refs.pc) this.$refs.pc.openTab('calls'); }); },
    resetFilters() { this.f = { channel: '', property: '', owner: '', status: '', dept: '', pri: '' }; this.q = ''; this.only = ''; this.mbox = ''; },
    // The number tiles filter the inbox; pressing the same one again clears it.
    pickKpi(k) { if (k.go) { this.go(k.go); return; } const same = k.only && this.only === k.only; this.only = same ? '' : k.only || ''; this.f.status = k.status && this.f.status !== k.status ? k.status : ''; this.page = 1; },
    pick(t, auto) { this.ai = null; this.aiErr = ''; this.sel = t; this.tl = 'all'; this.msgKey = ''; this.feedback = ''; this.draft = ''; if (!auto) { this.$nextTick(() => this.related.forEach(x => this.setRead(x))); clearTimeout(this.recheckT); this.recheckT = setTimeout(() => this.load(), 95000); } },
    // The server re-marks a message unread when it was opened but not answered within 60 seconds; this shows it.
    markReviewed() { const ids = this.related.map(x => x.id); ids.forEach(id => this.saveState(id, { reviewed: true }, 'Marked reviewed, no reply needed')); this.feedback = 'Marked reviewed. It stays in All and comes back if they write again.'; this.sendOk = true; this.sendErr = false; },
    markUnread() { this.related.forEach(x => { x.unread = true; this.saveState(x.id, { unread: true }, 'Marked unread'); }); },
    setSpam(v) { this.related.forEach(x => { x.junk = v === 'spam'; this.saveState(x.id, { spam: v }, v === 'spam' ? 'Moved to Spam/Junk' : 'Moved to Inbox (not spam)'); }); },
    saveState(id, body, logText) {
      fetch('/api/v1/communications/state/' + encodeURIComponent(id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, logText }) })
        .then(r => (r.ok ? r.json() : null)).then(j => { if (j && j.state) this.local = { ...this.local, [id]: j.state }; this.load(); }).catch(() => {});
    },
    openConnections() { if (!this.paused('/settings')) this.go('/settings?tab=integrations'); else this.toggleConn(); },
    openMailboxNames() { this.mboxErr = ''; this.mboxForm = Object.fromEntries(this.mailboxTabs.map(m => [m.addr, this.mailboxNames[m.addr] || ''])); },
    async saveMailboxNames() {
      const r = await fetch('/api/v1/communications/mailboxes', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ names: this.mboxForm }) }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      if (!r || !r.ok) { this.mboxErr = j.error || 'Could not save the names.'; return; }
      this.mailboxNames = j.mailboxes || {}; this.mboxForm = null;
    },
    groupOf(t) { const g = this.groups.get(this.personKeys.get(t.id)) || [t]; return g.filter((x, i) => g.findIndex(y => this.kind(y) === this.kind(x)) === i); },
    personName(t) { const g = this.groups.get(this.personKeys.get(t.id)) || [t]; const c = this.contactIndex.get(String(t.email || '').toLowerCase()) || this.contactIndex.get(digits(t.phone)); return (c && c.name) || (g.find(x => x.contact && !String(x.contact).includes('@')) || t).contact || 'Unknown'; },
    // Saved on the server, so the whole team and the dashboard see it as read.
    setRead(t) {
      if (!t || !t.unread) return;
      t.unread = false;
      fetch('/api/v1/communications/state/' + encodeURIComponent(t.id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ read: true }) })
        .then(r => { if (!r.ok) t.unread = true; }).catch(() => { t.unread = true; });
    },
    lead(t) { if (!t) return null; return this.leadIndex.get(String(t.email || '').toLowerCase()) || this.leadIndex.get(digits(t.phone)) || null; },
    chanMatch(t, c) { const k = this.kind(t); return c === 'Social' ? k === 'Social' : c === 'Calls' || c === 'Phone' ? k === 'Call' : c === 'Text' || c === 'SMS' ? k === 'Text' || k === 'Podio' : c === 'Email' ? k === 'Email' && t.type !== 'Podio' : t.type === c; },
    kind(t) { return t.type === 'Social' ? 'Social' : t.type === 'Calls' ? 'Call' : t.type === 'SMS' || t.type === 'Text' ? 'Text' : t.type === 'Podio' ? 'Podio' : 'Email'; },
    chanIcon(t) { return { Call: 'phone', Text: 'message', Podio: 'database', Email: 'mail', Social: 'users' }[this.kind(t)]; },
    chanClass(t) { return 'k-' + this.kind(t).toLowerCase(); },
    subject(t) { const m = /Subject:\s*([^—\n]+)/.exec(t.lastMessage || ''); return m ? m[1].trim() : this.kind(t); },
    // Call notes arrive from the phone system as HTML.
    plain(v) { const s = String(v || ''); if (!/<\/?[a-z][^>]*>/i.test(s)) return s; return new DOMParser().parseFromString(s.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n'), 'text/html').body.textContent.trim(); },
    preview(t) { return this.plain(t.lastMessage).replace(/Subject:\s*[^—\n]+—?\s*/, '').slice(0, 80); },
    // Read and answered are separate (Dec 24 notes, items 15 and 16). Opening a message never removes it from All.
    lastIn(t) { const v = new Date(t.lastInAt || 0).getTime(); return Number.isNaN(v) ? 0 : v; },
    awaiting(t) {
      const st = this.local[t.id] || {}, lastIn = this.lastIn(t), lastOut = new Date(t.lastOutAt || 0).getTime() || 0;
      if (t.junk || !lastIn || lastOut >= lastIn) return false;
      return !(Math.max(st.reviewed || 0, t.reviewedAt || 0) >= lastIn || (st.done || 0) >= lastIn);
    },
    snoozed(t) { const st = this.local[t.id] || {}; return (st.snoozeUntil || 0) > this.now || (this.awaiting(t) && (t.autoSnoozed || st.autoSnoozed || 0) >= this.lastIn(t)); },
    completed(t) { const st = this.local[t.id] || {}; return !!st.done && st.done >= this.lastAt(t); },
    matchStatus(t, s) {
      if (s === 'Spam/Junk') return !!t.junk;
      if (t.junk) return false;
      return !s ? true : s === 'Unread' ? t.unread : s === 'Read' ? !t.unread : s === 'Awaiting Response' ? this.awaiting(t) : s === 'Responded' ? !this.awaiting(t) : s === 'Snoozed' ? this.snoozed(t) : s === 'Completed' ? this.completed(t) : true;
    },
    statusOf(t) {
      if (t.junk) return { label: 'Spam/Junk', cls: 'gray' };
      if (this.completed(t)) return { label: 'Completed', cls: 'gray' };
      if (this.snoozed(t)) return { label: this.awaiting(t) && !((this.local[t.id] || {}).snoozeUntil > this.now) ? 'Outstanding follow-up' : 'Snoozed', cls: 'blue' };
      if (this.awaiting(t)) return { label: 'Awaiting Response', cls: 'pink' };
      return { label: 'Responded', cls: 'green' };
    },
    initials(n) { const s = String(n || '?').replace(/@.*/, '').replace(/[^A-Za-z ]/g, ' ').trim().split(/\s+/); return ((s[0] || '?')[0] + ((s[1] || '')[0] || '')).toUpperCase(); },
    lastAt(t) { const m = (t.messages || [])[(t.messages || []).length - 1]; const d = new Date((m && (m.at || m.timestamp || m.date)) || t.updatedAt || t.lastAt || 0).getTime(); return Number.isNaN(d) ? 0 : d; },
    sla(t) {
      const at = m => new Date(m.at || m.timestamp || m.date || NaN).getTime(), theirs = m => m.sender === 'contact' || m.outgoing === false;
      const ms = (t.messages || []).filter(m => at(m)), last = ms[ms.length - 1]; if (!last || this.completed(t) || t.junk) return null;
      // The wait starts at the first message we have not answered, not the latest one.
      let i = ms.length - 1; const waiting = theirs(last);
      if (!waiting) { while (i >= 0 && !theirs(ms[i])) i--; if (i < 0) return null; }
      const answered = waiting ? Date.now() : at(ms[i + 1]); while (i > 0 && theirs(ms[i - 1])) i--;
      const min = Math.max(0, Math.round((answered - at(ms[i])) / 6e4)), text = min < 60 ? min + 'm' : min < 2880 ? Math.floor(min / 60) + 'h' + (min < 600 && min % 60 ? ' ' + (min % 60) + 'm' : '') : Math.floor(min / 1440) + 'd';
      return { text, cls: min > 1440 ? 'late' : min > 240 ? 'slow' : 'ok', title: waiting ? 'Waiting for our reply for ' + text : 'We replied in ' + text };
    },
    // Today shows the time, anything older shows its date too.
    // Every message shows its full date and time in ET, the same as Follow-Ups, the Dashboard and Seller Leads.
    fmtWhen(v) { return when(v); },
    whenOf(at, time) { const d = at ? new Date(at) : null; if (!d || Number.isNaN(d.getTime())) return time || '—'; return when(d); },
    isHigh(t) { const a = this.lastIn(t); return this.awaiting(t) && !!a && Date.now() - a > 864e5; },
    isVm(m) { return m.kind === 'Call' && /voicemail|voice mail/i.test(m.text); },
    ownerOf(t) { const st = this.local[t.id]; return (st && st.owner) || (this.lead(t) && this.lead(t).assignee) || ''; },
    deptOf(t) { const l = this.lead(t); if (!l) return 'Unassigned'; return /contract|escrow/i.test(l.status) ? 'Contracts' : /closed/i.test(l.status) ? 'Closing' : 'Acquisitions'; },
    saveLocal(id, patch, logText) {
      const cur = this.local[id] || {}, log = logText ? [...(cur.log || []), { text: logText, by: this.me || '', at: new Date().toISOString() }].slice(-20) : cur.log;
      this.local = { ...this.local, [id]: { ...cur, ...patch, log } };
      if (this.shared) {
        // Shared with the team: the server keeps the state and stamps who did it.
        fetch('/api/v1/communications/state/' + encodeURIComponent(id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...patch, logText: logText || '' }) })
          .then(r => (r.ok ? r.json() : null)).then(j => { if (j && j.state) this.local = { ...this.local, [id]: j.state }; }).catch(() => {});
      } else {
        try { localStorage.setItem('hh-comm-state', JSON.stringify(this.local)); } catch (e) { /* storage full */ }
      }
    },
    async loadShared() {
      const r = await fetch('/api/v1/communications/state').then(x => (x.ok ? x.json() : null)).catch(() => null);
      if (!r || !r.states) return; // older server: keep the per-browser state
      const mine = this.local;
      this.shared = true;
      this.local = { ...r.states };
      // One-time move of anything saved only in this browser up to the shared store.
      const pending = Object.keys(mine).filter(id => !r.states[id] && mine[id]);
      for (const id of pending) {
        const st = mine[id];
        await fetch('/api/v1/communications/state/' + encodeURIComponent(id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ owner: st.owner || '', snoozeUntil: st.snoozeUntil || 0, done: st.done || 0, log: (st.log || []).map(e => ({ text: e.text, by: e.by || '', at: e.at || '', when: e.when || '' })) }) })
          .then(x => (x.ok ? x.json() : null)).then(j => { if (j && j.state) this.local = { ...this.local, [id]: j.state }; }).catch(() => {});
      }
      if (pending.length) { try { localStorage.removeItem('hh-comm-state'); } catch (e) { /* ignore */ } }
    },
    async assign() {
      const who = window.prompt('Assign the conversation with ' + this.sel.contact + ' to (team member name):', this.ownerOf(this.sel) || this.me || ''); if (!who) return;
      const ok = await this.createTask('Handle conversation with ' + this.sel.contact, true, who.trim());
      if (ok) this.saveLocal(this.sel.id, { owner: who.trim() }, 'Assigned to ' + who.trim());
    },
    async handoff() {
      const d = window.prompt('Hand off ' + this.sel.contact + ' to which department? (Acquisitions, Contracts, Dispositions, Closing, Marketing)', 'Dispositions'); if (!d) return;
      const ok = await this.createTask('Handoff from Communications: ' + this.sel.contact + (this.sel.address ? ' – ' + this.sel.address : ''), false, '', d.trim());
      if (ok) this.saveLocal(this.sel.id, {}, 'Handed off to ' + d.trim());
    },
    snooze() {
      const v = window.prompt('Snooze until (MM/DD/YYYY):', new Date(Date.now() + 2 * 864e5).toLocaleDateString('en-US')); if (!v) return;
      const at = new Date(v).getTime(); if (Number.isNaN(at)) { this.feedback = 'That date was not understood.'; this.sendErr = true; return; }
      this.saveLocal(this.sel.id, { snoozeUntil: at }, 'Snoozed until ' + new Date(at).toLocaleDateString('en-US')); this.feedback = 'Snoozed. Pick "Snoozed" in Response status to see it.'; this.sendOk = true; this.sendErr = false;
    },
    markComplete() { this.setRead(this.sel); this.saveLocal(this.sel.id, { done: Date.now(), snoozeUntil: 0 }, 'Marked complete'); this.feedback = 'Marked complete. It comes back if they write again.'; this.sendOk = true; this.sendErr = false; },
    async suggest() {
      this.aiBusy = true; this.aiErr = '';
      try {
        const r = await fetch('/api/v1/communications/suggest-reply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contact: this.sel.contact, address: this.sel.address, messages: this.allMsgs.slice(0, 12).reverse().map(m => ({ kind: m.kind, text: m.text, outgoing: m.outgoing })) }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(r.status === 404 ? 'Suggested replies need the latest server update to be deployed.' : j.error || 'HawkAI could not draft a reply.');
        this.ai = j;
      } catch (e) { this.aiErr = e.message; this.ai = null; } finally { this.aiBusy = false; }
    },
    markRead() { if (this.sel) { this.setRead(this.sel); this.feedback = 'Marked as read.'; this.sendOk = true; this.sendErr = false; } },
    etDay(offset = 0) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + offset * 864e5)); },
    openTaskForm(followUp) {
      const s = this.sel || {};
      this.taskForm = { followUp, title: (followUp ? 'Follow up with ' : 'Call back ') + (s.contact || 'contact'), notes: s.text ? 'Re: ' + String(s.text).slice(0, 140) : '', date: this.etDay(1), time: '10:00', priority: 'High', assignee: '', contact: s.contact || '', property: s.address || '' };
    },
    async saveTaskForm() {
      const t = this.taskForm; if (!t) return;
      const [h, m] = (t.time || '').split(':').map(Number);
      const at = t.time ? ' ' + ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM') : '';
      const desc = [t.notes.trim(), t.contact ? 'Contact: ' + t.contact : ''].filter(Boolean).join('\n');
      const ok = await this.createTask(t.title.trim(), t.followUp, t.assignee, '', { dueDate: t.date + at, priority: t.priority, description: desc, deal: t.property.trim() });
      if (ok) this.taskForm = null;
    },
    async createTask(title, followUp, assignee, dept, opts = {}) {
      this.busy = true; this.sendErr = false; this.sendOk = false;
      try {
        const due = opts.dueDate || this.etDay(1);
        const r = await fetch('/api/v1/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, category: dept || (followUp ? 'Follow-Up' : 'General'), priority: opts.priority || 'High', dueDate: due, ...(opts.description ? { description: opts.description } : {}), deal: opts.deal != null ? opts.deal : (this.sel && this.sel.address) || '', contactEmail: (this.sel && this.sel.email) || '', contactPhone: (this.sel && this.sel.phone) || '', ...(assignee ? { assignee } : {}) }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Could not create the task.');
        this.tasks.push(j); this.feedback = 'Task created: "' + j.title + '" (due ' + (j.dueOn || due) + (assignee ? ', for ' + assignee : '') + ').'; this.sendOk = true;
        return true;
      } catch (e) { this.feedback = e.message; this.sendErr = true; return false; } finally { this.busy = false; }
    },
    async send() {
      const text = this.draft.trim(); if (!text || !this.sel) return;
      this.sending = true; this.sendErr = false; this.sendOk = false; this.feedback = '';
      try {
        const token = window.localStorage.getItem('hushhawk_auth_token');
        const r = await fetch('/api/v1/communications/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` }, body: JSON.stringify({ threadId: this.sel.id, text }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.accepted) throw new Error(j.error || 'Could not send the message.');
        this.draft = ''; this.sendOk = true;
        this.feedback = j.historySaved ? 'Sent — accepted by the delivery provider.' : 'Sent, but the conversation history could not be saved.';
        await this.load();
      } catch (e) { this.feedback = e.message; this.sendErr = true; } finally { this.sending = false; }
    },
    async sync() {
      this.syncing = true; this.sendErr = false; this.sendOk = false;
      try {
        const r = await fetch('/api/v1/integrations/podio/sync-communications', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.success) throw new Error(j.error || 'Could not sync conversations.');
        this.feedback = j.synced + ' conversations refreshed from Podio.'; this.sendOk = true; await this.load();
      } catch (e) { this.feedback = e.message; this.sendErr = true; } finally { this.syncing = false; }
    }
  }
};
</script>

<style scoped>
.cm-chans { display: flex; flex-direction: column; gap: 3px; flex: none; }
.cm-sla { font-size: 12px; white-space: nowrap; } .cm-sla.ok { color: #137a40; } .cm-sla.slow { color: #8a5a00; } .cm-sla.late { color: #b3261e; }
.cm-ch { display: flex; gap: 16px; padding-left: 18px; border-left: 1px solid rgba(233, 196, 106, .5); font-size: 16px; color: #fff; font-weight: 600; }
.cm-ch span { display: flex; gap: 6px; align-items: center; } .cm-ch .hh-icon { color: #2fd47a; } .cm-ch .off { color: var(--cx-sub); } .cm-ch .off .hh-icon { color: #f0a03c; }
.cm-kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; }
.cm-calls { display: flex; flex-direction: column; gap: 8px; } .cm-calls-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .cm-calls-head h3 { margin: 0; font-size: 15px; display: inline-flex; gap: 6px; align-items: center; } .cm-calls-head .cx-muted { font-size: 12px; flex: 1; min-width: 200px; }
.cm-live { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 12px; border-radius: 10px; background: rgba(220, 38, 38, .12); border: 1px solid rgba(248, 113, 113, .55); font-size: 13px; } .cm-live small { color: #cbd5e1; }
.cm-super { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 6px 0; } .cm-super > span { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; opacity: .7; } .cm-super .cx-btn:disabled { opacity: .45; cursor: not-allowed; filter: grayscale(1); } .cm-super small { flex-basis: 100%; font-size: 11.5px; opacity: .65; }
.cm-live-dot { width: 10px; height: 10px; border-radius: 50%; background: #ef4444; box-shadow: 0 0 0 0 rgba(239, 68, 68, .7); animation: cmPulse 1.4s infinite; } @keyframes cmPulse { 70% { box-shadow: 0 0 0 9px rgba(239, 68, 68, 0); } 100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); } }
.cm-call-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 8px; }
.cm-call-list li { display: flex; gap: 8px; align-items: flex-start; flex-wrap: wrap; padding: 8px 10px; border-radius: 10px; background: rgba(255, 255, 255, .04); border: 1px solid rgba(148, 163, 184, .2); cursor: pointer; min-width: 0; } .cm-call-list li:hover { border-color: rgba(233, 196, 106, .6); }
.cm-call-list li > div { flex: 1; min-width: 0; } .cm-call-list b { display: block; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .cm-call-list small { display: block; font-size: 11.5px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cm-call-list audio { width: 100%; height: 30px; } .cm-chan.k-call.in { background: #15803d; } .cm-calls-empty { margin: 0; font-size: 12.5px; } .cm-rec { display: flex; align-items: center; gap: 10px; margin-top: 8px; font-size: 12.5px; } .cm-rec audio { flex: 1; height: 32px; min-width: 0; }
.cm-kpi { display: flex; gap: 14px; align-items: center; padding: 12px 16px; border-radius: 14px; border: 1px solid #d6e0ee; background: #f7f9fd; cursor: pointer; text-align: left; transition: transform .15s; }
.cm-kpi:hover { transform: translateY(-1px); } .cm-kpi.on { box-shadow: 0 0 0 2px var(--cx-gold); } .cm-kpi span { display: block; font-size: 14px; font-weight: 700; color: #0c1a33; } .cm-kpi strong { font-size: 28px; font-weight: 800; color: #0c1a33; line-height: 1.1; }
.cm-kpi-ico { flex: none; width: 48px; height: 48px; border-radius: 12px; display: grid !important; place-items: center; background: linear-gradient(180deg, #12305e, #0a1d3c); color: var(--cx-gold) !important; }
.cm-kpi.hi { background: linear-gradient(180deg, #fff6d8, #f7e3a8); border-color: #ecd28f; }
.cm-bar { display: flex; align-items: flex-end; gap: 10px; flex-wrap: wrap; padding: 10px 14px; }
.cm-bar label { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; font-weight: 700; color: var(--cx-gold); min-width: 150px; } .cm-bar label .hh-icon { display: none; }
.cm-bar .cx-input { padding: 6px 8px; font-size: 13px; }
.cm-bar-sp { flex: 1; }
.cm-task { width: min(520px, 94vw); display: flex; flex-direction: column; gap: 10px; } .cm-task label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 700; color: var(--cx-gold); } .cm-task textarea { resize: vertical; font: inherit; }
.cm-task-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .cm-task-btns { display: flex; justify-content: flex-end; gap: 8px; } .cm-task-tz { margin: 0; font-size: 12px; }
.cm-inbox { border-radius: 14px; overflow: hidden; }
.cm-main { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 12px; align-items: start; }
.cm-list { padding: 0; overflow: hidden; }
.cm-list-head { display: flex; align-items: center; gap: 12px; padding: 12px 14px; background: linear-gradient(180deg, #12305e, #0a1d3c); }
.cm-list-head h3 { margin: 0; color: #fff; font-size: 17px; display: flex; gap: 8px; align-items: center; white-space: nowrap; } .cm-list-head h3 .hh-icon { color: var(--cx-gold); }
.cm-search { flex: 1; display: flex; align-items: center; gap: 6px; background: #fff; border-radius: 8px; padding: 6px 10px; color: #4a5a75; min-width: 0; } .cm-search input { border: 0; outline: 0; flex: 1; font-size: 13px; min-width: 0; background: transparent; color: #13213a; }
.cm-table { table-layout: fixed; width: 100%; font-size: 12.5px; }
.cm-table td, .cm-table th { padding: 8px 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; vertical-align: middle; }
.cm-table td b, .cm-table td small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cm-table td small { color: #4a5a75; font-size: 11.5px; }
.cm-table tbody tr { cursor: pointer; } .cm-table tbody tr.on td { background: #fff4cf !important; } .cm-table tbody tr.unread td b { color: #0c1a33; font-weight: 800; }
.cm-subj { color: #13213a; }
.cm-chan { width: 26px; height: 26px; border-radius: 7px; display: inline-grid; place-items: center; color: #fff; flex: none; }
.cm-chan.k-email { background: #2a6fc9; } .cm-chan.k-call { background: #c2410c; } .cm-chan.k-text { background: #1d9a55; } .cm-chan.k-podio { background: #6b4fd8; }
.cm-av { width: 28px; height: 28px; border-radius: 50%; display: inline-grid; place-items: center; background: #13305a; color: #f1c75b; font-size: 11px; font-weight: 800; }
.cm-pager { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; font-size: 12.5px; color: #4a5a75; flex-wrap: wrap; }
.cm-pager label { display: flex; gap: 6px; align-items: center; } .cm-pager select { width: auto; padding: 4px 6px; background: #fff; color: #13213a; }
.cm-pages { display: flex; gap: 8px; align-items: center; color: #13213a; }
.cm-detail { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.cm-actions { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 10px; } .cm-actions .dis { opacity: .45; pointer-events: none; }
.cm-who { display: grid; grid-template-columns: 1.2fr 1fr auto; gap: 12px; align-items: center; }
.cm-who-main { display: flex; gap: 10px; align-items: center; min-width: 0; } .cm-who-main > div { min-width: 0; }
.cm-who h3 { margin: 0 0 2px; font-size: 16px; color: #0c1a33; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cm-who small { display: flex; gap: 5px; align-items: center; font-size: 12px; color: #4a5a75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cm-big-av { flex: none; width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; background: linear-gradient(180deg, #2a6fc9, #12305e); color: #fff; font-weight: 800; font-size: 16px; }
.cm-who-prop { display: flex; gap: 8px; align-items: center; min-width: 0; padding-left: 12px; border-left: 1px solid #dde5f1; } .cm-who-prop > div { min-width: 0; } .cm-who-prop b, .cm-who-stage b { display: flex; gap: 5px; align-items: center; font-size: 12.5px; color: #0c1a33; }
.cm-thumb { flex: none; width: 52px; height: 40px; border-radius: 8px; display: grid; place-items: center; background: #e7eef9; color: #2a6fc9; }
.cm-who-stage { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; padding-left: 12px; border-left: 1px solid #dde5f1; }
.cm-tl-tabs { flex-wrap: wrap; } .cm-tl-tabs button { font-size: 12.5px; }
.cm-tl-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 10px; }
.cm-tl { padding: 8px; max-height: 360px; overflow: auto; }
.cm-tl ul { list-style: none; margin: 0; padding: 0; }
.cm-tl li { position: relative; display: grid; grid-template-columns: 28px 1fr auto; gap: 8px; padding: 8px 6px; border-radius: 8px; cursor: pointer; align-items: start; }
.cm-tl li.on { background: #eef4ff; } .cm-tl li:hover { background: #f4f7fc; }
.cm-tl li b { display: block; font-size: 12.5px; color: #0c1a33; } .cm-tl li small { display: block; font-size: 11.5px; color: #4a5a75; line-height: 1.35; }
.cm-tl li em { font-style: normal; font-size: 11px; color: #4a5a75; white-space: nowrap; }
.cm-tl li > i { position: absolute; left: 18px; top: 36px; bottom: -6px; width: 2px; background: #d6e0ee; }
.cm-read { max-height: 360px; overflow: auto; }
.cm-read-head { display: flex; justify-content: space-between; gap: 8px; border-bottom: 1px solid #e3e9f3; padding-bottom: 6px; margin-bottom: 6px; } .cm-read-head b { display: flex; gap: 6px; align-items: center; color: #0c1a33; font-size: 13px; } .cm-read-head small { color: #4a5a75; }
.cm-from { margin: 0 0 6px; font-size: 12px; color: #13213a; } .cm-from span { color: #4a5a75; }
.cm-body { white-space: pre-wrap; font-size: 13px; line-height: 1.5; color: #13213a; overflow-wrap: anywhere; }
.cm-att { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; } .cm-att a { display: inline-flex; gap: 4px; align-items: center; font-size: 12px; color: #1d5ead; }
.cm-reply { display: flex; flex-direction: column; gap: 8px; }
.cm-reply-head { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; } .cm-reply-head b { display: flex; gap: 5px; align-items: center; color: var(--cx-gold); font-size: 13px; margin-right: 4px; } .cm-reply-head .cx-chip { cursor: pointer; border: 0; }
.cm-reply textarea { resize: vertical; min-height: 64px; }
.cm-reply-foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; } .cm-reply-foot small { color: var(--cx-sub); font-size: 12px; }
.cm-foot { display: flex; justify-content: flex-end; }
.cm-tip { display: flex; gap: 12px; align-items: center; color: var(--cx-gold); } .cm-tip > div { flex: 1; min-width: 0; } .cm-tip b { display: block; color: #fff; font-size: 14px; } .cm-tip small { color: var(--cx-sub); font-size: 12px; }
.cm-fu { padding: 12px 18px; font-size: 14px; }
@media (max-width: 1300px) { .cm-main { grid-template-columns: 1fr; } }
/* Sample format (slide 17): filters in one line, toolbar and tabs in one row, extras open in pop-ups */
.cm-bar { align-items: center; gap: 8px; padding: 8px 12px; }
.cm-bar label { flex-direction: row; align-items: center; gap: 6px; min-width: 0; font-size: 12.5px; white-space: nowrap; color: #e8eefa; }
.cm-bar label .hh-icon { display: inline-block; color: var(--cx-gold); }
.cm-bar { flex-wrap: wrap; overflow: visible; row-gap: 6px; } .cm-bar > * { flex: 0 0 auto; } .cm-bar-sp { flex: 1 1 0 !important; }
.cm-bar label > .cx-input { flex: 0 0 auto; width: 128px !important; min-width: 0; max-width: 128px; padding: 5px 8px; font-size: 12.5px; height: 32px; box-sizing: border-box; text-overflow: ellipsis; }
.cm-actions { flex-wrap: nowrap; overflow-x: auto; } .cm-actions .cx-btn { flex: 1 1 auto; justify-content: center; white-space: nowrap; }
.cm-tl-tabs { flex-wrap: nowrap; overflow-x: auto; } .cm-tl-tabs button { white-space: nowrap; flex: 1 1 auto; padding: 6px 8px; font-size: 12px; }
.cm-tl li small { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.cm-who-main { flex-wrap: nowrap; } .cm-who-btns { display: flex; gap: 6px; margin-left: auto; padding-left: 8px; }
.cm-ib { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; border: 1px solid #c9a24a; background: linear-gradient(180deg, #f7d77a, #c9952c); color: #2a1a00; cursor: pointer; text-decoration: none; }
.cm-ib:hover { filter: brightness(1.08); } .cm-ib.dis { opacity: .4; pointer-events: none; }
.cm-calls-btn { position: relative; } .cm-calls-btn.live { border-color: #ff6a61; color: #fff; background: linear-gradient(180deg, #c42e2a, #8e1a17); }
.cm-pop-bg { position: fixed; inset: 0; z-index: 9000; display: grid; place-items: center; padding: 20px; background: rgba(2, 8, 20, .62); backdrop-filter: blur(3px); }
.cm-pop { position: relative; width: min(760px, 100%); max-height: 86vh; overflow: auto; padding: 18px 20px; border: 1px solid rgba(86, 160, 255, .6); box-shadow: 0 0 0 1px rgba(86, 160, 255, .15), 0 20px 60px rgba(0, 0, 0, .6), 0 0 30px rgba(40, 120, 255, .25); background: linear-gradient(180deg, #0d2244, #071631); }
.cm-pop .cm-calls-head { padding-right: 40px; }
.cm-pop-x { position: absolute; top: 12px; right: 12px; }
.cm-main { grid-template-columns: minmax(330px, 410px) minmax(0, 1fr); }
.cm-list { display: flex; flex-direction: column; }
.cm-list-head { flex-direction: column; align-items: stretch; gap: 8px; padding: 10px 12px; }
.cm-vtabs { display: grid; grid-template-columns: 1fr auto; gap: 6px; }
.cm-vtabs button { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 8px; border: 1px solid rgba(241, 199, 91, .35); background: transparent; color: #dbe5f5; font: 700 13.5px 'Inter', sans-serif; cursor: pointer; white-space: nowrap; }
.cm-vtabs button.on { background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; border-color: #f3d27c; } .cm-vtabs .hh-icon { color: inherit; }
.cm-vlist { list-style: none; margin: 0; padding: 4px 0; }
.cm-vlist li { display: flex; gap: 10px; align-items: flex-start; padding: 9px 12px; border-bottom: 1px solid #e3e9f3; cursor: pointer; border-left: 3px solid transparent; }
.cm-vlist li:hover, .cm-vlist li:focus-visible { background: #f4f7fc; outline: none; } .cm-vlist li.on { background: #fff4cf; border-left-color: #d6a446; }
.cm-vlist li { position: relative; } .cm-vlist li.unread .cm-vl-top b { font-weight: 800; }
/* Unread: a small sky-blue triangle at the far right edge of the row, nothing else highlighted (Dec 24 notes, item 19). */
.cm-vlist li.unread::after { content: ''; position: absolute; right: 0; top: 10px; width: 0; height: 0; border-top: 7px solid transparent; border-bottom: 7px solid transparent; border-right: 9px solid #38bdf8; }
.cm-mbox { display: flex; gap: 4px; overflow-x: auto; padding-bottom: 2px; } .cm-mbox button { flex: none; display: inline-flex; gap: 5px; align-items: center; padding: 4px 10px; border-radius: 7px; border: 1px solid rgba(241, 199, 91, .3); background: transparent; color: #dbe5f5; font: 600 12px 'Inter', sans-serif; cursor: pointer; white-space: nowrap; }
.cm-mbox button.on { background: rgba(241, 199, 91, .2); border-color: #f3d27c; color: #fff; } .cm-mbox em { font-style: normal; background: #38bdf8; color: #04223a; border-radius: 9px; padding: 0 6px; font-size: 11px; font-weight: 800; } .cm-mbox .cm-mbox-edit { margin-left: auto; padding: 4px 7px; }
.cm-screen { font-size: 10.5px; font-weight: 700; padding: 1px 7px; border-radius: 8px; white-space: nowrap; } .cm-screen.green { background: #d6f5e3; color: #0f6b38; } .cm-screen.amber { background: #fff1cc; color: #7a5300; } .cm-screen.red { background: #fde0de; color: #a4231b; }
.cm-feedback { display: flex; gap: 8px; align-items: center; margin: 0 0 8px; padding: 8px 12px; border-radius: 8px; background: rgba(86, 160, 255, .14); color: #dbe8ff; font-size: 13px; } .cm-feedback.err { background: rgba(239, 68, 68, .16); color: #ffd6d2; } .cm-feedback.ok { background: rgba(47, 191, 113, .16); color: #d3f7e2; }
.cm-feedback button { margin-left: auto; border: 0; background: transparent; color: inherit; cursor: pointer; }
.cm-junk { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; padding: 10px 12px; font-size: 13px; border-left: 4px solid #d9a400; } .cm-junk.green { border-left-color: #2fbf71; } .cm-junk.red { border-left-color: #ef4444; } .cm-junk b { display: inline-flex; gap: 6px; align-items: center; } .cm-junk span { flex: 1; min-width: 200px; color: #cbd5e1; }
.cm-calls-btn { border-color: rgba(220, 110, 100, .6) !important; background: linear-gradient(180deg, rgba(150, 50, 45, .55), rgba(110, 35, 32, .55)) !important; color: #ffe1dc !important; }
.cm-vl-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.cm-vl-top { display: flex; gap: 8px; align-items: baseline; } .cm-vl-top b { flex: 1; min-width: 0; font-size: 13.5px; color: #0c1a33; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cm-vl-top em { flex: none; font-style: normal; font-size: 11px; color: #5a6a85; }
.cm-vl-subj { font-size: 12.5px; font-weight: 700; color: #13213a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cm-vl-main small { display: flex; gap: 5px; align-items: center; font-size: 11.5px; color: #4a5a75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cm-vl-meta { display: flex; gap: 6px; align-items: center; margin-top: 3px; min-width: 0; } .cm-vl-meta .cx-chip { font-size: 10.5px; padding: 1px 7px; }
.cm-vl-addr { min-width: 0; display: inline-flex; gap: 4px; align-items: center; font-size: 11px; color: #4a5a75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cm-vl-meta .cm-av { width: 22px; height: 22px; font-size: 9.5px; margin-left: auto; }
.cm-vl-empty { color: #5a6a85; cursor: default !important; font-size: 13px; }
.cm-big-av.sm { width: 30px; height: 30px; font-size: 11px; flex: none; }
.cm-pager { margin-top: auto; border-top: 1px solid #e3e9f3; }
/* smaller KPI row */
.cm-kpi { padding: 8px 12px; gap: 10px; } .cm-kpi strong { font-size: 22px !important; } .cm-kpi span { font-size: 12.5px !important; } .cm-kpi-ico { width: 38px !important; height: 38px !important; }
.cm .cx-titlebar { flex-wrap: nowrap; } .cm .cx-title-actions { flex-wrap: nowrap; flex: none; } .cm .cx-titlebar > div:nth-child(2) { min-width: 0; }
@media (max-width: 1700px) { .cm .cx-titlebar h1 { font-size: 24px; } .cm .cx-titlebar p { font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .cm-ch { gap: 8px; font-size: 13px; } .cm .cx-title-actions .cx-btn { padding: 6px 10px; font-size: 12.5px; } }
@media (max-width: 1450px) { .cm-ch { display: none; } }
.cm-more { width: min(420px, 100%); display: flex; flex-direction: column; gap: 12px; } .cm-more label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; font-weight: 700; color: var(--cx-gold); } .cm-more label .hh-icon { display: none; }
.cm-cpop { width: min(460px, 100%); } .cm-cpop p { display: flex; gap: 8px; align-items: center; margin: 8px 0; color: #dbe5f5; } .cm-cpop .cm-who-main small { color: #9fb4d4; }
.cm-cpop-btns { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; } .cm-cpop-btns .dis { opacity: .45; pointer-events: none; }
.cm-pop-title { margin: 0 40px 4px 0; display: flex; gap: 8px; align-items: center; font-size: 18px; font-weight: 800; color: #fff; }
@media (max-width: 1300px) { .cm-kpis { grid-template-columns: repeat(3, 1fr); } .cm-ch { display: none; } }
@media (max-width: 900px) { .cm-who, .cm-tl-grid, .cm-foot { grid-template-columns: 1fr; } .cm-who-prop, .cm-who-stage { border: 0; padding: 0; } }
.cm-ai { padding: 10px 12px; } .cm-ai-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; } .cm-ai-head b { margin-right: auto; color: #0c1a33; } .cm-ai-text { margin: 6px 0 0; font-size: 13px; line-height: 1.45; color: #13213a; white-space: pre-wrap; }
.cm-conn { margin-top: 10px; } .cm-conn-list { display: grid; gap: 8px; margin-top: 8px; }
.cm-conn-row { display: grid; grid-template-columns: 22px 1fr auto; gap: 10px; align-items: start; padding: 10px 12px; border: 1px solid var(--cx-line); border-radius: 8px; }
.cm-conn-row b { display: block; font-size: 13.5px; } .cm-conn-row small { display: block; color: #8fa3c2; font-size: 12px; margin-top: 2px; word-break: break-word; }
.cm-conn-row small.cx-up { color: #2fbf71; } .cm-conn-row small.cx-down { color: #ef6a6a; } .cm-conn-url { font-family: ui-monospace, monospace; }
.cx-btn.xs { padding: 1px 7px; font-size: 11px; min-height: 0; } .cm-conn-note { margin: 10px 2px 0; font-size: 12px; }
.cm-audit { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 8px 12px; font-size: 12.5px; } .cm-audit em { color: #8fa3c2; font-style: normal; } .cm-audit .cx-btn { margin-left: auto; }
</style>
