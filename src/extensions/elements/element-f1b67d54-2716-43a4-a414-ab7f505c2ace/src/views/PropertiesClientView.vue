<template>
  <div class="cx-page propc">
    <div class="pc-grid">
      <!-- Directory -->
      <aside class="cx-panel pc-dir">
        <div class="pc-dir-head">
          <h3>Property Directory ({{ filtered.length.toLocaleString() }})</h3>
          <button class="pc-add" title="Add property" @click="go('/properties?classic=1')"><HhIcon name="plus" /></button>
        </div>
        <div class="pc-search"><input v-model="q" class="cx-input" placeholder="Search properties..." /></div>
        <div class="pc-filters">
          <select v-model="signal" class="cx-input"><option value="">All Statuses</option><option v-for="s in signalOptions" :key="s" :value="s">{{ s }}</option></select>
          <select v-model="ptype" class="cx-input"><option value="">All Property Types</option><option v-for="t in propTypes" :key="t.key" :value="t.label">{{ t.label }} ({{ typeCount(t.label) }})</option></select>
          <select v-model="county" class="cx-input"><option value="">All Markets</option><option v-for="c in counties" :key="c" :value="c">{{ c }}</option></select>
          <select v-model="sort" class="cx-input pc-sort" title="Sort the list"><option v-for="o in sorts" :key="o.k" :value="o.k">Sort: {{ o.l }}</option></select>
        </div>
        <ul class="pc-list">
          <li v-for="p in pageItems" :key="p.property_id" :class="{ on: sel && sel.property_id === p.property_id }" @click="select(p)">
            <span class="pc-thumb"><HhIcon name="home" /></span>
            <div><b>{{ p.address_line1 || p.crownKey }}</b><small>{{ [p.city, p.state_code, p.postal_code].filter(Boolean).join(', ') }}</small>
              <small class="pc-val">{{ p.assessed_value ? 'Value ' + money(p.assessed_value) : 'Value —' }} <span v-if="p.events_count">• {{ p.events_count }} signal{{ p.events_count === 1 ? '' : 's' }}</span></small></div>
            <span class="pc-star" :class="{ on: starred.includes(p.property_id) }" @click.stop="toggleStar(p)"><HhIcon name="star" /></span>
          </li>
        </ul>
        <div v-if="!filtered.length" class="cx-empty">{{ loaded ? 'No properties match.' : 'Loading…' }}</div>
        <div class="pc-pages" v-if="pages > 1">
          <button class="cx-btn sm" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" :size="13" /></button>
          <button v-for="n in pageButtons" :key="n" class="cx-btn sm" :class="{ gold: n === page }" @click="page = n">{{ n }}</button>
          <button class="cx-btn sm" :disabled="page === pages" @click="page++"><HhIcon name="arrowRight" :size="13" /></button>
        </div>
      </aside>

      <template v-if="sel">
        <!-- Center column -->
        <section class="pc-center">
          <div class="cx-panel pc-title">
            <div>
              <h1>{{ fullAddress }}</h1>
              <div class="pc-specs">
                <span><HhIcon name="home" /> {{ typeText(sel) || 'Property' }}</span>
                <span v-if="meta.bedrooms"><HhIcon name="bed" /> {{ meta.bedrooms }} Bed</span>
                <span v-if="meta.bathrooms"><HhIcon name="bath" /> {{ meta.bathrooms }} Bath</span>
                <span><HhIcon name="ruler" /> {{ meta.living_area_sqft ? Number(meta.living_area_sqft).toLocaleString() + ' SF' : 'SF —' }}</span>
                <span class="cx-muted">CrownKey {{ sel.crownKey }}</span>
              </div>
            </div>
            <span class="pc-bigstar" :class="{ on: starred.includes(sel.property_id) }" @click="toggleStar(sel)"><HhIcon name="star" /></span>
          </div>

          <div class="pc-media">
            <div class="cx-panel pc-photo">
              <div class="pc-photo-main">
                <img v-if="photoUrls[photoIndex]" :src="photoUrls[photoIndex]" alt="Property photo" />
                <div v-else class="pc-photo-empty"><span><HhIcon name="home" /></span><small>{{ photos.length ? 'Loading photo…' : 'No photos yet' }}</small></div>
                <span class="pc-photo-count">{{ photos.length ? photoIndex + 1 : 0 }} / {{ photos.length }}</span>
                <button v-if="photos.length > 1" class="pc-photo-next" @click="nextPhoto"><HhIcon name="arrowRight" /></button>
              </div>
              <div class="pc-thumbs">
                <span v-for="(u, i) in photoUrls.slice(0, 3)" :key="i" class="pc-th" :class="{ on: i === photoIndex }" @click="photoIndex = i"><img v-if="u" :src="u" alt=""></span>
                <label class="pc-th more">{{ photos.length > 3 ? '+' + (photos.length - 3) : '+' }}<input type="file" accept="image/*" multiple @change="uploadPhotos" /></label>
              </div>
            </div>
            <div class="cx-panel pc-snap">
              <h3><HhIcon name="tag" /> Property Snapshot</h3>
              <ul>
                <li><span>Est. Value (ARV)</span><b class="cx-gold">{{ arv ? money(arv) : '—' }}</b></li>
                <li><span>Est. As-Is Value</span><b>{{ sel.assessed_value ? money(sel.assessed_value) : '—' }}</b></li>
                <li><span>Est. Repairs</span><b>{{ calc.repairs ? money(calc.repairs) : '—' }}</b></li>
                <li><span>Est. All-In Cost</span><b>{{ allIn ? money(allIn) : '—' }}</b></li>
                <li><span>Est. Profit</span><b :class="profit > 0 ? 'cx-up' : ''">{{ profit != null ? money(profit) : '—' }}</b></li>
                <li><span>Est. ROI</span><b :class="profit > 0 ? 'cx-up' : ''">{{ roi != null ? roi + '%' : '—' }}</b></li>
              </ul>
            </div>
          </div>

          <div class="pc-tabs">
            <button v-for="t in tabs" :key="t" :class="{ on: tab === t }" @click="tab = t">{{ t }}</button>
          </div>

          <div class="pc-tabbody" v-if="tab === 'Overview' || tab === 'Analysis'">
            <div class="cx-panel">
              <div class="pc-rec-head"><h3><HhIcon name="home" /> Property Details</h3><button class="cx-btn sm" @click="editFacts"><HhIcon :name="facts ? 'x' : 'edit'" /> {{ facts ? 'Cancel' : 'Edit Details' }}</button></div>
              <form v-if="facts" class="pc-facts" @submit.prevent="saveFacts">
                <label>Property type<select v-model="facts.property_class" class="cx-input" @change="facts.property_subtype = ''"><option value="">Not set</option><option v-for="t in propTypes" :key="t.key" :value="t.label">{{ t.label }}</option></select></label>
                <label>Subtype<select v-model="facts.property_subtype" class="cx-input" :disabled="!facts.property_class"><option value="">{{ facts.property_class ? 'Not set' : 'Pick a type first' }}</option><option v-for="o in subtypesFor(facts.property_class)" :key="o">{{ o }}</option></select></label>
                <label v-for="f in factFields" :key="f.k">{{ f.l }}<select v-if="f.o" v-model="facts[f.k]" class="cx-input"><option value="">Not set</option><option v-for="o in f.o" :key="o">{{ o }}</option></select><input v-else v-model="facts[f.k]" class="cx-input" :type="f.t || 'text'" :inputmode="f.n ? 'decimal' : undefined" :placeholder="f.p || ''" /></label>
                <button class="cx-btn gold" :disabled="savingFacts"><HhIcon name="save" /> Save Details</button>
              </form>
              <p v-if="factNote" class="cx-muted">{{ factNote }}</p>
              <ul v-if="!facts" class="pc-kv">
                <li><span>Address</span><b>{{ fullAddress }}</b></li>
                <li><span>Property Type</span><b>{{ typeText(sel) || '—' }}<small v-if="typeText(sel) && !propertyTypeOf(sel).chosen" class="cx-muted" title="Read from the county record or the old type. Use Edit Details to confirm it."> (from county record)</small></b></li>
                <li><span>Bedrooms / Baths</span><b>{{ meta.bedrooms || '—' }} / {{ meta.bathrooms || '—' }}</b></li>
                <li><span>Living Area</span><b>{{ meta.living_area_sqft ? Number(meta.living_area_sqft).toLocaleString() + ' SF' : '—' }}</b></li>
                <li><span>Year Built</span><b>{{ meta.year_built || '—' }}</b></li>
                <li><span>Lot Size</span><b>{{ meta.lot_sqft ? Number(meta.lot_sqft).toLocaleString() + ' SF (' + (meta.lot_sqft / 43560).toFixed(2) + ' ac)' : '—' }}</b></li>
                <li><span>Construction</span><b>{{ meta.construction || '—' }}</b></li>
                <li><span>Parking</span><b>{{ meta.parking || '—' }}</b></li>
                <li><span>Zoning</span><b>{{ meta.zoning || '—' }}</b></li>
                <li><span>Flood Zone</span><b>{{ meta.flood_zone || '—' }} <a v-if="!meta.flood_zone" class="pc-fema" :href="'https://msc.fema.gov/portal/search?AddressQuery=' + encodeURIComponent(fullAddress)" target="_blank" rel="noopener noreferrer">Check on FEMA</a></b></li>
                <li><span>Last Sale</span><b>{{ meta.last_sale_date ? saleDay + (meta.last_sale_price ? ' · ' + money(meta.last_sale_price) : '') : '—' }}</b></li>
                <li><span>Days on Market</span><b>{{ daysOnMarket != null ? daysOnMarket + ' (listed ' + meta.listed_on + ')' : 'Not listed' }}</b></li>
                <li><span>Land Use</span><b>{{ meta.land_use_code || '—' }}</b></li>
                <li><span>Parcel</span><b>{{ sel.parcel_raw }}</b></li>
                <li><span>Tax District</span><b>{{ sel.county_name || sel.county_code }}</b></li>
                <li><span>Assessed Value</span><b>{{ sel.assessed_value ? money(sel.assessed_value) : '—' }}</b></li>
                <li><span>Added</span><b>{{ date(sel.created_at) }}</b></li>
              </ul>
            </div>
            <div class="cx-panel">
              <h3><HhIcon name="wrench" /> Condition &amp; Opportunity</h3>
              <ul class="pc-kv">
                <li><span>Condition</span><b>{{ meta.condition || 'Not inspected yet' }}</b></li>
                <li><span>Repair Level</span><b>{{ meta.repair_level || 'Not set' }}</b></li>
                <li><span>Est. Repairs</span><b>{{ calc.repairs ? money(calc.repairs) : 'Enter in Calculator' }}</b></li>
                <li><span>Opportunity</span><b>{{ opportunity }}</b></li>
              </ul>
              <p class="pc-notes-h">Notes</p>
              <ul class="pc-notes"><li v-for="n in summaryNotes" :key="n">{{ n }}</li></ul>
            </div>
          </div>
          <div class="cx-panel pc-tabbody1" v-else-if="tab === 'Map'"><iframe class="pc-map big" :src="mapSrc(mapType)" loading="lazy" title="Map"></iframe></div>
          <div class="cx-panel pc-tabbody1" v-else-if="tab === 'Comps'"><comps-table /></div>
          <div class="cx-panel pc-tabbody1" v-else-if="tab === 'Calculator'"><p class="cx-muted">Use the Property Calculator on the right, or open the full Deal Analyzer.</p><button class="cx-btn gold" @click="go(sel ? '/deal-analyzer?property=' + sel.property_id : '/deal-analyzer')">Open Deal Analyzer <HhIcon name="arrowRight" /></button></div>
          <div class="cx-panel pc-tabbody1" v-else-if="tab === 'Notes'">
            <textarea v-model="noteDraft" class="cx-input" rows="5" placeholder="Add a note for this property… (saved on this device)"></textarea>
            <button class="cx-btn gold" style="margin-top:8px" @click="saveNote">Save Note</button>
          </div>
        </section>

        <!-- Records column -->
        <section class="pc-records">
          <div class="cx-panel">
            <div class="pc-rec-head"><h3><HhIcon name="database" /> Property Records &amp; Intelligence</h3><span class="cx-chip green">{{ sel.leads && sel.leads.length ? 'Active Deal' : 'Tracked' }}</span></div>
            <div class="cx-tabs pc-rec-tabs"><button v-for="t in recTabs" :key="t" :class="{ on: recTab === t }" @click="recTab = t">{{ t }}</button></div>
            <template v-if="recTab === 'Records'">
              <div class="pc-doc-head"><b><HhIcon name="folder" /> Document Library ({{ docs.length }} files)</b><label class="cx-btn gold sm"><HhIcon name="upload" /> Upload<input type="file" hidden @change="goVault" /></label></div>
              <div v-if="docs.length" class="cx-table-wrap pc-docs"><table class="cx-table light"><thead><tr><th>Type</th><th>File Name</th><th>Size</th><th>Added</th></tr></thead>
                <tbody><tr v-for="d in docs" :key="d.id"><td>{{ d.category || d.doc_type || 'File' }}</td><td class="pc-ellip">{{ d.original_filename || d.filename || d.name }}</td><td>{{ size(d.file_size_bytes || d.size_bytes) }}</td><td>{{ date(d.created_at) }}</td></tr></tbody></table></div>
              <div v-else class="cx-empty">No documents on this property yet.</div>
            </template>
            <ul v-else-if="recTab === 'Intelligence'" class="cx-list pc-intel"><li v-for="n in summaryNotes" :key="n"><span class="cx-up"><HhIcon name="check" /></span>{{ n }}</li></ul>
            <div v-else-if="recTab === 'HawkRadar™'"><span v-for="e in sel.events" :key="e.event_id" class="cx-chip pink pc-chip">{{ pillar(e.pillar_code) }} · {{ e.verification_status }}</span><div v-if="!sel.events.length" class="cx-empty">No recorded signals.</div></div>
            <ul v-else class="cx-list pc-intel"><li v-for="c in connected" :key="c.name"><span :class="c.ok ? 'cx-up' : 'cx-muted'"><HhIcon :name="c.ok ? 'checkCircle' : 'dot'" :size="14" /></span>{{ c.name }}</li></ul>
          </div>

          <div class="cx-panel pc-mapbox">
            <div class="pc-rec-head"><h3><HhIcon name="mapPin" /> Map View</h3><div class="pc-maptabs"><button :class="{ on: mapType === 'm' }" @click="mapType = 'm'">Map</button><button :class="{ on: mapType === 'k' }" @click="mapType = 'k'">Satellite</button><button :disabled="!sel || !sel.parcel_raw" :title="sel && sel.parcel_raw ? 'Open parcel ' + sel.parcel_raw + ' in the county property appraiser map' : 'No parcel number on this property'" @click="openParcel">Parcels</button></div></div>
            <iframe class="pc-map" :src="mapSrc(mapType)" loading="lazy" title="Property map"></iframe>
          </div>

          <div class="pc-two">
            <div class="cx-panel">
              <div class="pc-rec-head"><h3><HhIcon name="home" /> Comps <small>(Nearby Sales)</small></h3><button class="cx-btn sm" @click="tab = 'Comps'">View All <HhIcon name="arrowRight" /></button></div>
              <comps-table :limit="3" />
            </div>
            <div class="cx-panel">
              <h3><HhIcon name="calculator" /> Property Calculator</h3>
              <ul class="pc-calc">
                <li><span>ARV</span><input type="number" v-model.number="calc.arv" /></li>
                <li><span>Purchase Price</span><input type="number" v-model.number="calc.purchase" /></li>
                <li><span>Repairs</span><input type="number" v-model.number="calc.repairs" /></li>
                <li><span>Holding Costs</span><input type="number" v-model.number="calc.holding" /></li>
                <li><span>All-In Cost</span><b>{{ allIn ? money(allIn) : '—' }}</b></li>
                <li><span>Est. Profit</span><b class="cx-up">{{ profit != null ? money(profit) : '—' }}</b></li>
                <li><span>Est. ROI</span><b class="cx-up">{{ roi != null ? roi + '%' : '—' }}</b></li>
              </ul>
              <button class="cx-btn block" @click="go(sel ? '/deal-analyzer?property=' + sel.property_id : '/deal-analyzer')">Open Full Calculator <HhIcon name="arrowRight" /></button>
            </div>
          </div>
        </section>

        <!-- Owner column -->
        <section class="pc-owner">
          <div class="cx-panel">
            <h3><HhIcon name="user" /> Owner Details</h3>
            <ul class="pc-kv small">
              <li><span>Owner</span><b>{{ owner.ownerOfRecord || (owner.contacts[0] && owner.contacts[0].name) || '—' }}</b></li>
              <li><span>Owner Type</span><b>{{ ownerType }}</b></li>
              <li><span>Mailing Address</span><b>{{ owner.ownerMailing || '—' }}</b></li>
              <li><span>Years Owned</span><b>{{ yearsOwned != null ? yearsOwned : '—' }}</b></li>
              <li><span>Est. Equity</span><b :title="equity != null ? 'County value less the loan balance entered' : 'Enter the loan balance under Edit Details'">{{ equity != null ? money(equity) : '—' }}</b></li>
              <li><span>Roll Checked</span><b>{{ owner.rollCheckedAt ? date(owner.rollCheckedAt) : '—' }}</b></li>
            </ul>
          </div>
          <div class="cx-panel">
            <h3><HhIcon name="phone" /> Contact Owner</h3>
            <div class="pc-contact">
              <a class="cx-btn gold" :class="{ dis: !phone }" :href="phone ? 'tel:' + phone : undefined" @click.prevent="dialPhone(phone)"><HhIcon name="phone" /> Call</a>
              <a class="cx-btn" :class="{ dis: !email }" :href="email ? 'mailto:' + email : undefined"><HhIcon name="mail" /> Email</a>
              <button class="cx-btn" :disabled="!phone || texting" :title="phone ? '' : 'No phone number on file'" @click="sendText"><HhIcon name="message" /> Text</button>
            </div>
            <p v-if="textNote" class="cx-muted pc-textnote">{{ textNote }}</p>
          </div>
          <div class="cx-panel">
            <div class="pc-rec-head"><h3><HhIcon name="search" /> SkipBuddy™ Skip Trace</h3><button class="cx-btn blue sm" @click="go('/skip-tracing')">Run Skip Trace</button></div>
            <template v-if="owner.contacts.length">
              <p class="cx-muted">Contacts on file ({{ owner.contacts.length }})</p>
              <ul class="pc-skip">
                <li v-for="c in owner.contacts" :key="c.personId">
                  <b>{{ c.name || 'Contact' }}</b>
                  <span v-for="ph in c.phones" :key="ph"><HhIcon name="phone" /> {{ ph }} <span class="cx-up"><HhIcon name="check" /></span></span>
                  <span v-for="em in c.emails" :key="em"><HhIcon name="mail" /> {{ em }}</span>
                  <span v-if="!c.phones.length && !c.emails.length" class="cx-muted">No phone or email yet</span>
                </li>
              </ul>
            </template>
            <div v-else class="cx-empty">No owner contacts yet. Send this property to SkipBuddy to find them.</div>
            <div v-if="owner.contacts.length" class="pc-rel"><p class="cx-muted"><HhIcon name="users" /> Relatives / Associates ({{ relatives.length }})</p>
              <ul v-if="relatives.length" class="pc-skip"><li v-for="(r, i) in relatives" :key="'r' + i"><b>{{ r.name }}<small v-if="r.relation"> ({{ r.relation }})</small></b><span v-if="r.phone"><HhIcon name="phone" /> {{ r.phone }}</span></li></ul>
              <small v-else class="cx-muted">None returned yet. Relatives show here when the skip-trace provider returns them.</small>
              <p v-if="altMailing.length" class="cx-muted"><HhIcon name="mail" /> Additional mailing: {{ altMailing.join(' · ') }}</p></div>
          </div>
          <div class="cx-panel pc-drawer" @click="go('/communications')"><HhIcon name="mail" /> Communication Drawer ({{ owner.contacts.length }}) <HhIcon name="chevronDown" /></div>
        </section>
      </template>
      <div v-else class="cx-panel pc-none">{{ loaded ? 'Select a property.' : 'Loading…' }}</div>
    </div>

    <!-- bottom strip -->
    <div v-if="sel" class="pc-bottom">
      <div class="cx-panel"><h3><HhIcon name="alert" /> Alerts &amp; Signals</h3><ul class="cx-list pc-small"><li v-for="e in sel.events" :key="'a' + e.event_id"><span class="cx-dot amber"></span>{{ pillar(e.pillar_code) }} ({{ e.verification_status.toLowerCase() }})</li><li v-if="!sel.events.length" class="cx-muted">No signals recorded.</li></ul></div>
      <div class="cx-panel"><h3><HhIcon name="globe" /> Intelligence Summary</h3><ul class="cx-list pc-small"><li v-for="n in summaryNotes" :key="'s' + n"><span class="cx-up"><HhIcon name="check" /></span>{{ n }}</li></ul></div>
      <div class="cx-panel"><h3><HhIcon name="link" /> Connected Records</h3><ul class="cx-list pc-small"><li v-for="c in connected" :key="'c' + c.name"><span><HhIcon :name="c.icon" /></span>{{ c.name }}<span class="pc-right" :class="c.ok ? 'cx-up' : 'cx-muted'"><HhIcon v-if="c.ok" name="checkCircle" :size="14" /><template v-else>{{ c.note }}</template></span></li></ul></div>
      <div class="cx-panel"><h3><HhIcon name="calendar" /> Recent Events Timeline</h3><ul class="pc-timeline"><li v-for="(t, i) in timeline" :key="i"><i></i><span class="cx-muted">{{ date(t.at) }}</span>{{ t.text }}</li><li v-if="!timeline.length" class="cx-muted">No events yet.</li></ul></div>
      <div class="cx-panel"><h3><HhIcon name="menu" /> Next Steps</h3><ul class="pc-steps"><li v-for="s in nextSteps" :key="s.id"><input type="checkbox" :checked="s.done" disabled /> {{ s.title }}</li><li v-if="!nextSteps.length" class="cx-muted">No open tasks for this property.</li></ul></div>
      <div class="cx-panel"><h3><HhIcon name="zap" /> Quick Actions</h3>
        <div class="pc-qa">
          <button class="cx-btn" @click="loadComps(true)"><HhIcon name="barChart" /> Run Comps</button>
          <button class="cx-btn" @click="go(sel ? '/deal-analyzer?property=' + sel.property_id : '/deal-analyzer')"><HhIcon name="tag" /> Create Offer</button>
          <button class="cx-btn" @click="go('/direct-mail')"><HhIcon name="megaphone" /> Add to Campaign</button>
          <button class="cx-btn" @click="go('/skip-tracing')"><HhIcon name="target" /> Order Skip Trace</button>
          <button class="cx-btn gold pc-wide" @click="go('/direct-mail')"><HhIcon name="mail" /> Start Mailer</button>
        </div>
        <a class="pc-classic" href="/properties?classic=1" @click="go('/properties?classic=1', $event)">Open the classic property workspace (photos, expenses, contractors) <HhIcon name="arrowRight" /></a>
      </div>
    </div>
  </div>
