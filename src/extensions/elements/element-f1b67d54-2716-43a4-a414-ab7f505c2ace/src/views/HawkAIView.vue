<template>
  <div class="cx-page hawkai">
    <!-- Title bar -->
    <div class="cx-panel hk-title">
      <div class="hk-eagle" aria-hidden="true"><img src="/images/brand/hushhawk-mark.png" alt=""></div>
      <div class="hk-title-text">
        <h1>HawkAI™ Intelligence Center</h1>
        <p>The AI Command Center for Your Real Estate Business</p>
      </div>
      <div class="hk-divider"></div>
      <div class="hk-motto">Analyze • Recommend • Create • Prioritize • Execute (With Approval)</div>
      <span class="cx-tag" :class="aiConnected ? 'green' : ''">{{ aiConnected ? 'AI CONNECTED' : 'BASIC MODE' }}</span>
    </div>

    <!-- KPIs -->
    <div class="cx-row hk-kpis">
      <div class="cx-panel cx-kpi" v-for="k in kpis" :key="k.label">
        <span class="cx-kpi-ico" v-html="k.icon"></span>
        <div><span>{{ k.label }}</span><strong>{{ k.value }}</strong><small v-if="k.note" class="cx-muted">{{ k.note }}</small></div>
      </div>
    </div>

    <div class="cx-row hk-main">
      <!-- AI Agents -->
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico" v-html="icons.zap"></span><div><h3>AI Agents</h3><p>Specialized AI for every part of your business</p></div></div>
        <ul class="hk-agents">
          <li v-for="(a, i) in agents" :key="a.name" :class="{ on: i === agentIndex }" @click="agentIndex = i">
            <span class="hk-agent-ico" v-html="icons[a.icon]"></span>
            <div><b>{{ a.name }}</b><small>{{ a.desc }}</small></div>
            <span class="hk-agent-state"><i class="cx-dot" :class="aiConnected ? 'green' : 'amber'"></i>{{ aiConnected ? 'Active' : 'Basic' }}</span>
          </li>
        </ul>
      </div>

      <!-- Ask HawkAI -->
      <div class="cx-panel hk-ask">
        <div class="cx-head">
          <span class="cx-ico" v-html="icons.text"></span><div><h3>Ask HawkAI™</h3></div>
          <div class="cx-head-right">
            <label class="hk-scope">Scope: <select v-model="scope"><option>Entire Company</option><option>{{ agents[agentIndex].name }}</option></select></label>
            <span class="hk-scope hk-src">Sources: <label v-for="x in ['Properties', 'Leads', 'County Data']" :key="x"><input v-model="sources" type="checkbox" :value="x" /> {{ x }}</label></span>
          </div>
        </div>
        <div class="hk-chat" ref="chat">
          <div v-if="!messages.length" class="hk-msg hk-q"><span class="hk-avatar"><HhIcon name="user" /></span><div class="hk-bubble">What should our company focus on today?</div></div>
          <div v-for="(m, i) in messages" :key="i" class="hk-msg" :class="m.role === 'user' ? 'hk-q' : 'hk-a'">
            <span class="hk-avatar" v-if="m.role === 'user'"><HhIcon name="user" /></span>
            <img v-else class="hk-avatar img" src="/images/brand/hushhawk-mark.png" alt="">
            <div class="hk-bubble">
              <b v-if="m.role !== 'user'" class="hk-rec">HawkAI™ Recommendation</b>
              <div class="hk-text">{{ m.text }}</div>
              <div v-if="m.actions && m.actions.length" class="hk-suggest">
                <button v-for="a in m.actions" :key="a.label" class="cx-btn sm" @click="ask(a.query || a.label)">{{ a.label }}</button>
              </div>
            </div>
          </div>
          <div v-if="thinking" class="hk-msg hk-a"><img class="hk-avatar img" src="/images/brand/hushhawk-mark.png" alt=""><div class="hk-bubble"><span class="hk-typing"><i></i><i></i><i></i></span></div></div>
        </div>
        <form class="hk-input" @submit.prevent="ask(question)">
          <input v-model="question" class="cx-input" :placeholder="listening ? 'Listening… speak your question' : 'Ask about leads, properties, tasks, mail, county data…'" :disabled="thinking" />
          <button type="button" class="cx-btn hk-mic" :class="{ on: listening }" :disabled="thinking" :title="listening ? 'Stop listening' : 'Speak your question'" :aria-label="listening ? 'Stop listening' : 'Speak your question'" @click="toggleMic"><HhIcon name="mic" /></button>
          <button class="cx-btn gold" :disabled="thinking || !question.trim()" :title="question.trim() ? '' : 'Type a question first'">Ask</button>
        </form>
        <p v-if="micNote" class="hk-micnote">{{ micNote }}</p>
        <div class="hk-ask-actions">
          <button class="cx-btn" @click="newConversation"><HhIcon name="plus" /> New Conversation</button>
          <button class="cx-btn" @click="ask('What should our company focus on today?')">Today's Focus</button>
          <button class="cx-btn" :disabled="thinking" title="Ask HawkAI for an executive report and download it" @click="generateReport"><HhIcon name="file" /> Generate Report</button>
          <button class="cx-btn gold" disabled title="AI actions need an AI account to be connected"><HhIcon name="check" /> Review Actions (0)</button>
        </div>
      </div>

      <!-- Right column -->
      <div class="hk-right">
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico" v-html="icons.calendar"></span><div><h3>Today's Executive Briefing</h3></div></div>
          <ul class="hk-brief">
            <li><span class="hk-b-ico green"><HhIcon name="target" /></span><b>Opportunities Identified</b><em>{{ briefing.opportunities }}</em></li>
            <li><span class="hk-b-ico amber"><HhIcon name="alert" /></span><b>Deadline Risk</b><em>{{ briefing.deadlines }}</em></li>
            <li><span class="hk-b-ico red"><HhIcon name="hand" /></span><b>Handoff Blockers</b><em>{{ briefing.blockers }}</em></li>
            <li><span class="hk-b-ico green"><HhIcon name="check" /></span><b>Next Steps (Priority)</b><em class="small">{{ briefing.next }}</em></li>
          </ul>
        </div>
        <div class="cx-panel">
          <div class="cx-head"><span class="cx-ico" v-html="icons.layers"></span><div><h3>Review &amp; Approve – AI Action Queue</h3></div></div>
          <div class="cx-empty">No AI actions are waiting.<br>When HawkAI prepares a mailer, calls or offer packages, they appear here for your approval first.</div>
          <button class="cx-btn gold block" disabled title="No AI actions are waiting for approval" style="margin-top:10px"><HhIcon name="check" /> Approve Selected Actions (0)</button>
        </div>
      </div>
    </div>

    <!-- Connected intelligence -->
    <div class="cx-panel">
      <div class="cx-head"><span class="cx-ico" v-html="icons.layers"></span><div><h3>Connected Intelligence — Your HushHawk Ecosystem</h3></div></div>
      <div class="hk-tiles">
        <a v-for="t in tiles" :key="t.name" class="cx-tile" :href="t.path" @click="go(t.path, $event)">
          <span class="hk-tile-ico"><HhIcon :name="t.emoji" /></span><b>{{ t.name }}</b><small>{{ t.desc }}</small>
        </a>
      </div>
    </div>

    <div class="cx-row hk-bottom">
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico" v-html="icons.file"></span><div><h3>Recent AI Activity &amp; Audit History</h3></div></div>
        <ul v-if="activity.length" class="cx-list hk-activity">
          <li v-for="a in activity" :key="a.id"><span class="cx-dot green"></span><span class="hk-act-text">{{ a.text }}</span><span class="cx-muted">{{ a.time }}</span></li>
        </ul>
        <div v-else class="cx-empty">No HawkAI activity yet. Questions you ask appear here.</div>
      </div>
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico" v-html="icons.database"></span><div><h3>Usage &amp; Costs <small class="cx-muted">(This Month)</small></h3></div></div>
        <ul class="cx-list hk-usage">
          <li><span>AI Requests / Actions</span><b>{{ usage.requests }}</b></li>
          <li><span>Data Processing (Records)</span><b>{{ usage.records }}</b></li>
          <li><span>Estimated AI Service Cost</span><b>{{ aiConnected ? '—' : '$0.00' }}</b></li>
        </ul>
        <div class="hk-plan" :class="{ off: !aiConnected }">{{ aiConnected ? 'AI connected' + (aiModel ? ' — ' + aiModel : '') : 'Basic mode — connect an AI account for full answers' }}</div>
      </div>
      <div class="cx-panel">
        <div class="cx-head"><span class="cx-ico" v-html="icons.file"></span><div><h3>Knowledge Center / SOPs</h3></div></div>
        <ul class="cx-list hk-kb">
          <li v-for="k in knowledge" :key="k"><span class="hk-kb-ico"><HhIcon name="book" /></span><span>{{ k }}</span><button class="cx-btn sm" title="Upload this document in the Document Center" @click="go('/document-center')">Add <HhIcon name="arrowRight" /></button></li>
        </ul>
      </div>
    </div>

    <div class="cx-footer-bar"><span class="cx-gold"><HhIcon name="shield" /></span><b>Authorization Required:</b> HawkAI™ provides recommendations, analysis and prepared actions. No external communications, paid services, or transactions will be executed automatically without your review and approval.</div>
  </div>
