<template>
  <div ref="root" class="ci" :class="{ still: !pulseOn, compact }" :style="fitH ? { height: fitH + 'px' } : null">
    <!-- Overview board -->
    <template v-if="tab === 'overview'">
      <section class="ci-panel ci-hero">
        <span class="ci-hero-ico"><HhIcon name="database" /></span>
        <div class="ci-hero-text"><h1>County Data Operations</h1><small>{{ scopeName }}&nbsp; / &nbsp;{{ todayLong }}&nbsp; / &nbsp;Live records</small></div>
        <nav class="ci-links">
          <button type="button" class="ci-near" @click="resetFocus('Due soon')">Due within 72h · {{ m.due72 }}</button>
          <button type="button" @click="openTab('auctions')">Live Auctions</button>
          <button type="button" @click="openTab('signals')">Live Signals</button>
          <button type="button" @click="openTab('calendar')">Calendar</button>
          <button type="button" @click="openTab('map')">Florida Map</button>
        </nav>
        <button type="button" class="ci-radar-btn" :class="{ hot: unread }" title="Open Hawk Radar" @click="openRadar"><span class="ci-scope"><i></i></span><span>Hawk Radar</span><b>{{ unread }}</b></button>
      </section>

      <div class="ci-metrics">
        <button type="button" class="ci-panel ci-stat" :class="{ on: mode === 'All signals' && focusCat < 0 }" title="Show every property with a signal" @click="resetFocus('All signals')"><HhIcon name="database" /><span><b>{{ num(m.signals) }}</b>County signals</span></button>
        <button type="button" class="ci-panel ci-stat" :class="{ on: mode === 'Watching' }" title="Show the properties you watch" @click="resetFocus('Watching')"><HhIcon name="star" /><span><b>{{ num(m.tracked) }}</b>Tracked properties</span></button>
        <button type="button" class="ci-panel ci-stat" title="Open Live Auctions: foreclosure" @click="openTab('auctions', 'Foreclosure')"><HhIcon name="landmark" /><span><b>{{ m.saleFeeds && !m.saleFeeds.foreclosure && !m.foreclosures ? '—' : num(m.foreclosures) }}</b>Foreclosures</span></button>
        <button type="button" class="ci-panel ci-stat" title="Open Live Auctions: tax deed" @click="openTab('auctions', 'Tax deed')"><HhIcon name="receipt" /><span><b>{{ m.saleFeeds && !m.saleFeeds.taxDeed && !m.taxDeeds ? '—' : num(m.taxDeeds) }}</b>Tax deed sales</span></button>
        <button type="button" class="ci-panel ci-stat" title="Sales with a new date in the last 30 days" @click="openTab('auctions', 'Upcoming')"><HhIcon name="refresh" /><span><b>{{ num(m.dateChanges) }}</b>Date changes</span></button>
        <button type="button" class="ci-panel ci-stat" title="Sales canceled in the last 30 days" @click="openTab('auctions', 'Canceled')"><HhIcon name="calendar" /><span><b>{{ num(m.canceled) }}</b>Canceled</span></button>
      </div>

      <div class="ci-upper">
        <div class="ci-left">
          <section class="ci-panel ci-prio">
            <header class="ci-head"><h2><HhIcon name="star" />Priority counties</h2></header>
            <button v-for="c in priority" :key="c.code" type="button" class="ci-prio-row" :class="{ on: county === c.code }" :title="c.status + (c.parcels ? ' · ' + num(c.parcels) + ' parcels on the roll' : '') + ' · ' + num(c.records) + ' tracked'" @click="setCounty(county === c.code ? '' : c.code)">
              <b>{{ c.name.replace(' County', '') }}</b><small>{{ c.status }}</small>
            </button>
            <p v-if="!priority.length" class="ci-none">{{ loading ? 'Loading…' : 'No county set up yet.' }}</p>
          </section>
          <section class="ci-panel ci-cover">
            <header class="ci-head"><h2><HhIcon name="mapPin" />Florida coverage</h2></header>
            <svg :viewBox="flView" class="ci-fl ci-fl-mini" role="img" aria-label="Florida counties"><path v-for="f in flShapes" :key="f.fips" :d="f.d" :class="f.state" @click="mapPick(f)"><title>{{ f.name }} County{{ f.note }}</title></path></svg>
            <small>67 counties · {{ coveredCount }} with records</small>
          </section>
          <div class="ci-panel ci-tools">
            <select v-model="countyPick" aria-label="County">
              <option value="">All Florida</option>
              <option v-for="c in countyOptions" :key="c.code" :value="c.code">{{ c.name.replace(' County', '') }}{{ c.parcels ? ' · roll' : c.records ? ' · ' + c.records : '' }}</option>
            </select>
            <button type="button" class="ci-btn" @click="sourcesOpen = true">Sources</button>
            <button type="button" class="ci-btn gold" @click="openPull">Pull records</button>
          </div>
        </div>
        <section class="ci-panel ci-cats">
          <header class="ci-head"><h2><HhIcon name="grid" /> County signal categories</h2><button type="button" class="ci-link" @click="catalogOpen = true">64 types · Directory</button></header>
          <div class="ci-tiles">
            <button v-for="c in cats" :key="c.key" type="button" class="ci-tile" :class="{ sel: focusCat === c.i, hot: c.newCount, off: !c.connected }" :title="catTitle(c)" @click="focus(c.i)">
              <span><i class="ci-badge" v-html="badge(c.i)"></i>{{ c.label }}</span>
              <b>{{ c.connected ? num(c.properties) : '—' }}</b>
              <small v-if="c.newCount" class="red">{{ c.newCount }} new</small>
              <small v-else>{{ tileNote(c) }}</small>
            </button>
          </div>
        </section>
      </div>

      <div class="ci-lower">
        <section class="ci-panel ci-pipe">
          <header class="ci-head">
            <h2><HhIcon name="activity" /> {{ focusCat < 0 ? 'County signal pipeline' : cats[focusCat] && cats[focusCat].label }}</h2>
            <button v-if="unreadInScope" type="button" class="ci-unread" @click="resetFocus('Unread alerts')">{{ unreadInScope }} unread</button>
            <select v-model="mode" aria-label="Pipeline filter" @change="pg = 0"><option v-for="o in modes" :key="o">{{ o }}</option></select>
          </header>
          <div class="ci-list">
            <div class="ci-l6 hdr"><span>Property</span><span>Latest activity</span><span>Signals</span><span>Review</span></div>
            <button v-for="x in pageRows" :key="x.propertyId" type="button" class="ci-l6" :class="{ fresh: x.unread }" @click="inspect(x.propertyId)">
              <span><b>{{ x.address || 'Parcel record' }}</b><small>{{ x.county || 'County' }}</small></span>
              <span>{{ latestFor(x) }}</span>
              <b class="ci-count">{{ x.signals }}</b>
              <em class="ci-flag" :class="flagClass(x)">{{ reviewText(x) }}</em>
            </button>
            <div v-if="!entries.length" class="ci-none">{{ loading ? 'Loading…' : emptyPipe }}</div>
          </div>
          <footer class="ci-pager">
            <button type="button" class="ci-btn sm" @click="catalogOpen = true">Signal directory</button>
            <button v-if="focusCat >= 0" type="button" class="ci-link" @click="focus(focusCat)">Clear filter</button>
            <span>{{ entries.length ? pg * pageSize + 1 : 0 }}–{{ Math.min((pg + 1) * pageSize, entries.length) }} of {{ entries.length }} properties</span>
            <div class="ci-flex"><button v-if="pg" type="button" class="ci-btn sm" @click="pg--">Previous</button><button v-if="(pg + 1) * pageSize < entries.length" type="button" class="ci-btn sm" @click="pg++">Next</button></div>
          </footer>
        </section>
        <div class="ci-auctions">
          <section v-for="t in ['Foreclosure', 'Tax deed']" :key="t" class="ci-panel ci-auction">
            <header class="ci-head"><h2><HhIcon :name="t === 'Tax deed' ? 'receipt' : 'landmark'" /> {{ t }} auctions</h2><button type="button" class="ci-link" @click="openTab('auctions', t)">View all ({{ upcoming(t).length }})</button></header>
            <div class="ci-sales">
              <button v-for="s in upcoming(t).slice(0, 3)" :key="s.sale_id" type="button" class="ci-sale" :class="{ moved: s.status === 'RESCHEDULED', fresh: unreadFor(s.property_id) }" @click="s.property_id && inspect(s.property_id)">
                <span class="ci-date">{{ dayLabel(s.sale_date) }}</span><b>{{ s.address || s.parcel_id }}</b><span class="ci-market">{{ (s.county || '').replace(' County', '') }}</span>
                <em :class="{ moved: s.status === 'RESCHEDULED' }">{{ s.status === 'RESCHEDULED' ? 'Rescheduled' : dueText(s.sale_date) }}</em>
              </button>
              <p v-if="!upcoming(t).length" class="ci-none sm">{{ feedOn(t) ? 'No upcoming sales.' : 'Auction feed not connected yet. Record a sale from a property file after checking the official calendar.' }}</p>
            </div>
          </section>
        </div>
      </div>
    </template>

    <!-- Tab screens: Live Auctions, Live Signals, Calendar, Florida Map -->
    <template v-else>
      <section class="ci-tabhead">
        <div><h1>County Data Operations</h1><small>{{ scopeName }} · {{ liveNote }}</small></div>
        <div class="ci-flex">
          <button type="button" class="ci-radar-btn" :class="{ hot: unread }" @click="openRadar"><span class="ci-scope"><i></i></span><span>Hawk Radar</span><b>{{ unread }}</b></button>
          <button type="button" class="ci-btn" @click="sourcesOpen = true">Sources</button>
          <button type="button" class="ci-btn gold" @click="openTab('overview')">County dashboard</button>
        </div>
      </section>
      <nav class="ci-tabs">
        <button v-for="t in tabList" :key="t.key" type="button" :class="{ on: tab === t.key }" @click="openTab(t.key)">{{ t.label }}</button>
      </nav>
      <div class="ci-tabstats">
        <div class="ci-panel ci-tstat gold"><HhIcon name="calendar" /><div><small>Upcoming sales</small><b>{{ salesNext30.length }}</b><small>Next 30 days</small></div></div>
        <div class="ci-panel ci-tstat"><HhIcon name="star" /><div><small>My properties</small><b>{{ myWithSale.length }}</b><small>With a sale date</small></div></div>
        <div class="ci-panel ci-tstat green"><HhIcon name="refresh" /><div><small>Date changes</small><b>{{ m.dateChanges || 0 }}</b><small>Rescheduled</small></div></div>
        <div class="ci-panel ci-tstat"><HhIcon name="alert" /><div><small>Canceled sales</small><b>{{ m.canceled || 0 }}</b><small>Reminders stopped</small></div></div>
      </div>
      <div class="ci-filters">
        <select v-model="countyPick" aria-label="County"><option value="">All Florida</option><option v-for="c in countyOptions" :key="c.code" :value="c.code">{{ c.name.replace(' County', '') }}</option></select>
        <template v-if="tab === 'auctions'"><button v-for="f in saleFilters" :key="f" type="button" class="ci-chip" :class="{ on: saleFilter === f }" @click="saleFilter = f; tpg = 0">{{ f }}</button></template>
        <button type="button" class="ci-link right" @click="helpOpen = true">How to test</button>
      </div>

      <div v-if="tab === 'auctions' || tab === 'signals'" class="ci-split">
        <section class="ci-panel ci-table">
          <header class="ci-head"><h2><HhIcon :name="tab === 'auctions' ? 'calendar' : 'activity'" /> {{ tab === 'auctions' ? saleFilter : 'Latest property signals' }}</h2><small>{{ tableRows.length }} {{ tab === 'auctions' ? 'sales' : 'properties' }}</small></header>
          <div class="ci-r4 cols"><span>Property</span><span>{{ tab === 'auctions' ? 'Sale type' : 'Latest change' }}</span><span>{{ tab === 'auctions' ? 'Date' : 'Signals' }}</span><span>Status</span></div>
          <button v-for="r in tablePage" :key="r.key" type="button" class="ci-r4" :class="{ picked: pick === r.propertyId, moved: r.status === 'Rescheduled', fresh: unreadFor(r.propertyId) }" @click="pickRow(r)">
            <span><b><HhIcon v-if="r.watching" name="star" :size="13" /> {{ r.address }}</b><small>{{ r.county }}</small></span>
            <span>{{ r.second }}</span><span>{{ r.third }}</span>
            <span><em class="ci-pill" :class="r.statusClass">{{ r.status }}</em></span>
          </button>
          <div v-if="!tableRows.length" class="ci-none">{{ tableEmpty }}</div>
          <footer class="ci-pager"><span>{{ tableRows.length ? tpg * tSize + 1 : 0 }}–{{ Math.min((tpg + 1) * tSize, tableRows.length) }} of {{ tableRows.length }}</span><div class="ci-flex"><button v-if="tpg" type="button" class="ci-btn sm" @click="tpg--">Previous</button><button v-if="(tpg + 1) * tSize < tableRows.length" type="button" class="ci-btn sm" @click="tpg++">Next</button></div></footer>
        </section>
        <aside class="ci-panel ci-timeline">
          <template v-if="pickFile">
            <div class="ci-flex spread"><small class="ci-gold-t">PROPERTY TIMELINE</small><button type="button" class="ci-link" @click="toggleWatch(pickFile)">{{ pickFile.watching ? '★ Watching' : '☆ Watch' }}</button></div>
            <h2>{{ pickFile.property.address || pickFile.property.parcel }}</h2>
            <small>{{ pickFile.property.county_name }} · Parcel {{ pickFile.property.parcel }}</small>
            <div v-if="nextSale(pickFile)" class="ci-eventdate"><b>{{ nextSale(pickFile).type }} · {{ dayLabel(nextSale(pickFile).sale_date) }}</b><small>{{ nextSale(pickFile).status === 'RESCHEDULED' ? 'Date changed · confirm with clerk' : 'Verify with clerk' }}</small></div>
            <ul class="ci-trail"><li v-for="(t, i) in trail(pickFile).slice(0, 6)" :key="i">{{ t.text }}</li><li v-if="!trail(pickFile).length" class="ci-muted">No history yet.</li></ul>
            <div class="ci-tl-foot">
              <div class="ci-flex spread"><small>Assigned to</small><b>{{ pickFile.assignedTeam || 'Unassigned' }}</b></div>
              <div class="ci-flex spread"><b>{{ pickFile.reviewedAt ? 'Reviewed' : 'Review needed' }}</b><button type="button" class="ci-link" @click="inspect(pickFile.property.property_id)">Review</button></div>
              <a v-if="portalFor(pickFile)" :href="portalFor(pickFile)" target="_blank" rel="noopener">Open official portal ↗</a>
            </div>
          </template>
          <p v-else class="ci-none">{{ pickLoading ? 'Loading…' : 'Pick a property to see its timeline.' }}</p>
        </aside>
      </div>

      <section v-else-if="tab === 'calendar'" class="ci-panel ci-cal">
        <header class="ci-head"><h2>Auction calendar · {{ dayLabel(today) }} – {{ dayLabel(plusDays(today, 30)) }}</h2></header>
        <button v-for="s in salesNext30" :key="s.sale_id" type="button" class="ci-cal-row" @click="s.property_id && inspect(s.property_id)"><span class="ci-date">{{ dayLabel(s.sale_date) }}</span><b>{{ s.address || s.parcel_id }} · {{ (s.county || '').replace(' County', '') }} · {{ s.type }}</b><em v-if="s.status === 'RESCHEDULED'" class="moved">Rescheduled</em></button>
        <p v-if="!salesNext30.length" class="ci-none">No sales in the next 30 days. {{ feedOn('Foreclosure') || feedOn('Tax deed') ? '' : 'The auction feeds are not connected yet; sales recorded from a property file show here.' }}</p>
      </section>

      <div v-else-if="tab === 'map'" class="ci-split">
        <section class="ci-panel ci-bigmap">
          <header class="ci-head"><h2>Florida · 67 counties</h2><small>Gold — signals · Blue — roll loaded · Slate — no records</small></header>
          <svg :viewBox="flView" class="ci-fl" role="img" aria-label="Florida counties"><path v-for="f in flShapes" :key="f.fips" :d="f.d" :class="[f.state, { sel: f.code && f.code === county }]" @click="mapPick(f)"><title>{{ f.name }} County{{ f.note }}</title></path></svg>
          <small class="ci-muted">County outlines · U.S. Census · Click a county</small>
        </section>
        <aside class="ci-panel ci-maplist">
          <h2>{{ county ? scopeName : 'Florida' }}</h2><small>{{ coveredCount }} counties with records</small>
          <button v-for="c in countyOptions" :key="c.code" type="button" class="ci-maprow" :class="{ on: county === c.code }" @click="setCounty(c.code)"><span>{{ c.name.replace(' County', '') }}</span><b>{{ c.signals ? num(c.signals) + ' signals' : c.parcels ? num(c.parcels) + ' parcels' : num(c.records) + ' tracked' }}</b></button>
          <button type="button" class="ci-btn wide" @click="setCounty('')">All Florida</button>
        </aside>
      </div>
    </template>

    <p v-if="err" class="ci-err" role="alert">{{ err }} <button type="button" class="ci-link" @click="load">Try again</button></p>

    <!-- Hawk Radar toast -->
    <section v-if="toast" class="ci-popup" role="status">
      <div class="ci-flex spread"><b class="ci-alarm"><span class="ci-scope"><i></i></span> HAWK RADAR</b><small>{{ ago(toast.at) }}</small><button type="button" class="ci-x" aria-label="Dismiss notification" @click="hideToast"><HhIcon name="x" /></button></div>
      <h3>{{ toast.kind }} · {{ toast.address || 'Property' }}</h3><p>{{ toast.county }} · {{ toast.title }}</p>
      <div class="ci-flex spread"><button type="button" class="ci-btn gold" @click="hideToast(); inspect(toast.propertyId)">Review property</button><button type="button" class="ci-link" @click="openRadar">All alerts ({{ unread }})</button></div>
    </section>

    <!-- Property drawer: watch, review, follow-up, sale dates -->
    <div v-if="drawer" class="ci-shade" @click.self="closeDrawer">
      <aside class="ci-drawer" role="dialog" aria-label="Property">
        <button type="button" class="ci-x" aria-label="Close" @click="closeDrawer"><HhIcon name="x" /></button>
        <template v-if="file">
          <h2>{{ file.property.address || file.property.parcel }}</h2>
          <div class="ci-flex spread"><small>{{ file.property.county_name }} · Parcel {{ file.property.parcel }}</small><button type="button" class="ci-link" @click="toggleWatch(file)">{{ file.watching ? '★ Watching' : '☆ Watch' }}</button></div>
          <div class="ci-eventdate"><b>{{ eventLine(file) }}</b><small>{{ actionFor(file) }}</small></div>
          <button type="button" class="ci-btn gold wide" @click="openDesk(0)">HawkAI · Property intelligence →</button>
          <h3>Property history</h3>
          <ul class="ci-trail"><li v-for="(t, i) in trail(file)" :key="i"><b>{{ dayLabel(t.day) }}</b> {{ t.text }}</li><li v-if="!trail(file).length" class="ci-muted">No signals or sales recorded yet.</li></ul>
          <a v-if="portalFor(file)" :href="portalFor(file)" target="_blank" rel="noopener">Check official source ↗</a>
          <small v-else class="ci-muted">Specific source pending verification</small>

          <h3>Sale dates</h3>
          <div v-for="s in file.sales" :key="s.sale_id" class="ci-salebox">
            <div class="ci-flex spread"><b>{{ s.type }} · {{ dayLabel(s.sale_date) }}</b><em class="ci-pill" :class="saleClass(s.status)">{{ saleStatus(s.status) }}</em></div>
            <small v-if="s.previous_sale_date">Was {{ dayLabel(s.previous_sale_date) }} → now {{ dayLabel(s.sale_date) }}</small>
            <div v-if="['SCHEDULED', 'RESCHEDULED'].includes(s.status)" class="ci-flex">
              <input v-model="saleEdit[s.sale_id]" type="date" aria-label="New sale date" />
              <button type="button" class="ci-btn sm" :disabled="busy" @click="changeSale(s, 'reschedule')">New date</button>
              <button type="button" class="ci-btn sm" :disabled="busy" @click="changeSale(s, 'cancel')">Cancel sale</button>
            </div>
          </div>
          <details class="ci-addsale"><summary>Record a sale date</summary>
            <div class="ci-form2"><label>Sale type<select v-model="newSale.type"><option>Foreclosure</option><option>Tax deed</option></select></label><label>Sale date<input v-model="newSale.date" type="date" /></label></div>
            <label>Case number (optional)<input v-model="newSale.caseNumber" maxlength="60" /></label>
            <button type="button" class="ci-btn sm" :disabled="busy" @click="addSale">Save sale date</button>
            <small class="ci-muted">Check the date on the official auction calendar first. One reminder task is made for the sale.</small>
          </details>

          <div class="ci-form2"><label>Assigned to<select v-model="follow.team"><option v-for="o in teams" :key="o">{{ o }}</option></select></label><label>Due date<input v-model="follow.due" type="date" /></label></div>
          <label>Follow-up<input v-model="follow.task" maxlength="125" /></label>
          <label>Notes<textarea v-model="follow.notes" rows="2" placeholder="What changed?"></textarea></label>
          <div class="ci-flex spread"><button type="button" class="ci-btn gold" :disabled="busy" @click="saveFollow">Save follow-up</button><button type="button" class="ci-btn" :disabled="busy" @click="toggleReview">{{ file.reviewedAt ? 'Reopen' : 'Mark reviewed' }}</button></div>
          <small class="ci-note" :class="{ bad: noteBad }">{{ note || 'Follow-ups go to Tasks and to this property.' }}</small>
          <div v-if="file.tasks.length" class="ci-tasks"><h3>Follow-ups</h3><div v-for="t in file.tasks.slice(0, 5)" :key="t.task_id" class="ci-flex spread"><span>{{ t.title }}</span><small>{{ t.owner_id }} · {{ t.due ? dayLabel(t.due) : 'No date' }} · {{ t.status.toLowerCase() }}</small></div></div>
        </template>
        <p v-else class="ci-none">{{ fileErr || 'Loading…' }}</p>
      </aside>
    </div>

    <!-- HawkAI property intelligence -->
    <div v-if="desk != null && file" class="ci-shade center" @click.self="desk = null">
      <section class="ci-modal ci-desk" role="dialog" aria-label="Property intelligence">
        <header class="ci-desktitle"><h2>{{ file.property.address || file.property.parcel }} · Intelligence</h2><button type="button" class="ci-x" aria-label="Close" @click="desk = null"><HhIcon name="x" /></button></header>
        <div class="ci-deskmeta"><small>{{ file.property.county_name.replace(' County', '') }}&nbsp; / &nbsp;{{ file.property.parcel }}&nbsp; / &nbsp;LIVE RECORDS</small><button type="button" class="ci-btn sm" @click="desk = null">Property &amp; tasks</button></div>
        <nav class="ci-desknav"><button v-for="(l, k) in deskTabs" :key="l" type="button" :class="{ on: desk === k }" @click="desk = k">{{ l }}</button></nav>
        <article class="ci-deskbody">
          <template v-if="desk === 0">
            <div class="ci-headline"><small>{{ nextSale(file) ? 'PRIORITY REVIEW / ' + dueText(nextSale(file).sale_date).toUpperCase() + ' TO SALE' : 'PROPERTY UPDATE' }}</small><h2>{{ briefHeadline }}</h2><p>{{ actionFor(file) }}</p></div>
            <div class="ci-pair"><section><h3>What changed</h3><p v-for="(t, i) in trail(file).slice(0, 3)" :key="i">{{ t.text }}</p><p v-if="!trail(file).length" class="ci-muted">Nothing recorded yet.</p><button type="button" class="ci-btn sm" @click="desk = 5">Compare records →</button></section>
              <section><h3>What to verify</h3><p>{{ verifyText }}</p><button type="button" class="ci-btn sm" @click="desk = 2">Trace ownership →</button></section></div>
            <div class="ci-line"><small>Pricing</small><b>{{ proceedsText }}</b><span>Scenario only · Verify payoff and other claims</span></div>
            <p class="ci-muted">HawkAI brief is built from the county roll, recorded signals and sales on file. Pick a tab to review its evidence or draft the next task.</p>
          </template>
          <template v-else-if="desk === 1">
            <h3>Attorney &amp; firm directory</h3>
            <input v-model="attQ" class="ci-search" type="search" placeholder="Search firm, attorney, client or case number" aria-label="Search attorneys and cases" />
            <div v-for="c in caseRefs" :key="c.key" class="ci-line"><small>{{ c.kind }}</small><b>{{ c.ref }}</b><span>{{ c.date ? dayLabel(c.date) : '' }}</span></div>
            <p class="ci-muted">{{ caseRefs.length ? caseRefs.length + ' case number' + (caseRefs.length === 1 ? '' : 's') + ' on file. ' : (attQ ? 'No case on file matches “' + attQ + '”. ' : 'No case numbers on file yet. ') }}Court records are not connected yet, so attorneys and firms are not listed; check counsel on the Clerk's site.</p>
            <a v-if="file.property.county_code === 'DUV'" href="https://core.duvalclerk.com/" target="_blank" rel="noopener">Court records ↗</a>
          </template>
          <template v-else-if="desk === 2">
            <h3>Recorded relationships</h3>
            <template v-if="file.parcel && file.parcel.owner_name">
              <div class="ci-tree"><b>{{ file.parcel.owner_name }}</b><small>↓ Tax bill goes to</small><b>{{ file.parcel.owner_mailing || 'Mailing address not on the roll' }}</b><small>↓ Owns</small>
                <div class="ci-pair"><section><b>{{ file.property.address }}</b><small>Parcel {{ file.parcel.parcel_id }}</small></section><section><b>{{ file.portfolio.length }} other parcel{{ file.portfolio.length === 1 ? '' : 's' }}</b><small>Same owner name on the {{ file.parcel.roll_year }} roll</small></section></div></div>
              <div class="ci-line"><small>Evidence</small><b>Owner name and mailing address on the county roll</b><span>Homestead: {{ file.parcel.homestead ? 'Yes' : 'No' }}</span></div>
              <div class="ci-line"><small>Excluded</small><b>Similar names</b><span>Only an exact owner-name match is grouped.</span></div>
              <button type="button" class="ci-link" @click="desk = 3">Review the owner's parcels →</button>
            </template>
            <p v-else class="ci-muted">Ownership evidence pending. This parcel is not matched on the county roll yet.</p>
          </template>
          <template v-else-if="desk === 3">
            <h3>{{ file.parcel && file.parcel.owner_name ? file.parcel.owner_name : 'Selected property' }} · {{ file.portfolio.length + 1 }} parcel{{ file.portfolio.length ? 's' : '' }}</h3>
            <section class="ci-port"><div class="ci-flex spread"><b>{{ file.property.address }}</b><button type="button" class="ci-link" @click="toggleWatch(file)">{{ file.watching ? '★ Watching' : '☆ Watch' }}</button></div><small>{{ money(file.parcel && file.parcel.just_value) }} county value · this property</small></section>
            <section v-for="x in file.portfolio" :key="x.parcel_id" class="ci-port"><div class="ci-flex spread"><b>{{ x.address_line1 || x.parcel_id }}</b><button v-if="x.property_id" type="button" class="ci-link" @click="inspect(x.property_id)">Open ↗</button><small v-else>Not tracked</small></div><small>{{ x.city }} · {{ money(x.just_value) }} county value{{ (x.signals || []).length ? ' · ' + x.signals.join(', ') : '' }}</small></section>
            <div class="ci-flex"><button type="button" class="ci-btn sm" :disabled="busy" @click="watchAll">Watch all parcels</button><button type="button" class="ci-btn sm" @click="desk = null; closeDrawer(); openRadar()">Open Hawk Radar</button></div>
            <p class="ci-muted">Parcels come from the county roll by exact owner name. Only parcels HushHawk tracks can be watched. Hawk Radar's Watched filter follows the properties you watch.</p>
          </template>
          <template v-else-if="desk === 4">
            <h3>Seller proceeds calculator</h3>
            <div class="ci-headline" aria-live="polite"><h2>{{ proceedsText }}</h2><small>{{ proceeds == null ? 'Enter every amount. Use 0 for a confirmed zero.' : 'If value drops 10% · ' + money(proceedsLow, 2) }}</small></div>
            <div class="ci-pair grid"><label v-for="(l, j) in costLabels" :key="l">{{ l }} ($)<input v-model="eq[j]" type="number" step=".01" min="0" placeholder="Unknown" /></label></div>
            <div class="ci-flex spread"><button v-if="file.parcel && file.parcel.just_value" type="button" class="ci-link" @click="eq[0] = String(file.parcel.just_value)">Use county value ({{ money(file.parcel.just_value) }})</button><button type="button" class="ci-link" @click="eq = ['', '', '', '', '', '']">Reset</button></div>
            <p class="ci-muted">Exclude charges already in the payoff. County value is the appraiser's just value, not a market price. Estimates are not saved.</p>
          </template>
          <template v-else-if="desk === 5">
            <div class="ci-bar"><button v-for="v in ['Deeds', 'Sale notices']" :key="v" type="button" :class="{ on: cmpView === v }" @click="cmpView = v">{{ v }}</button></div>
            <template v-if="cmpView === 'Deeds'">
              <template v-if="file.sales_history.length >= 2">
                <h3>Same parcel, {{ file.sales_history[0].price === file.sales_history[1].price ? 'same price' : 'new sale' }}</h3>
                <table class="ci-cmp"><tbody><tr><th>Field</th><th>Earlier</th><th>Later</th></tr>
                  <tr><td>Recorded</td><td>{{ fullDay(file.sales_history[1].sale_date) }}</td><td class="diff">{{ fullDay(file.sales_history[0].sale_date) }}</td></tr>
                  <tr><td>Price</td><td>{{ money(file.sales_history[1].price) }}</td><td :class="file.sales_history[0].price === file.sales_history[1].price ? 'same' : 'diff'">{{ money(file.sales_history[0].price) }}</td></tr>
                  <tr><td>Book / page</td><td>{{ file.sales_history[1].book }}/{{ file.sales_history[1].page }}</td><td class="diff">{{ file.sales_history[0].book }}/{{ file.sales_history[0].page }}</td></tr>
                  <tr><td>Parcel</td><td>{{ file.parcel.parcel_id }}</td><td class="same">{{ file.parcel.parcel_id }}</td></tr>
                </tbody></table>
                <p class="ci-muted">Gold highlights changes. Green shows matching fields. From the county roll's recorded sales; verify the originals before acting.</p>
              </template>
              <p v-else class="ci-muted">Two recorded deeds are needed to compare. This parcel has {{ file.sales_history.length }} recorded sale{{ file.sales_history.length === 1 ? '' : 's' }} on the county roll.</p>
            </template>
            <template v-else>
              <template v-if="saleChanges.length">
                <h3>Same sale, {{ saleChanges[saleChanges.length - 1].new_date ? 'new date' : 'canceled' }}</h3>
                <table class="ci-cmp"><tbody><tr><th>Field</th><th>Earlier</th><th>Later</th></tr>
                  <tr v-for="c in saleChanges" :key="c.change_id"><td>Sale date</td><td>{{ fullDay(c.previous_date) }}</td><td class="diff">{{ c.new_date ? fullDay(c.new_date) : 'Canceled' }}</td></tr>
                </tbody></table>
                <p class="ci-muted">Gold highlights changes. Verify the notice on the official auction calendar before acting.</p>
              </template>
              <p v-else class="ci-muted">No sale date changes on file for this property.</p>
            </template>
            <a v-if="file.property.county_code === 'DUV'" href="https://www.duvalclerk.gov/how-do-i/search-for/official-records" target="_blank" rel="noopener">Recorded instruments ↗</a>
          </template>
          <template v-else>
            <h3>{{ file.property.county_name.replace(' County', '') }} · {{ caseRefs[0] ? caseRefs[0].ref : 'Parcel ' + file.property.parcel }}</h3>
            <div class="ci-bar"><button v-for="v in caseViews" :key="v" type="button" :class="{ on: caseView === v }" @click="caseView = v">{{ v }}</button></div>
            <div v-for="r in caseRows" :key="r.key" class="ci-line"><small>{{ dayLabel(r.date) }}</small><b>{{ r.title }}</b><span>{{ r.note }}</span></div>
            <p v-if="!caseRows.length" class="ci-muted">{{ caseView === 'Case & counsel' ? 'No court case on file. Court records are not connected yet.' : caseView === 'Deed & trust' ? 'No recorded deed on the county roll for this parcel.' : caseView === 'Money' ? 'No amounts on file yet.' : 'No case events on file.' }}</p>
            <p v-if="file.property.county_code === 'DUV'"><a href="https://core.duvalclerk.com/" target="_blank" rel="noopener">Court records ↗</a>&nbsp; <a href="https://www.duvalclerk.gov/how-do-i/search-for/official-records" target="_blank" rel="noopener">Recorded instruments ↗</a></p>
          </template>
        </article>
        <footer class="ci-flex spread"><small>{{ file.watching ? '★ Watching' : 'Not watching' }} · {{ file.assignedTeam || 'Unassigned' }}</small><button type="button" class="ci-btn gold" @click="draftFollow">Draft follow-up</button></footer>
      </section>
    </div>

    <!-- Hawk Radar inbox -->
    <div v-if="radarOpen" class="ci-shade center" @click.self="radarOpen = false">
      <section class="ci-modal ci-radar" role="dialog" aria-label="Hawk Radar">
        <header class="ci-flex spread"><b class="ci-alarm"><span class="ci-scope"><i></i></span> HAWK RADAR</b><small>{{ scopeName }}</small><button type="button" class="ci-x" aria-label="Close Hawk Radar" @click="radarOpen = false"><HhIcon name="x" /></button></header>
        <div class="ci-summary"><span class="ci-scope big"><i></i></span><div><h2>{{ unread }} unread {{ unread === 1 ? 'alert' : 'alerts' }}</h2><small>{{ unreadProps }} properties · {{ unreadWatched }} watched alerts</small></div></div>
        <div class="ci-bar"><button v-for="v in radarTabs" :key="v" type="button" :class="{ on: radarView === v }" @click="radarView = v">{{ v }}</button></div>
        <div class="ci-inbox">
          <div v-for="a in radarList" :key="a.key" class="ci-item" :class="{ seen: a.read }">
            <button type="button" class="ci-msg" @click="radarOpen = false; inspect(a.propertyId)"><span class="ci-flex spread"><b>{{ a.kind }}</b><small>{{ ago(a.at) }}</small></span><strong>{{ a.address || 'Property' }} · {{ a.county }}</strong><small>{{ a.title }}</small></button>
            <small v-if="a.read">Read</small><button v-else type="button" class="ci-link" @click="markRead([a.key])">Mark read</button>
          </div>
          <p v-if="!radarList.length" class="ci-none">No matching alerts.</p>
        </div>
        <div class="ci-flex spread"><button type="button" class="ci-btn" :disabled="!unread" @click="markRead(null, true)">Mark all read</button><span class="ci-prefs"><label><input v-model="popOn" type="checkbox" /> Pop-ups</label><label><input v-model="pulseOn" type="checkbox" /> Red pulse</label></span></div>
        <small class="ci-muted">Alerts are new signals and sale changes from the last 30 days. Reading an alert leaves the review task open.</small>
      </section>
    </div>

    <!-- Sources -->
    <div v-if="sourcesOpen" class="ci-shade center" @click.self="sourcesOpen = false">
      <section class="ci-modal" role="dialog" aria-label="Sources">
        <button type="button" class="ci-x" aria-label="Close" @click="sourcesOpen = false"><HhIcon name="x" /></button>
        <h2>Sources · {{ county ? scopeName : 'Duval County' }}</h2>
        <p class="ci-muted">Connected sources are read by HushHawk. The others are linked for manual checks until their feed is approved.</p>
        <div v-for="s in sources" :key="s.key" class="ci-src"><div><b>{{ s.office }}</b><small>{{ s.covers }}</small></div><em class="ci-pill" :class="s.connected ? 'ok' : 'off'">{{ s.connected ? 'Connected' + (s.lastRead ? ' · ' + dayLabel(s.lastRead) : '') : 'Not connected' }}</em><a v-if="s.url" :href="s.url" target="_blank" rel="noopener">Open ↗</a></div>
      </section>
    </div>

    <!-- Pull records -->
    <div v-if="pullOpen" class="ci-shade center" @click.self="pullOpen = false">
      <section class="ci-modal" role="dialog" aria-label="Pull records">
        <button type="button" class="ci-x" aria-label="Close" @click="pullOpen = false"><HhIcon name="x" /></button>
        <h2>Pull records · {{ pullCounty.name }}</h2>
        <div class="ci-src"><div><b>Re-check tracked properties</b><small>Reads the county roll again for the {{ pullCounty.records }} tracked properties and updates their signals.</small></div><button type="button" class="ci-btn gold sm" :disabled="busy" @click="runScan">{{ busy ? 'Checking…' : 'Run now' }}</button></div>
        <div class="ci-src"><div><b>Find new leads on the roll</b><small>Opens the County Lead Finder: every parcel in the county, scored, ready to add.</small></div><button type="button" class="ci-btn sm" @click="pullOpen = false; finderOpen = true">Open</button></div>
        <div class="ci-src"><div><b>Court, auction and code feeds</b><small>Not connected yet. They start once the source agreements are approved.</small></div><button type="button" class="ci-btn sm" @click="pullOpen = false; sourcesOpen = true">Sources</button></div>
        <small class="ci-note">{{ pullNote }}</small>
      </section>
    </div>
    <div v-if="finderOpen" class="ci-shade center" @click.self="finderOpen = false">
      <section class="ci-modal ci-finder"><button type="button" class="ci-x" aria-label="Close" @click="finderOpen = false"><HhIcon name="x" /></button><CountyLeadFinder /></section>
    </div>

    <!-- 64-type directory -->
    <div v-if="catalogOpen" class="ci-shade center" @click.self="catalogOpen = false">
      <section class="ci-modal ci-catalog" role="dialog" aria-label="Signal directory">
        <button type="button" class="ci-x" aria-label="Close" @click="catalogOpen = false"><HhIcon name="x" /></button>
        <h2>Signal directory · 12 categories · 64 types</h2>
        <div class="ci-catgrid"><section v-for="(g, i) in directory" :key="g[0]"><h3><i class="ci-badge" v-html="badge(i)"></i>{{ g[0] }} <em class="ci-pill" :class="cats[i] && cats[i].sourceConnected ? 'ok' : 'off'">{{ cats[i] && cats[i].sourceConnected ? 'Connected' : 'No feed yet' }}</em></h3><p>{{ g[1].join(' · ') }}</p><button type="button" class="ci-link" @click="catalogOpen = false; focus(i, true)">Show properties →</button></section></div>
      </section>
    </div>

    <!-- How to test -->
    <div v-if="helpOpen" class="ci-shade center" @click.self="helpOpen = false">
      <section class="ci-modal" role="dialog" aria-label="How to test">
        <button type="button" class="ci-x" aria-label="Close" @click="helpOpen = false"><HhIcon name="x" /></button>
        <h2>How to test</h2>
        <ol class="ci-steps"><li>Open a property from the pipeline. Its unread alerts are marked read; the review stays open.</li><li>Record a sale date, then give it a new date. Both dates show and the one reminder moves.</li><li>Cancel the sale. It leaves the upcoming lists and its reminder closes.</li><li>Save a follow-up. It appears in Tasks and on the property.</li><li>Mark reviewed. The pipeline badge changes to Reviewed.</li></ol>
      </section>
    </div>
  </div>
