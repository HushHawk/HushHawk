<template>
  <div class="pc">
    <!-- Subject property and contact, as in the Dec 24 notes: address with ZIP, heated sq ft, beds and baths only. -->
    <div class="cx-panel light pc-head">
      <div class="pc-prop">
        <span class="pc-photo"><HhIcon name="home" :size="26" /></span>
        <div v-if="prop" class="pc-prop-main">
          <b class="pc-addr">{{ titleCase(prop.address) }}<span>{{ titleCase(prop.city) }}{{ prop.city ? ', ' : '' }}FL {{ prop.zip }}</span></b>
          <small>{{ facts }}</small>
          <div class="pc-prop-links">
            <a :href="prop.mapsUrl" target="_blank" rel="noopener"><HhIcon name="mapPin" /> Map and Street View</a>
            <label v-if="options.length > 1" title="Other properties mentioned in these messages">
              <select v-model="pick" class="cx-input" @change="loadProperty"><option v-for="o in options" :key="o.parcelId" :value="o.address">{{ titleCase(o.address) }}</option></select></label>
          </div>
        </div>
        <div v-else class="pc-prop-main"><b class="pc-addr">{{ propLoading ? 'Finding the property…' : 'Property not available' }}</b>
          <small v-if="!propLoading">No address in these messages matches the county roll.</small></div>
      </div>
      <div class="pc-who">
        <b>{{ name }}</b>
        <small v-if="company">{{ company }}</small>
        <small v-if="phone"><HhIcon name="phone" /> {{ phone }}</small>
        <small v-if="email"><HhIcon name="mail" /> {{ email }}</small>
      </div>
    </div>

    <!-- Details written in their messages, checked against Contacts before anything is added (item 21). -->
    <div v-if="foundShown.length" class="cx-panel light pc-found">
      <b><HhIcon name="search" /> Found in messages</b>
      <span v-for="f in foundShown" :key="f.kind + f.value" class="pc-chip" :class="f.status">
        <HhIcon :name="{ phone: 'phone', email: 'mail', company: 'users', address: 'mapPin', link: 'globe' }[f.kind]" />
        <a v-if="f.kind === 'link' && !junk" :href="f.value" target="_blank" rel="noopener">{{ f.value.replace(/^https?:\/\//, '').slice(0, 40) }}</a><template v-else>{{ f.kind === 'link' ? f.value.replace(/^https?:\/\//, '').slice(0, 40) : f.kind === 'address' ? titleCase(f.value) : f.value }}</template>
        <em v-if="f.status === 'other-contact'" title="Already on another contact: check before linking">On {{ f.otherName || 'another contact' }}: review</em>
        <button v-else-if="f.status === 'new'" type="button" :disabled="savingFound" @click="addFound(f)">{{ details && details.contact ? 'Add to contact' : 'Create contact' }}</button>
      </span>
      <small v-if="foundNote" :class="foundNote.err ? 'cx-down' : 'cx-up'">{{ foundNote.text }}</small>
    </div>

    <nav class="pc-tabs" aria-label="Conversation channels">
      <button v-for="t in tabs" :key="t.key" :class="{ on: tab === t.key }" @click="openTab(t.key)"><HhIcon :name="t.icon" /> {{ t.label }} <em>{{ t.count }}</em></button>
    </nav>

    <!-- Email above Text, the same width, each with its own scroll bar, reply box and draft. -->
    <div v-if="tab === 'email' || tab === 'text'" class="pc-stack" :class="{ 'one-min': mins.email || mins.text }">
      <section v-for="p in panels" v-show="max === '' || max === p.key" :key="p.key" class="cx-panel light pc-panel" :class="['pc-' + p.key, { min: mins[p.key], big: max === p.key, focus: tab === p.key }]">
        <header class="pc-ph">
          <b><HhIcon :name="p.icon" /> {{ p.title }} <em>({{ p.items.length }})</em></b>
          <span class="pc-tofrom"><span>To:</span> {{ p.to || 'none on file' }} <span>From:</span> {{ p.from }}</span>
          <template v-if="p.key === 'email' && !mins.email">
            <button class="cx-btn xs" :class="{ gold: mode === 'compose' }" title="Write a new email" @click="setMode('compose')"><HhIcon name="pen" /> Compose</button>
            <button class="cx-btn xs" :class="{ gold: mode === 'reply' }" title="Reply to this person" @click="setMode('reply')"><HhIcon name="send" /> Reply</button>
            <button class="cx-btn xs" :class="{ gold: mode === 'replyAll' }" title="Reply to everyone on this conversation" @click="setMode('replyAll')"><HhIcon name="users" /> Reply All</button>
            <button class="cx-btn xs" :class="{ gold: mode === 'forward' }" :disabled="!emails.length" title="Forward the latest email" @click="setMode('forward')"><HhIcon name="arrowRight" /> Forward</button>
          </template>
          <button class="cx-btn xs" :title="mins[p.key] ? 'Restore' : 'Minimize'" :aria-label="mins[p.key] ? 'Restore' : 'Minimize'" @click="toggleMin(p.key)"><HhIcon :name="mins[p.key] ? 'chevronDown' : 'minimize'" /><span class="pc-hide-sm">{{ mins[p.key] ? 'Restore' : '' }}</span></button>
          <button class="cx-btn xs" :title="max === p.key ? 'Restore' : 'Expand'" :aria-label="max === p.key ? 'Restore' : 'Expand'" @click="toggleMax(p.key)"><HhIcon :name="max === p.key ? 'minimize' : 'maximize'" /><span class="pc-hide-sm">{{ max === p.key ? 'Restore' : '' }}</span></button>
        </header>
        <template v-if="!mins[p.key]">
          <div :ref="'log-' + p.key" class="pc-log" @scroll="onScroll(p.key)">
            <template v-if="p.key === 'email'">
              <article v-for="m in p.items" :key="m.key" class="pc-mail" :class="{ me: m.outgoing }">
                <div class="pc-mail-top"><b>{{ m.outgoing ? (m.name || 'Our team') : name }}</b><em>{{ when(m.at) }}</em></div>
                <div v-if="m.subject" class="pc-subj">{{ m.subject }}</div>
                <div v-if="m.body" class="pc-body"><template v-for="(s, j) in parts(m.body)" :key="j"><a v-if="s.u" :href="s.u" target="_blank" rel="noopener noreferrer">{{ s.t }}</a><template v-else>{{ s.t }}</template></template></div>
                <CommAttachments :attachments="m.attachments" :links="m.links" :body="m.body" :junk="junk" />
              </article>
            </template>
            <template v-else>
              <div v-for="m in p.items" :key="m.key" class="pc-msg" :class="{ me: m.outgoing }">
                <small>{{ m.outgoing ? (m.name || 'Our team') : name }} · {{ when(m.at) }}</small>
                <span v-if="m.body"><template v-for="(s, j) in parts(m.body)" :key="j"><a v-if="s.u" :href="s.u" target="_blank" rel="noopener noreferrer">{{ s.t }}</a><template v-else>{{ s.t }}</template></template></span>
                <CommAttachments :attachments="m.attachments" :links="m.links" :body="m.body" :junk="junk" />
              </div>
            </template>
            <p v-if="!p.items.length" class="pc-empty">No {{ p.key === 'email' ? 'emails' : 'texts' }} with {{ name }} yet.</p>
          </div>
          <button v-if="away[p.key]" class="cx-btn xs pc-jump" @click="toBottom(p.key)"><HhIcon name="chevronDown" /> Jump to latest</button>
          <div class="pc-reply">
            <template v-if="p.key === 'email'">
              <input v-if="mode !== 'reply'" v-model="drafts.to" class="cx-input pc-subj-in" maxlength="300" :placeholder="mode === 'replyAll' ? 'Everyone on this conversation, separated by commas' : 'To: email address (up to 5, separated by commas)'" @input="saveDraft" />
              <input v-model="drafts.subject" class="cx-input pc-subj-in" maxlength="200" :placeholder="mode === 'reply' ? 'Subject (blank: ' + (lastSubject ? 'Re: ' + lastSubject : 'Your property') + ')' : 'Subject'" @input="saveDraft" />
            </template>
            <div v-if="(drafts.files[p.key] || []).length" class="pc-files"><span v-for="(f, i) in drafts.files[p.key]" :key="f.key || 'p' + f.fileId"><HhIcon :name="/^voice-note/.test(f.name) ? 'mic' : 'paperclip'" /> {{ f.name }} <button type="button" title="Remove" @click="drafts.files[p.key].splice(i, 1); saveDraft()"><HhIcon name="x" /></button></span></div>
            <div class="pc-row">
              <button type="button" class="pc-ico" :disabled="Boolean((!p.to && mode === 'reply') || uploading === p.key)" title="Attach files, documents or photos" @click="pickFile(p.key)"><HhIcon name="paperclip" /></button>
              <textarea v-model="drafts[p.key]" class="cx-input" rows="2" :placeholder="p.to || mode !== 'reply' ? (p.key === 'email' ? (mode === 'forward' ? 'Add a note above the forwarded email…' : 'Reply to ' + firstName + ' by email') : 'Text ' + firstName) : 'No ' + (p.key === 'email' ? 'email address' : 'phone number') + ' on file for ' + name" :disabled="!p.to && (p.key === 'text' || mode === 'reply')" @input="saveDraft" @focus="tab = p.key"></textarea>
              <button type="button" class="pc-ico" :class="{ rec: recording === p.key }" :disabled="Boolean((!p.to && mode === 'reply') || (recording && recording !== p.key))" :title="recording === p.key ? 'Stop and attach the voice note' : 'Record a voice note'" @click="toggleRecord(p.key)"><HhIcon name="mic" /></button>
              <button class="cx-btn gold pc-send" :disabled="!canSend(p) || sending === p.key" @click="send(p.key)"><HhIcon name="send" /> {{ sending === p.key ? 'Sending…' : p.key === 'email' ? 'Send email' : 'Send text' }}</button>
            </div>
            <small class="pc-note" :class="{ 'cx-down': notes[p.key] && notes[p.key].err, 'cx-up': notes[p.key] && !notes[p.key].err }">{{ (notes[p.key] && notes[p.key].text) || (recording === p.key ? 'Recording… press the mic again to stop.' : uploading === p.key ? 'Attaching…' : (p.key === 'email' ? (mode === 'reply' ? 'Sent by email to ' + (p.to || '—') : 'Sent by email to the addresses above') : 'Sent as a text to ' + (p.to || '—'))) }}</small>
            <input :ref="'file-' + p.key" type="file" multiple hidden @change="onFiles(p.key, $event)" />
          </div>
        </template>
      </section>
    </div>

    <div v-else class="cx-panel light pc-list">
      <ul>
        <li v-for="m in otherItems" :key="m.key">
          <span class="cm-chan" :class="m.cls"><HhIcon :name="m.icon" /></span>
          <div><b>{{ m.kind }} · {{ m.outgoing ? 'Sent' : 'Received' }}</b><small>{{ m.body }}</small>
            <audio v-if="m.recordingUrl" :src="m.recordingUrl" controls preload="none"></audio>
            <CommAttachments :attachments="m.attachments" :links="tab === 'files' ? m.links : []" :body="m.body" :junk="junk" /></div>
          <em>{{ when(m.at) }}</em>
        </li>
        <li v-if="!otherItems.length" class="pc-empty">{{ tab === 'social' ? 'No social messages with ' + name + ' yet.' : tab === 'files' ? 'No files shared with ' + name + ' yet.' : tab === 'calls' ? 'No calls with ' + name + ' yet.' : 'Nothing yet.' }}</li>
      </ul>
    </div>
  </div>
</template>

<script>
import { when } from '@/_front/helpers/when.js';
import CommAttachments from './CommAttachments.vue';
const CHUNK = 900 * 1024, MAX_FILE = 100 * 1024 * 1024;
const SOCIAL = ['Facebook', 'Instagram', 'WhatsApp', 'Messenger', 'Social'];
export default {
  name: 'PersonConversation',
  components: { CommAttachments },
  props: { person: { type: Object, required: true }, threads: { type: Array, default: () => [] }, contact: { type: Object, default: null }, junk: { type: Boolean, default: false } },
  emits: ['sent'],
  data: () => ({ tab: 'email', mins: { email: false, text: false }, max: '', away: { email: false, text: false }, drafts: { email: '', text: '', subject: '', to: '', files: { email: [], text: [] } }, mode: 'reply', uploading: '', recording: '', notes: {}, sending: '', prop: null, options: [], pick: '', propLoading: false, from: {}, details: null, savingFound: false, foundNote: null }),
  computed: {
    key() { return String(this.contact?.id || this.person.email || this.person.phone || this.person.id); },
    firstName() { const n = this.name; return n.includes('@') ? n : n.split(' ')[0]; },
    name() { return this.contact?.name || this.person.contact || this.person.email || this.person.phone || 'Unknown'; },
    company() { return [this.contact?.company, this.contact?.type].filter(Boolean).join(' · '); },
    email() { return this.threads.find(t => t.type === 'Email' && t.email)?.email || this.person.email || this.contact?.email || this.contact?.email2 || ''; },
    phone() { return this.threads.find(t => t.type !== 'Email' && t.phone)?.phone || this.person.phone || this.contact?.phone || this.contact?.phone2 || ''; },
    msgs() {
      const out = [];
      this.threads.forEach(t => (t.messages || []).forEach((m, i) => {
        const raw = this.plain(m.text), sub = /^Subject:\s*([\s\S]{1,200}?)\s+—\s([\s\S]*)$/.exec(raw);
        const kind = t.type === 'Email' ? 'Email' : t.type === 'Calls' || m.isCall ? 'Call' : SOCIAL.includes(t.type) ? 'Social' : 'Text';
        out.push({ key: t.id + ':' + i, thread: t.id, kind, at: m.at || m.timestamp, name: m.name, outgoing: m.outgoing || m.sender === 'rep', subject: sub ? sub[1].trim() : '', body: sub ? sub[2].trim() : raw,
          attachments: Array.isArray(m.attachments) ? m.attachments : [], links: Array.isArray(m.links) ? m.links : [], recordingUrl: m.recordingUrl || '', icon: { Email: 'mail', Call: 'phone', Social: 'globe', Text: 'message' }[kind], cls: 'k-' + (kind === 'Social' ? 'podio' : kind.toLowerCase()) });
      }));
      return out.sort((a, b) => new Date(a.at || 0) - new Date(b.at || 0));
    },
    emails() { return this.msgs.filter(m => m.kind === 'Email'); },
    texts() { return this.msgs.filter(m => m.kind === 'Text'); },
    lastSubject() { const s = [...this.emails].reverse().find(m => m.subject)?.subject || ''; return s.replace(/^(re:\s*)+/i, ''); },
    panels() {
      return [{ key: 'email', title: 'Email', icon: 'mail', items: this.emails, to: this.email, from: this.from.email || 'Company mailbox' },
        { key: 'text', title: 'Text', icon: 'message', items: this.texts, to: this.phone, from: this.from.text || 'Main line' }];
    },
    tabs() {
      const n = k => this.msgs.filter(m => m.kind === k).length;
      return [{ key: 'email', label: 'Email', icon: 'mail', count: n('Email') }, { key: 'text', label: 'Text', icon: 'message', count: n('Text') }, { key: 'calls', label: 'Calls', icon: 'phone', count: n('Call') },
        { key: 'social', label: 'Social', icon: 'globe', count: n('Social') }, { key: 'files', label: 'Files', icon: 'paperclip', count: this.msgs.reduce((n, m) => n + m.attachments.length, 0) }, { key: 'timeline', label: 'Timeline', icon: 'activity', count: this.msgs.length }];
    },
    otherItems() {
      const all = [...this.msgs].reverse();
      return this.tab === 'calls' ? all.filter(m => m.kind === 'Call') : this.tab === 'social' ? all.filter(m => m.kind === 'Social') : this.tab === 'files' ? all.filter(m => m.attachments.length) : all;
    },
    facts() {
      const p = this.prop; if (!p) return '';
      const f = [p.livingArea ? p.livingArea.toLocaleString('en-US') + ' heated sq ft' : '', p.beds != null ? p.beds + ' bd' : '', p.baths != null ? p.baths + ' ba' : ''].filter(Boolean);
      return f.length ? f.join(' · ') : 'Size not on the county roll';
    },
    foundShown() { return ((this.details && this.details.found) || []).filter(f => f.kind !== 'link' || !this.junk).slice(0, 12); },
    threadKey() { return this.threads.map(t => t.id).sort().join(','); }
  },
  watch: {
    key: { immediate: true, handler(k, old) { if (k === old) return; this.loadDrafts(); this.notes = {}; this.pick = ''; this.prop = null; this.options = []; this.details = null; this.foundNote = null; this.loadProperty(); this.$nextTick(() => { this.toBottom('email'); this.toBottom('text'); }); } },
    threadKey(v, old) { if (old && v !== old) this.loadProperty(); },
    'emails.length'() { this.$nextTick(() => { if (!this.away.email) this.toBottom('email'); }); },
    'texts.length'() { this.$nextTick(() => { if (!this.away.text) this.toBottom('text'); }); }
  },
  mounted() { this.onKey = e => { if (e.key === 'Escape' && this.max) this.max = ''; }; document.addEventListener('keydown', this.onKey); },
  beforeUnmount() { document.removeEventListener('keydown', this.onKey); },
  methods: {
    when(v) { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? when(d) : '—'; },
    titleCase(s) { return String(s || '').toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase()).replace(/\b(Ne|Nw|Se|Sw)\b/g, x => x.toUpperCase()); },
    plain(v) { const s = String(v || ''); if (!/<\/?[a-z][^>]*>/i.test(s)) return s; return new DOMParser().parseFromString(s.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n'), 'text/html').body.textContent.trim(); },
    async loadProperty() {
      const ids = this.threads.map(t => t.id); if (!ids.length) return;
      this.propLoading = true;
      const j = await fetch('/api/v1/communications/property?threads=' + encodeURIComponent(ids.join(',')) + (this.pick ? '&address=' + encodeURIComponent(this.pick) : '')).then(r => (r.ok ? r.json() : null)).catch(() => null);
      this.propLoading = false;
      if (!j) return;
      this.prop = j.property; this.options = j.options || []; this.from = j.from || {}; if (j.property && !this.pick) this.pick = j.property.address;
      if (!this.pick || this.details === null) this.loadDetails();
    },
    async loadDetails() {
      const ids = this.threads.map(t => t.id); if (!ids.length) return;
      this.details = await fetch('/api/v1/communications/details?threads=' + encodeURIComponent(ids.join(','))).then(r => (r.ok ? r.json() : null)).catch(() => null) || { found: [] };
    },
    // Adds a found value to their existing contact (second phone or email, or the company), or makes the contact when there is none.
    async addFound(f) {
      const c = this.details && this.details.contact; let body = null, url = '/api/v1/contacts', method = 'POST';
      if (c) {
        url = '/api/v1/contacts/' + encodeURIComponent(c.id); method = 'PATCH';
        if (f.kind === 'phone') { if (c.phone2) { this.foundNote = { text: c.name + ' already has two phone numbers. Change one in Contacts.', err: true }; return; } body = { phone2: f.value }; }
        if (f.kind === 'email') { if (c.email2) { this.foundNote = { text: c.name + ' already has two email addresses. Change one in Contacts.', err: true }; return; } body = { email2: f.value }; }
        if (f.kind === 'company') body = { company: f.value };
      } else {
        body = { name: this.name.includes('@') ? this.name.split('@')[0] : this.name, email: this.email || (f.kind === 'email' ? f.value : ''), phone: this.phone || (f.kind === 'phone' ? f.value : ''), ...(f.kind === 'company' ? { company: f.value } : {}) };
      }
      if (!body) return;
      this.savingFound = true; this.foundNote = null;
      try {
        const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Could not update the contact.');
        this.foundNote = { text: c ? 'Added to ' + c.name + '.' : 'Contact created for ' + (j.name || body.name) + '.', err: false };
        await this.loadDetails(); this.$emit('sent');
      } catch (e) { this.foundNote = { text: e.message, err: true }; } finally { this.savingFound = false; }
    },
    // As in the interaction demo: picking Email or Text brings that panel forward and puts the cursor in its reply box.
    openTab(k) {
      if ((k === 'email' || k === 'text') && this.max) this.max = k; if (k === 'email' || k === 'text') this.mins[k] = false; this.tab = k;
      if (k === 'email' || k === 'text') this.$nextTick(() => { const box = this.$el.querySelector('.pc-panel.pc-' + k + ' textarea'); if (box && !box.disabled) box.focus({ preventScroll: true }); });
    },
    toggleMin(k) { this.max = ''; this.mins[k] = !this.mins[k]; if (this.mins[k]) this.mins[k === 'email' ? 'text' : 'email'] = false; this.$nextTick(() => this.toBottom(k)); },
    toggleMax(k) { this.max = this.max === k ? '' : k; this.mins = { email: false, text: false }; this.tab = k; this.$nextTick(() => this.toBottom(k)); },
    logEl(k) { const r = this.$refs['log-' + k]; return Array.isArray(r) ? r[0] : r; },
    onScroll(k) { const el = this.logEl(k); if (el) this.away[k] = el.scrollHeight - el.scrollTop - el.clientHeight > 60; },
    toBottom(k) { const el = this.logEl(k); if (el) { el.scrollTop = el.scrollHeight; this.away[k] = false; } },
    // Drafts stay per person and per channel, so switching away or a failed send never loses what was typed.
    loadDrafts() { let d = null; try { d = JSON.parse(localStorage.getItem('hh-draft:' + this.key) || 'null'); } catch (e) { /* private window */ } this.drafts = { email: '', text: '', subject: '', to: '', ...(d || {}), files: { email: [], text: [], ...((d && d.files) || {}) } }; this.mode = (d && d.mode) || 'reply'; },
    saveDraft() { try { localStorage.setItem('hh-draft:' + this.key, JSON.stringify({ ...this.drafts, mode: this.mode })); } catch (e) { /* storage full or blocked */ } },
    setDraft(text) { const k = this.tab === 'text' ? 'text' : 'email'; this.drafts[k] = text; this.saveDraft(); },
    canSend(p) { const d = this.drafts; if (this.recording || this.uploading) return false; const body = (d[p.key] || '').trim() || (d.files[p.key] || []).length; return p.key === 'email' && this.mode !== 'reply' ? Boolean(body && d.to.trim() && d.subject.trim()) : Boolean(p.to && body); },
    setMode(m) {
      this.mode = m; this.tab = 'email'; this.mins.email = false;
      const all = [...new Set([this.email, ...this.threads.map(t => t.email)].filter(Boolean).map(e => String(e).toLowerCase()))];
      const last = [...this.emails].reverse()[0];
      if (m === 'compose') { this.drafts.to = ''; this.drafts.subject = ''; }
      if (m === 'replyAll') { this.drafts.to = all.join(', '); this.drafts.subject = this.lastSubject ? 'Re: ' + this.lastSubject : ''; }
      if (m === 'forward' && last) { this.drafts.to = ''; this.drafts.subject = 'Fwd: ' + (last.subject || this.lastSubject || 'Your property').replace(/^(re|fwd):\s*/i, '');
        this.drafts.email = (this.drafts.email ? this.drafts.email + '\n\n' : '') + '---------- Forwarded message ----------\nFrom: ' + (last.outgoing ? (last.name || 'Our team') : this.name) + '\nDate: ' + this.when(last.at) + '\nSubject: ' + (last.subject || '') + '\n\n' + last.body;
        // The forwarded email's own files go with it (files from a received email are copied from Podio when sent).
        const carry = (last.attachments || []).map(a => (a.key ? { key: a.key, name: a.name, size: a.size || 0, type: a.type || '' } : a.fileId ? { fileId: a.fileId, name: a.name } : null)).filter(Boolean);
        this.drafts.files.email = [...(this.drafts.files.email || []), ...carry].slice(0, 10); }
      if (m === 'reply') { this.drafts.to = ''; }
      this.saveDraft();
    },
    pickFile(k) { const el = this.$refs['file-' + k]; (Array.isArray(el) ? el[0] : el)?.click(); },
    async onFiles(k, e) { const files = [...(e.target.files || [])]; e.target.value = ''; for (const f of files) await this.upload(k, f, f.name); },
    // Files up to 100 MB: sent in pieces under 1 MB, because the web server refuses bigger requests.
    async upload(k, blob, name) {
      if (blob.size > MAX_FILE) { this.notes = { ...this.notes, [k]: { text: name + ' is over 100 MB. Share a link to it instead.', err: true } }; return; }
      if ((this.drafts.files[k] || []).length >= 10) { this.notes = { ...this.notes, [k]: { text: 'Up to 10 files per message.', err: true } }; return; }
      this.uploading = k; this.notes = { ...this.notes, [k]: { text: 'Attaching ' + name + '…', err: false } };
      const call = async (url, opts) => { const r = await fetch(url, opts); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The file could not be attached.'); return j; };
      try {
        const start = await call('/api/v1/communications/files/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, type: blob.type, size: blob.size }) });
        const size = start.chunkSize || CHUNK;
        for (let i = 0; i < start.parts; i++) {
          await call('/api/v1/communications/files/' + start.uploadId + '/' + i, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: blob.slice(i * size, (i + 1) * size) });
          if (start.parts > 1) this.notes = { ...this.notes, [k]: { text: 'Attaching ' + name + '… ' + Math.round(((i + 1) / start.parts) * 100) + '%', err: false } };
        }
        const j = await call('/api/v1/communications/files/' + start.uploadId + '/finish', { method: 'POST' });
        this.drafts.files[k] = [...(this.drafts.files[k] || []), { key: j.key, name: j.name, size: j.size, type: j.type }].slice(0, 10); this.saveDraft();
        this.notes = { ...this.notes, [k]: null };
      } catch (err) { this.notes = { ...this.notes, [k]: { text: err.message, err: true } }; } finally { this.uploading = ''; }
    },
    // The text of a message with each web address clickable (nothing in it is treated as HTML).
    parts(text) {
      const s = String(text || ''), out = [], re = /https?:\/\/[^\s<>"')\]]+/g; let last = 0, m;
      if (this.junk) return [{ t: s }];
      while ((m = re.exec(s))) { const u = m[0].replace(/[.,;:!?]+$/, ''); if (m.index > last) out.push({ t: s.slice(last, m.index) }); out.push({ t: u, u }); last = m.index + u.length; re.lastIndex = last; }
      if (last < s.length) out.push({ t: s.slice(last) });
      return out;
    },
    // Voice notes are recorded in the browser and attached like any other file.
    async toggleRecord(k) {
      if (this.recording === k) { this.recorder && this.recorder.stop(); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), chunks = [];
        this.recorder = new MediaRecorder(stream); this.recording = k;
        this.recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        this.recorder.onstop = async () => { stream.getTracks().forEach(t => t.stop()); this.recording = ''; const blob = new Blob(chunks, { type: this.recorder.mimeType || 'audio/webm' });
          if (blob.size) await this.upload(k, blob, 'voice-note-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + (/mp4/.test(blob.type) ? '.m4a' : '.webm')); };
        this.recorder.start();
      } catch (e) { this.recording = ''; this.notes = { ...this.notes, [k]: { text: 'The microphone is not available. Allow it in the browser and try again.', err: true } }; }
    },
    async send(k) {
      const text = (this.drafts[k] || '').trim(), p = this.panels.find(x => x.key === k), files = this.drafts.files[k] || [];
      if (!this.canSend(p)) return;
      if (k === 'email' && this.mode !== 'reply') return this.compose(files);
      // Answer inside that channel's own conversation when there is one; otherwise the server finds or makes it.
      const own = this.threads.filter(t => (k === 'email' ? t.type === 'Email' : !['Email', 'Calls'].includes(t.type) && !SOCIAL.includes(t.type)));
      const base = own.sort((a, b) => new Date(b.lastAt || 0) - new Date(a.lastAt || 0))[0] || this.person;
      this.sending = k; this.notes = { ...this.notes, [k]: null };
      try {
        const token = window.localStorage.getItem('hushhawk_auth_token');
        const r = await fetch('/api/v1/communications/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
          body: JSON.stringify({ threadId: base.id, text, channel: k, expectTo: p.to, files, ...(k === 'email' && this.drafts.subject.trim() ? { subject: this.drafts.subject.trim() } : {}) }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.accepted) throw new Error(j.error || 'Not sent. Your draft was kept.');
        this.drafts[k] = ''; this.drafts.files[k] = []; if (k === 'email') this.drafts.subject = ''; this.saveDraft();
        this.notes = { ...this.notes, [k]: { text: (k === 'email' ? 'Email' : 'Text') + ' sent to ' + (j.to || p.to) + (j.historySaved === false ? ', but it could not be saved in the history.' : '.'), err: false } };
        this.$emit('sent');
      } catch (e) { this.notes = { ...this.notes, [k]: { text: e.message, err: true } }; } finally { this.sending = ''; }
    },
    // Compose, Reply All and Forward: one email to each address typed in. A failed send keeps the draft.
    async compose(files) {
      this.sending = 'email'; this.notes = { ...this.notes, email: null };
      try {
        const r = await fetch('/api/v1/communications/compose', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: this.drafts.to, subject: this.drafts.subject, text: this.drafts.email, files }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.accepted) throw new Error(j.error || 'Not sent. Your draft was kept.');
        this.drafts.email = ''; this.drafts.subject = ''; this.drafts.to = ''; this.drafts.files.email = []; this.mode = 'reply'; this.saveDraft();
        this.notes = { ...this.notes, email: { text: 'Email sent to ' + j.sent.join(', ') + (j.failed.length ? '. Not sent to ' + j.failed.map(f => f.to).join(', ') + '.' : '.'), err: j.failed.length > 0 } };
        this.$emit('sent');
      } catch (e) { this.notes = { ...this.notes, email: { text: e.message, err: true } }; } finally { this.sending = ''; }
    }
  }
};
</script>

<style scoped>
.pc { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pc-head { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 14px; align-items: center; padding: 12px 14px; }
.pc-prop { display: flex; gap: 12px; align-items: center; min-width: 0; }
.pc-photo { flex: none; width: 64px; height: 52px; border-radius: 10px; display: grid; place-items: center; background: #e7eef9; color: #2a6fc9; }
.pc-prop-main { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.pc-addr { font-size: 17px; color: #0c1a33; line-height: 1.25; } .pc-addr span { display: block; font-size: 13px; font-weight: 600; color: #34445f; }
.pc-prop-main small { font-size: 13px; color: #13213a; font-weight: 600; }
.pc-prop-links { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; font-size: 12px; } .pc-prop-links a { display: inline-flex; gap: 4px; align-items: center; color: #1d5ead; text-decoration: none; } .pc-prop-links a:hover { text-decoration: underline; }
.pc-prop-links select { padding: 2px 6px; font-size: 12px; height: 26px; width: auto; max-width: 200px; background: #fff; color: #13213a; }
.pc-who { display: flex; flex-direction: column; gap: 2px; padding-left: 14px; border-left: 1px solid #dde5f1; min-width: 0; }
.pc-who b { font-size: 16px; color: #0c1a33; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-who small { display: flex; gap: 5px; align-items: center; font-size: 12.5px; color: #4a5a75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pc-found { display: flex; flex-wrap: wrap; gap: 6px 8px; align-items: center; padding: 8px 12px; font-size: 12.5px; } .pc-found > b { display: inline-flex; gap: 5px; align-items: center; color: #0c1a33; margin-right: 4px; }
.pc-chip { display: inline-flex; gap: 5px; align-items: center; padding: 3px 4px 3px 9px; border-radius: 14px; background: #eef2f8; border: 1px solid #dbe3ef; color: #13213a; } .pc-chip a { color: #1d5ead; }
.pc-chip.new { background: #e9f8ef; border-color: #bfe8cf; } .pc-chip.other-contact { background: #fff4d6; border-color: #f0d68c; } .pc-chip em { font-style: normal; font-size: 11.5px; color: #7a5300; padding-right: 6px; }
.pc-chip button { border: 0; border-radius: 10px; background: #137a40; color: #fff; font: 700 11px 'Inter', sans-serif; padding: 3px 8px; cursor: pointer; } .pc-chip button:disabled { opacity: .5; }
.pc-tabs { display: flex; gap: 6px; overflow-x: auto; }
.pc-tabs button { flex: 1 1 auto; display: inline-flex; gap: 6px; align-items: center; justify-content: center; padding: 7px 10px; border-radius: 9px; border: 1px solid rgba(241, 199, 91, .35); background: rgba(255, 255, 255, .04); color: #dbe5f5; font: 700 13px 'Inter', sans-serif; cursor: pointer; white-space: nowrap; }
.pc-tabs button em { font-style: normal; font-weight: 600; opacity: .75; } .pc-tabs button.on { background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; border-color: #f3d27c; } .pc-tabs .hh-icon { color: inherit; }
.pc-stack { display: flex; flex-direction: column; gap: 10px; }
.pc-panel { position: relative; display: flex; flex-direction: column; padding: 0; overflow: hidden; height: 400px; } .pc-panel.focus { box-shadow: 0 0 0 2px rgba(214, 164, 70, .7); }
.pc-panel.min { height: auto; } .pc-stack.one-min .pc-panel:not(.min) { height: 620px; } .pc-panel.big { height: 760px; }
.pc-ph { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid #e3e9f3; background: #f5f8fd; flex-wrap: wrap; }
.pc-ph > b { display: inline-flex; gap: 6px; align-items: center; color: #0c1a33; font-size: 14px; } .pc-ph > b em { font-style: normal; color: #5a6a85; font-weight: 600; }
.pc-tofrom { flex: 1; min-width: 0; font-size: 12px; color: #13213a; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pc-tofrom span { color: #5a6a85; margin-left: 6px; } .pc-tofrom span:first-child { margin-left: 0; }
.pc-log { flex: 1; min-height: 0; overflow-y: auto; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; background: #fff; scrollbar-width: thin; scrollbar-color: #9fb2cf #eef2f8; }
.pc-log::-webkit-scrollbar { width: 10px; } .pc-log::-webkit-scrollbar-track { background: #eef2f8; } .pc-log::-webkit-scrollbar-thumb { background: #9fb2cf; border-radius: 6px; }
.pc-mail { border: 1px solid #dfe6f1; border-radius: 10px; padding: 8px 10px; background: #fff; } .pc-mail.me { background: #f2f8ff; border-color: #cfe2fb; }
.pc-mail-top { display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px; } .pc-mail-top b { color: #0c1a33; } .pc-mail-top em { font-style: normal; color: #5a6a85; white-space: nowrap; }
.pc-subj { font-size: 13px; font-weight: 700; color: #13213a; margin-top: 2px; }
.pc-body a, .pc-msg span a { color: #1d5ead; text-decoration: underline; overflow-wrap: anywhere; }
.pc-body { white-space: pre-wrap; font-size: 13px; line-height: 1.5; color: #13213a; overflow-wrap: anywhere; margin-top: 4px; }
.pc-att { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; } .pc-att a { display: inline-flex; gap: 4px; align-items: center; font-size: 12px; color: #1d5ead; }
.pc-msg { max-width: 72%; display: flex; flex-direction: column; gap: 2px; align-self: flex-start; }
.pc-msg small { font-size: 11px; color: #5a6a85; } .pc-msg span { padding: 7px 11px; border-radius: 14px 14px 14px 4px; background: #fff; border: 1px solid #dfe6f1; color: #13213a; font-size: 13px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
.pc-msg.me { align-self: flex-end; align-items: flex-end; } .pc-msg.me span { background: #cfeaff; border-color: #a9d8fb; border-radius: 14px 14px 4px 14px; }
.pc-empty { margin: auto; color: #5a6a85; font-size: 13px; text-align: center; }
.pc-jump { position: absolute; right: 18px; bottom: 132px; box-shadow: 0 4px 12px rgba(0, 0, 0, .2); }
.pc-reply { border-top: 1px solid #e3e9f3; padding: 8px 12px; display: flex; flex-direction: column; gap: 6px; background: #f8fafd; }
.pc-reply textarea { resize: vertical; min-height: 44px; font: inherit; font-size: 13px; background: #fff; color: #13213a; } .pc-subj-in { font-size: 12.5px; padding: 5px 8px; background: #fff; color: #13213a; }
.pc-row { display: flex; gap: 8px; align-items: center; } .pc-row textarea { flex: 1; }
.pc-ico { flex: none; width: 34px; height: 34px; border-radius: 50%; border: 1px solid #c8d4e6; background: #fff; color: #2a4f86; display: grid; place-items: center; cursor: pointer; } .pc-ico:hover:not(:disabled) { background: #eef4ff; } .pc-ico:disabled { opacity: .4; cursor: default; }
.pc-ico.rec { background: #fde0de; border-color: #ef4444; color: #b3261e; animation: pcRec 1.2s infinite; } @keyframes pcRec { 50% { box-shadow: 0 0 0 5px rgba(239, 68, 68, .2); } }
.pc-send { flex: none; } .pc-note { font-size: 12px; color: #4a5a75; } .pc-note.cx-down { color: #b3261e; } .pc-note.cx-up { color: #137a40; }
.pc-files { display: flex; flex-wrap: wrap; gap: 6px; } .pc-files span { display: inline-flex; gap: 4px; align-items: center; font-size: 12px; background: #eef4ff; border: 1px solid #cfe0f7; border-radius: 12px; padding: 2px 4px 2px 8px; color: #1d3f72; }
.pc-files button { border: 0; background: transparent; cursor: pointer; color: #5a6a85; display: grid; place-items: center; padding: 0 2px; }
.pc-reply-foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; } .pc-reply-foot small { font-size: 12px; color: #4a5a75; } .pc-reply-foot small.cx-down { color: #b3261e; } .pc-reply-foot small.cx-up { color: #137a40; }
.pc-list { padding: 8px; max-height: 640px; overflow: auto; } .pc-list ul { list-style: none; margin: 0; padding: 0; }
.pc-list li { display: grid; grid-template-columns: 28px 1fr auto; gap: 8px; padding: 8px 6px; border-bottom: 1px solid #eef2f8; align-items: start; }
.pc-list li b { display: block; font-size: 12.5px; color: #0c1a33; } .pc-list li small { display: block; font-size: 12.5px; color: #34445f; white-space: pre-wrap; overflow-wrap: anywhere; } .pc-list li em { font-style: normal; font-size: 11px; color: #4a5a75; white-space: nowrap; }
.pc-list audio { width: 100%; height: 30px; margin-top: 4px; } .pc-list li.pc-empty { display: block; border: 0; padding: 20px; }
.cm-chan { width: 26px; height: 26px; border-radius: 7px; display: inline-grid; place-items: center; color: #fff; } .cm-chan.k-email { background: #2a6fc9; } .cm-chan.k-call { background: #c2410c; } .cm-chan.k-text { background: #1d9a55; } .cm-chan.k-podio { background: #6b4fd8; }
@media (max-width: 900px) { .pc-head { grid-template-columns: 1fr; } .pc-who { border: 0; padding: 0; } .pc-msg { max-width: 88%; } }
</style>
