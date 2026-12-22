<template>
  <div class="cx-page cn">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="fileSign" /></span>
      <div><h1>Contracts</h1><p>Agreement management &amp; execution center</p></div>
      <div class="cn-motto">Track <i></i> Execute <i></i> Close</div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="toggleNew"><HhIcon name="plus" /> New Contract</button>
        <button class="cx-btn gold" @click="go('/document-center')"><HhIcon name="upload" /> Import</button>
        <button class="cx-btn gold" @click="openTemplate(sel ? sel.type : nf.type, sel)"><HhIcon name="list" /> Templates</button>
      </div>
    </div>

    <form v-if="showNew" class="cx-panel cn-new" @submit.prevent="create">
      <label class="cx-field">Property address<input v-model="nf.address" required placeholder="1234 Oakridge Ave" /></label>
      <label class="cx-field">City<input v-model="nf.city" placeholder="Jacksonville" /></label>
      <label class="cx-field">Contract type<select v-model="nf.type" @change="openTemplate(nf.type, formDeal)"><option v-for="t in contractTypes" :key="t.key" :value="t.key">{{ t.name }}</option></select></label>
      <label class="cx-field">Seller<input v-model="nf.seller" required /></label>
      <label class="cx-field">Purchase price ($)<input v-model.number="nf.buyPrice" type="number" min="0" /></label>
      <label class="cx-field">Closing date<input v-model="nf.closingDate" type="date" /></label>
      <label class="cx-field">Signed yet?<select v-model="nf.draft"><option :value="true">Draft – not signed</option><option :value="false">Signed by seller</option></select></label>
      <button class="cx-btn gold" :disabled="busy"><HhIcon name="save" /> Save Contract</button>
      <p v-if="nf.dealId" class="cx-muted cn-span">This contract is saved on the existing deal {{ nf.dealCode || '' }}, so no second deal is made.</p>
      <button type="button" class="cx-btn cn-span-btn" @click="openTemplate(nf.type, formDeal)"><HhIcon name="file" /> Open {{ typeName(nf.type) }} template</button>
    </form>

    <div class="cn-kpis">
      <div class="cn-kpi hi"><HhIcon name="layers" :size="34" /><div><span>Active Agreements</span><strong>{{ active.length }}</strong></div></div>
      <div class="cn-kpi"><HhIcon name="pen" :size="34" /><div><span>Awaiting Signatures</span><strong>{{ awaiting.length }}</strong></div></div>
      <div class="cn-kpi"><HhIcon name="calendar" :size="34" /><div><span>Due This Week <small>(inspection or closing)</small></span><strong>{{ dueWeek.length }}</strong></div></div>
      <div class="cn-kpi"><HhIcon name="alert" :size="34" /><div><span>At Risk / Past Due</span><strong>{{ atRisk.length }}</strong></div></div>
    </div>

    <div class="cx-panel cn-filters">
      <label class="cn-search"><HhIcon name="search" /><input v-model="q" placeholder="Search by property, party, contract type, or code…" /></label>
      <select v-model="fType" class="cx-input"><option value="">All Contract Types</option><option v-for="t in contractTypes" :key="t.key" :value="t.key">{{ t.name }} ({{ typeCount(t.key) }})</option></select>
      <select v-model="fStatus" class="cx-input"><option value="">All Statuses</option><option v-for="s in statuses" :key="s">{{ s }}</option></select>
      <button class="cx-btn" @click="q = ''; fType = ''; fStatus = ''"><HhIcon name="refresh" /> Reset</button>
    </div>

    <div class="cn-grid">
      <div class="cx-panel light cn-table">
        <div class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>Property / Deal</th><th>Contract Type</th><th>Status</th><th>Inspection Due</th><th>Closing Date</th><th>Assigned To</th><th>Parties</th></tr></thead>
          <tbody><tr v-for="c in pageRows" :key="c.id" :class="{ on: sel && sel.id === c.id }" @click="sel = c">
            <td><div class="cn-prop"><span><HhIcon name="home" /></span><div><b>{{ c.address }}</b><small>{{ [c.city, c.state].filter(Boolean).join(', ') || c.code }}</small></div></div></td>
            <td><span class="cn-type">{{ typeName(c.type) }}</span></td>
            <td><span class="cx-chip" :class="statusCls(c)"><HhIcon :name="statusIcon(c)" /> {{ c.status }}</span></td>
            <td>{{ c.inspectionDate ? day(c.inspectionDate) : '—' }}</td><td>{{ c.closingDate ? day(c.closingDate) : '—' }}</td><td>{{ c.assignedTo || '—' }}</td><td class="cn-parties">{{ c.seller }}<small>{{ c.buyer && c.buyer !== '—' ? '→ ' + c.buyer : 'No buyer yet' }}</small></td></tr>
            <tr v-if="!pageRows.length"><td colspan="7" class="cx-muted">{{ loaded ? 'No contracts match.' : 'Loading contracts…' }}</td></tr></tbody></table></div>
        <div class="cn-foot"><span>Showing {{ filtered.length ? (page - 1) * 5 + 1 : 0 }}–{{ Math.min(page * 5, filtered.length) }} of {{ filtered.length }} contracts</span><span><button class="cx-btn sm" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" /></button> <button class="cx-btn sm" :disabled="page * 5 >= filtered.length" @click="page++"><HhIcon name="arrowRight" /></button></span></div>
      </div>

      <div class="cx-panel cn-detail">
        <div v-if="!sel" class="cx-empty">Select a contract.</div>
        <template v-else>
          <div class="cn-top"><span class="cn-photo"><HhIcon name="home" :size="30" /></span><div><h2>{{ sel.address }}</h2><p>{{ [sel.city, sel.state, sel.zip].filter(Boolean).join(', ') || sel.code }}</p>
            <div class="cn-badges"><span class="cn-pill">{{ typeName(sel.type) }}</span><span class="cx-chip" :class="statusCls(sel)"><HhIcon :name="statusIcon(sel)" /> {{ sel.status }}</span></div></div></div>
          <h4><HhIcon name="pen" /> Signature Status</h4>
          <ul v-if="sel.signature && sel.signature.requestId" class="cn-sig">
            <li v-for="g in sel.signature.signers || []" :key="g.email"><HhIcon :name="g.status === 'signed' ? 'checkCircle' : g.status === 'declined' ? 'x' : 'clock'" :class="g.status === 'signed' ? 'cx-up' : 'cx-gold'" /> {{ g.name }} <small class="cx-muted">{{ g.email }}</small><em>{{ sigLabel(g) }}</em></li>
            <li class="cn-sigmeta"><span>Sent {{ day(sel.signature.sentAt) }} via {{ sel.signature.provider === 'signnow' ? 'SignNow' : 'Dropbox Sign' }}{{ sel.signature.testMode ? ' (test mode)' : '' }}</span><button class="cx-btn sm" :disabled="busy" @click="refreshSig"><HhIcon name="refresh" /> Refresh</button></li>
            <li v-if="sel.signature.signedFileId" class="cn-sigmeta"><span class="cx-up"><HhIcon name="checkCircle" /> Signed copy saved in Document Center</span><button class="cx-btn sm" @click="go('/document-center?file=' + sel.signature.signedFileId)"><HhIcon name="file" /> Open</button></li>
            <li v-else-if="sel.signature.complete" class="cn-sigmeta"><span>All signed. {{ sel.signature.signedFileError ? 'The signed copy could not be saved yet: ' + sel.signature.signedFileError : 'Press Refresh to save the signed copy.' }}</span></li></ul>
          <ul v-else class="cn-sig"><li><HhIcon :name="sel.milestoneIndex >= 4 ? 'checkCircle' : 'clock'" :class="sel.milestoneIndex >= 4 ? 'cx-up' : 'cx-gold'" /> Seller Signature <em>{{ sel.milestoneIndex >= 4 ? 'Signed' : 'Pending' }}</em></li>
            <li><HhIcon :name="sel.milestoneIndex >= 10 ? 'checkCircle' : 'clock'" :class="sel.milestoneIndex >= 10 ? 'cx-up' : 'cx-gold'" /> Buyer Signature <em>{{ sel.milestoneIndex >= 10 ? 'Signed' : sel.buyer && sel.buyer !== '—' ? 'Pending' : 'No buyer yet' }}</em></li></ul>
          <h4><HhIcon name="file" /> Key Terms</h4>
          <dl class="cn-terms"><dt>Purchase Price</dt><dd>{{ money(sel.buyPrice) }}</dd><dt>Assignment Fee</dt><dd>{{ money(sel.fee) }}</dd><dt>Earnest Money</dt><dd>{{ (sel.milestones || []).some(m => /EMD/i.test(m.name) && m.completed) ? 'Verified' : 'Not verified yet' }}</dd><dt>Title Agency</dt><dd>{{ sel.titleAgency || '—' }}</dd><dt>Closing Date</dt><dd>{{ sel.closingDate ? day(sel.closingDate) : 'Not set' }}</dd>
            <dt>Inspection Ends</dt><dd><button class="cn-edit" :disabled="busy" title="Set the inspection deadline" @click="editInspection">{{ sel.inspectionDate ? day(sel.inspectionDate) : 'Set' }} <HhIcon name="edit" :size="12" /></button></dd><dt>Assigned To</dt><dd><button class="cn-edit" :disabled="busy" title="Set the team member responsible" @click="editAssignee">{{ sel.assignedTo || 'Set' }} <HhIcon name="edit" :size="12" /></button></dd></dl>
          <h4><HhIcon name="checkSquare" /> Milestones</h4>
          <ul class="cn-ms"><li v-for="(m, i) in sel.milestones || []" :key="m.name"><button :disabled="busy || m.fixed" :title="m.fixed ? (m.key === 'closing_date' ? 'Follows the closing date on the contract' : 'Executed contract') : 'Mark ' + (m.completed ? 'not done' : 'done')" @click="toggleMs(i, m)"><HhIcon :name="m.completed ? 'checkSquare' : 'dot'" :class="m.completed ? 'cx-up' : 'cx-muted'" /></button>{{ m.name }}<small v-if="!m.completed && m.detail" class="cx-muted"> – {{ m.detail }}</small></li></ul>
          <h4><HhIcon name="bell" /> Deadlines &amp; Reminders</h4>
          <ul class="cn-rem"><li v-for="t in selReminders" :key="t.id" :class="t.dueStatus"><HhIcon :name="t.done ? 'checkCircle' : 'clock'" :class="t.done ? 'cx-up' : t.dueStatus === 'overdue' ? 'cn-late' : 'cx-gold'" /> {{ t.title }}<em>{{ t.dueOn ? day(t.dueOn) : t.dueDate || 'No date' }}{{ t.dueStatus === 'overdue' ? ' · overdue' : t.dueStatus === 'today' ? ' · today' : '' }}</em></li>
            <li v-if="!selReminders.length" class="cx-muted">No reminders yet. Use Set Deadline / Reminder below.</li></ul>
          <div class="cn-btns"><button class="cx-btn" @click="viewAgreement"><HhIcon name="file" /> View Agreement</button><button class="cx-btn" @click="go(docsPath(sel))"><HhIcon name="folder" /> Documents</button><button class="cx-btn" @click="go('/acquisitions?deal=' + encodeURIComponent(sel.id))"><HhIcon name="clock" /> Activity</button></div>
        </template>
      </div>
    </div>

    <p v-if="notice" class="cn-notice">{{ notice }}</p>
    <div class="cx-panel cn-actions">
      <button class="cx-btn gold" :disabled="!sel || busy" :title="capTitle(caps.esign, 'Send this contract through ' + esignName, 'Needs the SignNow API key on the server.')" @click="openSig()"><HhIcon name="pen" /> Send for Signature</button>
      <button class="cx-btn" :disabled="!sel" @click="openTemplate('Addendum', sel)"><HhIcon name="plus" /> Add Addendum</button>
      <button class="cx-btn" :disabled="!sel" @click="go(sel && sel.milestoneIndex >= 8 ? '/dispositions?deal=' + encodeURIComponent(sel.id) : '/acquisitions?deal=' + encodeURIComponent(sel.id))"><HhIcon name="handshake" /> Open Deal</button>
      <button class="cx-btn" :disabled="!sel || busy" @click="deadline"><HhIcon name="calendar" /> Set Deadline / Reminder</button>
    </div>

    <div v-if="sig" class="cn-modal" @click.self="sig = null">
      <form class="cx-panel cn-form" @submit.prevent="sendSig">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="pen" /></span><div><h3>Send for Signature</h3><p>{{ sel.address }}</p></div><div class="cx-head-right"><button type="button" class="cx-btn sm" @click="sig = null"><HhIcon name="x" /></button></div></div>
        <div v-for="(g, i) in sig.signers" :key="i" class="cn-two"><label class="cx-field">Signer {{ i + 1 }} name<input v-model="g.name" required /></label><label class="cx-field">Email<input v-model="g.email" type="email" required /></label></div>
        <button type="button" class="cx-btn sm" style="align-self: flex-start" :disabled="sig.signers.length >= 4" @click="sig.signers.push({ name: '', email: '' })"><HhIcon name="plus" /> Add signer</button>
        <p v-if="sig.file && sig.generated" class="cn-gen"><HhIcon name="file" /> {{ sig.file.name }} (made from the template) <button type="button" class="cx-btn sm" @click="sig.file = null; sig.generated = false">Use another file</button></p>
        <label v-else class="cx-field">Document (PDF or Word, up to 7 MB)<input type="file" accept=".pdf,.doc,.docx,application/pdf" required @change="sig.file = $event.target.files[0] || null; sig.generated = false" /></label>
        <button v-if="!sig.file" type="button" class="cx-btn sm" style="align-self: flex-start" @click="openTemplate(sel.type, sel)"><HhIcon name="list" /> Make it from the {{ typeName(sel.type) }} template</button>
        <label class="cx-field">Subject<input v-model="sig.subject" /></label>
        <label class="cx-field">Message<textarea v-model="sig.message" rows="3" /></label>
        <p v-if="caps.esign && caps.esign.testMode" class="cx-muted">Test mode is on: signers get a real email, but the signature is not legally binding until test mode is turned off on the server.</p>
        <p v-if="!esignReady" class="cn-warn">SignNow is not connected on the server yet, so this can't be sent. Add the SIGNNOW_API_KEY setting on the server (from the SignNow account: API dashboard, Apps and Keys, API Keys), then this button works. Until then you can download the PDF from the template and sign it another way.</p>
        <button class="cx-btn gold" :disabled="busy || !esignReady"><HhIcon name="send" /> {{ busy ? 'Sending…' : 'Send' }}</button>
      </form>
    </div>

    <div v-if="tpl" class="cn-modal" @click.self="tpl = null">
      <div class="cx-panel cn-form cn-tpl">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="file" /></span><div><h3>{{ typeName(tpl.type) }}</h3><p>{{ tpl.deal && tpl.deal.address ? tpl.deal.address : 'No deal picked: blanks are left to fill in' }}</p></div><div class="cx-head-right"><button type="button" class="cx-btn sm" @click="tpl = null"><HhIcon name="x" /></button></div></div>
        <label class="cx-field">Template<select v-model="tpl.type" @change="fillTpl"><option v-for="t in contractTypes" :key="t.key" :value="t.key">{{ t.name }}</option></select></label>
        <label class="cx-field">Text (you can edit it here)<textarea v-model="tpl.text" rows="16" class="cn-tpltext" /></label>
        <p class="cx-muted">This is a starting template with the deal's details filled in. Have it reviewed before anyone signs it.</p>
        <div class="cn-tplbtns">
          <button class="cx-btn" :disabled="busy" @click="downloadTpl"><HhIcon name="download" /> Download PDF</button>
          <button class="cx-btn" :disabled="busy" @click="saveTpl"><HhIcon name="save" /> Save to Document Center</button>
          <button v-if="tpl.deal && tpl.deal.id" class="cx-btn gold" :disabled="busy" @click="useTplForSig"><HhIcon name="pen" /> Use for Signature</button>
        </div>
        <p v-if="tplNote" class="cx-muted">{{ tplNote }}</p>
      </div>
    </div>

    <div v-if="rem" class="cn-modal" @click.self="rem = null">
      <form class="cx-panel cn-form" @submit.prevent="saveReminder">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="calendar" /></span><div><h3>Set Deadline / Reminder</h3><p>{{ sel.address }}</p></div><div class="cx-head-right"><button type="button" class="cx-btn sm" @click="rem = null"><HhIcon name="x" /></button></div></div>
        <label class="cx-field">What is due<select v-model="rem.what"><option v-for="w in remOptions" :key="w">{{ w }}</option></select></label>
        <label v-if="rem.what === 'Other'" class="cx-field">Describe it<input v-model="rem.other" required /></label>
        <div class="cn-two"><label class="cx-field">Due date<input v-model="rem.date" type="date" required /></label><label class="cx-field">Time (optional)<input v-model="rem.time" type="time" /></label></div>
        <label class="cx-field">Priority<select v-model="rem.priority"><option>High</option><option>Medium</option><option>Low</option></select></label>
        <label class="cx-field">Notes<textarea v-model="rem.notes" rows="2" /></label>
        <label v-if="rem.what === 'Inspection period ends'" class="cn-check"><input v-model="rem.setInspection" type="checkbox" /> Also save this date as the contract's inspection deadline</label>
        <p class="cx-muted">It shows on this contract and in Tasks, and counts as overdue after the date passes. Nothing is sent to anyone.</p>
        <button class="cx-btn gold" :disabled="busy"><HhIcon name="save" /> {{ busy ? 'Saving…' : 'Save Reminder' }}</button>
      </form>
    </div>
  </div>