</template>

<script>
import { icons } from '../icons.js';
import { taskDueDay } from './taskDue.js';
import { startDictation } from '@/_front/helpers/voiceInput.js';

const API = '/api/v1';
const fmtTime = d => { try { return new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } };
const fmtWhen = d => { const x = new Date(d); return x.toDateString() === new Date().toDateString() ? fmtTime(x) : x.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + fmtTime(x); };

export default {
  name: 'HawkAIView',
  data() {
    return {
      icons,
      listening: false, micNote: '', stopMic: null,
      aiConnected: false, aiModel: '',
      scope: 'Entire Company', sources: ['Properties', 'Leads', 'County Data'],
      agentIndex: 0,
      agents: [
        { name: 'Data & Research', desc: 'Records, comps, market & trends', icon: 'database' },
        { name: 'Acquisitions', desc: 'Find, analyze & prioritize deals', icon: 'house' },
        { name: 'Dispositions', desc: 'Buyer demand, pricing & exit strategy', icon: 'handshake' },
        { name: 'Marketing', desc: 'Campaigns, mailers & lead response', icon: 'megaphone' },
        { name: 'Operations', desc: 'Tasks, workflows & team performance', icon: 'settings' },
        { name: 'Finance', desc: 'Deal analysis, ROI & cash flow', icon: 'dollar' }
      ],
      tiles: [
        { name: 'CrownKey™', desc: 'Property Intelligence', path: '/properties', emoji: 'crown' },
        { name: 'HawkRadar™', desc: 'Opportunity Scanning', path: '/county-data', emoji: 'target' },
        { name: 'SkipBuddy™', desc: 'Lead & Contact Data', path: '/skip-tracing', emoji: 'users' },
        { name: 'HawkMail™', desc: 'Direct Mail & Campaigns', path: '/direct-mail', emoji: 'mail' },
        { name: 'HawkListen™', desc: 'Social & Market Listening', path: '/digital-intelligence', emoji: 'radar' },
        { name: 'HawkRank™', desc: 'SEO & Online Visibility', path: '/digital-intelligence', emoji: 'signal' },
        { name: 'HawkReach™', desc: 'Multi-Platform Distribution', path: '/marketing', emoji: 'link' }
      ],
      knowledge: ['HawkAI™ Playbook — Best Practices', 'Training Videos — AI Workflows', 'SOPs — AI, Marketing, Mailers & More'],
      kpiData: { opportunities: null, tasks: null },
      briefing: { opportunities: '…', deadlines: '…', blockers: '…', next: '…' },
      activity: [],
      usage: { requests: 0, records: '—' },
      messages: [],
      question: '',
      thinking: false
    };
  },
  computed: {
    kpis() {
      return [
        { label: 'New Opportunities', value: this.kpiData.opportunities ?? '—', note: 'seller leads, last 7 days', icon: icons.crown },
        { label: 'Tasks Needing Attention', value: this.kpiData.tasks ?? '—', note: 'open tasks', icon: icons.tasks },
        { label: 'AI Actions Awaiting Approval', value: 0, icon: icons.layers },
        { label: 'Hours Saved (Estimated)', value: '—', note: 'tracked once AI actions run', icon: icons.clock }
      ];
    }
  },
  mounted() { this.load(); try { const q = new URLSearchParams(window.location.search).get('q'); if (q) this.question = q; } catch (e) { /* no query */ } },
  methods: {
    async getJson(path) { const r = await fetch(API + path); if (!r.ok) throw new Error(r.status); return r.json(); },
    async load() {
      const [leads, tasks, act] = await Promise.allSettled([this.getJson('/seller-leads'), this.getJson('/tasks'), this.getJson('/ai/activity')]);
      const weekAgo = Date.now() - 7 * 86400000;
      if (leads.status === 'fulfilled') {
        const rows = (leads.value.leads || leads.value.rows || leads.value || []).filter(l => !l.leadKind || ['SELLER', 'NEEDS_REVIEW'].includes(l.leadKind));
        const fresh = rows.filter(l => l.date && new Date(l.date).getTime() >= weekAgo);
        this.kpiData.opportunities = fresh.length;
        this.briefing.opportunities = `${fresh.length} new seller lead${fresh.length === 1 ? '' : 's'} this week`;
        this.usage.records = rows.length.toLocaleString();
      }
      if (tasks.status === 'fulfilled') {
        const list = Array.isArray(tasks.value) ? tasks.value : (tasks.value.tasks || []);
        const open = list.filter(t => !t.is_completed && !t.completed && !t.done);
        // Same rule as Team & Operations: an open task whose due day is before today.
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const overdue = open.filter(t => { const d = taskDueDay(t); return d != null && d < today.getTime(); });
        this.kpiData.tasks = open.length;
        this.briefing.deadlines = overdue.length ? `${overdue.length} overdue task${overdue.length === 1 ? '' : 's'}` : 'Nothing overdue';
        this.briefing.blockers = open.filter(t => /inspection|title|doc/i.test(t.title || '')).length + ' waiting on documents or inspections';
      } else { this.briefing.deadlines = 'Tasks unavailable'; this.briefing.blockers = '—'; }
      this.briefing.next = 'Work new leads, clear overdue tasks, review County Data signals';
      if (act.status === 'fulfilled') {
        const v = act.value || {};
        this.aiConnected = Boolean(v.aiModel);
        this.aiModel = v.model || '';
        this.usage.requests = Number(v.monthRequests || 0);
        this.activity = (v.activity || []).slice(0, 5).map((a, i) => ({ id: a.at + i, text: `${a.who ? a.who + ': ' : ''}${a.text}`, time: fmtWhen(a.at) }));
      }
    },
    go(path, e) { if (e) e.preventDefault(); if (window.wwLib?.wwApp?.goTo) window.wwLib.wwApp.goTo(path); else window.location.href = path; },
    newConversation() { this.messages = []; this.question = ''; },
    async generateReport() {
      const before = this.messages.length;
      await this.ask('Write an executive report for today: pipeline, new opportunities, deadlines at risk, handoff blockers and the top 5 next steps.');
      const a = this.messages.slice(before).reverse().find(m => m.role === 'ai');
      if (!a || /could not|unauthorized|no answer/i.test(a.text)) return;
      const blob = new Blob(['HawkAI Executive Report – ' + new Date().toLocaleString('en-US') + '\n\n' + a.text], { type: 'text/plain' });
      const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'hawkai-report-' + new Date().toISOString().slice(0, 10) + '.txt'; link.click();
    },
    toggleMic() {
      if (this.listening) { this.stopMic && this.stopMic(); return; }
      this.micNote = ''; this.listening = true;
      this.stopMic = startDictation({
        onText: (text, final) => { this.question = text; if (final) this.stopMic && this.stopMic(); },
        onEnd: err => { this.listening = false; this.stopMic = null; if (err) this.micNote = err; else if (this.question.trim()) this.ask(this.question); }
      });
    },
    async ask(q) {
      q = String(q || '').trim(); if (!q || this.thinking) return;
      this.messages.push({ role: 'user', text: q }); this.question = ''; this.thinking = true;
      this.$nextTick(() => { const c = this.$refs.chat; if (c) c.scrollTop = c.scrollHeight; });
      try {
        const history = this.messages.slice(-8).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }));
        const ctx = (this.scope !== 'Entire Company' ? 'Focus on ' + this.scope + '. ' : '') + (this.sources.length && this.sources.length < 3 ? 'Use only these data sources: ' + this.sources.join(', ') + '. ' : '');
        const r = await fetch(API + '/ai/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: ctx ? ctx + q : q, history, clientHour: new Date().getHours() }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || d.ok === false) throw new Error(d.error || 'HawkAI could not answer right now.');
        const text = String(d.answer || '').replace(/[*#`>]/g, '').replace(/\n{3,}/g, '\n\n').trim();
        this.messages.push({ role: 'ai', text: text || 'No answer.', actions: (d.actions || []).filter(a => a.action === 'PROMPT').slice(0, 3) });
        this.usage.requests += 1;
        this.activity.unshift({ id: Date.now(), text: `You: ${q.slice(0, 140)}`, time: fmtTime(new Date()) });
        this.activity = this.activity.slice(0, 5);
      } catch (e) {
        this.messages.push({ role: 'ai', text: e.message });
      }
      this.thinking = false;
      this.$nextTick(() => { const c = this.$refs.chat; if (c) c.scrollTop = c.scrollHeight; });
    }
  }
};
</script>

