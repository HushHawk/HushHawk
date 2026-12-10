<template>
  <div class="cx-page dm">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="mail" /></span>
      <div><h1>Direct Mail Command Center</h1><p>Target · Create · Print · Mail · Track · Convert · Scale</p></div>
      <div class="dm-engine"><b>The Real Estate Mail Engine</b><small>Powered by HawkAI™ + CrownKey™</small></div>
      <div class="cx-title-actions">
        <button class="cx-btn green" @click="toProduction"><HhIcon name="plus" /> New Mailing Run</button>
        <button class="cx-btn" @click="go('/direct-mail?classic=1')"><HhIcon name="layers" /> Campaign Library</button>
        <button class="cx-btn gold" @click="toProduction"><HhIcon name="printer" /> Production Queue</button>
      </div>
    </div>

    <div class="dm-kpis">
      <div v-for="k in kpis" :key="k.label" class="cx-panel dm-kpi" :class="{ hi: k.hi }"><HhIcon :name="k.icon" :size="26" /><div><span>{{ k.label }}</span><strong>{{ k.value }}</strong><small v-if="k.sub">{{ k.sub }}</small></div></div>
    </div>

    <div class="dm-flow">
      <span class="dm-flow-lead"><HhIcon name="barChart" /> Mailing Workflow</span>
      <button v-for="(s, i) in workflow" :key="s.t" class="dm-flow-step" :class="{ done: s.done }" @click="s.go ? go(s.go) : toProduction()"><HhIcon :name="s.i" :size="20" /><span><b>{{ i + 1 }} {{ s.t }}</b><small>{{ s.s }}</small></span></button>
    </div>

    <div class="dm-grid">
      <div class="cx-panel dm-list">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="target" /></span><div><h3>Target List Builder</h3><p>{{ aud ? aud.registered + ' registered properties checked' : 'Loading…' }}</p></div></div>
        <div class="cx-tabs flat"><button v-for="t in [1, 2, 3]" :key="t" :class="{ on: touch === t }" @click="touch = t">Letter {{ t }}</button></div>
        <div v-if="aud" class="dm-aud">
          <div class="dm-elig"><strong>{{ aud.eligibleCount }}</strong><span>ready to mail for <b>{{ aud.touchName }}</b><small>{{ aud.gapDays }}-day gap between letters</small></span></div>
          <h5>Data Sources (by signal)</h5>
          <ul class="dm-rows"><li v-for="(n, k) in aud.byPillar" :key="k"><HhIcon name="checkSquare" class="cx-up" />{{ pillarName(k) }}<em>{{ n }}</em></li><li v-if="!Object.keys(aud.byPillar || {}).length" class="cx-muted">No eligible properties for this letter right now.</li></ul>
          <h5>Why others are held back</h5>
          <ul class="dm-rows"><li v-for="(n, r) in aud.reasons" :key="r"><HhIcon name="info" class="cx-muted" />{{ r }}<em>{{ n }}</em></li></ul>
          <h5>Address &amp; ownership checks</h5>
          <ul class="dm-rows"><li v-for="c in aud.checks" :key="c.key"><HhIcon :name="c.failed ? 'alert' : 'checkCircle'" :class="c.failed ? 'cx-down' : 'cx-up'" />{{ c.label }}<em>{{ c.total - c.failed }}/{{ c.total }}</em></li></ul>
        </div>
        <button class="cx-btn gold block" @click="toProduction"><HhIcon name="zap" /> Build Mailing Run ({{ aud ? aud.eligibleCount : 0 }})</button>
      </div>

      <div class="dm-mid">
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="megaphone" /></span><div><h3>Campaign Center – Mailing Runs</h3></div></div>
          <div class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>Run</th><th>Letter</th><th>Pieces</th><th>Status</th><th>Scans</th><th>Responses</th><th>Created</th></tr></thead>
            <tbody><tr v-for="r in runs" :key="r.run_id"><td><b>{{ r.run_code }}</b></td><td>{{ touchName(r.touch) }}</td><td>{{ r.piece_count }}</td><td><span class="cx-chip" :class="r.status === 'MAILED' ? 'green' : r.status === 'READY' ? 'blue' : 'gray'">{{ title(r.status) }}</span></td><td>{{ r.scans }}</td><td>{{ r.responses }}</td><td>{{ day(r.created_at) }}</td></tr>
              <tr v-if="!runs.length"><td colspan="7" class="cx-muted">No mailing runs yet.</td></tr></tbody></table></div>
        </div>
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="file" /></span><div><h3>3-Letter Campaign Sequence</h3><p>The letters and envelopes uploaded for each touch.</p></div></div>
          <div class="dm-letters"><div v-for="t in touches" :key="t.touch" class="dm-letter" :class="{ ready: t.letter }">
            <div class="dm-sheet"><img src="/images/hushhawk-nexus-logo.png" alt="" /><b>{{ t.name }}</b><i></i><i></i><i class="s"></i><HhIcon name="scan" :size="20" /></div>
            <small>{{ t.letter ? t.letter.filename : 'No letter uploaded' }}</small><small>{{ t.envelope ? 'Envelope ready' : 'No envelope yet' }}</small></div></div>
          <button class="cx-btn sm" @click="toProduction"><HhIcon name="edit" /> Edit Letters &amp; Merge Fields</button>
        </div>
      </div>

      <div class="dm-right">
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="map" /></span><div><h3>Mailing Coverage</h3></div></div>
          <ul class="dm-rows big"><li v-for="p in pillars" :key="p.pillar_code + p.touch"><HhIcon name="mapPin" class="cx-gold" />{{ p.pillarName }} <small>(letter {{ p.touch }})</small><em>{{ p.pieces }}</em></li><li v-if="!pillars.length" class="cx-muted">No pieces mailed yet.</li></ul>
        </div>
        <div class="cx-panel dm-ai">
          <div class="cx-head"><img src="/icons/brand/hushhawk-emblem.svg" alt="" class="dm-emblem" /><div><h3>HawkAI™ Mail Intelligence</h3></div></div>
          <ul class="cx-list"><li><HhIcon name="check" class="cx-up" /> Picks only properties with a recorded signal</li><li><HhIcon name="check" class="cx-up" /> Skips owners already in your pipeline</li><li><HhIcon name="check" class="cx-up" /> Checks owner and mailing address first</li><li><HhIcon name="check" class="cx-up" /> Spaces letters {{ aud ? aud.gapDays : 14 }} days apart</li></ul>
          <button class="cx-btn gold sm block" @click="go('/hawkai')"><HhIcon name="sparkles" /> Ask HawkAI about this campaign</button>
        </div>
      </div>
    </div>

    <div class="dm-bottom">
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="trendingUp" /></span><div><h3>Performance by Signal</h3></div></div>
        <div class="cx-table-wrap"><table class="cx-table"><thead><tr><th>Signal</th><th>Mailed</th><th>QR Scans</th><th>Conversions</th><th>Scan rate</th></tr></thead>
          <tbody><tr v-for="(s, k) in pillarStats" :key="k"><td>{{ s.name }}</td><td>{{ s.mailed }}</td><td>{{ s.scans }}</td><td>{{ s.conversions }}</td><td>{{ s.scanRate != null ? s.scanRate + '%' : '—' }}</td></tr></tbody></table></div>
      </div>
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="link" /></span><div><h3>Response Tracking &amp; Attribution</h3></div></div>
        <div class="dm-resp"><div class="g"><HhIcon name="scan" :size="22" /><b>QR Scans</b><strong>{{ sumT('scans') }}</strong></div><div class="b"><HhIcon name="inbox" :size="22" /><b>Responses</b><strong>{{ sumT('responses') }}</strong></div><div class="p"><HhIcon name="send" :size="22" /><b>Mailed</b><strong>{{ sumT('mailed') }}</strong></div><div class="r"><HhIcon name="alert" :size="22" /><b>Returned</b><strong>{{ sumT('problems') }}</strong></div></div>
      </div>
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="workflow" /></span><div><h3>Automations &amp; Follow-Up</h3></div></div>
        <ul class="cx-list"><li><HhIcon name="checkCircle" class="cx-up" /> QR scans create a seller lead automatically</li><li><HhIcon name="checkCircle" class="cx-up" /> Next letter is offered when the gap has passed</li><li><HhIcon name="checkCircle" class="cx-up" /> Returned mail is flagged on the run</li></ul>
        <button class="cx-btn sm" @click="go('/automations')">Manage Automations <HhIcon name="arrowRight" /></button>
      </div>
    </div>

    <div ref="production" class="cx-panel dm-prod">
      <div class="cx-head"><span class="cx-ico"><HhIcon name="printer" /></span><div><h3>Production &amp; Fulfillment – In-House Mailing</h3><p>Build the run, print letters and envelopes, mark them mailed and track every piece.</p></div></div>
      <InHouseMailing />
    </div>

    <div class="dm-strip"><span><HhIcon name="crown" /> CrownKey™ Targeting</span><span><HhIcon name="sparkles" /> HawkAI™ Copy</span><span><HhIcon name="barChart" /> HawkTrack™ Attribution</span><span><HhIcon name="mail" /> USPS Ready</span><span><HhIcon name="trendingUp" /> Performance &amp; ROI</span><span><HhIcon name="layers" /> Scalable Production</span></div>
  </div>
