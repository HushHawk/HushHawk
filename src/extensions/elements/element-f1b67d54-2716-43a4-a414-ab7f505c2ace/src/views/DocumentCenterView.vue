<template>
  <div class="cx-page doccenter">
    <div class="cx-panel dc-title">
      <span class="dc-folder"><HhIcon name="folder" /></span>
      <div class="dc-title-text"><h1>Document Center</h1><p>Create, manage, automate, and share all company documents, templates, and packages.</p></div>
      <div class="dc-title-actions">
        <button class="cx-btn gold" @click="go('/contracts')"><HhIcon name="plus" /> Create Document <HhIcon name="chevronDown" /></button>
        <button class="cx-btn" @click="go('/vault')"><HhIcon name="upload" /> Bulk Upload</button>
        <button class="cx-btn" :disabled="ocrBusy" :title="ocrReady ? 'Read the text in a scanned page (PNG, JPEG, TIFF or a one-page PDF) with AWS Textract' : 'Read the text in a photo or scan (JPG or PNG) on this computer. PDFs need AWS Textract to be turned on.'" @click="$refs.ocrPick.click()"><HhIcon name="scan" /> {{ ocrBusy ? 'Reading…' : 'Scan & OCR' }}</button>
        <input ref="ocrPick" type="file" accept="image/png,image/jpeg,image/tiff,application/pdf" hidden @change="scanOcr" />
        <button class="cx-btn blue" @click="go('/hawkai')"><HhIcon name="bot" /> HawkAI Review <HhIcon name="sparkles" /></button>
      </div>
    </div>

    <div class="cx-panel cx-kpis dc-kpis">
      <div class="cx-kpi" v-for="k in kpis" :key="k.label"><span class="cx-kpi-ico"><HhIcon :name="k.icon" /></span><div><strong>{{ k.value }}</strong><span>{{ k.label }}</span></div></div>
    </div>

    <div class="cx-row dc-main">
      <!-- library -->
      <div class="cx-panel dc-library">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="folderOpen" /></span><div><h3>Document Library</h3></div></div>
        <ul class="dc-folders">
          <li v-for="f in folders" :key="f.key" :class="{ on: folder === f.key }" @click="folder = f.key; if (f.key === 'contract') $el.querySelector?.('.dc-templates')?.scrollIntoView({ behavior: 'smooth', block: 'start' })">
            <span><HhIcon :name="f.icon" /></span><b>{{ f.name }}</b><em>{{ f.count }}</em>
          </li>
        </ul>
      </div>

      <!-- templates -->
      <div class="cx-panel dc-templates">
        <div class="cx-head">
          <span class="cx-ico"><HhIcon name="file" /></span><div><h3>Contract &amp; Form Templates</h3><p>Pre-built, editable templates with auto-fill (Property, Owner, LLC, Dates).</p></div>
          <div class="cx-head-right"><input v-model="tplQuery" class="cx-input dc-search" placeholder="Search templates..." /><button type="button" class="cx-tag" @click="tplCat = 'All Templates'; tplQuery = ''">View All ({{ templates.length }}) <HhIcon name="arrowRight" /></button></div>
        </div>
        <div class="cx-tabs">
          <button v-for="c in tplCats" :key="c" :class="{ on: tplCat === c }" @click="tplCat = c">{{ c }}</button>
        </div>
        <div class="dc-tpl-grid">
          <button v-for="t in shownTemplates" :key="t.name" class="dc-tpl" :title="t.contract ? 'Open in Contracts, filled with the deal' : 'Open this template, filled with the deal or property'" @click="openTemplate(t)">
            <span class="dc-tpl-ico"><HhIcon :name="t.icon" /></span><span>{{ t.name }}</span>
          </button>
        </div>
      </div>

      <!-- right -->
      <div class="dc-right">
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="bot" /></span><div><h3>HawkAI Document Intelligence</h3></div></div>
          <ul class="cx-list dc-checks">
            <li v-for="c in aiChecks" :key="c"><span class="cx-up"><HhIcon name="check" /></span>{{ c }}</li>
          </ul>
          <button class="cx-btn gold block" @click="analysisOpen = true">Analyze Documents Now <HhIcon name="arrowRight" /></button>
          <small v-if="loaded" class="dc-ai-sum">{{ checks.missing ? checks.missing + ' item(s) missing across ' + checks.deals.filter(d => d.missing.length).length + ' deal(s)' : 'Every open deal has its papers on file' }}</small>
        </div>
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="folder" /></span><div><h3>Quick Deal Packages</h3><p>Build and share complete packages in seconds.</p></div></div>
          <div class="dc-packages">
            <button v-for="(p, i) in packages" :key="p.name" class="cx-btn block" :class="i === 0 ? 'gold' : 'blue'" @click="go(p.path)"><HhIcon :name="p.icon" /> {{ p.name }}</button>
          </div>
        </div>
      </div>
    </div>

    <div class="cx-row dc-mid">
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="file" /></span><div><h3>{{ q || hasCtx || folder !== 'all' ? 'Documents Found' : 'Recent Documents' }} ({{ matched.length }})</h3></div><div class="cx-head-right"><input v-model="q" class="cx-input dc-search" placeholder="Search address, file, deal, parcel…" /><a class="cx-tag" href="/vault" @click="go('/vault', $event)">View All <HhIcon name="arrowRight" /></a></div></div>
        <div v-if="hasCtx" class="dc-ctx"><HhIcon name="mapPin" /> Showing documents for <b>{{ ctx.address || ctx.deal || 'this property' }}</b><button class="cx-btn sm" @click="ctx = { property: '', address: '', deal: '' }">Show all</button></div>
        <div v-if="matched.length" class="cx-table-wrap dc-doclist">
          <table class="cx-table light">
            <thead><tr><th>Document Name</th><th>Linked To</th><th>Type</th><th>Status</th><th>Updated</th><th></th></tr></thead>
            <tbody>
              <tr v-for="d in matched" :key="d.id"><td><span class="dc-pdf">{{ ext(d) }}</span> {{ d.original_filename || d.filename }}</td><td>{{ d.property_address || '—' }}</td><td>{{ d.category || 'File' }}</td><td><span class="cx-chip" :class="/signed/i.test(d.tag || '') ? 'blue' : 'green'">{{ /signed/i.test(d.tag || '') ? 'Signed' : 'Stored' }}</span></td><td>{{ date(d.updated_at || d.created_at) }}</td><td><button class="cx-btn sm" @click="openFile(d.id)"><HhIcon name="eye" /> Open</button></td></tr>
            </tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ !loaded ? 'Loading…' : q || hasCtx ? 'No documents match. Try part of the street name, or Show all.' : 'No documents yet. Use Bulk Upload to add files.' }}</div>
      </div>
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="pen" /></span><div><h3>Pending Signatures ({{ awaiting.length }})</h3></div></div>
        <ul v-if="awaiting.length || signedRecent.length" class="cx-list dc-sigs">
          <li v-for="c in awaiting" :key="'w' + c.id"><span class="cx-chip yellow">Sent</span><span>{{ c.address }} <small class="cx-muted">{{ c.code }}{{ c.signature.sentAt ? ' · sent ' + date(c.signature.sentAt) : '' }}</small></span><button class="cx-btn sm" @click="go('/contracts?id=' + encodeURIComponent(c.id))">Open</button></li>
          <li v-for="c in signedRecent" :key="'s' + c.id"><span class="cx-chip blue">Signed</span><span>{{ c.address }} <small class="cx-muted">{{ c.code }}</small></span><button class="cx-btn sm" @click="openFile(c.signature.signedFileId)">Open copy</button></li>
        </ul>
        <div v-else class="cx-empty">No documents are out for signature.<br>E-signature needs a signing service (for example DocuSign or Dropbox Sign) to be connected.</div>
      </div>
    </div>

    <div class="cx-row dc-bottom">
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="clock" /></span><div><h3>Document Activity <small class="cx-muted">(Recent)</small></h3></div></div>
        <ul v-if="recent.length" class="cx-list dc-activity">
          <li v-for="d in recent.slice(0, 5)" :key="'a' + d.id"><span class="cx-dot green"></span><span class="dc-act">Document uploaded – {{ d.original_filename || d.filename }}</span><span class="cx-muted">{{ date(d.created_at) }}</span></li>
        </ul>
        <div v-else class="cx-empty">No activity yet.</div>
      </div>
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="shield" /></span><div><h3>Compliance &amp; Expirations</h3></div></div>
        <div class="cx-empty">No expiring documents are tracked yet.<br>Add an expiry date to insurance, permits, LLC filings or contracts to see reminders here.</div>
      </div>
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="zap" /></span><div><h3>Quick Actions</h3></div></div>
        <div class="dc-quick">
          <button v-for="q in quick" :key="q.name" class="dc-q" :disabled="pdfBusy && !q.path" :title="q.tip || ''" @click="q.path ? go(q.path) : $refs[q.pick].click()"><span><HhIcon :name="q.icon" /></span>{{ q.name }}</button>
        </div>
        <input ref="mergePick" type="file" accept="application/pdf" multiple hidden @change="mergePdfs" />
        <input ref="convertPick" type="file" accept="image/png,image/jpeg" multiple hidden @change="imagesToPdf" />
        <p v-if="pdfNote" class="dc-pdfnote">{{ pdfNote }}</p>
      </div>
    </div>
    <div v-if="doc" class="dc-modal" @click.self="doc = null">
      <div class="cx-panel dc-ocr">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="file" /></span><div><h3>{{ doc.name }}</h3><p>{{ doc.ctx.address ? 'Filled for ' + doc.ctx.address : 'Not linked to a deal. Open it from a deal to fill in the details.' }} The text stays editable.</p></div><div class="cx-head-right"><button class="cx-btn sm" @click="doc = null"><HhIcon name="x" /></button></div></div>
        <textarea v-model="doc.text" class="dc-ocrtext" spellcheck="true" />
        <div class="dc-ocrbtns"><button class="cx-btn gold" :disabled="doc.busy" @click="docPdf"><HhIcon name="download" /> Download PDF</button><button class="cx-btn" :disabled="doc.busy" @click="docSave"><HhIcon name="upload" /> Save to Document Center</button><button class="cx-btn" @click="copyText(doc.text)"><HhIcon name="copy" /> Copy</button><span class="cx-muted">{{ doc.note }}</span></div>
      </div>
    </div>

    <div v-if="preview" class="dc-modal" @click.self="preview = null">
      <div class="cx-panel dc-ocr dc-preview">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="file" /></span><div><h3>{{ preview.name }}</h3><p>{{ preview.note }}</p></div><div class="cx-head-right"><a v-if="preview.url" class="cx-btn sm" :href="preview.url" target="_blank" rel="noopener"><HhIcon name="arrowUpRight" /> New tab</a><button class="cx-btn sm" @click="preview = null"><HhIcon name="x" /></button></div></div>
        <img v-if="preview.url && /^image\//.test(preview.type || '')" :src="preview.url" alt="" class="dc-prev-img" />
        <iframe v-else-if="preview.url" :src="preview.url" class="dc-prev-frame" title="Document"></iframe>
      </div>
    </div>

    <div v-if="analysisOpen" class="dc-modal" @click.self="analysisOpen = false">
      <div class="cx-panel dc-ocr">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="bot" /></span><div><h3>Document Check</h3><p>Each open deal, the papers its stage needs, and which are on file here.</p></div><div class="cx-head-right"><button class="cx-btn sm" @click="analysisOpen = false"><HhIcon name="x" /></button></div></div>
        <div class="dc-an">
          <div v-if="!checks.deals.length" class="cx-empty">No open deals under contract yet.</div>
          <div v-for="d in checks.deals" :key="d.id" class="dc-an-deal">
            <header><b>{{ d.address }}</b><small>{{ d.code }} · {{ d.stage }}</small><button class="cx-btn sm" @click="analysisOpen = false; ctx = { property: d.propertyId || '', address: d.address, deal: d.code }">Show files ({{ d.files }})</button></header>
            <span v-for="h in d.have" :key="'h' + h" class="cx-chip green"><HhIcon name="check" /> {{ h }}</span>
            <span v-for="m in d.missing" :key="'m' + m" class="cx-chip red"><HhIcon name="alert" /> Missing: {{ m }}</span>
          </div>
          <p v-if="checks.unlinked" class="dc-an-note"><HhIcon name="link" /> {{ checks.unlinked }} file(s) are not linked to any property, so they can't be found by address. Open them in the Vault to link them.</p>
          <p class="cx-muted">Papers are matched by the property they are linked to, the deal number, and words in the file name (for example "title", "inspection", "assignment").</p>
          <button class="cx-btn blue" @click="go('/hawkai')"><HhIcon name="sparkles" /> Ask HawkAI about these documents</button>
        </div>
      </div>
    </div>

    <div v-if="ocr" class="dc-modal" @click.self="ocr = null">
      <div class="cx-panel dc-ocr">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="scan" /></span><div><h3>Scanned Text</h3><p>{{ ocr.name }} · {{ ocr.lineCount }} lines · {{ ocr.confidence }}% confidence{{ ocr.via ? ' · read ' + ocr.via : '' }}</p></div><div class="cx-head-right"><button class="cx-btn sm" @click="ocr = null"><HhIcon name="x" /></button></div></div>
        <textarea v-model="ocr.text" class="dc-ocrtext" spellcheck="false" />
        <div class="dc-ocrbtns"><button class="cx-btn gold" @click="copyOcr"><HhIcon name="copy" /> Copy Text</button><button class="cx-btn" @click="downloadOcr"><HhIcon name="download" /> Download .txt</button><span class="cx-muted">{{ ocrNote }}</span></div>
      </div>
    </div>
  </div>
