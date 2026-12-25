<template>
  <div class="cx-page ct">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="users" /></span>
      <div><h1>Contacts</h1><p>People, companies and deal opportunities</p></div>
      <div class="cx-title-actions">
        <button class="cx-btn gold" @click="openForm()"><HhIcon name="userPlus" /> Add Contact</button>
        <button class="cx-btn ct-soon" disabled title="Coming soon" aria-label="Import / Lists (coming soon)"><HhIcon name="upload" /> Import / Lists</button>
        <button class="cx-btn ct-soon" disabled title="Coming soon" aria-label="Export (coming soon)"><HhIcon name="download" /> Export</button>
      </div>
    </div>

    <div class="ct-kpis">
      <button class="cx-panel ct-kpi" @click="resetFilters"><span>Total contacts</span><strong>{{ people.length.toLocaleString('en-US') }}</strong><small>Contact pool</small></button>
      <button class="cx-panel ct-kpi gold" title="This month's outreach, replies and deals from the network" @click="monthPop = true"><span>Monthly deal target</span><strong>2–5</strong><small>{{ month.sourced }} sourced from the network this month</small></button>
      <button class="cx-panel ct-kpi" :class="{ on: complete === 'missing' }" @click="complete = complete === 'missing' ? '' : 'missing'"><span>Missing details</span><strong>{{ missingCount }}</strong><small>Review incomplete profiles</small></button>
      <button class="cx-panel ct-kpi" :class="{ on: touch === 'due' }" @click="touch = touch === 'due' ? '' : 'due'"><span>Follow-ups due</span><strong>{{ dueCount }}</strong><small>Prioritize outreach</small></button>
    </div>

    <div class="ct-grid">
      <div class="cx-panel ct-segs">
        <h4>Contacts</h4>
        <label class="ct-search"><HhIcon name="search" /><input v-model="q" placeholder="Search name or company" aria-label="Search contacts" /></label>
        <button v-for="s in segRows" :key="s.key" :class="{ on: seg === s.key }" @click="seg = s.key"><span>{{ s.label }}</span><em>{{ s.count }}</em></button>
      </div>

      <div class="cx-panel ct-dir">
        <div class="ct-dir-head"><h4>Directory</h4><label>Sort<select v-model="sort" class="cx-input" aria-label="Sort contacts"><option value="az">A–Z (last name)</option><option value="za">Z–A (last name)</option><option value="outreach">Last outreach</option><option value="reply">Last reply</option><option value="added">Newest</option></select></label></div>
        <div class="cx-table-wrap"><table class="cx-table light ct-fixed"><colgroup><col style="width:64%"><col style="width:36%"></colgroup>
          <thead><tr><th>Name / company</th><th>Category</th></tr></thead>
          <tbody><tr v-for="c in pageRows" :key="c.id" :class="{ on: sel && sel.id === c.id }" @click="pick(c)">
            <td><div class="ct-who"><span class="ct-av" :class="{ img: c.photo }"><img v-if="c.photo" :src="c.photo" alt="" />{{ c.photo ? '' : c.initials || initials(c.name) }}</span><div><b>{{ c.name || 'No name yet' }}</b><small>{{ c.company || c.property || '—' }}</small></div></div></td>
            <td><span class="ct-type">{{ catLabel(c) }}</span><i v-if="c.missing && c.missing.length" class="ct-miss" :title="'Missing: ' + c.missing.join(', ')"></i></td></tr>
            <tr v-if="!pageRows.length"><td colspan="2" class="cx-muted">{{ loaded ? 'No contacts match.' : 'Loading contacts…' }}</td></tr></tbody></table></div>
        <div class="ct-foot"><span>Showing {{ filtered.length ? (page - 1) * per + 1 : 0 }}–{{ Math.min(page * per, filtered.length) }} of {{ filtered.length.toLocaleString('en-US') }}</span>
          <span class="ct-pages"><button class="cx-btn xs" :disabled="page === 1" aria-label="Previous page" @click="page--"><HhIcon name="arrowLeft" /></button><button v-for="n in pageNums" :key="n" class="cx-btn xs" :class="{ gold: n === page }" @click="page = n">{{ n }}</button><button class="cx-btn xs" :disabled="page >= pages" aria-label="Next page" @click="page++"><HhIcon name="arrowRight" /></button></span></div>
      </div>

      <div class="cx-panel ct-prof">
        <div v-if="!sel" class="cx-empty">Select a contact.</div>
        <template v-else>
          <div class="ct-p-top">
            <div class="ct-p-av"><span class="ct-big-av"><img v-if="sel.photo" :src="sel.photo" alt="" />{{ sel.photo ? '' : sel.initials || initials(sel.name) }}</span>
              <label class="ct-photo">{{ sel.photo ? 'Change photo' : 'Add photo' }}<input type="file" accept="image/png,image/jpeg,image/webp" @change="setPhoto" /></label></div>
            <div class="ct-p-name"><h2>{{ sel.name || 'No name yet' }}</h2><p>{{ [sel.company, sel.role || catLabel(sel)].filter(Boolean).join(' | ') }}</p></div>
            <div class="ct-chips"><span class="cx-chip" :class="statusOf(sel) === 'Inactive' ? 'gray' : statusOf(sel) ? 'green' : 'gray'">{{ statusOf(sel) || 'No status' }}</span>
              <span v-if="sel.opportunity" class="cx-chip" :class="{ gold: sel.opportunity === 'High', blue: sel.opportunity === 'Medium', gray: sel.opportunity === 'Low' }" title="Deal potential">{{ sel.opportunity }} potential</span></div>
          </div>
          <div class="ct-p-sec"><b>Contact details</b><button class="cx-link" @click="openForm(sel)"><HhIcon name="edit" /> Edit</button></div>
          <dl class="ct-dl">
            <dt>Phone 1 / 2</dt><dd>{{ [sel.phone, sel.phone2].filter(Boolean).join('  /  ') || '—' }}</dd>
            <dt>Email 1</dt><dd>{{ sel.email || '—' }}</dd>
            <dt>Email 2</dt><dd>{{ sel.email2 || '—' }}</dd>
            <dt>Office</dt><dd>{{ sel.office || companyOf(sel).office_address || '—' }}</dd>
            <template v-for="x in sel.extra" :key="x.label + x.value"><dt>{{ x.label || 'Other' }}</dt><dd>{{ x.value }}</dd></template>
          </dl>
          <div class="ct-chan">
            <button class="cx-btn gold sm" :disabled="!sel.phone" @click="callNow"><HhIcon name="phone" /> Call</button>
            <button class="cx-btn gold sm" :disabled="!sel.phone || busy" @click="sendText"><HhIcon name="message" /> SMS</button>
            <button class="cx-btn gold sm" :disabled="!sel.email" @click="emailNow"><HhIcon name="mail" /> Email</button>
            <button class="cx-btn navy sm" @click="social('facebook')"><HhIcon name="facebook" /> Facebook</button>
            <button class="cx-btn navy sm" @click="social('linkedin')"><b class="ct-li">in</b> LinkedIn</button>
            <button class="cx-btn navy sm" @click="social('whatsapp')"><HhIcon name="messages" /> WhatsApp</button>
          </div>
          <p class="ct-soc">Social profiles: {{ socialLine }}</p>
          <div class="ct-p-sec"><b>Company contacts</b><button v-if="sel.companyId" class="cx-link" @click="companyPop = companyOf(sel)">View company</button></div>
          <p class="ct-co">{{ coworkers.length ? coworkers.map(c => c.name + ' • ' + (c.role || catLabel(c))).join(',  ') : sel.company ? 'No other contacts at ' + sel.company + ' yet.' : 'No company linked.' }}</p>
          <div class="ct-dates">
            <div><span>Last outreach</span><b>{{ hist.lastOutreach ? long(hist.lastOutreach) : sel.lastOutreach ? long(sel.lastOutreach) : '—' }}</b></div>
            <div><span>Last reply</span><b>{{ hist.lastReply ? long(hist.lastReply) : sel.lastReply ? long(sel.lastReply) : '—' }}</b></div>
            <div><span>Next follow-up</span><b :class="{ 'cx-down': sel.nextFollowUp && sel.nextFollowUp <= today }">{{ sel.nextFollowUp ? long(sel.nextFollowUp + 'T12:00:00') : '—' }}</b></div>
          </div>
          <div class="ct-p-sec"><b>Activity history</b><span class="ct-sec-acts"><button class="cx-link" @click="histPop = true">View all</button><button class="cx-btn gold sm" @click="openLink"><HhIcon name="link" /> Link deal</button></span></div>
          <ul class="ct-hist"><li v-for="h in hist.items.slice(0, 3)" :key="h.id"><b>{{ short(h.at) }}</b> | {{ histLine(h) }}</li><li v-if="!hist.items.length" class="cx-muted">{{ hist.loading ? 'Loading…' : 'Nothing logged yet.' }}</li></ul>
          <div class="ct-stars-row">
            <span class="ct-stars" role="group" :aria-label="closed.length + ' closed deals'">
              <button v-for="n in 5" :key="n" type="button" class="ct-star" :class="{ on: n <= closed.length }" :disabled="n > closed.length"
                :title="n <= closed.length ? closed[n - 1].address : 'No closed deal yet'" :aria-label="n <= closed.length ? 'Closed deal ' + n + ': ' + closed[n - 1].address : 'Empty star'"
                @click="starPick = n"><HhIcon name="star" :size="16" /></button></span>
            <b>{{ closed.length }} closed deal{{ closed.length === 1 ? '' : 's' }}</b>
            <button v-if="closed.length" class="cx-link" @click="closedPop = true">{{ closed.length > 5 ? 'All ' + closed.length + ' closed transactions' : 'View properties' }}</button>
            <small v-if="starPick && closed[starPick - 1]" class="ct-star-addr">Deal {{ starPick }} / {{ closed[starPick - 1].address }}</small>
          </div>
          <div class="ct-p-btns">
            <button class="cx-btn gold sm" @click="fu = { date: tomorrow, note: 'Follow up with ' + (sel.name || 'contact') }"><HhIcon name="calendar" /> Create follow-up</button>
            <button class="cx-btn sm" :disabled="busy || sel.optedOut || (!sel.phone && !sel.email)" :title="sel.optedOut ? 'Opted out of messages' : sel.missing && sel.missing.length ? 'Ask for: ' + sel.missing.join(', ') : 'Ask for company contacts'" @click="openRequest"><HhIcon name="send" /> Request info</button>
          </div>
          <p v-if="notice" class="ct-notice">{{ notice }}</p>
        </template>
      </div>
    </div>

    <!-- Add / edit a contact -->
    <Teleport to="body"><div v-if="ef" class="ct-pop-bg" @click.self="ef = null"><form class="cx-panel ct-pop ct-form" role="dialog" :aria-label="ef.id ? 'Edit contact' : 'Add contact'" @submit.prevent="saveForm">
      <h3><HhIcon :name="ef.id ? 'edit' : 'userPlus'" /> {{ ef.id ? 'Edit ' + (ef.firstName || ef.name || 'contact') : 'Add Contact' }}</h3>
      <div class="ct-f2"><label>First name<input v-model="ef.firstName" class="cx-input" /></label><label>Last name<input v-model="ef.lastName" class="cx-input" /></label></div>
      <div class="ct-f2"><label>Role / title<input v-model="ef.role" class="cx-input" placeholder="Agent, Attorney, Loan officer…" /></label><label>Company<input v-model="ef.company" class="cx-input" list="ct-companies" /></label></div>
      <datalist id="ct-companies"><option v-for="c in companies" :key="c.id" :value="c.name" /></datalist>
      <div class="ct-f3"><label>Main category<select v-model="ef.type" class="cx-input"><option v-for="t in TYPES" :key="t">{{ t }}</option></select></label>
        <label>Status<select v-model="ef.relStatus" class="cx-input"><option value="">Not set</option><option>Active</option><option>Inactive</option></select></label>
        <label>Owner<input v-model="ef.owner" class="cx-input" list="ct-owners" /></label></div>
      <datalist id="ct-owners"><option v-for="o in owners" :key="o" :value="o" /></datalist>
      <fieldset class="ct-segpick"><legend>Also appears in</legend><label v-for="s in SEGS.slice(1)" :key="s.key"><input v-model="ef.segments" type="checkbox" :value="s.label" /> {{ s.label }}</label></fieldset>
      <div class="ct-f2"><label>Phone 1<input v-model="ef.phone" class="cx-input" inputmode="tel" /></label><label>Phone 2<input v-model="ef.phone2" class="cx-input" inputmode="tel" /></label></div>
      <div class="ct-f2"><label>Email 1<input v-model="ef.email" type="email" class="cx-input" /></label><label>Email 2<input v-model="ef.email2" type="email" class="cx-input" /></label></div>
      <label>Office address<input v-model="ef.office" class="cx-input" /></label>
      <div class="ct-extra"><span>Other details</span><div v-for="(x, i) in ef.extra" :key="i" class="ct-f2"><input v-model="x.label" class="cx-input" placeholder="Label (e.g. License #)" /><input v-model="x.value" class="cx-input" placeholder="Value" /></div>
        <button v-if="ef.extra.length < 6" type="button" class="cx-link" @click="ef.extra.push({ label: '', value: '' })"><HhIcon name="plus" /> Add a detail</button></div>
      <div class="ct-f3"><label>Facebook link<input v-model="ef.fb" class="cx-input" placeholder="https://facebook.com/…" /></label><label>LinkedIn link<input v-model="ef.li" class="cx-input" placeholder="https://linkedin.com/in/…" /></label><label>WhatsApp link<input v-model="ef.wa" class="cx-input" placeholder="https://wa.me/…" /></label></div>
      <div class="ct-f2"><label>Deal potential<select v-model="ef.opportunity" class="cx-input"><option value="">Not rated</option><option>High</option><option>Medium</option><option>Low</option></select></label><span></span></div>
      <div class="ct-f2"><label>Tags (comma separated)<input v-model="ef.tagsInput" class="cx-input" /></label><label class="ct-chk"><input v-model="ef.optedOut" type="checkbox" /> Opted out of messages</label></div>
      <label>Notes<textarea v-model="ef.notes" class="cx-input" rows="2"></textarea></label>
      <p v-if="formErr" class="cx-down ct-ferr">{{ formErr }}</p>
      <div class="ct-pop-btns"><button type="button" class="cx-btn" @click="ef = null">Cancel</button><button class="cx-btn gold" :disabled="busy">{{ busy ? 'Saving…' : ef.id ? 'Save' : 'Add Contact' }}</button></div>
    </form></div></Teleport>

    <!-- Full activity history with a log form -->
    <Teleport to="body"><div v-if="histPop && sel" class="ct-pop-bg" @click.self="histPop = false"><div class="cx-panel ct-pop ct-histpop" role="dialog" aria-label="Activity history">
      <h3><HhIcon name="clock" /> Activity history – {{ sel.name }}</h3>
      <form class="ct-log" @submit.prevent="logActivity"><select v-model="lg.channel" class="cx-input"><optgroup label="Contact"><option v-for="c in ['Call', 'Text', 'Email', 'Facebook', 'LinkedIn', 'WhatsApp', 'Meeting', 'Letter', 'Note']" :key="c">{{ c }}</option></optgroup><optgroup label="Result"><option v-for="c in RESULTS" :key="c" :value="c">{{ RESULT_NAMES[c] }}</option></optgroup></select>
        <input v-if="RESULTS.includes(lg.channel)" v-model="lg.deal" class="cx-input" :required="['Contract', 'Closed'].includes(lg.channel)" placeholder="Deal or property" />
        <select v-else v-model="lg.direction" class="cx-input"><option value="OUTBOUND">We reached out</option><option value="INBOUND">They replied</option><option value="NOTE">Note</option></select>
        <input v-model="lg.date" type="date" class="cx-input" :max="today" /><input v-model="lg.note" class="cx-input" placeholder="What happened" /><input v-model="lg.outcome" class="cx-input" placeholder="Outcome" />
        <button class="cx-btn gold sm" :disabled="busy || !lg.note.trim()"><HhIcon name="plus" /> Log</button></form>
      <ul class="ct-hist all"><li v-for="h in hist.items" :key="h.id"><b>{{ long(h.at) }}</b><span class="cx-chip" :class="h.direction === 'INBOUND' ? 'green' : h.direction === 'OUTBOUND' ? 'blue' : 'gray'">{{ h.channel }}</span>{{ histLine(h) }}<a v-for="f in h.attachments || []" :key="f.url" class="ct-att" :href="f.url" target="_blank" rel="noopener"><HhIcon name="paperclip" /> {{ f.name }}</a><small v-if="h.by">{{ h.by }}</small></li>
        <li v-if="!hist.items.length" class="cx-muted">Nothing logged yet.</li></ul>
      <button class="cx-btn sm ct-pop-x" title="Close" @click="histPop = false"><HhIcon name="x" /></button>
    </div></div></Teleport>

    <!-- This month's results from the network -->
    <Teleport to="body"><div v-if="monthPop" class="ct-pop-bg" @click.self="monthPop = false"><div class="cx-panel ct-pop ct-month" role="dialog" aria-label="Network results this month">
      <h3><HhIcon name="target" /> Network results – {{ monthName }}</h3>
      <p class="cx-muted">Target: 2–5 deals a month sourced from the contact pool ({{ people.length.toLocaleString('en-US') }} contacts). This is a goal, not a forecast.</p>
      <div class="ct-mbar"><i :style="{ width: Math.min(100, month.sourced / 5 * 100) + '%' }"></i><span class="lo" title="Target low end"></span><b>{{ month.sourced }} of 2–5</b></div>
      <div class="ct-mgrid">
        <div><span>Outreach</span><b>{{ month.outreach }}</b></div><div><span>Replies</span><b>{{ month.responses }}</b></div><div><span>Opportunities</span><b>{{ month.opportunities }}</b></div>
        <div><span>Referrals</span><b>{{ month.referrals }}</b></div><div><span>Deals linked</span><b>{{ month.dealsLinked }}</b></div><div><span>Contracts</span><b>{{ month.contracts }}</b></div><div><span>Closed deals</span><b>{{ month.closed }}</b></div>
      </div>
      <p class="cx-muted">Log a result on a contact (Activity history › View all) to attribute it to that contact.</p>
      <button class="cx-btn sm ct-pop-x" title="Close" @click="monthPop = false"><HhIcon name="x" /></button>
    </div></div></Teleport>

    <!-- Ask a contact for missing details -->
    <Teleport to="body"><div v-if="ri && sel" class="ct-pop-bg" @click.self="ri = null"><form class="cx-panel ct-pop" role="dialog" aria-label="Request info" @submit.prevent="sendRequest">
      <h3><HhIcon name="send" /> Request info – {{ sel.name }}</h3>
      <fieldset class="ct-segpick"><legend>Ask for</legend><label v-for="a in ASKABLE" :key="a" :class="{ off: a !== 'company contacts' && !(sel.missing || []).includes(a) }"><input v-model="ri.ask" type="checkbox" :value="a" :disabled="a !== 'company contacts' && !(sel.missing || []).includes(a)" /> {{ a === 'company contacts' ? 'Other contacts at their company' : a.charAt(0).toUpperCase() + a.slice(1) }}</label></fieldset>
      <div class="ct-f3"><label>Send by<select v-model="ri.channel" class="cx-input"><option v-if="sel.phone" value="TEXT">Text</option><option v-if="sel.email" value="EMAIL">Email</option></select></label>
        <label>Asks at most<select v-model.number="ri.maxAsks" class="cx-input" :disabled="sel.infoCadence.fixed"><option v-for="n in 5" :key="n" :value="n">{{ n }}</option></select></label>
        <label>Days between asks<input v-model.number="ri.gapDays" type="number" min="1" max="30" class="cx-input" :disabled="sel.infoCadence.fixed" /></label></div>
      <p class="cx-muted">{{ sel.infoCadence.fixed ? 'This contact\'s schedule was set by the first ask.' : 'The schedule is set by the first ask.' }} Requests stop as soon as they reply, opt out (STOP) or the profile is complete. Each ask is logged.</p>
      <div class="ct-pop-btns"><button type="button" class="cx-btn" @click="ri = null">Cancel</button><button class="cx-btn gold" :disabled="busy || !ri.ask.length || !ri.channel">{{ busy ? 'Sending…' : 'Send request' }}</button></div>
    </form></div></Teleport>

    <!-- Company profile -->
    <Teleport to="body"><div v-if="companyPop" class="ct-pop-bg" @click.self="companyPop = null"><form class="cx-panel ct-pop" role="dialog" aria-label="Company" @submit.prevent="saveCompany">
      <h3><HhIcon name="building" /> Company</h3>
      <label>Name<input v-model="companyPop.name" class="cx-input" required /></label>
      <label>Office address<input v-model="companyPop.office_address" class="cx-input" /></label>
      <div class="ct-f2"><label>Phone<input v-model="companyPop.phone" class="cx-input" /></label><label>Website<input v-model="companyPop.website" class="cx-input" /></label></div>
      <b class="ct-co-h">Contacts at this company ({{ companyPeople.length }})</b>
      <ul class="ct-co-list"><li v-for="c in companyPeople" :key="c.id" @click="pick(c); companyPop = null"><b>{{ c.name }}</b> {{ c.role || catLabel(c) }}<small>{{ c.phone || c.email }}</small></li></ul>
      <div class="ct-pop-btns"><button type="button" class="cx-btn" @click="companyPop = null">Close</button><button class="cx-btn gold" :disabled="busy">Save company</button></div>
    </form></div></Teleport>

    <!-- Follow-up -->
    <Teleport to="body"><div v-if="lk && sel" class="ct-pop-bg" @click.self="lk = null">
      <form class="cx-panel ct-pop ct-link-pop" role="dialog" aria-label="Link a deal" @submit.prevent="saveLink">
        <h3><HhIcon name="link" /> Link a deal – {{ sel.name || 'this contact' }}</h3>
        <p class="ct-pop-note">Pick the transaction, then the email or text it came from. The link and the source conversation stay on this contact's record.</p>
        <label>Find the deal<input v-model="lk.q" class="cx-input" placeholder="Address, deal code, file number or seller" @input="findDeals()" /></label>
        <div class="ct-link-list" role="listbox" aria-label="Deals">
          <button v-for="m in lk.matches" :key="m.kind + m.id" type="button" role="option" :aria-selected="lk.pick === m" :class="{ on: lk.pick === m }" @click="pickDeal(m)"><b>{{ m.label }}</b><small>{{ m.sub }}</small></button>
          <p v-if="!lk.matches.length" class="ct-pop-note">{{ lk.loading ? 'Searching…' : 'No deals found. Try the street address or deal code.' }}</p>
        </div>
        <label>Source conversation<select v-model="lk.source" class="cx-input"><option value="">None (link without a conversation)</option>
          <option v-for="h in convoItems" :key="h.id" :value="h.id">{{ short(h.at) }} · {{ h.channel }} {{ h.direction === 'INBOUND' ? 'from' : 'to' }} {{ sel.name || 'contact' }}: {{ (h.text || '').slice(0, 70) }}</option></select></label>
        <div class="ct-pop-btns"><button type="button" class="cx-btn" @click="lk = null">Cancel</button><button class="cx-btn gold" :disabled="Boolean(busy || !lk.pick)">{{ busy ? 'Linking…' : 'Link deal' }}</button></div>
      </form>
    </div></Teleport>
    <Teleport to="body"><div v-if="closedPop && sel" class="ct-pop-bg" @click.self="closedPop = false">
      <div class="cx-panel ct-pop" role="dialog" aria-label="Closed deals">
        <h3><HhIcon name="star" /> Closed deals – {{ sel.name || 'this contact' }} ({{ closed.length }})</h3>
        <ol class="ct-closed-list"><li v-for="(d, i) in closed" :key="i"><b>{{ d.address }}</b><small>{{ d.code ? d.code + ' · ' : '' }}Closed {{ long(d.at) }}</small></li></ol>
        <div class="ct-pop-btns"><button class="cx-btn" @click="closedPop = false">Close</button></div>
      </div>
    </div></Teleport>
    <Teleport to="body"><div v-if="fu && sel" class="ct-pop-bg" @click.self="fu = null"><form class="cx-panel ct-pop" role="dialog" aria-label="Create follow-up" @submit.prevent="saveFollowUp">
      <h3><HhIcon name="calendar" /> Create follow-up – {{ sel.name }}</h3>
      <label>Follow up on<input v-model="fu.date" type="date" class="cx-input" :min="today" required /></label>
      <label>Task<input v-model="fu.note" class="cx-input" required /></label>
      <p class="cx-muted">Sets the next follow-up date and adds a task (Eastern time) to Tasks and the Dashboard.</p>
      <div class="ct-pop-btns"><button type="button" class="cx-btn" @click="fu = null">Cancel</button><button class="cx-btn gold" :disabled="busy">Create follow-up</button></div>
    </form></div></Teleport>
  </div>
