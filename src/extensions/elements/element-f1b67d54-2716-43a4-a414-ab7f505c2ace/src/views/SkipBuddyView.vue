<template>
  <div class="cx-page skipbuddy">
    <div class="cx-panel sb-title">
      <span class="sb-mag"><HhIcon name="search" /></span>
      <div class="sb-title-text"><h1>SkipBuddy™ | Smart Trace Queue</h1><p>Trace only what needs tracing.</p></div>
      <div class="sb-divider"></div>
      <ol class="sb-steps">
        <li><b>1</b><span>Check in<br>HushHawk</span></li><i><HhIcon name="arrowRight" :size="13" /></i>
        <li><b>2</b><span>Find Missing /<br>Outdated Contacts</span></li><i><HhIcon name="arrowRight" :size="13" /></i>
        <li><b>3</b><span>Skip Trace<br>Only Those Records</span></li>
      </ol>
    </div>

    <div class="sb-kpis">
      <div class="cx-panel sb-kpi"><span><HhIcon name="library" /></span><div><small>Records Selected</small><b>{{ records.length }}</b></div></div>
      <div class="cx-panel sb-kpi"><span><HhIcon name="users" /></span><div><small>Already Have Contacts</small><b class="cx-gold">{{ countBy('Current') }}</b></div></div>
      <div class="cx-panel sb-kpi"><span><HhIcon name="user" /></span><div><small>Missing Contacts</small><b class="cx-gold">{{ countBy('Missing') + countBy('Partial') }}</b></div></div>
      <div class="cx-panel sb-kpi"><span><HhIcon name="refresh" /></span><div><small>Need Refresh</small><b class="cx-gold">{{ countBy('Need Refresh') }}</b></div></div>
      <div class="cx-panel sb-kpi"><span><HhIcon name="coins" /></span><div><small>Estimated Cost</small><b>{{ cost != null ? money(cost) : '—' }}</b><em>{{ costPer ? `(${selected.length} records × ${money(costPer)})` : 'set a cost per record' }}</em></div></div>
      <div class="cx-panel sb-kpi ready"><span><HhIcon name="target" /></span><div><small>Ready to Trace</small><b>{{ queue.length }}</b></div></div>
    </div>

    <div class="cx-row sb-main">
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="filter" /></span><div><h3>Select Records</h3></div></div>
        <div class="sb-src">
          <button v-for="s in sources" :key="s" :class="{ on: source === s }" @click="source = s">{{ s }}</button>
        </div>
        <template v-if="source !== 'Manual Search'">
          <label class="cx-field"><HhIcon name="mapPin" /> County<select v-model="county" class="cx-input sb-white" @change="load"><option value="">All counties</option><option v-for="c in counties" :key="c.code" :value="c.code">{{ c.name }}</option></select></label>
          <label class="cx-field"><HhIcon name="folder" /> Pillar / Signal<select v-model="pillar" class="cx-input sb-white" @change="load"><option value="">All Signals</option><option v-for="(n, c) in PILLARS" :key="c" :value="c">{{ n }}</option></select></label>
          <label class="cx-field"><HhIcon name="calendar" /> Date Range (Record Date)<select v-model.number="days" class="cx-input sb-white" @change="load"><option :value="0">All time</option><option :value="30">Last 30 Days</option><option :value="90">Last 90 Days</option><option :value="365">Last 12 Months</option></select></label>
        </template>
        <label v-else class="cx-field"><HhIcon name="search" /> Address, owner or parcel<input v-model="search" class="cx-input sb-white" placeholder="Type to filter…" /></label>
        <p class="sb-note"><span class="cx-up"><HhIcon name="check" /></span> Records with current, verified contacts can be excluded automatically.</p>
      </div>

      <div class="cx-panel light sb-queue">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="menu" /></span><div><h3>Trace Queue</h3></div><div class="cx-head-right"><b class="sb-ready">{{ queue.length }}</b>&nbsp;Records Ready to Trace</div></div>
        <div v-if="queue.length" class="cx-table-wrap sb-scroll">
          <table class="cx-table light sb-qt">
            <colgroup><col style="width:30px"><col style="width:22%"><col style="width:19%"><col style="width:15%"><col style="width:13%"><col style="width:11%"><col style="width:12%"><col style="width:8%"></colgroup>
            <thead><tr><th><input type="checkbox" :checked="allChecked" @change="toggleAll" /></th><th>Property Address</th><th>Owner / Entity</th><th>Signal</th><th>Contact</th><th>Last Traced</th><th>Missing</th><th>Est. Cost</th></tr></thead>
            <tbody>
              <tr v-for="r in queue" :key="r.propertyId">
                <td><input type="checkbox" :checked="picked.includes(r.propertyId)" @change="toggle(r)" /></td>
                <td><b>{{ r.address }}</b><br><small class="cx-muted">{{ r.city }}</small></td>
                <td>{{ r.owner || '—' }}</td>
                <td><span v-if="r.signals.length" class="cx-chip" :class="sigClass(r.signals[0])">{{ PILLARS[r.signals[0]] || r.signals[0] }}</span><span v-else class="cx-muted">—</span></td>
                <td><span class="cx-chip" :class="r.contactStatus === 'Need Refresh' ? 'yellow' : 'pink'">{{ r.contactStatus }}</span><span v-if="r.queued" class="cx-chip gray sb-q">Queued</span></td>
                <td>{{ r.lastTraced ? date(r.lastTraced) : '—' }}</td>
                <td>{{ r.missing.length ? r.missing.join(', ') : 'Refresh' }}</td>
                <td>{{ costPer ? money(costPer) : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'Nothing needs tracing with these filters.' : 'Loading…' }}</div>
        <div class="sb-qfoot"><label><input type="checkbox" :checked="allChecked" @change="toggleAll" /> <b>Select All ({{ queue.length }})</b></label><span>Selected: <b>{{ selected.length }}</b> &nbsp;|&nbsp; Est. Cost: <b>{{ cost != null ? money(cost) : '—' }}</b></span></div>
      </div>

      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="settings" /></span><div><h3>Review &amp; Run</h3></div></div>
        <ul class="sb-toggles">
          <li><label class="sb-switch"><input type="checkbox" v-model="opt.skipCurrent" /><i></i></label><span>Skip Records With Current Contacts</span></li>
          <li><label class="sb-switch"><input type="checkbox" v-model="opt.missingOnly" /><i></i></label><span>Trace Missing Fields Only</span></li>
          <li><label class="sb-switch"><input type="checkbox" v-model="opt.refreshStale" /><i></i></label><span>Refresh Stale Contacts<br><small>(Older Than 90 Days)</small></span></li>
        </ul>
        <label class="cx-field"><HhIcon name="folder" /> Trace Provider<select v-model="provider" class="cx-input sb-white"><option value="batchleads">BatchLeads (export &amp; upload)</option><option value="none" disabled>LexisNexis® — not connected</option></select></label>
        <label class="cx-field sb-costper">Cost per record ($)<input type="number" min="0" step="0.01" v-model.number="costPer" class="cx-input sb-white" placeholder="e.g. 0.12" @change="saveCost" /></label>
        <div class="sb-estimate"><span><HhIcon name="coins" /> Estimated Cost</span><b>{{ cost != null ? money(cost) : '—' }}</b><small>{{ costPer ? `(${selected.length} records × ${money(costPer)})` : '' }}</small></div>
        <button class="cx-btn gold block sb-run" :disabled="!selected.length || running" @click="run"><HhIcon name="play" /> {{ running ? 'Preparing…' : 'Run Selected Traces' }}</button>
        <p v-if="notice" class="sb-notice">{{ notice }}</p>
      </div>
    </div>

    <div class="cx-row sb-bottom">
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="clock" /></span><div><h3>Recent Trace Activity</h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="go('/skip-tracing?classic=1')"><HhIcon name="menu" /> View History</button></div></div>
        <table v-if="history.length" class="cx-table light"><thead><tr><th>Run Date</th><th>Records</th><th>Provider</th><th>Status</th></tr></thead>
          <tbody><tr v-for="h in history" :key="h.at"><td>{{ dateTime(h.at) }}</td><td>{{ h.count }}</td><td>{{ h.provider }}</td><td><span class="cx-chip green"><HhIcon name="check" /> {{ h.status }}</span></td></tr></tbody></table>
        <div v-else class="cx-empty">No trace runs yet.</div>
      </div>
      <div class="cx-panel">
        <div class="sb-next-head"><b class="cx-gold"><HhIcon name="arrowRight" /> Next Step:</b> Use traced contacts to take action.</div>
        <div class="sb-next">
          <button class="cx-btn" @click="go('/contacts')"><HhIcon name="user" /> Review &amp; Verify</button>
          <button class="cx-btn" @click="go('/seller-leads')"><HhIcon name="users" /> Send to Seller Leads</button>
          <button class="cx-btn" @click="go('/marketing')"><HhIcon name="megaphone" /> Send to Marketing</button>
          <button class="cx-btn" @click="go('/direct-mail')"><HhIcon name="file" /> Generate Letters</button>
        </div>
      </div>
    </div>

    <div class="cx-footer-bar sb-compliance">
      <b><HhIcon name="shield" /> Compliance &amp; Data Protection</b><i>|</i><span><span class="cx-up"><HhIcon name="check" /></span> DNC Check (Do Not Call)</span><i>|</i><span><span class="cx-up"><HhIcon name="check" /></span> Duplicate Prevention</span><i>|</i><span><span class="cx-up"><HhIcon name="check" /></span> Suppression Screening (DNC, Do Not Contact, Internal)</span><i>|</i><span><span class="cx-up"><HhIcon name="check" /></span> No Automatic Outreach Without Review</span>
    </div>
  </div>
