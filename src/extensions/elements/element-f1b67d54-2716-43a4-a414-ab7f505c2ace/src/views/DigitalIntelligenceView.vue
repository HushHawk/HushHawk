<template>
  <div class="cx-page digitalintel">
    <div class="cx-panel di-title">
      <span class="di-globe"><HhIcon name="globe" /></span>
      <div class="di-title-text"><h1>Digital Intelligence &amp; Growth Center</h1><p>Discover • Rank • Reach • Engage • Convert • Grow</p></div>
      <div class="di-divider"></div>
      <div class="di-sub">Multi-Platform Marketing, SEO &amp; Lead Intelligence</div>
      <div class="di-actions">
        <button class="cx-btn gold" @click="go('/marketing')"><HhIcon name="plus" /> New Campaign</button>
        <button class="cx-btn" @click="go('/hawkai')"><HhIcon name="sparkles" /> AI Create Content</button>
        <button class="cx-btn green" @click="go('/marketing')"><HhIcon name="play" /> Run Now</button>
      </div>
    </div>

    <div class="di-nav">
      <button v-for="n in navTiles" :key="n.name" class="di-nav-tile" :class="{ on: section === n.name }" @click="section = n.name">
        <span><HhIcon :name="n.icon" /></span><b>{{ n.name }}</b><small v-if="n.sub">{{ n.sub }}</small>
      </button>
    </div>

    <div class="cx-panel cx-kpis di-kpis">
      <div class="cx-kpi" v-for="k in kpis" :key="k.label"><span class="cx-kpi-ico"><HhIcon :name="k.icon" /></span><div><span>{{ k.label }}</span><strong>{{ k.value }}</strong></div></div>
    </div>

    <div class="cx-row di-main">
      <!-- platforms -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="library" /></span><div><h3>32-Platform Command Center</h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="go('/settings')">Manage Accounts</button></div></div>
        <div v-for="g in platformGroups" :key="g.name" class="di-pgroup">
          <div class="di-pgroup-head" @click="g.open = !g.open"><span><HhIcon :name="g.icon" /> {{ g.name }} ({{ g.items.length }})</span><span><HhIcon :name="g.open ? 'chevronDown' : 'chevronRight'" /></span></div>
          <div v-if="g.open" class="di-picons">
            <span v-for="p in g.items" :key="p.name" class="di-picon" :class="{ live: p.live }" :style="{ background: BRAND[p.name] || '#2a4f86' }" :title="p.name + (p.live ? ' — connected' : ' — not connected yet')"><img v-if="LOGO[p.name]" :src="'/icons/platforms/' + LOGO[p.name]" :alt="p.name" :class="{ full: FULL_LOGO.includes(p.name), tall: p.name === 'BBB' }" /><HhIcon v-else :name="p.abbr" /></span>
          </div>
        </div>
        <p class="cx-muted di-legend"><span class="cx-dot green"></span> connected &nbsp; <span class="cx-dot gray"></span> not connected yet</p>
      </div>

      <!-- live opportunities -->
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="alert" /></span><div><h3>Live Opportunities ({{ opportunities.length }})</h3></div><div class="cx-head-right"><select v-model="sourceFilter" class="cx-input di-select"><option value="">All Platforms</option><option v-for="s in sourceNames" :key="s">{{ s }}</option></select></div></div>
        <div v-if="filteredOpps.length" class="cx-table-wrap">
          <table class="cx-table light di-otable">
            <colgroup><col style="width:25%"><col style="width:33%"><col style="width:15%"><col style="width:10%"><col style="width:17%"></colgroup>
            <thead><tr><th>Source</th><th>Inquiry / Lead</th><th>Location</th><th>Time</th><th title="Lead score saved on the lead (0–100)">Intent Score</th></tr></thead>
            <tbody>
              <tr v-for="o in filteredOpps.slice(0, 6)" :key="o.id"><td><span class="cx-chip gray">{{ o.source }}</span></td><td>{{ o.name || 'Seller lead' }}<br><small class="cx-muted">{{ o.address }}</small></td><td>{{ o.city || '—' }}</td><td>{{ o.age }}</td><td><span v-if="o.score != null" class="cx-chip" :class="o.score >= 80 ? 'green' : o.score >= 50 ? 'yellow' : 'gray'">{{ o.score }}</span><span v-else class="cx-chip blue" title="No score on this lead yet">{{ o.status }}</span></td></tr>
            </tbody>
          </table>
        </div>
        <div v-else class="cx-empty">{{ loaded ? 'No leads yet from these platforms.' : 'Loading…' }}</div>
        <button class="cx-btn block di-viewall" @click="go('/seller-leads')">View All {{ opportunities.length }} Opportunities <HhIcon name="arrowRight" /></button>
      </div>

      <!-- AI + sources -->
      <div class="di-right">
        <div class="cx-panel">
          <div class="cx-head"><img class="di-hawk" src="/images/brand/hushhawk-mark.png" alt=""><div><h3>HawkAI™ Lead Intelligence</h3></div></div>
          <ul class="cx-list di-checks"><li v-for="c in aiChecks" :key="c"><span class="cx-up"><HhIcon name="check" /></span>{{ c }}</li></ul>
          <button class="cx-btn gold block" @click="go('/hawkai')"><HhIcon name="sparkles" /> Analyze Selected Lead</button>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><div><h3>Top Lead Sources <small class="cx-muted">(30 Days)</small></h3></div></div>
          <ul v-if="topSources.length" class="di-sources">
            <li v-for="s in topSources" :key="s.name"><span class="di-s-name">{{ s.name }}</span><b>{{ s.count }}</b><span class="di-bar"><i :style="{ width: s.pct + '%', background: s.color }"></i></span><em>{{ s.pct }}%</em></li>
          </ul>
          <div v-else class="cx-empty">No leads in the last 30 days.</div>
        </div>
      </div>
    </div>

    <div class="cx-row di-bottom">
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="signal" /></span><div><h3>HawkRank™ — SEO &amp; Search Performance</h3></div></div>
        <div class="cx-empty">Connect Google Search Console (and Google Business Profile) to see your search health, rankings and keyword positions here.</div>
      </div>
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="play" /></span><div><h3>HawkReach™ — Content Distribution Engine</h3></div></div>
        <ul class="cx-list di-checks"><li v-for="c in reachChecks" :key="c"><span class="cx-up"><HhIcon name="check" /></span>{{ c }}</li></ul>
        <div class="di-flow"><span><HhIcon name="edit" /> Create Content</span><i><HhIcon name="arrowRight" /></i><span><HhIcon name="library" /> Auto Adapt</span><i><HhIcon name="arrowRight" /></i><span><HhIcon name="upload" /> Publish</span><i><HhIcon name="arrowRight" /></i><span><HhIcon name="barChart" /> Track Results</span></div>
        <p class="cx-muted">Publishing needs the social accounts connected under Manage Accounts.</p>
      </div>
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="scan" /></span><div><h3>Competitor Intelligence</h3></div></div>
        <div class="cx-empty">Competitor ad activity and spend need an ad-intelligence data source. Add one in Settings to track competitors here.</div>
      </div>
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="dollar" /></span><div><h3>Revenue &amp; Attribution</h3></div></div>
        <ul class="cx-list di-attr">
          <li><span>Leads to Appts.</span><b>{{ rate(metric('Appointments Set'), metric('Total Seller Leads')) }}</b></li>
          <li><span>Appts. to Contracts</span><b>{{ rate(metric('Under Contract'), metric('Appointments Set')) }}</b></li>
          <li><span>Total Assignment Revenue</span><b>{{ metricRaw('Assignment Revenue') || '—' }}</b></li>
        </ul>
        <button class="cx-btn gold block" @click="go('/analytics')"><HhIcon name="trendingUp" /> Full Attribution Report</button>
      </div>
    </div>

    <div class="cx-footer-bar di-strip">
      <span><HhIcon name="library" /> 32 Channels</span><i>|</i><span><HhIcon name="radar" /> HawkListen™ Monitoring</span><i>|</i><span><HhIcon name="signal" /> HawkRank™ SEO Tracking</span><i>|</i><span><HhIcon name="upload" /> HawkReach™ Content Engine</span><i>|</i><span><HhIcon name="sparkles" /> AI Recommendations</span><i>|</i><span><HhIcon name="barChart" /> Full Revenue Attribution</span>
    </div>
  </div>
