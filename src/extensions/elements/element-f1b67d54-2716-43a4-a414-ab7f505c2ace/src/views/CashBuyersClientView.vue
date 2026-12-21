<template>
  <div class="cx-page cb">
    <div class="cb-grid">
      <div class="cb-left">
        <div class="cx-panel cx-titlebar">
          <span class="cx-title-ico"><HhIcon name="users" /></span>
          <div><h1>Cash Buyers</h1><p>Buyer intelligence &amp; relationship management.</p></div>
          <div class="cx-title-actions">
            <button class="cx-btn gold" :disabled="busy" @click="addBuyer"><HhIcon name="plus" /> Add Buyer</button>
            <button class="cx-btn" @click="go('/cash-buyers?classic=1')"><HhIcon name="upload" /> Import Buyers</button>
            <button class="cx-btn" @click="go('/county-data')"><HhIcon name="target" /> Find New Buyers</button>
            <button class="cx-btn" @click="go('/settings')"><HhIcon name="settings" /> Buyer Settings</button>
          </div>
        </div>

        <label class="cx-panel cb-search"><HhIcon name="search" /><input v-model="q" placeholder="Search buyers, companies, ZIP codes, criteria, or notes…  Try: cash buyers for a 3 bed in 32210 under $150k" @keyup.enter="hawkSearch" /><button class="cx-btn sm" @click="hawkSearch"><HhIcon name="sparkles" /> HawkAI Search</button></label>

        <div v-if="ai" class="cx-panel cb-ai">
          <div class="cb-ai-head"><b><HhIcon name="sparkles" /> HawkAI found {{ ai.rows.length }} buyer{{ ai.rows.length === 1 ? '' : 's' }} for “{{ ai.query }}”</b>
            <span class="cb-ai-btns"><button class="cx-btn sm" :disabled="!ai.rows.length" @click="picked = [...new Set([...picked, ...ai.rows.map(r => r.b.id)])]; notice = ai.rows.length + ' buyer(s) selected – choose the property on the right and send.'"><HhIcon name="userCheck" /> Select All Results</button><button class="cx-btn sm" @click="go('/hawkai?q=' + encodeURIComponent(ai.query))" title="Open the full HawkAI chat with this question"><HhIcon name="message" /> Ask HawkAI Chat</button><button class="cx-btn sm" @click="ai = null"><HhIcon name="x" /> Close</button></span></div>
          <p class="cb-ai-read">Read your search as: {{ ai.read.length ? ai.read.join(' · ') : 'words to match in buyer names, notes and criteria' }}</p>
          <div v-if="ai.rows.length" class="cb-ai-list">
            <div v-for="r in ai.rows.slice(0, 12)" :key="r.b.id" class="cb-ai-row" :class="{ on: picked.includes(r.b.id) }">
              <span class="cb-logo">{{ initials(r.b) }}</span>
              <div class="cb-ai-who"><b>{{ r.b.name }}</b><small>{{ r.b.types || 'Any type' }} · {{ range(r.b) }}{{ r.b.location ? ' · ' + r.b.location : '' }}</small><small class="cb-ai-why">{{ r.why.join(' · ') || 'General match' }}</small></div>
              <span class="cx-chip" :class="r.score >= 70 ? 'green' : r.score >= 40 ? 'yellow' : 'red'">{{ r.score }}% fit</span>
              <button class="cx-btn blue sm" @click="toggle(r.b.id)"><HhIcon :name="picked.includes(r.b.id) ? 'check' : 'send'" /> {{ picked.includes(r.b.id) ? 'Selected' : 'Select' }}</button>
            </div>
            <small v-if="ai.rows.length > 12" class="cx-muted">Showing the best 12. The table below lists all {{ ai.rows.length }}.</small>
          </div>
          <p v-else class="cx-muted">No buyer on file matches all of that. Try fewer words, or a wider price range.</p>
        </div>

        <div class="cb-kpis">
          <div class="cb-kpi green"><HhIcon name="userCheck" :size="30" /><div><strong>{{ verified.length }}</strong><span>Verified Buyers (POF)</span></div></div>
          <div class="cb-kpi gold"><HhIcon name="crown" :size="30" /><div><strong>{{ vip.length }}</strong><span>VIP Buyers <small>(POF + closed with us)</small></span></div></div>
          <div class="cb-kpi blue"><HhIcon name="target" :size="30" /><div><strong>{{ ready.length }}</strong><span>Ready-to-Match Buyers (email on file)</span></div></div>
          <div class="cb-kpi gold"><HhIcon name="handshake" :size="30" /><div><strong>{{ closings.length }}</strong><span>Recent Closings (90 Days) <b class="cx-up">{{ money(closings.reduce((a, d) => a + (Number(d.buyPrice) || 0) + (Number(d.fee) || 0), 0)) }}</b></span></div></div>
        </div>

        <div class="cx-tabs cb-tabs"><button v-for="t in tabs" :key="t.key" :class="{ on: tab === t.key }" @click="t.go ? go(t.go) : (tab = t.key)"><HhIcon :name="t.icon" /> {{ t.label }}</button></div>

        <div class="cb-filters">
          <label><HhIcon name="mapPin" /><select v-model="f.loc"><option value="">Location: All</option><option v-for="l in locations" :key="l">{{ l }}</option></select></label>
          <label><HhIcon name="home" /><select v-model="f.type"><option value="">Property Type: All</option><option v-for="t in types" :key="t.label" :value="t.label">{{ t.label }} ({{ t.n }})</option></select></label>
          <label><HhIcon name="coins" /><input v-model.number="f.price" type="number" placeholder="Fits price ($)" /></label>
          <label title="Read from the buyer's property types and notes"><HhIcon name="target" /><select v-model="f.strat"><option value="">Strategy: All</option><option v-for="s in strategies" :key="s.k" :value="s.k">{{ s.k }} ({{ s.n }})</option></select></label>
          <label><HhIcon name="activity" /><select v-model="f.act"><option value="">Buying Activity: All</option><option value="closed">Closed with us</option><option value="chosen">Chosen on a deal</option><option value="none">No deals yet</option></select></label>
          <label><HhIcon name="shield" /><select v-model="f.pof"><option value="">Proof of Funds: All</option><option value="1">Verified</option><option value="0">Not verified</option></select></label>
          <button class="cx-btn sm" @click="f = { loc: '', type: '', price: '', pof: '', act: '', strat: '' }; q = ''"><HhIcon name="refresh" /> Reset</button>
        </div>

        <div class="cx-panel light cb-table">
          <div class="cx-table-wrap"><table class="cx-table light">
            <thead v-if="tab === 'dir' || tab === 'match'"><tr><th><input type="checkbox" :checked="allChecked" @change="toggleAll" /></th><th>Buyer / Company</th><th>Verification</th><th>Preferred Criteria</th><th>Last Purchase</th><th title="Deals closed ÷ deals they were chosen for">Reliability</th><th>Actions</th></tr></thead>
            <thead v-else><tr><th>Buyer</th><th>Property Types</th><th>Price Range</th><th>ZIP Codes</th><th>Location</th><th>Notes</th></tr></thead>
            <tbody v-if="tab === 'dir' || tab === 'match'">
              <tr v-for="b in pageRows" :key="b.id"><td><input type="checkbox" :checked="picked.includes(b.id)" @change="toggle(b.id)" /></td>
                <td><div class="cb-who"><span class="cb-logo">{{ initials(b) }}</span><div><b>{{ b.name }}</b><small>{{ b.email || b.phone || 'No contact on file' }}</small></div></div></td>
                <td><span class="cx-chip" :class="b.pofVerified ? 'green' : 'yellow'">{{ b.pofVerified ? 'Verified' : 'Pending POF' }}</span></td>
                <td><div class="cb-crit"><HhIcon name="home" /><span>{{ b.types || 'Any type' }}<small>{{ range(b) }}{{ b.location ? ' · ' + b.location : '' }}</small></span></div></td>
                <td class="cb-date"><template v-if="hist(b).last"><b>{{ hist(b).last.address }}</b><small>Closed {{ hist(b).last.closingDate ? day(hist(b).last.closingDate) : '' }}</small></template><span v-else class="cx-muted">None yet</span></td>
                <td><span v-if="hist(b).chosen" class="cx-chip" :class="hist(b).rel >= 80 ? 'green' : hist(b).rel >= 50 ? 'yellow' : 'red'">{{ hist(b).rel }}%</span><span v-else class="cx-muted">—</span></td>
                <td><div class="cb-acts"><button class="cx-btn blue sm" @click="pickOnly(b.id)"><HhIcon name="send" /> Send Deal</button><a class="cx-btn green sm" :class="{ dis: !b.phone }" :href="b.phone ? 'tel:' + b.phone : undefined" title="Call" @click.prevent="dialPhone(b.phone)"><HhIcon name="phone" /></a><button class="cx-btn blue sm" :disabled="!b.phone || busy" @click="textOne(b)" title="Text"><HhIcon name="message" /></button><a class="cx-btn blue sm" :class="{ dis: !b.email }" :href="b.email ? 'mailto:' + b.email : undefined" title="Email"><HhIcon name="mail" /></a></div></td></tr>
              <tr v-if="!pageRows.length"><td colspan="7" class="cx-muted">{{ loaded ? 'No buyers match these filters.' : 'Loading buyers…' }}</td></tr>
            </tbody>
            <tbody v-else><tr v-for="b in pageRows" :key="b.id"><td><b>{{ b.name }}</b></td><td>{{ b.types || 'Any' }}</td><td>{{ range(b) }}</td><td>{{ (b.zips || []).join(', ') || 'Any' }}</td><td>{{ b.location || '—' }}</td><td class="cx-muted">{{ b.notes || '—' }}</td></tr></tbody>
          </table></div>
          <div class="cb-foot"><span>Showing {{ filtered.length ? (page - 1) * per + 1 : 0 }}–{{ Math.min(page * per, filtered.length) }} of {{ filtered.length }} buyers</span>
            <span class="cb-pages"><button class="cx-btn sm" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" /></button><b>{{ page }}</b><button class="cx-btn sm" :disabled="page * per >= filtered.length" @click="page++"><HhIcon name="arrowRight" /></button></span>
            <span class="cb-foot-btns"><button class="cx-btn sm" @click="exportCsv"><HhIcon name="download" /> Export List</button><button class="cx-btn sm" @click="go('/marketing')"><HhIcon name="send" /> Add to Campaign</button><button class="cx-btn gold sm" @click="go(packagePath())"><HhIcon name="layers" /> Create Buyer Package</button></span></div>
        </div>
      </div>

      <div class="cx-panel cb-quick">
        <div class="cb-q-head"><HhIcon name="zap" :size="30" /><div><h2>Quick Match &amp; Send</h2><p>Match a property with qualified buyers and send the deal in minutes.</p></div></div>
        <div class="cb-step"><h4><i>1</i> Select Property</h4>
          <select v-model="dealId" class="cx-input"><option value="">Choose a contracted property…</option><option v-for="d in deals" :key="d.id" :value="d.id">{{ d.address }} – {{ money(d.buyPrice) }}</option></select>
          <div v-if="deal" class="cb-deal"><span><HhIcon name="home" :size="26" /></span><div><b>{{ deal.address }}</b><small>{{ deal.code }} · Price {{ money((Number(deal.buyPrice) || 0) + (Number(deal.fee) || 0)) }}</small><small v-if="deal.arv">ARV {{ money(deal.arv) }}</small></div></div>
          <p v-else-if="!deals.length" class="cx-muted">No contracted properties yet – add one in Contracts.</p>
        </div>
        <div class="cb-step"><h4><i>2</i> Match Buyers <span class="cx-chip green">{{ picked.length }} selected</span></h4>
          <ul class="cb-match"><li v-for="b in matches.slice(0, 6)" :key="b.id"><label><input type="checkbox" :checked="picked.includes(b.id)" @change="toggle(b.id)" /> <b>{{ b.name }}</b></label><span v-if="b.pofVerified" class="cx-chip yellow"><HhIcon name="crown" /> POF</span></li>
            <li v-if="!matches.length" class="cx-muted">No buyers fit this property's price.</li></ul>
          <button v-if="matches.length > 6" class="cx-btn sm" @click="tab = 'match'"><HhIcon name="arrowRight" /> View All {{ matches.length }} Matches</button>
          <button class="cx-btn sm" @click="picked = matches.map(b => b.id)"><HhIcon name="checkSquare" /> Select All Matches</button>
        </div>
        <div class="cb-step"><h4><i>3</i> Deal Package Preview</h4>
          <div class="cb-pkg"><img src="/images/brand/hushhawk-logo.png" alt="HushHawk" /><ul><li><HhIcon name="check" /> Property overview &amp; photos</li><li><HhIcon name="check" /> Financials (ARV, rehab, price)</li><li><HhIcon name="check" /> Title &amp; disclosures</li><li><HhIcon name="check" /> Offer instructions</li></ul></div>
          <button class="cx-btn sm block" @click="go('/document-center')"><HhIcon name="eye" /> Preview Package</button>
        </div>
        <div class="cb-step"><h4><i>4</i> Send &amp; Track</h4>
          <div class="cb-send"><button class="cx-btn green" :disabled="!deal || !picked.length || busy" :title="!deal ? 'Choose a deal first' : !picked.length ? 'Tick at least one buyer first' : ''" @click="sendSms"><HhIcon name="message" /> Send via SMS</button><button class="cx-btn blue" :disabled="!deal || !picked.length || busy" :title="!deal ? 'Choose a deal first' : !picked.length ? 'Tick at least one buyer first' : ''" @click="sendEmail"><HhIcon name="mail" /> Send via Email</button></div>
          <p v-if="notice" class="cb-notice">{{ notice }}</p>
          <div class="cb-track"><b><HhIcon name="barChart" /> Delivery Tracking</b><ul><li><HhIcon name="checkCircle" class="cx-up" /> Deal emails sent: <b>{{ sentCount }}</b></li><li><HhIcon name="clock" /> Last sent: <b>{{ lastSent ? dt(lastSent) : 'Not sent yet' }}</b></li><li><HhIcon name="tag" /> Responses (offers on this deal): <b>{{ deal ? (deal.offers || []).length : 0 }}</b></li></ul><small class="cx-muted">Opens and clicks are tracked once the email service's event webhook is connected.</small></div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { PROPERTY_TYPES, typesInText } from './propertyTypes.js';
