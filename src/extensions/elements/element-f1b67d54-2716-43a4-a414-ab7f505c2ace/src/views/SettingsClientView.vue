<template>
  <div class="cx-page st">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="settings" /></span>
      <div><h1>Settings</h1><p>System administration &amp; company configuration</p></div>
      <div class="st-sub">Control · Customize · Integrate · Scale</div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" :disabled="busy" @click="testAll"><HhIcon name="activity" /> System Health <HhIcon v-if="tested" :name="allOk ? 'checkCircle' : 'alert'" /></button>
        <button class="cx-btn" title="Ask HawkAI how to do anything in HushHawk" @click="go('/hawkai')"><HhIcon name="book" /> Help &amp; Guides</button>
        <button class="cx-btn" @click="go('/settings?classic=1')"><HhIcon name="sliders" /> Advanced</button>
      </div>
    </div>

    <div class="st-kpis">
      <div class="cx-panel st-kpi hi"><HhIcon name="building" :size="28" /><div><span>System Status</span><strong :class="allOk ? 'ok' : 'warn'">{{ allOk ? 'Operational' : 'Needs attention' }}</strong></div></div>
      <div class="cx-panel st-kpi"><HhIcon name="users" :size="28" /><div><span>Active Users</span><strong>{{ members.filter(m => m.status === 'Active').length }} / {{ members.length }}</strong></div></div>
      <div class="cx-panel st-kpi"><HhIcon name="layers" :size="28" /><div><span>Integrations</span><strong class="ok">{{ connected }} connected</strong><small>{{ integrations.length - connected }} not set up</small></div></div>
      <div class="cx-panel st-kpi"><HhIcon name="database" :size="28" /><div><span>Storage</span><strong>{{ storage.usedBytes != null ? size(storage.usedBytes) + ' used' : storage.provider === 'AWS_S3' ? 'AWS S3' : storage.provider || '—' }}</strong><small>{{ storage.usedBytes != null ? storage.fileCount + ' files · ' : '' }}{{ storage.provider === 'AWS_S3' ? 'AWS S3' : storage.provider }} {{ storage.region }}</small></div></div>
      <div class="cx-panel st-kpi"><HhIcon name="refresh" :size="28" /><div><span>Last Backup</span><strong :class="backup && backup.last ? 'ok' : ''">{{ backup && backup.last ? new Date(backup.last.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : backupErr ? '—' : 'None yet' }}</strong><small>{{ backup && backup.last ? (backup.last.bytes / 1048576).toFixed(1) + ' MB' : backupErr ? 'admin only' : 'run one from Quick Actions' }}</small></div></div>
      <div class="cx-panel st-kpi"><HhIcon name="card" :size="28" /><div><span>Subscription</span><strong>Not set up</strong><small>billing plan pending decision</small></div></div>
      <div class="cx-panel st-kpi"><HhIcon name="shield" :size="28" /><div><span>Audit Events Today</span><strong>{{ (audit.metrics && audit.metrics.todayCount) || 0 }}</strong><small>{{ (audit.metrics && audit.metrics.securityEvents) || 0 }} security events</small></div></div>
    </div>

    <div class="st-grid">
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="sliders" /></span><div><h3>System Configuration</h3><p>Manage and customize your HushHawk system</p></div></div>
        <div v-if="!open" class="st-tiles"><button v-for="t in tiles" :key="t.k" class="st-tile" @click="pick(t)"><span><HhIcon :name="t.i" :size="22" /></span><div><b>{{ t.l }}</b><small>{{ t.s }}</small></div><HhIcon name="chevronRight" /></button></div>

        <div v-else class="st-panel">
          <button class="cx-btn sm" @click="open = null; notice = ''"><HhIcon name="arrowLeft" /> All settings</button>
          <template v-if="open === 'crownkey'"><h2>CrownKey® Configuration</h2><CrownKeyControl /></template>
          <template v-if="open === 'billing'"><h2>Billing &amp; Usage</h2>
            <p class="cx-muted">No subscription plan is set up in HushHawk yet. This is waiting on a decision (see docs/WHAT_IS_NEEDED.md, section C). Usage that is already tracked:</p>
            <dl class="st-dl"><dt>Team seats</dt><dd>{{ members.filter(m => m.status === 'Active').length }} active of {{ members.length }}</dd><dt>Integrations connected</dt><dd>{{ connected }} of {{ integrations.length }}</dd><dt>Skip-trace, SMS, email and AI spend</dt><dd>Billed by each provider (BatchLeads, Twilio, SendGrid, Gemini/OpenAI). Record those bills under Company Expenses in Analytics.</dd></dl>
            <button class="cx-btn sm" @click="go('/analytics')"><HhIcon name="barChart" /> Open Company Expenses</button>
          </template>
          <template v-else-if="open === 'kpis'"><h2>Business Goals &amp; KPIs</h2>
            <div class="st-form"><label class="cx-field">Closed-deal goal for {{ new Date().getFullYear() }}<input v-model.number="goal" type="number" min="0" placeholder="e.g. 120" /></label></div>
            <p class="cx-muted">Shared with the whole team (administrators can change it). Analytics uses it for Annual Goal Progress and goal coverage.</p>
            <button class="cx-btn gold" @click="saveGoal"><HhIcon name="save" /> Save Goal</button> <button class="cx-btn" @click="go('/analytics')"><HhIcon name="barChart" /> Open Analytics</button>
          </template>
          <template v-if="open === 'company'"><h2>Company &amp; Branding</h2>
            <div class="st-form"><label class="cx-field">Legal entity name<input v-model="general.entityName" placeholder="Elite Homes USA Group LLC" /></label><label class="cx-field">EIN<input v-model="general.ein" /></label>
              <label class="cx-field">Default title company<input v-model="general.titleCompany" /></label><label class="cx-field">Title company email<input v-model="general.titleEmail" type="email" /></label>
              <label class="cx-field">Primary county<input v-model="general.primaryCounty" placeholder="Duval" /></label></div>
            <button class="cx-btn gold" :disabled="busy" @click="save('general')"><HhIcon name="save" /> Save Company Settings</button></template>
          <template v-else-if="open === 'goals'"><h2>Underwriting Rules</h2>
            <div class="st-form"><label class="cx-field">MAO discount (% of ARV)<input v-model.number="underwriting.maoDiscount" type="number" min="0" max="100" /></label><label class="cx-field">Minimum spread ($)<input v-model.number="underwriting.minSpread" type="number" min="0" /></label>
              <label class="cx-field">Default EMD ($)<input v-model.number="underwriting.defaultEmd" type="number" min="0" /></label><label class="cx-field">Inspection period (days)<input v-model.number="underwriting.inspectionDays" type="number" min="0" /></label>
              <label class="st-check"><input v-model="underwriting.requireProofOfFunds" type="checkbox" /> Require buyer proof of funds</label></div>
            <button class="cx-btn gold" :disabled="busy" @click="save('underwriting')"><HhIcon name="save" /> Save Underwriting Rules</button></template>
          <template v-else-if="open === 'integrations'"><h2>Integrations &amp; APIs</h2>
            <ul class="st-ints"><li v-for="x in integrations" :key="x.name"><HhIcon :name="x.icon || 'link'" /><div><b>{{ x.name }}</b><small>{{ x.description }}</small></div><span class="cx-chip" :class="x.status === 'active' ? 'green' : x.status === 'error' ? 'red' : 'yellow'">{{ x.statusText }}</span></li></ul>
            <template v-if="results.length"><h3 class="st-h3">Live test results</h3><ul class="st-ints"><li v-for="r in results" :key="r.name"><HhIcon :name="r.ok ? 'checkCircle' : 'alert'" :class="r.ok ? 'cx-up' : 'cx-down'" /><div><b>{{ r.name }}</b><small>{{ r.statusText }}</small></div><span class="cx-chip" :class="r.ok ? 'green' : 'red'">{{ r.ok ? r.latencyMs + ' ms' : 'Failed' }}</span></li></ul></template>
            <button class="cx-btn gold" :disabled="busy" @click="testAll"><HhIcon name="activity" /> Test All Connections</button></template>
          <template v-else-if="open === 'security'"><h2>Security &amp; Audit Log</h2>
            <table class="cx-table"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Item</th></tr></thead><tbody><tr v-for="l in audit.logs || []" :key="l.id"><td class="st-small">{{ l.dateStr }} {{ l.timeStr }}</td><td>{{ l.actor }}</td><td><span class="cx-chip blue">{{ l.actionLabel }}</span></td><td class="st-small">{{ l.entityType }}</td></tr></tbody></table>
            <button class="cx-btn" @click="go('/settings?classic=1')"><HhIcon name="shield" /> Open full audit trail</button></template>
          <template v-else-if="open === 'storage'"><h2>Storage &amp; Backups</h2>
            <dl class="st-dl"><dt>Provider</dt><dd>{{ storage.provider }}</dd><dt>Bucket</dt><dd>{{ storage.bucket }}</dd><dt>Region</dt><dd>{{ storage.region }}</dd><dt>Encryption</dt><dd>{{ storage.encryption }}</dd><dt>Used</dt><dd>{{ storage.usedBytes != null ? size(storage.usedBytes) + ' in ' + storage.fileCount + ' files (documents and photos)' : '—' }}</dd><dt>Status</dt><dd><span class="cx-chip" :class="storage.status === 'CONFIGURED' ? 'green' : 'yellow'">{{ storage.status }}</span></dd></dl>
            <h2 style="margin-top:14px">Database Backups</h2>
            <dl v-if="backup" class="st-dl"><dt>Last Backup</dt><dd>{{ backup.last ? new Date(backup.last.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : 'None yet' }}</dd><dt>Size</dt><dd>{{ backup.last ? (backup.last.bytes / 1048576).toFixed(1) + ' MB · ' + backup.last.rows.toLocaleString('en-US') + ' rows' : '—' }}</dd><dt>Stored Copies</dt><dd>{{ backup.storedBackups }}</dd><dt>Schedule</dt><dd>Every {{ backup.everyHours }} h, kept {{ backup.retentionDays }} days</dd></dl>
            <p v-else class="cx-muted">{{ backupErr || 'Loading backup status…' }}</p>
            <button v-if="backup" class="cx-btn gold" :disabled="busy" @click="runBackup"><HhIcon name="database" /> Back Up Now</button>
            <p class="cx-muted">Backups are compressed copies of the database saved to the private bucket above.</p></template>
        </div>
        <p v-if="notice" class="st-notice">{{ notice }}</p>
      </div>

      <div class="st-side">
        <div class="cx-panel"><div class="cx-head"><span class="cx-ico"><HhIcon name="barChart" /></span><div><h3>System Overview</h3></div></div>
          <ul class="st-ov"><li v-for="x in overview" :key="x.l"><HhIcon :name="x.ok ? 'checkCircle' : 'alert'" :class="x.ok ? 'cx-up' : 'cx-warn'" /> {{ x.l }}<span class="cx-chip" :class="x.ok ? 'green' : 'yellow'">{{ x.s }}</span></li></ul></div>
        <div class="cx-panel"><div class="cx-head"><span class="cx-ico"><HhIcon name="zap" /></span><div><h3>Quick Actions</h3></div></div>
          <div class="st-qa"><button class="cx-btn gold" @click="go('/team?classic=1')"><HhIcon name="userPlus" /> Add User</button><button class="cx-btn gold" @click="go('/team?classic=1')"><HhIcon name="users" /> Manage Roles</button><button class="cx-btn gold" @click="pick({ k: 'integrations' })"><HhIcon name="link" /> Add Integration</button><button class="cx-btn gold" :disabled="busy" @click="runBackup"><HhIcon name="upload" /> Run Backup</button><button class="cx-btn gold" :disabled="busy" @click="testAll"><HhIcon name="activity" /> Run Health Check</button></div></div>
        <div class="cx-panel light"><div class="cx-head"><span class="cx-ico"><HhIcon name="clock" /></span><div><h3>Recent Activity</h3></div><div class="cx-head-right"><button class="cx-btn sm" @click="pick({ k: 'security' })">View All <HhIcon name="arrowRight" /></button></div></div>
          <ul class="st-act"><li v-for="l in (audit.logs || []).slice(0, 5)" :key="l.id"><HhIcon name="checkCircle" class="cx-up" /><span>{{ l.actionLabel.toLowerCase().replace(/^./, c => c.toUpperCase()) }}<small>{{ l.actor }}</small></span><em>{{ l.timeStr }}</em></li></ul></div>
      </div>
    </div>
  </div>
</template>

<script>
import CrownKeyControl from './CrownKeyControl.vue';
export default {
  name: 'SettingsClientView',
  components: { CrownKeyControl },
  emits: ['navigate'],
  data: () => ({ backup: null, backupErr: '', goal: Number(localStorage.getItem('hh_annual_goal')) || null, general: {}, underwriting: {}, storage: {}, integrations: [], members: [], audit: {}, results: [], tested: false, open: null, notice: '', busy: false }),
  computed: {
    connected() { return this.integrations.filter(x => x.status === 'active').length; },
    allOk() { return this.tested ? this.results.every(r => r.ok) : this.integrations.filter(x => x.enabled).every(x => x.status === 'active'); },
    tiles() {
      return [{ k: 'company', l: 'Company & Branding', s: 'Entity, EIN, title company, primary county', i: 'building' }, { k: 'users', l: 'Users & Permissions', s: 'Team accounts, roles and access levels', i: 'users', to: '/team?classic=1' }, { k: 'accounts', l: 'Connected Accounts', s: 'Email, phone numbers and messaging accounts', i: 'link', open: 'integrations' },
        { k: 'integrations', l: 'Integrations & APIs', s: 'Podio, BatchLeads, storage, messaging', i: 'zap' },
        { k: 'county', l: 'County Data', s: 'County feeds, schedules and priority markets', i: 'mapPin', to: '/county-data' }, { k: 'pillars', l: 'Pillars & Signals', s: 'Property signals and how records are classified', i: 'layers', to: '/county-data' },
        { k: 'goals', l: 'Underwriting Rules', s: 'MAO discount, minimum spread, EMD, inspection', i: 'calculator' }, { k: 'workflow', l: 'Workflow Settings', s: 'Handoffs, automations, follow-up tasks and alerts', i: 'workflow', to: '/automations' },
        { k: 'hawkai', l: 'HawkAI Configuration', s: 'Assistant behavior and approvals', i: 'sparkles', to: '/hawkai' }, { k: 'crownkey', l: 'CrownKey® Configuration', s: 'Record matching, review queue and duplicates', i: 'crown' },
        { k: 'kpis', l: 'Business Goals & KPIs', s: 'Annual deal goal used by Analytics', i: 'target' }, { k: 'security', l: 'Security & Compliance', s: 'Audit log and security events', i: 'shield' }, { k: 'storage', l: 'Storage & Backups', s: 'Private AWS S3 vault and encryption', i: 'database' },
        { k: 'billing', l: 'Billing & Usage', s: 'Plan, API usage, messaging and skip-trace spend', i: 'card' }, { k: 'health', l: 'System Health', s: 'Live test of every connection', i: 'activity' }, { k: 'advanced', l: 'Advanced Settings', s: 'Full classic settings console', i: 'sliders', to: '/settings?classic=1' }];
    },
    overview() {
      const by = n => this.integrations.find(x => x.name.toLowerCase().includes(n));
      const row = (l, x) => ({ l, ok: !!x && x.status === 'active', s: x ? (x.status === 'active' ? (/podio/i.test(x.statusText) ? x.statusText : 'Operational') : x.statusText) : 'Unknown' });
      return [row('Core database', by('postgres')), row('Document vault', by('s3')), row('Data Sync (Podio)', by('podio')), row('SMS & voice', by('sms')), row('Email delivery', by('email')), { l: 'Integrations (' + this.connected + ')', ok: this.connected > 0, s: this.connected + ' connected' }];
    }
  },
  async mounted() { this.loadTeamGoal(); this.loadBackup(); await this.load(); },
  methods: {
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [s, t, a] = await Promise.all([J('/api/v1/settings'), J('/api/v1/team'), J('/api/v1/audit/logs?limit=12')]);
      if (s) { this.general = s.general || {}; this.underwriting = s.underwriting || {}; this.storage = s.storage || {}; this.integrations = s.integrations || []; }
      this.members = (t && t.members) || []; this.audit = a || {};
    },
    go(p) { this.$emit('navigate', p); },
    size(n) { n = Number(n) || 0; return n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB'; },
    async loadTeamGoal() { const r = await fetch('/api/v1/team-goal').then(x => (x.ok ? x.json() : null)).catch(() => null); if (r && r.goal && r.goal.deals && r.goal.year === new Date().getFullYear()) { this.goal = r.goal.deals; localStorage.setItem('hh_annual_goal', String(r.goal.deals)); } },
    async putTeamGoal(g) { const r = await fetch('/api/v1/team-goal', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ year: new Date().getFullYear(), deals: g }) }).catch(() => null); const j = r ? await r.json().catch(() => ({})) : {}; return r && r.ok ? '' : (j.error || 'The shared goal is not on the server yet'); },
    async saveGoal() { const g = Math.max(0, Math.round(Number(this.goal) || 0)); if (g) localStorage.setItem('hh_annual_goal', String(g)); else localStorage.removeItem('hh_annual_goal'); if (!g) { this.notice = 'Goal cleared on this computer.'; return; } const err = await this.putTeamGoal(g); this.notice = 'Goal saved: ' + g + ' closed deals' + (err ? ' on this computer only (' + err + ').' : ', shared with the whole team.'); },
    async loadBackup() { const r = await fetch('/api/v1/admin/backups').catch(() => null); const j = r ? await r.json().catch(() => ({})) : {}; if (r && r.ok) this.backup = j; else this.backupErr = r && r.status === 403 ? 'Only an administrator can see backup status.' : (j.error || 'Backup status is not available.'); },
    async runBackup() { if (!window.confirm('Run a database backup now?')) return; this.busy = true; this.notice = 'Backing up…'; try { const r = await fetch('/api/v1/admin/backups/run', { method: 'POST' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); this.notice = 'Backup saved.'; await this.loadBackup(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    pick(t) { this.notice = ''; if (t.to) return this.go(t.to); if (t.open) { this.open = t.open; return; } if (t.k === 'health') { this.open = 'integrations'; return this.testAll(); } this.open = t.k; },
    async testAll() {
      this.busy = true; this.notice = 'Testing every connection…';
      try { const r = await fetch('/api/v1/integrations/test-all', { method: 'POST' }); const j = await r.json(); this.results = j.results || []; this.tested = true; const bad = this.results.filter(x => !x.ok); this.notice = bad.length ? bad.length + ' connection(s) failed: ' + bad.map(x => x.name).join(', ') + '.' : 'All ' + this.results.length + ' connections passed.'; }
      catch (e) { this.notice = 'Health check could not run: ' + e.message; }
      this.busy = false;
    },
    async save(key) {
      this.busy = true; this.notice = '';
      try { const r = await fetch('/api/v1/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [key]: this[key] }) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); this.notice = 'Saved.'; await this.load(); }
      catch (e) { this.notice = 'Not saved: ' + e.message; }
      this.busy = false;
    }
  }
};
</script>

<style scoped>
.st-sub { padding-left: 18px; border-left: 1px solid rgba(233, 196, 106, .5); font-size: 18px; color: #fff; }
.st-kpis { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 10px; }
@media (max-width: 1600px) { .st-kpis { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
.st-kpi { display: flex; gap: 12px; align-items: center; padding: 12px 14px; color: var(--cx-gold); } .st-kpi span { display: block; font-size: 13px; font-weight: 700; color: #fff; } .st-kpi strong { display: block; font-size: 19px; font-weight: 800; color: #fff; } .st-kpi small { font-size: 11px; color: var(--cx-sub); }
.st-kpi.hi { border-color: #e9c46a; } .st-kpi .ok { color: #5fe59b; } .st-kpi .warn { color: #ffcf6b; }
.st-grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 12px; align-items: start; }
.st-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.st-tile { display: flex; gap: 12px; align-items: center; padding: 14px; border-radius: 12px; border: 1px solid #d6e0ee; background: linear-gradient(180deg, #fff, #f1f5fb); text-align: left; cursor: pointer; color: #5b6b86; transition: transform .12s, box-shadow .12s, border-color .12s; }
.st-tile:hover { transform: translateY(-1px); border-color: #e9c46a; box-shadow: 0 8px 20px rgba(0, 0, 0, .25); }
.st-tile > span { flex: none; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .5); }
.st-tile div { flex: 1; min-width: 0; } .st-tile b { display: block; font-size: 14.5px; color: #0c1a33; } .st-tile small { display: block; font-size: 12px; color: #4a5a75; line-height: 1.35; }
.st-panel { display: flex; flex-direction: column; gap: 12px; align-items: flex-start; } .st-panel h2 { margin: 0; font-family: 'Inter', Arial, sans-serif; font-weight: 800; letter-spacing: -.01em; font-size: 24px; color: #fff; } .st-panel > table, .st-panel > ul { width: 100%; }
.st-form { width: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .st-check { display: flex; gap: 8px; align-items: center; color: #dbe5f5; font-size: 13px; }
.st-ints { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; } .st-ints li { display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 10px; background: rgba(255, 255, 255, .04); border: 1px solid var(--cx-line); color: var(--cx-gold); }
.st-ints div { flex: 1; min-width: 0; } .st-ints b { display: block; font-size: 13.5px; color: #fff; } .st-ints small { font-size: 11.5px; color: var(--cx-sub); }
.st-dl { display: grid; grid-template-columns: 140px 1fr; gap: 8px; margin: 0; font-size: 13.5px; color: #dbe5f5; } .st-dl dt { color: var(--cx-sub); } .st-dl dd { margin: 0; font-weight: 700; color: #fff; }
.st-h3 { margin: 4px 0 0; font-size: 15px; color: #fff; }
.st-small { font-size: 12px; white-space: nowrap; }
.st-notice { margin: 12px 0 0; padding: 8px 12px; border-radius: 10px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 13px; }
.st-side { display: flex; flex-direction: column; gap: 12px; }
.st-ov { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; } .st-ov li { display: flex; gap: 8px; align-items: center; padding: 6px 8px; border-radius: 8px; background: rgba(255, 255, 255, .04); font-size: 13px; color: #fff; } .st-ov .cx-chip { margin-left: auto; } .cx-warn { color: #ffcf6b; }
.st-qa { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.st-act { list-style: none; margin: 0; padding: 0; } .st-act li { display: flex; gap: 8px; align-items: center; padding: 7px 0; border-bottom: 1px solid #e3e9f3; font-size: 12.5px; color: #13213a; } .st-act span { flex: 1; min-width: 0; } .st-act small { display: block; color: #5b6b86; font-size: 11px; } .st-act em { font-style: normal; font-size: 11.5px; color: #4a5a75; white-space: nowrap; }
@media (max-width: 1600px) { .st-sub { display: none; } }
@media (max-width: 1400px) { .st-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 1600px) { .st-grid { grid-template-columns: minmax(0, 1fr) 300px; } }
</style>
