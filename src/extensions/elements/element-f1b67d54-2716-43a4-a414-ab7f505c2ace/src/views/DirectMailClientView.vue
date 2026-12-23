<template>
  <div class="cx-page dm">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="mail" /></span>
      <div><h1>Direct Mail Command Center</h1><p>Target · Create · Print · Mail · Track · Convert · Scale</p></div>
      <div class="dm-engine"><b>The Real Estate Mail Engine</b><small>Powered by HawkAI™ + CrownKey™</small></div>
      <div class="cx-title-actions">
        <button class="cx-btn green" @click="toProduction()"><HhIcon name="plus" /> New Campaign</button>
        <button class="cx-btn" @click="go('/direct-mail?classic=1')"><HhIcon name="layers" /> Campaign Library</button>
        <button class="cx-btn gold" @click="toProduction()"><HhIcon name="printer" /> Production Queue</button>
      </div>
    </div>

    <div class="dm-kpis">
      <div v-for="k in kpis" :key="k.label" class="cx-panel dm-kpi" :class="{ hi: k.hi, link: k.pop }" :role="k.pop ? 'button' : null" :tabindex="k.pop ? 0 : null" :title="k.pop ? 'Open ROI & Performance' : null" @click="k.pop && (pop = k.pop)" @keydown.enter="k.pop && (pop = k.pop)"><HhIcon :name="k.icon" :size="26" /><div><span>{{ k.label }}</span><strong>{{ k.value }}</strong><small v-if="k.sub">{{ k.sub }}</small></div></div>
    </div>

    <button class="dm-flow-toggle" :aria-expanded="flowOpen" @click="flowOpen = !flowOpen"><HhIcon name="workflow" /> <b>Mail Station: Start Here</b><span>Mailing Workflow (1-6) · {{ flowOpen ? 'click to close' : 'click to open' }}</span><HhIcon :name="flowOpen ? 'chevronUp' : 'chevronDown'" /></button>
    <div v-if="flowOpen" class="dm-flow">
      <button v-for="(s, i) in workflow" :key="s.t" class="dm-flow-step" :class="{ done: s.done }" @click="s.go ? go(s.go) : toProduction(s.step)"><HhIcon :name="s.i" :size="20" /><span><b>{{ i + 1 }} {{ s.t }}</b><small>{{ s.s }}</small></span></button>
    </div>

    <div class="dm-grid">
      <div class="cx-panel dm-list">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="target" /></span><div><h3>Target List Builder</h3><p>{{ aud ? aud.registered + ' registered properties checked' : 'Loading…' }}</p></div></div>
        <div class="cx-tabs flat"><button v-for="t in [1, 2, 3]" :key="t" :class="{ on: touch === t }" @click="touch = t">Letter {{ t }}</button></div>
        <div class="dm-saved">
          <select v-model="listId" class="cx-input" title="Saved lists" @change="openList"><option value="">{{ lists.length ? 'Saved lists (' + lists.length + ')' : 'No saved lists yet' }}</option><option v-for="l in lists" :key="l.id" :value="l.id">{{ l.name }}</option></select>
          <button class="cx-btn sm" :disabled="busy" title="Save these filters as a list" @click="saveList"><HhIcon name="save" /> Save</button>
          <button v-if="listId" class="cx-btn sm" :disabled="busy" title="Delete this saved list" @click="deleteList"><HhIcon name="trash" /></button>
        </div>
        <div v-if="aud" class="dm-aud">
          <div class="dm-elig"><strong>{{ audBusy ? '…' : aud.eligibleCount }}</strong><span>ready to mail for <b>{{ aud.touchName }}</b><small>{{ aud.gapDays }}-day gap between letters{{ filterCount ? ' · ' + filterCount + ' filter' + (filterCount > 1 ? 's' : '') + ' on' : '' }}</small></span></div>
          <details open><summary>Data Sources (by signal)</summary>
            <label v-for="p in signalChoices" :key="p.key" class="dm-ck"><input v-model="flt.pillars" type="checkbox" :value="p.key" />{{ p.label }}<em :title="p.count + ' properties have this signal'">{{ p.count }}</em></label>
            <small class="cx-muted">None ticked = every signal.</small></details>
          <details><summary>Geography</summary><label v-for="c in choices.counties" :key="c.key" class="dm-ck"><input v-model="flt.counties" type="checkbox" :value="c.key" />{{ c.label }}<em>{{ c.count }}</em></label></details>
          <details><summary>Property Type</summary><label v-for="c in choices.propertyTypes" :key="c.key" class="dm-ck"><input v-model="flt.propertyTypes" type="checkbox" :value="c.key" />{{ c.label }}<em>{{ c.count }}</em></label><small v-if="!choices.propertyTypes.length" class="cx-muted">No property types on record yet.</small></details>
          <details><summary>Value &amp; Last Sale</summary>
            <div class="dm-two"><label>County value from<input v-model.lazy="flt.minValue" class="cx-input" inputmode="numeric" placeholder="$ any" /></label><label>to<input v-model.lazy="flt.maxValue" class="cx-input" inputmode="numeric" placeholder="$ any" /></label></div>
            <label class="dm-fl">Last sale<select v-model="flt.ownedYears" class="cx-input"><option value="">Any time</option><option v-for="y in [2, 5, 10, 15, 20]" :key="y" :value="y">Owned {{ y }}+ years</option></select></label>
            <small class="cx-muted">Value is the county's market value. Loan balances are not in the county data, so equity cannot be filtered.</small></details>
          <details><summary>Owner Type</summary>
            <label class="dm-fl">Owner is<select v-model="flt.ownerType" class="cx-input"><option value="">Anyone</option><option value="INDIVIDUAL">A person</option><option value="COMPANY">A company / LLC</option></select></label>
            <label class="dm-fl">Owner lives<select v-model="flt.ownerPlace" class="cx-input"><option value="">Anywhere</option><option value="OWNER_OCCUPIED">In the property's ZIP</option><option value="ABSENTEE">Elsewhere (absentee)</option><option value="OUT_OF_STATE">Out of state</option><option value="IN_STATE">In Florida</option></select></label></details>
          <details><summary>Exclude</summary>
            <label class="dm-fl">Contacted in the last<select v-model="flt.excludeContactedDays" class="cx-input"><option value="">Do not check</option><option v-for="d in [30, 60, 90, 180]" :key="d" :value="d">{{ d }} days</option></select></label>
            <label v-for="p in signalChoices.filter(x => x.count)" :key="'x' + p.key" class="dm-ck"><input v-model="flt.excludePillars" type="checkbox" :value="p.key" />Without {{ p.label }}</label>
            <small class="cx-muted">Leads, opt-outs, returned mail and duplicate owners are always left out.</small></details>
          <button v-if="filterCount" class="cx-btn sm" @click="resetFilters"><HhIcon name="refresh" /> Clear filters</button>
          <button class="cx-btn sm block dm-chk-btn" @click="pop = 'checks'"><HhIcon name="shield" /> Why others are held back · address checks</button>
        </div>
        <Teleport to="body"><div v-if="pop === 'checks' && aud" class="dm-pop-bg" @click.self="pop = ''"><div class="cx-panel dm-pop dm-aud" role="dialog" aria-label="List checks">
          <h3 class="dm-pop-title"><HhIcon name="shield" /> List checks</h3>
          <h5>Why others are held back</h5>
          <ul class="dm-rows"><li v-for="(n, r) in aud.reasons" :key="r"><HhIcon name="info" class="cx-muted" />{{ r }}<em>{{ n }}</em></li></ul>
          <h5>Address &amp; ownership checks</h5>
          <ul class="dm-rows"><li v-for="c in aud.checks" :key="c.key"><HhIcon :name="c.failed ? 'alert' : 'checkCircle'" :class="c.failed ? 'cx-down' : 'cx-up'" />{{ c.label }}<em>{{ c.total - c.failed }}/{{ c.total }}</em></li></ul>
          <button class="cx-btn sm dm-pop-x" title="Close" @click="pop = ''"><HhIcon name="x" /></button>
        </div></div></Teleport>
        <p v-if="notice" class="dm-msg">{{ notice }}</p>
        <button class="cx-btn gold block dm-build" @click="toProduction()"><HhIcon name="zap" /> Build Mailing Run ({{ aud ? aud.eligibleCount : 0 }})</button>
      </div>

      <div class="dm-mid">
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="megaphone" /></span><div><h3>Campaign Center – Mailing Runs</h3></div></div>
          <div class="cx-tabs flat dm-ctabs"><button v-for="t in runTabs" :key="t.k" :class="{ on: runTab === t.k }" @click="runTab = t.k">{{ t.l }} ({{ t.n }})</button><button @click="pop = 'auto'"><HhIcon name="settings" /> Automations</button></div>
          <div class="cx-table-wrap"><table class="cx-table dm-runs"><thead><tr><th>Run</th><th>Letter</th><th>Pieces</th><th>Status</th><th>Scans</th><th>Responses</th><th>Created</th></tr></thead>
            <tbody><tr v-for="r in shownRuns" :key="r.run_id"><td><b>{{ r.run_code }}</b></td><td>{{ touchName(r.touch) }}</td><td>{{ r.piece_count }}</td><td><span class="cx-chip" :class="r.status === 'MAILED' ? 'green' : r.status === 'READY' ? 'blue' : 'gray'">{{ title(r.status) }}</span></td><td>{{ r.scans }}</td><td>{{ r.responses }}</td><td>{{ day(r.created_at) }}</td></tr>
              <tr v-if="!shownRuns.length"><td colspan="7" class="cx-muted">{{ runs.length ? 'No runs in this tab.' : 'No mailing runs yet.' }}</td></tr></tbody></table></div>
        </div>
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="file" /></span><div><h3>3-Letter Campaign Sequence</h3><p>The letters and envelopes uploaded for each touch.</p></div></div>
          <div class="dm-letters"><div v-for="t in touches" :key="t.touch" class="dm-letter" :class="{ ready: t.letter }" role="button" tabindex="0" :title="t.letter ? 'Open a preview of this letter' : 'Upload this letter'" @click="openLetter(t)" @keydown.enter="openLetter(t)">
            <div class="dm-sheet"><img src="/images/brand/hushhawk-logo.png" alt="" /><b>{{ t.name }}</b><i></i><i></i><i class="s"></i><HhIcon name="scan" :size="20" /></div>
            <small>{{ t.letter ? t.letter.filename : 'No letter uploaded' }}</small><small>{{ t.envelope ? 'Envelope ready' : 'No envelope yet' }}{{ t.letterB ? ' · version B ready' : '' }}</small></div></div>
          <button class="dm-sigbar" @click="pop = 'sigletters'"><HhIcon name="layers" /><b>15 Signals × 3 Letters</b><span>{{ sigLetterCount }} of 45 signal letters set</span><em>{{ sigLetterCount < 45 ? 'Others use the general letter' : 'All set' }}</em><HhIcon name="chevronRight" /></button>
          <div class="dm-ltools"><button class="cx-btn sm" @click="toProduction()"><HhIcon name="edit" /> Edit Letter</button><button class="cx-btn sm" @click="toProduction()"><HhIcon name="sliders" /> Customize &amp; Merge Fields</button><button class="cx-btn sm" @click="go('/hawkai')"><HhIcon name="sparkles" /> HawkAI Rewrite</button><button class="cx-btn sm" title="Upload a second version of a letter and split the run between the two" @click="toProduction(2)"><HhIcon name="layers" /> A/B Test</button><button class="cx-btn sm" @click="toProduction(2)"><HhIcon name="eye" /> Full Preview</button><button class="cx-btn sm" @click="toProduction()"><HhIcon name="download" /> Download PDF</button></div>
        <template v-if="abRows.length"><h5 class="dm-h5">A/B Test Results</h5>
          <table class="cx-table"><thead><tr><th>Letter</th><th>Version</th><th>Letters</th><th>Scanned</th><th>Responded</th></tr></thead><tbody><tr v-for="v in abRows" :key="v.touch + v.variant"><td>{{ touchName(v.touch) }}</td><td><b>{{ v.variant }}</b> <span v-if="v.best" class="cx-chip green">Ahead</span></td><td>{{ v.pieces }}</td><td>{{ v.scanned }} <small>{{ rate(v.scanned, v.mailed) }}</small></td><td>{{ v.responded }} <small>{{ rate(v.responded, v.mailed) }}</small></td></tr></tbody></table></template>
        </div>
      </div>

      <div class="dm-right">
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="map" /></span><div><h3>Mailing Coverage</h3><p>Geographic heat map</p></div><button class="cx-btn sm dm-expand" @click="pop = 'map'"><HhIcon name="maximize" /> Expand</button></div>
          <svg :viewBox="flView" class="dm-map dm-map-sm" role="img" aria-label="Map of letters by Florida county" @click="pop = 'map'"><path v-for="c in mapCounties" :key="c.fips" :d="c.d" :style="{ fill: c.fill }"><title>{{ c.name }} County: {{ c.pieces }} letters, {{ c.responded }} responses</title></path></svg>
          <div v-if="coverage.counties.length" class="dm-legend"><span>Fewer</span><i></i><span>More letters</span></div>
          <ul v-if="coverage.counties.length" class="dm-rows"><li v-for="c in coverage.counties.slice(0, 3)" :key="c.code"><HhIcon name="mapPin" class="cx-gold" />{{ c.name || c.code }}<small>{{ c.mailed }} mailed · {{ c.responded }} responded</small><em>{{ c.pieces }}</em></li></ul>
          <p v-else class="cx-muted dm-note">The map fills in when the first mailing run is built.</p>
        </div>
        <div class="cx-panel dm-resp-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="link" /></span><div><h3>Response Tracking &amp; Attribution</h3></div></div>
        <div class="dm-resp"><div v-for="c in channelCards" :key="c.l" :class="c.c" :title="c.t"><HhIcon :name="c.i" :size="22" /><b>{{ c.l }}</b><strong>{{ c.v }}</strong></div></div>
        <p class="cx-muted dm-note">{{ sumT('mailed') }} mailed · {{ sumT('problems') }} returned or opted out. Calls, texts and emails count when they arrive after that property's letter was mailed.</p>
        </div>
      </div>
    </div>

    <div class="dm-bottom">
      <Teleport to="body"><div v-if="pop === 'sigletters'" class="dm-pop-bg" @click.self="pop = ''"><div class="cx-panel dm-pop wide dm-sl" role="dialog" aria-label="Letters by signal">
        <button class="dm-pop-x" aria-label="Close" @click="pop = ''"><HhIcon name="x" /></button>
        <h3 class="dm-pop-title"><HhIcon name="layers" /> Letters by Signal – 15 Signals × 3 Letters</h3>
        <p class="cx-muted dm-sl-sub">Each signal gets its own Outreach 1, 2 and 3 letter. Until one is uploaded, that signal is mailed with the general letter for the outreach. The envelope is shared.</p>
        <div class="cx-table-wrap"><table class="cx-table dm-sl-t"><thead><tr><th>Signal</th><th v-for="t in touches" :key="t.touch">Outreach {{ t.touch }} <small>{{ t.name }}</small></th></tr></thead>
          <tbody><tr v-for="s in sigRows" :key="s.code"><td><b>{{ s.name }}</b><small>{{ s.code }}</small></td>
            <td v-for="(l, i) in s.letters" :key="i" :class="{ set: l }"><div class="dm-sl-cell">
              <template v-if="l"><span class="dm-sl-ok"><HhIcon name="check" /> {{ l.filename }}</span>
                <button class="cx-btn xs" @click="showPdf('preview?kind=LETTER&touch=' + (i + 1) + '&pillar=' + s.code)"><HhIcon name="eye" /> Preview</button>
                <label class="cx-btn xs"><HhIcon name="upload" /> Replace<input type="file" hidden accept="application/pdf,image/png,image/jpeg" :disabled="busy" @change="upLetter(s.code, i + 1, $event)" /></label>
                <button class="cx-btn xs" :disabled="busy" title="Go back to the general letter" @click="dropLetter(s.code, i + 1)"><HhIcon name="x" /></button></template>
              <template v-else><span class="cx-muted">{{ touches[i] && touches[i].letter ? 'General letter' : 'No letter yet' }}</span>
                <label class="cx-btn xs gold"><HhIcon name="upload" /> {{ sigBusy === s.code + (i + 1) ? 'Uploading…' : 'Upload' }}<input type="file" hidden accept="application/pdf,image/png,image/jpeg" :disabled="busy" @change="upLetter(s.code, i + 1, $event)" /></label></template>
            </div></td></tr></tbody></table></div>
        <p v-if="notice" class="dm-msg">{{ notice }}</p>
      </div></div></Teleport>
      <Teleport to="body"><div v-if="pop === 'signals'" class="dm-pop-bg" @click.self="pop = ''"><div class="cx-panel dm-pop" role="dialog" aria-label="Performance by signal">
        <h3 class="dm-pop-title"><HhIcon name="trendingUp" /> Performance by Signal</h3>
        <div class="cx-table-wrap"><table class="cx-table"><thead><tr><th>Signal</th><th>Mailed</th><th>QR Scans</th><th>Conversions</th><th>Scan rate</th></tr></thead>
          <tbody><tr v-for="(s, k) in pillarStats" :key="k"><td>{{ s.name }}</td><td>{{ s.mailed }}</td><td>{{ s.scans }}</td><td>{{ s.conversions }}</td><td>{{ s.scanRate || '—' }}</td></tr></tbody></table></div>
        <button class="cx-btn sm dm-pop-x" title="Close" @click="pop = ''"><HhIcon name="x" /></button>
      </div></div></Teleport>
    </div>

    <Teleport to="body"><div v-if="pop === 'roi'" class="dm-pop-bg" @click.self="pop = ''"><div class="cx-panel dm-pop" role="dialog" aria-label="ROI and performance">
      <button class="cx-btn sm dm-pop-x" title="Close" @click="pop = ''"><HhIcon name="x" /></button>
        <div class="cx-head"><span class="cx-ico"><HhIcon name="dollar" /></span><div><h3>ROI &amp; Performance</h3><p>Spend from Company Expenses (Direct Mail) · this year</p></div></div>
        <dl class="dm-roi"><dt>Campaign cost</dt><dd>{{ spend == null ? '—' : money(spend) }}</dd><dt>Cost per response</dt><dd>{{ spend && sumT('responses') ? money(spend / sumT('responses')) : '—' }}</dd><dt>Cost per contract</dt><dd>{{ spend && dmContracts.length ? money(spend / dmContracts.length) : '—' }}</dd><dt>Est. revenue</dt><dd>{{ money(dmRevenue) }}</dd><dt>ROI</dt><dd :class="roi && roi >= 1 ? 'cx-up' : ''">{{ roi ? roi.toFixed(1) + '×' : '—' }}</dd></dl>
        <dl class="dm-roi"><dt>Letters mailed</dt><dd>{{ sumT('mailed') }}</dd><dt>Delivered</dt><dd>{{ Math.max(0, sumT('mailed') - sumT('problems')) }}</dd><dt>Responses</dt><dd>{{ sumT('responses') }}</dd><dt>Appointments</dt><dd>{{ dmAppts.length }}</dd><dt>Contracts</dt><dd>{{ dmContracts.length }}</dd></dl>
        <button class="cx-btn sm dm-sig-btn" @click="pop = 'signals'"><HhIcon name="trendingUp" /> Performance by Signal</button>
        <p class="cx-muted dm-note">{{ spend == null ? 'Add mail spend under Company Expenses in Analytics (category "Direct Mail") to see cost and ROI.' : 'Leads count as mail leads when their source is direct mail or a QR scan.' }}</p>
      
    </div></div></Teleport>
    <Teleport to="body"><div v-if="pop === 'auto'" class="dm-pop-bg" @click.self="pop = ''"><div class="cx-panel dm-pop" role="dialog" aria-label="Mail automations and follow-up">
      <button class="cx-btn sm dm-pop-x" title="Close" @click="pop = ''"><HhIcon name="x" /></button>
        <div class="cx-head"><span class="cx-ico"><HhIcon name="workflow" /></span><div><h3>Automations &amp; Follow-Up</h3></div></div>
        <p class="cx-muted dm-note">What happens when somebody fills in the callback form from a letter.</p>
        <label v-for="o in followRows" :key="o.k" class="dm-sw"><span><b>{{ o.l }}</b><small>{{ o.s }}</small></span><span class="dm-switch"><input type="checkbox" :checked="follow[o.k]" :disabled="busy || !followLoaded" @change="setFollow({ [o.k]: $event.target.checked })" /><i></i></span></label>
        <label v-if="follow.assign" class="dm-fl">Assign to<select class="cx-input" :value="follow.assignTo" :disabled="busy" @change="setFollow({ assignTo: $event.target.value })"><option value="">Whoever has the fewest open leads</option><option v-for="t in team" :key="t">{{ t }}</option></select></label>
        <p v-if="follow.assign && !follow.leads && !follow.tasks" class="cx-muted dm-note">Turn on leads or tasks as well, so there is something to assign.</p>
        <button class="cx-btn sm" @click="go('/automations')">Manage Automations <HhIcon name="arrowRight" /></button>
      
    </div></div></Teleport>
    <Teleport to="body"><div v-if="pop === 'map'" class="dm-pop-bg" @click.self="pop = ''"><div class="cx-panel dm-pop wide" role="dialog" aria-label="Mailing coverage map">
      <button class="cx-btn sm dm-pop-x" title="Close" @click="pop = ''"><HhIcon name="x" /></button>
        <div class="cx-head"><span class="cx-ico"><HhIcon name="map" /></span><div><h3>Geographic Heat Map – Mailing Coverage</h3><p>Statewide, county, city and ZIP code views</p></div>
          <div class="cx-head-right dm-mapviews" role="tablist"><button v-for="t in [['state', 'Statewide'], ['county', 'County'], ['city', 'City'], ['zip', 'ZIP code']]" :key="t[0]" class="cx-btn sm" :class="{ gold: mapView === t[0] }" role="tab" :aria-selected="mapView === t[0]" @click="mapView = t[0]">{{ t[1] }}</button></div></div>
          <svg v-if="mapView === 'state'" :viewBox="flView" class="dm-map dm-map-lg" role="img" aria-label="Map of letters by Florida county"><path v-for="c in mapCounties" :key="c.fips" :d="c.d" :style="{ fill: c.fill }"><title>{{ c.name }} County: {{ c.pieces }} letters, {{ c.responded }} responses</title></path></svg>
          <template v-if="coverage.zips.length"><div class="dm-legend"><span>Fewer</span><i></i><span>More letters</span></div>
            <div v-if="mapView === 'city'" class="dm-zips dm-cities"><span v-for="z in (coverage.cities || [])" :key="z.code" :style="{ background: heat(z.pieces, maxCity) }" :title="z.pieces + ' letters, ' + z.scanned + ' scanned, ' + z.responded + ' responded'"><b>{{ z.code }}</b>{{ z.pieces }}</span><p v-if="!(coverage.cities || []).length" class="cx-muted">No city on the mailed properties yet.</p></div>
            <div v-if="mapView === 'zip' || mapView === 'state'" class="dm-zips"><span v-for="z in coverage.zips.slice(0, 60)" :key="z.code" :style="{ background: heat(z.pieces, maxZip) }" :title="z.pieces + ' letters, ' + z.scanned + ' scanned, ' + z.responded + ' responded'"><b>{{ z.code }}</b>{{ z.pieces }}</span></div>
            <ul v-if="mapView === 'county' || mapView === 'state'" class="dm-rows"><li v-for="c in coverage.counties" :key="c.code"><HhIcon name="mapPin" class="cx-gold" />{{ c.name || c.code }}<small>{{ c.mailed }} mailed · {{ c.responded }} responded</small><em>{{ c.pieces }}</em></li></ul></template>
          <p v-else class="cx-muted dm-note">The map fills in when the first mailing run is built.</p>
          <ul v-if="pillars.length" class="dm-rows dm-bysig"><li v-for="p in pillars" :key="p.pillar_code + p.touch"><HhIcon name="layers" class="cx-muted" />{{ p.pillarName }} <small>(letter {{ p.touch }})</small><em>{{ p.pieces }}</em></li></ul>
      
    </div></div></Teleport>
    <Teleport to="body"><div v-show="pop === 'prod'" class="dm-pop-bg" @click.self="pop = ''"><div ref="production" class="cx-panel dm-prod dm-pop wide" role="dialog" aria-label="Production and fulfillment">
      <h3 class="dm-pop-title"><HhIcon name="printer" /> Production &amp; Fulfillment – In-House Mailing</h3>
      <p class="cx-muted dm-note">Build the run, print letters and envelopes, mark them mailed and track every piece.</p>
      <InHouseMailing ref="mailing" :filters="sentFilters" :filter-count="filterCount" @changed="refreshRuns" />
      <button class="cx-btn sm dm-pop-x" title="Close" @click="pop = ''"><HhIcon name="x" /></button>
    </div></div></Teleport>

    <div class="dm-strip"><span><HhIcon name="crown" /> CrownKey™ Targeting</span><span><HhIcon name="sparkles" /> HawkAI™ Copy</span><span><HhIcon name="barChart" /> HawkTrack™ Attribution</span><span><HhIcon name="mail" /> USPS Ready</span><span><HhIcon name="trendingUp" /> Performance &amp; ROI</span><span><HhIcon name="layers" /> Scalable Production</span></div>
  </div>
