<template>
  <div class="cx-page ct">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="users" /></span>
      <div><h1>Contacts</h1><p>Contact Center</p></div>
      <div class="ct-motto">All your people. One place.</div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" :disabled="busy" @click="addContact"><HhIcon name="userPlus" /> Add Contact</button>
        <button class="cx-btn gold" @click="go('/contacts?classic=1')"><HhIcon name="upload" /> Import</button>
        <button class="cx-btn gold" @click="exportCsv"><HhIcon name="list" /> Export List</button>
      </div>
    </div>

    <div class="ct-cats">
      <button v-for="c in cats.filter(x => !x.listOnly)" :key="c.key" class="ct-cat" :class="{ on: cat === c.key }" @click="cat = c.key; page = 1"><HhIcon :name="c.icon" :size="30" /><div><span>{{ c.label }}</span><strong>{{ c.items.length.toLocaleString('en-US') }}</strong></div></button>
    </div>

    <div class="cx-panel ct-filters">
      <label class="ct-search"><HhIcon name="search" /><input v-model="q" placeholder="Search contacts by name, company, phone, email, or tag…" /></label>
      <select v-model="cat" class="cx-input"><option v-for="c in cats" :key="c.key" :value="c.key">{{ c.key === 'all' ? 'All Categories' : c.label }}</option></select>
      <select v-model="status" class="cx-input"><option value="">All Status</option><option v-for="s in statuses" :key="s">{{ s }}</option></select>
      <button class="cx-btn" @click="q = ''; cat = 'all'; status = ''"><HhIcon name="refresh" /> Reset</button>
    </div>

    <div class="ct-grid">
      <div class="cx-panel light ct-table">
        <div class="cx-table-wrap"><table class="cx-table light ct-fixed"><colgroup><col style="width:27%"><col style="width:16%"><col style="width:17%"><col style="width:25%"><col style="width:15%"></colgroup><thead><tr><th>Name / Company</th><th>Category</th><th>Phone</th><th>Email</th><th>Status</th></tr></thead>
          <tbody><tr v-for="c in pageRows" :key="c.id" :class="{ on: sel && sel.id === c.id }" @click="sel = c">
            <td><div class="ct-who"><span class="ct-av" :class="avClass(c)">{{ c.initials || initials(c.name) }}</span><div><b>{{ c.name }}</b><small>{{ c.company || c.property || '—' }}</small></div></div></td>
            <td><span class="ct-type"><HhIcon :name="catOf(c).icon" /> {{ catOf(c).short }}</span></td>
            <td><span class="ct-ic"><HhIcon name="phone" /> {{ c.phone || '—' }}</span></td>
            <td><span class="ct-ic ct-mail"><HhIcon name="mail" /> {{ c.email || '—' }}</span></td>
            <td><span class="cx-chip" :class="c.status ? 'green' : 'gray'">{{ c.status || 'No status' }}</span></td></tr>
            <tr v-if="!pageRows.length"><td colspan="5" class="cx-muted">{{ loaded ? 'No contacts match.' : 'Loading contacts…' }}</td></tr></tbody></table></div>
        <div class="ct-foot"><span>Showing {{ filtered.length ? (page - 1) * per + 1 : 0 }}–{{ Math.min(page * per, filtered.length) }} of {{ filtered.length.toLocaleString('en-US') }} contacts</span>
          <span class="ct-pages"><button class="cx-btn sm" :disabled="page === 1" @click="page--"><HhIcon name="arrowLeft" /></button><button v-for="n in pageNums" :key="n" class="cx-btn sm" :class="{ gold: n === page }" @click="page = n">{{ n }}</button><button class="cx-btn sm" :disabled="page >= pages" @click="page++"><HhIcon name="arrowRight" /></button></span></div>
      </div>

      <div class="cx-panel ct-detail">
        <div v-if="!sel" class="cx-empty">Select a contact.</div>
        <template v-else>
          <div class="ct-top"><span class="ct-big-av">{{ sel.initials || initials(sel.name) }}</span><div><h2>{{ sel.name }}</h2><p>{{ sel.company || sel.property || 'No company on file' }}</p><span class="ct-badge"><HhIcon :name="catOf(sel).icon" /> {{ catOf(sel).label }}</span></div><button class="cx-btn sm ct-edit" :disabled="busy" @click="startEdit"><HhIcon name="edit" /> Edit</button></div>
          <form v-if="ef" class="ct-ef" @submit.prevent="saveEdit">
            <label>Name<input v-model="ef.name" class="cx-input" required /></label><label>Company<input v-model="ef.company" class="cx-input" /></label>
            <label>Category<select v-model="ef.type" class="cx-input"><option v-for="t in ['Seller', 'Cash Buyer', 'Lender', 'Contractor', 'Title', 'Realtor', 'Partner', 'Owner']" :key="t">{{ t }}</option></select></label>
            <label>Phone<input v-model="ef.phone" class="cx-input" /></label><label>Email<input v-model="ef.email" type="email" class="cx-input" /></label><label>Tags (comma separated)<input v-model="ef.tagsInput" class="cx-input" /></label>
            <label class="ct-ef-wide">Notes<textarea v-model="ef.notes" class="cx-input" rows="2"></textarea></label>
            <div class="ct-ef-wide ct-ef-btns"><button class="cx-btn gold sm" :disabled="busy"><HhIcon name="save" /> Save</button><button type="button" class="cx-btn sm" @click="ef = null">Cancel</button></div>
          </form>
          <div class="ct-acts">
            <a class="cx-btn gold" :class="{ dis: !sel.phone }" :href="sel.phone ? 'tel:' + sel.phone : undefined" @click.prevent="dialPhone(sel.phone)"><HhIcon name="phone" /> Call</a>
            <button class="cx-btn gold" :disabled="!sel.phone || busy" :title="sel.phone ? '' : 'No phone number on file'" @click="sendText"><HhIcon name="message" /> Text</button>
            <a class="cx-btn gold" :class="{ dis: !sel.email }" :href="sel.email ? 'mailto:' + sel.email : undefined"><HhIcon name="mail" /> Email</a>
          </div>
          <ul class="ct-links">
            <li :class="{ 'cx-paused': paused('/properties') }" @click="go('/properties')"><HhIcon name="home" /> Linked Properties <b>{{ sel.property ? 1 : 0 }}</b><HhIcon name="chevronRight" /></li>
            <li :class="{ 'cx-paused': paused('/contracts') }" @click="go('/contracts')"><HhIcon name="file" /> Transactions <b>{{ deals.length }}</b><HhIcon name="chevronRight" /></li>
            <li @click="go('/communications')"><HhIcon name="calendar" /> Activity History <b>{{ threadCount }}</b><HhIcon name="chevronRight" /></li>
            <li><HhIcon name="tag" /> Tags / Lists <span class="ct-tags"><em v-for="t in (sel.tags || []).slice(0, 3)" :key="t">{{ t }}</em></span></li>
          </ul>
          <div v-if="sel.notes" class="ct-note"><HhIcon name="info" /> {{ sel.notes }}</div>
          <p class="cx-muted">Last touch: {{ sel.lastTouch ? dt(sel.lastTouch) : '—' }}</p>
        </template>
      </div>
    </div>

    <p v-if="notice" class="ct-notice">{{ notice }}</p>
    <div class="cx-panel ct-actions">
      <button class="cx-btn gold" :class="{ 'cx-paused': paused('/direct-mail') }" @click="go('/direct-mail')"><HhIcon name="mail" /> Send Letter</button>
      <button class="cx-btn" :class="{ 'cx-paused': paused('/marketing') }" @click="go('/marketing')"><HhIcon name="megaphone" /> Add to Marketing</button>
      <button class="cx-btn" :disabled="!sel || busy" @click="createTask"><HhIcon name="checkSquare" /> Create Task</button>
      <button class="cx-btn" :class="{ 'cx-paused': paused('/calendar') }" title="Opens a new calendar appointment with this contact" @click="go(sel ? '/calendar?new=appt&title=' + encodeURIComponent('Meet ' + (sel.name || '')) + '&address=' + encodeURIComponent(sel.property || '') + '&notes=' + encodeURIComponent(sel.phone ? 'Phone: ' + sel.phone : '') : '/calendar')"><HhIcon name="calendar" /> Schedule</button>
    </div>
  </div>