</template>

<script>
import { onLive } from '../live.js';
import { dial } from '../dial.js';
// Segments: one contact can sit in several (its main category, role and picked segments are all read).
// "Legal" replaced "Partners": only attorneys, lawyers and law firms land here; other partners stay under their own segment.
const SEGS = [
  { key: 'all', label: 'All contacts' },
  { key: 'agentOn', label: 'Active agents / Realtors', re: /realtor|\bagent/i, active: true },
  { key: 'agentOff', label: 'Inactive agents / Realtors', re: /realtor|\bagent/i, inactive: true },
  { key: 'broker', label: 'Brokers / brokerages', re: /broker/i },
  { key: 'lender', label: 'Lenders / loan officers', re: /lender|loan|mortgage|\bbank/i },
  { key: 'legal', label: 'Legal / law firms', re: /legal|attorney|lawyer|law firm|\blaw\b/i },
  { key: 'client', label: 'Clients', re: /client/i },
  { key: 'wholesale', label: 'Wholesalers / companies', re: /wholesal/i },
  { key: 'owner', label: 'Owners / sellers', re: /seller|owner/i },
  { key: 'buyer', label: 'Buyers / investors', re: /buyer|investor/i },
  { key: 'contractor', label: 'Contractors / vendors', re: /contractor|vendor/i },
  { key: 'title', label: 'Title / closing', re: /title|closing|escrow/i },
  { key: 'pm', label: 'Property managers', re: /property manag/i },
  { key: 'appraiser', label: 'Appraisers / inspectors', re: /apprais|inspector/i },
  { key: 'other', label: 'Other professionals' }
];
// Results that count toward the monthly network target, and what the contact can be asked for.
const RESULTS = ['Opportunity', 'Referral', 'Deal', 'Contract', 'Closed'];
const RESULT_NAMES = { Opportunity: 'Opportunity found', Referral: 'Referral received', Deal: 'Deal linked', Contract: 'Under contract', Closed: 'Deal closed' };
const ASKABLE = ['first name', 'last name', 'business name', 'email', 'phone', 'company contacts'];
const cityOf = addr => { const p = String(addr || '').split(',').map(x => x.trim()).filter(Boolean); const c = p.length >= 3 ? p[p.length - 2] : p.length === 2 ? p[1] : ''; return c.replace(/\b[A-Z]{2}\b\s*\d{0,5}$/, '').replace(/\d{5}(-\d{4})?/, '').trim(); };
const TYPES = ['Seller', 'Owner', 'Cash Buyer', 'Investor', 'Realtor', 'Broker', 'Lender', 'Loan Officer', 'Legal', 'Title', 'Client', 'Wholesaler', 'Contractor', 'Vendor', 'Property Manager', 'Appraiser', 'Partner', 'Other'];
const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export default {
  name: 'ContactsClientView',
  emits: ['navigate'],
  data: () => ({ SEGS, TYPES, RESULTS, RESULT_NAMES, ASKABLE, contacts: [], companies: [], loaded: false, q: '', seg: 'all', status: '', touch: '', owner: '', complete: '', company: '', city: '', reply: '', potential: '', sort: 'az', page: 1, per: 7,
    month: { outreach: 0, responses: 0, opportunities: 0, referrals: 0, dealsLinked: 0, contracts: 0, closed: 0, sourced: 0 }, monthPop: false, ri: null, lk: null, closedPop: false, starPick: 0,
    sel: null, notice: '', busy: false, ef: null, formErr: '', hist: { items: [], loading: false }, histPop: false, companyPop: null, fu: null,
    lg: { channel: 'Call', direction: 'OUTBOUND', date: '', note: '', outcome: '', deal: '' } }),
  computed: {
    today() { return ymd(new Date()); },
    tomorrow() { return ymd(new Date(Date.now() + 864e5)); },
    people() { return this.contacts.filter(c => !c.automated); },
    segRows() { return SEGS.map(s => ({ ...s, count: s.key === 'all' ? this.people.length : this.people.filter(c => this.inSeg(c, s)).length })); },
    owners() { return [...new Set(this.contacts.map(c => c.owner).filter(Boolean))].sort(); },
    missingCount() { return this.people.filter(c => c.missing && c.missing.length).length; },
    dueCount() { return this.people.filter(c => c.nextFollowUp && c.nextFollowUp <= this.today).length; },
    // One entry per company record, so "Example Law" and "EXAMPLE LAW" are the same firm.
    companyNames() { const used = new Set(this.people.map(c => c.companyId).filter(Boolean)); return this.companies.filter(c => used.has(c.id)).sort((a, b) => a.name.localeCompare(b.name)); },
    cities() { return [...new Set(this.people.map(c => this.cityOf(c)).filter(Boolean))].sort((a, b) => a.localeCompare(b)); },
    monthName() { return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'America/New_York' }); },
    filtered() {
      const q = this.q.trim().toLowerCase(), s = SEGS.find(x => x.key === this.seg) || SEGS[0], now = Date.now();
      const rows = (q ? this.contacts : this.people).filter(c => {
        if (s.key !== 'all' && !this.inSeg(c, s)) return false;
        if (this.status && this.statusOf(c) !== this.status) return false;
        if (this.owner && (this.owner === '__none' ? c.owner : c.owner !== this.owner)) return false;
        if (this.complete === 'missing' && !(c.missing && c.missing.length)) return false;
        if (this.complete === 'complete' && c.missing && c.missing.length) return false;
        if (this.company && (this.company === '__none' ? c.companyId : c.companyId !== this.company)) return false;
        if (this.city && this.cityOf(c) !== this.city) return false;
        if (this.potential && (this.potential === '__none' ? c.opportunity : c.opportunity !== this.potential)) return false;
        const rd = c.lastReply ? (now - new Date(c.lastReply)) / 864e5 : Infinity;
        if (this.reply === 'never' && c.lastReply) return false;
        if (this.reply === 'old' && !(c.lastReply && rd > 365)) return false;
        if (/^\d+$/.test(this.reply) && rd > Number(this.reply)) return false;
        const last = c.lastOutreach || c.lastReply ? Math.max(new Date(c.lastOutreach || 0), new Date(c.lastReply || 0)) : 0, days = last ? (now - last) / 864e5 : Infinity;
        if (this.touch === 'due' && !(c.nextFollowUp && c.nextFollowUp <= this.today)) return false;
        if (this.touch === 'never' && last) return false;
        if (this.touch === 'old' && !(last && days > 90)) return false;
        if (/^\d+$/.test(this.touch) && days > Number(this.touch)) return false;
        return !q || [c.name, c.company, c.role, c.phone, c.phone2, c.email, c.email2, c.office, c.property, (c.tags || []).join(' '), (c.segments || []).join(' ')].join(' ').toLowerCase().includes(q);
      });
      const t = v => (v ? new Date(v).getTime() : 0);
      const by = { outreach: (a, b) => t(b.lastOutreach) - t(a.lastOutreach) || t(b.lastTouch) - t(a.lastTouch), reply: (a, b) => t(b.lastReply) - t(a.lastReply) || t(b.lastTouch) - t(a.lastTouch),
        az: (a, b) => this.sortKey(a).localeCompare(this.sortKey(b)), za: (a, b) => this.sortKey(b).localeCompare(this.sortKey(a)), added: (a, b) => t(b.created_at) - t(a.created_at) }[this.sort];
      return rows.sort(by);
    },
    pages() { return Math.max(1, Math.ceil(this.filtered.length / this.per)); },
    pageNums() { const s = Math.max(1, Math.min(this.page - 1, this.pages - 2)); return Array.from({ length: Math.min(3, this.pages) }, (_, i) => s + i); },
    pageRows() { return this.filtered.slice((this.page - 1) * this.per, this.page * this.per); },
    closed() { return (this.hist && this.hist.closedDeals) || []; },
    convoItems() { return ((this.hist && this.hist.items) || []).filter(h => h.kind === 'MESSAGE').slice(0, 30); },
    coworkers() { const s = this.sel; return s && s.companyId ? this.contacts.filter(c => c.companyId === s.companyId && c.id !== s.id) : []; },
    companyPeople() { const p = this.companyPop; return p ? this.contacts.filter(c => c.companyId === p.id) : []; },
    socialLine() {
      const s = (this.sel && this.sel.socials) || {}, names = { facebook: 'Facebook', linkedin: 'LinkedIn', whatsapp: 'WhatsApp' };
      const linked = Object.keys(names).filter(k => s[k]).map(k => names[k] + ' linked'), open = Object.keys(names).filter(k => !s[k] && !(k === 'whatsapp' && this.sel.phone)).map(k => names[k]);
      if (!s.whatsapp && this.sel.phone) linked.push('WhatsApp by phone');
      return [linked.join(', '), open.length ? open.join(' / ') + ' available to connect' : ''].filter(Boolean).join(' | ') || 'None linked';
    }
  },
  watch: { sort(v) { try { localStorage.setItem(this.sortStoreKey(), v); } catch (e) { /* private mode */ } this.page = 1; }, q() { this.page = 1; }, seg() { this.page = 1; }, status() { this.page = 1; }, touch() { this.page = 1; }, owner() { this.page = 1; }, complete() { this.page = 1; }, company() { this.page = 1; }, city() { this.page = 1; }, reply() { this.page = 1; }, potential() { this.page = 1; }, sort() { this.page = 1; },
    filtered(v) { if (!this.sel || !v.some(c => c.id === this.sel.id)) this.pick(v[0] || null); } },
  async mounted() {
    const qs = new URLSearchParams(window.location.search);
    this.q = (qs.get('q') || '').slice(0, 120);
    try { const saved = localStorage.getItem(this.sortStoreKey()); if (['az', 'za', 'outreach', 'reply', 'added'].includes(saved)) this.sort = saved; } catch (e) { /* private mode */ }
    await this.load();
    const want = qs.get('id'); if (want) this.pick(this.contacts.find(c => c.id === want) || this.sel);
    this.stopLive = onLive(() => this.load());
  },
  beforeUnmount() { if (this.stopLive) this.stopLive(); },
  methods: {
    go(p) { this.$emit('navigate', p); },
    // Each employee's own sort choice is remembered on this device (Dec 24 notes, item 13).
    sortStoreKey() { let who = ''; try { const u = JSON.parse(localStorage.getItem('hushhawk_user') || '{}'); who = u.email || u.id || ''; } catch (e) { /* none */ } return 'hh-contacts-sort:' + who; },
    sortKey(c) {
      const parts = String(c.name || '').trim().split(/\s+/).filter(Boolean);
      const last = c.lastName || (c.firstName || parts.length < 2 || c.automated ? '' : parts[parts.length - 1]) || '';
      return (last + ' ' + (c.firstName || parts.slice(0, -1).join(' ') || c.name || c.company || '')).trim().toLowerCase() || '\uffff';
    },
    inSeg(c, s) {
      if (s.key === 'all') return true;
      const text = [c.type, c.role, ...(c.segments || [])].join(' ');
      if (s.key === 'other') return !SEGS.slice(1, -1).some(x => this.inSeg(c, x));
      if ((c.segments || []).includes(s.label)) return true;
      if (!s.re || !s.re.test(text)) return false;
      if (s.key === 'owner' && c.automated) return false;
      const off = this.statusOf(c) === 'Inactive' || (c.segments || []).includes('Inactive agents / Realtors');
      return s.inactive ? off : s.active ? !off : true;
    },
    statusOf(c) { return c.relStatus || ((c.segments || []).includes('Inactive agents / Realtors') ? 'Inactive' : (c.segments || []).includes('Active agents / Realtors') ? 'Active' : ''); },
    catLabel(c) {
      const hit = SEGS.slice(1, -1).find(s => this.inSeg(c, s));
      if (!hit) return c.type || 'Contact';
      if (hit.key === 'agentOn') return 'Active Realtor'; if (hit.key === 'agentOff') return 'Inactive Realtor';
      return c.type && hit.re && hit.re.test(c.type) ? c.type : hit.label.split(' / ')[0].replace(/s$/, '');
    },
    companyOf(c) { return (c && this.companies.find(x => x.id === c.companyId)) || {}; },
    initials(n) { return String(n || '?').split(/[\s@._-]+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase(); },
    short(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}), timeZone: 'America/New_York' }); },
    long(v) { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }); },
    histLine(h) {
      const res = { OPPORTUNITY: 'Opportunity found', REFERRAL: 'Referral received', CONTRACT: 'Under contract', CLOSED_DEAL: 'Deal closed' }[h.kind];
      const what = h.kind === 'INFO_REQUEST' ? 'Info request' : h.kind === 'DEAL_LINK' ? 'Deal linked: ' + (h.deal || '') : res ? res + (h.deal ? ': ' + h.deal : '') : h.kind === 'TASK' ? 'Task' : (h.direction === 'INBOUND' ? h.channel + ' received' : h.direction === 'OUTBOUND' ? 'Outbound ' + h.channel.toLowerCase() : h.channel);
      return [what, h.text].filter(Boolean).join(': ') + (h.outcome && h.kind !== 'TASK' ? ' (' + h.outcome + ')' : '');
    },
    async api(url, method = 'GET', body) {
      const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || 'HTTP ' + r.status); e.body = j; throw e; } return j;
    },
    async load() {
      let j = null; try { j = await this.api('/api/v1/contacts'); } catch (e) { if (this.loaded) return; }
      const openId = this.sel && this.sel.id;
      this.contacts = (j && j.contacts) || []; this.companies = (j && j.companies) || []; this.loaded = true;
      if (j && j.month) this.month = j.month;
      this.sel = (openId && this.contacts.find(x => x.id === openId)) || this.sel;
    },
    async pick(c) {
      this.sel = c; this.notice = ''; this.starPick = 0; this.hist = { items: [], loading: !!c };
      if (!c) return;
      try { const h = await this.api('/api/v1/contacts/' + encodeURIComponent(c.id) + '/activity'); if (this.sel && this.sel.id === c.id) this.hist = { ...h, loading: false }; } catch (e) { this.hist = { items: [], loading: false }; }
    },
    async refreshSel() { await this.load(); if (this.sel) await this.pick(this.contacts.find(c => c.id === this.sel.id) || this.sel); },
    async log(channel, note, extra = {}) { try { await this.api('/api/v1/contacts/' + encodeURIComponent(this.sel.id) + '/activity', 'POST', { channel, direction: 'OUTBOUND', note, ...extra }); } catch (e) { /* logging is best effort */ } this.refreshSel(); },
    resetFilters() { this.q = ''; this.seg = 'all'; this.status = ''; this.touch = ''; this.owner = ''; this.complete = ''; this.company = ''; this.city = ''; this.reply = ''; this.potential = ''; },
    cityOf(c) { return cityOf(c.office || this.companyOf(c).office_address || ''); },
    openRequest() {
      const s = this.sel, c = s.infoCadence || { max: 3, gapDays: 3 };
      this.ri = { ask: (s.missing || []).filter(m => ASKABLE.includes(m)), channel: s.phone ? 'TEXT' : 'EMAIL', maxAsks: c.max, gapDays: c.gapDays };
      if (!this.ri.ask.length && s.companyId) this.ri.ask = ['company contacts'];
    },
    async sendRequest() {
      const s = this.sel, f = this.ri; this.busy = true; this.notice = '';
      try { const r = await this.api('/api/v1/contacts/' + encodeURIComponent(s.id) + '/request-info', 'POST', { channel: f.channel, ask: f.ask, maxAsks: f.maxAsks, gapDays: f.gapDays }); this.ri = null; this.notice = 'Request sent (' + r.ask + ' of ' + r.of + ', every ' + r.gapDays + ' days).'; await this.refreshSel(); }
      catch (e) { this.notice = e.message; this.ri = null; } this.busy = false;
    },
    callNow() { dial(this.sel.phone); this.log('Call', 'Called ' + this.sel.phone); },
    // Sends from HushHawk when email is set up; otherwise offers the user's own mail app.
    async emailNow() {
      const s = this.sel, subject = window.prompt('Email subject to ' + s.name + ' (' + s.email + '):'); if (!subject || !subject.trim()) return;
      const body = window.prompt('Message:'); if (!body || !body.trim()) return;
      this.busy = true; this.notice = '';
      try { await this.api('/api/v1/outreach-actions/emails/send', 'POST', { recipientName: s.name, email: s.email, subject: subject.trim(), body: body.trim() }); this.notice = 'Email sent.'; await this.log('Email', subject.trim().slice(0, 200), { outcome: 'SENT' }); }
      catch (e) {
        if (window.confirm('The email was not sent from HushHawk (' + e.message + '). Open it in your own mail app instead?')) { window.location.href = 'mailto:' + s.email + '?subject=' + encodeURIComponent(subject.trim()) + '&body=' + encodeURIComponent(body.trim()); this.log('Email', 'Opened an email: ' + subject.trim().slice(0, 150)); }
        else this.notice = 'Email not sent: ' + e.message;
      }
      this.busy = false;
    },
    social(k) {
      const s = this.sel, link = s.socials && s.socials[k] && s.socials[k].url, wa = k === 'whatsapp' && !link && s.phone ? 'https://wa.me/' + (s.phone.replace(/\D/g, '').length === 10 ? '1' : '') + s.phone.replace(/\D/g, '') : '';
      const url = link || wa, name = { facebook: 'Facebook', linkedin: 'LinkedIn', whatsapp: 'WhatsApp' }[k];
      if (!url) { this.notice = 'No ' + name + ' link yet. Add it with Edit.'; return; }
      window.open(url, '_blank', 'noopener'); this.log(name, 'Opened ' + name);
    },
    async sendText() {
      const s = this.sel, m = window.prompt('Text to ' + s.name + ' (' + s.phone + '):'); if (!m || !m.trim()) return;
      this.busy = true; this.notice = '';
      try { await this.api('/api/v1/outreach-actions/texts/send', 'POST', { recipientPhone: s.phone, contactName: s.name, message: m.trim() }); this.notice = 'Text sent.'; await this.log('Text', m.trim().slice(0, 200), { outcome: 'SENT' }); }
      catch (e) { this.notice = 'Text not sent: ' + e.message; } this.busy = false;
    },
    openLink() {
      const s = this.sel, first = this.convoItems[0];
      this.lk = { q: '', matches: [], pick: null, loading: false, source: first ? first.id : '' };
      this.findDeals(s.email || s.name || '');
    },
    findDeals(preset) {
      const lk = this.lk; if (!lk) return;
      const q = String(preset !== undefined ? preset : lk.q).trim(); clearTimeout(this.findT);
      if (q.length < 2) { lk.matches = []; return; }
      this.findT = setTimeout(async () => {
        lk.loading = true;
        try { const r = await this.api('/api/v1/documents/find?q=' + encodeURIComponent(q)); lk.matches = r.matches || []; }
        catch (err) { lk.matches = []; }
        lk.loading = false;
        if (preset !== undefined && !lk.matches.length && this.sel && this.sel.name && preset !== this.sel.name) this.findDeals(this.sel.name);
      }, preset !== undefined ? 0 : 250);
    },
    pickDeal(m) {
      this.lk.pick = m;
      const street = String(m.label || '').toLowerCase(), hit = street && this.convoItems.find(h => String(h.text || '').toLowerCase().includes(street));
      if (hit) this.lk.source = hit.id;
    },
    async saveLink() {
      const lk = this.lk, m = lk.pick, src = this.convoItems.find(h => h.id === lk.source);
      const deal = [m.deal && m.deal.code, m.label].filter(Boolean).join(' · ');
      const note = src ? 'From the ' + String(src.channel).toLowerCase() + ' of ' + this.long(src.at) + (src.threadId ? ' (conversation ' + src.threadId + ')' : '') + ': ' + (src.text || '').slice(0, 160) : '';
      this.busy = true;
      try {
        await this.api('/api/v1/contacts/' + encodeURIComponent(this.sel.id) + '/activity', 'POST', { channel: 'Deal', deal, note });
        this.lk = null; await this.refreshSel(); this.notice = 'Deal linked: ' + deal + '. A star is added when it closes.';
      } catch (err) { this.notice = 'Not linked: ' + err.message; }
      this.busy = false;
    },
    async saveFollowUp() {
      const s = this.sel, f = this.fu; this.busy = true;
      try {
        await this.api('/api/v1/contacts/' + encodeURIComponent(s.id), 'PATCH', { nextFollowUp: f.date });
        await this.api('/api/v1/tasks', 'POST', { title: f.note.trim(), category: 'Follow-Up', priority: 'Medium', dueDate: f.date + ' 10:00 AM', contactEmail: s.email || '', contactPhone: s.phone || '', description: 'Contact: ' + s.name });
        this.fu = null; this.notice = 'Follow-up set for ' + this.long(f.date + 'T12:00:00') + ' and added to Tasks.'; await this.refreshSel();
      } catch (e) { this.notice = 'Not saved: ' + e.message; } this.busy = false;
    },
    async requestInfo() {
      const s = this.sel, ch = s.phone && s.email ? (window.confirm('Ask by text? Press Cancel to ask by email.') ? 'TEXT' : 'EMAIL') : s.phone ? 'TEXT' : 'EMAIL';
      if (!window.confirm('Send ' + s.name + ' a ' + (ch === 'TEXT' ? 'text' : 'email') + ' asking for: ' + s.missing.join(', ') + '?')) return;
      this.busy = true; this.notice = '';
      try { const r = await this.api('/api/v1/contacts/' + encodeURIComponent(s.id) + '/request-info', 'POST', { channel: ch }); this.notice = 'Request sent (' + r.ask + ' of ' + r.of + ').'; await this.refreshSel(); }
      catch (e) { this.notice = e.message; } this.busy = false;
    },
    logActivity() {
      const l = this.lg; this.busy = true;
      this.api('/api/v1/contacts/' + encodeURIComponent(this.sel.id) + '/activity', 'POST', { channel: l.channel, direction: l.direction, note: l.note.trim(), outcome: l.outcome.trim(), deal: (l.deal || '').trim(), at: l.date ? l.date + 'T12:00:00-05:00' : undefined })
        .then(() => { this.lg = { ...l, note: '', outcome: '', deal: '' }; return this.refreshSel(); }).catch(e => { this.notice = e.message; }).finally(() => { this.busy = false; });
    },
    openForm(c) {
      this.formErr = '';
      const s = (c && c.socials) || {};
      this.ef = c ? { id: c.id, name: c.name, firstName: c.firstName || (c.lastName ? '' : (c.name || '').split(' ')[0]), lastName: c.lastName || (c.firstName ? '' : (c.name || '').split(' ').slice(1).join(' ')), role: c.role, company: c.company,
        type: c.type || 'Other', relStatus: c.relStatus, owner: c.owner, segments: [...(c.segments || [])], phone: c.phone, phone2: c.phone2, email: c.email, email2: c.email2, office: c.office,
        extra: (c.extra || []).map(x => ({ ...x })), fb: s.facebook ? s.facebook.url : '', li: s.linkedin ? s.linkedin.url : '', wa: s.whatsapp ? s.whatsapp.url : '', tagsInput: (c.tags || []).join(', '), optedOut: c.optedOut, notes: c.notes, opportunity: c.opportunity || '' }
        : { firstName: '', lastName: '', role: '', company: '', type: 'Realtor', relStatus: 'Active', owner: '', segments: [], phone: '', phone2: '', email: '', email2: '', office: '', extra: [], fb: '', li: '', wa: '', tagsInput: '', optedOut: false, opportunity: '', notes: '' };
    },
    async saveForm() {
      const f = this.ef, socials = {}; this.formErr = '';
      [['facebook', f.fb], ['linkedin', f.li], ['whatsapp', f.wa]].forEach(([k, v]) => { if (String(v || '').trim()) socials[k] = { url: String(v).trim() }; });
      const body = { firstName: f.firstName, lastName: f.lastName, name: [f.firstName, f.lastName].map(x => String(x || '').trim()).filter(Boolean).join(' ') || f.name, role: f.role, company: f.company, type: f.type, relStatus: f.relStatus, owner: f.owner,
        segments: f.segments, phone: f.phone, phone2: f.phone2, email: f.email, email2: f.email2, office: f.office, extra: f.extra, socials, tagsInput: f.tagsInput, optedOut: f.optedOut, notes: f.notes, opportunity: f.opportunity || '' };
      if (!body.name) { this.formErr = 'Add a first or last name.'; return; }
      this.busy = true;
      try {
        const r = await this.api('/api/v1/contacts' + (f.id ? '/' + encodeURIComponent(f.id) : ''), f.id ? 'PATCH' : 'POST', body);
        this.ef = null; this.notice = (f.id ? 'Saved ' : 'Added ') + r.name + '.'; await this.load(); this.pick(this.contacts.find(c => c.id === r.id) || r);
      } catch (e) {
        this.formErr = e.message;
        if (e.body && e.body.contactId) { const d = this.contacts.find(c => c.id === e.body.contactId); if (d) this.formErr += ' (' + d.name + ')'; }
      }
      this.busy = false;
    },
    async saveCompany() {
      const p = this.companyPop; this.busy = true;
      try { await this.api('/api/v1/contact-companies/' + encodeURIComponent(p.id), 'PATCH', { name: p.name, office: p.office_address, phone: p.phone, website: p.website }); this.companyPop = null; this.notice = 'Company saved.'; await this.refreshSel(); }
      catch (e) { this.notice = e.message; } this.busy = false;
    },
    setPhoto(ev) {
      const file = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!file) return;
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = async () => {
        const size = 160, cv = document.createElement('canvas'), k = Math.max(size / img.width, size / img.height);
        cv.width = size; cv.height = size; cv.getContext('2d').drawImage(img, (size - img.width * k) / 2, (size - img.height * k) / 2, img.width * k, img.height * k); URL.revokeObjectURL(url);
        this.busy = true; try { await this.api('/api/v1/contacts/' + encodeURIComponent(this.sel.id), 'PATCH', { photo: cv.toDataURL('image/jpeg', 0.85) }); await this.refreshSel(); this.notice = 'Photo saved.'; } catch (e) { this.notice = e.message; } this.busy = false;
      };
      img.onerror = () => { this.notice = 'That file is not a picture.'; };
      img.src = url;
    },
    exportCsv() {
      const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const rows = [['Name', 'Company', 'Role', 'Category', 'Segments', 'Status', 'Owner', 'Phone', 'Phone 2', 'Email', 'Email 2', 'Office', 'Last outreach', 'Last reply', 'Next follow-up', 'Missing', 'Tags'],
        ...this.filtered.map(c => [c.name, c.company, c.role, c.type, (c.segments || []).join('; '), this.statusOf(c), c.owner, c.phone, c.phone2, c.email, c.email2, c.office, c.lastOutreach ? this.long(c.lastOutreach) : '', c.lastReply ? this.long(c.lastReply) : '', c.nextFollowUp || '', (c.missing || []).join('; '), (c.tags || []).join('; ')])];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'contacts.csv'; a.click();
    }
  }
};
</script>