</template>

<script>
import { loadCaps, capTitle } from './integrationCaps.js';
import { CONTRACT_TYPES, typeName as contractTypeName, fillTemplate, textToPdf } from './contractTemplates.js';
const blankForm = () => ({ address: '', city: '', type: 'PSA', seller: '', buyPrice: '', closingDate: '', draft: false, dealId: '', dealCode: '', propertyId: '' });
export default {
  name: 'ContractsClientView',
  emits: ['navigate'],
  data: () => ({ contracts: [], loaded: false, q: '', fType: '', fStatus: '', page: 1, sel: null, showNew: false, nf: blankForm(), notice: '', busy: false, caps: {}, sig: null, tpl: null, tplNote: '', rem: null, tasks: [], pendingPick: null,
    remOptions: ['Inspection period ends', 'Earnest money due', 'Title commitment due', 'Financing / proof of funds due', 'Closing date', 'Option period ends', 'Assignment signed by', 'Other'] }),
  computed: {
    types() { return [...new Set(this.contracts.map(c => c.type).filter(Boolean))]; },
    contractTypes: () => CONTRACT_TYPES,
    esignReady() { return Boolean(this.caps.esign && this.caps.esign.configured); },
    esignName() { return (this.caps.esign && this.caps.esign.configured && this.caps.esign.provider) || 'SignNow'; },
    formDeal() { const f = this.nf; return { id: f.dealId || null, code: f.dealCode, address: f.address, city: f.city, seller: f.seller, buyPrice: f.buyPrice, closingDate: f.closingDate }; },
    selReminders() {
      const s = this.sel; if (!s) return [];
      const addr = String(s.address || '').toLowerCase();
      return this.tasks.filter(t => (s.code && (t.dealRef === s.code || t.deal === s.code)) || (addr && String(t.title || '').toLowerCase().includes(addr))).sort((a, b) => String(a.dueOn || '9').localeCompare(String(b.dueOn || '9')));
    },
    statuses() { return [...new Set(this.contracts.map(c => c.status).filter(Boolean))]; },
    active() { return this.contracts.filter(c => c.milestoneIndex < 11); },
    awaiting() { return this.contracts.filter(c => (c.signature && c.signature.requestId && !c.signature.complete) || c.milestoneIndex < 4 || (c.milestoneIndex < 10 && c.buyer && c.buyer !== '—')); },
    dueWeek() { const n = Date.now(), soon = v => v && new Date(v) >= n - 864e5 && new Date(v) <= n + 7 * 864e5; return this.contracts.filter(c => soon(c.closingDate) || soon(c.inspectionDate)); },
    atRisk() { const n = Date.now() - 864e5; return this.contracts.filter(c => c.milestoneIndex < 11 && c.closingDate && new Date(c.closingDate) < n); },
    filtered() { const q = this.q.trim().toLowerCase(); return this.contracts.filter(c => (!this.fType || c.type === this.fType) && (!this.fStatus || c.status === this.fStatus) && (!q || [c.address, c.city, c.seller, c.buyer, c.type, c.code].join(' ').toLowerCase().includes(q))); },
    pageRows() { return this.filtered.slice((this.page - 1) * 5, this.page * 5); }
  },
  async mounted() {
    loadCaps().then(c => { this.caps = c; });
    await this.load(); this.loadTasks();
    // Links from Acquisitions, Properties and the Deal Analyzer: ?id= opens a contract, ?sign=1 opens Send for Signature, ?new=1 starts a contract.
    const qs = new URLSearchParams(window.location.search), id = qs.get('id'), dealId = qs.get('deal');
    if (id) { const c = this.contracts.find(x => x.id === id || x.code === id); if (c) { this.pick(c); if (qs.get('sign') === '1') this.openSig(); if (qs.get('template')) this.openTemplate(qs.get('template'), c); } else this.notice = 'That contract was not found. It may not be signed or saved yet.'; }
    // A template picked in Document Center with no deal opens blank, ready to fill in.
    else if (qs.get('template')) this.openTemplate(qs.get('template'), null);
    if (qs.get('new') === '1') {
      const f = blankForm(), deal = dealId ? await this.loadDeal(dealId) : null;
      const existing = deal && this.contracts.find(x => x.id === deal.id);
      if (existing) { this.pick(existing); this.notice = 'This deal already has a contract. It is selected below.'; return; }
      Object.assign(f, { draft: true, address: (deal && deal.address) || qs.get('address') || '', city: (deal && deal.city) || qs.get('city') || '', seller: (deal && deal.seller) || qs.get('seller') || '',
        buyPrice: (deal && Number(deal.buyPrice)) || Number(qs.get('price')) || '', closingDate: (deal && deal.closingDate) || '', dealId: (deal && deal.id) || '', dealCode: (deal && deal.code) || '', propertyId: qs.get('property') || (deal && deal.propertyId) || '' });
      if (f.address && /,/.test(f.address) && !f.city) { const parts = f.address.split(','); f.address = parts[0].trim(); f.city = (parts[1] || '').trim(); }
      this.nf = f; this.showNew = true;
    }
  },
  methods: {
    async load() {
      const r = await fetch('/api/v1/contracts').then(x => (x.ok ? x.json() : null)).catch(() => null);
      this.contracts = ((r && r.contracts) || []).map(c => ({ ...c, buyPrice: Number(c.buyPrice) || 0, fee: Number(c.fee) || 0 }));
      this.loaded = true; const want = this.pendingPick || (this.sel && this.sel.id); this.pendingPick = null; this.sel = (want && this.contracts.find(c => c.id === want)) || this.contracts[0] || null;
    },
    go(p) { this.$emit('navigate', p); },
    typeName(t) { return contractTypeName(t); },
    typeCount(k) { return this.contracts.filter(c => c.type === k).length; },
    pick(c) { this.sel = c; const i = this.filtered.indexOf(c); if (i >= 0) this.page = Math.floor(i / 5) + 1; },
    toggleNew() { if (this.showNew) { this.showNew = false; return; } this.nf = blankForm(); this.showNew = true; },
    async loadDeal(id) {
      const r = await fetch('/api/v1/deal-funnel/deals/' + encodeURIComponent(id)).then(x => (x.ok ? x.json() : null)).catch(() => null);
      return (r && (r.deal || r)) || null;
    },
    async loadTasks() { const r = await fetch('/api/v1/tasks').then(x => (x.ok ? x.json() : null)).catch(() => null); this.tasks = (r && r.tasks) || []; },
    docsPath(c) { const q = new URLSearchParams(); if (c.propertyId) q.set('property', c.propertyId); q.set('address', c.address || ''); q.set('deal', c.code || c.id); return '/document-center?' + q.toString(); },
    viewAgreement() { const s = this.sel; if (s.signature && s.signature.signedFileId) this.go('/document-center?file=' + s.signature.signedFileId); else this.openTemplate(s.type, s); },
    openTemplate(type, deal) { this.tplNote = ''; this.tpl = { type: type || 'PSA', deal: deal || null, text: '' }; this.fillTpl(); },
    fillTpl() { const t = this.tpl; t.text = fillTemplate(t.type, t.deal || {}); },
    tplFileName() { const t = this.tpl, a = String((t.deal && t.deal.address) || 'contract').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, ''); return contractTypeName(t.type).replace(/[^A-Za-z0-9]+/g, '-') + '-' + a + '.pdf'; },
    async tplPdf() { const bytes = await textToPdf(this.tpl.text, contractTypeName(this.tpl.type)); return new File([bytes], this.tplFileName(), { type: 'application/pdf' }); },
    async downloadTpl() {
      this.busy = true; try { const f = await this.tplPdf(), url = URL.createObjectURL(f), a = document.createElement('a'); a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); this.tplNote = 'Downloaded ' + f.name + '.'; }
      catch (e) { this.tplNote = 'Could not make the PDF: ' + e.message; } this.busy = false;
    },
    async saveTpl() {
      this.busy = true; this.tplNote = '';
      try {
        const f = await this.tplPdf(), b64 = await this.readFile(f), d = this.tpl.deal || {};
        await this.call('/api/v1/vault/files', 'POST', { filename: f.name, original_filename: f.name, file_size_bytes: f.size, mime_type: 'application/pdf', category: 'Contracts', tag: 'Draft', description: contractTypeName(this.tpl.type) + (d.address ? ' for ' + d.address : '') + (d.code ? ' (deal ' + d.code + ')' : ''), data_url: 'data:application/pdf;base64,' + b64, linked_property_id: d.propertyId || null });
        this.tplNote = 'Saved in Document Center under Contracts.';
      } catch (e) { this.tplNote = 'Not saved: ' + e.message; }
      this.busy = false;
    },
    async useTplForSig() {
      this.busy = true;
      try { const f = await this.tplPdf(), deal = this.tpl.deal; const c = this.contracts.find(x => x.id === deal.id); if (c) this.sel = c; this.tpl = null; this.openSig(f); }
      catch (e) { this.tplNote = 'Could not make the PDF: ' + e.message; }
      this.busy = false;
    },
    statusCls(c) { return c.milestoneIndex >= 11 ? 'gray' : c.milestoneIndex >= 10 ? 'green' : c.milestoneIndex >= 7 ? 'blue' : c.milestoneIndex >= 4 ? 'green' : 'yellow'; },
    statusIcon(c) { return c.milestoneIndex >= 4 ? 'checkCircle' : 'clock'; },
    money(n) { n = Number(n) || 0; return n ? '$' + Math.round(n).toLocaleString('en-US') : '—'; },
    day(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { await fn(); this.notice = ok; await this.load(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    create() {
      const f = this.nf;
      this.run(async () => {
        const saved = await this.call('/api/v1/contracts', 'POST', { ...f, closingDate: f.closingDate || null, dealId: f.dealId || undefined, propertyId: f.propertyId || undefined, draft: Boolean(f.draft) });
        this.showNew = false; this.nf = blankForm(); this.pendingPick = saved && saved.id;
      }, 'Contract saved for ' + f.address + (f.draft ? ' as a draft. Send it for signature when it is ready.' : '.'));
    },
    toggleMs(i, m) {
      // Steps that are a stage of the deal move the deal; the others are simply ticked.
      const idx = { emd: 6, title_search: 7, assignment: 10, final_docs: 11 }[m.key];
      if (!idx) { this.run(() => this.call('/api/v1/contracts/' + encodeURIComponent(this.sel.id) + '/milestone', 'PATCH', { stepKey: m.key, completed: !m.completed }), m.name + (m.completed ? ' reopened.' : ' marked done.')); return; }
      if (m.blocked || (!m.completed && idx >= 10 && !(this.sel.buyer && this.sel.buyer !== '—'))) { this.notice = 'Choose the buyer in Dispositions first.'; return; }
      const target = m.completed ? idx - 1 : idx;
      if (!window.confirm((m.completed ? 'Reopen "' : 'Mark "') + m.name + (m.completed ? '"? The deal moves back a stage.' : '" as done? The deal moves forward to this stage.'))) return;
      this.run(() => this.call('/api/v1/deal-funnel/advance', 'POST', { dealId: this.sel.id, targetMilestoneIndex: target, notes: m.name + (m.completed ? ' reopened' : ' completed') }), m.name + (m.completed ? ' reopened.' : ' marked done.'));
    },
    capTitle,
    sigLabel(g) { return { signed: 'Signed', declined: 'Declined', awaiting_signature: 'Waiting', on_hold: 'On hold', error_unknown: 'Error' }[g.status] || g.status || 'Waiting'; },
    openSig(file) {
      const s = this.sel; if (!s) return;
      const seller = s.seller && s.seller !== '—' ? s.seller : '';
      this.sig = { signers: [{ name: seller, email: s.sellerEmail && s.sellerEmail !== '—' ? s.sellerEmail : '' }], file: file instanceof File ? file : null, generated: file instanceof File, subject: 'Please sign: ' + s.address, message: 'Please review and sign the agreement for ' + s.address + '.' };
    },
    readFile(f) { return new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => bad(new Error('Could not read the file.')); r.readAsDataURL(f); }); },
    sendSig() {
      const g = this.sig, f = g.file;
      if (!this.esignReady) { this.notice = 'SignNow is not connected on the server yet, so nothing was sent.'; return; }
      if (!f) { this.notice = 'Choose the document to send.'; return; }
      if (f.size > 7 * 1024 * 1024) { this.notice = 'The document is larger than 7 MB.'; return; }
      this.run(async () => {
        const base64 = await this.readFile(f);
        await this.call('/api/v1/esign/send', 'POST', { contractId: this.sel.id, subject: g.subject, message: g.message, signers: g.signers, files: [{ name: f.name, contentType: f.type || 'application/pdf', base64 }] });
        this.sig = null;
      }, 'Sent for signature to ' + g.signers.map(x => x.email).join(', ') + '.');
    },
    refreshSig() { const id = this.sel.signature.requestId; this.run(() => fetch('/api/v1/esign/' + encodeURIComponent(id) + '/status').then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); }), 'Signature status updated.'); },
    editInspection() {
      const cur = this.sel.inspectionDate ? new Date(this.sel.inspectionDate + 'T12:00:00').toLocaleDateString('en-US') : '';
      const v = window.prompt('Inspection period ends (MM/DD/YYYY). Leave blank to clear:', cur); if (v === null) return;
      let iso = null;
      if (v.trim()) { const d = new Date(v.trim()); if (Number.isNaN(d.getTime())) { this.notice = 'That date is not valid.'; return; } iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
      this.run(() => this.call('/api/v1/contracts/' + this.sel.id + '/details', 'PATCH', { inspectionDate: iso }), iso ? 'Inspection deadline saved.' : 'Inspection deadline cleared.');
    },
    editAssignee() {
      const v = window.prompt('Team member responsible for ' + this.sel.address + ':', this.sel.assignedTo || ''); if (v === null) return;
      this.run(() => this.call('/api/v1/contracts/' + this.sel.id + '/details', 'PATCH', { assignedTo: v.trim() }), v.trim() ? 'Assigned to ' + v.trim() + '.' : 'Assignee cleared.');
    },
    deadline() {
      const s = this.sel; if (!s) return;
      const def = s.inspectionDate || new Date(Date.now() + 3 * 864e5).toLocaleDateString('en-CA');
      this.rem = { what: s.inspectionDate ? 'Inspection period ends' : 'Earnest money due', other: '', date: def, time: '', priority: 'High', notes: '', setInspection: !s.inspectionDate };
    },
    saveReminder() {
      const s = this.sel, r = this.rem, what = r.what === 'Other' ? r.other.trim() : r.what;
      const [y, m, d] = r.date.split('-'), shown = new Date(+y, +m - 1, +d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      this.run(async () => {
        await this.call('/api/v1/tasks', 'POST', { title: what + ' – ' + s.address, category: 'Contract', priority: r.priority, dueDate: r.date, dueTime: r.time || undefined, description: r.notes || '', deal: s.code });
        if (r.what === 'Inspection period ends' && r.setInspection) await this.call('/api/v1/contracts/' + s.id + '/details', 'PATCH', { inspectionDate: r.date });
        this.rem = null; await this.loadTasks();
      }, 'Reminder set: ' + what + ' on ' + shown + '.');
    }
  }
};
</script>