import { onLive } from '../live.js';
import { dial } from '../dial.js';
const STRATEGIES = [['Fix & Flip', /flip|rehab|reno|fixer/i], ['Buy & Hold', /hold|rental|landlord|cash ?flow|section ?8/i], ['BRRRR', /brrr/i], ['Wholesale', /wholesal|assign/i], ['Land / Builder', /\bland\b|\blots?\b|vacant|builder|develop|teardown/i], ['Multifamily', /multi|duplex|triplex|quad|apartment/i], ['Short-Term Rental', /airbnb|short[- ]term|str\b/i]];
const strategiesOf = b => { const t = [b.types, b.notes].join(' '); return STRATEGIES.filter(([, re]) => re.test(t)).map(([k]) => k); };
export default {
  name: 'CashBuyersClientView',
  emits: ['navigate'],
  data: () => ({ buyers: [], deals: [], blasts: [], loaded: false, q: '', tab: 'dir', f: { loc: '', type: '', price: '', pof: '', act: '', strat: '' }, page: 1, per: 8, picked: [], dealId: '', notice: '', busy: false, ai: null }),
  computed: {
    tabs() { return [{ key: 'dir', label: `Buyer Directory (${this.buyers.length})`, icon: 'users' }, { key: 'crit', label: 'Buyer Criteria', icon: 'filter' }, { key: 'match', label: this.deal ? `Deal Matches (${this.matches.length})` : 'Deal Matches', icon: 'target' }, { key: 'hist', label: 'Purchase History', icon: 'database', go: '/dispositions' }, { key: 'map', label: 'Buyer Map', icon: 'mapPin', go: '/county-data' }, { key: 'act', label: 'Activity & Follow-Up', icon: 'calendar', go: '/follow-ups' }]; },
    verified() { return this.buyers.filter(b => b.pofVerified); },
    active() { return this.buyers.filter(b => /active/i.test(b.status || 'active')); },
    ready() { return this.buyers.filter(b => b.email); },
    closings() { const since = Date.now() - 90 * 864e5; return this.deals.filter(d => d.milestoneIndex >= 11 && d.buyer && d.buyer !== '—' && (!d.closingDate || new Date(d.closingDate) >= since)); },
    history() {
      const m = {};
      this.deals.filter(d => d.buyer && d.buyer !== '—').forEach(d => { const k = d.buyer.trim().toLowerCase(); const h = (m[k] = m[k] || { chosen: 0, closed: 0, last: null }); h.chosen++; if (d.milestoneIndex >= 11) { h.closed++; if (!h.last || String(d.closingDate || '') > String(h.last.closingDate || '')) h.last = d; } });
      Object.values(m).forEach(h => { h.rel = h.chosen ? Math.round((h.closed / h.chosen) * 100) : 0; });
      return m;
    },
    vip() { return this.buyers.filter(b => b.pofVerified && this.hist(b).closed > 0); },
    locations() { return [...new Set(this.buyers.map(b => b.location).filter(Boolean))]; },
    strategies() { return [...STRATEGIES.map(([k]) => ({ k, n: this.buyers.filter(b => strategiesOf(b).includes(k)).length })), { k: 'Not stated', n: this.buyers.filter(b => !strategiesOf(b).length).length }].filter(s => s.n); },
    types() { return PROPERTY_TYPES.map(t => ({ label: t.label, n: this.buyers.filter(b => typesInText(b.types).includes(t.label)).length })); },
    filtered() {
      const q = this.ai ? '' : this.q.trim().toLowerCase(), f = this.f;
      const base = this.ai ? this.ai.rows.map(r => r.b) : (this.tab === 'match' ? this.matches : this.buyers);
      return base.filter(b => (!q || [b.name, b.company, b.email, b.phone, b.location, b.types, b.notes, (b.zips || []).join(' ')].join(' ').toLowerCase().includes(q))
        && (!f.loc || b.location === f.loc) && (!f.type || typesInText(b.types).includes(f.type)) && (!f.strat || (f.strat === 'Not stated' ? !strategiesOf(b).length : strategiesOf(b).includes(f.strat))) && (f.pof === '' || String(+!!b.pofVerified) === f.pof)
        && (!f.act || (f.act === 'closed' ? this.hist(b).closed > 0 : f.act === 'chosen' ? this.hist(b).chosen > 0 : !this.hist(b).chosen))
        && (!f.price || ((!b.min || b.min <= f.price) && (!b.max || b.max >= f.price))));
    },
    pageRows() { return this.filtered.slice((this.page - 1) * this.per, this.page * this.per); },
    allChecked() { return this.pageRows.length && this.pageRows.every(b => this.picked.includes(b.id)); },
    deal() { return this.deals.find(d => d.id === this.dealId) || null; },
    matches() { const d = this.deal; if (!d) return this.buyers; const p = (Number(d.buyPrice) || 0) + (Number(d.fee) || 0); return this.buyers.filter(b => (!b.min || b.min <= p) && (!b.max || b.max >= p)).sort((a, b) => b.pofVerified - a.pofVerified); },
    sentCount() { const a = this.deal && this.deal.address; return this.blasts.filter(i => !a || (i.notes || '').includes(a)).length; },
    lastSent() { const a = this.deal && this.deal.address, l = this.blasts.filter(i => !a || (i.notes || '').includes(a)); return l.length ? l[0].occurred_at : null; }
  },
  watch: { q(v) { this.page = 1; if (this.ai && v.trim() !== this.ai.query) this.ai = null; }, tab() { this.page = 1; }, dealId() { if (this.tab === 'match') this.page = 1; }, f: { deep: true, handler() { this.page = 1; } } },
  async mounted() { this.q = (new URLSearchParams(window.location.search).get('q') || '').slice(0, 120); await this.load(); this.stopLive = onLive(() => this.load()); },
  beforeUnmount() { if (this.stopLive) this.stopLive(); },
  methods: {
    dialPhone(phone) { if (phone) dial(phone); },
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [b, d, i] = await Promise.all([J('/api/v1/cash-buyers'), J('/api/v1/deal-funnel'), J('/api/v1/interactions')]);
      if (!b && this.loaded) return;
      this.buyers = (b && b.buyers) || [];
      this.deals = ((d && d.milestones) || []).flatMap(m => m.deals || []).filter(x => x.milestoneIndex >= 4);
      this.blasts = ((i && i.interactions) || []).filter(x => /^Deal blast for /.test(x.notes || ''));
      if (!this.dealId && this.deals.length) this.dealId = this.deals[0].id;
      this.loaded = true;
    },
    go(p) { this.$emit('navigate', p); },
    hist(b) { const k = (n => n && n.trim().toLowerCase()); return this.history[k(b.name)] || this.history[k(b.company)] || { chosen: 0, closed: 0, last: null, rel: 0 }; },
    initials(b) { return String(b.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase(); },
    money(n) { n = Number(n) || 0; if (!n) return '$0'; return n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : '$' + Math.round(n).toLocaleString('en-US'); },
    range(b) { return b.min || b.max ? (b.min ? this.money(b.min) : '$0') + ' – ' + (b.max ? this.money(b.max) : 'any') : 'Any price'; },
    day(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); },
    dt(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); },
    toggle(id) { this.picked = this.picked.includes(id) ? this.picked.filter(x => x !== id) : [...this.picked, id]; },
    pickOnly(id) { this.picked = [id]; this.notice = 'Buyer selected – choose the property on the right and send.'; },
    toggleAll() { const ids = this.pageRows.map(b => b.id); this.picked = this.allChecked ? this.picked.filter(x => !ids.includes(x)) : [...new Set([...this.picked, ...ids])]; },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { const r = await fn(); this.notice = typeof ok === 'function' ? ok(r) : ok; await this.load(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    addBuyer() {
      const name = window.prompt('Buyer or company name:'); if (!name) return;
      const email = window.prompt('Email (optional):', '') || ''; const phone = window.prompt('Phone (optional):', '') || '';
      this.run(() => this.call('/api/v1/cash-buyers', 'POST', { name, email, phone }), name + ' added.');
    },
    textOne(b) { const m = window.prompt('Text to ' + b.name + ':', 'Hi, we have a new off-market deal in Jacksonville. Interested?'); if (!m) return; this.run(() => this.call('/api/v1/outreach-actions/texts/send', 'POST', { recipientPhone: b.phone, contactName: b.name, message: m }), 'Text sent to ' + b.name + '.'); },
    sendEmail() {
      const d = this.deal, ids = this.picked.filter(id => (this.buyers.find(b => b.id === id) || {}).email);
      if (!ids.length) { this.notice = 'None of the selected buyers has an email address.'; return; }
      if (!window.confirm('Email ' + d.address + ' to ' + ids.length + ' buyer(s)?')) return;
      this.run(() => this.call('/api/v1/dispositions/blast', 'POST', { address: d.address, price: (Number(d.buyPrice) || 0) + (Number(d.fee) || 0), fee: d.fee, buyerIds: ids }), r => 'Emails: ' + (r.results || []).filter(x => x.outcome === 'SENT').length + ' sent, ' + (r.results || []).filter(x => x.outcome !== 'SENT').length + ' not sent.');
    },
    sendSms() {
      const d = this.deal, list = this.buyers.filter(b => this.picked.includes(b.id) && b.phone);
      if (!list.length) { this.notice = 'None of the selected buyers has a phone number.'; return; }
      const msg = 'New off-market deal: ' + d.address + ' – $' + ((Number(d.buyPrice) || 0) + (Number(d.fee) || 0)).toLocaleString('en-US') + '. Reply if interested.';
      if (!window.confirm('Text this to ' + list.length + ' buyer(s)?\n\n' + msg)) return;
      this.run(async () => { let ok = 0; for (const b of list) { try { await this.call('/api/v1/outreach-actions/texts/send', 'POST', { recipientPhone: b.phone, contactName: b.name, message: msg }); ok++; } catch (e) { /* counted below */ } } return ok; }, ok => 'Texts sent: ' + ok + ' of ' + list.length + '.');
    },
    hawkSearch() {
      const query = this.q.trim();
      if (!query) { this.notice = 'Type what you are looking for first, for example: cash buyers in 32210 under $150k with proof of funds.'; return; }
      const t = query.toLowerCase(), read = [];
      const num = v => { const m = String(v).replace(/[$,\s]/g, '').match(/^(\d+(?:\.\d+)?)(k|m)?$/i); if (!m) return 0; return Number(m[1]) * (m[2] ? (/m/i.test(m[2]) ? 1e6 : 1e3) : 1); };
      const zips = [...new Set(t.match(/\b3\d{4}\b|\b\d{5}\b/g) || [])];
      if (zips.length) read.push('ZIP ' + zips.join(', '));
      let lo = 0, hi = 0, at = 0;
      const btw = t.match(/(?:between|from)\s*\$?([\d.,]+\s*[km]?)\s*(?:and|to|-)\s*\$?([\d.,]+\s*[km]?)/i);
      if (btw) { lo = num(btw[1]); hi = num(btw[2]); }
      const under = t.match(/(?:under|below|less than|max(?:imum)?|up to|<)\s*\$?([\d.,]+\s*[km]?)/i); if (under) hi = num(under[1]);
      const over = t.match(/(?:over|above|more than|min(?:imum)?|at least|>)\s*\$?([\d.,]+\s*[km]?)/i); if (over) lo = num(over[1]);
      if (!lo && !hi) { const p = t.match(/\$\s*([\d.,]+\s*[km]?)|\b(\d{2,4}(?:\.\d+)?\s*k)\b/i); if (p) at = num(p[1] || p[2]); }
      if (lo || hi) read.push('Price ' + (lo ? this.money(lo) : '$0') + ' – ' + (hi ? this.money(hi) : 'any'));
      if (at) read.push('Price about ' + this.money(at));
      const types = typesInText(query); if (types.length) read.push('Type: ' + types.join(', '));
      const strats = STRATEGIES.filter(([, re]) => re.test(t)).map(([k]) => k); if (strats.length) read.push('Strategy: ' + strats.join(', '));
      const wantPof = /\bpof\b|proof of funds|verified/.test(t); if (wantPof) read.push('Proof of funds verified');
      const wantClosed = /closed with us|repeat|vip|bought before|past buyer/.test(t); if (wantClosed) read.push('Has closed with us');
      const wantEmail = /\bemail\b/.test(t), wantPhone = /\b(text|sms|phone|call)\b/.test(t);
      if (wantEmail) read.push('Has email'); if (wantPhone) read.push('Has phone');
      const loc = this.locations.find(l => t.includes(String(l).toLowerCase())); if (loc) read.push('Location: ' + loc);
      const stop = new Set(['cash', 'buyer', 'buyers', 'for', 'a', 'an', 'the', 'in', 'with', 'and', 'or', 'of', 'who', 'that', 'want', 'wants', 'find', 'me', 'show', 'any', 'all', 'under', 'over', 'between', 'from', 'to', 'below', 'above', 'less', 'more', 'than', 'up', 'at', 'least', 'bed', 'beds', 'bath', 'baths', 'buy', 'buys', 'buying', 'looking', 'deal', 'deals', 'property', 'properties', 'house', 'home', 'homes', 'pof', 'proof', 'funds', 'verified', 'email', 'phone', 'text', 'near', 'around', 'about']);
      const words = t.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !stop.has(w) && !/^\d/.test(w) && !(loc && String(loc).toLowerCase().includes(w)));
      const fits = (b, p) => (!b.min || b.min <= p) && (!b.max || b.max >= p);
      const rows = this.buyers.map(b => {
        let score = 0, max = 0; const why = [], hard = [];
        const text = [b.name, b.company, b.location, b.types, b.notes, (b.zips || []).join(' ')].join(' ').toLowerCase();
        if (zips.length) { max += 30; const z = (b.zips || []).map(String); if (z.some(x => zips.includes(x))) { score += 30; why.push('Buys in ' + zips.filter(x => z.includes(x)).join(', ')); } else if (!z.length) { score += 12; why.push('No ZIP limits on file'); } else hard.push(1); }
        if (lo || hi) { max += 25; const okLo = !hi || !b.min || b.min <= hi, okHi = !lo || !b.max || b.max >= lo; if (okLo && okHi) { score += 25; why.push('Price range ' + this.range(b) + ' fits'); } else hard.push(1); }
        if (at) { max += 25; if (fits(b, at)) { score += 25; why.push('Price range ' + this.range(b) + ' fits'); } else hard.push(1); }
        if (types.length) { max += 20; const bt = typesInText(b.types); if (!bt.length) { score += 8; why.push('Takes any property type'); } else if (types.some(x => bt.includes(x))) { score += 20; why.push('Buys ' + types.filter(x => bt.includes(x)).join(', ')); } else hard.push(1); }
        if (strats.length) { max += 15; const bs = strategiesOf(b); if (strats.some(x => bs.includes(x))) { score += 15; why.push('Strategy: ' + strats.filter(x => bs.includes(x)).join(', ')); } }
        if (wantPof) { max += 20; if (b.pofVerified) { score += 20; why.push('Proof of funds verified'); } else hard.push(1); }
        if (wantClosed) { max += 15; if (this.hist(b).closed) { score += 15; why.push('Closed ' + this.hist(b).closed + ' deal(s) with us'); } else hard.push(1); }
        if (wantEmail) { max += 5; if (b.email) score += 5; else hard.push(1); }
        if (wantPhone) { max += 5; if (b.phone) score += 5; else hard.push(1); }
        if (loc) { max += 15; if (b.location === loc) { score += 15; why.push('Location ' + loc); } else hard.push(1); }
        if (words.length) { max += 20; const hit = words.filter(w => text.includes(w)); if (hit.length) { score += Math.round(20 * hit.length / words.length); why.push('Mentions ' + hit.join(', ')); } else if (max === 20) hard.push(1); }
        if (!max) { max = 1; score = 1; }
        if (b.pofVerified && !wantPof) score += Math.min(5, max * 0.05);
        return { b, score: Math.min(100, Math.round((score / max) * 100)), why, out: hard.length > 0 };
      }).filter(r => !r.out && r.score > 0).sort((a, c) => c.score - a.score || (c.b.pofVerified - a.b.pofVerified));
      this.ai = { query, read, rows };
      this.tab = 'dir'; this.page = 1;
    },
    packagePath() {
      const d = this.deal, qs = [];
      if (d) { qs.push('deal=' + encodeURIComponent(d.id)); if (d.address) qs.push('address=' + encodeURIComponent(d.address)); if (d.propertyId) qs.push('property=' + encodeURIComponent(d.propertyId)); }
      return '/document-center' + (qs.length ? '?' + qs.join('&') : '');
    },
    exportCsv() {
      const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const rows = [['Name', 'Company', 'Email', 'Phone', 'Types', 'Min', 'Max', 'ZIPs', 'POF Verified'], ...this.filtered.map(b => [b.name, b.company, b.email, b.phone, b.types, b.min, b.max, (b.zips || []).join(' '), b.pofVerified ? 'Yes' : 'No'])];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'cash-buyers.csv'; a.click();
    }
  }
};
</script>

