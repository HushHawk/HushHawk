<template>
  <!-- Title & Escrow (Dec 24 notes, item 1): its own workspace, reached from In Escrow on the dashboard or the menu. -->
  <div class="cx-page te">
    <div class="cx-panel te-title">
      <span class="te-ico"><HhIcon name="landmark" /></span>
      <div><h1>Title &amp; Escrow</h1><p>Every title company, escrow deposit and closing requirement in one place.</p></div>
      <div class="te-tiles">
        <button :class="{ on: show === 'escrow' }" @click="show = 'escrow'"><b>{{ counts.escrow }}</b><small>In Escrow</small></button>
        <button :class="{ on: show === 'all' }" @click="show = 'all'"><b>{{ rows.length }}</b><small>All under contract</small></button>
        <button :class="{ on: show === 'open' }" @click="show = 'open'"><b class="cx-down">{{ counts.open }}</b><small>With outstanding items</small></button>
        <button :class="{ on: show === 'soon' }" @click="show = 'soon'"><b>{{ counts.soon }}</b><small>Closing in 30 days</small></button>
      </div>
    </div>

    <div class="cx-panel te-bar">
      <label class="te-search"><HhIcon name="search" /><input v-model="q" class="cx-input" placeholder="Search address, title company, file number, buyer or seller" /></label>
      <select v-model="company" class="cx-input"><option value="">All title companies</option><option v-for="c in companies" :key="c">{{ c }}</option></select>
    </div>

    <p v-if="error" class="cx-down" role="alert">{{ error }}</p>
    <div v-if="!loaded" class="cx-panel cx-empty">Loading…</div>
    <div v-else-if="!shown.length" class="cx-panel cx-empty">{{ rows.length ? 'Nothing matches this view.' : 'No deals are under contract yet. Deals appear here once they reach Under Contract in Acquisitions.' }}</div>

    <div v-else class="cx-panel te-table-wrap">
      <table class="cx-table te-table">
        <thead><tr>
          <th>Property / Deal</th><th>Title company</th><th>Point of contact</th><th>Agent</th><th>Seller / Buyer</th><th>Escrow deposit</th><th>Est. closing</th><th>HUD / settlement</th><th>Outstanding</th>
        </tr></thead>
        <tbody>
          <tr v-for="r in shown" :key="r.id" :class="{ sel: sel && sel.id === r.id }" @click="open(r)">
            <td><b>{{ r.address || '—' }}</b><small>{{ r.city }}</small><small class="te-code">{{ r.code }} · <span class="cx-chip" :class="r.inEscrow ? 'green' : 'blue'">{{ r.stage }}</span></small></td>
            <td>{{ r.titleCompany || 'Not set' }}<small v-if="r.fileNumber">File {{ r.fileNumber }}</small></td>
            <td>{{ r.contact.name || 'Not set' }}<small v-if="r.contact.phone">{{ r.contact.phone }}</small><small v-if="r.contact.email">{{ r.contact.email }}</small></td>
            <td>{{ r.agent || 'Unassigned' }}</td>
            <td><small>Seller</small>{{ r.seller || '—' }}<small>Buyer</small>{{ r.buyer || 'Not assigned yet' }}</td>
            <td><span class="cx-chip" :class="depClass(r.deposit.status)">{{ r.deposit.status }}</span><small v-if="r.deposit.amount">{{ money(r.deposit.amount) }}</small></td>
            <td class="te-nowrap">{{ r.closingDate ? date(r.closingDate) : 'Not set' }}<small v-if="r.closingDate">{{ daysLeft(r.closingDate) }}</small></td>
            <td><span class="cx-chip" :class="hudClass(r.hud.status)">{{ r.hud.status }}</span></td>
            <td><span v-if="r.outstanding.length" class="te-out">{{ r.outstanding.length }} open</span><span v-else class="te-ok"><HhIcon name="check" /> Ready</span></td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- One escrow file -->
    <Teleport to="body"><div v-if="sel" class="te-bg" @click.self="sel = null"><form class="cx-panel te-pop" role="dialog" :aria-label="'Escrow file for ' + sel.address" @submit.prevent="save">
      <div class="cx-head"><span class="cx-ico"><HhIcon name="landmark" /></span><div><h3>{{ sel.address }}</h3><p>{{ sel.city }} · {{ sel.code }} · {{ sel.stage }}</p></div>
        <button type="button" class="cx-btn sm te-x" title="Close" @click="sel = null"><HhIcon name="x" /></button></div>
      <div class="te-grid">
        <div><span>Title company</span><b>{{ sel.titleCompany || 'Not set' }}</b><small v-if="sel.fileNumber">File {{ sel.fileNumber }}</small></div>
        <div><span>Assigned agent</span><b>{{ sel.agent || 'Unassigned' }}</b></div>
        <div><span>Seller</span><b>{{ sel.seller || '—' }}</b></div>
        <div><span>Buyer / assignee</span><b>{{ sel.buyer || 'Not assigned yet' }}</b></div>
        <div><span>Purchase price</span><b>{{ sel.price ? money(sel.price) : '—' }}</b></div>
        <div><span>Estimated closing</span><b>{{ sel.closingDate ? date(sel.closingDate) : 'Not set' }}</b></div>
      </div>
      <fieldset><legend>Point of contact at the title company</legend>
        <div class="te-row3"><input v-model="form.contactName" class="cx-input" maxlength="200" placeholder="Name" /><input v-model="form.contactPhone" class="cx-input" maxlength="40" placeholder="Phone" /><input v-model="form.contactEmail" class="cx-input" maxlength="200" placeholder="Email" /></div>
      </fieldset>
      <fieldset><legend>Escrow funds</legend>
        <div class="te-row2"><label>Deposit amount<input v-model="form.depositAmount" class="cx-input" inputmode="decimal" placeholder="$0" /></label><label>Deposit status<select v-model="form.depositStatus" class="cx-input"><option v-for="s in depositStatuses" :key="s">{{ s }}</option></select></label></div>
      </fieldset>
      <fieldset><legend>Preliminary HUD / settlement statement</legend>
        <div class="te-row2"><label>Status<select v-model="form.hudStatus" class="cx-input"><option v-for="s in hudStatuses" :key="s">{{ s }}</option></select></label><label>Link to the statement<input v-model="form.hudLink" class="cx-input" maxlength="1000" placeholder="https://…" /></label></div>
        <a v-if="sel.hud.link" class="te-link" :href="sel.hud.link" target="_blank" rel="noopener"><HhIcon name="file" /> Open the settlement statement</a>
      </fieldset>
      <fieldset><legend>Outstanding closing requirements</legend>
        <ul class="te-req">
          <li v-for="o in sel.outstanding.filter(o => o.source === 'step')" :key="o.text"><HhIcon name="alert" /> {{ o.text }} <small v-if="o.detail">{{ o.detail }}</small> <em>Tick it in Contracts</em></li>
          <li v-for="(r, i) in form.requirements" :key="i" :class="{ done: r.done }"><label><input v-model="r.done" type="checkbox" /> {{ r.text }}</label><small v-if="r.done && r.by">Signed off by {{ r.by }}</small><button type="button" title="Remove" @click="form.requirements.splice(i, 1)"><HhIcon name="x" /></button></li>
        </ul>
        <div class="te-add"><input v-model="newReq" class="cx-input" maxlength="200" placeholder="Add a requirement (e.g. Payoff letter, HOA estoppel)" @keydown.enter.prevent="addReq" /><button type="button" class="cx-btn sm" :disabled="!newReq.trim()" @click="addReq"><HhIcon name="plus" /> Add</button></div>
      </fieldset>
      <label>Notes<textarea v-model="form.notes" class="cx-input" rows="3" maxlength="4000"></textarea></label>
      <small v-if="sel.updatedBy" class="cx-muted">Last saved by {{ sel.updatedBy }} on {{ dateTime(sel.updatedAt) }}</small>
      <small v-if="saveErr" class="cx-down">{{ saveErr }}</small>
      <div class="te-btns"><button type="button" class="cx-btn" @click="go('/contracts?deal=' + encodeURIComponent(sel.id))"><HhIcon name="file" /> Open in Contracts</button><button type="button" class="cx-btn" @click="sel = null">Cancel</button><button class="cx-btn gold" :disabled="saving">{{ saving ? 'Saving…' : 'Save' }}</button></div>
    </form></div></Teleport>
  </div>
