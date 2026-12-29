<template>
  <div v-if="files.length || shownLinks.length" class="ca">
    <template v-if="junk">
      <span v-for="(a, i) in files" :key="'j' + i" class="ca-chip" title="Not opened during spam review"><HhIcon name="paperclip" /> {{ a.name }} (not opened)</span>
    </template>
    <template v-else>
      <div v-if="images.length" class="ca-imgs">
        <figure v-for="(a, i) in images" :key="'i' + i" class="ca-img">
          <a :href="a.url" target="_blank" rel="noopener" :title="'Open ' + a.name"><img :src="a.url" :alt="a.name" loading="lazy" @error="broken(a)" /></a>
          <figcaption><span :title="a.name">{{ a.name }}</span><a :href="a.download" title="Download"><HhIcon name="download" /></a></figcaption>
        </figure>
      </div>
      <div v-for="(a, i) in media" :key="'m' + i" class="ca-media" :class="a.kind">
        <video v-if="a.kind === 'video'" :src="a.url" controls preload="metadata" playsinline></video>
        <audio v-else :src="a.url" controls preload="none"></audio>
        <div class="ca-row"><HhIcon :name="a.kind === 'video' ? 'video' : 'music'" /><span class="ca-name" :title="a.name">{{ a.name }}</span><em v-if="a.size">{{ size(a.size) }}</em>
          <a :href="a.url" target="_blank" rel="noopener">Open</a><a :href="a.download">Download</a></div>
      </div>
      <div v-for="(a, i) in docs" :key="'d' + i" class="ca-doc">
        <span class="ca-ext" :class="ext(a)">{{ ext(a) }}</span>
        <span class="ca-name" :title="a.name">{{ a.name }}</span><em v-if="a.size">{{ size(a.size) }}</em>
        <a v-if="opens(a)" :href="a.url" target="_blank" rel="noopener"><HhIcon name="eye" /> Open</a>
        <a :href="a.download"><HhIcon name="download" /> Download</a>
      </div>
      <div v-for="(l, i) in shownLinks" :key="'l' + i" class="ca-link" :class="{ vid: l.video }">
        <video v-if="l.direct" :src="l.url" controls preload="metadata" playsinline></video>
        <a :href="l.url" target="_blank" rel="noopener noreferrer"><HhIcon :name="l.video ? 'play' : 'link'" /><b>{{ l.video ? 'Video' : 'Link' }}</b><span :title="l.url">{{ l.label }}</span></a>
      </div>
    </template>
  </div>
</template>

