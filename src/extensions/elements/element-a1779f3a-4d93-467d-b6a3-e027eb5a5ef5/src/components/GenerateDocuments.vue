<template>
  <!-- Generate Documents (Dec 24 notes, item 6): ask by voice or typing, find the right transaction, fill, review, then generate. -->
  <div class="gd">
    <div ref="log" class="gd-log" aria-live="polite">
      <div v-for="(m, i) in log" :key="i" class="gd-msg" :class="m.who">
        <span class="gd-av"><HhIcon :name="m.who === 'me' ? 'user' : 'zap'" /></span>
        <div>
          <p>{{ m.text }}</p>
          <div v-if="m.matches && m.matches.length" class="gd-matches">
            <button v-for="x in m.matches" :key="x.kind + x.id" type="button" :class="{ on: pick && pick.id === x.id }" @click="choose(x)">
              <HhIcon :name="x.kind === 'deal' ? 'handshake' : 'home'" /><span><b>{{ x.label }}</b><small>{{ x.sub }}</small></span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Review before anything is generated -->
    <div v-if="pick" class="gd-review">
      <div class="gd-row">
        <label>Document<select v-model="type" class="cx-input"><option v-for="t in types" :key="t.key" :value="t.key">{{ t.name }}</option></select></label>
        <label>Buyer / assignee<input v-model="fields.buyer" class="cx-input" maxlength="120" placeholder="Name of the buyer or assignee" /></label>
      </div>
      <div class="gd-row">
        <label>Seller<input v-model="fields.seller" class="cx-input" maxlength="120" /></label>
        <label>Price<input v-model="fields.buyPrice" class="cx-input" inputmode="decimal" placeholder="$" /></label>
        <label>Assignment fee<input v-model="fields.fee" class="cx-input" inputmode="decimal" placeholder="$" /></label>
      </div>
      <div class="gd-btns">
        <button type="button" class="cx-btn" @click="reset"><HhIcon name="x" /> Start over</button>
        <button type="button" class="cx-btn gold" @click="fill"><HhIcon name="file" /> {{ draft ? 'Refill draft' : 'Fill and review' }}</button>
      </div>
      <template v-if="draft">
        <textarea v-model="draft" class="cx-input gd-draft" rows="10" aria-label="Draft to review"></textarea>
        <div class="gd-btns">
          <small class="cx-muted">Review every blank before it is signed. Starting templates should be checked by your attorney.</small>
          <button type="button" class="cx-btn" @click="copy"><HhIcon name="clipboard" /> Copy</button>
          <button type="button" class="cx-btn gold" :disabled="making" @click="pdf"><HhIcon name="download" /> {{ making ? 'Generating…' : 'Generate PDF' }}</button>
        </div>
      </template>
    </div>

    <form class="gd-ask" @submit.prevent="ask">
      <button type="button" class="gd-mic" :class="{ rec: listening }" :disabled="!canListen" :title="canListen ? (listening ? 'Stop listening' : 'Speak your request') : 'Voice requests need Chrome or Edge'" @click="listen"><HhIcon name="mic" /></button>
      <input v-model="q" class="cx-input" maxlength="300" placeholder="e.g. Assignment for 1234 Oakridge Ave to Jamie Lee, or a parcel, file number or owner" />
      <button class="cx-btn gold" :disabled="busy || !q.trim()"><HhIcon name="send" /> Ask</button>
    </form>
  </div>
</template>

