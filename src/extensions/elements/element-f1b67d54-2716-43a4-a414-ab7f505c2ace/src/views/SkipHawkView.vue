<template>
  <div ref="root" class="sh" :class="{ paper: !navy, wide: wide, phone: phone, full: isFull }">
   <div class="sh-page">
    <div class="sh-strip">
      <b class="sh-motto">Decode the pattern. &nbsp;Deliver the advantage.</b>
      <strong class="sh-pillars">ACQUIRE · ANALYZE · WORK · CONTROL · EXIT</strong>
      <span class="sh-live"><i></i>LIVE DATA</span>
      <button class="sh-short sh-tourbtn" @click="startTour"><HhIcon name="play" :size="13" /><span>Team tour</span></button>
      <button class="sh-short" @click="toggleNavy">{{ navy ? 'White view' : 'Navy view' }}</button>
      <button v-if="canFull" class="sh-short sh-fullbtn" @click="toggleFull"><HhIcon :name="isFull ? 'minimize' : 'maximize'" :size="13" /><span>{{ isFull ? 'Exit full screen' : 'Full screen' }}</span></button>
    </div>

    <div class="sh-shell">
      <aside v-if="wide" class="sh-aside" aria-label="Skip Hawk menu">
        <template v-for="g in NAV" :key="g.h">
          <h5>{{ g.h }}</h5>
          <button v-for="it in g.items" :key="it.t" class="sh-item" :class="{ on: it.k === 'home' }" @click="nav(it.k)"><HhIcon :name="it.i" :size="16" />{{ it.t }}</button>
        </template>
        <div class="sh-rail">HushHawk Nexus<br>Live records · {{ countyLabel }}</div>
      </aside>

      <main class="sh-main">
        <div class="sh-title">
          <button v-if="!wide" class="sh-menu" aria-label="Open the Skip Hawk menu" @click="open('menu')"><HhIcon name="menu" :size="20" /></button>
          <h1>Skip <span>Hawk</span></h1>
          <div class="sh-sub">Identity &amp; relationship research</div>
          <button class="sh-field sh-searchbar" :class="{ tour: tourKey === 'search' }" @click="openList('search')"><HhIcon name="search" :size="19" /><span class="sh-ell">Search a property, owner, phone, email or parcel ID</span><small>{{ isMac ? '⌘ K' : 'Ctrl K' }}</small></button>
          <button class="sh-zip" @click="open('zip')">{{ zip }}<HhIcon name="chevronDown" :size="14" /></button>
          <button class="sh-primary sh-queuebtn" @click="openQueue">Trace queue{{ queueCount ? ' ' + queueCount : '' }} →</button>
        </div>

        <div class="sh-kpis" :class="{ tour: tourKey === 'kpis' }">
          <button v-for="(m, n) in metrics" :key="m.t" class="sh-kpi" :style="{ '--accent': m.c }" @click="m.go()">
            <i><HhIcon :name="m.i" :size="26" /></i>
            <div><label>{{ m.t }}</label><span class="sh-short-label">{{ m.s2 }}</span><b>{{ summary ? num(m.n) : '—' }}</b><small>{{ m.s }}</small></div>
          </button>
        </div>

        <div v-if="loadError" class="sh-error"><HhIcon name="alert" :size="18" />{{ loadError }} <button @click="boot">Try again</button></div>

        <div class="sh-body" :class="{ lookup: reverseView }">
          <!-- Property file -->
          <section class="sh-panel sh-prop" :class="{ tour: tourKey === 'file' }">
            <div class="sh-h"><HhIcon name="home" :size="20" />Property file<button class="sh-link end" @click="open('file')">Open property ↗</button></div>
            <template v-if="file">
              <button class="sh-house" @click="open('file')">
                <span class="sh-house-ico"><HhIcon name="home" :size="46" /></span>
                <b>{{ file.street }}</b><span>{{ file.city }}, FL {{ file.zip }}</span>
              </button>
              <div class="sh-pad">
                <div class="sh-row"><small>Parcel ID</small><button class="sh-link end" @click="open('file')">{{ file.parcel }}</button></div>
                <button class="sh-owner" @click="open('person', { key: owner.key })">
                  <span class="sh-av gold">{{ initials(owner.name) }}</span>
                  <span class="sh-fl"><b class="sh-ell">{{ owner.name }}</b><small>{{ owner.company ? 'Company on deed' : owner.estate ? 'Estate on deed' : 'Owner on deed' }}</small></span>
                  <span class="sh-badge">Verified</span>
                </button>
                <button v-for="k in ['Phone', 'Email']" :key="k" class="sh-line" @click="firstContact(owner, k) ? open('channel', { key: owner.key, c: firstContact(owner, k) }) : open('attach', { key: owner.key, kind: k })">
                  <HhIcon :name="k === 'Phone' ? 'phone' : 'mail'" :size="18" /><span class="sh-ell" :class="{ dim: !firstContact(owner, k) }">{{ firstContact(owner, k)?.value || 'Add ' + k.toLowerCase() }}</span>
                </button>
                <div class="sh-row sh-radar-h"><button class="sh-gold-link" @click="open('radar')"><HhIcon name="activity" :size="18" />Hawk Radar</button><span class="sh-badge alert end">{{ file.sellerSignals }} signal{{ file.sellerSignals === 1 ? '' : 's' }}</span></div>
                <button v-for="(s, n) in file.signals.slice(0, 3)" :key="s.code" class="sh-line sh-sig" @click="open('signal', { s })">
                  <span><i class="sh-dot" :class="dotClass(s, n)"></i>{{ s.label }}</span><small class="end" :class="{ red: n === 0 && s.seller }">{{ s.date ? shortDate(s.date) : 'Roll ' + (file.facts.roll || '') }}</small>
                </button>
                <p v-if="!file.signals.length" class="sh-p">No signals on file.</p>
              </div>
            </template>
            <div v-else class="sh-pad"><p class="sh-p">{{ loading ? 'Loading the property file…' : 'Search for a property to open its file.' }}</p></div>
          </section>

          <!-- Owner & family connections -->
          <section class="sh-panel sh-net" :class="{ tour: tourKey === 'tree' }">
            <div class="sh-h"><HhIcon name="users" :size="20" />Owner &amp; family connections<small class="end sh-count">{{ connCount }} connection{{ connCount === 1 ? '' : 's' }}</small><button class="sh-graphbtn sh-gallerybtn" @click="open('gallery')">Tree gallery</button><button class="sh-link" @click="tree = !tree">{{ tree ? 'List view' : 'Map view' }}</button></div>
            <div v-if="tree" ref="canvas" class="sh-canvas" :style="{ height: 454 * treeZ + 'px' }">
              <div class="sh-graph" :class="[scene >= 0 ? 'woodland' : 'night', multi ? 'branch' : 'solo']" :style="{ transform: `scale(${treeZ})`, '--tree': scene >= 0 ? `url(${SCENES[scene].src})` : 'none' }">
                <svg viewBox="0 0 810 454" fill="none" stroke-width="2.4" aria-hidden="true">
                  <path v-for="l in layout.lines" :key="l.key" :d="l.d" :class="{ pend: l.pending }" />
                </svg>
                <button v-for="x in layout.nodes" :key="x.key" class="sh-node" :class="{ root: x.key === file?.ownerKey, maybe: x.status === 'Pending', focused: !reverseView && focusKey === x.key }" :style="{ left: x.x + 'px', top: x.y + 'px' }" @click="focus(x.key)">
                  <span class="sh-av">{{ initials(x.name) }}</span><span class="sh-nt"><b>{{ x.name }}</b><small>{{ x.role }}{{ x.key !== file?.ownerKey && multi ? ' · L' + x.level : '' }}</small></span>
                </button>
                <button class="sh-graphbtn sh-expand" @click="open('network')">Expand ↗</button>
                <div class="sh-legend"><span><i class="sh-dot doc"></i>Documented</span><span><i class="sh-dot maybe"></i>Possible link</span><span><i class="sh-dot own"></i>Owner</span><button v-if="layout.more" class="sh-graphbtn" @click="open('network')">+{{ layout.more }} more</button></div>
                <p v-if="file && visiblePeople.length === 1" class="sh-solo-note">Only the deed owner is on file. Add a relative from a source you can verify.</p>
              </div>
            </div>
            <div v-else class="sh-maplist">
              <button v-for="x in visiblePeople" :key="x.key" class="sh-clickrow" @click="focus(x.key)"><span class="sh-av" :class="{ gold: x.key === file?.ownerKey }">{{ initials(x.name) }}</span><span class="sh-fl"><b>{{ x.name }}</b><small>{{ x.role }} · {{ x.source }}</small></span><span class="sh-pill">{{ x.status }}</span><span class="sh-chev">›</span></button>
            </div>
            <div class="sh-proof">
              <div class="sh-row"><b class="sh-gold">Relationship review</b><small class="end">{{ docCount }} documented · {{ pendingHere.length }} pending</small></div>
              <p class="sh-p">{{ reviewText }}</p>
              <div class="sh-row"><button class="sh-link" @click="open('add')">＋ Add connection</button><button class="sh-btn end" @click="pendingHere.length ? open('reviews') : open('network')">{{ pendingHere.length ? 'Review evidence →' : 'Explore network →' }}</button></div>
            </div>
          </section>

          <!-- Person record / Reverse Skip -->
          <section class="sh-panel sh-person" :class="{ tour: tourKey === 'person' || tourKey === 'reverse' }">
            <div class="sh-h sh-switcher">
              <button :class="{ chosen: !reverseView }" @click="reverseView = false"><HhIcon name="user" :size="18" />Person record</button>
              <button :class="{ chosen: reverseView }" @click="reverseView = true"><HhIcon name="search" :size="18" />Reverse Skip</button>
            </div>
            <div v-if="!reverseView && sel" class="sh-pad sh-inspect">
              <div class="sh-row sh-who"><span class="sh-av" :class="{ gold: sel.key === file.ownerKey }">{{ initials(sel.name) }}</span><span class="sh-fl"><b class="sh-ell">{{ sel.name }}</b><small>{{ sel.role }} · {{ sel.status }}</small></span><button class="sh-link" @click="open('identity', { key: sel.key })">Identity history ↗</button></div>
              <div class="sh-mailcard" :class="{ empty: !sel.mailing }">
                <div class="sh-row"><span class="sh-tiny">Mailing address</span><small class="end sh-sel">{{ sel.mailing ? (sel.mailing.auto ? 'From the roll' : 'Selected') : 'None' }}</small></div>
                <template v-if="sel.mailing">
                  <b class="sh-mail-street">{{ sel.mailing.street }}</b><b class="sh-mail-city">{{ sel.mailing.city }}</b>
                  <small>{{ sel.addresses.length }} source{{ sel.addresses.length === 1 ? '' : 's' }}{{ sel.addresses[0]?.date ? ' · ' + sel.addresses[0].date : '' }}</small>
                </template>
                <p v-else class="sh-p">No mailing address on file for this person.</p>
                <div class="sh-row"><button class="sh-link" @click="open('address', { key: sel.key })">Address history ↗</button><button v-if="sel.mailing" class="sh-link end" @click="copyAddress(sel)">Copy address</button></div>
              </div>
              <div class="sh-resi"><small>Reported residence</small><b>{{ sel.key === 'owner' ? (file.residence || 'Not reported · no homestead exemption here') : 'Not on file' }}</b></div>
              <button v-for="c in liveContacts(sel).slice(0, 3)" :key="c.kind + c.value" class="sh-crow" @click="open('channel', { key: sel.key, c })">
                <HhIcon :name="kindIcon(c.kind)" :size="18" /><span class="sh-fl"><small>{{ c.kind }} · {{ c.source }}</small><b class="sh-ell">{{ c.value }}</b></span><span class="sh-link">Inspect ↗</span>
              </button>
              <button v-if="!liveContacts(sel).length" class="sh-crow" @click="open('attach', { key: sel.key })"><HhIcon name="phone" :size="18" /><span class="sh-fl"><small>No phone or email on file</small><b>Add an identifier</b></span><span class="sh-link">Add ↗</span></button>
              <div class="sh-row sh-evrow"><button class="sh-link" @click="open('proof', { key: sel.key })">Relationship evidence ↗</button><button class="sh-link end" @click="open('path', { to: sel.key })">Find path</button></div>
              <div class="sh-row sh-actions2"><button class="sh-btn" @click="open('compare', { key: sel.key })">Compare sources</button><button class="sh-primary" @click="open('story')">Connection story →</button></div>
            </div>
            <div v-else-if="reverseView" class="sh-pad sh-reverse">
              <div class="sh-tabs"><button v-for="(t, n) in RTABS" :key="t" :class="{ active: rmode === n }" @click="rmode = n; rresult = null">{{ t }}</button></div>
              <span class="sh-tiny">{{ ['Social profile URL', 'Phone number', 'Email address', 'Website URL'][rmode] }}</span>
              <input v-model="rform[RKEYS[rmode]]" class="sh-input" :aria-label="RTABS[rmode]" :placeholder="['facebook.com/…', '(904) 555-0101', 'name@example.com', 'example.com'][rmode]" @keydown.enter="runReverse" />
              <template v-if="rmode === 0"><span class="sh-tiny">Profile name</span><div class="sh-row sh-two"><input v-model="rform.first" class="sh-input" aria-label="First name" placeholder="First name" @keydown.enter="runReverse" /><input v-model="rform.last" class="sh-input" aria-label="Last name" placeholder="Last name" @keydown.enter="runReverse" /></div></template>
              <div class="sh-row"><small>{{ rmode ? 'Search linked records' : 'No phone or email required' }}</small><button class="sh-link end" @click="tryExample">Try example</button></div>
              <button class="sh-primary sh-wide" :disabled="busy" @click="runReverse"><HhIcon name="search" :size="18" />{{ busy ? 'Searching…' : 'Run Reverse Skip' }}</button>
              <div v-if="rresult" class="sh-result">
                <div class="sh-row"><b>{{ rresult.length ? rresult.length + ' match' + (rresult.length === 1 ? '' : 'es') : 'No matches' }}</b><button class="sh-link end" @click="open('guide')">How it works</button></div>
                <p v-if="!rresult.length" class="sh-p">Nothing in our records has this identifier. Try a phone or email, or the full name with a profile.</p>
                <button v-for="(m, n) in rresult.slice(0, 5)" :key="n" class="sh-clickrow" @click="openMatch(m)"><HhIcon name="user" :size="18" /><span class="sh-fl"><b>{{ m.name || m.owner || 'Person in file' }}</b><small>{{ m.street || 'No property linked' }} · {{ m.match }}</small></span><span class="sh-pill">{{ m.exact ? 'Identifier' : 'Name only' }}</span></button>
                <button v-if="rresult.length > 5" class="sh-link" @click="open('candidates')">See all {{ rresult.length }} →</button>
              </div>
            </div>
            <div v-else class="sh-pad"><p class="sh-p">Select a person on the map.</p></div>
          </section>
        </div>

        <footer class="sh-panel sh-foot">
          <button class="sh-svc-title" @click="open('sources')"><b class="sh-gold">HushHawk</b><small>Connection details ↗</small></button>
          <button v-for="d in DEST" :key="d.k" class="sh-svc" @click="dest(d.k)"><HhIcon :name="d.i" :size="28" /><span><b>{{ d.t }}</b><small>{{ d.s }}</small></span></button>
        </footer>
      </main>
    </div>
   </div>

    <!-- Dialogs -->
    <div v-if="dlg" class="sh-backdrop" @click.self="close">
      <div class="sh-dialog" :class="{ wider: ['network', 'gallery', 'story', 'compare'].includes(dlg.t) }" role="dialog" aria-modal="true" :aria-label="dlgTitle">
        <div class="sh-h sh-dh"><button v-if="stack.length" class="sh-icon" aria-label="Back" @click="back"><HhIcon name="chevronRight" class="flip" :size="18" /></button><h2>{{ dlgTitle }}</h2><button class="sh-icon end" aria-label="Close" @click="close"><HhIcon name="x" :size="18" /></button></div>
        <div class="sh-content">
          <!-- menu -->
          <template v-if="dlg.t === 'menu'">
            <button class="sh-btn sh-wide" @click="close(); startTour()"><HhIcon name="play" :size="14" />Team walkthrough</button>
            <template v-for="g in NAV" :key="g.h"><h5 class="sh-navh">{{ g.h }}</h5><button v-for="it in g.items" :key="it.t" class="sh-item" @click="nav(it.k)"><HhIcon :name="it.i" :size="16" />{{ it.t }}</button></template>
            <div class="sh-actions"><button class="sh-btn" @click="toggleNavy">{{ navy ? 'White view' : 'Navy view' }}</button></div>
          </template>

          <!-- property and people lists -->
          <template v-else-if="dlg.t === 'list'">
            <div class="sh-row sh-searchrow"><input ref="listInput" v-model="list.q" class="sh-input sh-fl" aria-label="Search" :placeholder="list.kind === 'people' ? 'Search by name or street' : 'Search by street, owner, ZIP or parcel'" @keydown.enter="loadList(0)" /><button class="sh-primary" @click="loadList(0)">Search</button></div>
            <div class="sh-row sh-pager-row"><small>{{ list.loading ? 'Loading…' : list.total ? `${num(list.page * list.size + 1)}–${num(list.page * list.size + list.rows.length)} of ${num(list.total)}${list.more ? '+' : ''}` : 'No results' }}</small>
              <span class="end sh-pager"><button :disabled="list.page === 0 || list.loading" aria-label="Previous page" @click="loadList(list.page - 1)"><HhIcon name="chevronRight" class="flip" :size="16" /></button><button :disabled="(list.page + 1) * list.size >= list.total || list.loading" aria-label="Next page" @click="loadList(list.page + 1)"><HhIcon name="chevronRight" :size="16" /></button></span></div>
            <template v-if="list.kind === 'people'">
              <button v-for="r in list.rows" :key="r.name + r.parcel + r.key" class="sh-clickrow" :disabled="!r.parcel" @click="openFile(r.county, r.parcel, r.key)"><span class="sh-av">{{ initials(r.name) }}</span><span class="sh-fl"><b>{{ r.name }}</b><small>{{ r.role }} · {{ r.street || 'No property linked' }}{{ r.phone ? ' · phone' : '' }}{{ r.email ? ' · email' : '' }}</small></span><span class="sh-pill">{{ r.status }}</span><span class="sh-chev">›</span></button>
            </template>
            <template v-else>
              <button v-for="r in list.rows" :key="r.county + r.parcel" class="sh-clickrow" @click="openFile(r.county, r.parcel)"><HhIcon name="home" :size="18" /><span class="sh-fl"><b>{{ r.street }}</b><small>{{ r.owner }} · {{ r.city }}, FL {{ r.zip }}</small></span><span class="sh-pill">{{ r.signals }} signal{{ r.signals === 1 ? '' : 's' }}</span><span class="sh-chev">›</span></button>
            </template>
            <p v-if="!list.loading && !list.rows.length" class="sh-p">{{ list.kind === 'traced' ? 'No property has a phone or email on file yet. Run traces from the queue or add identifiers to a person.' : list.kind === 'pending' ? 'No links are waiting for review.' : 'Nothing matches. Try the street number and name, the owner’s last name, or the parcel ID.' }}</p>
          </template>

          <template v-else-if="dlg.t === 'zip'">
            <div class="sh-summary"><b>{{ countyLabel }}, Florida</b><small>Select a ZIP to update the portfolio totals.</small></div>
            <input v-model="zipQ" class="sh-input" aria-label="Filter ZIP codes" placeholder="Filter ZIP codes" />
            <button class="sh-clickrow" @click="setZip('All ZIPs')"><HhIcon name="mapPin" :size="18" /><span class="sh-fl"><b>All ZIPs</b><small>{{ num(allTotal) }} properties</small></span><span v-if="zip === 'All ZIPs'" class="sh-pill">Selected</span></button>
            <button v-for="z in zipRows" :key="z.zip" class="sh-clickrow" @click="setZip(z.zip)"><HhIcon name="mapPin" :size="18" /><span class="sh-fl"><b>{{ z.zip }}</b><small>{{ num(z.total) }} properties</small></span><span v-if="zip === z.zip" class="sh-pill">Selected</span></button>
          </template>

          <template v-else-if="dlg.t === 'file' && file">
            <button class="sh-clickrow" @click="open('story')"><HhIcon name="user" :size="18" /><span class="sh-fl"><b>Owner connection story</b><small>{{ owner.name }}</small></span><span class="sh-pill">Open</span></button>
            <div class="sh-summary"><b>{{ file.street }}</b><small>{{ file.city }}, FL {{ file.zip }} · {{ countyShort }} County · {{ file.parcel }}</small></div>
            <div class="sh-subcard"><div class="sh-row sh-wrap"><b>{{ factLine || 'No building details on the roll' }}</b></div><p class="sh-p">Just value (county) <b class="sh-gold">{{ file.facts.value ? money(file.facts.value) : '—' }}</b></p><small>{{ file.facts.type || 'Property' }} · {{ file.traced ? 'Trace complete' : 'Awaiting trace' }}{{ file.facts.lastSaleYear ? ' · Last sale ' + file.facts.lastSaleYear + (file.facts.lastSalePrice ? ' for ' + money(file.facts.lastSalePrice) : '') : '' }}</small></div>
            <button class="sh-clickrow" @click="open('person', { key: owner.key })"><HhIcon name="user" :size="18" /><span class="sh-fl"><b>{{ owner.name }}</b><small>Recorded owner · View identifiers</small></span><span class="sh-chev">›</span></button>
            <button class="sh-clickrow" @click="open('proof', { key: owner.key })"><HhIcon name="landmark" :size="18" /><span class="sh-fl"><b>County roll entry</b><small>Ownership evidence</small></span><span class="sh-chev">›</span></button>
            <button class="sh-clickrow" @click="open('radar')"><HhIcon name="activity" :size="18" /><span class="sh-fl"><b>Property signals</b><small>{{ file.signals.length }} linked</small></span><span class="sh-chev">›</span></button>
            <button class="sh-clickrow" @click="open('notes')"><HhIcon name="message" :size="18" /><span class="sh-fl"><b>Case notes</b><small>{{ file.notes.length }} saved</small></span><span class="sh-chev">›</span></button>
            <div class="sh-actions"><button class="sh-primary" :disabled="busy || (file.queued && !file.queued.done_at)" @click="queueCurrent">{{ file.queued && !file.queued.done_at ? 'In trace queue' : 'Add to trace queue' }}</button><button class="sh-btn" @click="open('network')">View people</button><button class="sh-btn" @click="exportCase">Export case</button><button v-if="file.propertyId" class="sh-btn" @click="go('/properties?view=call&property=' + file.propertyId)">Property desk ↗</button></div>
          </template>

          <template v-else-if="dlg.t === 'network' && file">
            <div class="sh-summary"><b>{{ owner.name }}</b><small>{{ file.street }} · {{ file.parcel }}</small></div>
            <div class="sh-actions"><button class="sh-primary" @click="open('add')">＋ Add connection</button><button class="sh-btn" @click="open('reviews')">Review pending</button><button class="sh-btn" @click="open('path', {})">Find a connection</button></div>
            <div class="sh-netgrid">
              <div ref="mapframe" class="sh-mapframe" :style="{ height: 454 * mapZ + 'px' }">
                <div class="sh-graph" :class="[scene >= 0 ? 'woodland' : 'night', multi ? 'branch' : 'solo']" :style="{ transform: `scale(${mapZ})`, '--tree': scene >= 0 ? `url(${SCENES[scene].src})` : 'none' }">
                  <svg viewBox="0 0 810 454" fill="none" stroke-width="2.4" aria-hidden="true"><path v-for="l in layout.lines" :key="l.key" :d="l.d" :class="{ pend: l.pending }" /></svg>
                  <button v-for="x in layout.nodes" :key="x.key" class="sh-node" :class="{ root: x.key === file.ownerKey, maybe: x.status === 'Pending' }" :style="{ left: x.x + 'px', top: x.y + 'px' }" @click="open('person', { key: x.key })"><span class="sh-av">{{ initials(x.name) }}</span><span class="sh-nt"><b>{{ x.name }}</b><small>{{ x.role }}</small></span></button>
                </div>
              </div>
              <div class="sh-netbox"><button v-for="x in file.people" :key="x.key" class="sh-clickrow" @click="open('person', { key: x.key })"><span class="sh-av">{{ initials(x.name) }}</span><span class="sh-fl"><b>{{ x.name }}</b><small>{{ x.role }} · {{ x.source }}</small></span><span class="sh-pill">{{ x.status }}</span></button></div>
            </div>
            <small>Select a person to review their sources and contact points. The map shows up to nine people. All records appear in the list.</small>
          </template>

          <template v-else-if="dlg.t === 'path' && file">
            <div class="sh-summary"><b>{{ file.street }}</b><small>Select a person to see how they connect to the owner in this file.</small></div>
            <label>Person</label>
            <select v-model="pathTo" class="sh-input"><option v-for="x in visiblePeople.filter(y => y.key !== file.ownerKey)" :key="x.key" :value="x.key">{{ x.name }} · {{ x.role }}</option></select>
            <div v-if="pathSteps.length" class="sh-steps">
              <div v-for="(s, n) in pathSteps" :key="s.key" class="sh-step" :class="{ open: s.status !== 'Documented' }"><span class="sh-av">{{ initials(s.name) }}</span><span class="sh-fl"><b>{{ s.name }}</b><small>{{ n ? s.role + ' · ' : 'Owner · ' }}{{ s.status }}</small></span><button v-if="n" class="sh-link" @click="open('proof', { key: s.key })">Evidence ↗</button></div>
              <p class="sh-p">{{ pathNote }}</p>
            </div>
            <p v-else class="sh-p">Add a connection first. Only the owner is in this file.</p>
          </template>

          <template v-else-if="dlg.t === 'person' && dperson">
            <div class="sh-profile"><span class="sh-av big" :class="{ gold: dperson.key === file.ownerKey }">{{ initials(dperson.name) }}</span><div class="sh-fl"><b>{{ dperson.name }}</b><small>{{ dperson.role }} · {{ dperson.status }} · {{ dperson.source }}</small></div></div>
            <h3>Identifiers</h3>
            <button v-for="c in dperson.contacts" :key="c.kind + c.value" class="sh-clickrow" @click="open('channel', { key: dperson.key, c })"><HhIcon :name="kindIcon(c.kind)" :size="18" /><span class="sh-fl"><b>{{ c.value }}</b><small>{{ c.kind }} · {{ c.source }} · {{ c.state }} · {{ c.seen }}</small></span><span class="sh-chev">›</span></button>
            <p v-if="!dperson.contacts.length" class="sh-p">No phone, email or profile on file.</p>
            <h3>Mailing</h3>
            <button class="sh-clickrow" @click="open('address', { key: dperson.key })"><HhIcon name="mapPin" :size="18" /><span class="sh-fl"><b>{{ dperson.mailing ? dperson.mailing.street : 'No address on file' }}</b><small>{{ dperson.mailing ? dperson.mailing.city + ' · ' + dperson.mailing.source : 'Add one from a source you can check' }}</small></span><span class="sh-chev">›</span></button>
            <div class="sh-actions"><button class="sh-primary" @click="open('attach', { key: dperson.key })">＋ Add identifier</button><button class="sh-btn" @click="open('proof', { key: dperson.key })">Evidence</button><button class="sh-btn" @click="open('compare', { key: dperson.key })">Compare sources</button><button class="sh-btn" @click="focus(dperson.key); close()">Show on map</button></div>
          </template>

          <template v-else-if="dlg.t === 'proof' && dperson">
            <div class="sh-summary"><b>{{ dperson.name }}</b><small>{{ dperson.role }} · {{ file.street }}</small></div>
            <div class="sh-subcard"><div class="sh-row"><b>{{ dperson.source }}</b><span class="sh-pill end">{{ dperson.status }}</span></div><p class="sh-p">{{ dperson.evidence || 'No evidence text was recorded.' }}</p>
              <small>{{ dperson.reference ? 'Reference ' + dperson.reference + ' · ' : '' }}{{ dperson.addedBy ? 'Added by ' + dperson.addedBy + ' · ' + shortDate(dperson.addedAt) : 'Read from the county roll' }}{{ dperson.reviewedBy ? ' · Reviewed by ' + dperson.reviewedBy + ' (' + dperson.reason + ')' : '' }}</small></div>
            <button v-if="dperson.parcel" class="sh-clickrow" @click="openFile(dperson.parcel.county, dperson.parcel.parcel)"><HhIcon name="home" :size="18" /><span class="sh-fl"><b>{{ dperson.parcel.street }}</b><small>Their parcel {{ dperson.parcel.parcel }}</small></span><span class="sh-chev">›</span></button>
            <template v-if="reviewable(dperson)">
              <label>Review note or corroborating reference</label><input :aria-label="'Review note or corroborating reference'" v-model="form.reason" class="sh-input" placeholder="Required to change the decision" />
              <div class="sh-actions"><button class="sh-primary" :disabled="busy" @click="decide(dperson, 'Documented')">Confirm link</button><button class="sh-btn" :disabled="busy" @click="decide(dperson, 'Rejected')">Reject link</button><button class="sh-btn" :disabled="busy || dperson.status === 'Pending'" @click="decide(dperson, 'Pending')">Reopen review</button></div>
            </template>
            <div v-else class="sh-actions"><button class="sh-btn" @click="open('person', { key: dperson.key })">View profile</button></div>
          </template>

          <template v-else-if="dlg.t === 'reviews' && file">
            <div class="sh-summary"><b>{{ file.street }} · {{ file.parcel }}</b><small>Review each source before confirming a relationship.</small></div>
            <button v-for="x in pendingHere" :key="x.key" class="sh-clickrow" @click="open('proof', { key: x.key })"><HhIcon name="landmark" :size="18" /><span class="sh-fl"><b>{{ x.name }}</b><small>{{ x.role }} · {{ x.source }}</small></span><span class="sh-pill">Review</span></button>
            <p v-if="!pendingHere.length" class="sh-p">No pending links for this property.</p>
            <h3 v-if="otherReviews.length">Other properties</h3>
            <button v-for="r in otherReviews" :key="r.key" class="sh-clickrow" @click="openFile(r.county, r.parcel, r.key)"><HhIcon name="home" :size="18" /><span class="sh-fl"><b>{{ r.name }} · {{ r.role }}</b><small>{{ r.street || r.parcel }} · {{ r.source }}</small></span><span class="sh-chev">›</span></button>
            <div class="sh-actions"><button class="sh-btn" @click="open('network')">All connections</button></div>
          </template>

          <template v-else-if="dlg.t === 'add' && file">
            <div class="sh-summary"><b>{{ owner.name }}</b><small>Record a possible relationship for review. It stays pending until someone checks the source.</small></div>
            <label>Full name</label><input :aria-label="'Full name'" v-model="form.name" class="sh-input" maxlength="120" />
            <label>Relationship</label><select :aria-label="'Relationship'" v-model="form.relation" class="sh-input"><option v-for="r in RELATIONS" :key="r">{{ r }}</option></select>
            <label>Connects through</label><select :aria-label="'Connects through'" v-model="form.via" class="sh-input"><option v-for="x in visiblePeople" :key="x.key" :value="x.key">{{ x.name }} · {{ x.role }}</option></select>
            <label>Source or record number</label><input :aria-label="'Source or record number'" v-model="form.source" class="sh-input" maxlength="200" placeholder="e.g. Probate case 2024-CP-118, obituary, deed book" />
            <label>What connects them?</label><textarea :aria-label="'What connects them?'" v-model="form.evidence" class="sh-input" rows="3" maxlength="900"></textarea>
            <div class="sh-actions"><button class="sh-primary" :disabled="busy" @click="savePerson">Save for review</button></div>
          </template>

          <template v-else-if="dlg.t === 'attach' && dperson">
            <div class="sh-summary"><b>{{ dperson.name }}</b><small>Record an identifier with where it came from. Nothing is sent or looked up.</small></div>
            <label>Channel</label><select :aria-label="'Channel'" v-model="form.kind" class="sh-input"><option v-for="k in KINDS" :key="k">{{ k }}</option></select>
            <label>{{ form.kind === 'Phone' ? 'Phone number' : form.kind === 'Email' ? 'Email address' : 'URL' }}</label><input v-model="form.value" class="sh-input" maxlength="300" />
            <label>Source or permission reference</label><input :aria-label="'Source or permission reference'" v-model="form.source" class="sh-input" maxlength="200" placeholder="e.g. Owner call Dec 29, BatchLeads result" />
            <label>Record status</label><select :aria-label="'Record status'" v-model="form.state" class="sh-input"><option>Reported</option><option>Historical</option><option>Candidate</option></select>
            <label>Last observed</label><input :aria-label="'Last observed'" v-model="form.seen" type="date" class="sh-input" :max="today" />
            <div class="sh-actions"><button class="sh-primary" :disabled="busy" @click="saveContact">Save identifier</button></div>
          </template>

          <template v-else-if="dlg.t === 'channel' && dperson && dlg.c">
            <div class="sh-summary"><b>{{ dperson.name }}</b><small>{{ dlg.c.kind }} · {{ dlg.c.source }} · {{ dlg.c.state }} · {{ dlg.c.seen }}</small></div>
            <p class="sh-p sh-anywhere">{{ dlg.c.value }}</p>
            <small>Shared identifiers may belong to more than one person. Verify independently.</small>
            <h3>Matching records</h3>
            <p v-if="channelMatches === null" class="sh-p">Checking…</p>
            <button v-for="(m, n) in channelMatches || []" :key="n" class="sh-clickrow" @click="openMatch(m)"><HhIcon name="user" :size="18" /><span class="sh-fl"><b>{{ m.name || m.owner || 'Person in file' }}</b><small>{{ m.street || 'No property linked' }} · {{ m.match }}</small></span><span class="sh-chev">›</span></button>
            <p v-if="channelMatches && !channelMatches.length" class="sh-p">No other record has this identifier.</p>
            <template v-if="dlg.c.id"><label>Reason for removing</label><input :aria-label="'Reason for removing'" v-model="form.reason" class="sh-input" placeholder="Required to remove it" /></template>
            <div class="sh-actions"><button v-if="dlg.c.kind === 'Phone'" class="sh-primary" @click="dial(dlg.c.value)">Call</button><button class="sh-btn" @click="reverseFrom(dlg.c)">Reverse Skip</button><button v-if="dlg.c.id" class="sh-btn" :disabled="busy" @click="removeContact(dlg.c)">Remove from profile</button></div>
          </template>

          <template v-else-if="dlg.t === 'guide'">
            <div class="sh-summary"><b>Lookup by identity</b><small>Use an existing lead or an authorized contact point.</small></div>
            <p class="sh-p">Choose Social profile, Phone, Email or Website, then enter the identifier. A profile can also match by full name against the owners on the county roll and the people in property files. The results show which field matched.</p>
            <p class="sh-p">Reverse Skip searches HushHawk records only: seller leads, trace results and identifiers the team saved. It does not fetch social profiles or send messages. A shared name or phone can lead to the wrong person, so check before linking.</p>
            <button class="sh-primary" @click="close(); reverseView = true; tryExample()">Try an example</button>
          </template>

          <template v-else-if="dlg.t === 'candidates'">
            <div class="sh-summary"><b>{{ (rresult || []).length }} matching records</b><small>Exact identifiers appear first. Refine a common name with a phone or email.</small></div>
            <button v-for="(m, n) in rresult || []" :key="n" class="sh-clickrow" @click="openMatch(m)"><HhIcon name="user" :size="18" /><span class="sh-fl"><b>{{ m.name || m.owner || 'Person in file' }}</b><small>{{ m.street || 'No property linked' }} · {{ m.match }}</small></span><span class="sh-pill">{{ m.exact ? 'Identifier' : 'Name only' }}</span></button>
          </template>

          <template v-else-if="dlg.t === 'radar' && file">
            <div class="sh-summary"><b>{{ file.street }}</b><small>Signals on the selected parcel.</small></div>
            <button v-for="s in file.signals" :key="s.code" class="sh-clickrow" @click="open('signal', { s })"><HhIcon name="activity" :size="18" /><span class="sh-fl"><b>{{ s.label }}</b><small>{{ s.date ? shortDate(s.date) + ' · ' : '' }}{{ s.source }}{{ s.seller ? '' : ' · lowers the score' }}</small></span><span class="sh-pill">Review</span></button>
            <p v-if="!file.signals.length" class="sh-p">No signals on this parcel.</p>
            <div class="sh-actions"><button class="sh-btn" @click="openList('multi')">Browse multi-signal properties</button><button class="sh-btn" @click="go('/county-data')">County Data ↗</button></div>
          </template>

          <template v-else-if="dlg.t === 'signal' && file && dlg.s">
            <div class="sh-summary"><b>{{ dlg.s.label }}</b><small>{{ file.street }} · {{ file.parcel }} · {{ dlg.s.source }}</small></div>
            <p class="sh-p">{{ dlg.s.hint || 'Check the source record before relying on this signal.' }}</p>
            <button class="sh-clickrow" @click="open('person', { key: owner.key })"><HhIcon name="user" :size="18" /><span class="sh-fl"><b>{{ owner.name }}</b><small>Owner on file</small></span><span class="sh-chev">›</span></button>
            <div class="sh-actions"><button class="sh-btn" @click="open('notes')">Add note</button><button class="sh-btn" @click="open('address', { key: owner.key })">Owner addresses</button><button class="sh-primary" :disabled="busy || (file.queued && !file.queued.done_at)" @click="queueCurrent">{{ file.queued && !file.queued.done_at ? 'In queue' : 'Add to queue' }}</button></div>
          </template>

          <template v-else-if="dlg.t === 'metrics'">
            <div class="sh-summary"><b>{{ num(summary?.total || 0) }} properties</b><small>{{ zip }} · {{ countyLabel }}</small></div>
            <button v-for="m in metrics" :key="m.t" class="sh-clickrow" @click="m.go()"><HhIcon name="barChart" :size="18" /><span class="sh-fl"><b>{{ m.t }}</b><small>{{ num(m.n) }} · {{ m.s }}</small></span><span class="sh-chev">›</span></button>
            <button class="sh-btn" @click="open('zip')">Change ZIP</button>
          </template>

          <template v-else-if="dlg.t === 'queue'">
            <div class="sh-summary"><b>{{ queue.waiting.length }} queued · {{ queue.done.length }} traced</b><small>Traces run in BatchLeads. Export the queue, upload the file there, and the results come back into HushHawk.</small></div>
            <div class="sh-actions"><button class="sh-btn" :disabled="busy || !file" @click="queueCurrent">＋ Current property</button><button class="sh-btn" :disabled="busy" @click="queueUntraced">＋ 10 untraced</button><button class="sh-primary" :disabled="!queue.waiting.length" @click="exportQueue"><HhIcon name="download" :size="15" />Export for BatchLeads</button></div>
            <div v-for="q in queue.waiting" :key="q.county + q.parcel" class="sh-qrow"><button class="sh-clickrow sh-fl" @click="openFile(q.county, q.parcel)"><HhIcon name="home" :size="18" /><span class="sh-fl"><b>{{ q.street }}</b><small>{{ q.owner }} · added by {{ q.addedBy }}</small></span></button><button class="sh-btn" @click="dequeue(q)">Remove</button></div>
            <p v-if="!queue.waiting.length" class="sh-p">Nothing is waiting. Add the current property or the ten top-ranked untraced ones.</p>
            <h3>Recent results</h3>
            <button v-for="q in queue.done.slice(0, 10)" :key="'d' + q.county + q.parcel" class="sh-clickrow" @click="openFile(q.county, q.parcel)"><HhIcon name="user" :size="18" /><span class="sh-fl"><b>{{ q.street }}</b><small>Contact on file · {{ q.owner }}</small></span><span class="sh-chev">›</span></button>
            <p v-if="!queue.done.length" class="sh-p">No traced results yet.</p>
          </template>

          <template v-else-if="dlg.t === 'notes' && file">
            <div class="sh-summary"><b>{{ file.street }}</b><small>{{ owner.name }}</small></div>
            <textarea v-model="form.note" class="sh-input" aria-label="Case note" rows="4" maxlength="2000" placeholder="Add a review note to this property"></textarea>
            <div class="sh-actions"><button class="sh-primary" :disabled="busy" @click="saveNote">Save note</button></div>
            <div v-for="n in file.notes" :key="n.id" class="sh-subcard"><small>{{ when(n.created_at) }} · {{ n.created_by }}</small><p class="sh-p sh-pre">{{ n.body }}</p></div>
          </template>

          <template v-else-if="dlg.t === 'events'">
            <div class="sh-summary"><b>{{ events.length }} recent actions</b><small>Decisions and changes the team made in Skip Hawk.</small></div>
            <button v-for="(e, n) in events" :key="n" class="sh-clickrow" @click="openFile(e.county, e.parcel)"><HhIcon name="clock" :size="18" /><span class="sh-fl"><b>{{ e.action }}</b><small>{{ when(e.at) }} · {{ e.actor }} · {{ e.street || e.parcel }}{{ e.detail ? ' · ' + e.detail : '' }}</small></span><span class="sh-chev">›</span></button>
            <p v-if="!events.length" class="sh-p">Review a relationship, add an identifier or save a note to start the history.</p>
          </template>

          <template v-else-if="dlg.t === 'addresses' && file">
            <div class="sh-summary"><b>{{ file.street }}</b><small>Mailing records by person · Select a row to inspect sources.</small></div>
            <button v-for="x in visiblePeople" :key="x.key" class="sh-clickrow" @click="open('address', { key: x.key })"><HhIcon name="home" :size="18" /><span class="sh-fl"><b>{{ x.name }}</b><small>{{ x.mailing ? x.mailing.street + ' · ' + x.mailing.city : 'No selection' }}</small></span><span class="sh-pill">{{ x.mailing ? (x.mailing.auto ? 'From roll' : 'Selected') : 'None' }}</span></button>
          </template>

          <template v-else-if="dlg.t === 'address' && dperson">
            <div class="sh-summary"><b>{{ dperson.name }}</b><small>Mailing addresses on file, with where each came from.</small></div>
            <div v-for="(a, n) in dperson.addresses" :key="n" class="sh-subcard"><div class="sh-row"><b>{{ a.street }}</b><span v-if="dperson.mailing && dperson.mailing.street === a.street" class="sh-pill end">Selected</span></div><small>{{ a.city }}{{ a.city ? ' · ' : '' }}{{ a.source }}{{ a.date ? ' · ' + a.date : '' }}</small>
              <div v-if="!(dperson.mailing && dperson.mailing.street === a.street && !dperson.mailing.auto)" class="sh-actions"><button class="sh-btn" :disabled="busy" @click="chooseAddress(dperson, a)">Use this address</button></div></div>
            <p v-if="!dperson.addresses.length" class="sh-p">No mailing address on file.</p>
            <h3>Add an address</h3>
            <label>Street</label><input :aria-label="'Street'" v-model="form.street" class="sh-input" maxlength="200" />
            <label>City, state and ZIP</label><input :aria-label="'City, state and ZIP'" v-model="form.city" class="sh-input" maxlength="120" placeholder="Jacksonville, FL 32209" />
            <label>Source</label><input :aria-label="'Source'" v-model="form.source" class="sh-input" maxlength="200" placeholder="e.g. Owner confirmed by phone" />
            <div class="sh-actions"><button class="sh-primary" :disabled="busy" @click="chooseAddress(dperson, null)">Save and select</button></div>
          </template>

          <template v-else-if="dlg.t === 'compare' && dperson">
            <div class="sh-summary"><b>{{ dperson.name }}</b><small>Every identifier on file, side by side with its source and date.</small></div>
            <div class="sh-table"><div class="sh-tr sh-th"><span>Type</span><span>Value</span><span>Source</span><span>Seen</span><span>Status</span></div>
              <div v-for="(c, n) in compareRows" :key="n" class="sh-tr"><span>{{ c.kind }}</span><b class="sh-anywhere">{{ c.value }}</b><span>{{ c.source }}</span><span>{{ c.seen || '—' }}</span><span>{{ c.state }}</span></div></div>
            <p v-if="!compareRows.length" class="sh-p">Nothing to compare yet.</p>
            <p v-if="compareConflict" class="sh-p sh-warn">{{ compareConflict }}</p>
            <div class="sh-actions"><button class="sh-primary" @click="open('attach', { key: dperson.key })">＋ Add identifier</button><button class="sh-btn" @click="open('address', { key: dperson.key })">Review addresses</button></div>
          </template>

          <template v-else-if="dlg.t === 'identity' && dperson">
            <div class="sh-summary"><b>{{ dperson.name }}</b><small>{{ dperson.role }} · {{ dperson.status }} · {{ file.street }}</small></div>
            <div class="sh-dtabs"><button v-for="t in idTabs" :key="t[0]" :class="{ on: (dlg.part || 'overview') === t[0] }" @click="dlg.part = t[0]">{{ t[1] }}<template v-if="t[2] != null"> · {{ t[2] }}</template></button></div>
            <template v-if="(dlg.part || 'overview') === 'overview'">
            <div class="sh-tiles">
              <button class="sh-tile" @click="dlg.part = 'social'"><small>Social platforms</small><b>{{ new Set(idSocial.map(c => c.kind)).size }}</b><span>{{ idSocial.length ? [...new Set(idSocial.map(c => c.kind))].join(' · ') : 'No profiles' }} ↗</span></button>
              <button class="sh-tile" @click="dlg.part = 'emails'"><small>Email addresses</small><b>{{ idEmails.length }}</b><span>{{ idEmails.filter(c => c.state === 'Historical').length }} historical ↗</span></button>
              <button class="sh-tile" @click="dlg.part = 'homes'"><small>Addresses on file</small><b>{{ idHomes.length }}</b><span>Review by date ↗</span></button>
              <button class="sh-tile" @click="dlg.part = 'age'"><small>Age</small><b>Unknown</b><span>No source ↗</span></button>
            </div>
            <h3>How this person connects</h3>
            <button class="sh-clickrow" @click="open('proof', { key: dperson.key })"><HhIcon name="fileText" :size="18" /><span class="sh-fl"><b>{{ dperson.source }}</b><small>{{ dperson.role }} · {{ file.street }}</small></span><span class="sh-pill">{{ dperson.status }}</span></button>
            <button class="sh-clickrow" @click="open('address', { key: dperson.key })"><HhIcon name="home" :size="18" /><span class="sh-fl"><b>Mailing record</b><small>{{ dperson.mailing ? dperson.mailing.street : 'No selected address' }}</small></span><span class="sh-pill">{{ dperson.mailing ? (dperson.mailing.auto ? 'From roll' : 'Selected') : 'None' }}</span></button>
            <h3>{{ dperson.key === file.ownerKey ? 'Other parcels under this owner name' : 'Shared identifiers' }}</h3>
            <template v-if="dperson.key === file.ownerKey">
              <button v-for="o in file.identity" :key="o.parcel" class="sh-clickrow" @click="openFile(o.county, o.parcel)"><HhIcon name="home" :size="18" /><span class="sh-fl"><b>{{ o.street }}</b><small>{{ o.city }}, FL {{ o.zip }} · {{ o.parcel }}</small></span><span class="sh-chev">›</span></button>
              <p v-if="!file.identity.length" class="sh-p">No other parcel in {{ countyShort }} County is under exactly this owner name.</p>
            </template>
            <p v-else class="sh-p">{{ idShared.length ? idShared.join(' · ') : 'No identifier on this profile is shared with another person in this file.' }}</p>
            <small>Names on the roll are matched exactly. A common name can belong to different people, so check the mailing address before treating two parcels as one owner.</small>
            </template>
            <template v-else-if="dlg.part === 'social'">
              <button v-for="(c, n) in idSocial" :key="n" class="sh-clickrow" @click="open('channel', { key: dperson.key, id: c.id })"><HhIcon name="link" :size="18" /><span class="sh-fl"><b class="sh-anywhere">{{ c.value }}</b><small>{{ c.kind }} · {{ c.source }} · {{ c.seen }}</small></span><span class="sh-pill">{{ c.state || 'On file' }}</span></button>
              <p v-if="!idSocial.length" class="sh-p">No website or social profile is on file for {{ dperson.name }}. Add one only with its source.</p>
              <div class="sh-actions"><button class="sh-primary" @click="open('attach', { key: dperson.key })">Add identifier</button></div>
            </template>
            <template v-else-if="dlg.part === 'emails'">
              <button v-for="(c, n) in idEmails" :key="n" class="sh-clickrow" @click="open('channel', { key: dperson.key, id: c.id })"><HhIcon name="mail" :size="18" /><span class="sh-fl"><b class="sh-anywhere">{{ c.value }}</b><small>{{ c.source }} · {{ c.seen }}</small></span><span class="sh-pill">{{ c.state || 'On file' }}</span></button>
              <p v-if="!idEmails.length" class="sh-p">No email address is on file for {{ dperson.name }}.</p>
              <div class="sh-actions"><button class="sh-primary" @click="open('attach', { key: dperson.key })">Add identifier</button></div>
            </template>
            <template v-else-if="dlg.part === 'homes'">
              <div v-for="(h, n) in idHomes" :key="n" class="sh-clickrow"><HhIcon name="home" :size="18" /><span class="sh-fl"><b>{{ h.street }}</b><small>{{ h.city }}{{ h.city ? ' · ' : '' }}{{ h.source }}{{ h.date ? ' · ' + h.date : '' }}</small></span><span class="sh-pill">{{ h.label }}</span></div>
              <p v-if="!idHomes.length" class="sh-p">No residence is reported for {{ dperson.name }}. A homestead exemption on the roll is the only residence source today.</p>
              <div class="sh-actions"><button class="sh-btn" @click="open('address', { key: dperson.key })">Mailing addresses</button></div>
            </template>
            <template v-else-if="dlg.part === 'age'">
              <div class="sh-subcard"><b>Age not on file</b><p class="sh-p">The county roll and seller leads do not carry a date of birth, so HushHawk cannot show an age for {{ dperson.name }}. Traces run in BatchLeads can add one later; it will show here with its source.</p></div>
              <small>Skip Hawk lists adults only. Do not guess an age from a name or a relationship.</small>
            </template>
          </template>

          <template v-else-if="dlg.t === 'story' && file">
            <div class="sh-summary"><b>{{ owner.name }}</b><small>{{ file.street }} · {{ file.parcel }} · how we know who to reach</small></div>
            <div class="sh-dtabs"><button v-for="t in STORY_TABS" :key="t[0]" :class="{ on: (dlg.part || 'story') === t[0] }" @click="dlg.part = t[0]">{{ t[1] }}</button></div>
            <template v-if="dlg.part === 'chain'">
              <div v-for="x in visiblePeople" :key="x.key" class="sh-subcard">
                <div class="sh-row"><b>{{ x.name }}</b><span class="sh-pill end">{{ x.status }}</span></div>
                <small>{{ x.role }} · {{ x.source }}{{ x.reference ? ' · ' + x.reference : '' }}</small>
                <p class="sh-p">{{ x.evidence || 'No evidence text was recorded.' }}</p>
                <small v-if="x.reason">Review note: {{ x.reason }}</small>
                <div v-if="x.key !== file.ownerKey" class="sh-actions"><button class="sh-btn" @click="open('path', { key: x.key })">Find path</button><button class="sh-btn" @click="open('proof', { key: x.key })">Evidence</button></div>
              </div>
            </template>
            <template v-else-if="dlg.part === 'chron'">
              <div v-for="(e, n) in storyTimeline" :key="n" class="sh-logrow"><small>{{ e.date }} · {{ e.by }}</small><span>{{ e.text }}</span></div>
              <p v-if="!storyTimeline.length" class="sh-p">Nothing has been recorded on this file yet.</p>
            </template>
            <template v-else-if="dlg.part === 'roles'">
              <div v-for="g in storyEntities" :key="g[0]"><h3>{{ g[0] }}</h3>
                <button v-for="x in g[1]" :key="x.key" class="sh-clickrow" @click="open('person', { key: x.key })"><span class="sh-av">{{ initials(x.name) }}</span><span class="sh-fl"><b>{{ x.name }}</b><small>{{ x.role }} · {{ x.source }}</small></span><span class="sh-pill">{{ x.status }}</span></button>
              </div>
            </template>
            <template v-else-if="dlg.part === 'resolve'">
              <p class="sh-p">Records that may describe the same owner. Treat them as one only when the mailing address or an identifier matches.</p>
              <div v-for="d in storyDupes" :key="d.name" class="sh-subcard"><div class="sh-row"><b>{{ d.name }}</b><span class="sh-pill end">{{ d.count }} records</span></div><small>{{ d.where }}</small></div>
              <button v-for="o in file.identity" :key="o.parcel" class="sh-clickrow" @click="openFile(o.county, o.parcel)"><HhIcon name="home" :size="18" /><span class="sh-fl"><b>{{ owner.name }} · {{ o.street }}</b><small>Same owner name on the roll · {{ o.city }}, FL {{ o.zip }} · {{ o.parcel }}</small></span><span class="sh-chev">›</span></button>
              <p v-if="!storyDupes.length && !file.identity.length" class="sh-p">No possible duplicates: no other parcel uses this exact owner name and no name repeats in this file.</p>
            </template>
            <template v-else>
            <div class="sh-steps">
              <div class="sh-step"><span class="sh-n">1</span><span class="sh-fl"><b>Deed owner</b><small>{{ file.countyName }} property roll {{ file.facts.roll || '' }} lists “{{ file.ownerRaw }}”.</small></span><span class="sh-pill">Documented</span></div>
              <div class="sh-step" :class="{ open: !owner.mailing }"><span class="sh-n">2</span><span class="sh-fl"><b>Mailing address</b><small>{{ owner.mailing ? owner.mailing.street + ', ' + owner.mailing.city + ' · ' + owner.mailing.source : 'No mailing address on file.' }}</small></span><span class="sh-pill">{{ owner.mailing ? (owner.mailing.auto ? 'From roll' : 'Selected') : 'Missing' }}</span></div>
              <div class="sh-step" :class="{ open: !liveContacts(owner).length }"><span class="sh-n">3</span><span class="sh-fl"><b>Phone and email</b><small>{{ liveContacts(owner).length ? liveContacts(owner).map(c => c.kind + ' from ' + c.source).join(' · ') : 'None yet. Add the parcel to the trace queue.' }}</small></span><span class="sh-pill">{{ liveContacts(owner).length ? 'On file' : 'Missing' }}</span></div>
              <div v-for="x in visiblePeople.filter(y => y.key !== file.ownerKey)" :key="x.key" class="sh-step" :class="{ open: x.status !== 'Documented' }"><span class="sh-n"><HhIcon name="link" :size="14" /></span><span class="sh-fl"><b>{{ x.name }} · {{ x.role }}</b><small>{{ x.source }}{{ x.reason ? ' · ' + x.reason : '' }}</small></span><span class="sh-pill">{{ x.status }}</span></div>
            </div>
            <h3>Next check</h3><p class="sh-p">{{ nextCheck }}</p>
            <h3 v-if="file.decisions.length">Decision log</h3>
            <div v-for="(d, n) in file.decisions" :key="n" class="sh-logrow"><small>{{ when(d.created_at) }} · {{ d.actor }}</small><span>{{ personName(d.person_key) }} → {{ d.status }} · {{ d.reason }}</span></div>
            <div class="sh-actions"><button class="sh-primary" :disabled="busy" @click="saveStory">Save story to case notes</button><button class="sh-btn" @click="open('reviews')">Review links</button></div>
            </template>
          </template>

          <template v-else-if="dlg.t === 'sources'">
            <div class="sh-summary"><b>Live connections</b><small>Where every record in Skip Hawk comes from.</small></div>
            <div v-if="!sources" class="sh-p">Loading…</div>
            <template v-else>
              <div v-for="p in sources.pulls" :key="p.county_code" class="sh-clickrow"><HhIcon name="database" :size="18" /><span class="sh-fl"><b>{{ p.county_name || p.county_code }} property roll</b><small>Owners, tax-bill addresses and signals · {{ num(p.rows_read || 0) }} parcels · read {{ when(p.finished_at) }}</small></span><span class="sh-pill">Live</span></div>
              <div class="sh-clickrow"><HhIcon name="users" :size="18" /><span class="sh-fl"><b>Seller leads &amp; trace results</b><small>{{ num(sources.lead.people) }} people · {{ num(sources.lead.phones) }} with a phone</small></span><span class="sh-pill">Live</span></div>
              <div class="sh-clickrow"><HhIcon name="link" :size="18" /><span class="sh-fl"><b>Team research</b><small>{{ num(sources.team.people) }} connections added · {{ num(sources.team.contacts) }} identifiers · {{ num(sources.team.decisions) }} review decisions</small></span><span class="sh-pill">Live</span></div>
              <div class="sh-clickrow"><HhIcon name="upload" :size="18" /><span class="sh-fl"><b>BatchLeads</b><small>Skip traces run there from the exported queue; results import into seller leads.</small></span><span class="sh-pill">Export</span></div>
            </template>
            <h3>Identifier types</h3><p class="sh-p">{{ KINDS.join(' · ') }}</p>
            <button class="sh-btn" @click="open('guide')">How Reverse Skip works</button>
          </template>

          <template v-else-if="dlg.t === 'settings'">
            <div class="sh-summary"><b>Skip Hawk</b><small>Display preferences. They stay in this browser.</small></div>
            <div class="sh-actions"><button class="sh-btn" @click="open('gallery')">Tree gallery</button><button class="sh-btn" @click="setScene(5)">Original watercolor</button><button class="sh-btn" @click="setScene(scene >= 0 ? -1 : 1)">{{ scene >= 0 ? 'Use dark map' : 'Use tree map' }}</button><button class="sh-btn" @click="toggleNavy">{{ navy ? 'White view' : 'Navy view' }}</button><button class="sh-btn" :disabled="!file" @click="exportCase">Export case</button></div>
          </template>

          <template v-else-if="dlg.t === 'gallery'">
            <div class="sh-summary"><b>Tree gallery</b><small>Pick the picture behind the family map.</small></div>
            <div class="sh-gallery"><button v-for="(s, n) in SCENES" :key="s.src" class="sh-scene" :class="{ on: scene === n }" :style="{ backgroundImage: `url(${s.src})` }" @click="setScene(n)"><span>{{ s.name }}</span></button><button class="sh-scene dark" :class="{ on: scene === -1 }" @click="setScene(-1)"><span>Dark map</span></button></div>
          </template>
        </div>
      </div>
    </div>

    <div v-if="tourKey" class="sh-tourcard" role="dialog" aria-label="Team tour"><small>Step {{ tour + 1 }} of {{ TOUR.length }}</small><b>{{ TOUR[tour].t }}</b><p>{{ TOUR[tour].p }}</p><div class="sh-row"><button class="sh-btn" @click="tour = -1">End tour</button><button class="sh-btn end" :disabled="tour === 0" @click="tour--">Back</button><button class="sh-primary" @click="tour < TOUR.length - 1 ? tour++ : (tour = -1)">{{ tour < TOUR.length - 1 ? 'Next' : 'Done' }}</button></div></div>
    <div v-if="toast" class="sh-toast" role="status">{{ toast }}</div>
  </div>