<style scoped>
.ct { display: flex; flex-direction: column; gap: 10px; }
.ct-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.ct-kpi { display: grid; grid-template-columns: auto 1fr; align-items: baseline; column-gap: 14px; padding: 10px 16px; border-left: 4px solid #3e84de !important; text-align: left; cursor: pointer; color: #fff; font: inherit; }
.ct-kpi.gold { border-left-color: #f1c75b !important; cursor: default; } .ct-kpi.on { box-shadow: 0 0 0 1px #f1c75b; }
.ct-kpi span { grid-column: 1 / -1; font-size: 12.5px; font-weight: 700; color: #cfe0ff; } .ct-kpi strong { font-size: 28px; font-weight: 800; line-height: 1.1; } .ct-kpi small { font-size: 12px; color: #9fb3d4; }
.ct-filters { display: grid; grid-template-columns: minmax(200px, 1fr) repeat(9, 136px) auto; gap: 8px; padding: 8px 12px; align-items: center; }
.ct-filters .cx-input { height: 34px; padding: 4px 8px; font-size: 12.5px; }
.ct-search { display: flex; align-items: center; gap: 8px; padding: 0 12px; border-radius: 10px; background: #fff; color: #33445e; } .ct-search input { flex: 1; height: 34px; border: 0; outline: none; background: transparent !important; font: 500 13px 'Inter', sans-serif; color: #13213a; }
.ct-grid { display: grid; grid-template-columns: 230px minmax(0, 1fr) minmax(0, 1.05fr); gap: 10px; min-height: 0; height: calc(100vh - 380px); min-height: 480px; }
.ct, .ct-grid > .cx-panel { min-width: 0; max-width: 100%; } .ct-prof { overflow-x: hidden; }
.ct-soon:disabled { opacity: .45; cursor: not-allowed; filter: grayscale(1); }
.ct-segs .ct-search { margin: 0 0 8px; height: 30px; padding: 0 9px; border: 1px solid rgba(148, 170, 205, .35); border-radius: 8px; background: rgba(255, 255, 255, .06); color: #9fb3d4; box-shadow: none; }
.ct-segs .ct-search input { height: 28px; font-size: 12px; color: #e8eef8; } .ct-segs .ct-search:focus-within { border-color: #7fa6dc; outline: none; box-shadow: none; }
.ct-sec-acts { display: flex; gap: 10px; align-items: center; }
.ct-stars-row { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; padding: 6px 0; border-top: 1px solid rgba(148, 170, 205, .18); }
.ct-stars { display: inline-flex; gap: 2px; } .ct-star { padding: 1px; border: 0; background: none; color: #8a7442; cursor: default; line-height: 0; }
.ct-star.on { color: #f3c454; cursor: pointer; } .ct-star.on :deep(svg) { fill: currentColor; } .ct-star:focus-visible { outline: 2px solid #7fa6dc; border-radius: 4px; }
.ct-stars-row b { font-size: 12.5px; color: #fff; } .ct-star-addr { flex-basis: 100%; color: #c9d6ea; font-size: 12px; }
.ct-link-pop { width: min(560px, 94vw); } .ct-pop-note { margin: 0; font-size: 12.5px; color: #9fb3d4; }
.ct-link-list { display: flex; flex-direction: column; gap: 4px; max-height: 220px; overflow: auto; }
.ct-link-list button { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 8px 10px; border: 1px solid rgba(148, 170, 205, .25); border-radius: 8px; background: rgba(255, 255, 255, .04); color: #e8eef8; text-align: left; cursor: pointer; font: 500 13px 'Inter', sans-serif; }
.ct-link-list button.on { border-color: #e0b75a; background: rgba(224, 183, 90, .14); } .ct-link-list small { color: #9fb3d4; font-size: 11.5px; }
.ct-closed-list { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px; max-height: 360px; overflow: auto; } .ct-closed-list small { display: block; color: #9fb3d4; font-size: 11.5px; }
.ct-grid > .cx-panel { min-height: 0; overflow: auto; }
.ct-segs { display: flex; flex-direction: column; gap: 1px; padding: 10px; }
.ct-segs h4, .ct-dir h4 { margin: 0 0 6px; font-size: 12px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: #fff; }
.ct-segs button { display: flex; justify-content: space-between; gap: 8px; padding: 6px 10px; border: 0; border-radius: 8px; background: none; color: #dbe5f5; font: 500 12.5px 'Inter', sans-serif; text-align: left; cursor: pointer; }
.ct-segs button:hover { background: rgba(255, 255, 255, .06); } .ct-segs button.on { background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; font-weight: 700; } .ct-segs em { font-style: normal; font-weight: 700; }
.ct-dir { display: flex; flex-direction: column; padding: 10px; } .ct-dir .cx-table-wrap { flex: 1; min-height: 0; overflow: auto; }
.ct-dir-head { display: flex; justify-content: space-between; align-items: center; } .ct-dir-head label { display: flex; gap: 6px; align-items: center; font-size: 12px; color: #9fb3d4; } .ct-dir-head .cx-input { height: 30px; padding: 2px 6px; font-size: 12px; }
.ct-fixed { table-layout: fixed; width: 100%; } .ct-fixed td { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-top: 7px; padding-bottom: 7px; }
.ct-fixed tr { cursor: pointer; } .ct-fixed tr.on td { background: #fbefc9 !important; }
.ct-who { display: flex; gap: 10px; align-items: center; min-width: 0; } .ct-who > div { min-width: 0; overflow: hidden; } .ct-who b { display: block; font-size: 13.5px; color: #0c1a33; overflow: hidden; text-overflow: ellipsis; } .ct-who small { color: #4a5a75; font-size: 11.5px; }
.ct-av { flex: none; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; overflow: hidden; font-weight: 800; font-size: 11px; background: #0d2244; color: #fff; } .ct-av img, .ct-big-av img { width: 100%; height: 100%; object-fit: cover; }
.ct-type { font-size: 12.5px; color: #13213a; } .ct-miss { display: inline-block; width: 7px; height: 7px; margin-left: 6px; border-radius: 50%; background: #e0a43a; vertical-align: middle; }
.ct-muted { color: #4a5a75; font-size: 12.5px; }
.ct-foot { display: flex; justify-content: space-between; align-items: center; padding-top: 8px; color: #9fb3d4; font-size: 12px; } .ct-pages { display: flex; gap: 4px; }
.ct-prof { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; }
.ct-p-top { display: flex; gap: 12px; align-items: flex-start; } .ct-p-name { flex: 1; min-width: 0; } .ct-p-name h2 { margin: 2px 0 0; font-size: 19px; font-weight: 800; color: #fff; } .ct-p-name p { margin: 2px 0 0; font-size: 12.5px; color: #9fb3d4; }
.ct-p-av { display: flex; flex-direction: column; align-items: center; gap: 3px; }
.ct-big-av { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; overflow: hidden; font-size: 17px; font-weight: 800; background: #e8eef8; color: #13213a; }
.ct-photo { font-size: 11px; color: #8cc0ff; cursor: pointer; } .ct-photo input { display: none; }
.ct-p-sec { display: flex; justify-content: space-between; align-items: center; margin-top: 2px; } .ct-p-sec b { font-size: 12.5px; color: #fff; text-transform: uppercase; letter-spacing: .03em; }
.ct-dl { display: grid; grid-template-columns: 90px 1fr; gap: 3px 10px; margin: 0; font-size: 12.5px; } .ct-dl dt { color: #9fb3d4; font-size: 11px; font-weight: 700; text-transform: uppercase; } .ct-dl dd { margin: 0; color: #fff; overflow-wrap: anywhere; }
.ct-chan { display: grid; grid-template-columns: repeat(6, 1fr); gap: 5px; } .ct-chan .cx-btn { padding: 6px 4px; font-size: 11.5px; justify-content: center; }
.cx-btn.navy { background: #0d2244; border-color: #2a4a7a; color: #fff; } .ct-li { font: 800 11px Arial, sans-serif; background: #0a66c2; color: #fff; border-radius: 3px; padding: 0 3px; }
.ct-soc, .ct-co { margin: 0; font-size: 12px; color: #9fb3d4; }
.ct-dates { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 8px 0; border-top: 1px solid var(--cx-line); border-bottom: 1px solid var(--cx-line); }
.ct-dates span { display: block; font-size: 10.5px; font-weight: 700; color: #9fb3d4; text-transform: uppercase; } .ct-dates b { font-size: 13px; color: #fff; }
.ct-hist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; color: #dbe5f5; } .ct-hist b { color: #fff; }
.ct-hist.all { max-height: 52vh; overflow: auto; } .ct-hist.all li { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; padding: 6px 0; border-bottom: 1px solid var(--cx-line); } .ct-hist.all small { margin-left: auto; color: #9fb3d4; }
.ct-p-btns { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: auto; } .ct-p-btns .cx-btn { justify-content: center; }
.ct-notice { margin: 0; padding: 6px 10px; border-radius: 8px; background: rgba(233, 196, 106, .1); border: 1px solid rgba(233, 196, 106, .4); color: #f6dc95; font-size: 12.5px; }
.cx-link { background: none; border: 0; padding: 0; color: #8cc0ff; font: 600 12px 'Inter', sans-serif; cursor: pointer; display: inline-flex; gap: 4px; align-items: center; }
.ct-pop-bg { position: fixed; inset: 0; z-index: 1200; display: grid; place-items: center; background: rgba(3, 10, 24, .7); }
.ct-pop { position: relative; width: min(560px, 94vw); max-height: 92vh; overflow: auto; display: flex; flex-direction: column; gap: 9px; padding: 18px; }
.ct-pop h3 { margin: 0 0 4px; display: flex; gap: 8px; align-items: center; color: #fff; font-size: 17px; } .ct-pop label { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; font-weight: 700; color: var(--cx-gold); }
.ct-form { width: min(760px, 96vw); } .ct-histpop { width: min(860px, 96vw); }
.ct-f2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .ct-f3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.ct-segpick { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px 10px; margin: 0; padding: 8px 10px; border: 1px solid var(--cx-line); border-radius: 10px; } .ct-segpick legend { font-size: 11.5px; font-weight: 700; color: var(--cx-gold); padding: 0 4px; }
.ct-segpick label { flex-direction: row; align-items: center; gap: 6px; font-weight: 500; color: #dbe5f5; }
.ct-extra { display: flex; flex-direction: column; gap: 5px; } .ct-extra > span { font-size: 11.5px; font-weight: 700; color: var(--cx-gold); }
.ct-chk { flex-direction: row !important; align-items: center; gap: 8px; color: #dbe5f5 !important; padding-top: 16px; }
.ct-ferr { margin: 0; font-size: 12.5px; } .ct-pop-btns { display: flex; justify-content: flex-end; gap: 8px; } .ct-pop-x { position: absolute; top: 12px; right: 12px; }
.ct-log { display: grid; grid-template-columns: 110px 140px 140px 1fr 140px auto; gap: 6px; } .ct-log .cx-input { height: 32px; font-size: 12.5px; padding: 4px 8px; }
.ct-co-h { color: #fff; font-size: 13px; } .ct-co-list { list-style: none; margin: 0; padding: 0; max-height: 200px; overflow: auto; } .ct-co-list li { display: flex; gap: 8px; align-items: baseline; padding: 6px 4px; border-bottom: 1px solid var(--cx-line); color: #dbe5f5; font-size: 12.5px; cursor: pointer; } .ct-co-list small { margin-left: auto; color: #9fb3d4; }
@media (max-width: 1500px) { .ct-filters { grid-template-columns: 1fr repeat(3, 130px); } .ct-grid { grid-template-columns: 200px minmax(0, 1fr) minmax(0, 1fr); } .ct-chan { grid-template-columns: repeat(3, 1fr); } }
@media (max-width: 1100px) { .ct-grid { grid-template-columns: 1fr; height: auto; } .ct-kpis { grid-template-columns: 1fr 1fr; } .ct-log { grid-template-columns: 1fr 1fr; } }
.ct-chips { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
.ct-att { display: inline-flex; align-items: center; gap: 3px; margin-left: 6px; font-size: 11.5px; color: #8cc0ff; }
.ct-segpick label.off { opacity: .45; }
.ct-month { width: 560px; max-width: 94vw; }
.ct-mbar { position: relative; height: 26px; border-radius: 13px; background: rgba(255, 255, 255, .08); overflow: hidden; margin: 6px 0 12px; }
.ct-mbar i { position: absolute; inset: 0 auto 0 0; background: linear-gradient(90deg, #b8932f, #f1c75b); border-radius: 13px; }
.ct-mbar .lo { position: absolute; top: 0; bottom: 0; left: 40%; width: 2px; background: rgba(255, 255, 255, .55); }
.ct-mbar b { position: relative; display: block; text-align: center; line-height: 26px; font-size: 12.5px; color: #fff; text-shadow: 0 1px 2px rgba(0, 0, 0, .6); }
.ct-mgrid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.ct-mgrid div { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border: 1px solid rgba(241, 199, 91, .35); border-radius: 10px; }
.ct-mgrid span { font-size: 11px; color: #9fb0cc; } .ct-mgrid b { font-size: 20px; color: #fff; }
</style>
