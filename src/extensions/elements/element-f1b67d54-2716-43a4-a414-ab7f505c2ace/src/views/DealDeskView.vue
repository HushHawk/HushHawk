<template>
  <div class="dk">
    <div class="dk-shell">
      <!-- Alex's left rail: Data & property, Deal tools, Management -->
      <aside class="dk-rail">
        <template v-for="(g, gi) in RAIL" :key="gi">
          <small>{{ g.h }}</small>
          <template v-for="it in g.items" :key="it.t">
            <a v-if="it.here" class="here" aria-current="page"><HhIcon :name="it.i" :size="17" />{{ it.t }}</a>
            <button v-else type="button" @click="it.go()"><HhIcon :name="it.i" :size="17" />{{ it.t }}</button>
          </template>
        </template>
        <div class="dk-bottom">HUSHHAWK NEXUS<br>Live team workspace</div>
      </aside>

      <main class="dk-main">
        <div class="dk-heading">
          <h1>Deal Analyzer</h1><span class="dk-save">{{ saveState }}</span>
          <button type="button" @click="backOffice()"><HhIcon name="sliders" :size="16" />Settings</button>
          <button type="button" @click="choose()"><HhIcon name="search" :size="16" />Select property</button>
          <button type="button" :disabled="!p" @click="save()"><HhIcon name="save" :size="16" />Save deal</button>
          <button type="button" :disabled="!p" @click="desk(0)"><HhIcon name="clock" :size="16" />Deal Memory{{ book.length ? ' · ' + book.length : '' }}</button>
          <button type="button" class="gold" :disabled="!p" @click="report()"><HhIcon name="file" :size="16" />Client report</button>
        </div>

        <section v-if="!p" class="dk-pick">
          <h2>{{ loading ? 'Opening the property…' : 'Choose a property to analyze' }}</h2>
          <p v-if="loadErr" class="minus">{{ loadErr }}</p>
          <p>Search by address, ZIP, parcel, owner or CrownKey. Figures come from the county roll, qualified county sales, RentCast rents and the team's own entries.</p>
          <button type="button" class="gold" @click="choose()"><HhIcon name="search" :size="16" />Select property</button>
        </section>

        <template v-else>
          <section class="dk-summary">
            <div class="dk-subject">
              <div class="dk-photo"><img v-if="cover" :src="cover" alt="" /><HhIcon v-else name="home" :size="34" /></div>
              <button type="button" @click="openProp()">
                <b>{{ p.address }} <HhIcon name="arrowUpRight" :size="18" /></b>
                <div class="dk-loc">{{ p.city || 'Jacksonville' }}, FL {{ p.zip }} <span>·</span> {{ p.type }}</div>
                <small>{{ v.beds ?? '—' }} bed　{{ v.baths ?? '—' }} bath　{{ v.sq ? v.sq.toLocaleString() + ' sf' : '— sf' }}　·　{{ p.crown }}</small>
              </button>
            </div>
            <div class="dk-stats">
              <div v-for="t in statTiles" :key="t[0]"><small>{{ t[0] }}</small><b>{{ usd(t[1]) }}</b><em>{{ t[2] }}</em></div>
            </div>
          </section>

          <div class="dk-routes">
            <nav><button v-for="(t, i) in MODES" :key="t" type="button" :class="{ on: mode === i }" @click="switchMode(i)"><HhIcon :name="MODE_ICONS[i]" :size="17" />{{ t }}</button></nav>
            <div class="dk-route"><button type="button" :class="{ chosen: wholesale }" @click="setRoute(true)">Wholesale</button><button type="button" :class="{ chosen: !wholesale }" @click="setRoute(false)">Direct purchase</button></div>
          </div>

          <div class="dk-work">
            <section class="paper inputs">
              <h2><span><HhIcon name="sliders" :size="18" />Deal inputs</span><button type="button" @click="edit(true)">Costs &amp; terms</button></h2>
              <div class="dk-fields">
                <label v-for="(t, k) in LABELS" :key="k" class="pair" :class="{ need: needs(k) }">{{ t }} ($)
                  <input :id="'dk-v' + k" type="number" min="0" max="100000000" step="any" :value="v[k] ?? ''" :placeholder="needs(k) ? 'Enter' : '—'" @input="changeVal(k, $event)" @blur="blurVal(k, $event)" />
                </label>
              </div>
              <div class="dk-small"><button type="button" @click="desk(3)"><HhIcon name="wrench" :size="15" />Repair scope</button><button type="button" @click="facts()">Edit facts</button></div>
            </section>

            <!-- Center: maximum seller offer -->
            <section class="dk-decision">
              <template v-if="isLand"><p>Residential model unavailable for land.</p></template>
              <template v-else-if="hold.length">
                <h2>Pricing on hold</h2>
                <p>{{ arvHeld ? 'Insufficient or inconsistent evidence. No automatic offer.' : 'Enter the missing figures to price this deal. No automatic offer.' }}</p>
                <ul class="dk-holds"><li v-for="h in hold" :key="h">{{ h }}</li></ul>
                <div class="dk-flex"><button type="button" @click="sourcePanel()">Check sources</button><button type="button" @click="backOffice()">Review settings</button><button v-if="fallbackRepair && v.repair == null" type="button" @click="useFallbackRepair()">Use {{ usd(fallbackRepair) }} repair allowance</button></div>
              </template>
              <template v-else>
                <div class="statline"><span class="eyebrow">MAXIMUM SELLER OFFER</span><span class="state" :class="{ stop: !fit }">{{ !r.hard ? 'Hold' : fit ? 'Within limit' : 'Over limit' }}</span></div>
                <div class="statline"><div class="hero">{{ r.hard ? usd(r.hard) : 'Review' }}</div>
                  <div class="ar"><small>{{ gap < 0 ? 'Reduction needed' : 'Room to move' }}</small><div class="room"><b :class="gap < 0 ? 'minus' : 'plus'">{{ usd(Math.abs(gap)) }}</b></div></div></div>
                <div><div class="statline"><small>Opening {{ usd(r.offers[0]) }}</small><small>Current {{ usd(v.price) }}</small></div>
                  <div class="track"><i :style="{ width: position + '%' }"></i><b :style="{ left: position + '%' }"></b></div></div>
                <div v-for="row in decisionRows" :key="row[0]" class="pair"><span>{{ row[0] }}</span><b>{{ row[1] }}</b></div>
                <div class="rule statline"><strong>{{ wholesale ? 'Net assignment fee' : mode === 1 ? 'Net flip profit' : 'Monthly net income' }}</strong><b :class="cls(positive)">{{ usd(positive) }}</b></div>
                <div class="statline"><small>{{ wholesale ? 'Minimum fee ' + usd(s.spread) : 'Based on current price' }}</small><button type="button" @click="exitPlan()">Disposition ↗</button></div>
              </template>
            </section>

            <section class="paper results">
              <h2><span><HhIcon name="barChart" :size="18" />{{ (wholesale ? 'Buyer’s ' + MODES[mode].toLowerCase() : MODES[mode]) + ' economics' }}</span><button type="button" @click="economics()">Details ↗</button></h2>
              <div class="dk-col">
                <p v-if="isLand">Residential model unavailable for land.</p>
                <p v-else-if="hold.length">{{ arvHeld ? 'Awaiting comparable review.' : 'Awaiting the missing figures.' }}</p>
                <p v-else-if="wholesale && r.buyer <= 0">No positive buyer price meets this strategy’s requirements. Check the financial assumptions.</p>
                <template v-else>
                  <div v-for="row in moneyRows" :key="row[0]" class="pair"><span>{{ row[0] }}</span><b>{{ usd(row[1]) }}</b></div>
                  <div class="netbox" :class="{ loss: z.returns[mode] < 0 }">{{ mode === 1 ? 'Net profit before tax' : 'Net cash flow / mo' }}<b :class="cls(z.returns[mode])">{{ usd(z.returns[mode]) }}</b></div>
                  <button type="button" class="call" @click="stressView()">{{ mode === 1 ? 'Resale −10% · repairs +15%' : 'Rent −10%' }}<b :class="cls(z.stress)">{{ usd(z.stress) }}</b></button>
                </template>
              </div>
            </section>

            <section class="paper comparables">
              <h2><span><HhIcon name="mapPin" :size="18" />Comparables</span><button type="button" @click="comps()">Edit &amp; apply</button></h2>
              <div class="dk-col">
                <p v-if="isLand">Residential model unavailable for land.</p>
                <template v-else>
                  <div class="sub"><button v-for="(t, k) in TYPES" :key="t" type="button" :class="{ on: market === k }" @click="market = k">{{ t }}</button></div>
                  <table v-if="selected(market).length">
                    <tr><th>Address</th><th>Sq ft</th><th>{{ market === 2 ? 'Rent/mo' : 'Sold' }}</th><th>{{ market === 2 ? '$/sf/mo' : '$/sf' }}</th></tr>
                    <tr v-for="a in selected(market)" :key="a.id || a.address"><td class="addr" :title="a.address">{{ street(a.address) }}</td><td>{{ a.sq }}</td><td>{{ usd(a.value) }}</td><td>${{ (a.value / a.sq).toFixed(market === 2 ? 2 : 0) }}</td></tr>
                  </table>
                  <p v-else class="dk-hint">{{ setReason(market) }}</p>
                  <div class="pair"><span>Median {{ market === 2 ? 'rent' : 'sale' }}</span><b>{{ usd(medianOf(market)) }}</b><button type="button" @click="sourcePanel()">Evidence ↗</button></div>
                </template>
              </div>
            </section>

            <section class="paper steps">
              <h2><span><HhIcon name="trendingUp" :size="18" />Offer options</span><button type="button" @click="desk(2)">Negotiate ↗</button></h2>
              <div class="dk-col">
                <p v-if="isLand">Residential model unavailable for land.</p>
                <p v-else-if="hold.length">{{ arvHeld ? 'Awaiting comparable review.' : 'Awaiting the missing figures.' }}</p>
                <template v-else>
                  <div class="statline"><small>Seller price</small><small>{{ wholesale ? 'Net fee' : mode === 1 ? 'Profit' : 'Monthly net' }}</small></div>
                  <div v-for="(o, i) in r.offers" :key="i" class="pair offer">
                    <span><span class="idx">0{{ i + 1 }}</span>{{ OFFER_NAMES[i] }}</span>
                    <button v-if="o" type="button" :class="{ gold: i === 3 }" @click="usePrice(o)">{{ usd(o) }}</button><span v-else>Hold</span>
                    <span class="rowreturn"><b v-if="o" :class="cls(offerReturn(o))">{{ usd(offerReturn(o)) }}</b><template v-else>—</template></span>
                  </div>
                  <div class="dk-hint">Select a price to model the deal. No offer is sent.</div>
                </template>
              </div>
            </section>

            <section class="paper compare">
              <h2><span><HhIcon name="barChart" :size="18" />Strategy comparison</span><button type="button" @click="desk(5)">Finance ↗</button></h2>
              <div class="dk-col">
                <p v-if="isLand">Residential model unavailable for land.</p>
                <p v-else-if="arvHeld">Awaiting comparable review.</p>
                <template v-else>
                  <table>
                    <tr><th>Strategy</th><th>Cash in</th><th>Net</th><th>Seller cap</th></tr>
                    <tr v-for="row in compareRows" :key="row.name" :class="{ pick: row.i === mode }">
                      <td><button type="button" @click="switchMode(row.i)">{{ row.name }}</button></td><td>{{ row.held ? '—' : usd(row.cash) }}</td>
                      <td><template v-if="row.held">—</template><template v-else><b :class="cls(row.net)">{{ usd(row.net) }}</b>{{ row.i === 1 ? '' : '/mo' }}</template></td><td>{{ row.cap ? usd(row.cap) : '—' }}</td>
                    </tr>
                  </table>
                  <div class="dk-hint">{{ wholesale ? 'Buyer figures use each strategy’s ceiling.' : 'Cash and returns use the current purchase price.' }} Flip profit is one-time.</div>
                </template>
              </div>
            </section>
          </div>

          <section class="dk-foot">
            <button type="button" class="hawk" @click="desk(7)"><HhIcon name="radar" :size="20" />Hawk review</button>
            <span class="dk-review">{{ reviewText }}</span>
            <button type="button" @click="reviewDesk()">{{ fileStatus }} ↗</button>
            <button type="button" @click="desk(4)">Seller net</button>
            <button type="button" class="gold" @click="offer()">Create offer ↗</button>
          </section>
          <div class="dk-mobile"><button v-for="m in MOBILE" :key="m.t" type="button" @click="m.go()">{{ m.t }}</button></div>
        </template>
      </main>
    </div>

    <!-- One dialog, as in the kit -->
    <div v-if="dlg" class="dk-back" @mousedown.self="close()">
      <div class="dk-box" :class="{ roomy: dlg === 'desk' }" role="dialog" aria-modal="true">
        <h2>{{ dlgTitle }}<button type="button" class="x" aria-label="Close" @click="close()"><HhIcon name="x" :size="18" /></button></h2>

        <!-- Select a property -->
        <template v-if="dlg === 'choose'">
          <input ref="q" v-model="q" placeholder="Street, ZIP, parcel, owner or CrownKey" />
          <p>Properties · {{ props.length.toLocaleString() }} records in HushHawk{{ deals.length ? ' · ' + deals.length + ' open deals' : '' }}</p>
          <button v-for="x in hits" :key="x.property_id" type="button" class="result" @click="load(x.property_id)">{{ x.address_line1 }} · {{ x.postal_code }}　{{ x.crownKey || x.parcel_raw }}<small v-if="x.deal">　Open deal · {{ x.deal }}</small></button>
          <p v-if="!hits.length">No matches.</p>
          <button type="button" @click="go('/properties')">Browse full directory</button>
        </template>

        <template v-else-if="dlg === 'saved'">
          <p v-if="!savedList">Loading…</p>
          <template v-else>
            <button v-for="x in savedList" :key="x.propertyId" type="button" class="result" @click="load(x.propertyId)">{{ x.address }} · {{ x.zip }}　{{ usd(x.price) }}<small>　{{ MODES[x.mode] }} · {{ x.wholesale ? 'Wholesale' : 'Direct' }} · saved {{ when(x.updatedAt) }}{{ x.updatedBy ? ' by ' + x.updatedBy : '' }}</small></button>
            <p v-if="!savedList.length">Save an analysis to see it here. Saved deals are shared with the team.</p>
          </template>
        </template>

        <!-- Presets and deal overrides -->
        <template v-else-if="dlg === 'edit'">
          <p>{{ formOne ? 'Only changes on this property override the team presets.' : 'Shared defaults for every property. Deal overrides take precedence.' }}{{ !formOne && settingsMeta.presetsBy ? ' Version ' + settingsMeta.presetsVersion + ', last changed by ' + settingsMeta.presetsBy + '.' : '' }}</p>
          <p v-if="!formOne && !isAdmin" class="minus">Only an administrator can change the team presets. Use Costs &amp; terms to adjust this deal.</p>
          <form @submit.prevent="applySettings()">
            <template v-for="g in GROUPS" :key="g[0]">
              <h3>{{ g[0] }}</h3>
              <div class="form">
                <label v-for="(t, k) in g[1]" :key="k">{{ t }}
                  <select v-if="k === 'netRepair'" v-model.number="form[k]"><option :value="0">ARV percentages only</option><option :value="1">Less repairs</option></select>
                  <input v-else v-model.number="form[k]" required type="number" :step="['term', 'oterm', 'balloon'].includes(k) ? 1 : 'any'" :min="['yield', 'dscr', 'term', 'oterm'].includes(k) ? 0.01 : 0" :max="t.includes('%') ? 100 : k.includes('term') || k === 'balloon' ? 60 : 1e8" />
                </label>
              </div>
            </template>
            <p v-if="err" class="minus">{{ err }}</p>
            <div class="dk-flex"><button class="gold" :disabled="!formOne && !isAdmin">Apply {{ formOne ? 'to deal' : 'presets' }}</button></div>
          </form>
          <button type="button" :disabled="!formOne && !isAdmin" @click="resetSettings()">{{ formOne ? 'Clear deal overrides' : 'Restore standard presets' }}</button>
        </template>

        <template v-else-if="dlg === 'facts'">
          <form @submit.prevent="applyFacts()">
            <div class="form"><label>Square feet<input v-model.number="form.sq" type="number" required min="1" max="100000" /></label><label>Bedrooms<input v-model.number="form.beds" type="number" required min="0" max="60" /></label><label>Bathrooms<input v-model.number="form.baths" type="number" required min="0" max="60" step="any" /></label></div>
            <p>County roll: {{ countyFacts }}. Changing facts re-runs the comparable match unless the team picked the comps.</p>
            <button class="gold">Apply facts</button>
          </form>
        </template>

        <!-- Comparable editor -->
        <template v-else-if="dlg === 'comps'">
          <p>Select 3–5 distinct {{ market === 2 ? 'leased or listed properties' : 'closed sales' }} in {{ market === 0 ? 'as-is (unrenovated)' : market === 1 ? 'renovated' : 'similar' }} condition. County sales do not record condition, so confirm it before relying on the median. Values use an unadjusted median.</p>
          <form @submit.prevent="applyComps($event)">
            <div v-for="(a, i) in editRows" :key="i" class="dk-line-wrap">
              <div class="line">
                <input v-model="a.address" aria-label="Comp address" placeholder="Address" />
                <input v-model.number="a.sq" type="number" min="1" max="100000" aria-label="Sq ft" placeholder="Sq ft" />
                <input v-model.number="a.value" type="number" min="1" max="100000000" aria-label="Price or rent" :placeholder="market === 2 ? 'Rent' : 'Price'" />
                <input v-model="a.date" type="date" aria-label="Date" />
                <input v-model="a.active" type="checkbox" aria-label="Use comparable" />
              </div>
              <input v-model="a.source" aria-label="Source" placeholder="Source or sale reference" />
            </div>
            <p v-if="err" class="minus">{{ err }}</p>
            <div class="dk-flex"><button class="gold" value="apply">Apply median to {{ ['as-is value', 'ARV', 'rent'][market] }}</button><button value="keep">Keep current estimate</button></div>
          </form>
          <h3>{{ market === 2 ? 'Rentals near this property' : 'Qualified county sales near this property' }}</h3>
          <p v-if="!poolRows.length">{{ market === 2 ? 'No rental listings were found nearby.' : 'No qualified county sales were found nearby.' }}</p>
          <div v-else class="scroll"><table>
            <thead><tr><th>Address</th><th>Miles</th><th>Sq ft</th><th>Beds</th><th>Date</th><th>Amount</th><th></th></tr></thead>
            <tbody><tr v-for="c in poolRows" :key="c.id"><td>{{ c.address }}</td><td>{{ c.distance != null ? c.distance.toFixed(2) : '—' }}</td><td>{{ c.sq || '—' }}</td><td>{{ c.beds ?? '—' }}</td><td>{{ c.date }}</td><td>{{ usd(c.value) }}</td><td><button type="button" class="mini" @click="addPool(c)">Add</button></td></tr></tbody>
          </table></div>
        </template>

        <template v-else-if="dlg === 'explain'">
          <div v-for="row in explainRows" :key="row[0]" class="pair"><span>{{ row[0] }}</span><b :class="row[2]">{{ row[1] }}</b></div>
          <p>Take the lower of the buyer target and the strategy limit. For wholesale deals, subtract the minimum spread and assignment costs from that amount. The opening offer is capped at that amount. Steps add {{ s.step }}% of ARV and stop at the limit. Identical offers mean there is no more room.</p>
          <p>{{ CAP_TEXT[mode] }}</p>
          <p>Wholesale assumes an assignment. Strategy figures above use the entered purchase price. At the buyer ceiling of {{ usd(r.buyer) }}, the buyer’s flip profit would be {{ usd(r.flip + nv.price - r.buyer) }}.</p>
          <button type="button" class="gold" @click="edit(true)">Change assumptions</button>
        </template>

        <template v-else-if="dlg === 'offer'">
          <p>Only the selected price appears on the seller sheet. Your internal limits stay private.</p>
          <template v-for="(o, i) in r.offers" :key="i"><button v-if="o > 0" type="button" class="result" @click="offerPrice = o; audience = 0; report()">{{ ['Opening', 'Second', 'Third', 'Same-day maximum'][i] }}　{{ usd(o) }}</button></template>
        </template>

        <!-- Client report -->
        <template v-else-if="dlg === 'report'">
          <div class="form">
            <label>Audience<select :value="audience" @change="setAudience(+$event.target.value)"><option :value="0">Seller</option><option :value="1">Buyer</option><option :value="2">Internal only</option></select></label>
            <label>Prepared for<input v-model="client" maxlength="65" /></label>
            <label>Prepared by<input v-model="agent" maxlength="80" /></label>
          </div>
          <textarea v-model="notes" maxlength="350" placeholder="Client-facing notes" class="dk-notes"></textarea>
          <div class="dk-flex"><button type="button" class="gold" @click="printHtml(sheet())">Print / Save PDF</button><button type="button" @click="csv()">Spreadsheet CSV</button><button type="button" @click="emailDraft()">Draft email</button><button v-if="offerPrice" type="button" @click="offerPrice = 0">Remove offer</button></div>
          <p v-if="err" class="minus">{{ err }}</p>
          <div class="dk-preview" v-html="sheet()"></div>
        </template>

        <template v-else-if="dlg === 'help'">
          <p>Choose a property by CrownKey, parcel, owner, ZIP or address. The analyzer matches qualified county sales and nearby rents to the property and takes the median of the accepted records. Edit facts and review comparables, then apply each group’s median or keep the team’s own value.</p>
          <p>Buy &amp; Hold models bank financing. Flip estimates resale profit. Rental uses unleveraged income. Owner Finance models buying with a seller loan.</p>
          <p>Administrators set the team presets once. Costs &amp; terms overrides them for one deal. Save deal before switching properties; saved deals are shared with the team and update the ARV, as-is value and repairs on the property. Changing the strategy keeps your inputs.</p>
          <p>Use Create offer for one seller-facing price. Nothing is sent from this page: Draft email opens your own mail app and you attach the PDF yourself.</p>
          <button type="button" @click="savedDeals()">Saved deals</button>
        </template>

        <template v-else-if="dlg === 'economics'">
          <p>{{ MODES[mode] }} · {{ wholesale ? 'Buyer at ceiling' : 'Direct purchase' }}</p>
          <div v-for="row in economicsRows" :key="row[0]" class="pair"><span>{{ row[0] }}</span><b>{{ row[1] }}</b></div>
          <p>Cash in excludes selling expenses. All results are pre-tax estimates.</p>
          <div class="dk-flex"><button type="button" class="gold" @click="stressView()">Test downside</button><button type="button" @click="edit(true)">Edit costs</button><button type="button" @click="desk(5)">Compare financing</button></div>
        </template>

        <template v-else-if="dlg === 'stress'">
          <p>{{ wholesale ? 'Buyer at ceiling' : 'Direct purchase' }} · {{ usd(reportPrice(mode)) }} · {{ MODES[mode] }}</p>
          <div class="form">
            <label>{{ mode === 1 ? 'Resale reduction %' : 'Rent reduction %' }}<input v-model.number="form.decline" type="number" min="0" max="100" step="any" /></label>
            <label v-if="mode === 1">Extra repairs %<input v-model.number="form.overrun" type="number" min="0" max="1000" step="any" /></label>
            <label>{{ mode === 1 ? 'Extra holding cost $' : 'Other cost / month $' }}<input v-model.number="form.extra" type="number" min="0" max="100000000" step="any" /></label>
          </div>
          <p v-if="!stressOut">Check amounts. Decline must be between 0 and 100%.</p>
          <template v-else>
            <div class="tiles"><div><small>Base net</small><strong>{{ usd(stressOut.base) }}</strong></div><div><small>Stressed net</small><strong :class="cls(stressOut.net)">{{ usd(stressOut.net) }}</strong></div><div><small>Revised seller cap</small><strong>{{ usd(stressOut.cap) }}</strong></div></div>
            <p>{{ mode === 1 ? 'One-time result.' : 'Monthly result.' }} The purchase price stays fixed. The revised cap applies the changed assumptions to a new offer.</p>
          </template>
          <button type="button" @click="close()">Back to model</button>
        </template>

        <!-- Management review -->
        <template v-else-if="dlg === 'review'">
          <small>{{ p.address }}　·　{{ p.crown }}　·　{{ MODES[mode] }}</small>
          <div class="tiles"><div><small>Seller price</small><strong>{{ usd(v.price) }}</strong></div><div><small>Maximum</small><strong>{{ usd(r.hard) }}</strong></div><div><small>Room</small><strong :class="cls(r.hard - nv.price)">{{ usd(r.hard - nv.price) }}</strong></div></div>
          <div class="statusbox">{{ reviewText }}</div>
          <form class="signoff" @submit.prevent="submitReview($event)">
            <label>Reviewer or team<input v-model="form.who" maxlength="50" required placeholder="Name or initials" /></label>
            <label>Decision notes<textarea v-model="form.note" rows="2" required maxlength="450" placeholder="Explain the evidence or follow-up needed"></textarea></label>
            <label v-for="(t, i) in REVIEW_CHECKS" :key="i"><input v-model="form.checks[i]" type="checkbox" />{{ t }}</label>
            <div class="dk-flex"><button value="On hold" :disabled="busy">Put on hold</button><button value="In review" :disabled="busy">Queue for review</button><button value="Reviewed" class="gold" :disabled="busy || !reviewOk">Mark reviewed</button></div>
            <span class="minus">{{ err }}</span>
          </form>
          <p>Each decision is kept with the reviewer's name and the analysis it covered. Changed assumptions require a new review. A decision is not an approval to send an offer.</p>
          <button type="button" @click="queueView()">Open review queue</button>
          <h3>Decision history</h3>
          <div v-for="a in reviews" :key="a.id" class="cardrow"><b>{{ a.status }} · {{ a.who }}</b>　{{ when(a.date) }}<p>{{ a.note }}</p><small>{{ usd(a.price) }} · {{ MODES[a.mode] }} · {{ a.route }} · {{ usd(a.hard) }} limit{{ a.by && a.by !== a.who ? ' · signed in as ' + a.by : '' }}</small></div>
          <p v-if="!reviews.length">No decisions recorded yet.</p>
        </template>

        <template v-else-if="dlg === 'queue'">
          <p v-if="!queueRows">Loading…</p>
          <template v-else>
            <div class="tiles"><div><small>Needs review</small><strong>{{ queueRows.filter(a => ['In review', 'Review again'].includes(a.status)).length }}</strong></div><div><small>On hold</small><strong>{{ queueRows.filter(a => a.status === 'On hold').length }}</strong></div><div><small>Reviewed</small><strong>{{ queueRows.filter(a => a.status === 'Reviewed').length }}</strong></div></div>
            <p>Latest decision per property. Prices show the last submitted version.</p>
            <div v-if="queueRows.length" class="scroll"><table><thead><tr><th>Property</th><th>Reviewer</th><th>Price</th><th>Status</th><th></th></tr></thead>
              <tbody><tr v-for="a in queueRows" :key="a.id"><td>{{ a.address }}</td><td>{{ a.who }}</td><td>{{ usd(a.price) }}</td><td>{{ a.status }}</td><td><button type="button" class="mini" @click="openReview(a.propertyId)">Open</button></td></tr></tbody></table></div>
            <p v-else>No decisions recorded yet.</p>
            <button v-if="p" type="button" class="gold" @click="reviewDesk()">Review active property</button>
          </template>
        </template>

        <!-- Market evidence -->
        <template v-else-if="dlg === 'evidence'">
          <small>{{ p.address }} · {{ p.parcel }} · {{ customComps ? 'TEAM SELECTION' : 'AUTOMATIC MATCH' }}</small>
          <p>Within {{ cfg.radius }} mi · {{ cfg.days }} days · ±{{ cfg.size }}% living area · {{ cfg.minimum }}–{{ cfg.maximum }} records. {{ customComps ? 'Manual selection. Distances require verification.' : 'Median of accepted prices.' }}</p>
          <template v-for="(set, i) in sets" :key="i">
            <h3>{{ TYPES[i] }} · {{ v[CATS[i]] > 0 ? usd(v[CATS[i]]) : 'Review required' }}</h3>
            <div class="dk-hint">
              <template v-if="manual[CATS[i]] != null">Protected manual value · <button type="button" class="mini" @click="releaseValue(i)">Use feed</button></template>
              <template v-if="scan && !customComps && scan.groups[i]"> {{ scan.groups[i].reason || 'Spread ' + pc(scan.groups[i].spread) }}</template>
              <template v-if="i === 1"> · County sales do not record condition; confirm each sale was renovated.</template>
            </div>
            <div v-if="set.filter(x => x.active).length" class="scroll"><table><thead><tr><th>Address</th><th>Miles</th><th>Sq ft</th><th>Date</th><th>Source</th><th>Amount</th></tr></thead>
              <tbody><tr v-for="x in set.filter(y => y.active)" :key="x.id || x.address"><td>{{ x.address }}</td><td>{{ x.distance != null ? Number(x.distance).toFixed(2) : '—' }}</td><td>{{ x.sq }}</td><td>{{ x.date }}</td><td>{{ x.source }}</td><td>{{ usd(x.value) }}</td></tr></tbody></table></div>
            <p v-else>No accepted records.</p>
            <div v-if="i === 1 && countyEst" class="pair"><span>County sales estimate: {{ usd(countyEst.arv) }} · median of {{ countyEst.count }} qualified sales within {{ compsInfo && compsInfo.miles || '?' }} mi, any condition, {{ usd(countyEst.medianPricePerSqft) }}/sf</span><button type="button" class="mini" @click="useFigure('arv', countyEst.arv)">Use as team value</button></div>
            <div v-if="i === 2 && rentInfo && rentInfo.rent" class="pair"><span>{{ rentInfo.sourceName }}: {{ usd(rentInfo.rent) }}/mo{{ rentInfo.low ? ' · range ' + usd(rentInfo.low) + '–' + usd(rentInfo.high) : '' }}{{ rentInfo.note ? ' · ' + rentInfo.note : '' }}</span><button type="button" class="mini" @click="useFigure('rent', rentInfo.rent)">Use as team value</button></div>
          </template>
          <p>{{ !customComps && scan ? scan.rejected.length + ' excluded by matching rules. ' : '' }}Sources: {{ compsInfo && compsInfo.source || 'county sales unavailable' }}{{ compsInfo && compsInfo.salesThrough ? ' (sales through ' + compsInfo.salesThrough + ')' : '' }}; {{ rentInfo && rentInfo.sourceName || 'rents unavailable' }}{{ rentInfo && rentInfo.source === 'rentcast' ? ' (asking rents, not signed leases)' : '' }}.</p>
          <p v-if="err" class="minus">{{ err }}</p>
          <div class="dk-flex"><button type="button" class="gold" :disabled="busy" @click="refreshMarket()">{{ busy ? 'Refreshing…' : 'Refresh comps' }}</button><button type="button" @click="backOffice()">Back office</button><button type="button" @click="exitPlan()">Disposition pricing</button></div>
        </template>

        <template v-else-if="dlg === 'exit'">
          <p>{{ p.address }} · Based on the flip model, independent of the selected tab.</p>
          <p v-if="!exitData">Pricing held. Review comparable evidence and deal limits.</p>
          <template v-else>
            <div class="tiles"><div><small>As-is estimate</small><strong>{{ usd(v.asis) }}</strong></div><div><small>Buyer price ceiling</small><strong>{{ usd(exitData.exit) }}</strong></div><div><small>Renovated resale</small><strong>{{ usd(v.arv) }}</strong></div></div>
            <div v-for="row in exitData.rows" :key="row[0]" class="pair"><span>{{ row[0] }}</span><b :class="row[2]">{{ row[1] }}</b></div>
            <p>The buyer ceiling is the lower of your percentage target and the price that preserves the required buyer profit. It is a negotiating limit, not a committed bid. Renovated resale assumes the planned work is complete.</p>
          </template>
          <div class="dk-flex"><button type="button" @click="sourcePanel()">Inspect comparables</button><button type="button" @click="edit(true)">Adjust costs</button></div>
        </template>

        <!-- Back office -->
        <template v-else-if="dlg === 'office'">
          <small>BACK OFFICE　/　TEAM SETTINGS</small>
          <div class="dk-flex"><button type="button" @click="incoming()">Incoming deals</button><button type="button" @click="edit(false)">Acquisition &amp; finance rules</button><button v-if="p" type="button" @click="sourcePanel()">Pricing evidence</button></div>
          <form @submit.prevent="saveRules()">
            <label class="dk-check"><input v-model="form.auto" type="checkbox" :true-value="1" :false-value="0" /> Match comparables automatically when a property opens</label>
            <h3>Comparable rules</h3>
            <div class="form"><label v-for="(t, k) in RULE_LABELS" :key="k">{{ t }}<input v-model.number="form[k]" type="number" required step="any" min="0" max="100000000" /></label></div>
            <p>The repair fallback is offered only when a property has no repair budget; the team chooses whether to use it. Filters require matching property type. County sales do not record condition, so the team confirms which sales were renovated.</p>
            <p v-if="!isAdmin" class="minus">Only an administrator can change the comparable rules.</p>
            <p v-if="err" class="minus">{{ err }}</p>
            <button class="gold" :disabled="!isAdmin || busy">Save settings</button>
          </form>
          <h3>Provider connections</h3>
          <p>Credentials stay on the HushHawk server. Nothing on this page sends data to a provider.</p>
          <div v-for="pr in providers" :key="pr[0]" class="pair"><span><b>{{ pr[0] }}</b>　<em :class="pr[3] ? 'plus' : 'minus'">{{ pr[3] ? 'Connected' : 'Not connected' }}</em><br><small>{{ pr[1] }}</small></span><a target="_blank" rel="noopener" :href="pr[2]">Provider ↗</a></div>
        </template>

        <template v-else-if="dlg === 'incoming'">
          <p>Open pipeline deals and properties added in the last 60 days. Figures shown come from a saved analysis or the county sales estimate already prepared for the property.</p>
          <div class="dk-flex"><button type="button" class="gold" @click="go('/properties')">Open Properties</button><button type="button" @click="backOffice()">Settings</button></div>
          <p v-if="!incomingRows">Loading…</p>
          <div v-else-if="incomingRows.length" class="scroll"><table><thead><tr><th>Property</th><th>ARV</th><th>Rent</th><th>Status</th><th></th></tr></thead>
            <tbody><tr v-for="x in incomingRows" :key="x.propertyId"><td>{{ x.address }}<small v-if="x.inPipeline">　In pipeline</small></td><td>{{ usd(x.arv) }}</td><td>{{ usd(x.rent) }}</td><td>{{ x.analyzed ? 'Analyzed ' + when(x.analyzedAt) : x.arv ? 'County estimate' : 'Needs review' }}</td><td><button type="button" class="mini" @click="load(x.propertyId)">Open</button></td></tr></tbody></table></div>
          <p v-else>No new properties or open deals.</p>
        </template>

        <!-- Deal Memory room: eight internal tools -->
        <template v-else-if="dlg === 'desk'">
          <small>{{ p.address }}　/　{{ p.crown }}　/　{{ MODES[mode] }} · {{ wholesale ? 'Wholesale' : 'Direct' }}</small>
          <div class="ribbon"><button v-for="(t, i) in TABS" :key="t" type="button" :class="{ gold: dk === i }" @click="desk(i)">{{ t }}</button></div>

          <!-- Memory -->
          <template v-if="dk === 0">
            <template v-if="mem.view === 'example'">
              <div class="story"><b>Training example · Completed flip</b>　Excluded from your portfolio.</div>
              <perf :rec="EXAMPLE.rec" :a="EXAMPLE.a" :h="H" />
              <button type="button" @click="mem.view = 'main'">Back to this property</button>
            </template>
            <template v-else-if="mem.view === 'snapshot' && memRec">
              <button type="button" @click="mem.view = 'main'">‹ Return</button>
              <h3>Frozen inputs · {{ kind(memRec.type) }}</h3>
              <div v-for="(t, k) in LABELS" :key="k" class="pair"><span>{{ t }}</span><b>{{ usd(memRec.snapshot.v && memRec.snapshot.v[k]) }}</b></div>
              <div class="pair"><span>Maximum offer at lock</span><b>{{ usd(memRec.limit) }}</b></div><div class="pair"><span>Route</span><b>{{ memRec.snapshot.wholesale ? 'Wholesale' : 'Direct' }}</b></div>
              <template v-for="g in GROUPS" :key="g[0]"><h3>{{ g[0] }}</h3><div v-for="(t, k) in g[1]" :key="k" class="pair"><span>{{ t }}</span><b>{{ memRec.snapshot.s && memRec.snapshot.s[k] }}</b></div></template>
              <template v-for="(set, i) in (memRec.snapshot.sets || [])" :key="'s' + i"><h3>{{ TYPES[i] }}</h3>
                <div class="scroll"><table><thead><tr><th>Address</th><th>Value</th><th>Date</th></tr></thead><tbody><tr v-for="x in set.filter(y => y.active)" :key="x.address"><td>{{ x.address }}</td><td>{{ usd(x.value) }}</td><td>{{ x.date }}</td></tr></tbody></table></div></template>
            </template>
            <template v-else-if="mem.view === 'actual' && memRec">
              <form @submit.prevent="saveActuals()">
                <div class="story">Enter actual {{ kind(memRec.type) }} results. {{ memRec.type === 1 ? 'Other costs include financing, holding, closing and selling, excluding repairs.' : memRec.type === 4 ? 'Use the actual buyer price and assignment expenses.' : 'Use one representative month. Record zero debt if purchased with cash.' }}</div>
                <div class="form"><label v-for="(t, k) in descriptors(memRec.type)" :key="k">{{ t }}<input v-model.number="form[k]" type="number" required step="any" min="0" max="100000000" /></label></div>
                <label>What changed? Include the supporting record or correction reason.<textarea v-model="form.reason" required maxlength="350"></textarea></label>
                <p v-if="err" class="minus">{{ err }}</p>
                <div class="dk-flex"><button class="gold" :disabled="busy">Save actuals</button><button type="button" @click="mem.view = 'main'">Cancel</button></div>
              </form>
            </template>
            <template v-else>
              <template v-if="!memRec">
                <div class="story"><b>Save the numbers you agreed to.</b> Lock the original estimate before the deal changes. At closing, enter the actual costs and see what changed. The strategy plan assumes purchase at the entered seller price. The assignment plan captures your net fee. The buyer’s ceiling is a separate scenario.</div>
                <div class="dk-flex"><button type="button" class="gold" :disabled="busy" @click="lockPlan(mode)">Lock {{ MODES[mode] }} at {{ usd(v.price) }}</button><button v-if="wholesale" type="button" :disabled="busy" @click="lockPlan(4)">Lock assignment</button><button type="button" @click="mem.view = 'example'">See worked example</button></div>
                <div class="tiles"><div><small>Current strategy</small><strong>{{ MODES[mode] }}</strong></div><div><small>Forecast {{ [0, 2, 3].includes(mode) ? '/ mo' : '' }}</small><strong>{{ usd(r.returns[mode]) }}</strong></div><div><small>Assignment spread</small><strong>{{ wholesale ? usd(r.spread) : 'Direct' }}</strong></div></div>
                <cmp :rec="{ type: mode, plan: forecast(mode) }" :h="H" />
                <p>Project days default to 90. Set the schedule in Repairs. Locking a plan preserves the inputs and comparable selections even if presets change.</p>
              </template>
              <template v-else>
                <div class="dk-flex">
                  <select v-model.number="mem.idx" aria-label="Plan history"><option v-for="(b, i) in book" :key="b.id" :value="i">{{ kind(b.type) }} · {{ when(b.date) }} · #{{ book.length - i }}</option></select>
                  <button type="button" class="gold" @click="actualForm()">{{ memLast ? 'Correct actuals' : 'Record actuals' }}</button>
                  <button type="button" @click="mem.view = 'snapshot'">Review assumptions</button>
                  <button v-if="memLast" type="button" @click="printMemory()">Print review</button>
                  <button type="button" @click="desk(1)">Portfolio lessons</button>
                </div>
                <perf :rec="memRec" :a="memLast" :h="H" />
                <div class="dk-flex"><button type="button" class="gold" :disabled="busy" @click="lockPlan(mode)">Lock {{ MODES[mode] }} at {{ usd(v.price) }}</button><button v-if="wholesale" type="button" :disabled="busy" @click="lockPlan(4)">Lock assignment</button><button type="button" @click="mem.view = 'example'">See worked example</button></div>
                <template v-if="memRec.revisions.length"><h3>Review log</h3>
                  <div v-for="a in memRec.revisions.slice().reverse()" :key="a.id" class="pair"><span>{{ when(a.date) }} · {{ a.note }}{{ a.by ? ' · ' + a.by : '' }}</span><b>{{ usd(resultFor(memRec.type, a)) }}</b></div></template>
              </template>
              <p v-if="err" class="minus">{{ err }}</p>
            </template>
          </template>

          <!-- Portfolio -->
          <template v-else-if="dk === 1">
            <div class="dk-flex">
              <select v-model.number="pf.t" aria-label="Strategy filter"><option v-for="(x, i) in [...MODES, 'Assignment']" :key="x" :value="i">{{ x }}</option></select>
              <button type="button" @click="pf.zip = !pf.zip">{{ pf.zip ? 'Show all ZIPs' : 'Only ' + p.zip }}</button>
              <button type="button" @click="pf.demo = !pf.demo">{{ pf.demo ? 'Exit training example' : 'See example portfolio' }}</button>
            </div>
            <template v-if="pf.scenario">
              <h3>Review before applying</h3>
              <div v-for="row in pf.scenario.rows" :key="row[0]" class="pair"><span>{{ row[0] }}</span><b>{{ row[1] }}</b></div>
              <p>Use once on the original repair estimate. Do not stack this adjustment on a budget that already includes a contingency.</p>
              <div class="dk-flex"><button type="button" class="gold" @click="applyRepair(pf.scenario.revised)">Apply to working deal</button><button type="button" @click="pf.scenario = null">Cancel</button></div>
            </template>
            <template v-else>
              <div class="story" v-if="pf.demo"><b>Training data only.</b> Five fictional flips.</div>
              <div class="story" v-else>Latest recorded outcome per property for this strategy, across the team. Corrections replace prior results in these totals.</div>
              <p v-if="!pf.demo && outcomeRows === null">Loading…</p>
              <template v-else>
                <div class="tiles"><div><small>Closed records</small><strong>{{ portfolioData.rows.length }}</strong></div><div><small>Net difference{{ [0, 2, 3].includes(portfolioData.t) ? ' / mo' : '' }}</small><strong :class="portfolioData.rows.length ? cls(portfolioData.total) : ''">{{ portfolioData.rows.length ? usd(portfolioData.total) : '—' }}</strong></div><div><small>Median repair error</small><strong>{{ portfolioData.rates.length ? pc(portfolioData.d * 100) : '—' }}</strong></div></div>
                <div v-if="portfolioData.rows.length" class="scroll"><table><thead><tr><th>Property</th><th>Plan</th><th>Actual</th><th>Net change</th><th>Days ±</th></tr></thead>
                  <tbody><tr v-for="(b, i) in portfolioData.rows" :key="i"><td>{{ b.address }}</td><td>{{ usd(resultFor(portfolioData.t, b.plan)) }}</td><td>{{ usd(resultFor(portfolioData.t, b.a)) }}</td><td><b :class="cls(portfolioData.gap(b))">{{ usd(portfolioData.gap(b)) }}</b></td><td>{{ b.a.days - b.plan.days }}</td></tr></tbody></table></div>
                <p v-else>Lock a plan and record actuals to start a history. Try the example portfolio to see the comparison.</p>
                <div v-if="portfolioData.t !== 4" class="cardrow">{{ portfolioData.rates.length }} usable repair budgets. {{ portfolioData.rates.length < 3 ? 'Collect at least three before testing a contingency.' : portfolioData.d <= 0 ? 'No extra contingency suggested.' : 'Test ' + pc(portfolioData.d * 100) + ' on the current repair budget. ' + usd(v.repair) + ' → ' + usd(nv.repair * (1 + portfolioData.d)) + '. This is a historical scenario only.' }}</div>
                <button v-if="portfolioData.can && portfolioData.d > 0" type="button" class="gold" @click="scenarioBudget(portfolioData.d)">Preview revised budget</button>
              </template>
            </template>
          </template>

          <!-- Negotiate -->
          <template v-else-if="dk === 2">
            <div class="story">Move the seller price to see the effect on your margin. The buyer ceiling stays fixed. Enter a target below to solve backward.</div>
            <div class="form">
              <label>Seller asking price $<input v-model.number="form.ask" type="number" required step="any" min="0" max="100000000" /></label>
              <label>{{ wholesale ? 'Desired net assignment $' : mode === 1 ? 'Desired flip profit $' : mode === 2 ? 'Target cash yield %' : 'Monthly cash flow $' }}<input v-model.number="form.goal" type="number" required step="any" min="0" max="100000000" /></label>
              <label>Seller wants to net $<input v-model.number="form.walk" type="number" required step="any" min="0" max="100000000" /></label>
            </div>
            <input v-model.number="form.ask" type="range" aria-label="Negotiated price" step="100" min="0" :max="Math.max(nv.arv, nv.price, 1000)" class="dk-range" />
            <p v-if="!nego">Enter valid nonnegative amounts.</p>
            <template v-else>
              <div class="tiles"><div><small>{{ wholesale ? 'Net spread' : 'Strategy result' }}</small><strong :class="cls(nego.result)">{{ usd(nego.result) }}</strong></div><div><small>Target ceiling</small><strong>{{ usd(nego.max) }}</strong></div><div><small>Price room</small><strong :class="cls(nego.max - nego.ask)">{{ usd(nego.max - nego.ask) }}</strong></div></div>
              <div class="pair"><span>Estimated seller net</span><b>{{ usd(nego.ask - nego.ded) }}</b></div><div class="pair"><span>Price needed for seller net</span><b>{{ nego.walk ? usd(nego.floor) : 'No target' }}</b></div><div class="pair"><span>Buyer limit</span><b>{{ usd(nego.buyer) }}</b></div>
              <div class="cardrow">{{ nego.walk && nego.floor > nego.max ? 'No overlap. The seller needs ' + usd(nego.floor - nego.max) + ' more than the target permits.' : nego.ok ? 'Inside both limits. Confirm the numbers before making an offer.' : nego.ask > nego.max ? 'Reduce price by ' + usd(nego.ask - nego.max) + ' or revisit assumptions.' : 'Check the seller minimum and required inputs.' }}</div>
              <div class="dk-flex"><button v-if="nego.ok" type="button" class="gold" @click="usePrice(nego.ask); close()">Use this price</button><button type="button" @click="desk(4)">Edit payoff amounts</button><button type="button" @click="explain()">Review original limits</button></div>
            </template>
          </template>

          <!-- Repairs & timeline -->
          <template v-else-if="dk === 3">
            <div class="story">Start with the current budget under Other scope, or distribute an allowance by condition. Confirm each line with a quote.</div>
            <div class="dk-flex"><button v-for="(x, i) in ['Cosmetic', 'Moderate', 'Heavy', 'Full gut']" :key="x" type="button" @click="scopePreset(i)">{{ x }}</button></div>
            <form @submit.prevent="applyScope()">
              <div class="form"><label v-for="(t, k) in REPAIR_LABELS" :key="k">{{ t }}<input v-model.number="form[k]" type="number" required step="any" min="0" max="100000000" /></label></div>
              <template v-if="scopeOut">
                <div class="tiles"><div><small>Repairs with buffer</small><strong>{{ usd(scopeOut.budget) }}</strong></div><div><small>Flip carry + finance</small><strong>{{ usd(scopeOut.carry) }}</strong></div><div><small>30-day delay</small><strong>{{ usd(30 * (form.daily || 0)) }}</strong></div></div>
                <p>Replaces the current repair and flip holding budgets. A 30-day delay would reduce modeled resale profit to {{ usd(nv.arv - nv.price - s.closing - r.sold - scopeOut.budget - scopeOut.carry - 30 * (form.daily || 0)) }}.</p>
              </template>
              <p v-if="err" class="minus">{{ err }}</p>
              <button class="gold">Apply repairs and flip carry</button>
            </form>
          </template>

          <!-- Seller net -->
          <template v-else-if="dk === 4">
            <div class="story">Enter non-overlapping deductions. Zero means no allowance entered. Verify the payoff and any unpaid charges before relying on this estimate.</div>
            <form @submit.prevent="saveNet()">
              <div class="form"><label>Offer price<input v-model.number="form.netAsk" type="number" required step="any" min="0" max="100000000" /></label><label v-for="(t, k) in NET_LABELS" :key="k">{{ t }}<input v-model.number="form[k]" type="number" required step="any" min="0" max="100000000" /></label></div>
              <label>Prepared for<input v-model="form.recipient" maxlength="75" placeholder="Client name" /></label>
              <div class="tiles"><div><small>Offer</small><strong>{{ usd(form.netAsk) }}</strong></div><div><small>Deductions</small><strong>{{ usd(netDed) }}</strong></div><div><small>{{ (form.netAsk || 0) - netDed < 0 ? 'Shortfall' : 'Estimated proceeds' }}</small><strong :class="cls((form.netAsk || 0) - netDed)">{{ usd((form.netAsk || 0) - netDed) }}</strong></div></div>
              <div class="dk-flex"><button class="gold" :disabled="busy">Save deductions</button><button type="button" @click="printHtml(netSheet())">Print seller sheet</button></div>
            </form>
            <div class="dk-preview" v-html="netSheet()"></div>
          </template>

          <!-- Finance -->
          <template v-else-if="dk === 5">
            <div class="story">Compare the same purchase and operating budget. Preview a refinance independently of your active loan.</div>
            <div class="scroll"><table><thead><tr><th>Structure</th><th>Cash in</th><th>Payment / mo</th><th>Net / mo</th><th>Cash return</th></tr></thead><tbody>
              <tr><td>Bank</td><td>{{ usd(r.bank.invest) }}</td><td>{{ usd(r.bank.payment) }}</td><td><b :class="cls(r.bank.flow)">{{ usd(r.bank.flow) }}</b></td><td>{{ pc(r.bank.coc) }}</td></tr>
              <tr><td>All cash</td><td>{{ usd(nv.price + nv.repair + s.closing) }}</td><td>—</td><td><b :class="cls(r.noi)">{{ usd(r.noi) }}</b></td><td>{{ pc(r.yield) }}</td></tr>
              <tr><td>Owner</td><td>{{ usd(r.owner.invest) }}</td><td>{{ usd(r.owner.payment) }}</td><td><b :class="cls(r.owner.flow)">{{ usd(r.owner.flow) }}</b></td><td>{{ pc(r.owner.coc) }}</td></tr>
            </tbody></table></div>
            <h3>Refinance scenario</h3>
            <div class="form"><label v-for="(t, k) in REFI_LABELS" :key="k">{{ t }}<input v-model.number="form[k]" type="number" required step="any" min="0" max="100000000" /></label></div>
            <p v-if="!refi">Check loan assumptions.</p>
            <template v-else>
              <div class="tiles"><div><small>New loan</small><strong>{{ usd(refi.loan) }}</strong></div><div><small>Net cash released</small><strong :class="cls(refi.cash)">{{ usd(refi.cash) }}</strong></div><div><small>Net per month</small><strong :class="cls(refi.net)">{{ usd(refi.net) }}</strong></div></div>
              <div class="pair"><span>New principal &amp; interest</span><b>{{ usd(refi.amt) }}</b></div><div class="pair"><span>Annual NOI / debt service</span><b>{{ refi.amt ? ratio(r.noi / refi.amt) : '—' }}</b></div>
              <p>Verify current payoff, costs, rate and value. Negative proceeds require cash. Financing availability is unknown.</p>
            </template>
            <button type="button" @click="edit(true)">Edit base financing</button>
          </template>

          <!-- Buyer fit -->
          <template v-else-if="dk === 6">
            <p v-if="buyersErr" class="minus">{{ buyersErr }}</p>
            <div class="story"><b>{{ buyerFit.filter(a => !a.fail.length).length }} potential buyers</b> at {{ usd(Math.floor(r.buyer)) }} · {{ p.type }} in {{ p.zip }}. Matches use each cash buyer's recorded areas, property types and budget. Funding and purchase intent are unverified unless proof of funds is marked.</div>
            <div v-if="buyerFit.length" class="scroll"><table><thead><tr><th>Buyer</th><th>Types</th><th>Budget</th><th>ZIPs</th><th>Proof of funds</th><th>Review</th></tr></thead>
              <tbody><tr v-for="x in buyerFit" :key="x.b.id"><td>{{ x.b.name }}{{ x.b.company ? ' · ' + x.b.company : '' }}</td><td>{{ x.b.types || 'Any' }}</td><td>{{ x.b.max ? usd(Number(x.b.max)) : 'Not recorded' }}</td><td>{{ (x.b.zips || []).join(', ') || 'Any' }}</td><td>{{ x.b.pofVerified ? 'Verified' : '—' }}</td><td><span v-if="x.fail.length">{{ x.fail.join(', ') }}</span><b v-else class="plus">Fit</b></td></tr></tbody></table></div>
            <p v-else>No cash buyers are recorded yet.</p>
            <p>Buyer details are kept on the Cash Buyers page. Nothing is sent to a buyer from here.</p>
            <button type="button" class="gold" @click="go('/cash-buyers')">Open Cash Buyers</button>
          </template>

          <!-- Hawk review -->
          <template v-else-if="dk === 7">
            <template v-if="riskView === 'screen'">
              <div class="story">Review size, source and age before using the median. Flags use a 15% size difference and 90 days as starting points. Verify location and condition independently.</div>
              <template v-for="(set, i) in sets" :key="i">
                <h3>{{ TYPES[i] }}　<button type="button" class="mini" @click="market = i; comps()">Edit</button></h3>
                <div class="scroll"><table><thead><tr><th>Property</th><th>Sq ft ±</th><th>Record date</th><th>Source</th><th>Flag</th></tr></thead>
                  <tbody><tr v-for="a in set.filter(x => x.active)" :key="a.id || a.address"><td>{{ a.address }}</td><td>{{ nv.sq ? pc((a.sq / nv.sq - 1) * 100) : '—' }}</td><td>{{ a.date }}</td><td>{{ a.source }}</td><td>{{ compFlag(a, i) }}</td></tr></tbody></table></div>
              </template>
              <button type="button" @click="riskView = ''">‹ Back</button>
            </template>
            <template v-else>
              <div class="story"><b>{{ riskData.eligible ? 'Review evidence before offering' : 'Hold the offer' }}</b> · {{ reviewText }}</div>
              <div class="tiles"><div><small>Checks met</small><strong>{{ riskData.score }} / 5</strong></div><div><small>Largest offer capacity</small><strong>{{ riskData.alt.z.hard ? riskData.alt.name : 'None' }}</strong></div><div><small>At that limit</small><strong>{{ usd(riskData.alt.z.hard) }}</strong></div></div>
              <p>Capacity compares seller ceilings, not returns across different time periods. Checks measure completeness, not probability of success.</p>
              <div v-for="(t, i) in riskData.tests" :key="i" class="pair"><span :class="t[0] ? 'plus' : 'minus'"><HhIcon :name="t[0] ? 'checkCircle' : 'dot'" :size="15" /> {{ t[1] }}</span><button type="button" class="mini" @click="riskGo(i)">Review</button></div>
              <h3>Downside scenarios · direct investment at entered price</h3>
              <div class="scroll"><table><thead><tr><th>Scenario</th><th>Result</th></tr></thead><tbody><tr v-for="row in riskData.rows" :key="row[0]"><td>{{ row[0] }}</td><td><b v-if="typeof row[1] === 'number'" :class="row[2] === false ? '' : cls(row[1])">{{ usd(row[1]) }}</b><template v-else>{{ row[1] }}</template></td></tr></tbody></table></div>
              <button type="button" class="gold" @click="riskView = 'screen'">Inspect comparable evidence</button>
            </template>
          </template>
          <footer>TEAM WORKSPACE　·　Saved in HushHawk　·　Estimates require review</footer>
        </template>

        <template v-else-if="dlg === 'note'"><p>{{ noteText }}</p><button v-if="noteAction" type="button" class="gold" @click="noteAction.go()">{{ noteAction.t }}</button></template>
      </div>
    </div>
    <div v-if="toastMsg" class="dk-toast" role="status">{{ toastMsg }}</div>
  </div>
