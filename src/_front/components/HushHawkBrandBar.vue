<template>
  <div class="hh-brandbar">
    <div class="hh-brandbar-top">
      <span class="hh-tagline">Decode the pattern.&nbsp; Deliver the advantage.</span>
      <span class="hh-steps" aria-label="Acquire, Analyze, Work, Control, Exit">
        <template v-for="(s, i) in steps" :key="s"><b>{{ s }}</b><i v-if="i < steps.length - 1">•</i></template>
      </span>
    </div>
    <div v-if="crumb" class="hh-crumb">
      <span class="hh-crumb-group">{{ crumb.group }}</span>
      <span class="hh-crumb-sep">/</span>
      <span class="hh-crumb-page">{{ crumb.page }}</span>
    </div>
  </div>
</template>

<script>
import { findNavItem } from './hushhawkNav.js';

export default {
  name: 'HushHawkBrandBar',
  props: { activePath: { type: String, default: '' } },
  data() { return { steps: ['ACQUIRE', 'ANALYZE', 'WORK', 'CONTROL', 'EXIT'] }; },
  computed: {
    crumb() {
      const p = this.activePath || (typeof window !== 'undefined' ? window.location.pathname : '/');
      const hit = findNavItem(p);
      return hit ? { group: hit.group.label, page: hit.item.name } : null;
    }
  }
};
</script>

<style>
.hh-brandbar { margin: 0 0 14px; }
.hh-brandbar-top {
  display: flex; align-items: center; justify-content: space-between; gap: 18px; flex-wrap: wrap;
  padding: 12px 18px; border-bottom: 1px solid rgba(232, 190, 92, .22);
  background: linear-gradient(90deg, #06101f, #0a1a33 55%, #06101f);
}
.hh-tagline { font-family: Georgia, 'Times New Roman', serif; font-weight: 700; font-size: 16px; color: #f1c75b; white-space: nowrap; }
.hh-steps { display: inline-flex; align-items: center; gap: 12px; font-family: Georgia, 'Times New Roman', serif; color: #ffffff; flex-wrap: wrap; }
.hh-steps b { font-size: 16px; font-weight: 700; letter-spacing: .04em; }
.hh-steps i { font-style: normal; color: #ffffff; font-size: 14px; }
.hh-crumb { padding: 12px 18px 0; font-family: Georgia, 'Times New Roman', serif; font-weight: 700; font-size: 17px; color: #f1c75b; letter-spacing: .02em; }
.hh-crumb-group { text-transform: uppercase; }
.hh-crumb-sep { margin: 0 8px; }
:root:not(.ww-app-theme-dark) .hh-brandbar-top { background: linear-gradient(90deg, #0b1830, #12284a 55%, #0b1830); }
:root:not(.ww-app-theme-dark) .hh-crumb { color: #9a6b12; }
@media (max-width: 760px) { .hh-tagline { font-size: 13px; white-space: normal; } .hh-steps b { font-size: 12px; } .hh-steps { gap: 6px; } .hh-crumb { font-size: 14px; } }
</style>
