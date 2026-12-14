<template>
  <div class="cx-page an">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="barChart" /></span>
      <div><h1>Analytics</h1><p>Executive performance · profitability · source quality · pipeline</p></div>
      <div class="cx-title-actions">
        <label class="an-f"><HhIcon name="calendar" /> Date Range<select v-model="range" class="cx-input"><option value="ytd">Year to date</option><option value="12">Last 12 months</option><option value="6">Last 6 months</option><option value="3">Last 3 months</option></select></label>
        <label class="an-f"><HhIcon name="landmark" /> County<select v-model="county" class="cx-input"><option value="">All Counties</option><option v-for="c in countyNames" :key="c">{{ c }}</option></select></label>
        <label class="an-f"><HhIcon name="mapPin" /> Market<select v-model="market" class="cx-input"><option value="">All Markets</option><option v-for="m in markets" :key="m">{{ m }}</option></select></label>
        <label class="an-toggle" title="Hides business, team and automated contacts"><input v-model="realOnly" type="checkbox" /> Sellers only</label>
        <button class="cx-btn" @click="exportCsv"><HhIcon name="download" /> Export</button>
      </div>
    </div>

    <div class="an-kpis">
      <div v-for="k in kpis" :key="k.l" class="cx-panel an-kpi" :class="k.c"><HhIcon :name="k.i" :size="30" /><div><span>{{ k.l }}</span><strong>{{ k.v }}</strong><small>{{ k.s }}</small></div></div>
    </div>

    <div class="cx-panel an-exec">
      <div class="an-goal">
        <div class="an-ring" :style="{ '--p': goalPct }"><b>{{ goal ? goalPct + '%' : '—' }}</b></div>
        <div><span>Annual Goal Progress</span><strong>{{ closedYtd.length }} <small>of</small> <input v-model.number="goalInput" type="number" min="1" class="an-goal-in" placeholder="goal" :title="goalNote || 'Closed-deal goal for this year, shared with the team'" @change="saveGoal" /></strong><small>Closed deals in {{ new Date().getFullYear() }}</small></div>
      </div>
      <div class="an-exec-title"><HhIcon name="pen" :size="22" /><div><b>Executive Summary</b><small>Key operational &amp; profitability metrics</small></div></div>
      <div v-for="m in execStrip" :key="m.l" class="an-exec-m"><HhIcon :name="m.i" :size="24" /><div><span>{{ m.l }}</span><strong>{{ m.v }}</strong><small>{{ m.s }}</small></div></div>
    </div>

    <div class="an-row">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="barChart" /></span><div><h3>{{ monthView === 'goal' ? 'Monthly Closed Deals: Actual vs. Goal' : 'Monthly Leads vs. Under Contract' }}</h3></div>
        <div class="cx-head-right"><select v-model="monthView" class="cx-input an-mini"><option value="leads">Leads vs. contract</option><option value="goal">Closed vs. goal</option></select></div></div>
        <div v-if="monthView === 'goal'" class="an-chart"><div v-for="m in closedMonths" :key="m.k" class="an-col"><div class="an-bars"><i :style="{ height: (m.n / maxC) * 100 + '%' }"><em v-if="m.n">{{ m.n }}</em></i><i class="y" :style="{ height: (monthlyGoal / maxC) * 100 + '%' }"></i></div><small>{{ m.l }}</small></div></div>
        <p v-if="monthView === 'goal' && !goal" class="cx-muted an-note">Set the annual goal above to draw the monthly target (goal ÷ 12).</p>
        <div v-if="monthView !== 'goal'" class="an-chart"><div v-for="m in months" :key="m.k" class="an-col"><div class="an-bars"><i :style="{ height: (m.leads / maxM) * 100 + '%' }"><em v-if="m.leads">{{ m.leads }}</em></i><i class="g" :style="{ height: (m.uc / maxM) * 100 + '%' }"></i></div><small>{{ m.l }}</small></div></div>
        <div v-if="monthView === 'goal'" class="an-legend"><span><i></i> Actual (closed deals)</span><span><i class="y"></i> Goal (monthly target {{ monthlyGoal ? monthlyGoal.toFixed(1) : '—' }})</span></div>
        <div v-else class="an-legend"><span><i></i> Leads</span><span><i class="g"></i> Under contract</span></div></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="filter" /></span><div><h3>Lead-to-Contract-to-Close Funnel</h3></div></div>
        <div class="an-funnel"><div v-for="(f, i) in funnel" :key="f.label" class="an-f" :style="{ width: 100 - i * 7 + '%' }"><b>{{ f.value }}</b><span>{{ f.label }}</span></div></div>
        <div class="an-rates"><span>Lead → Contract <b>{{ pct(stage(3), stage(0)) }}</b></span><span>Contract → Close <b>{{ pct(stage(5), stage(3)) }}</b></span><span class="hi">Overall <b>{{ pct(stage(5), stage(0)) }}</b></span></div></div>
    </div>

    <div class="an-row3">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="barChart" /></span><div><h3>Quarterly Performance: Revenue</h3><p>{{ new Date().getFullYear() }} · by closing date</p></div></div>
        <div class="an-chart an-q"><div v-for="q in quarters" :key="q.l" class="an-col"><div class="an-bars"><i :style="{ height: (q.actual / maxQ) * 100 + '%' }"><em v-if="q.actual">{{ short(q.actual) }}</em></i><i class="y" :style="{ height: (q.proj / maxQ) * 100 + '%' }"><em v-if="q.proj">{{ short(q.proj) }}</em></i></div><small>{{ q.l }}</small></div></div>
        <div class="an-legend"><span><i></i> Actual (closed)</span><span><i class="y"></i> Projected (pipeline)</span></div>
        <p v-if="!quarters.some(q => q.actual || q.proj)" class="cx-muted an-note">No assignment fees with a closing date this year yet. Add fees and closing dates in Contracts.</p></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="mapPin" /></span><div><h3>County / Market Performance</h3><p>By {{ areaBy === 'county' ? 'county' : 'city' }} on each lead and contract</p></div><div class="cx-head-right"><select v-model="areaBy" class="cx-input an-mini"><option value="county">By county</option><option value="city">By city</option></select></div></div>
        <table class="cx-table light"><thead><tr><th>{{ areaBy === 'county' ? 'County' : 'Market' }}</th><th>Leads</th><th>Contracts</th><th>Closed</th><th>Revenue</th><th>Conv.</th></tr></thead>
          <tbody><tr v-for="z in areas" :key="z.k"><td><b>{{ z.k }}</b></td><td>{{ z.n }}</td><td>{{ z.uc }}</td><td>{{ z.closed }}</td><td>{{ money(z.rev) }}</td><td>{{ pct(z.uc, z.n) }}</td></tr><tr v-if="!areas.length"><td colspan="6" class="cx-muted">No leads with a {{ areaBy }} yet.</td></tr></tbody></table></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="layers" /></span><div><h3>Pillar / Signal Performance</h3><p>Deals on properties that carry the signal</p></div></div>
        <table class="cx-table light"><thead><tr><th>Signal</th><th>Records</th><th>Leads</th><th>Closed</th><th title="Closed deals ÷ leads">Close rate</th><th title="(Closed fees − spend) ÷ spend">ROI</th></tr></thead>
          <tbody><tr v-for="p in signalRows" :key="p.code"><td><b>{{ p.name }}</b></td><td>{{ p.count }} <small class="cx-muted">{{ pct(p.count, pillarTotal) }}</small></td><td>{{ p.leads }}</td><td>{{ p.closed }}</td><td>{{ p.leads ? pct(p.closed, p.leads) : '—' }}</td><td :title="p.cost ? money(p.cost) + ' spent, ' + money(p.rev) + ' earned' : 'Add an expense with this signal as its campaign to see ROI'">{{ roiText(p.rev, p.cost) }}</td></tr><tr v-if="!pillars.length"><td colspan="6" class="cx-muted">No county signals recorded yet.</td></tr></tbody>
          <tfoot v-if="pillars.length"><tr><td>Total</td><td>{{ pillarTotal }}</td><td colspan="4" class="cx-muted">A deal with two signals counts under both.</td></tr></tfoot></table>
        <button class="cx-btn sm an-more" @click="go('/county-data')">County Data <HhIcon name="arrowRight" /></button></div>
    </div>

    <div class="an-row3">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="megaphone" /></span><div><h3>Marketing Source Performance</h3><p>Cost comes from expenses whose campaign or category names the source</p></div></div>
        <table class="cx-table light"><thead><tr><th>Source</th><th>Leads</th><th>Contracts</th><th>Conv.</th><th>Cost</th><th title="Cost ÷ closed deals">CAC</th><th title="Closed fees − cost, for sources with a recorded cost">Profit</th></tr></thead>
          <tbody><tr v-for="s in sources" :key="s.k"><td><b>{{ s.k }}</b></td><td>{{ s.n }}</td><td>{{ s.uc }}</td><td>{{ pct(s.uc, s.n) }}</td><td>{{ s.cost ? money(s.cost) : '—' }}</td><td>{{ s.cost && s.closed ? money(Math.round(s.cost / s.closed)) : '—' }}</td><td :class="!s.cost ? '' : s.profit > 0 ? 'cx-up' : s.profit < 0 ? 'cx-down' : ''" :title="s.rev && !s.cost ? money(s.rev) + ' in closed fees; record what this source cost to see profit' : ''">{{ s.cost ? signed(s.profit) : '—' }}</td></tr></tbody>
          <tfoot><tr><td>Total</td><td>{{ leads.length }}</td><td>{{ sumS('uc') }}</td><td>{{ pct(sumS('uc'), leads.length) }}</td><td>{{ sumS('cost') ? money(sumS('cost')) : '—' }}</td><td>{{ sumS('cost') && sumS('closed') ? money(Math.round(sumS('cost') / sumS('closed'))) : '—' }}</td><td>{{ sumS('cost') ? signed(sources.filter(x => x.cost).reduce((a, x) => a + x.profit, 0)) : '—' }}</td></tr></tfoot></table>
        <p v-if="unmatchedCost" class="cx-muted an-note">{{ money(unmatchedCost) }} of marketing spend names no source, so it is not in this table.</p></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="activity" /></span><div><h3>Lead Status Mix</h3></div></div>
        <div class="an-mix"><div class="an-donut" :style="{ background: donut }"><strong>{{ leads.length }}</strong><small>Leads</small></div>
          <ul><li v-for="(s, i) in statuses" :key="s.k"><i :style="{ background: colors[i % colors.length] }"></i>{{ s.k }}<b>{{ s.n }}</b><small>{{ pct(s.n, leads.length) }}</small></li></ul></div></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3>Team Performance</h3></div></div>
        <table class="cx-table light"><thead><tr><th>Member</th><th>Leads</th><th>Tasks done</th><th>Open</th></tr></thead>
          <tbody><tr v-for="(t, i) in team" :key="t.who"><td><span class="an-rank">{{ i + 1 }}</span> {{ t.who }}</td><td>{{ t.leads }}</td><td>{{ t.done }}</td><td>{{ t.open }}</td></tr><tr v-if="!team.length"><td colspan="4" class="cx-muted">No assigned work yet.</td></tr></tbody></table></div>
    </div>

    <div class="an-row">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="pieChart" /></span><div><h3>Revenue Mix (by contract type)</h3></div></div>
        <div class="an-mix"><div class="an-donut" :style="{ background: mixDonut }"><strong>{{ money(mixTotal) }}</strong><small>{{ mixByFee ? 'Fees' : 'Contract value' }}</small></div>
          <ul><li v-for="(m, i) in mix" :key="m.k"><i :style="{ background: colors[i % colors.length] }"></i>{{ m.k }}<b>{{ money(m.v) }}</b><small>{{ pct(m.v, mixTotal) }}</small></li><li v-if="!mix.length" class="cx-muted">No contracts yet.</li></ul></div></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="target" /></span><div><h3>Forecast &amp; Pipeline Confidence</h3></div></div>
        <div class="an-fc">
          <div><HhIcon name="calendarCheck" :size="30" /><span>Forecastable deals</span><strong>{{ pct(deals.filter(d => d.closingDate).length, deals.length) }}</strong><small>{{ deals.filter(d => d.closingDate).length }} of {{ deals.length }} have a closing date</small></div>
          <div><HhIcon name="layers" :size="30" /><span>Pipeline Coverage</span><strong>{{ goal ? ((closedYtd.length + openDeals.length) / goal).toFixed(1) + '×' : '—' }}</strong><small>{{ goal ? '(closed ' + closedYtd.length + ' + open ' + openDeals.length + ') ÷ goal ' + goal : 'Set an annual goal above' }}</small></div>
        </div></div>
    </div>

    <div class="an-row an-pl">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="dollar" /></span><div><h3>Profit &amp; EBITDA ({{ new Date().getFullYear() }})</h3></div></div>
        <div class="an-plk"><div><span>Closed fee revenue</span><strong>{{ money(revYtd) }}</strong><small>{{ closedYtd.length }} closed deal(s)</small></div><div><span>Expenses</span><strong>{{ expErr ? '—' : money(expTotal) }}</strong><small>{{ money(expMarketing) }} marketing</small></div>
          <div class="hi"><span>EBITDA</span><strong :class="revYtd - expTotal < 0 ? 'neg' : ''">{{ expErr ? '—' : money(revYtd - expTotal) }}</strong><small>revenue − expenses entered</small></div><div><span>Margin</span><strong>{{ expErr || !revYtd ? '—' : Math.round(((revYtd - expTotal) / revYtd) * 100) + '%' }}</strong><small>of closed fees</small></div></div>
        <p class="cx-muted an-note">{{ expErr || 'EBITDA here is closed assignment fees minus the expenses recorded on the right (before interest, taxes, depreciation and amortization).' }}</p></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="receipt" /></span><div><h3>Company Expenses</h3></div><div class="cx-head-right"><button class="cx-btn sm gold" :disabled="!!expErr && !expErr.includes('Could not')" @click="ef = ef ? null : newExpense()"><HhIcon :name="ef ? 'x' : 'plus'" /> {{ ef ? 'Cancel' : 'Add Expense' }}</button></div></div>
        <form v-if="ef" class="an-ef" @submit.prevent="addExpense"><input v-model="ef.spentOn" type="date" class="cx-input" required /><select v-model="ef.category" class="cx-input"><option v-for="c in expCats" :key="c">{{ c }}</option></select><input v-model="ef.amount" class="cx-input" inputmode="decimal" placeholder="Amount $" required /><input v-model="ef.source" class="cx-input" placeholder="Campaign / source" /><input v-model="ef.vendor" class="cx-input" placeholder="Vendor" /><button class="cx-btn gold sm" :disabled="expBusy"><HhIcon name="save" /> Save</button></form>
        <table class="cx-table light an-exp"><thead><tr><th>Date</th><th>Category</th><th>Source / Vendor</th><th>Amount</th><th></th></tr></thead>
          <tbody><tr v-for="x in expenses.slice(0, 6)" :key="x.id"><td>{{ x.spentOn }}</td><td>{{ x.category }}</td><td>{{ [x.source, x.vendor].filter(Boolean).join(' · ') || '—' }}</td><td>{{ money(x.amount) }}</td><td><button class="cx-btn sm" :disabled="expBusy" title="Delete" @click="delExpense(x)"><HhIcon name="trash" /></button></td></tr>
            <tr v-if="!expenses.length"><td colspan="5" class="cx-muted">{{ expErr || 'No expenses recorded this year. Add marketing spend, payroll, software and other costs to see EBITDA.' }}</td></tr></tbody></table>
        <p v-if="expenses.length > 6" class="cx-muted an-note">{{ expenses.length - 6 }} more this year. Export CSV includes them all.</p></div>
    </div>

    <div class="an-row">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="coins" /></span><div><h3>Deals &amp; Pipeline</h3></div></div>
        <table class="cx-table light"><thead><tr><th>Deal</th><th>Status</th><th>Purchase</th><th>Assignment Fee</th><th>Closing</th></tr></thead>
          <tbody><tr v-for="d in deals" :key="d.id"><td><b>{{ d.address }}</b><small class="an-sub">{{ d.code }}</small></td><td><span class="cx-chip green">{{ d.status }}</span></td><td>{{ money(d.buyPrice) }}</td><td>{{ d.fee ? money(d.fee) : '—' }}</td><td>{{ d.closingDate || 'Not set' }}</td></tr><tr v-if="!deals.length"><td colspan="5" class="cx-muted">No deals yet.</td></tr></tbody></table></div>
      <div class="cx-panel an-ai"><div class="cx-head"><span class="cx-ico"><HhIcon name="sparkles" /></span><div><h3>HawkAI™ Insight</h3><p>Bottlenecks &amp; recommended actions</p></div></div>
        <ul class="an-ins"><li v-for="r in insights" :key="r.t"><HhIcon :name="r.i" :class="r.c" :size="20" /><div><b>{{ r.t }}</b><small>{{ r.s }}</small></div><button class="cx-btn sm gold" @click="go(r.to)">Take Action <HhIcon name="arrowRight" /></button></li></ul></div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'AnalyticsClientView',
  emits: ['navigate'],
  data: () => ({ allLeads: [], tasks: [], allDeals: [], funnel: [], kp: {}, range: 'ytd', market: '', county: '', areaBy: 'county', monthView: 'goal', realOnly: true, pillars: [], goalNote: '', expenses: [], allExpenses: [], expErr: '', ef: null, expBusy: false, goal: Number(localStorage.getItem('hh_annual_goal')) || 0, goalInput: Number(localStorage.getItem('hh_annual_goal')) || null, colors: ['#1d5ead', '#d6a446', '#1d9a55', '#7d55d8', '#d9473f', '#0f9bb5'] }),
  computed: {
    rangeMonths() { return this.range === 'ytd' ? new Date().getMonth() + 1 : Number(this.range); },
    leads() { const from = new Date(); from.setMonth(from.getMonth() - this.rangeMonths + 1, 1); from.setHours(0, 0, 0, 0); return this.allLeads.filter(l => (!this.realOnly || !l.leadKind || ['SELLER', 'NEEDS_REVIEW'].includes(l.leadKind)) && (!this.market || l.city === this.market) && (!this.county || this.cty(l.county) === this.county) && (!l.date || new Date(l.date + 'T00:00:00') >= from)); },
    isUC() { return l => /contract|closed|won/i.test(l.status); },
    kpis() {
      const proj = this.openDeals.reduce((a, d) => a + (Number(d.fee) || 0), 0), rev = this.revYtd, exp = this.expTotal, total = rev + proj, noExp = !!this.expErr;
      return [{ l: 'Realized Net Profit', v: noExp ? this.money(rev) : this.money(rev - exp), s: noExp ? 'closed fees (expenses not loaded)' : 'closed fees − expenses', i: 'dollar', c: 'hi' },
        { l: 'Projected Profit', v: this.money(proj), s: 'fees on ' + this.openDeals.length + ' open deal(s)', i: 'trendingUp' },
        { l: 'Revenue Total', v: this.money(total), s: 'actual + projected', i: 'coins' },
        { l: 'Expenses Total', v: noExp ? '—' : this.money(exp), s: noExp ? 'needs server update' : this.expenses.length + ' expense(s) this year', i: 'receipt' },
        { l: 'EBITDA Margin', v: noExp || !rev ? '—' : Math.round(((rev - exp) / rev) * 100) + '%', s: 'net profit ÷ closed revenue', i: 'pieChart' },
        { l: 'Leads', v: this.leads.length, s: 'in the selected range', i: 'inbox' }];
    },
    markets() { return [...new Set([...this.allLeads.map(l => l.city), ...this.allDeals.map(d => d.city)].filter(Boolean))].sort(); },
    countyNames() { return [...new Set([...this.allLeads, ...this.allDeals].map(x => this.cty(x.county)).filter(Boolean))].sort(); },
    deals() { return this.allDeals.filter(d => (!this.market || d.city === this.market) && (!this.county || this.cty(d.county) === this.county)); },
    monthlyGoal() { return this.goal ? this.goal / 12 : 0; },
    closedMonths() {
      const out = [], y = new Date().getFullYear();
      for (let i = 0; i < 12; i++) { const k = y + '-' + String(i + 1).padStart(2, '0'); out.push({ k, l: new Date(y, i, 1).toLocaleDateString('en-US', { month: 'short' }), n: this.closedYtd.filter(d => String(d.closingDate || '').startsWith(k)).length }); }
      return out;
    },
    maxC() { return Math.max(1, this.monthlyGoal, ...this.closedMonths.map(m => m.n)); },
    months() {
      const out = [], now = new Date();
      for (let i = this.rangeMonths - 1; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1), k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), L = this.leads.filter(l => (l.date || '').startsWith(k)); out.push({ k, l: d.toLocaleDateString('en-US', { month: 'short' }), leads: L.length, uc: L.filter(this.isUC).length }); }
      return out;
    },
    isClosed() { return d => /closed|funded|disburs/i.test(d.status || ''); },
    expCats: () => ['Marketing', 'Direct Mail', 'Skip Tracing', 'Payroll', 'Commissions', 'Software', 'Office', 'Travel', 'Legal & Title', 'Other'],
    expTotal() { return this.expenses.reduce((a, x) => a + (Number(x.amount) || 0), 0); },
    expMarketing() { return this.expenses.filter(x => /marketing|mail|skip/i.test(x.category)).reduce((a, x) => a + (Number(x.amount) || 0), 0); },
    revYtd() { return this.closedYtd.reduce((a, d) => a + (Number(d.fee) || 0), 0); },
    closedYtd() { const y = String(new Date().getFullYear()); return this.deals.filter(d => this.isClosed(d) && (!d.closingDate || String(d.closingDate).includes(y))); },
    openDeals() { return this.deals.filter(d => !this.isClosed(d)); },
    goalPct() { return this.goal ? Math.min(100, Math.round((this.closedYtd.length / this.goal) * 100)) : 0; },
    execStrip() {
      const withFee = this.deals.filter(d => Number(d.fee) > 0), avgFee = withFee.length ? withFee.reduce((a, d) => a + Number(d.fee), 0) / withFee.length : 0;
      return [{ l: 'Closed Deals', v: this.closedYtd.length, s: 'this year', i: 'handshake' }, { l: 'Avg. Assignment Fee', v: avgFee ? this.money(Math.round(avgFee)) : '—', s: withFee.length + ' deal(s) with a fee', i: 'tag' },
        { l: 'Avg. Days to Close', v: this.kp.dispoSpeedDays == null ? '—' : this.kp.dispoSpeedDays, s: 'contract to close', i: 'calendar' },
        { l: 'Cost per Closed Deal', v: this.expErr || !this.closedYtd.length ? '—' : this.money(Math.round(this.expTotal / this.closedYtd.length)), s: 'expenses ÷ closed deals', i: 'coins' },
        { l: 'Lead → Close Rate', v: this.pct(this.closedYtd.length, this.leads.length), s: 'closed ÷ leads in range', i: 'target' }];
    },
    quarters() {
      const y = new Date().getFullYear(), q = [1, 2, 3, 4].map(n => ({ l: 'Q' + n, actual: 0, proj: 0 }));
      this.deals.forEach(d => { const dt = d.closingDate && new Date(d.closingDate); if (!dt || isNaN(dt) || dt.getFullYear() !== y) return; const i = Math.floor(dt.getMonth() / 3), f = Number(d.fee) || 0; if (this.isClosed(d)) q[i].actual += f; else q[i].proj += f; });
      return q;
    },
    maxQ() { return Math.max(1, ...this.quarters.map(q => Math.max(q.actual, q.proj))); },
    areas() {
      const m = {}, g = k => (m[k] = m[k] || { k, n: 0, uc: 0, closed: 0, rev: 0 });
      this.leads.forEach(l => { const k = this.areaBy === 'county' ? this.cty(l.county) : l.city || l.zip; if (!k) return; g(k).n++; if (this.isUC(l)) g(k).uc++; });
      this.deals.forEach(d => { const k = this.areaBy === 'county' ? this.cty(d.county) : d.city || d.zip; if (!k || !this.isClosed(d)) return; g(k).closed++; g(k).rev += Number(d.fee) || 0; });
      return Object.values(m).sort((a, b) => b.rev - a.rev || b.n - a.n).slice(0, 8);
    },
    pillarTotal() { return this.pillars.reduce((a, p) => a + (Number(p.count) || 0), 0); },
    mixByFee() { return this.deals.some(d => Number(d.fee) > 0); },
    mix() { const m = {}; this.deals.forEach(d => { const k = d.type || 'Other', v = this.mixByFee ? Number(d.fee) || 0 : Number(d.buyPrice) || 0; m[k] = (m[k] || 0) + v; }); return Object.entries(m).map(([k, v]) => ({ k, v })).filter(x => x.v > 0).sort((a, b) => b.v - a.v); },
    mixTotal() { return this.mix.reduce((a, m) => a + m.v, 0); },
    mixDonut() { let a = 0; const t = this.mixTotal || 1; return 'radial-gradient(closest-side, #fff 64%, transparent 66% 100%), conic-gradient(' + (this.mix.map((s, i) => { const b = a + (s.v / t) * 100, seg = this.colors[i % this.colors.length] + ' ' + a + '% ' + b + '%'; a = b; return seg; }).join(', ') || '#e3e9f3 0 100%') + ')'; },
    maxM() { return Math.max(1, ...this.months.map(m => m.leads)); },
    sources() {
      const m = {}, g = k => (m[k] = m[k] || { k, n: 0, worked: 0, uc: 0, closed: 0, rev: 0, cost: 0, profit: 0 });
      this.leads.forEach(l => { const x = g(l.source || 'Unknown'); x.n++; if (!/^new$/i.test(l.status)) x.worked++; if (this.isUC(l)) x.uc++; });
      this.closedRange.forEach(d => { if (!d.leadSource) return; const x = g(d.leadSource); x.closed++; x.rev += Number(d.fee) || 0; });
      if (!this.market && !this.county) this.spendRange.forEach(e => { const k = this.sourceOfSpend(e, Object.keys(m)); if (k) m[k].cost += Number(e.amount) || 0; });
      return Object.values(m).map(x => ({ ...x, profit: x.rev - x.cost })).sort((a, b) => b.n - a.n);
    },
    rangeFrom() { const d = new Date(); d.setMonth(d.getMonth() - this.rangeMonths + 1, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'; },
    closedRange() { return this.deals.filter(d => this.isClosed(d) && (!d.closingDate || d.closingDate >= this.rangeFrom)); },
    spendRange() { return this.allExpenses.filter(e => e.spentOn >= this.rangeFrom); },
    unmatchedCost() { if (this.market || this.county) return 0; const names = this.sources.map(s => s.k); return this.spendRange.filter(e => /marketing|mail|advert/i.test(e.category) && !this.sourceOfSpend(e, names)).reduce((a, e) => a + (Number(e.amount) || 0), 0); },
    signalRows() {
      return this.pillars.map(p => {
        const has = x => (x.signals || []).includes(p.code), won = this.closedRange.filter(has);
        const cost = this.market || this.county ? 0 : this.spendRange.filter(e => this.mentions(e.source, p.name) || String(e.source || '').toUpperCase().split(/[^A-Z]+/).includes(p.code)).reduce((a, e) => a + (Number(e.amount) || 0), 0);
        return { ...p, leads: this.leads.filter(has).length, closed: won.length, rev: won.reduce((a, d) => a + (Number(d.fee) || 0), 0), cost };
      });
    },
    statuses() { const m = {}; this.leads.forEach(l => { m[l.status || 'Unknown'] = (m[l.status || 'Unknown'] || 0) + 1; }); return Object.entries(m).map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n); },
    donut() { let a = 0; const t = this.leads.length || 1; return 'radial-gradient(closest-side, #fff 64%, transparent 66% 100%), conic-gradient(' + (this.statuses.map((s, i) => { const b = a + (s.n / t) * 100, seg = this.colors[i % this.colors.length] + ' ' + a + '% ' + b + '%'; a = b; return seg; }).join(', ') || '#e3e9f3 0 100%') + ')'; },
    team() { const m = {}; const g = w => (m[w] = m[w] || { who: w, leads: 0, done: 0, open: 0 }); this.leads.forEach(l => { if (l.assignee) g(l.assignee).leads++; }); this.tasks.forEach(t => { if (t.assignee) { if (t.done) g(t.assignee).done++; else g(t.assignee).open++; } }); return Object.values(m).sort((a, b) => b.done + b.leads - (a.done + a.leads)); },
    insights() {
      const r = [], L = this.leads, fresh = L.filter(l => /^new$/i.test(l.status)).length;
      if (fresh) r.push({ i: 'alert', c: 'cx-down', t: fresh + ' leads still marked New', s: 'Nobody has contacted them yet. Work them from Seller Leads.', to: '/seller-leads' });
      const top = this.sources[0]; if (top && L.length && top.n / L.length > 0.5) r.push({ i: 'alert', c: 'cx-down', t: 'Source concentration', s: top.k + ' brings ' + this.pct(top.n, L.length) + ' of leads. Add other channels.', to: '/marketing' });
      const unassigned = L.filter(l => !l.assignee).length; if (unassigned) r.push({ i: 'info', c: 'cx-blue', t: unassigned + ' leads with no owner', s: 'Assign them so follow-up is tracked.', to: '/seller-leads' });
      if (this.deals.some(d => !d.closingDate)) r.push({ i: 'trendingUp', c: 'cx-up', t: 'Set closing dates', s: 'Deals without a closing date cannot be forecast.', to: '/contracts' });
      return r.slice(0, 4);
    }
  },
  async mounted() {
    this.loadTeamGoal();
    this.loadExpenses();
    const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [l, t, c, a, o] = await Promise.all([J('/api/v1/seller-leads'), J('/api/v1/tasks'), J('/api/v1/contracts'), J('/api/v1/analytics'), J('/api/v1/dashboard/overview')]);
    this.pillars = (o && o.liveData && o.liveData.byPillar) || [];
    this.allLeads = (l && l.leads) || []; this.tasks = (t && t.tasks) || []; this.allDeals = (c && c.contracts) || []; this.funnel = (a && a.funnel) || []; this.kp = (a && a.kpis) || {};
  },
  methods: {
    cty(v) { return String(v || '').replace(/\s+county$/i, '').trim().replace(/^saint /i, 'St. ').replace(/^st /i, 'St. '); },
    sumS(k) { return this.sources.reduce((a, s) => a + s[k], 0); },
    signed(v) { return v < 0 ? '-' + this.money(-v) : this.money(v); },
    roiText(rev, cost) { return cost ? Math.round(((rev - cost) / cost) * 100) + '%' : '—'; },
    mentions(text, name) { const t = String(text || '').toLowerCase().trim(), n = String(name || '').toLowerCase().trim(); return Boolean(t && n && (t.includes(n) || (t.length > 3 && n.includes(t)))); },
    // The source an expense belongs to: the campaign it names, else Direct Mail spend goes to the direct mail source.
    sourceOfSpend(e, names) { return names.find(n => this.mentions(e.source, n)) || (/direct mail/i.test(e.category) ? names.find(n => /direct mail|mailer/i.test(n)) : '') || ''; },
    go(p) { this.$emit('navigate', p); },
    async loadExpenses() {
      const y = String(new Date().getFullYear()), back = new Date(); back.setMonth(back.getMonth() - 12, 1); // 12 months back covers every date range on the page
      const r = await fetch('/api/v1/company-expenses?from=' + back.toISOString().slice(0, 10)).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      if (r && r.ok) { this.allExpenses = j.expenses || []; this.expenses = this.allExpenses.filter(e => e.spentOn.startsWith(y)); this.expErr = ''; } else this.expErr = r && r.status === 503 ? (j.error || 'Expenses need the latest server update.') : r && r.status === 404 ? 'Expenses need the latest server update to be deployed.' : 'Could not load expenses.';
    },
    newExpense() { const d = new Date(); return { spentOn: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), category: 'Marketing', amount: '', source: '', vendor: '' }; },
    async addExpense() {
      this.expBusy = true;
      try { const r = await fetch('/api/v1/company-expenses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.ef) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); this.ef = null; await this.loadExpenses(); } catch (e) { window.alert('Expense not saved: ' + e.message); }
      this.expBusy = false;
    },
    async delExpense(x) {
      if (!window.confirm('Delete the ' + x.category + ' expense of ' + this.money(x.amount) + ' on ' + x.spentOn + '?')) return;
      this.expBusy = true;
      try { const r = await fetch('/api/v1/company-expenses/' + x.id, { method: 'DELETE' }); if (!r.ok) throw new Error('HTTP ' + r.status); await this.loadExpenses(); } catch (e) { window.alert('Not deleted: ' + e.message); }
      this.expBusy = false;
    },
    async loadTeamGoal() { const r = await fetch('/api/v1/team-goal').then(x => (x.ok ? x.json() : null)).catch(() => null); if (r && r.goal && r.goal.deals && r.goal.year === new Date().getFullYear()) { this.goal = r.goal.deals; this.goalInput = r.goal.deals; localStorage.setItem('hh_annual_goal', String(r.goal.deals)); } },
    async putTeamGoal(g) { const r = await fetch('/api/v1/team-goal', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ year: new Date().getFullYear(), deals: g }) }).catch(() => null); const j = r ? await r.json().catch(() => ({})) : {}; return r && r.ok ? '' : (j.error || 'The shared goal is not on the server yet'); },
    async saveGoal() { const g = Math.max(0, Math.round(Number(this.goalInput) || 0)); this.goal = g; if (g) localStorage.setItem('hh_annual_goal', String(g)); else localStorage.removeItem('hh_annual_goal'); if (g) { const err = await this.putTeamGoal(g); this.goalNote = err ? err + ' – saved on this computer only.' : 'Shared with the whole team.'; } },
    short(v) { return v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + v; },
    stage(i) { return this.funnel[i] ? this.funnel[i].value : 0; },
    pct(a, b) { return b ? ((a / b) * 100).toFixed(1).replace(/\.0$/, '') + '%' : '0%'; },
    money(v) { v = Number(v) || 0; return v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : '$' + v.toLocaleString('en-US'); },
    exportCsv() {
      const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const rows = [['Source', 'Leads', 'Contacted or later', 'Under contract', 'Closed', 'Revenue', 'Cost', 'Profit'], ...this.sources.map(s => [s.k, s.n, s.worked, s.uc, s.closed, s.rev, s.cost, s.profit]), [], ['Signal', 'Records', 'Leads', 'Closed', 'Revenue', 'Spend'], ...this.signalRows.map(p => [p.name, p.count, p.leads, p.closed, p.rev, p.cost]), [], ['Month', 'Leads', 'Under contract'], ...this.months.map(m => [m.k, m.leads, m.uc]), [], ['Expense date', 'Category', 'Source', 'Vendor', 'Amount'], ...this.expenses.map(x => [x.spentOn, x.category, x.source, x.vendor, x.amount]), [], ['Closed fee revenue YTD', this.revYtd], ['Expenses YTD', this.expTotal], ['EBITDA YTD', this.revYtd - this.expTotal]];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'hushhawk-analytics.csv'; a.click();
    }
  }
};
</script>

