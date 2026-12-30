<template>
  <div class="fc" :class="{ dark }">
    <header class="fc-head">
      <div class="fc-title">
        <h1>Foreclosure <span>Duval signals</span></h1>
        <p>Court cases from approved Clerk files, matched to the county roll. Every event keeps its source and dates.</p>
      </div>
      <div class="fc-tools">
        <span v-for="s in summary?.sources || []" :key="s.source" class="fc-fresh" :class="{ stale: s.stale }"><HhIcon name="clock" :size="14" /> {{ s.source }} · {{ s.stale ? 'stale' : 'fresh' }} · cutoff {{ day(s.cutoff_at) }}</span>
        <span v-if="summary && !summary.sources.length" class="fc-fresh stale"><HhIcon name="alert" :size="14" /> No source loaded yet</span>
        <button class="fc-btn" @click="openReport"><HhIcon name="barChart" :size="16" /> Coverage report</button>
        <button class="fc-btn" @click="dlg = { t: 'snapshot' }"><HhIcon name="checkSquare" :size="16" /> Snapshot check</button>
        <button v-if="isAdmin" class="fc-primary" @click="openUpload"><HhIcon name="upload" :size="16" /> Load a file</button>
      </div>
    </header>

    <nav class="fc-views">
      <button v-for="v in summary?.views || defaultViews" :key="v.key" :class="{ on: view === v.key }" @click="setView(v.key)">
        <b>{{ v.count ?? '–' }}</b><span>{{ v.name }}</span>
      </button>
    </nav>

    <div class="fc-bar">
      <div class="fc-search"><HhIcon name="search" :size="16" /><input v-model="q" aria-label="Search cases" placeholder="Case number, RE#, street, owner or CrownKey" @keyup.enter="load(0)" /></div>
      <span class="fc-muted">{{ list ? list.total + ' case' + (list.total === 1 ? '' : 's') : 'Loading…' }}<template v-if="summary?.salesThisWeek"> · {{ summary.salesThisWeek }} sale(s) in the next 7 days</template></span>
    </div>

    <p v-if="err" class="fc-err">{{ err }}</p>

    <div v-if="list && !list.rows.length" class="fc-empty">
      <HhIcon name="gavel" :size="30" />
      <b>{{ summary?.total ? 'No cases in ' + viewName + '.' : 'No foreclosure cases yet.' }}</b>
      <p v-if="!summary?.total">Cases appear here when the first Clerk file is loaded (Event_Import and Document_Manifest templates). Nothing is scraped; files come from the Clerk subscription, a permitted export or a reviewed upload.</p>
    </div>

    <div v-else-if="list" class="fc-table">
      <div class="fc-tr fc-th"><span>Case</span><span>Property</span><span>Stage</span><span>Last change</span><span>Next sale</span><span>Prior date</span><span>Source · age</span><span>Files</span><span>Reviewer</span></div>
      <button v-for="r in list.rows" :key="r.caseId" class="fc-tr" @click="openCase(r.caseId)">
        <span><b>{{ r.caseId }}</b><small>{{ r.courtStatus || 'Status not given' }}</small></span>
        <span><b>{{ r.street ? title(r.street) : (r.parcelRe ? 'RE# ' + r.parcelRe : 'No parcel yet') }}</b><small>{{ r.owner ? title(r.owner) : r.reasons.join(' · ') }}</small></span>
        <span><em class="fc-stage" :class="r.stage">{{ r.stageName }}</em><small v-if="r.needsReview" class="fc-warn">Needs review</small></span>
        <span>{{ r.lastChange || '—' }}<small>{{ r.lastSignal || '' }}</small></span>
        <span>{{ r.nextSale ? when(r.nextSale) : '—' }}</span>
        <span>{{ r.priorSale ? when(r.priorSale) : '—' }}</span>
        <span>{{ r.source || '—' }}<small>{{ r.age != null ? r.age + ' d old' : '' }}</small></span>
        <span>{{ r.images ? r.verified + ' / ' + r.images : '—' }}<small v-if="r.unresolvedFiles" class="fc-warn">{{ r.unresolvedFiles }} open</small></span>
        <span>{{ r.reviewer || '—' }}</span>
      </button>
      <div class="fc-pager" v-if="list.total > list.size">
        <button class="fc-btn" :disabled="list.page === 0" @click="load(list.page - 1)">Previous</button>
        <span>Page {{ list.page + 1 }} of {{ Math.ceil(list.total / list.size) }}</span>
        <button class="fc-btn" :disabled="(list.page + 1) * list.size >= list.total" @click="load(list.page + 1)">Next</button>
      </div>
    </div>

    <div v-if="dlg" class="fc-backdrop" @click.self="dlg = null">
      <div class="fc-dialog" role="dialog" :class="{ wide: dlg.t === 'case' || dlg.t === 'report' }">
        <header><b>{{ dialogTitle }}</b><button class="fc-x" aria-label="Close" @click="dlg = null"><HhIcon name="x" :size="18" /></button></header>
        <div class="fc-body">
          <template v-if="dlg.t === 'case'">
            <div v-if="!kase" class="fc-muted">Loading…</div>
            <template v-else>
              <div class="fc-summary">
                <div><b>{{ kase.caseId }}</b><small>{{ kase.aliases.join(' · ') }}{{ kase.aliases.length ? ' · ' : '' }}{{ kase.courtStatus || 'Court status not given' }} · CrownKey {{ kase.crownkey || 'pending' }}</small></div>
                <em class="fc-stage" :class="kase.stage">{{ kase.stageName }}</em>
              </div>
              <p v-if="kase.needsReview" class="fc-note">Needs review: {{ kase.reasons.join(' · ') }}</p>
              <div class="fc-tabs"><button v-for="t in CASE_TABS" :key="t" :class="{ on: tab === t }" @click="tab = t">{{ t }}</button></div>

              <template v-if="tab === 'Timeline'">
                <div v-for="e in kase.timeline.slice().reverse()" :key="e.id" class="fc-event">
                  <span class="fc-code" :class="{ none: !e.signal }">{{ e.signal || '?' }}</span>
                  <div class="fc-fl"><b>{{ e.label }}</b><small>{{ e.description || '' }}</small>
                    <small>Effective {{ e.effective || '—' }} · entered {{ e.entered || '—' }}<template v-if="e.recorded"> · recorded {{ e.recorded }}</template><template v-if="e.saleAt"> · sale {{ when(e.saleAt) }}</template> · {{ e.source }}{{ e.locator ? ' ' + e.locator : '' }}{{ e.version ? ' v' + e.version : '' }}{{ e.backfill ? ' · backfill' : '' }}</small>
                    <small v-if="e.review" class="fc-warn">Review: {{ e.review }}</small>
                    <small v-if="e.check" class="fc-muted">Check: {{ e.check }}</small>
                  </div>
                  <a v-if="e.url" :href="e.url" target="_blank" rel="noopener" class="fc-link">Source ↗</a>
                </div>
                <p v-if="!kase.timeline.length" class="fc-muted">No events yet. Only documents have been loaded for this case.</p>
              </template>

              <template v-else-if="tab === 'Documents'">
                <div class="fc-recon">
                  <span><b>{{ kase.reconcile.lines }}</b> lines</span><span><b>{{ kase.reconcile.images }}</b> listed files</span><span><b>{{ kase.reconcile.verified }}</b> verified</span>
                  <span><b>{{ kase.reconcile.pending }}</b> pending</span><span><b>{{ kase.reconcile.restricted }}</b> restricted</span><span><b>{{ kase.reconcile.missing }}</b> missing</span>
                  <span><b>{{ kase.reconcile.failed }}</b> failed</span><span><b>{{ kase.reconcile.pagesVerified }}</b> / {{ kase.reconcile.pagesListed }} pages</span>
                </div>
                <p class="fc-muted">{{ kase.reconcile.balanced ? 'Every listed file has an outcome.' : 'Some listed files have no outcome yet.' }} {{ kase.reconcile.verified }} of {{ kase.reconcile.images }} verified.</p>
                <div class="fc-table small">
                  <div class="fc-tr fc-th"><span>Line</span><span>Document</span><span>Label</span><span>Pages</span><span>Status</span><span>Source</span></div>
                  <div v-for="d in kase.documents" :key="d.line + d.attachment" class="fc-tr"><span>{{ d.line }}{{ d.attachment ? ' / ' + d.attachment : '' }}</span><span>{{ d.document || '—' }}</span><span>{{ d.label || '—' }}<small v-if="d.reason">{{ d.reason }}</small></span><span>{{ d.observed ?? '—' }} / {{ d.expected ?? '—' }}</span><span><em class="fc-doc" :class="d.status">{{ d.status.replace(/_/g, ' ') }}</em></span><span>{{ d.source }}<small v-if="d.hash">#{{ d.hash }}</small></span></div>
                </div>
                <p v-if="!kase.documents.length" class="fc-muted">No document manifest loaded for this case.</p>
              </template>

              <template v-else-if="tab === 'Parties'">
                <ul v-if="kase.parties && kase.parties.length" class="fc-parties"><li v-for="(p, n) in kase.parties" :key="n"><em>{{ p.role }}</em><b>{{ p.name }}</b><small>{{ p.address || 'No address given' }}<template v-if="p.attorney"> · Attorney: {{ p.attorney }}</template></small></li></ul>
                <p v-if="kase.parties && kase.parties.length" class="fc-muted">From the {{ kase.parties[0].source }}. Service status is not in that file.</p>
                <p v-else class="fc-muted">No party list has come in for this case yet. Parties appear here when the Clerk civil file includes the case.</p>
                <button v-if="kase.parcelId" class="fc-btn" @click="go('/skip-tracing?parcel=DUV:' + kase.parcelId)"><HhIcon name="users" :size="16" /> Owner and family in Skip Hawk</button>
              </template>

              <template v-else-if="tab === 'Property'">
                <template v-if="kase.property">
                  <div class="fc-grid">
                    <div><small>Site address</small><b>{{ title(kase.property.street) }}, {{ title(kase.property.city) }} {{ kase.property.zip }}</b></div>
                    <div><small>Owner on the roll</small><b>{{ title(kase.property.owner) }}</b></div>
                    <div><small>Mailing address</small><b>{{ kase.property.mailing ? title(kase.property.mailing) : '—' }}</b></div>
                    <div><small>RE# · roll</small><b>{{ kase.property.parcel }} · {{ kase.property.roll || '—' }}</b></div>
                    <div><small>Use</small><b>{{ kase.property.use || '—' }}</b></div>
                    <div><small>Just value</small><b>{{ kase.property.justValue ? '$' + Number(kase.property.justValue).toLocaleString() : '—' }}</b></div>
                  </div>
                  <div class="fc-actions"><button class="fc-primary" @click="go('/skip-tracing?parcel=DUV:' + kase.parcelId)"><HhIcon name="users" :size="16" /> Open in Skip Hawk</button><button class="fc-btn" @click="go('/county-data')"><HhIcon name="map" :size="16" /> County Data</button></div>
                </template>
                <p v-else class="fc-muted">{{ kase.parcelRe ? 'RE# ' + kase.parcelRe + ' was not found on the Duval roll.' : 'The feed gave no RE#.' }} Match the legal description on the Property Appraiser site, then link the parcel below.</p>
              </template>

              <template v-else-if="tab === 'Auction History'">
                <div v-for="(a, n) in kase.auction.slice().reverse()" :key="n" class="fc-event">
                  <span class="fc-code">{{ a.signal }}</span>
                  <div class="fc-fl"><b>{{ a.label }}</b><small>{{ a.effective || '—' }}<template v-if="a.saleAt"> · sale {{ when(a.saleAt) }}</template><template v-if="a.previousSaleAt"> · was {{ when(a.previousSaleAt) }}</template><template v-if="a.status"> · {{ a.status }}</template> · {{ a.source }}</small></div>
                </div>
                <p v-if="!kase.auction.length" class="fc-muted">No judgment, sale or title events yet.</p>
                <p class="fc-muted">The sale shown is the latest notice, schedule or reset not followed by a cancellation. CLOSED in the court header alone does not change it.</p>
              </template>

              <h3>Team actions</h3>
              <div class="fc-form">
                <select v-model="act.action" aria-label="Action"><option value="hold">Put on hold</option><option value="release">Release hold</option><option value="reviewer">Assign reviewer</option><option value="parcel">Link RE#</option></select>
                <input v-if="act.action === 'reviewer'" v-model="act.reviewer" aria-label="Reviewer" placeholder="Reviewer name" />
                <input v-if="act.action === 'parcel'" v-model="act.parcel" aria-label="RE number" placeholder="RE# e.g. 020208-0000" />
                <input v-model="act.reason" aria-label="Reason" placeholder="Reason (required, logged)" />
                <button class="fc-primary" :disabled="busy" @click="doAct">Save</button>
              </div>
              <p v-if="actErr" class="fc-err">{{ actErr }}</p>
              <div v-for="(l, n) in kase.log" :key="n" class="fc-log"><small>{{ when(l.created_at) }} · {{ l.actor }}</small><span>{{ l.action }} · {{ l.detail }}</span></div>
            </template>
          </template>

          <template v-else-if="dlg.t === 'upload'">
            <p class="fc-muted">Load one file per source and window, in the guide's template. If any row is wrong, or the row count does not match the provider total, nothing is written and the checkpoint stays where it is.</p>
            <div class="fc-grid2">
              <label>File type<select v-model="up.kind" @change="upResult = null; up.csv = ''; up.fileName = ''; clerk = null"><option value="clerk">Clerk civil file (XML)</option><option value="events">Event_Import (case events)</option><option value="manifest">Document_Manifest (files)</option></select></label>
              <label v-if="up.kind !== 'clerk'">Source<input v-model="up.source" placeholder="CORE, Acclaim, Daily Record…" /></label>
              <label>Batch ID<input v-model="up.batchId" placeholder="CORE-2026-12-29-01" /></label>
              <label v-if="up.kind !== 'clerk'">Rows the provider says it sent<input v-model="up.expectedRows" inputmode="numeric" placeholder="optional" /></label>
              <label>Window start<input v-model="up.rangeStart" type="datetime-local" /></label>
              <label>Cutoff<input v-model="up.cutoffAt" type="datetime-local" /></label>
            </div>
            <p v-if="checkpoint" class="fc-muted">Last good cutoff for {{ up.source }}: {{ when(checkpoint.cutoff_at) }}. Start this window at {{ when(checkpoint.nextWindowFrom) }} (seven days back) so nothing is missed.</p>
            <label class="fc-check"><input v-model="up.backfill" type="checkbox" /> Historical backfill (no alerts for these rows)</label>
            <template v-if="up.kind === 'clerk'">
              <p class="fc-muted">The Clerk's weekly civil file (CivilNewCase….xml). HushHawk reads it here and loads only the foreclosure cases: filing date, disposition, next court date and the parties. A case joins a parcel only when it is a homestead case and a defendant's address matches one parcel on the county roll; other matches are suggested for review.</p>
              <label class="fc-file"><input type="file" accept=".xml,text/xml,application/xml" @change="pickClerk" /> {{ up.fileName || 'Choose the Clerk XML file' }}</label>
              <p v-if="clerk" class="fc-muted"><b>{{ clerk.cases.length }}</b> foreclosure cases of {{ clerk.total.toLocaleString() }} in this file · {{ clerk.parties }} parties</p>
              <div class="fc-actions"><button class="fc-primary" :disabled="busy || !clerk || !clerk.cases.length" @click="doClerk">Load foreclosure cases</button></div>
            </template>
            <template v-else>
            <label class="fc-file"><input type="file" accept=".csv,text/csv" @change="pick($event, 'up')" /> {{ up.fileName || 'Choose the CSV file' }}</label>
            <div class="fc-actions"><button class="fc-primary" :disabled="busy || !up.csv" @click="doUpload">Load batch</button></div>
            </template>
            <div v-if="upResult" class="fc-result" :class="upResult.status"><b>{{ upResult.status }}</b> · {{ upResult.message }}<small v-if="upResult.cases">{{ upResult.cases }} cases · {{ upResult.parties }} parties · {{ upResult.linked }} linked to a parcel · {{ upResult.suggested }} parcel suggestions to review</small><small>{{ upResult.observed }} rows · {{ upResult.new }} new · {{ upResult.updated }} updated · {{ upResult.repeated }} already on file · {{ upResult.rejected }} rejected</small>
              <small v-for="(p, n) in upResult.problems" :key="n">{{ p }}</small></div>
          </template>

          <template v-else-if="dlg.t === 'snapshot'">
            <p class="fc-muted">Compares the stored CORE manifest for one case with a reference snapshot (Docket_Test.csv), the same way check_snapshot.py does. It checks metadata only, not the PDF bytes.</p>
            <label class="fc-file"><input type="file" accept=".csv,text/csv" @change="pick($event, 'snap')" /> {{ snap.fileName || 'Choose Docket_Test.csv' }}</label>
            <div class="fc-actions"><button class="fc-primary" :disabled="busy || !snap.csv" @click="doSnapshot">Run check</button></div>
            <div v-if="snapResult" class="fc-result" :class="snapResult.ok ? 'complete' : 'partial'"><b>{{ snapResult.caseId }}</b> · {{ snapResult.message }}<small v-for="(e, n) in snapResult.errors.slice(0, 60)" :key="n">{{ e }}</small><small v-if="snapResult.errors.length > 60">…and {{ snapResult.errors.length - 60 }} more</small></div>
          </template>

          <template v-else-if="dlg.t === 'report'">
            <div v-if="!report" class="fc-muted">Loading…</div>
            <template v-else>
              <div class="fc-recon">
                <span><b>{{ report.totals.cases }}</b> cases</span><span><b>{{ report.totals.newToday }}</b> changed today</span><span><b>{{ report.totals.unknownTypes }}</b> with unknown types</span>
                <span><b>{{ report.totals.unmatchedParcels }}</b> unmatched parcels</span><span><b>{{ report.totals.outstandingImages }}</b> outstanding files</span><span><b>{{ report.totals.failures }}</b> failed or partial batches (7 d)</span><span><b>{{ report.totals.repeated }}</b> repeated rows</span>
              </div>
              <h3>Sources</h3>
              <div v-for="s in report.sources" :key="s.source" class="fc-log"><small>{{ s.source }} · {{ s.stale ? 'STALE' : 'fresh' }}</small><span>Cutoff {{ when(s.cutoff_at) }} · batch {{ s.batch_id }} · next window from {{ when(s.nextWindowFrom) }}</span></div>
              <p v-if="!report.sources.length" class="fc-muted">No source has delivered a complete batch yet.</p>
              <h3>Batches, last 7 days</h3>
              <div class="fc-table small">
                <div class="fc-tr fc-th"><span>Batch</span><span>Source</span><span>Status</span><span>Rows</span><span>New / upd / rep</span><span>Rejected</span><span>Received</span></div>
                <div v-for="b in report.batches" :key="b.batch_id" class="fc-tr"><span>{{ b.batch_id }}<small>{{ b.kind }}{{ b.file_name ? ' · ' + b.file_name : '' }}</small></span><span>{{ b.source }}</span><span><em class="fc-doc" :class="b.status === 'complete' ? 'verified' : 'failed'">{{ b.status }}</em><small v-if="b.problems && b.problems.length">{{ b.problems[0] }}</small></span><span>{{ b.observed_rows }}{{ b.expected_rows != null ? ' / ' + b.expected_rows : '' }}</span><span>{{ b.new_records }} / {{ b.updated_records }} / {{ b.repeated_records }}</span><span>{{ b.rejected_records }}</span><span>{{ when(b.received_at) }}<small>{{ b.created_by }}</small></span></div>
              </div>
            </template>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
