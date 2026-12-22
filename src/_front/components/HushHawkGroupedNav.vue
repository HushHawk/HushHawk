<template>
  <nav class="hh-groups" aria-label="HushHawk navigation">
    <div v-for="group in visibleGroups" :key="group.label" class="hh-group" :class="{ locked: !group.items.some(isOpen) }">
      <div class="hh-group-label">{{ group.label }}</div>
      <a
        v-for="item in group.items"
        :key="item.path"
        :href="item.path"
        class="hh-item"
        :class="{ active: isActive(item), small: item.small, locked: !isOpen(item) }"
        :aria-current="isActive(item) ? 'page' : undefined"
        :aria-disabled="isOpen(item) ? undefined : 'true'"
        :tabindex="isOpen(item) ? undefined : -1"
        :title="isOpen(item) ? undefined : 'Paused while the team tests Communications'"
        @click="isOpen(item) ? $emit('navigate', item.path, $event) : $event.preventDefault()"
      >{{ item.name }}</a>
    </div>
  </nav>
</template>

<script>
import { NAV_GROUPS, normalizePath, isPathOpen } from './hushhawkNav.js';

export default {
  name: 'HushHawkGroupedNav',
  props: {
    activePath: { type: String, default: '' },
    // Paths the signed-in user may open; empty or null means all of them.
    allowed: { type: Array, default: null }
  },
  emits: ['navigate'],
  computed: {
    current() {
      const p = this.activePath || (typeof window !== 'undefined' ? window.location.pathname : '/');
      return normalizePath(p);
    },
    visibleGroups() {
      const allowed = Array.isArray(this.allowed) && this.allowed.length ? new Set(this.allowed.map(normalizePath)) : null;
      return NAV_GROUPS.map(g => ({ ...g, items: allowed ? g.items.filter(i => allowed.has(i.path) || i.path === '/home') : g.items }))
        .filter(g => g.items.length);
    }
  },
  methods: {
    isOpen(item) { return isPathOpen(item.path); },
    isActive(item) { return this.current === item.path || this.current.startsWith(item.path + '/'); }
  }
};
</script>

<style>
/* Unscoped on purpose: these selectors outrank the shells' older ".sidebar nav a" rules. */
.sidebar nav.hh-groups { padding: 10px 8px 14px !important; display: flex !important; flex-direction: column !important; gap: 2px !important; }
.sidebar nav.hh-groups .hh-group { display: flex; flex-direction: column; gap: 1px; margin-bottom: 6px; }
.sidebar nav.hh-groups .hh-group-label {
  font-family: 'Inter', Arial, sans-serif; font-size: 10.5px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase;
  color: #4fa3e0; padding: 8px 10px 3px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.hushhawk-gold .sidebar nav.hh-groups a.hh-item,
.sidebar nav.hh-groups a.hh-item {
  display: block !important; min-height: 0 !important; padding: 4px 12px !important; margin: 0 !important;
  font-family: 'Inter', Arial, sans-serif !important; font-size: 14px !important; font-weight: 400 !important; line-height: 1.35 !important;
  color: var(--hh-nav-text, #f4f6fb) !important; text-decoration: none !important; border: 0 !important; border-radius: 3px !important; box-shadow: none !important;
  background: transparent !important; transform: none !important; transition: background .15s, color .15s !important;
}
.sidebar nav.hh-groups a.hh-item.small { font-size: 12px !important; }
.hushhawk-gold .sidebar nav.hh-groups a.hh-item:hover,
.sidebar nav.hh-groups a.hh-item:hover { background: rgba(232, 190, 92, .14) !important; color: #fff !important; }
.hushhawk-gold .sidebar nav.hh-groups a.hh-item.active,
.sidebar nav.hh-groups a.hh-item.active {
  background: linear-gradient(180deg, #f1c75b, #d9a534) !important; color: #101828 !important; font-weight: 700 !important;
  border: 0 !important; box-shadow: 0 0 12px rgba(241, 199, 91, .35) !important; padding: 4px 12px !important;
}
:root:not(.ww-app-theme-dark) .sidebar nav.hh-groups .hh-group-label { color: #2f78b6; }
/* Pages paused while the team tests one area at a time (see OPEN_PATHS in hushhawkNav.js). */
.sidebar nav.hh-groups a.hh-item.locked, .hushhawk-gold .sidebar nav.hh-groups a.hh-item.locked,
.sidebar nav.hh-groups a.hh-item.locked:hover, .hushhawk-gold .sidebar nav.hh-groups a.hh-item.locked:hover {
  opacity: .35 !important; cursor: not-allowed !important; background: transparent !important; color: var(--hh-nav-text, #f4f6fb) !important;
}
.sidebar nav.hh-groups .hh-group.locked .hh-group-label { opacity: .45; }
/* Buttons inside the open pages that lead to a paused page: they show the "Paused while we test" notice when clicked. */
html .cx-paused, html .cx-btn.cx-paused, html li.cx-paused { opacity: .45 !important; cursor: not-allowed !important; filter: grayscale(.6); }
</style>

<style>
/* Sidebar frame from the client's layout: plain deep-navy panel, logo on top, no watermark. */
.hushhawk-gold .sidebar, .hushhawk-gold.gold-section .sidebar {
  background: linear-gradient(180deg, #081426 0%, #060f1d 60%, #050b16 100%) !important;
  border-left: 0 !important; border-right: 1px solid rgba(79, 163, 224, .25) !important;
}
.hushhawk-gold .sidebar::after, .sidebar .sidebar-foil { display: none !important; }
.hushhawk-gold .sidebar .brand.hh-brand, .sidebar .brand.hh-brand {
  padding: 10px 10px !important; min-height: 0 !important; height: auto !important;
  background: linear-gradient(90deg, #06101f, #0d2140) !important; border-bottom: 1px solid rgba(232, 190, 92, .25) !important;
}
.sidebar .brand.hh-brand .hh-brand-logo { display: block; width: 100%; max-width: 200px; height: auto; }
</style>
