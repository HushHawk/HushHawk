<template>
  <div class="ev-back" @mousedown.self="$emit('close')" @keydown.esc="$emit('close')">
    <form class="cx-panel ev-form" role="dialog" aria-modal="true" :aria-label="heading" @submit.prevent="submit">
      <div class="cx-head"><span class="cx-ico"><HhIcon :name="meeting ? 'video' : 'calendar'" /></span><div><h3>{{ heading }}</h3></div><div class="cx-head-right"><button type="button" class="cx-btn sm" aria-label="Close" @click="$emit('close')"><HhIcon name="x" /></button></div></div>

      <!-- After the time was changed on something the client was already told about -->
      <template v-if="askAgain">
        <p class="ev-ask">The time changed. {{ f.contactName || 'The client' }} was already sent the old time. Send the new time?</p>
        <pre v-if="preview" class="ev-prev">{{ previewText }}</pre>
        <div class="ev-btns"><button type="button" class="cx-btn gold" :disabled="busy" @click="save(true)"><HhIcon name="send" /> Save and Send New Time</button><button type="button" class="cx-btn" :disabled="busy" @click="save(false)">Save Without Sending</button><button type="button" class="cx-btn" @click="askAgain = false">Back</button></div>
      </template>
      <template v-else>
        <template v-if="!meeting">
          <label class="cx-field">Title<input v-model="f.title" required placeholder="Seller meeting – 9102 San Jose Blvd" /></label>
          <div class="ev-two"><label class="cx-field">Type<select v-model="f.type"><option v-for="t in types" :key="t.k" :value="t.k">{{ t.l }}</option></select></label>
            <label class="cx-field">Responsible<select v-model="f.rep"><option v-for="p in people" :key="p.v" :value="p.v">{{ p.l }}</option></select></label></div>
          <div class="ev-two"><label class="cx-field">Date<input v-model="f.date" type="date" required /></label><label class="cx-field">Start time (ET)<input v-model="f.time" type="time" required /></label></div>
        </template>

        <!-- Who: a client for a meeting, the seller for an appointment -->
        <template v-for="part in meeting ? ['who', 'when', 'where'] : ['where', 'who']" :key="part">
          <div v-if="part === 'where'" class="ev-look">
            <label class="cx-field">{{ meeting ? 'Property being discussed (optional)' : 'Address' }}<input v-model="f.address" autocomplete="off" placeholder="Start typing the address" @input="typeAddress" @focus="look = f.address.length > 2 ? 'address' : ''" @keydown.esc.stop="look = ''" /></label>
            <ul v-if="look === 'address' && (addresses.length || searching)" class="ev-list"><li v-if="searching && !addresses.length" class="cx-muted">Searching…</li>
              <li v-for="a in addresses" :key="a.full"><button type="button" @click="pickAddress(a)"><b>{{ a.full }}</b><small>{{ a.source }}{{ a.sellers.length ? (a.sellers[0].ownerOnRecord ? ' · Owner on record: ' : ' · Seller: ') + a.sellers.map(s => s.name).join(', ') : ' · No seller on file' }}</small></button></li></ul>
          </div>
          <div v-else-if="part === 'who'" class="ev-who">
            <div class="ev-look">
              <label class="cx-field">{{ meeting ? 'Client' : 'Seller' }}<input v-model="f.contactName" autocomplete="off" :required="meeting" placeholder="Type a name, phone or email" @input="typeContact" @focus="look = contacts.length ? 'contact' : ''" @keydown.esc.stop="look = ''" /></label>
              <ul v-if="look === 'contact' && (contacts.length || searching)" class="ev-list"><li v-if="searching && !contacts.length" class="cx-muted">Searching…</li>
                <li v-for="c in contacts" :key="c.key"><button type="button" @click="pickContact(c)"><b>{{ c.name }}</b><small>{{ [c.address || 'No address', c.phone || 'No phone', c.email || 'No email'].join(' · ') }}</small></button></li></ul>
            </div>
            <div v-if="meeting || f.contactName" class="ev-two">
              <label class="cx-field">Email<input v-model="f.contactEmail" type="email" :list="uid + 'em'" :placeholder="picked && !picked.emails.length ? 'No email on file. Type it to save it' : 'name@email.com'" /><datalist :id="uid + 'em'"><option v-for="e in (picked ? picked.emails : [])" :key="e" :value="e" /></datalist></label>
              <label class="cx-field">Phone<select v-if="picked && picked.phones.length && !typePhone" v-model="f.phone"><option v-for="p in picked.phones" :key="p.number" :value="p.number">{{ p.number }} ({{ p.source }})</option><option value="other">Another number…</option></select><input v-else v-model="f.phone" type="tel" placeholder="No phone on file" /></label>
            </div>
            <template v-if="meeting">
              <label class="cx-field">Meeting app<span class="ev-app"><ProviderLogo :name="appName" :size="22" /><select v-model="f.meetingApp" :disabled="Boolean(event && event.meetingUrl)"><option value="jitsi">Elite video room (link made when you save)</option><option value="zoom" :disabled="!zoom">Zoom{{ zoom ? ' (link made when you save)' : ' (not connected)' }}</option><option value="meet" :disabled="!meet">Google Meet{{ meet ? ' (link made when you save)' : ' (connect Google Calendar first)' }}</option><option value="webex" :disabled="!webex">Webex{{ webex ? ' (link made when you save)' : ' (connect Webex first)' }}</option><option value="teams" :disabled="!teams">Microsoft Teams{{ teams ? ' (free plan: team link added when you save)' : ' (save the team Teams link first)' }}</option><option value="link">Other (paste the link)</option></select></span></label>
              <label v-if="f.meetingApp === 'link'" class="cx-field">Meeting link<input v-model="f.meetingUrl" type="url" required placeholder="https://meet.google.com/…" /></label>
              <label class="ev-check"><input v-model="email" type="checkbox" /> Email the link to {{ f.contactEmail || 'the client' }}</label>
              <label class="ev-check"><input v-model="text" type="checkbox" /> Text the link to {{ f.phone && f.phone !== 'other' ? f.phone : 'the client' }}</label>
            </template>
            <label v-else class="ev-check"><input v-model="email" type="checkbox" /> Email the appointment to {{ f.contactEmail || 'the seller' }}</label>
            <p v-if="email && !f.contactEmail" class="ev-need">{{ f.contactName ? `No email on file for ${f.contactName}. Type it above and it is saved to the contact.` : 'Choose the person first, so the email has somewhere to go.' }}</p>
            <p v-if="picked && picked.doNotContact" class="ev-need">This person is on the do-not-contact list. A message will not be sent.</p>
          </div>
          <div v-else class="ev-three"><label class="cx-field">Date<input v-model="f.date" type="date" required /></label><label class="cx-field">Time (ET)<input v-model="f.time" type="time" required /></label><label class="cx-field">Responsible<select v-model="f.rep"><option v-for="p in people" :key="p.v" :value="p.v">{{ p.l }}</option></select></label></div>
        </template>

        <button v-if="meeting" type="button" class="cx-link ev-more" :aria-expanded="more" @click="more = !more"><HhIcon :name="more ? 'chevronUp' : 'chevronDown'" /> More options</button>
        <template v-if="!meeting || more">
          <label v-if="meeting" class="cx-field">Title<input v-model="f.title" :placeholder="autoTitle" /></label>
          <div class="ev-two"><label class="cx-field">Repeats<select v-model="f.repeat"><option value="">Does not repeat</option><option value="daily">Every day</option><option value="weekly">Every week</option><option value="biweekly">Every 2 weeks</option><option value="monthly">Every month</option></select></label><label v-if="f.repeat" class="cx-field">Until<input v-model="f.until" type="date" :min="f.date" /></label></div>
          <div class="cx-field"><span>Reminder for {{ repLabel }}</span>
            <div class="ev-rem"><span v-for="n in f.reminders" :key="n" class="cx-chip">{{ minutes(n) }} before <button type="button" :aria-label="'Remove the reminder ' + minutes(n) + ' before'" @click="f.reminders = f.reminders.filter(x => x !== n)">✕</button></span>
              <select :value="''" aria-label="Add a reminder" @change="addReminder"><option value="">{{ f.reminders.length ? 'Add another' : 'Add a reminder' }}</option><option v-for="n in [15, 30, 60, 120, 1440].filter(n => !f.reminders.includes(n))" :key="n" :value="n">{{ minutes(n) }} before</option><option value="custom">Custom…</option></select>
              <template v-if="custom"><input v-model.number="customN" type="number" min="1" max="336" aria-label="How many" /><select v-model.number="customU" aria-label="Unit"><option :value="1">minutes</option><option :value="60">hours</option><option :value="1440">days</option></select><button type="button" class="cx-btn sm" @click="addCustom">Add</button></template></div>
            <select v-if="f.reminders.length" v-model="f.remindBy" aria-label="How to remind"><option value="">In HushHawk (bell)</option><option value="email">HushHawk bell and an email</option><option value="text">HushHawk bell and a text</option></select></div>
          <label class="cx-field">Notes (only your team sees these)<input v-model="f.notes" /></label>
        </template>

        <template v-if="sending">
          <label v-if="meeting" class="ev-check"><input v-model="f.clientReminders" type="checkbox" /> Also remind the client 1 day and 30 minutes before, with the link</label>
          <div class="ev-prevbox"><b>What {{ f.contactName || 'the client' }} gets</b><pre v-if="preview" class="ev-prev">{{ previewText }}</pre><p v-else class="cx-muted">{{ previewNote || 'Fill in the date and time to see the message.' }}</p></div>
        </template>
        <p v-if="error" class="ev-need" role="alert">{{ error }}</p>
        <div class="ev-save"><button class="cx-btn gold" :disabled="busy || (sending && !canSend)"><HhIcon :name="sending ? 'send' : 'save'" /> {{ busy ? 'Saving…' : sending ? 'Save and Send' : meeting ? 'Save Meeting' : 'Save Event' }}</button>
          <button v-if="!meeting" type="button" class="cx-btn" :class="{ gold: email }" :aria-pressed="email" :title="email ? 'The seller will be emailed when you save. Click to turn it off.' : 'Email this appointment to the seller'" aria-label="Email the seller" @click="email = !email"><HhIcon name="mail" /></button></div>
      </template>
    </form>
  </div>