</template>

<script>
import InHouseMailing from './InHouseMailing.vue';
import { FL_CODE_NAMES, countyKey } from './floridaMap.js';
import { FL_COUNTIES, FL_VIEWBOX } from './flCounties.js';
const EMPTY = () => ({ pillars: [], excludePillars: [], counties: [], propertyTypes: [], minValue: '', maxValue: '', ownedYears: '', ownerType: '', ownerPlace: '', excludeContactedDays: '' });
const isSet = v => (Array.isArray(v) ? v.length > 0 : v !== '' && v != null);
// The 15 mail signals, in the same order as the letters (15 signals × 3 letters).
const MAIN = ['FC', 'PFC', 'REO', 'TAX', 'TCERT', 'TDEED', 'PRB', 'INH', 'DIV', 'CODE', 'ML', 'EVI', 'VAC', 'OOS', 'ABS'];
const PILLARS = { ABS: 'Absentee Owner', FC: 'Foreclosure', PFC: 'Pre-Foreclosure', TAX: 'Tax Delinquency', CODE: 'Code Violation', PRB: 'Probate / Estate', VAC: 'Vacant', DIV: 'Divorce', EVI: 'Eviction', INH: 'Inherited', OWN: 'Ownership Change', ML: 'Municipal Liens', OOS: 'Out of State Owner', TCERT: 'Tax Certificate', TDEED: 'Tax Deed', REO: 'Lender-Owned (REO)' };
export default {
  name: 'DirectMailClientView',
  components: { InHouseMailing },
  emits: ['navigate'],
  data: () => ({ flowOpen: false, sigBusy: '', status: null, runs: [], tracking: null, pillarStats: {}, auds: {}, touch: 1, runTab: 'active', leads: [], contracts: [], spend: null, flt: EMPTY(), lists: [], listId: '', audBusy: false, coverage: { counties: [], zips: [], cities: [] }, mapView: 'state', follow: { assign: false, assignTo: '', tasks: false, leads: false }, followLoaded: false, team: [], notice: '', busy: false, pop: '' }),
  computed: {
    aud() { return this.auds[this.touch] || null; },
    sentFilters() { return JSON.parse(JSON.stringify(this.flt)); },
    filterCount() { return Object.values(this.flt).filter(isSet).length; },
    choices() { return (this.aud && this.aud.choices) || { counties: [], propertyTypes: [], signals: [] }; },
    signalChoices() { const have = this.choices.signals, n = k => (have.find(x => x.key === k) || { count: 0 }).count; return [...MAIN, ...have.map(x => x.key).filter(k => !MAIN.includes(k))].map(key => ({ key, label: PILLARS[key] || key, count: n(key) })); },
    maxZip() { return Math.max(1, ...this.coverage.zips.map(z => z.pieces)); },
    maxCity() { return Math.max(1, ...(this.coverage.cities || []).map(z => z.pieces)); },
    flView: () => FL_VIEWBOX,
    // Real county outlines (U.S. Census), shaded by how many letters went to each county.
    mapCounties() {
      const max = Math.max(1, ...this.coverage.counties.map(c => c.pieces));
      const by = new Map(this.coverage.counties.map(c => [countyKey(c.name || FL_CODE_NAMES[c.code] || c.code), c]));
      return FL_COUNTIES.map(f => { const c = by.get(countyKey(f.name)) || { pieces: 0, responded: 0 }; return { ...f, pieces: c.pieces, responded: c.responded, fill: c.pieces ? this.heat(c.pieces, max) : '#1a3d6e' }; });
    },
    channelCards() {
      const c = (this.tracking && this.tracking.channels) || {};
      return [{ l: 'Calls', i: 'phone', c: 'g', v: c.calls || 0, t: 'Inbound calls about a mailed property' }, { l: 'Texts', i: 'message', c: 'b', v: c.texts || 0, t: 'Inbound texts about a mailed property' }, { l: 'Emails', i: 'mail', c: 'p', v: c.emails || 0, t: 'Inbound emails about a mailed property' },
        { l: 'QR Scans', i: 'scan', c: 'g', v: c.scans != null ? c.scans : this.sumT('scans'), t: 'Letters scanned' }, { l: 'Web Form', i: 'inbox', c: 'b', v: c.webForms != null ? c.webForms : this.sumT('responses'), t: 'Callback forms filled in from a letter' }];
    },
    abRows() { const V = (this.tracking && this.tracking.variants) || [], rt = v => (v && v.mailed ? v.responded / v.mailed : 0); return V.map(v => { const o = V.find(x => x.touch === v.touch && x.variant !== v.variant); return { ...v, best: rt(v) > rt(o) }; }); },
    followRows() { return [{ k: 'assign', l: 'Auto-assign new responses to team', s: 'The new lead and task get an owner' }, { k: 'tasks', l: 'Create follow-up tasks', s: 'A call-back task due the next day' }, { k: 'leads', l: 'Move qualified leads to Seller Leads', s: 'A new seller lead with the name, phone and property' }]; },
    sigRows() { return (this.status && this.status.signals) || []; },
    sigLetterCount() { return this.sigRows.reduce((n, s) => n + s.letters.filter(Boolean).length, 0); },
    touches() { return (this.status && this.status.touches) || [1, 2, 3].map(t => ({ touch: t, name: 'Letter ' + t })); },
    pillars() { return (this.tracking && this.tracking.pillars) || []; },
    kpis() {
      const T = this.tracking || {}, mailed = this.sumT('mailed'), resp = this.sumT('responses'), ret = this.sumT('problems'), deliv = Math.max(0, mailed - ret);
      return [{ icon: 'mail', label: 'Active Campaigns', value: this.runs.filter(r => r.status !== 'MAILED').length, hi: true }, { icon: 'users', label: 'Total Mailings', value: T.totalPieces || 0 },
        { icon: 'send', label: 'Delivered', value: deliv, sub: mailed ? Math.round((deliv / mailed) * 100) + '%' : '' }, { icon: 'inbox', label: 'Responses', value: resp, sub: mailed ? ((resp / mailed) * 100).toFixed(1) + '%' : '' },
        { icon: 'users', label: 'Appointments', value: this.dmAppts.length }, { icon: 'file', label: 'Contracts', value: this.dmContracts.length },
        { icon: 'coins', label: 'Est. Revenue', value: this.money(this.dmRevenue) }, { icon: 'trendingUp', label: 'ROI', value: this.roi ? this.roi.toFixed(1) + '×' : '—', sub: 'Open ROI detail', pop: 'roi' }];
    },
    runTabs() { const R = this.runs; return [{ k: 'active', l: 'Active Campaigns', n: R.filter(r => r.status === 'READY' || r.status === 'PRINTED').length }, { k: 'draft', l: 'Drafts', n: R.filter(r => !['READY', 'PRINTED', 'MAILED'].includes(r.status)).length }, { k: 'done', l: 'Completed', n: R.filter(r => r.status === 'MAILED').length }]; },
    shownRuns() { const t = this.runTab; return this.runs.filter(r => (t === 'done' ? r.status === 'MAILED' : t === 'active' ? r.status === 'READY' || r.status === 'PRINTED' : !['READY', 'PRINTED', 'MAILED'].includes(r.status))); },
    dmLeads() { return this.leads.filter(l => /mail|qr|crownkey|letter|postcard/i.test([l.source, l.lead_source].join(' '))); },
    dmAppts() { return this.dmLeads.filter(l => /appointment|offer|contract|closed/i.test(l.status || '')); },
    dmContracts() { const a = new Set(this.dmLeads.map(l => String(l.address || '').trim().toLowerCase()).filter(Boolean)); return this.contracts.filter(c => a.has(String(c.address || '').trim().toLowerCase())); },
    dmRevenue() { return this.dmContracts.reduce((x, c) => x + (Number(c.fee) || 0), 0); },
    roi() { return this.spend ? this.dmRevenue / this.spend : 0; },
    workflow() {
      const t = this.touches;
      return [{ i: 'users', t: 'Build List', s: 'Target & filter', step: 1, done: !!(this.aud && this.aud.registered) }, { i: 'file', t: 'Create Letters', s: 'Templates', step: 2, done: t.some(x => x.letter) },
        { i: 'printer', t: 'Print & Prep', s: 'Letters + envelopes', step: 3, done: this.runs.length > 0 }, { i: 'send', t: 'Mail', s: 'USPS / in-house', step: 3, done: this.runs.some(r => r.status === 'MAILED') },
        { i: 'target', t: 'Track Responses', s: 'QR · calls · texts', step: 4, done: this.sumT('scans') > 0 }, { i: 'handshake', t: 'Convert & Close', s: 'Leads → contracts', go: '/seller-leads' }];
    }
  },
  watch: { touch(t) { this.loadAud(t); }, flt: { deep: true, handler() { clearTimeout(this.fltTimer); this.fltTimer = setTimeout(() => this.loadAud(this.touch), 250); } } },
  beforeUnmount() { clearTimeout(this.fltTimer); },
  async mounted() {
    const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [s, r, t, p] = await Promise.all([J('/api/v1/direct-mail/inhouse/status'), J('/api/v1/direct-mail/inhouse/runs'), J('/api/v1/direct-mail/inhouse/tracking'), J('/api/v1/direct-mail/stats-by-pillar')]);
    this.status = s; this.runs = (r && r.runs) || []; this.tracking = t; this.pillarStats = (p && p.stats) || {};
    this.loadAud(1); this.loadExtras();
    const [l, c, e] = await Promise.all([J('/api/v1/seller-leads'), J('/api/v1/contracts'), J('/api/v1/company-expenses?from=' + new Date().getFullYear() + '-01-01')]);
    this.leads = (l && l.leads) || []; this.contracts = (c && c.contracts) || [];
    if (e && Array.isArray(e.expenses)) { const m = e.expenses.filter(x => /mail/i.test(x.category || '')); this.spend = m.length ? m.reduce((a, x) => a + (Number(x.amount) || 0), 0) : null; }
  },
  methods: {
    async loadAud(t) {
      const q = JSON.stringify(this.flt); this.audBusy = true;
      const r = await fetch('/api/v1/direct-mail/inhouse/audience?touch=' + t + (this.filterCount ? '&filters=' + encodeURIComponent(q) : '')).then(x => (x.ok ? x.json() : null)).catch(() => null);
      if (q !== JSON.stringify(this.flt)) return; // the filters changed while this was loading
      this.audBusy = false;
      if (r) this.auds = { ...this.auds, [t]: r }; else this.notice = 'The list could not be checked. Try again.';
    },
    async loadExtras() {
      const J = u => fetch('/api/v1/direct-mail/inhouse/' + u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [l, c, f] = await Promise.all([J('lists'), J('coverage'), J('followup')]);
      this.lists = (l && l.lists) || []; if (c) this.coverage = c; if (f) { this.follow = f.followup; this.team = f.team || []; this.followLoaded = true; }
    },
    async refreshRuns() {
      const J = u => fetch('/api/v1/direct-mail/inhouse/' + u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [s, r, t] = await Promise.all([J('status'), J('runs'), J('tracking')]); if (s) this.status = s; if (r) this.runs = r.runs || []; if (t) this.tracking = t;
      this.loadAud(this.touch); this.loadExtras();
    },
    async send(url, method, body) { const r = await fetch('/api/v1/direct-mail/inhouse/' + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    // The API needs the signed-in header, so the PDF is fetched here and handed to the new tab.
    async showPdf(path) {
      const win = window.open('', '_blank');
      try {
        const res = await fetch('/api/v1/direct-mail/inhouse/' + path);
        if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'The preview could not be made (' + res.status + ').'); }
        const url = URL.createObjectURL(await res.blob());
        if (win) win.location.href = url; else window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 120000);
      } catch (e) { if (win) win.close(); this.notice = 'Preview: ' + e.message; }
    },
    openLetter(t) {
      if (t.letter) this.showPdf('preview?kind=LETTER&touch=' + t.touch);
      else { this.touch = t.touch; this.toProduction(); }
    },
    upLetter(pillar, touch, ev) {
      const file = ev.target.files && ev.target.files[0]; ev.target.value = '';
      if (!file) return;
      if (file.size > 12 * 1024 * 1024) { this.notice = 'Not saved: the file is over 12 MB.'; return; }
      this.sigBusy = pillar + touch;
      return this.act(async () => {
        const signed = await this.send('templates/upload-url', 'POST', { touch, kind: 'LETTER', pillar, filename: file.name, contentType: file.type || '', size: file.size });
        const put = await fetch(signed.upload_url, { method: 'PUT', headers: signed.headers, body: file });
        if (!put.ok) throw new Error('The file could not be uploaded. Please try again.');
        await this.send('templates', 'POST', { touch, kind: 'LETTER', pillar, objectKey: signed.object_key, filename: file.name, size: file.size });
        await this.refreshRuns();
      }, 'Letter saved for Outreach ' + touch + '.').finally(() => { this.sigBusy = ''; });
    },
    dropLetter(pillar, touch) {
      if (!window.confirm('Stop using this signal\'s own Outreach ' + touch + ' letter? It goes back to the general letter. Runs already built keep theirs.')) return;
      return this.act(async () => { await this.send('signal-letter/' + touch + '/' + pillar, 'DELETE'); await this.refreshRuns(); }, 'Back to the general letter.');
    },
    async act(fn, ok) { this.busy = true; this.notice = ''; try { await fn(); this.notice = ok; } catch (e) { this.notice = 'Not saved: ' + e.message; } this.busy = false; },
    resetFilters() { this.flt = EMPTY(); this.listId = ''; },
    openList() { const l = this.lists.find(x => x.id === this.listId); if (!l) { this.resetFilters(); return; } const f = EMPTY(); Object.keys(f).forEach(k => { if (l.filters && l.filters[k] != null) f[k] = l.filters[k]; }); this.touch = l.touch; this.flt = f; this.notice = ''; },
    saveList() {
      const cur = this.lists.find(x => x.id === this.listId), name = window.prompt('Name for this list', cur ? cur.name : ''); if (!name || !name.trim()) return;
      const dup = this.lists.find(x => x.name.toLowerCase() === name.trim().toLowerCase()); if (dup && (!cur || dup.id !== cur.id) && !window.confirm('Replace the saved list "' + dup.name + '"?')) return;
      this.act(async () => { const j = await this.send('lists', 'POST', { name, touch: this.touch, filters: this.flt }); this.lists = (await this.send('lists', 'GET')).lists; this.listId = j.list.id; }, 'List saved.');
    },
    deleteList() { const l = this.lists.find(x => x.id === this.listId); if (!l || !window.confirm('Delete the saved list "' + l.name + '"? The properties are not affected.')) return; this.act(async () => { await this.send('lists/' + l.id, 'DELETE'); this.lists = this.lists.filter(x => x.id !== l.id); this.listId = ''; }, 'List deleted.'); },
    setFollow(change) { this.act(async () => { try { this.follow = (await this.send('followup', 'PUT', change)).followup; } catch (e) { this.follow = { ...this.follow }; throw e; } }, 'Follow-up saved.'); },
    heat(n, max) { const k = Math.min(1, n / (max || 1)); return 'rgb(' + Math.round(38 + 190 * k) + ',' + Math.round(92 + 60 * k) + ',' + Math.round(150 - 100 * k) + ')'; },
    rate(a, b) { return b ? ((a / b) * 100).toFixed(1) + '%' : ''; },
    go(p) { this.$emit('navigate', p); },
    money(n) { n = Number(n) || 0; return n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : '$' + Math.round(n).toLocaleString('en-US'); },
    toProduction(step) { this.pop = 'prod'; if (step && this.$refs.mailing) this.$refs.mailing.openStep(step, this.touch); },
    sumT(k) { return ((this.tracking && this.tracking.touches) || []).reduce((a, t) => a + (Number(t[k]) || 0), 0); },
    pillarName(k) { return PILLARS[k] || k; },
    touchName(t) { const x = this.touches.find(y => y.touch === t); return x ? x.name : 'Letter ' + t; },
    title(s) { return String(s || '').charAt(0) + String(s || '').slice(1).toLowerCase(); },
    day(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
  }
};
</script>

<style scoped>
.dm-engine { padding-left: 18px; border-left: 1px solid rgba(233, 196, 106, .5); } .dm-engine b { display: block; font-size: 17px; color: #fff; font-weight: 600; } .dm-engine small { color: var(--cx-sub); font-size: 12.5px; }
.dm-kpis { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 10px; }
.dm-kpi { display: flex; align-items: center; gap: 10px; padding: 12px; color: var(--cx-gold); } .dm-kpi span { display: block; font-size: 12px; color: var(--cx-sub); } .dm-kpi strong { font-size: 22px; font-weight: 800; color: #fff; margin-right: 6px; } .dm-kpi small { color: #5fe59b; font-weight: 700; font-size: 12px; }
.dm-kpi.hi { border-color: rgba(233, 196, 106, .7); }
.dm-flow-toggle { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 16px; border-radius: 12px; border: 1px solid rgba(241, 199, 91, .55); background: linear-gradient(90deg, rgba(243, 210, 124, .95), rgba(214, 164, 70, .9)); color: #1b1408; font: 700 13px 'Inter', sans-serif; cursor: pointer; text-align: left; }
.dm-flow-toggle b { font-size: 15px; font-weight: 800; } .dm-flow-toggle span { color: #3a2a0c; font-weight: 600; } .dm-flow-toggle > .hh-icon:last-child { margin-left: auto; }
.dm-kpi.link { cursor: pointer; } .dm-kpi.link:hover { border-color: #f1c75b; box-shadow: 0 0 0 1px rgba(241, 199, 91, .5); } .dm-kpi.link small { color: #f1c75b; }
.dm-expand { margin-left: auto; align-self: flex-start; } .dm-map-sm { max-height: 150px !important; cursor: zoom-in; } .dm-map-lg { max-height: 62vh !important; }
.dm-flow { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; margin-top: -4px; }
.dm-flow-lead { display: flex; align-items: center; gap: 8px; padding: 0 16px; border-radius: 12px; font-weight: 800; color: #1b1408; background: linear-gradient(180deg, #f3d27c, #d6a446); }
.dm-flow-step { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 12px; border: 1px solid var(--cx-line); background: rgba(8, 22, 46, .85); color: var(--cx-gold); cursor: pointer; text-align: left; clip-path: polygon(0 0, 93% 0, 100% 50%, 93% 100%, 0 100%); }
.dm-flow-step b { display: block; font-size: 13px; color: #fff; } .dm-flow-step small { font-size: 11px; color: var(--cx-sub); } .dm-flow-step.done { background: linear-gradient(180deg, rgba(29, 154, 85, .35), rgba(8, 22, 46, .85)); }
.dm-grid { display: grid; grid-template-columns: 300px 1fr 330px; gap: 12px; align-items: start; }
.dm-list { display: flex; flex-direction: column; gap: 10px; }
.dm-aud h5 { margin: 8px 0 4px; font-size: 12.5px; color: #fff; }
.dm-elig { display: flex; gap: 12px; align-items: center; padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(233, 196, 106, .45); } .dm-elig strong { font-size: 32px; color: #f3d27c; } .dm-elig span { font-size: 12.5px; color: #dbe5f5; } .dm-elig small { display: block; color: var(--cx-sub); }
.dm-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; } .dm-rows li { display: flex; gap: 7px; align-items: center; font-size: 12.5px; color: #dbe5f5; }
.dm-rows em { margin-left: auto; font-style: normal; font-weight: 700; padding: 1px 8px; border-radius: 99px; background: rgba(110, 170, 240, .15); color: #cfe2ff; font-size: 11.5px; } .dm-rows small { color: var(--cx-sub); } .dm-rows.big li { font-size: 13.5px; }
.dm-saved { display: flex; gap: 6px; } .dm-saved select { flex: 1; min-width: 0; }
.dm-aud details { border-top: 1px solid var(--cx-line); padding: 7px 0; } .dm-aud summary { cursor: pointer; font-size: 12.5px; font-weight: 700; color: #fff; } .dm-aud details > small { display: block; margin-top: 5px; font-size: 11px; line-height: 1.4; }
.dm-ck { display: flex; gap: 7px; align-items: center; padding: 3px 0; font-size: 12.5px; color: #dbe5f5; cursor: pointer; } .dm-ck em { margin-left: auto; font-style: normal; font-weight: 700; padding: 1px 8px; border-radius: 99px; background: rgba(110, 170, 240, .15); color: #cfe2ff; font-size: 11.5px; } .dm-ck input { accent-color: #d6a446; }
.dm-two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .dm-two label, .dm-fl { display: flex; flex-direction: column; gap: 3px; margin-top: 6px; font-size: 11.5px; color: var(--cx-sub); } .dm-two input { min-width: 0; width: 100%; }
.dm-msg { margin: 0; font-size: 12.5px; color: #f3d27c; } .dm-h5 { margin: 10px 0 4px; font-size: 12.5px; color: #fff; }
.dm-map { display: block; width: 100%; max-height: 230px; } .dm-map path { stroke: #5d8fcf; stroke-width: .5; stroke-linejoin: round; } .dm-map path:hover { stroke: #fff; stroke-width: 1; }
.dm-legend { display: flex; gap: 8px; align-items: center; justify-content: center; font-size: 11px; color: var(--cx-sub); } .dm-legend i { width: 110px; height: 7px; border-radius: 99px; background: linear-gradient(90deg, rgb(38, 92, 150), rgb(228, 152, 50)); }
.dm-zips { display: grid; grid-template-columns: repeat(auto-fill, minmax(70px, 1fr)); gap: 4px; margin: 8px 0; } .dm-zips span { display: flex; justify-content: space-between; padding: 5px 7px; border-radius: 6px; font-size: 11.5px; color: #fff; } .dm-bysig { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--cx-line); }
.dm-sw { display: flex; justify-content: space-between; gap: 10px; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--cx-line); cursor: pointer; } .dm-sw b { display: block; font-size: 12.5px; color: #fff; } .dm-sw small { font-size: 11px; color: var(--cx-sub); }
.dm-switch { position: relative; flex: none; width: 38px; height: 20px; } .dm-switch input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; z-index: 1; } .dm-switch i { position: absolute; inset: 0; border-radius: 99px; background: #4a5f7d; transition: background .2s; } .dm-switch i::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: left .2s; } .dm-switch input:checked + i { background: #23a35a; } .dm-switch input:checked + i::after { left: 20px; } .dm-switch input:focus-visible + i { outline: 2px solid #f3d27c; outline-offset: 2px; }
.dm-mid, .dm-right { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.dm-letters { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 10px; }
.dm-letter { display: flex; flex-direction: column; gap: 3px; } .dm-letter small { font-size: 11px; color: var(--cx-sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dm-sheet { position: relative; display: flex; flex-direction: column; gap: 6px; padding: 12px; height: 140px; border-radius: 8px; background: #fff; color: #0c1a33; box-shadow: 0 8px 18px -10px rgba(0, 0, 0, .8); opacity: .55; }
.dm-letter.ready .dm-sheet { opacity: 1; } .dm-sheet img { width: 90px; padding: 4px; border-radius: 4px; background: #0a1a36; } .dm-sheet b { font-family: 'Inter', Arial, sans-serif; font-weight: 800; letter-spacing: -.01em; font-size: 14px; }
.dm-sheet i { display: block; height: 5px; border-radius: 3px; background: #dfe6f1; } .dm-sheet i.s { width: 60%; } .dm-sheet .hh-icon { position: absolute; right: 10px; bottom: 10px; color: #0c1a33; }
.dm-ai .dm-emblem { width: 40px; height: 40px; } .dm-ai .cx-list li { font-size: 12.5px; } .dm-ai .cx-btn { margin-top: 10px; }
.dm-bottom { display: contents; }
/* Sample format (slide 23): three columns that fit the screen; long lists and the full production desk open in pop-ups */
.dm .cx-panel { border-color: rgba(86, 160, 255, .55); box-shadow: 0 0 0 1px rgba(86, 160, 255, .1), 0 0 20px rgba(40, 120, 255, .18); }
.dm-aud { max-height: 430px; overflow: auto; padding-right: 4px; }
.dm-chk-btn { margin-top: 8px; justify-content: center; } .dm-build { margin-top: auto; } .dm-sig-btn { margin-top: 10px; }
.dm-map { max-height: 190px; }
.dm-mid-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } .dm-mid-row > .cx-panel { display: flex; flex-direction: column; } .dm-mid-row .cx-btn.block { margin-top: auto; } @media (max-width: 1100px) { .dm-mid-row { grid-template-columns: 1fr; } }
.dm-pf ul { margin: 6px 0 10px; } .dm-pf li { font-size: 12.5px; }
.dm-pop-bg { position: fixed; inset: 0; z-index: 9000; display: grid; place-items: center; padding: 20px; background: rgba(2, 8, 20, .62); backdrop-filter: blur(3px); }
.dm-pop { position: relative; width: min(720px, 100%); max-height: 88vh; overflow: auto; padding: 18px 20px; border: 1px solid rgba(86, 160, 255, .6); box-shadow: 0 20px 60px rgba(0, 0, 0, .6), 0 0 30px rgba(40, 120, 255, .25); background: linear-gradient(180deg, #0d2244, #071631); }
.dm-pop.wide { width: min(1280px, 100%); } .dm-pop.dm-aud { max-height: 88vh; }
.dm-pop-title { margin: 0 40px 6px 0; display: flex; gap: 8px; align-items: center; font-size: 18px; font-weight: 800; color: #fff; }
.dm-pop-x { position: absolute; top: 12px; right: 12px; }
.dm-resp { display: grid; grid-template-columns: repeat(auto-fit, minmax(74px, 1fr)); gap: 8px; }
.dm-resp > div { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 12px 6px; border-radius: 12px; border: 1px solid var(--cx-line); } .dm-resp b { font-size: 12px; color: #fff; } .dm-resp strong { font-size: 22px; color: #fff; }
.dm-resp .g { color: #5fe59b; border-color: rgba(47, 212, 122, .5); } .dm-resp .b { color: #8cc0ff; border-color: rgba(70, 150, 240, .5); } .dm-resp .p { color: #c3a8ff; border-color: rgba(150, 110, 240, .5); } .dm-resp .r { color: #ff8a85; border-color: rgba(239, 83, 80, .5); }
.dm-prod { padding-bottom: 6px; }
.dm-resp-panel .dm-resp > div { flex-direction: row; justify-content: center; gap: 8px; padding: 7px 8px; } .dm-resp-panel .dm-resp strong { font-size: 18px; } .dm-resp-panel .cx-head { margin-bottom: 6px; } .dm-resp-panel .dm-note { margin: 6px 0 0; }
.dm-letters .dm-sheet { min-height: 0; height: 104px; }
.dm-strip { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px; padding: 10px 16px; border-radius: 12px; border: 1px solid rgba(233, 196, 106, .4); font-size: 13px; color: #dbe5f5; } .dm-strip span { display: flex; gap: 6px; align-items: center; } .dm-strip .hh-icon { color: var(--cx-gold); }
@media (max-width: 1750px) { .dm-grid { grid-template-columns: 280px minmax(0, 1fr); } .dm-list { grid-row: span 2; align-self: stretch; } .dm-right { grid-column: 2; display: grid; grid-template-columns: 1fr 1fr; align-items: start; } }
@media (max-width: 1400px) { .dm-kpis { grid-template-columns: repeat(4, 1fr); } .dm-flow { grid-template-columns: repeat(3, 1fr); } .dm-flow-lead { display: none; } .dm-grid { grid-template-columns: 1fr 1fr; } .dm-mid { grid-column: 1 / -1; grid-row: 1; } .dm-list { grid-row: auto; } .dm-right { grid-template-columns: 1fr; } .dm-bottom { grid-template-columns: 1fr; } }
.dm-runs td, .dm-runs th { padding: 7px 5px; font-size: 12px; white-space: nowrap; } .dm-runs th { white-space: nowrap; }
.dm-ctabs, .dm-ptabs { margin-bottom: 8px; } .dm-ctabs button, .dm-ptabs button { padding: 5px 10px; font-size: 12px; }
.dm-sigbar { width: 100%; display: flex; align-items: center; gap: 10px; margin: 2px 0 8px; padding: 9px 12px; border-radius: 10px; border: 1px solid rgba(241, 199, 91, .45); background: linear-gradient(90deg, rgba(241, 199, 91, .14), rgba(241, 199, 91, .03)); color: #f6e3ad; font: 600 12px 'Inter', sans-serif; cursor: pointer; text-align: left; }
.dm-sigbar:hover { border-color: #f1c75b; } .dm-sigbar b { color: #fff; font-size: 13px; } .dm-sigbar span { color: #cfd8ea; } .dm-sigbar em { margin-left: auto; font-style: normal; color: #9fb0cc; }
.cx-btn.xs { padding: 2px 8px; font-size: 11px; min-height: 0; } .dm-sl-sub { margin: 0 0 10px; } .dm-sl-t td, .dm-sl-t th { vertical-align: middle; } .dm-sl-t th small, .dm-sl-t td > small { display: block; font-weight: 500; color: #8fa0bd; font-size: 11px; }
.dm-sl-t td.set { background: rgba(47, 212, 122, .06); } .dm-sl-cell { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dm-sl-ok { display: inline-flex; align-items: center; gap: 4px; color: #6fe3a3; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dm-letter { cursor: pointer; } .dm-letter .dm-sheet { transition: transform .15s, box-shadow .15s; } .dm-letter:hover .dm-sheet, .dm-letter:focus-visible .dm-sheet { transform: translateY(-2px); box-shadow: 0 0 0 2px #f1c75b, 0 8px 24px rgba(241, 199, 91, .25); }
.dm-ltools { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.dm-roi { display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; margin: 0; font-size: 13px; } .dm-roi dt { color: #cfd9ea; } .dm-roi dd { margin: 0; font-weight: 800; color: #fff; text-align: right; } .dm-note { font-size: 11.5px; margin: 8px 0 0; }
/* Response Tracking sits under the map in the right column so the whole page fits one desktop screen. */
.dm-right .dm-resp-panel .dm-resp { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.dm-right .dm-resp-panel .dm-resp > div { padding: 6px; }
.dm-right .dm-resp-panel .dm-note { font-size: 11px; line-height: 1.35; }
.dm-right .dm-resp-panel .cx-table { display: block; overflow-x: auto; font-size: 11px; }
.dm-ltools ~ .dm-h5 { margin: 10px 0 4px; }
.dm-mapviews { display: flex; gap: 6px; } .dm-cities span b { white-space: nowrap; }
</style>
