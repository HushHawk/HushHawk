<template>
  <div class="cx-page cdash">
    <!-- Live line: what is arriving from Podio and when this page last changed -->
    <!-- The top KPI strip was removed (Dec 24 notes, item 3); its pages stay reachable from the panels and the menu. -->
    <Teleport defer to="#hh-live-slot"><button class="cd-livechip" :class="{ off: live && !live.ok }" :disabled="refreshing" :title="(live && !live.ok ? 'Reconnecting… ' : 'Live · ') + liveText + (refreshNote ? ' · ' + refreshNote : '') + ' · Click to read Podio now'" @click="refreshNow"><span class="cd-live-dot" :class="{ off: live && !live.ok }"></span><b>{{ refreshing ? 'Refreshing' : live && !live.ok ? 'Reconnecting' : 'Live' }}</b><HhIcon name="refresh" :class="{ spin: refreshing }" /></button></Teleport>

    <div class="cx-row cd-row1">
      <!-- Work these first -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cd-flame" aria-hidden="true"><svg viewBox="0 0 100 120" width="62" height="74"><defs>
          <radialGradient id="cdFo" cx="50%" cy="82%" r="78%"><stop offset="0" stop-color="#ffd23a" /><stop offset=".45" stop-color="#ff7a00" /><stop offset=".8" stop-color="#ff3200" /><stop offset="1" stop-color="#b3120a" /></radialGradient>
          <radialGradient id="cdFm" cx="50%" cy="85%" r="70%"><stop offset="0" stop-color="#fff3a0" /><stop offset=".5" stop-color="#ffc300" /><stop offset="1" stop-color="#ff8a00" /></radialGradient>
          <radialGradient id="cdFc" cx="50%" cy="80%" r="60%"><stop offset="0" stop-color="#ffffff" /><stop offset=".6" stop-color="#fffbe0" /><stop offset="1" stop-color="#ffe36a" /></radialGradient></defs>
          <path d="M50 4c6 18 30 30 33 58 3 30-15 54-33 54S14 96 17 68c2-16 10-24 13-38 6 11 9 16 14 19-2-16 0-32 6-45z" fill="url(#cdFo)" />
          <path d="M66 40c8 10 14 20 13 34-1 10-5 18-12 23 4-10 3-19-1-28z" fill="#ffb020" opacity=".85" />
          <path d="M51 36c4 13 20 21 21 40 1 21-10 34-22 34S27 98 28 80c1-11 7-16 9-26 4 7 6 10 10 12-1-11 0-21 4-30z" fill="url(#cdFm)" />
          <path d="M50 66c3 9 12 13 12 25 0 11-6 17-12 17s-12-6-11-15c1-6 4-9 5-14 2 4 3 5 5 6 0-7 0-13 1-19z" fill="url(#cdFc)" />
          <path d="M37 30c-6 10-10 18-10 30" stroke="#fff6c0" stroke-width="3" stroke-linecap="round" fill="none" opacity=".55" /></svg></span><div><h3>Work These First</h3><p>High-priority leads that need your attention now.</p></div></div>
        <div class="cd-tabs4">
          <button class="cx-btn red" :class="{ sel: workTab === 'act' }" @click="workTab = 'act'"><HhIcon name="flame" /> Act Now ({{ d.work.counts.actNow || 0 }})</button>
          <button class="cx-btn" :class="{ sel: workTab === 'new' }" @click="workTab = 'new'"><span class="cx-up"><HhIcon name="plus" /></span> New Leads ({{ d.work.counts.newLeads || 0 }})</button>
          <button class="cx-btn" @click="go('/follow-ups')"><HhIcon name="refresh" /> Follow-Ups ({{ d.work.counts.followUps || 0 }})</button>
          <button class="cx-btn" :class="{ sel: workTab === 'docs' }" @click="workTab = 'docs'"><HhIcon name="file" /> Generate Documents</button>
        </div>
        <GenerateDocuments v-if="workTab === 'docs'" :start="docAsk" />
        <div v-else-if="workRows.length" class="cx-table-wrap">
          <table class="cx-table cd-fixed">
            <colgroup><col style="width:9%"><col style="width:12%"><col style="width:16%"><col style="width:12%"><col style="width:16%"><col style="width:17%"><col style="width:8%"><col style="width:10%"></colgroup>
            <thead><tr><th title="Priority"><span class="cd-th-l">Priority</span><span class="cd-th-s">Pri.</span></th><th>Source</th><th>Lead / Property</th><th>Owner</th><th title="Signal / Reason"><span class="cd-th-l">Signal / Reason</span><span class="cd-th-s">Signal</span></th><th title="Next Action"><span class="cd-th-l">Next Action</span><span class="cd-th-s">Action</span></th><th title="Assigned"><span class="cd-th-l">Assigned</span><span class="cd-th-s">Who</span></th><th title="Mark it done"><span class="cd-th-l">Complete</span><span class="cd-th-s">Done</span></th></tr></thead>
            <tbody>
              <tr v-for="w in workShown" :key="w.id">
                <td><span class="cx-chip" :class="prioClass(w.priority)">{{ w.priority }}</span></td>
                <td><span class="cd-src"><HhIcon :name="srcIcon(w.source)" class="cd-src-ico" /> {{ shortSrc(w.source) }}</span></td>
                <td class="cd-ellip"><a class="cd-lead" :href="'/seller-leads?lead=' + encodeURIComponent(w.id)" :title="'Open ' + w.lead" @click="go('/seller-leads?lead=' + encodeURIComponent(w.id), $event)">{{ w.lead }}</a></td>
                <td class="cd-ellip">{{ w.owner }}</td>
                <td><span class="cx-chip pink">{{ w.signals.length ? w.signals.slice(0, 2).join(' + ') : 'New lead' }}</span></td>
                <td><button class="cx-btn gold sm" :title="actionTitle(w)" @click="doAction(w)"><HhIcon :name="actIcon(w.nextAction)" /> {{ w.nextAction }}</button></td>
                <td><span class="cd-av" :title="assignee(w) || 'Unassigned'">{{ initials(assignee(w)) }}</span></td>
                <td><button class="cd-done" :disabled="completing === w.id" :title="'Mark ' + w.lead + ' complete. It leaves this list and stays in the history.'" :aria-label="'Complete ' + w.lead" @click="complete(w)"><HhIcon name="check" /></button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'Nothing waiting here right now.' : 'Loading…' }}</div>
        <p v-if="workNote" class="cd-worknote" role="status">{{ workNote.text }} <button v-if="workNote.undo" class="cx-link" @click="reopen(workNote.undo)">Undo</button></p>
        <div v-if="workTab !== 'docs'" class="cd-more"><button class="cx-link" @click="openHistory"><HhIcon name="clock" /> Completed (last 30 days)</button><template v-if="workRows.length > 5"><button class="cx-link" @click="workAll = !workAll">{{ workAll ? 'Show fewer' : `View All (${workRows.length})` }}</button><button class="cx-link" @click="go('/seller-leads')">Open Seller Leads</button></template></div>
      </div>

      <!-- Deals in progress -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cd-badge gold" aria-hidden="true"><HhIcon name="handshake" /></span><div><h3>Deals in Progress</h3><p>Track every active deal from contract to closing.</p></div></div>
        <div class="cd-deal-tiles">
          <button class="cd-dt total" title="Every property under contract right now, in every stage" @click="go('/title-escrow?show=all')"><span><HhIcon name="handshake" /></span><b>{{ d.deals.counts.totalUnderContract || 0 }}</b><small>Total Under Contract</small></button>
          <button class="cd-dt green" title="Open Title &amp; Escrow" @click="go('/title-escrow')"><span><HhIcon name="folderOpen" /></span><b>{{ d.deals.counts.inEscrow || 0 }}</b><small>In Escrow</small></button>
          <button class="cd-dt blue" title="Open Dispositions" @click="go('/dispositions')"><span><HhIcon name="landmark" /></span><b>{{ d.deals.counts.inTitle || 0 }}</b><small>Dispositions</small></button>
          <button class="cd-dt gold" title="Open Contracts" @click="go('/contracts')"><span><HhIcon name="file" /></span><b>{{ d.deals.counts.underContract || 0 }}</b><small>Under Contract</small></button>
          <button class="cd-dt purple" title="Open Title &amp; Escrow, closing in 30 days" @click="go('/title-escrow?show=soon')"><span><HhIcon name="calendar" /></span><b>{{ d.deals.counts.closingSoon || 0 }}</b><small>Closing Soon (≤ 30 Days)</small></button>
          <button class="cd-dt red" title="Open Acquisitions" @click="go('/acquisitions')"><span><HhIcon name="alert" /></span><b>{{ d.deals.counts.stalled || 0 }}</b><small>Stalled</small></button>
        </div>
        <div v-if="d.deals.rows.length" class="cx-table-wrap cd-scroll cd-deals-scroll">
          <table class="cx-table cd-fixed2 cd-deals-table">
            <colgroup><col style="width:27%"><col style="width:17%"><col style="width:38%"><col style="width:18%"></colgroup>
            <thead><tr><th>Property / Deal</th><th>Status</th><th>Deal Progress (Milestones)</th><th>Target Close</th></tr></thead>
            <tbody>
              <tr v-for="r in d.deals.rows" :key="r.id" class="cd-rowlink" title="Open this deal" @click="go('/acquisitions?deal=' + encodeURIComponent(r.id))">
                <td><div class="cd-prop"><span class="cd-thumb"><HhIcon name="home" /></span><div><b>{{ r.address }}</b><small class="cx-muted">{{ r.city || 'Jacksonville, FL' }}</small></div></div></td>
                <td><span class="cx-chip" :class="stageClass(r.status)" @click.stop="r.status === 'In Escrow' && go('/title-escrow?deal=' + encodeURIComponent(r.id))">{{ r.status }}</span></td>
                <td>
                  <div class="cd-steps">
                    <span v-for="(s, i) in r.steps" :key="s.name" class="cd-step" :class="{ done: s.done }"><i></i><small>{{ s.name }}</small><em v-if="i < r.steps.length - 1" :class="{ done: s.done && r.steps[i + 1].done }"></em></span>
                  </div>
                </td>
                <td class="cd-nowrap"><HhIcon name="calendar" /> {{ r.targetClose ? date(r.targetClose) : 'Not set' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'No deals under contract yet.' : 'Loading…' }}</div>
      </div>
    </div>

    <div class="cx-row cd-row2">
      <!-- Messages & Calls (Dec 24 notes, item 8, Option A): pick a channel, then a mailbox. Each count opens that exact filtered list. -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cd-badge gold" aria-hidden="true"><HhIcon name="message" /></span><div><h3>Messages &amp; Calls</h3><p>Choose a channel, then open a mailbox.</p></div></div>
        <div class="cd-mq-tabs">
          <button :class="{ on: msgTab === 'email' }" @click="msgTab = 'email'"><HhIcon name="mail" /> Email · {{ q.emailUnread }} unread</button>
          <button :class="{ on: msgTab === 'text' }" @click="msgTab = 'text'"><HhIcon name="message" /> Texts · {{ q.text.unread }} unread</button>
          <button :class="{ on: msgTab === 'calls' }" @click="msgTab = 'calls'"><HhIcon name="phone" /> {{ q.calls.missed }} missed call{{ q.calls.missed === 1 ? '' : 's' }}</button>
          <button :class="{ on: msgTab === 'social' }" @click="msgTab = 'social'"><HhIcon name="users" /> Social · {{ q.social.unread }} unread</button>
        </div>
        <div class="cd-mq-wrap">
          <table class="cd-mq">
            <thead><tr><th>{{ msgTab === 'email' ? 'Mailbox' : msgTab === 'calls' ? 'Line' : msgTab === 'text' ? 'Number' : 'Account' }}</th><th>{{ msgTab === 'calls' ? 'Missed' : 'Unread' }}</th><th v-if="msgTab !== 'calls'">Needs a reply</th><th>Action</th></tr></thead>
            <tbody>
              <tr v-for="r in mqRows" :key="r.key">
                <td><span class="cd-mq-ico"><HhIcon :name="r.icon" /></span><span class="cd-mq-name"><b>{{ r.name }}</b><small v-if="r.sub">{{ r.sub }}</small></span></td>
                <td><button class="cd-mq-n blue" :class="{ zero: !r.unread }" :title="'Open ' + (msgTab === 'calls' ? 'missed calls' : 'unread messages') + ' in ' + r.name" @click="go(r.unreadLink)">{{ r.unread }}</button></td>
                <td v-if="msgTab !== 'calls'"><button class="cd-mq-n" :class="r.needsReply ? 'red' : 'green'" :title="r.needsReply ? 'Open the ones waiting on us' : 'Nothing waiting on us'" @click="go(r.replyLink)">{{ r.needsReply || '' }}<HhIcon v-if="!r.needsReply" name="check" /></button></td>
                <td><button class="cx-btn gold sm" @click="go(r.openLink)">{{ msgTab === 'calls' ? 'Open calls' : 'Open mailbox' }}</button></td>
              </tr>
              <tr v-if="!mqRows.length"><td colspan="4" class="cx-muted">{{ loaded ? 'Nothing here yet.' : 'Loading…' }}</td></tr>
            </tbody>
          </table>
        </div>
        <small class="cd-mq-note">{{ msgTab === 'calls' ? 'Missed calls open only missed and unanswered calls.' : 'Unread and Needs a reply are separate lists; one message can be in both. Red turns green once answered, and every message stays in the full log.' }}</small>
      </div>

      <!-- live data -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cd-badge gold" aria-hidden="true"><HhIcon name="radar" /></span><div><h3>Live Data</h3><p>New property records and signals as they hit the system.</p></div></div>
        <div class="cd-pills">
          <button class="cd-cat" :class="{ on: liveFilter === '' }" title="Open every live record in County Data" @click="openLive()"><HhIcon name="activity" /><span>All<b>{{ d.liveData.total }}</b></span></button>
          <button v-for="c in liveCatsShown" :key="c.key" class="cd-cat" :class="{ on: liveFilter === c.key, empty: !c.count }" :title="'Open ' + c.name + ' records in County Data'" @click="openLive(c)"><HhIcon :name="c.icon" /><span>{{ c.name }}<b>{{ c.count }}</b></span></button>
        </div>
        <div v-if="liveRows.length" class="cx-table-wrap cd-scroll short">
          <table class="cx-table cd-fixed2">
            <colgroup><col style="width:66%"><col style="width:34%"></colgroup>
            <thead><tr><th>Fresh Records Feed (Latest)</th><th>Date / Time</th></tr></thead>
            <tbody><tr v-for="(r, i) in liveRows" :key="i" class="cd-rowlink" :title="r.id ? 'Open this property' : ''" @click="r.id && go('/properties?id=' + r.id)"><td><span class="cd-feed"><HhIcon :name="catIcon(r.label)" /><span><b>{{ r.label }}</b> – {{ r.address }}{{ r.city ? ', ' + r.city : '' }}</span></span></td><td class="cx-muted cd-nowrap" :title="dateTime(r.at)">{{ shortTime(r.at) }}</td></tr></tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ loaded ? (liveFilter ? 'No records in this category yet.' : 'No recorded signals yet.') : 'Loading…' }}</div>
        <button class="cx-btn block cd-open" @click="openLive()"><HhIcon name="clipboard" /> View All Live Records ({{ d.liveData.total }}) <HhIcon name="arrowRight" /></button>
      </div>

      <!-- hawk radar -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cd-radar" aria-hidden="true"></span><div><h3>HawkRadar</h3><p>Discover opportunities through connected data and AI.</p></div></div>
        <div class="cd-radar-tiles">
          <div><span class="cx-down"><HhIcon name="flag" /></span><b>{{ d.radar.highPriority }}</b><small>High Priority</small></div>
          <div><span class="cx-up"><HhIcon name="signal" /></span><b>{{ d.radar.multipleSignals }}</b><small>Multiple Signals</small></div>
          <div><span style="color:#4fa3e0"><HhIcon name="target" /></span><b>{{ d.radar.newMatches }}</b><small>New Matches</small></div>
        </div>
        <div class="cd-radar-filters">
          <label><span>Sort</span><select v-model="rSort" class="cx-input"><option value="score">Highest Score</option><option value="signals">Most Signals</option><option value="address">Address A–Z</option></select></label>
          <label><span>Signal</span><select v-model="rSignal" class="cx-input"><option value="">All Signals</option><option v-for="s in radarSignals" :key="s">{{ s }}</option></select></label>
          <label><span>County</span><select v-model="rCounty" class="cx-input"><option value="">All Counties</option><option v-for="c in radarCounties" :key="c">{{ c }}</option></select></label>
        </div>
        <div v-if="radarRows.length" class="cx-table-wrap cd-scroll short">
          <table class="cx-table cd-fixed2">
            <colgroup><col style="width:36%"><col style="width:33%"><col style="width:13%"><col style="width:18%"></colgroup>
            <thead><tr><th>Matched Property</th><th>Key Signals (Why It Matched)</th><th title="60 + 12 for each recorded signal, capped at 99">Score</th><th></th></tr></thead>
            <tbody>
              <tr v-for="r in radarRows" :key="r.id">
                <td><div class="cd-prop"><span class="cd-thumb sm"><HhIcon name="home" /></span><div><b>{{ r.address }}</b><small class="cx-muted">{{ r.city }}</small></div></div></td>
                <td><span v-for="s in r.signals.slice(0, 3)" :key="s" class="cx-chip pink cd-sig">{{ s }}</span></td>
                <td><span class="cx-chip green">{{ r.score }}</span></td>
                <td><button class="cx-btn gold sm" title="Review this property" @click="go('/properties?id=' + encodeURIComponent(r.id))"><HhIcon name="search" /> Review</button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'No matched properties for this filter.' : 'Loading…' }}</div>
        <button class="cx-btn block cd-open" @click="go('/county-data')"><HhIcon name="barChart" /> View All Matches ({{ d.radar.total }}) <HhIcon name="arrowRight" /></button>
      </div>
    </div>
    <!-- newest activity from Podio: folded by default so the dashboard fits on one screen -->
    <button class="cd-feed-toggle" :aria-expanded="feedOpen ? 'true' : 'false'" @click="feedOpen = !feedOpen"><HhIcon :name="feedOpen ? 'chevronUp' : 'chevronDown'" /> {{ feedOpen ? 'Hide' : 'Show' }} latest messages and newest leads</button>
    <div v-if="feedOpen" class="cd-row-feed">
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="messages" /></span><div><h3>Latest Messages</h3><p>Emails, texts and calls as they arrive from Podio.</p></div></div>
        <div v-if="recentMsgs.length" class="cd-feedlist">
          <button v-for="m in recentMsgs" :key="m.id" :class="{ fresh: m.unread }" @click="go('/communications?thread=' + encodeURIComponent(m.threadId))">
            <HhIcon :name="{ Email: 'mail', Text: 'message', Call: 'phone' }[m.kind] || 'mail'" />
            <span><b>{{ m.contact }}</b><small>{{ m.incoming ? 'Received' : 'Sent' }} · {{ m.text || m.kind }}</small></span>
            <em :title="ago(m.at)">{{ fullWhen(m.at) }}<i v-if="m.files">{{ m.files }} file{{ m.files === 1 ? '' : 's' }}</i></em>
          </button>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'No messages yet.' : 'Loading…' }}</div>
      </div>
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3>Newest Leads</h3><p>The latest seller leads and where each one stands.</p></div></div>
        <div v-if="newestLeads.length" class="cd-feedlist">
          <button v-for="l in newestLeads" :key="l.id" @click="go('/seller-leads?lead=' + encodeURIComponent(l.id))">
            <HhIcon :name="srcIcon(l.source)" />
            <span><b>{{ l.owner }}</b><small>{{ shortSrc(l.source) }}<template v-if="l.lead && l.lead !== '—'"> · {{ l.lead }}</template></small></span>
            <em :title="ago(l.createdAt)">{{ fullWhen(l.createdAt) }}<i>{{ stageName(l.status) }}</i></em>
          </button>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'No seller leads yet.' : 'Loading…' }}</div>
      </div>
    </div>
    <p v-if="error" class="cx-muted">{{ error }}</p>

    <Teleport to="body"><div v-if="history" class="cd-hist-bg" @click.self="history = null"><div class="cx-panel cd-hist" role="dialog" aria-label="Completed in the last 30 days">
      <div class="cx-head"><span class="cx-ico"><HhIcon name="clock" /></span><div><h3>Completed (last 30 days)</h3><p>Who signed off each item, and when.</p></div><button class="cx-btn sm cd-hist-x" title="Close" @click="history = null"><HhIcon name="x" /></button></div>
      <div v-if="history.length" class="cd-hist-list">
        <table class="cx-table"><thead><tr><th>Lead / Property</th><th>Owner</th><th>Signed off by</th><th>When</th><th></th></tr></thead>
          <tbody><tr v-for="h in history" :key="h.id + h.at"><td>{{ h.lead || h.id }}</td><td>{{ h.owner || '—' }}</td><td>{{ h.by }}</td><td class="cd-nowrap">{{ dateTime(h.at) }}</td><td><button class="cx-link" @click="reopen(h.id)">Reopen</button></td></tr></tbody></table>
      </div>
      <div v-else class="cx-empty">Nothing completed in the last 30 days.</div>
    </div></div></Teleport>
  </div>
