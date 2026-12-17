<template>
  <div class="cx-page countyops">
    <div class="cx-panel co-title">
      <span class="co-db"><HhIcon name="database" /></span>
      <div class="co-title-text"><h1>County Data Operations</h1><p>Florida Statewide County-Data Collection &amp; Source-Management Control Center</p></div>
      <div class="co-divider"></div>
      <div class="co-fl"><HhIcon name="map" /> FLORIDA<br>STATEWIDE</div>
      <ul class="co-checks">
        <li><span class="cx-gold"><HhIcon name="check" /></span> Collects county records from official &amp; approved sources</li>
        <li><span class="cx-gold"><HhIcon name="check" /></span> Syncs, organizes, and validates data in one place</li>
        <li><span class="cx-gold"><HhIcon name="check" /></span> Shows exactly how many records you have by category and by county</li>
      </ul>
    </div>

    <div class="co-kpis">
      <div class="cx-panel co-kpi"><span><HhIcon name="map" /></span><div><b>{{ k.counties ?? '—' }}</b><small>Florida Counties</small><em>({{ k.activeCounties ?? 0 }} with records)</em></div></div>
      <div class="cx-panel co-kpi"><span><HhIcon name="library" /></span><div><b>{{ priority.length }}</b><small>Priority Counties</small><em>({{ priority.map(c => c.name.replace(' County', '')).join(', ') || '—' }})</em></div></div>
      <div class="cx-panel co-kpi"><span><HhIcon name="database" /></span><div><b>{{ num(k.records) }}</b><small>Total Records Pulled</small><em class="cx-up"><HhIcon name="trendingUp" :size="12" /> +{{ num(k.added7) }} (7 Days)</em></div></div>
      <div class="cx-panel co-kpi"><span><HhIcon name="refresh" /></span><div><b>{{ num(k.updated7) }}</b><small>Updated Records</small><em>(7 Days)</em></div></div>
      <div class="cx-panel co-kpi"><span><HhIcon name="calendar" /></span><div><b>{{ k.lastScan ? date(k.lastScan) : '—' }}</b><small>Last Full Sync</small><em>{{ k.lastScan ? time(k.lastScan) : 'not run yet' }}</em></div></div>
      <div class="cx-panel co-kpi"><span><HhIcon name="activity" /></span><div><b>{{ k.sourceHealth != null ? k.sourceHealth + '%' : '—' }}</b><small>Source Health</small><em>(Across All Counties)</em></div></div>
    </div>

    <CountyLeadFinder />

    <div class="cx-row co-mid">
      <div class="co-leftcol">
        <div class="cx-row co-two">
          <div class="cx-panel">
            <div class="cx-head"><span class="cx-ico"><HhIcon name="star" /></span><div><h3>Priority Counties <small class="cx-muted">(Primary Focus)</small></h3></div></div>
            <ul class="co-prio">
              <li v-for="(c, i) in priority" :key="c.code" :class="{ on: i === 0 }"><span><HhIcon name="mapPin" /></span><b>{{ c.name }}</b><em>{{ i === 0 ? 'Primary' : 'Priority' }}</em></li>
              <li v-if="!priority.length" class="cx-muted">No priority county yet. Star one in the County Registry below.</li>
            </ul>
          </div>
          <div class="cx-panel co-map">
            <div class="cx-head"><span class="cx-ico"><HhIcon name="map" /></span><div><h3>Florida County Coverage</h3></div></div>
            <div class="co-map-body">
              <div>
                <p class="co-big"><b>{{ k.counties ?? '—' }}</b> Counties</p>
                <ul class="cx-list"><li><span class="cx-up"><HhIcon name="check" /></span>{{ k.activeCounties ?? 0 }} with records</li><li><span class="cx-up"><HhIcon name="check" /></span>{{ priority.length }} Priority Counties</li><li><span class="cx-up"><HhIcon name="check" /></span>Statewide parcel roll available</li></ul>
              </div>
              <div class="co-fl-wrap">
                <svg :viewBox="flView" class="co-fl-svg" role="img" aria-label="Map of Florida's 67 counties">
                  <path v-for="c in mapCounties" :key="c.fips" :d="c.d" :class="c.state"><title>{{ c.name }} County: {{ c.label }}</title></path>
                  <text v-for="c in mapCounties.filter(x => x.state === 'on')" :key="'t' + c.fips" :x="c.cx" :y="c.cy" class="co-fl-lbl">{{ c.name }}</text>
                </svg>
                <div class="co-fl-key"><span><i class="on"></i>Has records</span><span><i class="reg"></i>Set up, no records yet</span><span><i></i>Not set up</span></div>
              </div>
            </div>
          </div>
        </div>
        <div class="cx-panel co-scan">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="settings" /></span><div><h3>Scan Controls <small class="cx-muted">— Collect, Sync &amp; Update County Data</small></h3></div></div>
          <div class="co-scan-row">
            <button class="cx-btn gold co-run" :disabled="scanning" @click="runScan"><HhIcon name="play" /> {{ scanning ? 'Scanning…' : 'Run County Scan' }}</button>
            <label class="cx-field">Scan Scope<select class="cx-input co-white"><option>All registered counties</option></select></label>
            <label class="cx-field">Record Sources<select class="cx-input co-white"><option>County property roll (FL DOR)</option></select></label>
            <label class="cx-field">Data Type<select class="cx-input co-white"><option>Owner, value &amp; absentee checks</option></select></label>
          </div>
          <p v-if="scanNote" class="co-note">{{ scanNote }}</p>
        </div>
      </div>

      <div class="cx-panel co-cats">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="library" /></span><div><h3>Signal Category Totals <small class="cx-muted">— Records Pulled from Total Dataset</small></h3><p>How the recorded signals break down by category</p></div><div class="cx-head-right"><span class="co-total">TOTAL SIGNALS: <b>{{ num(d.totalSignals) }}</b></span></div></div>
        <div class="co-cat-grid">
          <div v-for="c in d.categories" :key="c.key" class="co-cat" :class="{ zero: !c.count }"><b><HhIcon :name="catIcon[c.key]" /> {{ c.label }}</b><strong>{{ num(c.count) }}</strong><small>{{ c.pct }}% of Total</small></div>
        </div>
        <div class="co-cat-total">Total: <b>{{ num(d.totalSignals) }} Signals</b> &nbsp;|&nbsp; <b>{{ d.totalSignals ? '100%' : '0%' }}</b> of recorded data (all categories, all counties)</div>
      </div>
    </div>

    <div class="cx-row co-bottom">
      <div class="cx-panel light co-registry">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3>County Registry <small class="cx-muted">— Records by County &amp; Scan Status ({{ d.registry.length }} of 67 set up)</small></h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="all67 = !all67">{{ all67 ? 'Show set-up counties' : 'View All 67 Counties' }}</button><input v-model="q" class="cx-input co-white" placeholder="Search county by name..." /></div></div>
        <div class="cx-table-wrap co-scroll" tabindex="0" aria-label="County registry, scroll to see every county"><table class="cx-table light co-table">
          <thead><tr><th>#</th><th title="Star a county to make it a priority county">Priority</th><th>County</th><th>Status</th><th>Total Records</th><th v-for="c in shortCats" :key="c.key">{{ c.short }}</th><th>Last Scan</th><th>Last Updated</th></tr></thead>
          <tbody><tr v-for="(c, i) in rows" :key="c.code" :class="{ 'co-focus': isFocus(c) }"><td>{{ i + 1 }}</td>
            <td><button v-if="!c.missing" class="co-star" :class="{ on: isFocus(c) }" :disabled="savingFocus" :title="isFocus(c) ? 'Remove from priority counties' : 'Make this a priority county'" :aria-pressed="isFocus(c)" @click="toggleFocus(c)"><HhIcon name="star" :size="14" /></button></td>
            <td><b>{{ c.name }}</b><small v-if="c.cities && c.cities.length" class="co-cities">{{ c.cities.join(', ') }}</small></td><td><span class="cx-chip" :class="c.records ? 'green' : 'gray'">{{ c.records ? 'Active' : c.missing ? 'Not set up' : 'Registered' }}</span></td><td><b>{{ num(c.records) }}</b></td><td v-for="s in shortCats" :key="s.key">{{ num(c.pillars[s.key]) }}</td><td>{{ c.last_scan ? date(c.last_scan) : '—' }}</td><td>{{ c.last_update ? dateTime(c.last_update) : '—' }}</td></tr>
            <tr v-if="!rows.length"><td :colspan="8 + shortCats.length" class="cx-muted">No county matches “{{ q }}”.</td></tr></tbody>
        </table></div>
        <div class="co-pager"><span class="cx-muted co-updated"><HhIcon name="clock" :size="13" /> Last updated {{ d.lastUpdate ? dateTime(d.lastUpdate) : '—' }} · Page loaded {{ d.generatedAt ? dateTime(d.generatedAt) : '—' }} · {{ rows.length }} counties (scroll for more)</span>
          <span v-if="focusNote" class="cx-muted">{{ focusNote }}</span>
          <button class="cx-btn sm" @click="exportCsv"><HhIcon name="download" /> Export County Data ({{ rows.length }})</button></div>
      </div>
      <div class="co-rightcol">
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="activity" /></span><div><h3>Source Health &amp; Sync Status</h3></div></div>
          <div class="co-health">
            <div class="co-ring" :style="{ '--pct': (k.sourceHealth || 0) + '%' }"><b>{{ k.sourceHealth != null ? k.sourceHealth + '%' : '—' }}</b><small>{{ k.sourceHealth >= 95 ? 'Healthy' : k.sourceHealth != null ? 'Check' : 'No scan yet' }}</small></div>
            <ul class="cx-list">
              <li><span class="cx-up"><HhIcon name="check" /></span>Successful Scans <b class="co-r">{{ last ? last.checked : 0 }}</b></li>
              <li><span class="cx-gold"><HhIcon name="alert" /></span>Completed w/ Warnings (not on roll) <b class="co-r">{{ last ? last.notOnRoll : 0 }}</b></li>
              <li><span class="cx-down"><HhIcon name="x" /></span>Failed / Errors <b class="co-r">{{ last ? last.failedCount : 0 }}</b></li>
              <li><span class="cx-muted"><HhIcon name="dot" /></span>New Signals Found <b class="co-r">{{ last ? last.eventsCreated : 0 }}</b></li>
            </ul>
            <ul class="cx-list co-sync">
              <li><span class="cx-up"><HhIcon name="check" /></span>Source: FL DOR roll</li>
              <li><span class="cx-up"><HhIcon name="check" /></span>Last Sync: {{ k.lastScan ? dateTime(k.lastScan) : '—' }}</li>
              <li><span class="cx-up"><HhIcon name="check" /></span>Next Run: every 12 hours</li>
              <li><span class="cx-up"><HhIcon name="check" /></span>Auto Sync: <span class="cx-chip green">ON</span></li>
            </ul>
          </div>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="library" /></span><div><h3>Data Collection Queue <small class="cx-muted">— County Data Ingest &amp; Processing</small></h3></div></div>
          <table class="cx-table light"><thead><tr><th>Task</th><th>Counties</th><th>Status</th><th>Progress</th></tr></thead>
            <tbody><tr v-for="t in queue" :key="t.task"><td><b>{{ t.task }}</b> {{ t.sub }}</td><td>{{ k.activeCounties ?? 0 }}</td><td><span class="cx-chip" :class="t.cls">{{ t.status }}</span></td><td><span class="co-bar"><i :style="{ width: t.pct + '%' }"></i></span> {{ t.pct }}%</td></tr></tbody></table>
        </div>
        <div class="co-send">
          <button class="cx-btn gold" @click="go('/skip-tracing')"><HhIcon name="users" /> Send to Outreach Workspace <HhIcon name="chevronRight" /></button><span>or</span>
          <button class="cx-btn" @click="go('/direct-mail')"><HhIcon name="download" /> Export to Contact / Letters <HhIcon name="chevronRight" /></button>
        </div>
      </div>
    </div>
    <p v-if="error" class="cx-muted">{{ error }}</p>
  </div>
