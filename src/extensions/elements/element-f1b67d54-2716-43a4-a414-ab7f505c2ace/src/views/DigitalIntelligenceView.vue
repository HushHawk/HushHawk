<template>
  <div class="cx-page digitalintel" :class="{ 'di-solo': solo }">
    <div class="cx-panel di-title">
      <span class="di-globe"><HhIcon name="globe" /></span>
      <div class="di-title-text"><h1>Digital Intelligence &amp; Growth Center</h1><p>Discover • Rank • Reach • Engage • Convert • Grow</p></div>
      <div class="di-divider"></div>
      <div class="di-sub">Multi-Platform Marketing, SEO &amp; Lead Intelligence</div>
      <div class="di-actions">
        <button class="cx-btn gold" @click="go('/marketing')"><HhIcon name="plus" /> New Campaign</button>
        <button class="cx-btn" @click="go('/hawkai')"><HhIcon name="sparkles" /> AI Create Content</button>
        <button class="cx-btn green" title="Run your manual workflows from Automations. You see what each one does and confirm before anything runs." @click="openRun"><HhIcon name="play" /> Run Now: Manual Workflows</button>
      </div>
    </div>

    <div class="di-nav">
      <button v-for="n in navTiles" :key="n.name" class="di-nav-tile" :class="{ on: section === n.name }" @click="openSection(n)">
        <span><HhIcon :name="n.icon" /></span><b>{{ n.name }}</b><small v-if="n.sub">{{ n.sub }}</small>
      </button>
    </div>

    <div v-if="solo" class="cx-panel di-solo-head"><button class="cx-btn sm" @click="openSection(navTiles[0])"><HhIcon name="arrowLeft" /> Back to Overview</button><b><HhIcon :name="curTile.icon" /> {{ curTile.name }}</b><small v-if="curTile.sub">{{ curTile.sub }}</small></div>

    <div v-show="!solo" class="cx-panel cx-kpis di-kpis">
      <button type="button" class="cx-kpi di-kpi" v-for="k in kpis" :key="k.label" :title="'Open ' + k.label" @click="go(k.to)"><span class="cx-kpi-ico"><HhIcon :name="k.icon" /></span><div><span>{{ k.label }}</span><strong>{{ k.value }}</strong></div></button>
    </div>

    <div class="cx-row di-main">
      <!-- platforms -->
      <div class="cx-panel" data-sec="platforms" v-show="shown('platforms')">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="library" /></span><div><h3>33-Platform Command Center</h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="go('/settings')">Manage Accounts</button></div></div>
        <div v-for="g in platformGroups" :key="g.name" class="di-pgroup">
          <div class="di-pgroup-head" @click="g.open = !g.open"><span><HhIcon :name="g.icon" /> {{ g.name }} ({{ g.items.length }})</span><span><HhIcon :name="g.open ? 'chevronDown' : 'chevronRight'" /></span></div>
          <div v-if="g.open" class="di-picons">
            <button v-for="p in g.items" :key="p.name" type="button" class="di-picon" :class="{ live: isLive(p) }" :style="{ background: BRAND[p.name] || '#2a4f86' }" :title="p.name + (isLive(p) ? ' — connected' : ' — not connected yet') + '. Click for details.'" :aria-label="'Open ' + p.name + ' details'" @click="openPlatform(p, g)"><img v-if="LOGO[p.name]" :src="'/icons/platforms/' + LOGO[p.name]" :alt="p.name" :class="{ full: FULL_LOGO.includes(p.name), tall: p.name === 'BBB' }" /><HhIcon v-else :name="p.abbr" /><i v-if="countFor(p)" class="di-count">{{ countFor(p) }}</i></button>
          </div>
        </div>
        <p class="cx-muted di-legend"><span class="cx-dot green"></span> connected &nbsp; <span class="cx-dot gray"></span> not connected yet &nbsp; Click a platform to see its leads and messages.</p>
      </div>

      <!-- live opportunities -->
      <div class="cx-panel light" data-sec="listen" v-show="shown('listen')">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="alert" /></span><div><h3>Live Opportunities ({{ opportunities.length }})</h3></div><div class="cx-head-right"><select v-model="sourceFilter" class="cx-input di-select"><option value="">All Platforms</option><option v-for="s in sourceNames" :key="s">{{ s }}</option></select></div></div>
        <div v-if="filteredOpps.length" class="cx-table-wrap">
          <table class="cx-table light di-otable">
            <colgroup><col style="width:25%"><col style="width:33%"><col style="width:15%"><col style="width:10%"><col style="width:17%"></colgroup>
            <thead><tr><th>Source</th><th>Inquiry / Lead</th><th>Location</th><th>Time</th><th title="Lead score saved on the lead (0–100)">Intent Score</th></tr></thead>
            <tbody>
              <tr v-for="o in filteredOpps.slice(0, 6)" :key="o.id" class="di-row" tabindex="0" title="Open this lead" @click="go('/seller-leads?lead=' + o.id)" @keydown.enter="go('/seller-leads?lead=' + o.id)"><td><span class="cx-chip gray">{{ o.source }}</span></td><td>{{ o.name || 'Seller lead' }}<br><small class="cx-muted">{{ o.address }}</small></td><td>{{ o.city || '—' }}</td><td>{{ o.age }}</td><td><span v-if="o.score != null" class="cx-chip" :class="o.score >= 80 ? 'green' : o.score >= 50 ? 'yellow' : 'gray'">{{ o.score }}</span><span v-else class="cx-chip blue" title="No score on this lead yet">{{ o.status }}</span></td></tr>
            </tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'No leads yet from these platforms.' : 'Loading…' }}</div>
        <button class="cx-btn block di-viewall" @click="go('/seller-leads')">View All {{ opportunities.length }} Opportunities <HhIcon name="arrowRight" /></button>
      </div>

      <!-- AI + sources -->
      <div v-show="!solo" class="di-right">
        <div class="cx-panel">
          <div class="cx-head"><img class="di-hawk" src="/images/brand/hushhawk-mark.png" alt=""><div><h3>HawkAI™ Lead Intelligence</h3></div></div>
          <ul class="cx-list di-checks"><li v-for="c in aiChecks" :key="c"><span class="cx-up"><HhIcon name="check" /></span>{{ c }}</li></ul>
          <button class="cx-btn gold block" @click="go('/hawkai')"><HhIcon name="sparkles" /> Analyze Leads in HawkAI</button>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><div><h3>Top Lead Sources <small class="cx-muted">(30 Days)</small></h3></div></div>
          <ul v-if="topSources.length" class="di-sources">
            <li v-for="s in topSources" :key="s.name" class="di-row" :title="'Show leads from ' + s.name" @click="sourceFilter = sourceFilter === s.name ? '' : s.name; scrollTo('listen')"><span class="di-s-name">{{ s.name }}</span><b>{{ s.count }}</b><span class="di-bar"><i :style="{ width: s.pct + '%', background: s.color }"></i></span><em>{{ s.pct }}%</em></li>
          </ul>
          <div v-else class="cx-empty">No leads in the last 30 days.</div>
        </div>
      </div>
    </div>

    <div class="cx-row di-bottom">
      <div class="cx-panel light" data-sec="rank" v-show="shown('rank')">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="signal" /></span><div><h3>HawkRank™ — SEO &amp; Search Performance</h3></div></div>
        <div class="cx-empty">Connect Google Search Console (and Google Business Profile) to see your search health, rankings and keyword positions here.</div>
        <div class="di-links"><button class="cx-btn sm" @click="openByName('Google')"><HhIcon name="search" /> Google</button><button class="cx-btn sm" @click="openByName('Google Business')"><HhIcon name="mapPin" /> Google Business</button><a class="cx-btn sm" href="https://search.google.com/search-console" target="_blank" rel="noopener"><HhIcon name="arrowUpRight" /> Search Console</a></div>
      </div>
      <div class="cx-panel light" data-sec="reach" v-show="shown('reach')">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="play" /></span><div><h3>HawkReach™ — Content Distribution Engine</h3></div></div>
        <ul class="cx-list di-checks"><li v-for="c in reachChecks" :key="c"><span class="cx-up"><HhIcon name="check" /></span>{{ c }}</li></ul>
        <div class="di-flow"><span><HhIcon name="edit" /> Create Content</span><i><HhIcon name="arrowRight" /></i><span><HhIcon name="library" /> Auto Adapt</span><i><HhIcon name="arrowRight" /></i><span><HhIcon name="upload" /> Publish</span><i><HhIcon name="arrowRight" /></i><span><HhIcon name="barChart" /> Track Results</span></div>
        <p class="cx-muted">Publishing needs the social accounts connected under Manage Accounts.</p>
        <button class="cx-btn gold" @click="go('/marketing')"><HhIcon name="megaphone" /> Open Marketing</button>
      </div>
      <div class="cx-panel light" data-sec="competitor" v-show="shown('competitor')">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="scan" /></span><div><h3>Competitor Intelligence</h3></div></div>
        <p class="cx-muted">See the ads other house buyers are running now, in the free public ad libraries.</p>
        <label class="di-q"><span>Search for</span><input v-model="adQuery" class="cx-input" /></label>
        <div class="di-links"><a class="cx-btn sm" :href="'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=US&q=' + encodeURIComponent(adQuery)" target="_blank" rel="noopener"><HhIcon name="arrowUpRight" /> Facebook ads</a><a class="cx-btn sm" href="https://adstransparency.google.com/?region=US" target="_blank" rel="noopener"><HhIcon name="arrowUpRight" /> Google ads</a></div>
      </div>
      <div class="cx-panel light" data-sec="revenue" v-show="shown('revenue')">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="dollar" /></span><div><h3>Revenue &amp; Attribution</h3></div></div>
        <ul class="cx-list di-attr">
          <li><span>Leads to Appts.</span><b>{{ rate(metric('Appointments Set'), metric('Total Seller Leads')) }}</b></li>
          <li><span>Appts. to Contracts</span><b>{{ rate(metric('Under Contract'), metric('Appointments Set')) }}</b></li>
          <li><span>Total Assignment Revenue</span><b>{{ metricRaw('Assignment Revenue') || '—' }}</b></li>
        </ul>
        <button class="cx-btn gold block" @click="go('/analytics')"><HhIcon name="trendingUp" /> Full Attribution Report</button>
      </div>
    </div>

    <div class="cx-row di-two">
      <div class="cx-panel light" data-sec="reputation" v-show="shown('reputation')">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="star" /></span><div><h3>Reputation — Reviews &amp; Listings</h3></div></div>
        <p class="cx-muted">Open a review site to save our page link, see its leads, and go to our reviews.</p>
        <div class="di-links"><button v-for="n in ['Google Business', 'Yelp', 'BBB', 'Trustpilot', 'Facebook']" :key="n" class="cx-btn sm" @click="openByName(n)"><HhIcon :name="links[n] ? 'checkCircle' : 'star'" /> {{ n }}</button></div>
      </div>
      <div class="cx-panel light" data-sec="aisearch" v-show="shown('aisearch')">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="sparkles" /></span><div><h3>AI Search — Are we recommended?</h3></div></div>
        <label class="di-q"><span>Question</span><input v-model="aiQuery" class="cx-input" /></label>
        <div class="di-links"><a v-for="a in aiSearch" :key="a.name" class="cx-btn sm" :href="a.url + encodeURIComponent(aiQuery)" target="_blank" rel="noopener"><HhIcon name="arrowUpRight" /> {{ a.name }}</a></div>
        <p class="cx-muted">Opens the question in a new tab so you can see whether our company is named.</p>
      </div>
    </div>

    <div v-if="runBox" class="di-modal" @click.self="runBox = null">
      <div class="cx-panel di-modal-card">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="play" /></span><div><h3>Run Now: Manual Workflows</h3><p class="cx-muted">These are the workflows in Automations that run when you press Run. Pick the ones to run, then confirm.</p></div><div class="cx-head-right"><button class="cx-btn sm" @click="runBox = null"><HhIcon name="x" /></button></div></div>
        <div v-if="runBox.loading" class="cx-empty">Loading workflows…</div>
        <template v-else>
          <div v-if="!runBox.rules.length" class="cx-empty">No manual workflows are turned on yet. Make one in Automations with the trigger “Run manually”.</div>
          <label v-for="r in runBox.rules" :key="r.rule_id" class="di-run-row"><input v-model="runBox.pick" type="checkbox" :value="r.rule_id" /><div><b>{{ r.name }}</b><small>{{ runWhat(r) }}</small><small v-if="runSends(r)" class="di-run-warn"><HhIcon name="alert" /> This one sends messages to people.</small></div></label>
          <p class="cx-muted di-run-note">{{ runBox.rules.some(runSends) ? 'Some of these send messages. You will be asked once more before they run.' : 'None of these send texts or emails. They only create alerts and follow-up tasks in HushHawk.' }} Campaigns are built and started in Marketing.</p>
          <div v-if="runBox.result" class="di-run-result">{{ runBox.result }}</div>
          <div class="di-run-btns"><button class="cx-btn" @click="go('/automations')"><HhIcon name="settings" /> Open Automations</button><button class="cx-btn" @click="go('/marketing')"><HhIcon name="megaphone" /> Open Marketing</button><button class="cx-btn green" :disabled="runBox.busy || !runBox.pick.length" @click="runPicked"><HhIcon name="play" /> {{ runBox.busy ? 'Running…' : 'Run ' + runBox.pick.length + ' workflow' + (runBox.pick.length === 1 ? '' : 's') }}</button></div>
        </template>
      </div>
    </div>

    <PlatformDetails v-if="active" :key="active.name" :platform="active" :leads="leadsFor(active)" :live="isLive(active)" :note="noteFor(active)" :saved-link="links[active.name] || ''" @close="closePlatform" @go="go" @lead-added="loadLeads" @link-saved="u => (links = { ...links, [active.name]: u })">
      <template #logo><span class="di-picon" :style="{ background: BRAND[active.name] || '#2a4f86' }"><img v-if="LOGO[active.name]" :src="'/icons/platforms/' + LOGO[active.name]" alt="" :class="{ full: FULL_LOGO.includes(active.name), tall: active.name === 'BBB' }" /><HhIcon v-else :name="active.abbr" /></span></template>
    </PlatformDetails>

    <div v-show="!solo" class="cx-footer-bar di-strip">
      <span><HhIcon name="library" /> 33 Channels</span><i>|</i><span><HhIcon name="radar" /> HawkListen™ Monitoring</span><i>|</i><span><HhIcon name="signal" /> HawkRank™ SEO Tracking</span><i>|</i><span><HhIcon name="upload" /> HawkReach™ Content Engine</span><i>|</i><span><HhIcon name="sparkles" /> AI Recommendations</span><i>|</i><span><HhIcon name="barChart" /> Full Revenue Attribution</span>
    </div>
  </div>