</template>

<script>
import { isPathOpen } from '@/_front/components/hushhawkNav.js';
export default {
  name: 'TitleEscrowView',
  data: () => ({ rows: [], loaded: false, error: '', q: '', company: '', show: 'escrow', sel: null, form: {}, newReq: '', saving: false, saveErr: '', depositStatuses: [], hudStatuses: [] }),
  computed: {
    companies() { return [...new Set(this.rows.map(r => r.titleCompany).filter(Boolean))].sort(); },
    counts() { return { escrow: this.rows.filter(r => r.inEscrow).length, open: this.rows.filter(r => r.outstanding.length).length, soon: this.rows.filter(r => this.within30(r.closingDate)).length }; },
    shown() {
      const q = this.q.trim().toLowerCase();
      return this.rows.filter(r => (this.show === 'all' || (this.show === 'escrow' && r.inEscrow) || (this.show === 'open' && r.outstanding.length) || (this.show === 'soon' && this.within30(r.closingDate)))
        && (!this.company || r.titleCompany === this.company)
        && (!q || [r.address, r.city, r.code, r.titleCompany, r.fileNumber, r.seller, r.buyer, r.contact.name].join(' ').toLowerCase().includes(q)));
    }
  },
  mounted() {
    const p = new URLSearchParams(window.location.search);
    if (['all', 'escrow', 'open', 'soon'].includes(p.get('show'))) this.show = p.get('show');
    this.load().then(() => { const d = p.get('deal'); const r = d && this.rows.find(x => x.id === d); if (r) this.open(r); });
  },
  methods: {
    async load() {
      try {
        const r = await fetch('/api/v1/title-escrow'), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Title & Escrow could not be loaded.');
        this.rows = j.rows || []; this.depositStatuses = j.depositStatuses || []; this.hudStatuses = j.hudStatuses || []; this.error = '';
        if (this.show === 'escrow' && !this.rows.some(x => x.inEscrow) && this.rows.length) this.show = 'all';
      } catch (e) { this.error = e.message; } finally { this.loaded = true; }
    },
    open(r) {
      this.sel = r; this.saveErr = ''; this.newReq = '';
      this.form = { contactName: r.contact.name, contactPhone: r.contact.phone, contactEmail: r.contact.email, depositAmount: r.deposit.amount || '', depositStatus: r.deposit.status, hudStatus: r.hud.status, hudLink: r.hud.link, notes: r.notes, requirements: r.requirements.map(x => ({ ...x })) };
    },
    addReq() { const t = this.newReq.trim(); if (!t) return; this.form.requirements.push({ text: t, done: false }); this.newReq = ''; },
    async save() {
      this.saving = true; this.saveErr = '';
      try {
        const r = await fetch('/api/v1/title-escrow/' + encodeURIComponent(this.sel.id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.form) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Could not save.');
        const id = this.sel.id; await this.load(); this.sel = null;
        if (window.showHushHawkToast) window.showHushHawkToast('Saved', 'The escrow file for ' + (this.rows.find(x => x.id === id) || {}).address + ' is updated.', 'success');
      } catch (e) { this.saveErr = e.message; } finally { this.saving = false; }
    },
    go(path) {
      if (!isPathOpen(path)) { if (window.showHushHawkToast) window.showHushHawkToast('Paused while we test', 'That page is not open right now.', 'info'); return; }
      if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path;
    },
    within30(v) { const t = new Date(v).getTime(); return Boolean(v) && t - Date.now() <= 30 * 864e5 && t >= Date.now() - 864e5; },
    daysLeft(v) { const d = Math.round((new Date(v).getTime() - Date.now()) / 864e5); return d < 0 ? Math.abs(d) + ' days past' : d === 0 ? 'Today' : d + ' days left'; },
    depClass(s) { return s === 'Verified' ? 'green' : s === 'Received' ? 'blue' : 'pink'; },
    hudClass(s) { return s === 'Approved' ? 'green' : s === 'Preliminary received' ? 'blue' : 'gray'; },
    money(n) { return '$' + Math.round(Number(n) || 0).toLocaleString('en-US'); },
    date(v) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); },
    dateTime(v) { try { return new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET'; } catch (e) { return ''; } }
  }
};
</script>

<style scoped>
.te-title { display: flex; flex-wrap: wrap; gap: 14px 18px; align-items: center; padding: 16px 18px; }
.te-ico { width: 52px; height: 52px; border-radius: 14px; display: grid; place-items: center; font-size: 26px; color: #f3d27c; background: rgba(241, 199, 91, .14); border: 1px solid rgba(241, 199, 91, .4); }
.te-title h1 { margin: 0; font-size: 26px; } .te-title p { margin: 2px 0 0; color: var(--cx-sub, #b9c6db); font-size: 13.5px; }
.te-tiles { margin-left: auto; display: flex; gap: 8px; flex-wrap: wrap; }
.te-tiles button { min-width: 120px; padding: 8px 12px; border-radius: 10px; border: 1px solid rgba(86, 160, 255, .45); background: rgba(10, 25, 50, .5); color: #e8eef8; text-align: left; cursor: pointer; display: flex; flex-direction: column; }
.te-tiles button.on { border-color: #f3d27c; background: rgba(241, 199, 91, .16); } .te-tiles b { font-size: 22px; } .te-tiles small { font-size: 12px; color: #b9c6db; }
.te-bar { display: flex; gap: 10px; align-items: center; padding: 10px 12px; margin-top: 10px; } .te-bar select { max-width: 240px; }
.te-search { flex: 1; display: flex; align-items: center; gap: 8px; } .te-search input { flex: 1; }
.te-table-wrap { margin-top: 10px; overflow: auto; max-height: calc(100vh - 290px); padding: 0; }
.te-table { min-width: 1250px; } .te-table th { position: sticky; top: 0; z-index: 1; }
.te-table td { vertical-align: top; } .te-table td small { display: block; font-size: 11.5px; color: var(--cx-sub, #8a9ab3); }
.te-table tbody tr { cursor: pointer; } .te-table tbody tr:hover, .te-table tbody tr.sel { background: rgba(241, 199, 91, .08); }
.te-code { margin-top: 3px; } .te-nowrap { white-space: nowrap; }
.te-out { display: inline-block; padding: 2px 9px; border-radius: 10px; background: #fde0de; color: #a4231b; font-weight: 700; font-size: 12px; }
.te-ok { display: inline-flex; gap: 4px; align-items: center; color: #2fbf71; font-weight: 700; font-size: 12.5px; }
.te-bg { position: fixed; inset: 0; z-index: 9000; background: rgba(2, 8, 20, .6); display: grid; place-items: center; padding: 16px; }
.te-pop { width: min(760px, 100%); max-height: 92vh; overflow: auto; display: flex; flex-direction: column; gap: 12px; position: relative; padding: 18px; }
.te-pop .cx-head p { margin: 2px 0 0; color: var(--cx-sub, #b9c6db); font-size: 12.5px; } .te-x { position: absolute; top: 12px; right: 12px; }
.te-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; } .te-grid div { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border-radius: 8px; background: rgba(255, 255, 255, .04); }
.te-grid span { font-size: 11.5px; color: var(--cx-sub, #8a9ab3); text-transform: uppercase; letter-spacing: .03em; } .te-grid small { font-size: 12px; color: var(--cx-sub, #8a9ab3); }
.te-pop fieldset { border: 1px solid rgba(86, 160, 255, .3); border-radius: 10px; padding: 10px 12px; margin: 0; } .te-pop legend { padding: 0 6px; font-weight: 700; font-size: 13px; }
.te-pop label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
.te-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .te-row3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; }
.te-req { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 6px; } .te-req li { display: flex; gap: 8px; align-items: center; font-size: 13px; }
.te-req li > label { flex-direction: row; align-items: center; gap: 6px; font-size: 13px; } .te-req li.done > label { text-decoration: line-through; opacity: .7; }
.te-req em { margin-left: auto; font-size: 11.5px; color: var(--cx-sub, #8a9ab3); font-style: normal; } .te-req small { color: var(--cx-sub, #8a9ab3); font-size: 11.5px; }
.te-req button { margin-left: auto; border: 0; background: transparent; color: inherit; cursor: pointer; } .te-req :deep(svg) { flex: none; }
.te-add { display: flex; gap: 8px; } .te-add input { flex: 1; }
.te-link { display: inline-flex; gap: 6px; align-items: center; margin-top: 8px; color: #7cb8ff; font-size: 13px; }
.te-btns { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
@media (max-width: 700px) { .te-grid, .te-row2, .te-row3 { grid-template-columns: 1fr; } .te-tiles { margin-left: 0; } }
</style>
