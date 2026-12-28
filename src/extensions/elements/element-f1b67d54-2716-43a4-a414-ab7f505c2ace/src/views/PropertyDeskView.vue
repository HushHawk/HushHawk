<template>
  <div ref="root" class="pd" :class="{ fit: fitH > 0 }" :style="fitH ? { height: fitH + 'px' } : null">
    <!-- Top bar: search, filters, the three views and the tour (Alex's prototype header) -->
    <header class="pd-top">
      <button type="button" class="pd-navbtn" aria-label="Open property tools" @click="navOpen = !navOpen"><HhIcon name="menu" /></button>
      <div ref="jump" class="pd-jump">
        <div class="pd-find">
          <HhIcon name="search" />
          <input ref="find" v-model="findText" type="search" autocomplete="off" role="combobox" :aria-expanded="fastOpen" aria-label="Search all properties" placeholder="Search address, owner, phone, ZIP or parcel ID"
                 @focus="openFast" @click="openFast" @input="onFindInput" @keydown="findKeys" />
          <kbd>{{ isMac ? '⌘ K' : 'Ctrl K' }}</kbd>
          <button type="button" class="pd-filterbtn" @click="openFinder()"><HhIcon name="sliders" /> Filters</button>
        </div>
        <section v-if="fastOpen" class="pd-fast" role="listbox">
          <div class="pd-fast-head"><b role="status">{{ findText.trim() ? num(fastAll.length) + (fastAll.length === 1 ? ' match' : ' matches') : 'Recent & suggested' }}</b><button type="button" class="pd-link" @click="openDirectory(0)">Browse streets A–Z</button></div>
          <button v-for="(x, i) in fastChoices" :key="x.id" type="button" class="pd-fastrow" :class="{ hot: i === fastPos }" @mousedown.prevent="chooseFast(i)">
            <span class="pd-mini"><img v-if="covers[x.id]" :src="covers[x.id]" alt="" /><HhIcon v-else name="home" /></span>
            <span class="pd-fasttext"><strong>{{ x.street || x.parcel }}</strong><small>{{ loc(x) }} · {{ fastExtra(x) }}</small></span>
            <span class="pd-phase">{{ x.status }}</span><b>{{ usd(x.value) }}</b><span class="pd-gold">›</span>
          </button>
          <p v-if="!fastAll.length">Try a street name without the house number, a ZIP or the last four digits of a phone number.</p>
          <div class="pd-fast-head"><small>↑ ↓ Select · Tab Fill · Enter Open</small><button type="button" class="pd-link" @mousedown.prevent="openFinder(false, true, findText.trim())">{{ findText.trim() ? 'All results →' : 'Full directory →' }}</button></div>
        </section>
      </div>
      <div class="pd-views">
        <button v-for="v in VIEWS" :key="v.k" type="button" :class="{ on: mode === v.k }" @click="setMode(v.k)">{{ v.l }}</button>
      </div>
      <small class="pd-live" title="Every figure on this page comes from county records, deals, tasks and messages in HushHawk">LIVE</small>
      <button type="button" class="pd-gold-btn" @click="tour(0)"><HhIcon name="play" :size="14" /><span class="pd-tourtxt">Tour</span></button>
    </header>

    <div class="pd-body">
      <!-- Property tools (Alex's left menu) -->
      <aside class="pd-nav" :class="{ show: navOpen }">
        <div v-for="g in NAV" :key="g.h" class="pd-navgroup">
          <h3>{{ g.h }}</h3>
          <button v-for="n in g.items" :key="n.t" type="button" class="pd-navitem" :class="{ on: n.t === 'Properties' }" @click="navOpen = false; n.go()"><HhIcon :name="n.i" /><span>{{ n.t }}</span></button>
        </div>
        <div class="pd-signature">Decode the pattern.<br>Deliver the advantage.</div>
      </aside>

      <main class="pd-main" :class="'v-' + mode" :style="{ '--perPage': libSize }">
        <!-- ============ Library ============ -->
        <template v-if="mode === 'library'">
          <div class="pl-head">
            <div class="pl-title"><h1>Properties</h1><b>{{ num(pool.length) }}</b></div>
            <div class="pl-seg">
              <button v-for="(v, i) in LAYOUTS" :key="v" type="button" :class="{ on: layout === i }" @click="setLayout(i)"><HhIcon :name="['grid', 'list', 'layers'][i]" />{{ v }}</button>
            </div>
            <button type="button" class="pd-gold-btn big" @click="openEdit(true)">＋ Add property</button>
          </div>
          <div class="pl-tools">
            <div class="pl-seg scopes">
              <button v-for="s in SCOPES" :key="s" type="button" :class="{ on: filters.scope === s }" @click="setFilter('scope', s)"><span v-if="s === 'Favorites'">★ </span>{{ s }}</button>
            </div>
            <select :value="filters.zip" aria-label="All ZIPs" @change="setFilter('zip', $event.target.value)"><option value="">All ZIPs</option><option v-for="z in zips" :key="z" :value="z">{{ z }}</option></select>
            <select :value="filters.status" aria-label="All statuses" @change="setFilter('status', $event.target.value)"><option value="">All statuses</option><option v-for="s in STATUSES" :key="s" :value="s">{{ s }}</option></select>
            <button type="button" class="pl-btn" @click="openFinder()"><HhIcon name="sliders" /> More<template v-if="filterCount"> ({{ filterCount }})</template></button>
            <button type="button" class="pl-btn" @click="openFinder(true)">Saved ▾</button>
            <button v-if="q || filterCount || filters.scope !== 'All'" type="button" class="pl-clear" @click="resetAll">Clear ×</button>
            <select class="pl-sort" :value="filters.sort" aria-label="Sort properties" @change="setFilter('sort', $event.target.value)"><option v-for="s in SORTS" :key="s" :value="s">{{ s }}</option></select>
          </div>

          <div v-if="!pool.length" class="pl-empty"><h2>{{ loaded ? 'No properties in this view' : 'Loading properties…' }}</h2><button v-if="loaded" type="button" class="pl-btn" @click="resetAll">Show all properties</button></div>
          <div v-else-if="layout === 0" class="pl-cards">
            <article v-for="(x, j) in pageRows" :key="x.id" class="pl-card" :class="{ sel: picked.includes(x.id) }">
              <button type="button" class="pl-cardhit" @click="openFromLibrary(pageStart + j)">
                <span class="pl-thumb"><img v-if="covers[x.id]" :src="covers[x.id]" alt="" /><span v-else class="pl-nophoto"><HhIcon name="home" /></span></span>
                <span class="pl-cardtext"><span class="pl-label"><b>{{ x.street || x.parcel }}</b><small>{{ loc(x) }}</small></span>
                  <span class="pl-meta"><strong>{{ usd(x.value) }}</strong><span>{{ spec(x) }}</span></span></span>
              </button>
              <span class="pl-tag" :class="stCls(x.status)">{{ x.status }}</span>
              <button type="button" class="pl-fav" :class="{ on: x.star }" :aria-label="(x.star ? 'Unfavorite ' : 'Favorite ') + x.street" @click="toggleStar(x)">{{ x.star ? '★' : '☆' }}</button>
              <input type="checkbox" :checked="picked.includes(x.id)" :aria-label="'Compare ' + x.street" @change="togglePick(x)" />
            </article>
          </div>
          <div v-else-if="layout === 1" class="pl-table">
            <div class="pl-headrow"><span>Property</span><span>Owner</span><span>Status</span><span>Home details</span><span>As-is value</span></div>
            <div v-for="(x, j) in pageRows" :key="x.id" class="pl-row" :class="{ sel: picked.includes(x.id) }">
              <input type="checkbox" :checked="picked.includes(x.id)" :aria-label="'Compare ' + x.street" @change="togglePick(x)" />
              <button type="button" class="pl-tablehit" @click="openFromLibrary(pageStart + j)">
                <span class="pl-label withthumb"><span class="pl-thumb"><img v-if="covers[x.id]" :src="covers[x.id]" alt="" /><HhIcon v-else name="home" /></span><span><b>{{ x.street || x.parcel }}</b><small>{{ loc(x) }}</small></span></span>
                <span>{{ x.owner || 'Unknown' }}</span><span><em class="pl-tag" :class="stCls(x.status)">{{ x.status }}</em></span><span>{{ spec(x) || '—' }}</span><strong>{{ usd(x.value) }}</strong>
              </button>
              <button type="button" class="pl-fav flat" :class="{ on: x.star }" @click="toggleStar(x)">{{ x.star ? '★' : '☆' }}</button>
            </div>
          </div>
          <div v-else class="pl-split">
            <div class="pl-lines">
              <button v-for="(x, j) in pageRows" :key="x.id" type="button" class="pl-line" :class="{ on: anchor === pageStart + j }" @click="anchor = pageStart + j">
                <span class="pl-thumb"><img v-if="covers[x.id]" :src="covers[x.id]" alt="" /><HhIcon v-else name="home" /></span>
                <span class="pl-label"><b>{{ x.street || x.parcel }}</b><small>{{ loc(x) }}</small></span><strong>{{ usd(x.value) }}</strong>
              </button>
            </div>
            <section v-if="peek" class="pl-peek">
              <span class="pl-thumb big"><img v-if="covers[peek.id]" :src="covers[peek.id]" alt="" /><span v-else class="pl-nophoto"><HhIcon name="home" /><small>No photo yet</small></span></span>
              <span class="pl-tag" :class="stCls(peek.status)">{{ peek.status }}</span>
              <button type="button" class="pl-fav" :class="{ on: peek.star }" @click="toggleStar(peek)">{{ peek.star ? '★' : '☆' }}</button>
              <div class="pl-peekbody">
                <div class="pl-rowd"><span class="pl-label"><b>{{ peek.street || peek.parcel }}</b><small>{{ loc(peek) }}</small></span><strong>{{ usd(peek.value) }}</strong></div>
                <p>{{ [spec(peek), peek.year ? 'Built ' + peek.year : 'Built —'].filter(Boolean).join(' · ') }}</p>
                <div class="pl-rowd"><span>{{ peek.owner || 'Unknown owner' }}</span><small>{{ peek.county }} · {{ peek.parcel }}</small></div>
                <div class="pl-rowd last"><button type="button" class="pl-btn arrow" @click="stepLib(-1)">‹</button><button type="button" class="pd-gold-btn big" @click="openFromLibrary(anchor)">Open property →</button><button type="button" class="pl-btn arrow" @click="stepLib(1)">›</button></div>
              </div>
            </section>
          </div>

          <div class="pl-foot">
            <small aria-live="polite">{{ pool.length ? num(pageStart + 1) + '–' + num(pageEnd) + ' of ' + num(pool.length) : '0 results' }}</small>
            <template v-if="picked.length"><button type="button" class="pd-gold-btn" @click="openSideBySide">Compare {{ picked.length }} of 3</button><button type="button" class="pl-clear" @click="picked = []">Clear</button></template>
            <button v-else type="button" class="pd-link" @click="setMode('compare')">Open the comparison board</button>
            <div class="pl-pages">
              <button type="button" aria-label="Previous page" :disabled="libPage === 0" @click="setLibPage(libPage - 1)"><HhIcon name="chevronRight" class="pg-back" :size="16" /></button>
              <label><span>Page</span><input type="number" min="1" :max="libPages" :value="libPage + 1" aria-label="Jump to page" @change="setLibPage($event.target.value - 1)" @keydown.enter="$event.target.blur()" /><span>of {{ num(libPages) }}</span></label>
              <button type="button" aria-label="Next page" :disabled="libPage + 1 >= libPages" @click="setLibPage(libPage + 1)"><HhIcon name="chevronRight" :size="16" /></button>
            </div>
          </div>
        </template>

        <!-- ============ Property desk ============ -->
        <template v-else-if="mode === 'call'">
          <div v-if="!cur" class="pl-empty"><h2>{{ loaded ? 'Choose a property' : 'Loading…' }}</h2><button v-if="loaded" type="button" class="pl-btn" @click="setMode('library')">Open the library</button></div>
          <template v-else>
            <div class="dk-nav">
              <div v-if="fromLibrary" class="dk-trail"><button type="button" class="dk-flat gold" @click="setMode('library')">‹ Library</button><button type="button" class="dk-outline sq" @click="stepLib(-1)">‹</button><span>{{ num(anchor + 1) }} / {{ num(pool.length) }}</span><button type="button" class="dk-outline sq" @click="stepLib(1)">›</button></div>
              <div v-else class="dk-trail"><button type="button" class="dk-flat" @click="openDirectory(0)"><HhIcon name="folder" />Properties</button><span>›</span><button type="button" class="dk-flat" @click="openFile('Overview')">{{ cur.county || 'County' }} County</button><span>›</span><b>{{ cur.street || cur.parcel }}</b></div>
              <div class="dk-tools">
                <button type="button" class="dk-flat" @click="openDeskList('Recent')"><HhIcon name="clock" />Recent</button>
                <button type="button" class="dk-flat" @click="openDeskList('Favorites')">★ Favorites</button>
                <button type="button" class="dk-flat" @click="openEdit(true)">＋ Add</button>
                <button type="button" class="dk-outline" @click="openReport"><HhIcon name="receipt" />Report</button>
                <button type="button" class="dk-outline" @click="dlg = { t: 'quick' }">Actions ▾</button>
              </div>
            </div>
            <div class="dk-asset">
              <section class="dk-surface dk-house">
                <section class="dk-photo">
                  <button type="button" class="dk-shot" @click="photoUrls.length ? (dlg = { t: 'zoom' }) : pickPhotos(false)">
                    <img v-if="photoUrls[idx] && !badPhoto[idx]" :src="photoUrls[idx]" alt="Property photo" @error="badPhoto = { ...badPhoto, [idx]: true }" />
                    <span v-else class="dk-nophoto"><HhIcon name="image" :size="34" /><small>{{ deskLoading ? 'Loading photos…' : 'No photos yet · Add a photo' }}</small></span>
                  </button>
                  <div class="dk-shade"></div>
                  <div class="dk-over top"><span class="dk-dot" :class="stCls(cur.status)">{{ cur.status }}</span><div><button type="button" class="dk-glass" @click="pickPhotos(true)"><HhIcon name="image" />Photo</button><button type="button" class="dk-glass" @click="pickPhotos(false)"><HhIcon name="upload" />Upload</button></div></div>
                  <div class="dk-over base">
                    <div class="dk-address"><div><button type="button" class="dk-name" :title="cur.street" @click="openFile('Overview')">{{ cur.street || cur.parcel }}</button><button type="button" class="dk-star" :aria-label="cur.star ? 'Remove favorite' : 'Add favorite'" @click="toggleStar(cur)">{{ cur.star ? '★' : '☆' }}</button></div>
                      <span>{{ loc(cur) }}　·　{{ cur.type || 'Property' }}</span></div>
                    <div v-if="photoUrls.length > 1" class="dk-carousel"><button type="button" @click="movePhoto(-1)">‹</button><span>{{ idx + 1 }} / {{ photoUrls.length }}</span><button type="button" @click="movePhoto(1)">›</button></div>
                  </div>
                </section>
                <button type="button" class="dk-facts" @click="openFile('Overview')">
                  <div v-for="f in deskFacts" :key="f.l"><HhIcon :name="f.i" /><span><b>{{ f.v }}</b><small>{{ f.l }}</small></span></div>
                </button>
              </section>
              <section class="dk-surface dk-money">
                <button type="button" class="dk-math" @click="info.spread == null ? openEdit(false) : (dlg = { t: 'explain' })">
                  <div class="dk-dealhead"><div><span class="dk-kicker">{{ info.spread < 0 ? 'Estimated shortfall' : 'Estimated gross spread' }}</span><strong :class="{ loss: info.spread < 0 }">{{ info.spread == null ? 'Incomplete' : usd(Math.abs(info.spread)) }}</strong></div>
                    <div class="dk-assume"><b>{{ usd(info.arv) }} after repairs</b><span>{{ info.spread == null ? 'Add the as-is value, repairs and ARV' : 'Before financing, closing and other costs' }}</span></div><HhIcon name="arrowUpRight" /></div>
                  <div v-if="info.spread != null && info.arv > 0 && info.spread >= 0" class="dk-bar"><i :style="{ width: 100 * info.asIs / info.arv + '%' }"></i><i :style="{ width: 100 * info.repairs / info.arv + '%' }"></i><i :style="{ width: 100 * info.spread / info.arv + '%' }"></i></div>
                  <div class="dk-legend"><span><i></i>As-is <b>{{ usd(info.asIs) }}</b></span><span><i></i>Repairs <b>{{ usd(info.repairs) }}</b></span><span><i></i>{{ info.spread < 0 ? 'Shortfall' : 'Spread' }} <b>{{ info.spread == null ? '—' : usd(Math.abs(info.spread)) }}</b></span></div>
                </button>
                <div class="dk-comps">
                  <button v-for="(k, i) in [0, 1, 2]" :key="k" type="button" class="dk-comp" @click="openComp(i)"><small>{{ MARKET[i].title }}</small><b>{{ market[i].loading ? '…' : usd(market[i].median) }}</b><span>{{ market[i].line }} ›</span></button>
                </div>
              </section>
            </div>
            <div class="dk-work">
              <section class="dk-coach">
                <div class="dk-rowd"><div class="dk-ai"><img class="dk-hawk" src="/images/brand/hushhawk-mark.png" alt="" /><b>HawkAI</b><i></i> Next step</div><button type="button" class="dk-listen" @click="listen"><HhIcon :name="speaking ? 'square' : 'mic'" />{{ speaking ? 'Stop briefing' : 'Listen' }}</button></div>
                <h2 :title="advice[0]">{{ advice[0] }}</h2>
                <p>{{ advice[1] }}</p>
                <div class="dk-do"><button type="button" class="dk-primary" @click="advice[3]()">{{ advice[2] }}　→</button>
                  <button v-if="desk && desk.task" type="button" class="dk-flat" @click="finishTask">✓ Done</button><button v-else type="button" class="dk-flat" @click="openFollow"><HhIcon name="calendar" />Set follow-up</button></div>
              </section>
              <section class="dk-surface dk-owner">
                <div class="dk-rowd"><div class="dk-person"><div class="dk-avatar">{{ initials(owner.name) }}</div><div><small>Property owner</small><h3 :title="owner.name">{{ owner.name || 'Owner unknown' }}</h3></div></div><button type="button" class="dk-flat" @click="openEdit(false)"><HhIcon name="edit" />Edit</button></div>
                <div class="dk-actions">
                  <template v-if="owner.phone"><a class="phone" :href="'tel:' + tel(owner.phone)" @click.prevent="call"><HhIcon name="phone" />{{ owner.phone }}</a><a :href="'sms:' + tel(owner.phone)" @click.prevent="openText"><HhIcon name="message" />Text</a></template>
                  <a v-if="owner.email" :href="'mailto:' + owner.email"><HhIcon name="mail" />Email</a>
                  <button v-if="!owner.phone && !owner.email" type="button" class="dk-flat gold" @click="openEdit(false)">Add contact info</button>
                </div>
              </section>
              <section class="dk-surface dk-activity">
                <div class="dk-rowd"><h3>Communications</h3><button type="button" class="dk-flat gold" @click="openLog(false)">＋ Log activity</button></div>
                <div class="pd-tabs"><button v-for="t in ['All', 'Email', 'Text', 'Call']" :key="t" type="button" :class="{ on: kind === t }" @click="kind = t; lp = 0">{{ t }}</button></div>
                <div class="dk-msgs">
                  <button v-for="v in logPage" :key="v.source + v.id" type="button" class="dk-msg" @click="dlg = { t: 'read', e: v }">
                    <span class="dk-bubble" :class="v.kind"><HhIcon :name="{ Email: 'mail', Text: 'message', Call: 'phone' }[v.kind] || 'message'" /></span>
                    <span><span class="dk-rowd"><b>{{ v.kind }} · {{ v.dir }}</b><small>{{ when(v.at) }}</small></span><p>{{ v.msg }}</p></span>
                  </button>
                  <p v-if="!logs.length" class="dk-none">{{ deskLoading ? 'Loading…' : 'No entries yet. Use + Log activity to add one.' }}</p>
                </div>
                <div v-if="logs.length > 3" class="pd-pager"><button type="button" :disabled="!lp" @click="lp--"><HhIcon name="chevronRight" class="pg-back" :size="16" /></button><span>{{ lp + 1 }} / {{ Math.ceil(logs.length / 3) }}</span><button type="button" :disabled="(lp + 1) * 3 >= logs.length" @click="lp++"><HhIcon name="chevronRight" :size="16" /></button></div>
              </section>
            </div>
          </template>
        </template>

        <!-- ============ Compare board ============ -->
        <template v-else>
          <div class="bd-head">
            <div><div class="pd-eyebrow">DATA &amp; PROPERTY　 /　 ACQUISITIONS</div><h1>Property comparison</h1><small>Current file　{{ cur ? (cur.street || cur.parcel) : '—' }}</small></div>
            <div class="bd-actions"><button type="button" class="pl-btn" @click="openFinder(true)">Saved searches</button><button type="button" class="pl-btn" @click="openFinder()">Filters{{ filterCount || q ? ' •' : '' }}</button><button type="button" class="pd-gold-btn big" @click="openEdit(true)">＋ Add property</button></div>
          </div>
          <div class="bd-queues"><button v-for="g in GROUPS" :key="g" type="button" :class="{ on: queue === g }" @click="queue = g; batch = 0">{{ g }} <b>{{ boardBase.filter(x => inGroup(x, g)).length }}</b></button></div>
          <section class="bd-panel">
            <div class="bd-scroll"><div class="bd-grid">
              <div class="bd-row bd-labels"><span></span><span>Property / Owner</span><span>Status</span>
                <button v-for="c in BOARD_COLS" :key="c.k" type="button" class="bd-sort" @click="sortBoard(c.k)">{{ c.l }}{{ order === c.k ? (rev ? ' ↓' : ' ↑') : ' ↕' }}</button><span>Follow-up</span></div>
              <div v-for="x in boardPage" :key="x.id" class="bd-row bd-data" :class="{ sel: picked.includes(x.id) }">
                <input type="checkbox" :checked="picked.includes(x.id)" :aria-label="'Compare ' + x.street" @change="togglePick(x)" />
                <button type="button" class="bd-open" @click="openProperty(x.id)"><span class="pd-mini"><img v-if="covers[x.id]" :src="covers[x.id]" alt="" /><HhIcon v-else name="home" /></span><span><b>{{ x.street || x.parcel }}</b><small>{{ x.zip || '—' }} · {{ x.owner || 'Owner unknown' }}</small></span></button>
                <span><em class="pl-tag" :class="stCls(x.status)">{{ x.status }}</em></span>
                <span v-for="c in BOARD_COLS" :key="c.k" :class="'v-' + c.k">{{ usd(x[c.k]) }}</span>
                <button type="button" class="pd-link right" @click="openProperty(x.id).then(openFollow)">{{ x.due ? dueLabel(x.due) : '＋ Schedule' }}</button>
              </div>
              <div v-if="!boardRows.length" class="bd-none">No properties match this view. <button type="button" class="pd-link" @click="resetBoard">Show all</button></div>
            </div></div>
            <div class="bd-tray"><div><b>{{ picked.length }} of 3 selected</b>　<button type="button" class="pd-link" @click="picked = []">Clear</button></div>
              <div class="pd-pager"><button type="button" :disabled="!batch" @click="batch--"><HhIcon name="chevronRight" class="pg-back" :size="16" /></button><span>{{ batch + 1 }} / {{ Math.max(1, Math.ceil(boardRows.length / 5)) }}</span><button type="button" :disabled="(batch + 1) * 5 >= boardRows.length" @click="batch++"><HhIcon name="chevronRight" :size="16" /></button></div>
              <button type="button" class="pd-gold-btn" @click="openSideBySide">Compare selected →</button></div>
          </section>
          <div class="bd-foot"><small>Spread = ARV − as-is value − repairs, before other costs. Rent is the nearby rental estimate, or the ZIP average where no rentals are on file.</small><button type="button" class="pd-link" @click="resetBoard">Reset filters</button></div>
        </template>
      </main>
    </div>

    <!-- ============ Dialogs ============ -->
    <div v-if="dlg" class="pd-backdrop" @mousedown.self="closeDlg">
      <div class="pd-dialog" :class="{ wide: WIDE.includes(dlg.t), finder: dlg.t === 'finder' }" role="dialog" aria-modal="true">
        <div v-if="guide" class="pd-guide"><b>{{ guide.i + 1 }} / {{ TOUR.length }}　{{ TOUR[guide.i][0] }}</b><button type="button" class="pl-btn" @click="tour(guide.i, !guide.paused)">{{ guide.paused ? 'Play' : 'Pause' }}</button><button type="button" class="pd-gold-btn" @click="tour(guide.i + 1, guide.paused)">{{ guide.i === TOUR.length - 1 ? 'Finish' : 'Next →' }}</button><i v-if="!guide.paused" :key="guide.i"></i></div>
        <header><h2>{{ dlgTitle }}</h2><button type="button" aria-label="Close" @click="closeDlg"><HhIcon name="x" /></button></header>
        <div class="pd-inside">
          <!-- Find a property -->
          <template v-if="dlg.t === 'finder'">
            <div class="fd-box"><HhIcon name="search" /><input ref="termF" v-model="draftTerm" type="search" placeholder="Address, owner, parcel ID, ZIP, phone or email" aria-label="Search the directory" @keydown.enter.prevent="finderRows[0] && applyFinder(finderRows[0].id)" /><button type="button" class="pl-btn" @click="dlg.saved = !dlg.saved">Saved searches ▾</button></div>
            <div v-if="dlg.saved" class="fd-saved">
              <small>Quick searches</small><button v-for="s in PRESETS" :key="s.name" type="button" class="fd-chip" @click="loadSearch(s)">{{ s.name }}</button>
              <small>My saved searches</small>
              <div v-for="(s, i) in savedF" :key="s.name" class="fd-saverow"><button type="button" class="fd-chip" @click="loadSearch(s)">{{ s.name }}</button><button type="button" class="pd-link" @click="removeSearch(i)">Remove</button></div>
              <small v-if="!savedF.length">Choose filters and save your first search below.</small>
            </div>
            <div class="fd-fields">
              <label>View<select v-model="draft.scope"><option v-for="s in SCOPES" :key="s">{{ s }}</option></select></label>
              <label>Status<select v-model="draft.status"><option value="">Any</option><option v-for="s in STATUSES" :key="s">{{ s }}</option></select></label>
              <label>County<select v-model="draft.county"><option value="">Any</option><option v-for="c in countiesIn" :key="c">{{ c }}</option></select></label>
              <label>ZIP<select v-model="draft.zip"><option value="">Any</option><option v-for="z in zips" :key="z">{{ z }}</option></select></label>
              <label>Min beds<select v-model="draft.beds"><option value="">Any</option><option v-for="b in ['1', '2', '3', '4', '5', '6']" :key="b">{{ b }}</option></select></label>
              <label>Max value ($)<input v-model="draft.max" type="number" min="0" placeholder="Any" /></label>
            </div>
            <div class="fd-line"><strong aria-live="polite">{{ num(finderAll.length) }} {{ finderAll.length === 1 ? 'property' : 'properties' }}</strong><button type="button" class="pd-link" @click="draft = baseF(); draftTerm = ''">Clear all</button><select v-model="draft.sort" aria-label="Sort results"><option v-for="s in SORTS" :key="s">{{ s }}</option></select></div>
            <div class="fd-results">
              <div v-if="finderAll.length" class="fd-result head"><span>Property</span><span>Owner</span><span>Status</span><span>As-is value</span></div>
              <div v-else class="fd-empty">No matching properties. Try a partial address or clear a filter.</div>
              <button v-for="x in finderRows" :key="x.id" type="button" class="fd-result" @click="applyFinder(x.id)"><span><b>{{ x.street || x.parcel }}</b><small>{{ loc(x) }} · {{ x.parcel }}</small></span><span>{{ x.owner || 'Unknown' }}</span><span>{{ x.status }}</span><b>{{ usd(x.value) }}</b></button>
              <div v-if="finderAll.length > 5" class="pd-pager"><button type="button" :disabled="!dlg.fp" @click="dlg.fp--"><HhIcon name="chevronRight" class="pg-back" :size="16" /></button><span>Page {{ dlg.fp + 1 }} of {{ Math.ceil(finderAll.length / 5) }}</span><button type="button" :disabled="(dlg.fp + 1) * 5 >= finderAll.length" @click="dlg.fp++"><HhIcon name="chevronRight" :size="16" /></button></div>
            </div>
            <div class="fd-end"><button type="button" class="pl-btn" @click="dlg.saving = true">Save search</button><span role="status">{{ dlg.note }}</span><button type="button" class="pd-gold-btn" @click="applyFinder()">Apply to directory</button></div>
            <form v-if="dlg.saving" class="fd-savebox" @submit.prevent="saveSearch"><input v-model="dlg.name" required maxlength="45" placeholder="Name this search" aria-label="Search name" /><button type="submit" class="pd-gold-btn">Save</button></form>
            <small>Saved searches and recent properties stay on this browser. Press Enter to open the first result.</small>
          </template>

          <!-- Property directory -->
          <template v-else-if="dlg.t === 'directory'">
            <div class="pd-tabs boxed"><button v-for="(t, i) in ['Street A–Z', 'ZIP code']" :key="t" type="button" :class="{ on: dlg.m === i }" @click="openDirectory(i)">{{ t }}</button></div>
            <div class="dr-alpha"><button v-for="k in ['', ...dirKeys]" :key="k || 'all'" type="button" class="dr-letter" :class="{ on: dlg.key === k }" :disabled="!!k && !dirCounts.has(k)" @click="dlg.key = k; dlg.page = 0">{{ k || 'All' }}<small v-if="dlg.m">{{ k ? dirCounts.get(k) : all.length }}</small></button></div>
            <div class="fd-line"><small>{{ num(dirRows.length) }} {{ dirRows.length === 1 ? 'property' : 'properties' }} · {{ dlg.m ? 'Grouped by ZIP' : 'Sorted by street name' }}</small><button type="button" class="pd-link" @click="closeDlg(); focusSearch()">Search all properties</button></div>
            <div><button v-for="x in dirRows.slice(dlg.page * 6, dlg.page * 6 + 6)" :key="x.id" type="button" class="pd-fastrow" @click="goProperty(x.id)"><span class="pd-mini"><img v-if="covers[x.id]" :src="covers[x.id]" alt="" /><HhIcon v-else name="home" /></span><span class="pd-fasttext"><strong>{{ x.street || x.parcel }}</strong><small>{{ loc(x) }} · {{ x.owner || 'Owner unknown' }}</small></span><span class="pd-phase">{{ x.status }}</span><b>{{ usd(x.value) }}</b><span class="pd-gold">›</span></button></div>
            <div v-if="dirRows.length > 6" class="pd-pager"><button type="button" :disabled="!dlg.page" @click="dlg.page--"><HhIcon name="chevronRight" class="pg-back" :size="16" /></button><span>{{ dlg.page + 1 }} / {{ Math.ceil(dirRows.length / 6) }}</span><button type="button" :disabled="(dlg.page + 1) * 6 >= dirRows.length" @click="dlg.page++"><HhIcon name="chevronRight" :size="16" /></button></div>
          </template>

          <!-- Area search -->
          <template v-else-if="dlg.t === 'area'">
            <p>Choose a ZIP to narrow the list. Select a property to open it. The map shows {{ cur ? 'the open property' : 'the county' }}.</p>
            <iframe class="ar-map" :src="mapSrc" title="Area map" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>
            <div class="ar-zips"><button v-for="z in zipStats" :key="z.zip" type="button" class="ar-zip" :class="{ on: dlg.zip === z.zip }" @click="dlg.zip = dlg.zip === z.zip ? '' : z.zip"><b>{{ z.zip }}</b><small>{{ z.n }} {{ z.n === 1 ? 'property' : 'properties' }}</small><span>{{ z.median ? 'Median ' + usd(z.median) : '' }}</span></button></div>
            <div class="pd-stack"><button v-for="x in areaRows" :key="x.id" type="button" class="fd-chip" @click="goProperty(x.id)">{{ x.street || x.parcel }}　·　{{ x.zip }}　·　{{ usd(x.value) }}</button><small v-if="!areaRows.length">No matches</small></div>
            <div class="fd-end"><small>ZIP codes and values from the county records on file</small><button type="button" class="pd-gold-btn" :disabled="!dlg.zip" @click="filters = { ...baseF(), zip: dlg.zip }; q = ''; findText = ''; closeDlg(); setMode('library')">Show in library →</button></div>
          </template>

          <!-- HawkAI search -->
          <template v-else-if="dlg.t === 'ask'">
            <p>Try a city or ZIP, minimum bedrooms and maximum as-is value.</p>
            <form class="pd-form row" @submit.prevent="runAsk"><input v-model="dlg.text" aria-label="Property request" /><button type="submit" class="pd-gold-btn">Find matches →</button></form>
            <small>Rule-based search over your properties. Check the filters it chose before saving the search.</small>
          </template>

          <!-- Hawk Radar -->
          <template v-else-if="dlg.t === 'radar'">
            <p>Watch a saved search for properties that enter its results as records are added or change.</p>
            <div v-for="(s, i) in savedF" :key="s.name" class="rd-row"><button type="button" class="pl-btn" @click="loadSearch(s, true)">{{ s.name }} · {{ hits(s).length }} matches<b v-if="s.watch && newHits(s).length" class="rd-new">{{ newHits(s).length }} new</b></button><button type="button" :class="s.watch ? 'pd-gold-btn' : 'pl-btn'" @click="watchSearch(i)">{{ s.watch ? 'Watching ✓' : 'Watch' }}</button></div>
            <p v-if="!savedF.length" class="pd-muted">No saved searches yet.</p>
            <div class="fd-end"><button type="button" class="pl-btn" @click="openFinder(false, true)">Create saved search</button><button type="button" class="pd-link" @click="go('/county-data')">County record alerts in County Data →</button></div>
            <small>Search alerts run in this browser while HushHawk is open.</small>
          </template>

          <!-- Team collections -->
          <template v-else-if="dlg.t === 'teams'">
            <p>Choose a list for {{ cur ? cur.street : 'the open property' }}. Lists are shared with the whole team.</p>
            <div class="pd-form row"><select v-model="dlg.ci" aria-label="Collection"><option v-for="(c, i) in collections" :key="c.id" :value="i">{{ c.name }} ({{ c.ids.length }})</option></select>
              <button v-if="collection && cur" type="button" class="pl-btn" @click="toggleCollection">{{ collection.ids.includes(cur.id) ? 'Remove property' : 'Add property' }}</button></div>
            <div class="pd-stack"><button v-for="x in collectionRows" :key="x.id" type="button" class="fd-chip" @click="goProperty(x.id)">{{ x.street || x.parcel }}　·　{{ x.zip }}　·　{{ usd(x.value) }}</button><small v-if="collection && !collectionRows.length">No properties in this list yet.</small><small v-if="!collections.length">No team lists yet. Create the first one below.</small></div>
            <form class="pd-form row" @submit.prevent="createCollection"><input v-model="dlg.name" required maxlength="38" placeholder="New collection name" aria-label="Collection name" /><button type="submit" class="pl-btn">Create list</button></form>
            <div class="fd-end"><small>Export includes address, parcel and status only.</small><button type="button" class="pd-gold-btn" :disabled="!collection" @click="exportCollection">Export team list ↓</button></div>
          </template>

          <!-- Comparable properties -->
          <template v-else-if="dlg.t === 'comp'">
            <div class="pd-subj"><b>{{ cur.street }}</b>　{{ loc(cur) }}　·　{{ cur.sqft ? num(cur.sqft) + ' sq ft' : 'Living area —' }}　·　{{ cur.beds ?? '—' }} bd / {{ cur.baths ?? '—' }} ba</div>
            <div class="pd-metrics"><button v-for="(m, i) in MARKET" :key="i" type="button" class="pd-metric" @click="dlg.k = i"><span>{{ m.caption }}</span><strong>{{ usd(market[i].median) }}{{ i === 2 && market[i].median ? ' / mo' : '' }}</strong><small>{{ market[i].short }}</small></button></div>
            <div class="pd-tabs boxed"><button v-for="(m, i) in MARKET" :key="i" type="button" :class="{ on: dlg.k === i }" @click="dlg.k = i">{{ m.kind }}</button></div>
            <div v-if="dlg.k === 0">
              <p v-if="comps.loading">Finding qualified sales near this property… the state map service can take up to a minute the first time.</p>
              <p v-else-if="!closedRows.length">{{ comps.data && comps.data.reason || comps.error || 'No qualified closed sales were found near this property.' }}</p>
              <div v-else class="pd-wrapt"><table><thead><tr><th>Property</th><th>Miles</th><th>Bd / Ba</th><th>Sq ft</th><th>Sold</th><th>Sale</th><th>$/sf</th></tr></thead>
                <tbody><tr v-for="r in closedRows" :key="r.parcelId + r.soldDate" :class="{ skip: skip.includes(r.parcelId) }"><td><label><input type="checkbox" :checked="!skip.includes(r.parcelId)" :aria-label="'Include ' + r.address" @change="flipComp(r.parcelId)" /> {{ r.address }} <small>{{ r.parcelId }}</small></label></td>
                  <td>{{ r.distance ?? '—' }}</td><td>{{ r.beds ?? '—' }} / {{ r.baths ?? '—' }}</td><td>{{ num(r.sqft) }}</td><td>{{ shortDate(r.soldDate) }}</td><td><b>{{ usd(r.soldPrice) }}</b></td><td>{{ r.pricePerSqft || '—' }}</td></tr></tbody></table></div>
            </div>
            <div v-else-if="dlg.k === 1"><p>No listing feed is connected, so there are no active listings to compare. Asking prices need an MLS or listing data service; they never enter the closed-sale estimate.</p></div>
            <div v-else>
              <p v-if="rent.loading">Looking up rent…</p>
              <p v-else-if="!rent.data">{{ rent.error || 'Rent is unavailable right now.' }}</p>
              <template v-else>
                <div v-if="rent.data.comps && rent.data.comps.length" class="pd-wrapt"><table><thead><tr><th>Property</th><th>Miles</th><th>Bd / Ba</th><th>Sq ft</th><th>Listed</th><th>Rent / mo</th><th>$/sf</th></tr></thead>
                  <tbody><tr v-for="r in rent.data.comps" :key="r.address"><td>{{ r.address }}</td><td>{{ r.distance ?? '—' }}</td><td>{{ r.beds ?? '—' }} / {{ r.baths ?? '—' }}</td><td>{{ num(r.sqft) }}</td><td>{{ shortDate(r.listed) }}</td><td><b>{{ usd(r.rent) }}</b></td><td>{{ r.sqft ? (r.rent / r.sqft).toFixed(2) : '—' }}</td></tr></tbody></table></div>
                <p v-else>{{ rent.data.note || 'No nearby rentals are on file.' }}</p>
              </template>
            </div>
            <p>{{ ['Median sold price per square foot × subject living area. The range uses the lowest and highest price per square foot.', 'Current asking prices show competition. They do not enter the closed-sale estimate.', 'Monthly asking rents exclude concessions. Verify signed rents, lease terms and utility costs.'][dlg.k] }}</p>
            <div class="fd-end"><small>{{ compSourceLine }} · Minimum 3 per group</small><button type="button" class="pd-gold-btn" @click="openReport">Property report →</button></div>
          </template>

          <!-- Due diligence -->
          <form v-else-if="dlg.t === 'checks'" class="pd-form" @submit.prevent="saveChecks">
            <small>{{ cur.street }} · Live record</small>
            <p>Record the finding, source and check date together. Leave unknowns blank.</p>
            <div class="pd-fields"><label v-for="(l, i) in DILIGENCE" :key="i">{{ l }}<input v-model="dlg.v['c' + i]" maxlength="160" /></label></div>
            <div class="fd-end"><a :href="appraiserLink" target="_blank" rel="noopener">{{ cur.county || 'County' }} Property Appraiser ↗</a><button type="submit" class="pd-gold-btn" :disabled="busy">Save</button></div>
          </form>

          <!-- Property report -->
          <template v-else-if="dlg.t === 'report'">
            <div class="rp-top"><div class="rp-cover"><img v-if="photoUrls[0]" :src="photoUrls[0]" alt="" /><HhIcon v-else name="home" /></div>
              <div><div class="pd-subj"><b>{{ cur.street }}</b>　{{ loc(cur) }}　·　{{ cur.sqft ? num(cur.sqft) + ' sq ft' : '—' }}　·　{{ cur.beds ?? '—' }} bd / {{ cur.baths ?? '—' }} ba</div>
                <p>{{ cur.type || 'Property' }} · Built {{ cur.year || '—' }} · {{ cur.lot ? num(cur.lot) + ' sq ft lot' : 'Lot —' }} · {{ cur.county }} · {{ cur.parcel }}</p><small>Live records · {{ todayLong }} · Review only</small></div></div>
            <div class="pd-metrics"><div v-for="(m, i) in MARKET" :key="i" class="pd-metric"><span>{{ m.caption }}</span><strong>{{ usd(market[i].median) }}{{ i === 2 && market[i].median ? ' / mo' : '' }}</strong><small>{{ market[i].short }}</small></div></div>
            <p>Working assumptions　 •　 As-is {{ usd(info.asIs) }}　 •　 Repairs {{ usd(info.repairs) }}　 •　 After repairs {{ usd(info.arv) }}</p>
            <h3>Due diligence <small>　Team entries require independent confirmation</small></h3>
            <div class="rp-ck"><div v-for="(l, i) in DILIGENCE" :key="i" class="pd-fact"><span>{{ l }}</span><strong>{{ (cur.diligence['c' + i] && cur.diligence['c' + i].value) || 'Unverified' }}</strong></div></div>
            <div class="fd-end rp-controls"><button type="button" class="pl-btn" @click="openChecks">Update findings</button><button type="button" class="pd-gold-btn" @click="printReport">Print / Save PDF</button></div>
            <div class="rp-append"><h3>Market evidence　·　{{ cur.street }}</h3><p>Value uses the median closed $/sf × living area. Rent is a separate figure. At least three records are required for an estimate.</p>
              <h3>Closed sales</h3><table v-if="closedRows.length"><thead><tr><th>Property</th><th>Miles</th><th>Sq ft</th><th>Sold</th><th>Sale</th><th>$/sf</th></tr></thead><tbody><tr v-for="r in closedRows.filter(r => !skip.includes(r.parcelId))" :key="r.parcelId + r.soldDate"><td>{{ r.address }}</td><td>{{ r.distance ?? '—' }}</td><td>{{ num(r.sqft) }}</td><td>{{ shortDate(r.soldDate) }}</td><td>{{ usd(r.soldPrice) }}</td><td>{{ r.pricePerSqft }}</td></tr></tbody></table><p v-else>No qualified sales on file.</p>
              <h3>Active listings</h3><p>No listing feed is connected.</p>
              <h3>Rental comps</h3><p>{{ market[2].short }}</p></div>
          </template>

          <!-- Property file: Overview / Documents / Notes -->
          <template v-else-if="dlg.t === 'file'">
            <div class="pd-subj"><b>{{ cur.street }}</b>　{{ loc(cur) }}　·　{{ cur.sqft ? num(cur.sqft) + ' sq ft' : '—' }}　·　{{ cur.beds ?? '—' }} bd / {{ cur.baths ?? '—' }} ba</div>
            <div class="pd-tabs boxed"><button v-for="t in ['Overview', 'Documents', 'Notes']" :key="t" type="button" :class="{ on: dlg.tab === t }" @click="dlg.tab = t; dlg.dp = 0">{{ t }}</button></div>
            <div v-if="dlg.tab === 'Overview'" class="pd-factgrid"><div v-for="f in overview" :key="f[0]" class="pd-fact"><span>{{ f[0] }}</span><strong>{{ f[1] }}</strong></div></div>
            <div v-else-if="dlg.tab === 'Documents'" class="pd-files">
              <button type="button" class="pd-link" @click="pickDocs">＋ Attach document</button>
              <button v-for="d in docs.slice(dlg.dp * 3, dlg.dp * 3 + 3)" :key="d.id" type="button" class="pd-filelink" @click="openDoc(d)">{{ d.title || d.filename }} ↓ <small>{{ d.category }} · {{ shortDate(d.created_at) }}</small></button>
              <p v-if="!docs.length">Attach a deed, inspection report or contract.</p>
              <div v-if="docs.length > 3" class="pd-pager"><button type="button" :disabled="!dlg.dp" @click="dlg.dp--"><HhIcon name="chevronRight" class="pg-back" :size="16" /></button><span>{{ dlg.dp + 1 }} / {{ Math.ceil(docs.length / 3) }}</span><button type="button" :disabled="(dlg.dp + 1) * 3 >= docs.length" @click="dlg.dp++"><HhIcon name="chevronRight" :size="16" /></button></div>
            </div>
            <div v-else class="pd-files">
              <button type="button" class="pd-link" @click="openLog(true)">＋ Write note</button>
              <button v-for="n in notes.slice(dlg.dp * 3, dlg.dp * 3 + 3)" :key="n.id" type="button" class="pd-excerpt" @click="dlg = { t: 'read', e: n, back: 'Notes' }">{{ when(n.at) }}　{{ n.msg }}</button>
              <p v-if="!notes.length">Save inspection findings or next steps here.</p>
              <div v-if="notes.length > 3" class="pd-pager"><button type="button" :disabled="!dlg.dp" @click="dlg.dp--"><HhIcon name="chevronRight" class="pg-back" :size="16" /></button><span>{{ dlg.dp + 1 }} / {{ Math.ceil(notes.length / 3) }}</span><button type="button" :disabled="(dlg.dp + 1) * 3 >= notes.length" @click="dlg.dp++"><HhIcon name="chevronRight" :size="16" /></button></div>
            </div>
          </template>

          <!-- Gross spread explained -->
          <template v-else-if="dlg.t === 'explain'">
            <div class="pd-subj"><b>{{ cur.street }}</b>　{{ loc(cur) }}</div>
            <div class="pd-fact"><span>After-repair value <small>({{ cur.arvSource || 'not set' }})</small></span><strong>{{ usd(info.arv) }}</strong></div>
            <div class="pd-fact"><span>Less as-is value <small>({{ cur.value != null && cur.value !== cur.assessed ? 'Team' : 'County just value' }})</small></span><strong>{{ usd(info.asIs) }}</strong></div>
            <div class="pd-fact"><span>Less estimated repairs</span><strong>{{ usd(info.repairs) }}</strong></div>
            <div class="pd-fact total"><span>Gross spread</span><strong>{{ usd(info.spread) }}</strong></div>
            <p>This estimate excludes financing, holding, closing and selling costs. Verify the resale value against renovated homes and confirm repairs with written bids before making an offer.</p>
            <div class="fd-end"><button type="button" class="pl-btn" @click="openComp(0)">Review sales</button><button type="button" class="pd-gold-btn" @click="openEdit(false)">Edit assumptions</button></div>
          </template>

          <!-- Next follow-up (open task) -->
          <template v-else-if="dlg.t === 'task'">
            <div class="pd-subj"><b>{{ cur.street }}</b>　{{ loc(cur) }}</div>
            <h3>{{ desk.task.title }}</h3><p>{{ desk.task.owner_id || 'Unassigned' }} · {{ dueLabel(desk.task.due_date) }}</p>
            <div class="fd-end"><button type="button" class="pl-btn" @click="go('/tasks')">Open in Tasks</button><button type="button" class="pd-gold-btn" @click="finishTask">Mark complete</button></div>
          </template>

          <!-- Recent / Favorites from the desk -->
          <template v-else-if="dlg.t === 'deskList'">
            <div v-if="deskListRows.length"><button v-for="x in deskListRows.slice(0, 10)" :key="x.id" type="button" class="pd-fastrow" @click="goProperty(x.id)"><span class="pd-mini"><img v-if="covers[x.id]" :src="covers[x.id]" alt="" /><HhIcon v-else name="home" /></span><span class="pd-fasttext"><strong>{{ x.street || x.parcel }}</strong><small>{{ loc(x) }} · {{ x.owner || 'Owner unknown' }}</small></span><span class="pd-phase">{{ x.status }}</span><b>{{ usd(x.value) }}</b><span class="pd-gold">›</span></button>
              <button type="button" class="pd-link" @click="filters = { ...baseF(), scope: dlg.scope }; q = ''; findText = ''; closeDlg(); setMode('library')">View all →</button></div>
            <p v-else>{{ dlg.scope === 'Favorites' ? 'Star a property to save it here.' : 'Properties you open appear here.' }}</p>
          </template>

          <!-- Side-by-side review -->
          <template v-else-if="dlg.t === 'vs'">
            <div class="vs-grid"><section v-for="x in pickedRows" :key="x.id"><div class="vs-photo"><img v-if="covers[x.id]" :src="covers[x.id]" alt="" /><HhIcon v-else name="home" /></div><h3>{{ x.street || x.parcel }}</h3><small>{{ loc(x) }}</small>
              <div v-for="f in vsFacts(x)" :key="f[0]" class="pd-fact"><span>{{ f[0] }}</span><strong>{{ f[1] }}</strong></div>
              <button type="button" class="pd-gold-btn" @click="goProperty(x.id)">Open file →</button></section></div>
            <small>Gross spread uses ARV less the as-is value and repairs. Financing, holding, closing and selling costs are excluded. This is not profit.</small>
          </template>

          <!-- Read one entry -->
          <template v-else-if="dlg.t === 'read'">
            <small>{{ cur ? cur.street : '' }} · {{ when(dlg.e.at) }} · {{ dlg.e.source }}</small><h3>{{ dlg.e.person || '' }}</h3>
            <p class="rd-body">{{ dlg.e.msg }}</p><small v-if="dlg.e.by">Logged by {{ dlg.e.by }}</small>
          </template>

          <!-- Photo -->
          <template v-else-if="dlg.t === 'zoom'">
            <div class="zm-photo"><img v-if="photoUrls[idx]" :src="photoUrls[idx]" alt="Property photo" /></div>
            <div class="fd-end"><small>{{ idx === 0 ? 'Cover photo' : 'Photo ' + (idx + 1) + ' of ' + photoUrls.length }} · {{ photos[idx] && (photos[idx].original_filename || photos[idx].filename) }}</small><button type="button" class="pl-btn" @click="removePhoto">Remove photo</button></div>
          </template>

          <!-- Quick actions -->
          <div v-else-if="dlg.t === 'quick'" class="pd-fields">
            <button v-for="a in QUICK" :key="a[0]" type="button" class="pl-btn" @click="closeDlg(); a[1]()">{{ a[0] }}</button>
          </div>

          <!-- Brief (when the browser has no voice) -->
          <template v-else-if="dlg.t === 'brief'">
            <template v-for="(t, i) in briefText" :key="i"><h3>{{ ['What do we know?', 'Is there an opportunity?', 'What should we do next?'][i] }}</h3><p>{{ t }}</p></template>
            <small>Audio unavailable. Enable a browser voice to listen.</small>
          </template>

          <!-- Forms: edit, add, log, note, follow-up, answer, text -->
          <form v-else-if="dlg.t === 'form'" class="pd-form" @submit.prevent="submitForm">
            <small>{{ dlg.kind === 'add' ? 'New property' : cur.street }} · Live record</small>
            <p v-if="dlg.prompt">{{ dlg.prompt }}</p>
            <div :class="{ 'pd-fields': dlg.grid }">
              <label v-for="f in dlg.fields" :key="f.k" :class="{ wide: f.wide }">{{ f.l }}
                <select v-if="f.opts" v-model="dlg.v[f.k]" :required="f.req"><option v-if="!f.req" value="">—</option><option v-for="o in f.opts" :key="o">{{ o }}</option></select>
                <textarea v-else-if="f.area" v-model="dlg.v[f.k]" :rows="f.rows || 4" :required="f.req" maxlength="8000"></textarea>
                <input v-else v-model="dlg.v[f.k]" :type="f.type || 'text'" :required="f.req" :readonly="f.ro" :min="f.type === 'number' ? 0 : null" :step="f.type === 'number' ? 'any' : null" :maxlength="f.type === 'number' || f.type === 'date' || f.type === 'datetime-local' ? null : 120" />
              </label>
            </div>
            <small v-if="dlg.note">{{ dlg.note }}</small>
            <p v-if="dlg.err" class="pd-err">{{ dlg.err }}</p>
            <button type="submit" class="pd-gold-btn" :disabled="busy">{{ busy ? 'Saving…' : dlg.cta || 'Save' }}</button>
          </form>
        </div>
      </div>
    </div>

    <input ref="photoIn" type="file" accept="image/*" multiple hidden @change="uploadPhotos" />
    <input ref="camIn" type="file" accept="image/*" capture="environment" hidden @change="uploadPhotos" />
    <input ref="docIn" type="file" accept=".pdf,.doc,.docx,.txt,.eml,.jpg,.jpeg,.png" multiple hidden @change="uploadDocs" />
    <div v-if="toast" class="pd-toast" role="status">{{ toast }}</div>
  </div>
</template>

<script>
import { apiSend } from '@/_front/helpers/apiSend.js';
import { dial } from '../dial.js';

const STATUSES = ['Active deal', 'Research', 'Watching'];
const SORTS = ['Best match', 'ZIP code ↑', 'ZIP code ↓', 'Street A–Z', 'Street Z–A', 'Address', 'Value high to low', 'Value low to high'];
const DILIGENCE = ['Recorded sale & date', 'Assessed value & tax year', 'Annual taxes & exemptions', 'Deed, title & lien review', 'Zoning & permitted use', 'Flood zone & insurance', 'Roof, HVAC & permits', 'Occupancy & lease expiry', 'Contract rent & expenses', 'Condition & repair scope'];
const baseF = () => ({ scope: 'All', status: '', county: '', zip: '', beds: '', max: '', sort: 'Best match' });
const ABBR = { street: 'st', avenue: 'ave', road: 'rd', drive: 'dr', boulevard: 'blvd', lane: 'ln', court: 'ct', west: 'w', south: 's', north: 'n', east: 'e' };
const normalF = v => String(v ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\b(street|avenue|road|drive|boulevard|lane|court|west|south|north|east)\b/g, w => ABBR[w]);
const streetKey = x => String(x.street || '').replace(/^\d+[a-z]?\s+/i, '').replace(/^(n|s|e|w|north|south|east|west)\.?\s+(?=\S+\s)/i, '').toUpperCase();
const sorter = new Intl.Collator('en', { numeric: true });
const median = a => { const s = a.filter(n => Number.isFinite(n)).sort((x, y) => x - y), n = s.length; return n ? Math.round((s[Math.floor(n / 2)] + s[Math.floor((n - 1) / 2)]) / 2) : null; };
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };

export default {
  name: 'PropertyDeskView',
  data() {
    return {
      VIEWS: [{ k: 'library', l: 'Library' }, { k: 'call', l: 'Property desk' }, { k: 'compare', l: 'Compare' }],
      LAYOUTS: ['Cards', 'Table', 'Split'], SCOPES: ['All', 'Recent', 'Favorites'], STATUSES, SORTS, DILIGENCE,
      GROUPS: ['All', 'Active deal', 'Research', 'Watching', 'Follow-up', '★ Favorites'],
      BOARD_COLS: [{ k: 'value', l: 'As-is' }, { k: 'rent', l: 'Rent/mo' }, { k: 'repairs', l: 'Repairs' }, { k: 'arv', l: 'ARV' }, { k: 'spread', l: 'Spread' }],
      MARKET: [{ title: 'Sale estimate', caption: 'Estimated value', kind: 'Closed sales' }, { title: 'Median list price', caption: 'Median asking price', kind: 'Active listings' }, { title: 'Asking rent / mo', caption: 'Median asking rent', kind: 'Rental comps' }],
      PRESETS: [{ name: 'Active deals', f: { ...baseF(), status: 'Active deal' }, v: '' }, { name: 'Watching', f: { ...baseF(), status: 'Watching' }, v: '' }, { name: 'Under $150,000', f: { ...baseF(), max: '149999' }, v: '' }],
      TOUR: [['Find a property by address, owner or parcel.'], ['Check the assumptions behind the spread.'], ['Compare nearby closed sales.'], ['Review competing listings separately.'], ['Check the monthly asking rent.'], ['Review unknowns before sharing.']],
      WIDE: ['finder', 'comp', 'report', 'vs', 'area', 'file', 'directory'],
      isMac: typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform),
      loaded: false, all: [], mode: 'library', layout: 0, filters: baseF(), q: '', findText: '', anchor: 0, picked: [], fromLibrary: false,
      historyF: [], savedF: [], collections: [], covers: {}, coverAsked: {}, navOpen: false, fitH: 0, vw: 1440, vh: 900,
      fastOpen: false, fastPos: -1, curId: null, desk: null, deskLoading: false, owner: { name: '', phone: '', email: '' }, ownerData: null,
      photos: [], photoUrls: [], badPhoto: {}, idx: 0, docs: [], kind: 'All', lp: 0, comps: { loading: false, data: null, error: '' }, rent: { loading: false, data: null, error: '' }, skip: [],
      queue: 'All', batch: 0, order: '', rev: false, dlg: null, draft: baseF(), draftTerm: '', busy: false, toast: '', guide: null, speaking: false
    };
  },
  computed: {
    NAV() {
      return [
        { h: 'Data & property', items: [{ t: 'Properties', i: 'home', go: () => this.setMode('library') }, { t: 'Directory', i: 'search', go: () => this.openDirectory(0) }, { t: 'Area map', i: 'mapPin', go: this.openArea }, { t: 'HawkAI search', i: 'sparkles', go: () => (this.dlg = { t: 'ask', text: 'Jacksonville 3 beds under $150k' }) }, { t: 'Hawk Radar', i: 'radar', go: () => (this.dlg = { t: 'radar' }) }, { t: 'Team collections', i: 'users', go: this.openTeams }] },
        { h: 'Market analysis', items: [{ t: 'Closed sales', i: 'barChart', go: () => this.needCur(() => this.openComp(0)) }, { t: 'Active listings', i: 'home', go: () => this.needCur(() => this.openComp(1)) }, { t: 'Rental comps', i: 'database', go: () => this.needCur(() => this.openComp(2)) }] },
        { h: 'Property file', items: [{ t: 'Due diligence', i: 'clipboard', go: () => this.needCur(this.openChecks) }, { t: 'Property report', i: 'file', go: () => this.needCur(this.openReport) }, { t: 'Documents', i: 'upload', go: () => this.needCur(() => this.openFile('Documents')) }, { t: 'Notes', i: 'edit', go: () => this.needCur(() => this.openFile('Notes')) }] }
      ];
    },
    QUICK() { return [['Take photo', () => this.pickPhotos(true)], ['Upload photos', () => this.pickPhotos(false)], ['Log communication', () => this.openLog(false)], ['Attach document', this.pickDocs], ['Add note', () => this.openLog(true)], ['Edit property', () => this.openEdit(false)]]; },
    byId() { return new Map(this.all.map(x => [x.id, x])); },
    zips() { return [...new Set(this.all.map(x => x.zip).filter(Boolean))].sort(); },
    countiesIn() { return [...new Set(this.all.map(x => x.county).filter(Boolean))].sort(); },
    filterCount() { return ['status', 'zip', 'county', 'beds', 'max'].filter(k => this.filters[k]).length; },
    pool() { return this.matches(this.q, this.filters); },
    libSize() {
      const w = this.vw, h = this.vh;
      if (this.layout === 0) return w <= 700 ? 4 : (w < 1200 ? 3 : w >= 1680 ? 5 : 4) * (h >= 970 ? 3 : 2);
      if (this.layout === 1) return Math.max(5, Math.min(16, Math.floor((h - 306) / 52)));
      return Math.max(5, Math.min(12, Math.floor((h - 270) / 66)));
    },
    libPage() { return Math.floor(Math.max(0, Math.min(this.anchor, this.pool.length - 1)) / this.libSize); },
    libPages() { return Math.max(1, Math.ceil(this.pool.length / this.libSize)); },
    pageStart() { return this.libPage * this.libSize; },
    pageEnd() { return Math.min(this.pool.length, this.pageStart + this.libSize); },
    pageRows() { return this.pool.slice(this.pageStart, this.pageEnd); },
    peek() { return this.pool[Math.min(this.anchor, this.pool.length - 1)] || null; },
    fastAll() { const v = this.findText.trim(); if (!v) return [...new Set([...this.historyF.map(id => this.byId.get(id)), ...this.all.filter(x => x.star).slice(0, 5), ...this.all.slice(0, 5)].filter(Boolean))]; return this.matches(v, baseF()); },
    fastChoices() {
      const v = this.findText.trim(), a = this.fastAll; if (!v) return a.slice(0, 5);
      const stem = normalF(v).replace(/ /g, ''), prefix = [];
      for (const x of a) { const addr = String(x.street).toLowerCase().replace(/[^a-z0-9]/g, ''); if (addr.startsWith(stem) || addr.replace(/^\d+/, '').startsWith(stem)) prefix.push(x); if (prefix.length === 5) break; }
      return [...new Set([...prefix, ...a.slice(0, 5)])].slice(0, 5);
    },
    cur() { const row = this.curId && this.byId.get(this.curId); return row ? { ...row, ...(this.desk && this.desk.property && this.desk.property.id === row.id ? this.desk.property : {}), star: row.star } : null; },
    info() {
      const x = this.cur || {}, est = this.market[0].median;
      const arv = x.arvSource && x.arvSource !== 'Closed sales' ? x.arv : (est ?? x.arv ?? null);
      const asIs = x.value ?? null, repairs = x.repairs ?? null;
      return { asIs, repairs, arv, spread: arv != null && asIs != null && repairs != null ? arv - asIs - repairs : null };
    },
    closedRows() { return (this.comps.data && this.comps.data.comps) || []; },
    market() {
      const x = this.cur || {}, used = this.closedRows.filter(r => !this.skip.includes(r.parcelId)), sqft = x.sqft || (this.comps.data && this.comps.data.subject && this.comps.data.subject.sqft) || 0;
      const rates = used.map(r => r.pricePerSqft || (r.soldPrice && r.sqft ? r.soldPrice / r.sqft : null)).filter(Boolean).sort((a, b) => a - b);
      const est = rates.length >= 3 && sqft ? Math.round(median(rates) * sqft / 1000) * 1000 : null;
      const range = rates.length >= 3 && sqft ? this.usd(Math.round(rates[0] * sqft)) + ' – ' + this.usd(Math.round(rates[rates.length - 1] * sqft)) : 'Insufficient evidence';
      const rd = this.rent.data, rc = rd && rd.comps ? rd.comps.length : 0;
      return [
        { median: est, loading: this.comps.loading, line: used.length + ' closed sales', short: used.length + ' sales • ' + range },
        { median: null, loading: false, line: 'No listing feed', short: 'No listing feed connected' },
        { median: rd ? rd.rent : (x.rent ?? null), loading: this.rent.loading, line: rc ? rc + ' rental listings' : rd && rd.rent ? 'ZIP average' : '0 rental listings', short: rc ? rc + ' rentals' + (rd.low && rd.high ? ' • ' + this.usd(rd.low) + ' – ' + this.usd(rd.high) : '') : rd && rd.rent ? 'ZIP ' + rd.zip + ' average · ' + (rd.month || '') : 'No rent on file' }
      ];
    },
    compSourceLine() { const d = this.comps.data; return d ? (d.source || 'County records') + (d.salesThrough ? ' · Sales through ' + this.shortDate(d.salesThrough) : '') : 'County records'; },
    logs() { const a = ((this.desk && this.desk.logs) || []); return this.kind === 'All' ? a : a.filter(v => v.kind === this.kind); },
    logPage() { return this.logs.slice(this.lp * 3, this.lp * 3 + 3); },
    notes() { return (this.desk && this.desk.notes) || []; },
    deskFacts() { const x = this.cur || {}; return [{ i: 'bed', v: x.beds ?? '—', l: 'Beds' }, { i: 'bath', v: x.baths ?? '—', l: 'Baths' }, { i: 'ruler', v: x.sqft ? this.num(x.sqft) : '—', l: 'Living sf' }, { i: 'calendar', v: x.year || '—', l: 'Built' }, { i: 'home', v: x.condition || '—', l: 'Condition' }]; },
    overview() { const x = this.cur || {}; return [['Type', x.type || '—'], ['Year built', x.year || '—'], ['Living area', x.sqft ? this.num(x.sqft) + ' sq ft' : '—'], ['Lot size', x.lot ? this.num(x.lot) + ' sq ft' : '—'], ['Bedrooms', x.beds ?? '—'], ['Bathrooms', x.baths ?? '—'], ['Parcel ID', x.parcel || '—'], ['County', x.county || '—'], ['Condition', x.condition || '—'], ['Status', x.status || '—'], ['Owner of record', x.countyOwner || '—'], ['County just value', this.usd(x.assessed)]]; },
    flagCount() { const d = (this.cur && this.cur.diligence) || {}; return DILIGENCE.filter((_, i) => !d['c' + i]).length; },
    advice() {
      const x = this.cur || {}, d = x.diligence || {}, t = this.desk && this.desk.task;
      if (t) return [t.title, (t.owner_id || 'Unassigned') + ' • Due ' + this.dueLabel(t.due_date), 'Manage task', () => (this.dlg = { t: 'task' })];
      if (!this.owner.phone && !this.owner.email) return ['Find an owner contact', 'Add a verified phone number or email before reaching out.', 'Edit owner', () => this.openEdit(false)];
      if (!d.c7) return ['Confirm occupancy', '“Who lives at the property today? If it’s rented, when does the lease end?”', 'Record answer', () => this.openAnswer(7)];
      if (!d.c9) return ['Check repair costs', '“What work does the house need? Do you have any written estimates?”', 'Record answer', () => this.openAnswer(9)];
      if (!d.c6) return ['Check major systems', '“When were the roof and HVAC replaced? Do you have permits or receipts?”', 'Record answer', () => this.openAnswer(6)];
      if (this.flagCount) return ['Check the remaining records', this.flagCount + ' items still need review. Record the findings and their sources.', 'Review items', this.openChecks];
      return ['Review the property report', 'Check all estimates and supporting documents before sharing.', 'Open report', this.openReport];
    },
    briefText() {
      const x = this.cur || {}, r = this.info, a = this.advice;
      return [[x.street, x.city].filter(Boolean).join(', ') + '. ' + ([x.beds && x.beds + ' bedrooms', x.baths && x.baths + ' bathrooms', x.sqft && this.num(x.sqft) + ' square feet'].filter(Boolean).join(', ') || 'Home details are not on file') + '.',
        r.spread == null ? 'The financial estimate is incomplete.' : (r.spread > 0 ? 'Estimated gross spread ' : r.spread < 0 ? 'Estimated shortfall ' : 'Break even at ') + this.usd(Math.abs(r.spread)) + ', before financing, holding, closing and selling costs. Verify the estimated resale value of ' + this.usd(r.arv) + '.',
        a[0] + '. ' + a[1]];
    },
    boardBase() { return this.matches(this.q, this.filters); },
    boardRows() {
      const rows = this.boardBase.filter(x => this.inGroup(x, this.queue));
      if (this.order) { const k = this.order, d = this.rev ? -1 : 1; rows.sort((l, r) => (l[k] == null ? 1 : r[k] == null ? -1 : (l[k] - r[k]) * d)); }
      return rows;
    },
    boardPage() { return this.boardRows.slice(this.batch * 5, this.batch * 5 + 5); },
    pickedRows() { return this.picked.map(id => this.byId.get(id)).filter(Boolean); },
    finderAll() { return this.dlg && this.dlg.t === 'finder' ? this.matches(this.draftTerm, this.draft) : []; },
    finderRows() { const p = (this.dlg && this.dlg.fp) || 0; return this.finderAll.slice(p * 5, p * 5 + 5); },
    dirGroup() { const m = this.dlg && this.dlg.m; return x => (m ? (x.zip || 'Unknown') : (streetKey(x).match(/^[A-Z]/)?.[0] || '#')); },
    dirCounts() { const c = new Map(); if (!this.dlg || this.dlg.t !== 'directory') return c; for (const x of this.all) c.set(this.dirGroup(x), (c.get(this.dirGroup(x)) || 0) + 1); return c; },
    dirKeys() { return this.dlg && this.dlg.m ? [...this.dirCounts.keys()].sort() : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'.split(''); },
    dirRows() {
      if (!this.dlg || this.dlg.t !== 'directory') return [];
      const g = this.dirGroup, k = this.dlg.key, byStreet = (a, b) => sorter.compare(streetKey(a), streetKey(b)) || sorter.compare(a.street, b.street);
      return this.all.filter(x => !k || g(x) === k).sort(this.dlg.m ? (a, b) => g(a).localeCompare(g(b)) || byStreet(a, b) : byStreet);
    },
    zipStats() { const m = new Map(); for (const x of this.all) { const z = x.zip || 'Unknown'; if (!m.has(z)) m.set(z, []); m.get(z).push(x); } return [...m.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 24).map(([zip, a]) => ({ zip, n: a.length, median: median(a.map(x => x.value).filter(v => v != null)) })); },
    areaRows() { const z = this.dlg && this.dlg.zip; return z ? this.all.filter(x => (x.zip || 'Unknown') === z).slice(0, 30) : []; },
    mapSrc() { const x = this.cur; const qy = x && x.street ? [x.street, x.city, x.state, x.zip].filter(Boolean).join(', ') : (this.dlg && this.dlg.zip ? this.dlg.zip + ' FL' : 'Duval County, FL'); return 'https://maps.google.com/maps?q=' + encodeURIComponent(qy) + '&z=' + (x && x.street ? 14 : 10) + '&output=embed'; },
    collection() { return this.dlg && this.dlg.t === 'teams' ? this.collections[this.dlg.ci] || null : null; },
    collectionRows() { return this.collection ? this.collection.ids.map(id => this.byId.get(id)).filter(Boolean) : []; },
    deskListRows() { return this.dlg && this.dlg.t === 'deskList' ? this.matches('', { ...baseF(), scope: this.dlg.scope }) : []; },
    appraiserLink() { const c = (this.cur && this.cur.countyCode) || 'DUV'; return { DUV: 'https://paopropertysearch.coj.net/Basic/Search.aspx', STJ: 'https://www.sjcpa.gov/', CLY: 'https://www.ccpao.com/', VOL: 'https://vcpa.vcgov.org/', FLAG: 'https://www.flaglerpa.com/', PUT: 'https://pa.putnam-fl.gov/' }[c] || 'https://floridarevenue.com/property/Pages/LocalOfficials.aspx'; },
    todayLong() { return new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); },
    dlgTitle() {
      const d = this.dlg; if (!d) return '';
      return { finder: 'Find a property', directory: 'Property directory', area: 'Area search', ask: 'HawkAI search', radar: 'Hawk Radar', teams: 'Team collections', comp: 'Comparable properties', checks: 'Due diligence', report: 'Property report', file: 'Property file', explain: 'Gross spread', task: 'Next follow-up', deskList: (d.scope || '') + ' properties', vs: 'Side-by-side review', zoom: 'Photo', quick: 'Quick actions', brief: 'Property briefing',
        read: d.e && d.e.kind === 'Note' ? 'Property note' : d.e ? d.e.dir + ' ' + String(d.e.kind).toLowerCase() : '', form: d.title }[d.t] || '';
    }
  },
  watch: {
    pageRows() { this.loadCovers(this.pageRows.map(x => x.id)); },
    boardPage() { this.loadCovers(this.boardPage.map(x => x.id)); },
    fastChoices() { if (this.fastOpen) this.loadCovers(this.fastChoices.map(x => x.id)); },
    layout() { this.$nextTick(this.onResize); },
    mode() { this.$nextTick(this.onResize); }
  },
  async mounted() {
    this.layout = store.get('pd_layout', 0); if (![0, 1, 2].includes(this.layout)) this.layout = 0;
    this.historyF = store.get('pd_recent', []); this.savedF = store.get('pd_saved', []);
    const u = new URLSearchParams(window.location.search), v = u.get('view'), pid = u.get('property');
    this.mode = v === 'call' || v === 'compare' ? v : 'library';
    this.onResize = () => {
      this.vw = window.innerWidth; this.vh = window.innerHeight; const el = this.$refs.root; if (!el) return;
      if (window.innerWidth <= 950 || window.innerHeight <= 620) { this.fitH = 0; return; }
      const top = el.getBoundingClientRect().top + window.scrollY;
      this.fitH = Math.max(560, window.innerHeight - top - 6);
      this.$nextTick(() => { const over = document.documentElement.scrollHeight - window.innerHeight; if (over > 0) this.fitH = Math.max(560, this.fitH - over); });
    };
    this.onKey = e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !this.dlg) { e.preventDefault(); this.focusSearch(); return; }
      if (e.key === 'Escape') { if (this.fastOpen) this.fastOpen = false; else if (this.dlg) this.closeDlg(); else if (this.mode === 'call' && this.fromLibrary) this.setMode('library'); return; }
      if (this.dlg || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if ((this.mode === 'library' && this.layout === 2 || this.mode === 'call' && this.fromLibrary) && ['ArrowRight', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); this.stepLib(e.key === 'ArrowRight' ? 1 : -1); }
    };
    this.onDown = e => { if (this.fastOpen && this.$refs.jump && !this.$refs.jump.contains(e.target)) this.fastOpen = false; };
    window.addEventListener('resize', this.onResize); window.addEventListener('keydown', this.onKey); document.addEventListener('pointerdown', this.onDown);
    this.onResize(); this.fitTimer = setTimeout(() => this.onResize && this.onResize(), 700);
    await this.loadLibrary();
    this.importStars();
    this.loadCollections();
    if (pid && this.byId.has(pid)) await this.openProperty(pid, this.mode === 'compare' ? 'compare' : 'call');
    else if (this.mode !== 'library' && this.all.length) { this.curId = this.historyF.find(id => this.byId.has(id)) || this.all[0].id; this.loadDesk(); }
    this.onResize();
  },
  beforeUnmount() {
    window.removeEventListener('resize', this.onResize); window.removeEventListener('keydown', this.onKey); document.removeEventListener('pointerdown', this.onDown);
    clearTimeout(this.fitTimer); clearTimeout(this.toastTimer); clearTimeout(this.tourTimer); this.silence();
  },
  methods: {
    baseF,
    num(n) { return n == null || n === '' || !Number.isFinite(Number(n)) ? '—' : Number(n).toLocaleString('en-US'); },
    usd(n) { return n == null || n === '' || !Number.isFinite(Number(n)) ? '—' : (n < 0 ? '−$' : '$') + Math.abs(Math.round(Number(n))).toLocaleString('en-US'); },
    loc(x) { return [x.city, [x.state, x.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') || x.county + ' County'; },
    spec(x) { return [x.beds != null ? x.beds + ' bd' : '', x.baths != null ? x.baths + ' ba' : '', x.sqft ? this.num(x.sqft) + ' sf' : ''].filter(Boolean).join(' · '); },
    stCls(s) { return 'st' + Math.max(0, STATUSES.indexOf(s)); },
    tel(p) { return String(p || '').replace(/[^+0-9]/g, ''); },
    initials(n) { return String(n || '?').split(/\s+/).filter((_, i, a) => i === 0 || i === a.length - 1).map(v => v[0]).join('').toUpperCase() || '?'; },
    when(t) { if (!t) return ''; const d = new Date(t); return Number.isNaN(d.getTime()) ? String(t) : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); },
    shortDate(t) { if (!t) return '—'; const s = String(t), m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s); return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); },
    dueLabel(t) { return t ? this.shortDate(t) : 'Unscheduled'; },
    fastExtra(x) { const t = normalF(this.findText).replace(/ /g, ''); if (t && normalF(x.parcel).replace(/ /g, '').includes(t)) return x.parcel; if (t && normalF(x.phone).replace(/ /g, '').includes(t)) return x.phone; return x.owner || 'Owner unknown'; },
    go(path, e) { if (e) e.preventDefault(); if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path; },
    say(t) { this.toast = t; clearTimeout(this.toastTimer); this.toastTimer = setTimeout(() => (this.toast = ''), 3200); },
    inGroup(x, g) { return g === 'All' || x.status === g || (g === 'Follow-up' && x.due) || (g === '★ Favorites' && x.star); },
    needCur(fn) { if (this.cur) fn(); else this.say('Open a property first.'); },

    /* ---------- search & filters (same rules as the prototype) ---------- */
    searchable(x) { return [x.street, x.owner, x.parcel, x.phone, x.zip, x.city, x.county, x.state, x.email, x.type, x.countyOwner].map(normalF).map(v => v.replace(/ /g, '')); },
    matches(v, f) {
      const phrase = normalF(v), compact = phrase.replace(/ /g, ''), tokens = phrase.split(' ').filter(Boolean), scores = new Map();
      let a = f.scope === 'Recent' ? this.historyF.map(id => this.byId.get(id)).filter(Boolean) : this.all;
      const numbered = tokens.length > 1 && /^\d+[a-z]?$/.test(tokens[0]) && /^[a-z]/.test(tokens[1]);
      a = a.filter(x => {
        if ((f.scope === 'Favorites' && !x.star) || (f.status && x.status !== f.status) || (f.county && x.county !== f.county) || (f.zip && x.zip !== f.zip) || (f.beds && !(+x.beds >= +f.beds)) || (f.max && (x.value == null || !(+x.value <= +f.max)))) return false;
        if (!compact) return true;
        if (numbered && x.zip !== tokens[0] && String(x.street).split(' ')[0].toLowerCase() !== tokens[0] && !(String(x.parcel || '').startsWith(tokens[0]) && normalF(x.parcel).replace(/ /g, '').startsWith(compact))) return false;
        const cols = this.searchable(x);
        const score = cols.includes(compact) ? 4 : cols.some(s => s.startsWith(compact)) ? 3 : cols.some(s => s.includes(compact)) ? 2 : tokens.every(t => cols.some(s => s.includes(t))) ? 1 : 0;
        if (score) scores.set(x, score);
        return !!score;
      });
      if (f.sort && (f.sort.startsWith('ZIP code') || f.sort.startsWith('Street '))) {
        const desc = f.sort.endsWith('↓') || f.sort.endsWith('Z–A'), dir = desc ? -1 : 1, zip = f.sort.startsWith('ZIP');
        return a.map(x => ({ x, z: String(x.zip || ''), k: streetKey(x), n: parseInt(x.street, 10) || 0 })).sort((u, w) => {
          if (zip && u.z !== w.z) return !u.z ? 1 : !w.z ? -1 : dir * (u.z < w.z ? -1 : 1);
          return (zip ? 1 : dir) * (u.k === w.k ? 0 : sorter.compare(u.k, w.k)) || u.n - w.n || sorter.compare(u.x.street, w.x.street);
        }).map(t => t.x);
      }
      a = [...a];
      if (f.sort === 'Address') a.sort((l, r) => sorter.compare(l.street, r.street));
      else if (f.sort === 'Value high to low') a.sort((l, r) => (r.value ?? -1) - (l.value ?? -1));
      else if (f.sort === 'Value low to high') a.sort((l, r) => (l.value ?? Infinity) - (r.value ?? Infinity));
      else if (compact) a.sort((l, r) => scores.get(r) - scores.get(l));
      return a;
    },
    setFilter(k, v) { this.filters = { ...this.filters, [k]: v }; this.anchor = 0; },
    resetAll() { this.q = ''; this.findText = ''; this.filters = baseF(); this.anchor = 0; },
    resetBoard() { this.resetAll(); this.batch = 0; this.order = ''; this.queue = 'All'; },
    sortBoard(k) { this.rev = this.order === k ? !this.rev : true; this.order = k; this.batch = 0; },
    setLayout(i) { this.layout = i; store.set('pd_layout', i); },
    setLibPage(p) { const n = Math.max(0, Math.min(Math.floor(+p) || 0, this.libPages - 1)); this.anchor = n * this.libSize; },
    onFindInput() {
      clearTimeout(this.findTimer);
      this.findTimer = setTimeout(() => { if (this.mode === 'library') { this.q = this.findText.trim(); this.anchor = 0; } this.fastPos = -1; this.fastOpen = this.mode !== 'library' || !!this.findText.trim(); }, 100);
    },
    openFast() { if (this.mode !== 'library' || this.findText.trim()) { this.fastOpen = true; this.fastPos = -1; } },
    focusSearch() { const f = this.$refs.find; if (f) { f.focus(); f.select(); } this.openFast(); },
    findKeys(e) {
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); if (this.fastOpen) this.fastOpen = false; else if (this.mode === 'library') { this.findText = ''; this.q = ''; } return; }
      if (!['ArrowUp', 'ArrowDown', 'Enter', 'Tab'].includes(e.key)) return;
      if (e.key === 'Tab' && (e.shiftKey || !this.fastOpen || !this.fastChoices.length || !this.findText.trim())) return;
      e.preventDefault();
      if (!this.fastOpen) this.fastOpen = true;
      if (!this.fastChoices.length) return;
      if (e.key === 'Enter') { this.chooseFast(Math.max(0, this.fastPos)); return; }
      if (e.key === 'Tab') { this.findText = this.fastChoices[Math.max(0, this.fastPos)].street; if (this.mode === 'library') { this.q = this.findText; this.anchor = 0; } this.fastOpen = false; return; }
      this.fastPos = Math.max(0, Math.min(this.fastChoices.length - 1, this.fastPos + (e.key === 'ArrowDown' ? 1 : -1)));
    },
    chooseFast(i) {
      const x = this.fastChoices[i]; if (!x) return; this.fastOpen = false; if (this.$refs.find) this.$refs.find.blur();
      if (this.mode === 'library') { const j = this.pool.indexOf(x); if (j >= 0) { this.openFromLibrary(j); this.findText = x.street; return; } }
      this.findText = ''; this.goProperty(x.id);
    },
    openFinder(showSaved = false, all = false, term = null) {
      this.fastOpen = false; this.draft = all ? baseF() : { ...this.filters }; this.draftTerm = term != null ? term : (all ? '' : this.q);
      this.dlg = { t: 'finder', saved: showSaved, fp: 0, saving: false, name: '', note: '' };
      this.$nextTick(() => this.$refs.termF && this.$refs.termF.focus());
    },
    applyFinder(id) {
      this.queue = 'All'; this.batch = 0; this.filters = { ...this.draft }; this.q = this.draftTerm.trim(); this.findText = this.q; this.anchor = 0; this.closeDlg();
      if (id) { if (this.mode === 'library') { const j = this.pool.findIndex(x => x.id === id); if (j >= 0) return this.openFromLibrary(j); } return this.goProperty(id); }
      if (this.mode === 'call') this.setMode('library');
    },
    loadSearch(s, toLibrary) { if (toLibrary) { this.filters = { ...s.f }; this.q = s.v; this.findText = s.v; this.closeDlg(); this.setMode('library'); return; } this.draft = { ...s.f }; this.draftTerm = s.v; if (this.dlg) { this.dlg.saved = false; this.dlg.fp = 0; } },
    saveSearch() { const name = (this.dlg.name || '').trim(); if (!name) return; this.savedF = [{ name, f: { ...this.draft }, v: this.draftTerm, watch: false, ids: [] }, ...this.savedF.filter(s => s.name !== name)]; store.set('pd_saved', this.savedF); this.dlg.saving = false; this.dlg.note = 'Saved on this browser'; },
    removeSearch(i) { this.savedF.splice(i, 1); store.set('pd_saved', this.savedF); },
    hits(s) { return this.matches(s.v, s.f).map(x => x.id); },
    newHits(s) { const seen = new Set(s.ids || []); return this.hits(s).filter(id => !seen.has(id)); },
    watchSearch(i) { const s = this.savedF[i]; s.watch = !s.watch; s.ids = this.hits(s); this.savedF = [...this.savedF]; store.set('pd_saved', this.savedF); },
    checkRadar() {
      let changed = false;
      for (const s of this.savedF) if (s.watch) { const n = this.newHits(s); if (n.length) { const x = this.byId.get(n[0]); this.say('Hawk Radar • ' + s.name + ' • ' + (x ? x.street : n.length + ' new') + ' matched'); changed = true; } }
      if (changed) this.savedF = [...this.savedF];
    },
    runAsk() {
      const f = baseF(); let v = String(this.dlg.text || '').replace(/,/g, '');
      v = v.replace(/([1-6])\+?\s*bed(?:room)?s?/i, (_, b) => ((f.beds = b), '')).replace(/(?:under|up to|max|below)\s*\$?(\d+(?:\.\d+)?)(k|m)?/i, (_, n, k) => ((f.max = String(Math.round(n * (k ? (k.toLowerCase() === 'm' ? 1e6 : 1000) : 1)))), ''));
      v = v.replace(/\b(\d{5})\b/, (_, z) => ((f.zip = z), ''));
      const st = STATUSES.find(s => new RegExp(s.replace(' ', '\\s*'), 'i').test(v)); if (st) { f.status = st; v = v.replace(new RegExp(st, 'i'), ''); }
      v = v.replace(/\b(show|me|in|with|and|homes?|properties|find|houses?|jacksonville|fl|florida)\b/gi, ' ').replace(/\s+/g, ' ').trim();
      this.openFinder(false, true, v); this.draft = f;
    },

    /* ---------- data ---------- */
    async loadLibrary() {
      try {
        const r = await fetch('/api/v1/property-desk/library'), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        this.all = j.properties || [];
      } catch (e) { this.say('Properties could not be loaded: ' + e.message); }
      this.loaded = true; this.checkRadar();
    },
    async importStars() {
      if (store.get('pd_stars_moved', false)) return;
      const ids = store.get('hh_starred_props', []);
      try { if (ids.length) { await apiSend('/api/v1/property-desk/favorites/import', 'POST', { ids }); await this.loadLibrary(); } store.set('pd_stars_moved', true); } catch (e) { /* try again next visit */ }
    },
    async loadCollections() { try { const r = await fetch('/api/v1/property-desk/collections'); const j = await r.json(); this.collections = j.collections || []; } catch (e) { /* none */ } },
    async loadCovers(ids) {
      const want = ids.filter(id => !this.coverAsked[id] && (this.byId.get(id) || {}).photos > 0);
      if (!want.length) return; want.forEach(id => (this.coverAsked[id] = true));
      try { const r = await fetch('/api/v1/property-desk/covers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: want }) }); const j = await r.json(); if (r.ok) this.covers = { ...this.covers, ...j }; } catch (e) { /* no covers */ }
    },
    remember(id) { this.historyF = [id, ...this.historyF.filter(x => x !== id)].slice(0, 30); store.set('pd_recent', this.historyF); },
    patchRow(id, patch) { const i = this.all.findIndex(x => x.id === id); if (i >= 0) this.all.splice(i, 1, { ...this.all[i], ...patch }); },
    setMode(m) {
      this.fastOpen = false; this.navOpen = false;
      if (m === 'call' && !this.curId && this.all.length) { this.curId = this.historyF.find(id => this.byId.has(id)) || (this.pool[0] || this.all[0]).id; this.loadDesk(); }
      if (m === 'library') this.fromLibrary = false;
      this.mode = m; this.syncUrl();
      if (m === 'compare' && this.curId && !this.desk) this.loadDesk();
    },
    syncUrl() { try { const u = new URL(window.location.href); u.searchParams.set('view', this.mode); if (this.curId && this.mode !== 'library') u.searchParams.set('property', this.curId); else u.searchParams.delete('property'); window.history.replaceState(window.history.state, '', u); } catch (e) { /* ignore */ } },
    openFromLibrary(j) { const x = this.pool[j]; if (!x) return; this.anchor = j; this.openProperty(x.id).then(() => { this.fromLibrary = true; }); },
    stepLib(n) { const j = this.anchor + n; if (j < 0 || j >= this.pool.length) return; if (this.mode === 'library') this.anchor = j; else this.openFromLibrary(j); },
    goProperty(id) { this.closeDlg(); this.fromLibrary = false; this.openProperty(id); },
    async openProperty(id, mode = 'call') {
      this.fromLibrary = false; this.curId = id; this.remember(id); this.mode = mode; this.syncUrl();
      await this.loadDesk();
    },
    async loadDesk() {
      const id = this.curId; if (!id) return;
      this.desk = null; this.deskLoading = true; this.photos = []; this.photoUrls = []; this.badPhoto = {}; this.idx = 0; this.docs = []; this.kind = 'All'; this.lp = 0; this.ownerData = null;
      this.skip = store.get('pd_skip_' + id, []); this.setOwner();
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      this.loadMarket(id);
      const [desk, owner, photos, docs] = await Promise.all([J(`/api/v1/property-desk/${id}`), J(`/api/v1/properties/${id}/owner`), J(`/api/v1/properties/${id}/photos`), J(`/api/v1/properties/${id}/documents`)]);
      if (this.curId !== id) return;
      this.desk = desk; this.ownerData = owner; this.photos = (photos && photos.photos) || []; this.docs = (docs && docs.documents) || []; this.deskLoading = false;
      if (desk && desk.property) this.patchRow(id, desk.property);
      this.setOwner(); this.loadPhotoUrls(id);
    },
    setOwner() {
      const x = this.curId && this.byId.get(this.curId), o = this.ownerData, c = (o && o.contacts) || [];
      const withPhone = c.find(p => p.phones && p.phones.length), withEmail = c.find(p => p.emails && p.emails.length);
      this.owner = { name: (x && x.owner) || (c[0] && c[0].name) || (o && o.ownerOfRecord) || '', phone: (x && x.phone) || (withPhone && withPhone.phones[0]) || '', email: (x && x.email) || (withEmail && withEmail.emails[0]) || '' };
    },
    async loadPhotoUrls(id) {
      const urls = [];
      for (const ph of this.photos.slice(0, 24)) {
        if (ph.data_url && !ph.object_key) urls.push(ph.data_url);
        else { try { const r = await fetch(`/api/v1/properties/${id}/photos/${ph.id}/download-url`); const j = await r.json(); urls.push(j.download_url || ''); } catch (e) { urls.push(''); } }
        if (this.curId !== id) return;
        this.photoUrls = [...urls];
      }
      if (urls[0]) this.covers = { ...this.covers, [id]: urls[0] };
    },
    async loadMarket(id, refresh = false) {
      this.comps = { loading: true, data: null, error: '' }; this.rent = { loading: true, data: null, error: '' };
      const get = async u => { const r = await fetch(u); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; };
      get(`/api/v1/properties/${id}/comps${refresh ? '?refresh=1' : ''}`).then(j => { if (this.curId === id) this.comps = { loading: false, data: j, error: '' }; }).catch(e => { if (this.curId === id) this.comps = { loading: false, data: null, error: e.message }; });
      get(`/api/v1/properties/${id}/rent`).then(j => { if (this.curId === id) this.rent = { loading: false, data: j, error: '' }; }).catch(e => { if (this.curId === id) this.rent = { loading: false, data: null, error: e.message }; });
    },
    flipComp(pid) { const s = new Set(this.skip); s.has(pid) ? s.delete(pid) : s.add(pid); this.skip = [...s]; store.set('pd_skip_' + this.curId, this.skip); },
    async toggleStar(x) {
      const star = !x.star; this.patchRow(x.id, { star });
      try { await apiSend(`/api/v1/property-desk/${x.id}/favorite`, 'PUT', { star }); } catch (e) { this.patchRow(x.id, { star: !star }); this.say('Favorite not saved: ' + e.message); }
    },
    togglePick(x) {
      if (this.picked.includes(x.id)) this.picked = this.picked.filter(id => id !== x.id);
      else if (this.picked.length >= 3) this.say('Select up to three properties.');
      else this.picked = [...this.picked, x.id];
    },
    vsFacts(x) { return [['Beds / baths', (x.beds ?? '—') + ' / ' + (x.baths ?? '—')], ['Living area', x.sqft ? this.num(x.sqft) + ' sf' : '—'], ['As-is value', this.usd(x.value)], ['Asking rent', this.usd(x.rent)], ['Repairs', this.usd(x.repairs)], ['ARV', this.usd(x.arv)], ['Gross spread', this.usd(x.spread)], ['Checks open', DILIGENCE.filter((_, i) => !(x.diligence || {})['c' + i]).length]]; },
    openSideBySide() { if (this.picked.length < 2) { this.say('Select two or three properties using the checkboxes.'); return; } this.loadCovers(this.picked); this.dlg = { t: 'vs' }; },

    /* ---------- dialogs ---------- */
    closeDlg() { this.dlg = null; this.guide = null; clearTimeout(this.tourTimer); },
    openDirectory(m) { this.fastOpen = false; this.dlg = { t: 'directory', m, key: '', page: 0 }; },
    openArea() { this.dlg = { t: 'area', zip: this.cur ? this.cur.zip : '' }; },
    openTeams() { this.loadCollections(); this.dlg = { t: 'teams', ci: 0, name: '' }; },
    openDeskList(scope) { this.dlg = { t: 'deskList', scope }; },
    openComp(k) { this.dlg = { t: 'comp', k }; },
    openFile(tab) { this.dlg = { t: 'file', tab, dp: 0 }; },
    openReport() { this.dlg = { t: 'report' }; },
    openChecks() { const d = this.cur.diligence || {}, v = {}; DILIGENCE.forEach((_, i) => (v['c' + i] = (d['c' + i] && d['c' + i].value) || '')); this.dlg = { t: 'checks', v }; },
    printReport() { document.documentElement.classList.add('pd-printing'); setTimeout(() => { window.print(); document.documentElement.classList.remove('pd-printing'); }, 50); },
    async saveChecks() {
      this.busy = true;
      try { const j = await apiSend(`/api/v1/property-desk/${this.cur.id}/diligence`, 'PUT', this.dlg.v); this.applyDiligence(j.diligence); this.closeDlg(); this.say('Findings saved'); }
      catch (e) { this.say('Not saved: ' + e.message); } finally { this.busy = false; }
    },
    applyDiligence(d) { this.patchRow(this.cur.id, { diligence: d }); if (this.desk && this.desk.property) this.desk = { ...this.desk, property: { ...this.desk.property, diligence: d } }; },
    async createCollection() {
      try { const c = await apiSend('/api/v1/property-desk/collections', 'POST', { name: this.dlg.name }); this.collections.push(c); this.dlg.ci = this.collections.length - 1; this.dlg.name = ''; } catch (e) { this.say(e.message); }
    },
    async toggleCollection() {
      const c = this.collection, add = !c.ids.includes(this.cur.id);
      try { const r = await apiSend(`/api/v1/property-desk/collections/${c.id}`, 'PUT', { property_id: this.cur.id, add }); this.collections.splice(this.dlg.ci, 1, r); } catch (e) { this.say(e.message); }
    },
    exportCollection() {
      const c = this.collection, rows = this.collectionRows.map(x => [x.street, x.city, x.state, x.zip, x.parcel, x.status].join(' | '));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([c.name + ' • HushHawk • ' + this.todayLong + '\n' + rows.join('\n')], { type: 'text/plain' })); a.download = 'HushHawk collection - ' + c.name + '.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },

    /* ---------- forms ---------- */
    openForm(o) { this.dlg = { t: 'form', v: {}, err: '', ...o }; },
    openEdit(add) {
      const x = add ? { state: 'FL', county: (this.cur && this.cur.county) || 'Duval', status: 'Research' } : this.cur;
      if (!x) return;
      const counties = this.countiesIn.length ? this.countiesIn : ['Duval'];
      const f = [
        { k: 'street', l: 'Street address', req: true }, { k: 'city', l: 'City' }, { k: 'state', l: 'State', ro: true }, { k: 'zip', l: 'ZIP code' },
        add ? { k: 'county', l: 'County', opts: counties, req: true } : { k: 'county', l: 'County', ro: true }, { k: 'parcel', l: 'Parcel ID', req: add, ro: !add },
        { k: 'owner', l: 'Owner name' }, { k: 'phone', l: 'Phone', type: 'tel' }, { k: 'email', l: 'Email', type: 'email' }, { k: 'type', l: 'Property type', ro: true },
        { k: 'beds', l: 'Bedrooms', type: 'number' }, { k: 'baths', l: 'Bathrooms', type: 'number' }, { k: 'sqft', l: 'Living area (sq ft)', type: 'number' }, { k: 'lot', l: 'Lot (sq ft)', type: 'number' },
        { k: 'year', l: 'Year built', type: 'number' }, { k: 'condition', l: 'Condition', opts: ['Excellent', 'Good', 'Fair', 'Poor', 'Distressed'] }, { k: 'value', l: 'As-is value ($)', type: 'number' }, { k: 'repairs', l: 'Repairs ($)', type: 'number' },
        { k: 'arv', l: 'After repair value ($)', type: 'number' }, { k: 'status', l: 'Status', opts: STATUSES, req: true }
      ];
      const v = {}; f.forEach(q => (v[q.k] = x[q.k] == null ? '' : String(x[q.k])));
      if (!add) { v.arv = x.arvSource === 'Team' || x.arvSource === 'Deal' ? v.arv : ''; v.type = x.type || ''; if (!x.type) f.splice(9, 1); }
      else f.splice(9, 1);
      this.openForm({ kind: add ? 'add' : 'edit', title: add ? 'Add property' : 'Edit property', grid: true, fields: f, v, note: add ? 'The parcel ID links the property to the county record.' : 'Owner name, phone and email here are the team\'s contact; the county owner of record is kept.' });
    },
    openLog(note) {
      const now = new Date(), local = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      const f = note ? [] : [{ k: 'kind', l: 'Channel', opts: ['Email', 'Text', 'Call'], req: true }, { k: 'direction', l: 'Direction', opts: ['Incoming', 'Outgoing'], req: true }];
      if (!note) f.push({ k: 'person', l: 'Contact', wide: true });
      f.push({ k: 'at', l: 'Date and time', type: 'datetime-local', req: true, wide: true }, { k: 'message', l: note ? 'Notes' : 'Message or call summary', area: true, req: true, wide: true });
      this.openForm({ kind: note ? 'note' : 'log', title: note ? 'Property note' : 'Log communication', grid: !note, fields: f, v: { kind: this.kind === 'All' ? 'Call' : this.kind, direction: 'Outgoing', person: this.owner.name, at: local, message: '' } });
    },
    openFollow() {
      if (!this.cur) return;
      const due = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
      this.openForm({ kind: 'follow', title: 'Next follow-up', fields: [{ k: 'action', l: 'What needs to happen?', req: true }, { k: 'person', l: 'Assigned to' }, { k: 'due', l: 'Due date', type: 'date', req: true }], v: { action: this.advice[0], person: '', due }, note: 'Saved as a task in Tasks. No message or reminder is sent to the owner.' });
    },
    openAnswer(i) {
      this.openForm({ kind: 'answer', ck: i, title: DILIGENCE[i], prompt: this.advice[1], fields: [{ k: 'fact', l: 'Finding and source (included in report)', req: true }, { k: 'channel', l: 'How did you get the answer?', opts: ['Call', 'Email', 'Text', 'Document or inspection'], req: true }, { k: 'memo', l: 'Private notes', area: true, rows: 2 }], v: { fact: '', channel: 'Call', memo: '' }, note: 'This entry is a reported finding. Verify it against records.' });
    },
    openText() { this.openForm({ kind: 'text', title: 'Text ' + (this.owner.name || 'owner'), cta: 'Send text', fields: [{ k: 'to', l: 'To', ro: true }, { k: 'message', l: 'Message', area: true, req: true }], v: { to: this.owner.phone, message: '' }, note: 'Sent from the company line. Opt-outs and quiet hours are checked first.' }); },
    async submitForm() {
      const d = this.dlg, v = d.v; this.busy = true; d.err = '';
      try {
        if (d.kind === 'add' || d.kind === 'edit') await this.saveProperty(d.kind === 'add', v);
        else if (d.kind === 'log' || d.kind === 'note') {
          const e = await apiSend(`/api/v1/property-desk/${this.cur.id}/entries`, 'POST', { kind: d.kind === 'note' ? 'Note' : v.kind, direction: v.direction, person: v.person, message: v.message, happened_at: new Date(v.at).toISOString() });
          this.addEntry(e); this.closeDlg(); if (d.kind === 'note') this.openFile('Notes'); this.say(d.kind === 'note' ? 'Note saved' : 'Activity logged');
        } else if (d.kind === 'follow') {
          const t = await apiSend(`/api/v1/properties/${this.cur.id}/tasks`, 'POST', { title: v.action, due_date: v.due, category: 'Follow-up', priority: 'Medium' });
          if (v.person && v.person.trim()) await apiSend(`/api/v1/tasks/${t.task_id}`, 'PATCH', { assignee: v.person.trim() }).catch(() => null);
          const task = { ...t, owner_id: v.person.trim() || t.owner_id };
          this.desk = { ...(this.desk || {}), task: this.desk && this.desk.task && new Date(this.desk.task.due_date) < new Date(v.due) ? this.desk.task : task };
          this.patchRow(this.cur.id, { due: !this.cur.due || new Date(v.due) < new Date(this.cur.due) ? v.due : this.cur.due, openTasks: (this.cur.openTasks || 0) + 1 });
          this.closeDlg(); this.say('Follow-up saved to Tasks');
        } else if (d.kind === 'answer') {
          const all = {}; DILIGENCE.forEach((_, i) => { const c = (this.cur.diligence || {})['c' + i]; all['c' + i] = c ? c.value : ''; }); all['c' + d.ck] = v.fact;
          const j = await apiSend(`/api/v1/property-desk/${this.cur.id}/diligence`, 'PUT', all); this.applyDiligence(j.diligence);
          const doc = v.channel === 'Document or inspection';
          const e = await apiSend(`/api/v1/property-desk/${this.cur.id}/entries`, 'POST', { kind: doc ? 'Note' : v.channel, direction: 'Logged', person: this.owner.name, message: DILIGENCE[d.ck] + ' — ' + v.fact + (v.memo ? ' • ' + v.memo : '') });
          this.addEntry(e); this.closeDlg(); this.say('Finding saved · Next step updated');
        } else if (d.kind === 'text') {
          const r = await fetch('/api/v1/outreach-actions/texts/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipientPhone: v.to, contactName: this.owner.name, message: v.message.trim(), propertyId: this.cur.id }) });
          const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || j.details || 'HTTP ' + r.status);
          const e = await apiSend(`/api/v1/property-desk/${this.cur.id}/entries`, 'POST', { kind: 'Text', direction: 'Outgoing', person: this.owner.name, message: v.message.trim() }).catch(() => null);
          if (e) this.addEntry(e); this.closeDlg(); this.say('Text sent');
        }
      } catch (e) { d.err = e.message; } finally { this.busy = false; }
    },
    addEntry(e) {
      if (!this.desk) this.desk = { logs: [], notes: [] };
      if (e.kind === 'Note') this.desk = { ...this.desk, notes: [e, ...(this.desk.notes || [])] };
      else { this.desk = { ...this.desk, logs: [e, ...(this.desk.logs || [])] }; this.kind = 'All'; this.lp = 0; }
    },
    async saveProperty(add, v) {
      const n = k => (v[k] === '' || v[k] == null ? '' : String(v[k]));
      const facts = { bedrooms: n('beds'), bathrooms: n('baths'), living_area_sqft: n('sqft'), lot_sqft: n('lot'), year_built: n('year') };
      const desk = { status: v.status, as_is: n('value'), repairs: n('repairs'), arv: n('arv'), condition: v.condition || '', contact_name: v.owner && v.owner !== (this.cur && this.cur.countyOwner) ? v.owner : '', contact_phone: v.phone || '', contact_email: v.email || '' };
      let id = this.cur && this.cur.id;
      if (add) {
        const code = { Duval: 'DUV', 'St. Johns': 'STJ', Clay: 'CLY', Volusia: 'VOL', Flagler: 'FLAG', Putnam: 'PUT', Nassau: 'NAS', Baker: 'BAK' }[v.county] || (this.all.find(x => x.county === v.county) || {}).countyCode || 'DUV';
        const p = await apiSend('/api/v1/properties', 'POST', { county_code: code, parcel_raw: v.parcel, address_line1: v.street, city: v.city || null, postal_code: v.zip || null });
        id = p.property_id; if (p.already_existed) this.say('That parcel was already on file; it was opened.');
        delete desk.as_is; if (n('value')) desk.as_is = n('value');
      } else {
        const cur = this.cur;
        if (v.street !== cur.street || v.city !== cur.city || v.zip !== cur.zip) await apiSend(`/api/v1/properties/${id}`, 'PUT', { address_line1: v.street, city: v.city, postal_code: v.zip });
        if (n('value') === String(cur.assessed ?? '')) desk.as_is = '';
      }
      const changedFacts = {}; for (const [k, val] of Object.entries(facts)) if (add ? val : val !== String((this.cur || {})[{ bedrooms: 'beds', bathrooms: 'baths', living_area_sqft: 'sqft', lot_sqft: 'lot', year_built: 'year' }[k]] ?? '')) changedFacts[k] = val;
      if (Object.keys(changedFacts).length) await apiSend(`/api/v1/properties/${id}/facts`, 'PATCH', changedFacts);
      await apiSend(`/api/v1/property-desk/${id}`, 'PATCH', desk);
      await this.loadLibrary();
      this.closeDlg(); await this.openProperty(id); this.say(add ? 'Property added' : 'Property saved');
    },
    async finishTask() {
      const t = this.desk && this.desk.task; if (!t) return;
      try {
        await apiSend(`/api/v1/tasks/${t.task_id}`, 'PATCH', { done: true });
        await apiSend(`/api/v1/property-desk/${this.cur.id}/entries`, 'POST', { kind: 'Note', message: 'Completed • ' + t.title + (t.owner_id ? ' · ' + t.owner_id : '') }).then(this.addEntry).catch(() => null);
        const rest = (this.desk.tasks || []).filter(x => x.task_id !== t.task_id);
        this.desk = { ...this.desk, task: rest[0] || null, tasks: rest }; this.patchRow(this.cur.id, { due: rest[0] ? rest[0].due_date : null, openTasks: rest.length });
        this.closeDlg(); this.say('Follow-up completed');
      } catch (e) { this.say('Not completed: ' + e.message); }
    },
    call() { dial(this.owner.phone, { contactName: this.owner.name, propertyId: this.cur && this.cur.id }); },

    /* ---------- photos & documents ---------- */
    movePhoto(n) { const l = this.photoUrls.length; if (l) this.idx = (this.idx + n + l) % l; },
    pickPhotos(camera) { if (!this.cur) return; (camera ? this.$refs.camIn : this.$refs.photoIn).click(); },
    pickDocs() { if (this.cur) this.$refs.docIn.click(); },
    readFile(file) { return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); }); },
    async uploadPhotos(evt) {
      const files = Array.from(evt.target.files || []); evt.target.value = ''; const id = this.cur && this.cur.id; if (!id || !files.length) return;
      let bad = 0;
      for (const file of files) {
        if (!/^image\//.test(file.type || 'image/')) { bad++; continue; }
        try { await apiSend(`/api/v1/properties/${id}/photos`, 'POST', { filename: file.name, file_size_bytes: file.size, mime_type: file.type || 'image/jpeg', tag: 'General', data_url: await this.readFile(file) }); } catch (e) { bad++; }
      }
      this.say(bad ? `${files.length - bad} of ${files.length} photos added. Try a JPG or PNG for the rest.` : 'Photo added');
      const r = await fetch(`/api/v1/properties/${id}/photos`).then(x => x.json()).catch(() => null); if (this.curId !== id) return;
      this.photos = (r && r.photos) || []; this.patchRow(id, { photos: this.photos.length }); this.badPhoto = {}; this.idx = 0; delete this.coverAsked[id]; await this.loadPhotoUrls(id);
    },
    async removePhoto() {
      const ph = this.photos[this.idx], id = this.cur.id; if (!ph) return;
      if (!window.confirm('Remove this photo from ' + (this.cur.street || 'this property') + '? This cannot be undone.')) return;
      try { await apiSend(`/api/v1/properties/${id}/photos/${ph.id}`, 'DELETE'); this.photos.splice(this.idx, 1); this.photoUrls.splice(this.idx, 1); this.idx = 0; this.patchRow(id, { photos: this.photos.length }); if (!this.photoUrls[0]) { const c = { ...this.covers }; delete c[id]; this.covers = c; } else this.covers = { ...this.covers, [id]: this.photoUrls[0] }; this.closeDlg(); this.say('Photo removed'); }
      catch (e) { this.say('Not removed: ' + e.message); }
    },
    async uploadDocs(evt) {
      const files = Array.from(evt.target.files || []); evt.target.value = ''; const id = this.cur && this.cur.id; if (!id || !files.length) return;
      let bad = 0;
      for (const file of files) { try { await apiSend(`/api/v1/properties/${id}/documents`, 'POST', { title: file.name.replace(/\.[^/.]+$/, ''), category: 'Other', filename: file.name, file_size_bytes: file.size, mime_type: file.type || 'application/octet-stream', data_url: await this.readFile(file) }); } catch (e) { bad++; } }
      const r = await fetch(`/api/v1/properties/${id}/documents`).then(x => x.json()).catch(() => null); if (this.curId !== id) return;
      this.docs = (r && r.documents) || []; this.say(bad ? bad + ' document(s) were not attached.' : 'Document added'); this.openFile('Documents');
    },
    async openDoc(d) {
      if (d.data_url && !d.object_key) { const a = document.createElement('a'); a.href = d.data_url; a.download = d.filename || d.title || 'document'; a.click(); return; }
      try { const r = await fetch(`/api/v1/properties/${this.cur.id}/documents/${d.id}/download-url`); const j = await r.json(); if (!r.ok || !j.download_url) throw new Error(j.error || 'No link'); window.open(j.download_url, '_blank', 'noopener'); }
      catch (e) { this.say('The document could not be opened: ' + e.message); }
    },

    /* ---------- voice brief & tour ---------- */
    silence() { if (this.speaking) { this.speaking = false; try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) { /* ignore */ } } },
    listen() {
      if (this.speaking) { this.silence(); return; }
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { this.dlg = { t: 'brief' }; return; }
      const u = new window.SpeechSynthesisUtterance(this.briefText.join(' ')); u.lang = 'en-US'; u.rate = 0.97;
      u.onend = () => { this.speaking = false; }; u.onerror = () => { if (this.speaking) { this.speaking = false; this.dlg = { t: 'brief' }; } };
      try { window.speechSynthesis.speak(u); this.speaking = true; } catch (e) { this.dlg = { t: 'brief' }; }
    },
    tour(i, paused = false) {
      clearTimeout(this.tourTimer);
      if (i >= this.TOUR.length) { this.closeDlg(); return; }
      if (i > 0 && !this.cur) { if (!this.all.length) { this.closeDlg(); return; } this.curId = this.all[0].id; this.loadDesk(); }
      const steps = [() => this.openFinder(false, true), () => (this.info.spread == null ? this.openReport() : (this.dlg = { t: 'explain' })), () => this.openComp(0), () => this.openComp(1), () => this.openComp(2), this.openReport];
      steps[i](); this.guide = { i, paused };
      if (!paused) this.tourTimer = setTimeout(() => { if (this.dlg && this.guide) this.tour(i + 1); }, 5500);
    }
  }
};
</script>