</template>

<script>
import { loadCaps, capTitle } from './integrationCaps.js';
import { textToPdf } from './contractTemplates.js';
import { fillDocTemplate } from './docTemplates.js';
// Templates that are contracts open in Contracts with the deal filled in; the rest open here.
const CONTRACT_OF = { 'Purchase Agreement': 'PSA', 'Assignment Agreement': 'Assignment', 'Wholesale Contract': 'Wholesale', 'Option Agreement': 'Option', 'Owner Finance Agreement': 'Owner Finance' };
const TEMPLATES = [
  ['Purchase Agreement', 'file', 'Acquisitions'], ['Assignment Agreement', 'refresh', 'Acquisitions'], ['Wholesale Contract', 'handshake', 'Acquisitions'], ['Option Agreement', 'file', 'Acquisitions'],
  ['Owner Finance Agreement', 'bank', 'Acquisitions'], ['Promissory Note', 'pen', 'Legal'], ['Mortgage / Deed of Trust', 'landmark', 'Legal'], ['Lease Agreement', 'home', 'Tenant / Lease'],
  ['Lease Addendum', 'edit', 'Tenant / Lease'], ['Property Management Agreement', 'users', 'Management'], ['Notice to Vacate (3-Day)', 'alert', 'Notice Letters'], ['Notice to Cure / Final', 'mail', 'Notice Letters'],
  ['Inspection Addendum', 'search', 'Acquisitions'], ['Rehab Scope of Work', 'gavel', 'Management'], ['Contractor Agreement', 'hardHat', 'Management'], ['LLC Resolution', 'folder', 'Legal'],
  ['Authorization Form (ACH)', 'card', 'Other'], ['Custom Template', 'plus', 'Other']
].map(([name, icon, cat]) => ({ name, icon, cat, ready: true, contract: CONTRACT_OF[name] || '' }));