</template>

<script>
import CountyLeadFinder from './CountyLeadFinder.vue';
import { countyKey } from './floridaMap.js';
import { FL_COUNTIES, FL_VIEWBOX } from './flCounties.js';
import { categoryBadge } from './catBadges.js';

// The kit's directory: 12 categories, 64 signal types (signals.json).
const DIRECTORY = [
  ['Foreclosure', ['Foreclosure filings', 'Foreclosure auctions', 'Lis pendens', 'Final judgments', 'Notices of sale', 'Certificates of sale', 'Certificates of title', 'Canceled and postponed auctions']],
  ['Probate & estate', ['Probate filings', 'Inherited property transfers', 'Personal representative appointed', 'Letters revoked or amended']],
  ['Property taxes', ['Delinquent property taxes', 'Tax certificate auctions', 'County-held tax certificates', 'Multiple years of unpaid taxes']],
  ['Tax deeds', ['Tax deed applications', 'Tax deed auctions', 'Redeemed tax deeds']],
  ['Code violations', ['Code enforcement violations', 'Overgrown properties', 'Abandoned property cases', 'Code enforcement hearings']],
  ['Liens', ['HOA liens', 'Condominium liens', 'Construction liens', 'Judgment liens', 'Lien releases', 'Demolition liens', 'Nuisance abatement liens', 'Mortgage assignments', 'Partial lien releases']],
  ['Permits', ['Expired permits', 'Failed inspections', 'Stop-work orders']],
  ['Ownership', ['Quitclaim deeds', 'Ownership transfers', 'Mortgage satisfactions', 'Recent ownership changes', 'Deeds into trust', 'Trustee changes', 'Corrective deeds', 'Certificates of trust', 'Life estate deeds', 'Deeds out of trust']],
  ['Civil cases', ['Eviction filings', 'Quiet title actions', 'Partition lawsuits', 'Civil complaints', 'Attorney appearances', 'Counsel substitutions', 'Case dismissals', 'Orders vacating judgments']],
  ['Unsafe structures', ['Unsafe structures', 'Condemned properties', 'Demolition orders']],
  ['Owner profile', ['Absentee owners', 'Out-of-state owners', 'Corporate ownership', 'Long-term ownership', 'Entity status changes']],
  ['Land & equity', ['Vacant land', 'Non-homestead properties', 'Potential high equity']]
];
const TABS = [{ key: 'auctions', label: 'Live Auctions' }, { key: 'signals', label: 'Live Signals' }, { key: 'calendar', label: 'Calendar' }, { key: 'map', label: 'Florida Map' }, { key: 'overview', label: 'Record Categories' }];
const localDay = (d = new Date()) => d.toLocaleDateString('en-CA');
const SHOWN = 'ci-radar-shown';

