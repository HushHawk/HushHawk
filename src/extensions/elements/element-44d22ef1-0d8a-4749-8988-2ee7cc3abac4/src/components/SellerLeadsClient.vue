<template>
  <div class="cx-page slc">
    <div class="cx-panel sl-title">
      <span class="sl-ico"><HhIcon name="users" /></span>
      <div><h1>Seller Leads</h1><p>Manage seller conversations, qualify opportunities, and convert to acquisitions.</p></div>
      <div class="sl-actions">
        <button class="cx-btn gold" @click="$emit('add')"><HhIcon name="plus" /> Add Lead</button>
        <button class="cx-btn" @click="$emit('import')"><HhIcon name="upload" /> Import CSV</button>
        <select class="cx-input sl-bulk" v-model="bulk" @change="runBulk"><option value="">Bulk Actions</option><option value="export">Export selected view (CSV)</option><option value="classic">Open classic lead table</option></select>
        <button class="cx-btn" @click="go('/settings')"><HhIcon name="settings" /> Lead Settings</button>
      </div>
    </div>

    <div class="cx-panel cx-kpis sl-kpis">
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="users" /></span><div><strong>{{ newLeads }}</strong><span>New Leads <small class="cx-up">(7 Days)</small></span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="flame" /></span><div><strong>{{ hot.length }}</strong><span>Hot Opportunities</span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="calendar" /></span><div><strong>{{ followUps.length }}</strong><span>Follow-Ups Due <small class="cx-down" v-if="overdue">+{{ overdue }} Overdue</small></span></div></div>
      <div class="cx-kpi"><span class="cx-kpi-ico"><HhIcon name="coins" /></span><div><strong>{{ pipelineValue ? money(pipelineValue) : '—' }}</strong><span>Pipeline Value</span></div></div>
    </div>

    <div class="cx-panel">
      <div class="cx-head"><span class="cx-ico"><HhIcon name="filter" /></span><div><h3>Lead Pipeline ({{ inPeriod.length }})</h3></div>
        <div class="cx-head-right"><select v-model="period" class="cx-input sl-period" title="Show leads added in this period"><option value="all">All time</option><option value="month">This month</option><option value="30">Last 30 days</option><option value="7">Last 7 days</option></select><div class="cx-tabs sl-views"><button class="on"><HhIcon name="grid" /> Kanban</button><button @click="go('/seller-leads?classic=1')"><HhIcon name="menu" /> List</button><button @click="go('/county-data')"><HhIcon name="mapPin" /> Map</button><button @click="go('/analytics')"><HhIcon name="barChart" /> Analytics</button></div></div></div>
      <div class="sl-kanban">
        <div v-for="col in columns" :key="col.key" class="sl-col" :class="col.key">
          <div class="sl-col-head"><b><HhIcon :name="col.icon" /> {{ col.label }} ({{ col.items.length }})</b><span>{{ col.value ? money(col.value) : '' }}</span></div>
          <ul><li v-for="l in col.items.slice(0, 3)" :key="l.id" @click="select(l)"><i class="sl-dot"></i><span class="sl-th"><HhIcon name="home" /></span><div><b>{{ l.address || l.name || l.email }}</b><small>{{ l.city || l.source }}</small></div><span class="sl-more">•••</span></li>
            <li v-if="!col.items.length" class="sl-empty">No leads</li></ul>
        </div>
      </div>
    </div>

    <div class="cx-row sl-main">
      <div class="cx-panel light sl-list">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="users" /></span><div><h3>All Seller Leads ({{ filtered.length }})</h3></div></div>
        <input v-model="q" class="cx-input sl-search" placeholder="Search leads by name, address, or phone..." />
        <ul>
          <li v-for="l in pageItems" :key="l.id" :class="{ on: sel && sel.id === l.id }" @click="select(l)"><span class="sl-radio"></span><div><b>{{ l.name || l.email || 'Seller' }}</b><small>{{ l.address || l.source }}</small></div><span class="cx-chip" :class="chip(l).cls">{{ chip(l).label }}</span></li>
        </ul>
        <div class="sl-pages" v-if="pages > 1"><button class="cx-btn sm" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" :size="13" /></button><button v-for="n in pageButtons" :key="n" class="cx-btn sm" :class="{ gold: n === page }" @click="page = n">{{ n }}</button><button class="cx-btn sm" :disabled="page === pages" @click="page++"><HhIcon name="arrowRight" :size="13" /></button></div>
      </div>

      <div class="cx-panel light sl-detail" v-if="sel">
        <div class="sl-d-head">
          <div><h2><HhIcon name="user" /> {{ sel.name || sel.email || 'Seller' }} <span class="cx-chip" :class="chip(sel).cls">{{ chip(sel).label }}</span></h2>
            <p><span v-if="sel.phone"><HhIcon name="phone" /> {{ sel.phone }}</span> <span v-if="sel.email"><HhIcon name="mail" /> {{ sel.email }}</span></p></div>
          <div class="sl-d-meta"><small>Lead ID: {{ sel.crownKey || String(sel.id).slice(0, 8) }}</small><small>Source: {{ sel.source }}</small></div>
        </div>
        <div class="sl-d-grid">
          <div class="sl-d-photo"><span><HhIcon name="home" /></span><b>{{ sel.address || 'No property linked' }}</b><small>{{ [sel.city, sel.zip].filter(Boolean).join(', ') }}</small></div>
          <div class="sl-d-facts">
            <div><small><HhIcon name="tag" /> Asking Price</small><b>{{ sel.mao ? money(sel.mao) : '—' }}</b></div>
            <div><small><HhIcon name="trendingUp" /> Est. Value (ARV)</small><b>{{ sel.arv ? money(sel.arv) : '—' }}</b></div>
            <div><small><HhIcon name="coins" /> Est. Equity</small><b>{{ sel.equity ? money(sel.equity) : '—' }}</b></div>
            <div><small><HhIcon name="target" /> Motivation</small><b>{{ sel.motivation || 'Not recorded' }}</b></div>
            <div><small><HhIcon name="calendar" /> Timeline</small><b>{{ sel.timeline || 'Not recorded' }}</b></div>
            <div><small><HhIcon name="wrench" /> Condition</small><b>{{ sel.condition || 'Not recorded' }}</b></div>
            <div><small><HhIcon name="thermometer" /> Temperature</small><b><span class="cx-chip" :class="temp(sel).cls">{{ temp(sel).label }}</span></b></div>
          </div>
        </div>
        <div class="sl-d-row"><span><HhIcon name="phone" /> Last Contact: <b>{{ lastContact }}</b></span><span><HhIcon name="calendar" /> Next Action: <b>{{ nextTask ? nextTask.title : 'None scheduled' }}</b></span></div>
        <div class="sl-ai"><b><HhIcon name="sparkles" /> HawkAI Priority Insight</b><p>{{ insight }}</p><div class="sl-prob" :title="'Estimate from stage and lead data: ' + prob.why.join(', ')"><b>{{ prob.pct }}%</b><small>Deal Probability</small></div></div>
        <div class="sl-btns">
          <a class="cx-btn green" :class="{ dis: !sel.phone }" :href="sel.phone ? 'tel:' + sel.phone : undefined" @click.prevent="dialPhone(sel.phone)"><HhIcon name="phone" /> Call</a>
          <button class="cx-btn blue" :disabled="!sel.phone" :title="sel.phone ? '' : 'No phone number on file'" @click="sendText"><HhIcon name="message" /> Text</button>
          <a class="cx-btn blue" :class="{ dis: !sel.email }" :href="sel.email ? 'mailto:' + sel.email : undefined"><HhIcon name="mail" /> Email</a>
          <button class="cx-btn" :disabled="!sel.phone" :title="sel.phone ? '' : 'No phone number on file'" @click="scheduleFollowUp"><HhIcon name="calendar" /> Schedule Follow-Up</button>
          <button class="cx-btn" @click="addNote"><HhIcon name="edit" /> Add Note</button>
          <button class="cx-btn gold" @click="convert"><HhIcon name="swap" /> Convert to Acquisition</button>
        </div>
        <p v-if="notice" class="sl-notice">{{ notice }}</p>
      </div>
      <div v-else class="cx-panel light"><div class="cx-empty">{{ loaded ? 'No seller leads yet.' : 'Loading…' }}</div></div>

      <div class="sl-right">
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="clock" /></span><div><h3>Communication &amp; Activity Timeline</h3></div></div>
          <div class="cx-tabs"><button v-for="t in actTabs" :key="t" :class="{ on: actTab === t }" @click="actTab = t">{{ t }}</button></div>
          <ul v-if="activity.length" class="sl-timeline"><li v-for="(a, i) in activity" :key="i"><span><HhIcon :name="a.icon" /></span><div><b>{{ a.title }}</b><small>{{ a.text }}</small></div><em>{{ dt(a.at) }}</em></li></ul>
          <div v-else class="cx-empty">No messages with this seller yet.</div>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="flag" /></span><div><h3>Upcoming Tasks ({{ sellerTasks.length }})</h3></div><div class="cx-head-right"><button class="cx-btn gold sm" :disabled="!sel || !sel.phone" @click="scheduleFollowUp"><HhIcon name="plus" /></button></div></div>
          <ul v-if="sellerTasks.length" class="sl-tasks"><li v-for="t in sellerTasks" :key="t.id"><input type="checkbox" @change="complete(t)" /> <span>{{ t.title }}</span><em>{{ t.due }}</em></li></ul>
          <div v-else class="cx-empty">No follow-ups scheduled for this seller.</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { onLive } from '@/extensions/elements/element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/live.js';