</template>

<script>
import PlatformDetails from './PlatformDetails.vue';
// code: the lead source a lead from this platform is saved under. desk: its inbox in Communications. Platforms without their own lead source are saved as "Other" with the platform name.
const INFO = {
  Facebook: { code: 'FB', desk: 'facebook', url: 'https://business.facebook.com' }, Instagram: { code: 'IG', desk: 'instagram', url: 'https://www.instagram.com' }, YouTube: { code: 'YT', desk: 'youtube', url: 'https://studio.youtube.com' },
  TikTok: { code: 'TT', desk: 'tiktok', url: 'https://www.tiktok.com' }, LinkedIn: { code: 'LI', desk: 'linkedin', url: 'https://www.linkedin.com' }, X: { code: 'X', desk: 'x', url: 'https://x.com' }, Snapchat: { code: 'SNAP', url: 'https://www.snapchat.com' },
  Pinterest: { code: 'PINT', url: 'https://www.pinterest.com' }, Reddit: { code: 'REDDIT', desk: 'reddit', url: 'https://www.reddit.com' }, Nextdoor: { code: 'NEXT', desk: 'nextdoor', url: 'https://nextdoor.com' }, Quora: { code: 'QUORA', url: 'https://www.quora.com' }, Threads: { code: 'THREADS', url: 'https://www.threads.net' },
  Google: { code: 'PPC', also: ['SEO'], desk: 'google', url: 'https://ads.google.com' }, 'Google Business': { url: 'https://business.google.com' }, Bing: { url: 'https://ads.microsoft.com' }, 'Apple Maps': { url: 'https://businessconnect.apple.com' }, Yelp: { desk: 'yelp', url: 'https://biz.yelp.com' },
  BBB: { url: 'https://www.bbb.org' }, Trustpilot: { url: 'https://business.trustpilot.com' }, Medium: { url: 'https://medium.com' }, BiggerPockets: { url: 'https://www.biggerpockets.com' }, 'Facebook Groups': { url: 'https://www.facebook.com/groups/feed' },
  Discord: { code: 'DISCORD', url: 'https://discord.com/app' }, Telegram: { code: 'TELEGRAM', url: 'https://web.telegram.org' }, Meetup: { url: 'https://www.meetup.com' }, Eventbrite: { url: 'https://www.eventbrite.com' },
  WhatsApp: { code: 'WHATSAPP', desk: 'whatsapp', url: 'https://web.whatsapp.com' }, Messenger: { desk: 'messenger', url: 'https://www.messenger.com' }, Substack: { url: 'https://substack.com' },
  Email: { code: 'EML', also: ['EMAIL'], desk: 'email', own: true }, SMS: { code: 'SMS', also: ['TEXT', 'SMS_CAMPAIGN'], desk: 'sms', desks: ['sms', 'smrtphone'], own: true }, 'Website Chat': { code: 'WEB', also: ['INBOUND_WEB'], own: true },
  KindPorch: { code: 'KINDPORCH', url: 'https://mykindporch.com/admin/' }
};
const P = (name, abbr) => ({ name, abbr });
const BRAND = { Facebook: '#1877f2', Instagram: 'linear-gradient(45deg, #feda75, #fa7e1e 25%, #d62976 50%, #962fbf 75%, #4f5bd5)', YouTube: '#ff0000', TikTok: '#111111', LinkedIn: '#0a66c2', X: '#000000', Snapchat: '#fffc00', Pinterest: '#e60023', Reddit: '#ff4500', Nextdoor: '#00b246', Quora: '#b92b27', Threads: '#101010', Google: '#ffffff', 'Google Business': '#1a73e8', Bing: '#008373', 'Apple Maps': '#ffffff', Yelp: '#d32323', BBB: '#ffffff', Trustpilot: '#00b67a', Medium: '#000000', BiggerPockets: '#ffffff', 'Facebook Groups': '#1877f2', Discord: '#5865f2', Telegram: '#229ed9', Meetup: '#ed1c40', Eventbrite: '#f05537', WhatsApp: '#25d366', Messenger: '#0084ff', Substack: '#ff6719', Email: '#c9a227', SMS: '#2a6fc9', 'Website Chat': '#3b82f6', KindPorch: '#ffffff' };
// Official brand marks, stored in public/icons/platforms. Email, SMS and Website Chat are our own channels and keep plain icons.
const LOGO = { 'Facebook': 'facebook.svg', 'Instagram': 'instagram.svg', 'YouTube': 'youtube.svg', 'TikTok': 'tiktok.svg', 'LinkedIn': 'linkedin.svg', 'X': 'x.svg', 'Snapchat': 'snapchat.svg', 'Pinterest': 'pinterest.svg', 'Reddit': 'reddit.svg', 'Nextdoor': 'nextdoor.png', 'Quora': 'quora.svg', 'Threads': 'threads.svg', 'Google': 'google.svg', 'Google Business': 'google-business.svg', 'Bing': 'bing.svg', 'Apple Maps': 'apple-maps.svg', 'Yelp': 'yelp.svg', 'BBB': 'bbb.svg', 'Trustpilot': 'trustpilot.svg', 'Medium': 'medium.svg', 'BiggerPockets': 'biggerpockets.png', 'Facebook Groups': 'facebook.svg', 'Discord': 'discord.svg', 'Telegram': 'telegram.svg', 'Meetup': 'meetup.svg', 'Eventbrite': 'eventbrite.svg', 'WhatsApp': 'whatsapp.svg', 'Messenger': 'messenger.svg', 'Substack': 'substack.svg', 'KindPorch': 'kindporch.png' };
const FULL_LOGO = ['Apple Maps', 'Nextdoor', 'KindPorch'];
export default {
  name: 'DigitalIntelligenceView',
  components: { PlatformDetails },
  data() {
    return {
      BRAND, LOGO, FULL_LOGO,
      runBox: null, actionNames: {},
      loaded: false, leads: [], metrics: [], section: 'Overview', active: null, desk: [], links: {}, adQuery: 'we buy houses Jacksonville', aiQuery: 'Which companies buy houses for cash in Jacksonville, Florida?',
      aiSearch: [{ name: 'ChatGPT', url: 'https://chatgpt.com/?q=' }, { name: 'Perplexity', url: 'https://www.perplexity.ai/search?q=' }, { name: 'Google', url: 'https://www.google.com/search?q=' }, { name: 'Bing', url: 'https://www.bing.com/search?q=' }], sourceFilter: '',
      navTiles: [
        { name: 'Overview', icon: 'home', at: 'top' }, { name: 'Platform Center', icon: 'library', sub: '(33 Channels)', at: 'platforms' }, { name: 'HawkListen™', icon: 'radar', sub: '(Social Listening)', at: 'listen' },
        { name: 'HawkRank™', icon: 'signal', sub: '(SEO & Search)', at: 'rank' }, { name: 'HawkReach™', icon: 'play', sub: '(Content Engine)', at: 'reach' }, { name: 'Campaign Center', icon: 'megaphone', sub: '(Build & Automate)', to: '/marketing' },
        { name: 'Competitor Intel', icon: 'scan', sub: '(Market Watch)', at: 'competitor' }, { name: 'Reputation', icon: 'star', sub: '(Reviews & Listings)', at: 'reputation' }, { name: 'AI Search', icon: 'sparkles', sub: '(ChatGPT & More)', at: 'aisearch' }, { name: 'Revenue', icon: 'dollar', sub: '(Attribution & ROI)', at: 'revenue' }
      ],
      platformGroups: [
        { name: 'Social Media & Exposure', icon: 'megaphone', open: true, items: [P('Facebook', 'f'), P('Instagram', 'IG'), P('YouTube', 'play'), P('TikTok', 'music'), P('LinkedIn', 'in'), P('X', 'X'), P('Snapchat', 'ghost'), P('Pinterest', 'P'), P('Reddit', 'r'), P('Nextdoor', 'home'), P('Quora', 'Q'), P('Threads', '@')] },
        { name: 'Search, SEO & Reputation', icon: 'search', open: true, items: [P('Google', 'G'), P('Google Business', 'GB'), P('Bing', 'b'), P('Apple Maps', 'mapPin'), P('Yelp', 'y'), P('BBB', 'B'), P('Trustpilot', 'star'), P('Medium', 'M')] },
        { name: 'Investor Networks & Communities', icon: 'handshake', open: true, items: [P('BiggerPockets', 'BP'), P('Facebook Groups', 'FG'), P('Discord', 'D'), P('Telegram', 'T'), P('Meetup', 'm'), P('Eventbrite', 'e')] },
        { name: 'Communication & Growth', icon: 'message', open: true, items: [P('WhatsApp', 'W'), P('Messenger', 'M'), P('Substack', 'S'), P('Email', 'mail'), P('SMS', 'message'), P('Website Chat', 'message'), P('KindPorch', 'home')] }
      ],
      aiChecks: ['Analyzes inquiries across connected platforms', 'Scores lead intent & motivation', 'Matches to property & county data (CrownKey)', 'Recommends next best action', 'Creates follow-up tasks & responses'],
      reachChecks: ['Create Once, Publish Everywhere', 'Auto-format for each platform', 'Schedule & automate posting', 'Track engagement & lead conversion', 'Identify top-performing content']
    };
  },
  computed: {
    curTile() { return this.navTiles.find(n => n.name === this.section) || this.navTiles[0]; },
    solo() { return Boolean(this.curTile.at && this.curTile.at !== 'top'); },
    kpis() {
      return [
        { label: 'Total Leads', value: this.metricRaw('Total Seller Leads') ?? '—', icon: 'users', to: '/seller-leads' },
        { label: 'Confirmed Sellers', value: this.leads.filter(l => l.leadKind === 'SELLER').length || (this.loaded ? 0 : '—'), icon: 'checkCircle', to: '/seller-leads' },
        { label: 'Appointments', value: this.metricRaw('Appointments Set') ?? '—', icon: 'calendar', to: '/calendar' },
        { label: 'Contracts', value: this.metricRaw('Under Contract') ?? '—', icon: 'handshake', to: '/contracts' },
        { label: 'Closed Deals', value: '—', icon: 'bank', to: '/contracts' },
        { label: 'Revenue', value: this.metricRaw('Assignment Revenue') ?? '—', icon: 'wallet', to: '/analytics' },
        { label: 'ROI', value: '—', icon: 'barChart', to: '/analytics' }
      ];
    },
    sellers() { return this.leads.filter(l => !l.leadKind || ['SELLER', 'NEEDS_REVIEW'].includes(l.leadKind)); },
    opportunities() {
      const now = Date.now();
      return [...this.sellers].sort((a, b) => new Date(b.date) - new Date(a.date)).map(l => {
        const days = l.date ? Math.max(0, Math.round((now - new Date(l.date).getTime()) / 86400000)) : null;
        return { id: l.id, source: l.source || 'Unknown', name: l.name, address: l.address, city: l.city, status: l.status || 'New', score: Number.isFinite(Number(l.score)) && l.score !== null && l.score !== '' ? Math.round(Number(l.score)) : null, age: days === null ? '—' : days === 0 ? 'Today' : `${days}d` };
      });
    },
    sourceNames() { return [...new Set(this.opportunities.map(o => o.source))]; },
    filteredOpps() { return this.sourceFilter ? this.opportunities.filter(o => o.source === this.sourceFilter) : this.opportunities; },
    topSources() {
      const since = Date.now() - 30 * 86400000;
      const recent = this.sellers.filter(l => l.date && new Date(l.date).getTime() >= since);
      const m = {}; recent.forEach(l => { const s = l.source || 'Unknown'; m[s] = (m[s] || 0) + 1; });
      const total = recent.length || 1; const colors = ['#2a6fc9', '#1d9a55', '#6c45c9', '#d73a35', '#e7a434', '#7d8aa3'];
      return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, count], i) => ({ name, count, pct: Math.round((count / total) * 1000) / 10, color: colors[i % colors.length] }));
    }
  },
  async mounted() {
    this.readSection();
    this.onPop = () => this.readSection();
    window.addEventListener('popstate', this.onPop);
    const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [, m, d, st] = await Promise.all([this.loadLeads(), J('/api/v1/dashboard/metrics'), J('/api/v1/lead-desk/platforms'), J('/api/v1/settings')]);
    this.metrics = (m && m.metrics) || []; this.desk = (d && d.platforms) || []; this.links = (st && st.platformLinks) || {};
    this.loaded = true;
  },
  beforeUnmount() { if (this.onPop) window.removeEventListener('popstate', this.onPop); },
  methods: {
    async loadLeads() { try { const r = await fetch('/api/v1/seller-leads'); if (r.ok) this.leads = (await r.json()).leads || []; } catch (e) { /* the list stays as it was */ } },
    openPlatform(p, g) { this.opener = document.activeElement; this.active = { ...p, ...(INFO[p.name] || {}), group: g.name }; },
    closePlatform() { this.active = null; this.opener?.focus?.({ preventScroll: true }); },
    openByName(n) { for (const g of this.platformGroups) { const p = g.items.find(i => i.name === n); if (p) return this.openPlatform(p, g); } },
    deskRows(p) { const i = INFO[p.name] || {}; return this.desk.filter(d => (i.desks || [i.desk]).includes(d.platform_id)); },
    isLive(p) { if (p.name === 'KindPorch') return this.leadsFor(p).length > 0; return p.name !== 'Website Chat' && this.deskRows(p).some(d => d.connection && d.connection.status === 'CONNECTED'); },
    leadsFor(p) {
      const i = INFO[p.name] || {}, codes = [i.code, ...(i.also || [])].filter(Boolean);
      // A KindPorch lead keeps where it first came from (postcard, Facebook...) as its detail, but is counted only under KindPorch.
      if (p.name === 'KindPorch') return this.sellers.filter(l => l.lead_source === 'KINDPORCH');
      return this.sellers.filter(l => l.lead_source !== 'KINDPORCH' && (l.sourceDetail ? l.sourceDetail === p.name || (codes.includes(l.lead_source) && !INFO[l.sourceDetail]) : codes.includes(l.lead_source)));
    },
    countFor(p) { const n = this.leadsFor(p).length; return n > 99 ? '99+' : n; },
    noteFor(p) {
      if (p.name === 'KindPorch') return 'Homeowners who agreed on the KindPorch website to be contacted arrive here by themselves.';
      if (p.name === 'Email') return 'Emails reach HushHawk through Podio and show under Communications.';
      if (p.name === 'SMS') return 'Calls and texts are handled by smrtPhone. Their history shows under Communications.';
      if (p.name === 'Website Chat') return 'Leads from our website are counted here. There is no live chat box on the website yet.';
      const d = this.deskRows(p)[0];
      if (d && d.connection && d.connection.status !== 'NOT_AVAILABLE') return d.connection.note;
      return `${p.name} does not send messages into HushHawk by itself. Add its leads below and they will be counted here.`;
    },
    scrollTo(key) {
      const el = key === 'top' ? this.$el : this.$el.querySelector(`[data-sec="${key}"]`); if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: key === 'top' ? 'start' : 'center' });
      if (key !== 'top') { el.classList.remove('di-flash'); void el.offsetWidth; el.classList.add('di-flash'); setTimeout(() => el.classList.remove('di-flash'), 1600); }
    },
    // A menu box opens its own page (?section=...), so Back and links work; Overview shows the whole center.
    openSection(n) {
      if (n.to) { this.go(n.to); return; }
      this.section = n.name;
      try { const u = new URL(window.location.href); if (n.at === 'top') u.searchParams.delete('section'); else u.searchParams.set('section', n.at); window.history.pushState(window.history.state, '', u.pathname + u.search + u.hash); } catch (e) { /* stays on this view */ }
      this.$nextTick(() => this.scrollTo('top'));
    },
    readSection() { let k = ''; try { k = new URLSearchParams(window.location.search).get('section') || ''; } catch (e) { /* none */ } const t = this.navTiles.find(n => n.at === k); this.section = t ? t.name : 'Overview'; },
    shown(key) { return !this.solo || this.curTile.at === key; },
    async openRun() {
      this.runBox = { loading: true, rules: [], pick: [], busy: false, result: '' };
      try {
        const r = await fetch('/api/v1/automations'); const j = r.ok ? await r.json() : {};
        this.actionNames = j.actions || {};
        const rules = (j.automations || j.rules || []).filter(x => x.enabled && x.trigger_code === 'manual');
        this.runBox = { ...this.runBox, loading: false, rules, pick: [] };
      } catch (e) { this.runBox = { ...this.runBox, loading: false, result: 'Could not load workflows: ' + e.message }; }
    },
    runActions(r) { return [r.action_code, ...(r.steps || []).map(x => x.action)].filter(Boolean); },
    runWhat(r) { const a = this.runActions(r).map(k => this.actionNames[k] || k); return (r.description ? r.description + ' · ' : '') + (a.length ? 'Does: ' + a.join(', then ') : 'No steps set'); },
    runSends(r) { return this.runActions(r).some(k => !['task', 'notification'].includes(k)); },
    async runPicked() {
      const box = this.runBox, list = box.rules.filter(r => box.pick.includes(r.rule_id));
      if (!list.length) return;
      const sends = list.filter(this.runSends);
      const q = 'Run ' + list.length + ' workflow' + (list.length === 1 ? '' : 's') + ' now?\n\n' + list.map(r => '• ' + r.name).join('\n') + (sends.length ? '\n\nThese send messages to people: ' + sends.map(r => r.name).join(', ') + '.' : '\n\nNothing is sent to anyone. Only alerts and tasks are created.');
      if (!window.confirm(q)) return;
      box.busy = true; box.result = '';
      let ok = 0; const bad = [];
      for (const r of list) {
        try { const res = await fetch('/api/v1/automations/' + encodeURIComponent(r.rule_id) + '/execute', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); const j = await res.json().catch(() => ({})); if (res.ok) ok++; else bad.push(r.name + ': ' + (j.error || j.message || 'did not finish')); } catch (e) { bad.push(r.name + ': ' + e.message); }
      }
      box.busy = false; box.result = ok + ' of ' + list.length + ' ran.' + (bad.length ? ' Not done: ' + bad.join('; ') : '');
    },
    go(path, e) { if (e) e.preventDefault(); if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path; },
    metricRaw(label) { const m = this.metrics.find(x => x.label === label); return m ? m.value : null; },
    metric(label) { const v = this.metricRaw(label); const n = Number(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? n : 0; },
    rate(a, b) { return b ? `${Math.round((a / b) * 1000) / 10}%` : '—'; }
  }
};
</script>