</template>

<script>
import { onLive } from '../live.js';
import { dial } from '../dial.js';
import { isPathOpen } from '@/_front/components/hushhawkNav.js';
const CATS = [
  { key: 'all', label: 'All Contacts', short: 'All', icon: 'users', test: (c, q) => Boolean(q) || !c.automated },
  { key: 'owner', label: 'Owners / Sellers', short: 'Seller', icon: 'home', test: c => !c.automated && /seller|owner/i.test(c.type) },
  { key: 'buyer', label: 'Buyers', short: 'Buyer', icon: 'handshake', test: c => /buyer/i.test(c.type) },
  { key: 'lender', label: 'Lenders', short: 'Lender', icon: 'landmark', test: c => /lender|bank/i.test(c.type) },
  { key: 'contractor', label: 'Contractors', short: 'Contractor', icon: 'hardHat', test: c => /contractor/i.test(c.type) },
  { key: 'partner', label: 'Team & Partners', short: 'Partner', icon: 'users', test: c => /team|partner|title|realtor|agent/i.test(c.type) },
  // Choosable in the list only: DocuSign, alerts and other systems are not people to call.
  { key: 'auto', label: 'Automatic Senders', short: 'System', icon: 'mail', listOnly: true, test: c => c.automated }
];
export default {
  name: 'ContactsClientView',
  emits: ['navigate'],
  data: () => ({ contacts: [], allDeals: [], deals: [], threads: [], loaded: false, q: '', cat: 'all', status: '', page: 1, per: 6, sel: null, notice: '', busy: false, ef: null }),
  computed: {
    cats() { return CATS.map(c => ({ ...c, items: this.contacts.filter(x => c.test(x)) })); },
    statuses() { return [...new Set(this.contacts.map(c => c.status).filter(Boolean))]; },
    filtered() {
      const q = this.q.trim().toLowerCase(), cat = CATS.find(c => c.key === this.cat) || CATS[0];
      return this.contacts.filter(c => cat.test(c, q) && (!this.status || c.status === this.status) && (!q || [c.name, c.company, c.phone, c.email, (c.tags || []).join(' '), c.property].join(' ').toLowerCase().includes(q)));
    },
    pages() { return Math.max(1, Math.ceil(this.filtered.length / this.per)); },
    pageNums() { const s = Math.max(1, Math.min(this.page - 2, this.pages - 4)); return Array.from({ length: Math.min(5, this.pages) }, (_, i) => s + i); },
    pageRows() { return this.filtered.slice((this.page - 1) * this.per, this.page * this.per); },
    threadCount() { const s = this.sel; if (!s) return 0; const p = (s.phone || '').replace(/\D/g, '').slice(-10), e = (s.email || '').toLowerCase(); return this.threads.filter(t => (p && (t.phone || '').replace(/\D/g, '').slice(-10) === p) || (e && (t.email || '').toLowerCase() === e)).length; }
  },
  watch: { q() { this.page = 1; }, status() { this.page = 1; }, filtered(v) { if (!this.sel || !v.includes(this.sel)) this.sel = v[0] || null; }, sel() { this.syncDeals(); } },
  async mounted() { this.q = (new URLSearchParams(window.location.search).get('q') || '').slice(0, 120); await this.load(); if (this.q && this.filtered.length) this.sel = this.filtered[0]; this.stopLive = onLive(() => this.load()); },
  beforeUnmount() { if (this.stopLive) this.stopLive(); },
  methods: {
    dialPhone(phone) { if (phone) dial(phone); },
    async load() {
      const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
      const [c, d, t] = await Promise.all([J('/api/v1/contacts'), J('/api/v1/deal-funnel'), J('/api/v1/communications')]);
      if (!c && this.loaded) return;
      const openId = this.sel && this.sel.id;
      this.contacts = (c && c.contacts) || []; this.threads = (t && t.threads) || [];
      this.allDeals = ((d && d.milestones) || []).flatMap(m => m.deals || []);
      this.loaded = true; this.sel = (openId && this.contacts.find(x => x.id === openId)) || this.filtered[0] || null; this.syncDeals();
    },
    syncDeals() { const n = (this.sel && this.sel.name || '').toLowerCase(); this.deals = n ? (this.allDeals || []).filter(x => [x.seller, x.buyer].some(v => (v || '').toLowerCase() === n)) : []; },
    go(p) { this.$emit('navigate', p); },
    paused(p) { return !isPathOpen(p); },
    catOf(c) { return CATS.slice(1).find(x => x.test(c)) || { label: c.type || 'Contact', short: c.type || 'Contact', icon: 'user' }; },
    initials(n) { return String(n || '?').split(/[\s@._-]+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase(); },
    avClass(c) { return /buyer/i.test(c.type) ? 'navy' : 'gold'; },
    dt(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); },
    async call(url, method, body) { const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; },
    async run(fn, ok) { this.busy = true; this.notice = ''; try { await fn(); this.notice = ok; await this.load(); } catch (e) { this.notice = 'Not done: ' + e.message; } this.busy = false; },
    startEdit() { const c = this.sel; this.ef = { name: c.name, company: c.company, type: c.type || 'Seller', phone: c.phone, email: c.email, tagsInput: (c.tags || []).join(', '), notes: c.notes }; },
    saveEdit() { const id = this.sel.id, f = this.ef; this.run(async () => { const r = await this.call('/api/v1/contacts/' + encodeURIComponent(id), 'PATCH', f); this.ef = null; return r; }, f.name + ' updated.').then(() => { this.sel = this.contacts.find(c => c.id === id) || this.sel; }); },
    addContact() {
      const name = window.prompt('Contact name:'); if (!name) return;
      const type = window.prompt('Category (Seller, Cash Buyer, Lender, Contractor, Partner):', 'Seller') || 'Seller';
      const phone = window.prompt('Phone (optional):', '') || ''; const email = window.prompt('Email (optional):', '') || '';
      this.run(() => this.call('/api/v1/contacts', 'POST', { name, type, phone, email }), name + ' added to contacts.');
    },
    sendText() { const s = this.sel, m = window.prompt('Text to ' + s.name + ':'); if (!m) return; this.run(() => this.call('/api/v1/outreach-actions/texts/send', 'POST', { recipientPhone: s.phone, contactName: s.name, message: m }), 'Text sent.'); },
    createTask() { const s = this.sel, t = window.prompt('Task:', 'Follow up with ' + s.name); if (!t) return; this.run(() => this.call('/api/v1/tasks', 'POST', { title: t, category: 'Follow-Up', priority: 'Medium', dueDate: new Date(Date.now() + 864e5).toLocaleDateString('en-US') }), 'Task created.'); },
    exportCsv() {
      const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const rows = [['Name', 'Company', 'Category', 'Phone', 'Email', 'Status', 'Tags'], ...this.filtered.map(c => [c.name, c.company, c.type, c.phone, c.email, c.status, (c.tags || []).join('; ')])];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'contacts.csv'; a.click();
    }
  }
};
</script>