</template>

<script>
import { dial } from '../dial.js';

const RELATIONS = ['Spouse', 'Mother', 'Father', 'Sister', 'Brother', 'Adult son', 'Adult daughter', 'Aunt', 'Uncle', 'Cousin', 'Grandparent', 'Grandchild', 'Niece', 'Nephew', 'Other relative', 'Co-owner', 'Trustee', 'Attorney', 'Personal representative'];
const KINDS = ['Phone', 'Email', 'Website', 'Facebook', 'Instagram', 'LinkedIn', 'Other social'];
const TOP = ['Mother', 'Father', 'Grandparent', 'Aunt', 'Uncle', 'Care of', 'Trustee', 'Attorney', 'Personal representative'];
const BOTTOM = ['Adult son', 'Adult daughter', 'Grandchild', 'Niece', 'Nephew', 'Lead contact'];
const IMG = '/images/skiphawk/';
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };
const bad = async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Something went wrong (' + r.status + ').'); return j; };
const send = (method, url, body) => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then(bad);

export default {
  name: 'SkipHawkView',
  data() {
    return {
      RELATIONS, KINDS, RTABS: ['Social profile', 'Phone', 'Email', 'Website'], RKEYS: ['social', 'phone', 'email', 'website'], STORY_TABS: [['story', 'Overview'], ['chain', 'Evidence'], ['chron', 'Timeline'], ['roles', 'Entities'], ['resolve', 'Duplicates']],
      SCENES: [{ name: 'Golden oak', src: IMG + 'tree1.jpg' }, { name: 'Sunset oak', src: IMG + 'stormlight.jpg' }, { name: 'Morning field', src: IMG + 'tree2.jpg' }, { name: 'Evening glow', src: IMG + 'tree3.jpg' }, { name: 'Misty hills', src: IMG + 'tree4.jpg' }, { name: 'Watercolor oak', src: IMG + 'oak.jpg' }, { name: 'Spring meadow', src: IMG + 'tree5.jpg' }],
      NAV: [
        { h: 'Command center', items: [{ t: 'Skip Hawk', i: 'grid', k: 'home' }, { t: 'Search all records', i: 'search', k: 'search' }, { t: 'Trace queue', i: 'list', k: 'queue' }] },
        { h: 'Property data', items: [{ t: 'Properties', i: 'home', k: 'list' }, { t: 'Hawk Radar', i: 'activity', k: 'radar' }, { t: 'Ownership records', i: 'landmark', k: 'proof' }, { t: 'Portfolio insights', i: 'barChart', k: 'metrics' }] },
        { h: 'People & links', items: [{ t: 'Family network', i: 'users', k: 'network' }, { t: 'People directory', i: 'user', k: 'directory' }, { t: 'Reverse Skip', i: 'link', k: 'reverse' }, { t: 'Review links', i: 'userCheck', k: 'reviews' }] },
        { h: 'Workspace', items: [{ t: 'Activity history', i: 'list', k: 'events' }, { t: 'Case notes', i: 'message', k: 'notes' }, { t: 'Address index', i: 'mapPin', k: 'addresses' }, { t: 'Data sources', i: 'database', k: 'sources' }, { t: 'Settings', i: 'settings', k: 'settings' }] }
      ],
      DEST: [{ k: 'file', t: 'Property Desk', s: 'Facts, ownership and notes', i: 'home' }, { k: 'radar', t: 'County signals', s: 'Filings and event history', i: 'activity' }, { k: 'contacts', t: 'Contacts', s: 'People and identifiers', i: 'user' }, { k: 'addresses', t: 'Address index', s: 'Mailing records by person', i: 'mapPin' }],
      TOUR: [
        { k: 'search', t: 'Find any property', p: 'Search by street, owner (either name order) or parcel ID across the county roll.' },
        { k: 'kpis', t: 'Portfolio totals', p: 'Every number is counted from live records. Click a total to open the matching list.' },
        { k: 'file', t: 'Property file', p: 'The deed owner, the phone and email on file, and the signals on this parcel.' },
        { k: 'tree', t: 'Owner & family connections', p: 'Deed owners come from the roll. Dashed people are possible links that need a review before anyone relies on them.' },
        { k: 'person', t: 'Person record', p: 'The selected person’s mailing address, identifiers and evidence. Compare sources before you pick an address.' },
        { k: 'reverse', t: 'Reverse Skip', p: 'Start from a phone, email or profile and find who in our records it belongs to.' }
      ],
      isMac: typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform),
      today: new Date().toISOString().slice(0, 10),
      summary: null, zip: store.get('skipHawk.zip', 'All ZIPs'), file: null, loading: false, loadError: '', focusKey: 'owner', reverseView: false, tree: true,
      scene: store.get('skipHawk.scene', 1), navyPref: store.get('skipHawk.navy', null), appDark: false,
      dlg: null, stack: [], form: {}, busy: false, toast: '', toastT: 0,
      list: { kind: 'all', q: '', page: 0, size: 8, total: 0, rows: [], loading: false, more: false }, zipQ: '',
      queue: { waiting: [], done: [] }, queueCount: 0, events: [], sources: null, otherReviews: [], channelMatches: null, pathTo: '',
      rmode: 1, rform: { social: '', phone: '', email: '', website: '', first: '', last: '' }, rresult: null,
      width: 1400, vw: 1440, treeZ: 1, mapZ: 1, isFull: false, canFull: false, tour: -1, ro: null, mo: null
    };
  },
  computed: {
    navy() { return this.navyPref === null ? this.appDark : this.navyPref; },
    wide() { return this.width >= 1500; },
    phone() { return this.width < 760; },
    countyLabel() { const c = (this.summary?.counties || []).map(x => String(x.name || x.code).replace(/\s+County$/i, '')); return c.length ? c.join(' & ') + (c.length > 1 ? ' counties' : ' County') : 'County roll'; },
    allTotal() { return (this.summary?.zips || []).reduce((a, z) => a + z.total, 0); },
    zipRows() { const q = this.zipQ.trim(); return (this.summary?.zips || []).filter(z => !q || z.zip.startsWith(q)); },
    metrics() {
      const s = this.summary || {}, t = s.total || 0;
      return [
        { t: 'Total properties', s2: 'Properties', n: t, s: this.zip, i: 'home', c: '#74cbff', go: () => this.openList('all') },
        { t: 'Properties traced', s2: 'Traced', n: s.traced || 0, s: t ? ((100 * (s.traced || 0)) / t).toFixed(t > 1000 ? 2 : 1) + '% of selection' : '—', i: 'user', c: '#6be5bb', go: () => this.openList('traced') },
        { t: 'Multiple signals', s2: '2+ signals', n: s.multi || 0, s: '2+ seller signals per property', i: 'activity', c: '#ff8b98', go: () => this.openList('multi') },
        { t: 'Linked people', s2: 'People', n: s.linked || 0, s: 'People in property files', i: 'users', c: '#b5adff', go: () => this.openList('people') },
        { t: 'Pending reviews', s2: 'To review', n: s.pending || 0, s: 'Unconfirmed family links', i: 'list', c: '#ffda79', go: () => this.openList('pending') }
      ];
    },
    owner() { return this.file?.people?.[0] || { name: '', key: 'owner', contacts: [], addresses: [] }; },
    visiblePeople() { return (this.file?.people || []).filter(x => x.status !== 'Rejected'); },
    pendingHere() { return this.visiblePeople.filter(x => x.status === 'Pending'); },
    connCount() { return Math.max(0, this.visiblePeople.length - 1); },
    docCount() { return this.visiblePeople.filter(x => x.status === 'Documented' && x.key !== this.file?.ownerKey).length; },
    multi() { return this.visiblePeople.length > 3; },
    sel() { return this.visiblePeople.find(x => x.key === this.focusKey) || this.visiblePeople[0] || null; },
    countyShort() { return String(this.file?.countyName || '').replace(/\s+County$/i, ''); },
    idSocial() { return (this.dperson?.contacts || []).filter(c => c.kind !== 'Phone' && c.kind !== 'Email'); },
    idEmails() { return (this.dperson?.contacts || []).filter(c => c.kind === 'Email'); },
    idHomes() {
      const x = this.dperson; if (!x) return [];
      const out = (x.addresses || []).map(a => ({ street: a.street, city: a.city, source: a.source, date: a.date, label: x.mailing && x.mailing.street === a.street ? 'Mailing' : 'Previous' }));
      if (x.key === this.file?.ownerKey && this.file?.residence) out.unshift({ street: this.file.residence.split(',')[0], city: this.file.residence.split(',').slice(1).join(',').trim(), source: 'Homestead exemption · ' + this.file.countyName + ' property roll', date: this.file.facts?.roll || '', label: 'Residence' });
      return out;
    },
    idTabs() { return [['overview', 'Overview'], ['social', 'Social', new Set(this.idSocial.map(c => c.kind)).size], ['emails', 'Email', this.idEmails.length], ['homes', 'Residences', this.idHomes.length], ['age', 'Age check']]; },
    idShared() {
      const x = this.dperson; if (!x) return [];
      const mine = new Set((x.contacts || []).map(c => String(c.value).toLowerCase()));
      return (this.file?.people || []).filter(y => y.key !== x.key && (y.contacts || []).some(c => mine.has(String(c.value).toLowerCase()))).map(y => y.name + ' shares an identifier');
    },
    storyTimeline() {
      const f = this.file; if (!f) return [];
      const d = v => v ? String(v).slice(0, 10) : '';
      const rows = [];
      (f.signals || []).forEach(g => g.date && rows.push({ date: d(g.date), by: g.source || 'County', text: g.label + (g.hint ? ' · ' + g.hint : '') }));
      (f.events || []).forEach(e => rows.push({ date: d(e.created_at), by: e.actor || 'Team', text: e.action + (e.detail ? ' · ' + e.detail : '') }));
      (f.notes || []).forEach(n => rows.push({ date: d(n.created_at), by: n.created_by || 'Team', text: 'Case note · ' + String(n.body).slice(0, 140) }));
      if (f.facts?.roll) rows.push({ date: f.facts.roll + '-01-01', by: (this.countyShort || f.county) + ' County', text: 'Property roll lists ' + f.ownerRaw + ' as owner' });
      const seen = new Set();
      return rows.filter(r => { const k = r.date + r.text; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => b.date.localeCompare(a.date));
    },
    storyEntities() {
      const g = { 'Deed owners': [], 'Contacts and representatives': [], 'Family connections': [] };
      this.visiblePeople.forEach(x => {
        if (x.key === this.file?.ownerKey || (/owner|company|estate/i.test(x.role) && !/possible/i.test(x.role))) g['Deed owners'].push(x);
        else if (/lead|care of|rep|contact/i.test(x.role)) g['Contacts and representatives'].push(x);
        else g['Family connections'].push(x);
      });
      return Object.entries(g).filter(e => e[1].length);
    },
    storyDupes() {
      const m = new Map();
      (this.file?.people || []).forEach(x => { const k = String(x.name).toLowerCase().replace(/[^a-z ]/g, '').trim(); if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
      return [...m.values()].filter(v => v.length > 1).map(v => ({ name: v[0].name, count: v.length, where: v.map(x => x.role + ' · ' + x.source).join('  |  ') }));
    },
    dperson() { const k = this.dlg?.key; return k ? (this.file?.people || []).find(x => x.key === k) || null : null; },
    reviewText() {
      const p = this.pendingHere, o = this.owner;
      if (p.length) return `${p[0].name} may be ${o.name}’s ${p[0].role.toLowerCase() === 'possible relative' ? 'relative' : p[0].role.toLowerCase()}. Check the source before accepting this relationship.`;
      if (this.visiblePeople.length > 1) return 'All visible links have been reviewed. Open a person to inspect evidence, add a contact or follow a connection.';
      return 'Start with the deed owner. Add a relative from a source you can verify.';
    },
    layout() {
      const people = this.visiblePeople, root = people[0];
      if (!root) return { nodes: [], lines: [], more: 0 };
      const rest = people.slice(1), top = [], mid = [], bot = [];
      for (const x of rest) (TOP.includes(x.role) ? top : BOTTOM.includes(x.role) ? bot : mid).push(x);
      const place = [], CAP = { top: 4, mid: 2, bot: 4 };
      const rows = { top: top.slice(0, CAP.top), mid: mid.slice(0, CAP.mid), bot: bot.slice(0, CAP.bot) };
      let spill = [...mid.slice(CAP.mid), ...top.slice(CAP.top), ...bot.slice(CAP.bot)];
      for (const r of ['bot', 'top']) while (rows[r].length < CAP[r] && spill.length) rows[r].push(spill.shift());
      let shown = 1 + rows.top.length + rows.mid.length + rows.bot.length;
      while (shown > 9) { const r = rows.bot.length > rows.top.length ? 'bot' : 'top'; spill.unshift(rows[r].pop()); shown--; }
      const RX = 405, RY = this.multi || rows.top.length ? 213 : 220, spread = n => Array.from({ length: n }, (_, i) => 405 + (i - (n - 1) / 2) * 200);
      place.push({ ...root, x: RX, y: RY });
      spread(rows.top.length).forEach((x, i) => place.push({ ...rows.top[i], x, y: 66, row: 'top' }));
      spread(rows.bot.length).forEach((x, i) => place.push({ ...rows.bot[i], x, y: 359, row: 'bot' }));
      rows.mid.forEach((p, i) => place.push({ ...p, x: i ? 638 : 172, y: RY, row: 'mid' }));
      const lines = place.slice(1).map(n => {
        let d;
        if (n.row === 'top') d = `M${RX} ${RY - 45}V140H${n.x}V104`;
        else if (n.row === 'bot') d = `M${RX} ${RY + 45}V290H${n.x}V321`;
        else d = n.x < RX ? `M${RX - 101} ${RY}H${n.x + 88}` : `M${RX + 101} ${RY}H${n.x - 88}`;
        return { key: n.key, d, pending: n.status === 'Pending' };
      });
      return { nodes: place, lines, more: spill.length };
    },
    pathSteps() { if (!this.file || !this.pathTo) return []; return this.chain(this.pathTo); },
    pathNote() {
      const s = this.pathSteps, open = s.find(x => x.status !== 'Documented');
      if (!s.length) return '';
      if (open) return `${open.name} is the first unresolved step. Review that link first; anyone who connects through them cannot be confirmed before it.`;
      return `Every step from ${s[0].name} to ${s.at(-1).name} is documented.`;
    },
    compareRows() {
      const x = this.dperson; if (!x) return [];
      return [...x.contacts.map(c => ({ kind: c.kind, value: c.value, source: c.source, seen: c.seen, state: c.state })), ...x.addresses.map(a => ({ kind: 'Mailing', value: a.street + (a.city ? ', ' + a.city : ''), source: a.source, seen: a.date, state: x.mailing && x.mailing.street === a.street ? 'Selected' : 'Reported' }))];
    },
    compareConflict() {
      const r = this.compareRows, mails = new Set(r.filter(c => c.kind === 'Mailing').map(c => c.value.toUpperCase())), phones = new Set(r.filter(c => c.kind === 'Phone' && c.state === 'Reported').map(c => c.value));
      if (mails.size > 1) return `${mails.size} different mailing addresses are on file. Pick the one with the newest dated source, and keep the others as history.`;
      if (phones.size > 1) return `${phones.size} different current phones are on file. Confirm which one reaches this person before using it.`;
      return '';
    },
    nextCheck() {
      if (!this.file) return '';
      const p = this.pendingHere[0];
      if (!this.liveContacts(this.owner).length) return 'No phone or email for the owner yet. Add the parcel to the trace queue and export it for BatchLeads.';
      if (p) return `Review ${p.name} (${p.role.toLowerCase()}) against ${p.source}. Confirm only with a second source.`;
      if (this.owner.estate) return 'The owner of record is an estate. Find the probate case and the personal representative before contacting family.';
      return 'The owner, mailing address and contacts are on file. Re-check the contacts in six months.';
    },
    dlgTitle() {
      const d = this.dlg; if (!d) return '';
      const T = { menu: 'Skip Hawk', zip: 'Filter portfolio by ZIP', file: 'Property file', network: 'Relationship explorer', path: 'Find a connection', person: 'Person profile', reviews: 'Relationship review', add: 'Add an adult connection', attach: 'Link a contact point', guide: 'Reverse Skip', candidates: 'Compare possible matches', radar: 'Hawk Radar', metrics: 'Portfolio insights', queue: 'Trace queue', notes: 'Case notes', events: 'Activity history', addresses: 'Address index', address: 'Address history', compare: 'Compare sources', identity: 'Identity history', story: 'Connection story', sources: 'Data connections', settings: 'Workspace settings', gallery: 'Tree gallery' };
      if (d.t === 'list') return { all: 'All properties', traced: 'Traced properties', multi: 'Properties with multiple signals', people: 'People directory', pending: 'Properties with pending reviews', search: 'Search properties & people' }[this.list.kind] || 'Properties';
      if (d.t === 'proof') return this.dperson?.key === this.file?.ownerKey ? 'Ownership records' : 'Relationship evidence';
      if (d.t === 'channel') return (d.c?.kind || 'Contact') + ' details';
      if (d.t === 'signal') return d.s?.label || 'Signal';
      return T[d.t] || 'Skip Hawk';
    },
    tourKey() { return this.tour >= 0 ? this.TOUR[this.tour].k : ''; },
    factLine() { const f = this.file?.facts || {}; return [f.beds ? f.beds + ' beds' : '', f.baths ? f.baths + ' baths' : '', f.sqft ? this.num(f.sqft) + ' sq ft' : '', f.year ? 'Built ' + f.year : ''].filter(Boolean).join(' · '); }
  },
  watch: {
    tour(n) { if (n >= 0) { const k = this.TOUR[n].k; this.reverseView = k === 'reverse'; } },
    tree() { this.$nextTick(this.fit); },
    reverseView() { this.$nextTick(this.fit); }
  },
  mounted() {
    this.appDark = document.documentElement.classList.contains('ww-app-theme-dark');
    this.mo = new MutationObserver(() => { this.appDark = document.documentElement.classList.contains('ww-app-theme-dark'); });
    this.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    this.canFull = !!document.documentElement.requestFullscreen;
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(this.$refs.root);
    document.addEventListener('fullscreenchange', this.onFull);
    window.addEventListener('keydown', this.onKey, true);
    this.fit();
    this.boot();
  },
  beforeUnmount() { this.ro?.disconnect(); this.mo?.disconnect(); document.removeEventListener('fullscreenchange', this.onFull); window.removeEventListener('keydown', this.onKey, true); clearTimeout(this.toastT); },
  methods: {
    dial,
    num(n) { return Number(n || 0).toLocaleString('en-US'); },
    money(n) { return '$' + Math.round(Number(n)).toLocaleString('en-US'); },
    initials(n) { return String(n || '?').split(/\s+/).filter(w => /^[A-Za-z]/.test(w)).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?'; },
    shortDate(d) { const x = new Date(String(d).length === 10 ? d + 'T12:00:00' : d); return isNaN(x) ? '' : x.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: x.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); },
    when(d) { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); },
    kindIcon(k) { return { Phone: 'phone', Email: 'mail', Website: 'globe', Facebook: 'facebook' }[k] || 'link'; },
    dotClass(s, n) { return s.code === 'EST' || s.code === 'TAX' || (n === 0 && s.seller) ? 'red' : s.seller ? 'gold' : 'cyan'; },
    liveContacts(x) { return (x?.contacts || []).filter(c => c.state !== 'Historical' && c.state !== 'Candidate'); },
    firstContact(x, k) { return this.liveContacts(x).find(c => c.kind === k) || null; },
    reviewable(x) { return x && (x.key.startsWith('add:') || x.key.startsWith('mail:')); },
    personName(k) { return (this.file?.people || []).find(x => x.key === k)?.name || 'Removed person'; },
    chain(key) {
      const by = new Map((this.file?.people || []).map(x => [x.key, x])), out = [];
      let x = by.get(key), g = 0;
      while (x && g++ < 12) { out.unshift(x); if (!x.via || x.key === this.file.ownerKey) break; x = by.get(x.via); }
      if (out[0] && out[0].key !== this.file.ownerKey && by.get(this.file.ownerKey)) out.unshift(by.get(this.file.ownerKey));
      return out;
    },
    say(t) { this.toast = t; clearTimeout(this.toastT); this.toastT = setTimeout(() => (this.toast = ''), 3600); },
    go(path) { if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path; },
    fit() {
      const el = this.$refs.root; if (!el) return;
      this.width = el.clientWidth; this.vw = window.innerWidth;
      this.$nextTick(() => {
        const c = this.$refs.canvas; if (c) this.treeZ = Math.min(1.25, c.clientWidth / 810);
        const m = this.$refs.mapframe; if (m) this.mapZ = Math.min(1, m.clientWidth / 810);
      });
    },
    onFull() { this.isFull = document.fullscreenElement === this.$refs.root; this.$nextTick(this.fit); },
    toggleFull() { if (document.fullscreenElement) document.exitFullscreen?.(); else this.$refs.root.requestFullscreen?.().catch(() => this.say('Full screen is not available here.')); },
    toggleNavy() { this.navyPref = !this.navy; store.set('skipHawk.navy', this.navyPref); },
    setScene(n) { this.scene = n; store.set('skipHawk.scene', n); this.say(n >= 0 ? this.SCENES[n].name + ' selected.' : 'Dark map selected.'); },
    onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopImmediatePropagation(); if (this.dlg?.t === 'list') this.$refs.listInput?.focus(); else this.openList('search'); }
      else if (e.key === 'Escape' && (this.dlg || this.tour >= 0)) { e.stopImmediatePropagation(); this.closeTop(); }
    },
    closeTop() { if (this.dlg) this.close(); else if (this.tour >= 0) this.tour = -1; },
    startTour() { this.dlg = null; this.tour = 0; },

    async boot() {
      this.loadError = '';
      this.loadSummary();
      this.loadQueueCount();
      const u = new URLSearchParams(window.location.search), p = u.get('parcel');
      let start = null;
      if (p && p.includes(':')) { const [county, parcel] = p.split(':'); start = { county, parcel }; }
      if (!start) start = store.get('skipHawk.last', null);
      if (!start) { try { start = await send('GET', '/api/v1/skip-hawk/start'); } catch (e) { this.loadError = e.message; } }
      if (start) await this.loadFile(start.county, start.parcel, u.get('person') || null);
    },
    async loadSummary() {
      try { this.summary = await send('GET', '/api/v1/skip-hawk/summary' + (this.zip !== 'All ZIPs' ? '?zip=' + this.zip : '')); } catch (e) { this.loadError = 'Could not load the portfolio totals. ' + e.message; }
    },
    async loadQueueCount() { try { this.queue = await send('GET', '/api/v1/skip-hawk/queue'); this.queueCount = this.queue.waiting.length; } catch (e) { /* the button still opens */ } },
    async loadFile(county, parcel, focus) {
      this.loading = true;
      try {
        const f = await send('GET', `/api/v1/skip-hawk/file/${encodeURIComponent(county)}/${encodeURIComponent(parcel)}`);
        const same = this.file && this.file.county === f.county && this.file.parcel === f.parcel;
        this.file = f;
        if (focus && f.people.some(x => x.key === focus)) this.focusKey = focus;
        else if (!same || !f.people.some(x => x.key === this.focusKey && x.status !== 'Rejected')) this.focusKey = f.ownerKey;
        store.set('skipHawk.last', { county: f.county, parcel: f.parcel });
        try { const u = new URL(window.location.href); u.searchParams.set('parcel', f.county + ':' + f.parcel); u.searchParams.delete('person'); window.history.replaceState(window.history.state, '', u); } catch (e) { /* ignore */ }
        this.loadError = '';
      } catch (e) {
        if (/not on the county roll|Unknown parcel/.test(e.message)) { store.set('skipHawk.last', null); }
        this.loadError = e.message;
      } finally { this.loading = false; this.$nextTick(this.fit); }
    },
    reload() { return this.file ? this.loadFile(this.file.county, this.file.parcel, this.focusKey) : null; },
    async openFile(county, parcel, focus) {
      if (!county || !parcel) return;
      this.dlg = null; this.stack = [];
      await this.loadFile(county, parcel, focus);
      if (focus && focus !== this.file?.ownerKey) this.reverseView = false;
    },
    focus(key) { this.focusKey = key; this.reverseView = false; },

    open(t, extra = {}) {
      if (this.dlg && this.dlg.t !== 'menu') this.stack.push(this.dlg);
      else this.stack = [];
      this.form = {};
      this.dlg = { t, ...extra };
      if (t === 'add') this.form = { relation: 'Sister', via: this.file?.ownerKey || 'owner', name: '', source: '', evidence: '' };
      if (t === 'attach') this.form = { kind: extra.kind || 'Phone', value: '', source: '', state: 'Reported', seen: '' };
      if (t === 'address') this.form = { street: '', city: '', source: '' };
      if (t === 'path') this.pathTo = extra.to && extra.to !== this.file?.ownerKey ? extra.to : (this.visiblePeople.find(x => x.key !== this.file?.ownerKey)?.key || '');
      if (t === 'channel') this.loadChannel(extra.c);
      if (t === 'reviews') this.loadReviews();
      if (t === 'queue') this.loadQueueCount();
      if (t === 'events') send('GET', '/api/v1/skip-hawk/events').then(j => (this.events = j.events)).catch(e => this.say(e.message));
      if (t === 'sources') send('GET', '/api/v1/skip-hawk/sources').then(j => (this.sources = j)).catch(e => this.say(e.message));
      if (t === 'network') this.$nextTick(this.fit);
    },
    back() { this.dlg = this.stack.pop() || null; this.form = {}; },
    close() { this.dlg = null; this.stack = []; this.form = {}; },
    nav(k) {
      this.dlg = null; this.stack = [];
      const m = { home: () => {}, search: () => this.openList('search'), queue: () => this.openQueue(), list: () => this.openList('all'), radar: () => this.open('radar'), proof: () => this.open('proof', { key: this.file?.ownerKey }), metrics: () => this.open('metrics'), network: () => this.open('network'), directory: () => this.openList('people'), reverse: () => { this.reverseView = true; }, reviews: () => this.open('reviews'), events: () => this.open('events'), notes: () => this.open('notes'), addresses: () => this.open('addresses'), sources: () => this.open('sources'), settings: () => this.open('settings') };
      (m[k] || m.home)();
    },
    dest(k) {
      if (k === 'file') { if (this.file?.propertyId) this.go('/properties?view=call&property=' + this.file.propertyId); else this.open('file'); }
      else if (k === 'radar') this.open('radar');
      else if (k === 'contacts') this.go('/contacts');
      else this.open('addresses');
    },
    openQueue() { this.open('queue'); },
    openList(kind) {
      this.list = { kind, q: '', page: 0, size: 8, total: 0, rows: [], loading: true, more: false };
      this.dlg = null; this.stack = [];
      this.dlg = { t: 'list' };
      this.loadList(0);
      this.$nextTick(() => this.$refs.listInput?.focus());
    },
    async loadList(page) {
      const L = this.list; L.loading = true;
      try {
        const z = this.zip !== 'All ZIPs' ? '&zip=' + this.zip : '';
        const j = L.kind === 'people'
          ? await send('GET', `/api/v1/skip-hawk/directory?q=${encodeURIComponent(L.q)}&page=${page}`)
          : await send('GET', `/api/v1/skip-hawk/search?kind=${L.kind === 'search' ? 'all' : L.kind}&q=${encodeURIComponent(L.q)}&page=${page}${z}`);
        Object.assign(L, { rows: j.rows, total: j.total, page: j.page, size: j.size, more: !!j.more });
      } catch (e) { this.say(e.message); } finally { L.loading = false; }
    },
    setZip(z) { this.zip = z; store.set('skipHawk.zip', z); this.summary = null; this.loadSummary(); this.close(); },
    async loadReviews() { try { const j = await send('GET', '/api/v1/skip-hawk/reviews'); this.otherReviews = j.reviews.filter(r => !(this.file && r.county === this.file.county && r.parcel === this.file.parcel)); } catch (e) { this.otherReviews = []; } },
    async loadChannel(c) {
      this.channelMatches = null;
      if (!c) return;
      const kind = c.kind === 'Phone' || c.kind === 'Email' || c.kind === 'Website' ? c.kind : 'Social';
      try { const j = await send('GET', `/api/v1/skip-hawk/reverse?kind=${kind}&value=${encodeURIComponent(c.value)}`); this.channelMatches = j.results.filter(m => !(this.file && m.county === this.file.county && m.parcel === this.file.parcel && (m.key === this.dlg?.key || !m.key))); } catch (e) { this.channelMatches = []; }
    },
    reverseFrom(c) {
      const m = { Phone: 1, Email: 2, Website: 3 }[c.kind] ?? 0;
      this.rmode = m; this.rform[this.RKEYS[m]] = c.value; this.reverseView = true; this.close(); this.runReverse();
    },
    tryExample() {
      const o = this.owner, ph = this.firstContact(o, 'Phone'), em = this.firstContact(o, 'Email');
      const parts = String(o.name || '').split(' ');
      if (this.rmode === 1 && ph) this.rform.phone = ph.value;
      else if (this.rmode === 2 && em) this.rform.email = em.value;
      else if (this.rmode === 0 || this.rmode === 3) { this.rmode = 0; this.rform.social = ''; this.rform.first = parts[0] || ''; this.rform.last = parts.at(-1) || ''; }
      else { this.rmode = 0; this.rform.first = parts[0] || ''; this.rform.last = parts.at(-1) || ''; this.say('No ' + (this.rmode === 1 ? 'phone' : 'email') + ' on file for this owner, so the example uses the owner’s name.'); }
    },
    async runReverse() {
      const k = ['Social', 'Phone', 'Email', 'Website'][this.rmode], v = this.rform[this.RKEYS[this.rmode]];
      if (!String(v || '').trim() && !(this.rmode === 0 && this.rform.first.trim() && this.rform.last.trim())) { this.say(this.rmode === 0 ? 'Enter a profile URL or the first and last name.' : 'Enter the ' + k.toLowerCase() + ' first.'); return; }
      this.busy = true;
      try { const j = await send('GET', `/api/v1/skip-hawk/reverse?kind=${k}&value=${encodeURIComponent(v || '')}&first=${encodeURIComponent(this.rform.first)}&last=${encodeURIComponent(this.rform.last)}`); this.rresult = j.results; }
      catch (e) { this.say(e.message); } finally { this.busy = false; }
    },
    openMatch(m) { if (m.county && m.parcel) this.openFile(m.county, m.parcel, m.key || undefined); else this.say('This contact is not linked to a property yet. Open them from Seller Leads.'); },
    copyAddress(x) {
      const t = [x.name, x.mailing.street, x.mailing.city].filter(Boolean).join('\n');
      navigator.clipboard?.writeText(t).then(() => this.say('Address copied.'), () => this.say('Copy is not available here.'));
    },

    async act(fn, ok) {
      if (this.busy) return;
      this.busy = true;
      try { await fn(); if (ok) this.say(ok); return true; } catch (e) { this.say(e.message); return false; } finally { this.busy = false; }
    },
    base() { return `/api/v1/skip-hawk/file/${encodeURIComponent(this.file.county)}/${encodeURIComponent(this.file.parcel)}`; },
    async savePerson() {
      const f = this.form;
      const done = await this.act(async () => { const j = await send('POST', this.base() + '/people', { name: f.name, relation: f.relation, via: f.via, source: f.source, evidence: f.evidence }); await this.reload(); this.loadSummary(); this.focusKey = j.key; }, 'Saved for review.');
      if (done) this.close();
    },
    async decide(x, status) {
      const done = await this.act(async () => { await send('POST', this.base() + '/decisions', { key: x.key, status, reason: this.form.reason }); await this.reload(); this.loadSummary(); }, { Documented: 'Link confirmed.', Rejected: 'Link rejected. It stays in the decision log.', Pending: 'Review reopened.' }[status]);
      if (done) { this.form.reason = ''; if (status === 'Rejected') this.close(); }
    },
    async saveContact() {
      const f = this.form, key = this.dlg.key;
      const done = await this.act(async () => { await send('POST', this.base() + '/contacts', { key, kind: f.kind, value: f.value, source: f.source, state: f.state, seen: f.seen }); await this.reload(); this.loadSummary(); }, 'Identifier saved.');
      if (done) this.back();
    },
    async removeContact(c) {
      const done = await this.act(async () => { await send('DELETE', this.base() + '/contacts/' + c.id + '?reason=' + encodeURIComponent(this.form.reason || '')); await this.reload(); this.loadSummary(); }, 'Removed from the profile.');
      if (done) this.back();
    },
    async chooseAddress(x, a) {
      const body = a ? { key: x.key, street: a.street, city: a.city, source: a.source } : { key: x.key, street: this.form.street, city: this.form.city, source: this.form.source };
      const done = await this.act(async () => { await send('POST', this.base() + '/addresses', body); await this.reload(); }, 'Mailing address selected.');
      if (done && !a) this.form = { street: '', city: '', source: '' };
    },
    async saveNote() {
      const done = await this.act(async () => { await send('POST', this.base() + '/notes', { body: this.form.note }); await this.reload(); }, 'Note saved.');
      if (done) this.form.note = '';
    },
    async saveStory() {
      const s = this.visiblePeople.filter(y => y.key !== this.file.ownerKey).map(y => `${y.name} (${y.role}, ${y.status})`).join('; ');
      const body = `Connection story · ${this.owner.name}\nOwner: ${this.file.ownerRaw} (county roll)\nMailing: ${this.owner.mailing ? this.owner.mailing.street + ', ' + this.owner.mailing.city : 'none'}\nContacts: ${this.liveContacts(this.owner).map(c => c.kind + ' ' + c.value).join(', ') || 'none'}\nPeople: ${s || 'owner only'}\nNext check: ${this.nextCheck}`;
      await this.act(async () => { await send('POST', this.base() + '/notes', { body }); await this.reload(); }, 'Story saved to case notes.');
    },
    async queueCurrent() {
      if (!this.file) return;
      await this.act(async () => { const j = await send('POST', '/api/v1/skip-hawk/queue', { items: [{ county: this.file.county, parcel: this.file.parcel }] }); await Promise.all([this.loadQueueCount(), this.reload()]); if (!j.added) throw new Error('This property is already waiting in the queue.'); }, 'Added to the trace queue.');
    },
    async queueUntraced() {
      await this.act(async () => { const j = await send('POST', '/api/v1/skip-hawk/queue', { untraced: true, zip: this.zip !== 'All ZIPs' ? this.zip : '' }); await this.loadQueueCount(); this.say(j.added ? `${j.added} untraced ${j.added === 1 ? 'property' : 'properties'} added.` : 'Nothing new to add.'); });
    },
    async dequeue(q) { await this.act(async () => { await send('DELETE', `/api/v1/skip-hawk/queue/${encodeURIComponent(q.county)}/${encodeURIComponent(q.parcel)}`); await this.loadQueueCount(); if (this.file && q.parcel === this.file.parcel) await this.reload(); }, 'Removed from the queue.'); },
    exportQueue() { window.location.href = '/api/v1/skip-hawk/queue/export'; },
    exportCase() {
      if (!this.file) return;
      const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`, rows = [['Person', 'Role', 'Status', 'Source', 'Type', 'Value', 'Identifier source', 'Seen']];
      for (const x of this.file.people) {
        const items = [...x.contacts.map(c => [c.kind, c.value, c.source, c.seen]), ...(x.mailing ? [['Mailing', x.mailing.street + ', ' + x.mailing.city, x.mailing.source, '']] : [])];
        if (!items.length) rows.push([x.name, x.role, x.status, x.source, '', '', '', '']);
        for (const it of items) rows.push([x.name, x.role, x.status, x.source, ...it]);
      }
      const blob = new Blob([rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `skip-hawk-${this.file.parcel}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
  }
};
</script>