</template>

<script>
import { h } from 'vue';
import { calc, pay, defaults as STD, rank, rules as RULES0, categories as CATS, median as mid, modes as MODES, types as TYPES } from './dealEngine.js';

const LABELS = { price: 'Purchase price', arv: 'After-repair value', asis: 'As-is value', repair: 'Repairs', rent: 'Monthly rent', tax: 'Annual taxes', ins: 'Annual insurance' };
const GROUPS = [['Offer rules', { buy: 'Acquisition % of ARV', buyer: 'Buyer ceiling % of ARV', step: 'Offer step % of ARV', netRepair: 'Deduct repairs from targets', spread: 'Minimum net spread $', fee: 'Wholesale costs $' }], ['Closing and resale', { closing: 'Purchase closing $', sell: 'Selling costs %', carry: 'Flip holding + finance $', profit: 'Minimum flip profit $' }], ['Rental operations', { vac: 'Vacancy %', manage: 'Management % collected', reserve: 'Upkeep % gross rent', other: 'Other costs $ / month', yield: 'Minimum rental yield %', cash: 'Minimum cash flow $ / mo', dscr: 'Minimum NOI coverage ×' }], ['Buy & Hold · bank loan', { down: 'Down payment %', rate: 'Interest %', term: 'Term in years' }], ['Owner Finance · seller carries the loan', { odown: 'Down payment %', orate: 'Interest %', oterm: 'Amortization years', balloon: 'Balloon year (0 = none)' }]];
const RULE_LABELS = { radius: 'Radius · miles', days: 'Lookback · days', size: 'Size difference %', bed: 'Bedroom difference', minimum: 'Minimum records', maximum: 'Maximum records', range: 'Max price spread %', repairRate: 'Fallback repair $ / sf', buffer: 'Repair buffer %' };
const REPAIR_LABELS = { roof: 'Roof', hvac: 'HVAC', plumb: 'Plumbing', wire: 'Electrical', kitchen: 'Kitchen', bath: 'Bathrooms', paint: 'Painting', flooring: 'Flooring', misc: 'Other scope', cont: 'Contingency %', days: 'Planned days', daily: 'Daily carry $', fixed: 'Fixed finance $' };
const NET_LABELS = { payoff: 'Mortgage payoff', taxes: 'Unpaid taxes', liens: 'Other liens', closingFees: 'Seller costs', credit: 'Seller concessions', otherFees: 'Other deductions' };
const REFI_LABELS = { valueRef: 'Value at refinance', ltv: 'Loan-to-value %', rateRef: 'Rate %', yearsRef: 'Term in years', balanceRef: 'Loan payoff', feeRef: 'Refinance fees' };
const TABS = ['Memory', 'Portfolio', 'Negotiate', 'Repairs', 'Seller net', 'Finance', 'Buyer fit', 'Risk review'];
const PANELS = ['Deal Memory', 'Portfolio lessons', 'Negotiation desk', 'Repairs & timeline', 'Seller proceeds', 'Financing comparison', 'Buyer matching', 'Hawk review'];
const OFFER_NAMES = ['Opening', 'Second', 'Third', 'Same-day cap'];
const REVIEW_CHECKS = ['Comparable sales or leases reviewed', 'Repair and holding budgets checked', 'Funding or exit route reviewed'];
const CAP_TEXT = ['Loan capacity uses the lower payment allowed by minimum monthly cash flow and NOI coverage.', 'Resale less repairs, closing, selling, carry and required profit.', 'Annual net operating income divided by the required yield, less acquisition closing and repairs.', 'Seller loan capacity uses cash flow and coverage. Balloon payoff needs a separate funding plan.'];
const EXAMPLE = { rec: { type: 1, plan: { price: 150000, repairs: 35000, exit: 250000, expenses: 30000, days: 90 } }, a: { price: 148000, repairs: 41500, exit: 247000, expenses: 32500, days: 121 } };
const PROVIDERS = [['Duval Property Appraiser', 'Parcel, property characteristics and qualified sales (monthly sales file)', 'https://www.jacksonville.gov/departments/property-appraiser/data-offerings'], ['realMLS · Spark API', 'Licensed closed sales, leases and condition fields', 'https://www.realmls.com/realmls-transition-to-spark-api-for-listing-data/'], ['ATTOM', 'Nearby sales and transaction cross-checks', 'https://api.developer.attomdata.com/dlpv2docs'], ['RentCast', 'Long-term asking rents and comparable listings', 'https://developers.rentcast.io/reference/rent-estimate-long-term']];
const blankV = () => ({ price: null, arv: null, asis: null, repair: null, rent: null, tax: null, ins: null, sq: null, beds: null, baths: null });
const pos = x => (Number(x) > 0 ? Number(x) : null);
const esc = x => String(x ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;').replaceAll('>', '&gt;');
const usdS = x => (Number.isFinite(x) ? x.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }) : '—');
const pcS = x => (Number.isFinite(x) ? x.toFixed(1) + '%' : '—');
const ratioS = x => (x == null || !Number.isFinite(x) ? '—' : x.toFixed(2) + '×');
const norm = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const today = () => new Date().toISOString().slice(0, 10);
const descriptorsOf = t => ({ price: 'Purchase price', ...(t === 4 ? {} : { repairs: 'Repair total' }), ...(t === 1 || t === 4 ? { exit: t === 4 ? 'Buyer price' : 'Sale price', expenses: t === 4 ? 'Assignment costs' : 'Other project costs' } : { rentIn: 'Gross rent / mo', operating: 'Operating costs / mo', debt: 'Debt service / mo' }), days: 'Project days' });
const resultOf = (t, a) => (t === 4 ? a.exit - a.price - a.expenses : t === 1 ? a.exit - a.price - a.repairs - a.expenses : a.rentIn - a.operating - a.debt);
const kindOf = t => (t === 4 ? 'Assignment' : MODES[t]);
const deltaS = n => (n > 0 ? '+' : '') + usdS(n);