<style scoped>
.ct-motto { padding-left: 20px; border-left: 1px solid rgba(233, 196, 106, .5); font-size: 22px; color: #fff; font-weight: 500; }
.ct-cats { display: grid; grid-template-columns: repeat(6, 1fr); gap: 12px; }
.ct-cat { display: flex; align-items: center; gap: 14px; padding: 14px 18px; border-radius: 14px; border: 1px solid var(--cx-line); background: linear-gradient(180deg, rgba(16, 36, 70, .95), rgba(8, 20, 42, .95)); color: var(--cx-gold); cursor: pointer; text-align: left; transition: transform .15s, border-color .15s; }
.ct-cat:hover { transform: translateY(-1px); border-color: rgba(233, 196, 106, .6); } .ct-cat span { display: block; font-size: 14px; font-weight: 700; color: #fff; } .ct-cat strong { font-size: 30px; font-weight: 800; color: #fff; line-height: 1.1; }
.ct-cat.on { background: linear-gradient(180deg, #f3d27c, #d6a446); border-color: #e9c46a; color: #1b1408; } .ct-cat.on span, .ct-cat.on strong { color: #1b1408; }
.ct-filters { display: grid; grid-template-columns: 1fr 220px 200px auto; gap: 12px; padding: 10px 14px; }
.ct-search { display: flex; align-items: center; gap: 8px; padding: 0 12px; border-radius: 10px; background: #fff; color: #33445e; } .ct-search input { flex: 1; height: 38px; border: 0; outline: none; background: transparent !important; font: 500 13.5px 'Inter', sans-serif; color: #13213a; }
.ct-grid { display: grid; grid-template-columns: 1fr 400px; gap: 12px; align-items: start; }
.ct-table { padding: 0; overflow: hidden; } .ct-fixed { table-layout: fixed; width: 100%; } .ct-fixed td, .ct-fixed th { overflow: hidden; text-overflow: ellipsis; } .ct-fixed td { white-space: nowrap; } .ct-fixed .cx-chip { max-width: 100%; overflow: hidden; text-overflow: ellipsis; } .ct-table tbody tr { cursor: pointer; } .ct-table tbody tr.on td { background: #fff6dc; }
.ct-who { display: flex; gap: 10px; align-items: center; } .ct-who b { display: block; font-size: 14px; color: #0c1a33; } .ct-who small { color: #4a5a75; font-size: 12px; } .ct-who > div { min-width: 0; max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ct-av { flex: none; width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: 13px; } .ct-av.gold { background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; } .ct-av.navy { background: linear-gradient(180deg, #1d4a85, #0e2c58); color: #fff; }
.ct-type { display: inline-flex; gap: 6px; align-items: center; padding: 4px 12px; border-radius: 99px; background: #e8eef8; color: #13213a; font-weight: 700; font-size: 12.5px; } .ct-type .hh-icon { color: #b8861b; }
.ct-ic { display: inline-flex; gap: 6px; align-items: center; font-size: 12.5px; color: #13213a; white-space: nowrap; } .ct-mail { max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
.ct-foot { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; color: #4a5a75; font-size: 13px; } .ct-pages { display: flex; gap: 5px; }
.ct-detail { display: flex; flex-direction: column; gap: 14px; }
.ct-top { display: flex; gap: 14px; align-items: center; } .ct-top > div { min-width: 0; } .ct-top h2 { margin: 0; font-family: 'Inter', Arial, sans-serif; font-weight: 800; letter-spacing: -.01em; font-size: 22px; line-height: 1.2; color: #fff; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } .ct-top p { margin: 2px 0 6px; color: var(--cx-sub); font-size: 13px; }
.ct-big-av { flex: none; width: 76px; height: 76px; border-radius: 50%; display: grid; place-items: center; font-size: 26px; font-weight: 800; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; box-shadow: 0 0 0 4px rgba(233, 196, 106, .18); }
.ct-badge { display: inline-flex; gap: 6px; align-items: center; padding: 4px 12px; border-radius: 99px; border: 1px solid rgba(110, 170, 240, .5); color: #cfe2ff; font-size: 12.5px; font-weight: 700; }
.ct-acts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; } .ct-acts .cx-btn { padding: 11px; font-size: 15px; } .ct-acts .dis { opacity: .45; pointer-events: none; }
.ct-links { list-style: none; margin: 0; padding: 0; } .ct-links li { display: flex; align-items: center; gap: 12px; padding: 12px 4px; border-bottom: 1px solid var(--cx-line); font-size: 15px; font-weight: 600; color: #fff; cursor: pointer; }
.ct-links li > .hh-icon:first-child { color: var(--cx-gold); font-size: 18px; } .ct-links b { margin-left: auto; } .ct-links li > .hh-icon:last-child { color: var(--cx-sub); }
.ct-tags { margin-left: auto; display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; } .ct-tags em { font-style: normal; font-size: 11px; padding: 2px 8px; border-radius: 99px; background: rgba(255, 255, 255, .08); color: #dbe5f5; font-weight: 600; }
.ct-note { display: flex; gap: 8px; font-size: 12.5px; color: #dbe5f5; padding: 10px; border-radius: 10px; background: rgba(255, 255, 255, .04); } .ct-note .hh-icon { color: var(--cx-gold); flex: none; }
.ct-actions { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; padding: 12px 16px; } .ct-actions .cx-btn { padding: 13px; font-size: 15px; } .ct-actions .cx-btn:not(.gold) { border-color: rgba(233, 196, 106, .6); }
.ct-notice { margin: 0; padding: 8px 12px; border-radius: 10px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 13px; }
@media (max-width: 1350px) { .ct-cats { grid-template-columns: repeat(3, 1fr); } .ct-grid { grid-template-columns: 1fr; } .ct-motto { display: none; } }
.ct-edit { margin-left: auto; align-self: flex-start; }
.ct-ef { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 10px 0; padding: 10px; border-radius: 10px; background: rgba(255, 255, 255, .06); } .ct-ef label { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; font-weight: 700; min-width: 0; } .ct-ef-wide { grid-column: 1 / -1; } .ct-ef-btns { display: flex; gap: 6px; flex-direction: row !important; }
</style>