<script>
// Every file and link in one message: photos as pictures, videos and voice notes with a player, documents with
// Open and Download, and links (video links marked) that open in a new tab.
const VIDEO_HOSTS = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|loom\.com|wistia\.com|tiktok\.com|facebook\.com\/watch|fb\.watch|instagram\.com\/reel)/i;
const VIDEO_FILE = /\.(mp4|m4v|webm|mov)(\?|#|$)/i;
export default {
  name: 'CommAttachments',
  props: { attachments: { type: Array, default: () => [] }, links: { type: Array, default: () => [] }, body: { type: String, default: '' }, junk: { type: Boolean, default: false } },
  data: () => ({ bad: {} }),
  computed: {
    files() { return (this.attachments || []).filter(a => a && (a.url || typeof a === 'string')).map(a => (typeof a === 'string' ? { name: 'Attachment', url: a, download: a, kind: 'file' } : { kind: 'file', download: a.url, ...a })); },
    images() { return this.files.filter(a => a.kind === 'image' && !this.bad[a.url]); },
    media() { return this.files.filter(a => a.kind === 'video' || a.kind === 'audio'); },
    docs() { return this.files.filter(a => !['video', 'audio'].includes(a.kind) && !(a.kind === 'image' && !this.bad[a.url])); },
    // Links the email carried that are not already clickable in its text, plus the video links written in the text.
    shownLinks() {
      const seen = new Set(), out = [], body = this.body || '';
      const push = (url, text) => {
        if (!url || seen.has(url) || this.junk) return; seen.add(url);
        let host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return; }
        const video = VIDEO_HOSTS.test(host + new URL(url).pathname) || VIDEO_FILE.test(url) || /photos\.app\.goo\.gl|photos\.google\.com/.test(url);
        const inText = body.includes(url);
        if (inText && !video) return;
        out.push({ url, video, direct: VIDEO_FILE.test(url), label: text && text !== url ? text : host + (url.length > 60 ? '…' : new URL(url).pathname.replace(/\/$/, '')) });
      };
      (this.links || []).forEach(l => l && l.url && push(l.url, l.text));
      (body.match(/https?:\/\/[^\s<>"')\]]+/g) || []).map(u => u.replace(/[.,;:!?]+$/, '')).forEach(u => push(u, ''));
      return out.slice(0, 12);
    }
  },
  methods: {
    broken(a) { this.bad = { ...this.bad, [a.url]: true }; },
    ext(a) { const e = String(a.name || '').split('.').pop().toLowerCase(); return e && e.length <= 5 && e !== String(a.name).toLowerCase() ? e : 'file'; },
    opens(a) { return a.kind === 'pdf' || a.kind === 'image' || /^text\/plain$/.test(a.type || ''); },
    size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  }
};
</script>

<style scoped>
.ca { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
.ca-chip { display: inline-flex; gap: 4px; align-items: center; font-size: 12px; color: #5a6a85; }
.ca-imgs { display: flex; flex-wrap: wrap; gap: 8px; }
.ca-img { margin: 0; width: 150px; border: 1px solid #d5dfec; border-radius: 9px; overflow: hidden; background: #f4f7fb; }
.ca-img img { display: block; width: 150px; height: 110px; object-fit: cover; background: #e9eef6; }
.ca-img figcaption { display: flex; align-items: center; gap: 4px; padding: 4px 6px; font-size: 11px; color: #34445f; }
.ca-img figcaption span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ca-img figcaption a { color: #1d5ead; display: grid; place-items: center; }
.ca-media { border: 1px solid #d5dfec; border-radius: 9px; overflow: hidden; background: #f4f7fb; max-width: 420px; }
.ca-media video { display: block; width: 100%; max-height: 260px; background: #000; }
.ca-media audio { display: block; width: 100%; height: 34px; margin: 6px 0 0; }
.ca-row, .ca-doc { display: flex; align-items: center; gap: 8px; padding: 6px 8px; font-size: 12px; color: #13213a; }
.ca-doc { border: 1px solid #d5dfec; border-radius: 9px; background: #f8fafd; max-width: 420px; }
.ca-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.ca-row em, .ca-doc em { font-style: normal; color: #5a6a85; white-space: nowrap; }
.ca-row a, .ca-doc a { display: inline-flex; gap: 3px; align-items: center; color: #1d5ead; font-weight: 600; white-space: nowrap; text-decoration: none; }
.ca-row a:hover, .ca-doc a:hover, .ca-link a:hover span { text-decoration: underline; }
.ca-ext { flex: none; min-width: 34px; padding: 4px 5px; border-radius: 5px; background: #5a6a85; color: #fff; font: 800 10px 'Inter', sans-serif; text-transform: uppercase; text-align: center; }
.ca-ext.pdf { background: #c2312a; } .ca-ext.doc, .ca-ext.docx, .ca-ext.rtf { background: #2b5fb4; } .ca-ext.xls, .ca-ext.xlsx, .ca-ext.csv { background: #1d7a46; }
.ca-ext.ppt, .ca-ext.pptx { background: #c4561c; } .ca-ext.zip { background: #6b4fd8; } .ca-ext.heic, .ca-ext.heif, .ca-ext.svg { background: #0f7c8c; }
.ca-link { max-width: 420px; } .ca-link video { display: block; width: 100%; max-height: 260px; background: #000; border-radius: 9px 9px 0 0; }
.ca-link a { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border: 1px solid #d5dfec; border-radius: 9px; background: #f8fafd; font-size: 12px; color: #1d5ead; text-decoration: none; min-width: 0; }
.ca-link a b { color: #13213a; font-size: 11px; text-transform: uppercase; letter-spacing: .03em; }
.ca-link a span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ca-link.vid a { background: #fff6e2; border-color: #f0d68c; } .ca-link.vid a b { color: #8a5a00; }
</style>
