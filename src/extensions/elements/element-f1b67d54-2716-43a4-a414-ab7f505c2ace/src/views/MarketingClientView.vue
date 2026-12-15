<template>
  <div class="cx-page mk">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="megaphone" /></span>
      <div><h1>Marketing &amp; Automation</h1><p>Campaign Lab — build, launch, automate &amp; track multi-channel marketing campaigns.</p></div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="scrollWizard"><HhIcon name="plus" /> Create Campaign</button>
        <button class="cx-btn" @click="go('/marketing?classic=1')"><HhIcon name="layers" /> Campaign Library</button>
        <button class="cx-btn" @click="go('/document-center')"><HhIcon name="file" /> Templates</button>
        <button class="cx-btn" @click="go('/settings')"><HhIcon name="settings" /> Marketing Settings</button>
      </div>
    </div>

    <div class="mk-kpis">
      <div v-for="k in kpis" :key="k.label" class="cx-panel mk-kpi"><HhIcon :name="k.icon" :size="28" /><div><strong>{{ k.value }}</strong><span>{{ k.label }}</span></div></div>
    </div>

    <div class="cx-panel">
      <div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3>Marketing Channels (Multi-Account)</h3><p>Run coordinated, multi-channel campaigns across every connected account.</p></div></div>
      <div class="mk-channels"><div v-for="c in channels" :key="c.name" class="mk-ch" :class="{ off: !c.on }"><HhIcon :name="c.icon" :size="22" /><div><b>{{ c.name }}</b><small>{{ c.note }}</small></div><HhIcon :name="c.on ? 'checkCircle' : 'dot'" :class="c.on ? 'cx-up' : 'cx-muted'" /></div></div>
    </div>

    <div class="mk-grid">
      <div class="cx-panel mk-aud">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3>Audience Builder</h3><p>Build and target your ideal seller audience.</p></div></div>
        <label class="cx-field"><span><HhIcon name="mapPin" /> County / Location</span><select v-model="aud.county"><option value="">All registered counties</option><option v-for="c in counties" :key="c.code" :value="c.code">{{ c.name }}</option></select></label>
        <label class="cx-field"><span><HhIcon name="home" /> Property Type</span><select v-model="aud.type"><option>All property types</option><option v-for="t in propTypes" :key="t.key">{{ t.label }}</option></select></label>
        <div class="mk-signals"><h5><HhIcon name="radar" /> Property Signals</h5>
          <div v-for="g in signalGroups" :key="g.name" class="mk-sg"><h6>{{ g.name }}</h6>
            <label v-for="c in g.items" :key="c.key"><input type="checkbox" :value="c.key" v-model="aud.signals" /> {{ c.label }} <em>{{ num(c.count) }}</em></label></div>
          <p v-if="!categories.length" class="cx-muted">Loading county signals…</p></div>
        <div class="mk-size"><HhIcon name="users" :size="26" /><div><small>Estimated Audience Size</small><strong>{{ num(audienceSize) }}</strong></div></div>
        <div class="mk-two"><button class="cx-btn gold" @click="saveAudience"><HhIcon name="save" /> Save Audience</button><button class="cx-btn" @click="go('/county-data')"><HhIcon name="search" /> Preview List</button></div>
      </div>

      <div class="mk-mid">
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="megaphone" /></span><div><h3>Campaigns &amp; Channel Performance</h3></div>
            <div class="cx-head-right mk-cf"><select v-model="cf.status" class="cx-input"><option value="">All Campaigns</option><option>Active</option><option>Paused</option><option>Completed</option></select>
              <select v-model="cf.period" class="cx-input"><option value="">All Time</option><option value="month">This Month</option><option value="quarter">This Quarter</option><option value="year">This Year</option></select></div></div>
          <div class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>#</th><th>Name</th><th>Channel</th><th>Spend</th><th>Leads</th><th>Contracts</th><th>Status</th></tr></thead>
            <tbody><tr v-for="(c, i) in shownCampaigns" :key="c.id"><td>{{ i + 1 }}</td><td><b>{{ c.name }}</b></td><td>{{ c.channel }}</td><td>{{ money(c.spend) }}</td><td>{{ c.leads || 0 }}</td><td>{{ c.contracts || 0 }}</td><td><span class="cx-chip" :class="c.status === 'Active' ? 'green' : 'gray'">{{ c.status }}</span></td></tr>
              <tr v-for="(s, i) in channelStats" :key="'s' + i" class="mk-src"><td>{{ shownCampaigns.length + i + 1 }}</td><td><b>{{ s.channel }}</b><small>lead source</small></td><td>{{ s.source_code }}</td><td>{{ s.spend }}</td><td>{{ s.leads }}</td><td>{{ s.contracts }}</td><td><span class="cx-chip blue">Tracking</span></td></tr>
              <tr class="mk-total"><td></td><td>TOTAL</td><td></td><td>{{ money(totalSpend) }}</td><td>{{ totalLeads }}</td><td>{{ totalContracts }}</td><td></td></tr></tbody></table></div>
        </div>
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="barChart" /></span><div><h3>Website Attribution Funnel</h3><p>From campaign reach to closed deal – live counts. Website visits appear once site analytics is connected.</p></div></div>
          <div class="mk-funnel"><div v-for="(f, i) in reachFunnel" :key="f.label" class="mk-f" :class="'s' + i" :title="f.t"><small>{{ f.label }}</small><b>{{ num(f.value) }}</b><em v-if="i && reachFunnel[0].value >= f.value && reachFunnel[0].value">{{ ((f.value / reachFunnel[0].value) * 100).toFixed(1) }}%</em></div></div>
        </div>
        <div class="mk-two-panels">
          <div class="cx-panel">
            <div class="cx-head"><span class="cx-ico"><HhIcon name="workflow" /></span><div><h3>Automation Sequence</h3><p>{{ automations.length }} automation{{ automations.length === 1 ? '' : 's' }} set up</p></div></div>
            <div class="mk-seq"><span v-for="(s, i) in sequence" :key="i" :class="s.c"><HhIcon :name="s.i" /><b>{{ s.t }}</b><small>{{ s.s }}</small></span></div>
            <button class="cx-btn sm" @click="go('/automations')">Open Automations <HhIcon name="arrowRight" /></button>
          </div>
          <div class="cx-panel">
            <div class="cx-head"><span class="cx-ico"><HhIcon name="target" /></span><div><h3>Tracking &amp; Attribution</h3></div></div>
            <ul class="cx-list"><li><HhIcon name="checkCircle" class="cx-up" /> Lead source on every seller lead</li><li><HhIcon name="checkCircle" class="cx-up" /> Unique UTM link per campaign <button class="cx-btn sm" :disabled="!campaigns.length" :title="campaigns.length ? '' : 'Create a campaign first'" @click="copyUtm">Copy link</button></li><li><HhIcon name="checkCircle" class="cx-up" /> QR codes on mailers (scan tracking)</li><li><HhIcon name="checkCircle" class="cx-up" /> CrownKey ID per property &amp; deal</li></ul>
            <button class="cx-btn sm" @click="go('/direct-mail')"><HhIcon name="scan" /> Mail &amp; QR Tracking</button>
          </div>
        </div>
      </div>

      <div ref="wizard" class="cx-panel mk-wiz">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="zap" /></span><div><h3>Launch Campaign – Guided Wizard</h3><p>A step-by-step process to launch a campaign.</p></div></div>
        <div class="mk-step" :class="{ ok: audSaved }"><i>1</i><div><b>Select Audience</b><small>{{ audSaved ? audienceLabel : 'Save an audience on the left.' }}</small></div><HhIcon :name="audSaved ? 'checkCircle' : 'chevronRight'" /></div>
        <div class="mk-step" :class="{ ok: w.channel }"><i>2</i><div><b>Choose Channel</b><select v-model="w.channel" class="cx-input"><option value="">Select a channel…</option><option v-for="c in channels" :key="c.name">{{ c.name }}</option></select></div></div>
        <div class="mk-step" :class="{ ok: w.name }"><i>3</i><div><b>Select Template</b><select v-model="w.template" class="cx-input"><option value="">Choose a template…</option><option v-for="t in templateOptions" :key="t">{{ t }}</option></select><input v-model="w.name" class="cx-input" placeholder="Campaign name, e.g. Duval – Pre-Foreclosure, December" /></div></div>
        <div class="mk-step" :class="{ ok: w.budget }"><i>4</i><div><b>Schedule &amp; Budget</b><div class="mk-two"><input v-model="w.start" type="date" class="cx-input" /><input v-model.number="w.budget" type="number" class="cx-input" placeholder="Budget ($)" /></div></div></div>
        <div class="mk-step" :class="{ ok: w.consent }"><i>5</i><div><b>Consent &amp; Compliance</b><label class="mk-consent"><input type="checkbox" v-model="w.consent" /> TCPA consent, opt-out and DNC rules confirmed for this audience.</label></div></div>
        <div class="mk-step" :class="{ ok: canLaunch }"><i>6</i><div><b>Review &amp; Launch</b><small>{{ canLaunch ? 'Ready to launch.' : 'Complete steps 2–5.' }}</small></div></div>
        <button class="cx-btn gold block mk-launch" :disabled="!canLaunch || busy" :title="canLaunch ? '' : 'Finish the campaign steps above first'" @click="launch"><HhIcon name="zap" /> Launch Campaign Now</button>
        <p v-if="notice" class="mk-notice">{{ notice }}</p>
      </div>
    </div>

    <div class="cx-footer-bar mk-foot"><HhIcon name="info" /> Your command center for multi-channel marketing: <b>Build audience → Review campaigns → Track attribution → Automate follow-up → Launch.</b>
      <span><button class="cx-btn sm" @click="go('/analytics')"><HhIcon name="barChart" /> View Reports</button><button class="cx-btn sm" @click="exportCsv"><HhIcon name="download" /> Export Data</button><button class="cx-btn sm" :disabled="!campaigns.length" title="Copy the latest campaign into the wizard" @click="cloneCampaign"><HhIcon name="copy" /> Clone Campaign</button></span></div>
  </div>