/** Plan vs actual table (memory.js comparison()). */
const Cmp = {
  props: ['rec', 'a', 'h'],
  render() {
    const { type: t, plan } = this.rec, a = this.a;
    const rows = Object.entries(descriptorsOf(t)).map(([k, name]) => {
      const d = a ? a[k] - plan[k] : 0, income = ['exit', 'rentIn'].includes(k), c = !d ? '' : (income ? d > 0 : d < 0) ? 'plus' : 'minus';
      return h('tr', { key: k }, [h('td', name), h('td', k === 'days' ? plan[k] : usdS(plan[k])), h('td', a ? (k === 'days' ? a[k] : usdS(a[k])) : '—'), h('td', a ? [h('b', { class: c }, k === 'days' ? (d > 0 ? '+' : '') + d : deltaS(d))] : '—')]);
    });
    return h('div', { class: 'scroll' }, [h('table', [h('thead', [h('tr', ['Measure', 'Locked plan', 'Actual', 'Difference'].map(x => h('th', x)))]), h('tbody', rows)])]);
  }
};
/** Planned vs actual tiles, table, bridge and the main lesson (memory.js performanceView()). */
const Perf = {
  props: ['rec', 'a', 'h'],
  render() {
    const t = this.rec.type, plan = this.rec.plan, a = this.a, unit = [0, 2, 3].includes(t) ? ' / mo' : '';
    const planned = resultOf(t, plan), actual = a ? resultOf(t, a) : 0;
    const changes = a ? Object.keys(plan).filter(k => (t === 4 ? ['price', 'exit', 'expenses'].includes(k) : t === 1 ? k !== 'days' : ['rentIn', 'operating', 'debt'].includes(k)))
      .map(k => [descriptorsOf(t)[k], (a[k] - plan[k]) * (['exit', 'rentIn'].includes(k) ? 1 : -1)]).sort((x, y) => x[1] - y[1]) : [];
    const biggest = Math.max(1, ...changes.map(c => Math.abs(c[1])));
    const bar = value => { const w = Math.abs(value) / biggest * 50 + '%'; return value < 0 ? { width: w, right: '50%', background: '#ff937e' } : { width: w, left: '50%', background: '#4adeac' }; };
    const tile = (k, val, c) => h('div', [h('small', k), h('strong', { class: c || '' }, val)]);
    const lesson = !a ? 'This plan is frozen. Editing the calculator will not change it.'
      : (changes[0] && changes[0][1] < 0 ? changes[0][0] + ' reduced the result by ' + usdS(-changes[0][1]) + '. ' : 'No unfavorable change to the net result. ') + ('repairs' in a && plan.repairs ? 'Repair variance ' + pcS(100 * (a.repairs / plan.repairs - 1)) + '. ' : '') + 'Timeline difference ' + (a.days - plan.days) + ' days.';
    return h('div', [
      h('div', { class: 'tiles' }, [tile('Planned' + unit, usdS(planned)), tile('Actual' + unit, a ? usdS(actual) : 'Pending'), tile('Net change', a ? usdS(actual - planned) : '—', a ? (actual - planned < 0 ? 'minus' : 'plus') : '')]),
      h(Cmp, { rec: this.rec, a }),
      ...(a && changes.length ? [h('h3', 'What moved the result'), h('div', { class: 'bridge' }, changes.map(c => h('div', { key: c[0] }, [h('span', c[0]), h('div', { class: 'btrack' }, [h('i', { style: bar(c[1]) })]), h('b', { class: c[1] < 0 ? 'minus' : 'plus' }, deltaS(c[1]))])))] : []),
      h('div', { class: 'cardrow' }, lesson)
    ]);
  }
};