import { apiSend } from '@/_front/helpers/apiSend.js';
import { dial } from '../dial.js';
const COLS = [
  { key: 'new', label: 'New', icon: 'plus', match: ['New'] },
  { key: 'contacted', label: 'Contacted', icon: 'phone', match: ['Contacted', 'Follow Up'] },
  { key: 'qualified', label: 'Qualified', icon: 'check', match: ['Qualified', 'Appointment'] },
  { key: 'negotiating', label: 'Negotiating', icon: 'handshake', match: ['Offer Made'] },
  { key: 'converted', label: 'Converted', icon: 'checkCircle', match: ['Under Contract', 'Closed'] }
];
export default {
  name: 'SellerLeadsClient',
  emits: ['add', 'import', 'navigate'],
  data() { return { period: 'all', leads: [], followUps: [], threads: [], loaded: false, q: '', page: 1, sel: null, bulk: '', notice: '', actTab: 'All Activity', actTabs: ['All Activity', 'Calls', 'Texts', 'Emails', 'Notes'] }; },
  computed: {
    sellers() { return this.leads.filter(l => !l.leadKind || ['SELLER', 'NEEDS_REVIEW'].includes(l.leadKind)); },
    newLeads() { const wk = Date.now() - 7 * 86400000; return this.sellers.filter(l => l.date && new Date(l.date).getTime() >= wk).length; },
    hot() { return this.sellers.filter(l => ['Qualified', 'Appointment', 'Offer Made'].includes(l.status)); },
    overdue() { return this.followUps.filter(f => f.dueUrgency === 'urgent').length; },
    pipelineValue() { return this.sellers.reduce((s, l) => s + (Number(l.arv) || 0), 0); },
    inPeriod() { if (this.period === 'all') return this.sellers; const now = new Date(), from = this.period === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1).getTime() : Date.now() - Number(this.period) * 86400000; return this.sellers.filter(l => l.date && new Date(l.date + 'T00:00:00').getTime() >= from); },
    columns() { return COLS.map(c => { const items = this.inPeriod.filter(l => c.match.includes(l.status)); return { ...c, items, value: items.reduce((s, l) => s + (Number(l.arv) || 0), 0) }; }); },
    filtered() { const q = this.q.trim().toLowerCase(); return this.sellers.filter(l => !q || [l.name, l.address, l.phone, l.email, l.source, l.sourceDetail].join(' ').toLowerCase().includes(q)); },
    pages() { return Math.max(1, Math.ceil(this.filtered.length / 6)); },
    pageItems() { return this.filtered.slice((this.page - 1) * 6, this.page * 6); },
    pageButtons() { const n = this.pages, p = this.page, s = Math.max(1, Math.min(p - 2, n - 4)); return Array.from({ length: Math.min(5, n) }, (_, i) => s + i); },
    sellerThread() {
      const l = this.sel; if (!l) return null;
      const phone = String(l.phone || '').replace(/\D/g, '').slice(-10), email = String(l.email || '').toLowerCase();
      return this.threads.find(t => (email && String(t.email || '').toLowerCase() === email) || (phone && String(t.phone || '').replace(/\D/g, '').slice(-10) === phone)) || null;
    },
    activity() {
      const t = this.sellerThread; if (!t) return [];
      const kind = m => (t.type === 'Email' ? 'Emails' : /call/i.test(t.type || '') ? 'Calls' : 'Texts');
      return (t.messages || []).slice(-8).reverse().map(m => ({ icon: t.type === 'Email' ? 'mail' : 'message', title: (m.outgoing ? 'Sent' : 'Received') + ' – ' + (t.type || 'Message'), text: String(m.text || '').slice(0, 110), at: m.at || m.sentAt || m.time, kind: kind(m) }))
        .filter(a => this.actTab === 'All Activity' || a.kind === this.actTab);
    },
    lastContact() { const t = this.sellerThread, m = t && (t.messages || [])[(t.messages || []).length - 1]; return t ? `${this.whenOf(m && m.at, t.time)} (${t.type || 'Message'})` : 'No contact yet'; },
    sellerTasks() { const l = this.sel; if (!l) return []; const phone = String(l.phone || '').replace(/\D/g, '').slice(-10); return this.followUps.filter(f => (phone && String(f.phone).replace(/\D/g, '').slice(-10) === phone) || (l.name && f.seller === l.name)).map(f => ({ id: f.id, title: f.notes || `Follow up with ${f.seller}`, due: f.dueDate || (f.dueUrgency === 'urgent' ? 'Overdue' : '') })); },
    nextTask() { return this.sellerTasks[0] || null; },
    prob() {
      const l = this.sel; if (!l) return { pct: 0, why: [] };
      const base = { New: 10, Contacted: 20, 'Follow Up': 25, Appointment: 40, 'Offer Made': 60, 'Under Contract': 90, Closed: 100, Lost: 0 }[l.status];
      let pct = base == null ? 10 : base; const why = ['stage ' + this.chip(l).label];
      if (pct > 0 && pct < 90) {
        if (l.phone) { pct += 5; why.push('phone on file'); }
        if (this.sellerThread) { pct += 5; why.push('active conversation'); }
        if (l.arv) { pct += 5; why.push('ARV set'); }
        if (Number(l.equity) > 0) { pct += 5; why.push('equity'); }
        if (l.motivation) { pct += 5; why.push('motivation noted'); }
      }
      return { pct: Math.min(pct, 100), why };
    },
    insight() {
      const l = this.sel; if (!l) return '';
      const parts = [];
      parts.push(`${l.source || 'Unknown source'} lead, ${l.status.toLowerCase()} stage.`);
      if (!l.phone) parts.push('No phone on file — run SkipBuddy.');
      if (this.sellerThread) parts.push('Has an active conversation in Communications.'); else parts.push('No conversation yet — reach out first.');
      if (!l.arv) parts.push('Add an ARV in the Deal Analyzer to size the offer.');
      return parts.join(' ');
    }
  },
  watch: { q() { this.page = 1; } },
  async mounted() { await this.load(); this.stopLive = onLive(() => this.load()); },
  beforeUnmount() { if (this.stopLive) this.stopLive(); },
  methods: {
    // Today shows the time, anything older shows its date too.
    whenOf(at, time) { const d = at ? new Date(at) : null; if (!d || Number.isNaN(d.getTime())) return time || ''; return d.toDateString() === new Date().toDateString() ? time || '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + (time ? ', ' + time : ''); },
    dialPhone(phone) { if (phone) dial(phone); },
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [l, f, c] = await Promise.all([J('/api/v1/seller-leads'), J('/api/v1/follow-ups'), J('/api/v1/communications')]);
      if (!l && this.loaded) return;
      const openId = this.sel && this.sel.id;
      this.leads = (l && l.leads) || []; this.followUps = (f && f.followUps) || []; this.threads = (c && c.threads) || [];
      this.loaded = true;
      // A link from another page can open one lead (?lead=).
      const id = new URLSearchParams(window.location.search).get('lead'), hit = id && !this.sel && this.sellers.find(l => String(l.id) === id);
      if (hit) { this.sel = hit; this.page = Math.floor(this.filtered.indexOf(hit) / 6) + 1; this.$nextTick(() => this.$el.querySelector('.sl-main')?.scrollIntoView({ block: 'start' })); }
      if (openId) this.sel = this.leads.find(x => x.id === openId) || null;
      if (!this.sel && this.sellers.length) this.sel = this.sellers[0];
    },
    go(path) { this.$emit('navigate', path); },
    select(l) { this.sel = l; this.notice = ''; },
    money(n) { n = Number(n) || 0; return n >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M' : '$' + Math.round(n).toLocaleString('en-US'); },
    chip(l) { const s = l.status; return s === 'Offer Made' ? { label: 'Negotiating', cls: 'yellow' } : s === 'Appointment' ? { label: 'Appointment', cls: 'orange' } : s === 'Qualified' ? { label: 'Qualified', cls: 'orange' } : s === 'Contacted' ? { label: 'Contacted', cls: 'blue' } : s === 'Follow Up' ? { label: 'Follow-Up', cls: 'purple' } : ['Under Contract', 'Closed'].includes(s) ? { label: 'Converted', cls: 'green' } : s === 'Lost' ? { label: 'Lost', cls: 'gray' } : { label: 'New', cls: 'yellow' }; },
    temp(l) { return ['Qualified', 'Appointment', 'Offer Made'].includes(l.status) ? { label: 'Hot', cls: 'red' } : ['Contacted', 'Follow Up'].includes(l.status) ? { label: 'Warm', cls: 'orange' } : { label: 'New', cls: 'gray' }; },
    dt(v) { if (!v) return ''; const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); },
    async post(url, body, ok) {
      this.notice = '';
      try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`); this.notice = ok; await this.load(); }
      catch (e) { this.notice = 'Not done: ' + e.message; }
    },
    scheduleFollowUp() { const l = this.sel; if (!l || !l.phone) return; const note = window.prompt('Follow-up note (what to do next):', 'Follow up with seller'); if (note === null) return; this.post('/api/v1/follow-ups', { seller: l.name || l.email || 'Seller', phone: l.phone, address: l.address, notes: note, priority: 'High' }, 'Follow-up scheduled.'); },
    sendText() { const l = this.sel; if (!l || !l.phone) return; const m = window.prompt('Text to ' + (l.name || l.phone) + ':'); if (!m || !m.trim()) return; this.post('/api/v1/outreach-actions/texts/send', { recipientPhone: l.phone, contactName: l.name || '', message: m.trim() }, 'Text sent to ' + (l.name || l.phone) + '.'); },
    addNote() { const l = this.sel; const note = window.prompt('Note for this seller:'); if (!note || !note.trim()) return; this.post(`/api/v1/leads/${l.id}/touchpoints`, { contactMethod: 'OTHER', direction: 'OUTBOUND', notes: note.trim() }, 'Note added.'); },
    convert() {
      const l = this.sel; if (!l.address) { this.notice = 'Add a property address to this lead before converting it.'; return; }
      if (!window.confirm(`Create an acquisition deal for ${l.address}?`)) return;
      this.post('/api/v1/deal-funnel/deals', { address: l.address, city: l.city, zip: l.zip, seller: l.name || l.email || 'Seller', phone: l.phone, email: l.email, source: l.source, milestoneIndex: 1, arv: l.arv }, 'Converted — the deal is now in Acquisitions.');
    },
    async complete(t) { try { await apiSend(`/api/v1/follow-ups/${t.id}`, 'PATCH', { status: 'COMPLETED' }); await this.load(); } catch (e) { this.notice = 'Not completed: ' + e.message; } },
    runBulk() { const b = this.bulk; this.bulk = ''; if (b === 'classic') this.go('/seller-leads?classic=1'); if (b === 'export') this.exportCsv(); },
    exportCsv() {
      const cell = v => '"' + String(v ?? '').replace(/"/g, '""').replace(/^([=@+-])/, "'$1") + '"';
      const rows = [['Name', 'Email', 'Phone', 'Address', 'City', 'Source', 'Status'], ...this.filtered.map(l => [l.name, l.email, l.phone, l.address, l.city, l.source, l.status])];
      const blob = new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `seller_leads_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    }
  }
};
</script>