<script>
import { CONTRACT_TYPES, fillTemplate, textToPdf } from '@/extensions/elements/element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/views/contractTemplates.js';
const DOC_WORDS = [
  ['Assignment', /assign/i], ['PSA', /purchase|psa|sale agreement|sales contract/i], ['Option', /\boption\b(?! lease)/i], ['Lease Option', /lease.?option/i],
  ['Addendum', /addend/i], ['Cancellation', /cancel/i], ['Owner Finance', /owner.?financ/i], ['Subject-To', /subject.?to/i], ['Novation', /novation/i], ['Joint Venture', /joint.?venture|\bjv\b/i], ['Wholesale', /wholesale/i]
];
const FILLER = /\b(please|can you|could you|i need|i want|make|create|generate|draft|prepare|write|an?|the|for|on|of|at|with|document|agreement|contract|to)\b/gi;
export default {
  name: 'GenerateDocuments',
  props: { start: { type: String, default: '' } },
  data: () => ({ q: '', busy: false, log: [{ who: 'ai', text: 'Tell me which document you need and the property, person, file number, parcel number or owner. I will find the transaction and fill it for you to review.' }],
    pick: null, type: 'Assignment', fields: {}, draft: '', making: false, listening: false, pendingBuyer: '', pendingAi: null }),
  computed: {
    types() { return CONTRACT_TYPES; },
    canListen() { return typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition); }
  },
  watch: { start: { immediate: true, handler(v) { if (v) { this.q = v; this.ask(); } } } },
  beforeUnmount() { if (this.rec) this.rec.abort(); },
  methods: {
    say(who, text, extra = {}) { this.log.push({ who, text, ...extra }); this.$nextTick(() => { const el = this.$refs.log; if (el) el.scrollTop = el.scrollHeight; }); },
    async ask() {
      const text = this.q.trim(); if (!text) return;
      this.say('me', text); this.q = ''; this.busy = true;
      const doc = DOC_WORDS.find(([, re]) => re.test(text)); if (doc) this.type = doc[0];
      const to = /\bto\s+([A-Z][\w'.-]+(?:\s+[A-Z][\w'.-]+){0,3})\s*$/.exec(text);
      if (to) this.pendingBuyer = to[1];
      let term = text.replace(/\bto\s+[A-Z][\w'.-]+(?:\s+[A-Z][\w'.-]+){0,3}\s*$/, '');
      term = term.replace(/\b(lease.?option|owner.?financ\w*|subject.?to|joint.?venture|sales? (agreement|contract)|purchase (and sale )?agreement)\b/gi, ' ')
        .replace(/\b\w*(assign|addend|cancel|novation|wholesale)\w*\b/gi, ' ').replace(/\b(psa|option|jv|purchase)\b/gi, ' ');
      term = term.replace(FILLER, ' ').replace(/[^\w#.\-\s]/g, ' ').replace(/\s+/g, ' ').trim();
      this.pendingAi = null;
      try { // With an AI key, the AI reads the request; its answer wins where it found something.
        const r = await fetch('/api/v1/documents/understand', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
        const a = await r.json().catch(() => ({}));
        if (r.ok && a.engine === 'ai') {
          if (a.document) this.type = a.document;
          if (a.search) term = a.search;
          if (a.buyer) this.pendingBuyer = a.buyer;
          this.pendingAi = { seller: a.seller, buyPrice: a.price, fee: a.fee };
        }
      } catch { /* the page's own rules are used */ }
      if (term.length < 2) { this.say('ai', 'Which property, person, file number, parcel number or owner is it for?'); this.busy = false; return; }
      try {
        const r = await fetch('/api/v1/documents/find?q=' + encodeURIComponent(term)), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'The search failed.');
        const m = j.matches || [];
        if (!m.length) this.say('ai', `I could not find a transaction for "${term}". Try the street address, the seller's name, the deal code or the parcel number.`);
        else if (m.length === 1) { this.say('ai', `Found it: ${m[0].label}. Check the details below, then fill the ${this.typeLabel()}.`, { matches: m }); this.choose(m[0]); }
        else this.say('ai', `I found ${m.length} possible matches for "${term}". Pick the right one.`, { matches: m });
      } catch (e) { this.say('ai', e.message); } finally { this.busy = false; }
    },
    typeLabel() { return (CONTRACT_TYPES.find(t => t.key === this.type) || {}).name || 'document'; },
    choose(x) {
      this.pick = x; this.draft = '';
      const d = x.deal || {};
      const ai = this.pendingAi || {};
      this.fields = { ...d, buyer: this.pendingBuyer || d.buyer || '', seller: ai.seller || d.seller || '', buyPrice: ai.buyPrice || d.buyPrice || '', fee: ai.fee || d.fee || '' };
      this.pendingBuyer = ''; this.pendingAi = null;
    },
    fill() {
      const num = v => Number(String(v || '').replace(/[$,\s]/g, '')) || null;
      this.draft = fillTemplate(this.type, { ...this.fields, buyPrice: num(this.fields.buyPrice), fee: num(this.fields.fee) });
      this.say('ai', `The ${this.typeLabel()} for ${this.pick.label} is filled. Review it, change anything, then generate the PDF.`);
    },
    async pdf() {
      this.making = true;
      try {
        const name = `${this.typeLabel()} - ${this.pick.label}`.replace(/[\\/:*?"<>|]/g, '');
        const bytes = await textToPdf(this.draft, name);
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); a.download = name + '.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        this.say('ai', `Generated "${name}.pdf".`);
      } catch (e) { this.say('ai', 'The PDF could not be made: ' + e.message); } finally { this.making = false; }
    },
    copy() { navigator.clipboard?.writeText(this.draft).then(() => this.say('ai', 'Copied the draft.')).catch(() => {}); },
    reset() { this.pick = null; this.draft = ''; this.fields = {}; },
    listen() {
      if (this.listening) { this.rec && this.rec.stop(); return; }
      const R = window.SpeechRecognition || window.webkitSpeechRecognition; if (!R) return;
      this.rec = new R(); this.rec.lang = 'en-US'; this.rec.interimResults = true; this.listening = true;
      this.rec.onresult = e => { this.q = [...e.results].map(r => r[0].transcript).join(' '); };
      this.rec.onerror = e => { this.listening = false; if (e.error === 'not-allowed') this.say('ai', 'The microphone is blocked. Allow it in the browser to speak a request.'); };
      this.rec.onend = () => { this.listening = false; if (this.q.trim()) this.ask(); };
      this.rec.start();
    }
  }
};
</script>

