<template>
  <div class="cx-page videomeet">
    <div class="cx-panel vm-title">
      <span class="vm-cam"><HhIcon name="video" /></span>
      <div class="vm-title-text"><h1>Video Meetings</h1><p>Meet. Collaborate. Execute.</p></div>
      <div class="vm-divider"></div>
      <div class="vm-sub">Company Meeting &amp; Collaboration Center</div>
      <div class="vm-actions">
        <button class="cx-btn gold" :disabled="zbusy" :title="zoomOn ? 'Starts a Zoom meeting on the company account' : 'Starts a private Jitsi room (no account needed)'" @click="zoomOn ? zoomNow() : startNow()"><HhIcon name="video" /> Start Meeting Now</button>
        <button class="cx-btn" @click="form = {}"><HhIcon name="calendar" /> Schedule Meeting</button>
        <button class="cx-btn" @click="joinByLink"><HhIcon name="link" /> Join by Link</button>
      </div>
    </div>

    <p v-if="note" class="vm-said" role="status">{{ note }}</p>
    <div class="vm-platforms">
      <button v-for="p in platforms" :key="p.name" class="vm-platform" :class="{ primary: p.primary, dark: p.dark }" :title="p.note" @click="pick(p)">
        <span class="vm-p-ico"><ProviderLogo :name="p.name" :size="34" /></span><b>{{ p.name }}</b>
        <small v-if="p.badge" class="vm-badge" :class="p.badgeClass">{{ p.badge }}</small>
      </button>
    </div>

    <div class="vm-tabs">
      <button v-for="t in tabs" :key="t" :class="{ on: tab === t }" @click="tab = t">{{ t }}</button>
      <button class="vm-sync" :class="{ 'cx-paused': paused('/calendar') }" title="Connect Zoho, Google or Outlook on the Calendar page" @click="go('/calendar')"><HhIcon name="calendar" /> Calendar Sync (Optional) <HhIcon name="arrowRight" /></button>
    </div>

    <div class="cx-row vm-main">
      <div class="cx-panel light">
        <div class="cx-head">
          <span class="cx-ico"><HhIcon name="calendar" /></span><div><h3>{{ tab === 'Upcoming Meetings' ? 'Upcoming Meetings' : tab }} <small class="cx-muted" v-if="tab === 'Upcoming Meetings'">(Next 7 Days)</small></h3></div>
          <div class="cx-head-right" v-if="tab === 'Upcoming Meetings'">
            <span class="vm-range"><HhIcon name="calendar" /> {{ rangeLabel }}</span>
            <button class="cx-btn gold sm" @click="form = {}"><HhIcon name="plus" /> Schedule Meeting</button>
          </div>
        </div>
        <template v-if="tab === 'Upcoming Meetings'">
          <div v-if="upcoming.length" class="cx-table-wrap">
            <table class="cx-table light">
              <thead><tr><th>Date</th><th>Time</th><th>Meeting Title</th><th>Platform</th><th>Host</th><th>Participants</th><th>Property / Deal</th><th>Actions</th></tr></thead>
              <tbody>
                <tr v-for="m in upcoming" :key="m.id" :class="{ sel: selected && selected.id === m.id }" @click="selected = m">
                  <td>{{ m.dayLabel }}</td><td>{{ m.time }}</td><td><b>{{ m.title }}</b></td><td><span class="vm-plat"><ProviderLogo :name="m.platform" :size="18" /> {{ m.platform }}</span></td><td>{{ m.rep || '—' }}</td><td><HhIcon name="users" /> {{ people(m) }}</td>
                  <td><span class="vm-pill">{{ m.address || 'Company' }}</span></td>
                  <td class="vm-acts"><button class="cx-btn green sm" :disabled="!m.link" :title="m.link ? 'Open the meeting link' : 'No meeting link on this appointment'" @click.stop="open(m.link)"><HhIcon name="play" /> Join</button>
                    <button class="cx-btn sm vm-ico" title="Reschedule" aria-label="Reschedule this meeting" @click.stop="selected = m; form = { event: m }"><HhIcon name="calendar" /></button>
                    <button class="cx-btn sm vm-ico" title="Cancel meeting" aria-label="Cancel this meeting" @click.stop="askCancel(m)"><HhIcon name="x" /></button></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="cx-empty">{{ loaded ? 'No meetings in the next 7 days. Use Schedule Meeting to add one.' : 'Loading…' }}</div>
        </template>
        <div v-else-if="tab === 'Settings'" class="vm-settings">
          <dl><dt>Zoom</dt><dd><span class="cx-chip" :class="zoomOn ? 'green' : ''">{{ zoomOn ? 'Connected' : 'Optional' }}</span> <small v-if="!zoomOn" class="cx-muted">Meetings run on Jitsi now. Zoom can be added later for recordings.</small></dd>
            <dt>AI summaries</dt><dd><span class="cx-chip" :class="aiOn ? 'green' : ''">{{ aiOn ? caps.ai.provider : 'Optional' }}</span> <small v-if="!aiOn" class="cx-muted">Meeting summaries turn on when an AI service is added.</small></dd>
            <dt>Jitsi Meet</dt><dd><span class="cx-chip green">Works now</span> <small class="cx-muted">No account needed.</small></dd></dl>
          <p class="cx-muted">With Zoom connected, Start Meeting Now and Schedule Meeting create real Zoom meetings, cloud recordings are turned on, and recordings and transcripts show below.</p></div>
        <template v-else-if="tab === 'Meeting History'">
          <div v-if="past.length" class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>Date</th><th>Time</th><th>Meeting Title</th><th>Platform</th><th>Host</th><th>Property / Deal</th><th>Status</th></tr></thead>
            <tbody><tr v-for="m in past" :key="'p' + m.id" :class="{ sel: selected && selected.id === m.id }" @click="selected = m"><td>{{ m.dayLabel }}</td><td>{{ m.time }}</td><td><b>{{ m.title }}</b></td><td><span class="vm-plat"><ProviderLogo :name="m.platform" :size="18" /> {{ m.platform }}</span></td><td>{{ m.rep || '—' }}</td><td><span class="vm-pill">{{ m.address || 'Company' }}</span></td><td><span class="cx-chip" :class="statusOf(m).cls">{{ statusOf(m).text }}</span></td></tr></tbody></table></div>
          <div v-else class="cx-empty">No past meetings yet.</div>
        </template>
        <template v-else>
          <div v-if="recs.length" class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>Date</th><th>Meeting</th><th>Length</th><th>Files</th><th>Actions</th></tr></thead>
            <tbody><tr v-for="r in recs" :key="r.uuid"><td>{{ fmtDay(r.start) }}</td><td><b>{{ r.topic }}</b></td><td>{{ r.duration }} min</td><td>{{ r.files.length }}{{ r.hasTranscript ? ' · transcript' : '' }}</td>
              <td class="vm-racts"><button class="cx-btn sm" :disabled="!r.shareUrl" @click="open(r.shareUrl)"><HhIcon name="play" /> Watch</button><button class="cx-btn sm" :disabled="!r.hasTranscript || zbusy" @click="viewTranscript(r)"><HhIcon name="file" /> Transcript</button><button class="cx-btn gold sm" :disabled="!r.hasTranscript || !aiOn || zbusy" :title="!aiOn ? 'Needs an AI key on the server' : !r.hasTranscript ? 'No transcript for this recording' : 'Summarize with HawkAI'" @click="summarize(r)"><HhIcon name="sparkles" /> Summarize</button></td></tr></tbody></table></div>
          <div v-else class="cx-empty">{{ zoomOn ? (recsLoaded ? 'No Zoom cloud recordings in the last 30 days.' : 'Loading recordings…') : 'Recordings appear here once Zoom is connected.' }}</div>
        </template>
      </div>

      <div class="vm-right">
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="calendar" /></span><div><h3>Today's Schedule — {{ todayLabel }}</h3></div></div>
          <ul v-if="today.length" class="vm-today" aria-label="Today's meetings">
            <li v-for="m in today" :key="'t' + m.id"><button type="button" :class="{ sel: selected && selected.id === m.id }" :title="m.title + ' at ' + m.time" @click="selected = m">
              <b class="vm-slot">{{ m.time }}</b><span class="vm-slot-t"><ProviderLogo :name="m.platform" :size="14" /> {{ m.title }}</span><small>{{ m.platform }}</small></button></li>
          </ul>
          <div v-else class="cx-empty">Nothing scheduled today.</div>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="video" /></span><div><h3>Selected Meeting Details</h3></div></div>
          <template v-if="selected">
            <div class="vm-detail-head"><div><b>{{ selected.title }}</b><small>{{ selected.address || 'Company meeting' }}</small></div> <span v-if="selected.status === 'Canceled'" class="cx-chip red">Canceled</span><span v-else-if="sentLine(selected)" class="cx-chip" :class="sentLine(selected).ok ? 'green' : 'red'">{{ sentLine(selected).ok ? 'Sent' : 'Not sent' }}</span><span v-else-if="selected.status !== 'Canceled'" class="cx-chip gray">Client not told</span></div>
            <div v-if="selected.status === 'Canceled'" class="vm-canceled">
              <p><b>Canceled</b> {{ selected.canceledAt ? 'on ' + fmtDay(selected.canceledAt) : '' }}{{ selected.canceledBy ? ' by ' + selected.canceledBy : '' }}.{{ selected.cancelReason ? ' Reason: ' + selected.cancelReason : '' }}</p>
              <ul><li v-for="(n, i) in selected.cancelNotices || []" :key="i" :class="n.status === 'SENT' ? 'cx-up' : 'cx-down'">{{ noticeLine(n) }}</li></ul>
              <p class="cx-muted">To meet again, use Schedule Meeting to book a new time; the canceled meeting stays in Meeting History.</p>
            </div>
            <ul class="vm-detail">
              <li><span><HhIcon name="video" /> Platform:</span><b class="vm-plat"><ProviderLogo :name="selected.platform" :size="18" /> {{ selected.platform }}</b></li>
              <li><span><HhIcon name="calendar" /> Date &amp; Time:</span><b>{{ selected.dayLabel }} • {{ selected.time }}</b></li>
              <li><span><HhIcon name="user" /> Host:</span><b>{{ selected.rep || '—' }}</b></li>
              <li><span><HhIcon name="users" /> Attendees:</span><b>{{ selected.contactName || '—' }}</b></li>
              <li v-if="sentLine(selected)"><span><HhIcon name="send" /> Client:</span><b :class="sentLine(selected).ok ? '' : 'cx-down'">{{ sentLine(selected).text }}</b></li>
              <li><span><HhIcon name="edit" /> Agenda:</span><b>{{ selected.notes || '—' }}</b></li>
            </ul>
            <div class="vm-devs"><span><HhIcon name="video" /> Camera: <b :class="dev.cam === 'Ready' ? 'cx-up' : dev.cam === 'Not checked' ? '' : 'cx-down'">{{ dev.cam }}</b></span><span><HhIcon name="mic" /> Mic: <b :class="dev.mic === 'Ready' ? 'cx-up' : dev.mic === 'Not checked' ? '' : 'cx-down'">{{ dev.mic }}</b></span><button class="cx-btn sm" @click="checkDevices">Test camera &amp; mic</button></div>
 <div v-if="selected.status !== 'Canceled'" class="vm-detail-actions">
              <button class="cx-btn green" :disabled="!selected.link" @click="open(selected.link)"><HhIcon name="play" /> Open Meeting Link</button>
              <button class="cx-btn" :disabled="zbusy" title="Creates a follow-up task for this meeting" @click="followUpTask(selected)"><HhIcon name="checkSquare" /> Create Tasks</button>
              <button class="cx-btn" title="Downloads an invite file for Google, Outlook or Apple Calendar" @click="downloadIcs(selected)"><HhIcon name="calendar" /> Add to Calendar</button>
              <button class="cx-btn" title="Change the meeting or send the link by email or text" @click="form = { event: selected }"><HhIcon name="send" /> Edit / Send Link</button>
              <button class="cx-btn" title="Pick a new date or time; the client can be sent the change" @click="form = { event: selected }"><HhIcon name="calendar" /> Reschedule</button>
              <button class="cx-btn vm-cancel" :disabled="zbusy" @click="askCancel(selected)"><HhIcon name="x" /> Cancel Meeting</button>
            </div>
          </template>
          <div v-else class="cx-empty">Select a meeting to see its details.</div>
        </div>
      </div>
    </div>

    <div class="cx-row vm-bottom">
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="play" /></span><div><h3>Meeting History &amp; Recordings</h3></div></div>
        <div class="cx-tabs"><button v-for="h in ['All Meetings', 'Recordings', 'Transcripts', 'Action Items']" :key="h" :class="{ on: htab === h }" @click="htab = h">{{ h }} ({{ { 'All Meetings': past.length, Recordings: recs.length, Transcripts: recs.filter(r => r.hasTranscript).length, 'Action Items': actions.length }[h] }})</button></div>
        <ul v-if="htab === 'Recordings' && recs.length" class="cx-list vm-history"><li v-for="r in recs" :key="'r' + r.uuid"><span class="cx-muted">{{ fmtDay(r.start) }}</span><b>{{ r.topic }}</b><button class="cx-btn sm" :disabled="!r.shareUrl" @click="open(r.shareUrl)"><HhIcon name="play" /> Watch</button></li></ul>
        <ul v-else-if="htab === 'Transcripts' && recs.some(r => r.hasTranscript)" class="cx-list vm-history"><li v-for="r in recs.filter(x => x.hasTranscript)" :key="'t' + r.uuid"><span class="cx-muted">{{ fmtDay(r.start) }}</span><b>{{ r.topic }}</b><button class="cx-btn sm" :disabled="zbusy" @click="viewTranscript(r)"><HhIcon name="file" /> Open</button></li></ul>
        <ul v-else-if="htab === 'Action Items' && actions.length" class="cx-list vm-history"><li v-for="(a, i) in actions" :key="'a' + i"><HhIcon name="checkSquare" class="cx-gold" /><b>{{ a }}</b></li></ul>
        <div v-else-if="htab !== 'All Meetings'" class="cx-empty">{{ htab === 'Action Items' ? 'No action items yet. Summarize a recorded meeting to pull them out.' : zoomOn ? 'No ' + htab.toLowerCase() + ' in the last 30 days.' : 'No ' + htab.toLowerCase() + ' yet. They appear here once Zoom is connected.' }}</div>
        <ul v-else-if="past.length" class="cx-list vm-history"><li v-for="m in past" :key="'h' + m.id"><span class="cx-muted">{{ m.dayLabel }}</span><b>{{ m.title }}</b><span class="cx-chip" :class="statusOf(m).cls">{{ statusOf(m).text }}</span></li></ul>
        <div v-else class="cx-empty">No past meetings yet.</div>
        <button class="cx-btn sm vm-full" @click="tab = 'Meeting History'; $el.scrollIntoView({ behavior: 'smooth' })">View Full Meeting History <HhIcon name="arrowRight" /></button>
      </div>
      <div class="cx-panel light">
        <div class="cx-head"><img class="vm-hawk" src="/images/brand/hushhawk-mark.png" alt=""><div><h3>HawkAI™ Meeting Intelligence</h3></div><div class="cx-head-right"><span class="cx-chip gray">Auto Summary &amp; Action Items</span></div></div>
        <div v-if="summary" class="vm-summary"><b>{{ summary.topic }}</b><small class="cx-muted">{{ fmtDay(summary.start) }}</small><pre>{{ summary.summary }}</pre></div>
        <div v-else class="cx-empty">{{ zoomOn && aiOn ? 'Pick a recording with a transcript and press Summarize.' : 'Summaries, key decisions and action items are created from recorded meetings once Zoom recordings and an AI service are added.' }}</div>
      </div>
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="star" /></span><div><h3>Action Items</h3></div></div>
        <ul v-if="actions.length" class="cx-list vm-history"><li v-for="(a, i) in actions" :key="'ai' + i"><HhIcon name="dot" class="cx-gold" /><span>{{ a }}</span></li></ul>
        <div v-else class="cx-empty">No action items yet.</div>
        <button class="cx-btn gold block" :class="{ 'cx-paused': !actions.length && paused('/tasks') }" style="margin-top:10px" :disabled="zbusy" @click="actions.length ? createTasks() : go('/tasks')"><HhIcon name="check" /> {{ actions.length ? 'Create ' + actions.length + ' Tasks from Meeting' : 'Open Tasks' }}</button>
        <p v-if="znote" class="vm-note">{{ znote }}</p>
      </div>
    </div>
    <div v-if="teamsDlg" class="tm-back" @mousedown.self="teamsDlg = null" @keydown.esc="teamsDlg = null">
      <form class="cx-panel tm-dlg" role="dialog" aria-modal="true" aria-labelledby="tm-title" @submit.prevent="saveTeamsLink(teamsDlg.url)">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3 id="tm-title">Team Teams Link</h3><p>Free Microsoft Teams plan</p></div><div class="cx-head-right"><button type="button" class="cx-btn sm" aria-label="Close" @click="teamsDlg = null"><HhIcon name="x" /></button></div></div>
        <ol class="tm-steps">
          <li>Open <a href="https://teams.live.com/v2/" target="_blank" rel="noopener">Microsoft Teams</a> and go to <b>Meet</b>.</li>
          <li>Click <b>Create a meeting link</b>, then <b>Share link</b> to copy it.</li>
          <li>Paste it below and save.</li>
        </ol>
        <label class="cx-field">Teams meeting link<input ref="teamsInput" v-model.trim="teamsDlg.url" type="url" required placeholder="https://teams.live.com/meet/…" autocomplete="off" /></label>
        <p class="tm-info"><HhIcon name="info" /> The team uses the free Teams plan (no paid Microsoft 365), so every meeting scheduled with Teams uses this one standing link.</p>
        <p v-if="teamsDlg.error" class="tm-err" role="alert">{{ teamsDlg.error }}</p>
        <div class="tm-btns"><button type="button" class="cx-btn" @click="teamsDlg = null">Cancel</button><button type="submit" class="cx-btn gold" :disabled="teamsDlg.busy || !teamsDlg.url">{{ teamsDlg.busy ? 'Saving…' : 'Save Teams Link' }}</button></div>
      </form>
    </div>
    <div v-if="cx" class="tm-back" @mousedown.self="cx = null" @keydown.esc="cx = null">
      <form class="cx-panel tm-dlg" role="dialog" aria-modal="true" aria-labelledby="cx-title" @submit.prevent="cancelMeeting">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="x" /></span><div><h3 id="cx-title">Cancel this meeting?</h3><p>{{ cx.m.title }} · {{ cx.m.dayLabel }} at {{ cx.m.time }}</p></div></div>
        <p class="tm-info"><HhIcon name="info" /> It is marked Canceled and kept in Meeting History. Its Zoom, Meet, Webex and calendar copies are removed. The organizer ({{ cx.m.rep || 'host' }}) is notified in HushHawk.</p>
        <fieldset class="vm-tell"><legend>Tell {{ cx.m.contactName || 'the participants' }}</legend>
          <label :class="{ off: !cx.m.contactEmail }"><input v-model="cx.email" type="checkbox" :disabled="!cx.m.contactEmail" /> By email {{ cx.m.contactEmail ? '(' + cx.m.contactEmail + ')' : '(no email on this meeting)' }}</label>
          <label :class="{ off: !cx.m.phone }"><input v-model="cx.text" type="checkbox" :disabled="!cx.m.phone" /> By text {{ cx.m.phone ? '(' + cx.m.phone + ')' : '(no phone on this meeting)' }}</label></fieldset>
        <label class="cx-field">Reason (optional)<input v-model="cx.reason" maxlength="300" placeholder="e.g. Seller asked to move it" /></label>
        <p v-if="cx.error" class="tm-err" role="alert">{{ cx.error }}</p>
        <div class="tm-btns"><button type="button" class="cx-btn" @click="cx = null">Keep meeting</button><button type="submit" class="cx-btn vm-cancel" :disabled="zbusy">{{ zbusy ? 'Canceling…' : 'Cancel meeting' }}</button></div>
      </form>
    </div>
    <ConnectionAlert @problems="onProblems" />
    <EventForm v-if="form" meeting :event="form.event" :booked="events.filter(e => e.status !== 'Canceled')" :zoom="zoomOn" :meet="meetOn" :webex="Boolean(webex.connected)" :teams="Boolean(teamsLink)" @close="form = null" @saved="onSaved" />
    <div v-if="transcript" class="vm-modal" @click.self="transcript = null">
      <div class="cx-panel vm-form wide"><div class="cx-head"><span class="cx-ico"><HhIcon name="file" /></span><div><h3>{{ transcript.topic }}</h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="transcript = null"><HhIcon name="x" /></button></div></div><pre class="vm-transcript">{{ transcript.text }}</pre></div>
    </div>
  </div>