</template>

<script>
import InHouseMailing from './InHouseMailing.vue';
const PILLARS = { ABS: 'Absentee Owner', FC: 'Foreclosure', PFC: 'Pre-Foreclosure', TAX: 'Tax Delinquency', CODE: 'Code Violation', PRB: 'Probate / Estate', VAC: 'Vacant', DIV: 'Divorce', EVI: 'Eviction', INH: 'Inherited', OWN: 'Ownership Change' };
export default {
  name: 'DirectMailClientView',
  components: { InHouseMailing },
  emits: ['navigate'],
  data: () => ({ status: null, runs: [], tracking: null, pillarStats: {}, auds: {}, touch: 1 }),
  computed: {
    aud() { return this.auds[this.touch] || null; },
    touches() { return (this.status && this.status.touches) || [1, 2, 3].map(t => ({ touch: t, name: 'Letter ' + t })); },
    pillars() { return (this.tracking && this.tracking.pillars) || []; },
    kpis() {
      const T = this.tracking || {}, mailed = this.sumT('mailed'), resp = this.sumT('responses'), scans = this.sumT('scans');
      return [{ icon: 'mail', label: 'Active Runs', value: this.runs.filter(r => r.status !== 'MAILED').length, hi: true }, { icon: 'users', label: 'Total Pieces', value: T.totalPieces || 0 },
        { icon: 'send', label: 'Mailed', value: mailed, sub: T.totalPieces ? Math.round((mailed / T.totalPieces) * 100) + '%' : '' }, { icon: 'inbox', label: 'Responses', value: resp, sub: mailed ? ((resp / mailed) * 100).toFixed(1) + '%' : '' },
        { icon: 'scan', label: 'QR Scans', value: scans }, { icon: 'alert', label: 'Returned', value: this.sumT('problems') }, { icon: 'file', label: 'Letters Ready', value: this.touches.filter(t => t.letter).length + ' / 3' }];
    },
    workflow() {
      const t = this.touches;
      return [{ i: 'users', t: 'Build List', s: 'Target & filter', done: !!(this.aud && this.aud.registered) }, { i: 'file', t: 'Create Letters', s: 'Templates', done: t.some(x => x.letter) },
        { i: 'printer', t: 'Print & Prep', s: 'Letters + envelopes', done: this.runs.length > 0 }, { i: 'send', t: 'Mail', s: 'USPS / in-house', done: this.runs.some(r => r.status === 'MAILED') },
        { i: 'target', t: 'Track Responses', s: 'QR · calls · texts', done: this.sumT('scans') > 0 }, { i: 'handshake', t: 'Convert & Close', s: 'Leads → contracts', go: '/seller-leads' }];
    }
  },
  watch: { touch: { handler(t) { if (!this.auds[t]) this.loadAud(t); } } },
  async mounted() {
    const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [s, r, t, p] = await Promise.all([J('/api/v1/direct-mail/inhouse/status'), J('/api/v1/direct-mail/inhouse/runs'), J('/api/v1/direct-mail/inhouse/tracking'), J('/api/v1/direct-mail/stats-by-pillar')]);
    this.status = s; this.runs = (r && r.runs) || []; this.tracking = t; this.pillarStats = (p && p.stats) || {};
    this.loadAud(1);
  },
  methods: {
    async loadAud(t) { const r = await fetch('/api/v1/direct-mail/inhouse/audience?touch=' + t).then(x => (x.ok ? x.json() : null)).catch(() => null); if (r) this.auds = { ...this.auds, [t]: r }; },
    go(p) { this.$emit('navigate', p); },
    toProduction() { this.$refs.production && this.$refs.production.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
    sumT(k) { return ((this.tracking && this.tracking.touches) || []).reduce((a, t) => a + (Number(t[k]) || 0), 0); },
    pillarName(k) { return PILLARS[k] || k; },
    touchName(t) { const x = this.touches.find(y => y.touch === t); return x ? x.name : 'Letter ' + t; },
    title(s) { return String(s || '').charAt(0) + String(s || '').slice(1).toLowerCase(); },
    day(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
  }
};
</script>

<style scoped>
.dm-engine { padding-left: 18px; border-left: 1px solid rgba(233, 196, 106, .5); } .dm-engine b { display: block; font-size: 17px; color: #fff; font-weight: 600; } .dm-engine small { color: var(--cx-sub); font-size: 12.5px; }
.dm-kpis { display: grid; grid-template-columns: repeat(7, 1fr); gap: 10px; }
.dm-kpi { display: flex; align-items: center; gap: 10px; padding: 12px; color: var(--cx-gold); } .dm-kpi span { display: block; font-size: 12px; color: var(--cx-sub); } .dm-kpi strong { font-size: 22px; font-weight: 800; color: #fff; margin-right: 6px; } .dm-kpi small { color: #5fe59b; font-weight: 700; font-size: 12px; }
.dm-kpi.hi { border-color: rgba(233, 196, 106, .7); }
.dm-flow { display: grid; grid-template-columns: auto repeat(6, 1fr); gap: 6px; }
.dm-flow-lead { display: flex; align-items: center; gap: 8px; padding: 0 16px; border-radius: 12px; font-weight: 800; color: #1b1408; background: linear-gradient(180deg, #f3d27c, #d6a446); }
.dm-flow-step { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 12px; border: 1px solid var(--cx-line); background: rgba(8, 22, 46, .85); color: var(--cx-gold); cursor: pointer; text-align: left; clip-path: polygon(0 0, 93% 0, 100% 50%, 93% 100%, 0 100%); }
.dm-flow-step b { display: block; font-size: 13px; color: #fff; } .dm-flow-step small { font-size: 11px; color: var(--cx-sub); } .dm-flow-step.done { background: linear-gradient(180deg, rgba(29, 154, 85, .35), rgba(8, 22, 46, .85)); }
.dm-grid { display: grid; grid-template-columns: 300px 1fr 330px; gap: 12px; align-items: start; }
.dm-list { display: flex; flex-direction: column; gap: 10px; }
.dm-aud h5 { margin: 8px 0 4px; font-size: 12.5px; color: #fff; }
.dm-elig { display: flex; gap: 12px; align-items: center; padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(233, 196, 106, .45); } .dm-elig strong { font-size: 32px; color: #f3d27c; } .dm-elig span { font-size: 12.5px; color: #dbe5f5; } .dm-elig small { display: block; color: var(--cx-sub); }
.dm-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; } .dm-rows li { display: flex; gap: 7px; align-items: center; font-size: 12.5px; color: #dbe5f5; }
.dm-rows em { margin-left: auto; font-style: normal; font-weight: 700; padding: 1px 8px; border-radius: 99px; background: rgba(110, 170, 240, .15); color: #cfe2ff; font-size: 11.5px; } .dm-rows small { color: var(--cx-sub); } .dm-rows.big li { font-size: 13.5px; }
.dm-mid, .dm-right { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.dm-letters { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 10px; }
.dm-letter { display: flex; flex-direction: column; gap: 3px; } .dm-letter small { font-size: 11px; color: var(--cx-sub); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dm-sheet { position: relative; display: flex; flex-direction: column; gap: 6px; padding: 12px; height: 140px; border-radius: 8px; background: #fff; color: #0c1a33; box-shadow: 0 8px 18px -10px rgba(0, 0, 0, .8); opacity: .55; }
.dm-letter.ready .dm-sheet { opacity: 1; } .dm-sheet img { width: 90px; padding: 4px; border-radius: 4px; background: #0a1a36; } .dm-sheet b { font-family: 'Playfair Display', Georgia, serif; font-size: 14px; }
.dm-sheet i { display: block; height: 5px; border-radius: 3px; background: #dfe6f1; } .dm-sheet i.s { width: 60%; } .dm-sheet .hh-icon { position: absolute; right: 10px; bottom: 10px; color: #0c1a33; }
.dm-ai .dm-emblem { width: 40px; height: 40px; } .dm-ai .cx-list li { font-size: 12.5px; } .dm-ai .cx-btn { margin-top: 10px; }
.dm-bottom { display: grid; grid-template-columns: 1.3fr 1fr 1fr; gap: 12px; }
.dm-resp { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.dm-resp > div { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 12px 6px; border-radius: 12px; border: 1px solid var(--cx-line); } .dm-resp b { font-size: 12px; color: #fff; } .dm-resp strong { font-size: 22px; color: #fff; }
.dm-resp .g { color: #5fe59b; border-color: rgba(47, 212, 122, .5); } .dm-resp .b { color: #8cc0ff; border-color: rgba(70, 150, 240, .5); } .dm-resp .p { color: #c3a8ff; border-color: rgba(150, 110, 240, .5); } .dm-resp .r { color: #ff8a85; border-color: rgba(239, 83, 80, .5); }
.dm-prod { padding-bottom: 6px; }
.dm-strip { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px; padding: 10px 16px; border-radius: 12px; border: 1px solid rgba(233, 196, 106, .4); font-size: 13px; color: #dbe5f5; } .dm-strip span { display: flex; gap: 6px; align-items: center; } .dm-strip .hh-icon { color: var(--cx-gold); }
@media (max-width: 1400px) { .dm-kpis { grid-template-columns: repeat(4, 1fr); } .dm-flow { grid-template-columns: repeat(3, 1fr); } .dm-flow-lead { display: none; } .dm-grid { grid-template-columns: 1fr 1fr; } .dm-bottom { grid-template-columns: 1fr; } }
</style>