<style scoped>
.slc { padding: 0 6px 16px; }
.sl-title { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 18px; }
.sl-ico { font-size: 44px; } .sl-title h1 { margin: 0; font-size: 30px; font-weight: 800; color: #fff; } .sl-title p { margin: 0; color: #dbe5f5; font-size: 14px; font-weight: 600; }
.sl-actions { margin-left: auto; display: flex; gap: 10px; flex-wrap: wrap; } .sl-bulk { width: auto; }
.sl-kpis .cx-kpi small { font-size: 11px; margin-left: 4px; }
.sl-views button { padding: 6px 10px; }
.sl-kanban { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
.sl-col { border-radius: 10px; border: 1px solid rgba(64, 140, 230, .55); background: rgba(8, 22, 46, .9); overflow: hidden; }
.sl-col.converted { border-color: #3fd07b; }
.sl-col-head { display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; background: linear-gradient(180deg, #1a4f99, #0f3470); color: #fff; font-size: 14px; }
.sl-col.converted .sl-col-head { background: linear-gradient(180deg, #1f9a52, #0f6a37); } .sl-col-head span { font-weight: 800; font-size: 13px; }
.sl-col ul { list-style: none; margin: 0; padding: 6px; display: flex; flex-direction: column; gap: 4px; }
.sl-col li { display: grid; grid-template-columns: 8px 34px 1fr 20px; gap: 6px; align-items: center; padding: 4px; border-radius: 6px; cursor: pointer; color: #fff; }
.sl-col li:hover { background: rgba(64, 140, 230, .12); } .sl-col li b { display: block; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .sl-col li small { font-size: 11px; color: #c6d3e8; }
.sl-dot { width: 8px; height: 8px; border-radius: 50%; background: #4fa3e0; } .converted .sl-dot { background: #2fd47a; } .negotiating .sl-dot { background: #e7a434; } .qualified .sl-dot { background: #f1c75b; }
.sl-th { width: 34px; height: 26px; border-radius: 4px; background: #13305a; display: grid; place-items: center; font-size: 13px; } .sl-more { color: #c6d3e8; font-size: 11px; }
.sl-empty { color: #9fb2cf !important; font-size: 12px; display: block !important; text-align: center; }
.sl-main { grid-template-columns: minmax(250px, .9fr) minmax(0, 2fr) minmax(280px, 1.15fr); }
.sl-search { margin-bottom: 8px; background: #fff; color: #13213a; }
.sl-list ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.sl-list li { display: grid; grid-template-columns: 18px 1fr auto; gap: 8px; align-items: center; padding: 7px 8px; border-radius: 8px; cursor: pointer; color: #13213a; }
.sl-list li.on { background: linear-gradient(180deg, #f8d66c, #e4b043); } .sl-list li b { display: block; font-size: 13px; } .sl-list li small { font-size: 11.5px; color: #4a5a75; }
.sl-radio { width: 14px; height: 14px; border-radius: 50%; border: 2px solid #4a5a75; } .sl-list li.on .sl-radio { border-color: #13213a; background: #13213a; box-shadow: inset 0 0 0 2px #f8d66c; }
.sl-pages { display: flex; gap: 4px; justify-content: center; margin-top: 8px; }
.sl-d-head { display: flex; justify-content: space-between; gap: 10px; } .sl-d-head h2 { margin: 0; font-size: 22px; color: #0c1a33; } .sl-d-head p { margin: 4px 0 0; font-size: 13px; color: #13213a; display: flex; gap: 14px; }
.sl-d-meta { text-align: right; font-size: 12px; color: #33445e; display: flex; flex-direction: column; }
.sl-d-grid { display: grid; grid-template-columns: 1fr 1.6fr; gap: 10px; margin: 10px 0; }
.sl-d-photo { border-radius: 10px; background: linear-gradient(180deg, #2a5a8f, #0d2342); color: #fff; padding: 10px; display: flex; flex-direction: column; justify-content: flex-end; min-height: 120px; } .sl-d-photo span { font-size: 34px; margin-bottom: auto; } .sl-d-photo small { color: #dbe5f5; }
.sl-d-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.sl-d-facts div { padding: 6px 8px; border-radius: 8px; border: 1px solid #c9d5e8; background: #fff; } .sl-d-facts small { display: block; font-size: 11px; color: #4a5a75; font-weight: 700; } .sl-d-facts b { font-size: 14px; color: #0c1a33; }
.sl-d-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12.5px; color: #13213a; } .sl-d-row span { padding: 7px 10px; border-radius: 8px; border: 1px solid #c9d5e8; background: #fff; }
.sl-ai { display: grid; grid-template-columns: auto 1fr auto; gap: 12px; align-items: center; margin: 10px 0; padding: 10px; border-radius: 10px; background: linear-gradient(90deg, #0d2342, #13305a); color: #fff; }
.sl-ai > b { color: #f1c75b; font-size: 15px; max-width: 120px; } .sl-ai p { margin: 0; font-size: 12.5px; color: #dbe5f5; }
.sl-prob { padding: 8px 12px; border-radius: 10px; background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; text-align: center; } .sl-prob b { display: block; font-size: 18px; } .sl-prob small { font-size: 11px; }
.sl-btns { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; } .sl-btns .cx-btn { padding: 9px 4px; font-size: 12px; } .sl-btns .dis { opacity: .5; pointer-events: none; }
.sl-notice { margin: 8px 0 0; font-size: 12.5px; color: #0f6a38; }
.sl-right { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.sl-timeline { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; max-height: 260px; overflow: auto; }
.sl-timeline li { display: grid; grid-template-columns: 22px 1fr auto; gap: 8px; font-size: 12px; color: #13213a; } .sl-timeline b { display: block; } .sl-timeline small { color: #4a5a75; } .sl-timeline em { font-style: normal; font-size: 11px; color: #4a5a75; white-space: nowrap; }
.sl-tasks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; } .sl-tasks li { display: grid; grid-template-columns: 18px 1fr auto; gap: 6px; font-size: 12.5px; color: #13213a; } .sl-tasks em { font-style: normal; color: #c42e2a; font-weight: 700; font-size: 11.5px; }
@media (max-width: 1400px) { .sl-main { grid-template-columns: minmax(240px, .9fr) minmax(0, 2fr); } .sl-right { grid-column: span 2; display: grid; grid-template-columns: 1fr 1fr; } .sl-btns { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.sl-period { width: auto; padding: 5px 10px; font-size: 12.5px; margin-right: 8px; }
</style>
