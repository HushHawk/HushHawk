<template>
  <div class="lp" :class="{ dark, portal: isFirm }">
    <header v-if="isFirm" class="lp-top">
      <img src="/images/brand/hushhawk-logo.png" alt="HushHawk Nexus Properties" class="lp-logo" @error="$event.target.style.display = 'none'" />
      <span class="lp-tag">Legal Partner Network</span>
      <span class="lp-top-r">{{ data?.firm?.name || '' }} <button class="lp-btn sm" @click="signOut"><HhIcon name="logout" :size="15" /> Sign out</button></span>
    </header>

    <div class="lp-frame">
      <aside class="lp-side">
        <div class="lp-who">
          <span class="lp-mono">{{ isFirm ? (data?.firm?.initials || 'LF') : 'HH' }}</span>
          <div><b>{{ isFirm ? (data?.firm?.name || 'Your firm') : 'HushHawk admin' }}</b><small>{{ isFirm ? 'Law firm workspace' : 'Network operations' }}</small></div>
        </div>
        <template v-for="g in nav" :key="g.label">
          <div class="lp-glabel">{{ g.label }}</div>
          <button v-for="it in g.items" :key="it.k" class="lp-nav" :class="{ on: page === it.k }" @click="go(it.k)"><HhIcon :name="it.i" :size="17" />{{ it.t }}</button>
        </template>
        <p class="lp-side-note">{{ isFirm ? 'Private case notes stay in your firm\'s own system.' : 'Real records only. Every change is kept in the access log.' }}</p>
      </aside>

      <main class="lp-main">
        <div class="lp-head">
          <div>
            <div class="lp-kicker">{{ isFirm ? 'Attorney portal' : 'HushHawk' }} <i>/</i> {{ isFirm ? (page === 'overview' ? 'Practice overview' : (data?.firm?.name || '')) : 'Administration' }}</div>
            <h1>{{ title }}</h1>
          </div>
          <div class="lp-actions">
            <button class="lp-btn" @click="load"><HhIcon name="refresh" :size="16" /> Refresh</button>
            <button v-if="page === 'letters'" class="lp-primary" @click="openLetter('Correspondence.pdf')"><HhIcon name="arrowUpRight" :size="16" /> All four letters</button>
            <button v-if="page === 'overview' || page === 'performance'" class="lp-btn" @click="report"><HhIcon name="barChart" :size="16" /> Monthly report</button>
            <button v-if="!isFirm && page !== 'letters'" class="lp-primary" :disabled="!firms.length" :title="firms.length ? '' : 'Add a partner firm first'" @click="openInquiry"><HhIcon name="phone" :size="16" /> New inquiry</button>
            <button v-else-if="isFirm" class="lp-primary" @click="go('leads')"><HhIcon name="file" :size="16" /> Open inbox</button>
          </div>
        </div>

        <p v-if="err" class="lp-err">{{ err }}</p>
        <p v-if="!data && !err" class="lp-muted">Loading…</p>

        <template v-if="data">
          <!-- ===================== ADMIN ===================== -->
          <template v-if="!isFirm">
            <div v-if="page === 'overview'">
              <div class="lp-stats">
                <button class="lp-stat" @click="mailTab = 'mail'; go('mail')"><span>Branded mailers <HhIcon name="mail" :size="16" /></span><b>{{ data.reach.mail }}</b><small>{{ data.reach.addresses }} addresses · {{ data.reach.delivered }} delivered</small></button>
                <button class="lp-stat" @click="mailTab = 'calls'; go('mail')"><span>Calls to HushHawk <HhIcon name="phone" :size="16" /></span><b>{{ data.reach.calls }}</b><small>Dedicated campaign lines</small></button>
                <button class="lp-stat" @click="mailTab = 'calls'; go('mail')"><span>Asked for a firm <HhIcon name="scale" :size="16" /></span><b>{{ data.reach.asked }}</b><small>{{ data.reach.sent }} referred after asking</small></button>
                <button class="lp-stat good" @click="deskFilter = 'sent'; go('desk')"><span>Referrals · all sources <HhIcon name="file" :size="16" /></span><b>{{ sentCount }}</b><small>{{ ackCount }} acknowledged · {{ closedCount }} closed</small></button>
              </div>
              <div class="lp-grid2 lp-home">
                <section class="lp-card flush">
                  <h2 class="pad"><HhIcon name="calendarCheck" :size="17" /> What to work first <button class="lp-link" @click="openQueue">View all ({{ work.length }}) ›</button></h2>
                  <p v-if="!work.length" class="lp-muted sm pad">All caught up. No pending actions.</p>
                  <button v-for="w in work.slice(0, 4)" :key="w.id" class="lp-work" @click="openWork(w)"><i class="dot" :class="w.tone"></i><span><b>{{ w.name }}</b><small>{{ w.owner }}</small></span><span>{{ w.action }}</span><em :class="w.tone">{{ w.tag }}</em><span class="arr">›</span></button>
                </section>
                <section class="lp-card">
                  <h2><HhIcon name="trendingUp" :size="17" /> All inquiries and referrals <span class="lp-legend"><i class="a"></i>Inquiries <i class="b"></i>Delivered</span></h2>
                  <svg class="lp-chart" viewBox="0 0 600 190" role="img" :aria-label="'Inquiries and delivered referrals by month'" v-html="chart(data.series)"></svg>
                </section>
              </div>
              <div class="lp-grid2 lp-home">
                <section class="lp-card flush">
                  <h2 class="pad"><HhIcon name="landmark" :size="17" /> Partner firms <button class="lp-link" :disabled="!firms.length" @click="openCompare">Compare firms ›</button></h2>
                  <div v-if="!firms.length" class="lp-empty sm"><b>No partner firms yet.</b><p>Add each law firm once it agrees to work with Elite Homes. Its leads, logins and campaign line live under that firm.</p><button class="lp-primary" @click="go('firms'); editFirm(null)"><HhIcon name="plus" :size="15" /> Add a firm</button></div>
                  <table v-else class="lp-table">
                    <thead><tr><th>Firm</th><th>Mailers</th><th>Calls</th><th>Asked</th><th>Sent¹</th><th>Closed²</th></tr></thead>
                    <tbody><tr v-for="f in firms" :key="f.id"><td><span class="lp-mono sm">{{ f.initials }}</span><b>{{ f.name }}</b><small>{{ f.campaignLine || f.phone || 'No campaign line yet' }}<template v-if="f.status !== 'Active'"> · Paused</template><template v-else-if="!f.available"> · Not taking referrals</template></small></td><td>{{ f.reach.mail }}</td><td>{{ f.reach.calls }}</td><td>{{ f.reach.asked }}</td><td>{{ f.reach.sent }}</td><td>{{ f.closed }}</td></tr></tbody>
                  </table>
                  <div class="lp-foot"><span>¹ From requests　² All legal matters</span><button class="lp-link" @click="go('firms')">Manage firms ›</button></div>
                </section>
                <section class="lp-card">
                  <h2><HhIcon name="file" :size="17" /> Referral desk</h2>
                  <button class="lp-att" @click="deskFilter = 'screen'; go('desk')"><span class="ic gold"><HhIcon name="file" :size="16" /></span><span><b>Review intake</b><small>{{ count(l => l.state === -1 && l.legalOk && !l.hold) }} authorized · {{ count(l => l.state === -1 && l.hold && l.legalOk) }} need screening<template v-if="count(pending)"> · {{ count(pending) }} need a permission check</template></small></span><em class="gold">{{ count(l => l.state === -1 && (l.legalOk || pending(l))) }}</em></button>
                  <button class="lp-att" @click="deskFilter = 'sent'; go('desk')"><span class="ic blue"><HhIcon name="clock" :size="16" /></span><span><b>Awaiting acknowledgment</b><small>Delivered to a firm inbox</small></span><em>{{ count(l => l.state === 0) }}</em></button>
                  <button class="lp-att" @click="go('followups')"><span class="ic red"><HhIcon name="bell" :size="16" /></span><span><b>Overdue follow-ups</b><small>Assigned team needs to respond</small></span><em class="red">{{ count(l => l.due !== null && l.due < 0) }}</em></button>
                </section>
              </div>
              <p class="lp-note">{{ monthLabel }} · Real records. Calls include repeats. Requests count distinct callers per firm. Elite purchases and completed legal matters are counted separately.</p>
            </div>

            <div v-else-if="page === 'desk'" class="lp-split">
              <section class="lp-card flush">
                <div class="lp-tools"><input v-model="q" class="lp-in" placeholder="Name, phone or HH number" aria-label="Search referrals" />
                  <select v-model="deskFilter" class="lp-in" aria-label="Filter referrals"><option value="all">All records</option><option value="screen">At HushHawk</option><option value="sent">Sent to a firm</option><option value="elite">Elite only</option><option value="withdrawn">Withdrawn</option></select></div>
                <div v-if="!deskList.length" class="lp-empty sm"><b>{{ data.leads.length ? 'Nothing in this view.' : 'No inquiries yet.' }}</b><p v-if="!data.leads.length">Use New inquiry when a homeowner calls a campaign line, writes to a firm's intake address or fills a QR form.</p></div>
                <button v-for="l in deskList" :key="l.id" class="lp-row" :class="{ on: sel && sel.id === l.id }" @click="selId = l.id">
                  <span><b>{{ l.name }}</b><small>{{ l.ref }} · {{ l.source }}</small></span>
                  <span><small>{{ l.firm || 'Elite only' }}</small></span>
                  <em class="lp-chip" :class="stateClass(l)">{{ stateName(l) }}</em>
                </button>
              </section>
              <section v-if="sel" class="lp-card">
                <h2>{{ sel.name }} <span class="lp-muted">{{ sel.ref }}</span></h2>
                <div class="lp-kv">
                  <span>Phone</span><b>{{ sel.phone || '—' }}</b><span>Email</span><b>{{ sel.email || '—' }}</b>
                  <span>Source</span><b>{{ sel.source }}</b><span>Topic</span><b>{{ sel.topic || '—' }}</b>
                  <span>Callback</span><b>{{ sel.callbackPref || '—' }}</b><span>Named firm</span><b>{{ sel.firm || 'None (Elite only)' }}</b>
                  <span>Property</span><b>{{ sel.linked ? (sel.propertyAddress || 'Linked') : '—' }}</b><span>Status</span><b>{{ stateName(sel) }}</b>
                </div>
                <div class="lp-perms">
                  <span :class="{ yes: sel.legalOk }"><HhIcon :name="sel.legalOk ? 'checkCircle' : 'x'" :size="14" /> Callback from the named firm</span>
                  <span :class="{ yes: sel.eliteOk }"><HhIcon :name="sel.eliteOk ? 'checkCircle' : 'x'" :size="14" /> Elite purchase contact</span>
                  <span :class="{ yes: sel.shareClosing }"><HhIcon :name="sel.shareClosing ? 'checkCircle' : 'x'" :size="14" /> Closing updates to the firm</span>
                </div>
                <div v-if="sel.note" class="lp-quote"><small>Screening note (HushHawk only)</small>{{ sel.note }}</div>
                <div v-if="sel.firmNote" class="lp-quote firm"><small>Note for the firm (the firm sees this)</small>{{ sel.firmNote }}</div>
                <div class="lp-do">
                  <template v-if="pending(sel)">
                    <p class="lp-muted sm">This came in automatically on {{ sel.firm }}'s {{ sel.source === 'Email' ? 'intake email' : 'campaign line' }}. Call or write back, then record what the homeowner asked for. The firm sees nothing until it is screened and sent.</p>
                    <div class="lp-inline"><input v-model="form.cName" class="lp-in" maxlength="120" placeholder="Homeowner name (if different)" />
                      <select v-model="form.cTopic" class="lp-in" aria-label="Topic"><option value="">Topic not given</option><option v-for="t in data.options.topics" :key="t">{{ t }}</option></select>
                      <select v-model="form.cPref" class="lp-in" aria-label="Best time"><option value="">Best time not given</option><option v-for="t in data.options.callback" :key="t">{{ t }}</option></select></div>
                    <label class="lp-check"><input v-model="form.cLegal" type="checkbox" /> A callback from {{ sel.firm }}</label>
                    <label class="lp-check"><input v-model="form.cElite" type="checkbox" /> A conversation with Elite Homes about selling</label>
                    <label class="lp-check"><input v-model="form.cShare" type="checkbox" :disabled="!form.cLegal" /> The firm may follow closing milestones</label>
                    <label class="lp-check strong"><input v-model="form.cOk" type="checkbox" /> The homeowner gave this permission</label>
                    <button class="lp-primary" :disabled="busy || !form.cOk || (!form.cLegal && !form.cElite)" @click="act('confirm', { legalOk: form.cLegal, eliteOk: form.cElite, shareClosing: form.cLegal && form.cShare, confirmed: form.cOk, name: form.cName, topic: form.cTopic, callbackPref: form.cPref })"><HhIcon name="checkSquare" :size="15" /> Save permission</button>
                  </template>
                  <template v-if="sel.state === -1 && sel.legalOk && sel.hold">
                    <textarea v-model="form.note" class="lp-in" maxlength="180" rows="2" placeholder="Screening note, kept at HushHawk (no legal facts)"></textarea>
                    <button class="lp-primary" :disabled="busy" @click="act('qualify', { note: form.note })"><HhIcon name="checkSquare" :size="15" /> Screening complete</button>
                  </template>
                  <button v-if="sel.state === -1 && sel.legalOk && !sel.hold" class="lp-primary" :disabled="busy" @click="confirmSend"><HhIcon name="send" :size="15" /> Send to {{ sel.firm }}</button>
                  <p v-if="sel.state === -1 && !sel.legalOk && !pending(sel)" class="lp-muted sm">Purchase inquiry only: it stays with Elite and cannot be sent to a firm.</p>
                  <div v-if="sel.legalOk && sel.state !== -2" class="lp-inline">
                    <textarea v-model="form.firmNote" class="lp-in" maxlength="600" rows="2" placeholder="Note for the firm: what the homeowner needs and when to call. The firm sees this. No offers or property details."></textarea>
                    <button class="lp-btn" :disabled="busy || form.firmNote === (sel.firmNote || '')" @click="act('firmnote', { note: form.firmNote })">{{ sel.firmNote ? 'Update note' : 'Save note' }}</button>
                  </div>
                  <template v-if="sel.shareClosing && sel.legalOk && !sel.linked">
                    <div class="lp-inline"><input v-model="propQ" class="lp-in" placeholder="Find the property by street or parcel" @keyup.enter="findProp" /><button class="lp-btn" @click="findProp"><HhIcon name="search" :size="15" /> Find</button></div>
                    <button v-for="p in props" :key="p.property_id" class="lp-row slim" @click="confirmLink(p)"><span><b>{{ p.address_line1 || 'No street' }}</b><small>{{ [p.city, p.county_name].filter(Boolean).join(' · ') }} · {{ p.parcel_raw }}</small></span><em class="lp-chip">Verify and link</em></button>
                  </template>
                  <div v-if="sel.linked && sel.shareClosing && sel.legalOk && sel.state >= 0" class="lp-inline">
                    <select v-model="form.elite" class="lp-in" aria-label="Closing status"><option value="">Post a closing status…</option><option v-for="c in data.options.closing" :key="c" :value="c">{{ c }}</option></select>
                    <button class="lp-btn" :disabled="!form.elite || busy" @click="act('elite', { value: form.elite })">Post</button>
                  </div>
                  <div class="lp-row-btns">
                    <button v-if="sel.legalOk || sel.state !== -1" class="lp-btn" @click="openReceipt(sel)"><HhIcon name="file" :size="15" /> Receipt</button>
                    <button v-if="sel.shareClosing" class="lp-btn" :disabled="busy" @click="ask('Stop closing updates for ' + sel.name + '? The firm keeps the referral but loses all closing history.', () => act('unshare'))"><HhIcon name="eye" :size="15" /> Stop closing updates</button>
                    <button v-if="sel.state !== -2" class="lp-btn danger" :disabled="busy" @click="ask('Withdraw ' + sel.ref + '? The firm loses the whole referral on its next refresh. Copies it already saved cannot be recalled.', () => act('withdraw'))"><HhIcon name="lock" :size="15" /> Withdraw referral</button>
                  </div>
                </div>
                <h3>History</h3>
                <ol class="lp-hist"><li v-for="(e, i) in sel.events.slice().reverse()" :key="i"><b>{{ e.title }}</b><small>{{ e.actor }}{{ e.by ? ' · ' + e.by : '' }} · {{ when(e.at) }}</small></li></ol>
              </section>
              <section v-else class="lp-card lp-empty sm"><b>Select a record</b><p>Check the named firm and the homeowner's permission before sending.</p></section>
            </div>

            <div v-else-if="page === 'followups'">
              <section class="lp-card flush">
                <div v-if="!followups.length" class="lp-empty sm"><b>No open follow-ups.</b><p>Firms schedule their own follow-ups after they acknowledge a referral.</p></div>
                <table v-else class="lp-table"><thead><tr><th>Homeowner</th><th>Firm</th><th>Task</th><th>Assigned</th><th>Due</th></tr></thead>
                  <tbody><tr v-for="l in followups" :key="l.id"><td><b>{{ l.name }}</b><small>{{ l.ref }}</small></td><td>{{ l.firm }}</td><td>{{ l.task }}</td><td>{{ l.owner }}</td><td><em :class="dueClass(l.due)">{{ dueText(l.due) }}</em></td></tr></tbody></table>
              </section>
            </div>

            <div v-else-if="page === 'links'">
              <section class="lp-card flush">
                <div v-if="!linkList.length" class="lp-empty sm"><b>No referrals with closing updates.</b><p>A property is linked only when the homeowner agreed that the firm may follow the closing. The firm never sees the address or property ID.</p></div>
                <table v-else class="lp-table"><thead><tr><th>Homeowner</th><th>Firm</th><th>Property</th><th>Closing updates</th><th></th></tr></thead>
                  <tbody><tr v-for="l in linkList" :key="l.id"><td><b>{{ l.name }}</b><small>{{ l.ref }}</small></td><td>{{ l.firm }}</td><td>{{ l.linked ? (l.propertyAddress || 'Linked') : 'Not linked yet' }}</td><td>{{ l.shareClosing ? 'Shared' : 'Stopped' }}</td><td><button class="lp-link" @click="selId = l.id; go('desk')">Open ›</button></td></tr></tbody></table>
              </section>
            </div>

            <div v-else-if="page === 'firms'">
              <section class="lp-card">
                <h2><HhIcon name="landmark" :size="17" /> {{ firmForm.id ? 'Edit ' + firmForm.name : 'Add a partner firm' }}</h2>
                <div class="lp-form">
                  <label>Firm name<input v-model="firmForm.name" class="lp-in" maxlength="120" /></label>
                  <label>Contact person<input v-model="firmForm.contactName" class="lp-in" maxlength="120" /></label>
                  <label>Office phone<input v-model="firmForm.phone" class="lp-in" maxlength="40" /></label>
                  <label>Office email<input v-model="firmForm.email" class="lp-in" maxlength="254" /></label>
                  <label>Campaign line (rings at HushHawk)<input v-model="firmForm.campaignLine" class="lp-in" maxlength="40" placeholder="Dedicated number on this firm's mail" /></label>
                  <label>Intake email (arrives at HushHawk)<input v-model="firmForm.intakeEmail" class="lp-in" maxlength="254" placeholder="Dedicated address on this firm's mail" /></label>
                </div>
                <div class="lp-row-btns"><button class="lp-primary" :disabled="busy || !firmForm.name" @click="saveFirm"><HhIcon name="save" :size="15" /> {{ firmForm.id ? 'Save changes' : 'Add firm' }}</button><button v-if="firmForm.id" class="lp-btn" @click="editFirm(null)">Cancel</button></div>
              </section>
              <section v-for="f in firms" :key="f.id" class="lp-card">
                <h2><span class="lp-mono sm">{{ f.initials }}</span>{{ f.name }} <em class="lp-chip" :class="{ off: f.status !== 'Active' }">{{ f.status }}</em><button class="lp-link" @click="editFirm(f)">Edit ›</button></h2>
                <div class="lp-kv"><span>Contact</span><b>{{ f.contactName || '—' }}</b><span>Office</span><b>{{ [f.phone, f.email].filter(Boolean).join(' · ') || '—' }}</b><span>Campaign line</span><b>{{ f.campaignLine || '—' }}</b><span>Intake email</span><b>{{ f.intakeEmail || '—' }}</b></div>
                <div class="lp-row-btns">
                  <button v-if="f.status === 'Active'" class="lp-btn" :disabled="busy" @click="ask('Pause ' + f.name + '? Its logins are signed out and blocked, and no new referrals can be sent.', () => firmAccess(f, 'pause'))"><HhIcon name="lock" :size="15" /> Pause access</button>
                  <button v-else class="lp-btn" :disabled="busy" @click="firmAccess(f, 'resume')"><HhIcon name="key" :size="15" /> Restore access</button>
                  <button class="lp-btn" :disabled="busy" @click="firmAccess(f, 'end-sessions')"><HhIcon name="logout" :size="15" /> End sessions</button>
                </div>
                <h3>Firm logins</h3>
                <p v-if="!f.logins.length" class="lp-muted sm">No login yet. Each login sees only {{ f.name }}'s referrals.</p>
                <div v-for="u in f.logins" :key="u.id" class="lp-login"><span><b>{{ u.name }}</b><small>{{ u.email }} · {{ u.active ? 'On' : 'Off' }} · {{ u.lastLoginAt ? 'last in ' + when(u.lastLoginAt) : 'never signed in' }}</small></span>
                  <button class="lp-btn sm" :disabled="busy" @click="ask('Make a new password for ' + u.email + '? Their current password stops working.', () => loginOp(f, u, 'reset'))">New password</button>
                  <button class="lp-btn sm" :disabled="busy" @click="loginOp(f, u, u.active ? 'disable' : 'enable')">{{ u.active ? 'Turn off' : 'Turn on' }}</button></div>
                <div class="lp-inline"><input v-model="loginForm[f.id + 'n']" class="lp-in" placeholder="Person's name" maxlength="120" /><input v-model="loginForm[f.id + 'e']" class="lp-in" placeholder="Their work email" maxlength="254" /><button class="lp-btn" :disabled="busy || !loginForm[f.id + 'n'] || !loginForm[f.id + 'e']" @click="createLogin(f)"><HhIcon name="userPlus" :size="15" /> Create login</button></div>
              </section>
            </div>

            <div v-else-if="page === 'mail'">
              <div class="lp-tabs"><button :class="{ on: mailTab === 'mail' }" @click="mailTab = 'mail'">Mail by address</button><button :class="{ on: mailTab === 'calls' }" @click="mailTab = 'calls'">Incoming calls</button>
                <select v-model="firmFilter" class="lp-in" aria-label="Firm"><option value="">All firms</option><option v-for="f in firms" :key="f.id" :value="f.id">{{ f.name }}</option></select></div>
              <div class="lp-strip"><b class="gold">Outreach to date</b><span><b>{{ fReach.mail }}</b> mailers</span><span><b>{{ fReach.delivered }}</b> delivered</span><span><b>{{ fReach.calls }}</b> calls</span><span><b>{{ fReach.asked }}</b> asked for firm</span><span><b>{{ fReach.sent }}</b> referred from requests</span></div>
              <section v-if="mailTab === 'mail'" class="lp-card flush">
                <h2 class="pad"><HhIcon name="mail" :size="17" /> Branded mail by destination <input v-model="q" class="lp-in narrow" placeholder="Street, ZIP or city" aria-label="Search addresses" /></h2>
                <div class="lp-inline pad"><select v-model="mailForm.firmId" class="lp-in" aria-label="Firm"><option value="">Firm…</option><option v-for="f in firms" :key="f.id" :value="f.id" :disabled="!f.allowMail">{{ f.name }}{{ f.allowMail ? '' : ' (name on mail not approved)' }}</option></select>
                  <input v-model="mailForm.address" class="lp-in" placeholder="Mailing address with unit" maxlength="200" /><select v-model="mailForm.creative" class="lp-in" aria-label="Piece"><option v-for="c in data.options.creatives" :key="c">{{ c }}</option></select>
                  <input v-model="mailForm.sentOn" type="date" class="lp-in" aria-label="Sent on" /><button class="lp-btn" :disabled="busy || !mailForm.firmId || !mailForm.address || !mailForm.sentOn" @click="addMail"><HhIcon name="plus" :size="15" /> Record piece</button></div>
                <div v-if="!mailRows.length" class="lp-empty sm"><b>No branded mail recorded yet.</b><p>Record one row per envelope from the print manifest. A firm's name goes on mail only after it approves it in its contact routes.</p></div>
                <table v-else class="lp-table"><thead><tr><th>Mailing address</th><th>Firm featured</th><th>Piece</th><th>Sent</th><th>Status</th></tr></thead>
                  <tbody><tr v-for="p in mailRows" :key="p.id"><td><b>{{ p.address }}</b><small>{{ p.ref }}</small></td><td>{{ p.firm }}</td><td>{{ p.creative }}</td><td>{{ day(p.sentOn) }}</td><td><select :value="p.status" class="lp-in slim" aria-label="Status" @change="mailStatus(p, $event.target.value)"><option v-for="s in ['Sent', 'In transit', 'Delivered', 'Returned']" :key="s">{{ s }}</option></select></td></tr></tbody></table>
              </section>
              <section v-else class="lp-card flush">
                <div class="lp-inline pad"><select v-model="callForm.firmId" class="lp-in" aria-label="Firm line called"><option value="">Line called…</option><option v-for="f in firms" :key="f.id" :value="f.id">{{ f.name }}</option></select>
                  <input v-model="callForm.caller" class="lp-in" placeholder="Caller's number" maxlength="40" /><label class="lp-check"><input v-model="callForm.asked" type="checkbox" /> Asked for the firm</label>
                  <button class="lp-btn" :disabled="busy || !callForm.firmId || !callForm.caller" @click="logCall"><HhIcon name="phone" :size="15" /> Log call</button></div>
                <p class="lp-muted sm pad">A logged call counts in the totals only. It never sends a record to a firm; use New inquiry once the caller gives permission.</p>
                <div v-if="!callRows.length" class="lp-empty sm"><b>No calls logged yet.</b></div>
                <table v-else class="lp-table"><thead><tr><th>Caller</th><th>Line</th><th>Asked for firm</th><th>Record</th><th>When</th></tr></thead>
                  <tbody><tr v-for="c in callRows" :key="c.id"><td><b>{{ c.caller }}</b></td><td>{{ c.firm }}</td><td>{{ c.asked ? 'Yes' : 'No' }}</td><td>{{ c.leadRef || '—' }}</td><td>{{ when(c.at) }}</td></tr></tbody></table>
              </section>
            </div>

            <div v-else-if="page === 'routing'">
              <div v-if="!firms.length" class="lp-empty"><b>No partner firms yet.</b><p>Each firm gets its own campaign line and intake email. Both reach HushHawk first, so the firm only hears from homeowners who are ready.</p></div>
              <div class="lp-grid2">
                <section v-for="f in firms" :key="f.id" class="lp-card">
                  <h2><span class="lp-mono sm">{{ f.initials }}</span>{{ f.name }}</h2>
                  <div class="lp-kv"><span>Campaign line</span><b>{{ f.campaignLine || 'Not set' }}</b><span>Intake email</span><b>{{ f.intakeEmail || 'Not set' }}</b><span>Route</span><b>HushHawk screens first · no direct transfer</b><span>Name on mail</span><b>{{ f.allowMail ? 'Approved by the firm' : 'Not approved' }}</b><span>Name on email</span><b>{{ f.allowEmail ? 'Approved by the firm' : 'Not approved' }}</b></div>
                  <label class="lp-check"><input type="checkbox" :checked="f.available" :disabled="busy" @change="setAvailable(f, $event.target.checked)" /> Taking new referrals</label>
                </section>
              </div>
              <p class="lp-note">Calls and texts to a firm's campaign line, and emails to its intake address, become inquiries automatically (marked Check permission). They stay at HushHawk until someone records what the homeowner asked for, screens them and sends them. Only the firm can approve its name on mail and email. Before a real campaign goes out, the firm's written approval of the final piece and an ethics review are still needed.</p>
            </div>

            <div v-else-if="page === 'performance'"><section class="lp-card flush"><table class="lp-table"><thead><tr><th>Firm</th><th>Sent</th><th>Acknowledged</th><th>Retained</th><th>Closed matters</th><th>Elite purchases</th></tr></thead>
              <tbody><tr v-for="f in firms" :key="f.id"><td><b>{{ f.name }}</b></td><td>{{ f.sent }}</td><td>{{ f.confirmed }}</td><td>{{ f.retained }}</td><td>{{ f.closed }}</td><td>{{ elitePurchases(f.id) }}</td></tr>
                <tr v-if="!firms.length"><td colspan="6" class="lp-muted">No partner firms yet.</td></tr></tbody></table></section>
              <section class="lp-card"><h2><HhIcon name="trendingUp" :size="17" /> By month <span class="lp-legend"><i class="a"></i>Inquiries <i class="b"></i>Delivered</span></h2><svg class="lp-chart" viewBox="0 0 600 190" role="img" aria-label="Inquiries and delivered referrals by month" v-html="chart(data.series)"></svg></section>
              <p class="lp-note">Completed legal matters and Elite home purchases are different outcomes and are never added together.</p></div>

            <div v-else-if="page === 'letters'" class="lp-studio">
              <div class="lp-stack">
                <section class="lp-card flush">
                  <h2 class="pad"><HhIcon name="file" :size="17" /> Sample letters</h2>
                  <button v-for="(L, i) in LETTERS" :key="i" class="lp-pick" :class="{ on: letter === i }" :aria-pressed="letter === i" @click="pickLetter(i)"><img :src="blobs['Proof' + i + '.png'] || ''" alt="" /><span><b>{{ L.subject }}</b><small>{{ L.sender }}</small></span><span class="arr">›</span></button>
                </section>
                <section class="lp-card">
                  <h2><HhIcon name="checkCircle" :size="17" /> Before sending</h2>
                  <b>{{ LETTERS[letter].sign }}</b>
                  <p class="lp-studio-use">{{ LETTERS[letter].note }}</p>
                  <p class="lp-muted sm">Samples only. Confirm the sender, the homeowner's permission and approved wording before use. No mailing is triggered here.</p>
                </section>
              </div>
              <section class="lp-card">
                <h2><HhIcon name="mail" :size="17" /> Letter preview <span class="lp-row-btns"><button class="lp-btn" @click="openLetter('Letter' + letter + '.pdf')"><HhIcon name="arrowUpRight" :size="15" /> Open PDF</button><button class="lp-btn" @click="downloadLetter(letter)"><HhIcon name="download" :size="15" /> Download</button></span></h2>
                <button class="lp-paper" :aria-label="'Open ' + LETTERS[letter].subject + ' as a PDF'" @click="openLetter('Letter' + letter + '.pdf')"><img v-if="blobs['Proof' + letter + '.png']" :src="blobs['Proof' + letter + '.png']" :alt="LETTERS[letter].subject + ' from ' + LETTERS[letter].sender" /><span v-else class="lp-muted">{{ letterErr || 'Loading the preview…' }}</span></button>
              </section>
            </div>

            <div v-else-if="page === 'log'"><section class="lp-card flush"><div v-if="!data.activity.length" class="lp-empty sm"><b>No activity yet.</b></div>
              <table v-else class="lp-table"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Firm</th></tr></thead><tbody><tr v-for="(a, i) in data.activity" :key="i"><td>{{ when(a.at) }}</td><td>{{ a.actor }}</td><td>{{ a.action }}</td><td>{{ a.firm || '—' }}</td></tr></tbody></table></section></div>

            <div v-else-if="page === 'privacy'" class="lp-grid2">
              <section class="lp-card"><h2><HhIcon name="shield" :size="17" /> What a firm can see</h2><ul class="lp-list"><li>Only referrals sent to that firm, after the homeowner asked for its callback</li><li>Name, phone, email, source and preferred callback time</li><li>Its own follow-ups and the referral's stages</li><li>Closing milestones, only while the homeowner allows closing updates</li><li>Its own outreach totals</li></ul></section>
              <section class="lp-card"><h2><HhIcon name="lock" :size="17" /> What a firm never sees</h2><ul class="lp-list"><li>Addresses, parcel or property IDs</li><li>HushHawk's screening notes, offers, inspections or financial terms</li><li>Any other firm's referrals, totals or logins</li><li>Purchase-only inquiries for Elite</li><li>Anything after a referral is withdrawn</li></ul>
                <p class="lp-muted sm">Legal advice and confidential matter notes belong in the firm's own system, not in HushHawk.</p></section>
            </div>
          </template>

          <!-- ===================== FIRM PORTAL ===================== -->
          <template v-else>
            <div v-if="page === 'overview'">
              <div class="lp-stats">
                <button class="lp-stat" @click="leadFilter = 'all'; go('leads')"><span>Assigned leads <HhIcon name="file" :size="16" /></span><b>{{ data.leads.length }}</b><small>{{ count(l => l.state === 0) }} awaiting review</small></button>
                <button class="lp-stat" @click="go('followups')"><span>Follow-ups <HhIcon name="calendarCheck" :size="16" /></span><b>{{ followups.length }}</b><small>{{ count(l => l.due === 0) }} due today · {{ count(l => l.due !== null && l.due < 0) }} overdue</small></button>
                <div class="lp-stat"><span>Retained clients <HhIcon name="scale" :size="16" /></span><b>{{ count(l => l.state === 3 || l.state === 4) }}</b><small>{{ pct(count(l => l.state === 3 || l.state === 4), data.leads.length) }} of referrals</small></div>
                <div class="lp-stat good"><span>Closed matters <HhIcon name="shield" :size="16" /></span><b>{{ count(l => l.state === 4) }}</b><small>Legal matters completed</small></div>
              </div>
              <div class="lp-grid2 lp-home">
                <section class="lp-card flush">
                  <h2 class="pad"><HhIcon name="calendarCheck" :size="17" /> What to work first <button class="lp-link" @click="openQueue">View all ({{ work.length }}) ›</button></h2>
                  <p v-if="!work.length" class="lp-muted sm pad">All caught up. No pending actions.</p>
                  <button v-for="w in work.slice(0, 4)" :key="w.id" class="lp-work" @click="openWork(w)"><i class="dot" :class="w.tone"></i><span><b>{{ w.name }}</b><small>{{ w.owner }}</small></span><span>{{ w.action }}</span><em :class="w.tone">{{ w.tag }}</em><span class="arr">›</span></button>
                </section>
                <section class="lp-card"><h2><HhIcon name="trendingUp" :size="17" /> Referral performance <span class="lp-legend"><i class="a"></i>Referrals <i class="b"></i>Retained</span></h2><svg class="lp-chart" viewBox="0 0 600 190" role="img" aria-label="Referrals and retained clients by month" v-html="chart(data.series)"></svg></section>
              </div>
              <div class="lp-grid2 lp-home">
                <section class="lp-card flush"><h2 class="pad"><HhIcon name="scale" :size="17" /> Closing status <button class="lp-link" @click="go('closings')">View all ›</button></h2>
                  <p v-if="!closings.length" class="lp-muted sm pad">No closing updates shared with your firm.</p>
                  <button v-for="l in closings.slice(0, 4)" :key="l.id" class="lp-row" @click="selId = l.id; go('closings')"><span><b>{{ l.name }}</b><small>{{ l.ref }}</small></span><em class="gold">{{ lastClosing(l) || 'No status yet' }}</em></button></section>
                <section class="lp-card"><h2><HhIcon name="file" :size="17" /> My inbox</h2>
                  <button class="lp-att" @click="leadFilter = 'overdue'; go('leads')"><span class="ic red"><HhIcon name="bell" :size="16" /></span><span><b>Overdue callbacks</b><small>Review missed deadlines</small></span><em class="red">{{ count(l => l.due !== null && l.due < 0) }}</em></button>
                  <button class="lp-att" @click="leadFilter = 'today'; go('leads')"><span class="ic gold"><HhIcon name="calendarCheck" :size="16" /></span><span><b>Today's tasks</b><small>Assigned to your practice</small></span><em class="gold">{{ count(l => l.due === 0) }}</em></button>
                  <button class="lp-att" @click="leadFilter = 'new'; go('leads')"><span class="ic blue"><HhIcon name="file" :size="16" /></span><span><b>New referrals</b><small>Accept, flag or decline</small></span><em>{{ count(l => l.state === 0) }}</em></button></section>
              </div>
              <div class="lp-strip"><b class="gold">{{ monthName }} outreach</b><span><b>{{ data.reach.mail }}</b> mailers</span><span><b>{{ data.reach.delivered }}</b> delivered</span><span><b>{{ data.reach.calls }}</b> calls</span><span><b>{{ data.reach.asked }}</b> asked for firm</span><span><b>{{ data.reach.sent }}</b> referred from requests</span></div>
              <p class="lp-note">{{ monthLabel }} · Private case notes stay in your firm's own system.</p>
            </div>

            <div v-else-if="page === 'leads' || page === 'closings'" class="lp-split">
              <section class="lp-card flush">
                <div class="lp-tools"><input v-model="q" class="lp-in" placeholder="Name or referral ID" aria-label="Search records" />
                  <select v-if="page === 'leads'" v-model="leadFilter" class="lp-in" aria-label="Filter leads"><option value="all">All records</option><option value="new">New referrals</option><option value="overdue">Overdue</option><option value="today">Due today</option><option value="open">Open tasks</option><option value="retained">Retained</option><option value="closed">Closed</option><option value="other">Other referrals</option></select></div>
                <div v-if="!firmList.length" class="lp-empty sm"><b>{{ data.leads.length ? 'Nothing in this view.' : 'No referrals yet.' }}</b><p v-if="!data.leads.length">Referrals appear here when a homeowner asks HushHawk for a callback from your firm.</p></div>
                <button v-for="l in firmList" :key="l.id" class="lp-row" :class="{ on: sel && sel.id === l.id }" @click="selId = l.id">
                  <span><b>{{ l.name }}</b><small>{{ l.ref }} · {{ l.source }}</small></span>
                  <span v-if="page === 'leads'"><em v-if="l.due !== null" :class="dueClass(l.due)">{{ dueText(l.due) }}</em><small>{{ l.owner }}</small></span>
                  <em class="lp-chip" :class="stateClass(l)">{{ page === 'closings' ? (lastClosing(l) || 'No status yet') : stateName(l) }}</em>
                </button>
              </section>
              <section v-if="sel" class="lp-card">
                <h2>{{ sel.name }} <span class="lp-muted">{{ sel.ref }}</span></h2>
                <div class="lp-kv"><span>Phone</span><b>{{ sel.phone || '—' }}</b><span>Email</span><b>{{ sel.email || '—' }}</b><span>Source</span><b>{{ sel.source }}</b><span>Best time</span><b>{{ sel.callbackPref || '—' }}</b><span>Stage</span><b>{{ stateName(sel) }}</b><span>Follow-up</span><b>{{ sel.due !== null ? sel.task + ' · ' + dueText(sel.due) + ' · ' + sel.owner : 'None open' }}</b></div>
                <div v-if="sel.firmNote" class="lp-quote firm"><small>Note from HushHawk</small>{{ sel.firmNote }}</div>
                <div class="lp-do">
                  <div class="lp-row-btns">
                    <button v-for="n in NEXT[sel.state] || []" :key="n" class="lp-btn" :class="{ primary: n < 5, danger: n === 6 }" :disabled="busy" @click="n >= 5 ? ask((n === 5 ? 'Flag a prior relationship with ' : 'Decline the referral for ') + sel.name + '?', () => act('stage', { value: n })) : act('stage', { value: n })">{{ STAGE_BTN[n] }}</button>
                  </div>
                  <template v-if="[1, 2, 3].includes(sel.state)">
                    <h3>Assign the next action</h3>
                    <div class="lp-inline"><select v-model="form.task" class="lp-in" aria-label="Task"><option v-for="t in data.options.tasks" :key="t">{{ t }}</option></select>
                      <select v-model.number="form.due" class="lp-in" aria-label="Due"><option :value="0">Today</option><option :value="1">Tomorrow</option><option :value="2">In 2 days</option><option :value="3">In 3 days</option><option :value="7">In a week</option><option :value="14">In 2 weeks</option></select>
                      <input v-model="form.owner" class="lp-in" placeholder="Assigned to (e.g. Intake desk)" maxlength="60" />
                      <button class="lp-btn" :disabled="busy || !form.owner" @click="act('task', { task: form.task, due: form.due, owner: form.owner })">Save</button></div>
                  </template>
                  <button v-if="sel.due !== null" class="lp-btn" :disabled="busy" @click="openResult(sel)"><HhIcon name="check" :size="15" /> Log result</button>
                  <div v-if="sel.closingEnabled && sel.state >= 1 && sel.state <= 3" class="lp-inline">
                    <select v-model="form.clear" class="lp-in" aria-label="Closing readiness"><option value="">Update closing readiness…</option><option v-for="c in data.options.closing" :key="c" :value="c">{{ c }}</option></select>
                    <button class="lp-btn" :disabled="!form.clear || busy" @click="act('clearance', { value: form.clear })">Update</button></div>
                  <p v-if="!sel.closingEnabled" class="lp-muted sm">Closing updates are not shared for this referral.</p>
                </div>
                <h3>History</h3>
                <ol class="lp-hist"><li v-for="(e, i) in sel.events.slice().reverse()" :key="i"><b>{{ e.title }}</b><small>{{ e.actor }} · {{ when(e.at) }}</small></li></ol>
              </section>
              <section v-else class="lp-card lp-empty sm"><b>Select a referral</b><p>Acknowledge new referrals so HushHawk knows your firm has them.</p></section>
            </div>

            <div v-else-if="page === 'followups'"><section class="lp-card flush"><div v-if="!followups.length" class="lp-empty sm"><b>No open follow-ups.</b></div>
              <table v-else class="lp-table"><thead><tr><th>Homeowner</th><th>Task</th><th>Assigned</th><th>Due</th><th></th></tr></thead>
                <tbody><tr v-for="l in followups" :key="l.id"><td><b>{{ l.name }}</b><small>{{ l.ref }}</small></td><td>{{ l.task }}</td><td>{{ l.owner }}</td><td><em :class="dueClass(l.due)">{{ dueText(l.due) }}</em></td><td><button class="lp-btn sm" :disabled="busy" @click="selId = l.id; act('done')">Complete</button></td></tr></tbody></table></section></div>

            <div v-else-if="page === 'outreach'">
              <div class="lp-stats"><div class="lp-stat"><span>Mailers <HhIcon name="mail" :size="16" /></span><b>{{ data.reach.mail }}</b><small>{{ data.reach.addresses }} addresses</small></div><div class="lp-stat"><span>Delivered <HhIcon name="check" :size="16" /></span><b>{{ data.reach.delivered }}</b><small>Carrier scans, not proof of reading</small></div><div class="lp-stat"><span>Calls <HhIcon name="phone" :size="16" /></span><b>{{ data.reach.calls }}</b><small>{{ data.reach.asked }} asked for your firm</small></div><div class="lp-stat good"><span>Referred <HhIcon name="file" :size="16" /></span><b>{{ data.reach.sent }}</b><small>From callers who asked for you</small></div></div>
              <p class="lp-note">Totals only. Mailing addresses and call records stay at HushHawk.</p></div>

            <div v-else-if="page === 'routes'"><section class="lp-card">
              <h2><HhIcon name="sliders" :size="17" /> My contact routes</h2>
              <div class="lp-kv"><span>Campaign line</span><b>{{ data.firm.campaignLine || 'Not set yet' }}</b><span>Intake email</span><b>{{ data.firm.intakeEmail || 'Not set yet' }}</b><span>Route</span><b>HushHawk answers first and sends only homeowners who ask for your firm</b></div>
              <label class="lp-check"><input type="checkbox" :checked="data.firm.available" :disabled="busy" @change="firmRoutes({ available: $event.target.checked })" /> Taking new referrals</label>
              <label class="lp-check"><input type="checkbox" :checked="data.firm.allowMail" :disabled="busy" @change="firmRoutes({ allowMail: $event.target.checked })" /> Elite Homes may put our firm's name on mail</label>
              <label class="lp-check"><input type="checkbox" :checked="data.firm.allowEmail" :disabled="busy" @change="firmRoutes({ allowEmail: $event.target.checked })" /> Elite Homes may put our firm's name on emails</label>
              <p class="lp-muted sm">{{ data.firm.permissionAt ? 'Last changed ' + when(data.firm.permissionAt) + '. ' : '' }}Each final letter, insert and email is still sent to your firm for written approval before it is mailed.</p></section></div>

            <div v-else-if="page === 'performance'"><section class="lp-card"><h2><HhIcon name="trendingUp" :size="17" /> By month <span class="lp-legend"><i class="a"></i>Referrals <i class="b"></i>Retained</span></h2><svg class="lp-chart" viewBox="0 0 600 190" role="img" aria-label="Referrals and retained clients by month" v-html="chart(data.series)"></svg></section>
              <div class="lp-stats"><div class="lp-stat"><span>Referrals</span><b>{{ data.leads.length }}</b></div><div class="lp-stat"><span>Acknowledged</span><b>{{ count(l => l.state >= 1 && l.state <= 4) }}</b></div><div class="lp-stat"><span>Retained</span><b>{{ count(l => l.state === 3 || l.state === 4) }}</b></div><div class="lp-stat good"><span>Closed matters</span><b>{{ count(l => l.state === 4) }}</b></div></div></div>

            <div v-else-if="page === 'log'"><section class="lp-card flush"><div v-if="!data.activity.length" class="lp-empty sm"><b>No activity yet.</b></div>
              <table v-else class="lp-table"><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody><tr v-for="(a, i) in data.activity" :key="i"><td>{{ when(a.at) }}</td><td>{{ a.actor }}</td><td>{{ a.action }}</td></tr></tbody></table></section></div>

            <div v-else-if="page === 'privacy'" class="lp-grid2">
              <section class="lp-card"><h2><HhIcon name="shield" :size="17" /> What HushHawk shares with you</h2><ul class="lp-list"><li>Homeowners who asked HushHawk for your firm's callback</li><li>Their name, phone, email, source and best time to call</li><li>Closing milestones, only while the homeowner allows it</li><li>Your firm's outreach totals</li></ul></section>
              <section class="lp-card"><h2><HhIcon name="lock" :size="17" /> What stays private</h2><ul class="lp-list"><li>Keep legal advice, conflict checks and matter notes in your own system</li><li>Addresses and property details stay at HushHawk</li><li>If a homeowner withdraws permission, the referral leaves your portal</li><li>Your login sees only your firm's records</li></ul></section>
            </div>
          </template>
        </template>
      </main>
    </div>

    <div v-if="dlg" class="lp-backdrop" @click.self="dlg = null">
      <div class="lp-dialog" role="dialog" aria-modal="true">
        <header><b>{{ dlg.title }}</b><button class="lp-x" aria-label="Close" @click="dlg = null"><HhIcon name="x" :size="18" /></button></header>
        <div class="lp-body">
          <template v-if="dlg.t === 'inquiry'">
            <div class="lp-form">
              <label>Homeowner name<input v-model="inq.name" class="lp-in" maxlength="120" /></label>
              <label>Source<select v-model="inq.source" class="lp-in"><option v-for="s in data.options.sources" :key="s">{{ s }}</option></select></label>
              <label>Phone<input v-model="inq.phone" class="lp-in" maxlength="40" /></label>
              <label>Email<input v-model="inq.email" class="lp-in" maxlength="254" /></label>
              <label>Topic<select v-model="inq.topic" class="lp-in"><option value="">Not given</option><option v-for="s in data.options.topics" :key="s">{{ s }}</option></select></label>
              <label>Best time to call<select v-model="inq.callbackPref" class="lp-in"><option value="">Not given</option><option v-for="s in data.options.callback" :key="s">{{ s }}</option></select></label>
            </div>
            <h3>What the homeowner asked for</h3>
            <label class="lp-check"><input v-model="inq.legalOk" type="checkbox" /> A callback from this law firm:
              <select v-model="inq.firmId" class="lp-in slim" :disabled="!inq.legalOk"><option value="">Choose the firm they named…</option><option v-for="f in firms" :key="f.id" :value="f.id" :disabled="f.status !== 'Active'">{{ f.name }}</option></select></label>
            <label class="lp-check"><input v-model="inq.eliteOk" type="checkbox" /> A conversation with Elite Homes about selling</label>
            <label class="lp-check"><input v-model="inq.shareClosing" type="checkbox" :disabled="!inq.legalOk" /> The firm may follow closing milestones</label>
            <label>Screening note (stays at HushHawk, no legal facts)<textarea v-model="inq.note" class="lp-in" rows="2" maxlength="180"></textarea></label>
            <label>Note for the firm (the firm sees this; what the homeowner needs, no offers or property details)<textarea v-model="inq.firmNote" class="lp-in" rows="2" maxlength="600" :disabled="!inq.legalOk"></textarea></label>
            <label class="lp-check strong"><input v-model="inq.confirmed" type="checkbox" /> The homeowner gave this permission on this call or form</label>
            <p class="lp-muted sm">Nothing is sent yet. A firm callback waits for screening, then Send to firm.</p>
          </template>
          <template v-else-if="dlg.t === 'password'">
            <p>Give this password to <b>{{ dlg.email }}</b> privately (in person or by phone). It is shown only once.</p>
            <div class="lp-secret"><code style="user-select: all">{{ dlg.password }}</code><button class="lp-btn sm" @click="copy(dlg.password)"><HhIcon name="copy" :size="14" /> Copy</button></div>
            <p class="lp-muted sm">They sign in at {{ origin }}/login with their email. They will see only their firm's portal.</p>
          </template>
          <template v-else-if="dlg.t === 'queue'">
            <p class="lp-muted sm">Overdue tasks first, then referrals waiting at least 24 hours. Times include weekends.</p>
            <button v-for="w in work" :key="w.id" class="lp-work" @click="openWork(w)"><i class="dot" :class="w.tone"></i><span><b>{{ w.name }}</b><small>{{ w.owner }}</small></span><span>{{ w.action }}</span><em :class="w.tone">{{ w.tag }}</em><span class="arr">›</span></button>
          </template>
          <template v-else-if="dlg.t === 'result'">
            <h3>{{ dlg.lead.name }} · {{ dlg.lead.ref }}</h3>
            <p>{{ dlg.lead.task }} · {{ dlg.lead.owner }} · {{ dueText(dlg.lead.due) }}</p>
            <button class="lp-primary" :disabled="busy" @click="resultDone('done')"><HhIcon name="check" :size="15" /> Mark task complete</button>
            <h3>No answer · schedule another call</h3>
            <div class="lp-row-btns"><button v-for="n in [1, 2, 3]" :key="n" class="lp-btn" :disabled="busy" @click="resultDone('retry', { days: n })">{{ n === 1 ? 'Tomorrow' : 'In ' + n + ' days' }}</button></div>
            <p class="lp-muted sm">The current owner keeps the task. Only the outcome and the new time are added to the history.</p>
          </template>
          <template v-else-if="dlg.t === 'receipt'">
            <div class="lp-between"><b>{{ dlg.lead.firm || 'No firm' }}</b><em class="lp-chip" :class="stateClass(dlg.lead)">{{ stateName(dlg.lead) }}</em></div>
            <p class="lp-muted sm">{{ dlg.lead.source }} · {{ dlg.lead.ref }}</p>
            <div class="lp-kv one"><span>Callback permission</span><b>{{ dlg.r.consent ? when(dlg.r.consent.at) + ' ET' : 'No authorization recorded' }}</b>
              <span>Firm inbox</span><b>{{ dlg.r.sent ? when(dlg.r.sent.at) + ' ET' : 'No delivery recorded' }}</b>
              <span>First recorded response</span><b>{{ dlg.r.ack ? dlg.r.ack.title + ' · ' + when(dlg.r.ack.at) + ' ET' : dlg.r.sent ? 'Awaiting firm response' : 'Pending delivery' }}</b>
              <template v-if="dlg.r.calls.length"><span>Calls on the firm's line</span><b>{{ dlg.r.calls.length }} · first {{ when(dlg.r.calls[dlg.r.calls.length - 1].at) }} ET{{ dlg.r.calls.length > 1 ? ' · later calls kept separate' : '' }}</b></template>
              <template v-if="dlg.lead.state === -2"><span>Access withdrawn</span><b>The firm no longer sees this referral. Earlier call credit stays in the totals.</b></template></div>
            <p class="lp-muted sm">A firm response is the firm's own action in HushHawk. It does not prove the firm reached the homeowner.</p>
          </template>
          <template v-else-if="dlg.t === 'compare'">
            <div class="lp-scroll"><table class="lp-table"><thead><tr><th>Measure</th><th v-for="f in firms" :key="f.id">{{ f.name }}</th></tr></thead>
              <tbody><tr v-for="(m, i) in COMPARE" :key="m"><td>{{ m }}</td><td v-for="(f, j) in firms" :key="f.id">{{ dlg.rows[j][i] }}</td></tr></tbody></table></div>
            <p class="lp-muted sm">Response time runs from delivery to the firm's first action and includes weekends. Call credit stays after a referral is withdrawn. Small numbers are not a fair ranking.</p>
          </template>
          <p v-else>{{ dlg.text }}</p>
          <p v-if="dlgErr" class="lp-err">{{ dlgErr }}</p>
        </div>
        <footer>
          <template v-if="dlg.t === 'inquiry'"><button class="lp-btn" @click="dlg = null">Cancel</button><button class="lp-primary" :disabled="busy" @click="saveInquiry">Save inquiry</button></template>
          <button v-else-if="dlg.t === 'password'" class="lp-primary" @click="dlg = null">Done</button>
          <button v-else-if="['queue', 'result', 'receipt', 'compare'].includes(dlg.t)" class="lp-btn" @click="dlg = null">Close</button>
          <template v-else><button class="lp-btn" @click="dlg = null">Cancel</button><button class="lp-primary" :disabled="busy" @click="runConfirm">Confirm</button></template>
        </footer>
      </div>
    </div>
    <div v-if="toast" class="lp-toast">{{ toast }}</div>
  </div>