</template>

<script>
import { loadCaps } from './integrationCaps.js';
import { apiSend } from '@/_front/helpers/apiSend.js';
import { outsideCopiesNote } from './outsideCopies.js';
import EventForm from './EventForm.vue';
import ConnectionAlert from './ConnectionAlert.vue';
import ProviderLogo from './ProviderLogo.vue';
import { sentLine } from './appointments.js';
import { isPathOpen } from '@/_front/components/hushhawkNav.js';
export default {
  name: 'VideoMeetingsView',
  components: { EventForm, ProviderLogo, ConnectionAlert },
  data() {
    return {
      loaded: false, events: [], selected: null, cx: null, dev: { cam: 'Not checked', mic: 'Not checked' }, tab: 'Upcoming Meetings', htab: 'All Meetings',
      caps: {}, meetOn: false, webex: {}, teamsLink: '', teamsDlg: null, recs: [], recsLoaded: false, form: null, note: '', zbusy: false, znote: '', transcript: null, summary: null, actions: [],
      tabs: ['Upcoming Meetings', 'Meeting History', 'Recordings & Notes', 'Settings'],
      platforms: [
        { name: 'Zoom', icon: 'video', primary: true, badge: 'Primary', badgeClass: 'gold', note: 'Opens zoom.us. Sign in with the team Gmail (Sign in with Google).', url: 'https://zoom.us/start' },
        { name: 'Google Meet', icon: 'video', badge: 'Team Gmail', badgeClass: 'green', note: 'Opens Google Meet on the team Gmail account', url: 'https://meet.google.com/new' },
        { name: 'GoTo Meeting', icon: 'globe', badge: 'Pricing pending', badgeClass: 'gray', note: 'Paid service: GoTo sales is sending pricing', url: 'https://meet.goto.com/' },
        { name: 'Microsoft Teams', icon: 'users', note: 'Opens Teams. Sign in with the team Gmail; Microsoft emails a sign-in code to it', url: 'https://teams.microsoft.com/' },
        { name: 'Cisco Webex', icon: 'signal', note: 'Opens Webex. Sign in with the team Gmail', url: 'https://web.webex.com/' },
        { name: 'RingCentral®', icon: 'phone', badge: 'Paid plan needed', badgeClass: 'red', note: 'No free plan: RingCentral needs a monthly subscription before it can be used', url: 'https://v.ringcentral.com/' },
        { name: 'Slack Huddles', icon: 'message', note: 'Opens Slack. New video meetings and 15-minute reminders are posted to the #meetings channel', url: 'https://app.slack.com/' },
        { name: 'Jitsi Meet', icon: 'shield', badge: 'Works now', badgeClass: 'green', note: 'Starts a private room right away, no account needed', jitsi: true },
        { name: 'Elite Meeting Room', icon: 'emblem', dark: true, badge: 'Works now', badgeClass: 'green', note: 'Starts a private Elite Homes USA room right away (runs on Jitsi)', jitsi: true }
      ]
    };
  },
  computed: {
    normalized() {
      const linkIn = e => { if (e.meetingUrl) return e.meetingUrl; const m = String(`${e.notes || ''} ${e.address || ''}`).match(/https?:\/\/\S+/); return m ? m[0] : ''; };
      const minutesOf = t => { const m = String(t || '').match(/(\d{1,2})(?::(\d{2}))?\s*([ap])?/i); if (!m) return 9999; let h = Number(m[1]); if (m[3]) h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0); else if (h < 7) h += 12; return h * 60 + Number(m[2] || 0); };
      const platformOf = link => /zoom/i.test(link) ? 'Zoom' : /meet\.google/i.test(link) ? 'Google Meet' : /teams/i.test(link) ? 'Teams' : /webex/i.test(link) ? 'Webex' : /jit\.si/i.test(link) ? 'Jitsi Meet' : /goto/i.test(link) ? 'GoTo Meeting' : /ringcentral/i.test(link) ? 'RingCentral' : /slack/i.test(link) ? 'Slack Huddles' : /hushhawk/i.test(link) ? 'HushHawk Meeting Room' : 'In person';
      return this.events.map(e => {
        const link = linkIn(e);
        const d = new Date(`${e.date}T12:00:00`);
        return { ...e, link, platform: platformOf(link), when: d, mins: minutesOf(e.time), dayLabel: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) };
      }).sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.mins - b.mins);
    },
    startOfToday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; },
    live() { return this.normalized.filter(m => m.status !== 'Canceled'); },
    upcoming() { const end = new Date(this.startOfToday.getTime() + 7 * 86400000); return this.live.filter(m => m.when >= this.startOfToday && m.when < end); },
    today() { const end = new Date(this.startOfToday.getTime() + 86400000); return this.live.filter(m => m.when >= this.startOfToday && m.when < end); },
    zoomOn() { return Boolean(this.caps.zoom && this.caps.zoom.configured); },
    aiOn() { return Boolean(this.caps.ai && this.caps.ai.configured); },
    // Past meetings and every canceled one (Dec 24 notes, item 26), newest first.
    past() { return this.normalized.filter(m => m.when < this.startOfToday || m.status === 'Canceled').sort((a, b) => b.when - a.when || String(b.canceledAt || '').localeCompare(String(a.canceledAt || ''))).slice(0, 12); },
    todayLabel() { return new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); },
    rangeLabel() { const s = this.startOfToday, e = new Date(s.getTime() + 6 * 86400000); const f = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); return `${f(s)} – ${f(e)}, ${e.getFullYear()}`; }
  },
  async mounted() {
    const q = new URLSearchParams(window.location.search);
    if (q.get('synced') === 'webex') this.note = 'Webex is connected. Choose Webex as the meeting app when you schedule a meeting.';
    else if (q.get('sync_error')) this.note = 'Webex did not connect: ' + q.get('sync_error');
    // The notice is shown once: drop ?synced / ?sync_error from the address so a refresh or bookmark does not show it again.
    if (q.has('synced') || q.has('sync_error')) { q.delete('synced'); q.delete('sync_error'); const rest = q.toString(); window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash); }
    this.loadCaps();
    try { const r = await fetch('/api/v1/calendar?include=canceled'); if (r.ok) this.events = (await r.json()).events || []; } catch (e) { /* empty state */ }
    this.loaded = true;
    this.selected = this.upcoming[0] || null;
  },
  methods: {
    people(m) { const n = String(m.contactName || '').split(/,|;| and /).map(x => x.trim()).filter(Boolean).length; return n + (m.rep ? 1 : 0) || '—'; },
    async checkDevices() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { this.dev = { cam: 'Not supported', mic: 'Not supported' }; return; }
      const test = async c => { try { const st = await navigator.mediaDevices.getUserMedia(c); st.getTracks().forEach(t => t.stop()); return 'Ready'; } catch (e) { return /NotFound/.test(e.name) ? 'Not found' : 'Blocked'; } };
      this.dev = { cam: 'Checking…', mic: 'Checking…' };
      this.dev = { cam: await test({ video: true }), mic: await test({ audio: true }) };
    },
    paused(p) { return !isPathOpen(p); },
    go(path, e) {
      if (e) e.preventDefault();
      if (!isPathOpen(path)) { if (window.showHushHawkToast) window.showHushHawkToast('Paused while we test', 'Only Contacts, Communications and Video Meetings are open right now.', 'info'); return; }
      if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path;
    },
    open(url) { if (url && /^https?:\/\//.test(url)) window.open(url, '_blank', 'noopener'); },
    startNow() {
      const id = Array.from(crypto.getRandomValues(new Uint8Array(6))).map(b => b.toString(16).padStart(2, '0')).join('');
      this.open(`https://meet.jit.si/EliteHomesUSA-${id}`);
    },
    joinByLink() { const url = window.prompt('Paste the meeting link (Zoom, Google Meet, Teams, Webex, Jitsi…):'); if (url && /^https:\/\//i.test(url.trim())) this.open(url.trim()); },
    pick(p) { if (p.name === 'Microsoft Teams') this.pickTeams(); else if (p.name === 'Cisco Webex' && this.webex.configured && !this.webex.connected) this.connectWebex(); else if (p.name === 'Zoom' && this.zoomOn) this.zoomNow(); else if (p.jitsi) this.startNow(); else if (p.url) this.open(p.url); },
    async connectWebex() {
      try { const j = await this.api('/api/v1/calendar-sync/webex/connect-url'); if (j.url) window.location.href = j.url; }
      catch (e) { this.note = 'Webex: ' + e.message; }
    },
    fmtDay(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); },
    async api(url, opts) { const r = await fetch(url, opts); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    /** Free Teams plan: one standing team link. Clicking opens it; with no link saved, an administrator pastes it once. */
    async pickTeams() {
      if (this.teamsLink) return this.open(this.teamsLink);
      this.teamsDlg = { url: '', busy: false, error: '' };
      this.$nextTick(() => this.$refs.teamsInput && this.$refs.teamsInput.focus());
    },
    async saveTeamsLink(url) {
      const d = this.teamsDlg; if (d) { d.busy = true; d.error = ''; }
      try { const j = await this.api('/api/v1/meetings/teams-link', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) }); this.teamsLink = j.url; this.teamsDlg = null; this.note = j.url ? 'Teams link saved. Choose Microsoft Teams as the meeting app when you schedule a meeting.' : 'Teams link removed.'; this.showTeams(); }
      catch (e) { if (d) { d.busy = false; d.error = e.message; } else this.note = 'Teams link not saved: ' + e.message; }
    },
    showTeams() {
      const t = this.platforms.find(p => p.name === 'Microsoft Teams');
      if (this.teamsLink) { t.badge = 'Free plan'; t.badgeClass = 'green'; t.note = 'Opens the team Teams meeting. Free plan (no paid Microsoft 365), so every Teams meeting uses this one standing link'; }
      else { t.badge = 'Set link'; t.badgeClass = ''; t.note = 'Click to save the team Teams meeting link (administrator). Free plan: one standing link for all Teams meetings'; }
    },
    async loadCaps() {
      this.caps = await loadCaps();
      const z = this.platforms.find(p => p.name === 'Zoom');
      // Google Meet links are made through the Google Calendar connection (Calendar page, Connect Google).
      let st = {};
      try { st = (await this.api('/api/v1/calendar-sync/status')).providers || {}; } catch (e) { st = {}; }
      this.meetOn = Boolean((st.google || {}).connected);
      // Webex meetings are made through the Webex connection (an administrator connects it once from the Webex tile).
      this.webex = st.webex || {};
      const wx = this.platforms.find(p => p.name === 'Cisco Webex');
      if (this.webex.problem) { wx.badge = 'Disconnected'; wx.badgeClass = 'red'; wx.note = 'Disconnected: ' + this.webex.problem.reason + ' Click to connect again (administrator).'; }
      else if (this.webex.connected) { wx.badge = 'Connected'; wx.badgeClass = 'green'; wx.note = 'Meetings you schedule here can get a Webex link' + (this.webex.account ? ' from ' + this.webex.account : ''); }
      else if (this.webex.configured) { wx.badge = 'Connect'; wx.badgeClass = ''; wx.note = 'Click to connect the team Webex account (administrator), so scheduled meetings get a Webex link'; }
      try { this.teamsLink = (await this.api('/api/v1/meetings/teams-link')).url || ''; } catch (e) { this.teamsLink = ''; }
      this.showTeams();
      let slack = {};
      try { slack = await this.api('/api/v1/meetings/slack'); } catch (e) { slack = {}; }
      const sl = this.platforms.find(p => p.name === 'Slack Huddles');
      if (slack.connected) { sl.badge = 'Connected'; sl.badgeClass = 'green'; sl.note = 'Opens Slack. New video meetings and ' + (slack.reminderMinutes || 15) + '-minute reminders are posted to ' + (slack.channel || '#meetings'); }
      else { sl.badge = ''; sl.badgeClass = ''; sl.note = 'Opens Slack. Meeting messages are off until an administrator connects a Slack channel'; }
      const gm = this.platforms.find(p => p.name === 'Google Meet');
      if ((st.google || {}).problem) { gm.badge = 'Disconnected'; gm.badgeClass = 'red'; gm.note = 'Disconnected: ' + st.google.problem.reason + ' Connect Google again on the Calendar page.'; }
      else if (this.meetOn) { gm.badge = 'Connected'; gm.note = 'Meetings you schedule here get a Google Meet link from the team Google Calendar'; }
      else { gm.badge = 'Team Gmail'; gm.note = 'Opens Google Meet. Connect Google Calendar on the Calendar page so scheduled meetings get a Meet link automatically'; }
      if (this.zoomOn) { z.badge = 'Connected'; z.badgeClass = 'green'; z.note = 'Starts a Zoom meeting on the company account'; this.loadRecs(); } else { z.note = 'Opens zoom.us. Sign in with the team Gmail (Sign in with Google).'; }
    },
    async loadRecs() { try { this.recs = (await this.api('/api/v1/meetings/zoom/recordings')).recordings || []; } catch (e) { this.znote = 'Zoom recordings: ' + e.message; } this.recsLoaded = true; },
    async zoomNow() {
      this.zbusy = true; this.znote = '';
      const w = window.open('', '_blank');
      try { const j = await this.api('/api/v1/meetings/zoom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic: 'HushHawk meeting' }) }); if (w) w.location.href = j.meeting.startUrl; else this.open(j.meeting.startUrl); this.znote = 'Zoom meeting started. Join link: ' + j.meeting.joinUrl; } catch (e) { if (w) w.close(); this.znote = 'Zoom: ' + e.message; }
      this.zbusy = false;
    },
    sentLine,
    // Zoom's connection is checked on the server; a broken one is shown on its tile as well as in the pop-up.
    onProblems(list) { const z = list.find(p => p.key === 'zoom'), t = this.platforms.find(p => p.name === 'Zoom'); if (z && t) { t.badge = 'Disconnected'; t.badgeClass = 'red'; t.note = 'Disconnected: ' + z.reason; } },
    async loadEvents() { const r = await fetch('/api/v1/calendar?include=canceled').catch(() => null); if (r && r.ok) this.events = (await r.json()).events || []; },
    async onSaved(ev, note) { this.form = null; this.note = note; await this.loadEvents(); this.selected = this.normalized.find(m => ev && m.id === ev.id) || this.selected; },
    statusOf(m) { return m.status === 'Canceled' ? { text: 'Canceled', cls: 'red' } : m.completed ? { text: 'Completed', cls: 'green' } : m.when >= this.startOfToday ? { text: 'Scheduled', cls: 'blue' } : { text: 'Held', cls: 'gray' }; },
    noticeLine(n) {
      const how = n.channel === 'notification' ? 'HushHawk notification' : n.channel === 'email' ? 'email' : 'text';
      return (n.channel === 'notification' ? 'Organizer ' + n.to : n.to || 'Participant') + ' by ' + how + ': ' + (n.status === 'SENT' ? 'sent' : 'not sent' + (n.error ? ' (' + n.error + ')' : ''));
    },
    askCancel(m) { this.selected = m; this.cx = { m, email: Boolean(m.contactEmail), text: Boolean(m.phone) && !m.contactEmail, reason: '', error: '' }; },
    async cancelMeeting() {
      const cx = this.cx, m = cx.m, channels = [cx.email && 'email', cx.text && 'text'].filter(Boolean);
      this.zbusy = true; cx.error = '';
      try {
        const r = await apiSend('/api/v1/calendar/events/' + m.id + '/cancel', 'POST', { channels, reason: cx.reason });
        this.cx = null; await this.loadEvents();
        this.selected = this.normalized.find(x => x.id === m.id) || null;
        this.note = 'Meeting canceled. ' + (r.notices || []).map(n => this.noticeLine(n)).join('. ') + '.' + outsideCopiesNote(r);
      } catch (e) { cx.error = 'Not canceled: ' + e.message; }
      this.zbusy = false;
    },
    async viewTranscript(r) { this.zbusy = true; try { this.transcript = await this.api('/api/v1/meetings/zoom/transcript?uuid=' + encodeURIComponent(r.uuid)); } catch (e) { this.znote = 'Transcript: ' + e.message; } this.zbusy = false; },
    async summarize(r) {
      this.zbusy = true; this.znote = 'HawkAI is reading the transcript…';
      try {
        this.summary = await this.api('/api/v1/meetings/zoom/summary', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uuid: r.uuid }) });
        const part = (this.summary.summary.split(/action items:?/i)[1] || '');
        this.actions = part.split(/\n/).map(l => l.replace(/^[\s*•\-\d.)]+/, '').trim()).filter(l => l && !/^none stated/i.test(l)).slice(0, 15);
        this.znote = '';
      } catch (e) { this.znote = 'Summary: ' + e.message; }
      this.zbusy = false;
    },
    async followUpTask(m) {
      if (!m) return;
      this.zbusy = true;
      try {
        const due = new Date(m.when.getTime() + 864e5).toISOString().slice(0, 10);
        await this.api('/api/v1/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: ('Follow up: ' + m.title).slice(0, 200), category: 'Meeting', priority: 'Medium', dueDate: due, deal: m.address || '' }) });
        this.znote = 'Follow-up task created for "' + m.title + '" (due ' + due + ').';
      } catch (e) { this.znote = 'Task not created: ' + e.message; }
      this.zbusy = false;
    },
    downloadIcs(m) {
      if (!m) return;
      const t = String(m.time || '').match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
      let h = t ? Number(t[1]) : 10; const min = t ? Number(t[2]) : 0;
      if (t && t[3]) h = (h % 12) + (/pm/i.test(t[3]) ? 12 : 0);
      const start = new Date(m.date + 'T00:00:00'); start.setHours(h, min, 0, 0);
      const end = new Date(start.getTime() + 3600e3);
      const z = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const esc = v => String(v || '').replace(/[\\;,]/g, x => '\\' + x).replace(/\n/g, '\\n');
      const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HushHawk//Meetings//EN', 'BEGIN:VEVENT', 'UID:hh-' + m.id + '@hushhawk', 'DTSTAMP:' + z(new Date()), 'DTSTART:' + z(start), 'DTEND:' + z(end),
        'SUMMARY:' + esc(m.title), 'LOCATION:' + esc(m.link || m.address), 'DESCRIPTION:' + esc(m.notes), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
      a.download = (m.title || 'meeting').replace(/[^\w -]/g, '').slice(0, 60) + '.ics';
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    async createTasks() {
      if (!window.confirm('Create ' + this.actions.length + ' tasks from "' + (this.summary ? this.summary.topic : 'this meeting') + '"?')) return;
      this.zbusy = true; let n = 0;
      for (const a of this.actions) { try { await this.api('/api/v1/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: a.slice(0, 200), category: 'Meeting', priority: 'Medium' }) }); n++; } catch (e) { this.znote = 'Stopped: ' + e.message; break; } }
      if (n) this.znote = n + ' task' + (n === 1 ? '' : 's') + ' created.';
      this.zbusy = false;
    }
  }
};
</script>

<style scoped>
.tm-back { position: fixed; inset: 0; z-index: 9990; display: flex; align-items: flex-start; justify-content: center; padding: 12vh 14px; background: rgba(0, 8, 20, .72); overflow: auto; }
.tm-dlg { width: min(520px, 100%); display: flex; flex-direction: column; gap: 12px; }
.tm-dlg .cx-head p { margin: 2px 0 0; font-size: 12px; opacity: .75; }
.tm-steps { margin: 0; padding-left: 20px; display: grid; gap: 4px; font-size: 13.5px; line-height: 1.5; }
.tm-steps a { color: var(--gold, #d6b25e); }
.tm-dlg input { width: 100%; min-width: 0; }
.tm-info { margin: 0; display: flex; gap: 8px; align-items: flex-start; font-size: 12.5px; line-height: 1.5; padding: 10px 12px; border-radius: 10px; background: rgba(214, 178, 94, .08); border: 1px solid rgba(214, 178, 94, .28); }
.tm-info :deep(svg) { flex: none; margin-top: 2px; }
.tm-err { margin: 0; font-size: 13px; color: #ff8a8a; }
.tm-btns { display: flex; justify-content: flex-end; gap: 8px; }
.vm-detail-head .cx-chip { flex: none; white-space: nowrap; border-radius: 99px; height: auto; align-self: flex-start; }
.vm-said { margin: 0; padding: 9px 13px; border-radius: 10px; border: 1px solid rgba(233, 196, 106, .45); background: rgba(233, 196, 106, .1); color: #f6dc95; font-size: 13.5px; overflow-wrap: anywhere; }
.vm-title { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 18px; }
.vm-cam { font-size: 44px; line-height: 1; }
.vm-title-text h1 { margin: 0; font-size: 32px; font-weight: 800; color: #fff; } .vm-title-text p { margin: 0; font-size: 16px; font-weight: 700; color: #dbe5f5; }
.vm-divider { width: 2px; align-self: stretch; background: linear-gradient(180deg, transparent, #f1c75b, transparent); }
.vm-sub { font-size: 18px; color: #fff; font-weight: 600; flex: 1; min-width: 200px; }
.vm-actions { display: flex; gap: 10px; flex-wrap: wrap; }
.vm-platforms { display: grid; grid-template-columns: repeat(9, minmax(0, 1fr)); gap: 10px; }
.vm-platform { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 92px; border-radius: 12px; border: 1px solid #c9d5e8; background: #f7f9fd; color: #0c1a33; cursor: pointer; font: 800 14px/1.15 'Inter', Arial, sans-serif; text-align: center; padding: 8px; }
.vm-platform.primary { border: 2px solid #f1c75b; background: #0d1f3f; color: #fff; box-shadow: 0 0 14px rgba(241, 199, 91, .35); }
.vm-platform.dark { background: linear-gradient(180deg, #123a73, #0b2550); color: #fff; border-color: #3e84de; }
.vm-p-ico { font-size: 28px; line-height: 1; }
.vm-badge { padding: 2px 9px; border-radius: 999px; font-size: 10.5px; font-weight: 800; }
.vm-badge.gold { background: #f1c75b; color: #1a1407; } .vm-badge.green { background: #1d9a55; color: #fff; } .vm-badge.blue { background: #2a6fc9; color: #fff; } .vm-badge.red { background: #c0392b; color: #fff; } .vm-badge.gray { background: #5b6678; color: #fff; }
.vm-tabs { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.vm-tabs button { flex: 1; min-width: 160px; padding: 11px 14px; border-radius: 10px; border: 1px solid rgba(64, 140, 230, .55); background: #0b1d3d; color: #fff; font: 800 15px 'Inter', Arial, sans-serif; cursor: pointer; }
.vm-tabs button.on { background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; border-color: #f1c75b; }
.vm-sync { border: 0; cursor: pointer; font-family: inherit; display: inline-flex; align-items: center; gap: 6px; padding: 10px 14px; border-radius: 10px; background: #f7f9fd; color: #0c1a33; font-weight: 700; font-size: 13px; }
.vm-main { grid-template-columns: minmax(0, 2.1fr) minmax(300px, 1fr); align-items: start; }
/* Upcoming Meetings fits its rows and scrolls inside only past about ten (Dec 24 notes, item 27). */
.vm-main > .cx-panel > .cx-table-wrap { max-height: 470px; overflow: auto; } .vm-main > .cx-panel > .cx-table-wrap thead th { position: sticky; top: 0; z-index: 1; }
.vm-acts { white-space: nowrap; } .vm-acts .cx-btn + .cx-btn { margin-left: 4px; } .vm-ico { padding: 4px 7px; }
.vm-cancel { color: #ffd2cc; background: rgba(160, 52, 44, .55); border-color: rgba(214, 92, 80, .6); } .vm-cancel:hover:not(:disabled) { background: rgba(176, 58, 48, .75); }
.vm-canceled { margin: 6px 0 2px; padding: 8px 10px; border: 1px solid rgba(180, 35, 24, .3); border-radius: 8px; font-size: 12.5px; } .vm-canceled p { margin: 0 0 4px; } .vm-canceled ul { margin: 0 0 4px; padding-left: 18px; }
.vm-tell { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 8px 10px; border: 1px solid rgba(148, 170, 205, .3); border-radius: 8px; font-size: 13px; } .vm-tell label.off { opacity: .55; }
.cx-panel.light { background: #f7f9fd; border-color: #c9d5e8; color: #13213a; }
.cx-panel.light .cx-head h3 { color: #0c1a33; } .cx-panel.light .cx-empty { color: #4a5a75; border-color: #b9c7dd; } .cx-panel.light .cx-list li { color: #13213a; }
.cx-panel.light .cx-tabs button { background: #e9eef7; color: #13213a; border-color: #c9d5e8; } .cx-panel.light .cx-tabs button.on { background: linear-gradient(180deg, #f8d66c, #dfa835); }
.vm-range { padding: 5px 10px; border-radius: 8px; background: #fff; border: 1px solid #c9d5e8; font-size: 12.5px; font-weight: 700; }
.vm-pill { padding: 3px 10px; border-radius: 999px; background: #dcebfb; color: #0c3a73; font-size: 12px; font-weight: 700; }
.cx-table tr.sel td { background: #fff4cf; }
.vm-right { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
/* Today's Schedule: time-slot cards side by side, wrapping to a new row only when needed (Dec 24 notes, item 28). */
.vm-today { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 8px; }
.vm-today button { display: flex; flex-direction: column; gap: 3px; width: 100%; height: 100%; padding: 7px 9px; border: 1px solid rgba(29, 154, 85, .35); border-left: 4px solid #1d9a55; border-radius: 8px; background: rgba(29, 154, 85, .06); color: inherit; text-align: left; cursor: pointer; font: inherit; }
.vm-today button.sel, .vm-today button:hover { border-color: #1d9a55; background: rgba(29, 154, 85, .14); }
.vm-slot { font-size: 13px; } .vm-slot-t { display: flex; gap: 5px; align-items: center; font-size: 12.5px; font-weight: 600; line-height: 1.25; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; } .vm-today small { font-size: 11px; opacity: .7; }
.vm-detail-head { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 8px; } .vm-detail-head b { display: block; font-size: 16px; } .vm-detail-head small { color: #4a5a75; }
.vm-detail { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 5px; font-size: 13px; }
.vm-detail li { display: grid; grid-template-columns: 130px 1fr; gap: 8px; }
.vm-detail-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.vm-bottom { grid-template-columns: 1fr 1.1fr 1fr; }
.vm-history li { display: grid; grid-template-columns: 110px 1fr auto; gap: 8px; }
.vm-hawk { width: 34px; height: 34px; }
@media (max-width: 1300px) { .vm-platforms { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.cx-head-right .cx-chip { white-space: normal; text-align: center; line-height: 1.2; }
.vm-modal { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; background: rgba(3, 10, 24, .65); backdrop-filter: blur(3px); }
.vm-form { width: 460px; max-height: 90vh; overflow: auto; display: flex; flex-direction: column; gap: 10px; } .vm-form.wide { width: min(780px, 92vw); } .vm-two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.vm-transcript, .vm-summary pre { margin: 0; white-space: pre-wrap; font: 13px/1.5 'Inter', sans-serif; color: #13213a; background: #fff; border-radius: 10px; padding: 12px; max-height: 60vh; overflow: auto; }
.vm-summary { display: flex; flex-direction: column; gap: 4px; } .vm-summary pre { max-height: 260px; border: 1px solid #dde5f1; }
.vm-racts { display: flex; gap: 6px; flex-wrap: wrap; } .vm-note { margin: 8px 0 0; font-size: 12.5px; color: #6b4f0e; word-break: break-all; }
.vm-settings dl { display: grid; grid-template-columns: 130px 1fr; gap: 8px 12px; margin: 0 0 10px; color: #13213a; font-size: 13.5px; } .vm-settings dt { font-weight: 800; } .vm-settings dd { margin: 0; }
.vm-devs { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; margin: 8px 0; font-size: 12.5px; } .vm-full { margin-top: 8px; }
.vm-plat { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.vm-today .pv-logo { margin: 0 2px 0 0; vertical-align: -2px; }
.vm-p-ico { background: none !important; box-shadow: none !important; }
</style>