<style scoped>
.an-toggle { display: flex; gap: 6px; align-items: center; font-size: 12.5px; color: #dbe5f5; white-space: nowrap; }
.an-kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
.an-kpi { display: flex; gap: 12px; align-items: center; padding: 12px 14px; color: var(--cx-gold); } .an-kpi span { display: block; font-size: 13px; font-weight: 700; color: #fff; } .an-kpi strong { display: block; font-size: 26px; font-weight: 800; color: #fff; line-height: 1.15; } .an-kpi small { font-size: 11px; color: var(--cx-sub); } .an-kpi.hi { border-color: #e9c46a; }
.an-row { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 12px; align-items: start; }
.an-row3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: start; }
.an-chart { display: flex; gap: 6px; align-items: flex-end; height: 200px; padding: 6px 4px 0; border-bottom: 1px solid #d6e0ee; }
.an-col { flex: 1; height: 100%; display: flex; flex-direction: column; align-items: center; } .an-bars { flex: 1; width: 100%; display: flex; gap: 3px; align-items: flex-end; justify-content: center; }
.an-bars i { position: relative; width: 42%; min-height: 2px; border-radius: 5px 5px 0 0; background: linear-gradient(180deg, #2f7fd6, #1a5aa8); } .an-bars i.g { background: linear-gradient(180deg, #2fd47a, #1d9a55); }
.an-bars em { position: absolute; top: -18px; left: 50%; transform: translateX(-50%); font: 700 11px 'Inter', sans-serif; color: #0c1a33; font-style: normal; }
.an-col small { padding: 4px 0; font-size: 11px; color: #4a5a75; }
.an-legend { display: flex; gap: 16px; justify-content: center; margin-top: 8px; font-size: 12px; color: #33445e; } .an-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; background: #1d5ead; vertical-align: middle; } .an-legend i.g { background: #1d9a55; }
.an-funnel { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.an-f { display: flex; gap: 10px; justify-content: center; align-items: baseline; padding: 7px 10px; border-radius: 8px; background: linear-gradient(180deg, #17407a, #0e2c58); color: #fff; box-sizing: border-box; } .an-f b { font-size: 18px; color: var(--cx-gold); } .an-f span { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.an-f:last-child { background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; } .an-f:last-child b { color: #1b1408; }
.an-rates { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 10px; } .an-rates span { padding: 8px; border-radius: 9px; border: 1px solid #d6e0ee; text-align: center; font-size: 12px; color: #33445e; } .an-rates b { display: block; font-size: 20px; color: #0c1a33; } .an-rates .hi { background: #fff6dc; border-color: #e9c46a; }
.cx-table tfoot td { font-weight: 800; background: #fff6dc; color: #0c1a33; }
.an-mix { display: flex; gap: 14px; align-items: center; } .an-donut { flex: none; width: 140px; height: 140px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; } .an-donut strong { font-size: 26px; color: #0c1a33; } .an-donut small { font-size: 11px; color: #5b6b86; }
.an-mix ul { list-style: none; margin: 0; padding: 0; flex: 1; display: flex; flex-direction: column; gap: 6px; } .an-mix li { display: flex; gap: 8px; align-items: center; font-size: 12.5px; color: #13213a; } .an-mix li i { width: 10px; height: 10px; border-radius: 3px; } .an-mix li b { margin-left: auto; } .an-mix li small { width: 44px; text-align: right; color: #5b6b86; }
.an-rank { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; font-size: 11px; font-weight: 800; margin-right: 4px; }
.an-sub { display: block; font-size: 11px; color: #5b6b86; }
.an-ai { border-color: rgba(233, 196, 106, .55); }
.an-ins { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; } .an-ins li { display: flex; gap: 10px; align-items: center; padding: 8px 10px; border-radius: 10px; background: rgba(255, 255, 255, .04); border: 1px solid var(--cx-line); }
.an-ins div { flex: 1; min-width: 0; } .an-ins b { display: block; font-size: 13px; color: #fff; } .an-ins small { font-size: 11.5px; color: var(--cx-sub); } .an-ins .cx-blue { color: #6fb2ff; } .an-ins .cx-btn { white-space: nowrap; }
@media (max-width: 1700px) { .an-kpis { grid-template-columns: repeat(3, 1fr); } .an-row3 { grid-template-columns: 1fr 1fr; } .an-row3 > :last-child { grid-column: 1 / -1; } .cx-title-actions { flex-wrap: wrap; } }

.an-exec { display: grid; grid-template-columns: auto auto repeat(4, minmax(0, 1fr)); gap: 0; align-items: center; padding: 10px 6px; }
.an-exec > * { padding: 0 14px; border-left: 1px solid rgba(233, 196, 106, .25); } .an-exec > :first-child { border-left: 0; }
.an-goal { display: flex; gap: 12px; align-items: center; padding: 8px 14px !important; border-radius: 12px; border: 1px solid rgba(233, 196, 106, .55) !important; background: rgba(233, 196, 106, .06); margin-right: 8px; }
.an-goal span, .an-exec-m span { display: block; font-size: 12.5px; color: #dbe5f5; font-weight: 600; } .an-goal strong, .an-exec-m strong { display: flex; gap: 6px; align-items: baseline; font-size: 24px; font-weight: 800; color: #fff; line-height: 1.15; } .an-goal strong small { font-size: 13px; color: var(--cx-sub); }
.an-goal > div > small, .an-exec-m small { display: block; font-size: 11.5px; color: var(--cx-sub); }
.an-goal-in { width: 64px; padding: 2px 6px; font-size: 20px; font-weight: 800; border-radius: 6px; border: 1px solid rgba(233, 196, 106, .55); background: rgba(8, 22, 46, .8); color: #fff; }
.an-ring { --p: 0; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; background: radial-gradient(closest-side, #0b1d3d 74%, transparent 76%), conic-gradient(var(--cx-gold) calc(var(--p) * 1%), rgba(255, 255, 255, .12) 0); } .an-ring b { color: #fff; font-size: 15px; }
.an-exec-title { display: flex; gap: 10px; align-items: center; color: var(--cx-gold); } .an-exec-title b { display: block; color: #fff; font-size: 15px; } .an-exec-title small { color: var(--cx-sub); font-size: 11.5px; }
.an-exec-m { display: flex; gap: 10px; align-items: center; color: var(--cx-gold); min-width: 0; }
.an-q .an-bars i.y { background: linear-gradient(180deg, #f1c75b, #c9971f); } .an-legend i.y { background: #e0b03c; }
.an-note { margin: 6px 0 0; font-size: 12px; }
.an-more { margin-top: 8px; }
.an-fc { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } .an-fc > div { display: flex; flex-direction: column; gap: 2px; padding: 12px; border-radius: 12px; border: 1px solid #dde5f1; background: #f7f9fd; color: #1d5ead; }
.an-fc span { font-size: 13px; font-weight: 700; color: #13213a; margin-top: 6px; } .an-fc strong { font-size: 30px; font-weight: 800; color: #0c1a33; } .an-fc small { font-size: 12px; color: #4a5a75; }
@media (max-width: 1700px) { .an-exec { grid-template-columns: auto repeat(4, minmax(0, 1fr)); } .an-exec-title { display: none; } .an-exec > * { padding: 0 10px; } }
@media (max-width: 1250px) { .an-exec { grid-template-columns: auto repeat(2, minmax(0, 1fr)); row-gap: 12px; } }
.an-plk { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; } .an-plk > div { padding: 10px; border-radius: 10px; border: 1px solid #dde5f1; background: #f7f9fd; min-width: 0; } .an-plk > div.hi { border-color: #d6a446; background: #fff8e6; }
.an-plk span { display: block; font-size: 12px; font-weight: 700; color: #33445e; } .an-plk strong { display: block; font-size: 22px; font-weight: 800; color: #0c1a33; } .an-plk strong.neg { color: #b42318; } .an-plk small { font-size: 11px; color: #5b6b86; }
.an-ef { display: grid; grid-template-columns: 130px 120px 90px 1fr 1fr auto; gap: 6px; margin-bottom: 8px; } .an-ef .cx-input { min-width: 0; padding: 6px 8px; font-size: 12.5px; }
.an-exp td { padding: 6px 8px; } .an-exp td:last-child { width: 40px; }
.an-f { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: #cfd9ea; } .an-f select { height: 34px; width: auto; padding-top: 0; padding-bottom: 0; line-height: 32px; }
.an-mini { height: 30px; font-size: 12px; width: auto; padding-top: 0; padding-bottom: 0; line-height: 28px; }
</style>
