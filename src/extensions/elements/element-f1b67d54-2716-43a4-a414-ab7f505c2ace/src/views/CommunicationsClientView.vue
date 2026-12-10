<template>
  <div class="cx-page cm">
    <div class="cx-panel cx-titlebar">
      <span class="cx-title-ico"><HhIcon name="messages" /></span>
      <div><h1>Communications</h1><p>Every call, email, and text connected to the right contact, property, and deal.</p></div>
      <div class="cm-ch"><span v-for="c in channels" :key="c.name" :class="{ off: !c.on }"><HhIcon :name="c.on ? 'checkCircle' : 'alert'" /> {{ c.name }}</span></div>
      <div class="cx-title-actions">
        <button class="cx-btn" @click="go('/settings')"><HhIcon name="link" /> Integrations ({{ activeIntegrations }})</button>
        <button class="cx-btn gold" @click="go('/settings')"><HhIcon name="settings" /> Manage</button>
      </div>
    </div>

    <div class="cm-kpis">
      <button v-for="k in kpis" :key="k.label" class="cm-kpi" :class="{ hi: k.hi }" @click="k.go ? go(k.go) : setFilter(k.filter)"><span class="cm-kpi-ico"><HhIcon :name="k.icon" :size="24" /></span><div><span>{{ k.label }}</span><strong>{{ k.value }}</strong></div></button>
    </div>

    <div class="cx-panel cm-bar">
      <span class="cm-bar-label"><HhIcon name="filter" /> Channel</span>
      <div class="cx-tabs flat"><button v-for="c in filters" :key="c" :class="{ on: filter === c }" @click="setFilter(c)">{{ c }}</button></div>
      <span class="cm-bar-sp"></span>
      <button class="cx-btn sm" :disabled="busy" @click="sync"><HhIcon name="refresh" /> {{ busy ? 'Syncing…' : 'Sync Podio & smrtPhone' }}</button>
      <button class="cx-btn sm" @click="go('/follow-ups')"><HhIcon name="plus" /> Create Task</button>
      <button class="cx-btn sm" @click="go('/calendar')"><HhIcon name="calendar" /> Schedule Call</button>
      <button class="cx-btn sm" @click="go('/acquisitions')"><HhIcon name="link" /> Link to Deal</button>
    </div>

    <div class="cm-inbox"><CommunicationsView ref="inbox" /></div>

    <div class="cm-foot">
      <div class="cx-panel cm-tip"><HhIcon name="sparkles" :size="22" /><div><b>HawkAI Suggested Reply</b><small>Open a conversation and use the quick replies under the message box, or ask HawkAI to draft one.</small></div><button class="cx-btn gold sm" @click="go('/hawkai')"><HhIcon name="send" /> Ask HawkAI</button></div>
      <div class="cx-panel cm-tip"><HhIcon name="calendarCheck" :size="22" /><div><b>Next Action</b><small>{{ dueToday }} follow-up{{ dueToday === 1 ? '' : 's' }} due today.</small></div><button class="cx-btn gold sm" @click="go('/follow-ups')"><HhIcon name="plus" /> Create Follow-Up Task</button></div>
      <div class="cx-panel cm-tip"><HhIcon name="shield" :size="22" /><div><b>Audit History</b><small>Every message and status change is recorded in the audit log.</small></div><button class="cx-btn sm" @click="go('/team')">View All <HhIcon name="arrowRight" /></button></div>
    </div>
  </div>
</template>

