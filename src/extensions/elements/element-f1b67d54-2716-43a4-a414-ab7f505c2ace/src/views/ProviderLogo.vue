<template>
  <span class="pv-logo" :style="{ width: size + 'px', height: size + 'px' }" :title="label" role="img" :aria-label="label">
    <img v-if="key === 'hushhawk'" src="/images/brand/hushhawk-mark.png" alt="" />
    <svg v-else viewBox="0 0 48 48" :width="size" :height="size" aria-hidden="true">
      <!-- Zoom: blue tile, white camera -->
      <template v-if="key === 'zoom'"><rect width="48" height="48" rx="11" fill="#0B5CFF" /><rect x="9" y="16" width="21" height="16" rx="4" fill="#fff" /><path d="M32 21.5 39 17v14l-7-4.5z" fill="#fff" /></template>
      <!-- Google Meet: camera in Google's green, blue, yellow and red -->
      <template v-else-if="key === 'meet'"><rect width="48" height="48" rx="11" fill="#fff" /><path d="M8 19h22v-6H14z" fill="#FFBA00" /><path d="M8 19 14 13v6z" fill="#EA4335" /><path d="M8 19h6v10H8z" fill="#0066DA" /><path d="M8 29h22v6H11a3 3 0 0 1-3-3z" fill="#2684FC" /><path d="M14 19h16v10H14z" fill="#00AC47" /><path d="M30 13v22" stroke="#fff" stroke-width=".01" /><path d="M30 20.5 40 13v22l-10-7.5z" fill="#00832D" /></template>
      <!-- GoTo Meeting: black tile, lime mark -->
      <template v-else-if="key === 'goto'"><rect width="48" height="48" rx="11" fill="#111" /><circle cx="24" cy="24" r="11" fill="none" stroke="#C8F03C" stroke-width="5" /><path d="M24 24h11" stroke="#C8F03C" stroke-width="5" stroke-linecap="round" /></template>
      <!-- Microsoft Teams: purple tiles with a white T -->
      <template v-else-if="key === 'teams'"><rect x="20" y="10" width="22" height="26" rx="6" fill="#7B83EB" /><circle cx="35" cy="9" r="5" fill="#7B83EB" /><rect x="6" y="13" width="24" height="24" rx="4" fill="#4B53BC" /><path d="M11 19h14v3.5h-5.2V32h-3.6v-9.5H11z" fill="#fff" /></template>
      <!-- Cisco Webex: blue and green ring -->
      <template v-else-if="key === 'webex'"><rect width="48" height="48" rx="11" fill="#fff" /><path d="M24 9a15 15 0 0 1 15 15h-7a8 8 0 0 0-8-8z" fill="#00BCEB" /><path d="M39 24a15 15 0 0 1-15 15v-7a8 8 0 0 0 8-8z" fill="#6CC04A" /><path d="M24 39A15 15 0 0 1 9 24h7a8 8 0 0 0 8 8z" fill="#00A0D1" /><path d="M9 24A15 15 0 0 1 24 9v7a8 8 0 0 0-8 8z" fill="#07A6A0" /></template>
      <!-- RingCentral: orange tile with a white phone -->
      <template v-else-if="key === 'ringcentral'"><rect width="48" height="48" rx="11" fill="#FF8800" /><path d="M17 12c1.5 0 3.5 5 3.5 6.5S18 21 18 22.5s5.5 7 7 7 2.5-2.5 4-2.5 6.5 2 6.5 3.5-2.5 5.5-5.5 5.5C21 36 12 27 12 18c0-3 3.5-6 5-6z" fill="#fff" /></template>
      <!-- Slack: four-colour pinwheel -->
      <template v-else-if="key === 'slack'"><rect width="48" height="48" rx="11" fill="#fff" /><rect x="9" y="14" width="17" height="6" rx="3" fill="#36C5F0" /><rect x="28" y="9" width="6" height="17" rx="3" fill="#2EB67D" /><rect x="22" y="28" width="17" height="6" rx="3" fill="#ECB22E" /><rect x="14" y="22" width="6" height="17" rx="3" fill="#E01E5A" /></template>
      <!-- Jitsi Meet: blue tile, white camera -->
      <template v-else-if="key === 'jitsi'"><rect width="48" height="48" rx="11" fill="#1D76BA" /><rect x="9" y="16" width="21" height="16" rx="3" fill="none" stroke="#fff" stroke-width="3" /><path d="M32 21.5 39 17v14l-7-4.5z" fill="#fff" /></template>
      <!-- In person or unknown -->
      <template v-else><rect width="48" height="48" rx="11" fill="#1b2f52" /><circle cx="24" cy="19" r="6" fill="#f1c75b" /><path d="M13 36c1.5-7 6-10 11-10s9.5 3 11 10z" fill="#f1c75b" /></template>
    </svg>
  </span>
</template>

<script>
// Each meeting platform in its own colours, so the provider is clear at a glance.
export function providerKey(name) {
  const n = String(name || '').toLowerCase();
  if (/hushhawk/.test(n)) return 'hushhawk';
  if (/zoom/.test(n)) return 'zoom';
  if (/meet\.google|google meet/.test(n)) return 'meet';
  if (/goto/.test(n)) return 'goto';
  if (/teams/.test(n)) return 'teams';
  if (/webex/.test(n)) return 'webex';
  if (/ringcentral/.test(n)) return 'ringcentral';
  if (/slack/.test(n)) return 'slack';
  if (/jitsi|jit\.si/.test(n)) return 'jitsi';
  return 'other';
}
export default {
  name: 'ProviderLogo',
  props: { name: { type: String, default: '' }, size: { type: Number, default: 20 } },
  computed: {
    key() { return providerKey(this.name); },
    label() { return this.name || 'In person'; }
  }
};
</script>

<style scoped>
.pv-logo { display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: center; vertical-align: middle; border-radius: 22%; overflow: hidden; box-shadow: 0 1px 3px rgba(0, 0, 0, .25); }
.pv-logo svg, .pv-logo img { display: block; width: 100%; height: 100%; object-fit: contain; }
</style>