<style scoped>
.hk-title { display: flex; align-items: center; gap: 16px; padding: 12px 18px; flex-wrap: wrap; }
.hk-eagle img { width: 58px; height: 58px; display: block; filter: drop-shadow(0 0 10px rgba(80, 160, 255, .45)); }
.hk-title-text h1 { margin: 0; font-size: 28px; font-weight: 800; color: #fff; letter-spacing: -.01em; }
.hk-title-text p { margin: 2px 0 0; font-size: 15px; color: #dbe5f5; font-weight: 600; }
.hk-divider { width: 2px; align-self: stretch; background: linear-gradient(180deg, transparent, #f1c75b, transparent); margin: 0 6px; }
.hk-motto { flex: 1; font-size: 17px; color: #fff; font-weight: 600; min-width: 220px; }
.hk-kpis { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.hk-kpis .cx-kpi { padding: 12px 16px; }
.hk-main { grid-template-columns: minmax(230px, 1fr) minmax(0, 2.1fr) minmax(280px, 1.35fr); }
.hk-agents { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.hk-agents li { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 9px; border: 1px solid rgba(120, 160, 220, .25); background: #f4f6fb; color: #13213a; cursor: pointer; }
.hk-agents li.on { background: linear-gradient(180deg, #f8d66c, #e4b043); border-color: #f1c75b; }
.hk-agents li > div { flex: 1; min-width: 0; }
.hk-agents b { display: block; font-size: 14px; } .hk-agents small { display: block; font-size: 11px; color: #3b4a63; }
.hk-agent-ico { width: 24px; height: 24px; color: #13213a; display: grid; place-items: center; } .hk-agent-ico :deep(svg) { width: 22px; height: 22px; }
.hk-agent-state { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; color: #13213a; white-space: nowrap; }
.hk-ask { display: flex; flex-direction: column; }
.hk-scope { font-size: 12px; color: #c6d3e8; } .hk-scope select { margin-left: 4px; padding: 4px 8px; border-radius: 6px; border: 1px solid #5a7fb5; background: #fff; color: #13213a; font-size: 12px; }
.hk-chat { flex: 1; min-height: 200px; max-height: 330px; overflow: auto; display: flex; flex-direction: column; gap: 10px; padding: 4px 2px; }
.hk-msg { display: flex; gap: 10px; align-items: flex-start; }
.hk-avatar { flex: none; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; background: #e9eef7; font-size: 16px; }
.hk-avatar.img { background: #0a1a36; padding: 3px; box-sizing: border-box; }
.hk-bubble { flex: 1; min-width: 0; padding: 10px 12px; border-radius: 10px; font-size: 13.5px; line-height: 1.5; }
.hk-q .hk-bubble { background: #e9eef7; color: #13213a; font-weight: 600; }
.hk-a .hk-bubble { background: #f7f9fd; color: #13213a; border: 1px solid #d5deec; }
.hk-rec { display: block; font-size: 14px; margin-bottom: 4px; color: #0c1a33; }
.hk-text { white-space: pre-wrap; }
.hk-suggest { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.hk-suggest .cx-btn { background: #e9eef7; color: #13213a; border-color: #b9c7dd; }
.hk-input { display: flex; gap: 8px; margin-top: 10px; }
.hk-mic { flex: none; padding-left: 12px; padding-right: 12px; } .hk-mic.on { border-color: #ff6b6b; color: #ff8f8f; box-shadow: 0 0 0 3px rgba(255, 107, 107, .25); }
.hk-micnote { margin: 6px 0 0; font-size: 12px; color: #f6dc95; }
.hk-ask-actions { display: grid; grid-template-columns: 1fr 1fr 1.3fr; gap: 8px; margin-top: 10px; }
.hk-typing { display: inline-flex; gap: 4px; } .hk-typing i { width: 7px; height: 7px; border-radius: 50%; background: #5a7fb5; animation: hk-b 1s infinite; } .hk-typing i:nth-child(2) { animation-delay: .15s; } .hk-typing i:nth-child(3) { animation-delay: .3s; }
@keyframes hk-b { 50% { opacity: .2; } }
.hk-right { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.hk-right .cx-panel { background: #f7f9fd; border-color: #c9d5e8; color: #13213a; }
.hk-right .cx-head h3 { color: #0c1a33; } .hk-right .cx-empty { color: #4a5a75; border-color: #b9c7dd; }
.hk-brief { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.hk-brief li { display: grid; grid-template-columns: 22px 1fr 1.1fr; gap: 8px; align-items: center; font-size: 13px; }
.hk-brief b { font-weight: 700; } .hk-brief em { font-style: normal; font-weight: 700; } .hk-brief em.small { font-weight: 500; font-size: 12px; }
.hk-b-ico { font-weight: 800; } .hk-b-ico.green { color: #1d9a55; } .hk-b-ico.amber { color: #d59a17; } .hk-b-ico.red { color: #c42e2a; }
.hk-tiles { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 10px; }
.hk-tile-ico { font-size: 26px; line-height: 1; }
.hk-bottom { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.hk-bottom .cx-panel { background: #f7f9fd; border-color: #c9d5e8; color: #13213a; }
.hk-bottom .cx-head h3 { color: #0c1a33; } .hk-bottom .cx-list li { color: #13213a; } .hk-bottom .cx-empty { color: #4a5a75; border-color: #b9c7dd; }
.hk-activity .hk-act-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hk-usage li { justify-content: space-between; } .hk-usage b { font-weight: 800; }
.hk-plan { margin-top: 10px; padding: 7px 10px; border-radius: 8px; background: #d9f3e4; color: #0f6a38; font-size: 12.5px; font-weight: 700; }
.hk-plan.off { background: #fff3d6; color: #7a5a12; }
.hk-kb li { justify-content: space-between; } .hk-kb li span:nth-child(2) { flex: 1; } .hk-kb-ico { color: #33445e; }
.hk-kb .cx-btn { background: #e9eef7; color: #4a5a75; border-color: #c9d5e8; }
@media (max-width: 1100px) { .hk-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } .hk-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 1400px) { .hk-ask-actions { grid-template-columns: 1fr; } }
.hk-src { margin-left: 10px; display: inline-flex; gap: 8px; align-items: center; } .hk-src label { display: inline-flex; gap: 3px; align-items: center; }
</style>