</template>

<script>
import { toCsv, downloadCsv } from '../csv.js';
const PILLARS = { FC: 'Foreclosure', PFC: 'Pre-Foreclosure', TAX: 'Tax Delinquent', TCERT: 'Tax Certificate', CODE: 'Code / Municipal', PRB: 'Probate', INH: 'Inherited', VAC: 'Vacant', ML: 'Municipal Lien', EVI: 'Eviction', DIV: 'Divorce', ABS: 'Absentee Owner', OOS: 'Out-of-State Owner' };

export default {
  name: 'SkipBuddyView',
  data() {
    return {
      PILLARS, loaded: false, all: [], picked: [], source: 'From HushHawk', sources: ['From HushHawk', 'Saved List', 'Manual Search'], search: '',
      county: '', pillar: '', days: 90, counties: [], provider: 'batchleads', costPer: null, running: false, notice: '',
      opt: { skipCurrent: true, missingOnly: true, refreshStale: true }, history: []
    };
  },
  computed: {
    records() {
      const q = this.search.trim().toLowerCase();
      let r = this.all;
      if (this.source === 'Saved List') r = r.filter(x => x.queued);
      if (this.source === 'Manual Search' && q) r = r.filter(x => [x.address, x.city, x.owner, x.parcel].join(' ').toLowerCase().includes(q));
      return r;
    },
    queue() {
      return this.records.filter(r => {
        if (r.contactStatus === 'Current') return !this.opt.skipCurrent;
        if (r.contactStatus === 'Need Refresh') return this.opt.refreshStale;
        return true;
      });
    },
    selected() { return this.queue.filter(r => this.picked.includes(r.propertyId)); },
    allChecked() { return this.queue.length > 0 && this.selected.length === this.queue.length; },
    cost() { return this.costPer ? Math.round(this.selected.length * this.costPer * 100) / 100 : null; }
  },
  async mounted() {
    try { this.costPer = Number(localStorage.getItem('hh_skip_cost')) || null; this.history = JSON.parse(localStorage.getItem('hh_skip_history') || '[]'); } catch (e) { /* ignore */ }
    this.load();
  },
  methods: {
    async load() {
      this.loaded = false;
      const q = new URLSearchParams(); if (this.county) q.set('county', this.county); if (this.pillar) q.set('pillar', this.pillar); if (this.days) q.set('days', this.days);
      try { const r = await fetch('/api/v1/skip-tracing/candidates?' + q); const j = await r.json(); this.all = j.records || []; if (j.counties) this.counties = j.counties; } catch (e) { this.all = []; }
      this.picked = this.queue.map(r => r.propertyId);
      this.loaded = true;
    },
    go(path, e) { if (e) e.preventDefault(); if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path; },
    countBy(s) { return this.records.filter(r => r.contactStatus === s).length; },
    toggle(r) { this.picked = this.picked.includes(r.propertyId) ? this.picked.filter(x => x !== r.propertyId) : [...this.picked, r.propertyId]; },
    toggleAll() { this.picked = this.allChecked ? [] : this.queue.map(r => r.propertyId); },
    sigClass(c) { return ['FC', 'PFC'].includes(c) ? 'red' : c === 'PRB' ? 'purple' : ['TAX', 'TCERT'].includes(c) ? 'blue' : c === 'CODE' ? 'green' : 'orange'; },
    money(n) { return '$' + Number(n).toFixed(2); },
    date(v) { try { return new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); } catch (e) { return '—'; } },
    dateTime(v) { try { return new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return '—'; } },
    saveCost() { try { localStorage.setItem('hh_skip_cost', String(this.costPer || '')); } catch (e) { /* ignore */ } },
    // BatchLeads runs the trace: the selected properties are queued here and exported as a file for BatchLeads.
    // Results come back through the BatchLeads webhook and fill in the phones and emails.
    async run() {
      const rows = this.selected; if (!rows.length) return;
      if (!window.confirm(`Queue ${rows.length} propert${rows.length === 1 ? 'y' : 'ies'} for skip tracing and download the BatchLeads file?`)) return;
      this.running = true; this.notice = '';
      try {
        const r = await fetch('/api/v1/county-records/push-to-skip-trace', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recordIds: rows.map(x => x.propertyId) }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'The records could not be queued.');
        const headers = ['Owner Name', 'Property Address', 'City / State / ZIP', 'County', 'Parcel (APN)', 'Missing'];
        downloadCsv(`skipbuddy_batchleads_${new Date().toISOString().slice(0, 10)}.csv`, toCsv(headers, rows.map(x => [x.owner, x.address, x.city, x.county, x.parcel, x.missing.join(' + ') || 'Refresh'])));
        this.history = [{ at: new Date().toISOString(), count: rows.length, provider: 'BatchLeads', status: 'Queued & exported' }, ...this.history].slice(0, 10);
        try { localStorage.setItem('hh_skip_history', JSON.stringify(this.history)); } catch (e) { /* ignore */ }
        this.notice = `${rows.length} queued and the BatchLeads file is downloaded. Upload it in BatchLeads and run the trace; results come back here automatically.`;
        this.load();
      } catch (e) { this.notice = e.message; }
      this.running = false;
    }
  }
};
</script>

