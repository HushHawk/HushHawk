<template>
  <div class="pd-back" @click.self="$emit('close')">
    <aside class="cx-panel pd" role="dialog" aria-modal="true" :aria-label="platform.name + ' details'">
      <header class="pd-head">
        <slot name="logo"></slot>
        <div><h2>{{ platform.name }}</h2><small>{{ platform.group }}</small></div>
        <span class="cx-chip" :class="live ? 'green' : 'gray'">{{ live ? 'Connected' : 'Not connected' }}</span>
        <button ref="close" class="cx-btn sm pd-x" aria-label="Close" @click="$emit('close')"><HhIcon name="x" /></button>
      </header>

      <div class="pd-stats">
        <div><strong>{{ leads.length }}</strong><span>Seller leads</span></div>
        <div><strong>{{ threadsLoaded ? threads.length : '…' }}</strong><span>Conversations</span></div>
        <div><strong>{{ threadsLoaded ? unread : '…' }}</strong><span>Unread</span></div>
      </div>

      <p class="pd-note"><HhIcon :name="live ? 'checkCircle' : 'info'" /> {{ note }}</p>

      <section>
        <h3>Seller leads from {{ platform.name }}</h3>
        <ul v-if="leads.length" class="pd-list">
          <li v-for="l in leads.slice(0, leadCount)" :key="l.id"><button @click="$emit('go', '/seller-leads?lead=' + l.id)"><span><b>{{ l.name || l.email || l.phone || 'Seller lead' }}</b><small>{{ [l.address, l.city].filter(Boolean).join(', ') || l.email || 'No address yet' }}</small></span><em>{{ l.status }}</em><HhIcon name="chevronRight" /></button></li>
        </ul>
        <p v-else class="cx-empty">No seller leads are recorded from {{ platform.name }} yet.</p>
        <button v-if="leads.length > leadCount" class="cx-btn sm" @click="leadCount += 10">Show more ({{ leads.length - leadCount }})</button>
      </section>

      <section>
        <h3>Conversations</h3>
        <ul v-if="threads.length" class="pd-list">
          <li v-for="t in threads.slice(0, threadCount)" :key="t.id"><button @click="$emit('go', '/communications?thread=' + encodeURIComponent(t.id))"><span><b>{{ t.contactName || t.contactEmail || t.contactPhone || 'Unknown' }}</b><small>{{ t.lastMessagePreview || 'No preview' }}</small></span><em :class="{ 'cx-up': t.unreadCount }">{{ t.unreadCount ? t.unreadCount + ' new' : day(t.lastMessageAt) }}</em><HhIcon name="chevronRight" /></button></li>
        </ul>
        <p v-else class="cx-empty">{{ !threadsLoaded ? 'Loading…' : threadsError || 'No conversations from ' + platform.name + ' yet.' }}</p>
        <button v-if="threads.length > threadCount" class="cx-btn sm" @click="threadCount += 10">Show more ({{ threads.length - threadCount }})</button>
      </section>

      <section>
        <h3>Add a lead from {{ platform.name }}</h3>
        <button v-if="!adding" class="cx-btn gold" @click="adding = true"><HhIcon name="userPlus" /> Add lead</button>
        <form v-else class="pd-form" @submit.prevent="addLead">
          <input v-model="form.name" class="cx-input" placeholder="Seller name (required)" aria-label="Seller name" />
          <input v-model="form.phone" class="cx-input" placeholder="Phone" aria-label="Phone" type="tel" />
          <input v-model="form.email" class="cx-input" placeholder="Email" aria-label="Email" type="email" />
          <input v-model="form.address" class="cx-input" placeholder="Property address" aria-label="Property address" />
          <div class="pd-btns"><button type="submit" class="cx-btn gold" :disabled="busy || !form.name.trim()">{{ busy ? 'Saving…' : 'Save lead' }}</button><button type="button" class="cx-btn" @click="adding = false">Cancel</button></div>
        </form>
        <p v-if="leadMsg" class="pd-msg" :class="leadOk ? 'cx-up' : 'cx-down'">{{ leadMsg }}</p>
      </section>

      <section v-if="!platform.own">
        <h3>Our {{ platform.name }} page</h3>
        <form class="pd-link" @submit.prevent="saveLink">
          <input v-model="link" class="cx-input" :placeholder="'Paste the link to our ' + platform.name + ' page'" aria-label="Page link" type="url" />
          <button type="submit" class="cx-btn" :disabled="busy || link.trim() === (savedLink || '')">Save</button>
        </form>
        <p v-if="linkMsg" class="pd-msg" :class="linkOk ? 'cx-up' : 'cx-down'">{{ linkMsg }}</p>
      </section>

      <footer class="pd-btns">
        <a v-if="savedLink" class="cx-btn gold" :href="savedLink" target="_blank" rel="noopener"><HhIcon name="arrowUpRight" /> Open our page</a>
        <a v-if="platform.url" class="cx-btn" :href="platform.url" target="_blank" rel="noopener"><HhIcon name="globe" /> Open {{ platform.name }}</a>
        <button v-if="platform.own" class="cx-btn" @click="$emit('go', platform.desk === 'email' ? '/communications?channel=Email' : '/communications')"><HhIcon name="messages" /> Open Communications</button>
        <button class="cx-btn" @click="$emit('go', '/settings')"><HhIcon name="settings" /> Connection settings</button>
      </footer>
    </aside>
  </div>
</template>

