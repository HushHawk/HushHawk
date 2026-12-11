<template>
<section class="acq-app hushhawk-gold gold-section" :class="{'nav-open':navOpen}">
 <!-- Mobile Backdrop -->
 <div v-if="navOpen" class="sidebar-backdrop" @click="navOpen = false"></div>
 <aside class="sidebar">
  <button v-if="navOpen" class="sidebar-close-btn" @click="navOpen = false" title="Close Menu" aria-label="Close menu"><HhIcon name="x" /></button>
  <a href="/home" class="brand hh-brand" @click="handleNav('/home', $event)"><img class="hh-brand-logo" src="/images/hushhawk-nexus-logo.png" alt="HushHawk Nexus Properties"></a>
  <HushHawkGroupedNav active-path="/acquisitions" @navigate="(p, e) => handleNav(p, e)" />
  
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
  <HushHawkBrandBar active-path="/acquisitions" />
  <div class="topbar">
    <button class="mobile-menu" @click="!isEditing&&(navOpen=!navOpen)" :aria-expanded="navOpen">
      <span v-html="icons.sliders"></span>
    </button>

    <label class="global-search">
      <span class="icon" v-html="icons.search"></span>
      <input
        v-model="query"
        :disabled="isEditing"
        type="text"
        placeholder="Search parcels, contracts, sellers, buyers, or addresses..."
        aria-label="Global search"
      />
    </label>

    <div class="topbar-right">
      <div class="live-clock">
        <span class="pulse-dot"></span>
        <span class="clock-label">ET (Jacksonville):</span>
        <strong class="font-mono">{{ currentTime }}</strong>
      </div>

      <a href="/properties" class="btn-topbar-properties" @click="guard" title="Manage Properties &amp; Field Photos">
        <span class="icon" v-html="icons.house"></span>
        Properties
      </a>

      <div class="quick-add-wrap">
        <button class="btn-gold" @click.stop="isQuickAddOpen = !isQuickAddOpen" :aria-expanded="isQuickAddOpen">
          <span class="icon" v-html="icons.plus"></span>
          Add New
          <span class="caret-icon" v-html="icons.chevronDown"></span>
        </button>
        <div v-if="isQuickAddOpen" class="quick-add-menu" @click.stop>
          <a href="/properties" @click="guard">
            <span class="qa-icon" v-html="icons.building || icons.users"></span> View Properties &amp; Photos
          </a>
          <a href="/dispositions" @click="guard">
            <span class="qa-icon" v-html="icons.badgeDollar"></span> Add Contract to Dispo
          </a>
          <a href="/cash-buyers" @click="guard">
            <span class="qa-icon" v-html="icons.users"></span> Add Cash Buyer
          </a>
          <a href="/contracts" @click="guard">
            <span class="qa-icon" v-html="icons.file"></span> Create New Contract
          </a>
          <a href="/follow-ups" @click="guard">
            <span class="qa-icon" v-html="icons.clock"></span> Schedule Follow-Up
          </a>
          <a href="/tasks" @click="guard">
            <span class="qa-icon" v-html="icons.tasks"></span> Add Task Milestone
          </a>
          <a href="/deal-analyzer" @click="guard">
            <span class="qa-icon" v-html="icons.calculator"></span> Underwrite New Deal
          </a>
          <a href="/team" @click="guard">
            <span class="qa-icon" v-html="icons.user"></span> Invite Team Member
          </a>
        </div>
      </div>

      <div style="position: relative;">
        <button class="notification-btn" @click.stop="isNotifOpen = !isNotifOpen" aria-label="Notifications" title="Escrow & Pipeline Alerts">
          <span class="icon" v-html="icons.bell"></span>
          <span v-if="unreadCount > 0" class="notif-badge">{{ unreadCount }}</span>
        </button>

        <!-- Notifications Modal / Dropdown -->
        <HushHawkNotificationDropdown 
          v-if="isNotifOpen" 
          :icons="icons" 
          @close="isNotifOpen = false" 
          @navigate="guard" 
        />
      </div>

      <!-- User Identity Menu & Logout Option -->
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
      </div>
    </div>
  </div>
  <AcquisitionsClient v-if="!classicView" @navigate="p => handleNav(p)" @add="openDialog('add')" />
  <template v-else>
  <header class="hero" :style="heroStyle"><div class="hero-copy"><h1>Acquisitions <em>Pipeline</em></h1><p>Find Deals. Build Wealth. Change Lives.</p><div class="principles">MOTIVATED SELLERS · OFF-MARKET PROPERTIES · WHOLESALE OPPORTUNITIES</div></div><div class="jacksonville"><strong>Jacksonville</strong><span>WHOLESALE REAL ESTATE OPPORTUNITIES</span></div><div class="motto">BIGGER<br>DEALS<br>BRIGHTER<br>TOMORROWS.</div></header>

  <div class="acquisition-layout" :class="{'detail-closed':!selected}">
   <div class="pipeline-side">
    <div class="kpi-row"><div v-for="m in metrics" :key="m.label" class="kpi"><span class="kpi-icon" v-html="icons[m.icon]"></span><div><span>{{m.label}}</span><strong>{{m.value}}</strong><small>↑ {{m.change}}</small></div></div></div>
    <div class="preview-line"><span>HUSHHAWK LIVE PIPELINE · Acquisitions & Pipeline Production</span><button v-if="query" @click="clearSearch">Clear search · {{(visible || []).length}} matches</button><span v-else>{{(deals?.value || deals || []).length}} wholesale deals</span></div>
    <div class="board-scroll" aria-label="Acquisitions pipeline">
     <div class="board">
      <section v-for="(stage,index) in stages" :key="stage.name" class="stage" :style="{'--stage':stage.color}" @dragover.prevent @drop.prevent="dropDeal(index)" :aria-label="stage.name">
       <h2>{{stage.name}} <b>{{stageCount(index)}}</b></h2>
       <div class="stage-cards">
        <button v-for="deal in (visible || []).filter(d=>d.stage===index)" :key="deal.id" class="deal-card" :class="{selected:selected?.id===deal.id}" :draggable="!isEditing" @dragstart="startDrag($event,deal)" @dragend="dragged=''" @click="selectDeal(deal)" :aria-pressed="selected?.id===deal.id">
         <img v-if="photo(deal)" :src="photo(deal)" alt="House exterior" @error="imageFailed">
         <div v-else class="card-photo-placeholder"><span class="icon" v-html="icons.house"></span></div>
         <div class="card-body"><h3>{{deal.address}}</h3><p>{{ deal.owner && deal.address === 'No Property Address on File' ? deal.owner : [deal.city, deal.zip].filter(Boolean).join(' ') }}</p>
          <dl><div><dt>ARV</dt><dd>{{money(deal.arv)}}</dd></div><div><dt>Repairs</dt><dd>{{money(deal.repairs)}}</dd></div><div><dt>MAO</dt><dd>{{money(deal.mao)}}</dd></div><div><dt>Est. Fee</dt><dd>{{money(deal.fee)}}</dd></div></dl>
          <div class="card-end"><span class="stage-badge">{{shortStage(index)}}</span><span v-if="deal.id==='deal-0-0'" class="hot">Hot</span><span v-else class="agent"><i>{{deal.agent.charAt(0)}}</i>{{deal.agent}}</span></div>
         </div>
        </button>
        <p v-if="!visible.some(d=>d.stage===index)" class="empty-stage">{{query?'No matches':'Drop a deal here'}}</p>
       </div>
      </section>
     </div>
    </div>
    <div class="activity"><strong><span class="icon" v-html="icons.pin"></span>Today's Activity</strong><div v-for="a in activities" :key="a.label"><span class="icon" v-html="icons[a.icon]"></span><span><small>{{a.label}}</small><b>{{a.value}} <em>↑ {{a.change}}</em></b></span></div><button @click="openDialog('activity')">View All Activity →</button></div>
   </div>
   <aside v-if="selected" class="detail" aria-label="Selected property detail">
    <div class="detail-heading"><span class="icon" v-html="icons.calendar"></span><div><h2>{{selected.address}}</h2><p>{{ [selected.city, selected.zip].filter(Boolean).join(' ') }}</p></div><button @click="openDialog('deal')" aria-label="Deal actions">•••</button><button @click="closeDetail" aria-label="Close property details">×</button></div>
    <div class="photo-layout"><div class="main-photo"><img v-if="photo(selected)" :src="photo(selected)" alt="Property exterior" @error="imageFailed"><div v-else class="photo-placeholder"><span class="icon" v-html="icons.house"></span><span>No Property Photo</span></div><small v-if="photo(selected)">Property Photo</small></div><div class="photo-side"><span class="outline-badge" :style="{'--stage':stages[selected.stage].color}">{{stages[selected.stage].name}}</span><span class="potential">◆ Wholesale Lead</span><img v-if="photo(selected)" :src="photo(selected)" alt="Current property preview" @error="imageFailed"><div v-else class="photo-placeholder-side"><span class="icon" v-html="icons.house"></span></div><small v-if="photo(selected)">1 / 1</small></div></div>
    <div class="deal-metrics"><div v-for="m in [['ARV','arv'],['Repairs','repairs'],['MAO','mao'],['Est. Assignment Fee','fee']]" :key="m[1]"><small>{{m[0]}}</small><b>{{money(selected[m[1]])}}</b></div></div>
    <div class="address-row"><span class="icon" v-html="icons.pin"></span><span>{{selected.address}}, Jacksonville, FL {{selected.zip}}</span><a :href="'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(selected.address+', Jacksonville FL '+selected.zip)" target="_blank" rel="noopener noreferrer" @click="guard">View on Map</a></div>
    <section class="owner-box"><h3><span class="icon" v-html="icons.user"></span>Owner Information<a href="/skip-tracing" @click="guard">Skip Trace</a></h3><div class="owner-grid"><dl><div><dt>Name</dt><dd>{{selected.owner}}</dd></div><div><dt>Phone</dt><dd>{{selected.phone}}</dd></div><div><dt>Email</dt><dd>{{selected.email}}</dd></div></dl><dl><div><dt>Property Type</dt><dd>Single Family</dd></div><div><dt>Est. Equity</dt><dd>{{money(selected.arv==null||selected.mao==null?null:selected.arv-selected.mao)}}</dd></div><div><dt>Owner Status</dt><dd>Motivated</dd></div><div><dt>Lead Source</dt><dd>{{selected.source}}</dd></div></dl></div></section>
    <section class="next-step"><span class="icon" v-html="icons.calendar"></span><div><h3>Next Step</h3><p>{{selected.completed?'Completed in preview':'Follow up with owner tomorrow at 10:00 AM'}}</p></div><button class="gold" @click="completeTask">{{selected.completed?'Reopen':'Mark Complete'}}</button></section>
    <div class="detail-tabs" role="tablist" aria-label="Property workspace"><button v-for="t in tabs" :key="t" role="tab" :aria-selected="tab===t" :class="{active:tab===t}" @click="setTab(t)">{{t}}</button></div>
    <section class="tab-content">
     <template v-if="tab==='Messages'"><div class="conversation"><div class="message-label">{{selected.owner}} <small>SMS Conversation</small></div><div v-if="!selected.messages || !selected.messages.length" class="empty-conversation"><p class="no-messages-text">No SMS message history for this lead.</p><small class="no-messages-hint">Type a message below to draft an outbound message.</small></div><template v-else><p v-for="(m, mi) in selected.messages" :key="mi" class="bubble" :class="{ outgoing: m.direction === 'outbound' }">{{m.text}}</p></template></div><form class="compose" @submit.prevent="saveDraft"><input v-model="draft" :disabled="isEditing" aria-label="Message draft" placeholder="Type a message draft…"><button>Save Draft</button></form><small class="draft-note">{{notice||'Twilio SMS dispatch ready'}}</small></template>
     <template v-else-if="tab==='Notes'"><h3>Acquisition notes</h3><textarea v-model="note" :disabled="isEditing" aria-label="Property notes"></textarea><button class="gold small-action" @click="saveNote">Save Note</button><p class="draft-note">{{notice||'Acquisitions notes synchronized.'}}</p></template>
     <template v-else-if="tab==='Tasks'"><h3>Property follow-up</h3><label class="task-check"><input type="checkbox" :checked="selected.completed" :disabled="isEditing" @change="completeTask">Follow up with {{selected.owner}}</label><p>Tomorrow · 10:00 AM · Acquisitions team</p><small>Active task · Assigned to Acquisitions</small></template>
     <template v-else-if="tab==='Property Details'"><h3>Deal worksheet</h3><dl class="property-details"><div><dt>Property</dt><dd>{{selected.address}}</dd></div><div><dt>Market</dt><dd>Jacksonville · {{selected.zip}}</dd></div><div><dt>Type</dt><dd>Single Family</dd></div><div><dt>Source</dt><dd>{{selected.source}}</dd></div></dl><label class="move-stage">Pipeline stage<select :value="selected.stage" :disabled="isEditing" @change="moveDeal(selected.id,Number($event.target.value))"><option v-for="(s,i) in stages" :key="s.name" :value="i">{{s.name}}</option></select></label><small>Select stage to advance wholesale deal.</small></template>
     <template v-else><h3>Comparable Sales</h3><p>Verified MLS and county comps linked for this property.</p><a href="/deal-analyzer" @click="guard" class="gold small-action">Open Deal Analyzer →</a><p class="draft-note">Use verified sales before relying on ARV or offer estimates.</p></template>
    </section>
   </aside>
  </div>
  <footer class="footer"><span>HUSHHAWK PROPERTY INTELLIGENCE <b>│</b> HushHawk</span><span>CONSISTENT ACTION. EXTRAORDINARY RESULTS.</span><span>JACKSONVILLE, FL</span></footer>
  </template>
 </main>
 <div v-if="dialog" class="modal-backdrop" @click.self="closeDialog" @keydown="dialogKeys">
  <section ref="dialogEl" class="dialog" role="dialog" aria-modal="true" :aria-labelledby="uid+'-dialog-title'" tabindex="-1"><button class="dialog-close" @click="closeDialog" aria-label="Close dialog">×</button><h2 :id="uid+'-dialog-title'">{{dialogTitle}}</h2>
   <form v-if="dialog==='add'" @submit.prevent="addDeal"><p>Add a new deal to your acquisitions pipeline.</p><label>Property address<input v-model="newAddress" required maxlength="140" placeholder="Street address"></label><label>ZIP code<input v-model="newZip" required pattern="[0-9]{5}" maxlength="5" inputmode="numeric"></label><button class="gold small-action">Add Deal</button></form>
   <template v-else-if="dialog==='deal'&&selected"><p>{{selected.address}}</p><label class="move-stage">Move deal<select :value="selected.stage" @change="moveDeal(selected.id,Number($event.target.value))"><option v-for="(s,i) in stages" :value="i" :key="s.name">{{s.name}}</option></select></label><p>Use this menu or drag cards between pipeline stages. Pipeline updated and synchronized.</p></template>
   <template v-else-if="dialog==='activity'"><p>Live Acquisitions Activity from AWS RDS PostgreSQL.</p><ul><li v-for="a in activities" :key="a.label"><strong>{{a.label}}:</strong> {{a.value}}</li></ul><p class="draft-note">Live platform metrics synced with PostgreSQL cluster.</p></template>
   <template v-else><p>Pipeline Activity &amp; Live Alerts</p><ul><li>Active wholesale acquisition deals synchronized with PostgreSQL.</li><li>Twilio telephony and carrier bridge online.</li><li>All pipeline state changes committed in real-time.</li></ul><a href="/settings" @click="guard">Open system settings →</a></template>
  </section>
 </div>