export default {
  name: 'CountyIntelView',
  components: { CountyLeadFinder },
  data() {
    const qs = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
    const store = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    return {
      d: {}, loading: true, err: '', tab: TABS.some(t => t.key === qs.get('view')) ? qs.get('view') : 'overview',
      county: (qs.get('county') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6), countyPick: (qs.get('county') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6),
      focusCat: -1, mode: 'All signals', pg: 0, tpg: 0, saleFilter: 'Upcoming', vh: typeof window !== 'undefined' ? window.innerHeight : 900, fitH: 0, listH: 0,
      drawer: false, file: null, fileErr: '', desk: null, pick: null, pickFile: null, pickLoading: false,
      follow: { team: 'Acquisitions', due: '', task: '', notes: '' }, note: '', noteBad: false, busy: false,
      saleEdit: {}, newSale: { type: 'Foreclosure', date: '', caseNumber: '' }, eq: ['', '', '', '', '', ''],
      radarOpen: false, radarView: 'Unread', toast: null, toastTimer: null,
      popOn: store('ci-popups') !== 'off', pulseOn: store('ci-pulse') !== 'off',
      sourcesOpen: false, pullOpen: false, pullNote: '', finderOpen: false, catalogOpen: false, helpOpen: false,
      initialProperty: qs.get('property'), initialDesk: qs.get('desk'), initialRadar: qs.get('radar') === '1',
      today: localDay(), teams: ['Acquisitions', 'Research', 'Portfolio team'],
      modes: ['All signals', 'Unread alerts', 'Watching', 'Unreviewed', 'Due soon'], saleFilters: ['Upcoming', 'Foreclosure', 'Tax deed', 'My properties', 'Canceled'],
      radarTabs: ['Unread', 'New signals', 'Watched', 'All'], attQ: '', cmpView: 'Sale notices', caseView: 'Timeline', caseViews: ['Case & counsel', 'Deed & trust', 'Money', 'Timeline'], deskTabs: ['HawkAI brief', 'Attorneys', 'Ownership map', 'Portfolio', 'Equity', 'Compare', 'Case file'],
      costLabels: ['As-is value', 'Dated payoff', 'Unpaid property taxes', 'Other liens & HOA', 'Seller closing costs', 'Seller concessions'],
      tabList: TABS, directory: DIRECTORY, flView: FL_VIEWBOX
    };
  },
  computed: {
    m() { return this.d.metrics || {}; },
    unread() { return this.d.alerts ? this.d.alerts.unread : 0; },
    alertList() { return (this.d.alerts && this.d.alerts.recent) || []; },
    pipeline() { return this.d.pipeline || []; },
    priority() { return this.d.priority || []; },
    sources() { return this.d.sources || []; },
    scopeName() { return this.county ? (this.d.countyName || this.county) : 'Florida'; },
    todayLong() { return new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }); },
    liveNote() { const on = this.sources.filter(s => s.connected).length; return on ? `${on} of ${this.sources.length} sources connected` : 'Sources not connected yet'; },
    countyOptions() { return (this.d.counties || []).filter(c => c.records || c.parcels || c.signals); },
    coveredCount() { return this.countyOptions.length; },
    unreadByProp() { const m = new Map(); this.alertList.filter(a => !a.read).forEach(a => m.set(a.propertyId, (m.get(a.propertyId) || 0) + 1)); return m; },
    cats() {
      const unreadCats = {}; this.alertList.filter(a => !a.read).forEach(a => { if (a.category != null) unreadCats[a.category] = (unreadCats[a.category] || 0) + 1; });
      return (this.d.categories || DIRECTORY.map((g, i) => ({ i, key: g[0], label: g[0], properties: 0, roll: null, connected: false }))).map(c => ({ ...c, newCount: unreadCats[c.i] || 0 }));
    },
    unreadInScope() { return this.alertList.filter(a => !a.read).length; },
    entries() {
      const t = this.today;
      return this.pipeline
        .filter(x => this.focusCat < 0 || x.categories.includes(this.focusCat))
        .filter(x => this.mode === 'Watching' ? x.watching : this.mode === 'Unreviewed' ? !x.reviewed : this.mode === 'Due soon' ? (x.nextSale && this.daysTo(x.nextSale.date) <= 3) : this.mode === 'Unread alerts' ? x.unread > 0 : true)
        .slice().sort((a, b) => (b.unread > 0) - (a.unread > 0) || this.urg(a) - this.urg(b) || ((a.nextSale ? this.daysTo(a.nextSale.date) : 99) - (b.nextSale ? this.daysTo(b.nextSale.date) : 99)) || (t && 0));
    },
    compact() { return Boolean(this.fitH && this.fitH < 680); },
    pageSize() { const row = this.compact ? 40 : 46; return this.listH ? Math.max(2, Math.floor((this.listH - (this.compact ? 28 : 32)) / row)) : Math.max(3, Math.floor((this.vh * 0.4 - 92) / 46)); },
    pageRows() { return this.entries.slice(this.pg * this.pageSize, (this.pg + 1) * this.pageSize); },
    emptyPipe() { return this.mode === 'All signals' && this.focusCat < 0 ? 'No signals on tracked properties here yet. Add parcels from the Lead Finder (Pull records).' : 'No properties match this selection.'; },
    sales() { return this.d.sales || []; },
    salesNext30() { const end = this.plusDays(this.today, 30); return this.sales.filter(s => ['SCHEDULED', 'RESCHEDULED'].includes(s.status) && s.sale_date && s.sale_date >= this.today && s.sale_date <= end); },
    watchedIds() { return new Set(this.pipeline.filter(p => p.watching).map(p => p.propertyId)); },
    myWithSale() { return this.salesNext30.filter(s => this.watchedIds.has(s.property_id)); },
    tSize() { return this.listH && this.tab !== 'overview' ? Math.max(3, Math.floor((this.listH - 36 - 33 - 38) / (this.compact ? 48 : 56))) : Math.max(4, Math.floor((this.vh - 420) / 56)); },
    tableRows() {
      if (this.tab === 'auctions') {
        const f = this.saleFilter, open = s => ['SCHEDULED', 'RESCHEDULED'].includes(s.status) && s.sale_date >= this.today;
        const list = this.sales.filter(s => f === 'Canceled' ? s.status === 'CANCELED' : f === 'My properties' ? open(s) && this.watchedIds.has(s.property_id) : f === 'Foreclosure' ? open(s) && s.type === 'Foreclosure' : f === 'Tax deed' ? open(s) && s.type === 'Tax deed' : open(s));
        return list.map(s => ({ key: s.sale_id, propertyId: s.property_id, address: s.address || s.parcel_id, county: s.county, second: s.type, third: this.dayLabel(s.sale_date), watching: this.watchedIds.has(s.property_id),
          status: this.saleStatus(s.status), statusClass: this.saleClass(s.status) }));
      }
      return this.pipeline.map(x => ({ key: x.propertyId, propertyId: x.propertyId, address: x.address || 'Parcel record', county: x.county, second: this.latestFor(x), third: x.signals, watching: x.watching,
        status: x.unread ? 'New signal' : x.nextSale ? (x.nextSale.status === 'RESCHEDULED' ? 'Rescheduled' : 'Scheduled') : x.canceled ? 'Canceled' : x.reviewed ? 'Reviewed' : 'New',
        statusClass: x.unread ? 'new' : x.nextSale ? (x.nextSale.status === 'RESCHEDULED' ? 'moved' : 'ok') : x.canceled ? 'off' : x.reviewed ? 'ok' : 'new' }));
    },
    tablePage() { return this.tableRows.slice(this.tpg * this.tSize, (this.tpg + 1) * this.tSize); },
    tableEmpty() {
      if (this.tab === 'signals') return this.loading ? 'Loading…' : 'No signals on tracked properties yet.';
      return this.saleFilter === 'Canceled' ? 'No canceled sales.' : (this.feedOn('Foreclosure') || this.feedOn('Tax deed')) ? 'No sales match this filter.' : 'No sales recorded yet. The foreclosure and tax deed auction feeds are not connected; record a sale from a property file after checking the official calendar.';
    },
    flShapes() {
      const by = new Map((this.d.counties || []).map(c => [countyKey(c.name), c]));
      return FL_COUNTIES.map(f => {
        const c = by.get(countyKey(f.name));
        const state = c && c.signals ? 'gold' : c && (c.parcels || c.records) ? 'blue' : 'off';
        const note = c ? ` · ${c.signals ? c.signals + ' signals · ' : ''}${c.parcels ? this.num(c.parcels) + ' parcels · ' : ''}${c.records} tracked` : ' · no records';
        return { ...f, state, code: c ? c.code : null, note };
      });
    },
    pullCounty() { const code = this.county || 'DUV'; const c = (this.d.counties || []).find(x => x.code === code) || { name: 'Duval County', records: 0 }; return { code, name: c.name, records: c.records }; },
    radarList() {
      const watched = this.watchedIds;
      return this.alertList.filter(a => this.radarView === 'Unread' ? !a.read : this.radarView === 'New signals' ? a.kind === 'New signal' : this.radarView === 'Watched' ? watched.has(a.propertyId) : true);
    },
    unreadProps() { return new Set(this.alertList.filter(a => !a.read).map(a => a.propertyId)).size; },
    unreadWatched() { return this.alertList.filter(a => !a.read && this.watchedIds.has(a.propertyId)).length; },
    // Every case number on file (signal events and recorded sales), filtered by the Attorneys search.
    caseRefs() {
      if (!this.file) return [];
      const rows = [...this.file.events.filter(e => e.case_reference).map(e => ({ key: 'e' + e.event_id, ref: e.case_reference, kind: e.pillar_name, date: e.event_date || e.created_at })),
        ...this.file.sales.filter(x => x.case_number).map(x => ({ key: 's' + x.sale_id, ref: x.case_number, kind: x.type + ' sale', date: x.sale_date }))];
      const q = this.attQ.trim().toLowerCase();
      return q ? rows.filter(r => (r.ref + ' ' + r.kind).toLowerCase().includes(q)) : rows;
    },
    // Case file rows from real records, grouped like the kit: court case, recorded deeds, money and the full timeline.
    caseRows() {
      if (!this.file) return [];
      const f = this.file, rows = [];
      f.events.forEach(e => rows.push({ key: 'e' + e.event_id, date: e.event_date || e.created_at, title: e.pillar_name + (e.case_reference ? ' · ' + e.case_reference : ''),
        note: (e.amount ? this.money(e.amount) + ' · ' : '') + (e.verification_status === 'CONFIRMED' ? 'Confirmed' : 'Verify source'),
        groups: [e.case_reference ? 'Case & counsel' : null, e.amount || ['TAX', 'TCERT', 'ML', 'HOA', 'MECH', 'COMLIEN'].includes(e.pillar_code) ? 'Money' : null, ['OWN', 'INH', 'ESTATE'].includes(e.pillar_code) ? 'Deed & trust' : null] }));
      f.sales.forEach(x => { rows.push({ key: 's' + x.sale_id, date: x.sale_date, title: x.type + ' sale' + (x.case_number ? ' · ' + x.case_number : ''), note: this.saleStatus(x.status), groups: ['Case & counsel'] });
        x.changes.filter(c => c.kind === 'RESCHEDULED').forEach(c => rows.push({ key: 'c' + c.change_id, date: c.created_at, title: 'Sale moved', note: this.fullDay(c.previous_date) + ' → ' + this.fullDay(c.new_date), groups: ['Case & counsel'] })); });
      (f.sales_history || []).forEach((h, i) => rows.push({ key: 'h' + i, date: h.sale_date, title: 'Deed recorded · Book ' + h.book + ' / page ' + h.page, note: this.money(h.price), groups: ['Deed & trust', 'Money'] }));
      const list = this.caseView === 'Timeline' ? rows : rows.filter(r => r.groups.includes(this.caseView));
      return list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    },
    saleChanges() { return this.file ? this.file.sales.flatMap(s => s.changes.filter(c => c.kind === 'RESCHEDULED' || c.kind === 'CANCELED')) : []; },
    proceeds() { const a = this.eq; if (a.some(v => v === '' || v == null || !Number.isFinite(+v) || +v < 0)) return null; return +a[0] - a.slice(1).reduce((n, v) => n + Number(v), 0); },
    proceedsLow() { return this.proceeds == null ? null : 0.9 * this.eq[0] - this.eq.slice(1).reduce((n, v) => n + Number(v), 0); },
    proceedsText() { return this.proceeds == null ? 'Net proceeds pending' : this.money(this.proceeds, 2) + ' estimated proceeds'; },
    briefHeadline() {
      const f = this.file; if (!f) return '';
      const s = this.nextSale(f), moved = f.sales.find(x => x.status === 'RESCHEDULED');
      if (moved && s) return `The ${s.type.toLowerCase()} sale moved to ${this.dayLabel(s.sale_date)}. Confirm the new date before acting.`;
      if (s) return `${s.type} sale ${this.dueText(s.sale_date).toLowerCase()}. Verify the notice and parcel.`;
      return f.events[0] ? `${f.events[0].pillar_name} on file. Check the record before follow-up.` : 'No signals on file yet.';
    },
    verifyText() {
      const p = this.file && this.file.parcel; if (!p) return 'This parcel is not matched on the county roll yet. Check ownership before grouping parcels.';
      const out = p.owner_state && p.owner_state !== 'FL' ? `The tax bill goes out of state (${p.owner_state}).` : !p.homestead ? 'No homestead exemption on this parcel.' : 'The owner claims homestead here.';
      return `${p.owner_name} owns ${this.file.portfolio.length + 1} parcel${this.file.portfolio.length ? 's' : ''} in this county. ${out} Confirm who can sign before relying on the roll name.`;
    }
  },
  watch: {
    countyPick(v) { if (v !== this.county) this.setCounty(v); },
    popOn(v) { try { localStorage.setItem('ci-popups', v ? 'on' : 'off'); } catch (e) { /* private mode */ } },
    pulseOn(v) { try { localStorage.setItem('ci-pulse', v ? 'on' : 'off'); } catch (e) { /* private mode */ } },
    pipeline() { this.$nextTick(this.onResize); },
    tab() { this.tpg = 0; this.syncUrl(); this.$nextTick(this.onResize); },
    saleFilter() { if (this.tab === 'auctions') this.autoPick(); }
  },
  async mounted() {
    // The board fills the screen below the app header with no page scroll (kit: 1366×768 and 1440×900).
    this.onResize = () => {
      this.vh = window.innerHeight; const el = this.$refs.root; if (!el) return;
      if (window.innerWidth <= 1100) { this.fitH = 0; return; }
      const top = el.getBoundingClientRect().top + window.scrollY;
      this.fitH = Math.max(520, window.innerHeight - top - 6);
      // The app shell adds space below the page; take it off so the window never scrolls.
      this.$nextTick(() => {
        const over = document.documentElement.scrollHeight - window.innerHeight;
        if (over > 0) this.fitH = Math.max(520, this.fitH - over);
        this.$nextTick(() => { const list = el.querySelector('.ci-list, .ci-table'); this.listH = list ? list.clientHeight : 0; });
      });
    };
    this.onKey = e => { if (e.key === 'Escape') { if (this.toast) this.hideToast(); else if (this.desk != null) this.desk = null; else if (this.drawer) this.closeDrawer(); else this.radarOpen = this.sourcesOpen = this.pullOpen = this.catalogOpen = this.helpOpen = false; } };
    window.addEventListener('resize', this.onResize); document.addEventListener('keydown', this.onKey);
    this.$nextTick(this.onResize);
    await this.load();
    this.$nextTick(this.onResize);
    // Measure again once the loaded board has settled; a measurement taken mid-render comes out short.
    this.fitTimer = setTimeout(() => this.onResize && this.onResize(), 700);
    if (this.initialProperty) await this.inspect(this.initialProperty, this.initialDesk != null ? Number(this.initialDesk) || 0 : null);
    else if (this.initialRadar) this.openRadar();
    else setTimeout(() => this.showNewestAlert(), 850);
    if (this.tab !== 'overview') this.autoPick();
  },
  beforeUnmount() { window.removeEventListener('resize', this.onResize); document.removeEventListener('keydown', this.onKey); clearTimeout(this.toastTimer); clearTimeout(this.fitTimer); },
  methods: {
    async api(path, opts = {}) {
      const r = await fetch('/api/v1' + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'The server did not answer (HTTP ' + r.status + ').');
      return j;
    },
    async load() {
      this.loading = true; this.err = '';
      try { this.d = await this.api('/county/board' + (this.county ? '?county=' + this.county : '')); }
      catch (e) { this.err = 'County data could not load. ' + e.message; }
      finally { this.loading = false; }
    },
    syncUrl() {
      const q = new URLSearchParams(window.location.search);
      ['view', 'county', 'property', 'desk', 'radar'].forEach(k => q.delete(k));
      if (this.tab !== 'overview') q.set('view', this.tab);
      if (this.county) q.set('county', this.county);
      if (this.drawer && this.file) q.set('property', this.file.property.property_id);
      if (this.desk != null && this.file) q.set('desk', String(this.desk));
      const s = q.toString(); window.history.replaceState(window.history.state, '', window.location.pathname + (s ? '?' + s : ''));
    },
    num(n) { return n == null ? '—' : Number(n).toLocaleString('en-US'); },
    money(n, digits = 0) { return n == null || !Number.isFinite(+n) ? '—' : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: digits }); },
    badge(i) { return categoryBadge(i); },
    plusDays(day, n) { const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() + n); return localDay(d); },
    daysTo(day) { return Math.round((Date.parse(day + 'T12:00:00') - Date.parse(this.today + 'T12:00:00')) / 864e5); },
    dayLabel(v) { if (!v) return ''; const s = String(v); const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T12:00:00') : new Date(s); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); },
    dueText(day) { const n = this.daysTo(day); return n < 0 ? 'Past' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : 'In ' + n + ' days'; },
    ago(at) { const m = Math.round((Date.now() - new Date(at)) / 6e4); return m < 1 ? 'Now' : m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; },
    urg(x) { return x.nextSale && x.nextSale.status === 'RESCHEDULED' ? 0 : x.nextSale && this.daysTo(x.nextSale.date) <= 3 ? 1 : x.canceled ? 2 : x.watching ? 3 : 4; },
    reviewText(x) {
      if (x.unread) { const a = this.alertList.find(y => !y.read && y.propertyId === x.propertyId); return a ? a.kind : 'New signal'; }
      return x.reviewed ? 'Reviewed' : ['Verify change', 'Due soon', 'Canceled', 'Watching', 'New'][this.urg(x)];
    },
    flagClass(x) { return x.unread ? 'alert' : x.reviewed ? 'u5' : 'u' + this.urg(x); },
    latestFor(x) { return x.latest || ''; },
    unreadFor(id) { return id ? this.unreadByProp.get(id) || 0 : 0; },
    feedOn(t) { const f = this.m.saleFeeds || {}; return t === 'Tax deed' ? f.taxDeed : f.foreclosure; },
    upcoming(t) { return this.sales.filter(s => s.type === t && ['SCHEDULED', 'RESCHEDULED'].includes(s.status) && s.sale_date >= this.today); },
    tileNote(c) { if (!c.connected) return 'No feed yet'; if (c.roll) return this.num(c.roll) + ' on roll'; return c.properties === 1 ? '1 property' : this.num(c.properties) + ' properties'; },
    catTitle(c) { return DIRECTORY[c.i][1].join(' • ') + (c.roll ? ` · ${this.num(c.roll)} parcels on the county roll` : '') + (c.connected ? '' : ' · No source connected yet'); },
    saleStatus(s) { return { SCHEDULED: 'Scheduled', RESCHEDULED: 'Rescheduled', CANCELED: 'Canceled', SOLD: 'Sold' }[s] || s; },
    saleClass(s) { return { SCHEDULED: 'ok', RESCHEDULED: 'moved', CANCELED: 'off', SOLD: 'off' }[s] || ''; },
    focus(i, force) { this.focusCat = !force && this.focusCat === i ? -1 : i; this.pg = 0; if (this.tab !== 'overview') this.openTab('overview'); },
    resetFocus(mode) { this.focusCat = -1; this.pg = 0; this.mode = mode; if (this.tab !== 'overview') this.openTab('overview'); },
    openTab(t, filter) { this.tab = t; if (filter) this.saleFilter = filter; if (t !== 'overview') this.autoPick(); },
    async setCounty(code) { this.county = code || ''; this.countyPick = this.county; this.focusCat = -1; this.pg = 0; this.syncUrl(); await this.load(); if (this.tab !== 'overview') this.autoPick(); },
    mapPick(f) { if (f.code) this.setCounty(this.county === f.code ? '' : f.code); },
    openPull() { this.pullNote = ''; this.pullOpen = true; },
    async runScan() {
      this.busy = true; this.pullNote = '';
      try { const j = await this.api('/county-data/scan', { method: 'POST', body: JSON.stringify({ counties: [this.pullCounty.code] }) }); this.pullNote = `Checked ${j.checked}. New signals ${j.eventsCreated}, resolved ${j.eventsResolved}.`; await this.load(); }
      catch (e) { this.pullNote = e.message; } finally { this.busy = false; }
    },
    // Hawk Radar
    showNewestAlert() {
      if (!this.popOn || this.drawer || this.radarOpen) return;
      let shown = []; try { shown = JSON.parse(sessionStorage.getItem(SHOWN) || '[]'); } catch (e) { shown = []; }
      const a = this.alertList.find(x => !x.read && !shown.includes(x.key)); if (!a) return;
      try { sessionStorage.setItem(SHOWN, JSON.stringify([...shown, a.key].slice(-200))); } catch (e) { /* private mode */ }
      this.toast = a; clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => { this.toast = null; }, 10000);
    },
    hideToast() { clearTimeout(this.toastTimer); this.toast = null; },
    openRadar() { this.hideToast(); this.radarView = this.unread ? 'Unread' : 'All'; this.radarOpen = true; },
    async markRead(keys, all) {
      try { await this.api('/county/alerts/read', { method: 'POST', body: JSON.stringify(all ? { all: true, county: this.county || null } : { keys }) }); await this.load(); }
      catch (e) { this.err = e.message; }
    },
    // Property drawer
    async inspect(id, deskTab = null) {
      if (!id) return;
      this.hideToast(); this.radarOpen = false; this.drawer = true; this.file = null; this.fileErr = ''; this.note = ''; this.noteBad = false; this.saleEdit = {};
      this.newSale = { type: 'Foreclosure', date: '', caseNumber: '' }; this.attQ = ''; this.caseView = 'Timeline';
      try {
        this.file = await this.api('/county/properties/' + encodeURIComponent(id));
        this.follow = { team: this.file.assignedTeam && this.teams.includes(this.file.assignedTeam) ? this.file.assignedTeam : 'Acquisitions', due: this.plusDays(this.today, 2), task: this.actionFor(this.file), notes: '' };
        this.eq = [this.file.parcel && this.file.parcel.just_value ? String(this.file.parcel.just_value) : '', '', '', '', '', ''];
        this.cmpView = this.saleChanges.length || !(this.file.sales_history || []).length ? 'Sale notices' : 'Deeds';
        if (deskTab != null) this.desk = Math.min(6, Math.max(0, deskTab));
        this.syncUrl(); this.load();
      } catch (e) { this.fileErr = e.message; }
    },
    closeDrawer() { this.drawer = false; this.desk = null; this.file = null; this.syncUrl(); },
    openDesk(j) { this.desk = j; this.syncUrl(); },
    nextSale(f) { return f.sales.filter(s => ['SCHEDULED', 'RESCHEDULED'].includes(s.status) && s.sale_date >= this.today).sort((a, b) => a.sale_date.localeCompare(b.sale_date))[0] || null; },
    eventLine(f) { const s = this.nextSale(f); if (s) return `${s.type} · ${this.dayLabel(s.sale_date)} · ${this.dueText(s.sale_date)}`; const e = f.events[0]; return e ? `${e.pillar_name} · ${this.dayLabel(e.event_date || e.created_at)}` : 'No sale date'; },
    actionFor(f) {
      if (f.sales.some(s => s.status === 'CANCELED') && !this.nextSale(f)) return 'Close the sale reminder and check for other open cases.';
      const s = this.nextSale(f);
      if (s && s.status === 'RESCHEDULED') return 'Confirm the revised date and replace the previous reminder.';
      if (s) return 'Check the sale notice, parcel and start time with the clerk.';
      return 'Verify the event and parcel before assigning follow-up.';
    },
    trail(f) {
      const out = f.events.map(e => ({ at: e.created_at, day: e.event_date || e.created_at, text: e.pillar_name + (e.case_reference ? ' · ' + e.case_reference : '') + (e.amount ? ' · ' + this.money(e.amount) : '') }));
      f.sales.forEach(s => s.changes.forEach(c => out.push({ at: c.created_at, day: c.created_at,
        text: c.kind === 'RESCHEDULED' ? `${s.type} sale moved from ${this.dayLabel(c.previous_date)} to ${this.dayLabel(c.new_date)}` : c.kind === 'CANCELED' ? `${s.type} sale canceled (was ${this.dayLabel(c.previous_date)})` : c.kind === 'SOLD' ? `${s.type} sale held` : `${s.type} sale set for ${this.dayLabel(c.new_date)}` })));
      return out.sort((a, b) => new Date(b.at) - new Date(a.at));
    },
    portalFor(f) {
      const s = f.sales[0]; if (s && s.source_url) return s.source_url;
      if (f.property.county_code !== 'DUV') return '';
      const codes = f.events.map(e => e.pillar_code);
      if (codes.some(c => ['TAX', 'TCERT'].includes(c))) return 'https://taxcollector.jacksonville.gov/about-us/data-requests-and-reports';
      if (codes.some(c => ['CODE', 'UNSAFE', 'DEMO', 'CONDEMN'].includes(c))) return 'https://www.jacksonville.gov/departments/neighborhoods/municipal-code-compliance';
      if (codes.some(c => ['FC', 'PFC', 'PRB', 'EVI', 'DIV'].includes(c))) return 'https://core.duvalclerk.com/';
      return 'https://www.jacksonville.gov/departments/property-appraiser/data-offerings';
    },
    fullDay(v) { if (!v) return ''; const s = String(v); const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T12:00:00') : new Date(s); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); },
    async watchAll() {
      const ids = [this.file.property.property_id, ...this.file.portfolio.filter(x => x.property_id).map(x => x.property_id)];
      this.busy = true;
      try {
        for (const id of [...new Set(ids)]) await this.api(`/county/properties/${id}/watch`, { method: 'PUT', body: JSON.stringify({ watch: true }) });
        this.file.watching = true; this.note = `Watching ${new Set(ids).size} parcel${new Set(ids).size === 1 ? '' : 's'}.`; this.noteBad = false; await this.load();
      } catch (e) { this.note = e.message; this.noteBad = true; } finally { this.busy = false; }
    },
    async toggleWatch(f) {
      try { const r = await this.api(`/county/properties/${f.property.property_id}/watch`, { method: 'PUT', body: JSON.stringify({ watch: !f.watching }) }); f.watching = r.watching; await this.load(); }
      catch (e) { this.note = e.message; this.noteBad = true; }
    },
    async toggleReview() {
      this.busy = true;
      try { await this.api(`/county/properties/${this.file.property.property_id}/review`, { method: 'PUT', body: JSON.stringify({ reviewed: !this.file.reviewedAt }) }); this.file.reviewedAt = this.file.reviewedAt ? null : new Date().toISOString(); this.note = this.file.reviewedAt ? 'Marked reviewed.' : 'Reopened for review.'; this.noteBad = false; await this.load(); }
      catch (e) { this.note = e.message; this.noteBad = true; } finally { this.busy = false; }
    },
    async saveFollow() {
      if (!this.follow.task.trim() || !this.follow.due) { this.note = 'Add a task and due date.'; this.noteBad = true; return; }
      this.busy = true;
      try {
        const t = await this.api(`/county/properties/${this.file.property.property_id}/follow-up`, { method: 'POST', body: JSON.stringify(this.follow) });
        this.file.tasks.unshift({ task_id: t.task_id, title: t.title, owner_id: t.owner_id, due: t.due, status: t.status }); this.file.assignedTeam = t.owner_id; this.file.watching = true;
        this.note = 'Saved to Tasks.'; this.noteBad = false; await this.load();
      } catch (e) { this.note = e.message; this.noteBad = true; } finally { this.busy = false; }
    },
    draftFollow() {
      const drafts = ['Confirm the next step on this property', 'Check current counsel and the represented party on the latest docket', 'Verify the owner and who can sign with supporting documents', 'Check the owner\'s other parcels and confirm each record', 'Obtain payoff and lien statements before estimating proceeds', 'Compare the records and send the changes for title review', 'Verify case parties and current docket entries'];
      const s = this.nextSale(this.file);
      if (!this.file.tasks.length) { this.follow.team = 'Research'; this.follow.task = this.desk === 0 ? this.actionFor(this.file) : (this.desk === 5 && s ? 'Verify revised sale date and update reminders' : drafts[this.desk]); this.note = 'Draft only. Check the due date and assignment before saving.'; this.noteBad = false; }
      this.desk = null; this.syncUrl();
    },
    async addSale() {
      this.busy = true; this.note = '';
      try { await this.api('/county/auctions', { method: 'POST', body: JSON.stringify({ propertyId: this.file.property.property_id, type: this.newSale.type, date: this.newSale.date, caseNumber: this.newSale.caseNumber }) }); await this.inspect(this.file.property.property_id); this.note = 'Sale date saved. A reminder was added to Tasks.'; }
      catch (e) { this.note = e.message; this.noteBad = true; } finally { this.busy = false; }
    },
    async changeSale(s, action) {
      const date = this.saleEdit[s.sale_id];
      if (action === 'reschedule' && !date) { this.note = 'Enter the new sale date.'; this.noteBad = true; return; }
      this.busy = true;
      try { await this.api('/county/auctions/' + s.sale_id, { method: 'PATCH', body: JSON.stringify({ action, date }) }); await this.inspect(this.file.property.property_id); this.note = action === 'cancel' ? 'Sale canceled. Its reminder was closed.' : 'New date saved. The reminder moved to it.'; }
      catch (e) { this.note = e.message; this.noteBad = true; } finally { this.busy = false; }
    },
    // Tab screens: the right-hand timeline follows the picked row.
    autoPick() { this.$nextTick(() => { const r = this.tableRows[0]; if (r && (!this.pick || !this.tableRows.some(x => x.propertyId === this.pick))) this.pickRow(r); }); },
    async pickRow(r) {
      if (!r.propertyId) return;
      this.pick = r.propertyId; this.pickLoading = true;
      try { this.pickFile = await this.api('/county/properties/' + r.propertyId); } catch (e) { this.pickFile = null; } finally { this.pickLoading = false; }
    }
  }
};
</script>

