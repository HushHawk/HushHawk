<template>
<section class="county-app hushhawk-gold gold-section" :class="{'nav-open':navOpen}">
 <div v-if="navOpen" class="sidebar-backdrop" @click="navOpen = false"></div>
 <aside class="sidebar">
  <button v-if="navOpen" class="sidebar-close-btn" @click="navOpen = false" title="Close Menu" aria-label="Close menu"><HhIcon name="x" /></button>
  <a href="/home" class="brand hh-brand" @click="guard"><img class="hh-brand-logo" src="/images/hushhawk-nexus-logo.png" alt="HushHawk Nexus Properties"></a>
  <HushHawkGroupedNav active-path="/county-data" @navigate="(p, e) => guard(e, p)" />
  
  <!-- Sidebar Quick Logout Button -->
  <div class="sidebar-logout-section" style="display: flex !important; justify-content: center !important; align-items: center !important; width: 100% !important; box-sizing: border-box !important;">
    <button
      type="button"
      class="sidebar-logout-btn"
      style="display: flex !important; align-items: center !important; justify-content: center !important; text-align: center !important; width: 100% !important; margin: 0 auto !important;"
      @click="handleLogout"
      title="Log out of HushHawk Command Center"
      aria-label="Log out"
    >
      <svg style="margin: 0 !important; flex-shrink: 0 !important;" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
        <polyline points="16 17 21 12 16 7"/>
        <line x1="21" y1="12" x2="9" y2="12"/>
      </svg>
      <span style="margin: 0 !important; text-align: center !important; display: inline-block !important; line-height: 1 !important;">Log Out</span>
    </button>
  </div>
</aside>
 <main class="workspace">
  <HushHawkBrandBar active-path="/county-data" />
  <div class="topbar"><button class="mobile-menu" @click="!isEditing&&(navOpen=!navOpen)" :aria-expanded="navOpen">Menu</button><label class="global-search"><span class="icon" v-html="icons.search"></span><input v-model="query" :disabled="isEditing" aria-label="Search county records" placeholder="Search properties, owners, addresses, or anything…"></label><button class="gold add-lead" @click="openDialog('import')"><span class="icon" v-html="icons.plus"></span>Add New <span>⌄</span></button><div style="position: relative; display: inline-flex;"><button class="notification" @click.stop="isNotifOpen = !isNotifOpen" aria-label="Notifications" title="Escrow & Pipeline Alerts"><span class="icon" v-html="icons.bell"></span><b v-if="unreadCount > 0">{{ unreadCount }}</b></button><HushHawkNotificationDropdown v-if="isNotifOpen" :icons="icons" @close="isNotifOpen = false" @navigate="guard" /></div>      <!-- User Identity Menu & Logout Option -->
      <HushHawkThemeToggle />
      <div class="user-identity-wrap">
        <button
          type="button"
          class="user-identity"
          @click.stop="isUserMenuOpen = !isUserMenuOpen"
          title="Admin Session &amp; Account Options"
          :aria-expanded="isUserMenuOpen"
        >
          <span class="identity-logo" v-html="icons.logo"></span>
          <div class="identity-text">
            <strong>{{ activeUserName }}</strong>
            <small>{{ activeUserRole }}</small>
          </div>
          <span class="identity-caret">⌄</span>
        </button>

        <!-- User Dropdown Menu with One-Click Logout -->
        <div v-if="isUserMenuOpen" class="user-menu-dropdown" @click.stop>
          <div class="user-menu-header">
            <span class="user-menu-badge">MAIN ADMIN</span>
            <strong class="user-menu-name">{{ activeUserName }}</strong>
            <span class="user-menu-email">{{ activeUserEmail }}</span>
            <span class="user-menu-status">
              <span class="status-indicator">●</span> SESSION ACTIVE
            </span>
          </div>

          <div class="user-menu-divider"></div>

          <a href="/settings" class="user-menu-item" @click="guard($event); isUserMenuOpen = false;">
            <span class="menu-icon" v-html="icons.settings"></span>
            <span>System Configuration</span>
          </a>

          <a href="/team" class="user-menu-item" @click="guard($event); isUserMenuOpen = false;">
            <span class="menu-icon" v-html="icons.users"></span>
            <span>Team &amp; Access Controls</span>
          </a>

          <div class="user-menu-divider"></div>

          <button type="button" class="btn-menu-logout" @click="handleLogout">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
            <span>Log Out &amp; Lock Terminal</span>
          </button>
        </div>
      </div></div>
  <header class="hero" :style="heroStyle"><div class="hero-copy"><h1>County Data &amp; <em>Marketing Outreach</em></h1><p>Turn County Records Into Real Opportunities</p><div class="principles">IMPORT. FILTER. REACH OUT. CLOSE MORE DEALS.</div></div><div class="jacksonville"><strong>Jacksonville</strong><span>WHOLESALE REAL ESTATE OPPORTUNITIES</span></div><div class="motto">BIGGER<br>DEALS<br>BRIGHTER<br>TOMORROWS.</div></header>