</template>

<script>
import { PROPERTY_TYPES, propertyTypeOf } from './propertyTypes.js';
// Signal codes → the County Data categories the audience builder uses (same grouping as the server's COUNTY_PILLARS).
const CATEGORY_OF = { PFC: 'FC', TCERT: 'TAX', TDEED: 'TAX', ML: 'CODE', ABS: 'OWN', OOS: 'OWN', CIV: 'EVI' };
const AUD_KEY = 'hh-marketing-audience';
export default {
  name: 'MarketingClientView',
  emits: ['navigate'],
  data: () => ({ campaigns: [], channelStats: [], analytics: null, settings: null, county: null, automations: [], props: null, aud: { county: '', type: 'All property types', signals: [] }, audSaved: false, cf: { status: '', period: '' }, w: { channel: '', name: '', template: '', start: '', budget: '', consent: false }, notice: '', busy: false }),
  computed: {
    propTypes: () => PROPERTY_TYPES,
    counties() { return (this.county && this.county.registry) || []; },
    categories() { return (this.county && this.county.categories) || []; },
    // Signals on properties that fit the audience: county, property type and the chosen signal categories.
    audienceSize() {
      const cats = this.aud.signals.length ? this.aud.signals : this.categories.map(c => c.key);
      if (this.props) {
        const type = this.aud.type && this.aud.type !== 'All property types' ? this.aud.type : '';
        return this.props.filter(p => (!this.aud.county || p.county_code === this.aud.county) && (!type || propertyTypeOf(p).type === type))
          .reduce((a, p) => a + (p.events || []).filter(e => e.verification_status !== 'REJECTED' && cats.includes(CATEGORY_OF[e.pillar_code] || e.pillar_code)).length, 0);
      }
      if (this.aud.county) { const c = this.counties.find(x => x.code === this.aud.county); return c ? cats.reduce((a, k) => a + (Number((c.pillars || {})[k]) || 0), 0) : 0; }
      return this.categories.filter(c => cats.includes(c.key)).reduce((a, c) => a + (Number(c.count) || 0), 0);
    },
    audienceLabel() { const c = this.counties.find(x => x.code === this.aud.county); return (c ? c.name : 'All counties') + (this.aud.type && this.aud.type !== 'All property types' ? ' · ' + this.aud.type : '') + ' · ' + this.num(this.audienceSize) + ' records'; },
    signalGroups() {
      const g = [['Ownership & Equity', ['FC', 'TAX', 'OWN']], ['Life Events & Status', ['PRB', 'DIV', 'INH', 'EVI']], ['Property Condition & Intent', ['VAC', 'CODE', 'PERMIT']]];
      const used = g.flatMap(x => x[1]), out = g.map(([name, keys]) => ({ name, items: this.categories.filter(c => keys.includes(c.key)) })), rest = this.categories.filter(c => !used.includes(c.key));
      if (rest.length) out.push({ name: 'Other Signals', items: rest });
      return out.filter(x => x.items.length);
    },
    shownCampaigns() {
      const now = new Date(), f = this.cf, start = f.period === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : f.period === 'quarter' ? new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1) : f.period === 'year' ? new Date(now.getFullYear(), 0, 1) : null;
      return this.campaigns.filter(c => (!f.status || c.status === f.status) && (!start || new Date(c.created_at || c.start_date || c.createdAt || 0) >= start));
    },
    templateOptions() { const c = this.w.channel; return c === 'SMS' ? ['Seller intro text', 'Follow-up text', 'Offer ready text'] : c === 'Direct Mail' ? ['Yellow letter', 'Postcard – cash offer', 'Probate letter'] : ['Homeowner options – V1', 'Cash offer intro', 'Follow-up #2', 'Final notice']; },
    totalSpend() { return this.campaigns.reduce((a, c) => a + (Number(c.spend) || 0), 0); },
    totalLeads() { return this.channelStats.reduce((a, s) => a + (s.leads || 0), 0); },
    totalContracts() { return (this.funnel[3] || {}).value || 0; },
    funnel() { return (this.analytics && this.analytics.funnel) || []; },
    reachFunnel() { const r = this.analytics && this.analytics.reached; return r == null ? this.funnel : [{ label: 'Campaign Reached', value: r, t: 'Letters and postcards mailed, plus people called, texted or emailed' }, ...this.funnel]; },
    kpis() {
      const k = (this.analytics && this.analytics.kpis) || {}, q = (this.funnel[1] || {}).value || 0, rev = Number(k.totalRevenue) || 0;
      return [{ icon: 'barChart', label: 'Active Campaigns', value: this.campaigns.filter(c => c.status === 'Active').length }, { icon: 'users', label: 'Total Responses', value: this.num(this.totalLeads) },
        { icon: 'filter', label: 'Qualified Leads', value: this.num(q) }, { icon: 'handshake', label: 'Contracts', value: this.totalContracts },
        { icon: 'coins', label: 'Closed Revenue', value: this.money(rev) }, { icon: 'trendingDown', label: 'Cost Per Contract', value: this.totalContracts && this.totalSpend ? this.money(this.totalSpend / this.totalContracts) : '—' },
        { icon: 'dollar', label: 'Profit after Spend', value: this.money(rev - this.totalSpend) }];
    },
    channels() {
      const st = n => ((this.settings && this.settings.integrations) || []).find(i => i.name.includes(n)), on = n => { const s = st(n); return !!s && s.status === 'active'; };
      const leads = code => (this.channelStats.find(s => s.source_code === code) || {}).leads || 0;
      return [{ name: 'Social Media', icon: 'facebook', on: false, note: 'Meta – awaiting access' }, { name: 'Email', icon: 'mail', on: true, note: leads('EML') + ' leads' }, { name: 'SMS', icon: 'message', on: on('SMS'), note: on('SMS') ? st('SMS').statusText : 'Needs Twilio or Podio Feeds' },
        { name: 'AI Calling', icon: 'phone', on: on('smrtPhone'), note: leads('COLD') + ' leads' }, { name: 'Direct Mail', icon: 'inbox', on: true, note: 'In-house mailing' }, { name: 'Paid Ads', icon: 'target', on: false, note: 'Not connected' }, { name: 'PPC / PPL', icon: 'zap', on: leads('PPC') > 0, note: leads('PPC') + ' leads' },
        { name: 'Website / SEO', icon: 'globe', on: false, note: 'Not connected' }, { name: 'Referrals', icon: 'users', on: true, note: 'Tracked by source' }];
    },
    sequence() { return [{ i: 'target', t: 'Trigger', s: 'New lead', c: 'g' }, { i: 'mail', t: 'Send #1', s: 'Intro', c: 'b' }, { i: 'clock', t: 'Wait', s: '2 days', c: 'y' }, { i: 'mail', t: 'Send #2', s: 'Follow-up', c: 'b' }, { i: 'clock', t: 'Wait', s: '4 days', c: 'y' }, { i: 'mail', t: 'Send #3', s: 'Final', c: 'b' }, { i: 'x', t: 'Stop', s: 'On reply / opt-out', c: 'r' }]; },
    canLaunch() { return !!(this.w.channel && this.w.name.trim() && this.w.consent); }
  },
  async mounted() {
    try { const s = JSON.parse(localStorage.getItem(AUD_KEY) || 'null'); if (s) { this.aud = { ...this.aud, ...s }; if (!PROPERTY_TYPES.some(t => t.label === this.aud.type)) this.aud.type = 'All property types'; this.audSaved = true; } } catch (e) { /* ignore */ }
    const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [m, a, s, c, au, pr] = await Promise.all([J('/api/v1/marketing'), J('/api/v1/analytics'), J('/api/v1/settings'), J('/api/v1/county-data/overview'), J('/api/v1/automations'), J('/api/v1/properties?limit=2000')]);
    this.campaigns = (m && m.campaigns) || []; this.channelStats = (m && m.channelStats) || []; this.analytics = a; this.settings = s; this.county = c; this.automations = (au && au.automations) || []; this.props = pr && Array.isArray(pr.properties) ? pr.properties : null;
  },
  methods: {
    go(p) { this.$emit('navigate', p); },
    num(n) { return (Number(n) || 0).toLocaleString('en-US'); },
    money(n) { n = Number(n) || 0; return (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US'); },
    scrollWizard() { this.$refs.wizard && this.$refs.wizard.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
    saveAudience() { localStorage.setItem(AUD_KEY, JSON.stringify(this.aud)); this.audSaved = true; this.notice = 'Audience saved: ' + this.audienceLabel; },
    async launch() {
      this.busy = true; this.notice = '';
      try {
        const r = await fetch('/api/v1/marketing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: this.w.name.trim(), channel: this.w.channel, targetAudience: [this.audSaved ? this.audienceLabel : '', this.w.template ? 'Template: ' + this.w.template : '', this.w.start ? 'Starts ' + this.w.start : ''].filter(Boolean).join(' · '), budget: this.w.budget || 0 }) });
        const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
        this.campaigns = [j, ...this.campaigns]; this.notice = 'Campaign "' + j.name + '" created and marked Active.'; this.w = { channel: '', name: '', template: '', start: '', budget: '', consent: false };
      } catch (e) { this.notice = 'Not launched: ' + e.message; }
      this.busy = false;
    },
    copyUtm() {
      const c = this.campaigns[0], slug = v => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const url = location.origin + '/?utm_source=' + slug(c.channel) + '&utm_medium=campaign&utm_campaign=' + slug(c.name);
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => { this.notice = 'UTM link copied: ' + url; }, () => { this.notice = 'UTM link: ' + url; });
    },
    cloneCampaign() { const c = this.campaigns[0]; this.w = { ...this.w, channel: c.channel || '', name: c.name + ' (copy)', budget: c.budget || c.spend || '' }; this.notice = 'Copied "' + c.name + '" into the wizard. Review and launch.'; this.scrollWizard(); },
    exportCsv() {
      const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const rows = [['Name', 'Channel', 'Spend', 'Leads', 'Contracts', 'Status'], ...this.campaigns.map(c => [c.name, c.channel, c.spend, c.leads, c.contracts, c.status]), ...this.channelStats.map(s => [s.channel, s.source_code, s.spend, s.leads, s.contracts, 'Lead source'])];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'marketing.csv'; a.click();
    }
  }
};
</script>

<style scoped>
.mk-kpis { display: grid; grid-template-columns: repeat(7, 1fr); gap: 10px; }
.mk-kpi { display: flex; align-items: center; gap: 10px; padding: 12px; color: var(--cx-gold); } .mk-kpi strong { display: block; font-size: 21px; font-weight: 800; color: #fff; line-height: 1.15; } .mk-kpi span { font-size: 11.5px; color: var(--cx-sub); }
.mk-channels { display: grid; grid-template-columns: repeat(auto-fill, minmax(165px, 1fr)); gap: 8px; }
.mk-ch { display: flex; align-items: center; gap: 8px; padding: 9px 10px; border-radius: 11px; border: 1px solid var(--cx-line); background: rgba(8, 22, 46, .8); color: #8cc0ff; }
.mk-ch b { display: block; font-size: 12.5px; color: #fff; white-space: nowrap; } .mk-ch small { display: block; font-size: 10.5px; color: var(--cx-sub); white-space: nowrap; } .mk-ch > div { flex: 1; min-width: 0; overflow: hidden; } .mk-ch.off { opacity: .6; }
.mk-grid { display: grid; grid-template-columns: 290px 1fr 330px; gap: 12px; align-items: start; }
.mk-aud { display: flex; flex-direction: column; gap: 10px; } .mk-aud .cx-field span { display: flex; gap: 6px; align-items: center; font-weight: 700; color: #fff; font-size: 13px; } .mk-aud .cx-field .hh-icon { color: var(--cx-gold); }
.mk-signals { padding: 10px; border-radius: 10px; border: 1px solid var(--cx-line); display: flex; flex-direction: column; gap: 5px; } .mk-signals h5 { margin: 0 0 4px; font-size: 13px; color: #fff; display: flex; gap: 6px; align-items: center; } .mk-signals h5 .hh-icon { color: var(--cx-gold); }
.mk-signals label { display: flex; align-items: center; gap: 7px; font-size: 12.5px; color: #dbe5f5; cursor: pointer; } .mk-signals em { margin-left: auto; font-style: normal; color: var(--cx-sub); font-size: 11.5px; }
.mk-size { display: flex; gap: 12px; align-items: center; padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(233, 196, 106, .45); color: var(--cx-gold); } .mk-size small { display: block; color: var(--cx-sub); font-size: 12px; } .mk-size strong { font-size: 28px; color: #f3d27c; font-weight: 800; }
.mk-two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.mk-mid { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.mk-src td small { display: block; color: #5b6b86; font-size: 10.5px; } .mk-total td { font-weight: 800; background: #fff6dc !important; }
.mk-funnel { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
.mk-f { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 10px 6px; text-align: center; clip-path: polygon(0 0, 88% 0, 100% 50%, 88% 100%, 0 100%, 10% 50%); }
.mk-f small { font-size: 10.5px; line-height: 1.2; color: #e6eefb; } .mk-f b { font-size: 20px; color: #fff; } .mk-f em { font-style: normal; font-size: 11px; color: #e6eefb; }
.mk-f.s0, .mk-f.s1 { background: linear-gradient(180deg, #2f7fd6, #1a5aa8); } .mk-f.s2, .mk-f.s3 { background: linear-gradient(180deg, #d6a446, #a87a1c); } .mk-f.s4, .mk-f.s5, .mk-f.s6 { background: linear-gradient(180deg, #23a35a, #127a3e); }
.mk-f.s0 { clip-path: polygon(0 0, 88% 0, 100% 50%, 88% 100%, 0 100%); }
.mk-two-panels { display: grid; grid-template-columns: 1.3fr 1fr; gap: 12px; }
.mk-seq { display: grid; grid-template-columns: repeat(7, 1fr); gap: 5px; margin-bottom: 10px; }
.mk-seq span { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 2px; border-radius: 9px; border: 1px solid var(--cx-line); text-align: center; } .mk-seq b { font-size: 11px; color: #fff; } .mk-seq small { font-size: 9.5px; color: var(--cx-sub); }
.mk-seq .g { color: #5fe59b; } .mk-seq .b { color: #8cc0ff; } .mk-seq .y { color: var(--cx-gold); } .mk-seq .r { color: #ff8a85; }
.mk-wiz { display: flex; flex-direction: column; gap: 8px; border-color: rgba(233, 196, 106, .5); }
.mk-step { display: flex; gap: 10px; align-items: flex-start; padding: 10px; border-radius: 11px; background: #f7f9fd; color: #13213a; }
.mk-step > i { flex: none; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; font-style: normal; font-weight: 800; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; }
.mk-step > div { flex: 1; display: flex; flex-direction: column; gap: 5px; min-width: 0; } .mk-step b { font-size: 13.5px; color: #0c1a33; } .mk-step small { font-size: 11.5px; color: #4a5a75; }
.mk-step > .hh-icon { color: #5b6b86; } .mk-step.ok > .hh-icon { color: #1d9a55; } .mk-step.ok { box-shadow: inset 3px 0 0 #1d9a55; }
.mk-step .cx-input { background: #fff; color: #13213a; border-color: #c9d5e8; padding: 6px 8px; }
.mk-consent { display: flex; gap: 6px; font-size: 11.5px; color: #33445e; }
.mk-launch { padding: 14px; font-size: 16px; }
.mk-notice { margin: 0; padding: 8px 10px; border-radius: 9px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 12.5px; }
.mk-foot span { margin-left: auto; display: flex; gap: 8px; }
@media (max-width: 1400px) { .mk-kpis { grid-template-columns: repeat(4, 1fr); } .mk-grid { grid-template-columns: 1fr 1fr; } .mk-mid { grid-column: 1 / -1; order: 3; } }
.mk-sg h6 { margin: 6px 0 3px; font-size: 11.5px; color: #ffd76a; letter-spacing: .02em; }
.mk-cf { display: flex; gap: 6px; } .mk-cf select { height: 30px; font-size: 12px; width: auto; padding-top: 0; padding-bottom: 0; line-height: 28px; }
</style>