<style scoped>
.gd { display: flex; flex-direction: column; gap: 8px; min-height: 0; }
.gd-log { max-height: 230px; overflow: auto; display: flex; flex-direction: column; gap: 8px; padding: 4px 2px; }
.gd-msg { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; } .gd-msg p { margin: 0; line-height: 1.4; }
.gd-msg.me { flex-direction: row-reverse; } .gd-msg.me p { background: rgba(241, 199, 91, .18); border: 1px solid rgba(241, 199, 91, .4); padding: 6px 10px; border-radius: 10px; }
.gd-msg.ai p { background: rgba(86, 160, 255, .12); border: 1px solid rgba(86, 160, 255, .3); padding: 6px 10px; border-radius: 10px; }
.gd-av { flex: none; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: rgba(255, 255, 255, .08); color: #f3d27c; }
.gd-matches { display: flex; flex-direction: column; gap: 5px; margin-top: 6px; }
.gd-matches button { display: flex; gap: 8px; align-items: center; text-align: left; padding: 6px 9px; border-radius: 8px; border: 1px solid rgba(86, 160, 255, .35); background: rgba(10, 25, 50, .5); color: #e8eef8; cursor: pointer; }
.gd-matches button.on { border-color: #f3d27c; background: rgba(241, 199, 91, .14); } .gd-matches span { display: flex; flex-direction: column; } .gd-matches small { color: #9fb0c9; font-size: 11.5px; }
.gd-review { display: flex; flex-direction: column; gap: 8px; padding: 8px; border-radius: 10px; border: 1px solid rgba(241, 199, 91, .35); background: rgba(241, 199, 91, .05); }
.gd-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; } .gd-row label { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: #b9c6db; }
.gd-btns { display: flex; gap: 8px; justify-content: flex-end; align-items: center; flex-wrap: wrap; } .gd-btns small { margin-right: auto; font-size: 11.5px; }
.gd-draft { font: 12.5px/1.45 ui-monospace, Menlo, monospace; min-height: 160px; }
.gd-ask { display: flex; gap: 8px; align-items: center; } .gd-ask input { flex: 1; }
.gd-mic { flex: none; width: 36px; height: 36px; border-radius: 50%; border: 1px solid rgba(241, 199, 91, .5); background: rgba(10, 25, 50, .6); color: #f3d27c; display: grid; place-items: center; cursor: pointer; }
.gd-mic:disabled { opacity: .4; cursor: default; } .gd-mic.rec { background: #b3261e; color: #fff; border-color: #ef4444; animation: gdRec 1.2s infinite; } @keyframes gdRec { 50% { box-shadow: 0 0 0 5px rgba(239, 68, 68, .25); } }
</style>