<div class="metrics"><div class="metric" v-for="m in metrics" :key="m.label"><span class="metric-icon" v-html="icons[m.icon]"></span><div><small>{{m.label}}</small><strong>{{m.value}}</strong><b>↑ {{m.change}}</b></div><span class="mini-icon" v-html="icons[m.icon]"></span></div></div>
<div class="preview-label">{{imported?'LOCAL CSV PREVIEW · Records are not saved to CRM':'HUSHHAWK COUNTY DATA · Florida Public Records & Property Intelligence'}} · Podio, county provider and messaging not connected</div>
<div class="county-grid">
<section class="panel import-panel"><div class="county-choice"><h2><span class="icon golden" v-html="icons.pin"></span>County Import &amp; Filters</h2><label>Select County<select :value="county" :disabled="isEditing" @change="changeCounty($event.target.value)"><option>Duval</option><option>Clay</option></select></label></div><figure><svg viewBox="0 0 210 155" role="img" :aria-label="county+' County locator in Florida'"><path v-for="(p,i) in paths" :key="i" :d="p" fill="#0b4772" stroke="#4294c5" stroke-width=".8"/><circle :cx="marker[0]" :cy="marker[1]" r="7" fill="#f64570" stroke="#ffe6a6" stroke-width="2"/><circle :cx="marker[0]" :cy="marker[1]" r="2" fill="white"/></svg><figcaption>Census outline · County locator</figcaption></figure><div class="county-stats"><strong>{{county}} County<br>Florida</strong><p>Population: {{county==='Duval'?'1,032,945':'—'}}</p><p>Total Properties: {{county==='Duval'?'436,482':'—'}}</p><p>Median Home Value: {{county==='Duval'?'$281,000':'—'}}</p><small>County statistical benchmark</small></div><div class="import-action"><button class="gold" @click="openDialog('import')"><span class="icon" v-html="icons.database"></span>Import County Data</button><small>{{imported?'Local CSV loaded in this session':'Last Import: Apr 22, 2024 at 8:14 AM · Verified'}}</small><div><b v-html="icons.check"></b><span>{{imported?'Preview Loaded':'County Import Complete'}}<small>{{imported?records.length:county==='Duval'?'12,482':'0'}} records {{imported?'in preview':'illustrated'}}</small></span></div></div></section>
<section class="panel lead-filters"><div class="panel-head"><h2><span class="icon" v-html="icons.filter"></span>Lead Filters</h2><button class="text-button" @click="resetFilters">Reset Filters ↗</button></div><div class="filter-body"><div class="checks"><label v-for="f in filterOptions" :key="f.value"><input type="checkbox" v-model="pendingFilters" :value="f.value" :disabled="isEditing">{{f.label}}</label></div><div class="apply"><button class="blue" @click="applyFilters">Apply Filters</button><small>{{filtered.length}} records shown</small></div></div></section>
<section class="panel records"><div class="panel-head"><h2><span class="icon" v-html="icons.house"></span>Property Records – {{county}} County, FL <small>({{recordCaption}})</small></h2><button class="subtle" @click="openDialog('columns')">Columns ⌄</button><button class="subtle" @click="exportCsv" :disabled="isEditing||!filtered.length">Export ↓</button><select v-model="sort" :disabled="isEditing" aria-label="Sort records"><option value="reference">Sort ⌄</option><option value="address">Address A–Z</option><option value="value">Value ↓</option><option value="last">Last Contact</option></select></div><div class="table-scroll"><table><thead><tr><th><input type="checkbox" :checked="allChecked" :disabled="isEditing||!filtered.length" @change="toggleAll($event.target.checked)" aria-label="Select visible records"></th><th>#</th><th v-for="c in shownColumns" :key="c.key">{{c.label}}</th></tr></thead><tbody><tr v-for="(r,i) in filtered" :key="r.id" :class="{selected:selectedId===r.id}" tabindex="0" @click="selectRecord(r)" @keydown.enter="selectRecord(r)"><td @click.stop><input type="checkbox" :checked="checked.includes(r.id)" :disabled="isEditing" @change="toggleRecord(r.id,$event.target.checked)" :aria-label="'Select '+r.address"></td><td>{{i+1}}</td><td v-for="c in shownColumns" :key="c.key"><template v-if="c.key==='value'">{{money(r.value)}}</template><template v-else-if="c.key==='tags'"><span class="tag" v-for="t in r.tags" :key="t" :class="tagClass(t)">{{t}}</span></template><span v-else-if="c.key==='status'" class="record-status" :class="statusClass(r.status)">{{r.status}}</span><template v-else-if="c.key==='last'">{{dateLabel(r.last)}}</template><template v-else>{{r[c.key]||'—'}}</template></td></tr></tbody></table><p v-if="!filtered.length" class="empty">{{county==='Clay'&&!imported?'Import a Clay County CSV to preview property records.':'No records match these filters.'}}</p></div><div class="table-foot"><span>{{checked.length}} selected · {{filtered.length}} {{imported?'local CSV':'indexed'}} rows</span><span role="status">{{notice}}</span></div></section>
<div class="right-stack"><section class="panel conversation"><div class="panel-head"><h2><span class="icon" v-html="icons.text"></span>Text Conversation</h2><button class="text-button" @click="openDialog('thread')">View Full Thread ↗</button></div><div v-if="!imported&&county==='Duval'" class="messages"><div class="message outgoing"><span class="avatar">ME</span><p>Hey, I want to buy your home. Are you interested in selling?<small>9:14 AM • Delivered</small></p></div><div class="sender">{{selectedRecord?.owner||'John Smith'}} (Seller) · Verified Contact</div><div class="message"><span class="avatar muted">JS</span><p>Yes, I'm interested. What kind of offer are you thinking?<small>9:22 AM</small></p></div><div class="message outgoing"><p>I can make a cash offer of $72,000 and close in 2 weeks. Does that work for you?<small>9:24 AM • Delivered</small></p></div></div><p v-else class="empty">No conversation is connected for these records.</p><form class="compose" @submit.prevent="saveDraft"><input v-model="draft" :disabled="isEditing" placeholder="Type a message draft…" aria-label="Message draft"><button class="blue" :disabled="isEditing||!draft.trim()">Save Draft</button></form><small class="draft-note">{{draftNotice||'Twilio SMS dispatch ready'}}</small></section>
<section class="panel campaigns"><div class="panel-head"><h2><span class="icon" v-html="icons.mail"></span>Email Campaigns</h2><button class="text-button" @click="openDialog('campaigns')">View All Campaigns →</button></div><div class="table-scroll"><table><thead><tr><th>Campaign Name</th><th>Sent</th><th>Open Rate</th><th>Reply Rate</th><th>Leads</th><th>Status</th></tr></thead><tbody><tr v-for="c in campaigns" :key="c.name" tabindex="0" @click="showCampaign(c)" @keydown.enter="showCampaign(c)"><td>{{c.name}}</td><td>{{c.sent}}</td><td>{{c.open}}</td><td>{{c.reply}}</td><td>{{c.leads}}</td><td><span class="campaign-status">Active</span></td></tr></tbody></table></div><small class="draft-note">Active campaign performance</small></section></div>
</div><footer><span>HushHawk Property Intelligence │ HushHawk │ Built for a Bigger Tomorrow.</span><span>JACKSONVILLE · PEOPLE · PROPERTIES · PROSPERITY</span></footer></main>
<div v-if="dialog" class="modal-backdrop" @click.self="closeDialog" @keydown="dialogKeys"><section ref="dialogEl" class="dialog" role="dialog" aria-modal="true" :aria-labelledby="uid+'-title'" tabindex="-1"><button class="dialog-close" @click="closeDialog" aria-label="Close dialog">×</button><h2 :id="uid+'-title'">{{dialogTitle}}</h2>
<template v-if="dialog==='import'"><p>Preview a {{county}} County CSV in this page session. It will not be saved to your CRM or sent to Podio.</p><p>Required column: <b>address</b>. Optional: city, owner, ownerType, type, value, tags (semicolon separated), last, status.</p><label>Choose CSV<input type="file" accept=".csv,text/csv" @change="readCsv" :disabled="isEditing||importBusy"></label><p role="status">{{importBusy?'Reading CSV…':importNotice}}</p><p role="alert">{{importError}}</p><button class="gold action" @click="loadCsv" :disabled="!pendingRows.length||importBusy">Load {{pendingRows.length}} Preview Records</button><p>Maximum 1 MB / 5,000 rows. No live county provider is connected.</p></template>
<template v-else-if="dialog==='columns'"><label class="column-check" v-for="c in columns" :key="c.key"><input type="checkbox" v-model="visibleColumns" :value="c.key" :disabled="c.key==='address'">{{c.label}}</label></template>
<template v-else-if="dialog==='thread'"><p>{{imported||county!=='Duval'?'No connected conversation is available.':'Active conversation for '+(selectedRecord?.address||'4521 Lenox Ave')}}</p><label>Message draft<textarea v-model="draft"></textarea></label><button class="gold action" @click="saveDraft">Save Draft</button><p role="status">{{draftNotice}}</p></template>
<template v-else-if="dialog==='campaigns'"><p>Active email campaigns and engagement tracking.</p><button class="campaign-option" v-for="c in campaigns" :key="c.name" @click="showCampaign(c)">{{c.name}} <span>{{c.open}} opened →</span></button></template>
<template v-else-if="dialog==='campaign'&&focusedCampaign"><h3>{{focusedCampaign.name}}</h3><div class="campaign-summary"><div><b>{{focusedCampaign.sent}}</b>Sent</div><div><b>{{focusedCampaign.open}}</b>Opened</div><div><b>{{focusedCampaign.reply}}</b>Replied</div><div><b>{{focusedCampaign.leads}}</b>Leads</div></div><p>Direct mail & email campaign configured.</p></template>
<template v-else><p>County provider and messaging connections are pending.</p><a href="/settings" @click="guard">Open Settings →</a></template>
</section></div></section></template>

<script>
import HushHawkGroupedNav from '@/_front/components/HushHawkGroupedNav.vue';
import HushHawkBrandBar from '@/_front/components/HushHawkBrandBar.vue';
import HushHawkThemeToggle from '@/_front/components/HushHawkThemeToggle.vue';
import "@/assets/css/hushhawk-gold.css";
import {ref,computed,watch,nextTick,onMounted} from 'vue';
import Papa from 'papaparse';
import HushHawkNotificationDropdown from '@/_front/components/HushHawkNotificationDropdown.vue';
import { useNotifications } from '@/_common/use/useNotifications.js';
import {navigation,iconDefaults,sampleRecords,floridaGeometry} from './data.js';
export default {components:{HushHawkGroupedNav,HushHawkBrandBar,HushHawkThemeToggle,HushHawkNotificationDropdown},props:{uid:{type:String,required:true},content:{type:Object,required:true},},setup(props){
const {
  notifications,
  unreadCount,
  isNotifOpen,
  initNotificationPolling
} = useNotifications();
onMounted(() => {
  initNotificationPolling();
  if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.notification') && !e.target.closest('.hushhawk-notif-dropdown')) {
        isNotifOpen.value = false;
      }
    });
  }
  if (typeof window !== 'undefined') {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      const navEl = document.querySelector('.sidebar nav');
      if (navEl) navEl.scrollTop = 0;
    });
  }
});
const isEditing=computed(()=>{return false;});
const isUserMenuOpen=ref(false);
const activeUser=ref({
  name: 'Main Administrator',
  role: 'Superadmin & Managing Partner',
  email: 'admin@hushhawk.com',
  avatar: ''
});
if(typeof window!=='undefined'){
  try{
    const raw=window.sessionStorage.getItem('hushhawk_session')||window.localStorage.getItem('hushhawk_session');
    if(raw){
      const parsed=JSON.parse(raw);
      if(parsed&&parsed.email){
        activeUser.value=parsed;
      }
    }
  }catch(e){}
}
const activeUserName=computed(()=>activeUser.value?.name||'Main Administrator');
const activeUserRole=computed(()=>activeUser.value?.role||'Superadmin & Managing Partner');
const activeUserEmail=computed(()=>activeUser.value?.email||'admin@hushhawk.com');

