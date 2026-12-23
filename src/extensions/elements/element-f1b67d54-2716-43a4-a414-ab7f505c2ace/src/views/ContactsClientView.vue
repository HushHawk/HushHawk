<template>
  <div class="cx-page ct">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="users" /></span>
      <div><h1>Contacts</h1><p>People, companies and deal opportunities</p></div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="openForm()"><HhIcon name="userPlus" /> Add Contact</button>
        <button class="cx-btn" @click="go('/contacts?classic=1')"><HhIcon name="upload" /> Import / Lists</button>
        <button class="cx-btn" @click="exportCsv"><HhIcon name="download" /> Export</button>
      </div>
    </div>

    <div class="ct-kpis">
      <button class="cx-panel ct-kpi" @click="resetFilters"><span>Total contacts</span><strong>{{ people.length.toLocaleString('en-US') }}</strong><small>Contact pool</small></button>
      <div class="cx-panel ct-kpi gold" :title="dealsThisMonth + ' deals linked to a contact this month'"><span>Monthly deal target</span><strong>2–5</strong><small>{{ dealsThisMonth }} sourced from the network this month</small></div>
      <button class="cx-panel ct-kpi" :class="{ on: complete === 'missing' }" @click="complete = complete === 'missing' ? '' : 'missing'"><span>Missing details</span><strong>{{ missingCount }}</strong><small>Review incomplete profiles</small></button>
      <button class="cx-panel ct-kpi" :class="{ on: touch === 'due' }" @click="touch = touch === 'due' ? '' : 'due'"><span>Follow-ups due</span><strong>{{ dueCount }}</strong><small>Prioritize outreach</small></button>
    </div>

    <div class="cx-panel ct-filters">
      <label class="ct-search"><HhIcon name="search" /><input v-model="q" placeholder="Search by name, company, phone, email, office or tag…" /></label>
      <select v-model="seg" class="cx-input" aria-label="Category"><option v-for="s in segRows" :key="s.key" :value="s.key">{{ s.key === 'all' ? 'Category: all' : s.label }}</option></select>
      <select v-model="status" class="cx-input" aria-label="Status"><option value="">Status: all</option><option>Active</option><option>Inactive</option></select>
      <select v-model="touch" class="cx-input" aria-label="Last touch"><option value="">Last touch: any</option><option value="7">Within 7 days</option><option value="30">Within 30 days</option><option value="90">Within 90 days</option><option value="old">Over 90 days</option><option value="never">Never reached</option><option value="due">Follow-up due</option></select>
      <select v-model="owner" class="cx-input" aria-label="Owner"><option value="">Owner: anyone</option><option value="__none">No owner</option><option v-for="o in owners" :key="o">{{ o }}</option></select>
      <select v-model="complete" class="cx-input" aria-label="Completeness"><option value="">Completeness: any</option><option value="missing">Missing details</option><option value="complete">Complete</option></select>
      <button class="cx-btn sm" @click="resetFilters"><HhIcon name="refresh" /> Reset</button>
    </div>

    <div class="ct-grid">
      <div class="cx-panel ct-segs">
        <h4>Contact segments</h4>
        <button v-for="s in segRows" :key="s.key" :class="{ on: seg === s.key }" @click="seg = s.key"><span>{{ s.label }}</span><em>{{ s.count }}</em></button>
      </div>

      <div class="cx-panel ct-dir">
        <div class="ct-dir-head"><h4>Directory</h4><label>Sort<select v-model="sort" class="cx-input"><option value="outreach">Last outreach</option><option value="reply">Last reply</option><option value="name">Name</option><option value="added">Newest</option></select></label></div>
        <div class="cx-table-wrap"><table class="cx-table light ct-fixed"><colgroup><col style="width:52%"><col style="width:28%"><col style="width:20%"></colgroup>
          <thead><tr><th>Name / company</th><th>Category</th><th>Last touch</th></tr></thead>
          <tbody><tr v-for="c in pageRows" :key="c.id" :class="{ on: sel && sel.id === c.id }" @click="pick(c)">
            <td><div class="ct-who"><span class="ct-av" :class="{ img: c.photo }"><img v-if="c.photo" :src="c.photo" alt="" />{{ c.photo ? '' : c.initials || initials(c.name) }}</span><div><b>{{ c.name || 'No name yet' }}</b><small>{{ c.company || c.property || '—' }}</small></div></div></td>
            <td><span class="ct-type">{{ catLabel(c) }}</span><i v-if="c.missing && c.missing.length" class="ct-miss" :title="'Missing: ' + c.missing.join(', ')"></i></td>
            <td class="ct-muted">{{ c.lastTouch ? short(c.lastTouch) : '—' }}</td></tr>
            <tr v-if="!pageRows.length"><td colspan="3" class="cx-muted">{{ loaded ? 'No contacts match.' : 'Loading contacts…' }}</td></tr></tbody></table></div>
        <div class="ct-foot"><span>Showing {{ filtered.length ? (page - 1) * per + 1 : 0 }}–{{ Math.min(page * per, filtered.length) }} of {{ filtered.length.toLocaleString('en-US') }}</span>
          <span class="ct-pages"><button class="cx-btn xs" :disabled="page === 1" aria-label="Previous page" @click="page--"><HhIcon name="arrowLeft" /></button><button v-for="n in pageNums" :key="n" class="cx-btn xs" :class="{ gold: n === page }" @click="page = n">{{ n }}</button><button class="cx-btn xs" :disabled="page >= pages" aria-label="Next page" @click="page++"><HhIcon name="arrowRight" /></button></span></div>
      </div>

      <div class="cx-panel ct-prof">
        <div v-if="!sel" class="cx-empty">Select a contact.</div>
        <template v-else>
          <div class="ct-p-top">
            <div class="ct-p-av"><span class="ct-big-av"><img v-if="sel.photo" :src="sel.photo" alt="" />{{ sel.photo ? '' : sel.initials || initials(sel.name) }}</span>
              <label class="ct-photo">{{ sel.photo ? 'Change photo' : 'Add photo' }}<input type="file" accept="image/png,image/jpeg,image/webp" @change="setPhoto" /></label></div>
            <div class="ct-p-name"><h2>{{ sel.name || 'No name yet' }}</h2><p>{{ [sel.company, sel.role || catLabel(sel)].filter(Boolean).join(' | ') }}</p></div>
            <span class="cx-chip" :class="statusOf(sel) === 'Inactive' ? 'gray' : statusOf(sel) ? 'green' : 'gray'">{{ statusOf(sel) || 'No status' }}</span>
          </div>
          <div class="ct-p-sec"><b>Contact details</b><button class="cx-link" @click="openForm(sel)"><HhIcon name="edit" /> Edit</button></div>
          <dl class="ct-dl">
            <dt>Phone 1 / 2</dt><dd>{{ [sel.phone, sel.phone2].filter(Boolean).join('  /  ') || '—' }}</dd>
            <dt>Email 1</dt><dd>{{ sel.email || '—' }}</dd>
            <dt>Email 2</dt><dd>{{ sel.email2 || '—' }}</dd>
            <dt>Office</dt><dd>{{ sel.office || companyOf(sel).office_address || '—' }}</dd>
            <template v-for="x in sel.extra" :key="x.label + x.value"><dt>{{ x.label || 'Other' }}</dt><dd>{{ x.value }}</dd></template>
          </dl>
          <div class="ct-chan">
            <button class="cx-btn gold sm" :disabled="!sel.phone" @click="callNow"><HhIcon name="phone" /> Call</button>
            <button class="cx-btn gold sm" :disabled="!sel.phone || busy" @click="sendText"><HhIcon name="message" /> SMS</button>
            <button class="cx-btn gold sm" :disabled="!sel.email" @click="emailNow"><HhIcon name="mail" /> Email</button>
            <button class="cx-btn navy sm" @click="social('facebook')"><HhIcon name="facebook" /> Facebook</button>
            <button class="cx-btn navy sm" @click="social('linkedin')"><b class="ct-li">in</b> LinkedIn</button>
            <button class="cx-btn navy sm" @click="social('whatsapp')"><HhIcon name="messages" /> WhatsApp</button>
          </div>
          <p class="ct-soc">Social profiles: {{ socialLine }}</p>
          <div class="ct-p-sec"><b>Company contacts</b><button v-if="sel.companyId" class="cx-link" @click="companyPop = companyOf(sel)">View company</button></div>
          <p class="ct-co">{{ coworkers.length ? coworkers.map(c => c.name + ' • ' + (c.role || catLabel(c))).join(',  ') : sel.company ? 'No other contacts at ' + sel.company + ' yet.' : 'No company linked.' }}</p>
          <div class="ct-dates">
            <div><span>Last outreach</span><b>{{ hist.lastOutreach ? long(hist.lastOutreach) : sel.lastOutreach ? long(sel.lastOutreach) : '—' }}</b></div>
            <div><span>Last reply</span><b>{{ hist.lastReply ? long(hist.lastReply) : sel.lastReply ? long(sel.lastReply) : '—' }}</b></div>
            <div><span>Next follow-up</span><b :class="{ 'cx-down': sel.nextFollowUp && sel.nextFollowUp <= today }">{{ sel.nextFollowUp ? long(sel.nextFollowUp + 'T12:00:00') : '—' }}</b></div>
          </div>
          <div class="ct-p-sec"><b>Activity history</b><button class="cx-link" @click="histPop = true">View all</button></div>
          <ul class="ct-hist"><li v-for="h in hist.items.slice(0, 3)" :key="h.id"><b>{{ short(h.at) }}</b> | {{ histLine(h) }}</li><li v-if="!hist.items.length" class="cx-muted">{{ hist.loading ? 'Loading…' : 'Nothing logged yet.' }}</li></ul>
          <div class="ct-p-btns">
            <button class="cx-btn navy sm" @click="linkDeal"><HhIcon name="link" /> Link deal</button>
            <button class="cx-btn gold sm" @click="fu = { date: tomorrow, note: 'Follow up with ' + (sel.name || 'contact') }"><HhIcon name="calendar" /> Create follow-up</button>
            <button class="cx-btn sm" :disabled="!sel.missing || !sel.missing.length || busy" :title="sel.missing && sel.missing.length ? 'Ask for: ' + sel.missing.join(', ') : 'This profile is complete'" @click="requestInfo"><HhIcon name="send" /> Request info</button>
          </div>
          <p v-if="notice" class="ct-notice">{{ notice }}</p>
        </template>
      </div>
    </div>

    <!-- Add / edit a contact -->
    <Teleport to="body"><div v-if="ef" class="ct-pop-bg" @click.self="ef = null"><form class="cx-panel ct-pop ct-form" role="dialog" :aria-label="ef.id ? 'Edit contact' : 'Add contact'" @submit.prevent="saveForm">
      <h3><HhIcon :name="ef.id ? 'edit' : 'userPlus'" /> {{ ef.id ? 'Edit ' + (ef.firstName || ef.name || 'contact') : 'Add Contact' }}</h3>
      <div class="ct-f2"><label>First name<input v-model="ef.firstName" class="cx-input" /></label><label>Last name<input v-model="ef.lastName" class="cx-input" /></label></div>
      <div class="ct-f2"><label>Role / title<input v-model="ef.role" class="cx-input" placeholder="Agent, Attorney, Loan officer…" /></label><label>Company<input v-model="ef.company" class="cx-input" list="ct-companies" /></label></div>
      <datalist id="ct-companies"><option v-for="c in companies" :key="c.id" :value="c.name" /></datalist>
      <div class="ct-f3"><label>Main category<select v-model="ef.type" class="cx-input"><option v-for="t in TYPES" :key="t">{{ t }}</option></select></label>
        <label>Status<select v-model="ef.relStatus" class="cx-input"><option value="">Not set</option><option>Active</option><option>Inactive</option></select></label>
        <label>Owner<input v-model="ef.owner" class="cx-input" list="ct-owners" /></label></div>
      <datalist id="ct-owners"><option v-for="o in owners" :key="o" :value="o" /></datalist>
      <fieldset class="ct-segpick"><legend>Also appears in</legend><label v-for="s in SEGS.slice(1)" :key="s.key"><input v-model="ef.segments" type="checkbox" :value="s.label" /> {{ s.label }}</label></fieldset>
      <div class="ct-f2"><label>Phone 1<input v-model="ef.phone" class="cx-input" inputmode="tel" /></label><label>Phone 2<input v-model="ef.phone2" class="cx-input" inputmode="tel" /></label></div>
      <div class="ct-f2"><label>Email 1<input v-model="ef.email" type="email" class="cx-input" /></label><label>Email 2<input v-model="ef.email2" type="email" class="cx-input" /></label></div>
      <label>Office address<input v-model="ef.office" class="cx-input" /></label>
      <div class="ct-extra"><span>Other details</span><div v-for="(x, i) in ef.extra" :key="i" class="ct-f2"><input v-model="x.label" class="cx-input" placeholder="Label (e.g. License #)" /><input v-model="x.value" class="cx-input" placeholder="Value" /></div>
        <button v-if="ef.extra.length < 6" type="button" class="cx-link" @click="ef.extra.push({ label: '', value: '' })"><HhIcon name="plus" /> Add a detail</button></div>
      <div class="ct-f3"><label>Facebook link<input v-model="ef.fb" class="cx-input" placeholder="https://facebook.com/…" /></label><label>LinkedIn link<input v-model="ef.li" class="cx-input" placeholder="https://linkedin.com/in/…" /></label><label>WhatsApp link<input v-model="ef.wa" class="cx-input" placeholder="https://wa.me/…" /></label></div>
      <div class="ct-f2"><label>Tags (comma separated)<input v-model="ef.tagsInput" class="cx-input" /></label><label class="ct-chk"><input v-model="ef.optedOut" type="checkbox" /> Opted out of messages</label></div>
      <label>Notes<textarea v-model="ef.notes" class="cx-input" rows="2"></textarea></label>
      <p v-if="formErr" class="cx-down ct-ferr">{{ formErr }}</p>
      <div class="ct-pop-btns"><button type="button" class="cx-btn" @click="ef = null">Cancel</button><button class="cx-btn gold" :disabled="busy">{{ busy ? 'Saving…' : ef.id ? 'Save' : 'Add Contact' }}</button></div>
    </form></div></Teleport>

    <!-- Full activity history with a log form -->
    <Teleport to="body"><div v-if="histPop && sel" class="ct-pop-bg" @click.self="histPop = false"><div class="cx-panel ct-pop ct-histpop" role="dialog" aria-label="Activity history">
      <h3><HhIcon name="clock" /> Activity history – {{ sel.name }}</h3>
      <form class="ct-log" @submit.prevent="logActivity"><select v-model="lg.channel" class="cx-input"><option v-for="c in ['Call', 'Text', 'Email', 'Facebook', 'LinkedIn', 'WhatsApp', 'Meeting', 'Letter', 'Note']" :key="c">{{ c }}</option></select>
        <select v-model="lg.direction" class="cx-input"><option value="OUTBOUND">We reached out</option><option value="INBOUND">They replied</option><option value="NOTE">Note</option></select>
        <input v-model="lg.date" type="date" class="cx-input" :max="today" /><input v-model="lg.note" class="cx-input" placeholder="What happened" /><input v-model="lg.outcome" class="cx-input" placeholder="Outcome" />
        <button class="cx-btn gold sm" :disabled="busy || !lg.note.trim()"><HhIcon name="plus" /> Log</button></form>
      <ul class="ct-hist all"><li v-for="h in hist.items" :key="h.id"><b>{{ long(h.at) }}</b><span class="cx-chip" :class="h.direction === 'INBOUND' ? 'green' : h.direction === 'OUTBOUND' ? 'blue' : 'gray'">{{ h.channel }}</span>{{ histLine(h) }}<small v-if="h.by">{{ h.by }}</small></li>
        <li v-if="!hist.items.length" class="cx-muted">Nothing logged yet.</li></ul>
      <button class="cx-btn sm ct-pop-x" title="Close" @click="histPop = false"><HhIcon name="x" /></button>
    </div></div></Teleport>

    <!-- Company profile -->
    <Teleport to="body"><div v-if="companyPop" class="ct-pop-bg" @click.self="companyPop = null"><form class="cx-panel ct-pop" role="dialog" aria-label="Company" @submit.prevent="saveCompany">
      <h3><HhIcon name="building" /> Company</h3>
      <label>Name<input v-model="companyPop.name" class="cx-input" required /></label>
      <label>Office address<input v-model="companyPop.office_address" class="cx-input" /></label>
      <div class="ct-f2"><label>Phone<input v-model="companyPop.phone" class="cx-input" /></label><label>Website<input v-model="companyPop.website" class="cx-input" /></label></div>
      <b class="ct-co-h">Contacts at this company ({{ companyPeople.length }})</b>
      <ul class="ct-co-list"><li v-for="c in companyPeople" :key="c.id" @click="pick(c); companyPop = null"><b>{{ c.name }}</b> {{ c.role || catLabel(c) }}<small>{{ c.phone || c.email }}</small></li></ul>
      <div class="ct-pop-btns"><button type="button" class="cx-btn" @click="companyPop = null">Close</button><button class="cx-btn gold" :disabled="busy">Save company</button></div>
    </form></div></Teleport>

    <!-- Follow-up -->
    <Teleport to="body"><div v-if="fu && sel" class="ct-pop-bg" @click.self="fu = null"><form class="cx-panel ct-pop" role="dialog" aria-label="Create follow-up" @submit.prevent="saveFollowUp">
      <h3><HhIcon name="calendar" /> Create follow-up – {{ sel.name }}</h3>
      <label>Follow up on<input v-model="fu.date" type="date" class="cx-input" :min="today" required /></label>
      <label>Task<input v-model="fu.note" class="cx-input" required /></label>
      <p class="cx-muted">Sets the next follow-up date and adds a task (Eastern time) to Tasks and the Dashboard.</p>
      <div class="ct-pop-btns"><button type="button" class="cx-btn" @click="fu = null">Cancel</button><button class="cx-btn gold" :disabled="busy">Create follow-up</button></div>
    </form></div></Teleport>
  </div>