</template>

<script>
const P = (name, abbr) => ({ name, abbr, live: false });
const BRAND = { Facebook: '#1877f2', Instagram: 'linear-gradient(45deg, #feda75, #fa7e1e 25%, #d62976 50%, #962fbf 75%, #4f5bd5)', YouTube: '#ff0000', TikTok: '#111111', LinkedIn: '#0a66c2', X: '#000000', Snapchat: '#fffc00', Pinterest: '#e60023', Reddit: '#ff4500', Nextdoor: '#00b246', Quora: '#b92b27', Threads: '#101010', Google: '#ffffff', 'Google Business': '#1a73e8', Bing: '#008373', 'Apple Maps': '#ffffff', Yelp: '#d32323', BBB: '#ffffff', Trustpilot: '#00b67a', Medium: '#000000', BiggerPockets: '#ffffff', 'Facebook Groups': '#1877f2', Discord: '#5865f2', Telegram: '#229ed9', Meetup: '#ed1c40', Eventbrite: '#f05537', WhatsApp: '#25d366', Messenger: '#0084ff', Substack: '#ff6719', Email: '#c9a227', SMS: '#2a6fc9', 'Website Chat': '#3b82f6' };
// Official brand marks, stored in public/icons/platforms. Email, SMS and Website Chat are our own channels and keep plain icons.
const LOGO = { 'Facebook': 'facebook.svg', 'Instagram': 'instagram.svg', 'YouTube': 'youtube.svg', 'TikTok': 'tiktok.svg', 'LinkedIn': 'linkedin.svg', 'X': 'x.svg', 'Snapchat': 'snapchat.svg', 'Pinterest': 'pinterest.svg', 'Reddit': 'reddit.svg', 'Nextdoor': 'nextdoor.png', 'Quora': 'quora.svg', 'Threads': 'threads.svg', 'Google': 'google.svg', 'Google Business': 'google-business.svg', 'Bing': 'bing.svg', 'Apple Maps': 'apple-maps.svg', 'Yelp': 'yelp.svg', 'BBB': 'bbb.svg', 'Trustpilot': 'trustpilot.svg', 'Medium': 'medium.svg', 'BiggerPockets': 'biggerpockets.png', 'Facebook Groups': 'facebook.svg', 'Discord': 'discord.svg', 'Telegram': 'telegram.svg', 'Meetup': 'meetup.svg', 'Eventbrite': 'eventbrite.svg', 'WhatsApp': 'whatsapp.svg', 'Messenger': 'messenger.svg', 'Substack': 'substack.svg' };
const FULL_LOGO = ['Apple Maps', 'Nextdoor'];
export default {
  name: 'DigitalIntelligenceView',
  data() {
    return {
      BRAND, LOGO, FULL_LOGO,
      loaded: false, leads: [], metrics: [], section: 'Overview', sourceFilter: '',
      navTiles: [
        { name: 'Overview', icon: 'home' }, { name: 'Platform Center', icon: 'library', sub: '(32 Channels)' }, { name: 'HawkListen™', icon: 'radar', sub: '(Social Listening)' },
        { name: 'HawkRank™', icon: 'signal', sub: '(SEO & Search)' }, { name: 'HawkReach™', icon: 'play', sub: '(Content Engine)' }, { name: 'Campaign Center', icon: 'megaphone', sub: '(Build & Automate)' },
        { name: 'Competitor Intel', icon: 'scan', sub: '(Market Watch)' }, { name: 'Reputation', icon: 'star', sub: '(Reviews & Listings)' }, { name: 'AI Search', icon: 'sparkles', sub: '(ChatGPT & More)' }, { name: 'Revenue', icon: 'dollar', sub: '(Attribution & ROI)' }
      ],
      platformGroups: [
        { name: 'Social Media & Exposure', icon: 'megaphone', open: true, items: [P('Facebook', 'f'), P('Instagram', 'IG'), P('YouTube', 'play'), P('TikTok', 'music'), P('LinkedIn', 'in'), P('X', 'X'), P('Snapchat', 'ghost'), P('Pinterest', 'P'), P('Reddit', 'r'), P('Nextdoor', 'home'), P('Quora', 'Q'), P('Threads', '@')] },
        { name: 'Search, SEO & Reputation', icon: 'search', open: true, items: [P('Google', 'G'), P('Google Business', 'GB'), P('Bing', 'b'), P('Apple Maps', 'mapPin'), P('Yelp', 'y'), P('BBB', 'B'), P('Trustpilot', 'star'), P('Medium', 'M')] },
        { name: 'Investor Networks & Communities', icon: 'handshake', open: true, items: [P('BiggerPockets', 'BP'), P('Facebook Groups', 'FG'), P('Discord', 'D'), P('Telegram', 'T'), P('Meetup', 'm'), P('Eventbrite', 'e')] },
        { name: 'Communication & Growth', icon: 'message', open: true, items: [P('WhatsApp', 'W'), P('Messenger', 'M'), P('Substack', 'S'), { name: 'Email', abbr: 'mail', live: true }, P('SMS', 'message'), P('Website Chat', 'message')] }
      ],
      aiChecks: ['Analyzes inquiries across connected platforms', 'Scores lead intent & motivation', 'Matches to property & county data (CrownKey)', 'Recommends next best action', 'Creates follow-up tasks & responses'],
      reachChecks: ['Create Once, Publish Everywhere', 'Auto-format for each platform', 'Schedule & automate posting', 'Track engagement & lead conversion', 'Identify top-performing content']
    };
  },
  computed: {
    kpis() {
      return [
        { label: 'Total Leads', value: this.metricRaw('Total Seller Leads') ?? '—', icon: 'users' },
        { label: 'Confirmed Sellers', value: this.leads.filter(l => l.leadKind === 'SELLER').length || (this.loaded ? 0 : '—'), icon: 'checkCircle' },
        { label: 'Appointments', value: this.metricRaw('Appointments Set') ?? '—', icon: 'calendar' },
        { label: 'Contracts', value: this.metricRaw('Under Contract') ?? '—', icon: 'handshake' },
        { label: 'Closed Deals', value: '—', icon: 'bank' },
        { label: 'Revenue', value: this.metricRaw('Assignment Revenue') ?? '—', icon: 'wallet' },
        { label: 'ROI', value: '—', icon: 'barChart' }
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
    const [l, m] = await Promise.allSettled([fetch('/api/v1/seller-leads').then(r => r.json()), fetch('/api/v1/dashboard/metrics').then(r => r.json())]);
    if (l.status === 'fulfilled') this.leads = l.value.leads || [];
    if (m.status === 'fulfilled') this.metrics = m.value.metrics || [];
    this.loaded = true;
  },
  methods: {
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
