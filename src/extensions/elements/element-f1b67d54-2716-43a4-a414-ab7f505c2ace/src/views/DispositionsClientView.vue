<template>
  <div class="cx-page dp">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="tag" /></span>
      <div><h1>Dispositions</h1><p>Sell contracted properties, manage buyer offers, assignments, and closing to maximize profits.</p></div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="go('/contracts')"><HhIcon name="plus" /> Add to Disposition</button>
        <button class="cx-btn" @click="go('/acquisitions')"><HhIcon name="upload" /> Import Deal</button>
        <button class="cx-btn" :disabled="!sel || busy" :title="sel ? 'Email this deal to buyers' : 'Select a deal first'" @click="openBlast"><HhIcon name="megaphone" /> Buyer Blast</button>
        <button class="cx-btn" @click="openSettings"><HhIcon name="settings" /> Disp Settings</button>
      </div>
    </div>

    <div class="cx-panel cx-kpis">
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="home" /></span><div><strong>{{ deals.length }}</strong><span>Active Inventory</span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="users" /></span><div><strong>{{ matched.length }}</strong><span>Matched Buyers <small class="cx-up">of {{ buyers.length }} · {{ verified }} POF</small></span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="file" /></span><div><strong>{{ allOffers.length }}</strong><span>Offers Received <small class="cx-up">{{ allOffers.filter(o => o.status === 'Pending').length }} pending</small></span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="coins" /></span><div><strong>{{ deposits.length }}</strong><span>Deposits Pending</span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="barChart" /></span><div><strong>{{ money(sum(deals, 'fee')) }}</strong><span>Projected Assignment Fees</span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="calendar" /></span><div><strong>{{ closings.length }}</strong><span>Scheduled Closings <small class="cx-down">(Next 30 Days)</small></span></div></div>
    </div>

    <div class="cx-panel">
      <div class="cx-head"><span class="cx-ico"><HhIcon name="target" /></span><div><h3>Disposition Pipeline ({{ deals.length }} Deals)</h3></div></div>
      <div class="dp-pipe">
        <button v-for="(st, i) in stages" :key="st.key" class="dp-stage" :class="{ on: stage === st.key, first: i === 0 }" @click="stage = stage === st.key ? '' : st.key; page = 1">
          <HhIcon :name="st.icon" :size="24" /><span><small>{{ st.label }} ({{ st.items.length }})</small><b>{{ money(sum(st.items, 'buyPrice')) }}</b></span>
          <i v-if="i < stages.length - 1"><HhIcon name="chevronRight" /></i>
        </button>
      </div>
    </div>

    <div class="cx-row dp-main">
      <div class="cx-panel light dp-inv">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="layers" /></span><div><h3>Contract Inventory ({{ list.length }})</h3></div></div>
        <input v-model="q" class="cx-input dp-search" placeholder="Search by address, county, status, or buyer…" />
        <div class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>Property</th><th>Contract</th><th>ARV</th><th>Spread</th><th>Status</th></tr></thead>
          <tbody><tr v-for="d in pageRows" :key="d.id" :class="{ on: sel && sel.id === d.id }" @click="sel = d"><td><b>{{ d.address }}</b><small>{{ d.city || d.code }}</small></td><td>{{ money(d.buyPrice) }}</td><td>{{ d.arv ? money(d.arv) : '—' }}</td><td>{{ d.arv ? money(d.arv - d.buyPrice) : '—' }}</td><td><span class="cx-chip" :class="stageOf(d).cls">{{ stageOf(d).label }}</span></td></tr>
            <tr v-if="!pageRows.length"><td colspan="5" class="cx-muted">{{ loaded ? 'No contracts in this stage.' : 'Loading…' }}</td></tr></tbody></table></div>
        <div class="dp-pager"><span>Showing {{ list.length ? (page - 1) * 5 + 1 : 0 }}–{{ Math.min(page * 5, list.length) }} of {{ list.length }}</span><span><button class="cx-btn sm" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" /></button><button class="cx-btn sm" :disabled="page * 5 >= list.length" @click="page++"><HhIcon name="arrowRight" /></button></span></div>
      </div>

      <div class="cx-panel light dp-deal">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="tag" /></span><div><h3>Selected Deal{{ sel ? ': ' + sel.address : '' }}</h3></div></div>
        <div v-if="!sel" class="cx-empty">Select a contract from the inventory.</div>
        <template v-else>
          <div class="dp-prop"><div class="dp-photo"><HhIcon name="home" :size="36" /></div>
            <div><h4>{{ sel.address }}</h4><p>{{ [sel.city, sel.state, sel.zip].filter(Boolean).join(', ') || 'Jacksonville, FL' }}</p><p class="cx-muted">{{ sel.code }} · {{ sel.type || 'PSA' }}</p>
              <button class="cx-btn gold sm" @click="go(propertyPath(sel))">View in Properties <HhIcon name="arrowUpRight" /></button></div></div>
          <div class="dp-two">
            <div><h5><HhIcon name="coins" /> Deal Financials</h5><dl><dt>Contract Price</dt><dd>{{ money(sel.buyPrice) }}</dd><dt>Asking Price</dt><dd>{{ money(sel.buyPrice + sel.fee) }}</dd><dt>Assignment Spread</dt><dd class="cx-up">{{ money(sel.fee) }}</dd><dt>Best Offer</dt><dd>{{ bestOffer ? money(bestOffer.amount) : 'None yet' }}</dd><dt>Buyer</dt><dd class="dp-buyer">{{ sel.buyer && sel.buyer !== '—' ? sel.buyer : 'Not chosen' }} <button class="cx-btn sm gold" :disabled="busy" @click="openPick"><HhIcon name="userCheck" /> {{ sel.buyer && sel.buyer !== '—' ? 'Change Buyer' : 'Select Buyer' }}</button></dd><dt>ROI on Spread</dt><dd>{{ sel.buyPrice && sel.fee ? ((sel.fee / sel.buyPrice) * 100).toFixed(1) + '%' : '—' }}</dd></dl></div>
            <div><h5><HhIcon name="info" /> Property Insights</h5><dl><dt>ARV</dt><dd>{{ sel.arv ? money(sel.arv) : '—' }}</dd><dt>Est. Repair</dt><dd>{{ sel.repairs ? money(sel.repairs) : '—' }}</dd><dt>Contract Status</dt><dd>{{ sel.status || stageOf(sel).label }}</dd><dt>Time to Close</dt><dd>{{ sel.closingDate ? daysTo(sel.closingDate) : 'No date' }}</dd><dt>Strategy</dt><dd>{{ sel.arv && sel.repairs && sel.arv - sel.buyPrice - sel.repairs > sel.fee * 2 ? 'Flip or Assign' : 'Assign' }}</dd><dt>Title</dt><dd>{{ sel.titleAgency || 'Not opened' }}</dd><dt>Closing</dt><dd>{{ sel.closingDate ? day(sel.closingDate) : 'Not set' }}</dd></dl></div>
          </div>
        </template>
      </div>

      <div class="dp-col">
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="tag" /></span><div><h3>Buyer Offers &amp; Ranking ({{ offers.length }})</h3></div><div class="cx-head-right"><button class="cx-btn sm gold" :disabled="!sel || busy" @click="of = of ? null : { buyer: '', amount: '', emd: '', closeDays: '', financing: 'Cash' }"><HhIcon :name="of ? 'x' : 'plus'" /> {{ of ? 'Cancel' : 'Record Offer' }}</button></div></div>
          <form v-if="of" class="dp-of" @submit.prevent="addOffer">
            <label>Buyer<input v-model.trim="of.buyer" class="cx-input" list="dp-buyers" required placeholder="Buyer name" /></label><datalist id="dp-buyers"><option v-for="b in buyers" :key="b.id" :value="b.name" /></datalist>
            <label>Offer ($)<input v-model="of.amount" class="cx-input" inputmode="decimal" required /></label>
            <label>EMD ($)<input v-model="of.emd" class="cx-input" inputmode="decimal" /></label>
            <label>Close (days)<input v-model="of.closeDays" class="cx-input" type="number" min="1" /></label>
            <label>Funds<select v-model="of.financing" class="cx-input"><option>Cash</option><option>Hard Money</option><option>Private Lender</option><option>Conventional</option><option>Other</option></select></label>
            <button class="cx-btn gold sm" :disabled="busy"><HhIcon name="save" /> Save</button>
          </form>
          <div class="cx-table-wrap"><table class="cx-table light dp-bt"><colgroup><col style="width:26px"><col><col style="width:21%"><col style="width:17%"><col style="width:20%"><col style="width:58px"></colgroup><thead><tr><th>#</th><th>Buyer</th><th>Offer</th><th>EMD</th><th>Status</th><th></th></tr></thead>
            <tbody><tr v-for="(o, i) in offers" :key="o.id"><td><b class="dp-rank" :title="['Best offer', '2nd choice', 'Backup'][i] || ''">{{ i + 1 }}</b></td><td><b>{{ o.buyer }}</b><small>{{ [o.financing, o.closeDays ? o.closeDays + ' days' : ''].filter(Boolean).join(' · ') }}</small></td><td>{{ money(o.amount) }}</td><td>{{ o.emd ? money(o.emd) : '—' }}</td>
              <td><span class="cx-chip" :class="{ Accepted: 'green', Declined: 'gray', Withdrawn: 'gray', Countered: 'blue' }[o.status] || 'yellow'">{{ o.status }}</span></td>
              <td><select class="dp-ofact" :disabled="busy" title="Change status" :value="''" @change="offerStatus(o, $event.target.value); $event.target.value = ''"><option value="" disabled>⋯</option><option v-for="st in ['Accepted', 'Countered', 'Declined', 'Withdrawn', 'Pending']" :key="st" :value="st">{{ st }}</option><option value="delete">Delete</option></select></td></tr>
              <tr v-if="!offers.length"><td colspan="6" class="cx-muted">{{ sel ? 'No buyer offers recorded for this deal yet.' : 'Select a deal.' }}</td></tr></tbody></table></div>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3 ref="matchHead">Matched Buyers ({{ matched.length }})</h3></div></div>
          <div class="cx-table-wrap"><table class="cx-table light dp-bt"><colgroup><col style="width:26px"><col><col style="width:26%"><col style="width:34px"><col style="width:66px"></colgroup><thead><tr><th>#</th><th>Buyer</th><th>Range</th><th>POF</th><th></th></tr></thead>
            <tbody><tr v-for="(b, i) in matched.slice(0, 5)" :key="b.id"><td><b class="dp-rank">{{ i + 1 }}</b></td><td><b>{{ b.name }}</b><small>{{ b.email || b.phone }}</small></td><td>{{ range(b) }}</td><td><HhIcon :name="b.pofVerified ? 'checkCircle' : 'dot'" :class="b.pofVerified ? 'cx-up' : 'cx-muted'" /></td>
              <td><button class="cx-btn sm" :class="{ green: sel && sel.buyer === b.name }" :disabled="!sel || busy" @click="chooseBuyer(b)">{{ sel && sel.buyer === b.name ? 'Chosen' : 'Choose' }}</button></td></tr>
              <tr v-if="!matched.length"><td colspan="5" class="cx-muted">No buyers match these filters.</td></tr></tbody></table></div>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="filter" /></span><div><h3>Buyer Matching Filters</h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="mf = { type: '', pof: '', min: '', area: '', entity: '', close: '' }">Reset</button></div></div>
          <div class="dp-filters">
            <label>Buyer type<select v-model="mf.type" class="cx-input"><option value="">All types</option><option v-for="t in buyerTypes" :key="t" :value="t">{{ t }} ({{ typeCount(t) }})</option></select></label>
            <label title="From the buyer's notes, buy box and the offers they have made">Funding<select v-model="mf.pof" class="cx-input"><option value="">All</option><option value="1">Proof of funds verified</option><option v-for="f in FUNDING" :key="f.key" :value="f.key">{{ f.label }} ({{ fundCount(f.key) }})</option></select></label>
            <label>Min offer ($)<input v-model.number="mf.min" type="number" min="0" class="cx-input" placeholder="Any amount" /></label>
            <label title="Buyers whose recorded offers close within this time">Close by<select v-model="mf.close" class="cx-input"><option value="">Any time</option><option v-for="n in [7, 14, 21, 30, 45]" :key="n" :value="n">{{ n }} days</option></select></label>
            <label>Entity<select v-model="mf.entity" class="cx-input"><option value="">All</option><option value="company">Company / LLC</option><option value="person">Individual</option></select></label>
            <label>Area or ZIP<input v-model.trim="mf.area" class="cx-input" :placeholder="sel && sel.zip ? 'e.g. ' + sel.zip : 'e.g. 32209'" /></label>
            <button class="cx-btn gold dp-find" @click="$refs.matchHead && $refs.matchHead.scrollIntoView({ behavior: 'smooth', block: 'center' })"><HhIcon name="search" /> Find Matching Buyers ({{ matched.length }})</button>
          </div>
        </div>
      </div>

      <div class="cx-panel light dp-ready">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="checkCircle" /></span><div><h3>Closing Readiness</h3></div><div class="cx-head-right"><span class="cx-chip green">{{ readyPct }}%</span></div></div>
        <ul class="dp-check"><li v-for="m in readiness" :key="m.name"><HhIcon :name="m.completed ? 'checkSquare' : 'dot'" :class="m.completed ? 'cx-up' : 'cx-muted'" /><span>{{ m.name }}</span><em :class="m.completed ? 'cx-up' : ''">{{ m.detail || (m.completed ? 'Complete' : 'Pending') }}</em></li>
          <li v-if="!readiness.length" class="cx-muted">Select a contract to see its closing checklist.</li></ul>
        <div class="dp-next"><b>Next Action:</b><span>{{ nextAction }}</span></div>
      </div>
    </div>

    <div v-if="compare" class="dp-modal" @click.self="compare = false">
      <div class="cx-panel light dp-cmp">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="barChart" /></span><div><h3>Compare Offers – {{ sel.address }}</h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="compare = false"><HhIcon name="x" /></button></div></div>
        <div v-if="!offers.length" class="cx-empty">No offers recorded on this deal yet. Use Record Offer in Buyer Offers &amp; Ranking.</div>
        <table v-else class="cx-table light"><thead><tr><th>Rank</th><th>Buyer</th><th>Offer</th><th>Spread over contract</th><th>EMD</th><th>Close</th><th>Funds</th><th>Status</th></tr></thead>
          <tbody><tr v-for="(o, i) in offers" :key="'c' + o.id" :class="{ on: i === 0 }"><td>{{ ['Best offer', '2nd choice', 'Backup'][i] || '#' + (i + 1) }}</td><td><b>{{ o.buyer }}</b></td><td>{{ money(o.amount) }}</td><td :class="o.amount - sel.buyPrice > 0 ? 'cx-up' : 'cx-down'">{{ money(o.amount - sel.buyPrice) }}</td><td>{{ o.emd ? money(o.emd) : '—' }}</td><td>{{ o.closeDays ? o.closeDays + ' days' : '—' }}</td><td>{{ o.financing || '—' }}</td><td>{{ o.status }}</td></tr></tbody></table>
      </div>
    </div>
    <div v-if="bl" class="dp-modal" @click.self="bl.busy || (bl = null)">
      <div class="cx-panel light dp-cmp dp-blast">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="megaphone" /></span><div><h3>Buyer Blast – {{ sel.address }}</h3><p class="cx-muted">{{ bl.ready === null ? 'Checking email setup…' : bl.ready ? 'Emails go out through ' + bl.via + '.' : 'No email service is set up on the server, so nothing can be sent yet.' }}</p></div><div class="cx-head-right"><button class="cx-btn sm" :disabled="bl.busy" @click="bl = null"><HhIcon name="x" /></button></div></div>
        <template v-if="!bl.results">
          <div class="dp-blrow"><label><input v-model="bl.scope" type="radio" value="matched" /> Matched buyers ({{ blastPool('matched').length }})</label><label><input v-model="bl.scope" type="radio" value="all" /> All buyers with email ({{ blastPool('all').length }})</label><button class="cx-btn sm" @click="bl.ids = blastPool(bl.scope).map(b => b.id)">Tick all</button><button class="cx-btn sm" @click="bl.ids = []">Untick all</button></div>
          <ul class="dp-bllist"><li v-for="b in blastPool(bl.scope)" :key="b.id"><label><input v-model="bl.ids" type="checkbox" :value="b.id" /> <b>{{ b.name }}</b> <small>{{ b.email }} · {{ range(b) }}{{ b.pofVerified ? ' · POF' : '' }}</small></label></li>
            <li v-if="!blastPool(bl.scope).length" class="cx-muted">No buyer here has an email address. Add emails in Cash Buyers.</li></ul>
          <label class="cx-field">Subject<input v-model="bl.subject" class="cx-input" /></label>
          <label class="cx-field">Message<textarea v-model="bl.message" rows="5" class="cx-input"></textarea></label>
          <p class="dp-warn">This emails {{ bl.ids.length }} buyer{{ bl.ids.length === 1 ? '' : 's' }} now about {{ sel.address }}. Sent emails can't be taken back.</p>
          <div class="dp-blbtns"><button class="cx-btn" :disabled="bl.busy" @click="bl = null">Cancel</button><button class="cx-btn gold" :disabled="bl.busy || !bl.ids.length || !bl.ready || !bl.subject.trim()" @click="sendBlast"><HhIcon name="send" /> {{ bl.busy ? 'Sending…' : 'Send to ' + bl.ids.length + ' buyer' + (bl.ids.length === 1 ? '' : 's') }}</button></div>
        </template>
        <template v-else>
          <p><b>{{ bl.results.filter(r => r.outcome === 'SENT').length }} sent</b>, {{ bl.results.filter(r => r.outcome !== 'SENT').length }} not sent.</p>
          <table class="cx-table light"><thead><tr><th>Buyer email</th><th>Result</th><th>Why</th></tr></thead><tbody><tr v-for="r in bl.results" :key="r.buyerId"><td>{{ r.email }}</td><td><span class="cx-chip" :class="r.outcome === 'SENT' ? 'green' : 'red'">{{ r.outcome === 'SENT' ? 'Sent' : r.outcome === 'BLOCKED' ? 'Blocked' : 'Failed' }}</span></td><td>{{ r.reason || '' }}</td></tr></tbody></table>
          <div class="dp-blbtns"><button class="cx-btn gold" @click="bl = null">Done</button></div>
        </template>
        <p v-if="bl.error" class="dp-err">{{ bl.error }}</p>
      </div>
    </div>

    <div v-if="pick" class="dp-modal" @click.self="pick = null">
      <div class="cx-panel light dp-cmp dp-pick">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="userCheck" /></span><div><h3>Select the buyer for {{ sel.address }}</h3><p class="cx-muted">Buyers who made an offer are listed first.</p></div><div class="cx-head-right"><button class="cx-btn sm" @click="pick = null"><HhIcon name="x" /></button></div></div>
        <input v-model="pick.q" class="cx-input" placeholder="Search buyers by name, company or email" />
        <ul class="dp-bllist"><li v-for="b in pickList" :key="b.id" :class="{ on: sel.buyer === b.name }"><div><b>{{ b.name }}</b><small>{{ [b.company, b.email || b.phone, range(b)].filter(Boolean).join(' · ') }}<template v-if="b.offer"> · offered {{ money(b.offer.amount) }}</template></small></div><button class="cx-btn sm gold" :disabled="busy" @click="chooseBuyer(b, true)">Select</button></li>
          <li v-if="!pickList.length" class="cx-muted">No buyer matches. Add the buyer in Cash Buyers first.</li></ul>
      </div>
    </div>

    <div v-if="ds" class="dp-modal" @click.self="ds = null">
      <div class="cx-panel light dp-cmp dp-set">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="settings" /></span><div><h3>Disposition Settings</h3><p class="cx-muted">Defaults for this page, shared by the team.</p></div><div class="cx-head-right"><button class="cx-btn sm" @click="ds = null"><HhIcon name="x" /></button></div></div>
        <div class="dp-settwo"><label class="cx-field">Default assignment fee ($)<input v-model.number="ds.defaultFee" type="number" min="0" class="cx-input" /></label>
          <label class="cx-field">Buyers to blast by default<select v-model="ds.blastScope" class="cx-input"><option value="matched">Matched buyers</option><option value="all">All buyers with email</option></select></label>
          <label class="cx-field">Only buyers with proof of funds<select v-model="ds.onlyPof" class="cx-input"><option :value="false">No</option><option :value="true">Yes</option></select></label>
          <label class="cx-field">Default close by<select v-model="ds.closeDays" class="cx-input"><option value="">Any time</option><option v-for="n in [7, 14, 21, 30, 45]" :key="n" :value="n">{{ n }} days</option></select></label></div>
        <label class="cx-field">Blast email subject<input v-model="ds.blastSubject" class="cx-input" /></label>
        <label class="cx-field">Blast email message<textarea v-model="ds.blastMessage" rows="4" class="cx-input"></textarea></label>
        <p class="cx-muted">You can use {address}, {price} and {fee} in the subject and message.</p>
        <div class="dp-blbtns"><button class="cx-btn" @click="ds = null">Cancel</button><button class="cx-btn gold" :disabled="busy" @click="saveSettings"><HhIcon name="save" /> Save</button></div>
      </div>
    </div>
    <p v-if="notice" class="dp-notice">{{ notice }}</p>
    <div class="dp-actions">
      <button class="cx-btn gold" :disabled="!sel" :title="sel ? 'Open this deal\'s documents in the Document Center' : 'Select a deal first'" @click="go(docsPath(sel))"><HhIcon name="layers" /> Build Buyer Package</button>
      <button class="cx-btn blue" :disabled="!sel || busy" @click="openBlast"><HhIcon name="send" /> Send to Buyers</button>
      <button class="cx-btn" :disabled="!sel" :title="offers.length ? 'Compare the offers on this deal side by side' : 'No offers recorded on this deal yet'" @click="compare = true"><HhIcon name="barChart" /> Compare Offers</button>
      <button class="cx-btn gold" :disabled="!sel" :title="sel ? 'Open the assignment template for this deal' : 'Select a deal first'" @click="go('/contracts?id=' + encodeURIComponent(sel.id) + '&template=Assignment')"><HhIcon name="fileSign" /> Create Assignment</button>
    </div>
  </div>