</template>

<script>
import { onLive } from '@/extensions/elements/element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/live.js';
import { dial } from '@/extensions/elements/element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/dial.js';
import { when } from '@/_front/helpers/when.js';
import GenerateDocuments from './GenerateDocuments.vue';
const EMPTY = { kpis: {}, work: { counts: {}, rows: [] }, deals: { counts: {}, rows: [] }, messages: { email: {}, text: {}, calls: {}, total: 0 }, liveData: { total: 0, byPillar: [], feed: [] }, radar: { rows: [], total: 0 } };
export default {
  name: 'ClientDashboard',
  components: { GenerateDocuments },
  emits: ['navigate'],
  data() { return { d: EMPTY, loaded: false, error: '', workTab: 'act', liveFilter: '', msgTab: 'email', leads: {}, docAsk: '', completing: '', workNote: null, history: null, rSort: 'score', rSignal: '', rCounty: '', workAll: false, feedOpen: false, live: null, refreshing: false, refreshNote: '', changedAt: 0, now: Date.now() }; },
  computed: {
    q() { const x = (this.d.messages || {}).queue || {}; return { mailboxes: x.mailboxes || [], emailUnread: x.emailUnread || 0, emailNeedsReply: x.emailNeedsReply || 0, text: x.text || { unread: 0, needsReply: 0 }, calls: x.calls || { missed: 0 }, social: x.social || { unread: 0, needsReply: 0 } }; },
    // One row per mailbox (email), or one row for texts, calls and social. Each number opens the same filter in Communications.
    mqRows() {
      const C = (ch, extra) => '/communications?channel=' + ch + extra;
      if (this.msgTab === 'email') return this.q.mailboxes.map(m => { const mb = '&mailbox=' + encodeURIComponent(m.addr || '_none');
        return { key: m.addr || '_none', name: m.name, sub: m.addr && m.addr !== m.name ? m.addr : '', icon: this.mailIcon(m.name), unread: m.unread, needsReply: m.needsReply, unreadLink: C('Email', mb + '&status=Unread'), replyLink: C('Email', mb + '&status=' + encodeURIComponent('Awaiting Response')), openLink: C('Email', mb) }; });
      if (this.msgTab === 'text') return [{ key: 'text', name: 'All text numbers', sub: 'smrtPhone through Podio', icon: 'message', unread: this.q.text.unread, needsReply: this.q.text.needsReply, unreadLink: C('Text', '&status=Unread'), replyLink: C('Text', '&status=' + encodeURIComponent('Awaiting Response')), openLink: C('Text', '') }];
      if (this.msgTab === 'calls') return [{ key: 'calls', name: 'All call lines', sub: 'smrtPhone', icon: 'phone', unread: this.q.calls.missed, unreadLink: C('Calls', '&only=missed'), openLink: C('Calls', '') }];
      return [{ key: 'social', name: 'Facebook, Instagram and WhatsApp', sub: '', icon: 'users', unread: this.q.social.unread, needsReply: this.q.social.needsReply, unreadLink: '/communications?status=Unread&channel=Social', replyLink: '/communications?channel=Social&status=' + encodeURIComponent('Awaiting Response'), openLink: '/communications?channel=Social' }];
    },
    recentMsgs() { return ((this.d.messages || {}).recent || []).slice(0, 8); },
    newestLeads() { return (this.d.work.rows || []).slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 8); },
    liveText() {
      if (!this.live) return 'Connecting…';
      const p = this.live.podio || {}, parts = [];
      if (this.changedAt) parts.push('Updated ' + this.ago(this.changedAt));
      if (p.lastSyncAt) parts.push((p.ok === false ? 'Podio sync failed ' : 'Podio checked ') + this.ago(p.lastSyncAt));
      return parts.join(' · ');
    },
    kpis() {
      const k = this.d.kpis || {}; const v = x => (x === undefined || x === null ? '—' : x);
      return [
        { label: 'Total Properties', tone: 'gold', value: v(k.totalProperties), icon: 'home', path: '/properties' },
        { label: 'Active Deals', tone: 'green', value: v(k.activeDeals), icon: 'upload', path: '/acquisitions' },
        { label: 'Under Contract', tone: 'gold', value: v(k.underContract), icon: 'handshake', path: '/contracts' },
        { label: 'In Escrow', tone: 'blue', value: v(k.inEscrow), icon: 'edit', path: '/contracts' },
        { label: 'Dispositions', tone: 'purple', value: v(k.inTitle), icon: 'folderOpen', path: '/dispositions' },
        { label: 'Closing (30 Days)', tone: 'green', value: v(k.closing30), icon: 'checkCircle', path: '/contracts', note: (k.closing30By || []).map(x => `${x.count} in ${x.name}`).join(', '), help: 'Open deals with a closing date in the next 30 days. Each one is also counted in the stage named here.' },
        { label: 'Total Value', tone: 'gold', value: k.totalValue != null ? this.money(k.totalValue) : '—', icon: 'barChart', path: '/properties' },
        { label: 'Total Equity', tone: 'gold', value: k.totalEquity != null ? this.money(k.totalEquity) : 'Not set', icon: 'wallet', path: '/properties', note: k.totalProperties == null ? '' : k.equityKnown ? (k.equityKnown < k.totalProperties ? `${k.equityKnown} of ${k.totalProperties} have a loan balance` : 'Value minus loans') : 'Add loan balances', short: k.totalEquity == null && k.totalProperties != null ? 'Add loan balances' : '', help: 'County value minus the loan balance. Only properties with a loan balance count: open a property, choose Edit Details and enter Loan Balance.' }
      ];
    },
    workRows() {
      const rows = this.d.work.rows || [];
      if (this.workTab === 'new') return rows.filter(r => String(r.status).toUpperCase() === 'NEW');

      return rows.filter(r => r.priority !== 'Medium').concat(rows.filter(r => r.priority === 'Medium')).slice(0, 25);
    },
    workShown() { return this.workAll ? this.workRows : this.workRows.slice(0, 5); },
    liveCats() {
      const by = this.d.liveData.byPillar || [], find = re => by.filter(p => re.test(p.name)), sum = a => a.reduce((t, p) => t + (p.count || 0), 0);
      const base = [{ key: 'fore', name: 'Foreclosure', icon: 'gavel', re: /foreclos|lis pendens/i }, { key: 'prob', name: 'Probate', icon: 'users', re: /probate|estate|inherit/i }, { key: 'tax', name: 'Tax', icon: 'receipt', re: /tax/i },
        { key: 'evic', name: 'Eviction', icon: 'houseAlert', re: /evict/i }, { key: 'div', name: 'Divorce', icon: 'scale', re: /divorce/i }, { key: 'code', name: 'Code', icon: 'alert', re: /code|violation/i }];
      const used = new Set(); const cats = base.map(c => { const m = find(c.re); m.forEach(p => used.add(p.code)); return { ...c, codes: m.map(p => p.code), count: sum(m) }; });
      const other = by.filter(p => !used.has(p.code));
      other.forEach(p => cats.push({ key: p.code, name: p.name, icon: 'signal', codes: [p.code], count: p.count }));
      return cats;
    },
    liveCatsShown() {
      const cats = this.liveCats; if (cats.length <= 6) return cats;
      const top = cats.slice(0, 5), rest = cats.slice(5);
      return [...top, { key: '__more', name: '+' + rest.length + ' Signals', icon: 'signal', codes: rest.flatMap(c => c.codes), count: rest.reduce((t, c) => t + (c.count || 0), 0) }];
    },
    liveRows() { const f = this.d.liveData.feed || []; if (!this.liveFilter) return f; const c = this.liveCatsShown.find(x => x.key === this.liveFilter) || this.liveCats.find(x => x.key === this.liveFilter); return c ? f.filter(r => c.codes.includes(r.code)) : []; },
    channels() { return [{ k: 'email', l: 'Email', i: 'mail' }, { k: 'text', l: 'Text', i: 'message' }, { k: 'calls', l: 'Calls', i: 'phone' }]; },
    radarSignals() { return [...new Set((this.d.radar.rows || []).flatMap(r => r.signals || []))]; },
    radarCounties() { return [...new Set((this.d.radar.rows || []).map(r => r.county).filter(Boolean))].sort(); },
    radarRows() {
      const rows = (this.d.radar.rows || []).filter(r => (!this.rSignal || (r.signals || []).includes(this.rSignal)) && (!this.rCounty || r.county === this.rCounty));
      const by = { score: (a, b) => b.score - a.score, signals: (a, b) => (b.signals || []).length - (a.signals || []).length || b.score - a.score, address: (a, b) => String(a.address).localeCompare(String(b.address)) }[this.rSort];
      return rows.slice().sort(by);
    }
  },
  mounted() {
    this.load();
    this.stopLive = onLive(() => this.load(true), s => { this.live = { ...(this.live || {}), ...s }; });
    this.timer = setInterval(() => { this.now = Date.now(); }, 10000);
  },
  beforeUnmount() { clearInterval(this.timer); if (this.stopLive) this.stopLive(); },
  methods: {
    // One request for the whole dashboard; it gives up after 20 s and tries once more, so a busy page never leaves it stuck on Loading.
    async load(quiet) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const ctrl = new AbortController(); const stop = setTimeout(() => ctrl.abort(), 20000);
        try {
          if (attempt === 0) this.loadLeads();
          const r = await fetch('/api/v1/dashboard/overview', { signal: ctrl.signal });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || 'The dashboard could not be loaded.');
          this.d = { ...EMPTY, ...j }; this.error = ''; this.changedAt = this.now = Date.now(); clearTimeout(stop); break;
        } catch (e) { clearTimeout(stop); if (attempt === 1 && !quiet) this.error = e.name === 'AbortError' ? 'The dashboard took too long to load. It will try again shortly.' : e.message; }
      }
      this.loaded = true;
    },
    async loadLeads() { try { const r = await fetch('/api/v1/seller-leads'); if (!r.ok) return; const j = await r.json(); const m = {}; (j.leads || []).forEach(l => { m[l.id] = l; }); this.leads = m; } catch (e) { /* the Assigned column just stays blank */ } },
    // Reads Podio right away instead of waiting for the next change.
    async refreshNow() {
      this.refreshing = true; this.refreshNote = '';
      try {
        const post = u => fetch('/api/v1/integrations/podio/' + u, { method: 'POST' }).then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Podio could not be read.'); });
        await Promise.all([post('sync'), post('sync-communications')]);
      } catch (e) { this.refreshNote = e.message; }
      await this.load(true); this.refreshing = false;
    },
    fullWhen(v) { return v ? when(v) : ''; },
    ago(v) {
      const at = new Date(v).getTime(); if (!v || Number.isNaN(at)) return '';
      const s = Math.max(0, Math.round((this.now - at) / 1000));
      return s < 45 ? 'just now' : s < 3600 ? Math.max(1, Math.round(s / 60)) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : s < 7 * 86400 ? Math.round(s / 86400) + ' d ago' : this.date(at);
    },
    stageName(s) { return String(s || 'New').toLowerCase().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()); },
    go(path, e) { if (e) e.preventDefault(); this.$emit('navigate', path, e); },
    assignee(w) { const l = this.leads[w.id]; return (l && l.assignee) || ''; },
    initials(n) { n = String(n || '').trim(); if (!n) return '—'; const p = n.split(/\s+/); return ((p[0] || '')[0] + ((p[1] || '')[0] || '')).toUpperCase(); },
    shortSrc(s) { return String(s || 'Unknown').replace(/ Campaign$/, '').replace(/ CRM Sync$/, '').replace(/ \(Detail Required\)$/, ''); },
    // Each action goes to this lead's own conversation (exact person, channel and thread), never to a general inbox (item 5).
    doAction(w) {
      const l = this.leads[w.id] || {}, a = String(w.nextAction || ''), c = w.conversation, phone = l.phone || w.phone;
      if (/call/i.test(a) && phone) { dial(phone); return; }
      if (/offer/i.test(a)) { this.docAsk = 'Purchase agreement for ' + (w.lead && w.lead !== '—' ? w.lead : w.owner); this.workTab = 'docs'; return; }
      if (c) return this.go('/communications?thread=' + encodeURIComponent(c.threadId) + '&focus=' + (/text/i.test(a) && c.channel === 'text' ? 'text' : c.channel) + '&who=' + encodeURIComponent(w.owner));
      this.workNote = { text: `There is no conversation with ${w.owner} yet${w.email || phone ? ' (' + (w.email || phone) + ')' : ''}. Open the lead to reach them.` };
      this.go('/seller-leads?lead=' + encodeURIComponent(w.id));
    },
    actionTitle(w) { const c = w.conversation; return c ? `${w.nextAction}: opens ${w.owner}'s ${c.channel === 'email' ? 'email' : 'text'} conversation with ${c.to}` : `No conversation with ${w.owner} yet`; },
    async complete(w) {
      this.completing = w.id;
      try {
        const r = await fetch('/api/v1/dashboard/work/' + encodeURIComponent(w.id) + '/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lead: w.lead, owner: w.owner, action: w.nextAction }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Could not complete it.');
        this.d = { ...this.d, work: { ...this.d.work, rows: this.d.work.rows.filter(x => x.id !== w.id) } };
        this.workNote = { text: `${w.lead} marked complete by ${j.by}.`, undo: w.id };
      } catch (e) { this.workNote = { text: e.message }; } finally { this.completing = ''; }
    },
    async reopen(id) {
      const r = await fetch('/api/v1/dashboard/work/' + encodeURIComponent(id) + '/complete', { method: 'DELETE' }).catch(() => null);
      this.workNote = r && r.ok ? { text: 'Reopened. It is back in the list.' } : { text: 'Could not reopen it.' };
      if (this.history) this.history = this.history.filter(h => h.id !== id);
      this.load(true);
    },
    async openHistory() {
      const r = await fetch('/api/v1/dashboard/work/history?days=30').catch(() => null), j = r && r.ok ? await r.json() : { items: [] };
      this.history = j.items || [];
    },
    mailIcon(n) { n = String(n || ''); return /acqui|offer|deal/i.test(n) ? 'home' : /title|clos|escrow/i.test(n) ? 'file' : /market|outreach/i.test(n) ? 'megaphone' : /client|relation/i.test(n) ? 'users' : 'mail'; },
    channelLabel(k) { const c = (this.d.messages[k] || {}).platform_id; return k === 'email' ? 'All inboxes' : k === 'text' ? (c ? 'All numbers' : 'No number yet') : (c ? 'All lines' : 'No line yet'); },
    openChannel(k) { this.msgTab = k; this.go('/communications?channel=' + ({ email: 'Email', text: 'Text', calls: 'Calls' }[k] || '')); },
    // Live Data opens County Data Operations, carrying the picked signal category.
    openLive(c) { if (!c) return this.go('/county-data?records=all'); this.go('/county-data?signals=' + encodeURIComponent(c.codes.join(',')) + '&label=' + encodeURIComponent(c.name.replace(/^\+/, ''))); },
    catIcon(label) { const c = this.liveCats.find(x => x.re && x.re.test(label)); return c ? c.icon : 'signal'; },
    money(n) { n = Number(n) || 0; return n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? '$' + Math.round(n / 1e3) + 'K' : '$' + n; },
    prioClass(p) { return p === 'Urgent' ? 'red' : p === 'High' ? 'orange' : 'yellow'; },
    stageClass(s) { return s === 'In Escrow' ? 'green' : s === 'Dispositions' || s === 'Assignment' ? 'blue' : 'yellow'; },
    srcIcon(s) { s = String(s || ''); return /face/i.test(s) ? 'facebook' : /social|insta/i.test(s) ? 'users' : /sms|text/i.test(s) ? 'message' : /call|phone/i.test(s) ? 'phone' : /direct mail/i.test(s) ? 'inbox' : /mail/i.test(s) ? 'mail' : /podio|crm/i.test(s) ? 'database' : /web/i.test(s) ? 'globe' : 'dot'; },
    actIcon(a) { return /reply|offer/i.test(a) ? 'mail' : /text/i.test(a) ? 'message' : 'phone'; },
    date(v) { try { return new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); } catch (e) { return ''; } },
    shortTime(v) { try { return new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } },
    dateTime(v) { try { return new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } }
  }
};
</script>