<style scoped>
.pd { --edge: #2e4b65; --dim: #acc4da; --amber: #ffda84; --cream: #ffda85; --gapD: clamp(10px, 1.6vh, 18px); --padD: clamp(14px, 1.4vw, 24px); display: flex; flex-direction: column; min-height: 560px; margin: -4px 0 0; color: #f4f9ff; font: 15px Inter, "Segoe UI", Arial, sans-serif; background: radial-gradient(ellipse at 45% 0, #132d47, #061321 78%); border: 1px solid #1d3550; border-radius: 12px; overflow: hidden; position: relative; }
:where(.pd, .pd-dialog) :where(button, select, input, textarea) { font: inherit; color: inherit; }
:where(.pd, .pd-dialog) :where(button) { background: none; border: 0; padding: 0; cursor: pointer; }
.pd :focus-visible { outline: 2px solid #ffd87a; outline-offset: 2px; }
.pd h1, .pd h2, .pd h3, .pd p { margin: 0; }
.pd small { font-size: 13px; color: var(--dim); }
.pd svg { flex: none; }

/* top bar */
.pd-top { display: flex; align-items: center; gap: 14px; padding: 9px 14px; background: #071220; border-bottom: 1px solid #31516b; flex-shrink: 0; position: relative; z-index: 6; }
.pd-navbtn { display: none; width: 36px; height: 36px; border-radius: 8px; border: 1px solid #34516a !important; align-items: center; justify-content: center; }
.pd-jump { position: relative; flex: 1; min-width: 0; max-width: 940px; }
.pd-find { display: flex; align-items: center; gap: 10px; height: 40px; padding: 3px 4px 3px 13px; border-radius: 9px; background: #10263b; border: 1px solid #34516a; color: #9cbad5; }
.pd-find:focus-within { outline: 2px solid #f5ca62; }
.pd-find input { flex: 1; min-width: 0; background: transparent; border: 0; outline: 0; color: #fff; font-size: 15px; color-scheme: dark; }
.pd-find input::placeholder { color: #b8cde0; }
.pd-find kbd { font: 12px Arial; border-radius: 4px; border: 1px solid #34516b; padding: 3px 6px; color: #c7dcee; background: #122e47; }
.pd-filterbtn { display: flex; align-items: center; gap: 7px; color: #fff !important; font-size: 14px; font-weight: 600; border-radius: 6px; padding: 6px 15px !important; background: #203d56 !important; }
.pd-fast { position: absolute; top: calc(100% + 7px); left: 0; width: 100%; background: #0c2036; box-shadow: 0 22px 54px #000a; border: 1px solid #44769f; border-radius: 12px; padding: 4px 10px; max-height: 70vh; overflow: auto; z-index: 20; }
.pd-fast-head { display: flex; align-items: center; justify-content: space-between; padding: 12px 8px; }
.pd-fast p { padding: 18px 8px; color: #c9def1; }
.pd-fastrow { width: 100%; display: flex; align-items: center; text-align: left; gap: 16px; padding: 10px !important; border-top: 1px solid #28465f !important; min-height: 66px; }
.pd-fastrow:hover, .pd-fastrow.hot { background: #1c405e !important; box-shadow: inset 3px 0 #ffcf5a; }
.pd-mini { width: 68px; height: 46px; flex: none; border-radius: 6px; overflow: hidden; background: #122c44; display: grid; place-items: center; color: #5f86a8; }
.pd-mini img { width: 100%; height: 100%; object-fit: cover; }
.pd-fasttext { flex: 1; min-width: 0; }
.pd-fasttext strong, .pd-fasttext small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pd-fasttext strong { font-size: 16px; }
.pd-fastrow > b { min-width: 85px; text-align: right; color: #ffdb81; }
.pd-gold { color: var(--amber); font-size: 23px; }
.pd-phase { color: #9fd7ff; font-size: 14px; }
.pd-link { color: #ffda77 !important; font-size: 14px; font-weight: 600; }
.pd-link:hover { text-decoration: underline; }
.pd-link.right { text-align: right; font-size: 13px; }
.pd-views { display: flex; border: 1px solid #3d5974; border-radius: 8px; padding: 3px; background: #061525; flex-shrink: 0; }
.pd-views button { font-size: 14px; white-space: nowrap; border-radius: 5px; padding: 7px 13px !important; font-weight: 650; color: #bcd1e4; }
.pd-views button.on { background: linear-gradient(#ffe496, #f6bf4c) !important; color: #102234; }
.pd-views button:not(.on):hover { background: #1d3851 !important; }
.pd-live { font-size: 12px !important; letter-spacing: 1px; color: #9fd7ff !important; }
.pd-gold-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; font-size: 14px; font-weight: 700; border-radius: 7px; padding: 0 14px !important; height: 36px; color: #152133 !important; background: linear-gradient(#ffe39b, #eeb94d) !important; box-shadow: 0 2px 6px #0003; }
.pd-gold-btn.big { height: 39px; }
.pd-gold-btn:hover { filter: brightness(1.08); }
.pd-gold-btn:disabled { opacity: .5; cursor: default; }

/* body + tools menu */
.pd-body { flex: 1; min-height: 0; display: grid; grid-template-columns: 199px minmax(0, 1fr); }
.pd-nav { background: #091928; border-right: 1px solid #28435a; padding: 7px 9px 9px; display: flex; flex-direction: column; overflow: auto; }
.pd-navgroup { margin-top: 13px; }
.pd-navgroup:first-child { margin-top: 5px; }
.pd-navgroup h3 { font-size: 11px; color: #80a2bd; letter-spacing: 1.4px; text-transform: uppercase; margin: 0 0 7px 8px; }
.pd-navitem { width: 100%; display: flex; align-items: center; gap: 11px; border-radius: 7px; height: clamp(29px, 4.4vh, 42px); padding: 0 9px !important; color: #bed1e3; font-size: 14px; text-align: left; white-space: nowrap; }
.pd-navitem :deep(svg) { width: 16px; height: 16px; color: #85a9c7; }
.pd-navitem.on { font-weight: 750; color: #112335; background: linear-gradient(100deg, #f9d991, #ecb850) !important; }
.pd-navitem.on :deep(svg) { color: #112335; }
.pd-navitem:not(.on):hover { background: #223b53 !important; }
.pd-signature { padding: 16px 10px; color: #e8c980; font-size: 12px; line-height: 1.6; border-top: 1px solid #274565; margin-top: auto; }
.pd-main { min-width: 0; min-height: 0; overflow: hidden; }
.pd.fit .pd-main { height: 100%; }

/* library */
.v-library { display: grid; grid-template-columns: 100%; grid-template-rows: 43px 37px minmax(0, 1fr) 36px; gap: clamp(9px, 1.5vh, 18px); padding: 1.7vh 1.4vw; }
.pl-head, .pl-tools, .pl-title, .pl-seg, .pl-seg button, .pl-btn, .pl-pages, .pl-foot, .pl-meta, .pl-rowd { display: flex; align-items: center; gap: 10px; }
.pl-title { margin-right: auto; }
.pl-title h1 { font-size: 29px; letter-spacing: -.7px; }
.pl-title b { background: #183958; color: #afdfff; font-size: 15px; border-radius: 20px; padding: 5px 12px; }
.pl-seg { background: #07182a; border: 1px solid var(--edge); padding: 3px; border-radius: 9px; gap: 2px; }
.pl-seg button, .pl-btn, .pl-tools select { font-size: 14px; font-weight: 600; white-space: nowrap; border-radius: 6px; padding: 0 14px !important; height: 33px; color: #c2d6ec; }
.pl-seg button.on, .pl-btn:hover, .pl-seg button:hover { background: #234865 !important; color: #fff; box-shadow: inset 0 0 0 1px #3c6589; }
.pl-seg button.on :deep(svg), .pl-seg.scopes button.on, .pl-clear { color: var(--amber) !important; }
.pl-seg :deep(svg), .pl-btn :deep(svg) { width: 17px; height: 17px; }
.pl-tools select, .pl-btn { background: #10273d !important; border: 1px solid var(--edge) !important; height: 35px; }
.pl-tools select { padding: 0 8px !important; color-scheme: dark; }
.pl-tools { gap: 8px; }
.pl-sort, .pl-pages { margin-left: auto; }
.pl-seg.scopes button { height: 28px; }
.pl-clear { font-size: 14px; font-weight: 600; }
.pl-btn.arrow { font-size: 23px; }
.pl-cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: repeat(2, minmax(0, 1fr)); gap: clamp(10px, 1.1vw, 21px); min-height: 0; }
.pl-card, .pl-peek, .pl-table, .pl-lines { background: #0e2236; border: 1px solid var(--edge); border-radius: 13px; position: relative; overflow: hidden; box-shadow: 0 6px 16px #0002; transition: border-color .16s, transform .16s; }
.pl-card:hover, .pl-peek:hover { border-color: #6ca8d9; transform: translateY(-2px); }
.pl-cardhit, .pl-peek { display: grid !important; grid-template-rows: minmax(0, 1fr) auto; grid-template-columns: minmax(0, 1fr); text-align: left; width: 100%; height: 100%; }
.pl-thumb { display: block; width: 100%; height: 100%; overflow: hidden; min-height: 0; background: #122c44; color: #5f86a8; }
.pl-thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.pl-nophoto { display: grid; place-items: center; align-content: center; gap: 6px; width: 100%; height: 100%; }
.pl-nophoto :deep(svg) { width: 34px; height: 34px; opacity: .55; }
.pl-cardtext, .pl-peekbody { display: block; padding: clamp(10px, 1.45vh, 17px) clamp(11px, 1vw, 18px); background: linear-gradient(115deg, #122c45, #0a1c30); }
.pl-label { min-width: 0; text-align: left; display: block; }
.pl-label b, .pl-label small, .pl-tablehit > span, .pl-meta span { display: block; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.pl-label b { font-size: clamp(16px, 1.2vw, 22px); letter-spacing: -.25px; }
.pl-label small, .pl-foot small, .pl-peekbody small { font-size: 14px; color: var(--dim); margin-top: 3px; }
.pl-meta, .pl-rowd { justify-content: space-between; }
.pl-meta { margin-top: 1.2vh; padding-top: 1.1vh; border-top: 1px solid #2a4359; gap: 4px; }
.v-library strong { font-size: clamp(16px, 1.25vw, 22px); color: var(--amber); white-space: nowrap; }
.pl-meta span { font-size: clamp(12px, .94vw, 16px); color: #d0dfec; min-width: 0; }
.pl-meta strong { flex: none; }
.pl-tag { font-size: 12px; font-weight: 650; border-radius: 5px; padding: 5px 9px; font-style: normal; background: #172c42; color: #e1ecff; white-space: nowrap; }
.st0 { background: #073d35 !important; color: #93ffcf !important; }
.st1 { background: #10345b !important; color: #abd9ff !important; }
.st2 { background: #3c301b !important; color: #ffde92 !important; }
.pd input[type=checkbox] { width: 18px; height: 18px; margin: 0; accent-color: #ffce66; cursor: pointer; }
.pl-card > input, .pl-card .pl-tag, .pl-peek .pl-tag, .pl-card .pl-fav, .pl-peek .pl-fav { position: absolute; top: 12px; box-shadow: 0 1px 5px #0004; }
.pl-card > input { left: 12px; top: 16px; }
.pl-card .pl-tag { left: 39px; pointer-events: none; }
.pl-peek .pl-tag { left: 14px; }
.pl-fav { font-size: 22px; color: #fff; width: 32px; height: 32px; border-radius: 50%; right: 12px; background: #061524dc !important; line-height: 1; }
.pl-fav.flat { background: transparent !important; position: static; box-shadow: none; }
.pl-fav.on, .pl-fav:hover { color: #ffd069; }
.sel { box-shadow: inset 0 0 0 2px #ffce66; background: #1d3e56 !important; }
.pl-card.sel { outline: 2px solid #ffce66; }
.pl-table, .pl-lines { display: grid; align-content: start; align-self: stretch; height: 100%; }
.pl-table { --cols: 54px minmax(0, 1.5fr) minmax(0, 1fr) .85fr 1.2fr .85fr; grid-template-rows: 36px repeat(var(--perPage), minmax(0, 1fr)); }
.pl-lines { grid-template-rows: repeat(var(--perPage), minmax(0, 1fr)); }
.pl-row, .pl-headrow, .pl-tablehit, .pl-split, .pl-line { display: grid; align-items: center; gap: 12px; min-width: 0; }
.pl-row { grid-template-columns: 22px minmax(0, 1fr) 32px; padding: 0 14px; border-top: 1px solid #284158; min-height: 0; overflow: hidden; }
.pl-tablehit, .pl-headrow { grid-template-columns: var(--cols); height: 100%; text-align: left; font-size: 14px; }
.pl-tablehit .pl-label.withthumb { display: contents; }
.pl-tablehit .pl-label.withthumb > span:last-child { min-width: 0; }
.pl-tablehit .pl-label.withthumb > span:last-child b, .pl-tablehit .pl-label.withthumb > span:last-child small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pl-headrow { background: #16314b; color: var(--dim); padding: 0 58px 0 48px; font-weight: 600; }
.pl-headrow span:first-child { grid-column: 2; }
.pl-tablehit strong, .pl-headrow span:last-child { text-align: right; }
.pl-tablehit b, .pl-line b { font-size: 16px; }
.pl-tablehit small, .pl-line small { font-size: 13px; }
.pl-tablehit .pl-thumb, .pl-line .pl-thumb { height: 80%; border-radius: 5px; display: grid; place-items: center; }
.pl-row:hover, .pl-line:hover { background: #193b56; }
.pl-split { grid-template-columns: 46fr 54fr; align-items: stretch; min-height: 0; gap: 18px; }
.pl-line { grid-template-columns: 74px minmax(0, 1fr) auto; padding: 0 16px !important; border-bottom: 1px solid var(--edge) !important; text-align: left; min-height: 0; overflow: hidden; }
.pl-line.on { box-shadow: inset 0 0 0 2px #ffce66; background: #1d3e56 !important; }
.pl-thumb.big { grid-row: 1; }
.pl-peekbody { padding: 20px; }
.pl-peekbody .pl-label b, .pl-peekbody strong { font-size: 23px; }
.pl-peekbody p { color: var(--dim); margin: 12px 0; }
.pl-rowd.last { margin-top: 18px; border-top: 1px solid var(--edge); padding-top: 16px; }
.pl-foot { gap: 18px; }
.pl-foot small { margin: 0; font-size: 15px; }
.pl-pages { gap: 2px; padding: 3px; margin-right: 54px; background: #0a1d31; border: 1px solid var(--edge); border-radius: 11px; box-shadow: inset 0 1px #ffffff08; }
.pl-pages button, .pd-pager button { display: grid; place-items: center; width: 32px; height: 30px; padding: 0 !important; border-radius: 8px; color: #ffda77; background: transparent !important; border: 0 !important; transition: background .15s, color .15s; }
.pl-pages button:hover:not(:disabled), .pd-pager button:hover:not(:disabled) { background: #1f4262 !important; color: #ffe39b; }
.pl-pages button:disabled, .pd-pager button:disabled { color: #5d7890; opacity: .55; cursor: default; }
.pg-back { transform: rotate(180deg); }
.pl-pages label { display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px; margin: 0; font-size: 14px; color: #bcd0e2; border-left: 1px solid #22405b; border-right: 1px solid #22405b; white-space: nowrap; }
.pl-pages input { width: 46px; height: 26px; padding: 0 !important; color: #fff; font-weight: 700; text-align: center; background: #12304b !important; border: 1px solid #3a5f80 !important; border-radius: 7px; appearance: textfield; -moz-appearance: textfield; }
.pl-pages input:focus { outline: 0; border-color: #f5ca62 !important; box-shadow: 0 0 0 2px #f5ca6233; }
.pl-pages input::-webkit-inner-spin-button, .pl-pages input::-webkit-outer-spin-button { appearance: none; margin: 0; }
.pl-empty { margin: auto; text-align: center; display: grid; gap: 14px; justify-items: center; padding: 40px; }

/* property desk */
.v-call { display: grid; grid-template-columns: minmax(0, 1.47fr) minmax(400px, 1fr); grid-template-rows: 36px minmax(0, 1fr); padding: var(--gapD) var(--padD) 15px; gap: var(--gapD) var(--padD); background: radial-gradient(ellipse at 48% -20%, #132b46, #06121f 78%); }
.dk-nav, .dk-trail, .dk-tools, .dk-flat, .dk-outline, .dk-rowd, .dk-over, .dk-over > div, .dk-glass, .dk-address > div, .dk-carousel, .dk-facts, .dk-facts > div, .dk-dealhead, .dk-legend, .dk-legend span, .dk-ai, .dk-listen, .dk-do, .dk-person, .dk-actions, .dk-actions a { display: flex; align-items: center; }
.dk-nav, .dk-rowd, .dk-over, .dk-facts, .dk-legend { justify-content: space-between; }
.dk-nav { grid-column: 1 / -1; }
.dk-trail, .dk-person, .dk-asset, .dk-work, .dk-surface, .dk-photo, .dk-address, .dk-person > div, .dk-address > div { min-width: 0; min-height: 0; }
.dk-trail { gap: 12px; color: #6c91af; }
.dk-trail b, .dk-person h3, .dk-name, .dk-coach h2, .dk-facts b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dk-trail b { font-size: 16px; color: #f3f7fc; }
.dk-trail span { color: #c6d9eb; }
.dk-flat, .dk-outline, .dk-listen, .dk-glass, .dk-actions a, .dk-primary { gap: 7px; font-weight: 600; font-size: 14px; white-space: nowrap; }
.dk-flat { color: #c6d9eb; padding: 4px 0 !important; }
.dk-flat.gold, .dk-flat:hover, .dk-listen:hover { color: var(--cream); }
.dk-tools { gap: 18px; }
.dk-outline, .dk-actions a { justify-content: center; border: 1px solid #385673 !important; border-radius: 8px; padding: 8px 13px !important; background: #132d46 !important; color: #edf6ff; text-decoration: none; }
.dk-outline.sq { padding: 4px 10px !important; font-size: 18px; }
.dk-outline:hover, .dk-actions a:hover { border-color: #f9d181 !important; }
.dk-tools .dk-outline:last-child { margin-left: -10px; }
.dk-nav :deep(svg), .dk-actions :deep(svg), .dk-flat :deep(svg), .dk-glass :deep(svg), .dk-listen :deep(svg) { width: 16px; height: 16px; }
.dk-asset, .dk-work { display: grid; gap: var(--gapD); min-height: 0; }
.dk-asset { grid-template-rows: minmax(0, 1fr) auto; }
.dk-work { grid-template-rows: auto auto minmax(0, 1fr); }
.dk-surface, .dk-coach { background: linear-gradient(125deg, #10263d, #0b1e32); border: 1px solid #27435d; border-radius: 14px; overflow: hidden; box-shadow: 0 5px 14px #0002; }
.dk-house { display: grid; grid-template-rows: minmax(0, 1fr) auto; }
.dk-photo { position: relative; overflow: hidden; min-height: 230px; background: #0d2034; }
.dk-shot { width: 100%; height: 100%; display: block; }
.dk-shot img { width: 100%; height: 100%; object-fit: cover; display: block; }
.dk-nophoto { display: grid; place-items: center; align-content: center; gap: 8px; height: 100%; color: #6d93b6; }
.dk-shade { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(180deg, #010c1e44, transparent 28%, transparent 45%, #03142666 64%, #031324f5 100%); }
.dk-over { position: absolute; left: var(--padD); right: var(--padD); pointer-events: none; }
.dk-over.top { top: 16px; }
.dk-over.base { bottom: 19px; align-items: end; gap: 10px; }
.dk-over button { pointer-events: auto; }
.dk-dot, .dk-glass, .dk-carousel { background: #061729ce !important; backdrop-filter: blur(9px); border: 1px solid #c4d9ef4a !important; color: #fff !important; border-radius: 8px; }
.dk-dot { display: flex; align-items: center; gap: 8px; font-weight: 650; font-size: 13px; padding: 8px 12px; }
.dk-dot::before { content: ''; width: 8px; height: 8px; background: #5ce5b7; box-shadow: 0 0 0 4px #6dffd318; border-radius: 50%; }
.dk-dot.st1::before { background: #7cc4ff; }
.dk-dot.st2::before { background: #ffd36b; }
.dk-over > div { gap: 7px; }
.dk-glass { padding: 8px 11px !important; font-size: 13px; }
.dk-glass:hover { background: #183850 !important; }
.dk-name { letter-spacing: -1px; font-weight: 750; text-shadow: 0 2px 7px #0006; font-size: clamp(29px, 2.55vw, 45px); color: #fff; text-align: left; }
.dk-star { font-size: 24px; color: #ffce60; margin-left: 8px; }
.dk-over > .dk-address { display: block; min-width: 0; flex: 1; }
.dk-address > span { display: block; font-size: 15px; margin-top: 4px; color: #e5f1ff; }
.dk-carousel { font-size: 13px; font-weight: 700; white-space: nowrap; gap: 5px; }
.dk-carousel button { font-size: 23px; padding: 3px 12px !important; }
.dk-facts { padding: 15px var(--padD) !important; gap: 10px; width: 100%; text-align: left; }
.dk-facts > div { gap: 10px; min-width: 0; }
.dk-facts :deep(svg) { color: #85b5da; width: 21px; height: 21px; }
.dk-facts b, .dk-facts small, .dk-comp b, .dk-comp small, .dk-comp span, .dk-assume span, .dk-math strong { display: block; }
.dk-facts b { font-size: 17px; }
.dk-facts small, .dk-comp small, .dk-person small, .dk-assume span, .dk-legend { color: #aac0d6; font-size: 13px; }
.dk-facts:hover { background: #183552 !important; }
.dk-money { padding: 0 var(--padD); }
.dk-math { width: 100%; text-align: left; padding: 16px 0 14px !important; display: block; }
.dk-dealhead { gap: 14px; }
.dk-kicker, .dk-person small { font-size: 11px; font-weight: 700; letter-spacing: 1.25px; text-transform: uppercase; }
.dk-kicker { color: #a3bad2; }
.dk-math strong { color: #76e5bd; font-size: clamp(27px, 2.25vw, 36px); letter-spacing: -.7px; margin-top: 2px; }
.dk-math strong.loss { color: #ff9788; }
.dk-assume { margin-left: auto; text-align: right; }
.dk-assume b { font-size: 16px; }
.dk-assume span { margin-top: 5px; }
.dk-dealhead :deep(svg) { color: #92bde0; }
.dk-bar { display: flex; gap: 3px; height: 7px; border-radius: 6px; overflow: hidden; margin: 12px 0 10px; }
.dk-bar i, .dk-legend i { background: #679ffe; }
.dk-bar i:nth-child(2), .dk-legend span:nth-child(2) i { background: #f6c567; }
.dk-bar i:last-child, .dk-legend span:last-child i { background: #63dfb6; }
.dk-legend { gap: 7px; flex-wrap: wrap; margin-top: 10px; }
.dk-legend i { width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; }
.dk-legend b { margin-left: 5px; color: #eff5ff; font-size: 14px; }
.dk-comps { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid #27435d; padding: 14px 0 16px; }
.dk-comp { text-align: left; padding: 0 0 0 13% !important; border-left: 1px solid #27435d !important; }
.dk-comp:first-child { border: 0 !important; padding: 0 !important; }
.dk-comp b { font-size: 21px; letter-spacing: -.4px; margin: 4px 0 3px; }
.dk-comp span { color: #93c7ff; font-size: 13px; }
.dk-comp:hover b { color: var(--cream); }
.dk-coach { padding: 16px var(--padD); position: relative; border-color: #4e759b; background: radial-gradient(ellipse at 90% -5%, #2159868c, transparent 65%), linear-gradient(125deg, #102f4f, #0a2139); box-shadow: inset 0 1px #9dddff40, 0 8px 30px #0002; }
.dk-coach::before { position: absolute; content: ''; inset: 0; pointer-events: none; opacity: .17; background: repeating-radial-gradient(ellipse at 120% 175%, transparent 0 12px, #78bdff 13px, transparent 14px 20px); mask-image: linear-gradient(110deg, transparent 52%, black); }
.dk-coach > * { position: relative; }
.dk-ai { gap: 8px; color: #a7cdee; font-size: 13px; font-weight: 550; }
.dk-hawk { width: auto; height: clamp(44px, 7vh, 84px); object-fit: contain; margin-right: 6px; }
.dk-ai b { color: #fff; font-size: 16px; }
.dk-ai i { width: 1px; height: 14px; background: #6a8aa4; margin: 0 3px; }
.dk-listen { font-size: 13px; color: #d6ecff; padding: 4px 2px !important; }
.dk-coach h2 { font-size: clamp(22px, 1.8vw, 31px); letter-spacing: -.5px; margin: 12px 0 5px; }
.dk-coach p { font-size: 16px; color: #d5e8fc; line-height: 1.42; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.dk-do { gap: 22px; margin-top: 14px; }
.dk-primary { background: linear-gradient(115deg, #ffe09b, #f2bc4b) !important; border-radius: 8px; color: #122235 !important; padding: 10px 16px !important; box-shadow: 0 3px 8px #0002; }
.dk-primary:hover { filter: brightness(1.08); }
.dk-owner { padding: 14px var(--padD); }
.dk-person { gap: 12px; }
.dk-avatar { width: 44px; height: 44px; border-radius: 50%; background: #1c3953; display: grid; place-items: center; font-size: 16px; font-weight: 650; color: #f5d996; border: 1px solid #607080; flex-shrink: 0; }
.dk-person h3 { font-size: 20px; letter-spacing: -.3px; margin-top: 2px; }
.dk-actions { margin-top: 12px; gap: 8px; }
.dk-actions a { flex: auto; font-size: 14px; padding: 9px 6px !important; }
.dk-actions a.phone { background: #123f41 !important; color: #8aebcd; border-color: #26655d !important; }
.dk-activity { display: flex; flex-direction: column; padding: 15px var(--padD) 6px; min-height: 0; }
.dk-activity h3 { font-size: 18px; letter-spacing: -.3px; }
.pd-tabs { display: flex; gap: 16px; border-bottom: 1px solid #27435d; margin-top: 6px; }
.pd-tabs button { flex: none; padding: 7px 4px 9px !important; color: #aec6db; border-bottom: 2px solid transparent !important; font-size: 14px; font-weight: 600; }
.pd-tabs button.on { color: var(--cream); border-color: var(--cream) !important; }
.pd-tabs.boxed { background: #0a2036; padding: 0 10px; gap: 8px; margin: 0; }
.pd-tabs.boxed button { padding: 11px 9px !important; border-bottom-width: 3px !important; }
.dk-msgs { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.dk-msg { display: grid !important; grid-template-columns: 30px minmax(0, 1fr); gap: 10px; align-items: center; text-align: left; padding: 6px 0 !important; border-bottom: 1px solid #223b54 !important; font-size: 14px; min-height: 0; flex: 1; max-height: 74px; }
.dk-msg:last-child { border: 0 !important; }
.dk-msg:hover { background: #1c4161 !important; }
.dk-msg small { font-size: 12px; }
.dk-msg p { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 14px; color: #c5d8e9; margin-top: 4px; }
.dk-msg > span:last-child { min-width: 0; }
.dk-bubble { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: #1c3a57; color: #9fd0ff; }
.dk-bubble.Text { background: #173f39; color: #84e7c4; }
.dk-bubble.Call { background: #44351a; color: #ffd27b; }
.dk-bubble :deep(svg) { width: 15px; height: 15px; }
.dk-none { margin: auto 0; font-size: 14px; color: #b9d2eb; }
.pd-pager { display: flex; align-items: center; justify-content: center; gap: 4px; margin: 6px auto 2px; padding: 2px; width: max-content; font-size: 13px; font-weight: 600; color: #bcd0e2; background: #0a1d31; border: 1px solid #27435d; border-radius: 9px; }
.pd-pager button { width: 28px; height: 26px; border-radius: 7px; }
.pd-pager span { min-width: 64px; text-align: center; padding: 0 6px; font-variant-numeric: tabular-nums; }
.bd-tray .pd-pager { margin: 0; }

/* compare board */
.v-compare { display: grid; grid-template-columns: 100%; grid-template-rows: auto auto minmax(0, 1fr) auto; gap: 17px; padding: 22px; }
.bd-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.bd-head h1 { font-size: 28px; letter-spacing: -.6px; margin-top: 4px; }
.bd-actions { display: flex; gap: 9px; align-items: center; }
.pd-eyebrow { font-size: 11px; letter-spacing: 1.5px; font-weight: 750; color: #ffdc81; text-transform: uppercase; }
.bd-queues { display: flex; gap: 8px; flex-wrap: wrap; }
.bd-queues button { padding: 9px 13px !important; background: #122b43 !important; font-size: 14px; border: 1px solid #325371 !important; border-radius: 7px; color: #c1d6e9; }
.bd-queues button.on { background: #1e3f5c !important; color: #ffda75; border-color: #edc260 !important; }
.bd-queues b { margin-left: 9px; }
.bd-panel { display: flex; flex-direction: column; min-height: 0; background: linear-gradient(125deg, #10263d, #0b1e32); border: 1px solid #27435d; border-radius: 12px; overflow: hidden; }
.bd-scroll { flex: 1; min-height: 0; overflow: auto; }
.bd-grid { min-width: 800px; display: flex; flex-direction: column; height: 100%; }
.bd-row { display: grid; align-items: center; grid-template-columns: 34px minmax(190px, 2.6fr) 1fr repeat(5, minmax(0, .85fr)) minmax(96px, 1.1fr); text-align: right; padding: 0 15px 0 7px; font-variant-numeric: tabular-nums; gap: 3px; }
.bd-labels { background: #173753; color: #c3dcf4; font-weight: 600; font-size: 13px; min-height: 43px; position: sticky; top: 0; z-index: 1; }
.bd-labels span:nth-child(2) { text-align: left; }
.bd-sort { text-align: right; font-weight: 600; }
.bd-sort:hover { color: #ffd162; }
.bd-data { min-height: 62px; flex: 1; max-height: 125px; border-bottom: 1px solid #254560; font-size: 14px; font-weight: 600; }
.bd-data:hover { background: #183852; }
.bd-data.sel { background: #1b3951 !important; box-shadow: inset 3px 0 #ffcf65; }
.bd-data input { justify-self: center; }
.bd-open { display: flex !important; align-items: center; gap: 10px; min-width: 0; text-align: left; }
.bd-open:hover b { color: #ffdb80; }
.bd-open .pd-mini { width: 66px; height: 50px; }
.bd-open > span:last-child { min-width: 0; }
.bd-open b, .bd-open small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bd-data > span:nth-child(3) { text-align: left; }
.v-spread { color: #76e5bd; }
.bd-none { padding: 30px; text-align: center; color: var(--dim); }
.bd-tray { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 16px; border-top: 1px solid #27435d; }
.bd-foot .pd-link { white-space: nowrap; }
.bd-foot { display: flex; justify-content: space-between; align-items: center; gap: 12px; }

/* dialogs */
.pd-backdrop { position: fixed; inset: 0; z-index: 2000; background: #030c16bd; display: grid; place-items: center; padding: 3vh 2vw; }
.pd-dialog { color: #f5f8fc; background: #10283d; border: 1px solid #47647d; border-radius: 11px; width: min(740px, 96vw); max-height: 94dvh; display: flex; flex-direction: column; box-shadow: 0 20px 90px #0009; overflow: hidden; animation: pd-enter .3s ease; font: 15px Inter, "Segoe UI", Arial, sans-serif; }
.pd-dialog.wide { width: min(940px, 96vw); }
.pd-dialog header { padding: 17px 20px; border-bottom: 1px solid #345169; display: flex; justify-content: space-between; align-items: center; flex-shrink: 0; }
.pd-dialog header h2 { font-size: 21px; }
.pd-dialog header button { width: 34px; height: 34px; border-radius: 8px; display: grid; place-items: center; color: #cfe0f0; }
.pd-dialog header button:hover { background: #1c3a55; }
.pd-inside { padding: 18px 20px; line-height: 1.5; overflow: auto; display: grid; gap: 13px; align-content: start; }
.pd-inside p { color: #c2d6ea; }
.pd-inside a { color: #a6d6ff; }
.pd-inside h3 { font-size: 17px; }
.pd-inside table { border-collapse: collapse; width: 100%; font-size: 14px; white-space: nowrap; }
.pd-inside td, .pd-inside th { padding: 9px 7px; border-bottom: 1px solid #284763; text-align: right; }
.pd-inside th { font-size: 13px; color: #87c7fc; background: #0a2035; }
.pd-inside :is(th, td):first-child { text-align: left; }
.pd-inside td label { display: flex; gap: 6px; align-items: center; margin: 0; }
.pd-inside tr.skip { opacity: .5; }
.pd-wrapt { overflow: auto; }
.pd-guide { display: flex; align-items: center; gap: 9px; background: #153e62; padding: 12px; position: relative; flex-shrink: 0; }
.pd-guide b { margin-right: auto; }
.pd-guide i { position: absolute; bottom: 0; left: 0; height: 3px; background: #ffd477; animation: pd-bar 5.5s linear forwards; }
@keyframes pd-enter { from { opacity: 0; transform: translateY(8px); } }
@keyframes pd-bar { from { width: 0; } to { width: 100%; } }
.pd-subj { color: #aec6de; }
.pd-subj b { color: #fff; font-size: 19px; }
.pd-metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.pd-metric { background: linear-gradient(125deg, #173957, #0e263f) !important; border: 1px solid #346287 !important; border-radius: 9px; text-align: left; display: grid !important; gap: 3px; padding: 12px !important; color: #c6d8ed; }
.pd-metric:hover { border-color: gold !important; }
.pd-metric strong { font-size: 25px; color: #ffda7c; }
.pd-metric:last-child strong { color: #76e9bf; }
.pd-fact { display: flex; align-items: center; justify-content: space-between; gap: 6px; border-bottom: 1px solid #28435d; font-size: 14px; color: #b0c9df; padding: 9px 0; min-width: 0; }
.pd-fact strong { color: #f2f8ff; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: right; }
.pd-fact.total strong { color: #69e4bf; font-size: 17px; }
.pd-factgrid, .rp-ck { display: grid; grid-template-columns: 1fr 1fr; column-gap: 25px; }
.rp-ck .pd-fact strong { white-space: normal; overflow-wrap: anywhere; max-width: 55%; }
.rp-top { display: flex; gap: 14px; align-items: center; }
.rp-cover { width: 104px; height: 70px; overflow: hidden; border-radius: 8px; background: #122c44; display: grid; place-items: center; flex: none; color: #5f86a8; }
.rp-cover img { width: 100%; height: 100%; object-fit: cover; }
.rp-append { display: none; }
.pd-stack { display: flex; gap: 8px; flex-wrap: wrap; }
.fd-chip { border: 1px solid #487092 !important; border-radius: 7px; padding: 7px 11px !important; background: #163754 !important; font-size: 14px; font-weight: 600; }
.fd-chip:hover { border-color: #ffd676 !important; }
.fd-box { display: flex; align-items: center; gap: 10px; border: 1px solid #447498; border-radius: 8px; padding: 4px 4px 4px 12px; background: #071828; }
.fd-box input { flex: 1; min-width: 0; background: transparent; border: 0; outline: 0; color: #fff; font-size: 16px; padding: 8px 0; }
.fd-saved { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; background: #0b2035; border: 1px solid #2b4a66; border-radius: 9px; padding: 10px; }
.fd-saved small { flex-basis: 100%; }
.fd-saverow { display: flex; gap: 6px; align-items: center; }
.fd-fields, .pd-fields { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px 14px; }
.pd-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 21px; }
.pd-inside label { display: grid; gap: 4px; margin: 6px 0; font-size: 14px; color: #b9cce0; min-width: 0; }
.pd-inside label.wide { grid-column: 1 / -1; }
.pd-inside :is(input:not([type=checkbox]), select, textarea) { border: 1px solid #315475; border-radius: 6px; background: #071a2d; color: #eef7ff; padding: 10px; min-width: 0; width: 100%; box-sizing: border-box; color-scheme: dark; }
.pd-inside input[readonly] { opacity: .7; }
.pd-inside .fd-box input { border: 0 !important; background: transparent !important; padding: 8px 0 !important; outline: 0; }
.fd-line, .fd-end { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.fd-line select { width: auto !important; }
.fd-results { display: grid; }
.fd-result { display: grid !important; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) .8fr .8fr; gap: 10px; align-items: center; text-align: left; padding: 10px 8px !important; border-top: 1px solid #28465f !important; font-size: 14px; }
.fd-result.head { color: var(--dim); font-weight: 600; font-size: 13px; background: #0a2035; }
.fd-result > b { text-align: right; color: #ffdb81; }
.fd-result.head span:last-child { text-align: right; }
.fd-result span b, .fd-result span small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fd-result:not(.head):hover { background: #1c405e !important; }
.fd-empty { padding: 18px 8px; color: #c9def1; }
.fd-savebox { display: flex; gap: 8px; }
.dr-alpha { display: flex; gap: 4px; flex-wrap: wrap; max-height: 155px; overflow: auto; }
.dr-letter { flex: auto; min-width: 26px; height: 33px; padding: 0 5px !important; color: #fff; border: 1px solid #416b90 !important; border-radius: 6px; font-weight: 650; background: #153951 !important; display: inline-flex; gap: 4px; align-items: center; justify-content: center; }
.dr-letter small { color: inherit; font-size: 11px; }
.dr-letter:disabled { opacity: .38; cursor: default; }
.dr-letter.on, .dr-letter:enabled:hover { background: #f5ca62 !important; color: #071b30; }
.ar-map { width: 100%; height: 260px; border: 1px solid #2b4a66; border-radius: 9px; background: #0b2035; }
.ar-zips { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; max-height: 190px; overflow: auto; }
.ar-zip { display: grid !important; text-align: left; gap: 1px; padding: 9px 11px !important; border: 1px solid #31516f !important; border-radius: 9px; background: #081e34 !important; }
.ar-zip.on, .ar-zip:hover { border-color: #ffcd60 !important; }
.ar-zip span { font-size: 12px; color: #ffd674; }
.rd-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.rd-new { margin-left: 8px; background: #ffcf5a; color: #102234; border-radius: 10px; padding: 1px 7px; font-size: 12px; }
.pd-form { display: grid; gap: 10px; }
.pd-form.row { display: flex; gap: 8px; }
.pd-form.row input, .pd-form.row select { flex: 1; }
.pd-err { color: #ffb0a6 !important; }
.pd-files { display: grid; gap: 8px; justify-items: start; }
.pd-filelink, .pd-excerpt { text-align: left; color: #a6d6ff; font-size: 14px; }
.pd-excerpt { color: #dbe9f7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.vs-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; }
.vs-grid section { display: grid; gap: 4px; align-content: start; }
.vs-photo { height: 120px; border-radius: 9px; overflow: hidden; background: #122c44; display: grid; place-items: center; color: #5f86a8; margin-bottom: 6px; }
.vs-photo img { width: 100%; height: 100%; object-fit: cover; }
.rd-body { white-space: pre-line; overflow-wrap: anywhere; }
.zm-photo { max-height: 62vh; overflow: hidden; border-radius: 9px; background: #081a2c; display: grid; place-items: center; }
.zm-photo img { max-width: 100%; max-height: 62vh; object-fit: contain; }
.pd-muted { color: var(--dim) !important; }
.pd-toast { position: fixed; bottom: 26px; left: 50%; transform: translateX(-50%); background: #10324f; border: 1px solid #5d8fbb; color: #fff; padding: 11px 18px; border-radius: 9px; box-shadow: 0 12px 40px #0008; z-index: 2100; font-size: 14px; }

/* print: only the report */
@media print {
  :global(html.pd-printing body *) { visibility: hidden !important; }
  :global(html.pd-printing .pd-dialog), :global(html.pd-printing .pd-dialog *) { visibility: visible !important; color: #000 !important; background: #fff !important; box-shadow: none !important; }
  :global(html.pd-printing .pd-backdrop) { position: absolute !important; inset: 0 !important; background: #fff !important; display: block !important; padding: 0 !important; }
  :global(html.pd-printing .pd-dialog) { width: 100% !important; max-height: none !important; border: 0 !important; overflow: visible !important; }
  :global(html.pd-printing .pd-inside) { overflow: visible !important; }
  :global(html.pd-printing .pd-dialog header button), :global(html.pd-printing .rp-controls), :global(html.pd-printing .pd-guide) { display: none !important; }
  :global(html.pd-printing .rp-append) { display: block !important; break-before: page; }
}

/* responsive */
@media (min-width: 1680px) { .pl-cards { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
@media (min-height: 970px) { .pl-cards { grid-template-rows: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 1360px) { .pd-body { grid-template-columns: 172px minmax(0, 1fr); } .pd-navitem { font-size: 13px; gap: 8px; } .pd-live { display: none; } }
@media (max-width: 1210px) {
  .pl-cards { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .pl-tools { gap: 4px; } .pl-tools select, .pl-tools .pl-btn { font-size: 13px; padding: 0 6px !important; }
  .v-call { --padD: 12px; grid-template-columns: minmax(0, 1.3fr) minmax(340px, 1fr); }
  .dk-facts :deep(svg) { display: none; } .dk-facts b { font-size: 15px; } .dk-comp { padding-left: 8px !important; }
  .dk-legend, .dk-assume span { font-size: 11px; } .dk-legend b, .dk-actions a { font-size: 12px; }
  .dk-tools { gap: 9px; } .dk-tools .dk-outline:last-child { margin: 0; } .dk-do { gap: 12px; }
}
@media (max-width: 1100px) { .pd-body { grid-template-columns: minmax(0, 1fr); } .pd-navbtn { display: inline-flex; } .pd-nav { display: none; position: absolute; z-index: 30; top: 58px; left: 0; bottom: 0; width: 220px; box-shadow: 0 0 0 100vw #0009; } .pd-nav.show { display: flex; } .pd-find kbd { display: none; } }
@media (max-width: 950px), (max-height: 620px) {
  .pd-main { overflow: visible; }
  .v-library { display: flex; flex-direction: column; }
  .pl-tools, .pl-foot, .pl-head { flex-wrap: wrap; }
  .pl-cards { grid-auto-rows: 245px; grid-template-rows: none; }
  .pl-table { overflow: auto; grid-template-rows: 36px; grid-auto-rows: 58px; height: auto; }
  .pl-headrow, .pl-row { min-width: 825px; }
  .pl-lines { grid-template-rows: none; grid-auto-rows: 70px; height: auto; }
  .pl-split { grid-template-columns: 1fr; }
  .pl-peek { height: 400px; grid-row: 1; }
  .pl-pages { margin: 0 auto; }
  .v-call { display: flex; flex-direction: column; }
  .dk-photo { height: clamp(230px, 46vw, 390px); }
  .dk-asset, .dk-work { display: contents; }
  .dk-nav { order: 0; } .dk-house { order: 1; } .dk-coach { order: 2; } .dk-owner { order: 3; } .dk-money { order: 4; } .dk-activity { order: 5; min-height: 285px; }
  .dk-nav, .dk-tools, .dk-do { flex-wrap: wrap; }
  .dk-trail { display: none; }
  .dk-tools { width: 100%; justify-content: space-between; }
  .v-compare { display: flex; flex-direction: column; }
  .bd-panel { min-height: 420px; }
  .bd-head, .bd-foot { flex-wrap: wrap; }
}
@media (max-width: 780px) {
  .pd-top { flex-wrap: wrap; gap: 6px 9px; }
  .pd-jump { flex: 0 0 100%; order: 5; max-width: none; }
  .pd-views { margin-left: auto; }
  .pd-views button { padding: 6px 8px !important; font-size: 13px; }
  .pd-nav { top: 104px; }
  .fd-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pd-fastrow .pd-mini, .pd-fastrow .pd-gold, .pd-phase { display: none; }
}
@media (max-width: 700px) {
  .pl-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 215px; }
  .pl-meta { flex-direction: column; align-items: start; }
  .pl-label b { font-size: 14px; } .pl-label small { font-size: 12px; }
  .pl-cardtext { padding: 7px; }
  .pl-card .pl-tag { font-size: 10px; left: 30px; padding: 5px; }
  .pl-card > input { left: 6px; top: 13px; } .pl-card .pl-fav { right: 4px; top: 6px; }
  .pl-title h1 { font-size: 23px; } .pl-sort { margin-left: 0; }
  .pd-metrics, .pd-factgrid, .rp-ck, .pd-fields { grid-template-columns: 1fr; }
  .fd-result { grid-template-columns: minmax(0, 1fr) auto; } .fd-result > span:nth-child(2), .fd-result > span:nth-child(3) { display: none; }
}
@media (max-width: 480px) { .pd-tourtxt { display: none; } .pd-top > .pd-gold-btn { padding: 0 10px !important; } .pd-views button { padding: 6px 6px !important; font-size: 12px; } .pd-top { padding: 8px; } .v-library, .v-call, .v-compare { padding: 10px; } }
@media (max-width: 610px) {
  .dk-tools > .dk-flat:nth-child(3) { display: none; } .dk-tools .dk-outline { padding: 7px !important; } .dk-tools { gap: 4px; } .dk-tools .dk-flat { font-size: 12px; }
  .dk-facts { gap: 8px 5px; flex-wrap: wrap; } .dk-facts > div { flex: 1 0 28%; } .dk-facts :deep(svg) { display: none; } .dk-facts small, .dk-comp small, .dk-comp span, .dk-legend b { font-size: 11px; } .dk-facts b { font-size: 14px; }
  .dk-name { font-size: 23px; } .dk-address > span { font-size: 12px; } .dk-glass { font-size: 12px; padding: 7px !important; } .dk-glass :deep(svg) { display: none; }
  .dk-math strong { font-size: 23px; } .dk-assume b { font-size: 13px; } .dk-dealhead :deep(svg) { display: none; } .dk-comp b { font-size: 17px; }
  .dk-coach p { font-size: 15px; } .dk-actions a { min-width: 0; }
  .pd-top .pd-gold-btn { padding: 0 9px !important; }
}

/* light mode */
:global(html:not(.ww-app-theme-dark) .pd) { color: #10243a; background: radial-gradient(ellipse at 45% 0, #f4f8fd, #e4ecf6 78%); border-color: #c9d7e6; --edge: #c5d4e3; --dim: #4f6a84; --amber: #9a6a07; --cream: #9a6a07; }
:global(html:not(.ww-app-theme-dark) .pd small) { color: #4f6a84; }
:global(html:not(.ww-app-theme-dark) .pd .pd-top), :global(html:not(.ww-app-theme-dark) .pd .pd-nav) { background: #f7fafd; border-color: #d2deea; }
:global(html:not(.ww-app-theme-dark) .pd .pd-find), :global(html:not(.ww-app-theme-dark) .pd .pd-views), :global(html:not(.ww-app-theme-dark) .pd .pl-seg) { background: #fff; border-color: #c5d4e3; color: #3d5a76; }
:global(html:not(.ww-app-theme-dark) .pd .pd-find input) { color: #10243a; color-scheme: light; }
:global(html:not(.ww-app-theme-dark) .pd .pd-find input::placeholder) { color: #6a8299; }
:global(html:not(.ww-app-theme-dark) .pd .pd-find kbd) { background: #eef3f9; color: #3d5a76; border-color: #c5d4e3; }
:global(html:not(.ww-app-theme-dark) .pd .pd-filterbtn) { background: #1f4467 !important; }
:global(html:not(.ww-app-theme-dark) .pd .pd-views button:not(.on)), :global(html:not(.ww-app-theme-dark) .pd .pd-navitem:not(.on)), :global(html:not(.ww-app-theme-dark) .pd .pl-seg button:not(.on)) { color: #34506b; }
:global(html:not(.ww-app-theme-dark) .pd .pd-navitem:not(.on):hover), :global(html:not(.ww-app-theme-dark) .pd .pl-seg button.on), :global(html:not(.ww-app-theme-dark) .pd .pl-btn:hover) { background: #e3edf7 !important; color: #10243a; box-shadow: inset 0 0 0 1px #b8cce0; }
:global(html:not(.ww-app-theme-dark) .pd .pd-navgroup h3) { color: #5a7895; }
:global(html:not(.ww-app-theme-dark) .pd .pl-tools select), :global(html:not(.ww-app-theme-dark) .pd .pl-btn), :global(html:not(.ww-app-theme-dark) .pd .pl-pages input) { background: #fff !important; color: #10243a; color-scheme: light; }
:global(html:not(.ww-app-theme-dark) .pd .pl-title b) { background: #dcebf9; color: #1d5689; }
:global(html:not(.ww-app-theme-dark) .pd .pl-card), :global(html:not(.ww-app-theme-dark) .pd .pl-peek), :global(html:not(.ww-app-theme-dark) .pd .pl-table), :global(html:not(.ww-app-theme-dark) .pd .pl-lines), :global(html:not(.ww-app-theme-dark) .pd .dk-surface), :global(html:not(.ww-app-theme-dark) .pd .bd-panel) { background: #fff; border-color: #cddbe8; box-shadow: 0 4px 14px #1c3a5a14; }
:global(html:not(.ww-app-theme-dark) .pd .pl-cardtext), :global(html:not(.ww-app-theme-dark) .pd .pl-peekbody) { background: linear-gradient(115deg, #f7fafd, #eef4fa); }
:global(html:not(.ww-app-theme-dark) .pd .pl-thumb), :global(html:not(.ww-app-theme-dark) .pd .pd-mini), :global(html:not(.ww-app-theme-dark) .pd .dk-photo) { background: #e6eef6; color: #8aa3bb; }
:global(html:not(.ww-app-theme-dark) .pd .pl-meta) { border-color: #dbe5ef; }
:global(html:not(.ww-app-theme-dark) .pd .pl-meta span), :global(html:not(.ww-app-theme-dark) .pd .pl-pages label) { color: #34506b; }
:global(html:not(.ww-app-theme-dark) .pd .pl-headrow), :global(html:not(.ww-app-theme-dark) .pd .bd-labels) { background: #eaf1f8; color: #34506b; }
:global(html:not(.ww-app-theme-dark) .pd .pl-row), :global(html:not(.ww-app-theme-dark) .pd .pl-line), :global(html:not(.ww-app-theme-dark) .pd .bd-data) { border-color: #e1e9f1 !important; }
:global(html:not(.ww-app-theme-dark) .pd .pl-row:hover), :global(html:not(.ww-app-theme-dark) .pd .pl-line:hover), :global(html:not(.ww-app-theme-dark) .pd .bd-data:hover) { background: #f1f6fb; }
:global(html:not(.ww-app-theme-dark) .pd .sel), :global(html:not(.ww-app-theme-dark) .pd .pl-line.on) { background: #fff6df !important; }
:global(html:not(.ww-app-theme-dark) .pd .pl-fav) { background: #ffffffe6 !important; color: #5b7690; }
:global(html:not(.ww-app-theme-dark) .pd .pl-fav.flat) { background: transparent !important; }
:global(html:not(.ww-app-theme-dark) .pd .pl-fav.on) { color: #d49b10; }
:global(html:not(.ww-app-theme-dark) .pd .st0) { background: #d9f6ea !important; color: #0c6b48 !important; }
:global(html:not(.ww-app-theme-dark) .pd .st1) { background: #dcebfb !important; color: #1b5a95 !important; }
:global(html:not(.ww-app-theme-dark) .pd .st2) { background: #fbefd2 !important; color: #8a5f05 !important; }
:global(html:not(.ww-app-theme-dark) .pd .v-call), :global(html:not(.ww-app-theme-dark) .pd .v-library), :global(html:not(.ww-app-theme-dark) .pd .v-compare) { background: transparent; }
:global(html:not(.ww-app-theme-dark) .pd .dk-trail b) { color: #10243a; }
:global(html:not(.ww-app-theme-dark) .pd .dk-trail span), :global(html:not(.ww-app-theme-dark) .pd .dk-flat) { color: #34506b; }
:global(html:not(.ww-app-theme-dark) .pd .dk-flat.gold), :global(html:not(.ww-app-theme-dark) .pd .dk-flat:hover) { color: #9a6a07; }
:global(html:not(.ww-app-theme-dark) .pd .dk-outline), :global(html:not(.ww-app-theme-dark) .pd .dk-actions a) { background: #fff !important; color: #10243a; border-color: #c5d4e3 !important; }
:global(html:not(.ww-app-theme-dark) .pd .dk-actions a.phone) { background: #e2f6ef !important; color: #0c6b48; border-color: #a9dfc9 !important; }
:global(html:not(.ww-app-theme-dark) .pd .dk-facts small), :global(html:not(.ww-app-theme-dark) .pd .dk-comp small), :global(html:not(.ww-app-theme-dark) .pd .dk-person small), :global(html:not(.ww-app-theme-dark) .pd .dk-assume span), :global(html:not(.ww-app-theme-dark) .pd .dk-legend), :global(html:not(.ww-app-theme-dark) .pd .dk-kicker) { color: #4f6a84; }
:global(html:not(.ww-app-theme-dark) .pd .dk-legend b) { color: #10243a; }
:global(html:not(.ww-app-theme-dark) .pd .dk-math strong) { color: #0d8a5f; }
:global(html:not(.ww-app-theme-dark) .pd .dk-comp span) { color: #1d65a6; }
:global(html:not(.ww-app-theme-dark) .pd .dk-comps), :global(html:not(.ww-app-theme-dark) .pd .dk-comp), :global(html:not(.ww-app-theme-dark) .pd .pd-tabs), :global(html:not(.ww-app-theme-dark) .pd .dk-msg), :global(html:not(.ww-app-theme-dark) .pd .bd-tray) { border-color: #dbe5ef !important; }
:global(html:not(.ww-app-theme-dark) .pd .dk-facts:hover), :global(html:not(.ww-app-theme-dark) .pd .dk-msg:hover) { background: #f1f6fb !important; }
:global(html:not(.ww-app-theme-dark) .pd .dk-avatar) { background: #eaf1f8; color: #8a5f05; border-color: #b9c9d9; }
:global(html:not(.ww-app-theme-dark) .pd .dk-msg p), :global(html:not(.ww-app-theme-dark) .pd .dk-none) { color: #34506b; }
:global(html:not(.ww-app-theme-dark) .pd .pd-tabs button) { color: #4f6a84; }
:global(html:not(.ww-app-theme-dark) .pd .dk-bubble) { background: #dcebfb; color: #1b5a95; }
:global(html:not(.ww-app-theme-dark) .pd .dk-bubble.Text) { background: #d9f6ea; color: #0c6b48; }
:global(html:not(.ww-app-theme-dark) .pd .dk-bubble.Call) { background: #fbefd2; color: #8a5f05; }
:global(html:not(.ww-app-theme-dark) .pd .bd-queues button) { background: #fff !important; color: #34506b; border-color: #c5d4e3 !important; }
:global(html:not(.ww-app-theme-dark) .pd .bd-queues button.on) { background: #fff6df !important; color: #8a5f05; border-color: #e1b54a !important; }
:global(html:not(.ww-app-theme-dark) .pd .pd-eyebrow), :global(html:not(.ww-app-theme-dark) .pd .pd-link), :global(html:not(.ww-app-theme-dark) .pd .pd-pager button) { color: #9a6a07 !important; }
:global(html:not(.ww-app-theme-dark) .pd .v-spread) { color: #0d8a5f; }
:global(html:not(.ww-app-theme-dark) .pd .pd-fast) { background: #fff; border-color: #b7cbe0; box-shadow: 0 22px 54px #1c3a5a33; }
:global(html:not(.ww-app-theme-dark) .pd .pd-fastrow) { border-color: #e1e9f1 !important; }
:global(html:not(.ww-app-theme-dark) .pd .pd-fastrow:hover), :global(html:not(.ww-app-theme-dark) .pd .pd-fastrow.hot) { background: #f1f6fb !important; }
:global(html:not(.ww-app-theme-dark) .pd .pd-fastrow > b) { color: #8a5f05; }
:global(html:not(.ww-app-theme-dark) .pd .pd-phase) { color: #1d65a6; }
:global(html:not(.ww-app-theme-dark) .pd .pd-fast p) { color: #34506b; }
:global(html:not(.ww-app-theme-dark) .pd .pd-signature) { color: #8a5f05; border-color: #d2deea; }
:global(html:not(.ww-app-theme-dark) .pd-dialog) { background: #fff; color: #10243a; border-color: #c5d4e3; box-shadow: 0 20px 90px #1c3a5a40; }
:global(html:not(.ww-app-theme-dark) .pd-backdrop) { background: #0b1c2e80; }
:global(html:not(.ww-app-theme-dark) .pd-dialog header) { border-color: #dbe5ef; }
:global(html:not(.ww-app-theme-dark) .pd-dialog header button) { color: #34506b; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-inside p), :global(html:not(.ww-app-theme-dark) .pd-dialog .pd-subj), :global(html:not(.ww-app-theme-dark) .pd-dialog .pd-fact), :global(html:not(.ww-app-theme-dark) .pd-dialog label) { color: #34506b; }
:global(html:not(.ww-app-theme-dark) .pd-dialog small) { color: #4f6a84; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-subj b), :global(html:not(.ww-app-theme-dark) .pd-dialog .pd-fact strong) { color: #10243a; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-fact) { border-color: #e1e9f1; }
:global(html:not(.ww-app-theme-dark) .pd-dialog :is(input:not([type=checkbox]), select, textarea)) { background: #fff; color: #10243a; border-color: #b9cbdc; color-scheme: light; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .fd-box) { background: #fff; border-color: #b9cbdc; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .fd-box input) { color: #10243a; background: transparent !important; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-metric) { background: linear-gradient(125deg, #f3f8fd, #e6eff8) !important; border-color: #bcd2e6 !important; color: #34506b; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-metric strong) { color: #8a5f05; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-metric:last-child strong) { color: #0d8a5f; }
:global(html:not(.ww-app-theme-dark) .pd-dialog th) { background: #eef4fa; color: #1d5689; }
:global(html:not(.ww-app-theme-dark) .pd-dialog td), :global(html:not(.ww-app-theme-dark) .pd-dialog th) { border-color: #e1e9f1; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-tabs.boxed) { background: #f1f6fb; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-tabs button) { color: #4f6a84; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-tabs button.on) { color: #9a6a07; border-color: #d49b10 !important; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .fd-chip), :global(html:not(.ww-app-theme-dark) .pd-dialog .pl-btn), :global(html:not(.ww-app-theme-dark) .pd-dialog .ar-zip), :global(html:not(.ww-app-theme-dark) .pd-dialog .dr-letter) { background: #fff !important; color: #10243a; border-color: #b9cbdc !important; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .dr-letter.on) { background: #f5ca62 !important; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .fd-saved) { background: #f5f9fd; border-color: #d2deea; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .fd-result) { border-color: #e1e9f1 !important; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .fd-result.head) { background: #eef4fa; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .fd-result:not(.head):hover), :global(html:not(.ww-app-theme-dark) .pd-dialog .pd-fastrow:hover) { background: #f1f6fb !important; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .fd-result > b), :global(html:not(.ww-app-theme-dark) .pd-dialog .pd-fastrow > b), :global(html:not(.ww-app-theme-dark) .pd-dialog .pd-link), :global(html:not(.ww-app-theme-dark) .pd-dialog .pd-pager button), :global(html:not(.ww-app-theme-dark) .pd-dialog .ar-zip span) { color: #8a5f05 !important; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-fastrow) { border-color: #e1e9f1 !important; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-guide) { background: #e3eefa; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-filelink), :global(html:not(.ww-app-theme-dark) .pd-dialog a) { color: #1d65a6; }
:global(html:not(.ww-app-theme-dark) .pd-dialog .pd-excerpt) { color: #10243a; }
:global(html:not(.ww-app-theme-dark) .pd .dk-coach h2), :global(html:not(.ww-app-theme-dark) .pd .dk-name) { color: #fff; }
:global(html:not(.ww-app-theme-dark) .pd .dk-coach .dk-flat), :global(html:not(.ww-app-theme-dark) .pd .dk-coach .dk-listen) { color: #d6ecff; }
:global(html:not(.ww-app-theme-dark) .pd .dk-coach .dk-flat:hover) { color: #ffda85; }
:global(html:not(.ww-app-theme-dark) .pd .pd-live) { color: #1d65a6 !important; }
:global(html:not(.ww-app-theme-dark) .pd .pl-pages), :global(html:not(.ww-app-theme-dark) .pd .pd-pager), :global(html:not(.ww-app-theme-dark) .pd-dialog .pd-pager) { background: #fff; border-color: #c5d4e3; color: #34506b; box-shadow: 0 1px 3px #1c3a5a14; }
:global(html:not(.ww-app-theme-dark) .pd .pl-pages label) { border-color: #dbe5ef; }
:global(html:not(.ww-app-theme-dark) .pd .pl-pages input) { border-color: #b9cbdc !important; }
:global(html:not(.ww-app-theme-dark) .pd .pl-pages button:hover:not(:disabled)), :global(html:not(.ww-app-theme-dark) .pd .pd-pager button:hover:not(:disabled)) { background: #fff4d6 !important; }
:global(html:not(.ww-app-theme-dark) .pd .pl-pages button), :global(html:not(.ww-app-theme-dark) .pd .pd-pager button) { color: #9a6a07 !important; }
:global(html:not(.ww-app-theme-dark) .pd .pl-pages button:disabled), :global(html:not(.ww-app-theme-dark) .pd .pd-pager button:disabled) { color: #a9b9c9 !important; }
:global(html:not(.ww-app-theme-dark) .pd-toast) { background: #fff; color: #10243a; border-color: #b7cbe0; }
</style>
