<template>
  <div class="cx-page dealc">
    <div class="cx-panel da-title">
      <span class="da-house"><HhIcon name="home" /></span>
      <div class="da-title-text"><h1>Deal Analyzer</h1><p>Analyze • Calculate • Compare • Profit</p></div>
      <div class="da-divider"></div>
      <div class="da-actions">
        <select v-model="propertyId" class="cx-input da-select" @change="pickProperty"><option value=""><HhIcon name="search" /> Select Property</option><option v-for="p in properties" :key="p.property_id" :value="p.property_id">{{ p.address_line1 || p.crownKey }}</option></select>
        <button class="cx-btn" @click="manual"><HhIcon name="plus" /> Manual Deal</button>
        <button class="cx-btn" @click="save"><HhIcon name="save" /> Save Scenario</button>
        <button class="cx-btn" @click="exportCsv"><HhIcon name="arrowUpRight" /> Export Analysis</button>
      </div>
    </div>

    <div class="da-kpis">
      <div class="cx-panel da-kpi"><span><HhIcon name="coins" /></span><div><small>Purchase Price</small><b>{{ m(f.purchase) }}</b></div></div>
      <div class="cx-panel da-kpi"><span><HhIcon name="home" /></span><div><small>After Repair Value</small><b>{{ m(f.arv) }}</b></div></div>
      <div class="cx-panel da-kpi"><span><HhIcon name="wrench" /></span><div><small>Estimated Repairs</small><b>{{ m(f.repairs) }}</b></div></div>
      <div class="cx-panel da-kpi"><span><HhIcon name="target" /></span><div><small>Selected Strategy</small><b>{{ strategy }}</b></div></div>
      <div class="cx-panel da-kpi hot"><span><HhIcon name="signal" /></span><div><small>Projected Net Profit</small><b :class="selectedResult.value > 0 ? 'cx-up' : 'cx-down'">{{ selectedResult.label }}</b></div></div>
    </div>

    <div class="da-strats">
      <button v-for="s in strategies.filter(x => !x.extra || showMore)" :key="s.name" :class="{ on: strategy === s.name || (s.more && showMore) }" :title="s.more ? 'More strategies: Wholetail, Novation' : ''" @click="s.more ? (showMore = !showMore) : (strategy = s.name)"><HhIcon :name="s.icon" /> {{ s.name }}</button>
    </div>

    <div class="cx-row da-main">
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="settings" /></span><div><h3>Property &amp; Deal Inputs</h3></div></div>
        <div class="da-prop">
          <div class="da-photo"><HhIcon v-if="!photoUrl" name="home" :size="34" /><img v-if="photoUrl" :src="photoUrl" alt=""></div>
          <ul><li><HhIcon name="mapPin" /> {{ prop.address || 'Enter a deal' }}</li><li><HhIcon name="bed" /> {{ prop.beds || '—' }} Beds</li><li><HhIcon name="bath" /> {{ prop.baths || '—' }} Baths</li><li><HhIcon name="ruler" /> {{ prop.sqft ? prop.sqft.toLocaleString() + ' Sq Ft' : '— Sq Ft' }}</li></ul>
        </div>
        <ul class="da-inputs">
          <li><span>Purchase Price</span><input type="number" v-model.number="f.purchase" placeholder="0" /></li>
          <li><span>After Repair Value (ARV)</span><input type="number" v-model.number="f.arv" placeholder="0" /></li>
          <li><span>Estimated Repairs</span><input type="number" v-model.number="f.repairs" placeholder="0" /></li>
          <li><span>Closing &amp; Selling Costs <i title="Title, agent and transfer costs when you buy and sell"><HhIcon name="info" :size="12" /></i></span><input type="number" v-model.number="f.closing" placeholder="0" /></li>
          <li><span>Financing &amp; Holding Costs <i title="Loan points, interest, insurance, utilities while you hold"><HhIcon name="info" :size="12" /></i></span><input type="number" v-model.number="f.holding" placeholder="0" /></li>
          <li v-if="strategy === 'Wholesale'"><span>Assignment Fee</span><input type="number" v-model.number="f.fee" placeholder="0" /></li>
          <li v-if="strategy === 'Owner Finance'"><span>Down Payment to Seller</span><input type="number" v-model.number="f.down" placeholder="0" /></li>
          <li v-if="strategy === 'Owner Finance'"><span>Seller Note Rate (%)</span><input type="number" step="0.1" v-model.number="f.rate" placeholder="0" /></li>
          <li v-if="strategy === 'Owner Finance'"><span>Note Term (years)</span><input type="number" v-model.number="f.term" placeholder="30" /></li>
          <li v-if="strategy === 'Subject-To'"><span>Existing Loan Balance</span><input type="number" v-model.number="f.balance" placeholder="0" /></li>
          <li v-if="strategy === 'Subject-To'"><span>Existing Monthly Payment (PITI)</span><input type="number" v-model.number="f.payment" placeholder="0" /></li>
          <li v-if="strategy === 'Subject-To'"><span>Arrears to Reinstate</span><input type="number" v-model.number="f.arrears" placeholder="0" /></li>
          <li v-if="['Rental', 'BRRRR', 'DSCR', 'Owner Finance', 'Subject-To'].includes(strategy)"><span>Monthly Rent</span><input type="number" v-model.number="f.rent" placeholder="0" /></li>
          <li v-if="['Rental', 'BRRRR', 'DSCR', 'Owner Finance', 'Subject-To'].includes(strategy)"><span>Monthly Expenses (tax, ins., HOA)</span><input type="number" v-model.number="f.expenses" placeholder="0" /></li>
        </ul>
        <div class="da-total"><span><HhIcon name="calculator" /> Total Estimated Cost</span><b>{{ m(totalCost) }}</b></div>
      </div>

      <div class="da-midcol">
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="signal" /></span><div><h3>Exit Strategy Comparison</h3></div></div>
          <div class="cx-table-wrap"><table class="cx-table light da-exit">
            <colgroup><col style="width:27%"><col style="width:20%"><col style="width:33%"><col style="width:20%"></colgroup>
            <thead><tr><th>Strategy</th><th>Cash Needed</th><th>Profit / Cash Flow</th><th>Status</th></tr></thead>
            <tbody>
              <tr v-for="r in exits" :key="r.name" :class="{ sel: r.name === strategy || (r.name === 'Buy & Hold' && strategy === 'Rental') }">
                <td><b><HhIcon :name="r.icon" /> {{ r.name }}</b></td><td>{{ r.cash != null ? m(r.cash) : '—' }}</td>
                <td :class="r.value > 0 ? 'cx-up' : 'cx-down'"><b>{{ r.label }}</b><br><small>{{ r.note }}</small></td>
                <td><span class="cx-chip" :class="r.name === strategy || (r.name === 'Buy & Hold' && strategy === 'Rental') ? 'yellow' : r.value > 0 ? 'green' : 'gray'">{{ r.name === strategy || (r.name === 'Buy & Hold' && strategy === 'Rental') ? 'Selected' : r.value > 0 ? 'Viable' : r.value == null ? 'Need inputs' : 'Not viable' }}</span></td>
              </tr>
            </tbody>
          </table></div>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="gavel" /></span><div><h3>Selected Strategy: {{ strategy }} Calculation</h3></div></div>
          <div class="da-calc">
            <ul>
              <li v-for="l in calcLines" :key="l.label"><span>{{ l.label }}</span><b>{{ l.value }}</b></li>
            </ul>
            <div class="da-net"><small>Projected Net Profit<br>(Before Tax)</small><b :class="selectedResult.value > 0 ? 'cx-up' : 'cx-down'">{{ selectedResult.label }}</b></div>
          </div>
        </div>
      </div>

      <div class="da-rightcol">
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="home" /></span><div><h3>Comparable Sales &amp; Rental Comps</h3></div></div>
          <div class="cx-tabs"><button :class="{ on: compTab === 'sales' }" @click="compTab = 'sales'">Sales Comps</button><button :class="{ on: compTab === 'rental' }" @click="compTab = 'rental'">Rental Comps</button></div>
          <template v-if="compTab === 'sales'">
            <div v-if="comps.length" class="cx-table-wrap da-comps"><table class="cx-table light"><thead><tr><th>Address (Nearby)</th><th>Sq Ft</th><th>Sale Price</th><th>$/Sq Ft</th></tr></thead>
              <tbody><tr v-for="c in comps.slice(0, 6)" :key="c.parcelId"><td>{{ c.address }}</td><td>{{ c.sqft ? c.sqft.toLocaleString() : '—' }}</td><td>{{ m(c.soldPrice) }}</td><td>{{ c.pricePerSqft ? '$' + c.pricePerSqft : '—' }}</td></tr>
                <tr v-if="estimate" class="da-avg"><td>ARV estimate ({{ estimate.count }} comps)</td><td></td><td>{{ m(estimate.arv) }}</td><td>{{ estimate.medianPricePerSqft ? '$' + estimate.medianPricePerSqft : '' }}</td></tr></tbody></table></div>
            <div v-else class="cx-empty">{{ compsNote || 'Select a property to load nearby qualified sales.' }}</div>
          </template>
          <div v-else class="cx-empty">Rental comps need a rent data source. Enter the expected monthly rent in the inputs for now.</div>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="target" /></span><div><h3>Sensitivity Analysis <small class="cx-muted">({{ strategy }})</small></h3></div></div>
          <table class="cx-table light"><thead><tr><th>Sale Price (ARV)</th><th>Projected Profit</th></tr></thead>
            <tbody><tr v-for="s in sensitivity" :key="s.arv" :class="{ base: s.base }"><td>{{ m(s.arv) }}{{ s.base ? ' (Base)' : '' }}</td><td :class="s.profit > 0 ? 'cx-up' : 'cx-down'"><b>{{ m(s.profit) }}</b></td></tr></tbody></table>
          <p class="cx-muted"><HhIcon name="info" :size="12" /> Assumes total fixed costs of {{ m(totalCost) }}.</p>
        </div>
      </div>
    </div>

    <div class="cx-panel da-review">
      <img class="da-hawk" src="/images/brand/hushhawk-mark.png" alt="">
      <div class="da-review-title"><h3>HawkAI™ Deal Review</h3><p>Key items to review before moving forward.</p></div>
      <ul class="da-checks"><li v-for="c in review" :key="c"><span class="cx-up"><HhIcon name="check" /></span>{{ c }}</li></ul>
      <div class="da-review-actions">
        <button class="cx-btn" :disabled="!propertyId" :title="propertyId ? '' : 'Choose a property at the top first'" @click="go('/properties')"><HhIcon name="home" /> Open Property</button>
        <button class="cx-btn gold" @click="go('/acquisitions')"><HhIcon name="file" /> Create Offer</button>
        <button class="cx-btn" @click="save"><HhIcon name="save" /> Save Analysis</button>
      </div>
    </div>
    <a class="da-classic" href="/deal-analyzer?classic=1" @click.prevent="go('/deal-analyzer?classic=1')">Open the classic MAO worksheet and one-pager PDF <HhIcon name="arrowRight" /></a>
  </div>