const bad = async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Something went wrong (' + r.status + ').'); return j; };
const send = (method, url, body) => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then(bad);
const VIEWS = [['review', 'Needs Review'], ['pre', 'Pre-Foreclosure'], ['judgment', 'Judgment'], ['auction', 'Auction Scheduled'], ['hold', 'Hold'], ['pending_title', 'Pending Title'], ['title_filed', 'Title Filed'], ['closed', 'Closed']];
const iso = v => v ? new Date(v).toISOString() : null;

export default {
  name: 'ForeclosureView',
  data() {
    const v = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('stage') : null;
    return {
      view: VIEWS.some(x => x[0] === v) ? v : 'review', q: '', summary: null, list: null, err: '', dlg: null, kase: null, tab: 'Timeline', busy: false,
      act: { action: 'hold', reason: '', reviewer: '', parcel: '' }, up: this.blankUpload(), upResult: null, clerk: null, snap: { csv: '', fileName: '' }, snapResult: null, report: null,
      isAdmin: false, dark: false, actErr: '', CASE_TABS: ['Timeline', 'Documents', 'Parties', 'Property', 'Auction History'],
      defaultViews: VIEWS.map(([key, name]) => ({ key, name, count: null }))
    };
  },
  computed: {
    viewName() { return (VIEWS.find(v => v[0] === this.view) || [])[1]; },
    dialogTitle() { return { case: 'Foreclosure case', upload: 'Load a foreclosure file', snapshot: 'Snapshot check', report: 'Daily coverage report' }[this.dlg?.t] || ''; },
    checkpoint() { return (this.report?.sources || []).find(s => s.source.toLowerCase() === String(this.up.source || '').toLowerCase()) || null; }
  },
  mounted() {
    try {
      const u = JSON.parse(localStorage.getItem('hushhawk_user') || 'null') || (JSON.parse(localStorage.getItem('ww-auth-session') || 'null') || {}).user || {};
      this.isAdmin = Boolean(u.isAdmin);
    } catch (e) { /* not signed in */ }
    this.dark = document.documentElement.classList.contains('ww-app-theme-dark');
    this.mo = new MutationObserver(() => { this.dark = document.documentElement.classList.contains('ww-app-theme-dark'); });
    this.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    this.onKey = e => { if (e.key === 'Escape' && this.dlg) this.dlg = null; };
    window.addEventListener('keydown', this.onKey);
    this.refresh();
    const c = new URLSearchParams(window.location.search).get('case');
    if (c) this.openCase(c);
  },
  beforeUnmount() { this.mo?.disconnect(); window.removeEventListener('keydown', this.onKey); },
  methods: {
    blankUpload() { return { kind: 'clerk', source: 'CORE', batchId: '', expectedRows: '', rangeStart: '', cutoffAt: '', backfill: false, csv: '', fileName: '' }; },
    async refresh() { try { this.summary = await send('GET', '/api/v1/foreclosure/summary'); } catch (e) { this.err = e.message; } this.load(0); },
    async load(page) {
      try { this.err = ''; this.list = await send('GET', `/api/v1/foreclosure/cases?view=${this.view}&q=${encodeURIComponent(this.q)}&page=${page}`); } catch (e) { this.err = e.message; this.list = { rows: [], total: 0, page: 0, size: 25 }; }
    },
    setView(v) { this.view = v; const u = new URL(window.location.href); u.searchParams.set('stage', v); history.replaceState(history.state, '', u); this.load(0); },
    async openCase(id) {
      this.dlg = { t: 'case' }; this.kase = null; this.tab = 'Timeline'; this.act = { action: 'hold', reason: '', reviewer: '', parcel: '' };
      try { this.kase = await send('GET', '/api/v1/foreclosure/cases/' + encodeURIComponent(id)); } catch (e) { this.dlg = null; this.err = e.message; }
    },
    async doAct() {
      this.busy = true; this.actErr = '';
      try { this.kase = await send('POST', `/api/v1/foreclosure/cases/${encodeURIComponent(this.kase.caseId)}/actions`, this.act); this.act.reason = ''; this.refresh(); } catch (e) { this.actErr = e.message; }
      this.busy = false;
    },
    async openUpload() { this.up = this.blankUpload(); this.upResult = null; this.dlg = { t: 'upload' }; try { this.report = await send('GET', '/api/v1/foreclosure/report'); } catch (e) { /* report is optional here */ } },
    async openReport() { this.report = null; this.dlg = { t: 'report' }; try { this.report = await send('GET', '/api/v1/foreclosure/report'); } catch (e) { this.dlg = null; this.err = e.message; } },
    pick(ev, slot) {
      const f = ev.target.files && ev.target.files[0]; if (!f) return;
      if (f.size > 9e6) { this.err = 'The file is over 9 MB. Split the window into smaller batches.'; return; }
      const r = new FileReader();
      r.onload = () => { this[slot].csv = String(r.result || ''); this[slot].fileName = f.name; };
      r.readAsText(f);
    },
    async doUpload() {
      this.busy = true; this.upResult = null;
      const u = this.up;
      try {
        this.upResult = await send('POST', '/api/v1/foreclosure/import/' + u.kind, { batchId: u.batchId, source: u.source, expectedRows: u.expectedRows, rangeStart: iso(u.rangeStart), cutoffAt: iso(u.cutoffAt), backfill: u.backfill, csv: u.csv, fileName: u.fileName });
        this.refresh();
      } catch (e) { this.upResult = { status: 'failed', message: e.message, observed: 0, new: 0, updated: 0, repeated: 0, rejected: 0, problems: [] }; }
      this.busy = false;
    },
    // The Clerk XML is read in the browser (it is too big to upload whole); only the foreclosure cases are sent.
    pickClerk(ev) {
      const f = ev.target.files && ev.target.files[0]; if (!f) return;
      this.clerk = null; this.upResult = null; this.err = '';
      const r = new FileReader();
      r.onload = () => {
        const doc = new DOMParser().parseFromString(String(r.result || ''), 'application/xml');
        if (doc.querySelector('parsererror')) { this.upResult = { status: 'failed', message: 'This is not a readable XML file.', observed: 0, new: 0, updated: 0, repeated: 0, rejected: 0, problems: [] }; return; }
        const all = [...doc.getElementsByTagName('Case')];
        const kid = (el, tag) => { for (const c of el.children) if (c.tagName === tag) return c.textContent.trim(); return ''; };
        const cases = all.filter(c => /foreclos/i.test(kid(c, 'CaseTypeDescription'))).map(c => ({
          caseId: kid(c, 'CaseID'), caseNumber: kid(c, 'CaseNumber'), caseType: kid(c, 'CaseTypeDescription'), department: kid(c, 'Department'), division: kid(c, 'DivisionName'),
          fileDate: kid(c, 'FileDate'), disposition: kid(c, 'Disposition'), dispositionDate: kid(c, 'DispositionDate'), nextEventDate: kid(c, 'NextCourtEventDate'),
          parties: [...c.children].filter(x => x.tagName === 'Party').map(p => {
            const att = [...p.children].find(x => x.tagName === 'PartyAttorney');
            return { id: kid(p, 'PartyID'), role: kid(p, 'PartyTypeDescription'), name: [kid(p, 'FirstName'), kid(p, 'MiddleName'), kid(p, 'LastName'), kid(p, 'NameSuffixCode')].filter(Boolean).join(' '),
              address1: kid(p, 'PartyAddress1'), address2: kid(p, 'PartyAddress2'), city: kid(p, 'PartyCity'), state: kid(p, 'PartyState'), zip: kid(p, 'PartyZip'), attorney: att ? kid(att, 'AttorneyName') : '' };
          })
        }));
        this.clerk = { total: all.length, cases, parties: cases.reduce((n, c) => n + c.parties.length, 0) };
        this.up.fileName = f.name;
        const m = f.name.match(/(\d{4})(\d{2})(\d{2})-(\d{4})(\d{2})(\d{2})/);
        if (m) { this.up.rangeStart = `${m[1]}-${m[2]}-${m[3]}T00:00`; this.up.cutoffAt = `${m[4]}-${m[5]}-${m[6]}T23:59`; this.up.batchId = `CLERK-CIVIL-${m[1]}${m[2]}${m[3]}-${m[4]}${m[5]}${m[6]}`; }
        else if (!this.up.batchId) this.up.batchId = 'CLERK-CIVIL-' + new Date().toISOString().slice(0, 10);
      };
      r.readAsText(f);
    },
    async doClerk() {
      this.busy = true; this.upResult = null;
      const u = this.up, cases = this.clerk.cases;
      // The server takes about 1 MB per request, so a big week goes in parts, each its own batch.
      const parts = [], limit = 700000; let cur = [], size = 0;
      for (const c of cases) { const n = JSON.stringify(c).length; if (cur.length && size + n > limit) { parts.push(cur); cur = []; size = 0; } cur.push(c); size += n; }
      if (cur.length) parts.push(cur);
      const total = { status: 'complete', message: '', observed: 0, new: 0, updated: 0, repeated: 0, rejected: 0, problems: [], cases: 0, parties: 0, linked: 0, suggested: 0 };
      try {
        for (let i = 0; i < parts.length; i++) {
          const r = await send('POST', '/api/v1/foreclosure/import/clerk-civil', { batchId: parts.length > 1 ? `${u.batchId}-P${i + 1}` : u.batchId, fileName: u.fileName,
            rangeStart: iso(u.rangeStart), cutoffAt: iso(u.cutoffAt), backfill: u.backfill, cases: parts[i] });
          ['observed', 'new', 'updated', 'repeated', 'rejected', 'cases', 'parties', 'linked', 'suggested'].forEach(k => { total[k] += r[k] || 0; });
          total.problems.push(...(r.problems || []));
          if (r.status !== 'complete') { total.status = r.status; total.message = (parts.length > 1 ? `Part ${i + 1} of ${parts.length}: ` : '') + r.message; break; }
          total.message = r.message;
        }
        if (total.status === 'complete' && parts.length > 1) total.message = `Loaded in ${parts.length} parts: ${total.new} new, ${total.updated} updated, ${total.repeated} already on file.`;
        this.upResult = total;
        this.refresh();
      } catch (e) { this.upResult = { ...total, status: 'failed', message: e.message }; }
      this.busy = false;
    },
    async doSnapshot() {
      this.busy = true;
      try { this.snapResult = await send('POST', '/api/v1/foreclosure/check-snapshot', { csv: this.snap.csv }); } catch (e) { this.snapResult = { caseId: '', ok: false, message: e.message, errors: [] }; }
      this.busy = false;
    },
    go(path) { window.location.href = path; },
    day(v) { return v ? new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' }) : '—'; },
    when(v) {
      if (!v) return '—';
      const s = String(v);
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
      return new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET';
    },
    title(s) { return String(s || '').toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase()); }
  }
};
</script>

