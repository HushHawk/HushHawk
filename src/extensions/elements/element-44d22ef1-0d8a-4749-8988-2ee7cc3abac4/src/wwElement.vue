<template>
<section class="seller-app hushhawk-gold gold-section" :class="{'nav-open':navOpen}">
 <!-- Mobile Backdrop -->
 <div v-if="navOpen" class="sidebar-backdrop" @click="navOpen = false"></div>
 <aside class="sidebar">
  <button v-if="navOpen" class="sidebar-close-btn" @click="navOpen = false" title="Close Menu" aria-label="Close menu"><HhIcon name="x" /></button>
  <a href="/home" class="brand hh-brand" @click="handleNav('/home', $event)"><img class="hh-brand-logo" src="/images/brand/hushhawk-logo.png" alt="HushHawk Nexus Properties"></a>
  <HushHawkGroupedNav active-path="/seller-leads" @navigate="(p, e) => handleNav(p, e)" />
  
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
  <HushHawkBrandBar active-path="/seller-leads" />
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
            <span class="qa-icon" v-html="icons.house"></span> View Properties &amp; Photos
          </a>
          <a href="/dispositions" @click="guard">
            <span class="qa-icon" v-html="icons.badgeDollar"></span> Add Contract to Dispo
          </a>
          <a href="/cash-buyers?add=1" @click="guard">
            <span class="qa-icon" v-html="icons.users"></span> Add Cash Buyer
          </a>
          <a href="/contracts?add=1" @click="guard">
            <span class="qa-icon" v-html="icons.file"></span> Create New Contract
          </a>
          <a href="/follow-ups?add=1" @click="guard">
            <span class="qa-icon" v-html="icons.clock"></span> Schedule Follow-Up
          </a>
          <a href="/tasks?add=1" @click="guard">
            <span class="qa-icon" v-html="icons.tasks"></span> Add Task Milestone
          </a>
          <a href="/deal-analyzer?add=1" @click="guard">
            <span class="qa-icon" v-html="icons.calculator"></span> Underwrite New Deal
          </a>
          <a href="/team?classic=1" @click="guard">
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
  <SellerLeadsClient v-if="!classicView" @navigate="p => handleNav(p)" @add="openModal('add')" @import="openModal('import')" />
  <div v-if="classicView" class="seller-content">
  <header class="hero" :style="heroStyle"><div class="hero-copy"><h1>Seller Leads</h1><p>Find Motivated Sellers. Create Opportunities. Change Lives.</p><div class="principles"><span><i class="icon" v-html="icons.handshake"></i> PEOPLE</span><span><i class="icon" v-html="icons.house"></i> PROPERTIES</span><span><i class="icon" v-html="icons.chart"></i> PROSPERITY</span></div></div><div class="jacksonville"><strong>Jacksonville</strong><span>WHOLESALE REAL ESTATE OPPORTUNITIES</span></div><div class="motto">BIGGER<br>DEALS<br>BRIGHTER<br>TOMORROWS.</div></header>
  <div class="kpi-row"><button v-for="(metric,i) in metrics" :key="metric.label" class="kpi" @click="metricAction(i)"><span class="kpi-icon" :class="{golden:i===6}" v-html="icons[metric.icon]"></span><div><span>{{metric.label}}</span><strong>{{metric.value}}</strong><small>↑ {{metric.change}}</small></div></button><div class="skyline-tail" :style="heroStyle"></div></div>
  <div class="mode-bar"><span>Seller leads</span><div><button :class="{active:mode==='live'}" @click="setMode('live')">Live Pipeline</button><button :class="{active:mode==='saved'}" @click="setMode('saved')">Saved Leads</button></div></div>
  <div class="columns">
   <div class="left-column">
    <section class="panel all-leads">
     <div class="panel-heading">
       <div style="display:flex;align-items:center;gap:10px;">
         <h2><span class="icon gold-icon" v-html="icons.users"></span>All Seller Leads</h2>
         <span v-if="checked.length" class="selected-count">{{checked.length}} selected</span>
       </div>
       <div class="lead-header-actions">
         <button type="button" class="btn-action-refresh" :class="{ spinning: isRefreshing }" @click="refreshLeads(true)" title="Refresh leads">
           <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" :class="{ 'icon-spin': isRefreshing }"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
           <span>{{ isRefreshing ? 'Syncing...' : 'Refresh' }}</span>
         </button>
         <button type="button" class="btn-action-import" @click="openModal('import')" title="Bulk Ingest CSV / Skip-Trace List">
           <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
           <span>Import CSV</span>
         </button>
         <button type="button" class="btn-action-add" @click="openModal('add')" title="Add one lead">
           <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
           <span>Add Lead</span>
         </button>
       </div>
     </div>
     <div class="tabs" role="tablist" aria-label="Lead stage"><button v-for="tab in tabs" :key="tab.key" role="tab" :aria-selected="stage===tab.key" :class="{active:stage===tab.key}" @click="setStage(tab.key)">{{tab.label}} <span>{{number(tab.count)}}</span></button></div>
     <div class="filters"><label class="table-search"><span class="icon" v-html="icons.search"></span><input v-model="query" :disabled="isEditing" placeholder="Search leads by name, address, phone, or source…" aria-label="Filter seller leads"></label><select v-model="kindFilter" :disabled="isEditing" aria-label="Filter by lead type"><option value="active">Sellers &amp; to review</option><option value="review">Needs review only</option><option value="other">Not sellers</option><option value="all">Everything</option></select><select v-model="statusFilter" :disabled="isEditing" aria-label="Filter by status"><option value="">All Statuses</option><option v-for="s in statuses" :key="s">{{s}}</option></select><select v-model="sourceFilter" :disabled="isEditing" aria-label="Filter by source"><option value="">All Sources</option><option v-for="s in availableSources" :key="s">{{s}}</option></select><select v-model="sortKey" :disabled="isEditing" aria-label="Sort leads"><option value="date">Date Added</option><option value="name">Name A–Z</option><option value="zip">ZIP Code</option><option value="source">Source</option></select><button class="filter-button" @click="!isEditing&&(extraFilters=!extraFilters)" :aria-expanded="extraFilters" aria-label="More filters"><span class="icon" v-html="icons.filter"></span></button></div>
     <div v-if="extraFilters||zipFilter" class="extra-filters"><label>ZIP <input v-model="zipFilter" :disabled="isEditing" inputmode="numeric" maxlength="5" placeholder="All ZIPs"></label><button @click="resetFilters">Clear filters</button><span>{{filtered.length}} matching records</span></div>
     <div class="table-scroll">
      <table><thead><tr><th class="check-cell"><input type="checkbox" :disabled="isEditing||!filtered.length" :checked="allChecked" @change="toggleAll($event.target.checked)" aria-label="Select all visible leads"></th><th v-for="c in columns" :key="c.key" :aria-sort="sortKey===c.key?(sortAscending?'ascending':'descending'):'none'"><button @click="sortBy(c.key)">{{c.label}} <span>↕</span></button></th></tr></thead><tbody><tr v-for="lead in filtered" :key="lead.id" :class="{selected:selected?.id===lead.id}" @click="selectLead(lead)" @keydown.enter="selectLead(lead)" tabindex="0" :aria-label="'Open '+lead.name"><td class="check-cell" @click.stop><input type="checkbox" :disabled="isEditing" :checked="checked.includes(lead.id)" @change="toggleRow(lead.id,$event.target.checked)" :aria-label="'Select '+lead.name"></td><td><div style="display:inline-flex;align-items:center;gap:6px"><strong>{{lead.name}}</strong><span v-if="lead.source === 'BatchLeads' || lead.lead_source === 'BATCHLEADS'" class="badge-source-batchleads"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg> BatchLeads</span></div></td><td>{{lead.address}}</td><td>{{lead.city}}</td><td>{{lead.zip}}</td><td>{{lead.phone||'—'}}</td><td><span v-if="lead.source === 'BatchLeads' || lead.lead_source === 'BATCHLEADS'" class="badge-source-batchleads"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg> BatchLeads</span><span v-else>{{lead.source||'—'}}</span></td><td><span class="status" :class="statusClass(lead.status)">{{lead.status}}</span></td><td>{{dateLabel(lead.date)}}</td></tr></tbody></table>
      <div v-if="!filtered.length" class="empty">{{mode==='saved'&&content?.loading?'Loading saved leads…':'No leads match these filters.'}} <button @click="resetFilters">Reset</button></div>
     </div>
     <div class="saved-pagination" v-if="(mode==='saved'||isEditing)&&content?.paginationElement?.uid"><wwElement v-bind="content?.paginationElement"/></div>
    </section>
    <div class="lower-left">
     <section class="panel map-panel"><CountyMap :uid="uid+'-seller-map'" :content="{}" @trigger-event="onZip"/></section>
     <section class="panel breakdown"><div class="panel-heading"><h2><span class="icon" v-html="icons.users"></span>Lead Source Breakdown</h2><button @click="openModal('sources')">View All</button></div><div class="source-content"><div class="donut" :style="{background:donutGradient}"><div><strong>{{number(rows.length)}}</strong><span>Total Leads</span></div></div><div class="legend"><button v-for="s in sourceChart" :key="s.name" @click="chooseSource(s.name)"><i :style="{background:s.color}"></i><span>{{s.name}}</span><b>{{s.percent}}%</b><span>{{number(s.count)}}</span></button></div></div><p class="chart-caption">Canonical database sources · click a source to filter rows</p></section>
    </div>
   </div>
   <div class="right-column">
    <section class="panel profile">
     <div class="panel-heading"><h2><span class="icon" v-html="icons.user"></span>Lead Profile</h2><div class="profile-pager"><button @click="stepLead(-1)" :disabled="selectedIndex<=0||isEditing">‹ Previous</button><span>{{selectedIndex>=0?selectedIndex+1:0}} of {{filtered.length}}</span><button @click="stepLead(1)" :disabled="selectedIndex<0||selectedIndex>=filtered.length-1||isEditing">Next ›</button></div></div>
     <template v-if="selected">
      <div class="profile-name"><div><h3>{{selected.name}}</h3><span class="seller-label" :title="selected.leadKindReason">{{KIND_LABEL[kindOf(selected)]||'Seller lead'}}</span></div><label class="status-control"><span>Type:</span><select :value="kindOf(selected)" @change="changeKind($event.target.value)" :disabled="isEditing||mode==='saved'" aria-label="Lead type"><option v-for="(label,key) in KIND_LABEL" :key="key" :value="key">{{label}}</option></select></label><label class="status-control"><span>Status:</span><select :value="selected.status" @change="changeStatus($event.target.value)" :disabled="isEditing||mode==='saved'" aria-label="Lead status"><option v-for="s in statuses" :key="s">{{s}}</option></select></label></div>
      <div class="profile-address"><span class="icon" v-html="icons.pin"></span>{{selected.address}}{{selected.city&&selected.city!=='—'?', '+selected.city:''}}, FL {{selected.zip}}</div>
      <div class="profile-grid"><button class="property-photo" @click="openModal('photo')"><img v-if="photoUrl&&!photoFailed" :src="photoUrl" alt="Property exterior" @error="photoFailed=true"><span v-else class="photo-empty"><i class="icon" v-html="icons.house"></i>No property photo</span><span class="photo-count">Property Photo · 1/1</span></button><div class="owner card-inset"><h4><span class="icon" v-html="icons.house"></span>Owner Information</h4><dl><div><dt>Name:</dt><dd>{{selected.name}}</dd></div><div><dt>Source:</dt><dd><span v-if="selected.source==='BatchLeads'||selected.lead_source==='BATCHLEADS'" class="badge-source-batchleads"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg> BatchLeads Push</span><span v-else>{{selected.source||'Direct'}}</span></dd></div><div v-if="selected.crownKey||selected.crown_key"><dt>CrownKey:</dt><dd><code class="crownkey-badge">{{selected.crownKey||selected.crown_key}}</code></dd></div><div><dt>Phone:</dt><dd>{{selected.phone||'—'}}</dd></div><div><dt>Email:</dt><dd>{{selected.email||'—'}}</dd></div><div><dt>Mailing Address:</dt><dd>{{selected.address}}, {{selected.city}}, FL {{selected.zip}}</dd></div><div><dt>Property Type:</dt><dd>{{selected.type||'Single Family Residential'}}</dd></div></dl></div><div class="estimates card-inset"><h4><span class="icon" v-html="icons.house"></span>Deal Estimates</h4><dl><div><dt>ARV:</dt><dd>{{money(selected.arv)}}</dd></div><div><dt>Repairs:</dt><dd>{{money(selected.repairs)}}</dd></div><div><dt>MAO:</dt><dd>{{money(selected.mao)}}</dd></div><div><dt>Equity:</dt><dd>{{money(selected.equity)}}</dd></div></dl></div><div class="tags card-inset"><strong><span class="icon" v-html="icons.tag"></span>Lead Tags</strong><span v-for="(tag,i) in selected.tags" :key="tag" class="tag" :class="'tag-'+i%3">{{tag}}</span><small v-if="!selected.tags.length">No tags</small><button @click="openModal('tag')" aria-label="Add lead tag">＋</button></div></div>
      <div class="actions"><button class="call" @click="openModal('call')"><span class="icon" v-html="icons.phone"></span>Call</button><button class="text-action" @click="focusDraft('sms')"><span class="icon" v-html="icons.text"></span>Text</button><button class="email-action" @click="openModal('email')"><span class="icon" v-html="icons.mail"></span>Email</button><button class="gold offer" @click="openModal('offer')"><span class="icon" v-html="icons.file"></span>Create Offer <span>⌄</span></button><button class="more" @click="openModal('details')" aria-label="More lead details"><span class="icon" v-html="icons.more"></span></button></div>
     </template><p v-else class="empty">Select a lead to view its profile.</p>
    </section>
    <div class="messages-grid">
     <section class="panel texts"><div class="panel-heading"><h2><span class="icon" v-html="icons.text"></span>Text Messages</h2><a href="/communications" @click="guard">View All ↗</a></div><template v-if="selected"><div class="message-contact"><span class="avatar">{{initials(selected.name)}}</span><div><strong>{{selected.name}}</strong><span>{{selected.phone||'No phone saved'}}</span></div><small>{{dateLabel(selected.date)}} · Live</small></div><div v-if="messages && messages.length" class="bubbles"><div v-for="(msg,i) in messages" :key="i" :class="{outgoing:msg.out}"><p>{{msg.body}}</p><time>{{msg.time}}</time></div></div><div v-else style="padding: 24px; text-align: center; color: #64748b; font-size: 11px;">No SMS message history for this lead. Type a message below to start a thread.</div><form class="composer" @submit.prevent="keepDraft"><input ref="smsInput" v-model="smsDraft" :disabled="isEditing" placeholder="Write a draft…" aria-label="SMS draft"><button :disabled="isEditing||!smsDraft.trim()">Keep draft</button></form><p class="draft-note">{{draftNotice}}</p></template></section>
     <section class="panel email-summary"><div class="panel-heading"><h2><span class="icon" v-html="icons.mail"></span>Email Summary</h2><button @click="openModal('email')">View All</button></div><template v-if="selected"><div v-if="selected.emailSummary" class="email-meta"><span class="icon" v-html="icons.mail"></span><div><p>To: {{selected.email||'No email saved'}}</p><p>Subject: Follow Up on {{selected.address}}</p><time>{{dateLabel(selected.date)}} · 9:45 AM</time></div></div><div v-if="selected.emailSummary" class="email-body"><p>{{selected.emailSummary}}</p></div><div v-else style="padding: 24px; text-align: center; color: #64748b; font-size: 11px;">No emails exchanged with this lead yet.</div><button class="email-draft-button" @click="openModal('email')">Open draft composer →</button></template></section>
    </div>
   </div>
  </div>
  <footer class="page-footer"><span>HUSHHAWK PROPERTY INTELLIGENCE</span><span>PEOPLE • PROPERTIES • PROSPERITY</span><span>JACKSONVILLE, FL</span></footer>
  </div>
 </main>
 <div v-if="modal" class="modal-backdrop" @click.self="closeModal" @keydown="modalKeys"><section ref="modalBox" class="modal" role="dialog" aria-modal="true" :aria-labelledby="uid+'-modal-title'"><header><h2 :id="uid+'-modal-title'">{{modalTitle}}</h2><button ref="closeButton" @click="closeModal" aria-label="Close dialog">×</button></header>
  <form v-if="modal==='add'" @submit.prevent="addPreview"><p class="modal-notice">Create a new seller lead.</p><label>Name<input v-model="newLead.name" required maxlength="100"></label><label>Property address<input v-model="newLead.address" required maxlength="160"></label><div class="form-two"><label>ZIP code<input v-model="newLead.zip" required pattern="[0-9]{5}" maxlength="5" inputmode="numeric"></label><label>Phone<input v-model="newLead.phone" type="tel"></label></div><label>Source<select v-model="newLead.source"><option v-for="s in sourceNames" :key="s">{{s}}</option></select></label><button class="gold modal-primary">Add Lead</button></form>
  <form v-else-if="modal==='import'" @submit.prevent="submitBulkImport" class="import-lead-modal">
    <p class="modal-notice">Import skip-traced lead lists (CSV, TSV, or spreadsheet paste) with their phone numbers, and keep an audit tracking.</p>
    <div class="form-two">
      <label>
        List / Batch Name
        <input v-model="importBatchName" placeholder="e.g. July 2025 Skip-Trace" required />
      </label>
      <label>
        Acquisition Source
        <select v-model="importSourceCode">
          <option value="MAIL">Direct Mail Campaign (MAIL)</option>
          <option value="COUNTY">County Tax Rolls (COUNTY)</option>
          <option value="D4D">Driving for Dollars (D4D)</option>
          <option value="COLD_CALL">Cold Call / Phone List (COLD_CALL)</option>
          <option value="OTHER">Other Acquisition Source (OTHER)</option>
        </select>
      </label>
    </div>
    <label>
      Upload a file (CSV, TSV or TXT) or paste below
        <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" class="import-file" @change="readImportFile" />
        <small v-if="importFileName" class="import-file-name">Loaded {{ importFileName }}. Check the rows below, then import.</small>
      <textarea v-model="importDataText" rows="7" placeholder="Paste columns here:&#10;Lead Status	First Name	Last Name	Mailing City	Mailing State	Mailing Zip	Property City	Apn	Phone 1	Phone 1 TYPE..." required></textarea>
    </label>
    <div v-if="importNotice" class="import-feedback-box" :class="{ 'is-err': importNotice.includes('Error') || importNotice.includes('error') }">
      {{ importNotice }}
    </div>
    <div style="display: flex; gap: 10px; margin-top: 14px;">
      <button type="submit" class="gold modal-primary" :disabled="isImporting || !importDataText.trim()" style="margin-top: 0; flex: 1;">
        {{ isImporting ? 'Importing…' : 'Import Leads' }}
      </button>
      <button type="button" class="btn-cancel" @click="closeModal" style="background: #1b3b56; border: 1px solid #45708c; border-radius: 6px; padding: 0 16px; color: #cbd5e1; cursor: pointer;">Cancel</button>
    </div>
  </form>
  <template v-else-if="modal==='notifications'"><p class="modal-notice">Lead notifications</p><ul class="notification-list"><li v-for="n in (notifications && notifications.length ? notifications : [{ title: 'Live Seller Leads', body: 'Review active Duval & Clay pipeline in real time.' }])" :key="n.id || n.title"><b>{{ n.title }}</b><span>{{ n.body || n.message }}</span></li></ul></template>
  <template v-else-if="modal==='photo'"><img v-if="photoUrl&&!photoFailed" class="large-photo" :src="photoUrl" alt="Property exterior"><p class="modal-notice">Property photo</p></template>
  <form v-else-if="modal==='tag'" @submit.prevent="addTag"><label>New lead tag<input v-model="tagDraft" required maxlength="30"></label><button class="gold modal-primary">Add tag</button></form>
  <template v-else-if="modal==='call'"><p>{{selected?.name}}</p><strong class="phone-number">{{selected?.phone||'No phone number saved'}}</strong><p class="modal-notice">Launch phone dialer for this contact.</p><a v-if="selected?.phone" class="gold modal-primary" :href="'tel:'+selected.phone.replace(/[^+0-9]/g,'')">Open phone dialer</a></template>
  <form v-else-if="modal==='email'" @submit.prevent="keepEmail"><p class="modal-notice">Compose email message draft for this lead.</p><label>To<input :value="selected?.email||''" readonly></label><label>Subject<input v-model="emailSubject"></label><label>Message<textarea v-model="emailDraft" rows="9"></textarea></label><button class="gold modal-primary">Keep draft</button><p role="status" class="draft-note">{{emailNotice}}</p></form>
  <form v-else-if="modal==='offer'" @submit.prevent="keepOffer"><p class="modal-notice">HushHawk MAO Wholesale Offer Calculation Worksheet.</p><div class="form-two"><label>ARV ($)<input v-model.number="offerValues.arv" type="number" min="0" required></label><label>Repair estimate ($)<input v-model.number="offerValues.repairs" type="number" min="0" required></label><label>Purchase factor (%)<input v-model.number="offerValues.factor" type="number" min="0" max="100" step="0.1" required></label><label>Desired assignment fee ($)<input v-model.number="offerValues.fee" type="number" min="0" required></label></div><div class="offer-result"><span>Maximum allowable offer</span><strong>{{money(offerMAO)}}</strong><small>ARV × factor − repairs − assignment fee</small></div><button class="gold modal-primary">Keep worksheet</button><p class="draft-note">{{offerNotice}}</p></form>
  <template v-else-if="modal==='sources'"><p class="modal-notice">Live canonical database source breakdown</p><div class="source-modal-row" v-for="s in sourceChart" :key="s.name"><i :style="{background:s.color}"></i><b>{{s.name}}</b><span>{{s.percent}}% · {{number(s.count)}} leads</span></div></template>
  <template v-else-if="modal==='details'"><dl class="detail-list"><div><dt>Record</dt><dd>{{selected?.id}}</dd></div><div><dt>CrownKey</dt><dd>{{selected?.crownKey || 'Pending'}}</dd></div><div><dt>Source</dt><dd>{{selected?.source||'—'}}</dd></div><div><dt>Lead score</dt><dd>{{selected?.score??'—'}}</dd></div><div><dt>Assigned to</dt><dd>{{selected?.assignee||'Unassigned'}}</dd></div><div><dt>Notes</dt><dd>{{selected?.notes||'—'}}</dd></div></dl><p class="modal-notice">Lead record</p></template>
 </section></div>
