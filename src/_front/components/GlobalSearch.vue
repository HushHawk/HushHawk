<template>
  <div ref="root" class="gs">
    <label class="global-search gs-box">
      <HhIcon name="search" />
      <input ref="input" v-model="q" type="text" role="combobox" autocomplete="off" placeholder="Search parcels, contracts, sellers, buyers, or addresses..." aria-label="Global search"
        :aria-expanded="open" aria-controls="gs-list" @input="onInput" @focus="open = q.trim().length > 1" @keydown="onKey" />
      <button v-if="q" type="button" class="gs-x" aria-label="Clear search" @click.prevent="clear">✕</button>
    </label>
    <Teleport to="body">
      <div v-if="open && q.trim().length > 1" id="gs-list" ref="pop" class="gs-pop" role="listbox" :style="popStyle">
        <p v-if="state === 'error'" class="gs-note">{{ error }}</p>
        <p v-else-if="state === 'loading' && !results.length" class="gs-note">Searching…</p>
        <p v-else-if="!results.length" class="gs-note">Nothing found for “{{ q.trim() }}”.</p>
        <a v-for="(r, i) in top" :key="r.type + r.id" :href="r.path" role="option" :aria-selected="i === at" :class="{ on: i === at }" @mouseenter="at = i" @click="leave">
          <HhIcon :name="r.icon" /><span><b>{{ r.head }}</b><small>{{ r.sub }}</small></span><em>{{ r.label }}</em>
        </a>
        <button v-if="results.length" type="button" class="gs-all" @click="showAll">See all {{ results.length }} result{{ results.length === 1 ? '' : 's' }} <kbd>Enter</kbd></button>
      </div>
      <div v-if="full" class="gs-back" @mousedown.self="full = false" @keydown.esc="full = false">
        <div ref="dialog" class="gs-full" role="dialog" aria-modal="true" aria-label="Search results" tabindex="-1">
          <header><div><h3>Results for “{{ q.trim() }}”</h3><p>{{ results.length }} found</p></div><button type="button" class="gs-x" aria-label="Close results" @click="full = false">✕</button></header>
          <p v-if="state === 'loading'" class="gs-note">Searching…</p>
          <p v-else-if="!results.length" class="gs-note">{{ error || 'Nothing found. Try part of the address, a name, a phone number or a parcel number.' }}</p>
          <section v-for="g in groups" :key="g.label"><h4>{{ g.label }} ({{ g.rows.length }})</h4>
            <a v-for="r in g.rows" :key="r.type + r.id" :href="r.path" @click="leave"><HhIcon :name="r.icon" /><span><b>{{ r.head }}</b><small>{{ r.sub }}</small></span></a>
          </section>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script>