<style scoped>
.cdash { padding: 0 4px 16px; }
.cd-live { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 8px 14px; font-size: 13.5px; color: #fff; } .cd-live .cx-btn { margin-left: auto; }
.cd-live-dot { flex: none; width: 10px; height: 10px; border-radius: 50%; background: #2fd47a; box-shadow: 0 0 0 4px rgba(47, 212, 122, .2); } .cd-live-dot.off { background: #f0a03c; box-shadow: 0 0 0 4px rgba(240, 160, 60, .2); }
.cd-live-txt { color: #c6d3e8; }
.cd-row-feed { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; } @media (max-width: 900px) { .cd-row-feed { grid-template-columns: minmax(0, 1fr); } }
.cd-feedlist { display: flex; flex-direction: column; gap: 6px; max-height: 330px; overflow: auto; }
.cd-feedlist button { display: flex; gap: 10px; align-items: center; width: 100%; min-width: 0; text-align: left; padding: 8px 10px; border-radius: 9px; border: 1px solid rgba(64, 140, 230, .45); background: rgba(8, 22, 46, .9); color: #fff; cursor: pointer; }
.cd-feedlist button:hover, .cd-feedlist button:focus-visible { border-color: #f1c75b; } .cd-feedlist button.fresh { border-left: 3px solid #f1c75b; }
.cd-feedlist .hh-icon { flex: none; color: #f1c75b; font-size: 17px; } .cd-feedlist span { flex: 1; min-width: 0; }
.cd-feedlist b, .cd-feedlist small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .cd-feedlist b { font-size: 13.5px; } .cd-feedlist small { font-size: 12px; color: #c6d3e8; }
.cd-feedlist em { flex: none; font-style: normal; font-size: 12px; color: #9fb4d4; text-align: right; } .cd-feedlist em i { display: block; font-style: normal; color: #f6dc95; }
.cd-kpis { grid-template-columns: repeat(8, minmax(0, 1fr)); }
.cd-kpi { text-decoration: none; color: inherit; }
.cd-row1 { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
.cd-row2 { grid-template-columns: minmax(0, .95fr) minmax(0, 1.1fr) minmax(0, 1.25fr); align-items: stretch; }
.cd-row2 > .cx-panel { display: flex; flex-direction: column; } .cd-row2 .cd-open { margin-top: auto; }
.cd-row2 .cx-table-wrap { margin-bottom: 10px; }
.cd-tabs4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px; }
.cd-tabs4 .cx-btn { padding: 10px 8px; font-size: 13.5px; }
.cd-tabs4 .cx-btn.sel:not(.red) { border-color: #f1c75b; }
.cd-note { display: block; font-size: 11px; line-height: 1.25; color: #f6dc95; } .cd-more { display: flex; justify-content: space-between; margin-top: 8px; }
.cd-scroll { max-height: 230px; }
.cd-scroll.short { max-height: 190px; }
.cdash .cx-table { font-size: 12px; }
.cdash .cx-table th, .cdash .cx-table td { padding: 7px 7px; }
.cdash .cx-table .cx-chip { max-width: 130px; overflow: hidden; text-overflow: ellipsis; }
.cdash .cx-btn.sm { white-space: nowrap; padding: 5px 8px; }
.cd-fixed, .cd-fixed2 { table-layout: fixed; } .cd-fixed th, .cd-fixed2 th { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .cd-fixed td { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cd-fixed .cx-chip { max-width: 100%; }
.cd-ellip { max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cd-src { white-space: nowrap; display: inline-flex; gap: 6px; align-items: center; } .cd-src-ico { color: #6fb2ff; font-size: 15px; }
.cd-av { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; border: 1px solid rgba(241, 199, 91, .6); background: rgba(241, 199, 91, .12); color: #f6dc95; font-size: 11px; font-weight: 800; }
.cd-nowrap { white-space: nowrap; }
.cd-prop { display: flex; gap: 8px; align-items: center; min-width: 0; } .cd-prop div { min-width: 0; } .cd-prop b, .cd-prop small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cd-thumb { flex: none; width: 44px; height: 34px; border-radius: 6px; display: grid; place-items: center; background: linear-gradient(135deg, #1a4f8a, #0b2a52); border: 1px solid rgba(111, 178, 255, .35); color: #f1c75b; font-size: 17px; } .cd-thumb.sm { width: 34px; height: 28px; font-size: 14px; }
.cd-acct { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; font-weight: 700; color: #dbe5f5; } .cd-acct > span { display: flex; gap: 6px; align-items: center; } .cd-acct > span .hh-icon { color: #f1c75b; }
.dim { opacity: .45; }
.cd-msg-counts button { display: grid; grid-template-columns: auto 1fr; column-gap: 10px; align-items: center; padding: 8px 10px; border-radius: 9px; border: 1px solid rgba(64, 140, 230, .45); background: rgba(8, 22, 46, .9); color: #fff; text-align: left; cursor: pointer; font: inherit; }
.cd-msg-counts button:hover { border-color: #f1c75b; } .cd-msg-counts em.zero { color: #7fe0a8; }
.cd-cat { min-width: 0; display: flex; gap: 5px; align-items: center; padding: 5px 7px; border-radius: 9px; border: 1px solid rgba(64, 140, 230, .45); background: rgba(8, 22, 46, .9); color: #dbe5f5; cursor: pointer; font: 600 12px 'Inter', sans-serif; }
.cd-cat .hh-icon { color: #f1c75b; font-size: 15px; } .cd-cat span { min-width: 0; display: flex; flex-direction: column; line-height: 1.15; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 11.5px; } .cd-cat b { font-size: 11px; color: #9fb4d3; }
.cd-cat.on { border-color: #f1c75b; background: linear-gradient(180deg, rgba(241, 199, 91, .22), rgba(241, 199, 91, .08)); } .cd-cat.empty { opacity: .6; }
.cd-feed { display: flex; gap: 6px; align-items: flex-start; } .cd-feed > .hh-icon { color: #f1c75b; margin-top: 2px; }
.cd-radar-filters { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-bottom: 8px; } .cd-radar-filters label { display: flex; flex-direction: column; gap: 2px; font-size: 11px; color: #9fb4d3; } .cd-radar-filters .cx-input { padding: 5px 8px; font-size: 12px; }
.cd-deal-tiles { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px; }
button.cd-dt { font: inherit; text-align: left; cursor: pointer; } button.cd-dt:hover { filter: brightness(1.12); box-shadow: 0 0 0 2px rgba(241, 199, 91, .55); }
.cd-dt.total { background: linear-gradient(180deg, #f3d27c, #c99a2e); border-color: #ffe7a3; color: #1a1205; } .cd-dt.total small { font-weight: 700; }
/* Deals table: scrolls inside its own box both ways, so the dashboard never stretches (item 7). */
.cd-deals-scroll { max-height: 250px; overflow: auto !important; } .cd-deals-table { min-width: 720px; } .cd-deals-scroll thead th { position: sticky; top: 0; z-index: 1; background: #0b1f3d; }
/* Work These First: Complete action and history (item 4) */
.cd-done { width: 30px; height: 30px; border-radius: 50%; border: 1px solid #3fd07b; background: rgba(47, 191, 113, .14); color: #7fe0a8; display: grid; place-items: center; cursor: pointer; } .cd-done:hover { background: #1f9a52; color: #fff; } .cd-done:disabled { opacity: .5; }
.cd-worknote { margin: 6px 2px 0; font-size: 12.5px; color: #cfe0f7; } .cd-more .cx-link { display: inline-flex; gap: 5px; align-items: center; }
.cd-hist-bg { position: fixed; inset: 0; z-index: 9000; background: rgba(2, 8, 20, .6); display: grid; place-items: center; padding: 16px; }
.cd-hist { width: min(760px, 100%); max-height: 86vh; overflow: auto; position: relative; padding: 18px; } .cd-hist .cx-head p { margin: 2px 0 0; font-size: 12.5px; color: #b9c6db; } .cd-hist-x { position: absolute; top: 12px; right: 12px; }
/* Messages & Calls, Option A (item 8) */
.cd-mq-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-bottom: 8px; }
.cd-mq-tabs button { display: inline-flex; gap: 6px; align-items: center; justify-content: center; padding: 7px 6px; border-radius: 8px; border: 1px solid rgba(86, 160, 255, .45); background: rgba(8, 22, 45, .7); color: #e8eef8; font: 700 12px 'Inter', sans-serif; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cd-mq-tabs button.on { background: linear-gradient(180deg, #f8d977, #e0aa2c); color: #1a1205; border-color: #ffe7a3; }
.cd-mq-wrap { max-height: 210px; overflow: auto; border-radius: 9px; background: #f4f8fd; }
.cd-mq { width: 100%; border-collapse: collapse; color: #0f1d33; font-size: 13px; } .cd-mq th { position: sticky; top: 0; background: #dce8f6; color: #2c4466; text-align: left; font-weight: 700; padding: 7px 10px; font-size: 12px; }
.cd-mq th:nth-child(n+2) { text-align: center; } .cd-mq td { padding: 6px 10px; border-top: 1px solid #e1e9f3; } .cd-mq td:nth-child(n+2) { text-align: center; } .cd-mq td:first-child { display: flex; gap: 8px; align-items: center; }
.cd-mq-ico { flex: none; width: 30px; height: 30px; border-radius: 50%; background: #e3eefb; color: #2a5ea8; display: grid; place-items: center; } .cd-mq-name { display: flex; flex-direction: column; min-width: 0; } .cd-mq-name small { color: #5a6b85; font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; }
.cd-mq-n { border: 0; background: transparent; font: 800 18px 'Inter', sans-serif; cursor: pointer; padding: 2px 8px; border-radius: 6px; display: inline-flex; align-items: center; } .cd-mq-n:hover { background: rgba(42, 94, 168, .1); }
.cd-mq-n.blue { color: #1d5ead; } .cd-mq-n.red { color: #c0262d; } .cd-mq-n.green { color: #1f9a52; } .cd-mq-n.zero { color: #8a9ab3; }
.cd-mq-note { display: block; margin-top: 6px; font-size: 11.5px; color: #a9b8cf; }
@media (max-width: 1450px) { .cd-deal-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); } .cd-mq-tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.cd-dt { display: grid; grid-template-columns: auto 1fr; align-items: center; column-gap: 8px; padding: 8px 10px; border-radius: 9px; color: #fff; border: 1px solid transparent; }
.cd-dt span { grid-row: span 2; font-size: 24px; } .cd-dt b { font-size: 22px; line-height: 1; } .cd-dt small { font-size: 11.5px; line-height: 1.15; }
.cd-dt.green { background: linear-gradient(180deg, #1f9a52, #0f6a37); border-color: #3fd07b; } .cd-dt.blue { background: linear-gradient(180deg, #2f7fd6, #1a4f99); border-color: #5aa7f0; }
.cd-dt.gold { background: linear-gradient(180deg, #8a6416, #5e430c); border-color: #f1c75b; } .cd-dt.purple { background: linear-gradient(180deg, #6c45c9, #4a2c91); border-color: #a27bf0; }
.cd-dt.red { background: linear-gradient(180deg, #c42e2a, #8e1a17); border-color: #ff6a61; }
.cd-steps { display: flex; align-items: flex-start; }
.cd-step { position: relative; display: flex; flex-direction: column; align-items: center; flex: 1; min-width: 0; }
.cd-step i { width: 14px; height: 14px; border-radius: 50%; border: 2px solid #c6d3e8; background: transparent; z-index: 1; }
.cd-step.done i { background: #2fd47a; border-color: #2fd47a; }
.cd-step small { font-size: 9.5px; color: #c6d3e8; margin-top: 3px; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.cd-step em { position: absolute; top: 6px; left: calc(50% + 8px); width: calc(100% - 16px); height: 2px; background: #c6d3e8; }
.cd-step em.done { background: #2fd47a; }
.cd-msg-grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 10px; }
.cd-msg-accounts { display: flex; flex-direction: column; gap: 8px; }
.cd-msg-counts { display: flex; flex-direction: column; gap: 8px; }
.cd-msg-counts div { display: grid; grid-template-columns: auto 1fr; column-gap: 10px; align-items: center; padding: 8px 10px; border-radius: 9px; border: 1px solid rgba(64, 140, 230, .45); background: rgba(8, 22, 46, .9); }
.cd-msg-counts span { grid-row: span 2; font-size: 26px; color: #f1c75b; } .cd-msg-counts b { font-size: 15px; } .cd-msg-counts em { font-style: normal; color: #ff5a5a; font-weight: 800; font-size: 14px; }
.cd-open { margin-top: 10px; background: linear-gradient(180deg, #8a6416, #5e430c); border-color: #f1c75b; color: #fff; }
.cd-pills { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; margin-bottom: 8px; }
.cd-fixed2 { table-layout: fixed; width: 100%; } .cd-fixed2 td { overflow: hidden; } .cd-fixed2 td .cd-sig { max-width: 100%; }
.cd-radar { width: 64px; height: 64px; flex: none; border-radius: 50%; border: 2px solid #3fae4a; background: radial-gradient(circle, rgba(63, 174, 74, .25) 0 30%, transparent 31%), repeating-radial-gradient(circle, transparent 0 9px, rgba(63, 174, 74, .45) 10px 11px), conic-gradient(from 20deg, rgba(240, 210, 80, .55), transparent 25%); }
.cd-radar-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 8px; }
.cd-radar-tiles div { display: grid; grid-template-columns: auto 1fr; column-gap: 6px; align-items: center; padding: 8px; border-radius: 9px; border: 1px solid rgba(64, 140, 230, .45); background: rgba(8, 22, 46, .9); }
.cd-radar-tiles span { grid-row: span 2; font-size: 22px; } .cd-radar-tiles b { font-size: 22px; line-height: 1; } .cd-radar-tiles small { font-size: 12px; color: #c6d3e8; }
.cd-sig { margin: 1px 3px 1px 0; font-size: 10.5px; }
/* Alex's sample: bold, larger titles, bright icons, glowing card edges, everything compact so it fits on one screen. */
.cdash .cx-row { gap: 12px; margin-bottom: 12px; }
.cdash .cx-panel { padding: 12px 14px; }
.cdash > .cx-row > .cx-panel, .cdash > .cd-kpis { border: 1px solid rgba(86, 160, 255, .6) !important; box-shadow: 0 0 0 1px rgba(86, 160, 255, .12), 0 0 22px rgba(40, 120, 255, .22) !important; }
.cdash .cx-head { gap: 10px; margin-bottom: 8px; align-items: center; }
.cdash .cx-head h3 { font-size: 22px; font-weight: 800; letter-spacing: .2px; line-height: 1.1; color: #fff; }
.cdash .cx-head p { font-size: 12.5px; margin-top: 2px; color: #c6d3e8; }
/* premium heading badges: metallic gradient tile, glowing icon */
/* big premium flame like the sample: layered gradients, glow, slow flicker */
.cd-flame { flex: none; display: grid; place-items: center; width: 66px; height: 74px; margin: -4px 4px -6px -6px; filter: drop-shadow(0 0 6px rgba(255, 200, 60, 1)) drop-shadow(0 0 16px rgba(255, 110, 0, .95)) drop-shadow(0 0 30px rgba(255, 50, 0, .6)); transform-origin: 50% 90%; animation: cd-flick 1.8s ease-in-out infinite; }
@keyframes cd-flick { 0%, 100% { transform: scale(1) rotate(0); } 30% { transform: scale(1.05, 1.08) rotate(-1.5deg); } 60% { transform: scale(.98, 1.03) rotate(1.2deg); } }
@media (prefers-reduced-motion: reduce) { .cd-flame { animation: none; } }
.cd-row1 > .cx-panel:first-child { overflow: visible; }
.cd-row1 > .cx-panel:first-child .cx-head h3 { font-size: 25px; background: linear-gradient(180deg, #fff 30%, #ffd98a); -webkit-background-clip: text; background-clip: text; color: transparent; text-shadow: none; }
/* other headings: free-standing gold icons like the sample, no tile */
.cd-badge.gold { background: none !important; border: 0 !important; box-shadow: none !important; width: 40px; height: 40px; font-size: 32px; }
.cdash .cd-badge.gold .hh-icon { color: #ffffff !important; filter: drop-shadow(0 0 2px rgba(255, 255, 255, .9)) drop-shadow(0 0 8px rgba(241, 199, 91, .95)) drop-shadow(0 0 16px rgba(241, 160, 40, .5)) !important; }
.cdash .cd-badge.gold svg { stroke-width: 2.4; }
.cd-badge { flex: none; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 12px; font-size: 24px; position: relative; }
.cd-badge.gold { color: #fff3c4; background: linear-gradient(145deg, #f7d77a 0%, #c9952c 45%, #7a5410 100%); border: 1px solid #ffe08a; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .55), inset 0 -3px 6px rgba(0, 0, 0, .35), 0 0 14px rgba(241, 199, 91, .45); }
.cd-badge.gold .hh-icon { color: #2a1a00; filter: drop-shadow(0 1px 0 rgba(255, 240, 190, .7)); }
.cd-badge.fire { width: 50px; height: 50px; font-size: 30px; background: linear-gradient(160deg, #ffd25a 0%, #ff7a1a 45%, #c41f0f 100%); border: 1px solid #ffb347; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .6), inset 0 -4px 8px rgba(90, 0, 0, .45), 0 0 18px rgba(255, 110, 30, .85), 0 0 34px rgba(255, 60, 0, .35); animation: cd-glow 2.4s ease-in-out infinite; }
.cd-badge.fire .hh-icon { color: #fff7d6; filter: drop-shadow(0 0 4px rgba(255, 240, 150, .95)); }
@keyframes cd-glow { 0%, 100% { box-shadow: inset 0 1px 0 rgba(255, 255, 255, .6), inset 0 -4px 8px rgba(90, 0, 0, .45), 0 0 14px rgba(255, 110, 30, .7), 0 0 26px rgba(255, 60, 0, .25); } 50% { box-shadow: inset 0 1px 0 rgba(255, 255, 255, .6), inset 0 -4px 8px rgba(90, 0, 0, .45), 0 0 22px rgba(255, 130, 40, 1), 0 0 42px rgba(255, 60, 0, .5); } }
@media (prefers-reduced-motion: reduce) { .cd-badge.fire { animation: none; } }
.cd-emo { flex: none; font-size: 30px; line-height: 1; filter: drop-shadow(0 0 8px rgba(241, 199, 91, .45)); }
.cd-emo.cd-fire { font-size: 36px; filter: drop-shadow(0 0 10px rgba(255, 110, 30, .9)) drop-shadow(0 0 3px rgba(255, 200, 80, .8)); animation: cd-flicker 2.4s ease-in-out infinite; }
@keyframes cd-flicker { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.07); } }
@media (prefers-reduced-motion: reduce) { .cd-emo.cd-fire { animation: none; } }
.cd-kpis .cx-kpi strong { font-size: 22px; font-weight: 800; }
.cd-kpis .cx-kpi-ico { font-size: 26px; }
.cd-k-gold { color: #f1c75b !important; } .cd-k-green { color: #36d97f !important; } .cd-k-blue { color: #5aa7f0 !important; } .cd-k-purple { color: #b48cff !important; }
.cd-live { padding: 5px 12px; font-size: 12.5px; margin-bottom: 10px; }
.cdash .cx-table th, .cdash .cx-table td { padding: 5px 7px; }
.cd-tabs4 .cx-btn { padding: 7px 8px; }
.cd-scroll { max-height: 190px; } .cd-scroll.short { max-height: 150px; }
.cd-kpis { grid-template-columns: repeat(8, minmax(0, 1fr)) !important; }
.cd-th-s { display: none; } @media (max-width: 1700px) { .cd-th-l { display: none; } .cd-th-s { display: inline; } }
.cd-livechip { flex: none; height: 36px; width: auto; white-space: nowrap; font: 700 12px 'Inter', sans-serif; display: flex; align-items: center; gap: 6px; padding: 6px 9px; border-radius: 999px; border: 1px solid rgba(47, 212, 122, .45); background: rgba(8, 22, 46, .9); color: #c6d3e8; cursor: pointer; }
.cd-livechip:hover { border-color: #f1c75b; color: #fff; } .cd-livechip.off { border-color: rgba(240, 160, 60, .6); } .cd-livechip .spin { animation: cd-spin 1s linear infinite; } @keyframes cd-spin { to { transform: rotate(360deg); } }
.cd-kpis .cx-kpi-ico { font-size: 34px !important; }
.cd-pills { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.cd-row2 .cd-tabs4 .cx-btn { white-space: nowrap; font-size: 12px; }
.cd-row1 .cd-scroll { max-height: 150px; }
.cd-row2 .cx-head p, .cd-row1 .cx-head p { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cd-row2 .cx-head > div { min-width: 0; }
.cd-feed > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; min-width: 0; } .cd-feed { min-width: 0; }
.cd-row2 .cx-table td { overflow: hidden; }
.cd-kpis .cx-kpi > div > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cd-kpis .cx-kpi > div { min-width: 0; }
.cd-acct { gap: 2px; } .cd-msg-counts button { padding: 4px 9px; } .cd-msg-counts span { font-size: 22px; }
.cd-radar-tiles b { font-size: 18px; } .cd-radar-filters label > span { display: none; }
@media (max-width: 1700px) { .cd-scroll.short { max-height: 110px; } .cd-radar { width: 40px; height: 40px; } }
.cd-feed-toggle { display: flex; align-items: center; gap: 6px; margin: 0 auto 10px; padding: 6px 14px; border-radius: 999px; border: 1px solid rgba(86, 160, 255, .45); background: rgba(8, 22, 46, .9); color: #c6d3e8; font: 600 12.5px 'Inter', sans-serif; cursor: pointer; }
.cd-feed-toggle:hover { border-color: #f1c75b; color: #fff; }
/* second pass: tighter so the whole dashboard fits a laptop screen */
.cdash .cd-live { padding: 3px 12px !important; margin-bottom: 8px; min-height: 0 !important; } .cd-live .cx-btn.sm { padding: 3px 9px; font-size: 12px; }
.cd-kpis { padding: 8px 10px !important; margin-bottom: 10px; }
.cd-kpis .cx-kpi { padding: 2px 8px; gap: 8px; align-items: center; }
.cd-kpis .cx-kpi-ico { width: auto !important; height: auto !important; background: none !important; border: 0 !important; box-shadow: none !important; font-size: 30px; filter: drop-shadow(0 0 6px currentColor); }
.cd-kpis .cx-kpi > div > span { font-size: 12px; line-height: 1.15; }
.cd-kpis .cd-note { font-size: 10.5px; }
.cd-fixed .cx-btn.sm { width: 100%; justify-content: center; padding: 4px 6px; font-size: 11.5px; overflow: hidden; }
.cdash .cd-av { width: 24px; height: 24px; }
.cd-row2 .cx-head { margin-bottom: 6px; }
.cd-row2 .cd-tabs4 { margin-bottom: 8px; } .cd-row2 .cd-tabs4 .cx-btn { padding: 5px 6px; }
.cd-msg-accounts { gap: 5px; } .cd-msg-counts { gap: 5px; } .cd-msg-counts button { padding: 5px 9px; }
.cd-acct .cx-input { padding: 5px 8px; }
.cd-pills { gap: 4px; margin-bottom: 6px; } .cd-cat { padding: 3px 6px; }
.cd-radar { width: 48px; height: 48px; }
.cd-radar-tiles { margin-bottom: 6px; } .cd-radar-tiles div { padding: 5px 8px; } .cd-radar-tiles b { font-size: 19px; }
.cd-radar-filters { margin-bottom: 6px; } .cd-radar-filters .cx-input { padding: 3px 6px; }
.cd-fixed2 td .cd-sig { display: inline-block; max-width: 48%; vertical-align: middle; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cd-fixed2 td:nth-child(2) { white-space: nowrap; }
.cd-row2 .cd-open { margin-top: auto; padding: 7px 10px; }
.cd-row2 .cx-table-wrap { margin-bottom: 8px; }
.cd-scroll.short { max-height: 128px; }
@media (max-width: 1180px) { .cd-row1 { grid-template-columns: 1fr; } }
/* laptops: keep the sample's side-by-side layout, just denser */
@media (max-width: 1700px) and (min-width: 1181px) {
  .cdash .cx-head h3 { font-size: 19px; } .cdash .cx-head p { font-size: 11.5px; }
  .cd-row1 > .cx-panel:first-child .cx-head h3 { font-size: 21px; }
  .cd-flame { width: 60px; height: 66px; } .cd-flame svg { width: 58px; height: 68px; }
  .cdash .cx-table { font-size: 11.5px; } .cdash .cx-table th, .cdash .cx-table td { padding: 4px 5px; }
  .cd-tabs4 .cx-btn { padding: 5px 6px; font-size: 12px; }
  .cd-fixed .cx-chip { font-size: 10.5px; padding: 1px 6px; }
  .cd-dt { padding: 6px 8px; } .cd-dt b { font-size: 19px; } .cd-dt span { font-size: 20px; } .cd-dt small { font-size: 10.5px; }
  .cd-step small { font-size: 8.5px; }
}
@media (max-width: 1450px) and (min-width: 1101px) { .cd-kpis .cx-kpi { padding: 2px 4px; gap: 5px; } .cd-kpis .cx-kpi-ico { font-size: 22px; } .cd-kpis .cx-kpi strong { font-size: 18px; } .cd-kpis .cx-kpi > div > span { font-size: 11px; } }
@media (max-width: 1300px) { .cd-row2 { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .cd-row2 > :last-child { grid-column: 1 / -1; } }
@media (max-width: 1100px) { .cd-kpis { grid-template-columns: repeat(4, minmax(0, 1fr)) !important; } }
@media (max-width: 1000px) { .cd-row2 { grid-template-columns: 1fr; } .cd-tabs4, .cd-deal-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.cd-rowlink { cursor: pointer; } .cd-rowlink:hover td { background: rgba(241, 199, 91, .08); }
.cd-lead { color: inherit; text-decoration: none; font-weight: 600; } .cd-lead:hover { color: #f1c75b; text-decoration: underline; }
/* Whole dashboard plus its footer fits one 1080px screen. */
html .hushhawk-gold .cx-page.cdash { padding-bottom: 0 !important; }
:global(html .hushhawk-gold .command:has(.cdash) > footer) { margin-top: 4px !important; }
</style>
