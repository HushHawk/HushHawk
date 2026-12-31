<template>
  <div v-if="crumb" class="hh-brandbar">
    <div class="hh-crumb">
      <template v-if="crumb.group"><span class="hh-crumb-group">{{ crumb.group }}</span>
      <span class="hh-crumb-sep">/</span></template>
      <span class="hh-crumb-page">{{ crumb.page }}</span>
    </div>
  </div>
</template>

<script>
import { findNavItem } from './hushhawkNav.js';

export default {
  name: 'HushHawkBrandBar',
  props: { activePath: { type: String, default: '' } },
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
.hh-brandbar { margin: 0; }
.hh-crumb { display: flex; align-items: center; gap: 8px; padding: 12px 18px 8px; font: 500 13px/1.3 'Inter', Arial, sans-serif; color: #93a6c4; }
.hh-crumb-sep { opacity: .5; }
.hh-crumb-page { color: #eef3fb; font-weight: 600; }
:root:not(.ww-app-theme-dark) .hh-crumb { color: #5b6b86; }
:root:not(.ww-app-theme-dark) .hh-crumb-page { color: #13213a; }
</style>