</template>

<script>
// Short names buyers were saved with, mapped to the full type so each buyer is counted once under the right type.
const TYPE_ALIAS = { sfr: 'Single Family', sfh: 'Single Family', 'single-family': 'Single Family', 'single family home': 'Single Family', land: 'Vacant Land', lot: 'Vacant Land', lots: 'Vacant Land', 'vacant lot': 'Vacant Land', duplex: 'Duplex / Triplex / Fourplex', triplex: 'Duplex / Triplex / Fourplex', fourplex: 'Duplex / Triplex / Fourplex', quadplex: 'Duplex / Triplex / Fourplex', mfr: 'Multi-Family', multifamily: 'Multi-Family', 'multi family': 'Multi-Family', condo: 'Condo / Townhome', townhome: 'Condo / Townhome', townhouse: 'Condo / Townhome', 'mobile': 'Mobile Home', 'manufactured': 'Mobile Home', flip: 'Fix & Flip', 'fix and flip': 'Fix & Flip', rental: 'Buy & Hold / Rental', 'buy and hold': 'Buy & Hold / Rental', 'buy & hold': 'Buy & Hold / Rental' };
const typeOf = x => TYPE_ALIAS[String(x).trim().toLowerCase()] || String(x).trim();
const buyerTypeList = b => { const raw = String(b.types || ''); const whole = TYPES_LIST().find(t => t.toLowerCase() === raw.trim().toLowerCase()); return whole ? [whole] : [...new Set(raw.split(/[,;|]|\s\/\s|\//).map(typeOf).filter(Boolean))]; };
const TYPES_LIST = () => TYPES;
const TYPES = ['Single Family', 'Multi-Family', 'Duplex / Triplex / Fourplex', 'Condo / Townhome', 'Mobile Home', 'Vacant Land', 'Commercial', 'Mixed Use', 'Fix & Flip', 'Buy & Hold / Rental', 'Wholetail', 'New Construction / Developer', 'Owner Occupant', 'Institutional / Fund'];
const FUNDING = [{ key: 'cash', label: 'Cash', re: /\bcash\b/i }, { key: 'hard', label: 'Hard Money', re: /hard\s*money/i }, { key: 'private', label: 'Private Lender', re: /private\s*(lender|money|capital)/i }, { key: 'conv', label: 'Conventional / Bank', re: /conventional|bank\s*loan|mortgage|\bdscr\b/i }];
const SETTINGS = { defaultFee: 10000, blastScope: 'matched', onlyPof: false, closeDays: '', blastSubject: 'Off-market deal: {address}', blastMessage: 'New off-market opportunity at {address}.\nPrice: {price}\nReply to this email if you want the details or a walkthrough.' };
export default {
  name: 'DispositionsClientView',
  emits: ['navigate'],
  data: () => ({ FUNDING, bl: null, pick: null, ds: null, settings: { ...SETTINGS }, deals: [], contracts: [], buyers: [], loaded: false, sel: null, stage: '', q: '', page: 1, mf: { type: '', pof: '', min: '', area: '', entity: '', close: '' }, notice: '', busy: false, of: null, compare: false }),
  computed: {
    stages() {
      const D = this.deals, has = d => d.buyer && d.buyer !== '—';
      return [
        { key: 'ready', label: 'Ready to Market', icon: 'checkCircle', cls: 'green', items: D.filter(d => d.milestoneIndex >= 4 && d.milestoneIndex <= 7) },
        { key: 'marketed', label: 'Marketed', icon: 'calendar', cls: 'blue', items: D.filter(d => d.milestoneIndex === 8 && !has(d)) },
        { key: 'offers', label: 'Buyer Offers', icon: 'tag', cls: 'yellow', items: D.filter(d => d.milestoneIndex === 8 && has(d)) },
        { key: 'selected', label: 'Buyer Selected', icon: 'users', cls: 'purple', items: D.filter(d => d.milestoneIndex === 9) },
        { key: 'assigned', label: 'Assignment Signed', icon: 'send', cls: 'purple', items: D.filter(d => d.milestoneIndex === 10 && !d.closingDate) },
        { key: 'clear', label: 'Clear to Close', icon: 'checkSquare', cls: 'blue', items: D.filter(d => d.milestoneIndex === 10 && d.closingDate) },
        { key: 'closed', label: 'Closed', icon: 'handshake', cls: 'gray', items: D.filter(d => d.milestoneIndex >= 11) }
      ];
    },
    list() {
      const q = this.q.trim().toLowerCase(), base = this.stage ? (this.stages.find(s => s.key === this.stage) || { items: [] }).items : this.deals;
      return base.filter(d => !q || [d.address, d.city, d.county, d.status, d.buyer, d.code].join(' ').toLowerCase().includes(q));
    },
    pageRows() { return this.list.slice((this.page - 1) * 5, this.page * 5); },
    verified() { return this.buyers.filter(b => b.pofVerified).length; },
    withBuyer() { return this.deals.filter(d => d.buyer && d.buyer !== '—'); },
    deposits() { return this.deals.filter(d => d.milestoneIndex >= 4 && d.milestoneIndex < 11 && !(d.steps && d.steps.emd)); },
    closings() { const n = Date.now(); return this.deals.filter(d => d.closingDate && new Date(d.closingDate) >= n - 864e5 && new Date(d.closingDate) <= n + 30 * 864e5); },
    buyerTypes() { const have = this.buyers.flatMap(buyerTypeList); return [...new Set([...TYPES, ...have])]; },
    buyerFunding() { const m = {}; this.buyers.forEach(b => { const offers = this.allOffers.filter(o => String(o.buyer || '').trim().toLowerCase() === String(b.name || '').trim().toLowerCase()).map(o => o.financing).join(' '); m[b.id] = [b.notes, b.buyBox, b.buy_box, b.types, offers].join(' '); }); return m; },
    pickList() {
      const q = (this.pick && this.pick.q || '').trim().toLowerCase(), offers = this.offers;
      return this.buyers.map(b => ({ ...b, offer: offers.find(o => String(o.buyer || '').trim().toLowerCase() === String(b.name || '').trim().toLowerCase()) }))
        .filter(b => !q || [b.name, b.company, b.email, b.phone].join(' ').toLowerCase().includes(q)).sort((a, b) => Boolean(b.offer) - Boolean(a.offer) || (b.offer ? b.offer.amount : 0) - (a.offer ? a.offer.amount : 0)).slice(0, 60);
    },
    matched() {
      const s = this.sel, f = this.mf;
      return this.buyers.filter(b => (!f.type || this.typeMatch(b, f.type)) && (!f.pof || (f.pof === '1' ? b.pofVerified : this.fundMatch(b, f.pof))) && (!f.close || (this.closeSpeed[String(b.name).trim().toLowerCase()] || Infinity) <= f.close) && (!f.entity || (f.entity === 'company') === Boolean(b.company)) && (!f.min || !b.max || b.max >= f.min) && (!f.area || (b.zips || []).some(z => String(z).startsWith(f.area)) || String(b.location || '').toLowerCase().includes(f.area.toLowerCase()))
        && (!s || !s.buyPrice || ((!b.min || b.min <= s.buyPrice + s.fee) && (!b.max || b.max >= s.buyPrice))))
        .sort((a, b) => (b.pofVerified - a.pofVerified) || (s && s.zip && (b.zips || []).includes(s.zip)) - (s && s.zip && (a.zips || []).includes(s.zip)));
    },
    offers() { return ((this.sel && this.sel.offers) || []).slice().sort((a, b) => (a.status === 'Declined' || a.status === 'Withdrawn') - (b.status === 'Declined' || b.status === 'Withdrawn') || b.amount - a.amount); },
    closeSpeed() { const m = {}; this.allOffers.forEach(o => { const k = String(o.buyer || '').trim().toLowerCase(), n = Number(o.closeDays); if (k && n > 0) m[k] = Math.min(m[k] || Infinity, n); }); return m; },
    allOffers() { return this.deals.flatMap(d => d.offers || []); },
    bestOffer() { return this.offers.find(o => o.status !== 'Declined' && o.status !== 'Withdrawn') || null; },
    readiness() { const c = this.sel && this.contracts.find(x => x.id === this.sel.id); return (c && c.milestones) || []; },
    readyPct() { const r = this.readiness; return r.length ? Math.round((r.filter(m => m.completed).length / r.length) * 100) : 0; },
    nextAction() { const n = this.readiness.find(m => !m.completed); if (!this.sel) return '—'; if (this.sel.milestoneIndex >= 11) return 'Closed'; const c = this.contracts.find(x => x.id === this.sel.id); return c && c.readyToClose ? 'Ready to close' : !n ? '—' : !(this.sel.buyer && this.sel.buyer !== '—') && n.key === 'assignment' ? 'Choose the buyer' : n.key === 'closing_date' ? 'Set the closing date' : n.name; }
  },
  async mounted() {
    await Promise.all([this.load(), this.loadSettings()]);
    const want = new URLSearchParams(window.location.search).get('deal'), hit = want && this.deals.find(d => d.id === want || d.code === want);
    if (hit) this.sel = hit;
  },
  methods: {
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [d, c, b] = await Promise.all([J('/api/v1/deal-funnel'), J('/api/v1/contracts'), J('/api/v1/cash-buyers')]);
      this.deals = ((d && d.milestones) || []).flatMap(m => m.deals || []).filter(x => x.milestoneIndex >= 4).map(x => ({ ...x, buyPrice: Number(x.buyPrice) || 0, fee: Number(x.fee) || 0, arv: Number(x.arv) || 0, repairs: Number(x.repairs) || 0 }));
      this.contracts = (c && c.contracts) || []; this.buyers = (b && b.buyers) || [];
      this.loaded = true;
      this.sel = (this.sel && this.deals.find(x => x.id === this.sel.id)) || this.deals[0] || null;
    },
    go(p) { this.$emit('navigate', p); },
    typeMatch(b, t) { const want = t.toLowerCase(); return buyerTypeList(b).some(x => x.toLowerCase() === want) || (want.length > 4 && String(b.types || '').toLowerCase().includes(want)); },
    typeCount(t) { return this.buyers.filter(b => this.typeMatch(b, t)).length; },
    fundMatch(b, key) { const f = FUNDING.find(x => x.key === key); return Boolean(f && f.re.test(this.buyerFunding[b.id] || '')); },
    fundCount(key) { return this.buyers.filter(b => this.fundMatch(b, key)).length; },
    propertyPath(d) { return d.propertyId ? '/properties?id=' + encodeURIComponent(d.propertyId) : '/properties?address=' + encodeURIComponent(d.address || '') + (d.zip ? '&zip=' + encodeURIComponent(d.zip) : ''); },
    docsPath(d) { const q = new URLSearchParams({ deal: d.code || d.id, address: d.address || '' }); if (d.propertyId) q.set('property', d.propertyId); return '/document-center?' + q.toString(); },
    fill(t, d) { return String(t || '').replace(/\{address\}/g, d.address || '').replace(/\{price\}/g, this.money(d.buyPrice + d.fee)).replace(/\{fee\}/g, this.money(d.fee)); },
    async loadSettings() { try { const r = await fetch('/api/v1/dispositions/settings'); if (r.ok) { const j = await r.json(); this.settings = { ...SETTINGS, ...(j.settings || {}) }; } } catch (e) { /* defaults stay */ } if (this.settings.onlyPof && !this.mf.pof) this.mf.pof = '1'; if (this.settings.closeDays && !this.mf.close) this.mf.close = this.settings.closeDays; },
    openSettings() { this.ds = { ...this.settings }; },
    saveSettings() { const v = { ...this.ds }; this.run(async () => { const j = await this.call('/api/v1/dispositions/settings', 'PUT', v); this.settings = { ...SETTINGS, ...(j.settings || v) }; this.ds = null; }, 'Disposition settings saved.'); },
    blastPool(scope) { return (scope === 'all' ? this.buyers : this.matched).filter(b => b.email); },
    async openBlast() {
      const s = this.sel; if (!s) return; const scope = this.settings.blastScope || 'matched';
      this.bl = { scope, ids: this.blastPool(scope).map(b => b.id), subject: this.fill(this.settings.blastSubject, s), message: this.fill(this.settings.blastMessage, s), ready: null, via: '', busy: false, error: '', results: null };
      try { const r = await fetch('/api/v1/dispositions/blast/ready'); const j = await r.json(); if (this.bl) { this.bl.ready = Boolean(j.ready); this.bl.via = j.via || ''; } } catch (e) { if (this.bl) this.bl.ready = false; }
    },
    async sendBlast() {
      const s = this.sel, b = this.bl; b.busy = true; b.error = '';
      try {
        const r = await fetch('/api/v1/dispositions/blast', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address: s.address, price: s.buyPrice + s.fee, fee: s.fee, buyerIds: b.ids, subject: b.subject, message: b.message, dealId: s.id }) });
        const j = await r.json().catch(() => ({}));
        if (j.results) b.results = j.results; else throw new Error(j.error || 'HTTP ' + r.status);
        if (!r.ok && j.error) b.error = j.error;
      } catch (e) { b.error = 'Not sent: ' + e.message; } finally { b.busy = false; }
    },
    openPick() { this.pick = { q: '' }; },
    stageOf(d) { return this.stages.find(s => s.items.includes(d)) || { label: d.status || 'Under Contract', cls: 'gray' }; },
    sum(l, k) { return l.reduce((a, x) => a + (Number(x[k]) || 0), 0); },
    money(n) { n = Number(n) || 0; if (!n) return '$0'; return n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US'); },
    day(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); },
    daysTo(v) { const n = Math.ceil((new Date(v + 'T12:00:00') - Date.now()) / 864e5); return n > 0 ? n + ' days' : n === 0 ? 'Today' : Math.abs(n) + ' days ago'; },
    range(b) { return b.min || b.max ? (b.min ? this.money(b.min) : '$0') + '–' + (b.max ? this.money(b.max) : 'any') : 'Any'; },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { const r = await fn(); this.notice = typeof ok === 'function' ? ok(r) : ok; await this.load(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    chooseBuyer(b, fromPicker) { const s = this.sel; if (!fromPicker && !window.confirm('Choose ' + b.name + ' as the buyer for ' + s.address + '?')) return; this.run(async () => { await this.call('/api/v1/contracts/' + encodeURIComponent(s.id), 'PATCH', { buyer: b.name, status: 'Buyer Selected' }); this.pick = null; }, b.name + ' chosen as buyer.'); },
    addOffer() {
      const s = this.sel, f = this.of, b = this.buyers.find(x => x.name === f.buyer);
      this.run(async () => { await this.call('/api/v1/deal-funnel/deals/' + encodeURIComponent(s.id) + '/offers', 'POST', { ...f, buyerId: b ? b.id : null }); this.of = null; }, 'Offer from ' + f.buyer + ' recorded.');
    },
    offerStatus(o, st) {
      if (!st) return;
      const base = '/api/v1/deal-funnel/deals/' + encodeURIComponent(this.sel.id) + '/offers/' + encodeURIComponent(o.id);
      if (st === 'delete') { if (window.confirm('Delete the offer from ' + o.buyer + '?')) this.run(() => this.call(base, 'DELETE'), 'Offer deleted.'); return; }
      if (st === 'Accepted' && !window.confirm('Accept ' + o.buyer + "'s offer of " + this.money(o.amount) + ' and choose them as the buyer?')) return;
      this.run(async () => {
        await this.call(base, 'PATCH', { status: st });
        if (st === 'Accepted') await this.call('/api/v1/contracts/' + encodeURIComponent(this.sel.id), 'PATCH', { buyer: o.buyer, status: 'Buyer Selected' });
      }, st === 'Accepted' ? o.buyer + ' accepted and chosen as buyer.' : 'Offer marked ' + st + '.');
    },
    blast() { this.openBlast(); },
    blastDirect() {
      const s = this.sel, ids = this.matched.filter(b => b.email).map(b => b.id);
      if (!ids.length) { this.notice = 'None of the matched buyers has an email address.'; return; }
      if (!window.confirm('Email this deal (' + s.address + ') to ' + ids.length + ' matched buyer(s)?')) return;
      this.run(() => this.call('/api/v1/dispositions/blast', 'POST', { address: s.address, price: s.buyPrice + s.fee, fee: s.fee, buyerIds: ids }), r => 'Deal emailed: ' + ((r.results || []).filter(x => x.outcome === 'SENT').length) + ' sent, ' + ((r.results || []).filter(x => x.outcome !== 'SENT').length) + ' not sent.');
    }
  }
};
</script>

<style scoped>
.dp-buyer { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dp-blast, .dp-pick, .dp-set { width: 640px; max-width: 95vw; max-height: 90vh; overflow: auto; display: flex; flex-direction: column; gap: 10px; }
.dp-blast textarea, .dp-set textarea { resize: vertical; font-family: inherit; }
.dp-blrow { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; font-size: 13px; color: #13213a; }
.dp-bllist { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow: auto; display: flex; flex-direction: column; gap: 4px; }
.dp-bllist li { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border: 1px solid #d6dde8; border-radius: 8px; color: #13213a; font-size: 13px; } .dp-bllist li.on { border-color: #e4b043; background: #fff4d6; }
.dp-bllist small { display: block; color: #4a5a75; font-size: 11.5px; } .dp-bllist label { display: flex; gap: 6px; align-items: baseline; flex-wrap: wrap; }
.dp-warn { margin: 0; padding: 6px 8px; border-radius: 6px; background: #fff4d6; color: #6b4b00; font-size: 12.5px; } .dp-err { color: #c0392b; margin: 0; }
.dp-blbtns { display: flex; justify-content: flex-end; gap: 8px; } .dp-settwo { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.dp-pipe { display: grid; grid-template-columns: repeat(7, 1fr); gap: 16px; }
.dp-stage { position: relative; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--cx-line); background: rgba(8, 22, 46, .8); color: #fff; cursor: pointer; text-align: left; transition: border-color .15s; }
.dp-stage .hh-icon { color: var(--cx-gold); } .dp-stage span { display: flex; flex-direction: column; min-width: 0; } .dp-stage small { font-size: 11.5px; color: var(--cx-sub); white-space: nowrap; } .dp-stage b { font-size: 15px; }
.dp-stage:hover { border-color: rgba(233, 196, 106, .6); }
.dp-stage.first { background: linear-gradient(180deg, #1c8a4c, #11683a); border-color: rgba(80, 220, 140, .5); } .dp-stage.first .hh-icon, .dp-stage.first small { color: #e6fff0; }
.dp-stage.on { border-color: #e9c46a; box-shadow: 0 0 0 1px #e9c46a inset; }
.dp-stage > i { position: absolute; right: -15px; top: 50%; transform: translateY(-50%); color: var(--cx-gold); font-size: 13px; }
.dp-main { grid-template-columns: 1.15fr 1fr; }
.dp-col { display: grid; grid-template-columns: 1fr; align-items: start; gap: 12px; min-width: 0; }
.dp-search { margin-bottom: 8px; background: #fff; color: #13213a; border-color: #c9d5e8; }
.dp-inv td b, .dp-col td b { display: block; font-size: 12.5px; } .dp-inv td small, .dp-col td small { color: #5b6b86; font-size: 11px; }
.dp-inv tbody tr { cursor: pointer; } .dp-inv tbody tr.on td { background: #fff6dc; }
.dp-pager { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; color: #4a5a75; font-size: 12px; } .dp-pager span { display: flex; gap: 6px; }
.dp-prop { display: flex; gap: 12px; } .dp-prop h4 { margin: 0; font-size: 17px; color: #0c1a33; } .dp-prop p { margin: 2px 0 6px; color: #33445e; font-size: 12.5px; }
.dp-photo { flex: none; width: 120px; height: 96px; border-radius: 10px; display: grid; place-items: center; background: linear-gradient(145deg, #dfe8f6, #c4d3ea); color: #2c4c7c; }
.dp-two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }
.dp-two h5 { margin: 0 0 6px; font-size: 13px; color: #0c1a33; display: flex; gap: 6px; align-items: center; } .dp-two h5 .hh-icon { color: #b8861b; }
.dp-two dl { display: grid; grid-template-columns: 1fr auto; gap: 4px 8px; margin: 0; font-size: 12px; } .dp-two dt { color: #4a5a75; } .dp-two dd { margin: 0; text-align: right; font-weight: 700; color: #0c1a33; }
.dp-rank { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: #1d5ead; color: #fff; font-size: 11px; }
.dp-filters { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .dp-filters label { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; font-weight: 700; color: #4a5a75; min-width: 0; } .dp-filters .dp-find { grid-column: 1 / -1; } .dp-filters .cx-input { background: #fff; color: #13213a; border-color: #c9d5e8; }
.dp-check { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.dp-check li { display: flex; gap: 8px; align-items: center; font-size: 13px; color: #13213a; } .dp-check em { margin-left: auto; font-style: normal; font-size: 12px; font-weight: 700; color: #5b6b86; }
.dp-next { display: flex; gap: 8px; align-items: center; margin-top: 12px; padding: 10px 12px; border-radius: 10px; background: linear-gradient(90deg, #0e2c58, #17407a); color: #fff; font-size: 13px; } .dp-next b { color: var(--cx-gold); }
.dp-actions { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; } .dp-actions .cx-btn { padding: 13px; font-size: 15px; }
.dp-notice { margin: 0; padding: 8px 12px; border-radius: 10px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 13px; }
@media (max-width: 1350px) { .dp-pipe { grid-template-columns: repeat(4, 1fr); } .dp-stage > i { display: none; } .dp-main { grid-template-columns: 1fr 1fr; } }
.dp-bt { table-layout: fixed; width: 100%; } .dp-bt td, .dp-bt th { padding: 6px 4px; overflow: hidden; text-overflow: ellipsis; } .dp-bt td small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .dp-bt td b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .dp-bt .dp-rank { display: inline-grid; } .dp-bt .cx-btn { padding: 5px 8px; }
.dp-of { display: grid; grid-template-columns: 1.4fr 1fr 1fr .8fr 1fr auto; gap: 6px; align-items: end; padding: 0 0 10px; } .dp-of label { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; font-weight: 700; color: #33445e; min-width: 0; } .dp-of .cx-input { min-width: 0; padding: 6px 8px; font-size: 12.5px; }
.dp-ofact { width: 100%; padding: 4px; border-radius: 6px; border: 1px solid #c9d5e8; background: #fff; font-size: 12px; cursor: pointer; }
.dp-modal { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; background: rgba(3, 10, 24, .65); backdrop-filter: blur(3px); }
.dp-cmp { width: min(900px, 94vw); max-height: 88vh; overflow: auto; } .dp-cmp tr.on td { background: #fff6dc; }
</style>
