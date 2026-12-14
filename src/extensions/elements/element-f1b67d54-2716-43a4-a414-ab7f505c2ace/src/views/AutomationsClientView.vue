<template>
  <div class="cx-page au">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="settings" /></span>
      <div><h1>Automations Command Center</h1><p>Automate lead flow · data collection · outreach · tasks · contracts · closings</p></div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="newFlow()"><HhIcon name="plus" /> New Automation</button>
        <button class="cx-btn" @click="scrollTo('trigs')"><HhIcon name="list" /> Templates</button><button class="cx-btn" @click="scrollTo('builder')"><HhIcon name="workflow" /> Workflow Builder</button>
        <button class="cx-btn" @click="go('/automations?classic=1')"><HhIcon name="book" /> Automation Library</button>
      </div>
    </div>

    <div class="au-kpis">
      <div v-for="k in kpis" :key="k.l" class="cx-panel au-kpi" :class="k.c"><HhIcon :name="k.i" :size="28" /><div><span>{{ k.l }}</span><strong>{{ k.v }}</strong><small v-if="k.s">{{ k.s }}</small></div></div>
    </div>

    <div class="au-row1">
      <div class="cx-panel"><div class="cx-head"><span class="cx-ico"><HhIcon name="target" /></span><div><h3>Automation Pipeline <small class="cx-muted">(end-to-end deal flow)</small></h3></div></div>
        <div class="au-pipe"><span v-for="(p, i) in pipe" :key="p.t" :class="p.c"><HhIcon :name="p.i" :size="22" /><b>{{ i + 1 }} {{ p.t }}</b><small>{{ p.s }}</small></span></div></div>
      <div class="cx-panel au-hawk"><img src="/images/brand/hushhawk-mark.png" alt="" /><div><h3>HawkAI™ <em>Automation Intelligence</em></h3>
        <ul class="cx-list"><li><HhIcon name="checkCircle" class="cx-up" /> Watches BatchLeads &amp; Podio for new leads</li><li><HhIcon name="checkCircle" class="cx-up" /> Creates alerts and follow-up tasks</li><li><HhIcon name="checkCircle" class="cx-up" /> Logs every run for review</li></ul>
        <button class="cx-btn gold sm" :title="suggested ? 'Fill the builder with: ' + suggested.name : 'All suggested workflows already exist'" :disabled="!suggested" @click="autoCreate"><HhIcon name="sparkles" /> Auto-Create Workflow</button></div></div>
    </div>

    <div class="au-grid">
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="layers" /></span><div><h3>Automation Workflows ({{ rules.length }})</h3></div><div class="cx-head-right"><label class="au-search"><HhIcon name="search" /><input v-model="q" placeholder="Search workflows" /></label></div></div>
        <div class="cx-tabs flat au-cats"><button v-for="c in cats" :key="c.k" :class="{ on: cat === c.k }" @click="cat = c.k">{{ c.l }} ({{ c.n }})</button></div>
        <div class="cx-table-wrap"><table class="cx-table light au-wt"><colgroup><col><col style="width:108px"><col style="width:84px"><col style="width:48px"><col style="width:112px"></colgroup><thead><tr><th>Workflow</th><th>Status</th><th>Last Run</th><th>Runs (30d)</th><th></th></tr></thead>
          <tbody><tr v-for="r in shownRules" :key="r.rule_id" :class="{ on: edit && edit.rule_id === r.rule_id }"><td><div class="au-wf"><HhIcon :name="trigIcon(r.trigger_code)" /><div><b>{{ r.name }}</b><small>{{ triggers[r.trigger_code] || r.trigger_code }} → {{ actions[r.action_code] || r.action_code }}{{ (r.steps || []).length ? ' + ' + r.steps.length + ' more' : '' }}{{ r.condition ? ' · Yes/No' : '' }}</small></div></div></td>
            <td><label class="au-switch"><input type="checkbox" :checked="r.enabled" :disabled="busy" @change="toggle(r)" /><i></i></label><span class="cx-chip" :class="r.enabled ? 'green' : 'gray'">{{ r.enabled ? 'Active' : 'Paused' }}</span></td>
            <td class="au-small">{{ r.last_run ? dt(r.last_run) : 'Never' }}</td><td><b>{{ r.runs_count || 0 }}</b></td>
            <td class="au-acts"><button class="cx-btn sm" title="Edit in builder" @click="load2(r)"><HhIcon name="edit" /></button><button v-if="r.trigger_code === 'manual'" class="cx-btn sm green" :disabled="busy" title="Run now" @click="runNow(r)"><HhIcon name="play" /></button><button class="cx-btn sm" :disabled="busy" title="Archive" @click="archive(r)"><HhIcon name="archive" /></button></td></tr>
            <tr v-if="!shownRules.length"><td colspan="5" class="cx-muted">No workflows here.</td></tr></tbody></table></div>
        <button class="cx-btn sm au-all" @click="go('/automations?classic=1')">View All Workflows <HhIcon name="arrowRight" /></button>
      </div>

      <div ref="builder" class="cx-panel au-builder">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="workflow" /></span><div><h3>Workflow Builder</h3><p>{{ edit && edit.rule_id ? 'Editing: ' + edit.name : 'New workflow' }}</p></div></div>
        <div class="au-flow">
          <div class="au-node trig"><small>TRIGGER</small><select v-model="f.trigger_code"><option v-for="(l, k) in triggers" :key="k" :value="k">{{ l }}</option></select></div>
          <i class="au-arrow"><HhIcon name="chevronDown" /></i>
          <div class="au-node cond"><small>CONDITION</small><span>{{ f.trigger_code === 'manual' ? 'Runs when you press Run' : f.trigger_code === 'owner_inactive' ? 'Open seller leads with no call, text or email for ' + controls.inactiveDays + ' days' + (controls.inactiveNow != null ? ' (' + controls.inactiveNow + ' match now; checked every 6 hours)' : '') : /^(county_signal|signal_)/.test(f.trigger_code) ? 'Every new county record of this type' : 'Every new lead saved' }}</span>
            <template v-if="f.trigger_code !== 'manual'">
              <div v-if="f.condition" class="au-cond"><select v-model="f.condition.field" @change="f.condition.op = Object.keys(opsOf(f.condition.field))[0]; f.condition.value = ''"><option v-for="(d, k) in fields" :key="k" :value="k">{{ d[0] }}</option></select><select v-model="f.condition.op"><option v-for="(l, k) in opsOf(f.condition.field)" :key="k" :value="k">{{ l }}</option></select><input v-if="kindOf(f.condition.field) !== 'yesno'" v-model="f.condition.value" :inputmode="kindOf(f.condition.field) === 'number' ? 'decimal' : 'text'" placeholder="Value" /><button class="cx-btn sm" title="Remove the condition" @click="f.condition = null; f.else_steps = []"><HhIcon name="x" /></button></div>
              <button v-else class="cx-btn sm" @click="f.condition = { field: 'county', op: 'is', value: '' }"><HhIcon name="plus" /> Add Yes / No condition</button></template></div>
          <div class="au-branches" :class="{ split: f.condition }">
            <div class="au-branch yes"><i class="au-arrow"><em v-if="f.condition">YES</em><HhIcon name="chevronDown" /></i>
              <div class="au-node act"><small>ACTION 1</small><select v-model="f.action_code"><option v-for="(l, k) in actions" :key="k" :value="k">{{ l }}</option></select><input v-model="f.action_text" maxlength="180" placeholder="What the alert or task should say" /></div>
              <template v-for="(st, i) in f.steps" :key="'y' + i"><i class="au-arrow"><HhIcon name="chevronDown" /></i><div class="au-node act"><small>ACTION {{ i + 2 }}<button title="Remove this step" @click="f.steps.splice(i, 1)"><HhIcon name="x" :size="12" /></button></small><select v-model="st.action"><option v-for="(l, k) in actions" :key="k" :value="k">{{ l }}</option></select><input v-model="st.text" maxlength="180" placeholder="What the alert or task should say" /><label v-if="st.action === 'task'">Due in <input v-model.number="st.days" type="number" min="0" max="90" /> days</label></div></template>
              <button v-if="f.steps.length < maxSteps" class="cx-btn sm au-add" @click="f.steps.push({ action: 'task', text: '', days: 1 })"><HhIcon name="plus" /> Add step</button></div>
            <div v-if="f.condition" class="au-branch no"><i class="au-arrow"><em>NO</em><HhIcon name="chevronDown" /></i>
              <p v-if="!f.else_steps.length" class="au-stop">Stop. Nothing is created.</p>
              <template v-for="(st, i) in f.else_steps" :key="'n' + i"><i v-if="i" class="au-arrow"><HhIcon name="chevronDown" /></i><div class="au-node act"><small>ACTION {{ i + 1 }}<button title="Remove this step" @click="f.else_steps.splice(i, 1)"><HhIcon name="x" :size="12" /></button></small><select v-model="st.action"><option v-for="(l, k) in actions" :key="k" :value="k">{{ l }}</option></select><input v-model="st.text" maxlength="180" placeholder="What the alert or task should say" /><label v-if="st.action === 'task'">Due in <input v-model.number="st.days" type="number" min="0" max="90" /> days</label></div></template>
              <button v-if="f.else_steps.length < maxSteps" class="cx-btn sm au-add" @click="f.else_steps.push({ action: 'task', text: '', days: 1 })"><HhIcon name="plus" /> Add step</button></div>
          </div>
        </div>
        <label class="cx-field">Workflow name<input v-model="f.name" placeholder="e.g. BatchLeads lead → call task" /></label>
        <label class="cx-field">Description<input v-model="f.description" placeholder="Optional" /></label>
        <div class="au-btns"><button class="cx-btn" @click="newFlow()"><HhIcon name="plus" /> Clear</button><button class="cx-btn" :disabled="busy || !(edit && edit.rule_id)" :title="edit && edit.rule_id ? 'Run this saved workflow once now' : 'Save the workflow first, then test it'" @click="runNow(edit)"><HhIcon name="play" /> Test Run</button><button class="cx-btn gold" :title="f.name.trim() ? '' : 'Give the workflow a name first'" :disabled="!f.name.trim() || busy" @click="save"><HhIcon name="checkCircle" /> {{ edit && edit.rule_id ? 'Save Changes' : 'Activate Workflow' }}</button></div>
        <p v-if="notice" class="au-notice">{{ notice }}</p>
      </div>

      <div class="au-side">
        <div ref="trigs" class="cx-panel"><div class="cx-head"><span class="cx-ico"><HhIcon name="zap" /></span><div><h3>Automation Triggers</h3><p>Quick add</p></div></div>
          <div class="au-trigs"><button v-for="t in quick" :key="t.l" :disabled="!t.k" :title="t.k ? 'Start a workflow with this trigger' : 'Available after the latest server update is deployed'" @click="newFlow(t.k)"><HhIcon :name="t.i" :size="20" /><span>{{ t.l }}</span></button></div></div>
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="calendar" /></span><div><h3>Schedules &amp; Controls</h3></div></div>
          <ul class="au-ctl"><li><HhIcon name="play" /> Bulk Run (all manual workflows) <button class="cx-btn sm gold" :disabled="busy || !manualOn.length" @click="bulkRun">Run Now</button></li>
            <li><HhIcon name="pen" /> Auto-Pause on Error (≥ 5%) <label class="au-switch" :title="'Pauses a workflow when 5% or more of its last 20 runs fail. Admins only.'"><input type="checkbox" :checked="controls.autoPause" :disabled="busy" @change="setAutoPause($event.target.checked)" /><i></i></label></li><li><HhIcon name="clock" /> Owner inactive after <input class="au-days" type="number" min="1" max="365" :value="controls.inactiveDays" :disabled="busy" title="Days with no call, text or email before the Owner Inactivity trigger fires. Admins only." @change="setInactiveDays($event.target.value)" /> days</li><li><HhIcon name="dollar" /> Time Saved: <input class="au-days" type="number" min="1" max="240" :value="controls.minutesPerRun" :disabled="busy" title="Minutes of staff time one successful run replaces. Admins only." @change="setRate('minutesPerRun', $event.target.value, 1, 240, 'min per run')" /> min/run at $<input class="au-days" type="number" min="1" max="1000" :value="controls.hourlyRate" :disabled="busy" title="Hourly staff cost used for Est. Value. Admins only." @change="setRate('hourlyRate', $event.target.value, 1, 1000, 'dollars an hour')" />/hr</li><li><HhIcon name="calendar" /> County scan: every 12 hours <span class="cx-chip green">Active</span></li><li><HhIcon name="refresh" /> Lead triggers: real time <span class="cx-chip green">Active</span></li><li><HhIcon name="pen" /> Paused workflows <b>{{ rules.filter(r => !r.enabled).length }}</b></li></ul></div>
      </div>
    </div>

    <div class="au-bottom">
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="list" /></span><div><h3>Recent Automation Activity</h3></div></div>
        <div class="cx-table-wrap"><table class="cx-table light"><thead><tr><th>Time</th><th>Workflow</th><th>Result</th><th>Duration</th></tr></thead>
          <tbody><tr v-for="r in runs.slice(0, 5)" :key="r.run_id"><td class="au-small">{{ dt(r.created_at) }}</td><td>{{ r.rule_name }}</td><td><span class="cx-chip" :class="r.status === 'succeeded' ? 'green' : 'red'"><HhIcon :name="r.status === 'succeeded' ? 'checkCircle' : 'alert'" /> {{ r.status === 'succeeded' ? 'Completed' : 'Failed' }}</span><small v-if="r.branch" class="cx-muted"> {{ r.branch === 'yes' ? 'Yes' : 'No' }} side · {{ r.steps_done }} step{{ r.steps_done === 1 ? '' : 's' }}</small></td><td>{{ r.duration_ms }} ms</td></tr>
            <tr v-if="!runs.length"><td colspan="4" class="cx-muted">No runs yet.</td></tr></tbody></table></div></div>
      <div class="cx-panel au-perf"><div class="cx-head"><span class="cx-ico"><HhIcon name="barChart" /></span><div><h3>Performance</h3></div></div>
        <div class="au-ring" :style="{ '--p': rate }"><strong>{{ rate }}%</strong><small>Success rate</small></div>
        <dl><dt><HhIcon name="activity" /> Total runs</dt><dd>{{ runs.length }}</dd><dt><HhIcon name="checkCircle" class="cx-up" /> Successful</dt><dd>{{ ok }}</dd><dt><HhIcon name="alert" class="cx-down" /> Failed</dt><dd>{{ runs.length - ok }}</dd></dl></div>
      <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="sparkles" /></span><div><h3>HawkAI™ Recommendations</h3></div></div>
        <ul class="cx-list"><li v-for="r in recs" :key="r"><HhIcon name="checkCircle" class="cx-up" /> {{ r }}</li></ul>
        <button class="cx-btn gold sm" :disabled="!suggested" :title="suggested ? 'Opens the recommended workflow in the builder for you to review' : 'Nothing to apply'" @click="autoCreate"><HhIcon name="check" /> Apply Recommendations</button></div>
    </div>
  </div>
