<template>
  <div class="cx-page cdash">
    <!-- KPI strip -->
    <div class="cx-panel cx-kpis cd-kpis">
      <a v-for="k in kpis" :key="k.label" class="cx-kpi cd-kpi" :href="k.path" @click="go(k.path, $event)">
        <span class="cx-kpi-ico"><HhIcon :name="k.icon" /></span><div><strong>{{ k.value }}</strong><span>{{ k.label }}</span></div>
      </a>
    </div>

    <div class="cx-row cd-row1">
      <!-- Work these first -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="flame" /></span><div><h3>Work These First</h3><p>High-priority leads that need your attention now.</p></div></div>
        <div class="cd-tabs4">
          <button class="cx-btn red" :class="{ sel: workTab === 'act' }" @click="workTab = 'act'"><HhIcon name="flame" /> Act Now ({{ d.work.counts.actNow }})</button>
          <button class="cx-btn" :class="{ sel: workTab === 'new' }" @click="workTab = 'new'"><span class="cx-up"><HhIcon name="plus" /></span> New Leads ({{ d.work.counts.newLeads }})</button>
          <button class="cx-btn" @click="go('/follow-ups')"><HhIcon name="refresh" /> Follow-Ups ({{ d.work.counts.followUps }})</button>
          <button class="cx-btn" :class="{ sel: workTab === 'offer' }" @click="workTab = 'offer'"><HhIcon name="tag" /> Offer Ready ({{ d.work.counts.offerReady }})</button>
        </div>
        <div v-if="workRows.length" class="cx-table-wrap cd-scroll">
          <table class="cx-table cd-fixed">
            <colgroup><col style="width:11%"><col style="width:17%"><col style="width:22%"><col style="width:16%"><col style="width:17%"><col style="width:17%"></colgroup>
            <thead><tr><th>Priority</th><th>Source</th><th>Lead / Property</th><th>Owner</th><th>Signal / Reason</th><th>Next Action</th></tr></thead>
            <tbody>
              <tr v-for="w in workRows" :key="w.id">
                <td><span class="cx-chip" :class="prioClass(w.priority)">{{ w.priority }}</span></td>
                <td><span class="cd-src">{{ srcIcon(w.source) }} {{ w.source }}</span></td>
                <td class="cd-ellip">{{ w.lead }}</td>
                <td class="cd-ellip">{{ w.owner }}</td>
                <td><span class="cx-chip pink">{{ w.signals.length ? w.signals.slice(0, 2).join(' + ') : 'New lead' }}</span></td>
                <td><button class="cx-btn gold sm" @click="go('/seller-leads')"><HhIcon :name="actIcon(w.nextAction)" /> {{ w.nextAction }}</button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'Nothing waiting here right now.' : 'Loading…' }}</div>
      </div>

      <!-- Deals in progress -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="handshake" /></span><div><h3>Deals in Progress</h3><p>Track every active deal from contract to closing.</p></div></div>
        <div class="cd-deal-tiles">
          <div class="cd-dt green"><span><HhIcon name="folderOpen" /></span><b>{{ d.deals.counts.inEscrow }}</b><small>In Escrow</small></div>
          <div class="cd-dt blue"><span><HhIcon name="landmark" /></span><b>{{ d.deals.counts.inTitle }}</b><small>In Title</small></div>
          <div class="cd-dt gold"><span><HhIcon name="file" /></span><b>{{ d.deals.counts.underContract }}</b><small>Under Contract</small></div>
          <div class="cd-dt purple"><span><HhIcon name="calendar" /></span><b>{{ d.deals.counts.closingSoon }}</b><small>Closing Soon (≤ 30 Days)</small></div>
          <div class="cd-dt red"><span><HhIcon name="alert" /></span><b>{{ d.deals.counts.stalled }}</b><small>Stalled</small></div>
        </div>
        <div v-if="d.deals.rows.length" class="cx-table-wrap cd-scroll">
          <table class="cx-table">
            <thead><tr><th>Property / Deal</th><th>Status</th><th>Deal Progress (Milestones)</th><th>Target Close</th></tr></thead>
            <tbody>
              <tr v-for="r in d.deals.rows" :key="r.id">
                <td><b>{{ r.address }}</b><br><small class="cx-muted">{{ r.city }}</small></td>
                <td><span class="cx-chip" :class="stageClass(r.status)">{{ r.status }}</span></td>
                <td>
                  <div class="cd-steps">
                    <span v-for="(s, i) in r.steps" :key="s.name" class="cd-step" :class="{ done: s.done }"><i></i><small>{{ s.name }}</small><em v-if="i < r.steps.length - 1" :class="{ done: s.done && r.steps[i + 1].done }"></em></span>
                  </div>
                </td>
                <td><HhIcon name="calendar" /> {{ r.targetClose ? date(r.targetClose) : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'No deals under contract yet.' : 'Loading…' }}</div>
      </div>
    </div>

    <div class="cx-row cd-row2">
      <!-- messages -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="message" /></span><div><h3>Messages &amp; Calls</h3><p>All your emails, texts and phone calls in one place.</p></div></div>
        <div class="cd-tabs4 three">
          <button class="cx-btn gold"><HhIcon name="inbox" /> All ({{ d.messages.total }})</button>
          <button class="cx-btn"><HhIcon name="mail" /> Email ({{ d.messages.email.threads }})</button>
          <button class="cx-btn"><HhIcon name="message" /> Text ({{ d.messages.text.threads }})</button>
          <button class="cx-btn"><HhIcon name="phone" /> Calls ({{ d.messages.calls.threads }})</button>
        </div>
        <div class="cd-msg-grid">
          <div class="cd-msg-accounts">
            <label class="cx-field"><HhIcon name="mail" /> Email Account<select class="cx-input"><option>All email ({{ d.messages.email.threads }})</option></select></label>
            <label class="cx-field"><HhIcon name="message" /> Text Number<select class="cx-input"><option>All texts ({{ d.messages.text.threads }})</option></select></label>
            <label class="cx-field"><HhIcon name="phone" /> Call Line<select class="cx-input"><option>All calls ({{ d.messages.calls.threads }})</option></select></label>
          </div>
          <div class="cd-msg-counts">
            <div><span><HhIcon name="mail" /></span><b>Email</b><em>{{ d.messages.email.unread }} Unread</em></div>
            <div><span><HhIcon name="message" /></span><b>Text</b><em>{{ d.messages.text.unread }} Unread</em></div>
            <div><span><HhIcon name="phone" /></span><b>Calls</b><em>{{ d.messages.calls.unread }} Unread</em></div>
          </div>
        </div>
        <button class="cx-btn block cd-open" @click="go('/communications')"><HhIcon name="mail" /> Open Communications</button>
      </div>

      <!-- live data -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="radar" /></span><div><h3>Live Data</h3><p>New property records and signals as they hit the system.</p></div></div>
        <div class="cd-pills">
          <button class="cx-btn sm" :class="{ gold: liveFilter === '' }" @click="liveFilter = ''">All ({{ d.liveData.total }})</button>
          <button v-for="p in d.liveData.byPillar.slice(0, 6)" :key="p.code" class="cx-btn sm" :class="{ gold: liveFilter === p.code }" @click="liveFilter = p.code">{{ p.name }} ({{ p.count }})</button>
        </div>
        <div v-if="liveRows.length" class="cx-table-wrap cd-scroll short">
          <table class="cx-table">
            <thead><tr><th>Fresh Records Feed (Latest)</th><th>Date / Time</th></tr></thead>
            <tbody><tr v-for="(r, i) in liveRows" :key="i"><td><b>{{ r.label }}</b> – {{ r.address }}{{ r.city ? ', ' + r.city : '' }}</td><td class="cx-muted">{{ dateTime(r.at) }}</td></tr></tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'No recorded signals yet.' : 'Loading…' }}</div>
        <button class="cx-btn block cd-open" @click="go('/county-data')"><HhIcon name="clipboard" /> View All Live Records ({{ d.liveData.total }}) <HhIcon name="arrowRight" /></button>
      </div>

      <!-- hawk radar -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cd-radar" aria-hidden="true"></span><div><h3>HawkRadar</h3><p>Discover opportunities through connected data and AI.</p></div></div>
        <div class="cd-radar-tiles">
          <div><span class="cx-down"><HhIcon name="flag" /></span><b>{{ d.radar.highPriority }}</b><small>High Priority</small></div>
          <div><span class="cx-up"><HhIcon name="signal" /></span><b>{{ d.radar.multipleSignals }}</b><small>Multiple Signals</small></div>
          <div><span style="color:#4fa3e0"><HhIcon name="target" /></span><b>{{ d.radar.newMatches }}</b><small>New Matches</small></div>
        </div>
        <div v-if="d.radar.rows.length" class="cx-table-wrap cd-scroll short">
          <table class="cx-table">
            <thead><tr><th>Matched Property</th><th>Key Signals (Why It Matched)</th><th title="60 + 12 for each recorded signal, capped at 99">Score</th><th>Action</th></tr></thead>
            <tbody>
              <tr v-for="r in d.radar.rows" :key="r.id">
                <td><b>{{ r.address }}</b><br><small class="cx-muted">{{ r.city }}</small></td>
                <td><span v-for="s in r.signals.slice(0, 3)" :key="s" class="cx-chip pink cd-sig">{{ s }}</span></td>
                <td><span class="cx-chip green">{{ r.score }}</span></td>
                <td><button class="cx-btn gold sm" @click="go('/county-data')"><HhIcon name="search" /> Review</button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'No matched properties yet.' : 'Loading…' }}</div>
        <button class="cx-btn block cd-open" @click="go('/county-data')"><HhIcon name="barChart" /> View All Matches ({{ d.radar.total }}) <HhIcon name="arrowRight" /></button>
      </div>
    </div>
    <p v-if="error" class="cx-muted">{{ error }}</p>
  </div>
