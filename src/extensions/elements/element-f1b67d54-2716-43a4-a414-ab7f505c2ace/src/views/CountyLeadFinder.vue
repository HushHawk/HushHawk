<template>
  <div class="cx-panel lf">
    <div class="cx-head">
      <span class="cx-ico"><HhIcon name="search" /></span>
      <div><h3>County Lead Finder <small class="cx-muted">— every parcel on the county roll, scored</small></h3>
        <p>Ranks likely sellers from the property appraiser's roll: estate owners, out-of-state and absentee owners, older homes and vacant lots.</p></div>
      <div class="cx-head-right lf-county">
        <select v-model="county" class="cx-input" aria-label="County"><option v-for="c in counties" :key="c.code" :value="c.code">{{ c.name }} County</option></select>
        <button class="cx-btn sm" :disabled="uploading" title="Upload the tax collector's Delinquent Accounts report (CSV) to tag tax-delinquent parcels" @click="$refs.taxFile.click()"><HhIcon name="upload" /> {{ uploading ? 'Uploading…' : 'Upload Tax List' }}</button>
        <input ref="taxFile" type="file" accept=".csv,text/csv" hidden @change="uploadTax" />
        <button class="cx-btn sm" :disabled="!!(s && s.running) || starting" @click="pull"><HhIcon name="refresh" /> {{ s && s.parcels ? 'Refresh Parcels' : 'Pull ' + countyName + ' Parcels' }}</button>
      </div>
    </div>

    <div class="lf-status">
      <template v-if="s && s.running && s.pull">
        <span class="cx-chip blue">Pulling</span>
        {{ num(s.pull.rows_read) }} of {{ num(s.pull.expected) || '…' }} {{ countyName }} parcels read
        <span class="lf-bar"><i :style="{ width: pct + '%' }"></i></span>
      </template>
      <template v-else-if="s && s.parcels">
        <span class="cx-chip green">Ready</span>
        <b>{{ num(s.parcels) }}</b> parcels on the {{ s.roll_year }} roll · <b>{{ num(s.eligible) }}</b> private owners · <b>{{ num(s.hot) }}</b> score 40+ · {{ num(s.added) }} added to Properties
        <span class="cx-muted">· Updated {{ when(s.pull && s.pull.finished_at || s.updated) }} · refreshes weekly</span>
      </template>
      <template v-else-if="s">
        <span class="cx-chip gray">Not pulled</span> {{ countyName }} parcels have not been pulled yet. A full pull takes about 15 minutes.
      </template>
      <span v-if="s && s.pull && s.pull.status === 'FAILED' && !s.running" class="lf-err">Last pull failed: {{ s.pull.error }}</span>
      <span v-if="note" class="lf-note">{{ note }}</span>
    </div>
    <div class="lf-tax" role="status">
      <HhIcon name="coins" :size="14" />
      <template v-if="taxNote">{{ taxNote }}</template>
      <template v-else-if="tax && tax.last && tax.last.status === 'DONE'">Tax list: <b>{{ num(tax.openAccounts) }}</b> delinquent accounts ({{ tax.owedText }} owed), <b>{{ num(tax.last.matched) }}</b> matched to parcels · uploaded {{ when(tax.last.finishedAt) }}<span v-if="tax.last.by"> by {{ tax.last.by }}</span></template>
      <template v-else-if="tax && tax.last && tax.last.status === 'FAILED'"><span class="lf-err">Last tax list upload failed: {{ tax.last.error }}</span></template>
      <template v-else>No tax list uploaded yet. On county-taxes.net open Reports, Real Estate, PUBLIC-Delinquent Accounts, export it as CSV and click Upload Tax List.</template>
    </div>

    <template v-if="s && s.parcels">
      <div class="lf-signals" role="group" aria-label="Filter by signal">
        <button v-for="g in s.signals" :key="g.code" class="lf-sig" :class="{ on: picked.includes(g.code), neg: g.weight < 0 }" :title="g.hint + ' (' + (g.weight > 0 ? '+' : '') + g.weight + ' points)'" :aria-pressed="picked.includes(g.code)" @click="toggle(g.code)">
          {{ g.label }} <b>{{ num(g.count) }}</b>
        </button>
      </div>
      <div class="lf-filters">
        <input v-model.trim="q" class="cx-input" placeholder="Search address, owner or parcel…" aria-label="Search" />
        <select v-model="type" class="cx-input" aria-label="Property type"><option value="">All property types</option><option v-for="t in s.types.filter(x => x.type !== 'Other')" :key="t.type" :value="t.type">{{ t.type }} ({{ num(t.n) }})</option></select>
        <select v-model.number="min" class="cx-input" aria-label="Minimum score"><option :value="0">Any score</option><option :value="20">Score 20+</option><option :value="40">Score 40+ ({{ num(s.hot) }})</option><option :value="60">Score 60+</option></select>
        <input v-model.trim="zip" class="cx-input lf-zip" placeholder="ZIP" maxlength="5" inputmode="numeric" aria-label="ZIP code" />
        <label class="lf-check"><input v-model="hideAdded" type="checkbox" /> Hide added</label>
      </div>

      <div class="cx-table-wrap lf-scroll" tabindex="0" aria-label="Ranked parcels">
        <table class="cx-table lf-table">
          <thead><tr><th><input type="checkbox" :checked="allOnPage" aria-label="Select this page" @change="selectPage($event.target.checked)" /></th><th>Score</th><th>Property</th><th>Owner</th><th>Type</th><th>Value</th><th>Why it's on the list</th><th></th></tr></thead>
          <tbody>
            <tr v-for="r in rows" :key="r.parcel_id">
              <td><input v-if="!r.property_id" v-model="sel" type="checkbox" :value="r.parcel_id" :aria-label="'Select ' + (r.address_line1 || r.parcel_id)" /></td>
              <td><span class="lf-score" :class="band(r.score)">{{ r.score }}</span></td>
              <td><b>{{ r.address_line1 || 'No street address' }}</b><small>{{ [r.city, r.postal_code].filter(Boolean).join(' ') }} · {{ r.parcel_id }}</small></td>
              <td>{{ r.owner_name || '—' }}<small>{{ r.owner_mailing || '' }}</small></td>
              <td>{{ r.property_type || '—' }}<small>{{ r.property_subtype || '' }}{{ r.year_built ? (r.property_subtype ? ' · ' : '') + 'built ' + r.year_built : '' }}</small></td>
              <td>{{ money(r.just_value) }}<small>{{ r.homestead ? 'Homestead' : 'No homestead' }}</small></td>
              <td class="lf-why"><span v-for="c in r.signals" :key="c" class="lf-tag" :class="{ neg: weight(c) < 0 }">{{ label(c) }}</span><small>{{ r.reasons.join(' ') }}</small></td>
              <td><span v-if="r.property_id" class="cx-chip green">In Properties</span><button v-else class="cx-btn sm" :disabled="adding" @click="add([r.parcel_id])"><HhIcon name="plus" /> Add</button></td>
            </tr>
            <tr v-if="!rows.length"><td colspan="8" class="cx-muted">{{ loading ? 'Loading…' : 'No parcels match these filters.' }}</td></tr>
          </tbody>
        </table>
      </div>
      <div class="lf-foot">
        <span class="cx-muted">{{ total ? num(offset + 1) + '–' + num(Math.min(offset + rows.length, total)) + ' of ' + num(total) : '0' }} parcels</span>
        <button class="cx-btn sm" :disabled="!offset || loading" @click="page(-1)">Previous</button>
        <button class="cx-btn sm" :disabled="offset + rows.length >= total || loading" @click="page(1)">Next</button>
        <span class="lf-grow"></span>
        <button class="cx-btn sm" :disabled="!total || exporting" @click="exportCsv"><HhIcon name="download" /> {{ exporting ? 'Exporting…' : 'Export CSV (' + num(Math.min(total, 5000)) + ')' }}</button>
        <button class="cx-btn gold sm" :disabled="!sel.length || adding" @click="add(sel)"><HhIcon name="plus" /> {{ adding ? 'Adding…' : 'Add ' + sel.length + ' to Properties' }}</button>
      </div>
      <p class="cx-muted lf-fine">Scores use the county roll only: owner name, mailing address, homestead exemption, land use, year built and sales from the last two years. Foreclosure, tax, code and probate filings are not in the roll and are not counted yet.</p>
    </template>
  </div>
