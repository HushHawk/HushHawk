<template>
  <div class="cx-page au">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="settings" /></span>
      <div><h1>Automations Command Center</h1><p>Automate lead flow · data collection · outreach · tasks · contracts · closings</p></div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="newFlow()"><HhIcon name="plus" /> New Automation</button>
        <button class="cx-btn" @click="scrollTo('builder')"><HhIcon name="workflow" /> Workflow Builder</button>
        <button class="cx-btn" @click="go('/automations?classic=1')"><HhIcon name="book" /> Automation Library</button>
      </div>
    </div>

    <div class="au-kpis">
      <div v-for="k in kpis" :key="k.l" class="cx-panel au-kpi" :class="k.c"><HhIcon :name="k.i" :size="28" /><div><span>{{ k.l }}</span><strong>{{ k.v }}</strong><small v-if="k.s">{{ k.s }}</small></div></div>
    </div>

    <div class="au-row1">
      <div class="cx-panel"><div class="cx-head"><span class="cx-ico"><HhIcon name="target" /></span><div><h3>Automation Pipeline <small class="cx-muted">(end-to-end deal flow)</small></h3></div></div>
        <div class="au-pipe"><span v-for="(p, i) in pipe" :key="p.t" :class="p.c"><HhIcon :name="p.i" :size="22" /><b>{{ i + 1 }} {{ p.t }}</b><small>{{ p.s }}</small></span></div></div>
      <div class="cx-panel au-hawk"><img src="/icons/brand/hushhawk-emblem.svg" alt="" /><div><h3>HawkAI™ <em>Automation Intelligence</em></h3>
        <ul class="cx-list"><li><HhIcon name="checkCircle" class="cx-up" /> Watches BatchLeads &amp; Podio for new leads</li><li><HhIcon name="checkCircle" class="cx-up" /> Creates alerts and follow-up tasks</li><li><HhIcon name="checkCircle" class="cx-up" /> Logs every run for review</li></ul></div></div>
    </div>

    <div class="au-grid">
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="layers" /></span><div><h3>Automation Workflows ({{ rules.length }})</h3></div></div>
        <div class="cx-tabs flat au-cats"><button v-for="c in cats" :key="c.k" :class="{ on: cat === c.k }" @click="cat = c.k">{{ c.l }} ({{ c.n }})</button></div>
        <div class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>Workflow</th><th>Status</th><th>Last Run</th><th>Runs</th><th></th></tr></thead>
          <tbody><tr v-for="r in shownRules" :key="r.rule_id" :class="{ on: edit && edit.rule_id === r.rule_id }"><td><div class="au-wf"><HhIcon :name="trigIcon(r.trigger_code)" /><div><b>{{ r.name }}</b><small>{{ triggers[r.trigger_code] || r.trigger_code }} → {{ actions[r.action_code] || r.action_code }}</small></div></div></td>
            <td><label class="au-switch"><input type="checkbox" :checked="r.enabled" :disabled="busy" @change="toggle(r)" /><i></i></label><span class="cx-chip" :class="r.enabled ? 'green' : 'gray'">{{ r.enabled ? 'Active' : 'Paused' }}</span></td>
            <td class="au-small">{{ r.last_run ? dt(r.last_run) : 'Never' }}</td><td><b>{{ r.runs_count || 0 }}</b></td>
            <td class="au-acts"><button class="cx-btn sm" title="Edit in builder" @click="load2(r)"><HhIcon name="edit" /></button><button v-if="r.trigger_code === 'manual'" class="cx-btn sm green" :disabled="busy" title="Run now" @click="runNow(r)"><HhIcon name="play" /></button><button class="cx-btn sm" :disabled="busy" title="Archive" @click="archive(r)"><HhIcon name="archive" /></button></td></tr>
            <tr v-if="!shownRules.length"><td colspan="5" class="cx-muted">No workflows here.</td></tr></tbody></table></div>
      </div>

      <div ref="builder" class="cx-panel au-builder">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="workflow" /></span><div><h3>Workflow Builder</h3><p>{{ edit && edit.rule_id ? 'Editing: ' + edit.name : 'New workflow' }}</p></div></div>
        <div class="au-flow">
          <div class="au-node trig"><small>TRIGGER</small><select v-model="f.trigger_code"><option v-for="(l, k) in triggers" :key="k" :value="k">{{ l }}</option></select></div>
          <i class="au-arrow"><HhIcon name="chevronDown" /></i>
          <div class="au-node cond"><small>CONDITION</small><span>{{ f.trigger_code === 'manual' ? 'Runs when you press Run' : 'Every new lead saved' }}</span></div>
          <i class="au-arrow"><HhIcon name="chevronDown" /></i>
          <div class="au-node act"><small>ACTION</small><select v-model="f.action_code"><option v-for="(l, k) in actions" :key="k" :value="k">{{ l }}</option></select><input v-model="f.action_text" placeholder="What the alert or task should say" /></div>
        </div>
        <label class="cx-field">Workflow name<input v-model="f.name" placeholder="e.g. BatchLeads lead → call task" /></label>
        <label class="cx-field">Description<input v-model="f.description" placeholder="Optional" /></label>
        <div class="au-btns"><button class="cx-btn" @click="newFlow()"><HhIcon name="plus" /> Clear</button><button class="cx-btn gold" :disabled="!f.name.trim() || busy" @click="save"><HhIcon name="checkCircle" /> {{ edit && edit.rule_id ? 'Save Changes' : 'Activate Workflow' }}</button></div>
        <p v-if="notice" class="au-notice">{{ notice }}</p>
      </div>

      <div class="au-side">
        <div class="cx-panel"><div class="cx-head"><span class="cx-ico"><HhIcon name="zap" /></span><div><h3>Automation Triggers</h3><p>Quick add</p></div></div>
          <div class="au-trigs"><button v-for="t in quick" :key="t.l" :disabled="!t.k" :title="t.k ? 'Start a workflow with this trigger' : 'Needs this data source connected first'" @click="newFlow(t.k)"><HhIcon :name="t.i" :size="20" /><span>{{ t.l }}</span></button></div></div>
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="calendar" /></span><div><h3>Schedules &amp; Controls</h3></div></div>
          <ul class="au-ctl"><li><HhIcon name="calendar" /> County scan: every 12 hours <span class="cx-chip green">Active</span></li><li><HhIcon name="refresh" /> Lead triggers: real time <span class="cx-chip green">Active</span></li><li><HhIcon name="pen" /> Paused workflows <b>{{ rules.filter(r => !r.enabled).length }}</b></li></ul></div>
      </div>
    </div>

    <div class="au-bottom">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="list" /></span><div><h3>Recent Automation Activity</h3></div></div>
        <div class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>Time</th><th>Workflow</th><th>Result</th><th>Duration</th></tr></thead>
          <tbody><tr v-for="r in runs.slice(0, 5)" :key="r.run_id"><td class="au-small">{{ dt(r.created_at) }}</td><td>{{ r.rule_name }}</td><td><span class="cx-chip" :class="r.status === 'succeeded' ? 'green' : 'red'"><HhIcon :name="r.status === 'succeeded' ? 'checkCircle' : 'alert'" /> {{ r.status === 'succeeded' ? 'Completed' : 'Failed' }}</span></td><td>{{ r.duration_ms }} ms</td></tr>
            <tr v-if="!runs.length"><td colspan="4" class="cx-muted">No runs yet.</td></tr></tbody></table></div></div>
      <div class="cx-panel au-perf"><div class="cx-head"><span class="cx-ico"><HhIcon name="barChart" /></span><div><h3>Performance</h3></div></div>
        <div class="au-ring" :style="{ '--p': rate }"><strong>{{ rate }}%</strong><small>Success rate</small></div>
        <dl><dt><HhIcon name="activity" /> Total runs</dt><dd>{{ runs.length }}</dd><dt><HhIcon name="checkCircle" class="cx-up" /> Successful</dt><dd>{{ ok }}</dd><dt><HhIcon name="alert" class="cx-down" /> Failed</dt><dd>{{ runs.length - ok }}</dd></dl></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="sparkles" /></span><div><h3>HawkAI™ Recommendations</h3></div></div>
        <ul class="cx-list"><li v-for="r in recs" :key="r"><HhIcon name="checkCircle" class="cx-up" /> {{ r }}</li></ul></div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'AutomationsClientView',
  emits: ['navigate'],
  data: () => ({ rules: [], runs: [], triggers: {}, actions: {}, cat: 'all', edit: null, f: { name: '', description: '', trigger_code: 'manual', action_code: 'task', action_text: '' }, notice: '', busy: false }),
  computed: {
    ok() { return this.runs.filter(r => r.status === 'succeeded').length; },
    rate() { return this.runs.length ? Math.round((this.ok / this.runs.length) * 100) : 100; },
    kpis() { const sec = this.runs.reduce((a, r) => a + (r.duration_ms || 0), 0); return [{ l: 'Active Automations', v: this.rules.filter(r => r.enabled).length, i: 'play', c: 'hi' }, { l: 'Recent Runs', v: this.runs.length, i: 'layers' }, { l: 'Successful', v: this.ok, i: 'checkCircle', c: 'g', s: this.rate + '%' }, { l: 'Failed', v: this.runs.length - this.ok, i: 'x', c: 'r' }, { l: 'Paused', v: this.rules.filter(r => !r.enabled).length, i: 'alert' }, { l: 'Avg Run Time', v: this.runs.length ? Math.round(sec / this.runs.length) + ' ms' : '—', i: 'clock' }]; },
    pipe() { return [{ t: 'Source', s: 'County / data', i: 'database', c: 'b' }, { t: 'Enrich', s: 'Skip / match', i: 'users', c: 'b' }, { t: 'Qualify', s: 'AI score', i: 'barChart', c: 'b' }, { t: 'Outreach', s: 'Multi-channel', i: 'send', c: 'y' }, { t: 'Follow-Up', s: 'Sequences', i: 'refresh', c: 'y' }, { t: 'Convert', s: 'Deal / contract', i: 'file', c: 'g' }, { t: 'Close', s: 'Tasks / docs', i: 'handshake', c: 'g' }]; },
    cats() { const R = this.rules; return [{ k: 'all', l: 'All', n: R.length }, { k: 'lead', l: 'Lead intake', n: R.filter(r => r.trigger_code !== 'manual').length }, { k: 'manual', l: 'Manual', n: R.filter(r => r.trigger_code === 'manual').length }, { k: 'task', l: 'Creates tasks', n: R.filter(r => r.action_code === 'task').length }]; },
    shownRules() { const c = this.cat; return this.rules.filter(r => c === 'all' || (c === 'lead' ? r.trigger_code !== 'manual' : c === 'manual' ? r.trigger_code === 'manual' : r.action_code === c)); },
    quick() { const has = k => (k in this.triggers ? k : null); return [{ l: 'BatchLeads Lead', i: 'database', k: has('batchleads_lead') }, { l: 'Podio Lead', i: 'inbox', k: has('podio_lead') }, { l: 'Manual Run', i: 'play', k: has('manual') }, { l: 'County Record', i: 'landmark', k: null }, { l: 'Code Violation', i: 'alert', k: null }, { l: 'Foreclosure', i: 'gavel', k: null }, { l: 'Tax Delinquency', i: 'receipt', k: null }, { l: 'Probate', i: 'users', k: null }, { l: 'Owner Inactivity', i: 'clock', k: null }]; },
    recs() {
      const out = [], R = this.rules;
      if (!R.some(r => r.trigger_code === 'batchleads_lead' && r.action_code === 'task')) out.push('Add a follow-up task when a BatchLeads lead arrives, so nobody is missed.');
      if (R.some(r => !r.enabled)) out.push(R.filter(r => !r.enabled).length + ' workflow(s) are paused – turn them back on or archive them.');
      if (this.runs.some(r => r.status !== 'succeeded')) out.push('Check the failed runs below and fix the workflow before the next lead arrives.');
      if (!out.length) out.push('All workflows are running cleanly. Next: add county-record triggers once the county feeds are connected.');
      return out;
    }
  },
  async mounted() { await this.load(); },
  methods: {
    async load() { const r = await fetch('/api/v1/automations').then(x => (x.ok ? x.json() : null)).catch(() => null); if (!r) return; this.rules = r.automations || []; this.runs = r.runs || []; this.triggers = r.triggers || {}; this.actions = r.actions || {}; },
    go(p) { this.$emit('navigate', p); },
    scrollTo(ref) { this.$refs[ref] && this.$refs[ref].scrollIntoView({ behavior: 'smooth', block: 'center' }); },
    trigIcon(t) { return t === 'batchleads_lead' ? 'database' : t === 'podio_lead' ? 'inbox' : 'play'; },
    dt(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); },
    newFlow(trigger) { this.edit = null; this.f = { name: '', description: '', trigger_code: trigger || 'manual', action_code: 'task', action_text: '' }; this.notice = ''; this.scrollTo('builder'); },
    load2(r) { this.edit = r; this.f = { name: r.name, description: r.description || '', trigger_code: r.trigger_code, action_code: r.action_code, action_text: r.action_text || '' }; this.notice = ''; this.scrollTo('builder'); },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { await fn(); this.notice = ok; await this.load(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    save() { const e = this.edit; this.run(() => (e && e.rule_id ? this.call('/api/v1/automations/' + e.rule_id, 'PATCH', this.f) : this.call('/api/v1/automations', 'POST', { ...this.f, enabled: true })), e && e.rule_id ? 'Workflow saved.' : 'Workflow activated.'); },
    toggle(r) { this.run(() => this.call('/api/v1/automations/' + r.rule_id, 'PATCH', { enabled: !r.enabled }), r.name + (r.enabled ? ' paused.' : ' turned on.')); },
    runNow(r) { if (!window.confirm('Run "' + r.name + '" now?')) return; this.run(() => this.call('/api/v1/automations/' + r.rule_id + '/execute', 'POST', {}), r.name + ' ran.'); },
    archive(r) { if (!window.confirm('Archive "' + r.name + '"? It stops running and leaves the list.')) return; this.run(() => this.call('/api/v1/automations/' + r.rule_id, 'DELETE'), r.name + ' archived.'); }
  }
};
</script>