<style scoped>
.cb-grid { display: grid; grid-template-columns: 1fr 360px; gap: 12px; align-items: start; }
.cb-left { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.cb-search { display: flex; align-items: center; gap: 10px; padding: 6px 8px 6px 16px; border-color: rgba(110, 170, 240, .55); color: var(--cx-gold); font-size: 18px; }
.cb-search input { flex: 1; height: 38px; border: 0; background: transparent; color: #eef3fb; font: 500 14px 'Inter', sans-serif; outline: none; }
.cb-ai { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-color: rgba(233, 196, 106, .55); }
.cb-ai-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; color: #fff; } .cb-ai-head b { display: flex; align-items: center; gap: 6px; font-size: 14px; } .cb-ai-head .hh-icon { color: var(--cx-gold); }
.cb-ai-btns { display: flex; flex-wrap: wrap; gap: 6px; }
.cb-ai-read { margin: 0; color: var(--cx-sub); font-size: 12.5px; }
.cb-ai-list { display: flex; flex-direction: column; gap: 6px; }
.cb-ai-row { display: grid; grid-template-columns: 34px 1fr auto auto; gap: 10px; align-items: center; padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(130, 170, 230, .25); background: rgba(6, 18, 40, .7); } .cb-ai-row.on { border-color: rgba(47, 212, 122, .6); }
.cb-ai-who b { display: block; color: #fff; font-size: 13px; } .cb-ai-who small { display: block; color: var(--cx-sub); font-size: 11.5px; } .cb-ai-who .cb-ai-why { color: #9fd3ff; }
.cb-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.cb-kpi { display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-radius: 14px; border: 1px solid var(--cx-line); background: linear-gradient(180deg, rgba(16, 36, 70, .95), rgba(8, 20, 42, .95)); }
.cb-kpi strong { display: block; font-size: 28px; font-weight: 800; color: #fff; line-height: 1.1; } .cb-kpi span { font-size: 12.5px; color: var(--cx-sub); } .cb-kpi span b { display: block; }
.cb-kpi.green { border-color: rgba(47, 212, 122, .5); } .cb-kpi.green .hh-icon { color: #5fe59b; }
.cb-kpi.gold { border-color: rgba(233, 196, 106, .55); } .cb-kpi.gold .hh-icon { color: var(--cx-gold); }
.cb-kpi.blue { border-color: rgba(110, 170, 240, .55); } .cb-kpi.blue .hh-icon { color: #8cc0ff; }
.cb-tabs { margin: 0; }
.cb-filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(165px, 1fr)); gap: 8px; }
.cb-filters label { display: flex; align-items: center; gap: 8px; padding: 0 10px; border-radius: 10px; border: 1px solid rgba(130, 170, 230, .3); background: rgba(6, 18, 40, .9); color: var(--cx-gold); }
.cb-filters select, .cb-filters input { flex: 1; min-width: 0; height: 36px; border: 0; background: transparent; color: #eef3fb; font: 500 12.5px 'Inter', sans-serif; outline: none; } .cb-filters option { color: #111; }
.cb-table { padding: 0; overflow: hidden; }
.cb-who { display: flex; gap: 10px; align-items: center; } .cb-who b { display: block; font-size: 13px; color: #0c1a33; } .cb-who small { color: #4a5a75; font-size: 11.5px; }
.cb-logo { flex: none; width: 34px; height: 34px; border-radius: 9px; display: grid; place-items: center; font-weight: 800; font-size: 12px; color: #e9c46a; background: linear-gradient(145deg, #12305e, #0a1d3c); }
.cb-crit { display: flex; gap: 6px; align-items: flex-start; color: #1d5ead; } .cb-crit span { color: #13213a; font-size: 12.5px; } .cb-crit small { display: block; color: #4a5a75; font-size: 11.5px; }
.cb-date { font-size: 12px; } .cb-date b { display: block; font-size: 12px; } .cb-date small { display: block; color: #5b6b86; }
.cb-acts { display: grid; grid-template-columns: repeat(3, 30px); gap: 4px; width: max-content; } .cb-acts .cx-btn { white-space: nowrap; justify-content: center; padding: 5px 0; } .cb-acts > :first-child { grid-column: 1 / -1; padding: 5px 8px; }
.cb-who { min-width: 0; } .cb-who > div { min-width: 0; } .cb-left .cx-table th, .cb-left .cx-table td { padding-left: 6px; padding-right: 6px; } .cb-left .cx-table th { white-space: normal; } .cb-who small { display: block; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cb-acts .dis { opacity: .4; pointer-events: none; }
.cb-foot { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 10px 14px; color: #4a5a75; font-size: 12.5px; }
.cb-pages { display: flex; gap: 6px; align-items: center; } .cb-pages b { display: grid; place-items: center; width: 28px; height: 26px; border-radius: 7px; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; }
.cb-foot-btns { margin-left: auto; display: flex; gap: 6px; }
.cb-quick { position: sticky; top: 10px; display: flex; flex-direction: column; gap: 12px; border-color: rgba(233, 196, 106, .55); }
.cb-q-head { display: flex; gap: 12px; align-items: flex-start; color: var(--cx-gold); } .cb-q-head h2 { margin: 0; font-family: 'Inter', Arial, sans-serif; font-weight: 800; letter-spacing: -.01em; font-size: 24px; color: #fff; } .cb-q-head p { margin: 2px 0 0; font-size: 12.5px; color: var(--cx-sub); }
.cb-step { padding: 12px; border-radius: 12px; background: #f7f9fd; color: #13213a; display: flex; flex-direction: column; gap: 8px; }
.cb-step h4 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: 15px; color: #0c1a33; } .cb-step h4 .cx-chip { margin-left: auto; }
.cb-step h4 i { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; font-style: normal; font-size: 12px; font-weight: 800; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; }
.cb-step .cx-input { background: #fff; color: #13213a; border-color: #c9d5e8; }
.cb-deal { display: flex; gap: 10px; align-items: center; } .cb-deal > span { width: 64px; height: 48px; border-radius: 8px; display: grid; place-items: center; background: linear-gradient(145deg, #dfe8f6, #c4d3ea); color: #2c4c7c; }
.cb-deal b { display: block; font-size: 14px; } .cb-deal small { display: block; color: #4a5a75; font-size: 12px; }
.cb-match { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; max-height: 160px; overflow: auto; }
.cb-match li { display: flex; align-items: center; justify-content: space-between; font-size: 13px; } .cb-match label { display: flex; gap: 6px; align-items: center; cursor: pointer; }
.cb-pkg { display: flex; gap: 10px; align-items: center; } .cb-pkg img { width: 110px; padding: 10px 6px; border-radius: 8px; background: #0a1a36; }
.cb-pkg ul { list-style: none; margin: 0; padding: 0; font-size: 12px; display: flex; flex-direction: column; gap: 3px; } .cb-pkg .hh-icon { color: #1d9a55; }
.cb-send { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.cb-notice { margin: 0; font-size: 12.5px; color: #6b4f0e; background: #fff6dc; border: 1px solid #ecd28f; border-radius: 8px; padding: 6px 8px; }
.cb-track { padding: 8px 10px; border-radius: 10px; background: #fff; border: 1px solid #d6e0ee; font-size: 12.5px; } .cb-track > b { display: flex; gap: 6px; align-items: center; margin-bottom: 4px; } .cb-track ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
@media (max-width: 1300px) { .cb-grid { grid-template-columns: 1fr; } .cb-quick { position: static; } .cb-kpis { grid-template-columns: 1fr 1fr; } }
</style>