</template>

<script>
const EMPTY = { kpis: {}, work: { counts: {}, rows: [] }, deals: { counts: {}, rows: [] }, messages: { email: {}, text: {}, calls: {}, total: 0 }, liveData: { total: 0, byPillar: [], feed: [] }, radar: { rows: [], total: 0 } };
export default {
  name: 'ClientDashboard',
  emits: ['navigate'],
  data() { return { d: EMPTY, loaded: false, error: '', workTab: 'act', liveFilter: '' }; },
  computed: {
    kpis() {
      const k = this.d.kpis || {}; const v = x => (x === undefined || x === null ? '—' : x);
      return [
        { label: 'Total Properties', value: v(k.totalProperties), icon: 'home', path: '/properties' },
        { label: 'Active Deals', value: v(k.activeDeals), icon: 'upload', path: '/acquisitions' },
        { label: 'Under Contract', value: v(k.underContract), icon: 'handshake', path: '/contracts' },
        { label: 'In Escrow', value: v(k.inEscrow), icon: 'edit', path: '/contracts' },
        { label: 'In Title', value: v(k.inTitle), icon: 'folderOpen', path: '/contracts' },
        { label: 'Closing (30 Days)', value: v(k.closing30), icon: 'checkCircle', path: '/contracts' },
        { label: 'Total Value', value: k.totalValue != null ? this.money(k.totalValue) : '—', icon: 'barChart', path: '/properties' },
        { label: 'Total Equity', value: k.totalEquity != null ? this.money(k.totalEquity) : '—', icon: 'wallet', path: '/analytics' }
      ];
    },
    workRows() {
      const rows = this.d.work.rows || [];
      if (this.workTab === 'new') return rows.filter(r => String(r.status).toUpperCase() === 'NEW');
      if (this.workTab === 'offer') return rows.filter(r => /OFFER/i.test(r.status));
      return rows.filter(r => r.priority !== 'Medium').concat(rows.filter(r => r.priority === 'Medium')).slice(0, 25);
    },
    liveRows() { const f = this.d.liveData.feed || []; return this.liveFilter ? f.filter(r => r.code === this.liveFilter) : f; }
  },
  mounted() { this.load(); this.timer = setInterval(() => this.load(true), 120000); },
  beforeUnmount() { clearInterval(this.timer); },
  methods: {
    // One request for the whole dashboard; it gives up after 20 s and tries once more, so a busy page never leaves it stuck on Loading.
    async load(quiet) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const ctrl = new AbortController(); const stop = setTimeout(() => ctrl.abort(), 20000);
        try {
          const r = await fetch('/api/v1/dashboard/overview', { signal: ctrl.signal });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || 'The dashboard could not be loaded.');
          this.d = { ...EMPTY, ...j }; this.error = ''; clearTimeout(stop); break;
        } catch (e) { clearTimeout(stop); if (attempt === 1 && !quiet) this.error = e.name === 'AbortError' ? 'The dashboard took too long to load. It will try again shortly.' : e.message; }
      }
      this.loaded = true;
    },
    go(path, e) { if (e) e.preventDefault(); this.$emit('navigate', path, e); },
    money(n) { n = Number(n) || 0; return n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? '$' + Math.round(n / 1e3) + 'K' : '$' + n; },
    prioClass(p) { return p === 'Urgent' ? 'red' : p === 'High' ? 'orange' : 'yellow'; },
    stageClass(s) { return s === 'In Escrow' ? 'green' : s === 'In Title' ? 'blue' : 'yellow'; },
    srcIcon(s) { s = String(s || ''); return /face|social|insta/i.test(s) ? 'book' : /sms|text/i.test(s) ? 'message' : /call|phone/i.test(s) ? 'phone' : /mail/i.test(s) ? 'mail' : '•'; },
    actIcon(a) { return /reply|offer/i.test(a) ? 'mail' : /text/i.test(a) ? 'message' : 'phone'; },
    date(v) { try { return new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); } catch (e) { return ''; } },
    dateTime(v) { try { return new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } }
  }
};
</script>