export default {
  name: 'DocumentCenterView',
  data() {
    return {
      contracts: [], q: '', ctx: { property: '', address: '', deal: '' }, doc: null, preview: null, analysisOpen: false,
      files: [], loaded: false, folder: 'all', tplQuery: '', tplCat: 'All Templates',
      tplCats: ['All Templates', 'Acquisitions', 'Dispositions', 'Management', 'Tenant / Lease', 'Legal', 'Notice Letters', 'Other'],
      templates: TEMPLATES,
      aiChecks: ['Extract key details (names, dates, amounts)', 'Find missing or incomplete documents', 'Auto-categorize and file to the right property', 'Summarize contracts and flag risks', 'Generate a closing / due diligence checklist'],
      packages: [{ name: 'Buyer Package', icon: 'users', path: '/dispositions' }, { name: 'Lender Package', icon: 'landmark', path: '/deal-analyzer' }, { name: 'Contractor Package', icon: 'hardHat', path: '/properties' }, { name: 'Closing Package', icon: 'flag', path: '/contracts' }],
      pdfBusy: false, pdfNote: '', caps: {}, ocr: null, ocrBusy: false, ocrNote: '',
      quick: [{ name: 'New Template', icon: 'edit', path: '/contracts' }, { name: 'Merge PDFs', icon: 'library', path: null, pick: 'mergePick', tip: 'Pick two or more PDFs — they are joined on this computer and downloaded' }, { name: 'Convert to PDF', icon: 'file', path: null, pick: 'convertPick', tip: 'Pick JPG or PNG images — each becomes a page of one PDF' }, { name: 'Share Securely', icon: 'link', path: '/vault' }, { name: 'Download', icon: 'download', path: '/vault' }, { name: 'Organize', icon: 'folder', path: '/vault' }]
    };
  },
  computed: {
    byCat() { const m = {}; for (const f of this.files) { const c = (f.category || 'Other').toLowerCase(); m[c] = (m[c] || 0) + 1; } return m; },
    folders() {
      const c = k => Object.entries(this.byCat).filter(([n]) => k.some(x => n.includes(x))).reduce((s, [, v]) => s + v, 0);
      return [
        { key: 'all', name: 'All Documents', icon: 'folderOpen', count: this.files.length },
        { key: 'property', name: 'Property Files', icon: 'folder', count: this.files.filter(f => f.linked_property_id).length },
        { key: 'company', name: 'Company Files (LLC)', icon: 'folder', count: c(['company', 'llc']) },
        { key: 'signed', name: 'Signed Contracts', icon: 'pen', count: this.files.filter(f => /signed/i.test(f.tag || '')).length },
        // The built-in templates count too, so this matches the Templates number at the top.
        { key: 'contract', name: 'Contract Templates', icon: 'file', count: this.templates.filter(t => t.ready).length + c(['contract']) },
        { key: 'disclosure', name: 'Disclosure Forms', icon: 'receipt', count: c(['disclosure']) },
        { key: 'lender', name: 'Lender Packages', icon: 'folder', count: c(['lender']) },
        { key: 'buyer', name: 'Buyer Packages', icon: 'folder', count: c(['buyer']) },
        { key: 'rehab', name: 'Contractor / Rehab', icon: 'gavel', count: c(['rehab', 'contractor']) },
        { key: 'insurance', name: 'Insurance / Legal', icon: 'file', count: c(['insurance', 'legal']) },
        { key: 'tax', name: 'Tax & County Records', icon: 'folder', count: c(['tax', 'county']) },
        { key: 'custom', name: 'Custom Folders', icon: 'folderOpen', count: c(['custom']) }
      ];
    },
    kpis() {
      return [
        { label: 'Total Documents', value: this.loaded ? this.files.length.toLocaleString() : '—', icon: 'file' },
        { label: 'Awaiting Signature', value: this.awaiting.length, icon: 'pen' },
        { label: 'Missing Items', value: this.loaded ? this.checks.missing : '—', icon: 'alert' },
        { label: 'Expiring (30 Days)', value: '—', icon: 'calendar' },
        { label: 'Templates', value: this.templates.filter(t => t.ready).length, icon: 'folder' },
        { label: 'Deal Packages', value: 0, icon: 'folder' }
      ];
    },
    shownTemplates() {
      const q = this.tplQuery.trim().toLowerCase();
      return this.templates.filter(t => (this.tplCat === 'All Templates' || t.cat === this.tplCat) && (!q || t.name.toLowerCase().includes(q)));
    },
    ocrReady() { return Boolean(this.caps.ocr && this.caps.ocr.configured); },
    hasCtx() { const c = this.ctx; return Boolean(c.property || c.address || c.deal); },
    awaiting() { return this.contracts.filter(c => c.signature && c.signature.requestId && !c.signature.complete); },
    signedRecent() { return this.contracts.filter(c => c.signature && c.signature.signedFileId).slice(0, 5); },
    // Files for one deal or property: linked to it, or naming its address or deal number.
    matched() {
      const norm = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const q = norm(this.q), c = this.ctx, addr = norm(c.address), deal = String(c.deal || '').toLowerCase();
      let list = this.folder === 'all' ? this.files : this.files.filter(f => this.folder === 'property' ? f.linked_property_id : this.folder === 'signed' ? /signed/i.test(f.tag || '') : String(f.category || '').toLowerCase().includes(this.folder));
      if (this.hasCtx) list = list.filter(f => this.fileForDeal(f, { propertyId: c.property, address: c.address, code: deal }));
      if (q) list = list.filter(f => norm([f.original_filename, f.filename, f.description, f.tag, f.category, f.property_address, f.property_city, f.property_zip, f.property_parcel].join(' ')).includes(q));
      list = [...list].sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
      return addr || q ? list.slice(0, 100) : list;
    },
    checks() {
      const now = Date.now(), open = this.contracts.filter(d => Number(d.milestoneIndex) < 11);
      const has = (docs, re) => docs.some(f => re.test([f.original_filename, f.filename, f.category, f.tag, f.description].join(' ')));
      const deals = open.map(d => {
        const docs = this.files.filter(f => this.fileForDeal(f, d)), m = Number(d.milestoneIndex) || 0, need = [];
        need.push(['Signed purchase contract', Boolean(d.signature && d.signature.signedFileId) || has(docs, /signed|executed|purchase|psa|contract/i)]);
        if (m >= 5) need.push(['Earnest money receipt', has(docs, /earnest|emd|deposit|escrow receipt/i)]);
        if (d.inspectionDate && new Date(d.inspectionDate).getTime() < now) need.push(['Inspection report', has(docs, /inspect/i)]);
        if (m >= 6) need.push(['Title / escrow papers', has(docs, /title|escrow|commitment/i)]);
        if (m >= 10) need.push(['Assignment agreement', has(docs, /assign/i)]);
        return { id: d.id, code: d.code, address: d.address, propertyId: d.propertyId, stage: d.stage || d.status || '', files: docs.length, have: need.filter(n => n[1]).map(n => n[0]), missing: need.filter(n => !n[1]).map(n => n[0]) };
      }).sort((a, b) => b.missing.length - a.missing.length);
      return { deals, missing: deals.reduce((n, d) => n + d.missing.length, 0), unlinked: this.files.filter(f => !f.linked_property_id).length };
    },
    recent() {
      const list = this.folder === 'all' ? this.files : this.files.filter(f => this.folder === 'property' ? f.linked_property_id : String(f.category || '').toLowerCase().includes(this.folder));
      return [...list].sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at)).slice(0, 10);
    }
  },
  async mounted() {
    loadCaps().then(c => { this.caps = c; });
    // Links from Contracts, Properties, Dispositions and Cash Buyers: ?file= opens one file, ?property= / ?address= / ?deal= show that property's files.
    try { const qs = new URLSearchParams(window.location.search); this.ctx = { property: qs.get('property') || '', address: qs.get('address') || '', deal: qs.get('deal') || '' }; this.linkFile = qs.get('file') || ''; } catch (e) { /* no link */ }
    const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [v, c] = await Promise.all([J('/api/v1/vault/files'), J('/api/v1/contracts')]);
    this.files = (v && v.files) || []; this.contracts = (c && c.contracts) || [];
    this.loaded = true;
    if (this.linkFile) this.openFile(this.linkFile);
  },
  methods: {
    capTitle,
    async scanOcr(e) {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      if (f.size > 7 * 1024 * 1024) { this.pdfNote = 'That file is larger than 7 MB. Scan one page at a time.'; return; }
      if (!this.ocrReady) { await this.ocrHere(f); return; }
      this.ocrBusy = true; this.pdfNote = 'Reading ' + f.name + '…';
      try {
        const base64 = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => bad(new Error('Could not read the file.')); r.readAsDataURL(f); });
        const r = await fetch('/api/v1/ocr/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base64, contentType: f.type, name: f.name }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        if (!j.lineCount) { this.pdfNote = 'No text was found in ' + f.name + '.'; return; }
        this.ocr = { ...j, name: f.name }; this.ocrNote = ''; this.pdfNote = '';
      } catch (err) { this.pdfNote = 'Could not scan: ' + err.message; } finally { this.ocrBusy = false; }
    },
    async ocrHere(f) {
      if (!/^image\/(png|jpe?g)$/i.test(f.type)) { this.pdfNote = 'On this computer HushHawk can read JPG and PNG scans. For PDFs and TIFFs, AWS Textract must be turned on: TEXTRACT_ENABLED=true on the server, and the AWS user needs the textract:DetectDocumentText permission.'; return; }
      this.ocrBusy = true; this.pdfNote = 'Reading ' + f.name + ' on this computer. The first scan takes a little longer…';
      let worker = null;
      try {
        const { createWorker } = await import('tesseract.js');
        worker = await createWorker('eng');
        const { data } = await worker.recognize(f);
        const text = String(data.text || '').trim(), lines = text.split('\n').filter(l => l.trim());
        if (!lines.length) { this.pdfNote = 'No text was found in ' + f.name + '.'; return; }
        this.ocr = { text, lineCount: lines.length, confidence: Math.round(Number(data.confidence) || 0), name: f.name, via: 'on this computer' }; this.ocrNote = ''; this.pdfNote = '';
      } catch (err) { this.pdfNote = 'Could not scan: ' + (err && err.message ? err.message : err); } finally { if (worker) worker.terminate().catch(() => {}); this.ocrBusy = false; }
    },
    fileForDeal(f, d) {
      const norm = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (d.propertyId && f.linked_property_id === d.propertyId) return true;
      const text = norm([f.original_filename, f.filename, f.description].join(' ')), addr = norm(d.address), street = addr.split(' ').slice(0, 3).join(' ');
      if (d.code && text.includes(norm(d.code))) return true;
      if (addr && (norm(f.property_address) === addr || norm(f.property_address).startsWith(street) && street.length > 4)) return true;
      return Boolean(street.length > 4 && text.includes(street));
    },
    ctxDeal() {
      const c = this.ctx, deal = String(c.deal || '').toLowerCase();
      const d = this.contracts.find(x => (deal && (String(x.code).toLowerCase() === deal || String(x.id).toLowerCase() === deal)) || (c.property && x.propertyId === c.property) || (c.address && String(x.address || '').toLowerCase() === c.address.toLowerCase()));
      return d || { address: c.address, propertyId: c.property };
    },
    async openFile(id) {
      if (!id) return;
      const f = this.files.find(x => String(x.id) === String(id));
      this.preview = { name: f ? f.original_filename || f.filename : 'Document', url: '', type: f ? f.mime_type : '', note: 'Opening…' };
      try {
        const r = await fetch('/api/v1/vault/files/' + encodeURIComponent(id) + '/download-url'); const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        this.preview = { name: j.filename || this.preview.name, url: j.data_url || j.preview_url || j.download_url || j.url || '', type: j.mime_type || this.preview.type, note: (f && f.property_address ? 'Linked to ' + f.property_address : 'Not linked to a property') + (f && /signed/i.test(f.tag || '') ? ' · Signed copy' : '') };
        if (!this.preview.url) this.preview.note = 'This file has no stored copy to show.';
      } catch (e) { this.preview = { ...this.preview, note: 'Could not open this file: ' + e.message }; }
    },
    copyText(t) { navigator.clipboard.writeText(t).then(() => { if (this.doc) this.doc.note = 'Copied.'; }, () => { if (this.doc) this.doc.note = 'Copy was blocked by the browser. Select the text and copy it.'; }); },
    async docPdf() { const d = this.doc; d.busy = true; try { this.saveBlob(await textToPdf(d.text, d.name), this.docFileName()); d.note = 'Downloaded.'; } catch (e) { d.note = 'Could not make the PDF: ' + e.message; } d.busy = false; },
    docFileName() { const d = this.doc, a = String(d.ctx.address || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50); return d.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') + (a ? '-' + a : '') + '.pdf'; },
    async docSave() {
      const d = this.doc; d.busy = true; d.note = 'Saving…';
      try {
        const bytes = await textToPdf(d.text, d.name); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        const name = this.docFileName(), body = { filename: name, original_filename: name, file_size_bytes: bytes.length, mime_type: 'application/pdf', category: /lease|notice/i.test(d.name) ? 'Legal' : 'Contracts', tag: 'Draft', description: d.name + (d.ctx.address ? ' for ' + d.ctx.address : '') + (d.ctx.code ? ' (deal ' + d.ctx.code + ')' : ''), storage_provider: 'DATABASE', data_url: 'data:application/pdf;base64,' + btoa(bin), linked_property_id: d.ctx.propertyId || null };
        const r = await fetch('/api/v1/vault/files', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        d.note = 'Saved as ' + name + '.';
        const v = await fetch('/api/v1/vault/files').then(x => (x.ok ? x.json() : null)).catch(() => null); if (v && v.files) this.files = v.files;
      } catch (e) { d.note = 'Not saved: ' + e.message; }
      d.busy = false;
    },
    copyOcr() { navigator.clipboard.writeText(this.ocr.text).then(() => { this.ocrNote = 'Copied.'; }, () => { this.ocrNote = 'Copy was blocked by the browser. Select the text and copy it.'; }); },
    downloadOcr() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([this.ocr.text], { type: 'text/plain' })); a.download = this.ocr.name.replace(/\.[^.]+$/, '') + '.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); },
    saveBlob(bytes, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); },
    async mergePdfs(e) {
      const files = [...e.target.files]; e.target.value = '';
      if (files.length < 2) { this.pdfNote = 'Pick at least two PDF files to merge.'; return; }
      this.pdfBusy = true; this.pdfNote = 'Merging ' + files.length + ' PDFs…';
      try {
        const { PDFDocument } = await import('pdf-lib'), out = await PDFDocument.create();
        for (const f of files) { const src = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true }); (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p)); }
        this.saveBlob(await out.save(), 'merged.pdf'); this.pdfNote = 'Merged ' + files.length + ' files (' + out.getPageCount() + ' pages) into merged.pdf.';
      } catch (err) { this.pdfNote = 'Could not merge: ' + err.message; }
      this.pdfBusy = false;
    },
    async imagesToPdf(e) {
      const files = [...e.target.files]; e.target.value = '';
      if (!files.length) return;
      this.pdfBusy = true; this.pdfNote = 'Converting ' + files.length + ' image(s)…';
      try {
        const { PDFDocument } = await import('pdf-lib'), out = await PDFDocument.create();
        for (const f of files) {
          const bytes = await f.arrayBuffer(), img = /png$/i.test(f.type) ? await out.embedPng(bytes) : await out.embedJpg(bytes);
          const scale = Math.min(1, 612 / img.width, 792 / img.height), w = img.width * scale, h = img.height * scale, page = out.addPage([612, 792]);
          page.drawImage(img, { x: (612 - w) / 2, y: (792 - h) / 2, width: w, height: h });
        }
        this.saveBlob(await out.save(), files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') + '.pdf' : 'images.pdf'); this.pdfNote = 'Created a ' + files.length + '-page PDF.';
      } catch (err) { this.pdfNote = 'Could not convert: ' + err.message; }
      this.pdfBusy = false;
    },
    go(path, e) { if (e) e.preventDefault(); if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path; },
    openTemplate(t) {
      const deal = this.ctxDeal();
      if (t.contract) { const qs = new URLSearchParams({ template: t.contract }); if (deal && deal.id) qs.set('id', deal.id); this.go('/contracts?' + qs.toString()); return; }
      const ctx = { ...deal, propertyId: deal.propertyId || this.ctx.property };
      this.doc = { name: t.name, ctx, text: fillDocTemplate(t.name, ctx), note: '', busy: false };
    },
    ext(d) { const n = String(d.original_filename || d.filename || ''); return (n.split('.').pop() || 'FILE').slice(0, 4).toUpperCase(); },
    date(v) { try { return new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); } catch (e) { return ''; } }
  }
};
</script>