<script>
import { apiSend } from '@/_front/helpers/apiSend.js';
export default {
  name: 'PlatformDetails',
  props: { platform: { type: Object, required: true }, leads: { type: Array, default: () => [] }, live: Boolean, note: { type: String, default: '' }, savedLink: { type: String, default: '' } },
  emits: ['close', 'go', 'lead-added', 'link-saved'],
  data() { return { threads: [], threadsLoaded: false, threadsError: '', leadCount: 5, threadCount: 5, adding: false, busy: false, form: { name: '', phone: '', email: '', address: '' }, leadMsg: '', leadOk: false, link: this.savedLink || '', linkMsg: '', linkOk: false }; },
  computed: { unread() { return this.threads.reduce((s, t) => s + (Number(t.unreadCount) || 0), 0); } },
  async mounted() {
    this.onKey = e => { if (e.key === 'Escape') this.$emit('close'); };
    window.addEventListener('keydown', this.onKey);
    this.$refs.close?.focus({ preventScroll: true });
    const ids = this.platform.desks || [this.platform.desk].filter(Boolean);
    try {
      const all = await Promise.all(ids.map(id => fetch('/api/v1/lead-desk/threads?platform=' + encodeURIComponent(id)).then(r => { if (!r.ok) throw new Error(); return r.json(); })));
      this.threads = all.flatMap(a => a.threads || []).sort((a, b) => new Date(b.lastMessageAt) - new Date(a.lastMessageAt));
    } catch (e) { this.threadsError = 'The conversations could not be loaded. Close this and try again.'; }
    this.threadsLoaded = true;
  },
  beforeUnmount() { window.removeEventListener('keydown', this.onKey); },
  methods: {
    day(d) { const t = new Date(d); return d && !Number.isNaN(t.getTime()) ? t.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''; },
    async addLead() {
      this.busy = true; this.leadMsg = '';
      try {
        const p = this.platform, f = this.form;
        await apiSend('/api/v1/leads', 'POST', { name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim(), address: f.address.trim(), sourceCode: p.code || 'OTHER', sourceDetail: p.name });
        this.leadOk = true; this.leadMsg = `${f.name.trim()} was added to Seller Leads.`; this.adding = false; this.form = { name: '', phone: '', email: '', address: '' };
        this.$emit('lead-added');
      } catch (e) { this.leadOk = false; this.leadMsg = e.message; }
      this.busy = false;
    },
    async saveLink() {
      const url = this.link.trim(); this.linkMsg = '';
      if (url && !/^https?:\/\/\S+\.\S+/i.test(url)) { this.linkOk = false; this.linkMsg = 'Enter a full web address that starts with https://'; return; }
      this.busy = true;
      try {
        await apiSend('/api/v1/settings', 'POST', { platformLinks: { [this.platform.name]: url } });
        this.linkOk = true; this.linkMsg = url ? 'Link saved.' : 'Link removed.'; this.$emit('link-saved', url);
      } catch (e) { this.linkOk = false; this.linkMsg = e.message; }
      this.busy = false;
    }
  }
};
</script>

<style scoped>
.pd-back { position: fixed; inset: 0; z-index: 2147483000; background: rgba(3, 10, 24, .65); backdrop-filter: blur(3px); display: flex; justify-content: flex-end; }
.pd { width: min(480px, 100%); height: 100%; overflow-y: auto; border-radius: 16px 0 0 16px; padding: 18px; display: flex; flex-direction: column; gap: 16px; box-sizing: border-box; }
.pd-head { display: flex; align-items: center; gap: 12px; } .pd-head > div { flex: 1; min-width: 0; } .pd-head h2 { margin: 0; font-size: 20px; } .pd-head small { color: var(--cx-sub); }
.pd-x { padding: 8px; }
.pd-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; } .pd-stats div { padding: 10px; border: 1px solid rgba(120, 150, 200, .35); border-radius: 10px; text-align: center; } .pd-stats strong { display: block; font-size: 22px; } .pd-stats span { font-size: 12px; color: var(--cx-sub); }
.pd-note { margin: 0; display: flex; gap: 8px; font-size: 13px; line-height: 1.45; } .pd-note .hh-icon { flex: none; margin-top: 2px; color: var(--cx-gold); }
.pd section { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; } .pd section > * { max-width: 100%; } .pd section h3 { margin: 0; font-size: 15px; }
.pd .cx-empty { margin: 0; width: 100%; box-sizing: border-box; }
.pd-list { list-style: none; margin: 0; padding: 0; width: 100%; display: flex; flex-direction: column; gap: 6px; }
.pd-list button { width: 100%; display: flex; align-items: center; gap: 10px; padding: 9px 10px; border: 1px solid rgba(120, 150, 200, .35); border-radius: 10px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; } .pd-list button:hover { border-color: var(--cx-gold); }
.pd-list span { flex: 1; min-width: 0; } .pd-list b, .pd-list small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pd-list b { font-size: 13.5px; } .pd-list small { font-size: 12px; color: var(--cx-sub); } .pd-list em { font-style: normal; font-size: 12px; white-space: nowrap; }
.pd-form { width: 100%; display: flex; flex-direction: column; gap: 8px; } .pd-link { width: 100%; display: flex; gap: 8px; } .pd-link .cx-input { flex: 1; min-width: 0; }
.pd-btns { display: flex; flex-wrap: wrap; gap: 8px; } .pd-msg { margin: 0; font-size: 13px; }
</style>