<style>
.fc-parties { list-style: none; margin: 0 0 10px; padding: 0; display: grid; gap: 6px; }
.fc-parties li { display: grid; grid-template-columns: 150px 1fr; column-gap: 10px; padding: 8px 10px; border: 1px solid rgba(150, 165, 190, .25); border-radius: 8px; }
.fc-parties em { grid-row: span 2; font-style: normal; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; opacity: .7; }
.fc-parties small { opacity: .75; }
.fc { --ink: #13283d; --muted: #5b7088; --line: #d7e0e9; --card: #fff; --soft: #f3f7fb; --navy: #0f2a44; --gold: #e1ae47; padding: 22px 26px 40px; color: var(--ink); font-family: Inter, system-ui, sans-serif; }
.fc.dark { --ink: #eaf2fb; --muted: #9fb3c8; --line: #24425e; --card: #0f2236; --soft: #0b1b2d; --navy: #0a1a2c; }
.fc :where(button) { font: inherit; cursor: pointer; background: none; border: 0; color: inherit; }
.fc-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; flex-wrap: wrap; margin-bottom: 16px; }
.fc-title h1 { margin: 0; font-size: 30px; font-weight: 800; }
.fc-title h1 span { color: var(--gold); font-weight: 700; margin-left: 6px; font-size: 20px; }
.fc-title p { margin: 4px 0 0; color: var(--muted); font-size: 14px; max-width: 620px; }
.fc-tools { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.fc-fresh { display: inline-flex; gap: 6px; align-items: center; padding: 6px 10px; border-radius: 999px; font-size: 12px; background: #e3f4ea; color: #1d6b3f; }
.fc-fresh.stale { background: #fdecec; color: #a33131; }
.fc .fc-btn { display: inline-flex !important; align-items: center; gap: 7px; padding: 9px 13px !important; border-radius: 9px !important; border: 1px solid var(--line) !important; background: var(--card) !important; color: var(--ink) !important; font-size: 13.5px; font-weight: 600; }
.fc .fc-primary { display: inline-flex !important; align-items: center; gap: 7px; padding: 9px 14px !important; border-radius: 9px !important; background: linear-gradient(180deg, #f6d27a, #e1ae47) !important; color: #2b200b !important; font-size: 13.5px; font-weight: 700; border: 0 !important; }
.fc button:disabled { opacity: .5; cursor: default; }
.fc-views { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 8px; margin-bottom: 14px; }
.fc .fc-views button { display: flex !important; flex-direction: column; align-items: flex-start; gap: 2px; padding: 12px 14px !important; border-radius: 11px !important; border: 1px solid var(--line) !important; background: var(--card) !important; color: var(--ink) !important; text-align: left; }
.fc .fc-views button.on { background: var(--navy) !important; color: #fff !important; border-color: var(--navy) !important; box-shadow: inset 0 -3px 0 var(--gold); }
.fc-views b { font-size: 22px; }
.fc-views span { font-size: 12.5px; color: inherit; opacity: .85; }
.fc-bar { display: flex; align-items: center; gap: 14px; margin-bottom: 10px; flex-wrap: wrap; }
.fc-search { display: flex; align-items: center; gap: 8px; flex: 1 1 320px; max-width: 560px; padding: 0 12px; height: 40px; border-radius: 10px; border: 1px solid var(--line); background: var(--card); color: var(--muted); }
.fc-search input { flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink); font: inherit; }
.fc-muted { color: var(--muted); font-size: 13px; }
.fc-err { color: #c03b3b; font-size: 14px; }
.fc-warn { color: #b7791f !important; }
.fc-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; padding: 56px 20px; border: 1px dashed var(--line); border-radius: 14px; background: var(--card); color: var(--muted); }
.fc-empty b { color: var(--ink); font-size: 17px; }
.fc-empty p { max-width: 560px; margin: 0; font-size: 14px; }
.fc-table { border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: var(--card); }
.fc-tr { display: grid; grid-template-columns: 1.5fr 1.6fr 1fr .8fr 1fr .9fr .8fr .6fr .7fr; gap: 10px; align-items: center; width: 100%; padding: 11px 14px; border-top: 1px solid var(--line); text-align: left; font-size: 13.5px; color: var(--ink); }
.fc .fc-tr { border-radius: 0 !important; }
.fc-table.small .fc-tr { grid-template-columns: .7fr .8fr 2fr .7fr .9fr 1fr; }
.fc-table.small .fc-tr:has(> :nth-child(7)) { grid-template-columns: 1.4fr .7fr 1.1fr .6fr .9fr .6fr 1fr; }
.fc-th { border-top: 0; background: var(--soft); font-size: 12px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .03em; }
button.fc-tr:hover { background: var(--soft) !important; }
.fc-tr b { display: block; overflow-wrap: anywhere; }
.fc-tr small { display: block; color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
.fc-stage { display: inline-block; padding: 3px 9px; border-radius: 999px; font-style: normal; font-size: 12px; font-weight: 700; background: #e8eef5; color: #284766; }
.fc-stage.pre { background: #e2f3ee; color: #0e6a52; } .fc-stage.judgment { background: #ece6f6; color: #5a3d91; } .fc-stage.auction { background: #fbeedd; color: #8a4f0c; }
.fc-stage.hold { background: #f7e3e6; color: #92303f; } .fc-stage.pending_title, .fc-stage.title_filed { background: #e1ecef; color: #2f5763; } .fc-stage.closed { background: #eceff2; color: #56606b; }
.fc-doc { font-style: normal; font-size: 12px; font-weight: 700; text-transform: capitalize; color: #56606b; }
.fc-doc.verified { color: #1d7a46; } .fc-doc.pending, .fc-doc.restricted { color: #b7791f; } .fc-doc.missing, .fc-doc.failed { color: #c03b3b; }
.fc-pager { display: flex; align-items: center; justify-content: flex-end; gap: 10px; padding: 10px 14px; border-top: 1px solid var(--line); font-size: 13px; }
.fc-backdrop { position: fixed; inset: 0; z-index: 9000; display: flex; align-items: center; justify-content: center; padding: 24px; background: #06111dcc; }
.fc-dialog { width: min(720px, 100%); max-height: calc(100vh - 48px); display: flex; flex-direction: column; border-radius: 14px; background: var(--card); color: var(--ink); box-shadow: 0 24px 60px #0008; overflow: hidden; }
.fc-dialog.wide { width: min(1080px, 100%); }
.fc-dialog > header { display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; background: var(--navy); color: #fff; font-size: 17px; }
.fc .fc-x { color: #fff !important; padding: 4px !important; }
.fc-body { padding: 16px 18px 20px; overflow: auto; }
.fc-body h3 { margin: 18px 0 8px; font-size: 15px; }
.fc-summary { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 10px; background: var(--soft); border: 1px solid var(--line); }
.fc-summary b { display: block; font-size: 17px; overflow-wrap: anywhere; } .fc-summary small { color: var(--muted); font-size: 12.5px; }
.fc-note { margin: 10px 0 0; padding: 9px 12px; border-radius: 9px; background: #fff6e5; color: #7a4f0a; font-size: 13px; }
.fc.dark .fc-note { background: #3a2a0c; color: #ffd78a; }
.fc-tabs { display: flex; gap: 6px; flex-wrap: wrap; margin: 14px 0 10px; }
.fc .fc-tabs button { padding: 7px 13px !important; border-radius: 8px !important; border: 1px solid var(--line) !important; font-size: 13px; font-weight: 600; color: var(--ink) !important; }
.fc .fc-tabs button.on { background: linear-gradient(180deg, #f6d27a, #e1ae47) !important; color: #2b200b !important; border-color: #e1ae47 !important; }
.fc-event { display: flex; gap: 12px; align-items: flex-start; padding: 10px 0; border-bottom: 1px solid var(--line); }
.fc-code { flex: none; min-width: 64px; padding: 4px 7px; border-radius: 6px; background: var(--navy); color: #fff; font-size: 12px; font-weight: 700; text-align: center; }
.fc-code.none { background: #b7791f; }
.fc-fl { flex: 1; min-width: 0; }
.fc-fl b { display: block; } .fc-fl small { display: block; color: var(--muted); font-size: 12.5px; margin-top: 2px; overflow-wrap: anywhere; }
.fc-link { color: #1f63a8; font-size: 13px; white-space: nowrap; }
.fc-recon { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }
.fc-recon span { padding: 8px 11px; border-radius: 9px; background: var(--soft); border: 1px solid var(--line); font-size: 12.5px; color: var(--muted); }
.fc-recon b { color: var(--ink); font-size: 15px; margin-right: 3px; }
.fc-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.fc-grid > div { padding: 10px 12px; border-radius: 9px; background: var(--soft); border: 1px solid var(--line); }
.fc-grid small { display: block; color: var(--muted); font-size: 12px; } .fc-grid b { overflow-wrap: anywhere; }
.fc-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
.fc-form { display: flex; gap: 8px; flex-wrap: wrap; }
.fc-form select, .fc-form input, .fc-grid2 input, .fc-grid2 select { height: 38px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--soft); color: var(--ink); font: inherit; font-size: 13.5px; }
.fc-form input { flex: 1 1 180px; }
.fc-log { display: flex; flex-direction: column; padding: 7px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
.fc-log small { color: var(--muted); font-size: 12px; }
.fc-grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 8px 0; }
.fc-grid2 label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; color: var(--muted); }
.fc-check { display: flex; gap: 8px; align-items: center; font-size: 13px; margin: 6px 0; }
.fc-file { display: block; padding: 14px; border: 1px dashed var(--line); border-radius: 10px; text-align: center; font-size: 13.5px; cursor: pointer; color: var(--muted); }
.fc-file input { display: block; margin: 0 auto 6px; }
.fc-result { margin-top: 12px; padding: 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--soft); font-size: 13.5px; }
.fc-result.complete { border-color: #9fd3b4; } .fc-result.partial, .fc-result.failed { border-color: #ebb1b1; }
.fc-result b { text-transform: capitalize; } .fc-result small { display: block; color: var(--muted); font-size: 12.5px; margin-top: 4px; }
@media (max-width: 1100px) { .fc-views { grid-template-columns: repeat(4, minmax(0, 1fr)); } .fc-tr { grid-template-columns: 1.5fr 1.6fr 1fr 1fr; } .fc-tr > :nth-child(n+5) { display: none; } }
@media (max-width: 640px) { .fc { padding: 16px 12px 32px; } .fc-views { grid-template-columns: repeat(2, minmax(0, 1fr)); } .fc-tr { grid-template-columns: 1fr 1fr; } .fc-tr > :nth-child(n+3) { display: none; } .fc-grid, .fc-grid2 { grid-template-columns: 1fr; } }
</style>