<style scoped>
.dc-title { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 18px; }
.dc-folder { font-size: 46px; line-height: 1; }
.dc-title-text h1 { margin: 0; font-size: 32px; font-weight: 800; color: #fff; }
.dc-title-text p { margin: 2px 0 0; color: #dbe5f5; font-size: 14px; font-weight: 600; }
.dc-title-actions { margin-left: auto; display: flex; gap: 10px; flex-wrap: wrap; }
.dc-kpis .cx-kpi-ico { font-size: 30px; }
.dc-main { grid-template-columns: minmax(250px, 1fr) minmax(0, 3fr) minmax(260px, 1.1fr); }
.dc-library { background: #f4f6fb; border-color: #c9d5e8; }
.dc-library .cx-head h3 { color: #0c1a33; }
.dc-folders { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.dc-folders li { display: grid; grid-template-columns: 22px 1fr auto; align-items: center; gap: 8px; padding: 7px 10px; border-radius: 8px; cursor: pointer; color: #13213a; font-size: 14px; }
.dc-folders li b { font-weight: 600; } .dc-folders li em { font-style: normal; font-size: 12px; font-weight: 700; background: #e3e9f3; border-radius: 999px; padding: 2px 9px; }
.dc-folders li.on { background: linear-gradient(180deg, #f8d66c, #e4b043); } .dc-folders li.on em { background: #fff4cf; }
.dc-search { width: 220px; background: #fff; color: #13213a; }
.dc-tpl-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 9px; }
.dc-tpl { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 74px; padding: 8px; border-radius: 10px; border: 1px solid #c9d5e8; background: #f7f9fd; color: #0c1a33; font: 700 12.5px/1.2 'Inter', Arial, sans-serif; cursor: pointer; text-align: center; }
.dc-tpl:hover { border-color: #f1c75b; box-shadow: 0 0 0 2px rgba(241, 199, 91, .35); }
.dc-tpl-ico { font-size: 22px; }
.dc-right { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.dc-checks li { font-size: 13px; }
.dc-checks { margin-bottom: 12px; }
.dc-packages { display: flex; flex-direction: column; gap: 8px; }
.dc-mid { grid-template-columns: 1.15fr 1fr; }
.dc-bottom { grid-template-columns: 1fr 1fr 1fr; }
.cx-panel.light { background: #f7f9fd; border-color: #c9d5e8; color: #13213a; }
.cx-panel.light .cx-head h3 { color: #0c1a33; } .cx-panel.light .cx-empty { color: #4a5a75; border-color: #b9c7dd; } .cx-panel.light .cx-list li { color: #13213a; }
.dc-pdf { display: inline-block; padding: 1px 5px; border-radius: 4px; background: #d0342c; color: #fff; font-size: 10px; font-weight: 800; margin-right: 4px; }
.dc-act { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dc-quick { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; }
.dc-q { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px 6px; border-radius: 10px; border: 1px solid rgba(64, 140, 230, .55); background: linear-gradient(180deg, #123a73, #0b2550); color: #fff; font: 700 13px/1.2 'Inter', Arial, sans-serif; cursor: pointer; }
.dc-q span { font-size: 24px; } .dc-q:disabled { opacity: .55; cursor: not-allowed; }
@media (max-width: 1300px) { .dc-tpl-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.dc-ctx { display: flex; align-items: center; gap: 8px; margin: -4px 0 8px; padding: 6px 10px; border-radius: 8px; background: #eef4ff; color: #13213a; font-size: 13px; } .dc-ctx .cx-btn { margin-left: auto; }
.dc-ai-sum { display: block; margin-top: 6px; color: var(--cx-sub); font-size: 12px; text-align: center; }
.dc-sigs li { display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; font-size: 13px; color: #13213a; }
.dc-preview { width: min(980px, 94vw); } .dc-prev-frame { width: 100%; height: 72vh; border: 0; border-radius: 8px; background: #fff; } .dc-prev-img { max-width: 100%; max-height: 72vh; object-fit: contain; align-self: center; }
.dc-an { display: flex; flex-direction: column; gap: 10px; max-height: 70vh; overflow: auto; }
.dc-an-deal { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px; border-radius: 10px; border: 1px solid var(--cx-line); } .dc-an-deal header { width: 100%; display: flex; align-items: center; gap: 8px; } .dc-an-deal header b { color: #fff; } .dc-an-deal header small { color: var(--cx-sub); } .dc-an-deal header .cx-btn { margin-left: auto; }
.dc-an-note { margin: 0; color: #ffd38a; font-size: 13px; display: flex; gap: 6px; align-items: center; }
button.cx-tag { border: 0; cursor: pointer; font: inherit; }
.dc-doclist { max-height: 420px; overflow: auto; }
.dc-modal { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; background: rgba(3, 10, 24, .65); backdrop-filter: blur(3px); }
.dc-ocr { width: min(760px, 92vw); display: flex; flex-direction: column; gap: 10px; } .dc-ocr .cx-head p { margin: 2px 0 0; color: var(--cx-sub); font-size: 12.5px; }
.dc-ocrtext { width: 100%; min-height: 380px; resize: vertical; padding: 12px; border-radius: 10px; border: 1px solid var(--cx-line); background: #fff; color: #13213a; font: 13px/1.5 ui-monospace, Menlo, monospace; box-sizing: border-box; }
.dc-ocrbtns { display: flex; gap: 10px; align-items: center; }
.dc-pdfnote { margin: 8px 0 0; font-size: 12.5px; color: #f6dc95; }
</style>