<style scoped>
.sh { --gold: #ffda79; --aqua: #72ceff; --line: #294762; --dim: #a9bed3; --green: #65e4bc; --panel: linear-gradient(125deg, #102740, #0a1b2f 84%); --edge: #30506e;
  position: relative; min-height: 100%; color: #f4f9ff; background: radial-gradient(ellipse at 50% 0, #153450, transparent 64%), #050f1d; font-family: Inter, system-ui, sans-serif; font-size: 15px; border-radius: 14px; overflow: hidden; }
.sh-page { container-type: inline-size; }
.sh.full { border-radius: 0; overflow: auto; height: 100vh; }
.sh :where(button) { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; text-align: left; box-shadow: none; min-height: 0; min-width: 0; height: auto; width: auto; line-height: inherit; letter-spacing: inherit; text-transform: none; border-radius: 0; }
.sh :where(button:disabled) { cursor: default; opacity: .55; }
.sh :where(input, select, textarea) { font: inherit; }
.sh :where(h1, h2, h3, h5, p) { margin: 0; }
.sh button:focus-visible, .sh input:focus-visible, .sh select:focus-visible, .sh textarea:focus-visible { outline: 2px solid var(--gold) !important; outline-offset: 2px; }
.end { margin-left: auto !important; }
.sh-fl { flex: 1; min-width: 0; }
.sh-ell { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sh-row { display: flex; align-items: center; gap: 10px; }
.sh small { font-size: 13.5px; color: var(--dim); }
.sh-gold, .sh-motto { color: var(--gold); }
.red { color: #ff888b !important; }
.dim { color: var(--dim); }
.flip { transform: rotate(180deg); }

/* strip (Alex's header line, under the app's own header) */
.sh-strip { display: flex; align-items: center; gap: 22px; height: 52px; padding: 0 18px; background: linear-gradient(110deg, #09192d, #050f1c); border-bottom: 1px solid #366b96; color: #fff; }
.sh-motto { font-weight: 750; font-size: 14px; white-space: nowrap; }
.sh-pillars { letter-spacing: 2px; font-size: 12.5px; white-space: nowrap; }
.sh-live { margin-left: auto; display: flex; align-items: center; gap: 7px; font-size: 13px; letter-spacing: .5px; color: #b9cde0; white-space: nowrap; }
.sh-live i { width: 8px; height: 8px; border-radius: 50%; background: #65e4bc; box-shadow: 0 0 9px #65e4bc; }
.sh .sh-short { display: inline-flex !important; align-items: center; gap: 6px; height: 34px !important; padding: 0 12px !important; border-radius: 7px !important; border: 1px solid #3b5d7b !important; background: #10263c !important; color: #e2ecff !important; font-weight: 650; font-size: 13.5px; white-space: nowrap; }
.sh .sh-tourbtn { border-color: #f0c35a !important; color: #ffe08a !important; }

.sh-shell { display: flex; }
.sh-aside { width: 228px; flex: none; background: #091a2b; border-right: 1px solid var(--line); padding: 8px 12px 120px; position: relative; }
.sh-aside h5, .sh-navh { color: #67bce9; font-size: 12px; letter-spacing: 1.15px; text-transform: uppercase; margin: 17px 8px 5px; }
.sh .sh-item { display: flex; align-items: center; gap: 11px; width: 100%; height: 34px; font-size: 15px; color: #c9d9e9; padding-left: 9px; border-radius: 6px; }
.sh .sh-item :deep(svg) { color: #91afca; }
.sh .sh-item:hover:not(.on) { background: #20405c; }
.sh .sh-item.on { background: linear-gradient(#ffe597, #f2bd4c); color: #0a1b30; font-weight: 750; }
.sh .sh-item.on :deep(svg) { color: inherit; }
.sh-rail { position: absolute; bottom: 18px; left: 17px; right: 17px; padding: 14px 9px 0; color: #92bad9; font-size: 13.5px; line-height: 1.6; border-top: 1px solid #36506b; }
.sh-main { flex: 1; min-width: 0; padding: 0 22px 18px; }

.sh-title { display: flex; align-items: center; gap: 14px; min-height: 88px; flex-wrap: wrap; padding: 10px 0; }
.sh-title > * { flex: none; }
.sh-title h1 { font-size: 37px; letter-spacing: -1.5px; font-weight: 800; color: inherit; white-space: nowrap; }
.sh-title h1 span { color: var(--gold); }
.sh-sub { border-left: 1px solid #45617c; padding: 4px 0 4px 18px; font-size: 17px; color: #bfd3e6; white-space: nowrap; }
.sh .sh-menu { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 9px; border: 1px solid #355672; background: #10263c; }
.sh .sh-field, .sh .sh-zip { display: flex; align-items: center; gap: 12px; height: 45px; padding: 0 16px; border-radius: 8px; border: 1px solid #355672; background: #08192c; color: #b1c5dc; }
.sh .sh-searchbar { margin-left: auto; flex: 1 1 200px; max-width: 520px; min-width: 200px; }
.sh .sh-searchbar small { border: 1px solid #36516a; border-radius: 4px; padding: 2px 7px; font-size: 12px; white-space: nowrap; }
.sh .sh-zip { background: #10263c; color: #e2ecff; font-weight: 650; gap: 18px; white-space: nowrap; }
.sh .sh-primary { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 45px; padding: 0 18px; border-radius: 8px; background: linear-gradient(#ffe597, #f2bd4c) !important; color: #0a1b30 !important; border: 1px solid #ffd570 !important; font-weight: 750; white-space: nowrap; }
.sh .sh-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 38px; padding: 0 14px; border-radius: 8px; border: 1px solid #355672 !important; background: #10263c !important; color: #e2ecff !important; font-weight: 650; font-size: 14px; white-space: nowrap; }
.sh .sh-btn:hover:not(:disabled) { border-color: #5d8db6 !important; }
.sh .sh-link { color: var(--aqua); font-weight: 650; font-size: 14px; white-space: nowrap; }
.sh .sh-link:hover { text-decoration: underline; }
.sh .sh-wide { width: 100%; }

.sh-kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px; }
.sh .sh-kpi { display: flex; align-items: center; gap: 15px; padding: 16px; min-height: 100px; background: var(--panel); border: 1px solid var(--edge); border-radius: 13px; box-shadow: inset 0 1px #ffffff0c, 0 7px 20px #0002; color: inherit; }
.sh .sh-kpi:hover { border-color: #4d7aa3; }
.sh-kpi i { display: grid; place-items: center; width: 48px; height: 48px; flex: none; border-radius: 14px; color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent); }
.sh-kpi > div { min-width: 0; }
.sh-kpi label { display: block; font-weight: 550; color: #d6e5f3; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
.sh-kpi b { display: block; font-size: 30px; letter-spacing: -1px; line-height: 38px; color: var(--accent); }
.sh-kpi small { display: block; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sh-short-label { display: none; }

.sh-error { display: flex; align-items: center; gap: 10px; margin: 12px 0 0; padding: 11px 14px; border-radius: 9px; background: #4a2634; color: #ffc2c5; }
.sh-error button { color: #fff; text-decoration: underline; margin-left: auto; }

.sh-body { display: grid; grid-template-columns: minmax(270px, 365fr) minmax(0, 812fr) minmax(300px, 435fr); gap: 16px; margin: 16px 0; align-items: stretch; }
.sh-panel { background: var(--panel); border: 1px solid var(--edge); border-radius: 13px; overflow: hidden; box-shadow: inset 0 1px #ffffff0c, 0 7px 20px #0002; min-width: 0; display: flex; flex-direction: column; }
.sh-h { display: flex; align-items: center; gap: 12px; padding: 0 18px; min-height: 57px; font-size: 18px; white-space: nowrap; font-weight: 700; background: linear-gradient(180deg, #163554, #0e253c); border-bottom: 1px solid var(--line); color: #fff; }
.sh-h > :deep(svg) { color: var(--gold); flex: none; }
.sh-h small { font-weight: 500; font-size: 13.5px; color: #d6e2ed; }
.sh-h .sh-link { color: #a1dfff; }
.sh .tour { outline: 3px solid var(--gold) !important; outline-offset: 3px; box-shadow: 0 0 0 9px #f4bc4330 !important; position: relative; z-index: 2; }

.sh .sh-house { display: flex; flex-direction: column; justify-content: flex-end; gap: 4px; width: 100%; height: 194px; padding: 17px 19px; color: #fff; position: relative;
  background: linear-gradient(transparent 38%, #08182afa), radial-gradient(ellipse at 70% 30%, #2a5b86, transparent 60%), linear-gradient(160deg, #1f4a72, #0b2036); }
.sh-house-ico { position: absolute; top: 34px; left: 50%; transform: translateX(-50%); opacity: .35; color: #cfe6ff; }
.sh-house b { font-size: 24px; text-shadow: 0 2px 5px #000; line-height: 1.15; }
.sh-pad { padding: 16px 19px; }
.sh .sh-owner { display: flex; align-items: center; gap: 12px; width: 100%; margin: 14px 0 10px; }
.sh-owner b { display: block; font-size: 18px; margin-bottom: 2px; }
.sh-owner b.sh-ell, .sh-who b.sh-ell { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.2; overflow-wrap: anywhere; }
.sh-av { display: grid; place-items: center; width: 39px; height: 39px; flex: none; border-radius: 50%; font-weight: 700; font-size: 14px; background: linear-gradient(120deg, #225480, #163c64); color: #c4e9ff; border: 1px solid #437597; }
.sh-av.gold { background: linear-gradient(135deg, #ffe698, #e6ac3f); color: #2d220e; border: 0; }
.sh-av.big { width: 54px; height: 54px; font-size: 18px; }
.sh-badge { font-size: 11.5px; letter-spacing: .35px; text-transform: uppercase; font-weight: 700; padding: 5px 8px; background: #103c37; color: var(--green); border-radius: 5px; white-space: nowrap; }
.sh-badge.alert { color: #ff9a9d; background: #4a2634; }
.sh .sh-line { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 4px; border-bottom: 1px solid var(--line); font-size: 15px; }
.sh .sh-line:hover, .sh .sh-clickrow:hover:not(:disabled), .sh .sh-crow:hover, .sh .sh-svc:hover { background-color: #20405c; }
.sh-line :deep(svg) { color: #91afca; flex: none; }
.sh-radar-h { margin: 16px 0 2px; }
.sh .sh-gold-link { display: flex; align-items: center; gap: 9px; color: var(--gold); font-weight: 650; }
.sh-sig span { display: flex; align-items: center; min-width: 0; }
.sh-sig:last-child { border-bottom: 0; }
.sh-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: currentColor; box-shadow: 0 0 9px currentColor; margin-right: 9px; flex: none; }
.sh-dot.red { color: #ff7d85; } .sh-dot.gold { color: #f0b549; } .sh-dot.cyan { color: #5cb8f0; }
.sh-dot.doc { color: #39765d; box-shadow: none; } .sh-dot.maybe { color: #b47139; box-shadow: none; } .sh-dot.own { color: #dca038; box-shadow: none; }
.sh-p { font-size: 14.5px; color: #bfd1e2; line-height: 1.5; margin: 8px 0; }

.sh-count { white-space: nowrap; }
.sh .sh-graphbtn { display: inline-flex; align-items: center; height: 32px; padding: 0 11px; border-radius: 7px; background: #fff !important; color: #214363 !important; border: 1px solid #9cb9d1 !important; font-size: 13.5px; font-weight: 650; white-space: nowrap; }
.sh-canvas, .sh-mapframe { position: relative; overflow: hidden; background: #07182b; }
.sh-graph { position: absolute; top: 0; left: 0; width: 810px; height: 454px; transform-origin: 0 0; background: radial-gradient(ellipse at 58% 45%, #16334f, transparent 65%), radial-gradient(#27425a 1px, transparent 1px) 0 0 / 18px 18px, #07182b; }
.sh-graph.woodland { background: linear-gradient(#ffffff10, #0000001a), var(--tree) center / cover no-repeat, #1c2a1a; }
.sh-graph > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.sh-graph path { stroke: #528db9; }
.sh-graph.woodland path { stroke: #fffbe9; filter: drop-shadow(0 1px 2px #0007); }
.sh-graph path.pend { stroke-dasharray: 6 4; stroke: #c49dff; }
.sh-graph.woodland path.pend { stroke: #ffd7a8; }
.sh .sh-node { position: absolute; display: flex; align-items: center; gap: 9px; width: 176px; height: 72px; padding: 9px; transform: translate(-50%, -50%); border-radius: 11px; background: linear-gradient(120deg, #173753, #10263d); border: 1px solid #447ca4; box-shadow: 0 6px 15px #0004; color: #fff; transition: transform .12s; }
.sh .sh-node:hover { transform: translate(-50%, -54%); border-color: #78b6e6; }
.sh-nt { min-width: 0; }
.sh-node b { font-size: 14px; overflow: hidden; max-width: 120px; margin-bottom: 3px; white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.15; }
.sh-node small { display: block; font-size: 12.5px !important; color: #b9d9ef !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 118px; }
.sh-node .sh-av { width: 36px; height: 36px; font-size: 13px; }
.sh .sh-node.root { width: 202px; height: 88px; border: 2px solid #f6c95f; background: linear-gradient(120deg, #413829, #1e2934); box-shadow: 0 0 30px #fcc24926; }
.sh-node.root .sh-av { background: linear-gradient(135deg, #ffe698, #e6ac3f); color: #2d220e; border: 0; }
.sh-node.root small { color: var(--gold) !important; }
.sh-node.root b { font-size: 15.5px; max-width: 142px; white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.15; }
.sh .sh-node.maybe { border: 1.5px dashed #ac9ff1; background: #202541; }
.sh-node.maybe .sh-av { background: #3b3562; color: #d4caff; border-color: #7867b8; }
.sh-node.maybe small { color: #c6b7ff !important; }
.sh .sh-node.focused { outline: 3px solid #72ceff; outline-offset: 2px; }
.sh-graph.woodland .sh-node { background: #fffffff5; border: 1.5px solid #8baf96; color: #1b3f33; box-shadow: 0 4px 10px #3c422830; }
.sh-graph.woodland .sh-node small { color: #4a6858 !important; }
.sh-graph.woodland .sh-node .sh-av { background: #e3efe6; color: #2c5a45; border-color: #b7d2bf; }
.sh-graph.woodland .sh-node.root { background: linear-gradient(125deg, #1f4934, #0d2c22); color: #fff; border: 2px solid #edb543; box-shadow: 0 0 0 6px #f4bc4330, 0 8px 17px #0c294833; }
.sh-graph.woodland .sh-node.root small { color: #ffda79 !important; }
.sh-graph.woodland .sh-node.root .sh-av { background: #ffda79; color: #35270e; }
.sh-graph.woodland .sh-node.maybe { background: #fffbf3f7; border: 1.5px dashed #a36232; color: #633d21; }
.sh-graph.woodland .sh-node.maybe .sh-av { background: #f4e5d2; color: #844825; border-color: #e1c6a6; }
.sh-graph.woodland .sh-node.maybe small { color: #90562f !important; }
.sh-expand { position: absolute !important; top: 14px; right: 14px; }
.sh-legend { position: absolute; left: 14px; bottom: 14px; display: flex; align-items: center; gap: 18px; padding: 7px 12px; border-radius: 9px; background: #ffffffe8; color: #315379; font-size: 13.5px; font-weight: 600; }
.sh-graph.night .sh-legend { background: #0b1f34e6; color: #cfe0ee; }
.sh-solo-note { position: absolute; left: 50%; top: 300px; transform: translateX(-50%); width: 430px; text-align: center; padding: 9px 14px; border-radius: 9px; background: #0b1f34d9; color: #e8f2fb; font-size: 14px; }
.sh-maplist { max-height: 454px; overflow: auto; padding: 6px 12px; }
.sh-proof { border-top: 1px solid #355574; padding: 15px 20px; margin-top: auto; }

.sh-switcher { padding: 0; gap: 0; }
.sh .sh-switcher button { flex: 1; display: flex; align-items: center; justify-content: center; gap: 9px; height: 57px; font-size: 16px; font-weight: 700; color: #d6e2ed; }
.sh .sh-switcher button.chosen { background: #163b5e; color: #ffda79; box-shadow: inset 0 -3px #ffda79; }
.sh .sh-switcher button :deep(svg) { color: inherit; }
.sh-who b { font-size: 18px; display: block; }
.sh-mailcard { margin: 14px 0 10px; padding: 13px 14px; border-radius: 11px; background: #0f3a33; border: 1px solid #2f7a68; }
.sh-mailcard.empty { background: #112b45; border-color: #325778; }
.sh-tiny { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.1px; color: #94b4cf; display: block; }
.sh-mailcard .sh-tiny { color: #9fe0c9; }
.sh-sel { font-weight: 700; color: #9fe0c9 !important; }
.sh-mail-street, .sh-mail-city { display: block; font-size: 17px; line-height: 1.3; }
.sh-mail-street { margin-top: 6px; }
.sh-mailcard > small { display: block; margin: 3px 0 9px; }
.sh-resi { margin: 12px 0 8px; }
.sh-resi small, .sh-resi b { display: block; }
.sh-resi b { font-size: 14.5px; margin-top: 3px; }
.sh .sh-crow { display: flex; align-items: center; gap: 12px; width: 100%; padding: 9px 4px; border-radius: 6px; }
.sh-crow :deep(svg) { color: var(--aqua); flex: none; }
.sh-crow small, .sh-crow b { display: block; }
.sh-crow b { font-size: 15px; }
.sh-evrow { margin: 12px 0; }
.sh-actions2 { gap: 10px; }
.sh-actions2 > * { flex: 1; }
.sh-dtabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; }
.sh .sh-dtabs button { padding: 7px 13px; border-radius: 7px; border: 1px solid #355672; color: #cfe0f1; font-size: 13px; font-weight: 600; background: transparent; }
.sh .sh-dtabs button.on { background: linear-gradient(180deg, #f6d27a, #e1ae47) !important; color: #2b200b !important; border-color: #e1ae47; }
.sh-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 6px; }
.sh .sh-tile { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; padding: 12px; border-radius: 10px; border: 1px solid #2f5170; background: #0c2238; color: #eaf3fc; text-align: left; }
.sh-tile small { color: #9fb7d0; font-size: 12px; }
.sh-tile b { font-size: 22px; }
.sh-tile span { color: #8fc6ff; font-size: 12px; }
.sh.paper .sh-dtabs button { color: #1d3a57; border-color: #c9d6e3; }
.sh.paper .sh-tile { background: #f3f7fb; border-color: #d2dde8; color: #13283d; }
.sh.paper .sh-tile small { color: #5a7088; }
.sh.paper .sh-tile span { color: #1f63a8; }
@media (max-width: 760px) { .sh-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.sh-tabs { display: flex; gap: 4px; background: #071628; padding: 4px; border-radius: 8px; margin-bottom: 6px; }
.sh .sh-tabs button { flex: 1; text-align: center; padding: 8px 0; color: #9fb7d0; font-size: 13.5px; font-weight: 600; border-radius: 5px; white-space: nowrap; }
.sh .sh-tabs button.active { background: #234b70; color: #fff; }
.sh-reverse .sh-tiny { margin: 13px 0 0; }
.sh .sh-input { width: 100%; height: 42px; margin: 7px 0 10px; padding: 0 12px; border-radius: 8px; border: 1px solid #355672; background: #08192c; color: #f0f7ff; box-sizing: border-box; }
.sh textarea.sh-input { height: auto; padding: 10px 12px; resize: vertical; }
.sh-two { gap: 8px; }
.sh-result { border-top: 1px solid #38546b; margin-top: 15px; padding-top: 12px; }

.sh-foot { flex-direction: row; align-items: center; gap: 14px; min-height: 84px; padding: 0 18px; }
.sh .sh-svc-title { padding-right: 18px; }
.sh-svc-title b, .sh-svc-title small { display: block; }
.sh-svc-title small { margin-top: 4px; }
.sh .sh-svc { flex: 1; display: flex; align-items: center; gap: 13px; border-left: 1px solid #34506a; padding: 8px 8px 8px 22px; border-radius: 6px; min-width: 0; }
.sh-svc :deep(svg) { color: var(--aqua); flex: none; }
.sh-svc b { font-size: 15.5px; display: block; }
.sh-svc small { display: block; margin-top: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sh-svc span { min-width: 0; }

/* dialogs */
.sh-backdrop { position: fixed; inset: 0; z-index: 2000; display: grid; place-items: center; padding: 16px; background: #020b18b8; backdrop-filter: blur(5px); }
.sh-dialog { width: min(840px, 96vw); max-height: 92dvh; overflow: auto; background: #081a2e; color: #fff; border: 1px solid #48749a; border-radius: 18px; box-shadow: 0 30px 130px #0009; animation: shIn .19s ease-out; }
.sh-dialog.wider { width: min(1100px, 96vw); }
@keyframes shIn { from { transform: translateY(8px) scale(.99); opacity: 0; } }
.sh-dh { position: sticky; top: 0; z-index: 4; min-height: 62px; }
.sh-dh h2 { font-size: 21px; letter-spacing: -.3px; color: #fff; }
.sh .sh-icon { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 8px; border: 1px solid #456c90 !important; background: #10263c !important; color: #fff !important; }
.sh-content { padding: 18px 22px 24px; }
.sh-content label { display: block; font-size: 14px; color: var(--dim); margin: 12px 0 0; }
.sh-content h3 { font-size: 16.5px; margin: 18px 0 8px; }
.sh-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }
.sh .sh-clickrow { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 58px; padding: 10px; border-bottom: 1px solid #29445e; border-radius: 5px; }
.sh-clickrow > :deep(svg) { color: var(--aqua); flex: none; }
.sh-clickrow b { display: block; font-size: 15.5px; }
.sh-clickrow small { display: block; overflow-wrap: anywhere; }
.sh-chev { color: var(--aqua); font-size: 20px; }
.sh-pill { display: inline-flex; padding: 5px 10px; border-radius: 6px; background: #203c57; color: #bfe4ff; font-size: 12.5px; white-space: nowrap; }
.sh-summary { background: linear-gradient(110deg, #183956, #102840); border-radius: 12px; padding: 15px 16px; margin: 0 0 12px; overflow-wrap: anywhere; }
.sh-summary b { font-size: 19px; display: block; }
.sh-summary small { display: block; margin-top: 4px; }
.sh-subcard { background: #112b45; border: 1px solid #325778; padding: 14px 16px; border-radius: 11px; margin: 10px 0; }
.sh-subcard small { display: block; }
.sh-wrap { flex-wrap: wrap; }
.sh-searchrow .sh-input { margin: 0; }
.sh-pager-row { margin: 12px 0 6px; }
.sh-pager { display: inline-flex; gap: 2px; padding: 2px; border-radius: 9px; background: #0a1d31; border: 1px solid #27435d; }
.sh .sh-pager button { display: grid; place-items: center; width: 32px; height: 28px; border-radius: 7px; color: #ffda77; }
.sh .sh-pager button:hover:not(:disabled) { background: #1f4262; }
.sh-netgrid { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(240px, 1fr); gap: 14px; margin: 14px 0 10px; align-items: start; }
.sh-mapframe { border-radius: 12px; border: 1px solid #30506e; }
.sh-netbox { max-height: 470px; overflow: auto; }
.sh-profile { display: flex; align-items: center; gap: 14px; margin-bottom: 6px; }
.sh-profile b { display: block; font-size: 21px; }
.sh-steps { display: flex; flex-direction: column; gap: 8px; margin: 12px 0; }
.sh-step { display: flex; align-items: center; gap: 12px; padding: 11px 13px; border-radius: 10px; background: #0f2a43; border: 1px solid #2c4d6c; }
.sh-step.open { border-style: dashed; border-color: #b9893f; background: #2a2419; }
.sh-step b, .sh-step small { display: block; }
.sh-n { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: #234b70; font-weight: 750; flex: none; }
.sh-logrow { padding: 8px 0; border-bottom: 1px solid #29445e; }
.sh-logrow small, .sh-logrow span { display: block; }
.sh-table { border: 1px solid #2c4d6c; border-radius: 10px; overflow: auto; }
.sh-tr { display: grid; grid-template-columns: 90px minmax(160px, 1.4fr) minmax(130px, 1fr) 100px 100px; gap: 10px; padding: 10px 12px; border-top: 1px solid #22405b; font-size: 14px; min-width: 640px; }
.sh-th { border-top: 0; background: #0f2a43; font-weight: 700; color: #a9c3da; font-size: 12.5px; text-transform: uppercase; letter-spacing: .6px; }
.sh-warn { color: #ffd38a; }
.sh-anywhere { overflow-wrap: anywhere; }
.sh-pre { white-space: pre-wrap; overflow-wrap: anywhere; }
.sh-qrow { display: flex; align-items: center; gap: 10px; }
.sh-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 12px; }
.sh .sh-scene { position: relative; height: 120px; border-radius: 12px; background-size: cover; background-position: center; border: 2px solid transparent; overflow: hidden; }
.sh .sh-scene.on { border-color: var(--gold); box-shadow: 0 0 0 4px #f4bc4340; }
.sh .sh-scene.dark { background: radial-gradient(#27425a 1px, transparent 1px) 0 0 / 14px 14px, #07182b; }
.sh-scene span { position: absolute; left: 8px; bottom: 8px; padding: 4px 9px; border-radius: 6px; background: #000a; color: #fff; font-size: 13px; font-weight: 650; }

.sh-tourcard { position: fixed; z-index: 2100; right: 24px; bottom: 24px; width: min(380px, calc(100vw - 32px)); padding: 16px 18px; border-radius: 14px; background: #0b2238; border: 1px solid #f0c35a; box-shadow: 0 20px 60px #000a; color: #fff; }
.sh-tourcard b { display: block; font-size: 17px; margin: 4px 0; }
.sh-tourcard p { font-size: 14.5px; color: #c7d9ea; line-height: 1.5; margin-bottom: 12px; }
.sh-tourcard .sh-primary { height: 38px; }
.sh-toast { position: fixed; z-index: 2200; left: 50%; bottom: 26px; transform: translateX(-50%); padding: 11px 18px; border-radius: 10px; background: #0b2238; border: 1px solid #4d7aa3; color: #fff; font-size: 14.5px; box-shadow: 0 12px 40px #0008; max-width: calc(100vw - 32px); }

/* White view (Alex's default: white page, navy panel headers) */
.sh.paper { --gold: #8e5915; --aqua: #176494; --line: #d7e1e3; --dim: #506378; --green: #146447; color: #102a40; background: #f8f9f6; --panel: #fff; --edge: #d2dddf; }
.sh.paper .sh-strip { background: linear-gradient(110deg, #0b2237, #18374e); }
.sh.paper .sh-strip .sh-motto { color: #ffda79; }
.sh.paper .sh-title h1 span { color: #98631a; }
.sh.paper .sh-sub { color: #516675; border-color: #c9d2d7; }
.sh.paper .sh-aside { background: #0b2237; }
.sh.paper .sh-field, .sh.paper .sh-zip, .sh.paper .sh-menu, .sh.paper .sh-input { background: #fff !important; border-color: #c5d2d7 !important; color: #19394f !important; }
.sh.paper .sh-searchbar small { border-color: #c4d1d6; }
.sh.paper .sh-kpi, .sh.paper .sh-panel { background: #fff; border-color: #d2dddf; box-shadow: 0 3px 10px #18344c0c; }
.sh.paper .sh-kpi label { color: #374f5f; }
.sh.paper .sh-kpi:nth-child(1) { --accent: #1d5f92 !important; } .sh.paper .sh-kpi:nth-child(2) { --accent: #127451 !important; } .sh.paper .sh-kpi:nth-child(3) { --accent: #b53748 !important; } .sh.paper .sh-kpi:nth-child(4) { --accent: #655493 !important; } .sh.paper .sh-kpi:nth-child(5) { --accent: #965e12 !important; }
.sh.paper .sh-h { background: linear-gradient(105deg, #0b2237, #18374e); color: #fff; --gold: #ffda79; --aqua: #a1dfff; --dim: #d6e2ed; }
.sh.paper .sh-btn { background: #fff !important; border-color: #c5d2d7 !important; color: #19394f !important; }
.sh.paper .sh-dh .sh-icon { background: #ffffff1a !important; border-color: #ffffff55 !important; }
.sh.paper .sh-line, .sh.paper .sh-clickrow, .sh.paper .sh-proof, .sh.paper .sh-result, .sh.paper .sh-svc, .sh.paper .sh-logrow { border-color: #dae1e2; }
.sh.paper .sh-line:hover, .sh.paper .sh-clickrow:hover:not(:disabled), .sh.paper .sh-crow:hover, .sh.paper .sh-svc:hover { background-color: #f0f5f6; }
.sh.paper .sh-line :deep(svg) { color: #48687d; }
.sh.paper .sh-badge { background: #e0f2e7; color: #246140; }
.sh.paper .sh-badge.alert { background: #fce5e5; color: #ae3541; }
.sh.paper .red { color: #ba3542 !important; }
.sh.paper .sh-p { color: #394f5e; }
.sh.paper .sh-proof { background: linear-gradient(#fffef9, #fff); border-color: #e9e5da; }
.sh.paper .sh-tabs { background: #eef2f3; }
.sh.paper .sh-tabs button { color: #495d70; }
.sh.paper .sh-tabs button.active { color: #fff; background: #24435c; }
.sh.paper .sh-tiny { color: #486074; }
.sh.paper .sh-mailcard { background: #eef8f4; border-color: #acd2c4; }
.sh.paper .sh-mailcard .sh-tiny, .sh.paper .sh-sel { color: #17634c !important; }
.sh.paper .sh-mailcard.empty { background: #f1f6f6; border-color: #d3e0e0; }
.sh.paper .sh-av:not(.gold) { background: #dceefe; color: #185487; border-color: #b4d6f6; }
.sh.paper .sh-canvas, .sh.paper .sh-mapframe { background: #fff; }
.sh.paper .sh-dialog { background: #fff; color: #102a40; border-color: #d2dddf; }
.sh.paper .sh-summary, .sh.paper .sh-subcard, .sh.paper .sh-pill, .sh.paper .sh-step { background: #f1f6f6; border-color: #d3e0e0; color: #1b4256; }
.sh.paper .sh-step.open { background: #fff8ea; border-color: #d9a75a; }
.sh.paper .sh-n { background: #24435c; color: #fff; }
.sh.paper .sh-content label { color: #506378; }
.sh.paper .sh-table, .sh.paper .sh-tr { border-color: #dae1e2; }
.sh.paper .sh-th { background: #f1f6f6; color: #486074; }
.sh.paper .sh-warn { color: #8a5405; }
.sh.paper .sh-pager { background: #fff; border-color: #c5d2d7; }
.sh.paper .sh-pager button { color: #9a6a07; }
.sh.paper .sh-pager button:hover:not(:disabled) { background: #fff4d6; }
.sh.paper .sh-error { background: #fce5e5; color: #8c2733; }
.sh.paper .sh-error button { color: #8c2733; }
.sh.paper .sh-toast, .sh.paper .sh-tourcard { background: #0b2237; }

@media (max-width: 760px) { .sh-content { padding: 14px; } .sh-dh h2 { font-size: 18px; } .sh-netgrid { grid-template-columns: minmax(0, 1fr); } .sh-backdrop { padding: 8px; } }
/* medium widths: the map spans the top, file and person sit side by side */
@container (max-width: 1250px) {
  .sh-body { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .sh-net { grid-column: 1 / -1; order: -1; }
  .sh-pillars { display: none; }
}
@container (max-width: 1180px) {
  .sh-sub { display: none; }
  .sh .sh-searchbar small { display: none; }
  .sh .sh-zip { padding: 0 12px; gap: 10px; }
  .sh .sh-queuebtn { padding: 0 14px; }
  .sh-title h1 { font-size: 33px; }
}
@container (max-width: 1080px) {
  .sh-kpis { grid-template-columns: repeat(5, minmax(168px, 1fr)); overflow-x: auto; padding-bottom: 4px; gap: 10px; }
  .sh .sh-kpi { padding: 12px; gap: 11px; min-height: 86px; }
  .sh-kpi i { width: 40px; height: 40px; border-radius: 12px; }
  .sh-kpi b { font-size: 25px; line-height: 31px; }
  .sh-kpi label { display: none; } .sh-short-label { display: block; font-weight: 600; font-size: 14px; color: inherit; white-space: nowrap; }
  .sh-foot { flex-wrap: wrap; padding: 12px 14px; }
  .sh .sh-svc { flex: 1 1 40%; border-left: 0; padding-left: 8px; }
  .sh-svc-title { width: 100%; }
}
@container (max-width: 760px) {
  .sh-main { padding: 0 12px 14px; }
  .sh-strip { gap: 10px; padding: 0 10px; }
  .sh-motto { display: none; }
  .sh-strip .sh-short span { display: none; }
  .sh-strip .sh-tourbtn span { display: inline; }
  .sh-title { gap: 10px; }
  .sh-title h1 { font-size: 30px; }
  .sh-sub { display: none; }
  .sh .sh-searchbar { order: 5; width: 100%; margin-left: 0; min-width: 0; }
  .sh .sh-searchbar small { display: none; }
  .sh .sh-zip, .sh .sh-queuebtn { height: 42px; padding: 0 12px; }
  .sh .sh-zip { margin-left: auto; }
  .sh-body { grid-template-columns: minmax(0, 1fr); }
  .sh-kpi { padding: 12px; gap: 10px; min-height: 84px; }
  .sh-kpi i { width: 40px; height: 40px; }
  .sh-kpi b { font-size: 24px; line-height: 30px; }
  .sh-h { padding: 0 12px; font-size: 16px; gap: 8px; flex-wrap: wrap; }
  .sh .sh-gallerybtn { display: none; }
  .sh-legend { gap: 10px; font-size: 12px; }
  .sh .sh-svc { flex: 1 1 100%; }
  .sh-netgrid { grid-template-columns: minmax(0, 1fr); }
  .sh-content { padding: 14px; }
  .sh-dh h2 { font-size: 18px; }
  .sh-actions2 { flex-wrap: wrap; }
}
</style>