export default {
  name: 'DealDeskView',
  components: { Cmp, Perf },
  data() {
    return {
      LABELS, GROUPS, RULE_LABELS, REPAIR_LABELS, NET_LABELS, REFI_LABELS, TABS, MODES, TYPES, CATS, OFFER_NAMES, REVIEW_CHECKS, CAP_TEXT, EXAMPLE,
      MODE_ICONS: ['home', 'hammer', 'key', 'landmark'],
      props: [], deals: [], buyers: [], buyersErr: '', isAdmin: false, loading: false, loadErr: '', busy: false, err: '',
      p: null, cover: '', meta: {}, v: blankV(), manual: {}, sets: [[], [], []], customComps: false, scan: null, rawRows: [[], [], []],
      countyEst: null, compsInfo: null, rentInfo: null, mode: 1, wholesale: true, local: {}, scope: null, seller: null, deskSeen: null,
      presets: { ...STD }, rules: { ...RULES0 }, settingsMeta: {}, revision: 0, dirty: false, sig: '',
      reviews: [], book: [], outcomeRows: null, queueRows: null, savedList: null, incomingRows: null,
      market: 1, offerPrice: 0, audience: 0, client: '', agent: '', notes: '',
      dlg: '', dk: 0, form: {}, formOne: false, q: '', toastMsg: '', noteText: '', noteAction: null, editRows: [], riskView: '',
      mem: { idx: 0, view: 'main' }, pf: { t: 1, zip: false, demo: false, scenario: null }
    };
  },
  computed: {
    H() { return { usd: usdS, cls: this.cls, delta: deltaS }; },
    s() { return { ...this.presets, ...this.local }; },
    cfg() { return (this.scan && this.scan.config) || this.rules; },
    /** Unknown figures are blank, never zero; the model reads them as zero only while pricing is held. */
    nv() { const o = {}; for (const k of Object.keys(blankV())) o[k] = Number(this.v[k]) || 0; return o; },
    isLand() { return this.p && this.p.type === 'Vacant Land'; },
    arvHeld() { return !(this.v.arv > 0); },
    hold() { return this.holds(this.mode); },
    r() { return this.model(this.mode); },
    z() { return this.exposure(this.mode); },
    gap() { return this.r.hard - this.nv.price; },
    fit() { return this.r.hard > 0 && this.gap >= 0; },
    position() { const r = this.r; return Math.min(100, Math.max(0, 100 * (this.nv.price - r.offers[0]) / (r.hard - r.offers[0] || 1))); },
    positive() { return this.wholesale ? this.r.spread : this.r.returns[this.mode]; },
    decisionRows() {
      const r = this.r, s = this.s;
      return this.wholesale ? [['Buyer ceiling', usdS(Math.max(0, Math.floor(r.buyer)))], ['Less seller price', usdS(this.nv.price)], ['Assignment costs', usdS(s.fee)]]
        : [['Policy ceiling', usdS(r.policy)], ['Strategy ceiling', Number.isFinite(r.cap) ? usdS(r.cap) : 'Cash purchase'], ['Current price', usdS(this.nv.price)]];
    },
    moneyRows() {
      const z = this.z, v = this.nv, s = this.s, price = this.reportPrice(this.mode);
      return this.mode === 1 ? [['Resale value', v.arv], ['Purchase price', price], ['Renovation', v.repair], ['Closing & selling', s.closing + z.sold], ['Financing & holding', s.carry], ['Total cost', z.cost]]
        : [['Purchase price', price], ['Gross rent', v.rent], ['Vacancy & operations', v.rent - z.noi], ['Net operating income', z.noi], ['Loan payment', z.noi - z.returns[this.mode]], ['Initial cash', this.mode === 0 ? z.bank.invest : this.mode === 2 ? price + v.repair + s.closing : z.owner.invest]];
    },
    compareRows() {
      return MODES.map((name, i) => { const g = this.model(i), e = this.exposure(i); return { i, name, held: this.holds(i).length > 0, cash: [e.bank.invest, e.cost - e.sold, this.reportPrice(i) + this.nv.repair + this.s.closing, e.owner.invest][i], net: e.returns[i], cap: g.hard }; });
    },
    statTiles() {
      const v = this.v, sq = this.nv.sq;
      return [['As-is estimate', v.asis, v.asis && sq ? usdS(v.asis / sq) + ' / sf' : 'Needs review'], ['After-repair value', v.arv, v.arv && sq ? usdS(v.arv / sq) + ' / sf' : 'Needs review'], ['Monthly rent', v.rent, v.rent ? usdS(v.rent * 12) + ' / year' : 'Needs review']];
    },
    saveState() { if (!this.p) return ''; return this.dirty ? '• Unsaved' : this.arvHeld ? 'Review needed' : this.customComps ? 'Team comps' : this.revision ? 'Saved · Live' : 'Auto · Live'; },
    fileStatus() { const latest = this.reviews[0]; return !latest ? 'Review file' : latest.signature === this.sig ? latest.status : 'Review again'; },
    reviewText() {
      if (!this.p) return '';
      if (this.isLand) return 'Select an improved residential property.';
      if (this.hold.length) return this.arvHeld ? 'Pricing held. Check after-repair value evidence in Settings.' : 'Pricing held. Enter ' + this.hold.map(h => h.split(':')[0].toLowerCase()).join(', ') + '.';
      const r = this.r, gap = this.gap, st = this.fileStatus, roll = this.mode === 1, short = roll ? 'flip' : this.mode === 2 ? 'rental' : 'financing';
      return !r.hard ? 'Hold. Review the inputs before setting a price.' : !this.fit ? 'Reduce the price by ' + usdS(-gap) + ' to stay within the ' + short + ' limit.' : st === 'Review again' ? 'Deal inputs changed. Review the updated terms before proceeding.' : st === 'On hold' ? 'On hold. Check the reviewer’s note before proceeding.'
        : this.z.stress < 0 ? 'Downside shows a ' + usdS(-this.z.stress) + ' loss' + (roll ? '' : ' per month') + (this.wholesale ? ' for the buyer.' : '') + ' Review ' + (roll ? 'repairs and resale.' : 'rent and loan costs.') : 'Within limits by ' + usdS(gap) + '. Verify ' + (roll ? 'repair scope and resale evidence.' : 'rents and expenses.');
    },
    reviewOk() { return this.r.hard > 0 && this.nv.price <= this.r.hard && !this.isLand && !this.hold.length; },
    fallbackRepair() { const c = this.rules; return this.nv.sq ? Math.round(this.nv.sq * c.repairRate * (1 + c.buffer / 100)) : 0; },
    countyFacts() { const m = this.meta; return [m.living_area_sqft ? m.living_area_sqft + ' sf' : 'no living area', m.bedrooms != null ? m.bedrooms + ' beds' : 'no bedrooms', m.bathrooms != null ? m.bathrooms + ' baths' : 'no bathrooms'].join(', '); },
    hits() {
      const term = this.q.trim().toLowerCase(), dealOf = new Map(this.deals.filter(d => d.propertyId).map(d => [d.propertyId, d.stage]));
      const list = this.props.filter(x => !term || [x.address_line1, x.crownKey, x.parcel_raw, x.postal_code, x.city, x.metadata && x.metadata.county_owner_of_record].some(a => String(a || '').toLowerCase().includes(term)));
      if (!term) list.sort((a, b) => Number(dealOf.has(b.property_id)) - Number(dealOf.has(a.property_id)));
      return list.slice(0, 12).map(x => ({ ...x, deal: dealOf.get(x.property_id) || '' }));
    },
    dlgTitle() {
      return { choose: 'Select a property', saved: 'Saved deals', edit: this.formOne ? 'Deal assumptions' : 'Workspace presets', facts: 'Property facts', comps: TYPES[this.market] + ' comparables', explain: 'What sets the maximum?', offer: 'Choose one offer', report: 'Client report', help: 'Deal Analyzer',
        economics: 'Investment economics', stress: 'Downside test', review: 'Management review', queue: 'Review queue', evidence: 'Market evidence', exit: 'Flip & disposition pricing', office: 'Settings / Deal intelligence', incoming: 'Incoming deals', desk: PANELS[this.dk], note: 'Deal Analyzer' }[this.dlg] || '';
    },
    explainRows() {
      const r = this.r, s = this.s, w = this.wholesale;
      return [['Acquisition target · ' + s.buy + '%', usdS(r.target)], ['Buyer target · ' + s.buyer + '%', usdS(r.policy)], ['Buyer ceiling after strategy limits', usdS(r.buyer)], ['Repair adjustment in both targets', usdS(s.netRepair ? this.nv.repair : 0)], ['Minimum spread + wholesale costs', usdS(w ? s.fee + s.spread : 0)],
        ['Strategy limit', Number.isFinite(r.cap) ? usdS(r.cap) : 'Cash purchase'], ['Maximum permitted offer', usdS(r.hard)], ['Current purchase price', usdS(this.nv.price)], ['Remaining room', usdS(r.hard - this.nv.price), this.cls(r.hard - this.nv.price)]];
    },
    economicsRows() {
      const z = this.z, m = this.mode, s = this.s, price = this.reportPrice(m), income = m !== 1, inv = [z.bank.invest, z.cost - z.sold, price + this.nv.repair + s.closing, z.owner.invest][m];
      return [['Purchase', usdS(price)], ['Initial cash including repairs', usdS(inv)], ['Net ' + (income ? 'per month' : 'profit'), usdS(z.returns[m])], [income ? 'Annual cash-on-cash' : 'Return on total cost', pcS(income ? 1200 * z.returns[m] / inv : 100 * z.flip / z.cost)],
        ...(income ? [['Monthly NOI', usdS(z.noi)], ['Debt coverage', ratioS(m === 0 ? z.bank.coverage : m === 3 ? z.owner.coverage : null)]] : [['Break-even resale', s.sell < 100 ? usdS((z.cost - z.sold) / (1 - s.sell / 100)) : 'Unavailable']]), ...(m === 3 ? [['Balloon balance', usdS(z.owner.balance)]] : [])];
    },
    stressOut() {
      const f = this.form, flip = this.mode === 1;
      if (![f.decline, f.extra].concat(flip ? [f.overrun] : []).every(x => Number.isFinite(x) && x >= 0) || f.decline > 100) return null;
      const k = 1 - f.decline / 100, c = f.extra, v = this.nv, s = this.s;
      const z = calc({ ...v, price: this.reportPrice(this.mode), arv: flip ? v.arv * k : v.arv, rent: flip ? v.rent : v.rent * k, repair: flip ? v.repair * (1 + f.overrun / 100) : v.repair }, { ...s, carry: s.carry + (flip ? c : 0), other: s.other + (flip ? 0 : c) }, this.mode, this.wholesale);
      return { base: this.exposure(this.mode).returns[this.mode], net: z.returns[this.mode], cap: this.holds(this.mode).length ? 0 : z.hard };
    },
    exitData() {
      const z = this.model(1); if (this.holds(1).length || this.isLand || !z.hard) return null;
      const exit = Math.floor(z.buyer), profit = z.flip + this.nv.price - exit, s = this.s;
      return { exit, rows: [['Renovation', usdS(this.nv.repair)], ['Selling, closing & carry', usdS(s.closing + s.carry + z.sold)], ['Required buyer profit', usdS(s.profit)], ['Buyer profit at ceiling', usdS(profit)], ['Maximum seller offer · ' + (this.wholesale ? 'assignment' : 'direct'), usdS(z.hard)], ['Current seller price', usdS(this.nv.price)],
        ...(this.wholesale ? [['Assignment costs', usdS(s.fee)], ['Net fee at ceiling', usdS(exit - this.nv.price - s.fee), this.cls(exit - this.nv.price - s.fee)]] : [])] };
    },
    providers() { const rc = this.rentInfo ? this.rentInfo.source === 'rentcast' || this.rentInfo.needsKey === false : false; return PROVIDERS.map((x, i) => [...x, i === 0 ? true : i === 3 ? rc : false]); },
    poolRows() { const used = new Set(this.editRows.map(a => norm(a.address))); return (this.rawRows[this.market] || []).filter(c => !used.has(norm(c.address))).slice(0, 40); },
    memRec() { return this.book[this.mem.idx] || null; },
    memLast() { const r = this.memRec; return r && r.revisions.length ? r.revisions[r.revisions.length - 1] : null; },
    portfolioData() {
      let t = this.pf.t, rows = (this.outcomeRows || []).filter(b => b.type === t && (!this.pf.zip || b.zip === this.p.zip));
      if (this.pf.demo) { t = 1; rows = [0.12, 0.08, -0.05, 0.19, 0.14].map((m, i) => ({ type: 1, address: 'Sample flip ' + (i + 1), zip: this.p.zip, plan: { price: 150000, repairs: 35000, exit: 250000, expenses: 30000, days: 90 }, a: { price: 150000, repairs: 35000 * (1 + m), exit: 250000 - 1000 * i, expenses: 30000, days: 85 + i * 7 } })); }
      const rates = rows.filter(b => b.plan.repairs > 0).map(b => b.a.repairs / b.plan.repairs - 1), gap = b => resultOf(t, b.a) - resultOf(t, b.plan), d = mid(rates) || 0;
      return { t, rows, rates, gap, d, total: rows.reduce((sum, b) => sum + gap(b), 0), can: rates.length >= 3 && !this.pf.demo && t === this.mode && this.nv.repair > 0 };
    },
    nego() {
      const f = this.form; if (![f.ask, f.goal, f.walk].every(x => Number.isFinite(x) && x >= 0)) return null;
      const ded = this.deductions(this.netData()), floor = f.walk + ded, s = this.s, set = { ...s };
      if (this.wholesale) set.spread = Math.max(s.spread, f.goal); else if (this.mode === 1) set.profit = Math.max(s.profit, f.goal); else if (this.mode === 2) set.yield = Math.max(s.yield, f.goal); else set.cash = Math.max(s.cash, f.goal);
      const z = calc({ ...this.nv, price: f.ask }, set, this.mode, this.wholesale), max = this.hold.length ? 0 : Math.min(this.r.hard, z.hard);
      return { ask: f.ask, walk: f.walk, ded, floor, max, buyer: z.buyer, result: this.wholesale ? z.spread : z.returns[this.mode], ok: f.ask > 0 && f.ask <= max && (!f.walk || f.ask >= floor) };
    },
    scopeOut() {
      const x = this.form; if (!Object.keys(REPAIR_LABELS).every(k => Number.isFinite(x[k]) && x[k] >= 0)) return null;
      const sum = Object.keys(REPAIR_LABELS).slice(0, 9).reduce((a, k) => a + x[k], 0);
      return { budget: Math.round(sum * (1 + x.cont / 100)), carry: x.fixed + x.days * x.daily };
    },
    netDed() { return Object.keys(NET_LABELS).reduce((sum, k) => sum + (Number(this.form[k]) || 0), 0); },
    refi() {
      const f = this.form; if (!Object.keys(REFI_LABELS).every(k => Number.isFinite(f[k]) && f[k] >= 0) || f.ltv > 100 || !f.yearsRef) return null;
      const loan = f.valueRef * f.ltv / 100, amt = loan * pay(f.rateRef, f.yearsRef);
      return { loan, amt, cash: loan - f.balanceRef - f.feeRef, net: this.r.noi - amt };
    },
    buyerFit() {
      const price = Math.floor(this.r.buyer), zip = this.p ? this.p.zip : '', type = this.p ? this.p.type : '';
      return this.buyers.map(b => {
        const zips = (b.zips || []).map(String), max = Number(b.max) || 0;
        const fail = [b.types && type && !String(b.types).toLowerCase().includes(type.toLowerCase().split(' ')[0]) ? 'Property type' : '', zips.length && !zips.includes(zip) ? 'ZIP' : '', !max ? 'Budget not recorded' : max < price ? 'Budget' : '', !this.r.hard ? 'No viable offer' : ''].filter(Boolean);
        return { b, fail };
      }).sort((a, b) => a.fail.length - b.fail.length);
    },
    riskData() {
      const r = this.r, eligible = r.hard > 0 && this.nv.price <= r.hard && !this.hold.length;
      const tests = [[eligible, 'Price within current policy'], [this.exposure(this.mode).stress > 0, 'Positive in the dashboard downside case'], [!!this.scope, 'Repair scope saved'], [this.customComps, 'Comparables reviewed by the team'], [!!this.seller, 'Seller deductions recorded']];
      const alt = MODES.map((name, i) => ({ name, z: this.model(i) })).sort((a, b) => b.z.hard - a.z.hard)[0];
      const stress = (arv, repair) => calc({ ...this.nv, arv: this.nv.arv * arv, repair: this.nv.repair * repair }, this.s, 1, this.wholesale).flip, fee = this.scope && this.scope.daily;
      return { eligible, tests, score: tests.filter(x => x[0]).length, alt, rows: [['Flip · base', r.flip], ['Sale price −10%', stress(0.9, 1)], ['Repairs +20%', stress(1, 1.2)], ['Sale −10% and repairs +15%', stress(0.9, 1.15)], ['Additional 90 days', fee != null ? r.flip - 90 * fee : 'Set daily carry'],
        ['Break-even sale', this.s.sell < 100 ? (r.cost - r.sold) / (1 - this.s.sell / 100) : 'No finite price', false], ['Rent −10% · monthly bank cash flow', this.model(0).stress]] };
    },
    fpSource() { return this.p ? JSON.stringify([this.p.crown, this.p.parcel, this.v, this.s, this.sets, this.mode, this.wholesale, this.scope, this.seller, this.rules]) : ''; },
    RAIL() {
      return [{ h: 'DATA & PROPERTY', items: [{ t: 'Properties', i: 'home', go: () => this.openProp() }, { t: 'Deal Analyzer', i: 'calculator', here: true }] },
        { h: 'DEAL TOOLS', items: [{ t: 'Find property', i: 'search', go: () => this.choose() }, { t: 'Saved deals', i: 'file', go: () => this.savedDeals() }, { t: 'Negotiation', i: 'trendingUp', go: () => this.desk(2) }, { t: 'Buyer fit', i: 'users', go: () => this.desk(6) }, { t: 'Financing', i: 'landmark', go: () => this.desk(5) }] },
        { h: 'MANAGEMENT', items: [{ t: 'Review queue', i: 'radar', go: () => this.queueView() }, { t: 'Portfolio', i: 'barChart', go: () => this.desk(1) }, { t: 'Deal Memory', i: 'clock', go: () => this.desk(0) }, { t: 'Settings', i: 'sliders', go: () => this.backOffice() }, { t: 'User guide', i: 'book', go: () => this.help() }, { t: 'Incoming deals', i: 'inbox', go: () => this.incoming() }, { t: 'Disposition', i: 'handshake', go: () => this.exitPlan() }] }];
    },
    MOBILE() { const a = this.RAIL.flatMap(g => g.items), pick = ['Saved deals', 'Buyer fit', 'Review queue', 'Portfolio', 'Deal Memory', 'User guide', 'Incoming deals']; return a.filter(x => pick.includes(x.t)); }
  },
  watch: {
    fpSource: { handler(src) { if (!src) { this.sig = ''; return; } this.hash(src).then(h => { if (src === this.fpSource) this.sig = h; }); }, immediate: true },
    dlg(v) { if (v === 'choose') this.$nextTick(() => this.$refs.q && this.$refs.q.focus()); }
  },
  async mounted() {
    try { const u = JSON.parse(localStorage.getItem('hushhawk_user') || 'null') || (JSON.parse(localStorage.getItem('ww-auth-session') || 'null') || {}).user || {}; this.isAdmin = Boolean(u.isAdmin); } catch (e) { this.isAdmin = false; }
    window.addEventListener('keydown', this.onKey);
    const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [st, list, funnel, cb] = await Promise.all([J('/api/v1/deal-desk/settings'), J('/api/v1/properties?limit=5000'), J('/api/v1/deal-funnel'), fetch('/api/v1/cash-buyers').then(r => r.json().then(j => ({ ok: r.ok, j })))
      .catch(() => ({ ok: false, j: {} }))]);
    if (st) this.applySettingsMeta(st);
    this.props = (list && list.properties) || [];
    this.deals = ((funnel && funnel.milestones) || []).flatMap(ms => (ms.deals || []).map(d => ({ ...d, stage: d.stage || ms.name, milestoneIndex: d.milestoneIndex != null ? d.milestoneIndex : ms.index }))).filter(d => d.milestoneIndex < 11);
    if (cb.ok) this.buyers = cb.j.buyers || []; else this.buyersErr = cb.j.error || 'Cash buyers are not available to your role.';
    const qs = new URLSearchParams(location.search), did = qs.get('deal');
    let pid = qs.get('property');
    if (!pid && did) { const d = this.deals.find(x => x.id === did || x.code === did); pid = d && d.propertyId; }
    if (!pid) { try { pid = localStorage.getItem('hh-deal-analyzer-last'); } catch (e) { pid = null; } }
    if (pid && /^[0-9a-f-]{36}$/i.test(pid)) await this.load(pid, true);
    const h = location.hash, start = ['#memory', '#portfolio', '#negotiate', '#repairs', '#seller', '#finance', '#buyers', '#risk'].indexOf(h);
    if (h === '#settings') this.backOffice(); else if (h === '#incoming') this.incoming(); else if (h === '#reviews') this.queueView();
    else if (this.p) { if (start >= 0) this.desk(start); else if (h === '#example') { this.desk(0); this.mem.view = 'example'; } else if (h === '#disposition') this.exitPlan(); else if (h === '#evidence') this.sourcePanel(); }
  },
  beforeUnmount() { window.removeEventListener('keydown', this.onKey); clearTimeout(this._toast); },
  methods: {
    usd: usdS, pc: pcS, ratio: ratioS, kind: kindOf, descriptors: descriptorsOf, resultFor: resultOf,
    cls(x) { return x < 0 ? 'minus' : 'plus'; },
    when(d) { if (!d) return ''; const t = new Date(d); return isNaN(t) ? String(d) : t.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); },
    go(path) { if (window.wwLib && window.wwLib.wwApp && window.wwLib.wwApp.goTo) window.wwLib.wwApp.goTo(path); else location.href = path; },
    onKey(e) { if (e.key === 'Escape' && this.dlg) this.close(); },
    close() { this.dlg = ''; this.err = ''; this.riskView = ''; },
    open(k) { this.err = ''; this.dlg = k; },
    toast(t) { this.toastMsg = t; clearTimeout(this._toast); this._toast = setTimeout(() => (this.toastMsg = ''), 3000); },
    note(t, action) { this.noteText = t; this.noteAction = action || null; this.open('note'); },
    async api(path, opt = {}) {
      const r = await fetch('/api/v1' + path, { method: opt.method || 'GET', headers: opt.body ? { 'Content-Type': 'application/json' } : {}, body: opt.body ? JSON.stringify(opt.body) : undefined });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const e = new Error(j.error || 'HTTP ' + r.status); e.status = r.status; throw e; }
      return j;
    },
    async hash(src) {
      try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(src)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
      catch (e) { let h = 0; for (let i = 0; i < src.length; i++) h = (h * 31 + src.charCodeAt(i)) | 0; return String(h >>> 0).padStart(64, '0'); }
    },
    applySettingsMeta(st) { this.presets = { ...STD, ...st.presets }; this.rules = { ...RULES0, ...st.rules }; this.settingsMeta = st; },
    typeOf(row, meta) {
      const t = String(row.property_type || meta.property_class || meta.property_subtype || ''), c = String(meta.land_use_code || '').replace(/\D/g, ''), uc = c.length >= 4 ? c.slice(0, 2) : c.padStart(2, '0').slice(-2);
      if (/vacant|land|lot/i.test(t) || (c && ['00', '10', '40', '70'].includes(uc) && !/single|family|duplex|multi|condo|town/i.test(t))) return 'Vacant Land';
      if (/duplex/i.test(t)) return 'Duplex';
      if (/multi|apartment/i.test(t) || (c && ['03', '08'].includes(uc))) return 'Multifamily';
      return 'Single Family';
    },

    /** Open one property: county record, saved analysis, review history, Deal Memory, county sales and rents. */
    async load(id, quiet) {
      if (this.dirty && !confirm('Discard unsaved property changes?')) return;
      this.loading = true; this.loadErr = ''; this.close();
      try {
        const g = u => this.api(u).catch(e => ({ __error: e.message, __status: e.status }));
        const [detail, analysis, rv, mem] = await Promise.all([g('/properties/' + id), g('/deal-desk/' + id + '/analysis'), g('/deal-desk/' + id + '/reviews'), g('/deal-desk/' + id + '/memory')]);
        if (detail.__error) throw new Error(detail.__status === 404 ? 'Property mismatch. Reselect the property.' : detail.__error);
        const row = detail.property || {}, meta = row.metadata || {}, listRow = this.props.find(x => x.property_id === id) || {};
        this.p = { id, address: row.address_line1 || listRow.address_line1 || '', city: row.city || '', zip: String(row.postal_code || '').slice(0, 5), parcel: row.parcel_raw || '', crown: row.crownKey || listRow.crownKey || row.crownKeyBase || row.parcel_raw || id, type: this.typeOf(row, meta) };
        this.meta = meta; this.cover = ''; this.scan = null; this.rawRows = [[], [], []]; this.countyEst = null; this.compsInfo = null; this.rentInfo = null; this.market = 1; this.offerPrice = 0; this.audience = 0; this.client = ''; this.notes = ''; this.agent = ''; this.riskView = '';
        this.reviews = rv.reviews || []; this.book = mem.book || []; this.mem = { idx: 0, view: 'main' }; this.outcomeRows = null;
        const saved = analysis.data || null, deal = this.deals.find(d => d.propertyId === id), desk = meta.desk || {};
        this.revision = analysis.revision || 0;
        const v = blankV(); v.sq = pos(meta.living_area_sqft); v.beds = Number.isFinite(Number(meta.bedrooms)) && meta.bedrooms !== null ? Number(meta.bedrooms) : null; v.baths = meta.bathrooms != null ? Number(meta.bathrooms) : null;
        let toastText = '';
        if (saved) {
          Object.assign(v, saved.v || {}); this.manual = { ...(saved.manual || {}) }; this.sets = saved.sets || [[], [], []]; this.customComps = Boolean(saved.customComps);
          this.mode = [0, 1, 2, 3].includes(saved.mode) ? saved.mode : 1; this.wholesale = saved.wholesale !== false; this.local = saved.local || {}; this.scope = saved.scope || null; this.seller = saved.seller || null; this.deskSeen = saved.deskSeen || null;
          // Estimates the team changed on the Properties page since this analysis was saved take precedence, as in the kit.
          const seen = saved.deskSeen || {}, newer = [['arv', 'arv'], ['as_is', 'asis'], ['repairs', 'repair']].filter(([d, k]) => pos(desk[d]) && pos(desk[d]) !== pos(seen[d]) && pos(desk[d]) !== pos(v[k]));
          if (newer.length) { for (const [d, k] of newer) { v[k] = pos(desk[d]); this.manual[k] = v[k]; } toastText = 'Updated estimates loaded from Properties'; }
        } else {
          this.manual = {}; this.sets = [[], [], []]; this.customComps = false; this.mode = 1; this.wholesale = true; this.local = {}; this.scope = null; this.seller = null; this.deskSeen = null;
          const set = (k, x) => { if (pos(x)) { v[k] = pos(x); this.manual[k] = v[k]; } };
          set('price', deal && deal.buyPrice); set('arv', desk.arv || (deal && deal.arv)); set('asis', desk.as_is); set('repair', desk.repairs || (deal && deal.repairs));
        }
        this.v = v; this.dirty = Boolean(toastText);
        try { localStorage.setItem('hh-deal-analyzer-last', id); } catch (e) { /* private mode */ }
        try { history.replaceState(null, '', '/deal-analyzer?property=' + id + location.hash); } catch (e) { /* ignore */ }
        if (toastText) this.toast(toastText);
        await this.loadMarket(false);
        this.api('/property-desk/covers', { method: 'POST', body: { ids: [id] } }).then(c => { if (this.p && this.p.id === id) this.cover = c[id] || ''; }).catch(() => {});
      } catch (e) {
        this.loadErr = e.message; if (!quiet) this.toast(e.message);
      } finally { this.loading = false; }
    },

    /** County sales and rents for the open property, matched with the kit's rules. */
    async loadMarket(refresh) {
      const p = this.p, id = p.id, q = new URLSearchParams();
      if (this.v.beds != null) q.set('beds', this.v.beds); if (this.v.baths != null) q.set('baths', this.v.baths); if (this.v.sq) q.set('sqft', this.v.sq);
      const [comps, rent] = await Promise.all([this.api('/properties/' + id + '/comps' + (refresh ? '?refresh=1' : '')).catch(e => ({ __error: e.message })), this.api('/properties/' + id + '/rent?' + q).catch(e => ({ __error: e.message }))]);
      if (!this.p || this.p.id !== id) return;
      this.compsInfo = comps.__error ? { source: comps.__error } : comps; this.countyEst = comps.estimate || null; this.rentInfo = rent.__error ? { sourceName: rent.__error } : rent;
      const sales = (comps.comps || []).map(c => ({ id: c.parcelId + '|' + c.soldDate, parcel: c.parcelId, address: c.address, sq: Number(c.sqft) || null, beds: c.beds != null ? Number(c.beds) : null, distance: Number(c.distance), date: String(c.soldDate || '').slice(0, 10), value: Number(c.soldPrice) || null,
        source: 'County qualified sale', status: 'closed', armLength: true, condition: 'arv', type: p.type }));
      const rents = (rent.comps || []).map(c => ({ id: norm(c.address), parcel: 'addr:' + norm(c.address), address: c.address, sq: Number(c.sqft) || null, beds: c.beds != null ? Number(c.beds) : null, distance: Number(c.distance), date: String(c.listed || '').slice(0, 10), value: Number(c.rent) || null,
        source: 'RentCast listing (asking)', status: 'asking', type: p.type }));
      this.rawRows = [sales.map(x => ({ ...x, condition: 'asis', source: 'County qualified sale' })), sales, rents];
      if (!this.customComps && this.rules.auto) this.autoComps(sales.concat(rents));
    },
    autoComps(rows) {
      const v = this.v, p = this.p;
      try { this.scan = rank({ parcel: p.parcel || p.id, type: p.type, address: p.address, sq: Number(v.sq) || 0, beds: v.beds != null ? Number(v.beds) : NaN }, rows, this.rules, today()); }
      catch (e) { this.scan = { groups: CATS.map(k => ({ k, used: [], value: null, reason: 'Living area and bedrooms are needed to match comparables', spread: 0 })), rejected: [], config: this.rules }; }
      this.sets = this.scan.groups.map(g => g.used.map(a => ({ id: a.id, parcel: a.parcel, address: a.address, sq: a.sq, beds: a.beds, distance: a.distance, date: a.date, value: a.value, source: g.k === 'arv' ? 'County sale · condition not verified' : a.source, active: true })));
      for (const g of this.scan.groups) if (this.manual[g.k] == null) this.v[g.k] = g.value != null ? g.value : null;
    },
    selected(k) { return (this.sets[k] || []).filter(a => a.active); },
    street(a) { return String(a || '').replace(/(,\s*|\s+)(Jacksonville\b.*|FL\b.*|\d{5}(-\d{4})?)$/i, ''); },
    medianOf(k) { return mid(this.selected(k).map(a => a.value)); },
    setReason(k) { const g = this.scan && !this.customComps && this.scan.groups[k]; return k === 0 && !this.customComps ? 'County sales do not record condition. Use Edit & apply to choose as-is sales.' : g && g.reason ? g.reason + '. Use Edit & apply or widen the rules in Settings.' : 'No records selected.'; },
    needs(k) { return this.v[k] == null && (['price', 'arv', 'repair'].includes(k) || (this.mode !== 1 && ['rent', 'tax', 'ins'].includes(k))); },
    holds(m) {
      if (!this.p) return ['Choose a property'];
      const out = [], v = this.v, g = this.scan && this.scan.groups;
      if (!(v.arv > 0)) out.push('After-repair value: ' + (this.manual.arv == null && g && g[1].reason ? g[1].reason.toLowerCase() : 'not entered'));
      if (!(v.price > 0)) out.push('Purchase price');
      if (v.repair == null) out.push('Repairs');
      if (m !== 1) { if (!(v.rent > 0)) out.push('Monthly rent' + (this.manual.rent == null && g && g[2].reason ? ': ' + g[2].reason.toLowerCase() : '')); if (v.tax == null) out.push('Annual taxes'); if (v.ins == null) out.push('Annual insurance'); }
      return out;
    },
    model(m) { const z = calc(this.nv, this.s, m, this.wholesale); if (this.holds(m).length || this.isLand) { z.hard = 0; z.offers = [0, 0, 0, 0]; } return z; },
    reportPrice(m) { const z = this.model(m); return this.wholesale ? Math.max(0, Math.floor(z.buyer)) : this.nv.price; },
    exposure(m) { return calc({ ...this.nv, price: this.reportPrice(m) }, this.s, m, false); },
    offerReturn(o) { return this.wholesale ? Math.max(0, Math.floor(this.r.buyer)) - o - this.s.fee : calc({ ...this.nv, price: o }, this.s, this.mode, false).returns[this.mode]; },
    changeVal(k, e) {
      const el = e.target;
      if (el.value === '') { el.style.outline = ''; this.v[k] = null; delete this.manual[k]; this.dirty = true; return; }
      const val = el.valueAsNumber;
      if (!Number.isFinite(val) || val < 0 || val > 1e8) { el.style.outline = '2px solid coral'; return; }
      el.style.outline = ''; this.v[k] = val; this.manual[k] = val; this.dirty = true;
    },
    blurVal(k, e) { if (e.target.style.outline) { e.target.value = this.v[k] ?? ''; e.target.style.outline = ''; } },
    switchMode(m) { this.mode = m; this.market = m === 1 ? 1 : 2; this.dirty = true; },
    setRoute(w) { this.wholesale = w; this.dirty = true; },
    usePrice(o) { this.v.price = o; this.manual.price = o; this.dirty = true; },
    useFallbackRepair() { this.v.repair = this.fallbackRepair; this.manual.repair = this.v.repair; this.dirty = true; this.toast('Fallback allowance applied. Replace it with a quote.'); },
    useFigure(k, x) { if (!pos(x)) return; this.v[k] = pos(x); this.manual[k] = this.v[k]; this.dirty = true; this.toast(LABELS[k] + ' set to ' + usdS(this.v[k]) + ' as a team value'); },

    async save() {
      if (!this.p) return;
      this.busy = true;
      try {
        const v = this.v, deskSeen = { arv: pos(v.arv) && Math.round(v.arv), as_is: pos(v.asis) && Math.round(v.asis), repairs: v.repair != null ? Math.round(v.repair) : null };
        const data = { v, manual: this.manual, sets: this.sets, customComps: this.customComps, mode: this.mode, wholesale: this.wholesale, local: this.local, scope: this.scope, seller: this.seller, deskSeen,
          presetSnapshot: { ...this.s }, signature: await this.hash(this.fpSource), scan: this.scan ? this.scan.groups.map(g => ({ k: g.k, reason: g.reason, spread: g.spread, n: g.used.length })) : null, updated: new Date().toISOString() };
        const j = await this.api('/deal-desk/' + this.p.id + '/analysis', { method: 'PUT', body: { data, revision: this.revision } });
        this.revision = j.revision; this.deskSeen = deskSeen; this.dirty = false;
        // The Properties page shows the same ARV, as-is value and repairs.
        const body = {}; for (const k of ['arv', 'as_is', 'repairs']) if (deskSeen[k] != null && deskSeen[k] !== false) body[k] = deskSeen[k];
        if (Object.keys(body).length) this.api('/property-desk/' + this.p.id, { method: 'PATCH', body }).catch(() => {});
        if (this.dlg !== 'desk') this.close();
        this.toast('Saved to ' + this.p.crown);
        return true;
      } catch (e) { this.toast(e.message); return false; } finally { this.busy = false; }
    },
    openProp() { if (!this.p) return this.go('/properties'); if (this.dirty && !confirm('Leave without saving this analysis?')) return; this.go('/properties?property=' + this.p.id); },
    choose() { this.q = ''; this.open('choose'); },
    async savedDeals() { this.savedList = null; this.open('saved'); try { this.savedList = (await this.api('/deal-desk/saved')).deals; } catch (e) { this.savedList = []; this.err = e.message; } },
    help() { this.open('help'); },
    needP() { if (!this.p) { this.choose(); return false; } return true; },

    edit(one) { this.formOne = one; this.form = { ...(one ? this.s : this.presets) }; this.open('edit'); },
    async applySettings() {
      const a = Object.fromEntries(Object.keys(STD).map(k => [k, Number(this.form[k])]));
      if (Object.values(a).some(x => !Number.isFinite(x))) { this.err = 'Fill in every field.'; return; }
      if (a.buy > a.buyer || a.balloon > a.oterm || a.term < 1 || a.oterm < 1) { this.err = 'Check acquisition vs buyer percentages and balloon vs loan term.'; return; }
      if (this.formOne) { const local = {}; for (const k in a) if (a[k] !== this.presets[k]) local[k] = a[k]; this.local = local; this.dirty = true; this.close(); return; }
      this.busy = true;
      try { this.applySettingsMeta(await this.api('/deal-desk/settings/presets', { method: 'PUT', body: a })); this.close(); this.toast('Team presets saved'); } catch (e) { this.err = e.message; } finally { this.busy = false; }
    },
    async resetSettings() {
      if (this.formOne) { this.local = {}; this.dirty = true; this.close(); return; }
      if (!confirm('Restore the standard presets for the whole team?')) return;
      try { this.applySettingsMeta(await this.api('/deal-desk/settings/presets', { method: 'PUT', body: STD })); this.close(); this.toast('Standard presets restored'); } catch (e) { this.err = e.message; }
    },
    facts() { if (!this.needP()) return; this.form = { sq: this.v.sq, beds: this.v.beds, baths: this.v.baths }; this.open('facts'); },
    applyFacts() {
      for (const k of ['sq', 'beds', 'baths']) this.v[k] = Number(this.form[k]);
      this.dirty = true; this.close();
      if (!this.customComps && this.rules.auto) this.loadMarket(false);
    },
    comps() {
      if (!this.needP()) return;
      const cur = this.sets[this.market] || [];
      this.editRows = Array.from({ length: 5 }, (_, i) => (cur[i] ? { ...cur[i] } : { address: '', sq: '', value: '', date: '', source: '', active: false }));
      this.open('comps');
    },
    addPool(c) {
      const i = this.editRows.findIndex(a => !a.address);
      if (i < 0) { this.err = 'All five rows are used. Clear one to add another record.'; return; }
      this.editRows[i] = { id: c.id, parcel: c.parcel, address: c.address, sq: c.sq || '', beds: c.beds, distance: c.distance, value: c.value, date: c.date, source: this.market === 2 ? c.source : this.market === 0 ? 'County qualified sale · team marked as-is' : 'County qualified sale · team marked renovated', active: true };
    },
    applyComps(e) {
      const data = this.editRows.map(a => ({ ...a, address: String(a.address || '').trim(), sq: Number(a.sq), value: Number(a.value), source: String(a.source || '').trim(), active: Boolean(a.active) })), act = data.filter(x => x.active), c = this.rules;
      if (act.length < c.minimum || act.length > c.maximum || new Set(act.map(x => x.address.toLowerCase())).size < act.length || act.some(x => !x.address || !x.sq || !x.value || !x.date || !x.source || norm(x.address) === norm(this.p.address))) {
        this.err = 'Use ' + c.minimum + '–' + c.maximum + ' distinct, complete records excluding the subject.'; return;
      }
      const sets = this.sets.slice(); sets[this.market] = data; this.sets = sets; this.customComps = true;
      const k = CATS[this.market];
      if ((e.submitter && e.submitter.value) !== 'keep' || !this.v[k]) { this.v[k] = this.medianOf(this.market); delete this.manual[k]; }
      this.dirty = true; this.close();
    },
    explain() { this.open('explain'); },
    offer() {
      if (!this.needP()) return;
      if (this.isLand) return this.note('Select an improved residential property.');
      if (this.hold.length) return this.sourcePanel();
      if (['Review again', 'On hold', 'In review'].includes(this.fileStatus)) return this.reviewDesk();
      if (!this.r.hard) return this.explain();
      this.notes = ''; this.open('offer');
    },
    report() {
      if (!this.needP()) return;
      if (this.isLand) return this.note('Select a residential property for this report.');
      if (this.arvHeld) return this.sourcePanel();
      if (!this.offerPrice && this.audience === 2) { this.audience = 0; this.notes = ''; }
      this.open('report');
    },
    setAudience(a) { if (a !== this.audience) { this.notes = ''; this.offerPrice = 0; } this.audience = a; },
    details(v, r) {
      const s = this.s, m = this.mode;
      if (m === 1) return [['Resale at ARV', usdS(v.arv)], ['Purchase + repairs', usdS(v.price + v.repair)], ['Closing + selling', usdS(s.closing + r.sold)], ['Financing + holding', usdS(s.carry)], ['Total project cost', usdS(r.cost)], ['Pre-tax return on cost', pcS(100 * r.flip / r.cost)]];
      const d = m === 0 ? r.bank : r.owner, a = [['Gross rent / mo', usdS(v.rent)], ['Operating costs & vacancy', usdS(v.rent - r.noi)], ['Net operating income / mo', usdS(r.noi)]];
      return a.concat(m === 2 ? [['Annual NOI', usdS(r.noi * 12)], ['All-cash yield', pcS(r.yield)], ['Minimum yield', pcS(s.yield)]] : [['Principal & interest / mo', usdS(d.payment)], ['NOI coverage · cash return', ratioS(d.coverage) + ' · ' + pcS(d.coc)], m === 3 ? ['Balloon balance · year ' + s.balloon, usdS(d.balance)] : ['Loan balance at closing', usdS(d.loan)]]);
    },
    /** Seller, buyer and internal sheets (app.js sheet() and compose()). Internal limits never appear on the seller or buyer sheet. */
    sheet() {
      let v = this.nv, r = this.r;
      if (this.audience === 1 && this.wholesale) { if (!r.hard || r.buyer <= 0) return '<div class="sheet">Buyer report unavailable. Resolve the offer limits before sharing.</div>'; v = { ...v, price: Math.floor(r.buyer) }; r = calc(v, this.s, this.mode, false); }
      const internal = this.audience === 2, buyer = this.audience === 1, p = this.p, s = this.s, m = this.mode;
      const pairs = a => a.map(([k, x]) => '<div class="pair"><span>' + esc(k) + '</span><b>' + esc(x) + '</b></div>').join('');
      let head = '<div class="sheet"><img src="' + location.origin + '/images/brand/hushhawk-logo.png" alt="HushHawk"><h2>' + esc(p.address) + ' · ' + esc(p.city || 'Jacksonville') + ', FL ' + esc(p.zip) + '</h2><p>' + ['Seller market summary', 'Buyer investment summary', 'INTERNAL · Acquisition worksheet'][this.audience] + '　/　' + new Date().toLocaleDateString('en-US') + '　/　' + esc(p.parcel) + '</p><p>' + esc(p.type) + ' · ' + esc(this.v.beds ?? '—') + ' beds · ' + esc(this.v.baths ?? '—') + ' baths · ' + esc(this.v.sq ?? '—') + ' sq ft</p><p>' + esc(this.client) + '　' + esc(this.agent) + '</p>';
      const rows = [['Current condition estimate', usdS(this.v.asis ?? NaN)], ['Renovated value estimate', usdS(v.arv)], ['Estimated rent per month', usdS(this.v.rent ?? NaN)]];
      if (!this.audience && this.offerPrice) rows.unshift(['Illustrative offer · subject to review', usdS(this.offerPrice)]);
      if (buyer || internal) rows.push([(buyer && this.wholesale ? 'Buyer price · ' : 'Modeled purchase · ') + MODES[m], usdS(v.price)], ['Repairs', usdS(v.repair)], ...this.details(v, r), [m === 1 ? 'Estimated pre-tax profit' : 'Estimated monthly net', usdS(r.returns[m])]);
      if (internal) rows.push(['Maximum offer', usdS(this.r.hard)], ['Offer ladder', this.r.offers.map(usdS).join(' / ')], ['Buyer ceiling', usdS(this.r.buyer)], ['Projected assignment spread', this.wholesale ? usdS(this.r.spread) : 'Direct']);
      let text = buyer || internal ? ['Bank financing · ' + s.down + '% down, ' + s.rate + '% interest, ' + s.term + ' years.', 'Selling ' + s.sell + '% of ARV. Financing and holding costs are a fixed budget.', 'Unleveraged rental. Returns use purchase, repairs and closing costs.', 'Seller financing · ' + s.odown + '% down, ' + s.orate + '% interest, ' + s.oterm + ' years amortization. ' + (s.balloon ? 'Balance due year ' + s.balloon + '.' : 'No early balloon.')][m] : '';
      if ((buyer || internal) && m !== 1) text += ' Vacancy ' + s.vac + '%, management ' + s.manage + '% of collected rent, upkeep ' + s.reserve + '% of gross. Taxes and insurance ' + usdS(v.tax + v.ins) + '/year. Other costs ' + usdS(s.other) + '/month.';
      const table = k => '<table><tr><th>Address</th><th>Sq ft</th><th>' + (k === 2 ? 'Rent/mo' : 'Sold') + '</th><th>' + (k === 2 ? '$/sf/mo' : '$/sf') + '</th><th>Date</th><th>Source</th></tr>' + this.selected(k).map(a => '<tr><td>' + esc(a.address) + '</td><td>' + esc(a.sq) + '</td><td>' + usdS(a.value) + '</td><td>$' + (a.value / a.sq).toFixed(k === 2 ? 2 : 0) + '</td><td>' + esc(a.date) + '</td><td>' + esc(a.source) + '</td></tr>').join('') + '</table>';
      // Rental listings come from RentCast; only the team's internal sheet lists them.
      const evidence = TYPES.map((t, k) => (k === 2 && !internal ? '<h3>' + t + ' · median ' + usdS(this.medianOf(k) ?? NaN) + '</h3><p>Based on ' + this.selected(2).length + ' nearby asking rents.</p>' : this.selected(k).length ? '<h3>' + t + ' · median ' + usdS(this.medianOf(k)) + '</h3>' + table(k) : '')).join('');
      return head + pairs(rows) + '<p>' + esc(text) + '</p>' + evidence + '<p>' + esc(this.notes).replaceAll('\n', '<br>') + '</p><p><b>ESTIMATES ONLY</b> · Sales from county public records; condition is not recorded by the county. Verify condition, sources, dates, financing and costs. This summary is not an appraisal, binding offer or financing commitment.</p></div>';
    },
    printHtml(html) {
      const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
      const d = f.contentDocument;
      d.open(); d.write('<!doctype html><html><head><meta charset="utf-8"><title>HushHawk · ' + esc(this.p ? this.p.address : '') + '</title><style>' + PRINT_CSS + '</style></head><body>' + html + '</body></html>'); d.close();
      const go = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } finally { setTimeout(() => f.remove(), 1500); } };
      const img = d.querySelector('img'); if (img && !img.complete) { img.onload = go; img.onerror = go; } else setTimeout(go, 50);
    },
    rows() { const el = document.createElement('div'); el.innerHTML = this.sheet(); return [...el.querySelectorAll('h2,h3,p,.pair,tr')].map(x => (x.matches('.pair,tr') ? [...x.children].map(c => c.textContent) : [x.textContent])); },
    csv() {
      const out = this.rows().map(row => row.map(x => (/^-?\$[\d,.]+$/.test(x) ? x.replace(/[$,]/g, '') : '"' + (/^[\s]*[=+@-]/.test(x) ? "'" : '') + x.replaceAll('"', '""') + '"')).join(',')).join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + out], { type: 'text/csv;charset=utf-8' })); a.download = this.p.crown + '-' + ['seller', 'buyer', 'internal'][this.audience] + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    },
    emailDraft() {
      if (this.audience === 1 && this.wholesale && !this.r.hard) return;
      if (this.audience === 2) { this.err = 'Internal limits are private. Choose Seller or Buyer first.'; return; }
      if (!confirm('Your email app will open a draft. Save and attach the PDF yourself before sending.')) return;
      const body = this.rows().slice(0, 9).map(r => r.join(' — ')).join('\n') + '\n' + this.notes + '\nEstimates only. Verify all figures independently.';
      location.href = 'mailto:?subject=' + encodeURIComponent('Property summary · ' + this.p.address) + '&body=' + encodeURIComponent(body);
    },
    economics() { if (!this.needP()) return; if (this.hold.length) return this.sourcePanel(); this.open('economics'); },
    stressView() { if (!this.needP()) return; if (this.hold.length) return this.sourcePanel(); this.form = { decline: 10, overrun: 15, extra: 0 }; this.open('stress'); },
    reviewDesk() { if (!this.needP()) return; this.form = { who: '', note: '', checks: [false, false, false] }; this.open('review'); },
    async submitReview(e) {
      const status = (e.submitter && e.submitter.value) || 'In review', f = this.form;
      if (!f.who.trim() || !f.note.trim() || (status === 'Reviewed' && (!this.reviewOk || !f.checks.every(Boolean)))) { this.err = 'Add a reviewer and note. Completing a review also requires all checks and a price within policy.'; return; }
      this.busy = true; this.err = '';
      try {
        if (this.dirty && !(await this.save())) return;
        const signature = await this.hash(this.fpSource);
        const ev = await this.api('/deal-desk/' + this.p.id + '/reviews', { method: 'POST', body: { status, reviewer: f.who.trim(), note: f.note.trim(), checks: f.checks, signature, price: this.nv.price, hard: this.r.hard, mode: this.mode, route: this.wholesale ? 'Wholesale' : 'Direct', after: this.reviews[0] ? this.reviews[0].id : null } });
        this.reviews = [ev, ...this.reviews]; this.sig = signature;
        if (!(await this.save())) return;
        this.close(); this.toast('Decision recorded: ' + status);
      } catch (err) { this.err = err.message; } finally { this.busy = false; }
    },
    async queueView() {
      this.queueRows = null; this.open('queue');
      try { const j = await this.api('/deal-desk/queue'); this.queueRows = j.queue.map(a => ({ ...a, status: (this.p && a.propertyId === this.p.id ? a.signature !== this.sig : a.changed) ? 'Review again' : a.status })); }
      catch (e) { this.queueRows = []; this.err = e.message; }
    },
    async openReview(id) { if (!this.p || this.p.id !== id) await this.load(id); if (this.p && this.p.id === id) this.reviewDesk(); },
    sourcePanel() { if (!this.needP()) return; if (this.isLand) return this.note('Residential analysis only.'); this.open('evidence'); },
    releaseValue(i) { const k = CATS[i]; delete this.manual[k]; this.v[k] = this.medianOf(i) || null; this.dirty = true; },
    async refreshMarket() {
      if (this.isLand) return;
      if (this.customComps && !confirm('Replace the team’s comparable selection with the automatic match? Team values are kept.')) return;
      this.busy = true; this.err = '';
      try { this.customComps = false; await this.loadMarket(true); this.dirty = true; } catch (e) { this.err = e.message; } finally { this.busy = false; }
    },
    exitPlan() { if (!this.needP()) return; this.open('exit'); },
    backOffice() { this.form = { ...this.rules }; this.open('office'); },
    async saveRules() {
      this.busy = true; this.err = '';
      try {
        this.applySettingsMeta(await this.api('/deal-desk/settings/rules', { method: 'PUT', body: { ...this.form, auto: this.form.auto ? 1 : 0 } }));
        if (this.p && this.rules.auto && !this.customComps && !this.isLand) { await this.loadMarket(false); this.dirty = true; this.sourcePanel(); } else { this.close(); this.toast('Settings saved. Team selections preserved.'); }
      } catch (e) { this.err = e.message; } finally { this.busy = false; }
    },
    async incoming() { this.incomingRows = null; this.open('incoming'); try { this.incomingRows = (await this.api('/deal-desk/incoming')).incoming; } catch (e) { this.incomingRows = []; this.err = e.message; } },

    // Deal Memory room (memory.js)
    desk(k) {
      if (!this.needP()) return;
      if (this.isLand && k !== 1) return this.note('Choose an improved property for this workspace.', { t: 'Choose property', go: () => this.choose() });
      this.dk = k; this.err = ''; this.riskView = ''; this.dlg = 'desk';
      if (k === 0) this.mem.view = 'main';
      if (k === 1) { this.pf = { t: this.mode, zip: false, demo: false, scenario: null }; if (this.outcomeRows === null) this.api('/deal-desk/outcomes').then(j => (this.outcomeRows = j.outcomes)).catch(e => { this.outcomeRows = []; this.err = e.message; }); }
      if (k === 2) this.form = { ask: this.nv.price, goal: this.wholesale ? this.s.spread : this.mode === 1 ? this.s.profit : this.mode === 2 ? this.s.yield : this.s.cash, walk: 0 };
      if (k === 3) this.form = { ...(this.scope || { roof: 0, hvac: 0, plumb: 0, wire: 0, kitchen: 0, bath: 0, paint: 0, flooring: 0, misc: this.nv.repair, cont: 0, days: 90, daily: 100, fixed: Math.max(0, this.s.carry - 9000) }) };
      if (k === 4) this.form = { netAsk: this.offerPrice || this.nv.price, ...this.netData(), recipient: '' };
      if (k === 5) this.form = { valueRef: this.nv.arv, ltv: 75, rateRef: this.s.rate, yearsRef: this.s.term, balanceRef: Math.round(this.mode === 3 ? this.r.owner.loan : this.mode === 0 ? this.r.bank.loan : 0), feeRef: 4000 };
    },
    forecast(type) {
      const timing = this.scope || {}, r = this.r, v = this.nv, s = this.s, common = { price: v.price, days: timing.days || 90 };
      if (type === 4) return { ...common, exit: r.buyer, expenses: s.fee };
      if (type === 1) return { ...common, repairs: v.repair, exit: v.arv, expenses: r.sold + s.closing + s.carry };
      return { ...common, repairs: v.repair, rentIn: v.rent, operating: v.rent - r.noi, debt: type === 2 ? 0 : type === 0 ? r.bank.payment : r.owner.payment };
    },
    async lockPlan(type) {
      const v = this.v;
      if (!(v.price > 0) || !(v.arv > 0) || ([0, 2, 3].includes(type) && !(v.rent > 0)) || (type === 4 && this.r.buyer <= 0) || this.holds(type === 4 ? this.mode : type).length) { this.err = 'Check the purchase and exit estimates first.'; return; }
      this.busy = true; this.err = '';
      try {
        const plan = this.forecast(type), rec = await this.api('/deal-desk/' + this.p.id + '/memory', { method: 'POST', body: { type, plan, limit: this.r.hard, snapshot: { v: this.v, s: this.s, sets: this.sets, wholesale: this.wholesale, mode: this.mode, crown: this.p.crown, parcel: this.p.parcel, address: this.p.address, zip: this.p.zip, scope: this.scope } } });
        this.book = [rec, ...this.book]; this.mem = { idx: 0, view: 'main' }; this.outcomeRows = null; this.toast(kindOf(type) + ' plan locked');
      } catch (e) { this.err = e.message; } finally { this.busy = false; }
    },
    actualForm() { const a = this.memLast || {}; this.form = { ...Object.fromEntries(Object.keys(descriptorsOf(this.memRec.type)).map(k => [k, a[k] ?? ''])), reason: '' }; this.err = ''; this.mem.view = 'actual'; },
    async saveActuals() {
      const rec = this.memRec, f = this.form; if (!String(f.reason || '').trim()) return;
      this.busy = true; this.err = '';
      try {
        const data = Object.fromEntries(Object.keys(descriptorsOf(rec.type)).map(k => [k, Number(f[k])]));
        const j = await this.api('/deal-desk/memory/' + rec.id + '/actuals', { method: 'POST', body: { data, note: f.reason.trim(), after: this.memLast ? this.memLast.id : null } });
        const idx = j.book.findIndex(b => b.id === rec.id); this.book = j.book; this.mem = { idx: idx < 0 ? 0 : idx, view: 'main' }; this.outcomeRows = null;
      } catch (e) { this.err = e.message; } finally { this.busy = false; }
    },
    printMemory() {
      const b = this.memRec, a = this.memLast, el = document.querySelector('.dk-box .tiles');
      const body = el ? el.parentElement.querySelector('.tiles').outerHTML + (el.parentElement.querySelector('.scroll') || { outerHTML: '' }).outerHTML + (el.parentElement.querySelector('.bridge') ? '<h3>What moved the result</h3>' + el.parentElement.querySelector('.bridge').outerHTML : '') + (el.parentElement.querySelector('.cardrow') || { outerHTML: '' }).outerHTML : '';
      this.printHtml('<div class="sheet confidential"><img src="' + location.origin + '/images/brand/hushhawk-logo.png" alt="HushHawk"><h2>Internal deal review · ' + esc(kindOf(b.type)) + '</h2><p>' + esc(this.p.address) + ' · ' + esc(this.p.crown) + ' · ' + esc(this.p.parcel) + '</p><p>Locked ' + esc(this.when(b.date)) + ' · Updated ' + esc(this.when(a.date)) + '</p>' + body + '<h3>Review notes</h3><p>' + esc(a.note) + '</p><p>INTERNAL ONLY. All variances compare actual results with the locked projection. Rental operating results are monthly.</p></div>');
    },
    scenarioBudget(d) {
      const revised = Math.round(this.nv.repair * (1 + d)), z = calc({ ...this.nv, repair: revised }, this.s, this.mode, this.wholesale);
      this.pf.scenario = { revised, rows: [['Repairs', usdS(this.nv.repair) + ' → ' + usdS(revised)], ['Maximum offer', usdS(this.r.hard) + ' → ' + usdS(this.holds(this.mode).length ? 0 : z.hard)], ['Strategy result', usdS(this.r.returns[this.mode]) + ' → ' + usdS(z.returns[this.mode])]] };
    },
    applyRepair(value) { this.v.repair = value; this.manual.repair = value; this.dirty = true; this.close(); },
    scopePreset(i) {
      const dollars = (this.nv.sq || 0) * [10, 24, 45, 75][i];
      Object.keys(REPAIR_LABELS).slice(0, 9).forEach((k, j) => (this.form[k] = Math.round(dollars * [0.14, 0.1, 0.08, 0.08, 0.18, 0.12, 0.08, 0.12, 0.1][j])));
      this.form.cont = 10; this.form.days = [35, 90, 135, 180][i];
      if (!this.nv.sq) this.err = 'Living area is unknown. Enter it in Edit facts to size the allowance.';
    },
    applyScope() {
      const o = this.scopeOut; if (!o || !this.form.days || o.budget > 1e8 || o.carry > 1e8) { this.err = 'Check the schedule and costs.'; return; }
      this.scope = Object.fromEntries(Object.keys(REPAIR_LABELS).map(k => [k, Number(this.form[k])])); this.local = { ...this.local, carry: o.carry }; this.applyRepair(o.budget);
      this.toast('Repairs and carry applied. Save deal to keep them.');
    },
    netData() { return this.seller || Object.fromEntries(Object.keys(NET_LABELS).map(k => [k, 0])); },
    deductions(x) { return Object.keys(NET_LABELS).reduce((sum, k) => sum + Number(x[k] || 0), 0); },
    async saveNet() { this.seller = Object.fromEntries(Object.keys(NET_LABELS).map(k => [k, Number(this.form[k]) || 0])); this.dirty = true; if (await this.save()) { this.close(); this.toast('Deductions saved for ' + this.p.address); } },
    netSheet() {
      const f = this.form, price = Number(f.netAsk) || 0, out = price - this.netDed;
      return '<div class="sheet"><img src="' + location.origin + '/images/brand/hushhawk-logo.png" alt="HushHawk"><h2>Estimated seller proceeds</h2><p>' + esc(this.p.address) + ' · ' + esc(this.p.city || 'Jacksonville') + ', FL ' + esc(this.p.zip) + '　/　' + new Date().toLocaleDateString('en-US') + '</p><p>' + esc(f.recipient) + '</p>'
        + [['Purchase offer', usdS(price)], ...Object.entries(NET_LABELS).map(([k, t]) => [t, usdS(-(Number(f[k]) || 0))]), [out < 0 ? 'Estimated shortfall' : 'Estimated seller proceeds', usdS(out)]].map(([k, x]) => '<div class="pair"><span>' + esc(k) + '</span><b>' + esc(x) + '</b></div>').join('')
        + '<p>Amounts are unverified estimates. Confirm payoff statements, outstanding charges and closing figures with the settlement agent. This is not a closing statement or a binding offer.</p></div>';
    },
    riskGo(i) { [() => this.explain(), () => this.stressView(), () => this.desk(3), () => (this.riskView = 'screen'), () => this.desk(4)][i](); },
    compFlag(a, i) {
      const d = this.nv.sq ? a.sq / this.nv.sq - 1 : 0, age = (Date.now() - Date.parse(a.date)) / 86400000;
      return [Math.abs(d) > 0.15 ? 'Size' : '', age > 90 ? 'Aging' : age < 0 ? 'Future' : '', i < 2 && /not verified/i.test(a.source) ? 'Condition unverified' : '', /asking/i.test(a.source) ? 'Asking rent' : ''].filter(Boolean).join(' · ') || 'Review';
    }
  }
};