</template>

<script>
import { toCsv, downloadCsv } from '../csv.js';
import CountyLeadFinder from './CountyLeadFinder.vue';
import { countyKey } from './floridaMap.js';
import { FL_COUNTIES, FL_VIEWBOX } from './flCounties.js';
// Every Florida county, so the registry shows what is not set up yet.
const FLORIDA = 'Alachua,Baker,Bay,Bradford,Brevard,Broward,Calhoun,Charlotte,Citrus,Clay,Collier,Columbia,DeSoto,Dixie,Duval,Escambia,Flagler,Franklin,Gadsden,Gilchrist,Glades,Gulf,Hamilton,Hardee,Hendry,Hernando,Highlands,Hillsborough,Holmes,Indian River,Jackson,Jefferson,Lafayette,Lake,Lee,Leon,Levy,Liberty,Madison,Manatee,Marion,Martin,Miami-Dade,Monroe,Nassau,Okaloosa,Okeechobee,Orange,Osceola,Palm Beach,Pasco,Pinellas,Polk,Putnam,St. Johns,St. Lucie,Santa Rosa,Sarasota,Seminole,Sumter,Suwannee,Taylor,Union,Volusia,Wakulla,Walton,Washington'.split(',');
const plain = countyKey;
const SHORT = { FC: 'Foreclosure', PRB: 'Probate', TAX: 'Tax Delinq.', CODE: 'Code/Muni.', PERMIT: 'Permits', OWN: 'Ownership', EVI: 'Evictions', VAC: 'Vacant', DIV: 'Divorce', INH: 'Inherited' };
export default {
  name: 'CountyOpsView',
  components: { CountyLeadFinder },
  data() {
    return { d: { kpis: {}, categories: [], registry: [], totalSignals: 0, lastScan: null }, error: '', q: '', all67: false, savingFocus: false, focusNote: '', scanning: false, scanNote: '',
      catIcon: { FC: 'home', PRB: 'landmark', TAX: 'coins', CODE: 'building', PERMIT: 'clipboard', OWN: 'refresh', EVI: 'scale', VAC: 'houseAlert', DIV: 'users', INH: 'sprout' } };
  },
  computed: {
    k() { return this.d.kpis || {}; },
    last() { return this.d.lastScan; },
    // Priority counties are the ones the team starred (saved on the server); a county with a stray record is not promoted.
    priority() { const reg = this.d.registry || []; return (this.d.focus || []).map(code => reg.find(c => c.code === code)).filter(Boolean); },
    flView: () => FL_VIEWBOX,
    // Real county outlines (U.S. Census), coloured from the registry: records, set up with none yet, or not set up.
    mapCounties() {
      const reg = new Map((this.d.registry || []).map(c => [plain(c.name), c]));
      return FL_COUNTIES.map(f => { const r = reg.get(plain(f.name)); const state = r ? (r.records > 0 ? 'on' : 'reg') : 'off';
        return { ...f, state, label: r ? (r.records > 0 ? this.num(r.records) + (r.records === 1 ? ' record' : ' records') : 'set up, no records yet') : 'not set up' }; });
    },
    shortCats() { return Object.entries(SHORT).map(([key, short]) => ({ key, short })); },
    everyCounty() { const have = new Set((this.d.registry || []).map(c => plain(c.name))); return [...(this.d.registry || []), ...FLORIDA.filter(n => !have.has(plain(n))).map(n => ({ code: 'x-' + n, name: n + ' County', records: 0, pillars: {}, missing: true }))]; },
    rows() { const q = this.q.trim().toLowerCase(); return (this.all67 || q ? this.everyCounty : this.d.registry || []).filter(c => !q || c.name.toLowerCase().includes(q)); },
    queue() {
      const s = this.scanning;
      return [
        { task: 'Daily Record Pull', sub: '(County Roll)', status: s ? 'Running' : 'Scheduled', cls: s ? 'blue' : 'gray', pct: s ? 50 : 0 },
        { task: 'Source Sync', sub: '(Updates & Changes)', status: s ? 'Queued' : 'Scheduled', cls: 'gray', pct: 0 },
        { task: 'Data Validation', sub: '(Quality & Dedupe)', status: 'Automatic', cls: 'green', pct: 100 },
        { task: 'Update Index', sub: '(Search & Reports)', status: 'Automatic', cls: 'green', pct: 100 }
      ];
    }
  },
  watch: { q() { this.scrollTop(); }, all67() { this.scrollTop(); } },
  mounted() { this.load(); },
  methods: {
    async load() { try { const r = await fetch('/api/v1/county-data/overview'); const j = await r.json(); if (!r.ok) throw new Error(j.error); this.d = j; } catch (e) { this.error = 'County data could not be loaded: ' + e.message; } },
    async runScan() {
      if (!window.confirm('Run the county roll check now for every registered property? It can take a few minutes.')) return;
      this.scanning = true; this.scanNote = '';
      try { const r = await fetch('/api/v1/county-data/scan', { method: 'POST' }); const j = await r.json(); if (!r.ok) throw new Error(j.error); this.scanNote = `Checked ${j.checked}, new signals ${j.eventsCreated}, resolved ${j.eventsResolved}, not on roll ${j.notOnRoll}, failed ${j.failedCount}.`; await this.load(); }
      catch (e) { this.scanNote = e.message; }
      this.scanning = false;
    },
    exportCsv() { downloadCsv(`county_registry_${new Date().toISOString().slice(0, 10)}.csv`, toCsv(['County', 'Code', 'Records', ...Object.values(SHORT), 'Last Scan'], this.rows.map(c => [c.name, c.code, c.records, ...Object.keys(SHORT).map(k => c.pillars[k]), c.last_scan || '']))); },
    go(path) { if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path; },
    num(n) { return n == null ? '—' : Number(n).toLocaleString('en-US'); },
    scrollTop() { const el = this.$el && this.$el.querySelector && this.$el.querySelector('.co-scroll'); if (el) el.scrollTop = 0; },
    isFocus(c) { return (this.d.focus || []).includes(c.code); },
    async toggleFocus(c) {
      const was = this.d.focus || [], next = this.isFocus(c) ? was.filter(x => x !== c.code) : [...was, c.code];
      this.savingFocus = true; this.focusNote = '';
      try {
        const r = await fetch('/api/v1/county-data/focus', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codes: next }) }), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        this.d = { ...this.d, focus: j.focus }; this.focusNote = c.name + (j.focus.includes(c.code) ? ' is now a priority county.' : ' is no longer a priority county.');
      } catch (e) { this.focusNote = 'Not saved: ' + e.message; }
      this.savingFocus = false;
    },
    date(v) { try { return new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); } catch (e) { return '—'; } },
    time(v) { try { return '(' + new Date(v).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) + ')'; } catch (e) { return ''; } },
    dateTime(v) { return this.date(v) + ', ' + this.time(v).replace(/[()]/g, ''); }
  }
};
</script>