</template>

<script>
// Splits CSV text into lines, keeping line breaks inside quoted cells, so parts can be cut between rows.
function splitCsvLines(text) {
  const out = []; let cur = '', quoted = false;
  for (const ch of String(text).replace(/^\uFEFF/, '')) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && (ch === '\n' || ch === '\r')) { if (cur.trim()) out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}
const PER = 50;
export default {
  name: 'CountyLeadFinder',
  data: () => ({
    county: 'DUV', counties: [{ code: 'DUV', name: 'Duval' }, { code: 'CLY', name: 'Clay' }, { code: 'NAS', name: 'Nassau' }, { code: 'STJ', name: 'St. Johns' }, { code: 'FLAG', name: 'Flagler' }, { code: 'POL', name: 'Polk' }],
    s: null, rows: [], total: 0, offset: 0, picked: [], type: '', min: 0, zip: '', q: '', hideAdded: false, sel: [], loading: false, adding: false, exporting: false, starting: false, note: '', timer: null, debounce: null, tax: null, taxNote: '', uploading: false
  }),
  computed: {
    countyName() { return (this.counties.find(c => c.code === this.county) || {}).name || this.county; },
    pct() { const p = this.s && this.s.pull; return p && p.expected ? Math.min(100, Math.round(p.rows_read / p.expected * 100)) : 0; },
    allOnPage() { const open = this.rows.filter(r => !r.property_id); return open.length > 0 && open.every(r => this.sel.includes(r.parcel_id)); },
    query() {
      const p = new URLSearchParams({ county: this.county, limit: PER, offset: this.offset });
      if (this.picked.length) p.set('signals', this.picked.join(','));
      if (this.type) p.set('type', this.type);
      if (this.min) p.set('min', this.min);
      if (/^\d{5}$/.test(this.zip)) p.set('zip', this.zip);
      if (this.q) p.set('q', this.q);
      if (this.hideAdded) p.set('hideAdded', '1');
      return p;
    }
  },
  watch: {
    county() { this.loadTax(); this.picked = []; this.type = ''; this.offset = 0; this.sel = []; this.note = ''; this.loadSummary(); },
    picked() { this.refilter(); }, type() { this.refilter(); }, min() { this.refilter(); }, hideAdded() { this.refilter(); },
    zip(v) { if (!v || /^\d{5}$/.test(v)) this.refilter(); },
    q() { clearTimeout(this.debounce); this.debounce = setTimeout(() => this.refilter(), 350); }
  },
  mounted() { this.loadSummary(); this.loadTax(); },
  beforeUnmount() { clearTimeout(this.timer); clearTimeout(this.debounce); },
  methods: {
    async loadTax() {
      const code = this.county;
      try { const r = await fetch('/api/v1/county-parcels/tax-list?county=' + code), j = await r.json(); if (r.ok && code === this.county) this.tax = j; } catch (e) { /* the status line stays empty */ }
    },
    // The report is sent in parts of a few thousand rows, each with the header row, so a 25,000-row file stays under upload size limits.
    async uploadTax(ev) {
      const file = ev.target.files && ev.target.files[0]; ev.target.value = '';
      if (!file) return;
      if (!/\.csv$/i.test(file.name)) { this.taxNote = 'Pick the CSV export of the Delinquent Accounts report.'; return; }
      this.uploading = true; this.taxNote = 'Reading ' + file.name + '…';
      const post = async (url, body, type) => { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': type || 'application/json' }, body }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; };
      try {
        const lines = splitCsvLines(await file.text());
        if (lines.length < 2) throw new Error('The file is empty.');
        const head = lines[0], body = lines.slice(1), PART = 4000;
        const { importId } = await post('/api/v1/county-parcels/tax-list', JSON.stringify({ county: this.county, fileName: file.name }));
        for (let i = 0; i < body.length; i += PART) {
          this.taxNote = `Uploading rows ${(i + 1).toLocaleString()}–${Math.min(i + PART, body.length).toLocaleString()} of ${body.length.toLocaleString()}…`;
          await post(`/api/v1/county-parcels/tax-list/${importId}/part`, [head, ...body.slice(i, i + PART)].join('\n'), 'text/csv');
        }
        this.taxNote = 'Matching accounts to parcels…';
        const j = await post(`/api/v1/county-parcels/tax-list/${importId}/finish`, '{}');
        this.taxNote = `Done: ${j.rows.toLocaleString()} accounts owe taxes, ${(j.matched || 0).toLocaleString()} matched to ${this.countyName} parcels` + (j.cleared ? `, ${j.cleared.toLocaleString()} paid since the last list` : '') + (j.skipped ? `, ${j.skipped.toLocaleString()} rows skipped (nothing owed)` : '') + '.';
        if (!this.picked.includes('TAX')) this.picked = [...this.picked, 'TAX'];
        await Promise.all([this.loadSummary(), this.loadTax()]);
      } catch (e) { this.taxNote = 'Tax list upload failed: ' + e.message; this.loadTax(); }
      this.uploading = false;
    },
    async loadSummary() {
      clearTimeout(this.timer);
      const code = this.county;
      try {
        const r = await fetch('/api/v1/county-parcels/summary?county=' + code), j = await r.json();
        if (!r.ok) throw new Error(j.error);
        if (code !== this.county) return;
        const wasRunning = this.s && this.s.running;
        this.s = j;
        if (j.running) this.timer = setTimeout(() => this.loadSummary(), 10000);
        if (j.parcels && (!j.running || !this.rows.length || wasRunning)) this.loadRows();
      } catch (e) { this.note = 'The lead finder could not be loaded: ' + e.message; }
    },
    refilter() { this.offset = 0; this.loadRows(); },
    async loadRows() {
      this.loading = true;
      try {
        const r = await fetch('/api/v1/county-parcels?' + this.query), j = await r.json();
        if (!r.ok) throw new Error(j.error);
        this.rows = j.rows; this.total = j.total;
      } catch (e) { this.note = 'Parcels could not be loaded: ' + e.message; }
      this.loading = false;
      const el = this.$el && this.$el.querySelector && this.$el.querySelector('.lf-scroll'); if (el) el.scrollTop = 0;
    },
    page(dir) { this.offset = Math.max(0, this.offset + dir * PER); this.loadRows(); },
    toggle(code) { this.picked = this.picked.includes(code) ? this.picked.filter(c => c !== code) : [...this.picked, code]; },
    selectPage(on) { const ids = this.rows.filter(r => !r.property_id).map(r => r.parcel_id); this.sel = on ? [...new Set([...this.sel, ...ids])] : this.sel.filter(id => !ids.includes(id)); },
    async pull() {
      if (!window.confirm(`Pull every ${this.countyName} County parcel from the state roll now? It takes about 15 minutes and runs in the background.`)) return;
      this.starting = true; this.note = '';
      try {
        const r = await fetch('/api/v1/county-parcels/pull', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ county: this.county }) }), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        this.note = 'Pull started. This page updates as parcels come in.';
      } catch (e) { this.note = 'Not started: ' + e.message; }
      this.starting = false; this.loadSummary();
    },
    async add(ids) {
      if (!ids.length) return;
      this.adding = true; this.note = '';
      try {
        const r = await fetch('/api/v1/county-parcels/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ county: this.county, parcels: ids }) }), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        this.note = `${j.added} added to Properties` + (j.existing ? `, ${j.existing} were already there` : '') + (j.failed.length ? `, ${j.failed.length} failed (${j.failed[0].error})` : '') + '.';
        this.sel = this.sel.filter(id => !ids.includes(id));
        await this.loadRows(); this.loadSummary();
      } catch (e) { this.note = 'Not added: ' + e.message; }
      this.adding = false;
    },
    async exportCsv() {
      this.exporting = true;
      try {
        const p = new URLSearchParams(this.query); p.set('format', 'csv'); p.set('limit', '5000'); p.set('offset', '0');
        const r = await fetch('/api/v1/county-parcels?' + p);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const url = URL.createObjectURL(await r.blob()), a = document.createElement('a');
        a.href = url; a.download = `${this.countyName.toLowerCase().replace(/\W+/g, '_')}_lead_list_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      } catch (e) { this.note = 'Export failed: ' + e.message; }
      this.exporting = false;
    },
    sig(code) { return ((this.s && this.s.signals) || []).find(g => g.code === code) || {}; },
    label(code) { return this.sig(code).label || code; },
    weight(code) { return this.sig(code).weight || 0; },
    band(score) { return score >= 40 ? 'hot' : score >= 20 ? 'warm' : 'cool'; },
    num(n) { return n == null || n === '' ? '' : Number(n).toLocaleString('en-US'); },
    money(v) { return v ? '$' + Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 }) : '—'; },
    when(v) { try { return v ? new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'; } catch (e) { return '—'; } }
  }
};
</script>

<style scoped>
.lf { display: flex; flex-direction: column; gap: 10px; }
.lf-county { display: flex; gap: 8px; align-items: center; } .lf-county select { min-width: 150px; }
.lf-status { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; color: #dbe5f5; }
.lf-bar { flex: 0 0 180px; height: 7px; border-radius: 4px; background: rgba(255, 255, 255, .12); overflow: hidden; } .lf-bar i { display: block; height: 100%; background: linear-gradient(90deg, #f8d66c, #dfa835); }
.lf-tax { display: flex; gap: 6px; align-items: center; font-size: 12px; color: #cdd3dd; margin: -2px 0 6px; } .lf-tax b { color: #f1c75b; }
.lf-err { color: #ff8a80; } .lf-note { color: #f1c75b; font-weight: 600; }
.lf-signals { display: flex; flex-wrap: wrap; gap: 7px; }
.lf-sig { display: inline-flex; gap: 7px; align-items: center; padding: 6px 11px; border-radius: 9px; border: 1px solid rgba(120, 160, 220, .45); background: rgba(9, 24, 50, .9); color: #eef3fb; font: 600 12.5px/1.2 'Inter', Arial, sans-serif; cursor: pointer; }
.lf-sig b { color: #f1c75b; } .lf-sig.neg b { color: #9fb2cf; }
.lf-sig.on { background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; border-color: #f1c75b; } .lf-sig.on b { color: #18130a; }
.lf-filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; } .lf-filters .cx-input { width: auto; flex: 0 0 auto; min-width: 150px; }
.lf-filters input.cx-input:first-child { flex: 1 1 260px; } .lf-filters .lf-zip { min-width: 0; width: 80px; }
.lf-check { white-space: nowrap; display: inline-flex; gap: 6px; align-items: center; font-size: 13px; color: #dbe5f5; }
.lf-scroll { max-height: 520px; overflow: auto; border-radius: 10px; }
.lf-scroll thead th { position: sticky; top: 0; z-index: 1; }
.lf-scroll::-webkit-scrollbar { width: 10px; height: 10px; } .lf-scroll::-webkit-scrollbar-thumb { background: #c99a35; border-radius: 6px; } .lf-scroll::-webkit-scrollbar-track { background: rgba(255, 255, 255, .06); }
.lf-table td small { display: block; color: #9fb2cf; font-size: 11.5px; margin-top: 2px; }
.lf-table td { vertical-align: top; }
.lf-why { min-width: 260px; max-width: 420px; }
.lf-tag { display: inline-block; margin: 0 4px 3px 0; padding: 2px 7px; border-radius: 6px; font-size: 11px; font-weight: 700; background: rgba(241, 199, 91, .16); color: #f8d66c; }
.lf-tag.neg { background: rgba(255, 255, 255, .08); color: #9fb2cf; }
.lf-score { display: inline-block; min-width: 34px; padding: 4px 0; text-align: center; border-radius: 8px; font-weight: 800; }
.lf-score.hot { background: #c42e2a; color: #fff; } .lf-score.warm { background: #e7a434; color: #1a1407; } .lf-score.cool { background: rgba(255, 255, 255, .12); color: #dbe5f5; }
.lf-foot { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; } .lf-grow { flex: 1; }
.lf-fine { font-size: 12px; margin: 0; }
</style>