</template>

<script>
import { onLive } from '../live.js';
import { dial } from '../dial.js';
// Segments: one contact can sit in several (its main category, role and picked segments are all read).
// "Legal" replaced "Partners": only attorneys, lawyers and law firms land here; other partners stay under their own segment.
const SEGS = [
  { key: 'all', label: 'All contacts' },
  { key: 'agentOn', label: 'Active agents / Realtors', re: /realtor|\bagent/i, active: true },
  { key: 'agentOff', label: 'Inactive agents / Realtors', re: /realtor|\bagent/i, inactive: true },
  { key: 'broker', label: 'Brokers / brokerages', re: /broker/i },
  { key: 'lender', label: 'Lenders / loan officers', re: /lender|loan|mortgage|\bbank/i },
  { key: 'legal', label: 'Legal / law firms', re: /legal|attorney|lawyer|law firm|\blaw\b/i },
  { key: 'client', label: 'Clients', re: /client/i },
  { key: 'wholesale', label: 'Wholesalers / companies', re: /wholesal/i },
  { key: 'owner', label: 'Owners / sellers', re: /seller|owner/i },
  { key: 'buyer', label: 'Buyers / investors', re: /buyer|investor/i },
  { key: 'contractor', label: 'Contractors / vendors', re: /contractor|vendor/i },
  { key: 'title', label: 'Title / closing', re: /title|closing|escrow/i },
  { key: 'other', label: 'Other professionals' }
];
const TYPES = ['Seller', 'Owner', 'Cash Buyer', 'Investor', 'Realtor', 'Broker', 'Lender', 'Loan Officer', 'Legal', 'Title', 'Client', 'Wholesaler', 'Contractor', 'Vendor', 'Property Manager', 'Appraiser', 'Partner', 'Other'];
const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export default {
  name: 'ContactsClientView',
  emits: ['navigate'],
  data: () => ({ SEGS, TYPES, contacts: [], companies: [], loaded: false, q: '', seg: 'all', status: '', touch: '', owner: '', complete: '', sort: 'outreach', page: 1, per: 7,
    sel: null, notice: '', busy: false, ef: null, formErr: '', hist: { items: [], loading: false }, histPop: false, companyPop: null, fu: null,
    lg: { channel: 'Call', direction: 'OUTBOUND', date: '', note: '', outcome: '' } }),
  computed: {
    today() { return ymd(new Date()); },
    tomorrow() { return ymd(new Date(Date.now() + 864e5)); },
    people() { return this.contacts.filter(c => !c.automated); },
    segRows() { return SEGS.map(s => ({ ...s, count: s.key === 'all' ? this.people.length : this.people.filter(c => this.inSeg(c, s)).length })); },
    owners() { return [...new Set(this.contacts.map(c => c.owner).filter(Boolean))].sort(); },
    missingCount() { return this.people.filter(c => c.missing && c.missing.length).length; },
    dueCount() { return this.people.filter(c => c.nextFollowUp && c.nextFollowUp <= this.today).length; },
    dealsThisMonth() { return this.contacts.reduce((t, c) => t + (c.dealsThisMonth || 0), 0); },
    filtered() {
      const q = this.q.trim().toLowerCase(), s = SEGS.find(x => x.key === this.seg) || SEGS[0], now = Date.now();
      const rows = (q ? this.contacts : this.people).filter(c => {
        if (s.key !== 'all' && !this.inSeg(c, s)) return false;
        if (this.status && this.statusOf(c) !== this.status) return false;
        if (this.owner && (this.owner === '__none' ? c.owner : c.owner !== this.owner)) return false;
        if (this.complete === 'missing' && !(c.missing && c.missing.length)) return false;
        if (this.complete === 'complete' && c.missing && c.missing.length) return false;
        const last = c.lastOutreach || c.lastReply ? Math.max(new Date(c.lastOutreach || 0), new Date(c.lastReply || 0)) : 0, days = last ? (now - last) / 864e5 : Infinity;
        if (this.touch === 'due' && !(c.nextFollowUp && c.nextFollowUp <= this.today)) return false;
        if (this.touch === 'never' && last) return false;
        if (this.touch === 'old' && !(last && days > 90)) return false;
        if (/^\d+$/.test(this.touch) && days > Number(this.touch)) return false;
        return !q || [c.name, c.company, c.role, c.phone, c.phone2, c.email, c.email2, c.office, c.property, (c.tags || []).join(' '), (c.segments || []).join(' ')].join(' ').toLowerCase().includes(q);
      });
      const t = v => (v ? new Date(v).getTime() : 0);
      const by = { outreach: (a, b) => t(b.lastOutreach) - t(a.lastOutreach) || t(b.lastTouch) - t(a.lastTouch), reply: (a, b) => t(b.lastReply) - t(a.lastReply) || t(b.lastTouch) - t(a.lastTouch),
        name: (a, b) => (a.name || '').localeCompare(b.name || ''), added: (a, b) => t(b.created_at) - t(a.created_at) }[this.sort];
      return rows.sort(by);
    },
    pages() { return Math.max(1, Math.ceil(this.filtered.length / this.per)); },
    pageNums() { const s = Math.max(1, Math.min(this.page - 1, this.pages - 2)); return Array.from({ length: Math.min(3, this.pages) }, (_, i) => s + i); },
    pageRows() { return this.filtered.slice((this.page - 1) * this.per, this.page * this.per); },
    coworkers() { const s = this.sel; return s && s.companyId ? this.contacts.filter(c => c.companyId === s.companyId && c.id !== s.id) : []; },
    companyPeople() { const p = this.companyPop; return p ? this.contacts.filter(c => c.companyId === p.id) : []; },
    socialLine() {
      const s = (this.sel && this.sel.socials) || {}, names = { facebook: 'Facebook', linkedin: 'LinkedIn', whatsapp: 'WhatsApp' };
      const linked = Object.keys(names).filter(k => s[k]).map(k => names[k] + ' linked'), open = Object.keys(names).filter(k => !s[k] && !(k === 'whatsapp' && this.sel.phone)).map(k => names[k]);
      if (!s.whatsapp && this.sel.phone) linked.push('WhatsApp by phone');
      return [linked.join(', '), open.length ? open.join(' / ') + ' available to connect' : ''].filter(Boolean).join(' | ') || 'None linked';
    }
  },
  watch: { q() { this.page = 1; }, seg() { this.page = 1; }, status() { this.page = 1; }, touch() { this.page = 1; }, owner() { this.page = 1; }, complete() { this.page = 1; }, sort() { this.page = 1; },
    filtered(v) { if (!this.sel || !v.some(c => c.id === this.sel.id)) this.pick(v[0] || null); } },
  async mounted() {
    const qs = new URLSearchParams(window.location.search);
    this.q = (qs.get('q') || '').slice(0, 120);
    await this.load();
    const want = qs.get('id'); if (want) this.pick(this.contacts.find(c => c.id === want) || this.sel);
    this.stopLive = onLive(() => this.load());
  },
  beforeUnmount() { if (this.stopLive) this.stopLive(); },
  methods: {
    go(p) { this.$emit('navigate', p); },
    inSeg(c, s) {
      if (s.key === 'all') return true;
      const text = [c.type, c.role, ...(c.segments || [])].join(' ');
      if (s.key === 'other') return !SEGS.slice(1, -1).some(x => this.inSeg(c, x));
      if ((c.segments || []).includes(s.label)) return true;
      if (!s.re || !s.re.test(text)) return false;
      if (s.key === 'owner' && c.automated) return false;
      const off = this.statusOf(c) === 'Inactive' || (c.segments || []).includes('Inactive agents / Realtors');
      return s.inactive ? off : s.active ? !off : true;
    },
    statusOf(c) { return c.relStatus || ((c.segments || []).includes('Inactive agents / Realtors') ? 'Inactive' : (c.segments || []).includes('Active agents / Realtors') ? 'Active' : ''); },
    catLabel(c) {
      const hit = SEGS.slice(1, -1).find(s => this.inSeg(c, s));
      if (!hit) return c.type || 'Contact';
      if (hit.key === 'agentOn') return 'Active Realtor'; if (hit.key === 'agentOff') return 'Inactive Realtor';
      return c.type && hit.re && hit.re.test(c.type) ? c.type : hit.label.split(' / ')[0].replace(/s$/, '');
    },
    companyOf(c) { return (c && this.companies.find(x => x.id === c.companyId)) || {}; },
    initials(n) { return String(n || '?').split(/[\s@._-]+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase(); },
    short(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}), timeZone: 'America/New_York' }); },
    long(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }); },
    histLine(h) {
      const what = h.kind === 'INFO_REQUEST' ? 'Info request' : h.kind === 'DEAL_LINK' ? 'Deal linked: ' + (h.deal || '') : h.kind === 'TASK' ? 'Task' : (h.direction === 'INBOUND' ? h.channel + ' received' : h.direction === 'OUTBOUND' ? 'Outbound ' + h.channel.toLowerCase() : h.channel);
      return [what, h.text].filter(Boolean).join(': ') + (h.outcome && h.kind !== 'TASK' ? ' (' + h.outcome + ')' : '');
    },
    async api(url, method = 'GET', body) {
      const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'HTTP ' + r.status); e.body = j; throw e; } return j;
    },
    async load() {
      let j = null; try { j = await this.api('/api/v1/contacts'); } catch (e) { if (this.loaded) return; }
      const openId = this.sel && this.sel.id;
      this.contacts = (j && j.contacts) || []; this.companies = (j && j.companies) || []; this.loaded = true;
      this.sel = (openId && this.contacts.find(x => x.id === openId)) || this.sel;
    },
    async pick(c) {
      this.sel = c; this.notice = ''; this.hist = { items: [], loading: !!c };
      if (!c) return;
      try { const h = await this.api('/api/v1/contacts/' + encodeURIComponent(c.id) + '/activity'); if (this.sel && this.sel.id === c.id) this.hist = { ...h, loading: false }; } catch (e) { this.hist = { items: [], loading: false }; }
    },
    async refreshSel() { await this.load(); if (this.sel) await this.pick(this.contacts.find(c => c.id === this.sel.id) || this.sel); },
    async log(channel, note, extra = {}) { try { await this.api('/api/v1/contacts/' + encodeURIComponent(this.sel.id) + '/activity', 'POST', { channel, direction: 'OUTBOUND', note, ...extra }); } catch (e) { /* logging is best effort */ } this.refreshSel(); },
    resetFilters() { this.q = ''; this.seg = 'all'; this.status = ''; this.touch = ''; this.owner = ''; this.complete = ''; },
    callNow() { dial(this.sel.phone); this.log('Call', 'Called ' + this.sel.phone); },
    emailNow() { window.location.href = 'mailto:' + this.sel.email; this.log('Email', 'Opened an email to ' + this.sel.email); },
    social(k) {
      const s = this.sel, link = s.socials && s.socials[k] && s.socials[k].url, wa = k === 'whatsapp' && !link && s.phone ? 'https://wa.me/' + (s.phone.replace(/\D/g, '').length === 10 ? '1' : '') + s.phone.replace(/\D/g, '') : '';
      const url = link || wa, name = { facebook: 'Facebook', linkedin: 'LinkedIn', whatsapp: 'WhatsApp' }[k];
      if (!url) { this.notice = 'No ' + name + ' link yet. Add it with Edit.'; return; }
      window.open(url, '_blank', 'noopener'); this.log(name, 'Opened ' + name);
    },
    async sendText() {
      const s = this.sel, m = window.prompt('Text to ' + s.name + ' (' + s.phone + '):'); if (!m || !m.trim()) return;
      this.busy = true; this.notice = '';
      try { await this.api('/api/v1/outreach-actions/texts/send', 'POST', { recipientPhone: s.phone, contactName: s.name, message: m.trim() }); this.notice = 'Text sent.'; await this.log('Text', m.trim().slice(0, 200), { outcome: 'SENT' }); }
      catch (e) { this.notice = 'Text not sent: ' + e.message; } this.busy = false;
    },
    async linkDeal() {
      const d = window.prompt('Deal or property address to link to ' + this.sel.name + ':'); if (!d || !d.trim()) return;
      this.busy = true; try { await this.api('/api/v1/contacts/' + encodeURIComponent(this.sel.id) + '/activity', 'POST', { channel: 'Deal', deal: d.trim() }); this.notice = 'Deal linked. It counts toward this month\'s network target.'; await this.refreshSel(); } catch (e) { this.notice = e.message; } this.busy = false;
    },
    async saveFollowUp() {
      const s = this.sel, f = this.fu; this.busy = true;
      try {
        await this.api('/api/v1/contacts/' + encodeURIComponent(s.id), 'PATCH', { nextFollowUp: f.date });
        await this.api('/api/v1/tasks', 'POST', { title: f.note.trim(), category: 'Follow-Up', priority: 'Medium', dueDate: f.date + ' 10:00 AM', contactEmail: s.email || '', contactPhone: s.phone || '', description: 'Contact: ' + s.name });
        this.fu = null; this.notice = 'Follow-up set for ' + this.long(f.date + 'T12:00:00') + ' and added to Tasks.'; await this.refreshSel();
      } catch (e) { this.notice = 'Not saved: ' + e.message; } this.busy = false;
    },
    async requestInfo() {
      const s = this.sel, ch = s.phone && s.email ? (window.confirm('Ask by text? Press Cancel to ask by email.') ? 'TEXT' : 'EMAIL') : s.phone ? 'TEXT' : 'EMAIL';
      if (!window.confirm('Send ' + s.name + ' a ' + (ch === 'TEXT' ? 'text' : 'email') + ' asking for: ' + s.missing.join(', ') + '?')) return;
      this.busy = true; this.notice = '';
      try { const r = await this.api('/api/v1/contacts/' + encodeURIComponent(s.id) + '/request-info', 'POST', { channel: ch }); this.notice = 'Request sent (' + r.ask + ' of ' + r.of + ').'; await this.refreshSel(); }
      catch (e) { this.notice = e.message; } this.busy = false;
    },
    logActivity() {
      const l = this.lg; this.busy = true;
      this.api('/api/v1/contacts/' + encodeURIComponent(this.sel.id) + '/activity', 'POST', { channel: l.channel, direction: l.direction, note: l.note.trim(), outcome: l.outcome.trim(), at: l.date ? l.date + 'T12:00:00-05:00' : undefined })
        .then(() => { this.lg = { ...l, note: '', outcome: '' }; return this.refreshSel(); }).catch(e => { this.notice = e.message; }).finally(() => { this.busy = false; });
    },
    openForm(c) {
      this.formErr = '';
      const s = (c && c.socials) || {};
      this.ef = c ? { id: c.id, name: c.name, firstName: c.firstName || (c.lastName ? '' : (c.name || '').split(' ')[0]), lastName: c.lastName || (c.firstName ? '' : (c.name || '').split(' ').slice(1).join(' ')), role: c.role, company: c.company,
        type: c.type || 'Other', relStatus: c.relStatus, owner: c.owner, segments: [...(c.segments || [])], phone: c.phone, phone2: c.phone2, email: c.email, email2: c.email2, office: c.office,
        extra: (c.extra || []).map(x => ({ ...x })), fb: s.facebook ? s.facebook.url : '', li: s.linkedin ? s.linkedin.url : '', wa: s.whatsapp ? s.whatsapp.url : '', tagsInput: (c.tags || []).join(', '), optedOut: c.optedOut, notes: c.notes }
        : { firstName: '', lastName: '', role: '', company: '', type: 'Realtor', relStatus: 'Active', owner: '', segments: [], phone: '', phone2: '', email: '', email2: '', office: '', extra: [], fb: '', li: '', wa: '', tagsInput: '', optedOut: false, notes: '' };
    },
    async saveForm() {
      const f = this.ef, socials = {}; this.formErr = '';
      [['facebook', f.fb], ['linkedin', f.li], ['whatsapp', f.wa]].forEach(([k, v]) => { if (String(v || '').trim()) socials[k] = { url: String(v).trim() }; });
      const body = { firstName: f.firstName, lastName: f.lastName, name: [f.firstName, f.lastName].map(x => String(x || '').trim()).filter(Boolean).join(' ') || f.name, role: f.role, company: f.company, type: f.type, relStatus: f.relStatus, owner: f.owner,
        segments: f.segments, phone: f.phone, phone2: f.phone2, email: f.email, email2: f.email2, office: f.office, extra: f.extra, socials, tagsInput: f.tagsInput, optedOut: f.optedOut, notes: f.notes };
      if (!body.name) { this.formErr = 'Add a first or last name.'; return; }
      this.busy = true;
      try {
        const r = await this.api('/api/v1/contacts' + (f.id ? '/' + encodeURIComponent(f.id) : ''), f.id ? 'PATCH' : 'POST', body);
        this.ef = null; this.notice = (f.id ? 'Saved ' : 'Added ') + r.name + '.'; await this.load(); this.pick(this.contacts.find(c => c.id === r.id) || r);
      } catch (e) {
        this.formErr = e.message;
        if (e.body && e.body.contactId) { const d = this.contacts.find(c => c.id === e.body.contactId); if (d) this.formErr += ' (' + d.name + ')'; }
      }
      this.busy = false;
    },
    async saveCompany() {
      const p = this.companyPop; this.busy = true;
      try { await this.api('/api/v1/contact-companies/' + encodeURIComponent(p.id), 'PATCH', { name: p.name, office: p.office_address, phone: p.phone, website: p.website }); this.companyPop = null; this.notice = 'Company saved.'; await this.refreshSel(); }
      catch (e) { this.notice = e.message; } this.busy = false;
    },
    setPhoto(ev) {
      const file = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!file) return;
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = async () => {
        const size = 160, cv = document.createElement('canvas'), k = Math.max(size / img.width, size / img.height);
        cv.width = size; cv.height = size; cv.getContext('2d').drawImage(img, (size - img.width * k) / 2, (size - img.height * k) / 2, img.width * k, img.height * k); URL.revokeObjectURL(url);
        this.busy = true; try { await this.api('/api/v1/contacts/' + encodeURIComponent(this.sel.id), 'PATCH', { photo: cv.toDataURL('image/jpeg', 0.85) }); await this.refreshSel(); this.notice = 'Photo saved.'; } catch (e) { this.notice = e.message; } this.busy = false;
      };
      img.onerror = () => { this.notice = 'That file is not a picture.'; };
      img.src = url;
    },
    exportCsv() {
      const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const rows = [['Name', 'Company', 'Role', 'Category', 'Segments', 'Status', 'Owner', 'Phone', 'Phone 2', 'Email', 'Email 2', 'Office', 'Last outreach', 'Last reply', 'Next follow-up', 'Missing', 'Tags'],
        ...this.filtered.map(c => [c.name, c.company, c.role, c.type, (c.segments || []).join('; '), this.statusOf(c), c.owner, c.phone, c.phone2, c.email, c.email2, c.office, c.lastOutreach ? this.long(c.lastOutreach) : '', c.lastReply ? this.long(c.lastReply) : '', c.nextFollowUp || '', (c.missing || []).join('; '), (c.tags || []).join('; ')])];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'contacts.csv'; a.click();
    }
  }
};
</script>