<script>
import CommunicationsView from './CommunicationsView.vue';
const MAP = { All: 'All', Text: 'SMS', Calls: 'Calls', Email: 'Email', smrtPhone: 'smrtPhone', Podio: 'Podio', Buyers: 'Buyers' };
export default {
  name: 'CommunicationsClientView',
  components: { CommunicationsView },
  emits: ['navigate'],
  data: () => ({ threads: [], tasks: [], settings: null, filter: 'All', busy: false }),
  computed: {
    filters() { return Object.keys(MAP); },
    integrations() { return (this.settings && this.settings.integrations) || []; },
    activeIntegrations() { return this.integrations.filter(i => i.status === 'active').length; },
    channels() { const on = n => this.integrations.some(i => i.name.includes(n) && i.status === 'active'); return [{ name: 'Phone', on: on('smrtPhone') }, { name: 'Email', on: true }, { name: 'Text', on: on('Twilio') }]; },
    dueToday() { const t = new Date().toLocaleDateString('en-US'); return this.tasks.filter(x => !x.done && x.dueDate && new Date(x.dueDate).toLocaleDateString('en-US') === t).length; },
    kpis() {
      const T = this.threads, last = t => (t.messages || [])[t.messages.length - 1];
      return [{ label: 'Unread', icon: 'mail', value: T.filter(t => t.unread).length, filter: 'All' },
        { label: 'Calls', icon: 'phone', value: T.filter(t => t.type === 'Calls').length, filter: 'Calls' },
        { label: 'Awaiting Our Reply', icon: 'message', value: T.filter(t => { const m = last(t); return m && m.sender === 'contact'; }).length, filter: 'All' },
        { label: 'Conversations', icon: 'users', value: T.length, filter: 'All' },
        { label: 'Follow-ups Due Today', icon: 'calendar', value: this.dueToday, go: '/follow-ups', hi: true }];
    }
  },
  async mounted() {
    const J = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    const [c, t, s] = await Promise.all([J('/api/v1/communications'), J('/api/v1/tasks'), J('/api/v1/settings')]);
    this.threads = (c && c.threads) || []; this.tasks = (t && t.tasks) || []; this.settings = s;
  },
  methods: {
    go(p) { this.$emit('navigate', p); },
    setFilter(f) { this.filter = f; if (this.$refs.inbox) this.$refs.inbox.channelFilter = MAP[f] || 'All'; },
    async sync() { this.busy = true; try { if (this.$refs.inbox && this.$refs.inbox.syncPodioAndSmrtPhone) await this.$refs.inbox.syncPodioAndSmrtPhone(); } finally { this.busy = false; } }
  }
};
</script>

<style scoped>
.cm-ch { display: flex; gap: 16px; padding-left: 18px; border-left: 1px solid rgba(233, 196, 106, .5); font-size: 16px; color: #fff; font-weight: 600; }
.cm-ch span { display: flex; gap: 6px; align-items: center; } .cm-ch .hh-icon { color: #2fd47a; } .cm-ch .off { color: var(--cx-sub); } .cm-ch .off .hh-icon { color: #f0a03c; }
.cm-kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; }
.cm-kpi { display: flex; gap: 14px; align-items: center; padding: 12px 16px; border-radius: 14px; border: 1px solid #d6e0ee; background: #f7f9fd; cursor: pointer; text-align: left; transition: transform .15s; }
.cm-kpi:hover { transform: translateY(-1px); } .cm-kpi span { display: block; font-size: 14px; font-weight: 700; color: #0c1a33; } .cm-kpi strong { font-size: 28px; font-weight: 800; color: #0c1a33; line-height: 1.1; }
.cm-kpi-ico { flex: none; width: 48px; height: 48px; border-radius: 12px; display: grid !important; place-items: center; background: linear-gradient(180deg, #12305e, #0a1d3c); color: var(--cx-gold) !important; }
.cm-kpi.hi { background: linear-gradient(180deg, #fff6d8, #f7e3a8); border-color: #ecd28f; }
.cm-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 10px 14px; }
.cm-bar-label { display: flex; gap: 6px; align-items: center; font-weight: 700; font-size: 13px; color: var(--cx-gold); } .cm-bar-sp { flex: 1; }
.cm-inbox { border-radius: 14px; overflow: hidden; }
.cm-foot { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.cm-tip { display: flex; gap: 12px; align-items: center; color: var(--cx-gold); } .cm-tip > div { flex: 1; } .cm-tip b { display: block; color: #fff; font-size: 14px; } .cm-tip small { color: var(--cx-sub); font-size: 12px; }
@media (max-width: 1300px) { .cm-kpis { grid-template-columns: repeat(3, 1fr); } .cm-foot { grid-template-columns: 1fr; } .cm-ch { display: none; } }
</style>