<style scoped>
.co-title { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 18px; }
.co-db { font-size: 44px; line-height: 1; }
.co-title-text h1 { margin: 0; font-size: 30px; font-weight: 800; color: #fff; } .co-title-text p { margin: 0; color: #dbe5f5; font-size: 14px; font-weight: 600; }
.co-divider { width: 2px; align-self: stretch; background: linear-gradient(180deg, transparent, #f1c75b, transparent); }
.co-fl { padding: 8px 16px; border-radius: 10px; background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; font-weight: 800; font-size: 15px; line-height: 1.15; text-align: center; }
.co-checks { list-style: none; margin: 0 0 0 auto; padding: 0; font-size: 13px; color: #fff; display: flex; flex-direction: column; gap: 3px; }
.co-kpis { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; }
.co-kpi { display: flex; align-items: center; gap: 10px; padding: 10px 12px; } .co-kpi > span { font-size: 30px; }
.co-kpi b { display: block; font-size: 22px; color: #fff; font-weight: 800; line-height: 1.1; } .co-kpi small { display: block; font-size: 13px; color: #dbe5f5; font-weight: 700; } .co-kpi em { display: block; font-style: normal; font-size: 11px; color: #f1c75b; }
.co-mid { grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); }
.co-leftcol { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.co-two { grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); }
.co-prio { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.co-prio li { display: grid; grid-template-columns: 20px 1fr auto; align-items: center; gap: 6px; padding: 5px 8px; border-radius: 8px; color: #fff; font-size: 14px; }
.co-prio li.on { border: 1px solid #f1c75b; background: rgba(241, 199, 91, .12); }
.co-prio em { font-style: normal; font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 7px; background: rgba(255, 255, 255, .1); } .co-prio li.on em { background: #f1c75b; color: #18130a; }
.co-map-body { display: grid; grid-template-columns: 1fr; gap: 6px; } .co-map-body > div:first-child { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 14px; } .co-map-body .co-big { margin: 0; } .co-map-body .cx-list { margin: 0; }
.co-big { margin: 0 0 6px; color: #fff; font-size: 16px; } .co-big b { font-size: 28px; color: #f1c75b; }
.co-fl-wrap { min-width: 0; } .co-fl-svg { width: 100%; height: auto; display: block; filter: drop-shadow(0 0 8px rgba(80, 160, 255, .35)); }
.co-fl-svg path { fill: #1a3d6e; stroke: #5d8fcf; stroke-width: .5; stroke-linejoin: round; transition: fill .15s; } .co-fl-svg path:hover { fill: #2d63a8; }
.co-fl-svg path.reg { fill: #3a6fb4; } .co-fl-svg path.on { fill: #f1c75b; stroke: #fff3c4; } .co-fl-svg path.on:hover { fill: #ffd977; }
.co-fl-lbl { font-size: 11px; font-weight: 700; fill: #fff; text-anchor: middle; paint-order: stroke; stroke: #0b1a33; stroke-width: 2px; pointer-events: none; }
.co-fl-key { display: flex; flex-wrap: wrap; gap: 4px 10px; margin-top: 6px; font-size: 11px; color: #9fb0c8; } .co-fl-key i { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 4px; background: #1a3d6e; border: 1px solid #5d8fcf; vertical-align: -1px; } .co-fl-key i.on { background: #f1c75b; border-color: #fff3c4; } .co-fl-key i.reg { background: #3a6fb4; }
.co-scan-row { display: grid; grid-template-columns: 1.1fr 1fr 1fr 1fr; gap: 8px; align-items: end; }
.co-run { padding: 12px; font-size: 15px; } .co-white { background: #fff !important; color: #13213a !important; }
.co-note { margin: 8px 0 0; color: #6fe0ae; font-size: 12.5px; }
.co-cats .cx-head-right { align-self: center; }
.co-total { padding: 6px 12px; border-radius: 8px; border: 1px solid #f1c75b; color: #fff; font-weight: 700; } .co-total b { color: #f1c75b; font-size: 18px; }
.co-cat-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.co-cat { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 6px; border-radius: 10px; border: 1px solid #f1c75b; background: rgba(8, 22, 46, .9); text-align: center; }
.co-cat.zero { border-color: rgba(120, 160, 220, .35); } .co-cat b { font-size: 13px; color: #fff; } .co-cat strong { font-size: 22px; color: #fff; font-weight: 800; } .co-cat small { color: #dbe5f5; font-size: 12px; }
.co-cat-total { margin-top: 10px; padding: 8px; border-radius: 10px; border: 1px solid rgba(64, 140, 230, .45); text-align: center; color: #fff; font-size: 15px; } .co-cat-total b { color: #f1c75b; }
.co-bottom { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); }
.co-table { font-size: 12px; } .co-table th, .co-table td { padding: 6px 6px; white-space: nowrap; }
.co-scroll { max-height: 440px; overflow: auto; scrollbar-width: thin; scrollbar-color: #d4af37 rgba(4, 24, 45, .12); border-radius: 8px; }
.co-scroll::-webkit-scrollbar { width: 10px; height: 10px; } .co-scroll::-webkit-scrollbar-track { background: rgba(4, 24, 45, .08); border-radius: 8px; } .co-scroll::-webkit-scrollbar-thumb { background: linear-gradient(#e8c766, #b8932a); border-radius: 8px; border: 2px solid transparent; background-clip: padding-box; }
.co-scroll thead th { position: sticky; top: 0; z-index: 1; background: #eef2f8; }
.co-cities { display: block; font-size: 10.5px; color: #6b7a90; font-weight: 400; }
.co-star { background: none; border: 0; padding: 2px; cursor: pointer; color: #b8c2d1; line-height: 0; } .co-star.on { color: #d4af37; } .co-star:hover:not(:disabled) { color: #e8c766; }
.co-focus td { background: rgba(212, 175, 55, .07); } .co-updated { display: inline-flex; align-items: center; gap: 5px; }
.co-pager { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.co-rightcol { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.co-health { display: grid; grid-template-columns: 110px 1fr 1fr; gap: 10px; align-items: center; }
.co-ring { width: 104px; height: 104px; border-radius: 50%; display: grid; place-items: center; align-content: center; background: radial-gradient(circle, #0b1d3d 58%, transparent 59%), conic-gradient(#2fd47a var(--pct), rgba(255, 255, 255, .12) 0); color: #fff; text-align: center; }
.co-ring b { font-size: 20px; } .co-ring small { font-size: 11px; color: #2fd47a; }
.co-health .cx-list li { font-size: 12.5px; } .co-r { margin-left: auto; color: #fff; }
.co-bar { display: inline-block; width: 80px; height: 8px; border-radius: 999px; background: #e3e9f3; overflow: hidden; vertical-align: middle; } .co-bar i { display: block; height: 100%; background: #2a6fc9; }
.co-send { display: flex; align-items: center; gap: 10px; color: #fff; font-weight: 700; } .co-send .cx-btn { flex: 1; padding: 13px; font-size: 14px; }
@media (max-width: 1700px) { .co-bottom { grid-template-columns: 1fr; } .co-rightcol { display: grid; grid-template-columns: 1fr 1fr; } .co-rightcol .co-send { grid-column: 1 / -1; } .co-scan-row { grid-template-columns: 1fr 1fr; } .co-scan-row > :first-child { grid-row: span 2; } }
@media (max-width: 1400px) { .co-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); } .co-cat-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } .co-health { grid-template-columns: 1fr; } }
</style>
