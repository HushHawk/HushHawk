<template>
  <div class="cx-page countyops">
    <div class="cx-panel co-title">
      <span class="co-db"><HhIcon name="database" /></span>
      <div class="co-title-text"><h1>County Data Operations</h1><p>Florida Statewide County-Data Collection &amp; Source-Management Control Center</p></div>
      <div class="co-divider"></div>
      <label class="co-fl co-flpick" title="Pick a county to focus this page on it"><HhIcon name="map" />
        <select v-model="countyPick" aria-label="County">
          <option value="">FLORIDA STATEWIDE</option>
          <optgroup v-if="(d.registry || []).length" label="Set-up counties"><option v-for="c in d.registry" :key="c.code" :value="c.code">{{ c.name.toUpperCase() }} ({{ num(c.records) }})</option></optgroup>
          <optgroup label="All Florida counties"><option v-for="c in everyCounty.filter(x => x.missing)" :key="c.code" :value="c.code">{{ c.name.toUpperCase() }}</option></optgroup>
        </select></label>
      <ul class="co-checks">
        <li><span class="cx-gold"><HhIcon name="check" /></span> Collects county records from official &amp; approved sources</li>
        <li><span class="cx-gold"><HhIcon name="check" /></span> Syncs, organizes, and validates data in one place</li>
        <li><span class="cx-gold"><HhIcon name="check" /></span> Shows exactly how many records you have by category and by county</li>
      </ul>
    </div>

    <div class="co-kpis">
      <button type="button" class="cx-panel co-kpi" title="Show all 67 counties in the County Registry" @click="showRegistry('all')"><span><HhIcon name="map" /></span><div><b>{{ k.counties ?? '—' }}</b><small>Florida Counties</small><em>({{ k.activeCounties ?? 0 }} with records)</em></div></button>
      <button type="button" class="cx-panel co-kpi" title="Show the priority counties in the County Registry" @click="showRegistry('priority')"><span><HhIcon name="library" /></span><div><b>{{ priority.length }}</b><small>Priority Counties</small><em>({{ priority.map(c => c.name.replace(' County', '')).join(', ') || '—' }})</em></div></button>
      <button type="button" class="cx-panel co-kpi" title="List the records" @click="openRecords('all')"><span><HhIcon name="database" /></span><div><b>{{ num(k.records) }}</b><small>Total Records Pulled</small><em class="cx-up"><HhIcon name="trendingUp" :size="12" /> +{{ num(k.added7) }} (7 Days)</em></div></button>
      <button type="button" class="cx-panel co-kpi" title="List the records updated in the last 7 days" @click="openRecords('updated')"><span><HhIcon name="refresh" /></span><div><b>{{ num(k.updated7) }}</b><small>Updated Records</small><em>(7 Days)</em></div></button>
      <button type="button" class="cx-panel co-kpi" title="Show the last scan's results" @click="showHealth"><span><HhIcon name="calendar" /></span><div><b>{{ k.lastScan ? date(k.lastScan) : '—' }}</b><small>Last Full Sync</small><em>{{ k.lastScan ? time(k.lastScan) : 'not run yet' }}</em></div></button>
      <button type="button" class="cx-panel co-kpi" title="Show source health by county" @click="showHealth"><span><HhIcon name="activity" /></span><div><b>{{ k.sourceHealth != null ? k.sourceHealth + '%' : '—' }}</b><small>Source Health</small><em>(Across All Counties)</em></div></button>
    </div>

    <div v-if="dataState" class="co-state" :class="dataState.kind" role="status"><HhIcon :name="dataState.icon" /><span>{{ dataState.text }}</span><button v-if="dataState.retry" class="cx-btn sm" @click="load">Try again</button></div>

    <div v-if="recs" class="co-modal" @click.self="recs = null">
      <div class="cx-panel co-recs">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="database" /></span><div><h3>{{ recs.title }} ({{ recRows.length.toLocaleString() }})</h3><p class="cx-muted">{{ countyPick ? 'In ' + countyName(countyPick) : 'All counties' }}. Click a record to open it, or tick records to send or export them.</p></div><div class="cx-head-right"><button class="cx-btn sm" @click="recs = null"><HhIcon name="x" /></button></div></div>
        <div class="co-recbar"><input v-model="recQ" class="cx-input" placeholder="Search address, parcel or city" />
          <span class="cx-muted">{{ picked.length }} selected</span>
          <button class="cx-btn gold sm" :disabled="!picked.length || sending" @click="sendPicked"><HhIcon name="users" /> {{ sending ? 'Sending…' : 'Send selected to Outreach' }}</button>
          <button class="cx-btn sm" :disabled="!picked.length" @click="exportPicked"><HhIcon name="download" /> Export selected</button></div>
        <p v-if="sendNote" class="co-sendnote">{{ sendNote }}</p>
        <div class="cx-table-wrap co-recscroll"><table class="cx-table"><thead><tr><th class="co-pick"><input type="checkbox" :checked="allPicked" :disabled="!recRows.length" aria-label="Select all shown" @change="pickAll($event.target.checked)" /></th><th>Address</th><th>County</th><th>Parcel</th><th>Signals</th><th>{{ recs.kind === 'updated' ? 'Updated' : 'Added' }}</th></tr></thead>
          <tbody><tr v-for="p in recRows.slice(0, 300)" :key="p.property_id" class="co-link" @click="go('/properties?id=' + p.property_id)"><td class="co-pick" @click.stop><input type="checkbox" :value="p.property_id" v-model="picked" :aria-label="'Select ' + (p.address_line1 || 'record')" /></td><td><b>{{ p.address_line1 || p.crownKey }}</b><small class="co-cities">{{ [p.city, p.postal_code].filter(Boolean).join(', ') }}</small></td><td>{{ p.county_name || p.county_code }}</td><td>{{ p.parcel_raw }}</td><td>{{ p.events_count || 0 }}</td><td>{{ date(recs.kind === 'updated' ? p.updated_at : p.created_at) }}</td></tr>
            <tr v-if="!recRows.length"><td colspan="6" class="cx-muted">{{ recs.loading ? 'Loading…' : 'No records here.' }}</td></tr></tbody></table></div>
        <p v-if="recRows.length > 300" class="cx-muted">Showing the first 300. Search to narrow the list.</p>
      </div>
    </div>

    <div v-if="finder" class="co-modal" @click.self="finder = false">
      <div class="cx-panel co-finder"><button class="cx-btn sm co-x" title="Close" @click="finder = false"><HhIcon name="x" /></button><CountyLeadFinder /></div>
    </div>

    <div class="cx-row co-mid">
      <div class="co-leftcol">
        <div class="cx-row co-two">
          <div class="cx-panel">
            <div class="cx-head"><span class="cx-ico"><HhIcon name="star" /></span><div><h3>Priority Counties <small class="cx-muted">(Primary Focus)</small></h3></div></div>
            <ul class="co-prio">
              <li v-for="(c, i) in priority" :key="c.code" :class="{ on: i === 0 }"><span><HhIcon name="mapPin" /></span><b>{{ c.name }}</b><em>{{ i === 0 ? 'Primary' : 'Priority' }}</em></li>
              <li v-if="!priority.length" class="cx-muted co-prio-empty">No priority county yet. Star one in the County Registry below.</li>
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
            <button class="cx-btn gold co-run" :disabled="scanning" :title="scopeNote" @click="runScan"><HhIcon name="play" /> {{ scanning ? 'Scanning…' : 'Run County Scan' }}</button>
            <button class="cx-btn co-run" title="Every parcel on the county roll, scored, ready to add to Properties" @click="finder = true"><HhIcon name="search" /> County Lead Finder</button>
            <label class="cx-field">Scan Scope<select v-model="scope" class="cx-input co-white"><option value="">All registered counties</option><option v-if="priority.length" value="priority">Priority counties only ({{ priority.length }})</option><option v-for="c in d.registry" :key="c.code" :value="c.code">{{ c.name }} ({{ num(c.records) }} records)</option></select></label>
            <label class="cx-field">Record Sources<select v-model="source" class="cx-input co-white"><option value="">All sources</option><option v-for="sname in sourceNames" :key="sname" :value="sname">{{ sname }}</option></select></label>
            <label class="cx-field">Data Type<select v-model="dataType" class="cx-input co-white"><option value="">All data types</option><option value="OWNER">Owner, value &amp; absentee checks</option><option v-for="p in pillarList" :key="p.code" :value="p.code">{{ p.name }}</option></select></label>
          </div>
          <p class="co-scope cx-muted">{{ scopeNote }}</p>
          <p v-if="scanNote" class="co-note">{{ scanNote }}</p>
        </div>
      </div>

      <div class="cx-panel co-cats">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="library" /></span><div><h3>Signal Category Totals <small class="cx-muted">— Records Pulled from Total Dataset</small></h3><p>How the recorded signals break down by category</p></div><div class="cx-head-right"><span class="co-total">TOTAL SIGNALS: <b>{{ num(d.totalSignals) }}</b></span></div></div>
        <div class="co-cat-grid">
          <div v-for="c in d.categories" :key="c.key" class="co-cat" :class="{ zero: !c.count }" role="button" tabindex="0" :title="'List the ' + c.label + ' records'" @click="openRecords('signals', c.codes, c.label)" @keydown.enter="openRecords('signals', c.codes, c.label)"><b><HhIcon :name="catIcon[c.key]" /> {{ c.label }}</b><strong>{{ num(c.count) }}</strong><small>{{ c.pct }}% of Total</small></div>
        </div>
        <div class="co-cat-total">Total: <b>{{ num(d.totalSignals) }} Signals</b> &nbsp;|&nbsp; <b>{{ d.totalSignals ? '100%' : '0%' }}</b> of recorded data (all categories, all counties)</div>
      </div>
    </div>

    <div class="cx-row co-bottom">
      <div class="cx-panel light co-registry">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3>County Registry <small class="cx-muted">— Records by County &amp; Scan Status ({{ d.registry.length }} of 67 set up)</small></h3></div><div class="cx-head-right"><button v-if="onlyPriority || countyPick" class="cx-btn sm" @click="onlyPriority = false; countyPick = ''">Show every county</button><button class="cx-btn sm" @click="all67 = !all67">{{ all67 ? 'Show set-up counties' : 'View All 67 Counties' }}</button><input v-model="q" class="cx-input co-white" placeholder="Search county by name..." /></div></div>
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
          <div class="cx-head"><span class="cx-ico"><HhIcon name="library" /></span><div><h3>Data Collection Queue <small class="cx-muted">— Ingest &amp; Processing</small></h3></div>
            <div class="cx-head-right co-send"><button class="cx-btn gold sm" title="Send the records to the outreach workspace" @click="openRecords('all')"><HhIcon name="users" /> Send to Outreach Workspace</button><span>or</span><button class="cx-btn sm" @click="go('/direct-mail')"><HhIcon name="download" /> Export to Contact / Letters</button></div></div>
          <table class="cx-table light"><thead><tr><th>Task</th><th>Counties</th><th>Status</th><th>Progress</th></tr></thead>
            <tbody><tr v-for="t in queue" :key="t.task"><td><b>{{ t.task }}</b> {{ t.sub }}</td><td>{{ k.activeCounties ?? 0 }}</td><td><span class="cx-chip" :class="t.cls">{{ t.status }}</span></td><td><span class="co-bar"><i :style="{ width: t.pct + '%' }"></i></span> {{ t.pct }}%</td></tr></tbody></table>
        </div>
      </div>
    </div>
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
// Every pillar (ref.pillars) and where its records come from. The county roll scan reads the roll; the rest arrive through their own sources.
const PILLARS = [['FC', 'Foreclosure', 'Clerk of Court – foreclosure filings'], ['PFC', 'Pre-Foreclosure Notice', 'Clerk of Court – lis pendens'], ['REO', 'Lender-Owned Property', 'Official records – deeds'], ['SHORT', 'Short-Sale Opportunity', 'MLS / listings'],
  ['TAX', 'Tax Delinquency', 'Tax collector'], ['TCERT', 'Tax Certificate', 'Tax collector'], ['TDEED', 'Tax Deed Application', 'Clerk of Court – tax deeds'], ['PRB', 'Probate / Decedent', 'Probate court'], ['ESTATE', 'Intestate Estate', 'Probate court'], ['INH', 'Inherited Property', 'Probate court'],
  ['DIV', 'Divorce / Domestic', 'Family court'], ['BANKR', 'Bankruptcy Case', 'Federal bankruptcy court'], ['EVI', 'Eviction', 'County court – evictions'], ['EVICT', 'Eviction Action', 'County court – evictions'], ['LANDLORD', 'Landlord Considering Sale', 'Owner outreach'],
  ['CODE', 'Code Violation', 'Code enforcement'], ['ZONING', 'Zoning Violation', 'Code enforcement'], ['UNSAFE', 'Unsafe Structure', 'Code enforcement'], ['DEMO', 'Demolition Order', 'Code enforcement'], ['CONDEMN', 'Condemnation Notice', 'Code enforcement'], ['INSPECT', 'Failed Inspection', 'Building department'], ['ROOF', 'Dangerous Roof', 'Building department'], ['FIRE', 'Fire Damage', 'Fire department reports'], ['PROPDAM', 'Property Damage', 'Building department'], ['REPAIR', 'Repair Needs', 'Field / driving for dollars'],
  ['ML', 'Municipal Lien', 'Official records – liens'], ['MECH', 'Mechanic Lien', 'Official records – liens'], ['HOA', 'HOA / COA Lien', 'Official records – liens'], ['COMLIEN', 'Other Recorded Nonmortgage Lien', 'Official records – liens'], ['UTIL', 'Utility Shutoff', 'Utility shutoff lists'],
  ['VAC', 'Vacancy / Abandonment', 'USPS vacancy / field'], ['ABAND', 'Abandoned Vehicle/Junk', 'Code enforcement'], ['SQUAT', 'Squatter / Trespass', 'Sheriff reports'], ['STR', 'STR Non-Compliance', 'Code enforcement'],
  ['ABS', 'Absentee Owner', 'County property roll (FL DOR)'], ['OOS', 'Out of State Owner', 'County property roll (FL DOR)'], ['EQH', 'Estimated High Equity', 'County property roll (FL DOR)'], ['EQLOW', 'Estimated Low Equity', 'County property roll (FL DOR)'],
  ['FSBO', 'For Sale By Owner', 'MLS / listings'], ['EXPL', 'Expired Listing', 'MLS / listings'], ['DOM', 'Extended Days on Market', 'MLS / listings'], ['PRICE', 'Price Reduction', 'MLS / listings']].map(([code, name, source]) => ({ code, name, source }));