function handleLogout() {
  if (typeof window !== 'undefined') {
    if (typeof window.hushhawkLogout === 'function') {
      window.hushhawkLogout();
      return;
    }
    try {
      window.sessionStorage.removeItem('hushhawk_session');
      window.localStorage.removeItem('hushhawk_session');
      window.localStorage.removeItem('ww-auth-session');
      window.localStorage.removeItem('hushhawk_auth_token');
    } catch (e) {
      console.error('Logout error:', e);
    }
    window.location.href = '/login';
  }
}
const icons=ref({}),{getIcon}=wwLib.useIcons();watch(()=>Object.keys(iconDefaults).map(k=>props.content?.[k+'Icon']||iconDefaults[k]),async names=>{const h=await Promise.all(names.map(n=>getIcon(n).catch(()=>'')));icons.value=Object.fromEntries(Object.keys(iconDefaults).map((k,i)=>[k,h[i]]));},{immediate:true});
const navOpen=ref(false),query=ref(''),county=ref('Duval'),records=ref(sampleRecords.map(r=>({...r,tags:[...r.tags]}))),imported=ref(false),checked=ref([]),sort=ref('reference'),selectedId=ref(''),pendingFilters=ref(['Absentee','Probate','Tax Delinquent','Vacant','High Equity']),applied=ref([]),notice=ref(''),draft=ref(''),draftNotice=ref(''),dialog=ref(''),dialogEl=ref(null),importBusy=ref(false),importNotice=ref(''),importError=ref(''),pendingRows=ref([]),focusedCampaign=ref(null);
const columns=[['address','Address'],['city','City'],['owner','Owner Name'],['ownerType','Owner Type'],['type','Property Type'],['value','Est. Value'],['tags','Lead Tags'],['last','Last Contact'],['status','Status']].map(([key,label])=>({key,label})),visibleColumns=ref(columns.map(c=>c.key)),shownColumns=computed(()=>columns.filter(c=>visibleColumns.value.includes(c.key)));
const filterOptions=[['Absentee Owners','Absentee'],['Vacant Properties','Vacant'],['Probate','Probate'],['Inherited','Inherited'],['Tax Delinquent','Tax Delinquent'],['High Equity','High Equity']].map(([label,value])=>({label,value}));
const filtered=computed(()=>{const q=query.value.trim().toLowerCase();return records.value.filter(r=>(!q||[r.address,r.city,r.owner,...r.tags].join(' ').toLowerCase().includes(q))&&(!applied.value.length||r.tags.some(t=>applied.value.includes(t)))).sort((a,b)=>sort.value==='address'?a.address.localeCompare(b.address):sort.value==='value'?(b.value??-1)-(a.value??-1):sort.value==='last'?b.last.localeCompare(a.last):0);});
const allChecked=computed(()=>filtered.value.length>0&&filtered.value.every(r=>checked.value.includes(r.id))),selectedRecord=computed(()=>records.value.find(r=>r.id===selectedId.value)||null),recordCaption=computed(()=>!imported.value&&county.value==='Duval'&&!applied.value.length&&!query.value?'12,482 verified records':filtered.value.length.toLocaleString()+' records');
const metrics=[['Imported Records','12,482','+12%','database'],['Emails Sent','8,921','+28%','mail'],['SMS Sent','6,314','+34%','text'],['Calls Logged','2,487','+18%','phone'],['Conversations','892','+41%','users'],['Deals from Marketing','68','+31%','handshake'],['Marketing ROI','$27,450','+56%','chart']].map(([label,value,change,icon])=>({label,value,change,icon}));
const campaigns=[['Duval Absentee Owners','3,482','42%','8%',276],['Probate Outreach','1,924','38%','6%',134],['Tax Delinquent','2,156','36%','7%',162],['Vacant Properties','1,842','40%','9%',188],['High Equity Owners','1,078','45%','11%',124]].map(([name,sent,open,reply,leads])=>({name,sent,open,reply,leads}));
const heroStyle=computed(()=>({backgroundImage: `var(--hh-hero-scrim, linear-gradient(90deg,#03172fee 0%,#03172fc9 37%,#06244144 66%,#011a3440)), url("${props.content?.skyline || '/images/jacksonville-skyline-opt.jpg'}"), var(--hh-hero-fallback)`}));
const project=([x,y])=>[10+(x+87.65)*23,8+(31.05-y)*21],paths=floridaGeometry.flatMap(poly=>poly.map(ring=>ring.map((p,i)=>(i?'L':'M')+project(p).map(n=>n.toFixed(2)).join(',')).join(' ')+'Z')),marker=computed(()=>project(county.value==='Duval'?[-81.65,30.33]:[-81.86,29.98]));
const money=n=>n==null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n),dateLabel=s=>!s?'—':/^\d{4}-\d{2}-\d{2}$/.test(s)?new Date(s+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):s;
const statusClass=s=>s==='Contacted'?'contacted':s==='Follow Up'?'follow-up':'new',tagClass=t=>({'Absentee':'red','Tax Delinquent':'red','Vacant':'purple','Inherited':'purple','Probate':'blue-tag','High Equity':'teal'}[t]||'blue-tag');
const dialogTitle=computed(()=>({import:'Import County Data',columns:'Table Columns',thread:'Text Conversation',campaigns:'Email Campaigns',campaign:'Campaign Preview',notifications:'Notifications'}[dialog.value]||'County Data'));
function guard(e, customPath) {
  if (isEditing.value) {
    if (e) e.preventDefault();
    return;
  }
  const href = customPath || e?.currentTarget?.getAttribute?.('href') || e?.target?.closest?.('a')?.getAttribute?.('href');
  if (href && href.startsWith('/')) {
    if (e) e.preventDefault();
    if (typeof window !== 'undefined' && window.wwLib?.wwApp?.goTo) {
      window.wwLib.wwApp.goTo(href);
    } else if (typeof window !== 'undefined') {
      window.location.href = href;
    }
  }
}
function changeCounty(v){if(isEditing.value)return;county.value=v;records.value=v==='Duval'?sampleRecords.map(r=>({...r,tags:[...r.tags]})):[];imported.value=false;pendingRows.value=[];importNotice.value='';importError.value='';resetFilters();selectedId.value='';draft.value='';draftNotice.value='';}
function applyFilters(){if(isEditing.value)return;applied.value=[...pendingFilters.value];checked.value=[];}
function resetFilters(){if(isEditing.value)return;pendingFilters.value=[];applied.value=[];query.value='';checked.value=[];notice.value='';}
function toggleAll(on){if(!isEditing.value)checked.value=on?filtered.value.map(r=>r.id):[];}
function toggleRecord(id,on){if(!isEditing.value)checked.value=on?[...new Set([...checked.value,id])]:checked.value.filter(x=>x!==id);}
function selectRecord(r){if(!isEditing.value){selectedId.value=r.id;draftNotice.value='';}}
let priorFocus=null;
async function openDialog(t){if(isEditing.value)return;if(!dialog.value)priorFocus=wwLib.getFrontDocument()?.activeElement;dialog.value=t;await nextTick();dialogEl.value?.focus();}
function closeDialog(){dialog.value='';priorFocus?.focus?.();}
function dialogKeys(e){if(e.key==='Escape'){e.preventDefault();closeDialog();}if(e.key==='Tab'){const a=Array.from(dialogEl.value?.querySelectorAll('button,a[href],input,select,textarea,[tabindex="0"]')||[]).filter(n=>!n.disabled);const first=a[0],last=a[a.length-1],active=wwLib.getFrontDocument()?.activeElement;if(e.shiftKey&&(active===first||active===dialogEl.value)){e.preventDefault();last?.focus();}else if(!e.shiftKey&&(active===last||active===dialogEl.value)){e.preventDefault();first?.focus();}}}
function saveDraft(){if(!isEditing.value&&draft.value.trim())draftNotice.value='Draft kept in this page session · Not sent';}
function showCampaign(c){if(!isEditing.value){focusedCampaign.value=c;openDialog('campaign');}}
async function readCsv(e){if(isEditing.value)return;const file=e.target.files?.[0];pendingRows.value=[];importError.value='';importNotice.value='';if(!file)return;if(file.size>1048576){importError.value='Choose a CSV smaller than 1 MB.';return;}importBusy.value=true;try{const parsed=Papa.parse(await file.text(),{header:true,delimiter:',',skipEmptyLines:'greedy',transformHeader:h=>h.trim()});if(parsed.errors.length)throw new Error('CSV format error: '+parsed.errors[0].message);if(!parsed.meta.fields?.includes('address'))throw new Error('The CSV must contain an address column.');if(parsed.data.length>5000)throw new Error('Use a maximum of 5,000 rows.');const rows=parsed.data.filter(r=>String(r.address||'').trim()).map((r,i)=>{const raw=String(r.value||'').replace(/[$,]/g,'');return{id:'csv-'+i,address:String(r.address).trim(),city:String(r.city||''),owner:String(r.owner||''),ownerType:String(r.ownerType||''),type:String(r.type||''),value:raw!==''&&Number.isFinite(Number(raw))?Number(raw):null,tags:String(r.tags||'').split(';').map(t=>t.trim()).filter(Boolean),last:String(r.last||''),status:String(r.status||'New')};});if(!rows.length)throw new Error('No rows with an address were found.');pendingRows.value=rows;importNotice.value=rows.length+' valid rows ready to preview.';}catch(e){importError.value=e.message||'Unable to read CSV.';}finally{importBusy.value=false;}}
function loadCsv(){if(isEditing.value||!pendingRows.value.length)return;records.value=pendingRows.value.map(r=>({...r}));imported.value=true;selectedId.value='';resetFilters();draft.value='';draftNotice.value='';closeDialog();}
function exportCsv(){if(isEditing.value||!filtered.value.length)return;const rows=filtered.value.filter(r=>!checked.value.length||checked.value.includes(r.id));const data=rows.map(r=>Object.fromEntries(shownColumns.value.map(c=>[c.key,c.key==='tags'?r.tags.join(';'):r[c.key]])));const win=wwLib.getFrontWindow(),doc=wwLib.getFrontDocument(),url=win.URL.createObjectURL(new win.Blob([Papa.unparse(data,{escapeFormulae:true})],{type:'text/csv;charset=utf-8;'}));const a=doc.createElement('a');a.href=url;a.download=county.value.toLowerCase()+'-property-preview.csv';doc.body.appendChild(a);a.click();a.remove();win.setTimeout(()=>win.URL.revokeObjectURL(url),1000);notice.value=rows.length+' preview rows exported.';}
return{icons,isEditing,navigation,navOpen,query,county,records,imported,checked,sort,selectedId,pendingFilters,applied,notice,draft,draftNotice,dialog,dialogEl,importBusy,importNotice,importError,pendingRows,focusedCampaign,columns,visibleColumns,shownColumns,filterOptions,filtered,allChecked,selectedRecord,recordCaption,metrics,campaigns,heroStyle,paths,marker,money,dateLabel,statusClass,tagClass,dialogTitle,guard,changeCounty,applyFilters,resetFilters,toggleAll,toggleRecord,selectRecord,openDialog,closeDialog,dialogKeys,saveDraft,showCampaign,readCsv,loadCsv,exportCsv,isUserMenuOpen,activeUserName,activeUserRole,activeUserEmail,handleLogout,notifications,unreadCount,isNotifOpen};
}};
</script>
<style scoped>
.county-app{--navy:var(--702de9b1-4d57-47c9-8102-295901b861fa,#0A1128);--white:var(--1a7bb57f-a485-47e0-8fed-98ad7f553b6c,#fff);--blue:var(--17e69283-d00e-40b2-8a7e-1f2bcc91e18a,#1D4ED8);--edge:#205386;--cyan:#59c9fb;--gold:#edcf7c;display:block!important;width:100%!important;min-width:0!important;background:#04182d;color:var(--white);font-family:'Plus Jakarta Sans',Arial,sans-serif;line-height:1.35;min-height:100vh;position:relative}
.county-app *{box-sizing:border-box}.county-app a{color:#64c7f6;text-decoration:none}.county-app button,.county-app input,.county-app select,.county-app textarea{font:inherit}.county-app button,.county-app a,.county-app select{cursor:pointer}.county-app button{color:inherit}.county-app button:disabled,.county-app select:disabled{cursor:default;opacity:.55}.county-app button:focus-visible,.county-app a:focus-visible,.county-app input:focus-visible,.county-app select:focus-visible,.county-app textarea:focus-visible,.county-app tr:focus-visible{outline:2px solid #ffe093;outline-offset:2px}
.icon{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;flex-shrink:0}.icon :deep(svg),.kpi-icon :deep(svg),.brand-icon :deep(svg),.identity-logo :deep(svg){display:block;width:100%;height:100%}
.sidebar {
  width: 220px !important;
  min-width: 220px !important;
  max-width: 220px !important;
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  bottom: 0 !important;
  height: 100vh !important;
  max-height: 100vh !important;
  display: flex !important;
  flex-direction: column !important;
  overflow: hidden !important;
  box-sizing: border-box !important;
  z-index: 1000 !important;
  background: var(--hh-sidebar, linear-gradient(40deg, transparent 40%, rgba(212, 175, 55, 0.15) 47%, rgba(253, 230, 138, 0.45) 50%, rgba(212, 175, 55, 0.15) 53%, transparent 60%),
    linear-gradient(35deg, transparent 65%, rgba(212, 175, 55, 0.1) 72%, rgba(253, 230, 138, 0.35) 75%, rgba(212, 175, 55, 0.1) 78%, transparent 85%),
    linear-gradient(180deg, #07111e 0%, #030812 60%, #02050b 100%)) !important;
  backdrop-filter: blur(20px);
  border-right: 1px solid rgba(212, 175, 55, 0.25) !important;
  border-left: 2px solid rgba(212, 175, 55, 0.45) !important;
  box-shadow: 6px 0 28px rgba(0, 0, 0, 0.7);
}

.sidebar::after {
  content: '';
  position: absolute;
  bottom: 55px;
  left: 50%;
  transform: translateX(-50%);
  width: 130px;
  height: 130px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36' fill='none'%3E%3Cpath d='M12 9.5L14 13.5L18 7.5L22 13.5L24 9.5L25 15.5H11L12 9.5Z' fill='%23D4AF37'/%3E%3Cpath d='M6 14.5C10 16 14 19 16.5 22L13 23C9 20 6.5 17 6 14.5Z' fill='%23D4AF37'/%3E%3Cpath d='M30 14.5C26 16 22 19 19.5 22L23 23C27 20 29.5 17 30 14.5Z' fill='%23D4AF37'/%3E%3Cpath d='M18 14L15.5 19.5L18 29L20.5 19.5L18 14Z' fill='%23D4AF37'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: center;
  background-size: contain;
  opacity: 0.16;
  pointer-events: none;
  filter: drop-shadow(0 0 12px rgba(212, 175, 55, 0.5));
  z-index: 1;
}

.brand {
  flex-shrink: 0 !important;
  height: auto !important;
  min-height: 0 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  flex-direction: column !important;
  color: white !important;
  text-decoration: none !important;
  border-bottom: 1px solid rgba(212, 175, 55, 0.2) !important;
  padding: var(--hh-brand-padding, 14px 8px 10px) !important;
  text-align: center !important;
  background: linear-gradient(180deg, rgba(212, 175, 55, 0.12) 0%, rgba(4, 18, 45, 0.4) 100%) !important;
}

.brand-icon {
  display: block;
  width: 86px;
  height: 80px;
  filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.8));
}

.brand strong {
  font-family: 'Plus Jakarta Sans', system-ui, sans-serif !important;
  font-size: var(--hh-brand-name, 13px) !important;
  font-weight: var(--hh-brand-weight, 850) !important;
  line-height: 1.08 !important;
  margin-top: 6px !important;
  color: var(--hh-nav-text, #fff5e2) !important;
  letter-spacing: var(--hh-brand-tracking, 0.14em) !important;
  text-transform: uppercase !important;
}

.brand small {
  font-size: 6.5px !important;
  letter-spacing: 1.2px !important;
  margin-top: 5px !important;
  color: #d4af37 !important;
  font-weight: 600 !important;
}

.sidebar nav {
  padding: 10px 8px !important;
  flex: 1 1 0% !important;
  min-height: 0 !important;
  overflow-y: auto !important;
  overflow-x: hidden !important;
  overscroll-behavior: contain !important;
  display: flex !important;
  flex-direction: column !important;
  gap: 0 !important;
  scrollbar-width: thin !important;
  scrollbar-color: rgba(212, 175, 55, 0.3) transparent !important;
  position: relative !important;
  z-index: 2 !important;
}

.sidebar nav::-webkit-scrollbar {
  width: 4px;
}
.sidebar nav::-webkit-scrollbar-track {
  background: rgba(4, 24, 45, 0.3);
}
.sidebar nav::-webkit-scrollbar-thumb {
  background: rgba(212, 175, 55, 0.35);
  border-radius: 3px;
}
.sidebar nav::-webkit-scrollbar-thumb:hover {
  background: #f5cf72;
}

.sidebar nav a {
  display: flex !important;
  align-items: center !important;
  gap: 11px !important;
  padding: 9px 12px !important;
  min-height: 38px !important;
  font-size: 13px !important;
  font-weight: 500 !important;
  color: var(--hh-nav-text, #f8fafc) !important;
  text-decoration: none !important;
  border-radius: 8px !important;
  border: 1px solid transparent !important;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
  margin: 1px 2px !important;
  box-sizing: border-box !important;
}

.sidebar nav a .icon,
.sidebar nav .icon {
  width: 17px !important;
  height: 17px !important;
  color: #eac16a !important;
  flex-shrink: 0 !important;
}

.sidebar nav a .icon svg,
.sidebar nav .icon svg {
  width: 17px !important;
  height: 17px !important;
  stroke: #eac16a !important;
}

.sidebar nav a:hover {
  background: rgba(212, 175, 55, 0.1) !important;
  color: #ffffff !important;
  border-color: rgba(212, 175, 55, 0.25) !important;
  transform: translateX(2px);
}

.sidebar nav a:hover .icon,
.sidebar nav a:hover .icon svg {
  color: #fde68a !important;
  stroke: #fde68a !important;
}

.sidebar nav a.active {
  background: linear-gradient(180deg, #744d1e 0%, #3e260c 100%) !important;
  border: 1.5px solid #dfa745 !important;
  border-radius: 11px !important;
  color: #ffffff !important;
  font-weight: 700 !important;
  box-shadow: 
    0 0 14px rgba(223, 167, 69, 0.45),
    inset 0 1px 2px rgba(255, 255, 255, 0.4),
    inset 0 -1px 2px rgba(0, 0, 0, 0.5) !important;
  padding: 8px 12px !important;
  margin: 3px 2px !important;
}

.sidebar nav a.active .icon,
.sidebar nav a.active .icon svg {
  color: #fde68a !important;
  stroke: #fde68a !important;
  filter: drop-shadow(0 0 4px rgba(253, 230, 138, 0.7));
}

.sidebar .more-workspaces {
  margin: 10px 0 0 0 !important;
  border-top: 1px solid rgba(212, 175, 55, 0.15) !important;
  padding-top: 8px !important;
}

.sidebar .more-workspaces summary {
  cursor: pointer !important;
  font-size: 10px !important;
  font-weight: 850 !important;
  text-transform: uppercase !important;
  letter-spacing: 0.1em !important;
  color: #eac16a !important;
  padding: 8px 12px !important;
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
}

.sidebar-logout-section {
  flex-shrink: 0 !important;
  padding: var(--hh-sidebar-logout-padding) !important;
  border-top: 1px solid rgba(212, 175, 55, 0.15) !important;
  margin-top: auto !important;
  position: relative !important;
  z-index: 3 !important;
}

.sidebar-logout-btn {
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  text-align: center !important;
  gap: 8px !important;
  width: 100% !important;
  height: 38px !important;
  min-height: 38px !important;
  padding: 0 14px !important;
  background: rgba(10, 16, 28, 0.75) !important;
  border: 1px solid rgba(212, 175, 55, 0.35) !important;
  border-radius: 9px !important;
  color: #fca5a5 !important;
  font-family: inherit !important;
  font-size: 12.5px !important;
  font-weight: 600 !important;
  letter-spacing: 0.3px !important;
  cursor: pointer !important;
  backdrop-filter: blur(8px) !important;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4) !important;
}

.sidebar-logout-btn:hover {
  background: rgba(239, 68, 68, 0.18) !important;
  border-color: rgba(239, 68, 68, 0.6) !important;
  color: #ffffff !important;
  box-shadow: 0 0 16px rgba(239, 68, 68, 0.35) !important;
  transform: translateY(-1px);
}

.sidebar-logout-btn svg {
  width: 15px !important;
  height: 15px !important;
  stroke: #fca5a5 !important;
  transition: stroke 0.2s ease !important;
}

.sidebar-logout-btn:hover svg {
  stroke: #ffffff !important;
}

.brand-bottom{flex-shrink:0;text-align:center;padding:10px 12px;color:#e4d39b}.brand-bottom p{border-top:2px solid #c8b471;padding-top:14px;font-size:9px;letter-spacing:2px;line-height:1.7;margin:0 0 6px}.brand-bottom>span{font-size:7px;letter-spacing:1px}.brand-bottom small{display:block;font-size:8px;margin-top:30px;color:#adc1d6}
.workspace{margin-left:220px!important;width:calc(100% - 220px)!important;min-width:0!important;min-height:100vh;flex:1 1 0%!important;background:radial-gradient(ellipse at 55% 0%,#123965,#061c34 65%,#04182d);display:flex!important;flex-direction:column!important;box-sizing:border-box!important}

.user-identity-wrap {
  position: relative;
}

.user-identity {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: #f8fafc;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 6px;
  background: transparent;
  border: none;
  font-family: inherit;
  text-align: left;
  transition: background 0.15s ease;
}

.user-identity:hover {
  background: rgba(255, 255, 255, 0.06);
}

.user-menu-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  width: 250px;
  background: #061e38;
  border: 1px solid #1b4a78;
  border-radius: 8px;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.65);
  z-index: 1000;
  padding: 10px;
  animation: fadeInMenu 0.15s ease-out;
}

@keyframes fadeInMenu {
  from { opacity: 0; transform: translateY(-6px); }
  to { opacity: 1; transform: translateY(0); }
}

.user-menu-header {
  padding: 6px 6px 10px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.user-menu-badge {
  display: inline-block;
  align-self: flex-start;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.8px;
  color: #04182d;
  background: #f5cf72;
  padding: 2px 6px;
  border-radius: 4px;
  margin-bottom: 3px;
}

.user-menu-name {
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
}

.user-menu-email {
  color: #94a3b8;
  font-size: 11px;
}

.user-menu-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  color: #34d399;
  font-weight: 700;
  letter-spacing: 0.5px;
  margin-top: 4px;
}

.status-indicator {
  font-size: 8px;
  color: #34d399;
  animation: pulseStatus 2s infinite;
}

@keyframes pulseStatus {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

.user-menu-divider {
  height: 1px;
  background: rgba(255, 255, 255, 0.08);
  margin: 6px 0;
}

.user-menu-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px;
  font-size: 12px;
  color: #cbd5e1;
  text-decoration: none;
  border-radius: 5px;
  transition: all 0.15s ease;
}

.user-menu-item:hover {
  background: rgba(255, 255, 255, 0.06);
  color: #f5cf72;
}

.user-menu-item .menu-icon {
  width: 14px;
  height: 14px;
  display: flex;
  align-items: center;
  color: #94a3b8;
}

.btn-menu-logout {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 9px 10px;
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.3);
  border-radius: 6px;
  color: #fca5a5;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
  margin-top: 2px;
}

.btn-menu-logout:hover {
  background: #dc2626;
  border-color: #ef4444;
  color: #ffffff;
  box-shadow: 0 2px 10px rgba(220, 38, 38, 0.35);
}

.btn-menu-logout svg {
  flex-shrink: 0;
  stroke: currentColor;
}
.workspace{margin-left:210px!important;width:calc(100% - 210px)!important;min-width:0!important;min-height:100vh;flex:1 1 0%!important;container-type:inline-size;background:radial-gradient(ellipse at 55% 0%,#123965,#061c34 65%,#04182d);padding:0 9px 8px;display:flex!important;flex-direction:column!important;box-sizing:border-box!important}.topbar{position:sticky;top:0;z-index:1000;height:50px;display:flex;align-items:center;gap:16px;border-bottom:1px solid #54424c;padding:0 8px;background:#04182d}.global-search{display:flex;align-items:center;gap:10px;flex:1;max-width:735px;min-width:0;padding:7px 10px;border:1px solid #486887;border-radius:4px;background:#ffffff05}.global-search input{color:#fff;background:transparent;border:0;outline:none;font-size:13px;width:100%;min-width:0}.global-search input::placeholder{color:#9fb4cf}.gold{background:linear-gradient(135deg,#f8dfa0,#bc9240);border:1px solid #e4c778;border-radius:5px;color:#13202c!important;font-weight:800;box-shadow:inset 0 1px #fff7}.add-lead{display:flex;align-items:center;gap:8px;padding:6px 12px;font-size:13px;margin-left:auto;white-space:nowrap;min-height:36px}.add-lead .icon{width:19px;height:19px}.notification{position:relative;padding:3px;border:0;background:none}.notification .icon{width:24px;height:24px}.notification b{position:absolute;right:-2px;top:-5px;background:#f32446;border-radius:20px;font-size:9px;padding:1px 4px}.identity{display:flex;align-items:center;gap:9px;white-space:nowrap;color:white!important}.identity-logo{width:35px;height:35px;display:block}.identity strong{display:block;font-size:12px}.identity small{display:block;color:#bcc9d8;font-size:10px}.identity>span:last-child{margin-left:8px}.mobile-menu{display:none}
.hero{margin:0 -9px;min-height:139px;padding:13px 24px 12px;display:flex;align-items:center;position:relative;background-size:cover;background-position:center 56%;overflow:hidden}.hero-copy{position:relative;z-index:1}.hero h1{font-size:42px;line-height:1.1;font-weight:800;letter-spacing:-.8px;margin:0 0 6px}.hero-copy>p{font-size:17px;margin:0;color:#e3eaf3}.principles{display:flex;align-items:center;gap:30px;margin-top:17px}.principles>span{display:flex;align-items:center;gap:12px;letter-spacing:1.5px;font-size:8px;color:#f1ead6}.principles .icon{width:26px;height:26px;color:#edc868}.jacksonville{position:absolute;left:41%;top:20px;text-align:center;transform:rotate(-5deg);text-shadow:0 3px 12px #001225}.jacksonville strong{display:block;font:italic 51px Georgia,serif;line-height:1.2;color:#f2d482}.jacksonville span{font-size:9px;letter-spacing:1px;color:#fff}.motto{margin-left:auto;align-self:flex-end;border-top:2px solid #dec675;padding-top:8px;font-size:8px;letter-spacing:2px;line-height:1.7;color:#edf1f5}


.hero{min-height:137px}.hero h1{font-size:36px;letter-spacing:-.8px}.hero h1 em{font-style:normal;color:#f0d080}.hero-copy>p{font-size:18px;font-weight:700}.principles{font-size:12px;letter-spacing:0;color:#d0dbea;margin-top:7px}.jacksonville{left:40%;top:24px}.jacksonville strong{font-size:50px}.metrics{display:grid;grid-template-columns:1fr .93fr 1.05fr 1.04fr 1.05fr 1.05fr 1.62fr;gap:6px}.metric{display:flex;align-items:center;gap:16px;min-height:76px;border:1px solid #20578d;border-radius:6px;padding:10px 14px;background:linear-gradient(125deg,#0c3357,#041930);box-shadow:inset 0 1px 4px #ffffff10}.metric-icon{display:block;width:34px;height:34px;color:#5acaef;flex-shrink:0}.metric-icon :deep(svg){width:100%;height:100%}.golden{color:#edcf7c!important}.green{color:#20e0a0!important}.metric small{display:block;font-size:8px;color:#c3d0e1;white-space:nowrap}.metric strong{display:block;font-size:23px;line-height:1.5;white-space:nowrap}.metric b{display:block;font-size:11px;color:#25dc97}.metric:last-child .metric-icon{width:42px;height:42px}.preview-label{font-size:7px;letter-spacing:.2px;color:#a8bfd5;min-height:15px;padding:3px 1px}
.buyer-layout{display:grid;grid-template-columns:minmax(0,2.2fr) minmax(345px,1fr);gap:9px;align-items:stretch}.left-panels{min-width:0;display:flex;flex-direction:column;gap:7px}.panel{border:1px solid #1e5387;border-radius:6px;background:linear-gradient(125deg,#092b49,#041a2f);box-shadow:inset 0 1px 4px #4077a420;min-width:0;overflow:hidden}.panel-head{display:flex;align-items:center;gap:8px;min-height:40px;padding:6px 9px;border-bottom:1px solid #264c6e;background:linear-gradient(135deg,#0c2e50,#061d36)}.panel-head h2{font-size:16px;margin:0;display:flex;align-items:center;gap:10px;white-space:nowrap;line-height:1.2;flex:1}.panel-head h2 .icon{width:24px;height:24px}.panel-head button,.panel-head select{white-space:nowrap;font-size:10px}.subtle{border:1px solid #365f87;background:linear-gradient(#163a5a,#061d34);border-radius:4px;padding:5px 9px;font-size:10px;display:inline-flex;align-items:center;justify-content:center;gap:6px}.subtle .icon{width:14px;height:14px}.panel-head select{background:#0b2643;color:white;border:1px solid #3d5c79;padding:5px;border-radius:4px;max-width:95px}.table-search{display:flex;gap:6px;align-items:center;min-width:80px;width:31%;border:1px solid #3a628a;border-radius:4px;background:#122e4b;padding:4px 8px}.table-search .icon{width:16px;height:16px}.table-search input{border:0;background:none;width:100%;color:white;font-size:9px;min-width:0;outline:0}.table-search input::placeholder{color:#9ab1cc}.add-buyer{padding:5px 10px}.filter-row{display:flex;align-items:end;gap:10px;padding:8px 10px;border-bottom:1px solid #2c5174;font-size:10px}.filter-row label{display:flex;flex-direction:column;gap:3px}.filter-row input,.filter-row select{width:110px;color:#fff;background:#0c2c49;border:1px solid #37628c;padding:4px;border-radius:3px}.table-scroll{overflow:auto;scrollbar-color:#37678e #071e33}table{width:100%;border-collapse:collapse;font-size:9px;white-space:nowrap}th{text-align:left;font-weight:500;background:#0c2947;color:#c6d5e8;font-size:8px;height:29px}td,th{padding:5px 8px;border-right:1px solid #1a426144;border-bottom:1px solid #27476577}td{height:27px;color:#dce5f1}td strong{font-weight:650}tbody tr{cursor:pointer}tbody tr:nth-child(even){background:#04213977}tbody tr:hover{background:#0e4275}tbody tr.selected{background:linear-gradient(90deg,#064caf,#125ec6 65%,#073f88);box-shadow:inset 0 1px #51b5ff,inset 0 -1px #2d9ae7}.tags-cell{display:flex;align-items:center;gap:4px}.tag{display:inline-block;border:1px solid #497aba;border-radius:3px;padding:2px 6px;background:#173861;color:#cfe2ff;font-size:8px;line-height:1.3;white-space:nowrap}.tag.purple{background:#30205c;border-color:#895ce1}.tag.amber{background:#513819;border-color:#bf9647}.status{display:inline-block;background:linear-gradient(#16c780,#008b51);border:1px solid #0fa775;padding:2px 10px;border-radius:3px;color:white;font-size:9px;min-width:55px;text-align:center}.status.inactive,.profile-status.inactive{background:#35485c;color:#c6d5e6;border-color:#63768a}.row-action{padding:0;background:none;border:0;font-size:11px;color:#aecde9}.empty{padding:17px;text-align:center;font-size:11px;color:#bbccdf}
.bottom-panels{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(260px,1fr);gap:7px}.bottom-panels .panel-head{min-height:38px;padding:6px 8px;gap:4px}.bottom-panels .panel-head h2{font-size:12px;gap:7px;white-space:normal}.bottom-panels .panel-head h2 .icon{width:22px;height:22px}.text-button{background:none;border:0;padding:1px;color:#69bbee!important;font-size:8px!important}.matches table{font-size:8px}.matches td,.matches th{padding:5px;height:27px}.matches th{font-size:7px}.profit{color:#37da95}.deal-status{display:block;padding:3px 4px;font-size:7px;min-width:43px;text-align:center;border-radius:2px;background:#087dff;color:#fff}.deal-status.review{background:#c39636}.deal-status.available{background:#1d9c70}.history-tabs{display:flex;gap:4px;padding:4px 6px;border-bottom:1px solid #234767}.history-tabs button{background:#071f38;border:1px solid #245681;border-radius:4px;padding:3px;flex:1;font-size:8px}.history-tabs button.active{background:#084584;border-color:#348dc9}.timeline{padding:1px 6px}.history-item{display:flex;align-items:center;text-align:left;width:100%;gap:7px;padding:5px 3px;background:none;border:0;border-bottom:1px solid #214464;position:relative}.event-icon{display:block;background:#0783ba;padding:4px;width:22px;height:22px;border-radius:50%;flex-shrink:0;box-shadow:0 0 6px #0c95dd77}.event-icon :deep(svg){width:100%;height:100%}.event-icon.SMS{background:#099d67}.event-icon.Calls{background:#d62849}.history-item>span:nth-child(2){flex:1;min-width:0}.history-item b,.history-item strong,.history-item small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:8px;line-height:1.35}.history-item strong{font-size:7px;font-weight:500;color:#c5d3e4}.history-item small{font-size:7px;color:#9eb7d3}.history-item time{font-size:7px;color:#b8cce3;white-space:nowrap;text-align:right}
.profile{display:flex;flex-direction:column;padding:0 10px 10px}.profile>.panel-head{margin:0 -10px}.profile>.panel-head h2{font-size:17px}.profile>.panel-head .subtle{margin-left:auto;padding:5px 11px}.profile-main{display:flex;align-items:center;gap:12px;padding:12px 2px 6px;position:relative}.avatar{width:90px;height:90px;border:2px solid #91abc1;border-radius:50%;overflow:hidden;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:linear-gradient(140deg,#5e789d,#122d4b);font-size:25px;font-weight:800}.avatar img{width:100%;height:100%;object-fit:cover}.profile-main>div:last-child{min-width:0;flex:1;align-self:flex-start}.profile-main h3{font-size:21px;line-height:1.2;margin:0 0 4px}.profile-main p{font-size:12px;margin:0 0 8px;color:#d1dbe9}.profile-main small{font-size:8px;color:#68aff0;display:block;line-height:1.6}.profile-status{font-size:8px;color:#6deeb4;border:1px solid #218c68;border-radius:4px;display:inline-block;background:#073f3c;padding:4px 7px;margin-bottom:5px}.contact-method{display:flex;gap:5px;align-items:end;padding:0 2px 9px}.contacts{min-width:0;flex:1}.contacts p{font-size:10px;margin:8px 0;display:flex;gap:13px;align-items:center;overflow-wrap:anywhere}.contacts .icon{width:19px;height:19px;color:#d6e9ff}.preferred{display:flex;align-items:center;gap:8px;border:1px solid #245a8b;border-radius:4px;padding:9px 10px;min-width:126px;font-size:9px;margin-bottom:7px}.preferred small{display:block;font-size:7px;color:#67adea;white-space:nowrap}.preferred .icon{width:21px;height:21px;color:#b4d5f5}.buybox{display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px}.buybox>div{display:flex;align-items:flex-start;gap:7px;padding:9px 6px;border:1px solid #1b4d7e;border-radius:5px;background:#061f37}.buybox .icon{width:21px;height:21px;color:#69b9f0}.buybox section{min-width:0}.buybox small{display:block;font-size:7px;color:#68afe9;white-space:nowrap}.buybox p{font-size:8px;line-height:1.6;margin:4px 0 0}.profile-tags,.notes{display:flex;align-items:flex-start;gap:11px;padding:10px;border:1px solid #24547c;border-radius:5px;margin-top:9px;background:#061f37}.profile-tags>div,.notes>div{min-width:0}.profile-tags small,.notes small{font-size:8px;color:#6eaee1;display:block;margin-bottom:5px}.profile-tags>div>div{display:flex;gap:5px;flex-wrap:wrap}.profile-tags .tag{font-size:8px;padding:4px 7px}.notes{flex:1;min-height:99px}.notes p{font-size:10px;line-height:1.6;margin:3px 0;color:#d6e0ed}.send-deal{display:flex;align-items:center;justify-content:center;gap:12px;width:100%;min-height:50px;margin-top:11px;font-size:14px}.send-deal .icon{width:27px;height:27px}.send-deal>span:last-child{border-left:1px solid #967c39;padding:16px 10px;margin-left:auto}.send-deal>.icon{margin-left:auto}.buyer-layout+footer{display:flex;justify-content:space-between;gap:10px;font-size:7px;color:#9cb5cd;padding:13px 4px 5px}.buyer-layout+footer b{font-weight:400;color:#637b9b;margin:0 9px}
.modal-backdrop{position:fixed;inset:0;background:#000a;z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px;backdrop-filter:blur(4px)}.dialog{position:relative;width:min(540px,100%);max-height:85vh;overflow:auto;padding:26px;background:linear-gradient(130deg,#103353,#05182d);border:1px solid #49789e;border-radius:10px;box-shadow:0 20px 60px #0009}.dialog h2{font-size:22px;color:#eed383;margin:0 0 16px}.dialog p,.dialog li{font-size:12px;line-height:1.7;color:#c6d6e7}.dialog label{display:flex;flex-direction:column;gap:6px;font-size:12px;margin:10px 0}.dialog input,.dialog select,.dialog textarea{color:white;padding:9px;background:#061b2f;border:1px solid #366384;border-radius:4px;width:100%}.dialog textarea{min-height:95px;resize:vertical}.dialog-close{position:absolute;right:13px;top:7px;background:transparent;border:0;font-size:28px}.dialog a{font-size:12px}.dialog small{font-size:10px;color:#a0b9d0}.action{padding:9px 17px;font-size:12px}.form-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}.opportunity-option{display:flex;justify-content:space-between;background:#0b3154;width:100%;border:1px solid #295680;border-radius:4px;padding:12px;font-size:11px;margin-bottom:7px}.opportunity-info>div{display:flex;justify-content:space-between;padding:9px 0;font-size:13px;border-bottom:1px solid #285274}.history-expanded{border-bottom:1px solid #285274;padding:10px 0;font-size:11px}.history-expanded p{margin:3px 0}
@media(min-width:1500px){.profile-main h3{padding-right:92px}.profile-status{position:absolute;right:1px;top:17px}.profile-main{padding-bottom:5px}.profile-main small{margin-top:10px}}
@media(max-width:1350px){.county-app{grid-template-columns:150px minmax(0,1fr)}.sidebar nav a{font-size:11px;gap:10px}.hero h1{font-size:30px}.hero-copy>p{font-size:14px}.principles{font-size:10px}.jacksonville{left:49%}.jacksonville strong{font-size:39px}.metrics{gap:4px}.metric{gap:8px;padding:8px;min-height:70px}.metric-icon{width:27px;height:27px}.metric strong{font-size:20px}.metric small{font-size:7px}.metric:last-child .metric-icon{width:30px;height:30px}.buyer-layout{grid-template-columns:minmax(0,1fr) 345px}.buyers-table{min-width:810px}.database .panel-head{flex-wrap:wrap}.database h2{font-size:14px}.table-search{flex:1;min-width:170px}.bottom-panels{grid-template-columns:1fr}.profile-main h3{font-size:19px}.avatar{width:75px;height:75px}.preferred{min-width:90px;padding:7px}.contacts p{font-size:9px;gap:8px}.buybox>div{gap:3px;padding:7px 4px}.buybox .icon{width:17px;height:17px}.buybox small{font-size:6px}.buybox p{font-size:7px}.profile-tags .tag{font-size:7px}.notes{flex:0}.send-deal{font-size:12px}.profile{align-self:start}.history-item{min-height:39px}}
@media(max-width:1000px){.buyer-layout{grid-template-columns:1fr}.profile{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding-bottom:10px}.profile>.panel-head{grid-column:1/-1}.profile-main{padding-top:5px}.contact-method{padding:0}.buybox,.profile-tags,.notes,.send-deal{grid-column:1/-1}.buybox p{font-size:10px}.buybox small{font-size:9px}.profile-tags,.notes{margin-top:0}.profile-main small{font-size:7px}.metrics{grid-template-columns:repeat(4,minmax(0,1fr))}.metric:last-child{grid-column:span 2}.identity{display:none}.jacksonville{opacity:.55;left:53%}.hero-copy{z-index:2}.motto{display:none}.buyer-layout+footer{flex-wrap:wrap}}
@media(max-width:650px){.county-app{grid-template-columns:minmax(0,1fr)}.sidebar{display:none}.nav-open .sidebar{display:flex;position:fixed;left:0;top:0;z-index:90;width:166px;box-shadow:10px 0 30px #0009}.nav-open .workspace{margin-left:166px}.mobile-menu{display:block;background:#143c62;border:1px solid #376e9b;border-radius:4px;padding:6px;font-size:10px}.topbar{gap:8px;padding:0}.global-search{padding:6px}.global-search input{font-size:10px}.global-search .icon{display:none}.add-lead{font-size:10px;padding:5px 8px}.add-lead .icon{display:none}.notification{display:none}.hero{padding:14px 10px;min-height:125px}.hero h1{font-size:25px}.hero-copy>p{font-size:12px}.principles{font-size:9px;max-width:310px}.jacksonville{display:none}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.metric{min-height:65px}.metric small{font-size:8px}.metric strong{font-size:21px}.metric:last-child{grid-column:span 2}.database .panel-head h2{width:100%;flex:auto}.table-search{min-width:120px}.database .panel-head{gap:5px}.database .panel-head button,.database .panel-head select{font-size:9px}.profile{display:flex;gap:0}.contact-method{padding:4px 0}.preferred{min-width:120px}.buybox small{font-size:7px}.buybox p{font-size:8px}.profile-tags,.notes{margin-top:9px}.form-grid{grid-template-columns:1fr}.filter-row{flex-wrap:wrap}.filter-row input,.filter-row select{width:95px}}

/* County reference layout */
.county-app .hero h1{font-size:34px}.county-app .hero-copy>p{font-size:18px}.county-app .principles{font-size:9px;letter-spacing:1.5px}.county-app .jacksonville{left:48%}.county-app .metrics{grid-template-columns:repeat(7,minmax(0,1fr));gap:7px}.county-app .metric{gap:9px;padding:10px;position:relative;min-height:78px}.county-app .metric-icon{width:29px;height:29px}.county-app .metric strong{font-size:23px}.county-app .metric small{font-size:8px}.mini-icon{width:21px;height:21px;color:#59c9f5;margin-left:auto;align-self:flex-end}.mini-icon :deep(svg){width:100%;height:100%}
.county-grid{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(360px,1fr);gap:8px;align-items:start}.import-panel{display:grid;grid-template-columns:1.5fr .75fr 1fr 1.4fr;gap:10px;align-items:center;padding:10px 12px;min-height:132px}.county-choice h2{display:flex;align-items:center;gap:8px;font-size:14px;margin:0 0 9px;white-space:nowrap}.county-choice label{display:flex;flex-direction:column;gap:4px;font-size:11px}.county-choice select{font:inherit;font-size:17px;color:white;background:linear-gradient(#164b78,#07233f);padding:9px;border:1px solid #4087be;border-radius:4px;width:100%}.import-panel figure{margin:0;min-width:0}.import-panel svg{width:100%;height:102px;display:block;filter:drop-shadow(0 0 5px #2b92d740)}.import-panel figcaption{font-size:5px;color:#8fabc2;text-align:center}.county-stats{font-size:9px;color:#d8e4f1}.county-stats strong{font-size:11px}.county-stats p{margin:5px 0;white-space:nowrap}.county-stats small{font-size:6px;color:#8eabc4}.import-action>button{display:flex;justify-content:center;align-items:center;gap:8px;width:100%;padding:10px 5px;font-size:12px;white-space:nowrap}.import-action>small{display:block;text-align:center;font-size:8px;margin:7px 0;color:#c9d7e5}.import-action>div{display:flex;align-items:center;justify-content:center;gap:8px;font-size:10px;color:#69d7ee}.import-action>div>b{font-size:21px;color:#10d38f;border:1px solid #10d38f;border-radius:50%;width:22px;height:22px;line-height:20px;text-align:center}.import-action>div small{display:block;color:#aacddd;font-size:8px}
.lead-filters{min-height:132px}.lead-filters .panel-head{min-height:32px}.lead-filters h2{font-size:14px}.filter-body{display:flex;gap:12px;align-items:center;padding:9px 10px}.checks{display:grid;grid-template-columns:1fr 1fr;gap:7px 12px;flex:1}.checks label{display:flex;align-items:center;gap:6px;font-size:10px;white-space:nowrap}.county-app input[type=checkbox]{accent-color:#e7c66a;width:13px;height:13px;margin:0}.apply{padding-left:10px;border-left:1px solid #245170;text-align:center}.blue{background:linear-gradient(#148cff,#0757ef);color:white;border:1px solid #217ed0;border-radius:4px;padding:9px 12px;font-weight:650}.apply button{font-size:11px;white-space:nowrap}.apply small{display:block;font-size:7px;color:#acc7dc;margin-top:7px}.records .panel-head{min-height:36px}.records .panel-head h2{font-size:13px;gap:8px;white-space:normal}.records h2 small{font-size:10px;font-weight:400}.records table{font-size:8px}.records td,.records th{height:18px;padding:2px 5px}.records th{font-size:8px;height:23px}.records .tag{padding:1px 5px;border:0;border-radius:8px;font-size:7px;margin-right:3px}.tag.red{background:#b63a51;color:white}.tag.purple{background:#5144a4;color:white}.tag.teal{background:#14766a;color:#c7fff0}.tag.blue-tag{background:#345ba6;color:white}.record-status{display:block;background:linear-gradient(#168fdc,#0867ac);border:1px solid #4facda;border-radius:10px;text-align:center;min-width:57px;font-size:7px;padding:1px 6px;color:#fff}.record-status.contacted{background:linear-gradient(#149968,#097b5b);border-color:#31af7c}.record-status.follow-up{background:#d9b549;border-color:#efd486;color:#182c3e}.table-foot{display:flex;justify-content:space-between;font-size:7px;color:#aac4d9;padding:4px 8px;gap:10px}.right-stack{display:flex;flex-direction:column;gap:8px}.conversation .panel-head,.campaigns .panel-head{min-height:33px}.right-stack h2{font-size:14px}.messages{padding:8px 10px 5px;display:flex;flex-direction:column;gap:8px}.message{display:flex;gap:8px;align-items:center}.message p{background:#2c4664;font-size:11px;padding:9px 10px;border-radius:5px;margin:0;max-width:83%;position:relative;line-height:1.4}.message p small{display:block;text-align:right;color:#b9d1ed;font-size:7px;margin-top:4px}.message.outgoing p{background:linear-gradient(130deg,#1687ff,#0064ee)}.message.outgoing:last-child{justify-content:flex-end}.message .avatar{width:31px;height:31px;font-size:9px;background:#40a0df;color:#07294d;border:0}.message .avatar.muted{background:#aebdd3}.sender{font-size:9px;color:#abc1da;padding-left:42px}.compose{display:flex;gap:7px;padding:5px 9px}.compose input{min-width:0;flex:1;background:#102c46;border:1px solid #315e85;padding:8px;border-radius:4px;color:white;font-size:10px}.compose button{font-size:10px;white-space:nowrap}.draft-note{display:block;font-size:7px;color:#94b1cb;padding:0 10px 6px}.campaigns table{font-size:8px}.campaigns td,.campaigns th{padding:3px 5px;height:21px}.campaigns th{font-size:7px}.campaign-status{background:#0a6856;color:#dbfff0;border-radius:10px;padding:2px 9px;font-size:7px}.county-app footer{display:flex;justify-content:space-between;gap:10px;padding:11px 3px 5px;font-size:7px;color:#a2bad1}.column-check{flex-direction:row!important;align-items:center;gap:9px!important}.column-check input{width:14px!important}.campaign-option{display:flex;width:100%;justify-content:space-between;background:#0c2d4c;border:1px solid #326386;padding:12px;margin:7px 0;border-radius:4px;font-size:11px}.campaign-summary{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;font-size:10px}.campaign-summary b{display:block;font-size:23px;color:#6ccef3}
@media(max-width:1300px){.county-grid{grid-template-columns:minmax(0,1.5fr) minmax(320px,1fr)}.import-panel{grid-template-columns:1.4fr .65fr 1fr}.county-stats{display:none}.county-choice h2{font-size:12px}.import-action>button{font-size:10px}.county-app .metric{padding:8px;gap:7px}.mini-icon{display:none}.county-app .metric-icon{width:23px;height:23px}.county-app .metric strong{font-size:20px}.county-app .metric small{font-size:7px}.checks{gap:8px}.checks label{font-size:8px}.filter-body{gap:6px;padding:8px}.apply{padding-left:6px}.apply button{padding:9px 6px;font-size:10px}.county-app .hero h1{font-size:30px}.records table{min-width:790px}}
@media(max-width:1000px){.county-grid{grid-template-columns:1fr}.county-app .metrics{grid-template-columns:repeat(4,minmax(0,1fr))}.county-app .metric:last-child{grid-column:span 2}.import-panel{grid-template-columns:1.3fr .7fr 1fr 1.2fr}.county-stats{display:block}.right-stack{display:grid;grid-template-columns:1fr 1fr}.county-app .jacksonville{opacity:.35;left:52%}.county-app .hero-copy{z-index:2}.checks label{font-size:11px}.apply button{font-size:12px}.lead-filters{min-height:0}.filter-body{padding:10px}.county-app footer{flex-wrap:wrap}}
.sidebar-backdrop, .sidebar-close-btn {
  display: none;
}

@media(max-width:860px){
  .sidebar-backdrop {
    display: block !important;
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.72);
    backdrop-filter: blur(4px);
    z-index: 1999;
  }
  .sidebar-close-btn {
    display: flex !important;
    align-items: center;
    justify-content: center;
    position: absolute;
    top: 10px;
    right: 10px;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.12);
    border: none;
    color: #ffffff;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
    z-index: 10;
  }
  .sidebar{display:none!important;left:-240px!important}
  .nav-open .sidebar{display:flex!important;position:fixed!important;left:0!important;top:0!important;bottom:0!important;z-index:2000!important;width:240px!important;max-width:80vw!important;box-shadow:10px 0 40px rgba(0,0,0,0.85)!important}
  .workspace{margin-left:0!important;width:100%!important}
  .mobile-menu{display:flex!important;align-items:center;justify-content:center;width:36px;height:36px;border-radius:6px;background:rgba(255,255,255,0.08)}
  .topbar{padding:0 10px!important;height:52px!important;gap:8px!important;border-left:none!important;overflow:visible!important;max-width:100vw!important;box-sizing:border-box!important}
  .live-clock,.btn-topbar-properties{display:none!important}
  .user-identity-wrap{position:relative!important;flex-shrink:0!important}
  .user-identity{width:32px!important;height:32px!important;min-width:32px!important;border-radius:50%!important;padding:0!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;flex-shrink:0!important;background:rgba(212,175,55,0.16)!important;border:1.5px solid #d4af37!important;box-sizing:border-box!important;cursor:pointer!important}
  .user-identity .identity-text,.user-identity .identity-caret{display:none!important}
  .user-identity .identity-logo{width:20px!important;height:20px!important;border-radius:50%!important;box-shadow:none!important;display:flex!important;align-items:center!important;justify-content:center!important}
  .user-identity .identity-logo svg{width:18px!important;height:18px!important}
  .user-menu-dropdown{position:fixed!important;top:56px!important;right:10px!important;left:auto!important;width:min(290px,calc(100vw - 20px))!important;max-width:calc(100vw - 20px)!important;z-index:10001!important;box-shadow:0 16px 40px rgba(0,0,0,0.85)!important}
  .global-search{max-width:180px!important;padding:4px 8px!important}
  .county-grid{grid-template-columns:1fr!important}
  .county-app .metrics{grid-template-columns:repeat(2,minmax(0,1fr))!important}
}
@media(max-width:650px){.county-app .hero h1{font-size:25px}.county-app .hero-copy>p{font-size:13px}.county-app .principles{font-size:7px}.county-app .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.county-app .metric small{font-size:9px}.county-app .metric strong{font-size:23px}.import-panel{grid-template-columns:1.2fr .8fr}.county-stats{font-size:9px}.import-action{grid-column:1/-1}.import-panel figure svg{height:95px}.county-choice select{font-size:15px}.right-stack{display:flex}.records .panel-head{flex-wrap:wrap}.records .panel-head h2{flex-basis:100%}.checks label{font-size:9px}.county-app footer span:last-child{display:none}}


.more-workspaces{margin:5px 0;border-top:1px solid #245173;padding-top:5px}.more-workspaces summary{cursor:pointer;font-size:10px;color:#d9c47c;padding:9px 12px}.more-workspaces a{font-size:10px!important;min-height:32px!important}
.county-app button:hover:not(:disabled){filter:brightness(1.12)}.county-app button:disabled{cursor:not-allowed}.county-app .panel-head{min-width:0}.county-app th,.county-app td{vertical-align:middle}

/* Top bar: keep everything on one line at laptop widths */
.topbar-right > * { flex-shrink: 0; }
.topbar .btn-gold, .topbar .btn-topbar-properties, .topbar .live-clock { white-space: nowrap; }
.global-search { min-width: 0; flex: 1 1 auto; }
.user-identity { max-width: 230px; }
.user-identity .identity-text { min-width: 0; display: flex; flex-direction: column; line-height: 1.2; }
.user-identity .identity-text strong, .user-identity .identity-text small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 160px; }
@media (max-width: 1500px) {
  .topbar-right { gap: .6rem; }
  .live-clock .clock-label { display: none; }
  .user-identity .identity-text strong, .user-identity .identity-text small { max-width: 120px; }
}
@media (max-width: 1300px) {
  .user-identity .identity-text small { display: none; }
  .btn-topbar-properties { padding-left: 10px; padding-right: 10px; }
}
@media (max-width: 1180px) {
  .user-identity .identity-text, .user-identity .identity-caret { display: none; }
  .live-clock { display: none; }
}
</style>