<style scoped>
.ct { display: flex; flex-direction: column; gap: 10px; }
.ct-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.ct-kpi { display: grid; grid-template-columns: auto 1fr; align-items: baseline; column-gap: 14px; padding: 10px 16px; border-left: 4px solid #3e84de !important; text-align: left; cursor: pointer; color: #fff; font: inherit; }
.ct-kpi.gold { border-left-color: #f1c75b !important; cursor: default; } .ct-kpi.on { box-shadow: 0 0 0 1px #f1c75b; }
.ct-kpi span { grid-column: 1 / -1; font-size: 12.5px; font-weight: 700; color: #cfe0ff; } .ct-kpi strong { font-size: 28px; font-weight: 800; line-height: 1.1; } .ct-kpi small { font-size: 12px; color: #9fb3d4; }
.ct-filters { display: grid; grid-template-columns: minmax(240px, 1fr) repeat(5, 150px) auto; gap: 8px; padding: 8px 12px; align-items: center; }
.ct-filters .cx-input { height: 34px; padding: 4px 8px; font-size: 12.5px; }
.ct-search { display: flex; align-items: center; gap: 8px; padding: 0 12px; border-radius: 10px; background: #fff; color: #33445e; } .ct-search input { flex: 1; height: 34px; border: 0; outline: none; background: transparent !important; font: 500 13px 'Inter', sans-serif; color: #13213a; }
.ct-grid { display: grid; grid-template-columns: 230px minmax(0, 1fr) minmax(380px, 1.05fr); gap: 10px; min-height: 0; height: calc(100vh - 440px); min-height: 480px; }
.ct-grid > .cx-panel { min-height: 0; overflow: auto; }
.ct-segs { display: flex; flex-direction: column; gap: 1px; padding: 10px; }
.ct-segs h4, .ct-dir h4 { margin: 0 0 6px; font-size: 12px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: #fff; }
.ct-segs button { display: flex; justify-content: space-between; gap: 8px; padding: 6px 10px; border: 0; border-radius: 8px; background: none; color: #dbe5f5; font: 500 12.5px 'Inter', sans-serif; text-align: left; cursor: pointer; }
.ct-segs button:hover { background: rgba(255, 255, 255, .06); } .ct-segs button.on { background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; font-weight: 700; } .ct-segs em { font-style: normal; font-weight: 700; }
.ct-dir { display: flex; flex-direction: column; padding: 10px; } .ct-dir .cx-table-wrap { flex: 1; min-height: 0; overflow: auto; }
.ct-dir-head { display: flex; justify-content: space-between; align-items: center; } .ct-dir-head label { display: flex; gap: 6px; align-items: center; font-size: 12px; color: #9fb3d4; } .ct-dir-head .cx-input { height: 30px; padding: 2px 6px; font-size: 12px; }
.ct-fixed { table-layout: fixed; width: 100%; } .ct-fixed td { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-top: 7px; padding-bottom: 7px; }
.ct-fixed tr { cursor: pointer; } .ct-fixed tr.on td { background: #fbefc9 !important; }
.ct-who { display: flex; gap: 10px; align-items: center; min-width: 0; } .ct-who > div { min-width: 0; overflow: hidden; } .ct-who b { display: block; font-size: 13.5px; color: #0c1a33; overflow: hidden; text-overflow: ellipsis; } .ct-who small { color: #4a5a75; font-size: 11.5px; }
.ct-av { flex: none; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; overflow: hidden; font-weight: 800; font-size: 11px; background: #0d2244; color: #fff; } .ct-av img, .ct-big-av img { width: 100%; height: 100%; object-fit: cover; }
.ct-type { font-size: 12.5px; color: #13213a; } .ct-miss { display: inline-block; width: 7px; height: 7px; margin-left: 6px; border-radius: 50%; background: #e0a43a; vertical-align: middle; }
.ct-muted { color: #4a5a75; font-size: 12.5px; }
.ct-foot { display: flex; justify-content: space-between; align-items: center; padding-top: 8px; color: #9fb3d4; font-size: 12px; } .ct-pages { display: flex; gap: 4px; }
.ct-prof { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; }
.ct-p-top { display: flex; gap: 12px; align-items: flex-start; } .ct-p-name { flex: 1; min-width: 0; } .ct-p-name h2 { margin: 2px 0 0; font-size: 19px; font-weight: 800; color: #fff; } .ct-p-name p { margin: 2px 0 0; font-size: 12.5px; color: #9fb3d4; }
.ct-p-av { display: flex; flex-direction: column; align-items: center; gap: 3px; }
.ct-big-av { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; overflow: hidden; font-size: 17px; font-weight: 800; background: #e8eef8; color: #13213a; }
.ct-photo { font-size: 11px; color: #8cc0ff; cursor: pointer; } .ct-photo input { display: none; }
.ct-p-sec { display: flex; justify-content: space-between; align-items: center; margin-top: 2px; } .ct-p-sec b { font-size: 12.5px; color: #fff; text-transform: uppercase; letter-spacing: .03em; }
.ct-dl { display: grid; grid-template-columns: 90px 1fr; gap: 3px 10px; margin: 0; font-size: 12.5px; } .ct-dl dt { color: #9fb3d4; font-size: 11px; font-weight: 700; text-transform: uppercase; } .ct-dl dd { margin: 0; color: #fff; overflow-wrap: anywhere; }
.ct-chan { display: grid; grid-template-columns: repeat(6, 1fr); gap: 5px; } .ct-chan .cx-btn { padding: 6px 4px; font-size: 11.5px; justify-content: center; }
.cx-btn.navy { background: #0d2244; border-color: #2a4a7a; color: #fff; } .ct-li { font: 800 11px Arial, sans-serif; background: #0a66c2; color: #fff; border-radius: 3px; padding: 0 3px; }
.ct-soc, .ct-co { margin: 0; font-size: 12px; color: #9fb3d4; }
.ct-dates { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 8px 0; border-top: 1px solid var(--cx-line); border-bottom: 1px solid var(--cx-line); }
.ct-dates span { display: block; font-size: 10.5px; font-weight: 700; color: #9fb3d4; text-transform: uppercase; } .ct-dates b { font-size: 13px; color: #fff; }
.ct-hist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; color: #dbe5f5; } .ct-hist b { color: #fff; }
.ct-hist.all { max-height: 52vh; overflow: auto; } .ct-hist.all li { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; padding: 6px 0; border-bottom: 1px solid var(--cx-line); } .ct-hist.all small { margin-left: auto; color: #9fb3d4; }
.ct-p-btns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: auto; } .ct-p-btns .cx-btn { justify-content: center; }
.ct-notice { margin: 0; padding: 6px 10px; border-radius: 8px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 12.5px; }
.cx-link { background: none; border: 0; padding: 0; color: #8cc0ff; font: 600 12px 'Inter', sans-serif; cursor: pointer; display: inline-flex; gap: 4px; align-items: center; }
.ct-pop-bg { position: fixed; inset: 0; z-index: 1200; display: grid; place-items: center; background: rgba(3, 10, 24, .7); }
.ct-pop { position: relative; width: min(560px, 94vw); max-height: 92vh; overflow: auto; display: flex; flex-direction: column; gap: 9px; padding: 18px; }
.ct-pop h3 { margin: 0 0 4px; display: flex; gap: 8px; align-items: center; color: #fff; font-size: 17px; } .ct-pop label { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; font-weight: 700; color: var(--cx-gold); }
.ct-form { width: min(760px, 96vw); } .ct-histpop { width: min(860px, 96vw); }
.ct-f2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .ct-f3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.ct-segpick { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px 10px; margin: 0; padding: 8px 10px; border: 1px solid var(--cx-line); border-radius: 10px; } .ct-segpick legend { font-size: 11.5px; font-weight: 700; color: var(--cx-gold); padding: 0 4px; }
.ct-segpick label { flex-direction: row; align-items: center; gap: 6px; font-weight: 500; color: #dbe5f5; }
.ct-extra { display: flex; flex-direction: column; gap: 5px; } .ct-extra > span { font-size: 11.5px; font-weight: 700; color: var(--cx-gold); }
.ct-chk { flex-direction: row !important; align-items: center; gap: 8px; color: #dbe5f5 !important; padding-top: 16px; }
.ct-ferr { margin: 0; font-size: 12.5px; } .ct-pop-btns { display: flex; justify-content: flex-end; gap: 8px; } .ct-pop-x { position: absolute; top: 12px; right: 12px; }
.ct-log { display: grid; grid-template-columns: 110px 140px 140px 1fr 140px auto; gap: 6px; } .ct-log .cx-input { height: 32px; font-size: 12.5px; padding: 4px 8px; }
.ct-co-h { color: #fff; font-size: 13px; } .ct-co-list { list-style: none; margin: 0; padding: 0; max-height: 200px; overflow: auto; } .ct-co-list li { display: flex; gap: 8px; align-items: baseline; padding: 6px 4px; border-bottom: 1px solid var(--cx-line); color: #dbe5f5; font-size: 12.5px; cursor: pointer; } .ct-co-list small { margin-left: auto; color: #9fb3d4; }
@media (max-width: 1500px) { .ct-filters { grid-template-columns: 1fr repeat(3, 130px); } .ct-grid { grid-template-columns: 200px minmax(0, 1fr) minmax(340px, 1fr); } .ct-chan { grid-template-columns: repeat(3, 1fr); } }
@media (max-width: 1100px) { .ct-grid { grid-template-columns: 1fr; height: auto; } .ct-kpis { grid-template-columns: 1fr 1fr; } .ct-log { grid-template-columns: 1fr 1fr; } }
</style>