<style scoped>
.cdash { padding: 0 4px 16px; }
.cd-kpis { grid-template-columns: repeat(8, minmax(0, 1fr)); }
.cd-kpi { text-decoration: none; color: inherit; }
.cd-row1 { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
.cd-row2 { grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 1.2fr); }
.cd-tabs4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px; }
.cd-tabs4 .cx-btn { padding: 10px 8px; font-size: 13.5px; }
.cd-tabs4 .cx-btn.sel:not(.red) { border-color: #f1c75b; }
.cd-scroll { max-height: 230px; }
.cd-scroll.short { max-height: 190px; }
.cdash .cx-table { font-size: 12px; }
.cdash .cx-table th, .cdash .cx-table td { padding: 7px 7px; }
.cdash .cx-table .cx-chip { max-width: 130px; overflow: hidden; text-overflow: ellipsis; }
.cdash .cx-btn.sm { white-space: nowrap; padding: 5px 8px; }
.cd-fixed { table-layout: fixed; } .cd-fixed td { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cd-fixed .cx-chip { max-width: 100%; }
.cd-ellip { max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cd-src { white-space: nowrap; }
.cd-deal-tiles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px; }
.cd-dt { display: grid; grid-template-columns: auto 1fr; align-items: center; column-gap: 8px; padding: 8px 10px; border-radius: 9px; color: #fff; border: 1px solid transparent; }
.cd-dt span { grid-row: span 2; font-size: 24px; } .cd-dt b { font-size: 22px; line-height: 1; } .cd-dt small { font-size: 11.5px; line-height: 1.15; }
.cd-dt.green { background: linear-gradient(180deg, #1f9a52, #0f6a37); border-color: #3fd07b; } .cd-dt.blue { background: linear-gradient(180deg, #2f7fd6, #1a4f99); border-color: #5aa7f0; }
.cd-dt.gold { background: linear-gradient(180deg, #8a6416, #5e430c); border-color: #f1c75b; } .cd-dt.purple { background: linear-gradient(180deg, #6c45c9, #4a2c91); border-color: #a27bf0; }
.cd-dt.red { background: linear-gradient(180deg, #c42e2a, #8e1a17); border-color: #ff6a61; }
.cd-steps { display: flex; align-items: flex-start; }
.cd-step { position: relative; display: flex; flex-direction: column; align-items: center; width: 64px; }
.cd-step i { width: 14px; height: 14px; border-radius: 50%; border: 2px solid #c6d3e8; background: transparent; z-index: 1; }
.cd-step.done i { background: #2fd47a; border-color: #2fd47a; }
.cd-step small { font-size: 10px; color: #c6d3e8; margin-top: 3px; white-space: nowrap; }
.cd-step em { position: absolute; top: 6px; left: 39px; width: 50px; height: 2px; background: #c6d3e8; }
.cd-step em.done { background: #2fd47a; }
.cd-msg-grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 10px; }
.cd-msg-accounts { display: flex; flex-direction: column; gap: 8px; }
.cd-msg-counts { display: flex; flex-direction: column; gap: 8px; }
.cd-msg-counts div { display: grid; grid-template-columns: auto 1fr; column-gap: 10px; align-items: center; padding: 8px 10px; border-radius: 9px; border: 1px solid rgba(64, 140, 230, .45); background: rgba(8, 22, 46, .9); }
.cd-msg-counts span { grid-row: span 2; font-size: 26px; color: #f1c75b; } .cd-msg-counts b { font-size: 15px; } .cd-msg-counts em { font-style: normal; color: #ff5a5a; font-weight: 800; font-size: 14px; }
.cd-open { margin-top: 10px; background: linear-gradient(180deg, #8a6416, #5e430c); border-color: #f1c75b; color: #fff; }
.cd-pills { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.cd-radar { width: 64px; height: 64px; flex: none; border-radius: 50%; border: 2px solid #3fae4a; background: radial-gradient(circle, rgba(63, 174, 74, .25) 0 30%, transparent 31%), repeating-radial-gradient(circle, transparent 0 9px, rgba(63, 174, 74, .45) 10px 11px), conic-gradient(from 20deg, rgba(240, 210, 80, .55), transparent 25%); }
.cd-radar-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 8px; }
.cd-radar-tiles div { display: grid; grid-template-columns: auto 1fr; column-gap: 6px; align-items: center; padding: 8px; border-radius: 9px; border: 1px solid rgba(64, 140, 230, .45); background: rgba(8, 22, 46, .9); }
.cd-radar-tiles span { grid-row: span 2; font-size: 22px; } .cd-radar-tiles b { font-size: 22px; line-height: 1; } .cd-radar-tiles small { font-size: 12px; color: #c6d3e8; }
.cd-sig { margin: 1px 3px 1px 0; font-size: 10.5px; }
@media (max-width: 1400px) { .cd-kpis { grid-template-columns: repeat(4, minmax(0, 1fr)); } .cd-row2 { grid-template-columns: 1fr 1fr; } }
</style>