</template>

<script>
const BLANK = (over = {}) => ({ name: '', description: '', trigger_code: 'manual', action_code: 'task', action_text: '', condition: null, steps: [], else_steps: [], ...over });
export default {
  name: 'AutomationsClientView',
  emits: ['navigate'],
  data: () => ({ rules: [], runs: [], triggers: {}, actions: {}, cat: 'all', q: '', edit: null, month: null, controls: { autoPause: false, inactiveDays: 30, inactiveNow: null, minutesPerRun: 5, hourlyRate: 40 }, fields: {}, operators: {}, maxSteps: 6, f: BLANK(), notice: '', busy: false }),
  computed: {
    ok() { return this.runs.filter(r => r.status === 'succeeded').length; },
    rate() { return this.runs.length ? Math.round((this.ok / this.runs.length) * 100) : 100; },
    kpis() {
      const m = this.month || { runs: this.runs.length, succeeded: this.ok, failed: this.runs.length - this.ok, review: 0 }, mins = m.succeeded * (this.controls.minutesPerRun || 5), rate = this.controls.hourlyRate || 40;
      return [{ l: 'Active Automations', v: this.rules.filter(r => r.enabled).length, i: 'play', c: 'hi' }, { l: 'Total Runs (30 Days)', v: m.runs, i: 'layers' },
        { l: 'Successful', v: m.succeeded, i: 'checkCircle', c: 'g', s: m.runs ? Math.round((m.succeeded / m.runs) * 100) + '%' : '' }, { l: 'Needs Review', v: m.review, i: 'alert' },
        { l: 'Failed', v: m.failed, i: 'x', c: m.failed ? 'r' : '' }, { l: 'Time Saved', v: mins >= 60 ? Math.round(mins / 60) + ' hrs' : mins + ' min', i: 'clock', s: 'est. ' + (this.controls.minutesPerRun || 5) + ' min/run' },
        { l: 'Est. Value', v: '$' + Math.round((mins / 60) * rate).toLocaleString('en-US'), i: 'dollar', s: 'at $' + rate + '/hr' }];
    },
    pipe() { return [{ t: 'Source', s: 'County / data', i: 'database', c: 'b' }, { t: 'Enrich', s: 'Skip / match', i: 'users', c: 'b' }, { t: 'Qualify', s: 'AI score', i: 'barChart', c: 'b' }, { t: 'Outreach', s: 'Multi-channel', i: 'send', c: 'y' }, { t: 'Follow-Up', s: 'Sequences', i: 'refresh', c: 'y' }, { t: 'Convert', s: 'Deal / contract', i: 'file', c: 'g' }, { t: 'Close', s: 'Tasks / docs', i: 'handshake', c: 'g' }]; },
    cats() { const R = this.rules, n = k => R.filter(r => this.deptOf(r) === k).length; return [{ k: 'all', l: 'All', n: R.length }, ...['Acquisitions', 'Dispositions', 'Marketing', 'Data', 'Contracts', 'Closing', 'Custom'].map(k => ({ k, l: k, n: n(k) }))]; },
    shownRules() { const c = this.cat, q = this.q.trim().toLowerCase(); return this.rules.filter(r => (!q || [r.name, r.description].join(' ').toLowerCase().includes(q))).filter(r => c === 'all' || this.deptOf(r) === c); },
    manualOn() { return this.rules.filter(r => r.enabled && r.trigger_code === 'manual'); },
    suggested() {
      const R = this.rules, has = (t, a) => R.some(r => r.trigger_code === t && r.action_code === a);
      const list = [['batchleads_lead', 'task', 'BatchLeads lead → call task', 'Call the new seller lead within 24 hours'], ['podio_lead', 'task', 'Podio lead → follow-up task', 'Follow up with the new Podio lead'], ['signal_fc', 'notification', 'Foreclosure signal → alert', 'New foreclosure record – review for outreach'], ['signal_prb', 'notification', 'Probate signal → alert', 'New probate record – review for outreach']];
      const pick = list.find(([t, a]) => t in this.triggers && a in this.actions && !has(t, a));
      return pick ? { trigger_code: pick[0], action_code: pick[1], name: pick[2], action_text: pick[3] } : null;
    },
    quick() { const has = k => (k in this.triggers ? k : null); return [{ l: 'Custom Trigger', i: 'plus', k: has('manual') }, { l: 'BatchLeads Lead', i: 'database', k: has('batchleads_lead') }, { l: 'Podio Lead', i: 'inbox', k: has('podio_lead') }, { l: 'Manual Run', i: 'play', k: has('manual') }, { l: 'County Record', i: 'landmark', k: has('county_signal') }, { l: 'Code Violation', i: 'alert', k: has('signal_code') }, { l: 'Foreclosure', i: 'gavel', k: has('signal_fc') }, { l: 'Tax Delinquency', i: 'receipt', k: has('signal_tax') }, { l: 'Probate', i: 'users', k: has('signal_prb') }, { l: 'Vacant Property', i: 'home', k: has('signal_vac') }, { l: 'Expired Listing', i: 'calendar', k: has('signal_expl') }, { l: 'Owner Inactivity', i: 'clock', k: has('owner_inactive') }]; },
    recs() {
      const out = [], R = this.rules;
      if (!R.some(r => r.trigger_code === 'batchleads_lead' && r.action_code === 'task')) out.push('Add a follow-up task when a BatchLeads lead arrives, so nobody is missed.');
      if (R.some(r => !r.enabled)) out.push(R.filter(r => !r.enabled).length + ' workflow(s) are paused – turn them back on or archive them.');
      if (this.runs.some(r => r.status !== 'succeeded')) out.push('Check the failed runs below and fix the workflow before the next lead arrives.');
      if (!out.length) out.push('All workflows are running cleanly. Next: add county-record triggers once the county feeds are connected.');
      return out;
    }
  },
  watch: { 'f.trigger_code'(t) { if (t === 'manual') { this.f.condition = null; this.f.else_steps = []; } } },
  async mounted() { await this.load(); },
  methods: {
    async load() { const r = await fetch('/api/v1/automations').then(x => (x.ok ? x.json() : null)).catch(() => null); if (!r) return; this.rules = r.automations || []; this.runs = r.runs || []; this.triggers = r.triggers || {}; this.actions = r.actions || {}; this.fields = r.fields || {}; this.operators = r.operators || {}; this.maxSteps = r.maxSteps || 6; this.month = r.month || null; this.controls = Object.assign({ autoPause: false, inactiveDays: 30, inactiveNow: null, minutesPerRun: 5, hourlyRate: 40 }, r.controls || {}); },
    deptOf(r) { const t = [r.name, r.description, r.action_text].join(' ').toLowerCase(); if (r.trigger_code === 'manual' && !/acqui|dispo|market|contract|clos/.test(t)) return 'Custom'; return /dispo|buyer/.test(t) ? 'Dispositions' : /market|campaign|mail/.test(t) ? 'Marketing' : /contract|title|escrow/.test(t) ? 'Contracts' : /clos/.test(t) ? 'Closing' : /^(county_signal|signal_)/.test(r.trigger_code) ? 'Data' : r.trigger_code === 'manual' ? 'Custom' : 'Acquisitions'; },
    autoCreate() { const g = this.suggested; if (!g) return; this.edit = null; this.f = BLANK({ name: g.name, description: 'Suggested by HawkAI from the workflows you have today', trigger_code: g.trigger_code, action_code: g.action_code, action_text: g.action_text }); this.notice = 'Review the suggested workflow, then press Activate Workflow.'; this.scrollTo('builder'); },
    bulkRun() {
      const list = this.manualOn; if (!list.length || !window.confirm('Run all ' + list.length + ' manual workflow(s) now?')) return;
      this.run(async () => { const res = await Promise.allSettled(list.map(r => this.call('/api/v1/automations/' + r.rule_id + '/execute', 'POST', {}))); const bad = res.filter(x => x.status === 'rejected').length; if (bad) throw new Error(bad + ' of ' + list.length + ' runs failed.'); }, list.length + ' workflow(s) ran.');
    },
    setRate(field, v, lo, hi, unit) { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) { this.notice = 'Not done: enter ' + lo + ' to ' + hi + ' ' + unit + '.'; return; } this.run(() => this.call('/api/v1/automation-controls', 'PUT', { [field]: n }).then(j => { this.controls = Object.assign({}, this.controls, j.controls); }), 'Saved: ' + n + ' ' + unit + '.'); },
    setInactiveDays(v) { const n = Number.parseInt(v, 10); if (!(n >= 1 && n <= 365)) { this.notice = 'Not done: enter 1 to 365 days.'; return; } this.run(() => this.call('/api/v1/automation-controls', 'PUT', { inactiveDays: n }).then(j => { this.controls = Object.assign({}, this.controls, j.controls); }), 'Owner inactivity is now ' + n + ' days.'); },
    setAutoPause(on) { this.run(() => this.call('/api/v1/automation-controls', 'PUT', { autoPause: on }).then(j => { this.controls = Object.assign({}, this.controls, j.controls); }), 'Auto-pause on error is ' + (on ? 'on.' : 'off.')).then(() => { if (this.notice.startsWith('Not done')) this.controls = { ...this.controls }; }); },
    go(p) { this.$emit('navigate', p); },
    scrollTo(ref) { this.$refs[ref] && this.$refs[ref].scrollIntoView({ behavior: 'smooth', block: 'center' }); },
    kindOf(k) { return (this.fields[k] || [])[1] || 'text'; },
    opsOf(k) { return this.operators[this.kindOf(k)] || {}; },
    trigIcon(t) { return t === 'batchleads_lead' ? 'database' : t === 'podio_lead' ? 'inbox' : /^(county_signal|signal_)/.test(t) ? 'landmark' : 'play'; },
    dt(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); },
    newFlow(trigger) { this.edit = null; this.f = BLANK({ trigger_code: trigger || 'manual' }); this.notice = ''; this.scrollTo('builder'); },
    load2(r) { this.edit = r; this.f = JSON.parse(JSON.stringify(BLANK({ name: r.name, description: r.description || '', trigger_code: r.trigger_code, action_code: r.action_code, action_text: r.action_text || '', condition: r.condition || null, steps: r.steps || [], else_steps: r.else_steps || [] }))); this.notice = ''; this.scrollTo('builder'); },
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
.au-cond { display: grid; grid-template-columns: 1fr 1fr auto; gap: 6px; margin-top: 6px; } .au-cond input { grid-column: 1 / 3; grid-row: 2; } .au-cond > .cx-btn { grid-column: 3; grid-row: 1; } .au-node.cond > .cx-btn { margin-top: 6px; }
.au-branches { display: grid; gap: 10px; width: 100%; } .au-branches.split { grid-template-columns: 1fr 1fr; } .au-branch { display: flex; flex-direction: column; align-items: stretch; min-width: 0; } .au-branch .au-arrow { display: flex; justify-content: center; align-items: center; gap: 5px; } .au-branch .au-node { width: auto; max-width: none; min-width: 0; } .au-branch .au-node select, .au-branch .au-node input { width: 100%; min-width: 0; }
.au-branch em { font: 800 11px 'Inter', Arial, sans-serif; padding: 2px 9px; border-radius: 99px; color: #fff; background: #1d9a55; } .au-branch.no em { background: #b63d38; } .au-add { margin-top: 8px; align-self: center; } .au-stop { margin: 4px 0; text-align: center; font-size: 12px; color: var(--cx-sub); }
.au-node small button { float: right; border: 0; background: none; color: inherit; cursor: pointer; padding: 0 2px; } .au-node label { display: flex; align-items: center; gap: 6px; margin-top: 5px; font-size: 11.5px; } .au-branch .au-node label input { width: 60px; }
@media (max-width: 560px) { .au-branches.split { grid-template-columns: 1fr; } }
.au-kpis { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 10px; }
.au-kpi { display: flex; align-items: center; gap: 12px; padding: 12px 14px; color: var(--cx-gold); } .au-kpi span { display: block; font-size: 13px; font-weight: 700; color: #fff; } .au-kpi strong { font-size: 26px; font-weight: 800; color: #fff; line-height: 1.1; } .au-kpi small { margin-left: 6px; color: #5fe59b; font-weight: 700; }
.au-kpi.hi { border-color: #e9c46a; } .au-kpi.g .hh-icon { color: #5fe59b; } .au-kpi.r .hh-icon { color: #ff6b66; }
.au-row1 { display: grid; grid-template-columns: 1fr 380px; gap: 12px; }
.au-pipe { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
.au-pipe span { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 6px; text-align: center; clip-path: polygon(0 0, 90% 0, 100% 50%, 90% 100%, 0 100%, 8% 50%); } .au-pipe span:first-child { clip-path: polygon(0 0, 90% 0, 100% 50%, 90% 100%, 0 100%); }
.au-pipe b { font-size: 13px; color: #fff; } .au-pipe small { font-size: 10.5px; color: #e6eefb; } .au-pipe .hh-icon { color: #fff; }
.au-pipe .b { background: linear-gradient(180deg, #2f7fd6, #1a5aa8); } .au-pipe .y { background: linear-gradient(180deg, #d6a446, #a87a1c); } .au-pipe .g { background: linear-gradient(180deg, #23a35a, #127a3e); }
.au-hawk { display: flex; gap: 14px; align-items: center; border-color: rgba(233, 196, 106, .55); } .au-hawk img { width: 74px; height: 74px; } .au-hawk h3 { margin: 0 0 6px; font-family: 'Inter', Arial, sans-serif; font-weight: 800; letter-spacing: -.01em; font-size: 20px; color: #fff; } .au-hawk em { font-style: normal; color: var(--cx-gold); font-size: 15px; } .au-hawk .cx-list li { font-size: 12.5px; }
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
.au-node select, .au-node input { width: 100%; box-sizing: border-box; padding: 6px 8px; border-radius: 7px; border: 1px solid rgba(255, 255, 255, .35); background: rgba(0, 0, 0, .25); color: #fff; font: 600 12.5px 'Inter', sans-serif; } .au-node option { color: #111; }
.au-node.trig { background: linear-gradient(180deg, #23a35a, #127a3e); color: #fff; } .au-node.cond { width: 60%; background: linear-gradient(180deg, #7d55d8, #5534ab); color: #fff; transform: none; } .au-node.act { background: linear-gradient(180deg, #2f7fd6, #1a5aa8); color: #fff; }
.au-arrow { color: var(--cx-gold); }
.au-btns { display: grid; grid-template-columns: 1fr 2fr; gap: 8px; }
.au-notice { margin: 0; padding: 8px 10px; border-radius: 9px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 12.5px; }
.au-side { display: flex; flex-direction: column; gap: 12px; }
.au-trigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.au-trigs button { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 10px 4px; border-radius: 10px; border: 1px solid #d6e0ee; background: #f7f9fd; color: #b8861b; cursor: pointer; } .au-trigs span { font: 700 11px 'Inter', sans-serif; color: #0c1a33; text-align: center; }
.au-trigs button:disabled { opacity: .45; cursor: not-allowed; } .au-trigs button:not(:disabled):hover { border-color: #e9c46a; }
.au-ctl { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; } .au-ctl li { display: flex; gap: 8px; align-items: center; font-size: 12.5px; color: #13213a; } .au-ctl .cx-chip, .au-ctl b { margin-left: auto; } .au-ctl .hh-icon { color: #1d5ead; }
.au-bottom { display: grid; grid-template-columns: 1.2fr .9fr 1.2fr; gap: 12px; }
.au-perf { display: grid; grid-template-columns: auto 1fr; gap: 12px; align-items: center; } .au-perf .cx-head { grid-column: 1 / -1; margin: 0; }
.au-ring { width: 120px; height: 120px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; background: radial-gradient(closest-side, #0b1c38 76%, transparent 78% 100%), conic-gradient(#2fd47a calc(var(--p) * 1%), rgba(255, 255, 255, .1) 0); }
.au-ring strong { font-size: 26px; color: #fff; } .au-ring small { font-size: 11px; color: var(--cx-sub); }
.au-perf dl { display: grid; grid-template-columns: 1fr auto; gap: 8px 10px; margin: 0; font-size: 13px; color: #dbe5f5; } .au-perf dt { display: flex; gap: 6px; align-items: center; } .au-perf dd { margin: 0; font-weight: 800; color: #fff; }
@media (max-width: 1450px) { .au-grid { grid-template-columns: 1fr !important; } .au-row1 { grid-template-columns: 1fr; } }
@media (max-width: 1700px) { .au-grid { grid-template-columns: 1fr 1fr; } .au-side { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr; } .au-kpis { grid-template-columns: repeat(3, 1fr); } .au-row1 { grid-template-columns: 1fr 330px; } .au-bottom { grid-template-columns: 1fr 1fr; } }

.au-wt { table-layout: fixed; width: 100%; } .au-wt td, .au-wt th { padding: 8px 5px; } .au-wt .au-acts { white-space: nowrap; } .au-wt .au-acts .cx-btn { padding: 5px 7px; }
.au-wt td:nth-child(2) { white-space: nowrap; } .au-wt td:nth-child(3) { white-space: normal !important; font-size: 11.5px; line-height: 1.3; } .au-wt .au-switch { margin-right: 4px; }
.au-search { display: flex; align-items: center; gap: 6px; padding: 0 10px; height: 32px; border-radius: 9px; border: 1px solid #d6e0ee; background: #fff; color: #4a5a75; } .au-search input { border: 0; outline: none; width: 140px; font: 500 12.5px 'Inter', sans-serif; color: #13213a; background: transparent; }
.au-all { margin-top: 8px; } .au-hawk .cx-btn { margin-top: 6px; }
.au-days { width: 52px; height: 24px; padding: 0 4px; margin: 0 4px; border-radius: 6px; border: 1px solid #5a7fb5; background: #fff; color: #13213a; font-size: 12px; }
</style>
