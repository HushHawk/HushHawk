<template>
  <div v-if="open && problems.length" class="ca-back" @mousedown.self="open = false" @keydown.esc="open = false">
    <div class="cx-panel ca-dlg" role="alertdialog" aria-modal="true" aria-labelledby="ca-title">
      <div class="cx-head"><span class="cx-ico ca-ico"><HhIcon name="alert" /></span><div><h3 id="ca-title">{{ problems.length === 1 ? problems[0].label + ' is disconnected' : problems.length + ' connections are disconnected' }}</h3><p>HushHawk can't use {{ problems.length === 1 ? 'it' : 'them' }} until {{ problems.length === 1 ? 'it is' : 'they are' }} connected again.</p></div></div>
      <div v-for="p in problems" :key="p.key" class="ca-item">
        <b>{{ p.label }}</b><span class="ca-since">since {{ when(p.since) }}</span>
        <p><span class="ca-k">Why:</span> {{ p.reason }}</p>
        <p><span class="ca-k">To fix:</span> {{ p.fix }}</p>
      </div>
      <div class="ca-btns"><button type="button" class="cx-btn gold" @click="open = false">OK</button></div>
    </div>
  </div>
</template>

<script>
/** Pop-up shown on pages that use outside connections when one of them has broken (expired sign-in, removed access, changed keys). */
export default {
  name: 'ConnectionAlert',
  data() { return { problems: [], open: true }; },
  async mounted() {
    try {
      const r = await fetch('/api/v1/connections/problems');
      if (r.ok) this.problems = (await r.json()).problems || [];
      this.$emit('problems', this.problems);
    } catch (e) { /* the page works without the check */ }
  },
  methods: { when(t) { return t ? new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'recently'; } }
};
</script>

<style scoped>
.ca-back { position: fixed; inset: 0; z-index: 9995; display: flex; align-items: flex-start; justify-content: center; padding: 12vh 14px; background: rgba(0, 8, 20, .72); overflow: auto; }
.ca-dlg { width: min(540px, 100%); display: flex; flex-direction: column; gap: 12px; }
.ca-dlg .cx-head p { margin: 2px 0 0; font-size: 12px; opacity: .75; }
.ca-ico { background: #c0392b !important; color: #fff !important; }
.ca-item { border: 1px solid rgba(192, 57, 43, .45); border-left: 4px solid #c0392b; border-radius: 10px; padding: 10px 12px; }
.ca-item p { margin: 6px 0 0; font-size: 13px; line-height: 1.45; }
.ca-since { margin-left: 8px; font-size: 11.5px; opacity: .7; }
.ca-k { font-weight: 800; }
.ca-btns { display: flex; justify-content: flex-end; }
</style>
