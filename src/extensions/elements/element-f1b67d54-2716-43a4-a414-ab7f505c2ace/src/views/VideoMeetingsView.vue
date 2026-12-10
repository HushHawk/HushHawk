<template>
  <div class="cx-page videomeet">
    <div class="cx-panel vm-title">
      <span class="vm-cam"><HhIcon name="video" /></span>
      <div class="vm-title-text"><h1>Video Meetings</h1><p>Meet. Collaborate. Execute.</p></div>
      <div class="vm-divider"></div>
      <div class="vm-sub">Company Meeting &amp; Collaboration Center</div>
      <div class="vm-actions">
        <button class="cx-btn gold" @click="startNow"><HhIcon name="video" /> Start Meeting Now</button>
        <button class="cx-btn" @click="go('/calendar')"><HhIcon name="calendar" /> Schedule Meeting</button>
        <button class="cx-btn" @click="joinByLink"><HhIcon name="link" /> Join by Link</button>
      </div>
    </div>

    <div class="vm-platforms">
      <button v-for="p in platforms" :key="p.name" class="vm-platform" :class="{ primary: p.primary, dark: p.dark }" :title="p.note" @click="pick(p)">
        <span class="vm-p-ico"><HhIcon :name="p.icon" /></span><b>{{ p.name }}</b>
        <small v-if="p.badge" class="vm-badge" :class="p.badgeClass">{{ p.badge }}</small>
      </button>
    </div>

    <div class="vm-tabs">
      <button v-for="t in tabs" :key="t" :class="{ on: tab === t }" @click="tab = t">{{ t }}</button>
      <span class="vm-sync"><HhIcon name="calendar" /> Calendar Sync (Optional) <HhIcon name="chevronDown" /></span>
    </div>

    <div class="cx-row vm-main">
      <div class="cx-panel light">
        <div class="cx-head">
          <span class="cx-ico"><HhIcon name="calendar" /></span><div><h3>{{ tab === 'Upcoming Meetings' ? 'Upcoming Meetings' : tab }} <small class="cx-muted" v-if="tab === 'Upcoming Meetings'">(Next 7 Days)</small></h3></div>
          <div class="cx-head-right" v-if="tab === 'Upcoming Meetings'">
            <span class="vm-range"><HhIcon name="calendar" /> {{ rangeLabel }}</span>
            <button class="cx-btn gold sm" @click="go('/calendar')"><HhIcon name="plus" /> Schedule Meeting</button>
          </div>
        </div>
        <template v-if="tab === 'Upcoming Meetings'">
          <div v-if="upcoming.length" class="cx-table-wrap">
            <table class="cx-table light">
              <thead><tr><th>Date</th><th>Time</th><th>Meeting Title</th><th>Platform</th><th>Host</th><th>Property / Deal</th><th>Actions</th></tr></thead>
              <tbody>
                <tr v-for="m in upcoming" :key="m.id" :class="{ sel: selected && selected.id === m.id }" @click="selected = m">
                  <td>{{ m.dayLabel }}</td><td>{{ m.time }}</td><td><b>{{ m.title }}</b></td><td>{{ m.platform }}</td><td>{{ m.rep || '—' }}</td>
                  <td><span class="vm-pill">{{ m.address || 'Company' }}</span></td>
                  <td><button class="cx-btn green sm" :disabled="!m.link" :title="m.link ? 'Open the meeting link' : 'No meeting link on this appointment'" @click.stop="open(m.link)"><HhIcon name="play" /> Join</button></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="cx-empty">{{ loaded ? 'No meetings in the next 7 days. Use Schedule Meeting to add one.' : 'Loading…' }}</div>
        </template>
        <div v-else-if="tab === 'Settings'" class="cx-empty">Connect a meeting platform to create links automatically and bring recordings in. <b>Jitsi Meet</b> works now with no account.</div>
        <div v-else class="cx-empty">Meeting history, recordings and transcripts appear here once a meeting platform is connected.</div>
      </div>

      <div class="vm-right">
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="calendar" /></span><div><h3>Today's Schedule — {{ todayLabel }}</h3></div></div>
          <ul v-if="today.length" class="vm-today">
            <li v-for="m in today" :key="'t' + m.id"><i></i><b>{{ m.time }}</b><span>{{ m.title }}</span></li>
          </ul>
          <div v-else class="cx-empty">Nothing scheduled today.</div>
        </div>
        <div class="cx-panel light">
          <div class="cx-head"><span class="cx-ico"><HhIcon name="video" /></span><div><h3>Selected Meeting Details</h3></div></div>
          <template v-if="selected">
            <div class="vm-detail-head"><div><b>{{ selected.title }}</b><small>{{ selected.address || 'Company meeting' }}</small></div><span class="cx-chip green">Confirmed</span></div>
            <ul class="vm-detail">
              <li><span><HhIcon name="calendar" /> Date &amp; Time:</span><b>{{ selected.dayLabel }} • {{ selected.time }}</b></li>
              <li><span><HhIcon name="user" /> Host:</span><b>{{ selected.rep || '—' }}</b></li>
              <li><span><HhIcon name="users" /> Attendees:</span><b>{{ selected.contactName || '—' }}</b></li>
              <li><span><HhIcon name="edit" /> Agenda:</span><b>{{ selected.notes || '—' }}</b></li>
            </ul>
            <div class="vm-detail-actions">
              <button class="cx-btn green" :disabled="!selected.link" @click="open(selected.link)"><HhIcon name="play" /> Open Meeting Link</button>
              <button class="cx-btn" @click="go('/tasks')"><HhIcon name="checkSquare" /> Create Tasks</button>
              <button class="cx-btn" @click="go('/calendar')"><HhIcon name="calendar" /> Add to Calendar</button>
            </div>
          </template>
          <div v-else class="cx-empty">Select a meeting to see its details.</div>
        </div>
      </div>
    </div>

    <div class="cx-row vm-bottom">
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="play" /></span><div><h3>Meeting History &amp; Recordings</h3></div></div>
        <div class="cx-tabs"><button class="on">All Meetings ({{ past.length }})</button><button>Recordings (0)</button><button>Transcripts (0)</button><button>Action Items (0)</button></div>
        <ul v-if="past.length" class="cx-list vm-history"><li v-for="m in past" :key="'h' + m.id"><span class="cx-muted">{{ m.dayLabel }}</span><b>{{ m.title }}</b><span class="cx-chip gray">{{ m.completed ? 'Completed' : 'Held' }}</span></li></ul>
        <div v-else class="cx-empty">No past meetings yet.</div>
      </div>
      <div class="cx-panel light">
        <div class="cx-head"><img class="vm-hawk" src="/icons/brand/hushhawk-emblem.svg" alt=""><div><h3>HawkAI™ Meeting Intelligence</h3></div><div class="cx-head-right"><span class="cx-chip gray">Auto Summary &amp; Action Items</span></div></div>
        <div class="cx-empty">Summaries, key decisions and action items are created from meeting recordings.<br>Connect Zoom, Google Meet or Teams recordings and an AI account to turn this on.</div>
      </div>
      <div class="cx-panel light">
        <div class="cx-head"><span class="cx-ico"><HhIcon name="star" /></span><div><h3>Action Items</h3></div></div>
        <div class="cx-empty">No action items yet.</div>
        <button class="cx-btn gold block" style="margin-top:10px" @click="go('/tasks')"><HhIcon name="check" /> Create Tasks from Meeting</button>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'VideoMeetingsView',
  data() {
    return {
      loaded: false, events: [], selected: null, tab: 'Upcoming Meetings',
      tabs: ['Upcoming Meetings', 'Meeting History', 'Recordings & Notes', 'Settings'],
      platforms: [
        { name: 'Zoom', icon: 'video', primary: true, badge: 'Primary', badgeClass: 'gold', note: 'Not connected yet', url: 'https://zoom.us/start' },
        { name: 'Google Meet', icon: 'dot', note: 'Opens Google Meet', url: 'https://meet.google.com/new' },
        { name: 'GoTo Meeting', icon: 'dot', note: 'Opens GoTo Meeting', url: 'https://meet.goto.com/' },
        { name: 'Microsoft Teams', icon: 'dot', note: 'Opens Microsoft Teams', url: 'https://teams.microsoft.com/' },
        { name: 'Cisco Webex', icon: 'dot', note: 'Opens Webex', url: 'https://web.webex.com/' },
        { name: 'RingCentral®', icon: 'dot', note: 'Opens RingCentral', url: 'https://v.ringcentral.com/' },
        { name: 'Slack Huddles', icon: 'message', note: 'Opens Slack', url: 'https://app.slack.com/' },
        { name: 'Jitsi Meet', icon: 'loader', badge: 'Works now', badgeClass: 'green', note: 'Starts a private room right away, no account needed', jitsi: true },
        { name: 'HushHawk Meeting Room™', icon: 'emblem', dark: true, badge: 'Planned', badgeClass: 'blue', note: 'Planned' }
      ]
    };
  },
  computed: {
    normalized() {
      const linkIn = e => { const m = String(`${e.notes || ''} ${e.address || ''}`).match(/https?:\/\/\S+/); return m ? m[0] : ''; };
      const platformOf = link => /zoom/i.test(link) ? 'Zoom' : /meet\.google/i.test(link) ? 'Google Meet' : /teams/i.test(link) ? 'Teams' : /webex/i.test(link) ? 'Webex' : /jit\.si/i.test(link) ? 'Jitsi Meet' : /goto/i.test(link) ? 'GoTo Meeting' : 'In person';
      return this.events.map(e => {
        const link = linkIn(e);
        const d = new Date(`${e.date}T12:00:00`);
        return { ...e, link, platform: platformOf(link), when: d, dayLabel: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) };
      });
    },
    startOfToday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; },
    upcoming() { const end = new Date(this.startOfToday.getTime() + 7 * 86400000); return this.normalized.filter(m => m.when >= this.startOfToday && m.when < end); },
    today() { const end = new Date(this.startOfToday.getTime() + 86400000); return this.normalized.filter(m => m.when >= this.startOfToday && m.when < end); },
    past() { return this.normalized.filter(m => m.when < this.startOfToday).slice(-6).reverse(); },
    todayLabel() { return new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); },
    rangeLabel() { const s = this.startOfToday, e = new Date(s.getTime() + 6 * 86400000); const f = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); return `${f(s)} – ${f(e)}, ${e.getFullYear()}`; }
  },
  async mounted() {
    try { const r = await fetch('/api/v1/calendar'); if (r.ok) this.events = (await r.json()).events || []; } catch (e) { /* empty state */ }
    this.loaded = true;
    this.selected = this.upcoming[0] || null;
  },
  methods: {
    go(path, e) { if (e) e.preventDefault(); if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path; },
    open(url) { if (url && /^https?:\/\//.test(url)) window.open(url, '_blank', 'noopener'); },
    startNow() {
      const id = Array.from(crypto.getRandomValues(new Uint8Array(6))).map(b => b.toString(16).padStart(2, '0')).join('');
      this.open(`https://meet.jit.si/HushHawk-${id}`);
    },
    joinByLink() { const url = window.prompt('Paste the meeting link (Zoom, Google Meet, Teams, Webex, Jitsi…):'); if (url && /^https:\/\//i.test(url.trim())) this.open(url.trim()); },
    pick(p) { if (p.jitsi) this.startNow(); else if (p.url) this.open(p.url); }
  }
};
</script>

<style scoped>
.vm-title { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 18px; }
.vm-cam { font-size: 44px; line-height: 1; }
.vm-title-text h1 { margin: 0; font-size: 32px; font-weight: 800; color: #fff; } .vm-title-text p { margin: 0; font-size: 16px; font-weight: 700; color: #dbe5f5; }
.vm-divider { width: 2px; align-self: stretch; background: linear-gradient(180deg, transparent, #f1c75b, transparent); }
.vm-sub { font-size: 18px; color: #fff; font-weight: 600; flex: 1; min-width: 200px; }
.vm-actions { display: flex; gap: 10px; flex-wrap: wrap; }
.vm-platforms { display: grid; grid-template-columns: repeat(9, minmax(0, 1fr)); gap: 10px; }
.vm-platform { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; min-height: 92px; border-radius: 12px; border: 1px solid #c9d5e8; background: #f7f9fd; color: #0c1a33; cursor: pointer; font: 800 14px/1.15 'Plus Jakarta Sans', Arial, sans-serif; text-align: center; padding: 8px; }
.vm-platform.primary { border: 2px solid #f1c75b; background: #0d1f3f; color: #fff; box-shadow: 0 0 14px rgba(241, 199, 91, .35); }
.vm-platform.dark { background: linear-gradient(180deg, #123a73, #0b2550); color: #fff; border-color: #3e84de; }
.vm-p-ico { font-size: 28px; line-height: 1; }
.vm-badge { padding: 2px 9px; border-radius: 999px; font-size: 10.5px; font-weight: 800; }
.vm-badge.gold { background: #f1c75b; color: #1a1407; } .vm-badge.green { background: #1d9a55; color: #fff; } .vm-badge.blue { background: #2a6fc9; color: #fff; }
.vm-tabs { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.vm-tabs button { flex: 1; min-width: 160px; padding: 11px 14px; border-radius: 10px; border: 1px solid rgba(64, 140, 230, .55); background: #0b1d3d; color: #fff; font: 800 15px 'Plus Jakarta Sans', Arial, sans-serif; cursor: pointer; }
.vm-tabs button.on { background: linear-gradient(180deg, #f8d66c, #dfa835); color: #18130a; border-color: #f1c75b; }
.vm-sync { padding: 10px 14px; border-radius: 10px; background: #f7f9fd; color: #0c1a33; font-weight: 700; font-size: 13px; }
.vm-main { grid-template-columns: minmax(0, 2.1fr) minmax(300px, 1fr); }
.cx-panel.light { background: #f7f9fd; border-color: #c9d5e8; color: #13213a; }
.cx-panel.light .cx-head h3 { color: #0c1a33; } .cx-panel.light .cx-empty { color: #4a5a75; border-color: #b9c7dd; } .cx-panel.light .cx-list li { color: #13213a; }
.cx-panel.light .cx-tabs button { background: #e9eef7; color: #13213a; border-color: #c9d5e8; } .cx-panel.light .cx-tabs button.on { background: linear-gradient(180deg, #f8d66c, #dfa835); }
.vm-range { padding: 5px 10px; border-radius: 8px; background: #fff; border: 1px solid #c9d5e8; font-size: 12.5px; font-weight: 700; }
.vm-pill { padding: 3px 10px; border-radius: 999px; background: #dcebfb; color: #0c3a73; font-size: 12px; font-weight: 700; }
.cx-table tr.sel td { background: #fff4cf; }
.vm-right { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.vm-today { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.vm-today li { display: grid; grid-template-columns: 4px 70px 1fr; gap: 10px; align-items: center; font-size: 13.5px; }
.vm-today li i { width: 4px; height: 22px; border-radius: 2px; background: #1d9a55; }
.vm-detail-head { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 8px; } .vm-detail-head b { display: block; font-size: 16px; } .vm-detail-head small { color: #4a5a75; }
.vm-detail { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 5px; font-size: 13px; }
.vm-detail li { display: grid; grid-template-columns: 130px 1fr; gap: 8px; }
.vm-detail-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.vm-bottom { grid-template-columns: 1fr 1.1fr 1fr; }
.vm-history li { display: grid; grid-template-columns: 110px 1fr auto; gap: 8px; }
.vm-hawk { width: 34px; height: 34px; }
@media (max-width: 1300px) { .vm-platforms { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