const ROLL = 'County property roll (FL DOR)';
const SHORT = { FC: 'Foreclosure', PRB: 'Probate', TAX: 'Tax Delinq.', CODE: 'Code/Muni.', PERMIT: 'Permits', OWN: 'Ownership', EVI: 'Evictions', VAC: 'Vacant', DIV: 'Divorce', INH: 'Inherited' };
export default {
  name: 'CountyOpsView',
  components: { CountyLeadFinder },
  data() {
    return { d: { kpis: {}, categories: [], registry: [], totalSignals: 0, lastScan: null }, error: '', q: '', all67: false, savingFocus: false, focusNote: '', scanning: false, scanNote: '',
      countyPick: '', onlyPriority: false, finder: false, scope: '', source: '', dataType: '', recs: null, recQ: '', props: null, loading: true, picked: [], sending: false, sendNote: '',
      catIcon: { FC: 'home', PRB: 'landmark', TAX: 'coins', CODE: 'building', PERMIT: 'clipboard', OWN: 'refresh', EVI: 'scale', VAC: 'houseAlert', DIV: 'users', INH: 'sprout' } };
  },
  computed: {
    k() { return this.d.kpis || {}; },
    allPicked() { const shown = this.recRows.slice(0, 300); return shown.length > 0 && shown.every(p => this.picked.includes(p.property_id)); },
    // What the numbers on this page can be trusted for: still loading, failed, out of date, or nothing collected yet.
    dataState() {
      if (this.loading && !this.d.registry.length) return { kind: 'info', icon: 'refresh', text: 'Loading county data…' };
      if (this.error) return { kind: 'bad', icon: 'alert', text: this.error + ' The numbers below may be out of date.', retry: true };
      if (!this.k.records) return { kind: 'info', icon: 'database', text: 'No county records collected yet. Run County Scan to pull the first records.' };
      const last = this.k.lastScan ? new Date(this.k.lastScan).getTime() : 0;
      if (!last) return { kind: 'warn', icon: 'clock', text: 'No full sync has run yet, so these records have not been refreshed.' };
      if (Date.now() - last > 48 * 3600e3) return { kind: 'warn', icon: 'clock', text: 'Data is out of date: the last full sync was ' + this.dateTime(this.k.lastScan) + '. Run County Scan to refresh it.' };
      return null;
    },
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
    pillarList: () => PILLARS,
    sourceNames: () => [ROLL, ...new Set(PILLARS.map(p => p.source).filter(x => x !== ROLL))],
    scopeCodes() { if (this.scope === 'priority') return this.priority.map(c => c.code); return this.scope ? [this.scope] : []; },
    scopeNote() {
      const where = this.scope === 'priority' ? 'the priority counties' : this.scope ? this.countyName(this.scope) : 'every registered county';
      const p = PILLARS.find(x => x.code === this.dataType), src = this.source || (p && p.source) || '';
      if (src && src !== ROLL) return `Run County Scan reads the county property roll for ${where}. ${p ? p.name : 'These'} records come from ${src}; they are added through County Lead Finder or a records import, not by this scan.`;
      return `Run County Scan checks ${where} on the county property roll: owner of record, mailing address, value, absentee and out-of-state owners.`;
    },
    recRows() {
      if (!this.recs || !this.props) return [];
      const q = this.recQ.trim().toLowerCase(), weekAgo = Date.now() - 7 * 864e5, code = this.countyPick;
      const sig = this.recs.kind === 'signals' ? new Set(this.recs.codes) : null;
      return this.props.filter(p => (!code || p.county_code === code) && (this.recs.kind !== 'updated' || new Date(p.updated_at).getTime() >= weekAgo)
        && (!sig || (p.events || []).some(e => sig.has(e.pillar_code) && e.verification_status !== 'REJECTED'))
        && (!q || [p.address_line1, p.city, p.parcel_raw, p.postal_code].join(' ').toLowerCase().includes(q)))
        .sort((a, b) => new Date(this.recs.kind === 'updated' ? b.updated_at : b.created_at) - new Date(this.recs.kind === 'updated' ? a.updated_at : a.created_at));
    },
    shortCats() { return Object.entries(SHORT).map(([key, short]) => ({ key, short })); },
    everyCounty() { const have = new Set((this.d.registry || []).map(c => plain(c.name))); return [...(this.d.registry || []), ...FLORIDA.filter(n => !have.has(plain(n))).map(n => ({ code: 'x-' + n, name: n + ' County', records: 0, pillars: {}, missing: true }))]; },
    rows() { const q = this.q.trim().toLowerCase(), pick = this.countyPick; return (this.all67 || q || (pick && pick.startsWith('x-')) ? this.everyCounty : this.d.registry || []).filter(c => (!q || c.name.toLowerCase().includes(q)) && (!this.onlyPriority || this.isFocus(c)) && (!pick || c.code === pick)); },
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
  watch: { q() { this.scrollTop(); }, all67() { this.scrollTop(); }, countyPick(v) { if (v && !v.startsWith('x-')) this.scope = v; else if (!v) this.scope = ''; this.scrollTop(); } },
  mounted() {
    this.load();
    // Links from the Dashboard's Live Data open straight into the matching records.
    try {
      const qs = new URLSearchParams(window.location.search), sig = (qs.get('signals') || '').toUpperCase().split(',').map(s => s.replace(/[^A-Z]/g, '')).filter(Boolean).slice(0, 20);
      const county = (qs.get('county') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
      if (county) this.countyPick = county;
      if (sig.length) this.openRecords('signals', sig, (qs.get('label') || '').slice(0, 40) || 'Signal');
      else if (qs.get('records') === 'all' || qs.get('records') === 'updated') this.openRecords(qs.get('records'));
      if (qs.get('finder') === '1') this.finder = true;
    } catch (e) { /* no link filter */ }
  },
  methods: {
    async load() {
      this.loading = true; this.error = '';
      try { const r = await fetch('/api/v1/county-data/overview'); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); this.d = j; }
      catch (e) { this.error = 'County data could not be loaded: ' + e.message; }
      this.loading = false;
    },
    pickAll(on) { this.picked = on ? this.recRows.slice(0, 300).map(p => p.property_id) : []; },
    // Selected parcels join the SkipBuddy queue; a parcel already waiting there is not added twice.
    async sendPicked() {
      const ids = this.picked.slice(); if (!ids.length) return;
      if (!window.confirm('Send ' + ids.length + ' record' + (ids.length === 1 ? '' : 's') + ' to the outreach workspace (SkipBuddy queue)? Nothing is sent to the owners.')) return;
      this.sending = true; this.sendNote = '';
      try {
        const r = await fetch('/api/v1/county-records/push-to-skip-trace', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recordIds: ids }) }), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        this.sendNote = (j.pushedCount || 0) + ' added to the outreach workspace' + (j.skippedCount ? ', ' + j.skippedCount + ' were already there' : '') + '. Open SkipBuddy to work them.';
        this.picked = [];
      } catch (e) { this.sendNote = 'Not sent: ' + e.message; }
      this.sending = false;
    },
    exportPicked() {
      const set = new Set(this.picked), rows = (this.props || []).filter(p => set.has(p.property_id));
      downloadCsv(`county_records_${new Date().toISOString().slice(0, 10)}.csv`, toCsv(['Address', 'City', 'ZIP', 'County', 'Parcel', 'Signals', 'Added'],
        rows.map(p => [p.address_line1 || '', p.city || '', p.postal_code || '', p.county_name || p.county_code || '', p.parcel_raw || p.parcel || '', (p.events || []).map(e => e.pillar_code).join(' '), p.created_at || ''])));
    },
    async runScan() {
      const codes = this.scopeCodes, where = this.scope === 'priority' ? 'the priority counties' : this.scope ? this.countyName(this.scope) : 'every registered county';
      if (this.scope === 'priority' && !codes.length) { this.scanNote = 'Star a priority county first.'; return; }
      if (!window.confirm(`Run the county roll check now for ${where}? It reads public county records only and sends nothing to anyone. It can take a few minutes.`)) return;
      this.scanning = true; this.scanNote = '';
      try { const r = await fetch('/api/v1/county-data/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ counties: codes }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); this.scanNote = `Checked ${j.checked}, new signals ${j.eventsCreated}, resolved ${j.eventsResolved}, not on roll ${j.notOnRoll}, failed ${j.failedCount}.`; await this.load(); }
      catch (e) { this.scanNote = e.message; }
      this.scanning = false;
    },
    exportCsv() { downloadCsv(`county_registry_${new Date().toISOString().slice(0, 10)}.csv`, toCsv(['County', 'Code', 'Records', ...Object.values(SHORT), 'Last Scan'], this.rows.map(c => [c.name, c.code, c.records, ...Object.keys(SHORT).map(k => c.pillars[k]), c.last_scan || '']))); },
    go(path) { if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path; },
    countyName(code) { const c = this.everyCounty.find(x => x.code === code); return c ? c.name : code; },
    reveal(sel) { this.$nextTick(() => { const el = this.$el && this.$el.querySelector && this.$el.querySelector(sel); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); },
    showRegistry(kind) { this.q = ''; if (kind === 'all') { this.all67 = true; this.onlyPriority = false; this.countyPick = ''; } else { this.onlyPriority = true; this.all67 = false; } this.reveal('.co-registry'); },
    showHealth() { this.reveal('.co-health'); },
    async openRecords(kind, codes, label) {
      this.recQ = ''; this.recs = { kind, codes: codes || [], title: kind === 'signals' ? (label || 'Signal') + ' records' : kind === 'updated' ? 'Records updated in the last 7 days' : 'All records pulled', loading: !this.props };
      if (!this.props) { try { const r = await fetch('/api/v1/properties?limit=2000'); const j = await r.json(); this.props = j.properties || []; } catch (e) { this.props = []; } if (this.recs) this.recs = { ...this.recs, loading: false }; }
    },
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
.co-flpick { position: relative; display: flex; align-items: center; gap: 6px; cursor: pointer; } .co-flpick select { appearance: none; border: 0; background: transparent; color: #18130a; font: 800 15px 'Inter', Arial, sans-serif; cursor: pointer; max-width: 260px; padding-right: 18px; } .co-flpick::after { content: '▾'; position: absolute; right: 12px; pointer-events: none; }
button.co-kpi { text-align: left; font: inherit; cursor: pointer; border: 1px solid var(--cx-line); } button.co-kpi:hover { border-color: #f1c75b; box-shadow: 0 0 14px -6px rgba(241, 199, 91, .6); }
.co-prio li.co-prio-empty { display: block; white-space: normal; line-height: 1.4; }
.co-scope { margin: 6px 0 0; font-size: 12px; }
.co-modal { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(3, 10, 24, .65); }
.co-recs { width: 900px; max-width: 95vw; max-height: 88vh; display: flex; flex-direction: column; gap: 10px; } .co-recscroll { overflow: auto; max-height: 60vh; } .co-link { cursor: pointer; } .co-link:hover td { background: rgba(241, 199, 91, .08); }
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
.co-finder { position: relative; width: min(1500px, 96vw); max-height: 92vh; overflow: auto; padding: 14px; } .co-finder .co-x { position: absolute; top: 10px; right: 10px; z-index: 2; }
.co-cat[role="button"] { cursor: pointer; } .co-cat[role="button"]:hover { border-color: #f1c75b; box-shadow: 0 0 0 1px rgba(241, 199, 91, .45); }
/* Slide 9: the whole operations overview on one desktop screen; long lists scroll inside their own panels. */
@media (min-width: 1400px) {
  .countyops { gap: 10px !important; }
  .co-mid, .co-bottom { gap: 10px !important; align-items: start; }
  .co-leftcol, .co-rightcol, .co-two { gap: 10px !important; }
  .countyops .cx-panel { padding: 10px 12px; }
  .countyops .cx-head { margin-bottom: 6px; }
  .co-map-body { grid-template-columns: minmax(0, .75fr) minmax(0, 1.25fr); align-items: center; }
  .co-map-body > div:first-child { flex-direction: column; align-items: flex-start; }
  .co-fl-svg { max-height: 150px; width: 100%; } .co-fl-key { font-size: 10px; gap: 6px; }
  .co-prio li { padding: 3px 8px; font-size: 13px; }
  .co-scan-row { grid-template-columns: auto auto repeat(3, minmax(0, 1fr)); }
  .co-scan .co-scope, .co-scan .co-note { margin: 4px 0 0; font-size: 11.5px; }
  .co-cat { padding: 6px; }
  .co-scroll { max-height: 200px; }
  .co-rightcol .cx-table td, .co-rightcol .cx-table th { padding-top: 4px; padding-bottom: 4px; }
}
@media (min-width: 1400px) {
  .co-fl-svg { max-height: 118px; } .co-scan .co-scope { display: none; }
  .co-rightcol .cx-table tbody td { padding-top: 2px; padding-bottom: 2px; height: 26px; }
  .co-send { display: flex; align-items: center; gap: 5px; margin-left: auto; flex-wrap: nowrap; } .co-send span { font-size: 11px; color: #4a5a75; }
  .co-send .cx-btn { padding: 4px 8px; font-size: 11.5px; white-space: nowrap; }
  .cx-head:has(> .co-send) { flex-wrap: nowrap; } .cx-head:has(> .co-send) h3 small { display: none; }
}
.co-state { display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-radius: 10px; font-size: 13px; font-weight: 600; border: 1px solid; }
.co-state.info { color: #cfe0ff; border-color: rgba(86, 160, 255, .5); background: rgba(40, 90, 170, .18); }
.co-state.warn { color: #ffe2a0; border-color: rgba(241, 199, 91, .6); background: rgba(241, 199, 91, .12); }
.co-state.bad { color: #ffc2c2; border-color: rgba(240, 90, 90, .6); background: rgba(200, 50, 50, .15); }
.co-state .cx-btn { margin-left: auto; }
.co-recbar { display: flex; align-items: center; gap: 8px; } .co-recbar .cx-input { flex: 1; } .co-recbar .cx-muted { white-space: nowrap; font-size: 12px; }
.co-sendnote { margin: 0; font-size: 12.5px; color: #8ee6b0; }
.co-pick { width: 30px; text-align: center; } .co-pick input { width: 15px; height: 15px; cursor: pointer; accent-color: #d4af37; }
</style>