</template>

<script>
const bad = async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Something went wrong (' + r.status + ').'); return j; };
const send = (method, url, body) => fetch('/api/v1' + url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then(bad);
const ADMIN_NAV = [
  { label: 'Partner network', items: [{ k: 'overview', t: 'Network overview', i: 'grid' }, { k: 'desk', t: 'Referral desk', i: 'file' }, { k: 'followups', t: 'Follow-ups', i: 'calendarCheck' }, { k: 'links', t: 'Property links', i: 'home' }] },
  { label: 'Operations', items: [{ k: 'firms', t: 'Manage firms', i: 'landmark' }, { k: 'mail', t: 'Mail & calls', i: 'mail' }, { k: 'routing', t: 'Intake & routing', i: 'sliders' }, { k: 'performance', t: 'Performance', i: 'trendingUp' }, { k: 'letters', t: 'Letter Studio', i: 'file' }] },
  { label: 'Account', items: [{ k: 'log', t: 'Access log', i: 'clock' }, { k: 'privacy', t: 'Privacy controls', i: 'shield' }] }
];
const FIRM_NAV = [
  { label: 'My practice', items: [{ k: 'overview', t: 'Firm overview', i: 'grid' }, { k: 'leads', t: 'Assigned leads', i: 'file' }, { k: 'followups', t: 'Follow-ups', i: 'calendarCheck' }, { k: 'closings', t: 'Closings', i: 'home' }] },
  { label: 'Business development', items: [{ k: 'outreach', t: 'Outreach totals', i: 'mail' }, { k: 'routes', t: 'My contact routes', i: 'sliders' }, { k: 'performance', t: 'Performance', i: 'trendingUp' }] },
  { label: 'Account', items: [{ k: 'log', t: 'Firm activity', i: 'clock' }, { k: 'privacy', t: 'Privacy controls', i: 'shield' }] }
];
// Letter Studio samples (Alex's V9 kit), for homeowners who already asked. Files come from the server for staff only.
const LETTERS = [
  { sender: 'Elite Homes USA Group LLC', subject: 'Purchase inquiry', note: 'Use after a homeowner asks for the next steps in writing.', sign: 'Homeowner Relations' },
  { sender: 'Bennett & Sterling', subject: 'Contract review', note: 'Use after the homeowner requests a call about a proposed agreement.', sign: 'Michael Bennett, Esq.' },
  { sender: 'Harbor Point Law', subject: 'Inherited home', note: 'Use after the family requests a conversation about an estate.', sign: 'Amelia Reed, Esq.' },
  { sender: 'Elite Homes USA Group LLC', subject: 'Contact guide', note: 'Use when the homeowner asks who handles purchase questions and legal inquiries.', sign: 'Homeowner Relations' }
];
const COMPARE = ['Branded mailers', 'Delivery scans', 'Inbound calls', 'Requested firm', 'Referred after request', 'Referrals from all sources', 'Awaiting response', 'Avg. first response', 'Retained incl. closed', 'Closed matters'];
const HOURS = iso => (Date.now() - Date.parse(iso)) / 36e5;
const STATE = { '-2': 'Withdrawn', '-1': 'At HushHawk', 0: 'New referral', 1: 'Accepted', 2: 'Consultation', 3: 'Retained', 4: 'Closed', 5: 'Prior relationship', 6: 'Declined' };
const blankInquiry = () => ({ name: '', phone: '', email: '', source: 'Mailer call', topic: '', callbackPref: '', legalOk: true, firmId: '', eliteOk: false, shareClosing: false, note: '', firmNote: '', confirmed: false });

export default {
  name: 'LegalPartnersView',
  data() {
    return {
      isFirm: false, dark: false, data: null, err: '', page: 'overview', selId: null, q: '', deskFilter: 'all', leadFilter: 'all',
      mailTab: 'mail', firmFilter: '', busy: false, dlg: null, dlgErr: '', toast: '', propQ: '', props: [],
      form: { note: '', elite: '', task: 'Call homeowner', due: 1, owner: 'Intake desk', clear: '', firmNote: '', cName: '', cTopic: '', cPref: '', cLegal: true, cElite: false, cShare: false, cOk: false },
      firmForm: { id: null, name: '', contactName: '', phone: '', email: '', campaignLine: '', intakeEmail: '' },
      loginForm: {}, mailForm: { firmId: '', address: '', creative: 'Letter', sentOn: '' }, callForm: { firmId: '', caller: '', asked: true },
      letter: 0, blobs: {}, letterErr: '', LETTERS, COMPARE,
      inq: blankInquiry(), NEXT: [[1, 5, 6], [2, 5, 6], [3, 6], [4], [], [], []],
      STAGE_BTN: ['', 'Acknowledge', 'Consultation scheduled', 'Client retained', 'Matter closed', 'Flag prior relationship', 'Decline'],
      COLORS: ['#4fb3ff', '#f1c75b', '#f27c8c', '#4fd3a8', '#a98bff', '#9fb3c8'], origin: typeof window !== 'undefined' ? window.location.origin : ''
    };
  },
  computed: {
    nav() { return this.isFirm ? FIRM_NAV : ADMIN_NAV; },
    title() { const it = this.nav.flatMap(g => g.items).find(i => i.k === this.page); return this.page === 'overview' ? (this.isFirm ? (this.data?.firm?.name || 'Your firm') : 'Legal Partner Network') : (it ? it.t : ''); },
    firms() { return this.data?.firms || []; },
    leads() { return this.data?.leads || []; },
    sel() { return this.leads.find(l => l.id === this.selId) || null; },
    sentCount() { return this.leads.filter(l => l.events.some(e => e.title === 'Delivered to firm inbox')).length; },
    ackCount() { return this.leads.filter(l => l.state >= 1 && l.state <= 4).length; },
    closedCount() { return this.leads.filter(l => l.state === 4).length; },
    needle() { return this.q.trim().toLowerCase(); },
    deskList() {
      const f = { all: () => true, screen: l => l.state === -1 && (l.legalOk || this.pending(l)), sent: l => l.state >= 0, elite: l => !l.legalOk && l.state !== -2 && !this.pending(l), withdrawn: l => l.state === -2 }[this.deskFilter];
      return this.leads.filter(f).filter(l => !this.needle || (l.name + ' ' + l.ref + ' ' + l.phone).toLowerCase().includes(this.needle));
    },
    firmList() {
      const f = this.page === 'closings' ? (l => l.closingEnabled) : ({ all: () => true, new: l => l.state === 0, overdue: l => l.due !== null && l.due < 0, today: l => l.due === 0, open: l => l.due !== null, retained: l => l.state === 3, closed: l => l.state === 4, other: l => l.state >= 5 }[this.leadFilter]);
      return this.leads.filter(f).filter(l => !this.needle || (l.name + ' ' + l.ref).toLowerCase().includes(this.needle));
    },
    followups() { return this.leads.filter(l => l.due !== null && l.due !== undefined && l.state >= 1 && l.state <= 3).sort((a, b) => a.due - b.due); },
    closings() { return this.leads.filter(l => l.closingEnabled); },
    linkList() { return this.leads.filter(l => l.legalOk && (l.shareClosing || l.linked) && l.state !== -2); },
    fReach() { if (!this.firmFilter) return this.data.reach; return (this.firms.find(f => f.id === this.firmFilter) || {}).reach || this.data.reach; },
    mailRows() { return (this.data.mail || []).filter(p => (!this.firmFilter || p.firmId === this.firmFilter) && (!this.needle || p.address.toLowerCase().includes(this.needle))); },
    callRows() { return (this.data.calls || []).filter(c => !this.firmFilter || c.firmId === this.firmFilter); },
    monthName() { return new Date().toLocaleDateString('en-US', { month: 'long', timeZone: 'America/New_York' }); },
    // What to work first (V8 kit): one row per referral, its most urgent action. Overdue first, then referrals waiting 24 hours or more.
    work() {
      const rows = [];
      for (const l of this.leads) {
        const sent = l.events.find(e => e.title === 'Delivered to firm inbox');
        const hours = sent ? Math.max(0, Math.floor(HOURS(sent.at))) : 0;
        const add = (rank, action, tag, tone) => rows.push({ id: l.id, name: l.name, owner: this.isFirm ? (l.owner || 'Unassigned') : (l.firm || 'Elite only'), rank, action, tag, tone, hours });
        if (!this.isFirm && this.pending(l)) { add(2, 'Check permission', 'Captured', 'gold'); continue; }
        // A firm only ever receives referrals it was authorized for, so its records carry no permission flags.
        if ((!this.isFirm && !l.legalOk) || l.state >= 4 || l.state === -2) continue;
        if (l.state === -1) {
          if (this.isFirm) continue;
          const f = this.firms.find(x => x.id === l.firmId), held = !f || f.status !== 'Active' || !f.available;
          add(held ? 7 : l.hold ? 2 : 3, held ? 'Check firm availability' : l.hold ? 'Review callback request' : 'Review and send', held ? 'On hold' : l.hold ? 'Intake' : 'Ready', held ? 'blue' : 'gold');
        } else if (l.state === 0) add(hours >= 24 ? 1 : 4, this.isFirm ? 'Review new referral' : 'Check firm receipt', hours > 0 ? hours + 'h waiting' : 'New', hours >= 24 ? 'red' : 'blue');
        else if (l.due !== null && l.due <= 0) add(l.due < 0 ? 0 : 2, this.isFirm ? l.task : 'Check follow-up', this.dueText(l.due), l.due < 0 ? 'red' : 'gold');
        else if (!this.isFirm && l.linked && this.lastClosing(l) === 'Waiting on Elite') add(2, 'Resolve closing issue', 'Elite', 'gold');
        else if (l.due !== null) add(6, l.task, this.dueText(l.due), 'blue');
        else if (this.isFirm && l.state === 1) add(5, 'Set a follow-up', 'Unscheduled', 'gold');
      }
      return rows.sort((a, b) => a.rank - b.rank || b.hours - a.hours);
    },
    monthLabel() { return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'America/New_York' }); }
  },
  watch: { selId() { this.form.note = ''; this.form.elite = ''; this.form.clear = ''; this.form.firmNote = (this.sel && this.sel.firmNote) || ''; Object.assign(this.form, { cName: '', cTopic: '', cPref: '', cLegal: true, cElite: false, cShare: false, cOk: false }); this.props = []; this.propQ = ''; } },
  mounted() {
    try { const u = JSON.parse(localStorage.getItem('hushhawk_session') || 'null') || {}; this.isFirm = Boolean(u.legalFirmId); } catch (e) { /* not signed in */ }
    const view = new URLSearchParams(window.location.search).get('page');
    if (view && this.nav.flatMap(g => g.items).some(i => i.k === view)) this.page = view;
    if (this.page === 'letters') this.loadLetters();
    this.dark = document.documentElement.classList.contains('ww-app-theme-dark');
    this.mo = new MutationObserver(() => { this.dark = document.documentElement.classList.contains('ww-app-theme-dark'); });
    this.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    if (this.isFirm) document.documentElement.classList.add('lp-portal-on');
    this.load();
    // The firm view refreshes itself so a withdrawn referral leaves the screen.
    this.timer = setInterval(() => { if (!document.hidden && !this.dlg && !this.busy) this.load(true); }, 60000);
  },
  beforeUnmount() { Object.values(this.blobs).forEach(u => URL.revokeObjectURL(u)); this.mo?.disconnect(); clearInterval(this.timer); document.documentElement.classList.remove('lp-portal-on'); },
  methods: {
    async load(quiet) {
      try { this.data = await send('GET', this.isFirm ? '/legal-partners/portal' : '/legal-partners/admin'); this.err = ''; }
      catch (e) {
        // The server knows a firm login even if the stored user is out of date: switch to the portal.
        if (!this.isFirm && /Legal Partners portal only/.test(e.message)) { this.isFirm = true; this.page = 'overview'; document.documentElement.classList.add('lp-portal-on'); return this.load(quiet); }
        if (!quiet) this.err = e.message;
      }
    },
    go(k) { if (k === 'letters') this.loadLetters(); this.page = k; this.q = ''; const u = new URL(window.location.href); u.searchParams.set('page', k); window.history.replaceState(window.history.state, '', u); },
    count(fn) { return this.leads.filter(fn).length; },
    pct(a, b) { return b ? Math.round(a * 100 / b) + '%' : '0%'; },
    barPct(n) { const max = Math.max(1, ...this.data.sources.map(s => s.count)); return Math.round(n * 100 / max); },
    pending(l) { return Boolean(l && l.captured && l.state === -1 && !l.legalOk && !l.eliteOk); },
    stateName(l) { return this.pending(l) ? 'Check permission' : l.state === -1 && l.legalOk && l.hold ? 'Needs screening' : l.state === -1 && !l.legalOk ? 'Elite only' : l.state === -1 ? 'Ready to send' : STATE[l.state]; },
    stateClass(l) { return { off: l.state === -2 || l.state === 6, gold: l.state === -1 || l.state === 0, good: l.state === 3 || l.state === 4 }; },
    dueText(d) { return d === null || d === undefined ? '' : d < 0 ? 'Overdue' : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : 'In ' + d + ' days'; },
    dueClass(d) { return d < 0 ? 'red' : d === 0 ? 'gold' : 'muted'; },
    lastClosing(l) { const c = (this.data.options.closing || []).concat(['Closing scheduled', 'Closing complete']); const e = l.events.slice().reverse().find(x => c.includes(x.title)); return e ? e.title : ''; },
    elitePurchases(firmId) { return this.leads.filter(l => l.firmId === firmId && l.events.some(e => e.title === 'Closing complete')).length; },
    when(v) { return v ? new Date(v).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) : ''; },
    day(v) { return v ? new Date(String(v).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''; },
    chart(s) {
      if (!s) return '';
      const W = 600, H = 190, L = 34, R = 14, T = 12, B = 30, max = Math.max(4, ...s.a, ...s.b), step = Math.ceil(max / 4);
      const top = step * 4, x = i => L + i * (W - L - R) / Math.max(1, s.months.length - 1), y = v => T + (H - T - B) * (1 - v / top);
      const path = arr => arr.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
      let g = '';
      for (let k = 0; k <= 4; k++) { const v = k * step; g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" class="ax">${v}</text>`; }
      s.months.forEach((m, i) => { g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="ax${i === s.months.length - 1 ? ' now' : ''}">${new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short' })}</text>`; });
      g += `<path d="${path(s.b)} L${x(s.b.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z" class="fill"/><path d="${path(s.a)}" class="la"/><path d="${path(s.b)}" class="lb"/>`;
      s.a.forEach((v, i) => { g += `<circle cx="${x(i)}" cy="${y(v)}" r="4" class="da"/>`; });
      s.b.forEach((v, i) => { g += `<circle cx="${x(i)}" cy="${y(v)}" r="4" class="db"/>`; });
      return g;
    },
    flash(t) { this.toast = t; clearTimeout(this.tt); this.tt = setTimeout(() => { this.toast = ''; }, 3200); },
    ask(text, fn) { this.dlgErr = ''; this.dlg = { t: 'confirm', title: 'Please confirm', text, fn }; },
    async runConfirm() { const fn = this.dlg.fn; this.dlg = null; await fn(); },
    async run(fn, done) {
      this.busy = true; this.err = '';
      try { const out = await fn(); await this.load(true); if (done) this.flash(typeof done === 'function' ? done(out) : done); return out; }
      catch (e) { if (this.dlg) this.dlgErr = e.message; else this.err = e.message; if (/changed in another window/.test(e.message)) this.load(true); return null; }
      finally { this.busy = false; }
    },
    act(op, extra = {}) {
      const l = this.sel; if (!l) return;
      const url = (this.isFirm ? '/legal-partners/portal/leads/' : '/legal-partners/leads/') + l.id;
      return this.run(() => send('POST', url, { op, version: l.version, ...extra }), 'Saved');
    },
    confirmSend() { const l = this.sel; this.ask(`Send ${l.name} (${l.ref}) to ${l.firm}? They asked for this firm's callback. The firm sees the name, phone, email, source and best time to call, never the address.`, () => this.act('send')); },
    async findProp() {
      if (!this.propQ.trim()) return;
      try { const r = await send('GET', '/properties?limit=8&q=' + encodeURIComponent(this.propQ.trim())); this.props = r.properties || []; if (!this.props.length) this.flash('No property matches that search.'); }
      catch (e) { this.err = e.message; }
    },
    confirmLink(p) { this.ask(`Link ${p.address_line1 || p.parcel_raw} to ${this.sel.ref}? Check this is the homeowner's property. The firm never sees the address.`, () => this.act('link', { propertyId: p.property_id })); },
    openInquiry() { this.inq = blankInquiry(); this.dlgErr = ''; this.dlg = { t: 'inquiry', title: 'New inquiry' }; },
    async saveInquiry() {
      const b = { ...this.inq }; if (!b.legalOk) { b.firmId = null; b.shareClosing = false; }
      this.busy = true; this.dlgErr = '';
      try { const out = await send('POST', '/legal-partners/inquiries', b); this.dlg = null; await this.load(true); this.flash(out.repeat ? 'Repeat response added to ' + out.ref : out.ref + ' saved. Screen it, then send it.'); this.selId = out.id; this.deskFilter = 'all'; this.go('desk'); }
      catch (e) { this.dlgErr = e.message; } finally { this.busy = false; }
    },
    editFirm(f) { this.firmForm = f ? { id: f.id, name: f.name, contactName: f.contactName, phone: f.phone, email: f.email, campaignLine: f.campaignLine, intakeEmail: f.intakeEmail } : { id: null, name: '', contactName: '', phone: '', email: '', campaignLine: '', intakeEmail: '' }; },
    saveFirm() { const f = this.firmForm; return this.run(() => send(f.id ? 'PUT' : 'POST', '/legal-partners/firms' + (f.id ? '/' + f.id : ''), f), f.id ? 'Firm saved' : 'Firm added').then(r => { if (r) this.editFirm(null); }); },
    firmAccess(f, op) { return this.run(() => send('POST', '/legal-partners/firms/' + f.id + '/access', { op }), { pause: 'Access paused', resume: 'Access restored', 'end-sessions': 'Sessions ended' }[op]); },
    async createLogin(f) {
      const out = await this.run(() => send('POST', '/legal-partners/firms/' + f.id + '/logins', { name: this.loginForm[f.id + 'n'], email: this.loginForm[f.id + 'e'] }));
      if (out) { this.loginForm[f.id + 'n'] = ''; this.loginForm[f.id + 'e'] = ''; this.dlg = { t: 'password', title: 'Login created', email: out.email, password: out.password }; }
    },
    async loginOp(f, u, op) {
      const out = await this.run(() => send('POST', '/legal-partners/firms/' + f.id + '/logins/' + u.id, { op }), op === 'reset' ? '' : 'Saved');
      if (out && out.password) this.dlg = { t: 'password', title: 'New password', email: u.email, password: out.password };
    },
    setAvailable(f, on) { return this.run(() => send('PUT', '/legal-partners/firms/' + f.id + '/routes', { available: on }), 'Saved'); },
    firmRoutes(b) { return this.run(() => send('PUT', '/legal-partners/portal/routes', b), 'Saved'); },
    addMail() { return this.run(() => send('POST', '/legal-partners/mail', this.mailForm), 'Mail piece recorded').then(r => { if (r) this.mailForm.address = ''; }); },
    mailStatus(p, status) { return this.run(() => send('PUT', '/legal-partners/mail/' + p.id, { status }), 'Saved'); },
    logCall() { return this.run(() => send('POST', '/legal-partners/calls', this.callForm), 'Call logged').then(r => { if (r) this.callForm.caller = ''; }); },
    // Only say Copied when the browser really copied it; otherwise select the text so it can be copied by hand.
    async copy(t) {
      try { await navigator.clipboard.writeText(t); this.flash('Copied'); }
      catch (e) {
        const el = this.$el.querySelector('.lp-secret code');
        if (el) { const r = document.createRange(); r.selectNodeContents(el); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); }
        this.flash('Copy was blocked. The password is selected: press Cmd+C (Ctrl+C on Windows).');
      }
    },
    report() { window.print(); },
    openQueue() { this.dlg = { t: 'queue', title: 'My work queue' }; },
    openWork(w) { this.dlg = null; this.selId = w.id; if (this.isFirm) { this.leadFilter = 'all'; this.go('leads'); } else { this.deskFilter = 'all'; this.go('desk'); } },
    openResult(l) { this.dlgErr = ''; this.dlg = { t: 'result', title: 'Follow-up result', lead: l }; },
    async resultDone(op, extra = {}) { const out = await this.act(op, extra); if (out) this.dlg = null; },
    openReceipt(l) {
      const ev = l.events;
      const r = { consent: ev.find(e => /callback authorized/i.test(e.title)), sent: ev.find(e => e.title === 'Delivered to firm inbox'),
        ack: ev.find(e => e.actor === 'Firm'), calls: (this.data.calls || []).filter(c => c.leadRef && c.leadRef === l.ref) };
      this.dlg = { t: 'receipt', title: 'Referral receipt · ' + l.name, lead: l, r };
    },
    openCompare() {
      const rows = this.firms.map(f => {
        const mine = this.leads.filter(l => l.firmId === f.id), resp = [];
        for (const l of mine.filter(x => x.state >= 0)) {
          const a = l.events.find(e => e.title === 'Delivered to firm inbox'), b = l.events.find(e => e.actor === 'Firm');
          if (a && b) resp.push(Math.max(0, Date.parse(b.at) - Date.parse(a.at)) / 36e5);
        }
        return [f.reach.mail, f.reach.delivered, f.reach.calls, f.reach.asked, f.reach.sent, f.sent, mine.filter(l => l.state === 0).length,
          resp.length ? Math.round(resp.reduce((x, y) => x + y, 0) / resp.length * 10) / 10 + ' h' : '—', f.retained, f.closed];
      });
      this.dlg = { t: 'compare', title: this.monthName + ' comparison', rows };
    },
    // Letter Studio: the server sends each sample only to a signed-in staff member, so the files are fetched with the session.
    async letterBlob(name) {
      if (this.blobs[name]) return this.blobs[name];
      const r = await fetch('/api/v1/legal-partners/letters/' + name);
      if (!r.ok) throw new Error(r.status === 403 ? 'Letter Studio is for HushHawk staff.' : 'The sample could not be loaded.');
      const url = URL.createObjectURL(await r.blob());
      this.blobs = { ...this.blobs, [name]: url };
      return url;
    },
    async loadLetters() { this.letterErr = ''; try { await Promise.all([0, 1, 2, 3].map(i => this.letterBlob('Proof' + i + '.png'))); } catch (e) { this.letterErr = e.message; } },
    pickLetter(i) { this.letter = i; },
    async openLetter(name) {
      const w = window.open('', '_blank');
      try { const url = await this.letterBlob(name); if (w) w.location.href = url; else window.location.href = url; }
      catch (e) { if (w) w.close(); this.flash(e.message); }
    },
    async downloadLetter(i) {
      try { const url = await this.letterBlob('Letter' + i + '.pdf'); const a = document.createElement('a'); a.href = url; a.download = this.LETTERS[i].subject + '.pdf'; document.body.appendChild(a); a.click(); a.remove(); }
      catch (e) { this.flash(e.message); }
    },
    signOut() { if (typeof window.hushhawkLogout === 'function') window.hushhawkLogout(); else { fetch('/api/v1/auth/logout', { method: 'POST' }).finally(() => { ['hushhawk_auth_token', 'hushhawk_session', 'ww-auth-session'].forEach(k => localStorage.removeItem(k)); sessionStorage.removeItem('hushhawk_session'); window.location.href = '/login'; }); } }
  }
};
</script>

<style>
.lp-work { display: grid; grid-template-columns: 8px minmax(120px, 1.1fr) minmax(110px, 1fr) auto 10px; gap: 12px; align-items: center; width: 100%; padding: 10px 16px; min-height: 52px; border-top: 1px solid var(--line); text-align: left; font-size: 13px; }
.lp-work:hover, .lp-work:focus-visible { background: var(--soft); }
.lp-work b { display: block; font-size: 14px; } .lp-work small { display: block; color: var(--muted); font-size: 11.5px; margin-top: 2px; }
.lp-work em { font-style: normal; font-weight: 700; font-size: 12px; } .lp-work .arr { color: var(--muted); }
.lp-work .dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; box-shadow: 0 0 8px currentColor; }
.lp-work .red, .lp-work em.red { color: var(--red); } .lp-work .gold, .lp-work em.gold { color: var(--gold); } .lp-work .blue, .lp-work em.blue { color: var(--blue); }
.lp-dialog .lp-work { border-top: 1px solid var(--line); }
.lp-home { grid-template-columns: 1.42fr 1fr; }
.lp-studio { display: grid; grid-template-columns: minmax(300px, .84fr) 1.35fr; gap: 16px; align-items: start; }
.lp-stack { display: grid; gap: 16px; align-content: start; }
.lp-pick { display: grid; grid-template-columns: 45px 1fr auto; gap: 14px; align-items: center; width: 100%; padding: 11px 16px; border-top: 1px solid var(--line); text-align: left; }
.lp-pick img { width: 45px; height: 58px; object-fit: cover; border-radius: 3px; background: #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, .25); }
.lp-pick b { display: block; font-size: 14px; } .lp-pick small { color: var(--muted); font-size: 12px; } .lp-pick .arr { color: var(--muted); }
.lp-pick:hover { background: var(--soft); } .lp-pick.on { background: var(--soft); box-shadow: inset 3px 0 0 var(--gold); } .lp-pick.on b { color: var(--gold); }
.lp-studio-use { margin: 6px 0 8px; font-size: 14px; font-weight: 600; line-height: 1.45; }
.lp-paper { display: flex; justify-content: center; align-items: center; width: 100%; min-height: 360px; padding: 14px; border-radius: 10px; background: var(--soft); }
.lp-paper img { width: min(100%, 560px); height: auto; background: #fff; box-shadow: 0 6px 24px rgba(0, 0, 0, .3); }
.lp-card h2 .lp-row-btns { margin-left: auto; display: flex; gap: 8px; }
.lp-between { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.lp-kv.one { grid-template-columns: 180px 1fr; }
.lp-scroll { overflow-x: auto; }
@media (max-width: 1120px) { .lp-home, .lp-studio { grid-template-columns: 1fr; } }
@media (max-width: 610px) { .lp-work { grid-template-columns: 6px 1fr auto; } .lp-work > span:nth-of-type(2) { grid-row: 2; grid-column: 2 / 4; } .lp-work .arr { display: none; } }
.lp { --ink: #13283d; --muted: #5b7088; --line: #d7e0e9; --card: #fff; --soft: #f3f7fb; --navy: #0f2a44; --gold: #e1ae47; --blue: #2f8fe0; --red: #d14d5c; --green: #19a374;
  color: var(--ink); font-family: Inter, system-ui, sans-serif; padding: 18px 22px 40px; }
.lp.dark, .lp.portal { --ink: #eaf2fb; --muted: #9fb3c8; --line: #23405d; --card: #0f2236; --soft: #0b1b2d; --navy: #0a1a2c; --blue: #4fb3ff; --red: #f27c8c; --green: #4fd3a8; --gold: #f1c75b; }
.lp.portal { position: fixed; inset: 0; z-index: 100000; overflow: auto; padding: 0; background: radial-gradient(1200px 600px at 70% -10%, #11305a 0%, #081426 55%, #050b16 100%); }
html.lp-portal-on body { overflow: hidden; }
/* The team's chat and help launchers are not part of the firm portal. */
html.lp-portal-on .partner-launcher-btn, html.lp-portal-on .launcher-avatars-cluster, html.lp-portal-on .hawk-copilot-container { display: none !important; }
.lp :where(button) { font: inherit; cursor: pointer; background: none; border: 0; color: inherit; }
.lp-top { display: flex; align-items: center; gap: 18px; padding: 10px 22px; border-bottom: 1px solid rgba(241, 199, 91, .3); background: #06101f; }
.lp-logo { height: 38px; } .lp-tag { color: #f1c75b; font-weight: 700; font-size: 13px; } .lp-top-r { margin-left: auto; display: flex; align-items: center; gap: 12px; font-size: 13px; color: #cfdcec; }
.lp-frame { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 20px; align-items: start; }
.lp.portal .lp-frame { padding: 18px 22px 40px; }
.lp-side { position: sticky; top: 12px; display: flex; flex-direction: column; gap: 2px; padding: 14px 10px; border-radius: 14px; background: linear-gradient(180deg, #0b1d33, #081426); border: 1px solid rgba(79, 163, 224, .25); color: #e6eef8; }
.lp-who { display: flex; gap: 10px; align-items: center; padding: 4px 6px 12px; margin-bottom: 6px; border-bottom: 1px solid rgba(160, 190, 230, .18); }
.lp-who b { display: block; font-size: 14px; } .lp-who small { color: #9fb3c8; font-size: 11.5px; letter-spacing: .02em; }
.lp-mono { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 9px; border: 1px solid #f1c75b; color: #f1c75b; font: 700 13px Georgia, serif; background: rgba(241, 199, 91, .08); }
.lp-mono.sm { width: 28px; height: 28px; font-size: 11.5px; margin-right: 8px; vertical-align: middle; }
.lp-glabel { font-size: 10.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #4fa3e0; padding: 10px 8px 4px; }
.lp .lp-nav { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 9px; font-size: 13.5px; color: #dbe6f3; text-align: left; }
.lp .lp-nav:hover { background: rgba(241, 199, 91, .1); }
.lp .lp-nav.on { background: linear-gradient(180deg, #f6d27a, #e1ae47); color: #1b1408; font-weight: 700; box-shadow: 0 0 14px rgba(241, 199, 91, .3); }
.lp-side-note { margin: 14px 6px 0; font-size: 11.5px; color: #8fa6bf; line-height: 1.45; }
.lp-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 14px; flex-wrap: wrap; margin-bottom: 14px; }
.lp-kicker { font-size: 11.5px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: var(--gold); } .lp-kicker::before { content: ''; display: inline-block; width: 18px; height: 2px; background: var(--gold); vertical-align: middle; margin-right: 8px; } .lp-kicker i { font-style: normal; opacity: .7; margin: 0 4px; }
.lp-head h1 { margin: 4px 0 0; font-size: 28px; font-weight: 800; color: var(--ink); }
.lp-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.lp .lp-btn { display: inline-flex; align-items: center; gap: 7px; padding: 9px 13px; border-radius: 9px; border: 1px solid var(--line); background: var(--card); color: var(--ink); font-size: 13px; font-weight: 600; }
.lp .lp-btn.sm { padding: 5px 9px; font-size: 12px; } .lp .lp-btn:hover { border-color: var(--gold); }
.lp .lp-btn.primary { border-color: var(--gold); color: var(--gold); } .lp .lp-btn.danger { color: var(--red); border-color: color-mix(in srgb, var(--red) 50%, transparent); }
.lp .lp-primary { display: inline-flex; align-items: center; gap: 7px; padding: 9px 14px; border-radius: 9px; background: linear-gradient(180deg, #f6d27a, #e1ae47); color: #2b200b; font-size: 13px; font-weight: 700; }
.lp button:disabled { opacity: .5; cursor: default; }
.lp .lp-link { margin-left: auto; color: var(--blue); font-size: 12.5px; font-weight: 700; }
.lp-err { color: var(--red); font-size: 14px; } .lp-muted { color: var(--muted); font-size: 13px; } .lp-muted.sm, .lp .sm.lp-muted { font-size: 12.5px; }
.lp-note { color: var(--muted); font-size: 12px; margin: 10px 2px 0; }
.lp-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 12px; }
.lp .lp-stat { display: flex; flex-direction: column; gap: 4px; padding: 14px 16px; border-radius: 13px; border: 1px solid var(--line); background: var(--card); text-align: left; color: var(--ink); }
.lp-stat span { display: flex; justify-content: space-between; font-size: 13px; color: var(--muted); } .lp-stat span .hh-icon { color: var(--blue); }
.lp-stat b { font-size: 30px; font-weight: 800; line-height: 1.1; } .lp-stat small { font-size: 12px; color: var(--muted); font-weight: 600; }
.lp .lp-stat.good { border-color: color-mix(in srgb, var(--green) 45%, var(--line)); } .lp-stat.good b { color: var(--green); }
.lp-grid2 { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); gap: 12px; margin-bottom: 12px; }
.lp-card { border: 1px solid var(--line); border-radius: 13px; background: var(--card); padding: 14px 16px; margin-bottom: 12px; min-width: 0; }
.lp-grid2 > .lp-card { margin-bottom: 0; }
.lp-card.flush { padding: 0; overflow: hidden; } .lp .pad { padding: 12px 16px; margin: 0; }
.lp-card h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; font-size: 15.5px; font-weight: 700; color: var(--ink); flex-wrap: wrap; } .lp-card h2 .hh-icon { color: var(--gold); }
.lp-card h3 { margin: 14px 0 6px; font-size: 13px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .05em; }
.lp-legend { margin-left: auto; font-size: 12px; font-weight: 600; color: var(--muted); display: inline-flex; gap: 6px; align-items: center; } .lp-legend i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; } .lp-legend i.a { background: var(--blue); } .lp-legend i.b { background: var(--gold); margin-left: 8px; }
.lp-chart { width: 100%; height: auto; display: block; }
.lp-chart .grid { stroke: var(--line); stroke-dasharray: 3 4; } .lp-chart .ax { fill: var(--muted); font-size: 11px; } .lp-chart .ax.now { fill: var(--gold); font-weight: 700; }
.lp-chart .la { fill: none; stroke: var(--blue); stroke-width: 2.5; } .lp-chart .lb { fill: none; stroke: var(--gold); stroke-width: 2.5; } .lp-chart .fill { fill: color-mix(in srgb, var(--gold) 14%, transparent); }
.lp-chart .da { fill: var(--card); stroke: var(--blue); stroke-width: 2; } .lp-chart .db { fill: var(--card); stroke: var(--gold); stroke-width: 2; }
.lp .lp-att { display: flex; align-items: center; gap: 12px; width: 100%; padding: 11px 4px; border-top: 1px solid var(--line); text-align: left; color: var(--ink); }
.lp .lp-att:first-of-type { border-top: 0; } .lp-att > span:nth-child(2) { flex: 1; } .lp-att b { display: block; font-size: 13.5px; } .lp-att small { color: var(--muted); font-size: 12px; } .lp-att em { font-style: normal; font-weight: 800; }
.lp-att .ic { width: 34px; height: 34px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; }
.ic.gold { background: rgba(241, 199, 91, .15); color: var(--gold); } .ic.blue { background: rgba(79, 179, 255, .15); color: var(--blue); } .ic.red { background: rgba(242, 124, 140, .15); color: var(--red); }
.lp em.gold, .lp .gold { color: var(--gold); } .lp em.red { color: var(--red); } .lp em.muted { color: var(--muted); } .lp em { font-style: normal; font-weight: 700; font-size: 12.5px; }
.lp-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
.lp-table th { text-align: left; padding: 9px 16px; font-size: 11.5px; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); background: var(--soft); }
.lp-table td { padding: 10px 16px; border-top: 1px solid var(--line); color: var(--ink); vertical-align: middle; }
.lp-table td b { font-weight: 700; } .lp-table td small { display: block; color: var(--muted); font-size: 12px; }
.lp-chip { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: rgba(241, 199, 91, .14); color: var(--gold); }
.lp-chip.off { background: rgba(140, 150, 165, .16); color: var(--muted); } .lp-chip.good { background: rgba(79, 211, 168, .15); color: var(--green); } .lp-chip.gold { background: rgba(79, 179, 255, .14); color: var(--blue); }
.lp-foot { display: flex; align-items: center; padding: 10px 16px; border-top: 1px solid var(--line); font-size: 12.5px; color: var(--muted); }
.lp-bar { display: grid; grid-template-columns: 110px 1fr 30px; align-items: center; gap: 10px; padding: 7px 0; font-size: 13px; }
.lp-bar i { height: 6px; border-radius: 6px; background: var(--soft); overflow: hidden; } .lp-bar u { display: block; height: 100%; border-radius: 6px; } .lp-bar b { text-align: right; }
.lp-empty { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; padding: 44px 20px; color: var(--muted); border: 1px dashed var(--line); border-radius: 13px; background: var(--card); }
.lp-empty.sm { padding: 26px 18px; border: 0; } .lp-empty b { color: var(--ink); font-size: 15px; } .lp-empty p { max-width: 520px; margin: 0; font-size: 13px; }
.lp-split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 12px; align-items: start; }
.lp-tools { display: flex; gap: 8px; padding: 12px; border-bottom: 1px solid var(--line); }
.lp .lp-in { height: 38px; padding: 0 11px; border-radius: 9px; border: 1px solid var(--line); background: var(--soft); color: var(--ink); font: inherit; font-size: 13px; min-width: 0; flex: 1; }
.lp textarea.lp-in { height: auto; padding: 8px 11px; resize: vertical; width: 100%; } .lp .lp-in.narrow { margin-left: auto; max-width: 220px; height: 34px; } .lp .lp-in.slim { height: 32px; flex: none; }
.lp .lp-row { display: grid; grid-template-columns: 1.4fr 1fr auto; gap: 10px; align-items: center; width: 100%; padding: 11px 14px; border-top: 1px solid var(--line); text-align: left; color: var(--ink); }
.lp .lp-row.slim { grid-template-columns: 1fr auto; border: 1px solid var(--line); border-radius: 9px; margin-top: 6px; }
.lp .lp-row:hover { background: var(--soft); } .lp .lp-row.on { background: var(--soft); box-shadow: inset 3px 0 0 var(--gold); }
.lp-row b { display: block; font-size: 13.5px; } .lp-row small { display: block; color: var(--muted); font-size: 12px; }
.lp-kv { display: grid; grid-template-columns: 110px 1fr 110px 1fr; gap: 7px 10px; font-size: 13px; margin-bottom: 10px; } .lp-kv span { color: var(--muted); } .lp-kv b { font-weight: 600; overflow-wrap: anywhere; }
.lp-perms { display: flex; flex-wrap: wrap; gap: 8px; margin: 6px 0 10px; } .lp-perms span { display: inline-flex; gap: 6px; align-items: center; padding: 5px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: rgba(140, 150, 165, .14); color: var(--muted); } .lp-perms span.yes { background: rgba(79, 211, 168, .14); color: var(--green); }
.lp-quote.firm { border-left-color: #3b82f6; }
.lp-quote { border-left: 3px solid var(--gold); padding: 6px 10px; background: var(--soft); border-radius: 0 8px 8px 0; font-size: 13px; margin-bottom: 10px; } .lp-quote small { display: block; color: var(--muted); font-size: 11.5px; }
.lp-do { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; } .lp-do > * { max-width: 100%; }
.lp-inline { display: flex; gap: 8px; width: 100%; flex-wrap: wrap; } .lp-row-btns { display: flex; gap: 8px; flex-wrap: wrap; }
.lp-hist { list-style: none; margin: 0; padding: 0; border-left: 2px solid var(--line); } .lp-hist li { padding: 4px 0 8px 12px; position: relative; } .lp-hist li::before { content: ''; position: absolute; left: -6px; top: 9px; width: 10px; height: 10px; border-radius: 50%; background: var(--gold); }
.lp-hist b { display: block; font-size: 13px; } .lp-hist small { color: var(--muted); font-size: 12px; }
.lp-form { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 12px; margin-bottom: 10px; }
.lp label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; color: var(--muted); font-weight: 600; }
.lp label:not(.lp-check) > .lp-in { flex: none; width: 100%; }
.lp label.lp-check { flex-direction: row; align-items: center; gap: 8px; margin: 6px 0; color: var(--ink); font-size: 13px; flex-wrap: wrap; } .lp label.lp-check.strong { font-weight: 700; }
.lp-login { display: flex; align-items: center; gap: 8px; padding: 8px 0; border-top: 1px solid var(--line); } .lp-login > span { flex: 1; } .lp-login b { display: block; font-size: 13px; } .lp-login small { color: var(--muted); font-size: 12px; }
.lp-tabs { display: flex; gap: 8px; margin-bottom: 12px; align-items: center; }
.lp .lp-tabs button { padding: 9px 14px; border-radius: 9px; border: 1px solid var(--line); background: var(--card); color: var(--ink); font-size: 13px; font-weight: 700; } .lp .lp-tabs button.on { background: linear-gradient(180deg, #f6d27a, #e1ae47); color: #1b1408; border-color: #e1ae47; }
.lp-tabs .lp-in { margin-left: auto; max-width: 240px; }
.lp-strip { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; padding: 12px 16px; margin-bottom: 12px; border: 1px solid var(--line); border-radius: 13px; background: var(--card); font-size: 13px; color: var(--muted); } .lp-strip b { color: var(--ink); font-size: 17px; margin-right: 4px; } .lp-strip b.gold { font-size: 13px; color: var(--gold); }
.lp-list { margin: 0; padding-left: 18px; font-size: 13.5px; line-height: 1.7; }
.lp-backdrop { position: fixed; inset: 0; z-index: 2100; background: rgba(4, 10, 20, .6); display: flex; align-items: center; justify-content: center; padding: 20px; }
.lp-dialog { width: min(640px, 100%); max-height: 90vh; overflow: auto; border-radius: 14px; background: var(--card); color: var(--ink); border: 1px solid var(--line); box-shadow: 0 20px 60px rgba(0, 0, 0, .4); }
.lp-dialog header, .lp-dialog footer { display: flex; align-items: center; gap: 8px; padding: 12px 16px; } .lp-dialog header { border-bottom: 1px solid var(--line); } .lp-dialog header b { flex: 1; font-size: 15px; } .lp-dialog footer { justify-content: flex-end; border-top: 1px solid var(--line); }
.lp-body { padding: 14px 16px; font-size: 14px; } .lp-body h3 { margin: 10px 0 4px; font-size: 13px; color: var(--muted); text-transform: uppercase; letter-spacing: .05em; }
.lp-secret { display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 9px; background: var(--soft); border: 1px dashed var(--gold); } .lp-secret code { flex: 1; font-size: 15px; letter-spacing: .03em; overflow-wrap: anywhere; }
.lp-toast { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); z-index: 2200; padding: 10px 16px; border-radius: 10px; background: #0f2a44; color: #fff; font-size: 13.5px; box-shadow: 0 10px 30px rgba(0, 0, 0, .3); }
@media (max-width: 1100px) { .lp-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } .lp-grid2, .lp-split { grid-template-columns: 1fr; } }
@media (max-width: 800px) { .lp-frame { grid-template-columns: 1fr; } .lp-side { position: static; flex-direction: row; flex-wrap: wrap; } .lp-glabel, .lp-side-note, .lp-who { display: none; } .lp-kv, .lp-form { grid-template-columns: 1fr 1fr; } }
@media print { .lp-side, .lp-actions, .lp-top { display: none !important; } .lp-frame { display: block; } .lp.portal { position: static; } }
</style>