</section>
</template>
<script>
import HushHawkGroupedNav from '@/_front/components/HushHawkGroupedNav.vue';
import HushHawkBrandBar from '@/_front/components/HushHawkBrandBar.vue';
import SellerLeadsClient from './components/SellerLeadsClient.vue';
import '@/extensions/elements/element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/hushhawk-client.css';
import HushHawkThemeToggle from '@/_front/components/HushHawkThemeToggle.vue';
import "@/assets/css/hushhawk-gold.css";
import {ref,reactive,computed,watch,nextTick,onMounted,onBeforeUnmount} from 'vue';
import CountyMap from './components/CountyMap.vue';
import HushHawkNotificationDropdown from '@/_front/components/HushHawkNotificationDropdown.vue';
import { useNotifications } from '@/_common/use/useNotifications.js';
import {sampleLeads,navigation,iconDefaults} from './data.js';
import { icons as masterIcons } from '../../element-f1b67d54-2716-43a4-a414-ab7f505c2ace/src/icons.js';
export default {components:{SellerLeadsClient,HushHawkGroupedNav,HushHawkBrandBar,HushHawkThemeToggle,CountyMap,HushHawkNotificationDropdown},props:{uid:{type:String,required:true},content:{type:Object,required:true},},setup(props){
const uid=computed(()=>props.uid||'seller-leads');
const isEditing=computed(()=>{return false;});
const {getIcon}=wwLib.useIcons();const icons=ref({ ...masterIcons });let iconVersion=0;
watch(()=>Object.keys(iconDefaults).map(k=>props.content?.['icon_'+k]||iconDefaults[k]),async values=>{const version=++iconVersion;const pairs=await Promise.all(Object.keys(iconDefaults).map(async(k,i)=>{try{return[k,await getIcon(values[i])]}catch(e){return[k,'']}}));if(version===iconVersion)icons.value={ ...masterIcons, ...Object.fromEntries(pairs) };},{immediate:true});
const {
  notifications,
  unreadCount,
  isNotifOpen,
  initNotificationPolling
} = useNotifications();
const isQuickAddOpen=ref(false),currentTime=ref('09:42 AM');
const isUserMenuOpen=ref(false),activeUser=ref(null);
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
const liveRows=ref([]);
const mode=ref('live'),previewRows=ref([]),query=ref(''),stage=ref('all'),statusFilter=ref(''),sourceFilter=ref(''),zipFilter=ref(''),sortKey=ref('date'),sortAscending=ref(false),extraFilters=ref(false),checked=ref([]),selectedId=ref(''),navOpen=ref(false),photoFailed=ref(false);
const isRefreshing=ref(false);
let autoRefreshInterval=null;

async function refreshLeads(forceSelectFirst = false) {
  if (isRefreshing.value) return;
  isRefreshing.value = true;
  try {
    await loadSellerLeads();
    if (forceSelectFirst && liveRows.value && liveRows.value.length) {
      selectedId.value = liveRows.value[0].id;
    }
  } catch (err) {
    console.error('Refresh error:', err);
  } finally {
    setTimeout(() => {
      isRefreshing.value = false;
    }, 400);
  }
}

async function loadSellerLeads() {
  try {
    const res = await fetch('/api/v1/seller-leads');
    if (res.ok) {
      const data = await res.json();
      if (data.leads && data.leads.length) {
        liveRows.value = data.leads;
        if (!selectedId.value || selectedId.value.startsWith('preview') || selectedId.value === 'lead-01') {
          selectedId.value = data.leads[0].id;
        }
      } else {
        liveRows.value = [];
        selectedId.value = '';
      }
    }
  } catch (e) {
    console.warn('[SellerLeads] Live leads fetch fallback:', e);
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
  loadSellerLeads();
  initNotificationPolling();
  timeInterval=setInterval(updateClock,30000);
  autoRefreshInterval=setInterval(()=>{
    loadSellerLeads();
  },15000);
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
  if(typeof window!=='undefined'){
    try{
      const raw=window.sessionStorage.getItem('hushhawk_session')||window.localStorage.getItem('hushhawk_session');
      if(raw){
        activeUser.value=JSON.parse(raw);
      }
    }catch(e){}
  }
});
onBeforeUnmount(()=>{
  if(timeInterval)clearInterval(timeInterval);
  if(autoRefreshInterval)clearInterval(autoRefreshInterval);
  if(typeof document!=='undefined'&&clickOutsideHandler){
    document.removeEventListener('click',clickOutsideHandler);
  }
});
const statuses=['New','Contacted','Qualified','Appointment','Offer Made','Under Contract','Follow Up','Closed','Lost'];
const columns=[{key:'name',label:'Name'},{key:'address',label:'Address'},{key:'city',label:'City'},{key:'zip',label:'Zip'},{key:'phone',label:'Phone'},{key:'source',label:'Source'},{key:'status',label:'Status'},{key:'date',label:'Date Added'}];
function normalizeStatus(v){const t=String(v||'New').toLowerCase();return({'new lead':'New','new':'New','contacted':'Contacted','qualified':'Qualified','appointment':'Appointment','appointment set':'Appointment','offer sent':'Offer Made','offer made':'Offer Made','under contract':'Under Contract','closed':'Closed','closed won':'Closed','lost':'Lost','follow up':'Follow Up','follow-up':'Follow Up'})[t]||String(v);}
const read=(r,key,fallback)=>wwLib.wwUtils.resolveObjectPropertyPath(r,props.content?.[key+'Property']||fallback);
const savedRows=computed(()=>(Array.isArray(props.content?.records)?props.content?.records:[]).map((r,i)=>({id:String(read(r,'id','id')??'saved-'+i),name:read(r,'name','seller_name')||'Unnamed seller',address:read(r,'address','property_address')||'No address',city:read(r,'city','city')||'—',zip:String(read(r,'zip','zip_code')||''),phone:String(read(r,'phone','phone')||''),email:read(r,'email','email')||'',source:read(r,'source','source')||'Other',status:normalizeStatus(read(r,'status','lead_status')),date:read(r,'date','createdAt'),type:read(r,'type','property_type'),score:read(r,'score','lead_score'),assignee:read(r,'assignee','assigned_to'),notes:read(r,'notes','notes'),photo:read(r,'photo','image_url'),arv:read(r,'arv','arv'),repairs:read(r,'repairs','repairs'),mao:read(r,'mao','mao'),equity:read(r,'equity','equity'),tags:[]})));
const kindFilter=ref('active');
const KIND_LABEL={SELLER:'Seller lead',NEEDS_REVIEW:'Needs review',BUSINESS:'Business contact',AUTOMATED:'Automated sender',INTERNAL:'Internal / test'};
const kindOf=r=>r.leadKind||'SELLER';
const isSellerKind=k=>k==='SELLER'||k==='NEEDS_REVIEW';
const rows=computed(()=>liveRows.value.filter(r=>{const k=kindOf(r);return kindFilter.value==='all'||(kindFilter.value==='active'&&isSellerKind(k))||(kindFilter.value==='review'&&k==='NEEDS_REVIEW')||(kindFilter.value==='other'&&!isSellerKind(k));}));
async function changeKind(kind){
  if(isEditing.value||!selected.value)return;
  const lead=selected.value;
  try{
    const res=await fetch('/api/v1/leads/'+encodeURIComponent(lead.id)+'/kind',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind})});
    if(!res.ok){const e=await res.json().catch(()=>({}));window.alert(e.error||'The lead type could not be saved.');return;}
    const live=liveRows.value.find(r=>r.id===lead.id);
    if(live){live.leadKind=kind;live.leadKindSetBy='you';live.leadKindReason='Set by you.';live.tags=(live.tags||[]).filter(t=>t!=='Needs review');if(kind==='NEEDS_REVIEW')live.tags.push('Needs review');}
  }catch(e){window.alert('The lead type could not be saved: '+e.message);}
}
const tabStatus={new:'New',contacted:'Contacted',qualified:'Qualified',appointments:'Appointment',offers:'Offer Made',contract:'Under Contract',closed:'Closed'};
const filtered=computed(()=>{const q=query.value.trim().toLowerCase();return rows.value.filter(r=>(!q||[r.name,r.address,r.city,r.zip,r.phone,r.email,r.source].join(' ').toLowerCase().includes(q))&&(stage.value==='all'||r.status===tabStatus[stage.value])&&(!statusFilter.value||r.status===statusFilter.value)&&(!sourceFilter.value||r.source===sourceFilter.value)&&(!zipFilter.value||r.zip.includes(zipFilter.value))).slice().sort((a,b)=>{const av=String(a[sortKey.value]??''),bv=String(b[sortKey.value]??'');return av.localeCompare(bv,undefined,{numeric:true})*(sortAscending.value?1:-1);});});
const selected=computed(()=>filtered.value.find(r=>r.id===selectedId.value)||null),selectedIndex=computed(()=>filtered.value.findIndex(r=>r.id===selectedId.value));
watch(filtered,r=>{if(!r.some(x=>x.id===selectedId.value))selectedId.value=r[0]?.id||'';checked.value=checked.value.filter(id=>rows.value.some(x=>x.id===id));},{immediate:true});
const photoUrl=computed(()=>selected.value?.photo || '');
watch(photoUrl,()=>photoFailed.value=false);
function countStage(key){
  if(key==='all') return rows.value.length;
  const target = tabStatus[key];
  return rows.value.filter(r=>r.status===target).length;
}
const tabs=computed(()=>[['all','All Leads'],['new','New'],['contacted','Contacted'],['qualified','Qualified'],['appointments','Appointments'],['offers','Offers'],['contract','Under Contract'],['closed','Closed']].map(([key,label])=>({key,label,count:countStage(key)})));
const metrics=computed(()=>[
  {label:'Total Seller Leads',value:number(countStage('all')),icon:'users',change:'Live'},
  {label:'New This Week',value:number(countStage('new')),icon:'plus',change:'Live'},
  {label:'Contacted',value:number(countStage('contacted')),icon:'phone',change:'Live'},
  {label:'Appointments',value:number(countStage('appointments')),icon:'calendar',change:'Live'},
  {label:'Offers Made',value:number(countStage('offers')),icon:'file',change:'Live'},
  {label:'Under Contract',value:number(countStage('contract')),icon:'handshake',change:'Live'},
  {label:'Closed',value:number(countStage('closed')),icon:'coins',change:'Live'}
]);
const sourceNames=['Direct Mail','Driving for Dollars','County Data','Probate','Website','Bandit Signs','Cold Call','Other'];
const colors=['#f74764','#ffc145','#20d6a0','#8e78ed','#7533d9','#249dff','#f4ce74','#7790ac'];
const availableSources=computed(()=>[...new Set(rows.value.map(r=>r.source).filter(Boolean))].sort());
const sourceChart=computed(()=>{
  const names = availableSources.value.length ? availableSources.value : sourceNames;
  const total = rows.value.length || 1;
  return names.map((name,i)=>{
    const count = rows.value.filter(r=>r.source===name).length;
    return {
      name,
      color: colors[i % colors.length],
      count,
      percent: Math.round((count / total) * 100)
    };
  });
});
const donutGradient=computed(()=>{if(!sourceChart.value.length)return'#243a51';let a=0;return'conic-gradient('+sourceChart.value.map(s=>{const start=a;a+=s.count/sourceChart.value.reduce((sum,r)=>sum+r.count,0)*100;return s.color+' '+start+'% '+a+'%'}).join(',')+')';});
const heroStyle=computed(()=>({backgroundImage: `var(--hh-hero-scrim, linear-gradient(90deg,#051a33 0%,#051a33e6 30%,#051a3310 68%,#051a3355)), url("${props.content?.skyline || '/images/jacksonville-skyline-opt.jpg'}"), var(--hh-hero-fallback)`}));
const allChecked=computed(()=>filtered.value.length>0&&filtered.value.every(r=>checked.value.includes(r.id)));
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
  if (path === '/seller-leads' || (typeof window !== 'undefined' && path === window.location.pathname)) {
    if (e) e.preventDefault();
    if (typeof window !== 'undefined' && window.location.search) window.location.assign(path); // leaves the classic view
    return;
  }
  if (e) e.preventDefault();
  if (typeof window !== 'undefined' && window.wwLib?.wwApp?.goTo) {
    window.wwLib.wwApp.goTo(path);
  } else if (typeof window !== 'undefined') {
    window.location.href = path;
  }
}
function resetFilters(){if(isEditing.value)return;query.value='';stage.value='all';statusFilter.value='';sourceFilter.value='';zipFilter.value='';}
function setMode(v){if(isEditing.value)return;mode.value=v;checked.value=[];resetFilters();}
function setStage(v){if(isEditing.value)return;stage.value=v;statusFilter.value='';}
function metricAction(i){setStage(['all','new','contacted','appointments','offers','contract','closed'][i]);}
function sortBy(k){if(isEditing.value)return;sortAscending.value=sortKey.value===k?!sortAscending.value:true;sortKey.value=k;}
watch(sortKey,k=>{sortAscending.value=k!=='date';});
function selectLead(r){if(isEditing.value)return;selectedId.value=r.id;}
function stepLead(n){if(isEditing.value)return;const r=filtered.value[selectedIndex.value+n];if(r)selectLead(r);}
function toggleRow(id,v){if(isEditing.value)return;checked.value=v?[...new Set([...checked.value,id])]:checked.value.filter(x=>x!==id);}
function toggleAll(v){if(isEditing.value)return;const ids=filtered.value.map(r=>r.id);checked.value=v?[...new Set([...checked.value,...ids])]:checked.value.filter(x=>!ids.includes(x));}
function changeStatus(v){if(isEditing.value||!selected.value)return;selected.value.status=v;const r=previewRows.value.find(r=>r.id===selectedId.value);if(r)r.status=v;const lr=liveRows.value.find(r=>r.id===selectedId.value);if(lr)lr.status=v;}
function onZip(e){if(isEditing.value)return;zipFilter.value=e.event?.zip||'';extraFilters.value=true;}
function chooseSource(name){if(isEditing.value)return;sourceFilter.value=sourceFilter.value===name?'':name;}
function number(v){return new Intl.NumberFormat('en-US').format(v||0);}
function money(v){if(v==null||v===''||!Number.isFinite(Number(v)))return'—';return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(Number(v));}
function dateLabel(v){if(!v)return'—';const d=new Date(String(v).length===10?v+'T12:00:00':v);return Number.isNaN(d.valueOf())?'—':d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});}
function initials(s){return String(s||'').split(' ').map(p=>p[0]).filter(Boolean).slice(0,2).join('');}
function statusClass(s){return String(s).toLowerCase().replace(/[^a-z]+/g,'-');}
const firstName=computed(()=>selected.value?.name?.split(' ')[0]||'there');
const messages=computed(()=>selected.value?.messages || []);
const smsInput=ref(null),smsDraft=ref(''),draftNotice=ref(''),drafts=reactive({});
watch(selectedId,()=>{smsDraft.value=drafts[selectedId.value]||'';draftNotice.value='';});
function focusDraft(){if(isEditing.value)return;smsInput.value?.focus();smsInput.value?.scrollIntoView({behavior:'auto',block:'nearest'});}
async function keepDraft(){
  if(isEditing.value||!selected.value||!smsDraft.value.trim())return;
  const lead = selected.value;
  const text = smsDraft.value.trim();
  try {
    const res = await fetch('/api/v1/outreach-actions/texts/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipientPhone: lead.phone, contactName: lead.name, message: text })
    });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.details || j.error || ('HTTP ' + res.status)); }
    if (!messages.value) messages.value = [];
    messages.value.push({ body: text, out: true, time: 'Just now' });
    draftNotice.value = 'Text sent to ' + (lead.phone || lead.name) + '.';
    smsDraft.value = '';
  } catch(e) {
    drafts[selectedId.value]=text;
    draftNotice.value='Not sent: ' + e.message + ' Draft kept for this lead.';
  }
}
const modal=ref(''),modalBox=ref(null),closeButton=ref(null);let previousFocus=null;
const newLead=reactive({name:'',address:'',zip:'',phone:'',source:'Direct Mail'}),tagDraft=ref(''),emailSubject=ref(''),emailDraft=ref(''),emailNotice=ref(''),offerNotice=ref(''),offerValues=reactive({arv:285000,repairs:65000,factor:70,fee:10000});
const importBatchName=ref('July 2025 Skip-Trace'),importSourceCode=ref('MAIL'),importDataText=ref(''),importNotice=ref(''),isImporting=ref(false);
const importFileName=ref('');
// A CSV or TSV file is read in the browser into the same box as a paste, so the import itself is unchanged.
function readImportFile(e){const file=e.target.files&&e.target.files[0];if(!file)return;if(file.size>15*1024*1024){importNotice.value='Error: that file is over 15 MB. Split it into smaller files.';return;}if(/\.(xlsx?|numbers)$/i.test(file.name)){importNotice.value='Error: save the spreadsheet as CSV first (File, Save As, CSV), then upload that file.';return;}const reader=new FileReader();reader.onload=()=>{importDataText.value=String(reader.result||'').replace(/^\uFEFF/,'');importFileName.value=file.name;if(!importBatchName.value||importBatchName.value==='July 2025 Skip-Trace')importBatchName.value=file.name.replace(/\.[^.]+$/,'');importNotice.value='';};reader.onerror=()=>{importNotice.value='Error: the file could not be read.';};reader.readAsText(file);}
const modalTitle=computed(()=>({add:'Add Single Lead',import:'Bulk Ingest Leads (CSV / Skip-Trace)',notifications:'Notifications',photo:'Property Photo',tag:'Lead Tags',call:'Call Seller',email:'Email Draft',offer:'Create Offer',sources:'Lead Source Breakdown',details:'Lead Details'})[modal.value]||'');
const offerMAO=computed(()=>{const a=Number(offerValues.arv)||0,r=Number(offerValues.repairs)||0,rawF=Number(offerValues.factor)||70,fee=Number(offerValues.fee)||0;const factor=rawF>1?rawF/100:rawF;return Math.round(a*factor-r-fee);});
async function openModal(v){if(isEditing.value)return;if(!['add','import','notifications','sources'].includes(v)&&!selected.value)return;previousFocus=wwLib.getFrontDocument().activeElement;modal.value=v;tagDraft.value='';emailNotice.value='';offerNotice.value='';importNotice.value='';if(v==='email'){const kept=drafts['email-'+selectedId.value];emailSubject.value=kept?.subject||'Follow Up on '+selected.value.address;emailDraft.value=kept?.body||'Hi '+firstName.value+',\n\nThanks for taking the time to speak with me. I’m interested in discussing your property at '+selected.value.address+'. When would be a good time to connect?\n\nBest regards,\nHushHawk Intelligence';}if(v==='offer'){const kept=drafts['offer-'+selectedId.value];Object.assign(offerValues,kept||{arv:selected.value.arv??0,repairs:selected.value.repairs??0,factor:70,fee:10000});}await nextTick();closeButton.value?.focus();}
function closeModal(){modal.value='';nextTick(()=>previousFocus?.focus?.());}
function modalKeys(e){if(e.key==='Escape'){e.preventDefault();closeModal();}if(e.key==='Tab'){const els=[...modalBox.value.querySelectorAll('button:not([disabled]),a[href],input,select,textarea,[tabindex="0"]')];const first=els[0],last=els[els.length-1],active=wwLib.getFrontDocument().activeElement;if(e.shiftKey&&active===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&active===last){e.preventDefault();first?.focus();}}}
async function addPreview(){if(isEditing.value||!newLead.name.trim()||!newLead.address.trim()||!/^\d{5}$/.test(newLead.zip))return;const leadPayload={name:newLead.name.trim(),address:newLead.address.trim(),zip:newLead.zip,phone:newLead.phone,email:newLead.email,source:newLead.source,actor:activeUserName.value||'Acquisitions Admin'};try{const res=await fetch('/api/v1/leads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(leadPayload)});if(res.ok){const data=await res.json();liveRows.value.unshift(data);selectedId.value=data.id;}}catch(e){console.error('Lead creation fallback:',e);}closeModal();Object.assign(newLead,{name:'',address:'',zip:'',phone:'',source:'Direct Mail'});}
async function submitBulkImport(){if(!importDataText.value.trim()||isImporting.value)return;isImporting.value=true;importNotice.value='Importing leads…';try{const res=await fetch('/api/v1/leads/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:importDataText.value,sourceCode:importSourceCode.value,listName:importBatchName.value,actor:activeUserName.value||'Acquisitions Admin'})});const result=await res.json();if(res.ok&&result.success){importNotice.value=`Imported ${result.count} leads.`;await loadSellerLeads();setTimeout(()=>{closeModal();importDataText.value='';importNotice.value='';},1200);}else{importNotice.value='Error: '+(result.error||'Failed to import');}}catch(e){importNotice.value='Network error: '+e.message;}finally{isImporting.value=false;}}
function addTag(){if(!selected.value||!tagDraft.value.trim())return;if(!selected.value.tags)selected.value.tags=[];if(!selected.value.tags.includes(tagDraft.value.trim()))selected.value.tags.push(tagDraft.value.trim());const r=previewRows.value.find(r=>r.id===selectedId.value);if(r&&!r.tags.includes(tagDraft.value.trim()))r.tags.push(tagDraft.value.trim());closeModal();}
async function keepEmail(){
  if(isEditing.value||!selected.value)return;
  const lead = selected.value;
  try {
    const res = await fetch('/api/v1/outreach-actions/emails/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: lead.email, recipientName: lead.name, subject: emailSubject.value, body: emailDraft.value })
    });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.details || j.error || ('HTTP ' + res.status)); }
    emailNotice.value = 'Email sent to ' + (lead.email || lead.name) + '.';
    setTimeout(() => { closeModal(); }, 1200);
  } catch(e) {
    drafts['email-'+selectedId.value]={subject:emailSubject.value,body:emailDraft.value};
    emailNotice.value='Not sent: ' + e.message + ' Draft kept on this page.';
  }
}
async function keepOffer(){
  if(isEditing.value||offerMAO.value==null||!selected.value)return;
  const lead = selected.value;
  try {
    const res = await fetch('/api/v1/deal-analysis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: lead.address,
        arv: offerValues.arv,
        rehab: offerValues.repairs,
        mao: offerMAO.value,
        notes: `Factor: ${offerValues.factor}%, Assignment Fee: $${offerValues.fee}`
      })
    });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.details || j.error || ('HTTP ' + res.status)); }
    lead.arv = offerValues.arv;
    lead.repairs = offerValues.repairs;
    lead.mao = offerMAO.value;
    offerNotice.value = 'Offer worksheet saved.';
    setTimeout(() => { closeModal(); }, 1200);
  } catch(e) {
    drafts['offer-'+selectedId.value]={...offerValues,mao:offerMAO.value};
    offerNotice.value='Not saved: ' + e.message + ' Worksheet kept on this page.';
  }
}
return{classicView:typeof window!=='undefined'&&/[?&]classic=1/.test(window.location.search),kindFilter,KIND_LABEL,kindOf,changeKind,uid,isEditing,icons,navigation,navOpen,heroStyle,mode,metrics,tabs,columns,statuses,query,stage,statusFilter,sourceFilter,zipFilter,sortKey,sortAscending,extraFilters,checked,filtered,selected,selectedIndex,photoUrl,photoFailed,availableSources,sourceChart,donutGradient,allChecked,number,money,dateLabel,statusClass,initials,guard,handleNav,resetFilters,setMode,setStage,metricAction,sortBy,selectLead,stepLead,toggleRow,toggleAll,changeStatus,onZip,chooseSource,firstName,messages,smsInput,smsDraft,draftNotice,focusDraft,keepDraft,modal,modalTitle,modalBox,closeButton,openModal,closeModal,modalKeys,newLead,addPreview,sourceNames,tagDraft,addTag,emailSubject,emailDraft,emailNotice,keepEmail,offerValues,offerMAO,offerNotice,keepOffer,rows,isQuickAddOpen,isNotifOpen,currentTime,notifications,unreadCount,isUserMenuOpen,activeUserName,activeUserRole,activeUserEmail,handleLogout,importBatchName,importSourceCode,importDataText,importNotice,isImporting,submitBulkImport,importFileName,readImportFile,isRefreshing,refreshLeads};
}};
</script>
<style scoped>
.seller-app{--navy:var(--702de9b1-4d57-47c9-8102-295901b861fa,#0A1128);--white:var(--1a7bb57f-a485-47e0-8fed-98ad7f553b6c,#fff);--blue:var(--17e69283-d00e-40b2-8a7e-1f2bcc91e18a,#1D4ED8);--edge:#205386;--cyan:#59c9fb;--gold:#edcf7c;display:block!important;width:100%!important;min-width:0!important;background:#04182d;color:var(--white);font-family:'Inter',Arial,sans-serif;line-height:1.35;min-height:100vh;position:relative}
.seller-app *{box-sizing:border-box}.seller-app a{color:#64c7f6;text-decoration:none}.seller-app button,.seller-app input,.seller-app select,.seller-app textarea{font:inherit}.seller-app button,.seller-app a,.seller-app select{cursor:pointer}.seller-app button{color:inherit}.seller-app button:disabled,.seller-app select:disabled{cursor:default;opacity:.55}.seller-app button:focus-visible,.seller-app a:focus-visible,.seller-app input:focus-visible,.seller-app select:focus-visible,.seller-app textarea:focus-visible,.seller-app tr:focus-visible{outline:2px solid #ffe093;outline-offset:2px}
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
  font-family: 'Inter', system-ui, sans-serif !important;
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

.more-workspaces {
  margin: 10px 0 0 0 !important;
  border-top: 1px solid rgba(212, 175, 55, 0.15) !important;
  padding-top: 8px !important;
}

.more-workspaces summary {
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
.workspace{margin-left:220px!important;width:calc(100% - 220px)!important;min-width:0!important;min-height:100vh;flex:1 1 0%!important;background:radial-gradient(ellipse at 55% 0%,#123965,#061c34 65%,#04182d);display:flex!important;flex-direction:column!important;box-sizing:border-box!important}
.seller-content{container-type:inline-size;padding:0 9px 8px;flex:1;min-width:0;box-sizing:border-box}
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
.hero{margin:0 -9px;min-height:116px;padding:12px 20px 10px;display:flex;align-items:center;position:relative;background-size:cover;background-position:center 56%;overflow:hidden}.hero-copy{position:relative;z-index:1}.hero h1{font-size:28px;line-height:1.15;font-weight:800;letter-spacing:-.6px;margin:0 0 4px}.hero-copy>p{font-size:13px;margin:0;color:#becddd}.principles{display:flex;align-items:center;gap:20px;margin-top:10px}.principles>span{display:flex;align-items:center;gap:8px;letter-spacing:1.2px;font-size:8px;color:#f1ead6}.principles .icon{width:16px;height:16px;color:#edc868}.jacksonville{position:absolute;left:41%;top:16px;text-align:center;transform:rotate(-5deg);text-shadow:0 3px 12px #001225}.jacksonville strong{display:block;font:italic 38px 'Inter', Arial, sans-serif;line-height:1.2;color:#f2d482}.jacksonville span{font-size:8px;letter-spacing:1px;color:#fff}.motto{margin-left:auto;align-self:flex-end;border-top:2px solid #dec675;padding-top:6px;font-size:7.5px;letter-spacing:1.5px;line-height:1.5;color:#edf1f5}
.kpi-row{display:grid;grid-template-columns:1.12fr 1fr 1fr 1.08fr 1fr 1.1fr 1.2fr 1.18fr;gap:6px;margin-bottom:3px}.kpi{display:flex;align-items:center;gap:10px;min-width:0;min-height:66px;text-align:left;padding:8px 10px;background:linear-gradient(135deg,#0e3357,#061b34);border:1px solid #245b99;border-radius:5px;box-shadow:inset 0 1px #ffffff12,0 3px 8px #00112660}.kpi:hover{border-color:#71cfff;background:#123953}.kpi-icon{display:block;width:24px;height:24px;flex-shrink:0;color:#60cafa}.kpi-icon.golden{color:#f2cd71}.kpi>div{min-width:0}.kpi>div>span{display:block;font-size:8px;color:#d2deec;white-space:nowrap}.kpi strong{font-size:19px;line-height:1.3;white-space:nowrap;display:block;letter-spacing:-.5px}.kpi small{display:block;color:#13e798;font-size:10px;font-weight:700}.kpi small.scope{color:#95b3cc;font-size:7px;font-weight:400}.skyline-tail{background-size:cover;background-position:right bottom;border:1px solid #174571;border-radius:5px;opacity:.8}
.mode-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 1px 5px;font-size:7px;letter-spacing:.25px;color:#a2b9ce}.mode-bar>div{display:flex;gap:4px}.mode-bar button{border:1px solid #2c5679;border-radius:3px;background:#071e35;font-size:8px;padding:2px 7px;color:#b6cbde}.mode-bar button.active{color:#f4d88f;border-color:#a58d53;background:#cfad5815}
.columns{display:grid;grid-template-columns:minmax(0,1.36fr) minmax(0,1fr);gap:8px;align-items:start}.left-column,.right-column{min-width:0;display:flex;flex-direction:column;gap:8px}.panel{border:1px solid #205589;border-radius:7px;overflow:hidden;background:linear-gradient(130deg,#0a2946,#051b31 85%);box-shadow:inset 0 1px #ffffff0d,0 3px 8px #00102066}.panel-heading{display:flex;align-items:center;justify-content:space-between;gap:7px;padding:7px 10px;min-height:34px;border-bottom:1px solid #173f66;background:linear-gradient(180deg,#193d5a65,#051d36)}.panel-heading h2{display:flex;align-items:center;gap:9px;font-size:15px;line-height:1.2;font-weight:750;margin:0;white-space:nowrap}.panel-heading h2 .icon{width:22px;height:22px}.panel-heading .gold-icon{color:#ebcd74}.panel-heading>a,.panel-heading>button{font-size:9px;color:#50c4ff;white-space:nowrap}.panel-heading>button{background:none;border:0;padding:0}.selected-count{font-size:9px;color:#e6ce85}
.lead-header-actions{display:flex;align-items:center;gap:6px;flex-wrap:nowrap}
.btn-action-refresh{display:inline-flex;align-items:center;gap:5px;background:rgba(15,23,42,0.7);border:1px solid #334155;border-radius:4px;padding:4px 9px;color:var(--hh-light-control-ink,#cbd5e1)!important;font-size:11px;font-weight:600;white-space:nowrap!important;cursor:pointer;transition:all .2s ease;height:28px;box-sizing:border-box}
.btn-action-refresh:hover{background:rgba(30,41,59,0.9);color:var(--hh-light-control-ink,#ffffff)!important;border-color:#64748b}
.btn-action-refresh.spinning svg{animation:spin 1s linear infinite}
@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
.btn-action-import{display:inline-flex;align-items:center;gap:5px;background:rgba(30,58,138,0.5);border:1px solid #3b82f6;border-radius:4px;padding:4px 9px;color:var(--hh-light-control-ink,#93c5fd)!important;font-size:11px;font-weight:600;white-space:nowrap!important;cursor:pointer;transition:all .2s ease;height:28px;box-sizing:border-box}
.btn-action-import:hover{background:#2563eb;color:var(--hh-light-control-ink,#ffffff)!important;border-color:#60a5fa}
.btn-action-add{display:inline-flex;align-items:center;gap:5px;background:linear-gradient(135deg,#f59e0b,#d97706);border:1px solid #fcd34d;border-radius:4px;padding:4px 10px;color:#0f172a!important;font-size:11px;font-weight:700;white-space:nowrap!important;cursor:pointer;transition:all .2s ease;height:28px;box-sizing:border-box}
.btn-action-add:hover{filter:brightness(1.15);box-shadow:0 0 12px rgba(245,158,11,0.4)}
.import-feedback-box{background:rgba(16,185,129,0.15);border:1px solid #10b981;border-radius:6px;padding:10px 12px;color:#6ee7b7;font-size:12px;margin-top:10px}
.import-feedback-box.is-err{background:rgba(239,68,68,0.15);border-color:#ef4444;color:#fca5a5}
.tabs{display:flex;gap:7px;padding:6px 10px 7px;overflow:auto;border-bottom:1px solid #173952}.tabs button{background:#061b31;color:#d7e4f2;border:1px solid #183f68;border-radius:3px;font-size:9px;padding:4px 9px;white-space:nowrap;box-shadow:inset 0 1px #ffffff08}.tabs button span{padding-left:6px}.tabs button.active{background:linear-gradient(130deg,#f0d483,#b48d37);border-color:#e7c778;color:#102238;font-weight:750}.filters{display:flex;gap:7px;padding:7px 10px 9px;align-items:center}.table-search{display:flex;align-items:center;gap:6px;padding:5px 8px;border:1px solid #214c73;border-radius:4px;flex:1;min-width:90px;background:#03162c}.table-search .icon{width:14px;height:14px}.table-search input{border:0;outline:0;background:none;color:#fff;min-width:0;width:100%;font-size:10px}.table-search input::placeholder{color:#8da5bd}.filters select{color:#e4eff8;background:#081d34;border:1px solid #2d547d;border-radius:4px;font-size:9px;padding:6px 5px;max-width:118px;min-width:0}.filter-button{border:1px solid #2a537d;background:#0b2945;border-radius:4px;padding:4px;display:flex}.filter-button .icon{width:17px;height:17px}.extra-filters{display:flex;align-items:center;gap:10px;font-size:9px;padding:4px 10px 8px;color:#b7cada}.extra-filters label{display:flex;align-items:center;gap:5px}.extra-filters input{width:65px;padding:4px;background:#05182d;border:1px solid #30597e;border-radius:3px;color:#fff}.extra-filters button,.table-foot button{background:transparent;color:#72cafe;border:0;font-size:8px}.extra-filters>span{margin-left:auto}
.table-scroll{overflow:auto;min-height:242px;max-height:315px}.all-leads table{border-collapse:collapse;width:100%;font-size:9px;table-layout:auto;white-space:nowrap}.all-leads th{text-align:left;background:#082d53;position:sticky;top:0;z-index:1;height:28px;border-right:1px solid #173f66;font-weight:500;padding:0 6px}.all-leads th button{width:100%;display:flex;align-items:center;gap:4px;justify-content:space-between;background:none;border:0;padding:0;color:#e2ecf8;font-size:9px}.all-leads th button span{color:#92b4d3;font-size:9px}.all-leads td{padding:5px 6px;height:27px;border-bottom:1px solid #163d60;color:#d9e7f3}.all-leads tbody tr{cursor:pointer}.all-leads tbody tr:nth-child(even){background:#ffffff03}.all-leads tbody tr:hover{background:#21689b40}.all-leads tbody tr.selected{background:linear-gradient(90deg,#ae904ecc,#957d3fa8);box-shadow:inset 0 1px #f4dc9633,inset 0 -1px #f4dc9633}.all-leads tbody tr.selected td{color:#fff}.check-cell{width:26px;text-align:center!important}.check-cell input{width:12px;height:12px;accent-color:#ddc272;margin:0;vertical-align:middle}.status{display:inline-block;min-width:61px;text-align:center;padding:3px 5px;border-radius:3px;font-size:8px;line-height:1.2;background:#3286bf;color:#fff;font-weight:650}.status.new{background:linear-gradient(#19c8fc,#059be3)}.status.contacted{background:linear-gradient(#23d691,#05976c)}.status.appointment{background:linear-gradient(#ffb632,#ec7d0b)}.status.offer-made{background:linear-gradient(#a85df5,#6d2add)}.status.follow-up{background:linear-gradient(#ffe67c,#f3c547);color:#172634}.status.under-contract{background:#235dde}.status.closed{background:#08965f}.status.lost{background:#864c60}.table-foot{display:flex;justify-content:space-between;padding:4px 9px;font-size:7px;color:#86a5bd;border-top:1px solid #173a59}.saved-pagination{padding:7px;background:#e7eff7;color:#102841}.empty{padding:24px 14px;text-align:center;font-size:12px;color:#a3bfd7}.empty button{border:0;background:none;color:#70cdff;text-decoration:underline}.small-empty{font-size:11px;line-height:1.6}
.lower-left{display:grid;grid-template-columns:1.025fr 1fr;gap:8px}.map-panel{min-width:0}.breakdown .panel-heading h2{font-size:12px}.source-content{display:flex;align-items:center;gap:15px;padding:15px 13px 12px}.donut{width:134px;height:134px;border-radius:50%;display:grid;place-items:center;flex-shrink:0;box-shadow:0 3px 18px #0002}.donut>div{width:88px;height:88px;border-radius:50%;background:#071e39;display:flex;align-items:center;justify-content:center;flex-direction:column;box-shadow:inset 0 0 12px #0005}.donut strong{font-size:21px;line-height:1.1}.donut span{font-size:8px;margin-top:4px}.legend{flex:1;min-width:0}.legend button{display:flex;align-items:center;gap:7px;width:100%;border:0;background:none;font-size:8px;padding:5px 0;text-align:left;white-space:nowrap;color:#e0eaf5}.legend button:hover{color:#ffdf88}.legend i,.source-modal-row i{display:block;width:11px;height:11px;border-radius:50%;flex-shrink:0}.legend button>span:first-of-type{flex:1;overflow:hidden;text-overflow:ellipsis}.legend b{font-weight:500;width:27px;text-align:right}.legend button>span:last-child{color:#a9c0d3;text-align:right;width:25px}.chart-caption{font-size:8px;color:#86abc7;padding:0 13px;margin:0 0 11px}
.profile .panel-heading{min-height:31px;padding:6px 11px;border-bottom:0}.profile-pager{display:flex;align-items:center;gap:13px;border:1px solid #245886;border-radius:4px;padding:3px 6px;font-size:8px}.profile-pager button{background:none;border:0;color:#80cefa;font-size:8px;padding:0}.profile-pager>span{white-space:nowrap}.profile-name{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:1px 12px 4px}.profile-name>div{display:flex;align-items:center;gap:8px;min-width:0}.profile-name h3{font-size:22px;font-weight:750;margin:0;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.seller-label{background:linear-gradient(#ffe59c,#cda552);color:#1a2330;border-radius:3px;padding:2px 6px;font-size:9px;font-weight:750;white-space:nowrap}.status-control{display:flex;align-items:center;gap:5px;padding:7px 8px;border:1px solid #159c72;border-radius:4px;background:linear-gradient(150deg,#13af7a,#006a50);font-size:10px;white-space:nowrap}.status-control select{border:0;background:transparent;color:#fff;font-size:10px;max-width:92px}.status-control option{background:#083f37}.profile-address{display:flex;align-items:center;gap:7px;padding:0 12px 7px;font-size:12px}.profile-address .icon{width:16px;height:16px}
.profile-grid{display:grid;grid-template-columns:1.02fr 1.13fr .87fr;grid-template-rows:auto auto;gap:6px;padding:0 11px}.property-photo{grid-row:1/3;position:relative;min-height:167px;padding:0;background:#163651;border:1px solid #295879;border-radius:4px;overflow:hidden}.property-photo img{width:100%;height:100%;position:absolute;inset:0;object-fit:cover}.photo-count{position:absolute;right:3px;bottom:4px;background:#000a;border-radius:3px;padding:3px 6px;font-size:8px;color:#fff}.photo-empty{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:7px;font-size:10px;color:#a8c3d8}.photo-empty .icon{width:35px;height:35px}.card-inset{border:1px solid #214f7d;background:linear-gradient(120deg,#1235556b,#041a326b);border-radius:4px;min-width:0}.card-inset h4{display:flex;align-items:center;gap:5px;font-size:11px;margin:6px 7px 7px;white-space:nowrap}.card-inset h4 .icon{width:16px;height:16px}.card-inset dl{margin:0 7px 7px;font-size:9px}.card-inset dl>div{display:flex;gap:5px;justify-content:space-between;margin:5px 0}.card-inset dt{color:#bdcde0;white-space:nowrap}.card-inset dd{margin:0;overflow-wrap:anywhere;text-align:right}.owner dl>div{justify-content:flex-start}.owner dt{min-width:50px}.owner dd{text-align:left;font-size:8px}.estimates dd{font-size:11px;font-weight:700}.tags{grid-column:2/4;display:flex;align-items:center;gap:6px;padding:5px 6px;flex-wrap:wrap;min-height:31px}.tags>strong{display:flex;align-items:center;gap:5px;font-size:8px;white-space:nowrap}.tags .icon{width:14px;height:14px}.tags small{font-size:8px;color:#a8bed3}.tag{font-size:8px;padding:4px 6px;border-radius:3px;color:white;white-space:nowrap}.tag-0{background:#ec355d}.tag-1{background:#793fd4}.tag-2{background:#235fd5}.tags button{border:1px solid #2d5782;border-radius:3px;line-height:1;padding:3px 5px;background:#0d2a47;font-size:15px}
.actions{display:grid;grid-template-columns:.85fr .85fr .85fr 1.35fr .33fr;gap:7px;padding:8px 11px 9px}.actions button{display:flex;align-items:center;justify-content:center;gap:9px;border:1px solid #265d9e;border-radius:5px;min-height:40px;padding:5px 6px;font-size:12px;white-space:nowrap}.actions .icon{width:20px;height:20px}.call{background:linear-gradient(#12ba80,#008653)!important;border-color:#00a16a!important}.text-action{background:linear-gradient(#168aff,#0756d1)}.email-action{background:linear-gradient(#12519e,#072d68)}.actions .offer{font-size:11px}.actions .more{background:linear-gradient(#154976,#082449)}.actions .offer>span:last-child{margin-left:auto}
.messages-grid{display:grid;grid-template-columns:1.15fr 1fr;gap:8px;align-items:stretch}.messages-grid .panel-heading{min-height:30px;padding:6px 9px}.messages-grid .panel-heading h2{font-size:12px;gap:7px}.messages-grid .panel-heading h2 .icon{width:19px;height:19px}.messages-grid .panel-heading>a,.messages-grid .panel-heading>button{font-size:8px}.message-contact{display:flex;align-items:center;gap:6px;padding:6px 9px}.avatar{width:30px;height:30px;display:grid;place-items:center;border-radius:50%;background:linear-gradient(135deg,#93b8db,#365674);font-size:10px;font-weight:700;flex-shrink:0}.message-contact>div{min-width:0}.message-contact strong{display:block;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.message-contact>div>span{font-size:8px;display:block}.message-contact small{margin-left:auto;font-size:7px;color:#97b4ce;white-space:nowrap}.bubbles{padding:0 8px 7px;display:flex;flex-direction:column;gap:5px;min-height:242px}.bubbles>div{max-width:86%;align-self:flex-start}.bubbles p{font-size:10px;line-height:1.3;margin:0;background:#2a4661;padding:6px 8px;border-radius:6px 6px 6px 0}.bubbles .outgoing{align-self:flex-end}.bubbles .outgoing p{background:#087cff;border-radius:6px 6px 0 6px}.bubbles time{display:block;text-align:right;font-size:7px;color:#9bb8d0;margin-top:2px}.composer{display:flex;gap:4px;padding:0 8px}.composer input{width:0;flex:1;min-width:0;color:#fff;background:#102c46;border:1px solid #2e5679;border-radius:4px;padding:7px;font-size:9px}.composer button{border:1px solid #157be9;background:#096dde;color:#fff;border-radius:4px;font-size:8px;padding:5px}.draft-note{font-size:8px;padding:5px 8px;color:#8fabbe;margin:0;line-height:1.5}
.email-meta{display:flex;gap:9px;padding:7px 10px 0}.email-meta>.icon{width:21px;height:21px;margin-top:6px}.email-meta>div{min-width:0}.email-meta p{font-size:8px;margin:2px 0;overflow-wrap:anywhere}.email-meta time{font-size:7px;color:#9bb4ce}.email-body{padding:0 10px;font-size:10px;line-height:1.32}.email-body p{margin:9px 0}.email-draft-button{margin:0 10px 9px;padding:0;background:none;border:0;color:#73cafd!important;font-size:8px}.page-footer{display:flex;justify-content:space-between;font-size:7px;color:#7d9db8;letter-spacing:1px;margin-top:10px;padding-top:7px;border-top:1px solid #214663}
.modal-backdrop{position:fixed;inset:0;background:#000b;backdrop-filter:blur(4px);z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px}.modal{width:min(570px,100%);max-height:90vh;overflow:auto;border:1px solid #3b739f;border-radius:12px;background:linear-gradient(140deg,#123654,#071b30);box-shadow:0 25px 100px #000a;padding:18px;color:#eef5ff}.modal>header{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}.modal h2{font-size:20px;margin:0}.modal>header button{background:#1b3b56;border:1px solid #45708c;border-radius:5px;width:31px;height:31px;font-size:22px}.modal-notice{font-size:11px;line-height:1.6;color:#bdd0df;margin:8px 0 15px}.modal label{display:flex;flex-direction:column;gap:5px;font-size:12px;margin:10px 0}.modal input,.modal select,.modal textarea{width:100%;border:1px solid #3b6080;border-radius:5px;background:#06182a;color:white;padding:9px;font-size:13px}.form-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.modal-primary{display:inline-block;padding:10px 15px;margin-top:10px;font-size:12px}.large-photo{display:block;width:100%;max-height:55vh;object-fit:contain;border-radius:6px}.notification-list{list-style:none;padding:0}.notification-list li{padding:12px 0;border-bottom:1px solid #244662}.notification-list b{display:block;font-size:13px}.notification-list span{display:block;font-size:11px;color:#a3c0d4;margin-top:5px}.phone-number{font-size:25px}.offer-result{border:1px solid #1c9e73;border-radius:6px;padding:14px;display:flex;flex-direction:column;gap:5px;color:#4ee8b1}.offer-result>span{font-size:12px}.offer-result strong{font-size:28px}.offer-result small{font-size:10px;color:#a3cdbb}.source-modal-row{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #244663;font-size:12px}.source-modal-row>span{margin-left:auto}.detail-list>div{display:flex;gap:14px;padding:9px 0;border-bottom:1px solid #31516d;font-size:12px}.detail-list dt{min-width:100px;color:#9cb9cd}.detail-list dd{margin:0;overflow-wrap:anywhere}
@container(max-width:1230px){.kpi{padding:8px;gap:8px}.kpi-icon{width:26px;height:26px}.kpi strong{font-size:20px}.kpi-row{grid-template-columns:repeat(7,minmax(0,1fr))}.skyline-tail{display:none}.hero-copy>p{font-size:14px}.jacksonville{left:47%}.jacksonville strong{font-size:43px}.filters{gap:5px}.filters select{max-width:94px;font-size:8px}.tabs{gap:4px}.tabs button{padding:4px 6px;font-size:8px}.profile-name h3{font-size:18px}.seller-label{font-size:8px}.profile-address{font-size:10px}.profile-grid{grid-template-columns:.9fr 1.2fr .85fr;padding:0 8px;gap:4px}.owner dt{min-width:40px}.card-inset h4{font-size:9px;margin:6px 5px}.card-inset dl{font-size:8px;margin:0 5px 6px}.owner dd{font-size:7px}.estimates dd{font-size:10px}.tags{gap:4px;padding:4px}.tag{font-size:7px;padding:3px 4px}.actions{gap:5px;padding:7px 8px}.actions button{font-size:10px;gap:5px;min-height:38px}.actions .offer{font-size:10px}.actions .icon{width:17px;height:17px}.source-content{padding:13px 8px;gap:9px}.donut{width:108px;height:108px}.donut>div{width:72px;height:72px}.donut strong{font-size:19px}.legend button{font-size:7px;gap:4px}.legend i{width:9px;height:9px}.legend button>span:last-child{width:22px}.breakdown .panel-heading h2{font-size:10px}.profile-pager{gap:6px}.messages-grid .panel-heading h2{font-size:11px}}
@container(max-width:1080px){.columns{grid-template-columns:1.18fr 1fr}.kpi-icon{width:23px;height:23px}.kpi>div>span{font-size:7px}.kpi strong{font-size:18px}.global-search{max-width:600px}.identity small{font-size:8px}.hero h1{font-size:37px}.hero-copy>p{max-width:380px}.profile-grid{grid-template-columns:1fr 1.2fr}.property-photo{grid-row:1/3;min-height:190px}.estimates{grid-column:2}.estimates dl{display:grid;grid-template-columns:1fr 1fr;gap:0 8px}.estimates dl>div{margin:3px 0}.tags{grid-column:1/3}.profile-name>div{gap:4px}.seller-label{display:none}.status-control{font-size:8px;padding:5px}.status-control select{font-size:8px;max-width:70px}.lower-left{grid-template-columns:1fr}.source-content{justify-content:center}.legend{max-width:230px}.legend button{font-size:10px}.messages-grid{grid-template-columns:1fr}.email-body{font-size:11px}.table-scroll{max-height:365px}.filters{flex-wrap:wrap}.table-search{flex-basis:100%}.all-leads table{min-width:610px}.panel-heading h2{font-size:13px}}
@container(max-width:760px){.columns{grid-template-columns:1fr}.lower-left{grid-template-columns:1fr 1fr}.messages-grid{grid-template-columns:1fr 1fr}.profile-grid{grid-template-columns:1.02fr 1.13fr .87fr}.property-photo{grid-row:1/3;min-height:175px}.estimates{grid-column:auto}.estimates dl{display:block}.tags{grid-column:2/4}.owner dd{font-size:10px}.card-inset dl{font-size:10px}.card-inset h4{font-size:12px}.profile-name h3{font-size:22px}.profile-address{font-size:12px}.profile-pager{font-size:10px;gap:12px}.profile-pager button{font-size:10px}.seller-label{display:inline-block}.kpi-row{grid-template-columns:repeat(4,1fr)}.kpi{min-height:65px}.kpi>div>span{font-size:9px}.kpi strong{font-size:23px}.kpi-icon{width:30px;height:30px}.identity{display:none}.jacksonville{display:none}.hero{min-height:135px}.hero h1{font-size:40px}.hero-copy>p{max-width:none}.motto{font-size:7px}.source-content{gap:8px}.legend button{font-size:8px}.legend i{width:7px;height:7px}.mode-bar>span{font-size:6px}.mode-bar button{font-size:7px}.filters{flex-wrap:nowrap}.table-search{flex-basis:auto}}
@container(max-width:520px){.notification{display:none}.add-lead{font-size:10px;padding:6px;min-height:31px}.add-lead .icon{width:14px;height:14px}.global-search{padding:6px;gap:4px}.global-search input{font-size:10px}.global-search .icon{width:16px;height:16px}.hero{padding:16px 12px;min-height:143px}.hero h1{font-size:32px}.hero-copy>p{font-size:12px;max-width:280px}.principles{gap:14px}.principles>span{gap:5px;font-size:6px}.principles .icon{width:20px;height:20px}.motto{display:none}.kpi-row{grid-template-columns:repeat(2,1fr)}.kpi:last-of-type{grid-column:1/-1}.mode-bar{align-items:flex-start;flex-direction:column}.mode-bar>span{font-size:7px}.mode-bar button{font-size:9px}.lower-left,.messages-grid{grid-template-columns:1fr}.filters{flex-wrap:wrap}.table-search{flex-basis:100%}.filters select{flex:1;max-width:none;font-size:9px}.profile-name h3{font-size:17px}.profile-name>div{flex-wrap:wrap}.profile-pager{font-size:7px;gap:5px}.profile-pager button{font-size:7px}.profile-grid{grid-template-columns:1fr 1.2fr}.property-photo{grid-row:1/3;min-height:200px}.estimates{grid-column:2}.estimates dl{display:grid;grid-template-columns:1fr 1fr;gap:0 6px}.tags{grid-column:1/3}.owner dd,.owner dl{font-size:8px}.card-inset h4{font-size:10px}.card-inset dl{font-size:8px}.estimates dd{font-size:9px}.actions button{font-size:9px;gap:4px}.actions .icon{width:15px;height:15px}.actions .offer{font-size:9px}.source-content{justify-content:space-evenly}.legend{max-width:210px}.legend button{font-size:9px}.donut{width:125px;height:125px}.donut>div{width:82px;height:82px}.page-footer span:nth-child(2){display:none}.form-two{grid-template-columns:1fr}}
.sidebar-backdrop, .sidebar-close-btn{display:none}
@media(max-width:860px){
  .sidebar-backdrop{display:block!important;position:fixed;inset:0;background:rgba(0,0,0,0.72);backdrop-filter:blur(4px);z-index:1999}
  .sidebar-close-btn{display:flex!important;align-items:center;justify-content:center;position:absolute;top:10px;right:10px;width:28px;height:28px;border-radius:50%;background:rgba(255,255,255,0.12);border:none;color:#fff;font-size:14px;font-weight:700;cursor:pointer;z-index:10}
  .sidebar{display:none!important;left:-240px!important}
  .nav-open .sidebar{display:flex!important;position:fixed!important;left:0!important;top:0!important;bottom:0!important;width:240px!important;max-width:80vw!important;z-index:2000!important;box-shadow:10px 0 40px #0009!important}
  .workspace{margin-left:0!important;width:100%!important}
  .mobile-menu{display:flex!important;align-items:center;justify-content:center;width:36px;height:36px;background:#123653;border:1px solid #315e81;border-radius:4px;color:#c7e1f4;font-size:10px}
  .topbar{padding:0 10px!important;height:52px!important;gap:8px!important;border-left:none!important;overflow:visible!important;max-width:100vw!important;box-sizing:border-box!important}
  .live-clock,.btn-topbar-properties{display:none!important}
  .user-identity-wrap{position:relative!important;flex-shrink:0!important}
  .user-identity{width:32px!important;height:32px!important;min-width:32px!important;border-radius:50%!important;padding:0!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;flex-shrink:0!important;background:rgba(212,175,55,0.16)!important;border:1.5px solid #d4af37!important;box-sizing:border-box!important;cursor:pointer!important}
  .user-identity .identity-text,.user-identity .identity-caret{display:none!important}
  .user-identity .identity-logo{width:20px!important;height:20px!important;border-radius:50%!important;box-shadow:none!important;display:flex!important;align-items:center!important;justify-content:center!important}
  .user-identity .identity-logo svg{width:18px!important;height:18px!important}
  .user-menu-dropdown{position:fixed!important;top:56px!important;right:10px!important;left:auto!important;width:min(290px,calc(100vw - 20px))!important;max-width:calc(100vw - 20px)!important;z-index:10001!important;box-shadow:0 16px 40px rgba(0,0,0,0.85)!important}
  .global-search{max-width:180px!important;padding:4px 8px!important}
  .columns{grid-template-columns:1fr!important;display:flex!important;flex-direction:column!important}
  .kpi-row{grid-template-columns:repeat(2,minmax(0,1fr))!important}
  .actions{display:grid!important;grid-template-columns:repeat(2,1fr)!important;gap:6px!important}
  .modal-backdrop{padding:10px}.modal{padding:14px}
}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}

/* Consistent HushHawk spacing and keyboard clarity */
.seller-app{line-height:1.4}
.seller-app .hero{min-height:137px}
.seller-app .panel-head,.seller-app .panel-heading{min-width:0;gap:8px}
.seller-app .panel-head h2,.seller-app .panel-heading h2{min-width:0;line-height:1.3}
.seller-app table td,.seller-app table th{vertical-align:middle}
.seller-app button:hover:not(:disabled){filter:brightness(1.1)}
.seller-app button:focus-visible,.seller-app a:focus-visible,.seller-app summary:focus-visible{outline:2px solid #f0d17c;outline-offset:2px}
.seller-app button:disabled{cursor:not-allowed}
.seller-app .more-workspaces{margin:5px 0;border-top:1px solid #245173;padding-top:5px}
.seller-app .more-workspaces summary{cursor:pointer;font-size:10px;color:#d9c47c;padding:9px 12px}
.seller-app .more-workspaces a{font-size:10px!important;min-height:32px!important}
.badge-source-batchleads{display:inline-flex;align-items:center;gap:4px;background:rgba(139,92,246,0.22);color:#c4b5fd;border:1px solid rgba(139,92,246,0.55);padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;letter-spacing:.3px;box-shadow:0 0 8px rgba(139,92,246,0.3)}
.crownkey-badge{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:9.5px;background:#03162c;color:#38bdf8;padding:2px 6px;border-radius:4px;border:1px solid #1e3a5f;word-break:break-all}
@media(max-width:700px){.seller-app .hero{padding-top:14px;padding-bottom:14px}}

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