const PRINT_CSS = `@page{size:letter;margin:.42in}body{font:12px Arial,sans-serif;color:#11283e;margin:0}.sheet{background:#fff;color:#11283e;overflow-wrap:anywhere}.sheet img{width:155px}.sheet h2{color:#16354d;font-size:16px;margin:6px 0}.sheet h3{margin:8px 0 3px;border-bottom:2px solid #dba737;padding-bottom:4px;font-size:12px;color:#39546b;break-after:avoid}.sheet p{margin:3px 0;font-size:11px;color:#39546b}.pair{display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid #cfdce3;padding:3px;font-size:10px}.pair b{text-align:right}table{border-collapse:collapse;width:100%;font-size:10px}td,th{text-align:right;padding:3px;border-bottom:1px solid #cfdce3}td:first-child,th:first-child{text-align:left}tr{break-inside:avoid}.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}.tiles>div{border:1px solid #a0b4c4;border-radius:8px;padding:8px}.tiles strong{display:block;font-size:16px}.cardrow{border-left:3px solid #dba737;padding:8px 12px;margin:10px 0}.plus{color:#08644f}.minus{color:#a43821}.bridge>div{display:grid;grid-template-columns:1fr 2fr 90px;gap:8px;align-items:center;padding:4px 0}.btrack{background:#eef3f7;height:14px;position:relative;border-radius:4px;print-color-adjust:exact;-webkit-print-color-adjust:exact}.btrack i{position:absolute;height:8px;top:3px;border-radius:3px}`;
</script>