</template>

<script>
import { apiSend } from '@/_front/helpers/apiSend.js';
import { dial } from '../dial.js';
import { PROPERTY_TYPES, propertyTypeOf, typeByLabel } from './propertyTypes.js';
import { h } from 'vue';
const PILLARS = { FC: 'Foreclosure', PFC: 'Pre-Foreclosure', TAX: 'Tax Delinquent', TCERT: 'Tax Certificate', TDEED: 'Tax Deed', CODE: 'Code Violation', PRB: 'Probate', INH: 'Inherited', VAC: 'Vacant', ML: 'Municipal Lien', EVI: 'Eviction', DIV: 'Divorce', ABS: 'Absentee Owner', OOS: 'Out-of-State Owner' };
const PER_PAGE = 8;

export default {
  name: 'PropertiesClientView',
  components: {
    // the comps table is used twice (panel and tab), so it is a small render function reading the parent's state
    CompsTable: {
      props: { limit: { type: Number, default: 50 } },
      setup(props) { return { props }; },
      render() {
        const pc = this.$parent;
        const st = pc.compsState;
        if (st.loading) return h('div', { class: 'cx-empty' }, 'Finding nearby qualified sales…');
        if (st.error) return h('div', { class: 'cx-empty' }, st.error);
        const rows = (st.data && st.data.comps) || [];
        if (!rows.length) return h('div', { class: 'cx-empty' }, (st.data && st.data.reason) || 'No qualified nearby sales found.');
        const m = v => pc.money(v);
        return h('div', { class: 'cx-table-wrap' }, [h('table', { class: 'cx-table' }, [
          h('thead', [h('tr', ['Address', 'SF', 'Sale Price', '$/SF', 'Sold'].map(c => h('th', c)))]),
          h('tbody', [...rows.slice(0, this.limit).map(c => h('tr', [h('td', c.address || c.parcelId), h('td', c.sqft ? Number(c.sqft).toLocaleString() : '—'), h('td', m(c.soldPrice || c.salePrice || c.price)), h('td', c.pricePerSqft ? '$' + Math.round(c.pricePerSqft) : '—'), h('td', c.soldDate || c.saleDate || '—')])),
            st.data.estimate ? h('tr', { class: 'pc-compavg' }, [h('td', 'Comp Avg / ARV'), h('td', ''), h('td', m(st.data.estimate.arv || st.data.estimate.value || st.data.estimate)), h('td', ''), h('td', '')]) : null])
        ])]);
      }
    }
  },
  data() {
    return {
      loaded: false, all: [], q: '', signal: '', county: '', ptype: '', sort: 'new', facts: null, factNote: '', savingFacts: false, page: 1, sel: null, starred: [],
      photos: [], photoUrls: [], photoIndex: 0, docs: [], owner: { contacts: [] }, timelineRaw: [], tasks: [],
      compsState: { loading: false, error: '', data: null },
      tabs: ['Overview', 'Map', 'Comps', 'Calculator', 'Analysis', 'Notes'], tab: 'Overview',
      recTabs: ['Records', 'Intelligence', 'HawkRadar™', 'Connected'], recTab: 'Records', mapType: 'k',
      calc: { arv: null, purchase: null, repairs: null, holding: null }, noteDraft: '', texting: false, textNote: ''
    };
  },
  computed: {
    meta() { return (this.sel && this.sel.metadata) || {}; },
    fullAddress() { const p = this.sel || {}; return [p.address_line1, p.city, [p.state_code, p.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ') || p.crownKey; },
    counties() { return [...new Set(this.all.map(p => p.county_name || p.county_code).filter(Boolean))]; },
    signalOptions() { return [...new Set(this.all.flatMap(p => (p.events || []).map(e => this.pillar(e.pillar_code))))]; },
    filtered() {
      const q = this.q.trim().toLowerCase();
      return this.all.filter(p => (!q || [p.address_line1, p.city, p.parcel_raw, p.crownKey, p.postal_code].join(' ').toLowerCase().includes(q))
        && (!this.county || (p.county_name || p.county_code) === this.county) && (!this.ptype || propertyTypeOf(p).type === this.ptype)
        && (!this.signal || (p.events || []).some(e => this.pillar(e.pillar_code) === this.signal))).sort(this.sorts.find(o => o.k === this.sort).f);
    },
    sorts() {
      const val = p => Number(p.assessed_value), num = (a, b, dir) => (!a && !b ? 0 : !a ? 1 : !b ? -1 : dir * (a - b)), at = p => new Date(p.created_at || 0).getTime(), sold = p => { const d = (p.metadata || {}).last_sale_date; return d ? new Date(d).getTime() : 0; };
      return [{ k: 'new', l: 'Newest first', f: (a, b) => at(b) - at(a) }, { k: 'old', l: 'Oldest first', f: (a, b) => at(a) - at(b) }, { k: 'high', l: 'Value high to low', f: (a, b) => num(val(a), val(b), -1) }, { k: 'low', l: 'Value low to high', f: (a, b) => num(val(a), val(b), 1) },
        { k: 'signals', l: 'Most signals', f: (a, b) => (b.events_count || 0) - (a.events_count || 0) }, { k: 'owned', l: 'Owned longest', f: (a, b) => num(sold(a), sold(b), 1) }, { k: 'addr', l: 'Address A–Z', f: (a, b) => String(a.address_line1 || '').localeCompare(String(b.address_line1 || ''), 'en', { numeric: true }) }];
    },
    propTypes: () => PROPERTY_TYPES,
    factFields: () => [{ k: 'bedrooms', l: 'Bedrooms', n: 1 }, { k: 'bathrooms', l: 'Bathrooms', n: 1 }, { k: 'living_area_sqft', l: 'Living area (SF)', n: 1 }, { k: 'lot_sqft', l: 'Lot size (SF)', n: 1 }, { k: 'year_built', l: 'Year built', n: 1 }, { k: 'construction', l: 'Construction', p: 'Concrete block' }, { k: 'parking', l: 'Parking', p: '2-car garage' }, { k: 'zoning', l: 'Zoning', p: 'RLD-60' }, { k: 'flood_zone', l: 'Flood zone', p: 'X' }, { k: 'condition', l: 'Condition', o: ['Excellent', 'Good', 'Fair', 'Poor', 'Uninhabitable'] }, { k: 'repair_level', l: 'Repair level', o: ['None', 'Light', 'Moderate', 'Heavy', 'Full Rehab'] }, { k: 'last_sale_date', l: 'Last sale date', t: 'date' }, { k: 'last_sale_price', l: 'Last sale price ($)', n: 1 }, { k: 'listed_on', l: 'Listed for sale on', t: 'date' }, { k: 'loan_balance', l: 'Loan balance ($, if known)', n: 1 }],
    saleDay() { const [y, m] = String(this.meta.last_sale_date || '').split('-'); return m ? new Date(+y, +m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : y; },
    yearsOwned() { const d = this.meta.last_sale_date && new Date(this.meta.last_sale_date); return d && !isNaN(d) ? Math.max(0, Math.floor((Date.now() - d) / (365.25 * 864e5))) : null; },
    daysOnMarket() { const d = this.meta.listed_on && new Date(this.meta.listed_on + 'T00:00:00'); return d && !isNaN(d) ? Math.max(0, Math.floor((Date.now() - d) / 864e5)) : null; },
    equity() { return this.sel && this.sel.assessed_value && this.meta.loan_balance != null ? Number(this.sel.assessed_value) - Number(this.meta.loan_balance) : null; },
    pages() { return Math.max(1, Math.ceil(this.filtered.length / PER_PAGE)); },
    pageItems() { return this.filtered.slice((this.page - 1) * PER_PAGE, this.page * PER_PAGE); },
    pageButtons() { const n = this.pages, p = this.page; const s = Math.max(1, Math.min(p - 2, n - 4)); return Array.from({ length: Math.min(5, n) }, (_, i) => s + i); },
    arv() { return this.calc.arv || (this.compsState.data && this.compsState.data.estimate && (this.compsState.data.estimate.arv || this.compsState.data.estimate.value)) || null; },
    allIn() { const v = (Number(this.calc.purchase) || 0) + (Number(this.calc.repairs) || 0) + (Number(this.calc.holding) || 0); return v || null; },
    profit() { return this.arv && this.allIn ? Math.round(this.arv - this.allIn) : null; },
    roi() { return this.profit != null && this.allIn ? Math.round((this.profit / this.allIn) * 1000) / 10 : null; },
    codes() { return ((this.sel && this.sel.events) || []).map(e => e.pillar_code); },
    ownerType() { return this.codes.includes('OOS') ? 'Out-of-State Owner' : this.codes.includes('ABS') ? 'Absentee Owner' : this.mailedTo; },
    // No roll signal: compare where the owner's mail goes with the property itself.
    mailedTo() {
      const mail = String(this.owner.ownerMailing || '').toLowerCase(), at = String((this.sel && this.sel.address_line1) || '').toLowerCase().split(/\s+/); if (!mail || at.length < 2) return '—';
      const st = /,\s*([a-z]{2})[\s,]+\d{5}/.exec(mail);
      return mail.startsWith(at[0] + ' ') && mail.includes(at[1]) ? 'Owner Occupied' : st && st[1] !== 'fl' ? 'Out-of-State Owner' : 'Absentee Owner';
    },
    relatives() {
      const own = String(this.owner.ownerOfRecord || '').toLowerCase(), list = [];
      this.owner.contacts.forEach((c, i) => { if (i > 0 && c.name && c.name.toLowerCase() !== own) list.push({ name: c.name, relation: 'Linked contact', phone: c.phones[0] }); (c.relatives || []).forEach(r => list.push(r)); });
      return list;
    },
    altMailing() { const m = String(this.owner.ownerMailing || '').trim().toLowerCase(); return [...new Set(this.owner.contacts.map(c => (typeof c.mailing === 'string' ? c.mailing : c.mailing && [c.mailing.line1 || c.mailing.street, c.mailing.city, c.mailing.state, c.mailing.zip].filter(Boolean).join(', ')) || '').filter(x => x && x.trim().toLowerCase() !== m))]; },
    phone() { const c = this.owner.contacts.find(x => x.phones.length); return c ? c.phones[0] : ''; },
    email() { const c = this.owner.contacts.find(x => x.emails.length); return c ? c.emails[0] : ''; },
    opportunity() { return this.codes.length ? this.codes.map(c => this.pillar(c)).join(' • ') : 'No distress signal recorded'; },
    summaryNotes() {
      const n = [];
      if (this.arv && this.sel.assessed_value) n.push(`Assessed at ${Math.round((this.sel.assessed_value / this.arv) * 100)}% of the comp-based ARV`);
      if (this.codes.length) n.push(`${this.codes.length} recorded signal${this.codes.length === 1 ? '' : 's'}: ${this.opportunity}`);
      if (this.owner.contacts.length) n.push(`${this.owner.contacts.length} owner contact${this.owner.contacts.length === 1 ? '' : 's'} on file`); else n.push('No owner contact yet — run SkipBuddy');
      if (this.compsState.data && this.compsState.data.comps && this.compsState.data.comps.length) n.push(`${this.compsState.data.comps.length} qualified nearby sales found`);
      if (this.meta.year_built) n.push(`Built ${this.meta.year_built}`);
      return n;
    },
    connected() {
      return [
        { name: `Tax Record (${this.sel && (this.sel.county_name || this.sel.county_code)})`, icon: 'receipt', ok: Boolean(this.owner.rollCheckedAt), note: 'not checked' },
        { name: 'County Owner Record', icon: 'user', ok: Boolean(this.owner.ownerOfRecord), note: 'none' },
        { name: 'Code & Violations', icon: 'scale', ok: this.codes.includes('CODE'), note: 'none found' },
        { name: 'Foreclosure / Lis Pendens', icon: 'landmark', ok: this.codes.some(c => ['FC', 'PFC'].includes(c)), note: 'none found' },
        { name: 'MLS / Listings', icon: 'tag', ok: false, note: 'not connected' }
      ];
    },
    timeline() {
      const t = [...(this.timelineRaw || [])];
      (this.sel && this.sel.events || []).forEach(e => t.push({ at: e.event_date || e.created_at, text: `${this.pillar(e.pillar_code)} recorded` }));
      if (this.sel) t.push({ at: this.sel.created_at, text: 'Property added to system' });
      return t.filter(x => x.at).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 6);
    },
    nextSteps() { return (this.tasks || []).slice(0, 5).map(t => ({ id: t.task_id, title: t.title, done: Boolean(t.is_completed) })); }
  },
  watch: { q() { this.page = 1; }, signal() { this.page = 1; }, county() { this.page = 1; }, ptype() { this.page = 1; }, sort() { this.page = 1; } },
  async mounted() {
    try { this.starred = JSON.parse(localStorage.getItem('hh_starred_props') || '[]'); } catch (e) { this.starred = []; }
    try { const r = await fetch('/api/v1/properties?limit=2000'); const j = await r.json(); this.all = j.properties || []; } catch (e) { /* empty */ }
    this.loaded = true;
    if (this.all.length) this.select(this.all[0]);
  },
  methods: {
    editFacts() { this.factNote = ''; if (this.facts) { this.facts = null; return; } const m = this.meta, t = propertyTypeOf(this.sel); this.facts = { property_class: t.type, property_subtype: t.subtype, ...Object.fromEntries(this.factFields.map(f => [f.k, m[f.k] == null ? '' : f.t === 'date' && String(m[f.k]).length === 7 ? m[f.k] + '-01' : m[f.k]])) }; },
    async saveFacts() {
      const m = this.meta, p = this.sel, body = {};
      this.factFields.forEach(f => { const now = String(this.facts[f.k] ?? '').trim(), was = m[f.k] == null ? '' : f.t === 'date' && String(m[f.k]).length === 7 ? m[f.k] + '-01' : String(m[f.k]); if (now !== was) body[f.k] = now; });
      const t0 = propertyTypeOf(p); if (!t0.chosen ? !!this.facts.property_class : this.facts.property_class !== t0.type || this.facts.property_subtype !== t0.subtype) { body.property_class = this.facts.property_class; body.property_subtype = this.facts.property_subtype; }
      if (!Object.keys(body).length) { this.facts = null; return; }
      this.savingFacts = true;
      try {
        const r = await fetch('/api/v1/properties/' + p.property_id + '/facts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        p.metadata = j.metadata; if (j.property_type) p.property_type = j.property_type; this.facts = null; this.factNote = 'Details saved.';
      } catch (e) { this.factNote = 'Not saved: ' + e.message; }
      this.savingFacts = false;
    },
    propertyTypeOf,
    subtypesFor(label) { const t = typeByLabel(label); return t ? t.subtypes : []; },
    typeText(p) { const t = propertyTypeOf(p); return t.type ? t.type + (t.subtype ? ' · ' + t.subtype : '') : ''; },
    typeCount(label) { return this.all.filter(p => propertyTypeOf(p).type === label).length; },
    dialPhone(phone) { if (phone) dial(phone); },
    async sendText() {
      const name = this.owner.ownerOfRecord || (this.owner.contacts[0] && this.owner.contacts[0].name) || '', m = window.prompt('Text to ' + (name || this.phone) + ':');
      if (!m || !m.trim()) return;
      this.texting = true; this.textNote = '';
      try { const r = await fetch('/api/v1/outreach-actions/texts/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipientPhone: this.phone, contactName: name, message: m.trim() }) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); this.textNote = 'Text sent.'; }
      catch (e) { this.textNote = 'Not sent: ' + e.message; }
      this.texting = false;
    },
    go(path, e) { if (e) e.preventDefault(); if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path; },
    pillar(c) { return PILLARS[c] || c; },
    money(n) { n = Number(n); if (!Number.isFinite(n)) return '—'; return '$' + Math.round(n).toLocaleString('en-US'); },
    date(v) { try { return v ? new Date(v).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'; } catch (e) { return '—'; } },
    size(b) { b = Number(b) || 0; return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b ? Math.round(b / 1024) + ' KB' : '—'; },
    toggleStar(p) { const id = p.property_id; this.starred = this.starred.includes(id) ? this.starred.filter(x => x !== id) : [...this.starred, id]; try { localStorage.setItem('hh_starred_props', JSON.stringify(this.starred)); } catch (e) { /* ignore */ } },
    openParcel() {
      const p = this.sel, c = String(p.county_name || p.county || '').toLowerCase();
      const url = /duval/.test(c) || !c ? 'https://paopropertysearch.coj.net/Basic/Detail.aspx?RE=' + encodeURIComponent(String(p.parcel_raw).replace(/[^0-9]/g, '')) : 'https://www.google.com/search?q=' + encodeURIComponent(p.parcel_raw + ' ' + (p.county_name || '') + ' county property appraiser parcel');
      window.open(url, '_blank', 'noopener');
    },
    mapSrc(t) { return `https://maps.google.com/maps?q=${encodeURIComponent(this.fullAddress)}&t=${t}&z=18&output=embed`; },
    nextPhoto() { this.photoIndex = (this.photoIndex + 1) % Math.max(1, this.photoUrls.length || this.photos.length); },
    async select(p) {
      this.sel = p; this.photos = []; this.photoUrls = []; this.photoIndex = 0; this.docs = []; this.owner = { contacts: [] }; this.timelineRaw = []; this.tasks = [];
      this.calc = { arv: null, purchase: null, repairs: null, holding: null };
      try { this.noteDraft = localStorage.getItem('hh_note_' + p.property_id) || ''; } catch (e) { this.noteDraft = ''; }
      const id = p.property_id; const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [photos, docs, owner, detail, tl] = await Promise.all([J(`/api/v1/properties/${id}/photos`), J(`/api/v1/properties/${id}/documents`), J(`/api/v1/properties/${id}/owner`), J(`/api/v1/properties/${id}`), J(`/api/v1/properties/${id}/timeline`)]);
      if (this.sel !== p) return;
      this.photos = (photos && photos.photos) || [];
      this.docs = (docs && docs.documents) || [];
      if (owner) this.owner = { contacts: [], ...owner };
      this.tasks = (detail && detail.tasks) || [];
      this.timelineRaw = Array.isArray(tl && tl.events) ? tl.events.map(e => ({ at: e.at || e.date || e.created_at, text: e.text || e.title || e.label })) : [];
      this.loadPhotos(p); this.loadComps(false);
    },
    async loadPhotos(p) {
      const urls = [];
      for (const ph of this.photos.slice(0, 4)) {
        if (ph.data_url && !ph.object_key) { urls.push(ph.data_url); continue; }
        try { const r = await fetch(`/api/v1/properties/${p.property_id}/photos/${ph.id}/download-url`); const j = await r.json(); urls.push(j.download_url || ''); } catch (e) { urls.push(''); }
        if (this.sel !== p) return;
        this.photoUrls = [...urls];
      }
      this.photoUrls = urls;
    },
    async loadComps(refresh) {
      const p = this.sel; if (!p) return;
      this.compsState = { loading: true, error: '', data: null };
      try { const r = await fetch(`/api/v1/properties/${p.property_id}/comps${refresh ? '?refresh=1' : ''}`); const j = await r.json(); if (this.sel !== p) return; this.compsState = { loading: false, error: r.ok ? '' : (j.error || 'Comps unavailable'), data: r.ok ? j : null }; }
      catch (e) { this.compsState = { loading: false, error: 'Comps unavailable right now.', data: null }; }
    },
    async uploadPhotos(evt) {
      const files = Array.from(evt.target.files || []); evt.target.value = '';
      const p = this.sel; if (!p || !files.length) return;
      const failed = [];
      for (const file of files) {
        const dataUrl = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
        try { await apiSend(`/api/v1/properties/${p.property_id}/photos`, 'POST', { filename: file.name, file_size_bytes: file.size, mime_type: file.type || 'image/jpeg', tag: 'General', data_url: dataUrl }); }
        catch (e) { failed.push(`${file.name}: ${e.message}`); }
      }
      if (failed.length) window.alert(`${failed.length} of ${files.length} photos were not uploaded.\n\n${failed.join('\n')}`);
      this.select(p);
    },
    goVault() { this.go('/vault'); },
    saveNote() { try { localStorage.setItem('hh_note_' + this.sel.property_id, this.noteDraft); if (window.showHushHawkToast) window.showHushHawkToast('Note saved', 'Saved on this device.', 'success'); } catch (e) { /* ignore */ } }
  }
};
</script>

<style scoped>
.pc-filters .pc-sort { grid-column: 1 / -1; flex: 1 1 100%; }
.pc-facts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .pc-facts label { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; color: var(--cx-sub); min-width: 0; } .pc-facts .cx-input { width: 100%; min-width: 0; } .pc-facts button { grid-column: 1 / -1; }
.pc-fema { font-size: 11px; font-weight: 600; color: #8cc0ff; }
.propc { padding-top: 0; }
.pc-grid { display: grid; grid-template-columns: 240px minmax(0, 1.35fr) minmax(0, 1.25fr) minmax(250px, .9fr); gap: 10px; align-items: start; }
.cx-panel h3 { margin: 0 0 8px; font-size: 15px; font-weight: 800; color: #fff; }
.pc-dir { padding: 10px; position: sticky; top: 8px; }
.pc-dir-head { display: flex; justify-content: space-between; align-items: center; } .pc-dir-head h3 { font-size: 14px; margin: 0; }
.pc-add { width: 28px; height: 28px; border-radius: 7px; border: 1px solid #f1c75b; background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; font-weight: 800; cursor: pointer; }
.pc-search { margin: 8px 0 6px; } .pc-filters { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 8px; } .pc-filters .cx-input { padding: 6px; font-size: 12px; }
.pc-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.pc-list li { display: grid; grid-template-columns: 48px 1fr 16px; gap: 8px; align-items: center; padding: 6px; border-radius: 8px; border: 1px solid transparent; cursor: pointer; }
.pc-list li:hover { background: rgba(64, 140, 230, .1); } .pc-list li.on { border-color: #f1c75b; background: rgba(241, 199, 91, .12); }
.pc-thumb { width: 48px; height: 38px; border-radius: 6px; display: grid; place-items: center; background: #13305a; font-size: 18px; }
.pc-list b { display: block; font-size: 12.5px; color: #fff; } .pc-list small { display: block; font-size: 11px; color: #c6d3e8; } .pc-val { color: #9fb2cf !important; }
.pc-star { color: #5b6b86; cursor: pointer; } .pc-star.on { color: #f1c75b; }
.pc-pages { display: flex; gap: 4px; justify-content: center; margin-top: 8px; flex-wrap: wrap; }
.pc-center, .pc-records, .pc-owner { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pc-title { display: flex; justify-content: space-between; align-items: flex-start; padding: 10px 14px; }
.pc-title h1 { margin: 0; font-size: 22px; font-weight: 800; color: #fff; }
.pc-specs { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 6px; font-size: 13px; color: #dbe5f5; }
.pc-bigstar { font-size: 26px; color: #f1c75b; cursor: pointer; } .pc-bigstar.on { color: #f1c75b; text-shadow: 0 0 8px #f1c75b; }
.pc-media { display: grid; grid-template-columns: 1.35fr 1fr; gap: 10px; }
.pc-photo { padding: 8px; }
.pc-photo-main { position: relative; height: 200px; border-radius: 8px; overflow: hidden; background: #0d2342; }
.pc-photo-main img { width: 100%; height: 100%; object-fit: cover; }
.pc-photo-empty { height: 100%; display: grid; place-items: center; align-content: center; color: #9fb2cf; } .pc-photo-empty span { font-size: 40px; }
.pc-photo-count { position: absolute; left: 8px; bottom: 8px; padding: 2px 8px; border-radius: 6px; background: rgba(0, 0, 0, .6); color: #fff; font-size: 12px; }
.pc-photo-next { position: absolute; right: 8px; bottom: 8px; width: 30px; height: 30px; border-radius: 50%; border: 0; background: rgba(0, 0, 0, .6); color: #fff; cursor: pointer; }
.pc-thumbs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-top: 6px; }
.pc-th { height: 44px; border-radius: 6px; overflow: hidden; background: #13305a; border: 1px solid transparent; cursor: pointer; display: grid; place-items: center; color: #fff; font-weight: 800; }
.pc-th.on { border-color: #f1c75b; } .pc-th img { width: 100%; height: 100%; object-fit: cover; } .pc-th.more input { display: none; }
.pc-snap ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 7px; }
.pc-snap li { display: flex; justify-content: space-between; font-size: 13px; color: #dbe5f5; } .pc-snap b { color: #fff; }
.pc-tabs { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; }
.pc-tabs button { padding: 8px 4px; border-radius: 8px; border: 1px solid rgba(64, 140, 230, .45); background: #0b1d3d; color: #fff; font: 700 12.5px 'Inter', Arial, sans-serif; cursor: pointer; }
.pc-tabs button.on { background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; border-color: #f1c75b; }
.pc-tabbody { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.pc-kv { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }
.pc-kv li { display: grid; grid-template-columns: 110px 1fr; gap: 8px; font-size: 12px; } .pc-kv span { color: #9fb2cf; } .pc-kv b { color: #fff; font-weight: 600; word-break: break-word; }
.pc-kv.small li { grid-template-columns: 100px 1fr; }
.pc-notes-h { margin: 10px 0 4px; font-size: 12px; font-weight: 800; color: #fff; } .pc-notes { margin: 0; padding-left: 16px; font-size: 12px; color: #dbe5f5; }
.pc-map { width: 100%; height: 170px; border: 0; border-radius: 8px; background: #0d2342; } .pc-map.big { height: 360px; }
.pc-rec-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; } .pc-rec-head h3 { margin: 0; } .pc-rec-head small { font-size: 11px; color: #9fb2cf; }
.pc-rec-tabs button { font-size: 11.5px; padding: 6px 9px; }
.pc-doc-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; font-size: 13px; color: #fff; } .pc-doc-head label { cursor: pointer; }
.pc-docs { max-height: 200px; } .pc-ellip { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-intel li, .pc-small li { font-size: 12px; } .pc-chip { margin: 2px; }
.pc-maptabs { display: flex; } .pc-maptabs button { padding: 4px 10px; border: 1px solid #c9d5e8; background: #fff; color: #13213a; font-size: 12px; cursor: pointer; } .pc-maptabs button.on { background: #13213a; color: #fff; }
.pc-two { display: grid; grid-template-columns: 1.3fr 1fr; gap: 10px; }
.pc-calc { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 5px; }
.pc-calc li { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #dbe5f5; }
.pc-calc input { width: 96px; padding: 3px 6px; border-radius: 5px; border: 1px solid #5a7fb5; background: #c9d8ef; color: #0c1a33; font-size: 12px; text-align: right; }
.pc-contact { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; } .pc-contact .cx-btn { min-width: 0; padding-left: 6px; padding-right: 6px; justify-content: center; font-size: 12.5px; } .pc-contact .dis { opacity: .5; pointer-events: none; }
.pc-skip { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; font-size: 12px; } .pc-skip li { display: flex; flex-direction: column; gap: 2px; color: #dbe5f5; } .pc-skip b { color: #fff; }
.pc-drawer { display: flex; justify-content: space-between; cursor: pointer; font-weight: 800; }
.pc-none { grid-column: span 3; }
.pc-bottom { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; }
.pc-right { margin-left: auto; font-size: 11px; }
.pc-timeline { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: #dbe5f5; }
.pc-timeline li { display: grid; grid-template-columns: 8px 84px 1fr; gap: 6px; align-items: center; } .pc-timeline i { width: 8px; height: 8px; border-radius: 50%; background: #4fa3e0; }
.pc-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: #dbe5f5; }
.pc-qa { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; } .pc-qa .cx-btn { font-size: 12px; padding: 7px 6px; } .pc-wide { grid-column: span 2; }
.pc-classic { display: block; margin-top: 8px; font-size: 11px; color: #9fb2cf; }
.pc-compavg td { font-weight: 800; background: #fff4cf !important; }
@media (max-width: 1800px) { .pc-grid { grid-template-columns: 230px minmax(0, 1.2fr) minmax(0, 1fr); } .pc-owner { grid-column: 2 / span 2; display: grid; grid-template-columns: repeat(3, 1fr); } .pc-owner .pc-drawer { grid-column: span 3; } .pc-bottom { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 1700px) { .pc-two { grid-template-columns: 1fr; } } @media (max-width: 1500px) { .pc-tabbody { grid-template-columns: 1fr; } }
@media (max-width: 1500px) { .pc-grid { grid-template-columns: 220px minmax(0, 1fr); } .pc-dir { grid-row: span 3; } .pc-records, .pc-owner { grid-column: 2; } .pc-two { grid-template-columns: 1.3fr 1fr; } .pc-records { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-items: start; } .pc-records > .pc-two { grid-column: 1 / -1; } .pc-bottom { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 1180px) { .pc-owner, .pc-media, .pc-tabbody, .pc-two, .pc-records { grid-template-columns: minmax(0, 1fr); } .pc-owner .pc-drawer { grid-column: auto; } .pc-bottom { grid-template-columns: repeat(2, minmax(0, 1fr)); } .pc-tabs { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 900px) { .pc-grid, .pc-bottom { grid-template-columns: minmax(0, 1fr); } .pc-grid > * { grid-column: auto; grid-row: auto; } .pc-dir { position: static; } }
.pc-textnote { margin: 6px 0 0; font-size: 12px; }
</style>