<style scoped>
.au-kpis { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
.au-kpi { display: flex; align-items: center; gap: 12px; padding: 12px 14px; color: var(--cx-gold); } .au-kpi span { display: block; font-size: 13px; font-weight: 700; color: #fff; } .au-kpi strong { font-size: 26px; font-weight: 800; color: #fff; line-height: 1.1; } .au-kpi small { margin-left: 6px; color: #5fe59b; font-weight: 700; }
.au-kpi.hi { border-color: #e9c46a; } .au-kpi.g .hh-icon { color: #5fe59b; } .au-kpi.r .hh-icon { color: #ff6b66; }
.au-row1 { display: grid; grid-template-columns: 1fr 380px; gap: 12px; }
.au-pipe { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
.au-pipe span { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 6px; text-align: center; clip-path: polygon(0 0, 90% 0, 100% 50%, 90% 100%, 0 100%, 8% 50%); } .au-pipe span:first-child { clip-path: polygon(0 0, 90% 0, 100% 50%, 90% 100%, 0 100%); }
.au-pipe b { font-size: 13px; color: #fff; } .au-pipe small { font-size: 10.5px; color: #e6eefb; } .au-pipe .hh-icon { color: #fff; }
.au-pipe .b { background: linear-gradient(180deg, #2f7fd6, #1a5aa8); } .au-pipe .y { background: linear-gradient(180deg, #d6a446, #a87a1c); } .au-pipe .g { background: linear-gradient(180deg, #23a35a, #127a3e); }
.au-hawk { display: flex; gap: 14px; align-items: center; border-color: rgba(233, 196, 106, .55); } .au-hawk img { width: 74px; height: 74px; } .au-hawk h3 { margin: 0 0 6px; font-family: 'Playfair Display', Georgia, serif; font-size: 20px; color: #fff; } .au-hawk em { font-style: normal; color: var(--cx-gold); font-size: 15px; } .au-hawk .cx-list li { font-size: 12.5px; }
.au-grid { display: grid; grid-template-columns: 1.2fr 1fr 300px; gap: 12px; align-items: start; }
.au-cats { margin-bottom: 8px; } .au-cats button { padding: 5px 10px; font-size: 12px; }
.au-wf { display: flex; gap: 8px; align-items: center; } .au-wf > .hh-icon { color: #b8861b; font-size: 18px; } .au-wf b { display: block; font-size: 13px; color: #0c1a33; } .au-wf small { font-size: 11px; color: #5b6b86; }
.au-switch { position: relative; display: inline-block; width: 34px; height: 18px; vertical-align: middle; margin-right: 6px; } .au-switch input { opacity: 0; width: 0; height: 0; }
.au-switch i { position: absolute; inset: 0; border-radius: 99px; background: #c9d5e8; cursor: pointer; transition: background .15s; } .au-switch i::after { content: ''; position: absolute; left: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: transform .15s; }
.au-switch input:checked + i { background: #1d9a55; } .au-switch input:checked + i::after { transform: translateX(16px); }
.au-small { font-size: 12px; white-space: nowrap; } .au-acts { display: flex; gap: 4px; }
.au-builder { display: flex; flex-direction: column; gap: 10px; background: radial-gradient(circle at 1px 1px, rgba(255, 255, 255, .06) 1px, transparent 0) 0 0 / 18px 18px, linear-gradient(180deg, rgba(12, 28, 58, .97), rgba(6, 15, 34, .98)); }
.au-flow { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.au-node { width: 82%; display: flex; flex-direction: column; gap: 5px; padding: 10px 12px; border-radius: 10px; text-align: center; } .au-node small { font-size: 10.5px; font-weight: 800; letter-spacing: .08em; } .au-node span { font-size: 13px; }
.au-node select, .au-node input { width: 100%; box-sizing: border-box; padding: 6px 8px; border-radius: 7px; border: 1px solid rgba(255, 255, 255, .35); background: rgba(0, 0, 0, .25); color: #fff; font: 600 12.5px 'Plus Jakarta Sans', sans-serif; } .au-node option { color: #111; }
.au-node.trig { background: linear-gradient(180deg, #23a35a, #127a3e); color: #fff; } .au-node.cond { width: 60%; background: linear-gradient(180deg, #7d55d8, #5534ab); color: #fff; transform: none; } .au-node.act { background: linear-gradient(180deg, #2f7fd6, #1a5aa8); color: #fff; }
.au-arrow { color: var(--cx-gold); }
.au-btns { display: grid; grid-template-columns: 1fr 2fr; gap: 8px; }
.au-notice { margin: 0; padding: 8px 10px; border-radius: 9px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 12.5px; }
.au-side { display: flex; flex-direction: column; gap: 12px; }
.au-trigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.au-trigs button { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 10px 4px; border-radius: 10px; border: 1px solid #d6e0ee; background: #f7f9fd; color: #b8861b; cursor: pointer; } .au-trigs span { font: 700 11px 'Plus Jakarta Sans', sans-serif; color: #0c1a33; text-align: center; }
.au-trigs button:disabled { opacity: .45; cursor: not-allowed; } .au-trigs button:not(:disabled):hover { border-color: #e9c46a; }
.au-ctl { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; } .au-ctl li { display: flex; gap: 8px; align-items: center; font-size: 12.5px; color: #13213a; } .au-ctl .cx-chip, .au-ctl b { margin-left: auto; } .au-ctl .hh-icon { color: #1d5ead; }
.au-bottom { display: grid; grid-template-columns: 1.2fr .9fr 1.2fr; gap: 12px; }
.au-perf { display: grid; grid-template-columns: auto 1fr; gap: 12px; align-items: center; } .au-perf .cx-head { grid-column: 1 / -1; margin: 0; }
.au-ring { width: 120px; height: 120px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; background: radial-gradient(closest-side, #0b1c38 76%, transparent 78% 100%), conic-gradient(#2fd47a calc(var(--p) * 1%), rgba(255, 255, 255, .1) 0); }
.au-ring strong { font-size: 26px; color: #fff; } .au-ring small { font-size: 11px; color: var(--cx-sub); }
.au-perf dl { display: grid; grid-template-columns: 1fr auto; gap: 8px 10px; margin: 0; font-size: 13px; color: #dbe5f5; } .au-perf dt { display: flex; gap: 6px; align-items: center; } .au-perf dd { margin: 0; font-weight: 800; color: #fff; }
@media (max-width: 1700px) { .au-grid { grid-template-columns: 1fr 1fr; } .au-side { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; } .au-kpis { grid-template-columns: repeat(3, 1fr); } .au-row1 { grid-template-columns: 1fr; } .au-bottom { grid-template-columns: 1fr 1fr; } }
</style>