<style scoped>
.ci { --bg: #081523; --panel: #10253a; --line: #2c4b64; --gold: #f5ca62; --muted: #9eb4c9; --text: #f5f8fc; --row: #fff; --rowline: #dce5ee; --rowtext: #10263b; --rowsub: #566d81;
  display: flex; flex-direction: column; gap: 8px; padding: 0 14px 12px; color: var(--text); font-family: Inter, 'Segoe UI', Arial, sans-serif; box-sizing: border-box; }
.ci button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; text-align: left; padding: 0; }
.ci h1, .ci h2, .ci h3, .ci p { margin: 0; }
.ci-panel { border-radius: 9px; border: 1px solid var(--line); background: linear-gradient(145deg, #10283f, #0d2135); min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.ci-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; padding: 6px 11px; border-bottom: 1px solid #2a455c; }
.ci-head h2 { font-size: 14px; font-weight: 700; display: flex; align-items: center; gap: 7px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ci-head h2 :deep(svg) { color: var(--gold); width: 18px; height: 18px; }
.ci-head small { font-size: 11px; color: var(--muted); white-space: nowrap; }
.ci-head select, .ci-tools select, .ci-filters select { background: #142b41; color: #eaf2fb; border: 1px solid #3b526b; border-radius: 7px; min-height: 30px; padding: 0 8px; font-size: 13px; font-weight: 600; }
.ci-link { color: #8fd0ff !important; font-size: 13px; font-weight: 600; white-space: nowrap; }
.ci-link:hover { text-decoration: underline; }
.ci-btn { border: 1px solid #3b526b !important; border-radius: 7px; background: #142b41 !important; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 0 12px !important; min-height: 32px; font-size: 13px; font-weight: 600; white-space: nowrap; }
.ci-btn:hover { background: #23435e !important; border-color: #7c95ad !important; }
.ci-btn.gold { background: linear-gradient(160deg, #ffe092, #f1b934) !important; border-color: #ffdb82 !important; color: #152032 !important; font-weight: 750; }
.ci-btn.sm { min-height: 28px; font-size: 12px; padding: 0 9px !important; }
.ci-btn.wide { width: 100%; }
.ci-btn:disabled { opacity: .55; cursor: default; }
.ci-flex { display: flex; align-items: center; gap: 8px; } .ci-flex.spread, .spread { justify-content: space-between; }
.ci-none { padding: 14px; color: var(--muted); font-size: 13px; text-align: center; } .ci-none.sm { padding: 10px; font-size: 12px; line-height: 1.4; }
.ci-muted { color: var(--muted); font-size: 12px; }

/* Hero and metrics */
.ci-hero { flex-direction: row; align-items: center; gap: 14px; padding: 8px 16px; background: linear-gradient(107deg, #153b59, #0a2137 50%, #0a1e32); flex: none; }
.ci-hero-ico :deep(svg) { width: 34px; height: 34px; color: #ffd451; }
.ci-hero-text h1 { font-size: 25px; letter-spacing: -.5px; font-weight: 800; }
.ci-hero-text small { color: #c1d6e9; font-size: 13px; }
.ci-links { margin-left: auto; display: flex; gap: 22px; align-items: center; }
.ci-links button { font-size: 15px; font-weight: 700; color: #fff; white-space: nowrap; } .ci-links button:hover { color: var(--gold); }
.ci-near { color: #ffda68 !important; border: 1px solid #6b5a2a !important; border-radius: 7px; padding: 4px 8px !important; font-size: 13px !important; }
.ci-radar-btn { display: inline-flex !important; align-items: center; gap: 8px; border: 1px solid #3b6b82 !important; border-radius: 9px; padding: 5px 10px !important; background: #0f2f3f !important; font-weight: 700; font-size: 14px; white-space: nowrap; }
.ci-radar-btn b { background: #c0392b; color: #fff; border-radius: 10px; min-width: 20px; text-align: center; font-size: 12px; padding: 1px 6px; }
.ci-radar-btn:not(.hot) b { background: #36506a; }
.ci-scope { position: relative; width: 20px; height: 20px; border-radius: 50%; display: inline-block; flex: none; background: radial-gradient(circle, #1c4a40 0 30%, #12332e 31% 60%, #0d2622 61%); border: 1px solid #3fd9a7; overflow: hidden; }
.ci-scope i { position: absolute; inset: 0; background: conic-gradient(from 0deg, rgba(63, 217, 167, .75), transparent 25%); animation: ci-sweep 2.4s linear infinite; }
.ci-scope.big { width: 46px; height: 46px; }
@keyframes ci-sweep { to { transform: rotate(360deg); } }
.ci-metrics { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 7px; flex: none; }
.ci-stat { flex-direction: row; align-items: center; gap: 8px; padding: 8px 9px !important; min-height: 58px; text-align: left; background: linear-gradient(135deg, #14395a, #081d32) !important; }
.ci-stat:nth-child(3), .ci-stat:nth-child(4) { background: linear-gradient(125deg, #174768, #0e2a41) !important; }
.ci-stat > span { font-size: 13.5px; letter-spacing: -.15px; font-weight: 600; color: #cfe0ef; line-height: 1.1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ci-stat b { display: block; font-size: 26px; font-weight: 800; color: #fff; line-height: 1.05; }
.ci-stat :deep(svg) { width: 26px; height: 26px; flex: none; color: #ffd451; }
.ci-stat:nth-child(2) :deep(svg) { color: #69c9ff; } .ci-stat:nth-child(5) :deep(svg) { color: #ffb559; } .ci-stat:nth-child(6) :deep(svg) { color: #ff9e8c; }
.ci-stat.on { border-color: var(--gold) !important; box-shadow: inset 0 0 0 1px var(--gold); }
.ci-stat:hover { border-color: var(--gold); }

/* Upper row */
.ci-upper { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.45fr); gap: 10px; flex: 1.2; min-height: 0; }
.ci-left { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: minmax(0, 1fr) auto; gap: 10px; min-height: 0; }
.ci-prio-row { display: flex !important; justify-content: space-between; align-items: center; padding: 0 11px !important; flex: 1; min-height: 28px; max-height: 44px; border-bottom: 1px solid #22394d !important; font-size: 15px; font-weight: 700; }
.ci-prio-row:first-of-type b { color: var(--gold); }
.ci-prio-row.on { background: #273846 !important; box-shadow: inset 3px 0 var(--gold); }
.ci-prio-row small { font-size: 12px; font-weight: 600; color: var(--muted); }
.ci-prio-row:first-of-type small { color: var(--gold); }
.ci-prio { overflow: auto; }
.ci-prio-row em { font-style: normal; font-size: 10px; font-weight: 700; color: var(--muted); border: 1px solid #36506a; border-radius: 6px; padding: 1px 6px; }
.ci-prio-row em.gold { color: #142738; background: var(--gold); border-color: var(--gold); }
.ci-cover { align-items: stretch; }
.ci-cover small { text-align: center; color: #c1d6e9; font-size: 12px; padding: 4px; }
.ci-fl { width: 100%; height: 100%; min-height: 0; flex: 1; display: block; }
.ci-fl path { fill: #2b4f7a; stroke: #6f97c6; stroke-width: .45; cursor: default; transition: fill .15s; }
.ci-fl path.blue { fill: #2f6fc2; cursor: pointer; } .ci-fl path.gold { fill: #f2c457; stroke: #fff3c4; cursor: pointer; }
.ci-fl path.sel { fill: #ffe38f; stroke: #fff; stroke-width: 1; }
.ci-fl path.blue:hover, .ci-fl path.gold:hover { filter: brightness(1.15); }
.ci-fl-mini { padding: 4px 6px 0; }
.ci-tools { grid-column: span 2; flex-direction: row; align-items: center; padding: 5px; gap: 6px; }
.ci-tools select { flex: 1; min-width: 0; }
.ci-cats .ci-head .ci-link { color: #c1d6e9 !important; }
.ci-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 8px; padding: 8px; flex: 1; min-height: 0; }
.ci-tile { display: grid !important; grid-template-columns: 1fr auto; grid-template-rows: auto 1fr; align-items: end; gap: 0 4px; padding: 5px 10px !important; border-radius: 7px; background: linear-gradient(130deg, #143858, #0b2238) !important; border: 1px solid #315879 !important; min-height: 0; overflow: hidden; }
.ci-tile span { grid-column: span 2; display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600; align-self: start; line-height: 1.1; }
.ci-badge { display: inline-flex; width: 19px; height: 19px; flex: none; } .ci-badge :deep(svg) { width: 19px; height: 19px; }
.ci-tile b { font-size: 22px; font-weight: 800; line-height: 1.1; }
.ci-tile small { text-align: right; white-space: nowrap; font-weight: 500; font-size: 11px; color: #a8c8e3; padding-bottom: 3px; }
.ci-tile small.red { color: #ff8a80; font-weight: 700; font-size: 13px; }
.ci-tile.sel, .ci-tile:hover { box-shadow: inset 0 0 0 1px #ffd26c; background: #273846 !important; }
.ci-tile.off b { color: #6f8aa3; }
.ci-tile.hot { box-shadow: inset 4px 0 #e0463a; background: linear-gradient(130deg, #3a2232, #1a1d33) !important; border-color: #8b3a40 !important; }

/* Lower row */
.ci-lower { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 10px; flex: 1.1; min-height: 0; }
.ci-pipe .ci-head { justify-content: flex-start; }
.ci-pipe .ci-head select { margin-left: auto; }
.ci-unread { background: #ffe1df !important; color: #b3261e !important; border-radius: 6px; font-size: 12px; font-weight: 700; padding: 2px 8px !important; }
.ci-list { flex: 1; min-height: 0; background: var(--row); color: var(--rowtext); display: flex; flex-direction: column; overflow: hidden; }
.ci-l6 { display: grid !important; grid-template-columns: 28% 37% 11% 24%; align-items: center; flex: none; height: 46px; box-sizing: border-box; padding: 3px 12px !important; font-size: 14px; border-bottom: 1px solid var(--rowline) !important; line-height: 1.2; color: var(--rowtext) !important; }
.ci-l6 small { display: block; color: var(--rowsub); font-size: 12px; margin-top: 2px; }
.ci-l6.hdr { background: #e8f0f8; color: #3c5268 !important; font-weight: 600; flex: none; height: 32px; cursor: default; }
.ci-l6:not(.hdr):hover { background: #fff4d8; box-shadow: inset 4px 0 #efba49; }
.ci-l6 span { padding-right: 6px; overflow: hidden; }
.ci-count { background: #e3eefa; color: #2b5a86; border-radius: 6px; padding: 2px 8px; justify-self: start; font-size: 13px; }
.ci-flag { font-style: normal; font-size: 12px; font-weight: 700; border-radius: 6px; padding: 3px 8px; justify-self: start; white-space: nowrap; }
.ci-flag.u0 { background: #fde2e1; color: #b3261e; } .ci-flag.u1 { background: #fff0d1; color: #8a5a00; } .ci-flag.u2 { background: #eceff3; color: #56626e; }
.ci-flag.u3 { background: #e5f0ff; color: #1d5fae; } .ci-flag.u4 { background: #e9f7ef; color: #1e7b45; } .ci-flag.u5 { background: #eef1f4; color: #4c5d6c; }
.ci-flag.alert { background: #fde2e1; color: #b3261e; }
.fresh { animation: ci-pulse 1.8s ease-in-out 3; box-shadow: inset 4px 0 #e0463a; }
.ci-l6.fresh { background: #fff1f0; }
.still .fresh { animation: none; }
@keyframes ci-pulse { 0%, 100% { background-color: #fff1f0; } 50% { background-color: #ffc9c4; } }
.ci-pager { display: flex; align-items: center; gap: 10px; padding: 5px 10px; border-top: 1px solid #2a455c; font-size: 12px; color: #c1d6e9; flex: none; }
.ci-pager > span { margin-left: auto; margin-right: auto; }
.ci-auctions { display: grid; grid-template-rows: 1fr 1fr; gap: 8px; min-height: 0; }
.ci-auction:first-child { border-left: 3px solid #d7a83b; } .ci-auction:last-child { border-left: 3px solid #4fb6c9; }
.ci-sales { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.ci-sale { display: grid !important; grid-template-columns: 62px minmax(0, 1fr) auto; grid-template-rows: auto auto; align-items: center; gap: 0 8px; padding: 4px 12px !important; flex: 1; max-height: 48px; border-bottom: 1px solid #22394d !important; font-size: 14px; }
.ci-sale .ci-date { color: var(--gold); font-weight: 800; grid-row: span 2; }
.ci-sale b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ci-sale .ci-market { grid-column: 2; font-size: 11px; color: var(--muted); }
.ci-sale em { font-style: normal; font-size: 13px; color: #8fe3b6; grid-row: 1 / span 2; grid-column: 3; }
.ci-sale em.moved, .ci-cal-row em.moved { color: #ffc56b; }
.ci-sale.moved { background: linear-gradient(90deg, #3a2232, transparent); box-shadow: inset 3px 0 #e0463a; }
.ci-sale:hover { background: #1b3650; }

/* Tab screens */
.ci-tabhead { display: flex; justify-content: space-between; align-items: center; padding: 6px 2px 0; flex: none; }
.ci-tabhead h1 { font-size: 26px; font-weight: 800; } .ci-tabhead small { color: #c1d6e9; font-size: 13px; }
.ci-tabs { display: flex; gap: 26px; border-bottom: 1px solid #22394d; padding: 2px 2px 0; flex: none; }
.ci-tabs button { font-size: 17px; font-weight: 700; color: #d7e4f0; padding-bottom: 7px; border-bottom: 3px solid transparent; }
.ci-tabs button.on { color: var(--gold); border-bottom-color: var(--gold); }
.ci-tabstats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; flex: none; }
.ci-tstat { flex-direction: row; align-items: center; gap: 14px; padding: 10px 16px; }
.ci-tstat :deep(svg) { width: 26px; height: 26px; color: #ffd451; }
.ci-tstat.gold { border-color: #c79a3a; } .ci-tstat.green { border-color: #3f8a64; background: linear-gradient(145deg, #14352f, #0d2135); }
.ci-tstat b { display: block; font-size: 26px; font-weight: 800; } .ci-tstat small { display: block; font-size: 12px; color: #c1d6e9; }
.ci-filters { display: flex; align-items: center; gap: 6px; flex: none; }
.ci-chip { padding: 5px 10px !important; border-radius: 6px; font-size: 14px; color: #d7e4f0; }
.ci-chip.on { background: #29445b !important; color: #fff; }
.ci-link.right { margin-left: auto; color: #fff !important; }
.ci-split { display: grid; grid-template-columns: minmax(0, 2.6fr) minmax(0, 1.4fr); gap: 14px; flex: 1; min-height: 0; }
.ci-table { background: var(--row); color: var(--rowtext); }
.ci-table .ci-head { background: linear-gradient(145deg, #10283f, #0d2135); color: var(--text); }
.ci-r4 { display: grid !important; grid-template-columns: 1.35fr 1.1fr .77fr .86fr; align-items: center; gap: 7px; padding: 8px 14px !important; height: 56px; box-sizing: border-box; flex: none; border-bottom: 1px solid #d5e1eb !important; font-size: 14px; color: var(--rowtext) !important; }
.ci-r4 small { display: block; color: #537089; margin-top: 3px; }
.ci-r4 b :deep(svg) { color: #c99520; vertical-align: -1px; }
.ci-r4.cols { background: #eaf0f6; color: #3c5268 !important; font-weight: 600; flex: none; height: 33px; min-height: 33px; cursor: default; }
.ci-r4.picked, .ci-r4:not(.cols):hover { background: #fff4d8; box-shadow: inset 4px 0 #efba49; }
.ci-r4.moved { background: #fff1f0; box-shadow: inset 4px 0 #e0463a; }
.ci-table .ci-pager { color: #3c5268; border-top-color: #d5e1eb; margin-top: auto; }
.ci-table .ci-btn { background: #fff !important; color: #10263b; border-color: #b9c8d6 !important; }
.ci-table .ci-none { color: #537089; }
.ci-pill { font-style: normal; font-size: 12px; font-weight: 700; border-radius: 6px; padding: 3px 8px; white-space: nowrap; }
.ci-pill.ok { background: #e2f6ea; color: #1e7b45; } .ci-pill.moved { background: #fff0d1; color: #8a5a00; } .ci-pill.off { background: #eceff3; color: #56626e; } .ci-pill.new { background: #e9f7ef; color: #1e7b45; }
.ci-timeline { padding: 14px 16px; gap: 6px; }
.ci-timeline h2 { font-size: 22px; font-weight: 800; }
.ci-gold-t { color: var(--gold); font-weight: 700; letter-spacing: .4px; font-size: 12px; }
.ci-eventdate { border: 1px solid #6b5a2a; background: #1d2f3e; border-radius: 7px; padding: 8px 10px; margin: 6px 0; }
.ci-eventdate b { display: block; color: var(--gold); font-size: 15px; } .ci-eventdate small { color: var(--muted); font-size: 12px; }
.ci-trail { list-style: none; margin: 4px 0; padding: 0 0 0 14px; border-left: 2px solid #36506a; display: flex; flex-direction: column; gap: 8px; font-size: 13px; }
.ci-trail li { position: relative; } .ci-trail li::before { content: ''; position: absolute; left: -19px; top: 4px; width: 8px; height: 8px; border-radius: 50%; background: var(--gold); }
.ci-trail b { color: var(--gold); margin-right: 4px; }
.ci-tl-foot { margin-top: auto; display: flex; flex-direction: column; gap: 6px; border-top: 1px solid #2a455c; padding-top: 10px; font-size: 14px; }
.ci-tl-foot a, .ci-drawer a, .ci-deskbody a, .ci-src a { color: #8fd0ff; font-weight: 600; font-size: 13px; }
.ci-cal { flex: 1; }
.ci-cal-row { display: flex !important; align-items: center; gap: 30px; padding: 12px 16px !important; border-bottom: 1px solid #22394d !important; font-size: 15px; }
.ci-cal-row .ci-date { color: var(--gold); font-weight: 800; width: 60px; } .ci-cal-row em { font-style: normal; margin-left: auto; font-size: 13px; }
.ci-cal-row:hover { background: #1b3650; }
.ci-bigmap { padding-bottom: 8px; } .ci-bigmap .ci-fl { padding: 6px 30px; } .ci-bigmap > small { padding: 0 12px; }
.ci-maplist { padding: 14px 16px; gap: 2px; overflow: auto; }
.ci-maplist h2 { font-size: 22px; font-weight: 800; } .ci-maplist > small { color: var(--muted); margin-bottom: 8px; }
.ci-maprow { display: flex !important; justify-content: space-between; padding: 11px 4px !important; border-bottom: 1px solid #22394d !important; font-size: 15px; }
.ci-maprow.on, .ci-maprow:hover { color: var(--gold); }
.ci-maplist .ci-btn { margin-top: auto; }
.ci-err { color: #ffb4ab; font-size: 13px; }

/* Overlays */
.ci-shade { position: fixed; inset: 0; z-index: 3000; background: rgba(3, 10, 24, .55); display: flex; justify-content: flex-end; }
.ci-shade.center { justify-content: center; align-items: center; }
.ci-drawer, .ci-modal { position: relative; background: linear-gradient(160deg, #12304a, #0b1f33); border: 1px solid #36506a; color: var(--text); box-shadow: 0 20px 50px rgba(0, 0, 0, .45); }
.ci-drawer { width: 430px; max-width: 96vw; height: 100%; overflow: auto; padding: 18px 18px 24px; display: flex; flex-direction: column; gap: 9px; box-sizing: border-box; }
.ci-drawer h2 { font-size: 21px; font-weight: 800; padding-right: 30px; } .ci-drawer h3 { font-size: 14px; margin-top: 6px; color: #c1d6e9; }
.ci-drawer label, .ci-modal label { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: #c1d6e9; font-weight: 600; }
.ci-drawer input, .ci-drawer select, .ci-drawer textarea, .ci-modal input[type=number], .ci-modal input[type=search] { background: #0c2034; border: 1px solid #3b526b; border-radius: 7px; color: #f5f8fc; padding: 7px 9px; font: 14px Inter, Arial, sans-serif; }
.ci-form2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.ci-salebox { border: 1px solid #2f4a62; border-radius: 8px; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
.ci-salebox input { flex: 1; padding: 4px 6px !important; }
.ci-addsale summary { cursor: pointer; color: #8fd0ff; font-size: 13px; font-weight: 600; }
.ci-addsale[open] { display: flex; flex-direction: column; gap: 8px; }
.ci-note { font-size: 12px; color: #8fe3b6; } .ci-note.bad { color: #ffb4ab; }
.ci-tasks { display: flex; flex-direction: column; gap: 4px; font-size: 13px; } .ci-tasks small { color: var(--muted); }
.ci-x { position: absolute; top: 12px; right: 12px; width: 30px; height: 30px; border-radius: 7px; display: grid !important; place-items: center; color: #c1d6e9 !important; }
.ci-x:hover { background: #23435e !important; }
.ci-modal { width: 560px; max-width: 94vw; max-height: 88vh; overflow: auto; border-radius: 12px; padding: 20px 22px; display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; }
.ci-modal h2 { font-size: 20px; font-weight: 800; padding-right: 30px; }
/* Dialogs scroll as a whole; their parts never squeeze into each other. */
.ci-modal > * { flex-shrink: 0; }
@media (max-width: 640px) {
  .ci-modal { padding: 14px; max-height: 92vh; }
  .ci-modal .ci-pair { grid-template-columns: 1fr; }
  .ci-desktitle h2 { font-size: 18px; padding-right: 0; }
  .ci-cmp { font-size: 12px; }
  .ci-desk footer { flex-wrap: wrap; gap: 8px; }
}
.ci-src { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid #22394d; }
.ci-src > div { flex: 1; } .ci-src b { display: block; font-size: 14px; } .ci-src small { color: var(--muted); font-size: 12px; }
.ci-finder { width: 1100px; max-width: 96vw; }
.ci-catalog { width: 900px; }
.ci-catgrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.ci-catgrid section { border: 1px solid #2f4a62; border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 6px; }
.ci-catgrid h3 { font-size: 14px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; } .ci-catgrid p { font-size: 12px; color: var(--muted); line-height: 1.45; }
.ci-catgrid .ci-pill { font-size: 10px; padding: 1px 6px; }
.ci-steps { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 8px; font-size: 14px; line-height: 1.4; }
.ci-popup { position: fixed; right: 84px; bottom: 22px; z-index: 2900; width: 360px; background: linear-gradient(160deg, #1b2f45, #0e1f31); border: 1px solid #e0463a; border-radius: 12px; padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; box-shadow: 0 16px 40px rgba(0, 0, 0, .5); color: var(--text); }
.ci-popup .ci-x { position: static; width: 26px; height: 26px; }
.ci-popup h3 { font-size: 16px; } .ci-popup p { font-size: 13px; color: #c1d6e9; } .ci-popup small { color: var(--muted); margin-left: auto; }
.ci-alarm { display: inline-flex; align-items: center; gap: 8px; color: #ff8a80; letter-spacing: .6px; font-size: 13px; }
.ci-radar { width: 470px; }
.ci-radar header small { color: var(--muted); }
.ci-radar header .ci-x { position: static; }
.ci-summary { display: flex; align-items: center; gap: 14px; } .ci-summary h2 { font-size: 20px; } .ci-summary small { color: var(--muted); }
.ci-bar { display: flex; gap: 4px; background: #0c2034; border-radius: 8px; padding: 3px; }
.ci-bar button { flex: 1; text-align: center !important; padding: 6px !important; border-radius: 6px; font-size: 13px; font-weight: 600; color: #c1d6e9; }
.ci-bar button.on { background: var(--gold) !important; color: #142738 !important; }
.ci-inbox { display: flex; flex-direction: column; gap: 6px; max-height: 44vh; overflow: auto; }
.ci-item { display: flex; align-items: center; gap: 10px; border: 1px solid #2f4a62; border-left: 3px solid #e0463a; border-radius: 8px; padding: 8px 10px; }
.ci-item.seen { border-left-color: #36506a; opacity: .75; }
.ci-msg { flex: 1; display: flex !important; flex-direction: column; gap: 2px; font-size: 13px; }
.ci-msg strong { font-size: 14px; } .ci-msg small { color: var(--muted); }
.ci-item > small { color: var(--muted); font-size: 12px; }
.ci-prefs { display: flex; gap: 12px; } .ci-prefs label { flex-direction: row !important; align-items: center; gap: 5px !important; }
.ci-desk { width: 820px; }
.ci-desktitle { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-bottom: 1px solid #2a455c; margin: -2px -4px 0; padding: 0 4px 12px; }
.ci-desktitle h2 { font-size: 21px; } .ci-desktitle .ci-x { position: static; }
.ci-deskmeta { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.ci-deskmeta small { color: var(--muted); font-size: 12px; letter-spacing: .4px; }
.ci-deskbody .ci-btn { align-self: flex-start; }
.ci-search { width: 100%; min-height: 34px; border: 1px solid #3b526b; border-radius: 7px; background: #0c2034; color: var(--text); padding: 0 10px; font-size: 13px; }
.ci-desknav { display: flex; gap: 4px; flex-wrap: wrap; border-bottom: 1px solid #2a455c; padding-bottom: 8px; }
.ci-desknav button { padding: 6px 11px !important; border-radius: 7px; font-size: 13px; font-weight: 700; color: #dbe8f4; background: #1b3550 !important; }
.ci-desknav button.on { background: var(--gold) !important; color: #142738 !important; }
.ci-deskbody { display: flex; flex-direction: column; gap: 10px; min-height: 300px; font-size: 14px; line-height: 1.45; }
.ci-deskbody h3 { font-size: 15px; }
.ci-headline { border: 1px solid #6b5a2a; border-left: 4px solid var(--gold); background: linear-gradient(120deg, #1d3550, #142638); border-radius: 9px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
.ci-headline small { color: var(--gold); font-weight: 700; letter-spacing: .4px; font-size: 11px; } .ci-headline h2 { font-size: 19px; padding: 0; } .ci-headline p { color: #c1d6e9; }
.ci-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .ci-pair section { border: 1px solid #2f4a62; border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 5px; }
.ci-pair.grid label { font-size: 12px; }
.ci-line { display: grid; grid-template-columns: 110px 1fr; gap: 2px 10px; border-bottom: 1px solid #22394d; padding: 6px 0; }
.ci-line small { color: var(--muted); grid-row: span 2; } .ci-line span { color: var(--muted); font-size: 12px; }
.ci-tree { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; } .ci-tree > small { color: var(--muted); }
.ci-port { border: 1px solid #2f4a62; border-radius: 8px; padding: 8px 10px; } .ci-port small { color: var(--muted); }
.ci-cmp { border-collapse: collapse; width: 100%; font-size: 13px; } .ci-cmp th, .ci-cmp td { border-bottom: 1px solid #2a455c; padding: 7px 8px; text-align: left; }
.ci-cmp td.diff { color: var(--gold); font-weight: 700; } .ci-cmp td.same { color: #8fe3b6; }
.ci-desk footer { border-top: 1px solid #2a455c; padding-top: 10px; } .ci-desk footer small { color: var(--muted); }

/* Short screens (1366×768): tighter hero, metrics, tiles and rows so the board still fits without scrolling. */
.ci.compact { gap: 6px; }
.ci.compact .ci-hero { padding: 4px 14px; } .ci.compact .ci-hero-text h1 { font-size: 21px; } .ci.compact .ci-hero-ico :deep(svg) { width: 28px; height: 28px; }
.ci.compact .ci-links { gap: 14px; } .ci.compact .ci-links button { font-size: 14px; } .ci.compact .ci-near { font-size: 12px !important; padding: 3px 7px !important; }
.ci.compact .ci-hero-text { min-width: 0; } .ci.compact .ci-hero-text small { white-space: nowrap; }
.ci.compact .ci-stat { min-height: 44px; padding: 4px 12px !important; } .ci.compact .ci-stat b { font-size: 21px; } .ci.compact .ci-stat > span { font-size: 12.5px; letter-spacing: -.2px; } .ci.compact .ci-stat { gap: 7px; padding: 4px 8px !important; } .ci.compact .ci-stat :deep(svg) { width: 24px; height: 24px; }
.ci.compact .ci-head { min-height: 30px; padding: 4px 10px; }
.ci.compact .ci-tiles { gap: 6px; padding: 6px; }
.ci.compact .ci-tile { padding: 3px 8px !important; }
.ci.compact .ci-tile span { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 13px; }
.ci.compact .ci-tile .ci-badge { vertical-align: -4px; margin-right: 5px; }
.ci.compact .ci-tile b { font-size: 19px; }
.ci.compact .ci-l6 { height: 40px; font-size: 13px; } .ci.compact .ci-l6.hdr { height: 28px; } .ci.compact .ci-l6 small { margin-top: 0; font-size: 11px; }
.ci.compact .ci-prio-row { font-size: 13.5px; min-height: 23px; }
.ci.compact .ci-tabstats .ci-tstat { padding: 6px 14px; } .ci.compact .ci-tstat b { font-size: 22px; }
.ci.compact .ci-r4 { height: 48px; padding: 5px 12px !important; }

@media (max-width: 1100px) {
  .ci { height: auto; }
  .ci-metrics { grid-template-columns: repeat(3, 1fr); }
  .ci-upper, .ci-lower, .ci-split { grid-template-columns: 1fr; }
  .ci-links { flex-wrap: wrap; gap: 10px; }
  .ci-tiles { grid-auto-rows: 74px; }
  /* Narrow screens: the page scrolls, so the map keeps a fixed size and Priority counties is only as tall as its rows. */
  .ci { padding-bottom: 96px; }
  .ci-left { grid-template-rows: auto auto; align-items: start; }
  .ci-prio-row { min-height: 44px; }
  .ci-cover { height: 260px; }
  .ci-cover .ci-fl { flex: 1; min-height: 0; }
}
@media (max-width: 820px) {
  .ci-hero { flex-wrap: wrap; row-gap: 8px; padding: 12px 14px; }
  .ci-hero-text { flex: 1 1 auto; min-width: 0; }
  .ci-links { order: 3; flex: 1 0 100%; margin-left: 0; justify-content: flex-start; }
  .ci-hero-text h1 { font-size: 23px; }
  .ci-metrics { grid-template-columns: repeat(2, 1fr); }
  .ci-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }
}
@media (max-width: 560px) {
  .ci-hero-ico { display: none; }
  .ci-left { grid-template-columns: 1fr; }
  .ci-tools { grid-column: auto; flex-wrap: wrap; }
  .ci-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
}

/* Light mode: the same layout on white panels (dark mode keeps the kit's navy board). */
:global(html:not(.ww-app-theme-dark) .ci) { --text: #10263b; --muted: #5b7186; --line: #d3dee9; --gold: #b07d12; color: var(--text); }
:global(html:not(.ww-app-theme-dark) .ci-panel) { background: #fff; border-color: #d3dee9; box-shadow: 0 1px 3px rgba(16, 38, 59, .06); }
:global(html:not(.ww-app-theme-dark) .ci-head) { border-bottom-color: #e3eaf1; }
:global(html:not(.ww-app-theme-dark) .ci-head h2 svg), :global(html:not(.ww-app-theme-dark) .ci-hero-ico svg), :global(html:not(.ww-app-theme-dark) .ci-tstat svg) { color: #c99520; }
:global(html:not(.ww-app-theme-dark) .ci-hero) { background: linear-gradient(107deg, #fdf3d8, #fff 48%, #eef4fa); }
:global(html:not(.ww-app-theme-dark) .ci-hero-text small), :global(html:not(.ww-app-theme-dark) .ci-tabhead small), :global(html:not(.ww-app-theme-dark) .ci-cover small), :global(html:not(.ww-app-theme-dark) .ci-pager) { color: #5b7186; }
:global(html:not(.ww-app-theme-dark) .ci-links button) { color: #10263b; } :global(html:not(.ww-app-theme-dark) .ci-links button:hover) { color: #b07d12; }
:global(html:not(.ww-app-theme-dark) .ci-near) { color: #8a5a00 !important; border-color: #ecd28f !important; background: #fff8e6 !important; }
:global(html:not(.ww-app-theme-dark) .ci-radar-btn) { background: #eefaf6 !important; border-color: #9fd9c4 !important; color: #10263b; }
:global(html:not(.ww-app-theme-dark) .ci-stat) { background: linear-gradient(135deg, #f4f8fc, #fff) !important; }
:global(html:not(.ww-app-theme-dark) .ci-stat:nth-child(3)), :global(html:not(.ww-app-theme-dark) .ci-stat:nth-child(4)) { background: linear-gradient(125deg, #eaf3fb, #fff) !important; }
:global(html:not(.ww-app-theme-dark) .ci-stat b) { color: #10263b; } :global(html:not(.ww-app-theme-dark) .ci-stat > span) { color: #3c5268; }
:global(html:not(.ww-app-theme-dark) .ci-stat svg) { color: #c99520; } :global(html:not(.ww-app-theme-dark) .ci-stat:nth-child(2) svg) { color: #2f7fc1; } :global(html:not(.ww-app-theme-dark) .ci-stat:nth-child(5) svg) { color: #d07a12; } :global(html:not(.ww-app-theme-dark) .ci-stat:nth-child(6) svg) { color: #cf4a36; }
:global(html:not(.ww-app-theme-dark) .ci-prio-row:first-of-type small) { color: #a06d00; }
:global(html:not(.ww-app-theme-dark) .ci-prio-row) { border-bottom-color: #e3eaf1 !important; } :global(html:not(.ww-app-theme-dark) .ci-prio-row.on) { background: #fff6dd !important; }
:global(html:not(.ww-app-theme-dark) .ci-prio-row em) { border-color: #c9d6e2; color: #5b7186; } :global(html:not(.ww-app-theme-dark) .ci-prio-row em.gold) { background: #f5ca62; border-color: #f5ca62; color: #3b2a00; }
:global(html:not(.ww-app-theme-dark) .ci-fl path) { fill: #cddcee; stroke: #fff; } :global(html:not(.ww-app-theme-dark) .ci-fl path.blue) { fill: #5b8fd6; }
:global(html:not(.ww-app-theme-dark) .ci-fl path.gold) { fill: #f2c457; stroke: #b98a1e; } :global(html:not(.ww-app-theme-dark) .ci-fl path.sel) { fill: #ffd76e; stroke: #7a5a10; }
:global(html:not(.ww-app-theme-dark) .ci-head select), :global(html:not(.ww-app-theme-dark) .ci-tools select), :global(html:not(.ww-app-theme-dark) .ci-filters select),
:global(html:not(.ww-app-theme-dark) .ci-btn:not(.gold)) { background: #fff !important; color: #10263b !important; border-color: #c3d0dc !important; }
:global(html:not(.ww-app-theme-dark) .ci-btn:not(.gold):hover) { background: #f1f5f9 !important; }
:global(html:not(.ww-app-theme-dark) .ci-link) { color: #1d6fb8 !important; } :global(html:not(.ww-app-theme-dark) .ci-cats .ci-head .ci-link) { color: #3c5268 !important; }
:global(html:not(.ww-app-theme-dark) .ci-tile) { background: linear-gradient(130deg, #f4f8fc, #e9f1f9) !important; border-color: #cddbea !important; color: #10263b; }
:global(html:not(.ww-app-theme-dark) .ci-tile small) { color: #5b7186; } :global(html:not(.ww-app-theme-dark) .ci-tile.off b) { color: #9aabbb; }
:global(html:not(.ww-app-theme-dark) .ci-tile.sel), :global(html:not(.ww-app-theme-dark) .ci-tile:hover) { background: #fff6dd !important; box-shadow: inset 0 0 0 1px #e0b347; }
:global(html:not(.ww-app-theme-dark) .ci-tile.hot) { background: #fff1f0 !important; border-color: #f0b8b3 !important; } :global(html:not(.ww-app-theme-dark) .ci-tile small.red) { color: #c0392b; }
:global(html:not(.ww-app-theme-dark) .ci-pager) { border-top-color: #e3eaf1; }
:global(html:not(.ww-app-theme-dark) .ci-sale) { border-bottom-color: #e3eaf1 !important; } :global(html:not(.ww-app-theme-dark) .ci-sale:hover), :global(html:not(.ww-app-theme-dark) .ci-cal-row:hover) { background: #f6f9fc; }
:global(html:not(.ww-app-theme-dark) .ci-sale .ci-date), :global(html:not(.ww-app-theme-dark) .ci-cal-row .ci-date) { color: #b07d12; }
:global(html:not(.ww-app-theme-dark) .ci-sale em) { color: #1e7b45; } :global(html:not(.ww-app-theme-dark) .ci-sale em.moved), :global(html:not(.ww-app-theme-dark) .ci-cal-row em.moved) { color: #a15c00; }
:global(html:not(.ww-app-theme-dark) .ci-sale.moved) { background: linear-gradient(90deg, #fff1f0, transparent); }
:global(html:not(.ww-app-theme-dark) .ci-tabs) { border-bottom-color: #d3dee9; } :global(html:not(.ww-app-theme-dark) .ci-tabs button) { color: #3c5268; }
:global(html:not(.ww-app-theme-dark) .ci-tstat small) { color: #5b7186; } :global(html:not(.ww-app-theme-dark) .ci-tstat.gold) { border-color: #e0b347; } :global(html:not(.ww-app-theme-dark) .ci-tstat.green) { background: #f0faf4; border-color: #9fd3b5; }
:global(html:not(.ww-app-theme-dark) .ci-chip) { color: #3c5268; } :global(html:not(.ww-app-theme-dark) .ci-chip.on) { background: #e6edf4 !important; color: #10263b; } :global(html:not(.ww-app-theme-dark) .ci-link.right) { color: #10263b !important; }
:global(html:not(.ww-app-theme-dark) .ci-table .ci-head) { background: #fff; color: #10263b; }
:global(html:not(.ww-app-theme-dark) .ci-eventdate), :global(html:not(.ww-app-theme-dark) .ci-headline) { background: #fff8e6; border-color: #ecd28f; } :global(html:not(.ww-app-theme-dark) .ci-eventdate b) { color: #8a5a00; }
:global(html:not(.ww-app-theme-dark) .ci-headline p) { color: #3c5268; }
:global(html:not(.ww-app-theme-dark) .ci-headline) { background: #fff8e6 !important; border-left-color: #d9a520 !important; }
:global(html:not(.ww-app-theme-dark) .ci-desktitle) { border-color: #e3eaf1; } :global(html:not(.ww-app-theme-dark) .ci-desknav button) { background: #eef3f8 !important; }
:global(html:not(.ww-app-theme-dark) .ci-search) { background: #fff; border-color: #c9d6e2; color: #10263b; }
:global(html:not(.ww-app-theme-dark) .ci-trail) { border-left-color: #d3dee9; } :global(html:not(.ww-app-theme-dark) .ci-trail li::before) { background: #e0b347; }
:global(html:not(.ww-app-theme-dark) .ci-tl-foot), :global(html:not(.ww-app-theme-dark) .ci-desknav), :global(html:not(.ww-app-theme-dark) .ci-desk footer) { border-color: #e3eaf1; }
:global(html:not(.ww-app-theme-dark) .ci-tl-foot a), :global(html:not(.ww-app-theme-dark) .ci-drawer a), :global(html:not(.ww-app-theme-dark) .ci-deskbody a), :global(html:not(.ww-app-theme-dark) .ci-src a) { color: #1d6fb8; }
:global(html:not(.ww-app-theme-dark) .ci-cal-row), :global(html:not(.ww-app-theme-dark) .ci-maprow), :global(html:not(.ww-app-theme-dark) .ci-src), :global(html:not(.ww-app-theme-dark) .ci-line),
:global(html:not(.ww-app-theme-dark) .ci-cmp th), :global(html:not(.ww-app-theme-dark) .ci-cmp td) { border-bottom-color: #e3eaf1 !important; }
:global(html:not(.ww-app-theme-dark) .ci-maprow.on), :global(html:not(.ww-app-theme-dark) .ci-maprow:hover) { color: #b07d12; }
:global(html:not(.ww-app-theme-dark) .ci-drawer), :global(html:not(.ww-app-theme-dark) .ci-modal), :global(html:not(.ww-app-theme-dark) .ci-popup) { background: #fff; border-color: #d3dee9; color: #10263b; }
:global(html:not(.ww-app-theme-dark) .ci-popup) { border-color: #f0b8b3; } :global(html:not(.ww-app-theme-dark) .ci-popup p) { color: #3c5268; }
:global(html:not(.ww-app-theme-dark) .ci-drawer h3), :global(html:not(.ww-app-theme-dark) .ci-drawer label), :global(html:not(.ww-app-theme-dark) .ci-modal label) { color: #3c5268; }
:global(html:not(.ww-app-theme-dark) .ci-drawer input), :global(html:not(.ww-app-theme-dark) .ci-drawer select), :global(html:not(.ww-app-theme-dark) .ci-drawer textarea),
:global(html:not(.ww-app-theme-dark) .ci-modal input[type=number]) { background: #f7fafc; border-color: #c3d0dc; color: #10263b; }
:global(html:not(.ww-app-theme-dark) .ci-salebox), :global(html:not(.ww-app-theme-dark) .ci-pair section), :global(html:not(.ww-app-theme-dark) .ci-port), :global(html:not(.ww-app-theme-dark) .ci-catgrid section),
:global(html:not(.ww-app-theme-dark) .ci-item) { border-color: #dfe7ef; }
:global(html:not(.ww-app-theme-dark) .ci-item) { border-left-color: #e0463a; } :global(html:not(.ww-app-theme-dark) .ci-item.seen) { border-left-color: #c3d0dc; }
:global(html:not(.ww-app-theme-dark) .ci-x) { color: #3c5268 !important; } :global(html:not(.ww-app-theme-dark) .ci-x:hover) { background: #eef3f8 !important; }
:global(html:not(.ww-app-theme-dark) .ci-bar) { background: #eef3f8; } :global(html:not(.ww-app-theme-dark) .ci-bar button), :global(html:not(.ww-app-theme-dark) .ci-desknav button) { color: #3c5268; }
:global(html:not(.ww-app-theme-dark) .ci-bar button.on), :global(html:not(.ww-app-theme-dark) .ci-desknav button.on) { background: #f5ca62 !important; color: #3b2a00 !important; }
:global(html:not(.ww-app-theme-dark) .ci-cmp td.diff) { color: #a15c00; } :global(html:not(.ww-app-theme-dark) .ci-cmp td.same) { color: #1e7b45; }
:global(html:not(.ww-app-theme-dark) .ci-note) { color: #1e7b45; } :global(html:not(.ww-app-theme-dark) .ci-note.bad), :global(html:not(.ww-app-theme-dark) .ci-err) { color: #b3261e; }
:global(html:not(.ww-app-theme-dark) .ci-shade) { background: rgba(16, 38, 59, .35); }
</style>