</template>

<script>
import { toCsv, downloadCsv } from '../csv.js';
const EMPTY = () => ({ purchase: null, arv: null, repairs: null, closing: null, holding: null, fee: null, rent: null, expenses: null, down: null, rate: null, term: null, balance: null, payment: null, arrears: null });
const pmt = (principal, ratePct = 7.5, years = 30) => { const r = ratePct / 1200, n = years * 12; if (!(principal > 0) || !(n > 0)) return 0; return r ? principal * r / (1 - Math.pow(1 + r, -n)) : principal / n; };
export default {
  name: 'DealAnalyzerClientView',
  data() {
    return {
      properties: [], propertyId: '', prop: {}, photoUrl: '', f: EMPTY(), strategy: 'Fix & Flip', compTab: 'sales', comps: [], estimate: null, compsNote: '',
      strategies: [{ name: 'Wholesale', icon: 'tag' }, { name: 'Fix & Flip', icon: 'gavel' }, { name: 'Rental', icon: 'home' }, { name: 'BRRRR', icon: 'library' }, { name: 'DSCR', icon: 'signal' }, { name: 'Owner Finance', icon: 'handshake' }, { name: 'Subject-To', icon: 'key' }, { name: 'More', icon: 'grid', more: true }, { name: 'Wholetail', icon: 'tag', extra: true }, { name: 'Novation', icon: 'handshake', extra: true }], showMore: false
    };
  },
  computed: {
    n() { const v = k => Number(this.f[k]) || 0; return { purchase: v('purchase'), arv: v('arv'), repairs: v('repairs'), closing: v('closing'), holding: v('holding'), fee: v('fee'), rent: v('rent'), expenses: v('expenses'), down: v('down'), rate: v('rate'), term: v('term'), balance: v('balance'), payment: v('payment'), arrears: v('arrears') }; },
    totalCost() { const n = this.n; const t = n.purchase + n.repairs + n.closing + n.holding; return t || null; },
    flip() { const n = this.n; return n.arv && this.totalCost ? n.arv - this.totalCost : null; },
    hold() { const n = this.n; if (!n.rent || !n.purchase) return { cash: null, flow: null }; const loan = n.purchase * 0.8; return { cash: n.purchase * 0.2 + n.repairs + n.closing, flow: Math.round(n.rent - n.expenses - pmt(loan)) }; },
    brrrr() { const n = this.n; if (!n.rent || !n.arv || !n.purchase) return { cash: null, flow: null }; const refi = n.arv * 0.75; return { cash: Math.max(0, n.purchase + n.repairs + n.closing + n.holding - refi), flow: Math.round(n.rent - n.expenses - pmt(refi)) }; },
    dscr() { const n = this.n; if (!n.rent || !n.purchase) return null; const debt = pmt(n.purchase * 0.8) + n.expenses; return debt ? Math.round((n.rent / debt) * 100) / 100 : null; },
    ownerFin() { const n = this.n; if (!n.purchase) return { cash: null, flow: null, note: 0, pay: 0 }; const note = Math.max(0, n.purchase - n.down), pay = pmt(note, n.rate, n.term || 30); return { note, pay, cash: n.down + n.repairs + n.closing, flow: n.rent ? Math.round(n.rent - n.expenses - pay) : null }; },
    subTo() { const n = this.n; if (!n.balance) return { cash: null, flow: null, equity: null }; return { cash: Math.max(0, n.purchase - n.balance) + n.arrears + n.repairs + n.closing, flow: n.rent && n.payment ? Math.round(n.rent - n.expenses - n.payment) : null, equity: n.arv ? n.arv - n.balance - n.repairs : null }; },
    exits() {
      const n = this.n;
      return [
        { name: 'Wholesale', icon: 'handshake', cash: n.fee ? Math.round(n.fee * 0.1) : null, value: n.fee || null, label: n.fee ? `${this.m(n.fee)} Profit` : '—', note: '(One-Time, assignment fee)' },
        { name: 'Fix & Flip', icon: 'gavel', cash: this.totalCost, value: this.flip, label: this.flip != null ? `${this.m(this.flip)} Profit` : '—', note: '(One-Time)' },
        { name: 'Buy & Hold', icon: 'home', cash: this.hold.cash, value: this.hold.flow, label: this.hold.flow != null ? `${this.m(this.hold.flow)} / Month` : '—', note: '(Cash Flow, 20% down, 7.5%)' },
        { name: 'BRRRR', icon: 'library', cash: this.brrrr.cash, value: this.brrrr.flow, label: this.brrrr.flow != null ? `${this.m(this.brrrr.flow)} / Month` : '—', note: '(Cash Flow, refi 75% ARV)' },
        { name: 'Owner Finance', icon: 'handshake', cash: this.ownerFin.cash, value: this.ownerFin.flow, label: this.ownerFin.flow != null ? `${this.m(this.ownerFin.flow)} / Month` : '—', note: '(Cash Flow, seller note)' },
        { name: 'Subject-To', icon: 'key', cash: this.subTo.cash, value: this.subTo.flow, label: this.subTo.flow != null ? `${this.m(this.subTo.flow)} / Month` : '—', note: '(Cash Flow, existing loan)' }
      ];
    },
    selectedResult() {
      const s = this.strategy;
      if (s === 'Wholesale') return { value: this.n.fee || null, label: this.n.fee ? this.m(this.n.fee) : '—' };
      if (s === 'Rental') return { value: this.hold.flow, label: this.hold.flow != null ? this.m(this.hold.flow) + '/mo' : '—' };
      if (s === 'BRRRR') return { value: this.brrrr.flow, label: this.brrrr.flow != null ? this.m(this.brrrr.flow) + '/mo' : '—' };
      if (s === 'Owner Finance') return { value: this.ownerFin.flow, label: this.ownerFin.flow != null ? this.m(this.ownerFin.flow) + '/mo' : '—' };
      if (s === 'Subject-To') return { value: this.subTo.flow, label: this.subTo.flow != null ? this.m(this.subTo.flow) + '/mo' : '—' };
      if (s === 'DSCR') return { value: this.dscr ? this.dscr - 1 : null, label: this.dscr ? 'DSCR ' + this.dscr : '—' };
      return { value: this.flip, label: this.flip != null ? this.m(this.flip) : '—' };
    },
    calcLines() {
      const n = this.n, mm = v => (v ? '– ' + this.m(v) : '—');
      if (this.strategy === 'Wholesale') return [{ label: 'Contract Price (Purchase)', value: this.m(n.purchase) }, { label: 'Assignment Fee', value: this.m(n.fee) }, { label: 'Buyer Price (Purchase + Fee)', value: n.purchase && n.fee ? this.m(n.purchase + n.fee) : '—' }, { label: 'Buyer All-In (with Repairs)', value: n.purchase ? this.m(n.purchase + n.fee + n.repairs) : '—' }];
      if (this.strategy === 'Owner Finance') { const o = this.ownerFin; return [{ label: 'Seller Note (Price – Down)', value: this.m(o.note) }, { label: 'Note Payment (' + (n.rate || 0) + '%, ' + (n.term || 30) + ' yrs)', value: o.pay ? '– ' + this.m(Math.round(o.pay)) + '/mo' : '—' }, { label: 'Rent – Expenses', value: n.rent ? this.m(n.rent - n.expenses) + '/mo' : '—' }, { label: 'Cash Required (Down + Repairs + Closing)', value: this.m(o.cash) }]; }
      if (this.strategy === 'Subject-To') { const t = this.subTo; return [{ label: 'Cash to Seller (Price – Loan Balance)', value: n.balance ? this.m(Math.max(0, n.purchase - n.balance)) : '—' }, { label: 'Arrears to Reinstate', value: this.m(n.arrears) }, { label: 'Equity at ARV (after repairs)', value: this.m(t.equity) }, { label: 'Cash Required', value: this.m(t.cash) }]; }
      if (['Rental', 'BRRRR', 'DSCR'].includes(this.strategy)) return [{ label: 'Monthly Rent', value: this.m(n.rent) }, { label: 'Less: Expenses', value: mm(n.expenses) }, { label: 'Less: Mortgage (P&I)', value: n.purchase ? '– ' + this.m(Math.round(pmt(this.strategy === 'BRRRR' ? n.arv * 0.75 : n.purchase * 0.8))) : '—' }, { label: this.strategy === 'DSCR' ? 'Debt Service Coverage' : 'Cash Required', value: this.strategy === 'DSCR' ? (this.dscr || '—') : this.m(this.strategy === 'BRRRR' ? this.brrrr.cash : this.hold.cash) }];
      return [{ label: 'Estimated Sale Price (ARV)', value: this.m(n.arv) }, { label: 'Less: Purchase Price', value: mm(n.purchase) }, { label: 'Less: Repairs (Rehab)', value: mm(n.repairs) }, { label: 'Less: Closing & Selling Costs', value: mm(n.closing) }, { label: 'Less: Financing & Holding Costs', value: mm(n.holding) }];
    },
    sensitivity() { const a = this.n.arv; if (!a) return []; const t = this.totalCost || 0; return [-20000, 0, 20000].map(d => ({ arv: a + d, profit: a + d - t, base: d === 0 })); },
    review() {
      const n = this.n, out = [];
      out.push(this.estimate ? `Verify comparable sales (${this.estimate.count} comps support about ${this.m(this.estimate.arv)}).` : 'Load comparable sales to support the ARV.');
      out.push(n.repairs ? `Confirm repair scope and the ${this.m(n.repairs)} estimate.` : 'Enter a repair estimate after a walkthrough.');
      out.push(n.holding ? `Review financing terms and holding costs (${this.m(n.holding)}).` : 'Add financing and holding costs.');
      return out;
    }
  },
  async mounted() {
    try { const r = await fetch('/api/v1/properties?limit=2000'); this.properties = (await r.json()).properties || []; } catch (e) { this.properties = []; }
    // Opened from a property's "Create Offer": start with that property loaded.
    const pid = new URLSearchParams(window.location.search).get('property');
    if (pid && this.properties.some(p => p.property_id === pid)) { this.propertyId = pid; this.pickProperty(); }
  },
  methods: {
    m(v) { if (v == null || v === '' || !Number.isFinite(Number(v))) return '—'; const x = Math.round(Number(v)); return (x < 0 ? '–$' : '$') + Math.abs(x).toLocaleString('en-US'); },
    go(path) { if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path; },
    manual() { this.propertyId = ''; this.prop = {}; this.photoUrl = ''; this.f = EMPTY(); this.comps = []; this.estimate = null; this.compsNote = ''; },
    async pickProperty() {
      const p = this.properties.find(x => x.property_id === this.propertyId); if (!p) return this.manual();
      const meta = p.metadata || {};
      this.prop = { address: [p.address_line1, p.city].filter(Boolean).join(', '), sqft: Number(meta.living_area_sqft) || null, beds: meta.bedrooms || null, baths: meta.bathrooms || null };
      this.f = EMPTY(); this.comps = []; this.estimate = null; this.compsNote = 'Finding nearby qualified sales…'; this.photoUrl = '';
      try { const r = await fetch(`/api/v1/properties/${p.property_id}/comps`); const j = await r.json(); if (!r.ok) throw new Error(j.error); this.comps = j.comps || []; this.estimate = j.estimate || null; if (this.estimate && !this.f.arv) this.f.arv = this.estimate.arv; this.compsNote = this.comps.length ? '' : (j.reason || 'No qualified nearby sales found.'); }
      catch (e) { this.compsNote = e.message || 'Comps unavailable right now.'; }
      try { const r = await fetch(`/api/v1/properties/${p.property_id}/photos`); const j = await r.json(); const ph = (j.photos || [])[0]; if (ph) { const u = await (await fetch(`/api/v1/properties/${p.property_id}/photos/${ph.id}/download-url`)).json(); this.photoUrl = u.download_url || ''; } } catch (e) { /* no photo */ }
    },
    async save() {
      const body = { address: this.prop.address || 'Manual deal', strategy: this.strategy, propertyId: this.propertyId || null, ...this.n, totalCost: this.totalCost, projected: this.selectedResult.value };
      try { const r = await fetch('/api/v1/deal-analysis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); if (window.showHushHawkToast) window.showHushHawkToast('Scenario saved', `${j.id} saved for ${body.address}.`, 'success'); }
      catch (e) { if (window.showHushHawkToast) window.showHushHawkToast('Not saved', e.message, 'error'); }
    },
    exportCsv() {
      const n = this.n;
      downloadCsv(`deal_analysis_${new Date().toISOString().slice(0, 10)}.csv`, toCsv(['Field', 'Value'], [['Property', this.prop.address || 'Manual deal'], ['Strategy', this.strategy], ['Purchase Price', n.purchase], ['ARV', n.arv], ['Repairs', n.repairs], ['Closing & Selling', n.closing], ['Financing & Holding', n.holding], ['Total Estimated Cost', this.totalCost], ['Projected Result', this.selectedResult.label], ...this.exits.map(e => [e.name, e.label])]));
    }
  }
};
</script>

<style scoped>
.da-title { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 18px; }
.da-house { font-size: 44px; line-height: 1; } .da-title-text h1 { margin: 0; font-size: 30px; font-weight: 800; color: #fff; } .da-title-text p { margin: 0; color: #dbe5f5; font-size: 15px; font-weight: 600; }
.da-divider { width: 2px; align-self: stretch; background: linear-gradient(180deg, transparent, #f1c75b, transparent); }
.da-actions { margin-left: auto; display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.da-select { width: 220px; background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; font-weight: 800; border-color: #f1c75b; }
.da-kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
.da-kpi { display: flex; align-items: center; gap: 12px; padding: 12px 16px; } .da-kpi > span { font-size: 34px; } .da-kpi small { display: block; font-size: 14px; color: #dbe5f5; font-weight: 700; } .da-kpi b { display: block; font-size: 26px; color: #fff; font-weight: 800; }
.da-kpi.hot { border: 2px solid #f1c75b; box-shadow: 0 0 18px rgba(241, 199, 91, .35); }
.da-strats { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 8px; }
.da-strats button { padding: 10px 6px; border-radius: 10px; border: 1px solid #c9d5e8; background: #f7f9fd; color: #0c1a33; font: 800 14px 'Inter', Arial, sans-serif; cursor: pointer; }
.da-strats button.on { background: linear-gradient(180deg, #f8d66c, #dfa835); border-color: #f1c75b; } .da-strats button:disabled { opacity: .6; cursor: not-allowed; }
.da-main { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) minmax(0, 1.15fr); }
.da-prop { display: grid; grid-template-columns: 1.3fr 1fr; gap: 8px; margin-bottom: 10px; }
.da-photo { height: 110px; border-radius: 8px; background: #dfe8f4; display: grid; place-items: center; font-size: 40px; overflow: hidden; } .da-photo img { width: 100%; height: 100%; object-fit: cover; }
.da-prop ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: #13213a; }
.da-inputs { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.da-inputs li { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 13.5px; color: #13213a; }
.da-inputs input { width: 130px; padding: 6px 8px; border-radius: 8px; border: 1px solid #c9d5e8; background: #fff; color: #0c1a33; font-weight: 800; text-align: right; font-size: 14px; }
.da-inputs i { font-style: normal; color: #4a5a75; cursor: help; }
.da-total { display: flex; justify-content: space-between; margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; font-weight: 800; } .da-total b { font-size: 20px; }
.da-midcol, .da-rightcol { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.da-exit { table-layout: fixed; width: 100%; } .da-exit td, .da-exit th { padding: 7px 6px; white-space: normal; overflow: hidden; } .da-exit .cx-chip { max-width: 100%; } .da-exit td b .hh-icon { margin-right: 3px; }
.da-exit tr.sel td { background: #fff4cf !important; } .da-exit small { color: #4a5a75; font-weight: 500; }
.da-calc { display: grid; grid-template-columns: 1.4fr 1fr; gap: 10px; align-items: center; }
.da-calc ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; } .da-calc li { display: flex; justify-content: space-between; font-size: 13px; color: #13213a; }
.da-net { padding: 14px; border-radius: 12px; border: 2px solid #f1c75b; background: #fff4cf; text-align: center; } .da-net small { display: block; font-size: 13px; color: #13213a; font-weight: 700; } .da-net b { font-size: 34px; font-weight: 800; }
.da-comps { max-height: 220px; } .da-avg td { background: #fff4cf !important; font-weight: 800; }
tr.base td { background: #fff4cf !important; }
.da-review { display: grid; grid-template-columns: auto auto 1fr auto; gap: 14px; align-items: center; }
.da-hawk { width: 60px; height: 60px; } .da-review-title h3 { margin: 0; color: #fff; font-size: 20px; } .da-review-title p { margin: 0; color: #dbe5f5; font-size: 13px; }
.da-checks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; } .da-checks li { padding: 5px 10px; border-radius: 8px; background: #f7f9fd; color: #13213a; font-size: 13px; }
.da-review-actions { display: flex; gap: 10px; } .da-review-actions .cx-btn { padding: 12px 16px; font-size: 14px; }
.da-classic { font-size: 12px; color: #9fb2cf; }
.cx-up { color: #1d9a55; } .cx-down { color: #c42e2a; }
@media (max-width: 1700px) { .da-main { grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); } .da-main > :last-child { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } }
@media (max-width: 1400px) { .da-strats { grid-template-columns: repeat(4, minmax(0, 1fr)); } .da-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); } .da-review { grid-template-columns: 1fr; } }
</style>
