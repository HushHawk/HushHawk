<template>
  <nav class="hh-groups" aria-label="HushHawk navigation">
    <button type="button" class="hh-nav-pin" :aria-pressed="pinned" :title="pinned ? 'Let the menu hide when not in use' : 'Keep the menu open'" @click="setPinned(!pinned)">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path v-if="pinned" d="m15 18-6-6 6-6" /><template v-else><path d="M12 17v5" /><path d="M9 10.76V6h6v4.76a2 2 0 0 0 1.11 1.79l1.78.9A2 2 0 0 1 19 15.24V16H5v-.76a2 2 0 0 1 1.11-1.79l1.78-.9A2 2 0 0 0 9 10.76z" /></template></svg>
      {{ pinned ? 'Hide menu' : 'Pin menu open' }}
    </button>
    <div v-for="group in visibleGroups" :key="group.label" class="hh-group" :class="{ locked: !group.items.some(isOpen), product: group.product }">
      <div v-if="group.label" class="hh-group-label">{{ group.label }}</div>
      <a
        v-for="item in group.items"
        :key="item.path"
        :href="item.path"
        class="hh-item"
        :class="{ active: isActive(item), small: item.small, sub: item.sub, locked: !isOpen(item) }"
        :aria-current="isActive(item) ? 'page' : undefined"
        :aria-disabled="isOpen(item) ? undefined : 'true'"
        :tabindex="isOpen(item) ? undefined : -1"
        :title="isOpen(item) ? undefined : 'Coming soon'"
        @click="isOpen(item) ? $emit('navigate', item.path, $event) : $event.preventDefault()"
      >{{ item.name }}<span v-if="!isOpen(item)" class="hh-soon">Coming soon</span></a>
    </div>
    <Teleport to="body"><button v-if="!pinned" type="button" class="hh-nav-edge" aria-label="Show the menu" title="Show the menu (click to pin it open)" @mouseenter="peek(true)" @focus="peek(true)" @click="setPinned(true)"><span><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg></span></button></Teleport>
  </nav>
</template>

<script>
import { NAV_GROUPS, normalizePath, isItemOpen, findNavItem } from './hushhawkNav.js';

export default {
  name: 'HushHawkGroupedNav',
  props: {
    activePath: { type: String, default: '' },
    // Paths the signed-in user may open; empty or null means all of them.
    allowed: { type: Array, default: null }
  },
  emits: ['navigate'],
  // The menu can hide to a slim gold edge so pages get the full width. Hovering or focusing the edge shows it; the choice is remembered.
  data: () => ({ pinned: true }),
  mounted() {
    try { this.pinned = localStorage.getItem('hh-nav-mode') !== 'auto'; } catch (e) { /* storage blocked: stay pinned */ }
    this.apply();
    this.side = this.$el && this.$el.closest ? this.$el.closest('.sidebar') : null;
    this.leave = () => this.peek(false);
    if (this.side) this.side.addEventListener('mouseleave', this.leave);
  },
  beforeUnmount() { if (this.side) this.side.removeEventListener('mouseleave', this.leave); },
  computed: {
    current() {
      const p = this.activePath || (typeof window !== 'undefined' ? window.location.pathname : '/');
      return normalizePath(p);
    },
    visibleGroups() {
      const allowed = Array.isArray(this.allowed) && this.allowed.length ? new Set(this.allowed.map(normalizePath)) : null;
      return NAV_GROUPS.map(g => ({ ...g, items: allowed ? g.items.filter(i => allowed.has(normalizePath(i.path)) || i.path === '/home') : g.items }))
        .filter(g => g.items.length);
    }
  },
  methods: {
    apply() { const h = document.documentElement; h.classList.toggle('hh-nav-auto', !this.pinned); if (this.pinned) h.classList.remove('hh-nav-peek'); window.dispatchEvent(new Event('resize')); },
    setPinned(on) { this.pinned = on; try { localStorage.setItem('hh-nav-mode', on ? 'pinned' : 'auto'); } catch (e) { /* not saved */ } this.apply(); },
    peek(on) { if (!this.pinned) document.documentElement.classList.toggle('hh-nav-peek', on); },
    isOpen(item) { return isItemOpen(item.path); },
    isActive(item) { const f = findNavItem(this.current + (typeof window !== 'undefined' ? window.location.search : '')); return !!f && f.item.path === item.path; }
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
.hushhawk-gold .sidebar nav.hh-groups a.hh-item.sub, html body .sidebar nav.hh-groups a.hh-item.sub { padding-left: 26px !important; font-size: 12.5px !important; position: relative; }
.sidebar nav.hh-groups a.hh-item.sub::before { content: ""; position: absolute; left: 14px; top: 50%; width: 6px; height: 1px; background: currentColor; opacity: .5; }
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
.sidebar nav.hh-groups a.hh-item.locked { display: flex !important; align-items: center; justify-content: space-between; gap: 6px; }
.sidebar nav.hh-groups a.hh-item .hh-soon { flex: none; padding: 0 5px; border-radius: 999px; border: 1px solid currentColor; font-size: 8.5px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; line-height: 1.5; white-space: nowrap; }
/* Separate products sit apart at the bottom of the menu. */
.sidebar nav.hh-groups .hh-group.product { margin-top: 10px; padding-top: 8px; border-top: 1px solid rgba(241, 199, 91, .3); }
.sidebar nav.hh-groups .hh-group.product .hh-group-label { color: #f1c75b; }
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

<style>
/* Hide-able menu: "Hide menu" retracts it to a slim gold edge; hovering or focusing the edge brings it back, clicking pins it open. */
.sidebar nav.hh-groups .hh-nav-pin { display: none; align-items: center; gap: 6px; margin: 0 4px 6px; padding: 5px 10px; border-radius: 8px; border: 1px solid rgba(241, 199, 91, .35); background: rgba(241, 199, 91, .08); color: #f1c75b; font: 600 11.5px 'Inter', Arial, sans-serif; cursor: pointer; }
.sidebar nav.hh-groups .hh-nav-pin:hover { background: rgba(241, 199, 91, .18); }
.hh-nav-edge { display: none; }
@media (min-width: 901px) {
  .sidebar nav.hh-groups .hh-nav-pin { display: flex; }
  html.hh-nav-auto .hh-nav-edge { display: flex; align-items: center; position: fixed; left: 0; top: 0; bottom: 0; width: 14px; padding: 0; z-index: 999; border: 0; border-right: 1px solid rgba(241, 199, 91, .45); background: linear-gradient(90deg, #06152b, #0b2140); cursor: pointer; }
  html.hh-nav-auto .hh-nav-edge span { display: flex; align-items: center; justify-content: center; width: 14px; height: 54px; border-radius: 0 8px 8px 0; background: linear-gradient(180deg, #f3d27c, #d6a446); color: #1b1408; }
}
</style>