<style scoped>
.di-title { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 18px; }
.di-globe { font-size: 44px; line-height: 1; }
.di-title-text h1 { margin: 0; font-size: 28px; font-weight: 800; color: #fff; } .di-title-text p { margin: 0; font-size: 15px; font-weight: 700; color: #dbe5f5; }
.di-divider { width: 2px; align-self: stretch; background: linear-gradient(180deg, transparent, #f1c75b, transparent); }
.di-sub { font-size: 16px; color: #fff; font-weight: 600; flex: 1; min-width: 200px; }
.di-actions { display: flex; gap: 10px; flex-wrap: wrap; }
.di-nav { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 8px; }
.di-nav-tile { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 10px 6px; border-radius: 10px; border: 1px solid rgba(64, 140, 230, .55); background: #0b1d3d; color: #fff; cursor: pointer; font-family: 'Inter', Arial, sans-serif; text-align: center; }
.di-nav-tile span { font-size: 22px; } .di-nav-tile b { font-size: 13.5px; } .di-nav-tile small { font-size: 11px; color: #c6d3e8; }
.di-nav-tile.on { border: 2px solid #f1c75b; box-shadow: 0 0 12px rgba(241, 199, 91, .3); }
.di-kpis .cx-kpi-ico { font-size: 28px; }
.di-main { grid-template-columns: minmax(0, 1.25fr) minmax(0, 1.15fr) minmax(280px, 1fr); }
.di-pgroup { margin-bottom: 8px; }
.di-pgroup-head { display: flex; justify-content: space-between; padding: 6px 10px; border-radius: 7px; background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; font-weight: 800; font-size: 13px; cursor: pointer; }
.di-picons { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 2px 2px; }
.di-picon { position: relative; width: 40px; height: 40px; display: grid; place-items: center; border-radius: 10px; color: #fff; border: 1px solid rgba(255, 255, 255, .18); box-shadow: 0 2px 6px rgba(0, 0, 0, .35); }
button.di-picon { padding: 0; cursor: pointer; font: inherit; } button.di-picon:hover, button.di-picon:focus-visible { transform: translateY(-2px); outline: 2px solid #f1c75b; outline-offset: 2px; }
.di-count { position: absolute; left: -5px; bottom: -5px; min-width: 16px; height: 16px; padding: 0 3px; box-sizing: border-box; border-radius: 999px; background: #f1c75b; color: #14233d; font: 800 10px/16px Inter, Arial, sans-serif; text-align: center; }
.di-kpi { background: none; border-width: 0; font: inherit; color: inherit; text-align: left; cursor: pointer; }
.di-row { cursor: pointer; } .di-links { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.di-q { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 700; } .di-q .cx-input { width: 100%; box-sizing: border-box; background: #fff; color: #13213a; }
.di-two { grid-template-columns: repeat(2, minmax(0, 1fr)); } @media (max-width: 900px) { .di-two { grid-template-columns: minmax(0, 1fr); } }
.di-solo .cx-row { grid-template-columns: minmax(0, 1fr) !important; }
.di-solo .cx-row > [data-sec] { grid-column: 1 / -1 !important; }
.di-solo-head { display: flex; align-items: center; gap: 12px; padding: 10px 14px; color: #fff; } .di-solo-head b { display: flex; align-items: center; gap: 8px; font-size: 18px; } .di-solo-head b .hh-icon { color: #f1c75b; } .di-solo-head small { color: #c6d3e8; }
.di-modal { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 20px; background: rgba(2, 8, 20, .66); }
.di-modal-card { width: min(620px, 100%); max-height: 86vh; overflow: auto; display: flex; flex-direction: column; gap: 10px; }
.di-run-row { display: flex; gap: 10px; align-items: flex-start; padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(130, 170, 230, .3); cursor: pointer; } .di-run-row b { display: block; color: #fff; font-size: 13.5px; } .di-run-row small { display: block; color: #c6d3e8; font-size: 12px; } .di-run-row .di-run-warn { color: #ffb4a8; }
.di-run-note { margin: 0; font-size: 12.5px; } .di-run-result { padding: 8px 10px; border-radius: 8px; background: rgba(47, 212, 122, .12); color: #dff7e9; font-size: 13px; }
.di-run-btns { display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end; }
.di-flash { outline: 3px solid #f1c75b; outline-offset: 2px; }
.di-picon img { width: 22px; height: 22px; object-fit: contain; display: block; } .di-picon img.full { width: 100%; height: 100%; border-radius: 9px; } .di-picon img.tall { height: 32px; }
.di-picon::after { content: ''; position: absolute; right: -3px; top: -3px; width: 9px; height: 9px; border-radius: 50%; background: #8b9bb5; border: 2px solid #0b1d3d; }
.di-picon .hh-icon { width: 18px; height: 18px; }
.di-otable { table-layout: fixed; width: 100%; } .di-otable td, .di-otable th { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .di-otable .cx-chip { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.di-picon.live { box-shadow: 0 0 0 2px #2fd47a, 0 2px 8px rgba(47, 212, 122, .35); }
.di-picon.live::after { background: #2fd47a; }
.di-legend { margin: 6px 0 0; display: flex; align-items: center; gap: 5px; }
.cx-panel.light { background: #f7f9fd; border-color: #c9d5e8; color: #13213a; }
.cx-panel.light .cx-head h3 { color: #0c1a33; } .cx-panel.light .cx-empty { color: #4a5a75; border-color: #b9c7dd; } .cx-panel.light .cx-list li { color: #13213a; }
.di-select { width: auto; background: #fff; color: #13213a; padding: 5px 8px; }
.di-viewall { margin-top: 10px; background: #fff; color: #0c3a73; border-color: #c9d5e8; }
.di-right { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.di-hawk { width: 34px; height: 34px; }
.di-checks { margin-bottom: 10px; }
.di-sources { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.di-sources li { display: grid; grid-template-columns: 1fr 40px 1.3fr 48px; gap: 8px; align-items: center; font-size: 13px; }
.di-sources b { text-align: right; } .di-sources em { font-style: normal; text-align: right; font-size: 12px; color: #4a5a75; }
.di-bar { height: 10px; border-radius: 999px; background: #e3e9f3; overflow: hidden; } .di-bar i { display: block; height: 100%; border-radius: inherit; }
.di-bottom { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.di-flow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; margin: 6px 0; } .di-flow i { font-style: normal; color: #2a6fc9; }
.di-attr li { justify-content: space-between; }
.di-attr { margin-bottom: 10px; }
.di-strip { justify-content: space-around; flex-wrap: wrap; font-weight: 700; } .di-strip i { font-style: normal; color: #f1c75b; }
@media (max-width: 1700px) { .di-main { grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr) minmax(250px, .85fr); } .di-picon { width: 36px; height: 36px; } }
@media (max-width: 1450px) { .di-main { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .di-main > :nth-child(2) { grid-column: 1 / -1; grid-row: 1; } }
@media (max-width: 1300px) { .di-nav { grid-template-columns: repeat(5, minmax(0, 1fr)); } .di-bottom { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
