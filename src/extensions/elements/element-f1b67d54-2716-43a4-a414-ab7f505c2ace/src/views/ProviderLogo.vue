<template>
  <span class="pv-logo" :style="{ width: size + 'px', height: size + 'px' }" :title="label" role="img" :aria-label="label">
    <img v-if="key === 'hushhawk'" src="/images/brand/hushhawk-mark.png" alt="" />
    <!-- Elite Homes USA's own room: a gold monogram until the company logo file is added -->
    <svg v-else-if="key === 'elite'" viewBox="0 0 48 48" :width="size" :height="size" aria-hidden="true"><rect width="48" height="48" rx="11" fill="#101b30" stroke="#f1c75b" stroke-width="2" /><text x="24" y="31" text-anchor="middle" font-family="Georgia, serif" font-size="20" font-weight="700" fill="#f1c75b">EH</text></svg>
    <!-- The companies' own logo files, taken from their websites, in public/icons/meeting. -->
    <img v-else-if="file" :src="'/icons/meeting/' + file" :class="['pv-official', 'pv-' + key]" alt="" />
    <svg v-else viewBox="0 0 48 48" :width="size" :height="size" aria-hidden="true">
      <!-- In person or unknown -->
      <rect width="48" height="48" rx="11" fill="#1b2f52" /><circle cx="24" cy="19" r="6" fill="#f1c75b" /><path d="M13 36c1.5-7 6-10 11-10s9.5 3 11 10z" fill="#f1c75b" />
    </svg>
  </span>
</template>

<script>
// Each meeting platform shows its own official logo, so the provider is clear at a glance.
const FILES = { zoom: 'zoom.png', meet: 'meet.png', goto: 'goto.png', teams: 'teams.svg', webex: 'webex.png', ringcentral: 'ringcentral.png', slack: 'slack.png', jitsi: 'jitsi.png' };
export function providerKey(name) {
  const n = String(name || '').toLowerCase();
  if (/hushhawk/.test(n)) return 'hushhawk';
  if (/^elite/.test(n)) return 'elite';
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
    file() { return FILES[this.key] || ''; },
    label() { return this.name || 'In person'; }
  }
};
</script>

<style scoped>
.pv-logo { display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: center; vertical-align: middle; border-radius: 22%; overflow: hidden; box-shadow: 0 1px 3px rgba(0, 0, 0, .25); }
.pv-logo svg, .pv-logo img { display: block; width: 100%; height: 100%; object-fit: contain; }
.pv-logo:has(.pv-official) { background: #fff; }
.pv-official.pv-meet, .pv-official.pv-goto, .pv-official.pv-slack, .pv-official.pv-jitsi, .pv-official.pv-teams { padding: 12%; box-sizing: border-box; }
</style>