<style scoped>
.cn-motto { display: flex; align-items: center; gap: 10px; padding-left: 20px; border-left: 1px solid rgba(233, 196, 106, .5); font-size: 20px; color: #fff; } .cn-motto i { width: 5px; height: 5px; border-radius: 50%; background: var(--cx-gold); }
.cn-new { display: grid; grid-template-columns: 2fr 1fr 1.2fr 1fr 1fr 1fr 1.1fr auto; gap: 10px; align-items: end; } .cn-new .cn-span { grid-column: 1 / -2; margin: 0; } .cn-new .cn-span-btn { grid-column: -2 / -1; }
.cn-rem { list-style: none; margin: 0 0 10px; padding: 0; font-size: 13px; } .cn-rem li { display: flex; align-items: center; gap: 6px; padding: 4px 0; } .cn-rem em { margin-left: auto; font-style: normal; color: var(--cx-sub); font-size: 12px; } .cn-rem li.overdue em, .cn-late { color: #ff8a80; }
.cn-tpl { width: 720px; max-width: 94vw; } .cn-tpltext { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12.5px; line-height: 1.45; }
.cn-tplbtns { display: flex; flex-wrap: wrap; gap: 8px; }
.cn-warn { margin: 0; padding: 8px 10px; border-radius: 8px; background: rgba(240, 198, 116, .12); color: #f0c674; font-size: 12.5px; }
.cn-gen { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 13px; color: #dbe5f5; }
.cn-check { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #dbe5f5; }
@media (max-width: 1300px) { .cn-new { grid-template-columns: repeat(3, 1fr); } .cn-new .cn-span, .cn-new .cn-span-btn { grid-column: 1 / -1; } }
.cn-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
.cn-kpi { display: flex; align-items: center; gap: 18px; padding: 16px 22px; border-radius: 14px; border: 1px solid var(--cx-line); background: linear-gradient(180deg, rgba(16, 36, 70, .95), rgba(8, 20, 42, .95)); color: var(--cx-gold); }
.cn-kpi span { display: block; font-size: 15px; font-weight: 700; color: #fff; } .cn-kpi strong { font-size: 36px; font-weight: 800; color: #fff; line-height: 1.1; }
.cn-kpi.hi { border-color: #e9c46a; box-shadow: 0 0 24px -8px rgba(233, 196, 106, .55); }
.cn-filters { display: grid; grid-template-columns: 1fr 240px 220px auto; gap: 12px; padding: 10px 14px; }
.cn-search { display: flex; align-items: center; gap: 8px; padding: 0 12px; border-radius: 10px; background: #fff; color: #33445e; } .cn-search input { flex: 1; height: 38px; border: 0; outline: none; background: transparent !important; font: 500 13.5px 'Inter', sans-serif; color: #13213a; }
.cn-grid { display: grid; grid-template-columns: 1fr 440px; gap: 12px; align-items: start; }
.cn-table { padding: 0; overflow: hidden; } .cn-table tbody tr { cursor: pointer; } .cn-table tbody tr.on td { background: #fff6dc; }
.cn-table .cx-table th { white-space: normal; line-height: 1.25; } .cn-table .cx-table th, .cn-table .cx-table td { padding-left: 6px; padding-right: 6px; } .cn-table .cn-prop { gap: 7px; } .cn-table .cn-prop > span { width: 34px; height: 30px; } .cn-table .cx-chip { white-space: normal; line-height: 1.2; }
.cn-prop { display: flex; gap: 10px; align-items: center; } .cn-prop > span { flex: none; width: 52px; height: 38px; border-radius: 7px; display: grid; place-items: center; background: linear-gradient(145deg, #dfe8f6, #c4d3ea); color: #2c4c7c; } .cn-prop b { display: block; font-size: 13.5px; color: #0c1a33; } .cn-prop small { color: #4a5a75; font-size: 12px; }
.cn-type { display: inline-block; padding: 4px 12px; border-radius: 99px; background: #e8eef8; color: #13213a; font-weight: 700; font-size: 12px; }
.cn-parties { font-size: 12.5px; } .cn-parties small { display: block; color: #5b6b86; }
.cn-foot { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; color: #4a5a75; font-size: 13px; }
.cn-detail { display: flex; flex-direction: column; gap: 10px; }
.cn-top { display: flex; gap: 14px; } .cn-top h2 { margin: 0; font-family: 'Inter', Arial, sans-serif; font-weight: 800; letter-spacing: -.01em; font-size: 24px; color: #fff; } .cn-top p { margin: 2px 0 8px; color: var(--cx-sub); font-size: 13px; }
.cn-photo { flex: none; width: 110px; height: 82px; border-radius: 10px; display: grid; place-items: center; background: linear-gradient(145deg, #1d3a66, #0b1c38); color: #8fb6ea; border: 1px solid var(--cx-line); }
.cn-badges { display: flex; gap: 8px; flex-wrap: wrap; } .cn-pill { padding: 4px 12px; border-radius: 99px; border: 1px solid rgba(110, 170, 240, .6); color: #cfe2ff; font-size: 12.5px; font-weight: 700; }
.cn-detail h4 { margin: 6px 0 0; padding-top: 10px; border-top: 1px solid var(--cx-line); display: flex; gap: 8px; align-items: center; font-size: 16px; color: #fff; } .cn-detail h4 .hh-icon { color: var(--cx-gold); }
.cn-sig, .cn-ms { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; } .cn-sig li, .cn-ms li { display: flex; gap: 8px; align-items: center; font-size: 13.5px; color: #dbe5f5; } .cn-sig em { margin-left: auto; font-style: normal; color: #fff; font-size: 12.5px; }
.cn-ms button { background: none; border: 0; padding: 0; cursor: pointer; display: grid; } .cn-ms button:disabled { cursor: default; }
.cn-terms { display: grid; grid-template-columns: auto 1fr auto 1fr; gap: 5px 10px; margin: 0; font-size: 13px; } .cn-terms dt { color: var(--cx-sub); } .cn-terms dd { margin: 0; font-weight: 800; color: #fff; }
.cn-btns { display: grid; grid-template-columns: repeat(3, auto); justify-content: stretch; gap: 6px; margin-top: 6px; } .cn-btns .cx-btn { border-color: rgba(233, 196, 106, .6); white-space: nowrap; padding: 8px 10px; font-size: 12.5px; justify-content: center; }
.cn-actions { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; padding: 12px 16px; } .cn-actions .cx-btn { padding: 13px; font-size: 15px; } .cn-actions .cx-btn:not(.gold) { border-color: rgba(233, 196, 106, .6); }
.cn-modal { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; background: rgba(3, 10, 24, .65); backdrop-filter: blur(3px); }
.cn-form { width: 520px; max-height: 92vh; overflow: auto; display: flex; flex-direction: column; gap: 10px; } .cn-form .cx-head p { margin: 2px 0 0; color: var(--cx-sub); font-size: 12.5px; } .cn-two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.cn-form textarea { resize: vertical; }
.cn-sig small { font-size: 11.5px; } .cn-sigmeta { justify-content: space-between; color: var(--cx-sub) !important; font-size: 12px !important; }
.cn-edit { background: none; border: 0; padding: 0; color: #fff; font: inherit; font-weight: 800; cursor: pointer; display: inline-flex; gap: 4px; align-items: center; } .cn-edit .hh-icon { color: var(--cx-gold); } .cn-edit:disabled { cursor: default; opacity: .7; }
.cn-notice { margin: 0; padding: 8px 12px; border-radius: 10px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 13px; }
@media (max-width: 1350px) { .cn-grid { grid-template-columns: 1fr; } .cn-new { grid-template-columns: 1fr 1fr 1fr; } .cn-motto { display: none; } }
</style>