// The search bar in the header of every page: matches while typing, Enter opens every result, a click opens the record.
const enc = encodeURIComponent;
const KIND = {
  PROPERTY: { label: 'Property', many: 'Properties', icon: 'home', path: r => '/properties?property=' + enc(r.id) },
  CONTRACT: { label: 'Contract', many: 'Contracts', icon: 'file', path: r => '/contracts?deal=' + enc(r.id) },
  PERSON: { label: 'Seller', many: 'Sellers and leads', icon: 'users', path: r => (r.data && r.data.lead_id ? '/seller-leads?lead=' + enc(r.data.lead_id) : '/contacts?q=' + enc(r.title)) },
  CONTACT: { label: 'Contact', many: 'Contacts', icon: 'users', path: r => '/contacts?q=' + enc(r.title) },
  BUYER: { label: 'Buyer', many: 'Buyers', icon: 'handshake', path: r => '/cash-buyers?q=' + enc(r.title) },
  BUSINESS: { label: 'Business', many: 'Businesses', icon: 'landmark', path: r => '/contacts?q=' + enc(r.title) },
  EVENT: { label: 'County record', many: 'County records', icon: 'signal', path: r => (r.data && r.data.property_id ? '/properties?property=' + enc(r.data.property_id) : '/county-data') }
};
export default {
  name: 'GlobalSearch',
  data: () => ({ q: '', open: false, full: false, results: [], state: '', error: '', at: -1, popStyle: {} }),
  computed: {
    top() { return this.results.slice(0, 8); },
    groups() { return Object.values(KIND).map(k => ({ label: k.many, rows: this.results.filter(r => r.label === k.label) })).filter(g => g.rows.length); }
  },
  watch: { open(on) { if (on) this.$nextTick(this.place); } },
  mounted() { document.addEventListener('pointerdown', this.away); window.addEventListener('resize', this.place); },
  beforeUnmount() { clearTimeout(this.timer); if (this.ctl) this.ctl.abort(); document.removeEventListener('pointerdown', this.away); window.removeEventListener('resize', this.place); },
  methods: {
    place() { if (!this.$refs.root) return; const r = this.$refs.root.getBoundingClientRect(), w = Math.min(Math.max(r.width, 420), window.innerWidth - 16); this.popStyle = { left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px', top: r.bottom + 6 + 'px', width: w + 'px' }; },
    away(e) { if (this.open && !this.$refs.root.contains(e.target) && !(this.$refs.pop && this.$refs.pop.contains(e.target))) this.open = false; },
    onInput() { this.at = -1; clearTimeout(this.timer); this.open = this.q.trim().length > 1; if (!this.open) { this.results = []; this.state = ''; return; } this.state = 'loading'; this.timer = setTimeout(this.search, 220); },
    async search() {
      const q = this.q.trim(); if (q.length < 2) return;
      if (this.ctl) this.ctl.abort();
      const ctl = this.ctl = new AbortController(); this.state = 'loading'; this.error = '';
      try {
        const res = await fetch('/api/v1/search?q=' + enc(q), { signal: ctl.signal }), body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Search is not available right now.');
        if (q !== this.q.trim()) return;
        this.results = body.results.map(r => { const k = KIND[r.type]; if (!k) return null; const prop = r.type === 'PROPERTY'; return { ...r, label: k.label, icon: k.icon, path: k.path(r), head: prop ? r.subtitle || r.title : r.title, sub: prop ? 'Parcel ' + (r.data.parcel_raw || r.title) : r.subtitle }; }).filter(Boolean);
        this.state = 'done';
      } catch (e) { if (e.name === 'AbortError') return; this.results = []; this.error = e.message; this.state = 'error'; }
    },
    onKey(e) {
      if (e.key === 'Escape') { this.open = false; return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!this.top.length) return; e.preventDefault(); this.open = true; const n = this.top.length; this.at = e.key === 'ArrowDown' ? (this.at + 1) % n : (this.at - 1 + n) % n; return; }
      if (e.key !== 'Enter' || this.q.trim().length < 2) return;
      e.preventDefault();
      if (this.open && this.at >= 0 && this.top[this.at]) { window.location.assign(this.top[this.at].path); return; }
      clearTimeout(this.timer); this.showAll(); if (this.state !== 'done') this.search();
    },
    showAll() { this.open = false; this.full = true; this.$nextTick(() => this.$refs.dialog && this.$refs.dialog.focus()); },
    leave() { this.open = false; this.full = false; },
    clear() { this.q = ''; this.results = []; this.open = false; this.$refs.input.focus(); }
  }
};
</script>

<style>
.gs { min-width: 0; flex: 1 1 auto; max-width: 640px; } .gs .gs-box { display: flex; align-items: center; gap: 8px; width: 100%; max-width: none; box-sizing: border-box; padding: 0 12px; height: 38px; border-radius: 10px; border: 1px solid rgba(130, 170, 230, .35); background: rgba(6, 18, 40, .82); } .gs .gs-box:focus-within { border-color: rgba(241, 199, 91, .75); box-shadow: 0 0 0 3px rgba(241, 199, 91, .16); } .gs .gs-box > .hh-icon { flex: none; color: #f1c75b; } .gs .gs-box input { flex: 1; min-width: 0; width: 100%; height: 100%; padding: 0; border: 0; outline: 0; background: transparent; box-shadow: none; color: #fff; font: 500 13.5px 'Inter', Arial, sans-serif; } .gs .gs-box input::placeholder { color: #a9b8d0; }
.gs-x { flex: none; border: 0; background: none; color: #c6d3e8; cursor: pointer; font-size: 14px; padding: 4px 6px; } .gs-x:hover { color: #f1c75b; }
.gs-pop { position: fixed; z-index: 1000000; max-height: min(70vh, 560px); overflow: auto; padding: 6px; border-radius: 12px; border: 1px solid rgba(241, 199, 91, .55); background: #071a33; box-shadow: 0 24px 60px rgba(0, 0, 0, .65); font-family: 'Inter', Arial, sans-serif; }
.gs-pop a, .gs-full a { display: flex; gap: 10px; align-items: center; padding: 9px 10px; border-radius: 8px; color: #fff; text-decoration: none; } .gs-pop a.on, .gs-pop a:hover, .gs-full a:hover, .gs-full a:focus-visible { background: rgba(241, 199, 91, .16); }
.gs-pop a > .hh-icon, .gs-full a > .hh-icon { flex: none; color: #f1c75b; font-size: 17px; } .gs-pop span, .gs-full span { flex: 1; min-width: 0; } .gs-pop b, .gs-pop small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .gs-pop b, .gs-full b { font-size: 13.5px; } .gs-pop small, .gs-full small { font-size: 12px; color: #c6d3e8; } .gs-full b, .gs-full small { display: block; }
.gs-pop em { flex: none; font-style: normal; font-size: 11px; color: #f6dc95; border: 1px solid rgba(241, 199, 91, .4); border-radius: 99px; padding: 2px 8px; }
.gs-note { margin: 0; padding: 12px; color: #c6d3e8; font-size: 13px; } .gs-all { width: 100%; margin-top: 4px; padding: 10px; border: 0; border-top: 1px solid rgba(64, 140, 230, .35); background: none; color: #f6dc95; font: 600 13px 'Inter', sans-serif; cursor: pointer; } .gs-all kbd { font: 11px 'Inter', sans-serif; border: 1px solid rgba(255, 255, 255, .3); border-radius: 4px; padding: 1px 5px; margin-left: 6px; }
.gs-back { position: fixed; inset: 0; z-index: 1000001; background: rgba(0, 8, 20, .7); display: flex; justify-content: center; align-items: flex-start; padding: 6vh 16px; font-family: 'Inter', Arial, sans-serif; }
.gs-full { width: min(760px, 100%); max-height: 86vh; overflow: auto; border-radius: 14px; border: 1px solid rgba(241, 199, 91, .55); background: #071a33; padding: 16px; color: #fff; outline: none; } .gs-full header { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; } .gs-full h3 { margin: 0; font-size: 19px; } .gs-full header p { margin: 2px 0 0; color: #c6d3e8; font-size: 13px; } .gs-full h4 { margin: 14px 0 4px; font-size: 13px; color: #f1c75b; }
@media (max-width: 560px) { .gs { display: none; } }
</style>