<style>
.dk { --navy: #071827; --gold: #ffcf53; --ink: #122b44; --gray: #587084; --rule: #dbe3eb; --teal: #007454; --sp: 10px; color: #f5f9ff; font: 14px Arial, 'DejaVu Sans', sans-serif; font-variant-numeric: tabular-nums; background: linear-gradient(#0b2034, #0c243b); border-radius: 12px; overflow: hidden; min-height: calc(100vh - 120px); }
.dk :where(button) { font: inherit; cursor: pointer; color: inherit; }
.dk button, .dk a { font: inherit; color: inherit; text-decoration: none; border: 1px solid #36658b; background: linear-gradient(#21486b, #0a233b); border-radius: 6px; padding: 9px 12px; font-weight: bold; cursor: pointer; transition: background .15s; }
.dk button:hover, .dk a:hover { filter: brightness(1.17); border-color: #60c6fb; }
.dk button:disabled { cursor: default; opacity: .6; filter: none; }
.dk button.gold, .dk .gold { background: linear-gradient(#ffea97, #fac335) !important; border-color: #ffde72 !important; color: #122236 !important; }
.dk svg { flex: none; vertical-align: middle; margin-right: 7px; margin-top: -2px; }
.dk small { font-size: 11px; color: #98b8cf; letter-spacing: .35px; }
.dk p { color: #b9cfe1; line-height: 1.5; }
.dk .plus { color: #68edb3; } .dk .minus { color: #ff9f91; }
.dk-shell { display: grid; grid-template-columns: clamp(174px, 12.3vw, 216px) minmax(0, 1fr); min-height: inherit; }
.dk-rail { display: flex; flex-direction: column; background: #061727; border-right: 1px solid #263e55; padding: 6px 11px; gap: 4px; }
.dk-rail small { color: #71afd3; font-size: 10px; letter-spacing: 1.45px; margin: 21px 5px 7px; font-weight: bold; }
.dk-rail button, .dk-rail a { font-size: 14px !important; text-align: left; background: none !important; border: none !important; border-radius: 5px !important; padding: 10px 8px !important; font-weight: 500 !important; color: #d4e3ef !important; display: flex; align-items: center; }
.dk-rail button:hover { background: #15344f !important; }
.dk-rail svg { color: #8ab6d6; }
.dk-rail .here { background: var(--gold) !important; color: var(--navy) !important; font-weight: bold !important; cursor: default; }
.dk-rail .here svg { color: inherit; }
.dk-bottom { margin-top: auto; padding: 16px 6px; font-size: 12px; line-height: 1.6; border-top: 1px solid #253b50; color: #85abc3; letter-spacing: .3px; }
.dk-main { min-width: 0; padding: var(--sp) clamp(12px, 1.25vw, 24px); display: flex; flex-direction: column; gap: var(--sp); }
.dk-heading { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dk-heading h1 { font-size: clamp(24px, 2vw, 35px); margin: 0; letter-spacing: -.8px; color: #f5f9ff; }
.dk-save { margin-right: auto; color: #9cb8d0; font-size: 12px; }
.dk-heading button, .dk-foot button { font-size: 13px; padding: 10px 13px; white-space: nowrap; background: #163550; border-color: #355473; display: inline-flex; align-items: center; }
.dk-pick { border: 1px solid #35678e; background: linear-gradient(120deg, #102b49, #06162c 85%); border-radius: 12px; padding: 28px; }
.dk-pick h2 { margin: 0 0 8px; }
.dk-summary { display: flex; align-items: center; background: linear-gradient(108deg, #173b59, #102d48); border: 1px solid #345976; border-radius: 11px; overflow: hidden; padding: 10px 0 10px 10px; }
.dk-subject { display: flex; align-items: center; width: 43%; gap: 15px; min-width: 0; }
.dk-photo { width: clamp(106px, 9vw, 160px); height: clamp(80px, 9.4vh, 110px); border-radius: 6px; flex: none; overflow: hidden; background: #0d2a44; display: flex; align-items: center; justify-content: center; color: #5b84a6; }
.dk-photo img { width: 100%; height: 100%; object-fit: cover; }
.dk-photo svg { margin: 0; }
.dk-subject > button { padding: 0 !important; text-align: left; background: none !important; border: none !important; color: #fff; min-width: 0; font-weight: normal !important; }
.dk-subject b { font-size: clamp(18px, 1.54vw, 27px); line-height: 1.25; display: block; }
.dk-loc { font-size: 13px; margin: 3px 0; color: #d1e0ef; font-weight: bold; } .dk-loc span { margin: 0 6px; color: #678ba9; }
.dk-stats { display: flex; flex: 1; }
.dk-stats > div { flex: 1; padding: 0 0 0 1.35vw; border-left: 1px solid #385570; }
.dk-stats small { color: #c4d9e8; font-size: 13px; letter-spacing: 0; }
.dk-stats b { font-size: clamp(21px, 1.75vw, 32px); margin: 4px 0; display: block; letter-spacing: -.7px; }
.dk-stats em { font-size: 12px; font-style: normal; color: #8fbcd9; }
.dk-routes { display: flex; align-items: center; gap: 15px; justify-content: space-between; }
.dk-routes nav { flex: 1; display: flex; gap: 7px; }
.dk-routes nav button { flex: 1; background: #173652; color: #bfd6ea; font-size: 15px; border: 1px solid #31516c; padding: 10px 6px; display: flex; align-items: center; justify-content: center; }
.dk-routes nav .on { background: var(--gold) !important; color: #081e36 !important; border-color: #ffdb78 !important; }
.dk-route { display: flex; background: #051526; padding: 3px; border: 1px solid #26455f; border-radius: 8px; }
.dk-route button { padding: 7px 15px !important; font-size: 13px; border: none !important; background: none !important; }
.dk-route button.chosen { background: #275073 !important; color: #fff; }
.dk-work { display: grid; grid-template-columns: minmax(0, 29fr) minmax(0, 35fr) minmax(0, 36fr); gap: var(--sp); }
.dk .paper { background: #fff; color: var(--ink); padding: 0 15px 11px; border-radius: 11px; overflow: hidden; display: flex; flex-direction: column; min-width: 0; }
.dk .paper h2 { display: flex; align-items: center; justify-content: space-between; font-size: 16px; letter-spacing: -.3px; margin: 0 -15px 5px; padding: 11px 15px; background: #f3f7fb; border-bottom: 1px solid #d8e2ec; color: var(--ink); }
.dk .paper h2 span { display: flex; align-items: center; }
.dk .paper h2 svg { color: #24628e; }
.dk .paper button { background: none !important; color: #135b91 !important; border: none !important; font-size: 12px; padding: 4px 0; }
.dk .paper button:hover { filter: none; text-decoration: underline; }
.dk .paper p { color: #41596c; }
.dk .pair { display: flex; align-items: center; justify-content: space-between; gap: 4px; padding: 8px 0; border-bottom: 1px solid #94c7ff20; overflow-wrap: anywhere; }
.dk .pair:last-child { border-bottom: 0; }
.dk .pair b { text-align: right; }
.dk .paper .pair { padding: 5px 0; border-color: var(--rule); font-size: 14px; color: #41596c; }
.dk .paper b { color: var(--ink); }
.dk .paper .plus, .dk .paper b.plus { color: var(--teal); } .dk .paper .minus, .dk .paper b.minus { color: #bb393a; }
.dk .paper small, .dk-hint { color: var(--gray); font-size: 12px; letter-spacing: 0; }
.dk .paper table, .dk-box table { border-collapse: collapse; width: 100%; font-size: 13.5px; }
.dk td, .dk th { text-align: right; padding: 8px 3px; border-bottom: 1px solid var(--rule); }
.dk td:first-child, .dk th:first-child { text-align: left; }
.dk .paper th { font-size: 11px; color: #5b7081; }
.dk .paper td.addr { max-width: 0; width: 46%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dk .paper .pick { background: #e2eff9; color: #154574; font-weight: bold; }
.dk .paper tr.pick td:first-child { box-shadow: inset 3px 0 #1e79b7; padding-left: 8px; }
.dk-col { display: flex; flex-direction: column; flex: 1; justify-content: space-evenly; }
.dk-fields { display: flex; flex-direction: column; flex: 1; justify-content: space-evenly; }
.dk-fields .pair { padding: 3px 0 !important; border: 0 !important; font-size: 14px; }
.dk-fields input { font-size: 14px; width: 44%; background: #f5f8fb; border: 1px solid #cfdae6; border-radius: 5px; padding: 6px 8px; text-align: right; font-weight: 700; color: #11273b; appearance: textfield; -moz-appearance: textfield; }
.dk-fields input::-webkit-inner-spin-button, .dk-fields input::-webkit-outer-spin-button { appearance: none; margin: 0; }
.dk-fields .need input { border-color: #e2b545; background: #fff8e6; }
.dk-small { display: flex; justify-content: space-between; border-top: 1px solid var(--rule); padding-top: 5px; margin-top: 5px; }
.dk-small button { display: inline-flex; align-items: center; }
.dk .paper .sub { display: flex; background: #e8eff5; padding: 3px; border-radius: 6px; gap: 1px; }
.dk .paper .sub button { flex: 1; color: #4b6279 !important; padding: 6px 2px !important; font-size: 12px; }
.dk .paper .sub .on { background: #fff !important; box-shadow: 0 1px 4px #1e47682e; color: #134e7c !important; border-radius: 5px !important; }
.dk .paper .call { background: #eaf2f9 !important; color: #294c68 !important; margin-top: 4px; font-size: 13px; display: flex; justify-content: space-between; align-items: center; padding: 9px !important; border-radius: 7px !important; font-weight: bold; }
.dk .paper .call b { font-size: 15px; }
.dk-hint { margin-top: 5px; line-height: 1.35; display: block; }
.dk-decision { background: radial-gradient(ellipse at 100% 0, #204b6f, #0b253f 80%); border: 1px solid #42708e; border-top: 3px solid #f4c355; padding: 15px 20px; border-radius: 11px; display: flex; flex-direction: column; justify-content: space-between; gap: 9px; min-width: 0; }
.dk-decision h2 { margin: 0; font-size: 22px; }
.dk-decision small { color: #b7cfe4; font-size: 12px; }
.dk-decision .eyebrow { font-size: 11px; color: var(--gold); font-weight: bold; letter-spacing: 1.6px; }
.dk .statline { display: flex; align-items: center; justify-content: space-between; }
.dk .state { background: #133f42; color: #7ce5c7; border-radius: 5px; padding: 5px 8px; font-size: 12px; font-weight: bold; }
.dk .state.stop { background: #673340; color: #ffdbd0; }
.dk .hero { font-size: clamp(36px, 3vw, 56px); font-weight: 700; letter-spacing: -1.6px; }
.dk .ar { text-align: right; } .dk .room { font-size: 15px; }
.dk-decision .pair { padding: 4px 0; border: 0; color: #b8cfe2; } .dk-decision .pair b { color: #fff; }
.dk-decision .rule { border-top: 1px solid #345269; padding-top: 7px; }
.dk-decision button { background: none !important; border: 0 !important; padding: 3px !important; color: #96d6ff !important; font-size: 12px; }
.dk-decision .dk-flex button { border: 1px solid #36658b !important; padding: 8px 12px !important; background: #163550 !important; color: #fff !important; }
.dk-holds { margin: 0; padding-left: 18px; color: #ffdf8a; line-height: 1.6; }
.dk .track { height: 7px; background: #45607d; border-radius: 9px; position: relative; margin: 12px 3px 8px; }
.dk .track i { display: block; height: 100%; background: linear-gradient(90deg, #45ccb3, #ffce53); border-radius: 9px; }
.dk .track:after { content: ''; position: absolute; right: 0; top: -4px; height: 15px; width: 2px; background: #ffcf53; }
.dk .track b { position: absolute; width: 13px; height: 13px; top: -3px; transform: translateX(-50%); background: #fff; border: 2px solid #73c5ff; box-shadow: 0 0 0 3px #07182761; border-radius: 50%; }
.dk .offer { padding: 5px 0 !important; font-size: 13px !important; }
.dk .offer button { min-width: 92px; font-size: 14px !important; padding: 6px 9px !important; background: #e6eff8 !important; color: #104c7c !important; border-radius: 6px !important; }
.dk .offer button.gold { background: #ffe5a0 !important; color: #694001 !important; }
.dk .idx { font-size: 11px; color: #67849c; background: #edf3f9; padding: 5px 6px; border-radius: 50%; margin-right: 8px; }
.dk .rowreturn { font-size: 13px; text-align: right; min-width: 70px; }
.dk .netbox { display: flex; align-items: center; justify-content: space-between; padding: 10px 11px; background: #e3f5ee; border-radius: 7px; font-size: 14px; font-weight: bold; color: #006349; }
.dk .netbox b { font-size: 22px; letter-spacing: -.6px; } .dk .netbox.loss { background: #ffede9; color: #af302e; }
.dk-foot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 9px 11px; background: #102e49; border: 1px solid #315573; border-radius: 12px; }
.dk-foot .hawk { border: none !important; background: none !important; color: #ffcf53 !important; font-size: 15px !important; padding-left: 0 !important; }
.dk-review { flex: 1; font-size: 13px; line-height: 1.4; color: #d5e6f4; }
.dk-mobile { display: none; }
.dk-flex { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; margin: 12px 0; }
.dk-back { position: fixed; inset: 0; z-index: 1000; background: #020914bc; backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 2dvh 2vw; }
.dk-box { width: min(800px, 96vw); max-height: 93dvh; overflow: auto; padding: 20px; color: #fff; border: 1px solid #35678e; background: linear-gradient(120deg, #102b49, #06162c 85%); box-shadow: inset 0 2px 0 #65b7e044, 0 4px 12px #01071170; border-radius: 12px; font: 14px Arial, sans-serif; }
.dk-box.roomy { width: min(990px, 96vw); background: linear-gradient(135deg, #102c47, #06172a 70%); padding: 20px 22px; }
.dk-box > h2 { display: flex; align-items: center; justify-content: space-between; margin: 0 0 14px; font-size: 22px; color: #fff; }
.dk-box.roomy > h2 { font-size: 24px; margin-bottom: 6px; }
.dk-box h3 { color: #ffce53; margin: 14px 0 7px; }
.dk-box .x { padding: 6px 8px !important; } .dk-box .x svg { margin: 0; }
.dk-box input, .dk-box select, .dk-box textarea { border: 1px solid #b8cfe0; border-radius: 5px; font: inherit; background: #f4f8fc; color: #11273b; min-width: 0; padding: 7px; width: 100%; box-sizing: border-box; }
.dk-box input[type=checkbox] { width: auto; accent-color: #ffcc42; margin-right: 10px; }
.dk-box input[type=range] { accent-color: #ffd560; padding: 0; background: none; border: 0; }
.dk-box .form { display: grid; grid-template-columns: repeat(3, 1fr); gap: 11px; margin: 14px 0; }
.dk-box .form label { font-size: 13px; color: #bcd5ed; }
.dk-box .form input, .dk-box .form select { margin-top: 5px; }
.dk-box td, .dk-box th { border-color: #94c7ff24; padding: 9px 7px; font-size: 14px; }
.dk-box th { font-size: 12px; color: #aaccdf; }
.dk-box .result { display: block; width: 100%; margin-top: 5px; text-align: left; }
.dk-box .result small { color: #9fc0da; }
.dk-box .mini { font-size: 12px !important; background: none !important; border: none !important; color: #85d5ff !important; padding: 3px !important; }
.dk-box .scroll { overflow: auto; }
.dk-box .line { display: grid; grid-template-columns: 2fr 1fr 1fr 1.3fr 32px; gap: 6px; margin: 7px 0; }
.dk-line-wrap { border-bottom: 1px solid #264663; padding-bottom: 8px; }
.dk-box .ribbon { display: grid; grid-template-columns: repeat(8, 1fr); gap: 5px; margin: 17px 0; }
.dk-box .ribbon button { font-size: 13px; padding: 9px 3px; }
.dk-box .story { border-top: 1px solid #3a6381; padding-top: 14px; line-height: 1.5; color: #d4e5f3; }
.dk-box .story b { color: #ffdd85; }
.dk-box .tiles, .dk .tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; margin: 14px 0; }
.dk-box .tiles > div { padding: 14px; border: 1px solid #365b7d; background: #091f36; border-radius: 10px; }
.dk-box .tiles strong { display: block; font-size: clamp(18px, 2vw, 25px); margin-top: 6px; }
.dk-box .tiles small { font-weight: bold; text-transform: uppercase; }
.dk-box .cardrow { border-left: 3px solid #fdcb52; padding: 10px 14px; line-height: 1.5; background: #17344d; margin: 12px 0; }
.dk-box .cardrow p { margin: 4px 0; }
.dk-box footer { font-size: 12px; color: #9eb8d3; margin-top: 14px; }
.dk-box .statusbox { background: #0d3554; padding: 11px; border-radius: 8px; margin: 12px 0; }
.dk-box .signoff label { display: block; margin: 12px 0; }
.dk-box .signoff textarea { margin-top: 6px; }
.dk-box .signoff .dk-flex button { flex: 1; }
.dk-box .dk-check { display: flex; align-items: center; margin: 10px 0; }
.dk-box .dk-notes { margin-top: 10px; min-height: 60px; }
.dk-box select { max-width: 300px; }
.dk-box .bridge > div { display: grid; grid-template-columns: 1fr 2fr 90px; align-items: center; gap: 8px; padding: 5px 0; font-size: 13px; }
.dk-box .bridge b { text-align: right; }
.dk-box .btrack { background: linear-gradient(90deg, #6b8ca322 49.7%, #a7c8dd 49.7% 50.3%, #6b8ca322 50.3%); height: 14px; position: relative; border-radius: 4px; }
.dk-box .btrack i { position: absolute; height: 8px; top: 3px; border-radius: 3px; }
.dk-range { width: 100%; }
.dk-preview { margin-top: 12px; }
.dk-box .sheet { background: #fff; color: #11283e; padding: 24px; border-radius: 6px; overflow-wrap: anywhere; }
.dk-box .sheet h2 { color: #16354d; margin: 6px 0; }
.dk-box .sheet h3, .dk-box .sheet p, .dk-box .sheet small, .dk-box .sheet th { color: #39546b; }
.dk-box .sheet td, .dk-box .sheet th, .dk-box .sheet .pair { border-color: #cfdce3; padding: 5px; color: #11283e; }
.dk-box .sheet h3 { margin: 13px 0 3px; border-bottom: 2px solid #dba737; padding-bottom: 4px; }
.dk-box .sheet p { margin: 6px 0; } .dk-box .sheet table { font-size: 12px; } .dk-box .sheet img { width: 185px; }
.dk-toast { background: #ffdb69; color: #102335; position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%); padding: 12px; border-radius: 6px; z-index: 1001; font: bold 14px Arial, sans-serif; }

@media (max-width: 1240px) { .dk-shell { display: block; } .dk-rail { display: none; } .dk-mobile { display: flex; flex-wrap: wrap; gap: 4px; } .dk-mobile button { font-size: 12px; padding: 6px; } .dk-heading button { padding: 7px; } }
@media (max-width: 1000px) { .dk-work { grid-template-columns: 1fr 1fr; } .dk-decision { grid-row: 1; grid-column: 1; } .dk-summary { flex-wrap: wrap; } .dk-subject { width: 100%; } .dk-stats { margin-top: 14px; } .dk-routes { flex-wrap: wrap; } .dk-routes nav { min-width: 100%; } }
@media (max-width: 710px) { .dk-work { display: flex; flex-direction: column; } .dk-decision { order: -2; } .dk-work .steps { order: -1; } .dk-routes nav { display: grid; grid-template-columns: 1fr 1fr; } .dk-route { width: 100%; } .dk-route button { flex: 1; } .dk-stats > div { padding: 0 4px; } .dk-stats b { font-size: 17px; } .dk-heading button { flex: 1; } .dk-box .form { grid-template-columns: 1fr 1fr; } .dk-box .ribbon { grid-template-columns: repeat(4, 1fr); } .dk-box .line { grid-template-columns: 1fr 1fr; } .dk-box .line input:first-child { grid-column: 1 / -1; } .dk-review { flex-basis: 100%; } }

/* Light mode: the page shell turns light; the white cards and the navy offer card stay as in the kit. */
html:not(.ww-app-theme-dark) .dk { background: linear-gradient(#eef3f9, #e4ecf5); color: #10243a; }
html:not(.ww-app-theme-dark) .dk p { color: #41596c; }
html:not(.ww-app-theme-dark) .dk small { color: #4f6a84; }
html:not(.ww-app-theme-dark) .dk .plus { color: #007454; } html:not(.ww-app-theme-dark) .dk .minus { color: #bb393a; }
html:not(.ww-app-theme-dark) .dk .dk-summary h2, html:not(.ww-app-theme-dark) .dk .dk-summary b, html:not(.ww-app-theme-dark) .dk .dk-decision h2, html:not(.ww-app-theme-dark) .dk .dk-decision .hero, html:not(.ww-app-theme-dark) .dk .dk-decision strong, html:not(.ww-app-theme-dark) .dk .dk-decision b:not(.plus):not(.minus) { color: #fff !important; background: transparent !important; }
html:not(.ww-app-theme-dark) .dk .dk-summary small, html:not(.ww-app-theme-dark) .dk .dk-decision small, html:not(.ww-app-theme-dark) .dk .dk-decision p { color: #a9c3d8 !important; }
html:not(.ww-app-theme-dark) .dk .dk-decision .plus { color: #7ce5c7 !important; } html:not(.ww-app-theme-dark) .dk .dk-decision .minus { color: #ff9b9b !important; }
html:not(.ww-app-theme-dark) .dk-rail { background: #f7fafd; border-color: #d2deea; }
html:not(.ww-app-theme-dark) .dk-rail small { color: #2a6f99; }
html:not(.ww-app-theme-dark) .dk-rail button, html:not(.ww-app-theme-dark) .dk-rail a { color: #1d3954 !important; }
html:not(.ww-app-theme-dark) .dk-rail button:hover { background: #e3edf7 !important; }
html:not(.ww-app-theme-dark) .dk-rail svg { color: #3f7aa6; }
html:not(.ww-app-theme-dark) .dk-rail .here { color: #071827 !important; }
html:not(.ww-app-theme-dark) .dk-bottom { color: #4f6a84; border-color: #d2deea; }
html:not(.ww-app-theme-dark) .dk-heading h1 { color: #10243a; }
html:not(.ww-app-theme-dark) .dk-save { color: #4f6a84; }
html:not(.ww-app-theme-dark) .dk-heading button, html:not(.ww-app-theme-dark) .dk-foot button, html:not(.ww-app-theme-dark) .dk-mobile button, html:not(.ww-app-theme-dark) .dk-pick button { background: #fff; border-color: #c5d4e3; color: #15324d; }
html:not(.ww-app-theme-dark) .dk-routes nav button { background: #fff; border-color: #c5d4e3; color: #26445f; }
html:not(.ww-app-theme-dark) .dk-route { background: #fff; border-color: #c5d4e3; }
html:not(.ww-app-theme-dark) .dk-route button { color: #26445f; }
html:not(.ww-app-theme-dark) .dk-route button.chosen { background: #1f4f78 !important; color: #fff; }
html:not(.ww-app-theme-dark) .dk-foot { background: #fff; border-color: #c9d7e6; }
html:not(.ww-app-theme-dark) .dk-review { color: #26445f; }
html:not(.ww-app-theme-dark) .dk-foot .hawk { color: #a06d00 !important; }
html:not(.ww-app-theme-dark) .dk-pick { background: #fff; border-color: #c9d7e6; }
html:not(.ww-app-theme-dark) .dk-pick h2 { color: #10243a; }
html:not(.ww-app-theme-dark) .dk-box { background: #fff; color: #10243a; border-color: #c9d7e6; box-shadow: 0 10px 40px #0b203433; }
html:not(.ww-app-theme-dark) .dk-box > h2 { color: #10243a; }
html:not(.ww-app-theme-dark) .dk-box h3 { color: #8a5a00; }
html:not(.ww-app-theme-dark) .dk-box button:not(.gold):not(.mini) { background: #f1f6fb; border-color: #c5d4e3; color: #15324d; }
html:not(.ww-app-theme-dark) .dk-box .mini { color: #135b91 !important; }
html:not(.ww-app-theme-dark) .dk-box .form label { color: #33506b; }
html:not(.ww-app-theme-dark) .dk-box th { color: #5b7081; }
html:not(.ww-app-theme-dark) .dk-box td, html:not(.ww-app-theme-dark) .dk-box th, html:not(.ww-app-theme-dark) .dk-box .pair { border-color: #dbe3eb; }
html:not(.ww-app-theme-dark) .dk-box .story { color: #26445f; border-color: #c9d7e6; }
html:not(.ww-app-theme-dark) .dk-box .story b { color: #8a5a00; }
html:not(.ww-app-theme-dark) .dk-box .tiles > div { background: #f5f8fb; border-color: #c9d7e6; }
html:not(.ww-app-theme-dark) .dk-box .cardrow, html:not(.ww-app-theme-dark) .dk-box .statusbox { background: #f3f7fb; color: #26445f; }
html:not(.ww-app-theme-dark) .dk-box footer { color: #4f6a84; }
html:not(.ww-app-theme-dark) .dk-box .result small { color: #4f6a84; }
html:not(.ww-app-theme-dark) .dk-line-wrap { border-color: #dbe3eb; }
html:not(.ww-app-theme-dark) .dk-box .sheet { border: 1px solid #dbe3eb; }
</style>