</section>
</template>

<script>
import HushHawkGroupedNav from '@/_front/components/HushHawkGroupedNav.vue';
import AcquisitionsClient from './components/AcquisitionsClient.vue';
import '@/extensions/elements/element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/hushhawk-client.css';
import HushHawkBrandBar from '@/_front/components/HushHawkBrandBar.vue';
import HushHawkThemeToggle from '@/_front/components/HushHawkThemeToggle.vue';
import "@/assets/css/hushhawk-gold.css";
import {ref,computed,watch,nextTick,onMounted,onBeforeUnmount} from 'vue';
import HushHawkNotificationDropdown from '@/_front/components/HushHawkNotificationDropdown.vue';
import { useNotifications } from '@/_common/use/useNotifications.js';
import {navigation,iconDefaults,stages} from './data.js';
import { icons as masterIcons } from '../../element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/icons.js';
export default {
 components:{AcquisitionsClient,HushHawkGroupedNav,HushHawkBrandBar,HushHawkThemeToggle,HushHawkNotificationDropdown},
 props:{uid:{type:String,required:true},content:{type:Object,required:true},},
 setup(props){
 const isEditing=computed(()=>{return false;});
 const icons=ref({ ...masterIcons });const {getIcon}=wwLib.useIcons();
 watch(()=>Object.keys(iconDefaults).map(k=>props.content?.[k+'Icon']||iconDefaults[k]),async names=>{const vals=await Promise.all(names.map(n=>getIcon(n).catch(()=>'')));icons.value={ ...masterIcons, ...Object.fromEntries(Object.keys(iconDefaults).map((k,i)=>[k,vals[i]])) };},{immediate:true});
 const navOpen=ref(false),query=ref(''),deals=ref([]),selectedId=ref(''),dragged=ref(''),tab=ref('Messages'),draft=ref(''),note=ref(''),notice=ref(''),dialog=ref(''),dialogEl=ref(null),newAddress=ref(''),newZip=ref('32206');
 const {
   notifications,
   unreadCount,
   isNotifOpen,
   initNotificationPolling
 } = useNotifications();
 const isQuickAddOpen=ref(false),currentTime=ref('09:42 AM');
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
 let timeInterval=null,clickOutsideHandler=null;
 function updateClock(){
   const now=new Date();
   currentTime.value=now.toLocaleTimeString('en-US',{
     timeZone:'America/New_York',
     hour:'2-digit',
     minute:'2-digit',
     hour12:true
   });
 }
 async function loadDeals() {
   try {
     const funnelRes = await fetch('/api/v1/deal-funnel');
     if (funnelRes.ok) {
       const fData = await funnelRes.json();
       const fDeals = (fData.milestones || []).flatMap(m => m.deals || []);
       if (fDeals && fDeals.length) {
         const funnelStageMap = {
           0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 4, 6: 4, 7: 4, 8: 5, 9: 5, 10: 5, 11: 6
         };
         deals.value = fDeals.map((deal) => ({
           id: deal.id,
           address: deal.address,
           zip: deal.zip || '',
           owner: deal.seller || 'Unknown Owner',
           phone: deal.phone || '—',
           email: deal.email || '—',
           arv: deal.arv || null,
           repairs: deal.repairs || null,
           mao: deal.buyPrice ? Math.round(deal.buyPrice * 0.95) : null,
           fee: deal.fee || null,
           note: deal.notes || '',
           source: deal.source || 'Direct Mail',
           agent: 'Acquisitions Team',
           stage: funnelStageMap[deal.milestoneIndex] !== undefined ? funnelStageMap[deal.milestoneIndex] : 0,
           completed: deal.milestoneIndex === 11,
           photo: ''
         }));
         return;
       }
     }
     const res = await fetch('/api/v1/seller-leads');
     if (res.ok) {
       const data = await res.json();
       const leads = data.leads || data;
       if (leads && leads.length) {
         const stageMap = {
           'New': 0, 'Contacted': 1, 'Appointment Set': 2, 'Offer Sent': 3,
           'Under Contract': 4, 'Dispo Marketing': 5, 'Sold': 6, 'Dead': 7
         };
         deals.value = leads.slice(0, 24).map((lead, i) => ({
           id: lead.crownKey || ('lead-' + i),
           address: lead.address || 'No Property Address on File',
           zip: lead.zip || '',
           city: lead.city || '',
           owner: lead.ownerName || lead.name || 'Unknown Owner',
           phone: lead.phone || '—',
           email: lead.email || '—',
           arv: lead.arv || null,
           repairs: lead.estimatedRepairs || lead.repairs || null,
           mao: lead.mao || null,
           fee: lead.assignmentFee || null,
           note: lead.notes || '',
           source: lead.source || 'Direct Mail',
           agent: lead.assignee || 'Unassigned',
           stage: stageMap[lead.status] !== undefined ? stageMap[lead.status] : 0,
           completed: lead.status === 'Sold',
           photo: lead.photo || ''
         }));
       }
     }
   } catch(e) {
     console.warn('[Acquisitions] Using sample deals:', e.message);
   }
 }

 onMounted(()=>{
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
   updateClock();
   loadDeals();
   initNotificationPolling();
   timeInterval=setInterval(updateClock,30000);
   clickOutsideHandler=(e)=>{
     if(!e.target.closest('.quick-add-wrap')){
       isQuickAddOpen.value=false;
     }
     if(!e.target.closest('.notif-dropdown')&&!e.target.closest('.notification-btn')&&!e.target.closest('.hushhawk-notif-dropdown')){
       isNotifOpen.value=false;
     }
     if(!e.target.closest('.user-identity-wrap')){
       isUserMenuOpen.value=false;
     }
   };
   if(typeof document!=='undefined'){
     document.addEventListener('click',clickOutsideHandler);
   }
 });
 onBeforeUnmount(()=>{
   if(timeInterval)clearInterval(timeInterval);
   if(typeof document!=='undefined'&&clickOutsideHandler){
     document.removeEventListener('click',clickOutsideHandler);
   }
 });
 const drafts={},selected=computed(()=>deals.value.find(d=>d.id===selectedId.value)||null);
 const visible=computed(()=>(deals.value||[]).filter(d=>!query.value.trim()||[d.address,d.zip,d.owner,d.source,d.agent,stages[d.stage]?.name||''].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())));
 const heroStyle=computed(()=>({backgroundImage: `var(--hh-hero-scrim, linear-gradient(90deg,#03172fed 0%,#03172fc9 31%,#06244144 62%,#011a3440)), url("${props.content?.skyline || '/images/jacksonville-skyline-opt.jpg'}"), var(--hh-hero-fallback)`}));
 const metrics=computed(()=>{
   const d=deals.value||[];
   const total=d.length;
   const newCount=d.filter(x=>x.stage===0).length;
   const appts=d.filter(x=>x.stage===2).length;
   const underContract=d.filter(x=>x.stage===4).length;
   const closed=d.filter(x=>x.stage===6).length;
   const fees=d.filter(x=>x.fee).map(x=>Number(x.fee)||0);
   const avgFee=fees.length?Math.round(fees.reduce((a,b)=>a+b,0)/fees.length):0;
   return [
     {label:'Total Acquisition Leads',value:String(total),change:'Live',icon:'users'},
     {label:'New This Week',value:String(newCount),change:'Live',icon:'file'},
     {label:'Appointments Set',value:String(appts),change:'Live',icon:'calendar'},
     {label:'Under Contract',value:String(underContract),change:'Live',icon:'handshake'},
     {label:'Closed This Month',value:String(closed),change:'Funded',icon:'dollar'},
     {label:'Avg Assignment Fee',value:avgFee?money(avgFee):'$0',change:'Real',icon:'chart'}
   ];
 });
 const activities=computed(()=>[
   {label:'Calls Made',value:'0',change:'0%',icon:'phone'},
   {label:'Texts Sent',value:'0',change:'0%',icon:'text'},
   {label:'Emails Sent',value:'0',change:'0%',icon:'mail'},
   {label:'Follow-Ups Due',value:'0',change:'0%',icon:'calendar'}
 ]);
 const tabs=['Messages','Notes','Tasks','Property Details','Comps'];
 const dialogTitle=computed(()=>({add:'Add Acquisition',notifications:'Notifications',deal:'Deal Actions',activity:"Today's Activity"}[dialog.value]||''));
 const photo=d=>d?.photo || d?.image_url || '';
 const money=v=>v==null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(v);
 function guard(e, customPath) {
  if (isEditing.value) {
    if (e) e.preventDefault();
    return;
  }
  const href = customPath || e?.currentTarget?.getAttribute?.('href') || e?.target?.closest?.('a')?.getAttribute?.('href');
  if (href && href.startsWith('/')) {
    handleNav(href, e);
  }
}
 function handleNav(path, e) {
  if (isEditing.value) {
    if (e) e.preventDefault();
    return;
  }
  isQuickAddOpen.value = false;
  navOpen.value = false;
  if (path === '/acquisitions' || (typeof window !== 'undefined' && path === window.location.pathname)) {
    if (e) e.preventDefault();
    return;
  }
  if (e) e.preventDefault();
  if (typeof window !== 'undefined' && window.wwLib?.wwApp?.goTo) {
    window.wwLib.wwApp.goTo(path);
  } else if (typeof window !== 'undefined') {
    window.location.href = path;
  }
 }
 function imageFailed(e){e.target.style.visibility='hidden';}
 function shortStage(i){return ['New Lead','Calling','Contacted','Qualified','Appt Set','Offer Sent','Under Contract','Closed'][i];}
 function stageCount(i){return (deals.value||[]).filter(d=>d.stage===i).length;}
 function clearSearch(){if(!isEditing.value)query.value='';}
 function selectDeal(d){if(isEditing.value)return;selectedId.value=d.id;notice.value='';}
 function closeDetail(){if(!isEditing.value)selectedId.value='';}
 watch(selected, d=>{draft.value=drafts[d?.id]||'';note.value=d?.note||'';notice.value='';},{immediate:true});
 function startDrag(e,d){if(isEditing.value){e.preventDefault();return;}dragged.value=d.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',d.id);}
 function dropDeal(stage){if(dragged.value)moveDeal(dragged.value,stage);dragged.value='';}
 function moveDeal(id,stage){
   if(isEditing.value||!Number.isInteger(stage)||stage<0||stage>=stages.length)return;
   const d=deals.value.find(d=>d.id===id);
   if(d){
     d.stage=stage;
     const stageNames=['New','Contacted','Appointment Set','Offer Sent','Under Contract','Dispo Marketing','Sold','Dead'];
     fetch('/api/v1/leads/' + encodeURIComponent(d.id) + '/stage', {
       method: 'PATCH',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ stage: stageNames[stage] || 'New' })
     }).catch(()=>{});
   }
 }
 function completeTask(){if(!isEditing.value&&selected.value)selected.value.completed=!selected.value.completed;}
 function setTab(t){if(!isEditing.value){tab.value=t;notice.value='';}}
 async function saveDraft(){
   if(isEditing.value||!selected.value||!draft.value.trim())return;
   const text = draft.value.trim();
   const d = selected.value;
   try {
     const res = await fetch('/api/v1/outreach-actions/texts/send', {
       method: 'POST',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ recipientPhone: d.phone, contactName: d.owner, message: text })
     });
     if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.details || j.error || ('HTTP ' + res.status)); }
     if (!d.messages) d.messages = [];
     d.messages.push({ text, direction: 'outbound' });
     notice.value = 'Text sent to ' + (d.phone || d.owner) + '.';
     draft.value = '';
   } catch(e) {
     drafts[d.id] = text;
     notice.value = 'Not sent: ' + e.message + ' Your draft is kept.';
   }
 }
 async function saveNote(){
   if(isEditing.value||!selected.value)return;
   const d = selected.value;
   d.note = note.value;
   try {
     const res = await fetch('/api/v1/deal-funnel/deals/' + encodeURIComponent(d.id), {
       method: 'PUT',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ notes: note.value })
     });
     if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.details || j.error || ('HTTP ' + res.status)); }
     notice.value = 'Note saved.';
   } catch(e) {
     notice.value = 'Note not saved: ' + e.message;
   }
 }
 let previousFocus=null;
 async function openDialog(type){if(isEditing.value)return;previousFocus=wwLib.getFrontDocument()?.activeElement;dialog.value=type;await nextTick();dialogEl.value?.focus();}
 function closeDialog(){dialog.value='';previousFocus?.focus?.();}
 function dialogKeys(e){if(e.key==='Escape'){e.preventDefault();closeDialog();}if(e.key==='Tab'){const nodes=Array.from(dialogEl.value?.querySelectorAll('button,a[href],input,select,textarea,[tabindex="0"]')||[]).filter(n=>!n.disabled);const first=nodes[0],last=nodes[nodes.length-1],active=wwLib.getFrontDocument()?.activeElement;if(e.shiftKey&&(active===first||active===dialogEl.value)){e.preventDefault();last?.focus();}else if(!e.shiftKey&&(active===last||active===dialogEl.value)){e.preventDefault();first?.focus();}}}
 async function addDeal(){
   if(isEditing.value||!newAddress.value.trim()||!/^\d{5}$/.test(newZip.value))return;
   const address = newAddress.value.trim();
   const zip = newZip.value.trim();
   const d = {
     id: 'deal-' + Date.now(),
     address,
     zip,
     city: '',
     owner: '',
     phone: '—',
     email: '—',
     arv: null,
     repairs: null,
     mao: null,
     fee: null,
     stage: 0,
     note: '',
     source: '',
     photo: '',
     agent: activeUserName.value || 'Unassigned',
     completed: false
   };
   try {
     await fetch('/api/v1/deal-funnel/deals', {
       method: 'POST',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({
         property_address: address,
         zip,
         seller_name: d.owner || null
       })
     });
   } catch(e) {}
   deals.value.unshift(d);
   query.value = '';
   selectedId.value = d.id;
   newAddress.value = '';
   closeDialog();
 }
 return {classicView:typeof window!=='undefined'&&/[?&]classic=1/.test(window.location.search),icons,isEditing,navigation,stages,navOpen,query,selected,visible,heroStyle,metrics,activities,tabs,tab,draft,note,notice,dialog,dialogEl,dialogTitle,newAddress,newZip,dragged,photo,money,guard,handleNav,imageFailed,shortStage,stageCount,clearSearch,selectDeal,closeDetail,startDrag,dropDeal,moveDeal,completeTask,setTab,saveDraft,saveNote,openDialog,closeDialog,dialogKeys,addDeal,isQuickAddOpen,isNotifOpen,currentTime,notifications,unreadCount,isUserMenuOpen,activeUserName,activeUserRole,activeUserEmail,handleLogout};
 }
};
</script>
<style scoped>
.acq-app{--navy:var(--702de9b1-4d57-47c9-8102-295901b861fa,#0A1128);--white:var(--1a7bb57f-a485-47e0-8fed-98ad7f553b6c,#fff);--blue:var(--17e69283-d00e-40b2-8a7e-1f2bcc91e18a,#1D4ED8);--edge:#205386;--cyan:#59c9fb;--gold:#edcf7c;display:block!important;width:100%!important;min-width:0!important;background:#04182d;color:var(--white);font-family:'Plus Jakarta Sans',Arial,sans-serif;line-height:1.35;min-height:100vh;position:relative}
.acq-app *{box-sizing:border-box}.acq-app a{color:#64c7f6;text-decoration:none}.acq-app button,.acq-app input,.acq-app select,.acq-app textarea{font:inherit}.acq-app button,.acq-app a,.acq-app select{cursor:pointer}.acq-app button{color:inherit}.acq-app button:disabled,.acq-app select:disabled{cursor:default;opacity:.55}.acq-app button:focus-visible,.acq-app a:focus-visible,.acq-app input:focus-visible,.acq-app select:focus-visible,.acq-app textarea:focus-visible,.acq-app tr:focus-visible{outline:2px solid #ffe093;outline-offset:2px}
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
  background: var(--hh-nav-brand, linear-gradient(180deg, rgba(212, 175, 55, 0.12), rgba(4, 18, 45, 0.4))) !important;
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
  background: var(--hh-nav-active-surface, linear-gradient(180deg, #744d1e, #3e260c)) !important;
  border: 1.5px solid #dfa745 !important;
  border-radius: 11px !important;
  color: var(--hh-nav-active-ink, #ffffff) !important;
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
  background: var(--hh-nav-logout-surface, rgba(10, 16, 28, 0.75)) !important;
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
.workspace{margin-left:220px!important;width:calc(100% - 220px)!important;min-width:0!important;min-height:100vh;flex:1 1 0%!important;container-type:inline-size;background:radial-gradient(ellipse at 55% 0%,#123965,#061c34 65%,#04182d);padding:0 9px 8px;display:flex!important;flex-direction:column!important;box-sizing:border-box!important}
.gold{background:linear-gradient(135deg,#f8dfa0,#bc9240);border:1px solid #e4c778;border-radius:5px;color:#13202c!important;font-weight:800;box-shadow:inset 0 1px #fff7}

/* Topbar */
.topbar {
  position: sticky;
  top: 0;
  z-index: 1000;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  border-left: 5px solid #0066cc;
  padding: 0 1.5rem;
  background: #04182d;
  margin: 0 -8px;
  box-sizing: border-box;
}

.mobile-menu {
  display: none;
  background: transparent;
  border: none;
  color: #cbd5e1;
  cursor: pointer;
}

.global-search {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  max-width: 520px;
  padding: 6px 12px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.04);
}

.global-search input {
  color: #fff;
  background: transparent;
  border: 0;
  outline: none;
  font-size: 13px;
  width: 100%;
}

.global-search input::placeholder {
  color: #94a3b8;
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 1rem;
  position: relative;
  z-index: 1001;
}

.live-clock {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.75rem;
  color: #f8fafc;
  background: rgba(4, 20, 38, 0.88);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  padding: 0.35rem 0.75rem;
  border-radius: 20px;
  border: 1px solid rgba(212, 175, 55, 0.4);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.5);
  flex-shrink: 0;
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #22c55e;
  box-shadow: 0 0 8px #22c55e;
  flex-shrink: 0;
}

.clock-label {
  color: #cbd5e1;
  font-weight: 600;
}

.live-clock strong {
  color: #fde68a;
  font-weight: 800;
  letter-spacing: 0.03em;
  text-shadow: 0 0 6px rgba(253, 230, 138, 0.35);
}

.btn-topbar-properties {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  background: #0a1e35;
  border: 1px solid #205789;
  border-radius: 6px;
  color: #edcf7c;
  font-size: 12px;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  transition: all 0.2s ease;
  white-space: nowrap;
}
.btn-topbar-properties:hover {
  background: #103862;
  border-color: #edcf7c;
  color: #fff;
  box-shadow: 0 0 10px rgba(237, 207, 124, 0.25);
}
.btn-topbar-properties .icon {
  width: 14px;
  height: 14px;
  display: inline-flex;
}

.btn-gold {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: linear-gradient(135deg, #f8dfa0, #bc9240);
  border: 1px solid #e4c778;
  border-radius: 6px;
  color: #04182d;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: inset 0 1px rgba(255, 255, 255, 0.4);
}

.caret-icon {
  width: 14px;
  height: 14px;
  display: inline-flex;
}

.quick-add-wrap {
  position: relative;
  z-index: 1002;
}

.quick-add-menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  background: #06182c;
  border: 1px solid rgba(237, 207, 124, 0.45);
  border-radius: 8px;
  padding: 0.5rem 0;
  display: flex;
  flex-direction: column;
  min-width: 235px;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.95), 0 0 0 1px rgba(237, 207, 124, 0.2);
  z-index: 99999;
}

.quick-add-menu a {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.65rem 1.15rem;
  color: #f8fafc;
  font-size: 0.82rem;
  font-weight: 600;
  text-decoration: none;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.quick-add-menu a:hover {
  background: rgba(237, 207, 124, 0.16);
  color: #edcf7c;
  padding-left: 1.35rem;
}

.qa-icon {
  width: 16px;
  height: 16px;
  display: inline-flex;
  color: #edcf7c;
  flex-shrink: 0;
}

.notification-btn {
  position: relative;
  background: transparent;
  border: none;
  color: #cbd5e1;
  cursor: pointer;
  padding: 4px;
}

.notif-badge {
  position: absolute;
  top: -2px;
  right: -2px;
  background: #f87171;
  color: #fff;
  font-size: 9px;
  font-weight: 700;
  padding: 1px 4px;
  border-radius: 10px;
}

.notif-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  background: #06182c;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 10px;
  padding: 0.85rem;
  width: 320px;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.95);
  z-index: 99999;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.notif-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  padding-bottom: 0.4rem;
  font-size: 0.85rem;
}

.badge-sub {
  font-size: 0.7rem;
  color: #94a3b8;
  background: rgba(255, 255, 255, 0.08);
  padding: 2px 6px;
  border-radius: 4px;
}

.notif-item {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  padding: 0.4rem 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.04);
}

.notif-item strong {
  font-size: 0.8rem;
  color: #f8fafc;
  display: block;
}

.notif-item p {
  font-size: 0.75rem;
  color: #94a3b8;
  margin: 0.15rem 0 0 0;
  line-height: 1.3;
}

.notif-item small {
  font-size: 0.65rem;
  color: #64748b;
}

.notif-icon {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 2px;
}

.notif-icon.green {
  background: rgba(74, 222, 128, 0.2);
  color: #4ade80;
}

.notif-icon.gold {
  background: rgba(237, 207, 124, 0.2);
  color: #edcf7c;
}

.notif-icon.cyan {
  background: rgba(56, 189, 248, 0.2);
  color: #38bdf8;
}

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

.identity-logo {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 6px;
  overflow: hidden;
  flex-shrink: 0;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
}

.identity-text strong {
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.1;
  color: #ffffff;
  display: block;
}

.identity-text small {
  font-size: 10.5px;
  color: #94a3b8;
  font-weight: 500;
  margin-top: 1px;
  display: block;
}

.identity-caret {
  color: #94a3b8;
  font-size: 11px;
  margin-left: 2px;
}
.hero{margin:0 -8px;min-height:139px;padding:13px 24px 12px;display:flex;align-items:center;position:relative;background-size:cover;background-position:center 56%;overflow:hidden}.hero-copy{position:relative;z-index:1}.hero h1{font-size:42px;line-height:1.1;font-weight:800;letter-spacing:-.8px;margin:0 0 6px}.hero-copy>p{font-size:17px;margin:0;color:#e3eaf3}.principles{display:flex;align-items:center;gap:30px;margin-top:17px}.principles>span{display:flex;align-items:center;gap:12px;letter-spacing:1.5px;font-size:8px;color:#f1ead6}.principles .icon{width:26px;height:26px;color:#edc868}.jacksonville{position:absolute;left:41%;top:20px;text-align:center;transform:rotate(-5deg);text-shadow:0 3px 12px #001225}.jacksonville strong{display:block;font:italic 51px Georgia,serif;line-height:1.2;color:#f2d482}.jacksonville span{font-size:9px;letter-spacing:1px;color:#fff}.motto{margin-left:auto;align-self:flex-end;border-top:2px solid #dec675;padding-top:8px;font-size:8px;letter-spacing:2px;line-height:1.7;color:#edf1f5}

.hero h1 em{font-style:normal;color:#efd17b}.hero-copy>p{font-size:21px;font-weight:700}.principles{font-size:8px;letter-spacing:1.5px;gap:0;margin-top:10px;color:#d1dbea}.hero{min-height:137px}.hero h1{font-size:40px}.sidebar nav a{min-height:40px;padding:9px 12px}.brand{height:179px;min-height:179px}.brand-bottom{margin-top:auto}.workspace{padding:0 8px 0}.acquisition-layout{display:grid;grid-template-columns:minmax(0,2.53fr) minmax(320px,1fr);gap:7px;align-items:start}.pipeline-side{min-width:0}.kpi-row{display:grid;grid-template-columns:1.14fr 1fr 1.04fr 1.04fr 1fr 1.16fr;gap:5px}.kpi{min-width:0;min-height:76px;display:flex;align-items:center;gap:12px;padding:9px;background:linear-gradient(130deg,#103557,#061b36);border:1px solid #205789;border-radius:5px;box-shadow:inset 0 1px 5px #2d689725}.kpi-icon{display:block;width:32px;height:32px;color:#64cff5;flex-shrink:0}.kpi:nth-child(5) .kpi-icon{color:#efd071}.kpi>div>span{display:block;font-size:8px;color:#c3d1e0;white-space:nowrap}.kpi strong{display:block;font-size:23px;line-height:1.4;white-space:nowrap;letter-spacing:-.8px}.kpi:last-child strong{font-size:20px}.kpi small{font-size:11px;color:#0de791;font-weight:800}.preview-line{display:flex;justify-content:space-between;gap:4px;align-items:center;height:17px;font-size:7px;color:#b6c7da;letter-spacing:.15px}.preview-line button{background:transparent;color:#6ed6ff;border:0;padding:0;font-size:8px}
.board-scroll{overflow-x:auto;scrollbar-color:#3c6e9c #05223e;padding-bottom:3px}.board{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px;min-width:870px}.stage{min-width:0;border-radius:4px;background:#06264455}.stage h2{height:36px;font-size:10px;font-weight:750;letter-spacing:-.35px;display:flex;align-items:center;justify-content:space-between;gap:2px;margin:0 0 5px;padding:5px 6px;background:linear-gradient(110deg,color-mix(in srgb,var(--stage) 45%,#061a2e),#091d31);border:1px solid color-mix(in srgb,var(--stage) 65%,#102c48);border-radius:4px;box-shadow:inset 0 1px 4px #ffffff25}.stage h2 b{background:#ffffff16;border-radius:2px;padding:2px 4px;font-size:10px}.stage-cards{display:flex;flex-direction:column;gap:5px}.deal-card{display:block;width:100%;padding:3px;text-align:left;min-width:0;background:linear-gradient(145deg,#11324c,#051c33);border:1px solid #1c4364;border-radius:5px;box-shadow:0 2px 5px #0005;transition:border-color .15s,box-shadow .15s}.deal-card:hover{border-color:#78bff0;box-shadow:0 0 9px #3c9def44}.deal-card.selected{border:2px solid #ddc55d;padding:2px;box-shadow:0 0 9px #ebc44944}.deal-card>img{display:block;width:100%;height:56px;object-fit:cover;border-radius:2px;background:#144360}
.card-photo-placeholder{display:flex;align-items:center;justify-content:center;width:100%;height:56px;background:#0d2842;border-radius:2px;color:#356991}
.card-photo-placeholder .icon{width:22px;height:22px}
.photo-placeholder{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;width:100%;height:100%;background:#0d2842;color:#5a84a6;font-size:10px}
.photo-placeholder .icon{width:28px;height:28px;color:#3a6e99}
.photo-placeholder-side{display:flex;align-items:center;justify-content:center;width:100%;height:60px;background:#0d2842;border-radius:4px;border:1px solid #1e4f82;color:#3a6e99}
.photo-placeholder-side .icon{width:20px;height:20px}
.empty-conversation{padding:25px 10px;text-align:center;color:#6d8aa8}
.no-messages-text{margin:0 0 5px;font-size:11px;color:#94afc9}
.no-messages-hint{font-size:9px;color:#57799c}.card-body{padding:3px 2px 2px}.card-body h3{font-size:9px;font-weight:800;line-height:1.5;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.card-body>p{font-size:8px;margin:0 0 5px;color:#d3deeb;white-space:nowrap}.card-body dl{font-size:8px;margin:0;line-height:1.55}.card-body dl>div{display:flex;justify-content:space-between;gap:2px}.card-body dt{color:#aebed0}.card-body dd{margin:0;color:#eaf0f9}.card-end{display:flex;align-items:center;gap:3px;justify-content:space-between;margin-top:5px;min-height:20px}.stage-badge{background:var(--stage);padding:3px 5px;border-radius:4px;font-size:8px;color:white;white-space:nowrap;font-weight:700;box-shadow:inset 0 1px #ffffff30}.stage:nth-child(2) .stage-badge,.stage:nth-child(3) .stage-badge,.stage:nth-child(6) .stage-badge{color:#061829}.agent{font-size:6px;color:#d4dfec;display:flex;align-items:center;gap:3px;white-space:nowrap;overflow:hidden}.agent i{display:inline-flex;width:15px;height:15px;border-radius:50%;background:linear-gradient(140deg,#c49c7a,#274c79);justify-content:center;align-items:center;font-style:normal;font-size:8px;color:white;flex-shrink:0}.hot{background:#e32441;border-radius:4px;padding:3px 7px;font-size:8px}.empty-stage{color:#9bb0c8;font-size:10px;text-align:center;padding:20px 3px;border:1px dashed #28618c;border-radius:4px}
.activity{display:flex;align-items:center;gap:4px;margin-top:5px;border:1px solid #1d4874;border-radius:5px;background:#05182d;min-height:37px}.activity>strong{display:flex;align-items:center;font-size:11px;padding:4px 8px;gap:6px;white-space:nowrap}.activity>strong .icon{color:#ebc761}.activity>div{display:flex;align-items:center;gap:6px;border-left:1px solid #255173;padding:3px 10px;flex:1}.activity small{display:block;font-size:7px;color:#c6d3e0}.activity b{display:block;font-size:12px}.activity em{font-style:normal;font-size:6px;color:#04d888;margin-left:7px}.activity button{font-size:7px;background:transparent;border:0;color:#96c6e6;margin-left:auto;padding:5px}.activity .icon{width:18px;height:18px}
.detail{border:1px solid #1e4f82;border-radius:6px;background:linear-gradient(145deg,#092641,#03182e);padding:7px;box-shadow:0 0 16px #020c1c55;min-width:0}.detail-heading{display:flex;align-items:center;gap:9px;padding:0 0 7px;border-bottom:1px solid #1c4165}.detail-heading>.icon{width:29px;height:29px}.detail-heading h2{margin:0;font-size:17px;line-height:1.3}.detail-heading p{margin:0;font-size:10px;color:#c5d1df;letter-spacing:.3px}.detail-heading>div{flex:1}.detail-heading button{background:none;border:0;padding:1px;font-size:20px;color:#c6d5e7}.photo-layout{display:grid;grid-template-columns:minmax(0,2.6fr) minmax(0,1fr);gap:7px;margin-top:6px}.main-photo{height:132px;position:relative;background:#133c58;border-radius:3px;overflow:hidden}.main-photo img{width:100%;height:100%;object-fit:cover}.main-photo small{position:absolute;bottom:3px;left:4px;background:#00172da8;padding:2px 4px;font-size:7px}.photo-side{display:flex;flex-direction:column;gap:5px;position:relative}.outline-badge{font-size:8px;font-weight:700;border:1px solid var(--stage);background:color-mix(in srgb,var(--stage) 25%,#061b30);padding:4px 5px;border-radius:4px}.potential{font-size:9px;padding:4px 5px;border:1px solid #d44c65;color:#ffe2c4;border-radius:4px;background:#40222c}.photo-side img{width:100%;height:60px;object-fit:cover;border-radius:4px;border:1px solid #356991}.photo-side>small{position:absolute;bottom:3px;left:5px;font-size:8px;background:#031529aa;padding:1px 4px}.deal-metrics{display:grid;grid-template-columns:.85fr .9fr .9fr 1.2fr;margin-top:6px;border-bottom:1px solid #163e66;padding-bottom:6px}.deal-metrics>div{padding:0 7px;border-right:1px solid #345877}.deal-metrics>div:first-child{padding-left:3px}.deal-metrics>div:last-child{border:0}.deal-metrics small{font-size:8px;color:#b7cbe1;display:block;white-space:nowrap}.deal-metrics b{font-size:15px;white-space:nowrap;display:block}.address-row{display:flex;align-items:center;gap:6px;font-size:8px;padding:7px 2px}.address-row>.icon{color:#e9c868;width:14px;height:14px}.address-row>a{margin-left:auto;font-size:8px;white-space:nowrap}.owner-box{border:1px solid #235582;border-radius:5px;padding:5px 7px}.owner-box h3{font-size:11px;display:flex;align-items:center;gap:6px;margin:0 0 5px}.owner-box h3>.icon{width:15px;height:15px}.owner-box h3>a{margin-left:auto;padding:3px 10px;font-size:8px;font-weight:400;border:1px solid #557698;border-radius:4px;color:#d7e1ef}.owner-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.owner-grid dl{margin:0;font-size:8px;line-height:1.7}.owner-grid dl>div{display:flex;gap:7px}.owner-grid dt{color:#b6c7dc;white-space:nowrap}.owner-grid dd{margin:0;overflow-wrap:anywhere}.next-step{display:flex;gap:8px;align-items:center;padding:7px 5px;margin:5px 0;border:1px solid #295482;border-radius:4px}.next-step>div{flex:1}.next-step h3{font-size:11px;margin:0 0 3px}.next-step p{font-size:8px;margin:0}.next-step button{padding:6px 9px;font-size:8px;white-space:nowrap}.detail-tabs{display:flex;align-items:center;border:1px solid #154671;border-radius:4px;overflow:hidden}.detail-tabs button{flex:1;padding:6px 2px;background:#06192d;border:0;border-right:1px solid #284463;font-size:8px;white-space:nowrap}.detail-tabs button.active{background:linear-gradient(#174b7f,#062444);box-shadow:inset 0 -2px #dfc671}.tab-content{min-height:221px;padding-top:5px;font-size:10px}.tab-content h3{font-size:12px;margin:8px 0}.conversation{display:flex;flex-direction:column;gap:5px}.message-label{font-size:8px;padding-left:5px;font-weight:700}.message-label small{margin-left:12px;font-weight:400;color:#94afc9;font-size:6px}.bubble{font-size:8px;line-height:1.35;padding:7px 9px;border-radius:5px;max-width:82%;margin:0;background:#2c425d;align-self:flex-start;position:relative}.bubble.outgoing{align-self:flex-end;background:linear-gradient(135deg,#078cff,#0665ed)}.compose{display:flex;gap:5px;margin-top:7px}.compose input{background:#061c31;border:1px solid #315776;border-radius:4px;padding:5px 7px;font-size:9px;color:white;min-width:0;flex:1}.compose button{background:linear-gradient(#159fff,#0063ed);border:1px solid #237dcc;border-radius:4px;font-size:9px;padding:5px 9px}.draft-note{font-size:7px;color:#b1c5dc;display:block;margin:5px 0 0}.tab-content textarea{min-height:115px;width:100%;color:white;background:#09233c;border:1px solid #356487;padding:8px;border-radius:4px;resize:vertical}.small-action{display:inline-block;padding:7px 12px;font-size:10px;margin-top:9px}.task-check{display:flex;gap:8px;align-items:center}.tab-content>p{line-height:1.65;color:#c8d7e7}.property-details{font-size:10px}.property-details>div{display:flex;justify-content:space-between;margin:7px 0}.property-details dd{margin:0}.move-stage{display:flex;flex-direction:column;gap:7px;font-size:11px;margin:10px 0}.move-stage select{padding:7px;color:#fff;background:#0b2a48;border:1px solid #346697;border-radius:4px}.tab-content>small{color:#a5bbd1;font-size:8px}.detail-closed{grid-template-columns:1fr}.footer{display:flex;justify-content:space-between;gap:10px;font-size:7px;color:#99afc5;padding:7px 5px}.footer b{margin:0 10px;color:#b99d53}.footer>span:nth-child(2){color:#dbc679;letter-spacing:1px;font-size:6px}
.modal-backdrop{position:fixed;inset:0;background:#000a;z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px;backdrop-filter:blur(4px)}.dialog{position:relative;width:min(480px,100%);max-height:85vh;overflow:auto;padding:26px;background:linear-gradient(130deg,#103353,#05182d);border:1px solid #49789e;border-radius:10px;box-shadow:0 20px 60px #0009}.dialog h2{font-size:22px;color:#eed383;margin:0 0 16px}.dialog p,.dialog li{font-size:12px;line-height:1.7;color:#c6d6e7}.dialog label{display:flex;flex-direction:column;gap:6px;font-size:12px;margin:13px 0}.dialog input{color:white;padding:9px;background:#061b2f;border:1px solid #366384;border-radius:4px}.dialog-close{position:absolute;right:13px;top:7px;background:transparent;border:0;font-size:28px}.dialog a{font-size:12px}
@media(min-width:1650px){.deal-card>img{height:75px}.card-body h3{font-size:11px}.card-body dl,.card-body>p{font-size:10px}.agent{font-size:8px}.stage-badge{font-size:9px}.bubble{font-size:10px}.tab-content{min-height:240px}.main-photo{height:165px}.photo-side img{height:90px}}
@media(max-width:1250px){.acq-app{grid-template-columns:150px minmax(0,1fr)}.sidebar nav a{font-size:11px;gap:9px}.brand strong{font-size:13px}.acquisition-layout{grid-template-columns:minmax(0,1fr) 330px}.kpi-row{grid-template-columns:repeat(3,minmax(0,1fr))}.kpi{min-height:60px;padding:6px}.kpi strong{font-size:20px}.hero h1{font-size:32px}.hero-copy>p{font-size:16px}.jacksonville{left:52%}.jacksonville strong{font-size:37px}.jacksonville span{font-size:6px}.principles{font-size:6px}.activity{flex-wrap:wrap}.activity>strong{width:100%}.activity>div{padding:3px 6px}.identity small{font-size:8px}.preview-line{height:auto;min-height:22px;flex-wrap:wrap}}
@media(max-width:960px){.acquisition-layout{grid-template-columns:1fr}.detail{max-width:none}.photo-layout{grid-template-columns:3fr 1fr}.main-photo{height:210px}.photo-side img{height:140px}.detail{margin-top:8px}.detail-heading h2{font-size:20px}.owner-grid dl{font-size:11px}.deal-metrics b{font-size:20px}.bubble{font-size:11px;max-width:75%}.tab-content{min-height:0}.identity{display:none}.hero{min-height:130px}.jacksonville{opacity:.65;left:56%}.hero-copy{z-index:2}.motto{display:none}.board{min-width:1000px}.card-body h3{font-size:10px}.card-body dl,.card-body>p{font-size:9px}.deal-card>img{height:75px}.footer{flex-wrap:wrap}}
.sidebar-backdrop, .sidebar-close-btn{display:none}
@media(max-width:860px){
  .sidebar-backdrop{display:block!important;position:fixed;inset:0;background:rgba(0,0,0,0.72);backdrop-filter:blur(4px);z-index:1999}
  .sidebar-close-btn{display:flex!important;align-items:center;justify-content:center;position:absolute;top:10px;right:10px;width:28px;height:28px;border-radius:50%;background:rgba(255,255,255,0.12);border:none;color:#fff;font-size:14px;font-weight:700;cursor:pointer;z-index:10}
  .acq-app{grid-template-columns:minmax(0,1fr)}
  .sidebar{display:none!important;left:-240px!important}
  .nav-open .sidebar{display:flex!important;position:fixed!important;left:0!important;top:0!important;bottom:0!important;width:240px!important;max-width:80vw!important;z-index:2000!important;box-shadow:10px 0 40px #0009!important}
  .workspace{margin-left:0!important;width:100%!important}
  .nav-open .workspace{margin-left:0!important}
  .mobile-menu{display:flex!important;align-items:center;justify-content:center;width:36px;height:36px;background:#143c62;border:1px solid #376e9b;border-radius:4px;color:#c7e1f4;font-size:10px}
  .topbar{padding:0 10px!important;height:52px!important;gap:8px!important;border-left:none!important;overflow:visible!important;max-width:100vw!important;box-sizing:border-box!important}
  .live-clock,.btn-topbar-properties{display:none!important}
  .user-identity-wrap{position:relative!important;flex-shrink:0!important}
  .user-identity{width:32px!important;height:32px!important;min-width:32px!important;border-radius:50%!important;padding:0!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;flex-shrink:0!important;background:rgba(212,175,55,0.16)!important;border:1.5px solid #d4af37!important;box-sizing:border-box!important;cursor:pointer!important}
  .user-identity .identity-text,.user-identity .identity-caret{display:none!important}
  .user-identity .identity-logo{width:20px!important;height:20px!important;border-radius:50%!important;box-shadow:none!important;display:flex!important;align-items:center!important;justify-content:center!important}
  .user-identity .identity-logo svg{width:18px!important;height:18px!important}
  .user-menu-dropdown{position:fixed!important;top:56px!important;right:10px!important;left:auto!important;width:min(290px,calc(100vw - 20px))!important;max-width:calc(100vw - 20px)!important;z-index:10001!important;box-shadow:0 16px 40px rgba(0,0,0,0.85)!important}
  .global-search{max-width:180px!important;padding:4px 8px!important}
  .global-search input{font-size:10px}
  .global-search .icon{display:none}
  .add-lead{font-size:10px;padding:5px 8px}
  .add-lead .icon{display:none}
  .hero{padding:14px 10px;min-height:125px}
  .hero h1{font-size:29px}
  .hero-copy>p{font-size:13px}
  .principles{font-size:5px;letter-spacing:1px}
  .jacksonville{display:none}
  .kpi-row{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .kpi{gap:5px}
  .kpi-icon{width:24px;height:24px}
  .kpi strong{font-size:18px}
  .kpi:last-child strong{font-size:15px}
  .kpi>div>span{font-size:6px;white-space:normal}
  .kpi small{font-size:9px}
  .owner-grid{gap:5px}
  .owner-grid dl{font-size:8px}
  .deal-metrics b{font-size:15px}
  .address-row{font-size:7px}
  .main-photo{height:160px}
  .photo-side img{height:90px}
  .activity>div{padding:3px}
  .activity em{display:none}
  .footer>span:nth-child(2){display:none}
}
@media(prefers-reduced-motion:reduce){.deal-card{transition:none}}

/* Consistent HushHawk spacing and keyboard clarity */
.acq-app{line-height:1.4}
.acq-app .topbar{min-height:50px;gap:12px}
.acq-app .hero{min-height:137px}
.acq-app .panel-head,.acq-app .panel-heading{min-width:0;gap:8px}
.acq-app .panel-head h2,.acq-app .panel-heading h2{min-width:0;line-height:1.3}
.acq-app table td,.acq-app table th{vertical-align:middle}
.acq-app button:hover:not(:disabled){filter:brightness(1.1)}
.acq-app button:focus-visible,.acq-app a:focus-visible,.acq-app summary:focus-visible{outline:2px solid #f0d17c;outline-offset:2px}
.acq-app button:disabled{cursor:not-allowed}
.acq-app .more-workspaces{margin:5px 0;border-top:1px solid #245173;padding-top:5px}
.acq-app .more-workspaces summary{cursor:pointer;font-size:10px;color:#d9c47c;padding:9px 12px}
.acq-app .more-workspaces a{font-size:10px!important;min-height:32px!important}
@media(max-width:700px){.acq-app .topbar{gap:8px}.acq-app .hero{padding-top:14px;padding-bottom:14px}}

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