<style scoped>
.sb-title { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 18px; }
.sb-mag { font-size: 44px; line-height: 1; }
.sb-title-text h1 { margin: 0; font-size: 30px; font-weight: 800; color: #fff; } .sb-title-text p { margin: 0; color: #dbe5f5; font-size: 15px; font-weight: 600; }
.sb-divider { width: 2px; align-self: stretch; background: linear-gradient(180deg, transparent, #f1c75b, transparent); }
.sb-steps { display: flex; align-items: center; gap: 10px; list-style: none; margin: 0 0 0 auto; padding: 8px 14px; border-radius: 12px; border: 1px solid rgba(64, 140, 230, .45); background: rgba(8, 22, 46, .9); }
.sb-steps li { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #fff; font-weight: 600; }
.sb-steps li b { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; font-weight: 800; }
.sb-steps i { font-style: normal; color: #f1c75b; font-size: 20px; }
.sb-kpis { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; }
.sb-kpi { display: flex; align-items: center; gap: 10px; padding: 10px 14px; }
.sb-kpi > span { font-size: 30px; } .sb-kpi small { display: block; font-size: 13px; color: #dbe5f5; font-weight: 700; } .sb-kpi b { display: block; font-size: 28px; font-weight: 800; color: #fff; line-height: 1.1; }
.sb-kpi em { display: block; font-style: normal; font-size: 11px; color: #9fb2cf; }
.sb-kpi.ready { border: 2px solid #f1c75b; box-shadow: 0 0 16px rgba(241, 199, 91, .3); }
.sb-main { grid-template-columns: minmax(250px, .9fr) minmax(0, 2.6fr) minmax(270px, 1fr); }
.sb-src { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin-bottom: 10px; }
.sb-src button { padding: 8px 4px; border-radius: 8px; border: 1px solid rgba(64, 140, 230, .45); background: #0b1d3d; color: #fff; font: 700 12px 'Plus Jakarta Sans', Arial, sans-serif; cursor: pointer; }
.sb-src button.on { background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; }
.sb-white { background: #fff !important; color: #13213a !important; }
.cx-field { margin-bottom: 10px; font-weight: 700; color: #fff; }
.sb-note { margin: 4px 0 0; font-size: 12.5px; color: #dbe5f5; }
.sb-queue .cx-head-right { font-size: 14px; color: #13213a; font-weight: 700; } .sb-ready { color: #b88a12; font-size: 18px; }
.sb-scroll { max-height: 430px; } .sb-qt { table-layout: fixed; width: 100%; } .sb-qt td, .sb-qt th { overflow: hidden; text-overflow: ellipsis; } .sb-qt .cx-chip { max-width: 100%; overflow: hidden; text-overflow: ellipsis; } .sb-queue .cx-table td, .sb-queue .cx-table th { padding: 6px 6px; font-size: 12px; } .sb-queue .cx-table td small { white-space: nowrap; }
.sb-queue .cx-table { font-size: 12px; } .sb-queue .cx-table th, .sb-queue .cx-table td { padding: 7px 6px; }
.sb-q { margin-left: 4px; }
.sb-qfoot { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 8px; font-size: 13px; color: #13213a; }
.sb-toggles { list-style: none; margin: 0 0 12px; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.sb-toggles li { display: flex; align-items: center; gap: 10px; font-size: 13px; color: #fff; font-weight: 600; } .sb-toggles small { color: #9fb2cf; font-weight: 500; }
.sb-switch { position: relative; width: 42px; height: 22px; flex: none; } .sb-switch input { opacity: 0; width: 0; height: 0; }
.sb-switch i { position: absolute; inset: 0; border-radius: 999px; background: #3a4a63; transition: background .2s; cursor: pointer; }
.sb-switch i::after { content: ''; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform .2s; }
.sb-switch input:checked + i { background: #23a35a; } .sb-switch input:checked + i::after { transform: translateX(20px); }
.sb-costper { margin-top: 6px; }
.sb-estimate { display: grid; grid-template-columns: 1fr auto; padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(64, 140, 230, .45); background: rgba(8, 22, 46, .9); margin: 6px 0 10px; color: #fff; font-weight: 700; }
.sb-estimate b { font-size: 22px; } .sb-estimate small { grid-column: span 2; color: #9fb2cf; font-weight: 500; text-align: right; }
.sb-run { padding: 14px; font-size: 18px; }
.sb-notice { margin: 8px 0 0; font-size: 12.5px; color: #6fe0ae; }
.sb-bottom { grid-template-columns: 1fr 1.4fr; }
.sb-next-head { font-size: 15px; color: #fff; margin-bottom: 10px; }
.sb-next { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; } .sb-next .cx-btn { padding: 14px 8px; font-size: 14px; }
.sb-compliance { justify-content: space-between; flex-wrap: wrap; } .sb-compliance i { font-style: normal; color: #f1c75b; }
@media (max-width: 1700px) { .sb-main { grid-template-columns: 220px minmax(0, 1fr) 250px; } }
@media (max-width: 1450px) { .sb-main { grid-template-columns: 1fr 1fr; } .sb-main > .sb-queue { grid-column: 1 / -1; grid-row: 1; } }
@media (max-width: 1400px) { .sb-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); } .sb-next { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