</template>

<script>
import { apiSend } from '@/_front/helpers/apiSend.js';
import { minutesText, nextSlot, to24 } from './appointments.js';
import ProviderLogo from './ProviderLogo.vue';
// One form for the Calendar and Video Meetings. Nothing is sent to anybody unless a sending box is turned on, and the exact message is shown first.
let n = 0;
export default {
  name: 'EventForm',
  props: { meeting: Boolean, meet: Boolean, webex: Boolean, teams: Boolean, event: { type: Object, default: null }, start: { type: Object, default: () => ({}) }, types: { type: Array, default: () => [] }, zoom: Boolean, booked: { type: Array, default: () => [] } },
  emits: ['close', 'saved'],
  components: { ProviderLogo },
  data() {
    const e = this.event || {}, s = this.start || {}, slot = nextSlot(s.date, this.booked);
    return { uid: 'ev' + ++n, members: [], me: '', look: '', searching: false, addresses: [], contacts: [], picked: null, typePhone: false, more: false, email: false, text: false, custom: false, customN: 3, customU: 60, preview: null, previewNote: '', error: '', busy: false, askAgain: false,
      f: { title: e.title || s.title || '', type: this.meeting ? 'Video Meeting' : s.type || 'appt', rep: e.rep || '', date: e.date || slot.date, time: to24(e.time) || to24(s.time) || slot.time, address: e.address || s.address || '', propertyId: e.propertyId || s.propertyId || null, contactName: e.contactName || s.contactName || '', contactEmail: e.contactEmail || s.contactEmail || '', phone: e.phone || s.phone || '',
        meetingApp: e.meetingApp || 'jitsi', meetingUrl: e.meetingUrl || '', repeat: (e.repeat && e.repeat.freq) || '', until: (e.repeat && e.repeat.until) || '', reminders: e.reminders ? [...e.reminders] : e.id ? [] : [60], remindBy: e.remindBy || '', notes: e.notes || s.notes || '', clientReminders: e.id ? Boolean(e.clientReminders) : true } };
  },
  computed: {
    // The platform the meeting will run on, so its logo shows next to the picker.
    appName() { const f = this.f || {}; return f.meetingApp === 'jitsi' ? 'Elite' : f.meetingApp === 'zoom' ? 'Zoom' : f.meetingApp === 'meet' ? 'Google Meet' : f.meetingApp === 'webex' ? 'Webex' : f.meetingApp === 'teams' ? 'Teams' : f.meetingUrl || (this.event && this.event.meetingUrl) || 'Meeting link'; },
    heading() { return (this.event ? 'Edit ' : this.meeting ? 'Schedule ' : 'New ') + (this.meeting ? 'Meeting' : 'Event'); },
    people() {
      const names = this.members.map(m => m.name), team = this.members.filter(m => !m.shared).map(m => m.name), list = names.map(x => ({ v: x, l: x === this.me ? x + ' (you)' : x }));
      if (team.length > 1) list.push({ v: team.join(', '), l: team.length === 2 ? 'Both' : 'Everyone (' + team.length + ')' });
      if (this.f.rep && !list.some(o => o.v === this.f.rep)) list.unshift({ v: this.f.rep, l: this.f.rep });
      return list;
    },
    repLabel() { const p = this.people.find(o => o.v === this.f.rep); return p && p.l !== p.v && !/\(you\)$/.test(p.l) ? p.l.toLowerCase() : this.f.rep || 'the person responsible'; },
    channels() { return [this.email && 'email', this.text && 'text'].filter(Boolean); },
    sending() { return this.channels.length > 0; },
    canSend() { return (!this.email || /.+@.+\..+/.test(this.f.contactEmail)) && (!this.text || (this.f.phone && this.f.phone !== 'other')) && Boolean(this.f.date && this.f.time); },
    autoTitle() { return 'Video meeting' + (this.f.contactName ? ' with ' + this.f.contactName : ''); },
    was() { return (this.event && this.event.sends || []).filter(x => x.status === 'SENT' && x.kind !== 'cancelled'); },
    moved() { return Boolean(this.event && this.was.length && (this.f.date !== this.event.date || this.f.time !== to24(this.event.time))); },
    previewText() { const p = this.preview; if (!p) return ''; const ch = this.askAgain ? this.lastChannels : this.channels; return [ch.includes('email') ? `To: ${this.f.contactEmail || '(no email yet)'}\nSubject: ${p.subject}\n\n${p.text}` : '', ch.includes('text') ? `Text to ${this.f.phone}:\n${p.sms}` : ''].filter(Boolean).join('\n\n———\n\n').replaceAll('https://(the link is made when you save)', '(the link is made when you save)').replace(/https?:\/\/\S*link-is-added-when-sent/g, '(calendar link, made when you save)'); },
    lastChannels() { return [...new Set(this.was.map(x => x.channel))]; },
    previewKey() { const f = this.f; return this.sending || this.askAgain ? JSON.stringify([f.date, f.time, f.contactName, f.contactEmail, f.phone, f.address, f.meetingApp, f.meetingUrl, this.askAgain]) : ''; }
  },
  watch: {
    previewKey(k) { clearTimeout(this.pt); if (k) this.pt = setTimeout(this.loadPreview, 250); else this.preview = null; },
    'f.phone'(v) { if (v === 'other') { this.typePhone = true; this.f.phone = ''; } }
  },
  async mounted() {
    const r = await fetch('/api/v1/team-members').then(x => (x.ok ? x.json() : null)).catch(() => null);
    this.members = (r && r.members) || []; this.me = (r && r.me) || '';
    if (!this.f.rep) this.f.rep = this.me || (this.members[0] && this.members[0].name) || '';
    if (!this.event && this.f.address && !this.f.contactName) this.findSeller();
  },
  beforeUnmount() { clearTimeout(this.pt); clearTimeout(this.t); },
  methods: {
    minutes: minutesText,
    async get(url) { const id = (this.reqId = (this.reqId || 0) + 1); this.searching = true; const r = await fetch(url).then(x => (x.ok ? x.json() : null)).catch(() => null); if (id !== this.reqId) return null; this.searching = false; return r; },
    typeAddress() { this.f.propertyId = null; clearTimeout(this.t); const q = this.f.address.trim(); this.look = q.length > 2 ? 'address' : ''; if (!this.look) { this.addresses = []; return; } this.t = setTimeout(async () => { const r = await this.get('/api/v1/lookup/addresses?q=' + encodeURIComponent(q.split(',')[0])); if (r) this.addresses = r.addresses; }, 220); },
    pickAddress(a) {
      this.f.address = a.full; this.f.propertyId = a.propertyId; this.look = '';
      if (!this.f.contactName && a.sellers.length === 1) this.pickContact(a.sellers[0], false);
      else if (!this.f.contactName && a.sellers.length > 1) { this.contacts = a.sellers; this.look = 'contact'; }
    },
    async findSeller() { const r = await this.get('/api/v1/lookup/contacts?address=' + encodeURIComponent(this.f.address)); if (r && r.contacts.length === 1) this.pickContact(r.contacts[0], false); else if (r) this.contacts = r.contacts; },
    typeContact() { this.picked = null; clearTimeout(this.t); const q = this.f.contactName.trim(); this.look = q.length > 1 ? 'contact' : ''; if (!this.look) { this.contacts = []; return; } this.t = setTimeout(async () => { const r = await this.get('/api/v1/lookup/contacts?q=' + encodeURIComponent(q)); if (r) this.contacts = r.contacts; }, 220); },
    pickContact(c, fillAddress = true) {
      this.picked = c; this.typePhone = false; this.look = ''; Object.assign(this.f, { contactName: c.name, contactEmail: c.email || '', phone: c.phone || '' });
      if (fillAddress && !this.f.address && c.address) { this.f.address = c.address; this.f.propertyId = c.propertyId; }
    },
    addReminder(e) { const v = e.target.value; e.target.value = ''; if (v === 'custom') { this.custom = true; return; } if (v) this.f.reminders = [...new Set([...this.f.reminders, Number(v)])].sort((a, b) => b - a); },
    addCustom() { const v = Math.round(this.customN * this.customU); if (!(v >= 5 && v <= 20160)) { this.error = 'A reminder can be 5 minutes to 14 days before.'; return; } this.error = ''; this.f.reminders = [...new Set([...this.f.reminders, v])].sort((a, b) => b - a); this.custom = false; },
    time12() { const [h, m] = this.f.time.split(':').map(Number); return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM'); },
    async loadPreview() {
      if (!this.f.date || !this.f.time) { this.preview = null; return; }
      const f = this.f, url = f.meetingUrl || (this.meeting ? 'https://(the link is made when you save)' : '');
      try { this.preview = await apiSend('/api/v1/calendar/preview', 'POST', { date: f.date, time: this.time12(), contactName: f.contactName, contactEmail: f.contactEmail, phone: f.phone, address: f.address, type: f.type, meetingUrl: url, kind: this.askAgain ? 'changed' : 'new' }); this.previewNote = ''; } catch (e) { this.preview = null; this.previewNote = e.message; }
    },
    submit() { if (this.moved && !this.sending) { this.askAgain = true; return; } this.save(this.sending); },
    async save(send) {
      const f = this.f, again = this.askAgain; this.busy = true; this.error = '';
      try {
        if (f.phone === 'other') f.phone = '';
        // An email or phone typed here for a contact who had none is kept on the contact.
        const c = this.picked, newEmail = f.contactEmail && (!c || !c.emails.some(x => x.toLowerCase() === f.contactEmail.toLowerCase())), newPhone = f.phone && this.typePhone;
        if (c && ((newEmail && !c.emails.length) || (newPhone && !c.phones.length))) await apiSend('/api/v1/lookup/contact', 'POST', { contactId: c.contactId, personId: c.personId, dealId: c.dealId, name: c.name, address: c.address, email: newEmail && !c.emails.length ? f.contactEmail : '', phone: newPhone && !c.phones.length ? f.phone : '' });
        else if (!c && f.contactName && newEmail && this.sending) await apiSend('/api/v1/lookup/contact', 'POST', { name: f.contactName, address: f.address, email: f.contactEmail, phone: f.phone });
        const channels = send ? (again ? this.lastChannels : this.channels) : [];
        const body = { title: f.title || this.autoTitle, type: f.type, rep: f.rep, date: f.date, time: this.time12(), address: f.address, propertyId: f.propertyId, contactName: f.contactName, contactEmail: f.contactEmail, phone: f.phone, notes: f.notes, repeat: f.repeat ? { freq: f.repeat, until: f.until || null } : null, reminders: f.reminders, remindBy: f.remindBy };
        if (this.meeting && !(this.event && this.event.meetingUrl)) { body.meetingApp = f.meetingApp; if (f.meetingApp === 'link') body.meetingUrl = f.meetingUrl; }
        if (send && !again) { body.sendChannels = channels; body.clientReminders = this.meeting && f.clientReminders; }
        let saved = await apiSend(this.event ? '/api/v1/calendar/events/' + this.event.id : '/api/v1/calendar', this.event ? 'PATCH' : 'POST', body), results = saved.sends || [];
        if (this.event && send) { const r = await apiSend(`/api/v1/calendar/events/${this.event.id}/send`, 'POST', { kind: this.was.length ? 'changed' : 'new', channels }); saved = r.event; results = r.results; }
        else if (this.event) results = [];
        const failed = results.filter(r => r.status !== 'SENT'), ok = results.filter(r => r.status === 'SENT');
        this.$emit('saved', saved, 'Saved.' + (ok.length ? ' Sent to ' + ok.map(r => r.to).join(' and ') + '.' : '') + (failed.length ? ' Not sent: ' + failed.map(r => (r.channel === 'email' ? 'email' : 'text') + ' (' + r.error + ')').join(', ') + '.' : ''));
      } catch (e) { this.error = e.message; this.askAgain = false; }
      this.busy = false;
    }
  }
};
</script>

<style scoped>
.ev-back { position: fixed; inset: 0; z-index: 9990; display: flex; align-items: flex-start; justify-content: center; padding: 4vh 14px; background: rgba(0, 8, 20, .72); overflow: auto; }
.ev-form { width: min(600px, 100%); display: flex; flex-direction: column; gap: 10px; } .ev-form .cx-field { min-width: 0; } .ev-form :is(input, select):not([type=checkbox]) { width: 100%; min-width: 0; }
.ev-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } .ev-three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 2px; }
.ev-who { display: flex; flex-direction: column; gap: 10px; } .ev-who .ev-check, .ev-who .ev-need { margin-top: 0; } .ev-look { position: relative; } .ev-list { position: absolute; z-index: 5; left: 0; right: 0; top: 100%; margin: 4px 0 0; padding: 5px; list-style: none; max-height: 260px; overflow: auto; border-radius: 10px; border: 1px solid rgba(241, 199, 91, .55); background: #071a33; box-shadow: 0 18px 40px rgba(0, 0, 0, .6); } .ev-list li.cx-muted { padding: 8px; font-size: 13px; }
.ev-list button { width: 100%; text-align: left; padding: 8px 10px; border: 0; border-radius: 7px; background: none; color: #fff; cursor: pointer; font: inherit; } .ev-list button:hover, .ev-list button:focus-visible { background: rgba(241, 199, 91, .16); } .ev-list b, .ev-list small { display: block; } .ev-list b { font-size: 13px; } .ev-list small { font-size: 12px; color: #c6d3e8; }
.ev-check { display: flex; gap: 8px; align-items: center; margin-top: 8px; font-size: 13.5px; color: #fff; cursor: pointer; overflow-wrap: anywhere; } .ev-check input { flex: none; width: 17px; height: 17px; accent-color: #f1c75b; }
.ev-need { margin: 6px 0 0; font-size: 12.5px; color: #ffb4a8; } .ev-ask { margin: 0; font-size: 14.5px; color: #fff; } .ev-btns { display: flex; flex-wrap: wrap; gap: 8px; } .ev-more { align-self: flex-start; }
.ev-rem { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 4px 0 6px; } .ev-rem .cx-chip { white-space: nowrap; } .ev-rem .cx-chip button { border: 0; background: none; color: inherit; cursor: pointer; padding: 0 0 0 4px; } .ev-rem select { width: auto !important; } .ev-rem input { width: 76px !important; }
.ev-prevbox b { font-size: 13px; color: #f6dc95; } .ev-prev { margin: 6px 0 0; padding: 10px 12px; max-height: 240px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; border-radius: 9px; border: 1px solid rgba(64, 140, 230, .45); background: rgba(3, 14, 32, .85); color: #e6eefb; font: 12.5px/1.5 'Inter', Arial, sans-serif; }
.ev-save { display: flex; gap: 8px; } .ev-save > .gold:first-child { flex: 1; justify-content: center; } @media (max-width: 560px) { .ev-three { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.ev-app { display: flex; align-items: center; gap: 8px; } .ev-app select { flex: 1; min-width: 0; }
</style>
