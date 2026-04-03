'use strict';

// ─── Constants ───────────────────────────────────────────────────────────────

const PAGE_SIZE = 25;
const DASHBOARD_PAGE_SIZE = 50;

// Populated from /api/config on DOMContentLoaded
let SNIPE_URL = '';
let NINJA_URL = '';

// ─── State ────────────────────────────────────────────────────────────────────

let currentPage = 1;
let dashboardPage = 1;
let dashboardSearch = '';
let inventoryPage = 1;
let inventorySearch = '';
let deployedPage = 1;
let deployedSearch = '';
let _lastKnownSyncTime = null;
let loadAssetsGen = 0;
let ninjaNameSet = null;   // Set of lowercased systemName values from NinjaOne
let snipeAssetMap = null;  // Map of lowercased asset.name → asset id from Snipe-IT

let _allSnipeAssets = null;  // full array from all paginated Snipe pages
let _allNinjaDevices = null; // full array from Ninja
let _checkoutSearchTimer = null; // debounce handle for checkout user search

const _selected = { inventory: new Set(), ninja: new Set() };

let _dashboardPieChart = null;

let _whiteGloveDevices = []; // { serial, name, note, addedAt }
let _wgPendingSerial = null;
let _wgPendingName = null;

let _superStaffDevices = []; // { serial, name, note, addedAt }
let _ssPendingSerial = null;
let _ssPendingName = null;

// ─── Utility helpers ─────────────────────────────────────────────────────────

function debounce(fn, delay) {
  let timer = null;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showTableError(tbodyId, colSpan, message) {
  const tbody = document.getElementById(tbodyId);
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="${colSpan}" class="error-row">${escapeHtml(message)}</td></tr>`;
}

// ─── Modal helpers ────────────────────────────────────────────────────────────

function openModal(modalId) {
  const backdrop = document.getElementById('modal-backdrop');
  const modal = document.getElementById(modalId);
  if (backdrop) backdrop.removeAttribute('hidden');
  if (modal) modal.removeAttribute('hidden');
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.setAttribute('hidden', '');
  // Hide backdrop only if no other modals are visible
  const openModals = document.querySelectorAll('.modal:not([hidden])');
  if (openModals.length === 0) {
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) backdrop.setAttribute('hidden', '');
  }
}

function closeAllModals() {
  document.querySelectorAll('.modal').forEach(m => m.setAttribute('hidden', ''));
  const backdrop = document.getElementById('modal-backdrop');
  if (backdrop) backdrop.setAttribute('hidden', '');
}

// ─── API fetch wrapper ────────────────────────────────────────────────────────

async function apiFetch(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  if (!response.ok) {
    let errMsg = `HTTP ${response.status}`;
    try {
      const body = await response.json();
      errMsg = body.message || body.error || errMsg;
    } catch (_) { /* ignore */ }
    throw new Error(errMsg);
  }
  return response.json();
}

// ─── Assets (Inventory tab) ───────────────────────────────────────────────────

async function loadAssets(page = 1) {
  currentPage = page;
  const gen = ++loadAssetsGen;

  const search = (document.getElementById('asset-search') || {}).value || '';
  const statusId = (document.getElementById('status-filter') || {}).value || '';
  const offset = (page - 1) * PAGE_SIZE;

  const params = new URLSearchParams({ limit: PAGE_SIZE, offset });
  if (search) params.set('search', search);
  if (statusId) params.set('status_id', statusId);

  const tbody = document.getElementById('assets-body');
  if (tbody) tbody.innerHTML = '<tr><td colspan="9">Loading…</td></tr>';

  try {
    const data = await apiFetch(`/api/snipe/assets?${params}`);
    if (gen !== loadAssetsGen) return;
    renderAssetsTable(data);
    renderPagination(data.total || 0, page);
  } catch (err) {
    if (gen !== loadAssetsGen) return;
    showTableError('assets-body', 9, `Failed to load assets: ${err.message}`);
    renderPagination(0, 1);
  }
}

function renderAssetsTable(data) {
  const tbody = document.getElementById('assets-body');
  if (!tbody) return;

  const rows = Array.isArray(data.rows) ? data.rows : [];

  _selected.inventory.clear();
  _updateBulkBtn('inventory');

  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9">No assets found.</td></tr>';
    return;
  }

  tbody.innerHTML = rows.map(asset => {
    const tag = escapeHtml(asset.asset_tag || '');
    const name = escapeHtml(asset.name || '');
    const serial = escapeHtml(asset.serial || '');
    const model = escapeHtml((asset.model && asset.model.name) || '');
    const status = escapeHtml((asset.status_label && asset.status_label.name) || '');
    const assignedTo = asset.assigned_to ? escapeHtml(asset.assigned_to.name) : '&mdash;';
    const isDeployed = !!asset.assigned_to;
    const safeId = Number(asset.id);

    const actionBtn = isDeployed
      ? `<button class="btn btn-checkin" data-id="${safeId}">Check In</button>`
      : `<button class="btn btn-checkout" data-id="${safeId}">Check Out</button>`;

    const foundInBoth = (ninjaNameSet !== null && ninjaNameSet.has((asset.name || '').toLowerCase().trim()))
      ? '<span title="Found in NinjaOne">✅</span>'
      : '';

    const inspectUrl = `${SNIPE_URL}/hardware/${safeId}`;
    const ellipsis = `<button class="btn-ellipsis" data-actions='${JSON.stringify([{label:"Inspect in Snipe",url:inspectUrl}])}' aria-label="More actions">⋯</button>`;

    return `<tr data-row-id="${safeId}">
      <td class="col-cb"><input type="checkbox" class="row-cb" value="${safeId}" aria-label="Select ${escapeHtml(asset.name || '')}"></td>
      <td class="col-match">${foundInBoth}</td>
      <td>${tag}</td>
      <td>${name}</td>
      <td>${serial}</td>
      <td>${model}</td>
      <td>${status}</td>
      <td>${assignedTo}</td>
      <td>${actionBtn} ${ellipsis}</td>
    </tr>`;
  }).join('');

  // Attach action button listeners
  tbody.querySelectorAll('.btn-checkout').forEach(btn => {
    btn.addEventListener('click', () => openCheckoutModal(Number(btn.dataset.id)));
  });
  tbody.querySelectorAll('.btn-checkin').forEach(btn => {
    btn.addEventListener('click', () => openCheckinModal(Number(btn.dataset.id)));
  });

  // Attach checkbox listeners
  tbody.querySelectorAll('.row-cb').forEach(cb => {
    cb.addEventListener('change', () => {
      if (cb.checked) _selected.inventory.add(cb.value);
      else _selected.inventory.delete(cb.value);
      _syncSelectAllState('inventory');
      _updateBulkBtn('inventory');
    });
  });
}

function renderPagination(total, page) {
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const prevBtn = document.getElementById('assets-prev');
  const nextBtn = document.getElementById('assets-next');
  const pageInfo = document.getElementById('assets-page-info');

  if (prevBtn) prevBtn.disabled = page <= 1;
  if (nextBtn) nextBtn.disabled = page >= totalPages;
  if (pageInfo) pageInfo.textContent = `Page ${page} of ${totalPages}`;
}

// ─── Load all Snipe assets (for swim lanes + cross-reference) ─────────────────

async function loadAllSnipeAssets() {
  const assets = [];
  let offset = 0;
  const limit = 500;
  while (true) {
    const data = await apiFetch(`/api/snipe/assets?limit=${limit}&offset=${offset}`);
    const rows = Array.isArray(data.rows) ? data.rows : [];
    assets.push(...rows);
    if (rows.length < limit) break;
    offset += limit;
  }
  _allSnipeAssets = assets;

  // Rebuild snipeAssetMap for backward compat (name → id)
  const map = new Map();
  assets.forEach(a => { if (a.name) map.set(a.name.toLowerCase().trim(), a.id); });
  snipeAssetMap = map;

  // Re-render Ninja table if already loaded so checkmarks update
  const ninjaBody = document.getElementById('ninja-body');
  if (ninjaBody && ninjaBody.dataset.loaded === 'true') loadNinjaDevices();

  // Render dashboard now that Snipe data is available
  renderDashboardPieChart();
  renderStatCards();
  renderInventoryTab();
  renderDeployedTab();
  renderWhiteGloveSection();
  renderSuperStaffSection();
}

// ─── Unified inventory data + rendering ──────────────────────────────────────

function buildUnifiedInventory() {
  const rows = [];
  const usedNinjaSerials = new Set();

  // Build serial → ninja device lookup
  const ninjaSerialMap = new Map();
  if (_allNinjaDevices) {
    _allNinjaDevices.forEach(d => {
      const serial = (d.system && d.system.serialNumber) || '';
      if (serial) ninjaSerialMap.set(serial.toLowerCase(), d);
    });
  }

  // Snipe assets (with optional Ninja merge)
  if (_allSnipeAssets) {
    _allSnipeAssets.forEach(asset => {
      const serial = (asset.serial || '').toLowerCase();
      const ninja = serial ? ninjaSerialMap.get(serial) : null;
      if (ninja) usedNinjaSerials.add(serial);

      rows.push({
        snipeId: asset.id,
        ninjaId: ninja ? ninja.id : null,
        name: asset.name || '',
        serial: asset.serial || '',
        assetTag: asset.asset_tag || '',
        model: (asset.model && asset.model.name) || (ninja && ninja.system && ninja.system.model) || '',
        statusLabel: (asset.status_label && asset.status_label.name) || '',
        assignedTo: asset.assigned_to ? asset.assigned_to.name : null,
        os: ninja ? ((ninja.os && ninja.os.name) || null) : null,
        lastSeen: ninja && ninja.lastContact
          ? new Date(ninja.lastContact * 1000).toLocaleDateString()
          : null,
        online: ninja
          ? (ninja.offline === false ? true : ninja.offline === true ? false : null)
          : null,
        canCheckout: !asset.assigned_to,
        canCheckin: !!asset.assigned_to,
      });
    });
  }

  // Ninja-only devices (not matched to any Snipe asset)
  if (_allNinjaDevices) {
    _allNinjaDevices.forEach(d => {
      const serial = ((d.system && d.system.serialNumber) || '').toLowerCase();
      if (serial && usedNinjaSerials.has(serial)) return; // already merged
      if (!serial && _allSnipeAssets) return; // skip anonymous Ninja devices if Snipe loaded

      rows.push({
        snipeId: null,
        ninjaId: d.id,
        name: d.systemName || d.name || '',
        serial: (d.system && d.system.serialNumber) || '',
        assetTag: '',
        model: (d.system && d.system.model) || '',
        statusLabel: '',
        assignedTo: null,
        os: (d.os && d.os.name) || null,
        lastSeen: d.lastContact
          ? new Date(d.lastContact * 1000).toLocaleDateString()
          : null,
        online: d.offline === false ? true : d.offline === true ? false : null,
        canCheckout: false,
        canCheckin: false,
      });
    });
  }

  return rows;
}


function renderStatCards() {
  const rows = buildUnifiedInventory();
  const deployed  = rows.filter(d => d.canCheckin).length;
  const available = rows.filter(d => d.canCheckout).length;
  const online    = rows.filter(d => d.online === true).length;
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('stat-total',     rows.length);
  set('stat-deployed',  deployed);
  set('stat-available', available);
  set('stat-online',    online);
}

// ─── Red Alert ────────────────────────────────────────────────────────────────

function loadWhiteGloveDevices() {
  try {
    _whiteGloveDevices = JSON.parse(localStorage.getItem('whiteGloveDevices') || '[]');
  } catch (_) { _whiteGloveDevices = []; }
}

function saveWhiteGloveDevices() {
  localStorage.setItem('whiteGloveDevices', JSON.stringify(_whiteGloveDevices));
}

function isWhiteGlove(serial) {
  if (!serial) return false;
  return _whiteGloveDevices.some(d => d.serial === serial.toLowerCase());
}

function addWhiteGloveDevice(serial, name, note) {
  if (!serial || isWhiteGlove(serial)) return;
  _whiteGloveDevices.push({ serial: serial.toLowerCase(), name, note: note || '', addedAt: Date.now() });
  saveWhiteGloveDevices();
  renderWhiteGloveSection();
  renderInventoryTab();
}

function removeWhiteGloveDevice(serial) {
  _whiteGloveDevices = _whiteGloveDevices.filter(d => d.serial !== serial.toLowerCase());
  saveWhiteGloveDevices();
  renderWhiteGloveSection();
  renderInventoryTab();
}

function renderWhiteGloveSection() {
  const countEl = document.getElementById('wg-count');
  const count = _whiteGloveDevices.length;
  if (countEl) countEl.textContent = count > 0 ? `— ${count} device${count !== 1 ? 's' : ''}` : '';

  const tbody = document.getElementById('wg-tbody');
  const empty = document.getElementById('wg-empty');
  const tableWrapper = document.getElementById('wg-table-wrapper');

  if (!tbody) return;

  if (count === 0) {
    if (empty) empty.removeAttribute('hidden');
    if (tableWrapper) tableWrapper.setAttribute('hidden', '');
    return;
  }
  if (empty) empty.setAttribute('hidden', '');
  if (tableWrapper) tableWrapper.removeAttribute('hidden');

  const inventory = buildUnifiedInventory();
  const inventoryMap = new Map(inventory.map(r => [(r.serial || '').toLowerCase(), r]));

  tbody.innerHTML = _whiteGloveDevices.map(d => {
    const live = inventoryMap.get(d.serial);
    const status = live ? (live.canCheckin ? 'Deployed' : 'Available') : 'Unknown';
    const statusClass = live ? (live.canCheckin ? 'badge-deployed' : 'badge-available') : 'badge-unknown';
    return `<tr>
      <td>${escapeHtml(d.name)}</td>
      <td>${escapeHtml(d.serial)}</td>
      <td><span class="badge ${statusClass}">${status}</span></td>
      <td>${d.note ? escapeHtml(d.note) : '&mdash;'}</td>
      <td><button class="btn-wg-remove" data-serial="${escapeHtml(d.serial)}">Remove</button></td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('.btn-wg-remove').forEach(btn => {
    btn.addEventListener('click', () => removeWhiteGloveDevice(btn.dataset.serial));
  });
}

function openWhiteGloveNoteModal(serial, name) {
  _wgPendingSerial = serial;
  _wgPendingName = name;
  const nameEl = document.getElementById('wg-note-device-name');
  const noteInput = document.getElementById('wg-note-input');
  if (nameEl) nameEl.textContent = name;
  if (noteInput) noteInput.value = '';
  openModal('wg-note-modal');
  if (noteInput) noteInput.focus();
}

function renderWgAutocomplete(query) {
  const dropdown = document.getElementById('wg-autocomplete');
  if (!dropdown) return;
  if (!query || query.length < 2) { dropdown.setAttribute('hidden', ''); return; }

  const inventory = buildUnifiedInventory();
  const q = query.toLowerCase();
  const matches = inventory
    .filter(r => r.serial && !isWhiteGlove(r.serial) && (
      (r.name || '').toLowerCase().includes(q) ||
      (r.serial || '').toLowerCase().includes(q)
    ))
    .slice(0, 8);

  if (!matches.length) { dropdown.setAttribute('hidden', ''); return; }

  dropdown.innerHTML = matches.map(r =>
    `<div class="wg-autocomplete-item" data-serial="${escapeHtml(r.serial)}" data-name="${escapeHtml(r.name)}">
      <strong>${escapeHtml(r.name)}</strong> <span class="text-muted">${escapeHtml(r.serial)}</span>
    </div>`
  ).join('');
  dropdown.removeAttribute('hidden');

  dropdown.querySelectorAll('.wg-autocomplete-item').forEach(item => {
    item.addEventListener('click', () => {
      dropdown.setAttribute('hidden', '');
      const input = document.getElementById('wg-search-input');
      if (input) input.value = '';
      openWhiteGloveNoteModal(item.dataset.serial, item.dataset.name);
    });
  });
}

function initWhiteGloveCollapse() {
  const btn = document.getElementById('wg-collapse-btn');
  const section = document.getElementById('wg-collapsible');
  if (!btn || !section) return;
  btn.addEventListener('click', () => {
    const expanded = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', expanded ? 'false' : 'true');
    if (expanded) section.setAttribute('hidden', '');
    else section.removeAttribute('hidden');
  });
}

// ─── Superstaff ───────────────────────────────────────────────────────────────

function loadSuperStaffDevices() {
  try {
    _superStaffDevices = JSON.parse(localStorage.getItem('superStaffDevices') || '[]');
  } catch (_) { _superStaffDevices = []; }
}

function saveSuperStaffDevices() {
  localStorage.setItem('superStaffDevices', JSON.stringify(_superStaffDevices));
}

function isSuperStaff(serial) {
  if (!serial) return false;
  return _superStaffDevices.some(d => d.serial === serial.toLowerCase());
}

function addSuperStaffDevice(serial, name, note) {
  if (!serial || isSuperStaff(serial)) return;
  _superStaffDevices.push({ serial: serial.toLowerCase(), name, note: note || '', addedAt: Date.now() });
  saveSuperStaffDevices();
  renderSuperStaffSection();
  renderInventoryTab();
}

function removeSuperStaffDevice(serial) {
  _superStaffDevices = _superStaffDevices.filter(d => d.serial !== serial.toLowerCase());
  saveSuperStaffDevices();
  renderSuperStaffSection();
  renderInventoryTab();
}

function renderSuperStaffSection() {
  const countEl = document.getElementById('ss-count');
  const count = _superStaffDevices.length;
  if (countEl) countEl.textContent = count > 0 ? `— ${count} device${count !== 1 ? 's' : ''}` : '';

  const tbody = document.getElementById('ss-tbody');
  const empty = document.getElementById('ss-empty');
  const tableWrapper = document.getElementById('ss-table-wrapper');

  if (!tbody) return;

  if (count === 0) {
    if (empty) empty.removeAttribute('hidden');
    if (tableWrapper) tableWrapper.setAttribute('hidden', '');
    return;
  }
  if (empty) empty.setAttribute('hidden', '');
  if (tableWrapper) tableWrapper.removeAttribute('hidden');

  const inventory = buildUnifiedInventory();
  const inventoryMap = new Map(inventory.map(r => [(r.serial || '').toLowerCase(), r]));

  tbody.innerHTML = _superStaffDevices.map(d => {
    const live = inventoryMap.get(d.serial);
    const status = live ? (live.canCheckin ? 'Deployed' : 'Available') : 'Unknown';
    const statusClass = live ? (live.canCheckin ? 'badge-deployed' : 'badge-available') : 'badge-unknown';
    return `<tr>
      <td>${escapeHtml(d.name)}</td>
      <td>${escapeHtml(d.serial)}</td>
      <td><span class="badge ${statusClass}">${status}</span></td>
      <td>${d.note ? escapeHtml(d.note) : '&mdash;'}</td>
      <td><button class="btn-wg-remove" data-serial="${escapeHtml(d.serial)}">Remove</button></td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('.btn-wg-remove').forEach(btn => {
    btn.addEventListener('click', () => removeSuperStaffDevice(btn.dataset.serial));
  });
}

function openSuperStaffNoteModal(serial, name) {
  _ssPendingSerial = serial;
  _ssPendingName = name;
  const nameEl = document.getElementById('ss-note-device-name');
  const noteInput = document.getElementById('ss-note-input');
  if (nameEl) nameEl.textContent = name;
  if (noteInput) noteInput.value = '';
  openModal('ss-note-modal');
  if (noteInput) noteInput.focus();
}

function renderSsAutocomplete(query) {
  const dropdown = document.getElementById('ss-autocomplete');
  if (!dropdown) return;
  if (!query || query.length < 2) { dropdown.setAttribute('hidden', ''); return; }

  const inventory = buildUnifiedInventory();
  const q = query.toLowerCase();
  const matches = inventory
    .filter(r => r.serial && !isSuperStaff(r.serial) && (
      (r.name || '').toLowerCase().includes(q) ||
      (r.serial || '').toLowerCase().includes(q)
    ))
    .slice(0, 8);

  if (!matches.length) { dropdown.setAttribute('hidden', ''); return; }

  dropdown.innerHTML = matches.map(r =>
    `<div class="wg-autocomplete-item" data-serial="${escapeHtml(r.serial)}" data-name="${escapeHtml(r.name)}">
      <strong>${escapeHtml(r.name)}</strong> <span class="text-muted">${escapeHtml(r.serial)}</span>
    </div>`
  ).join('');
  dropdown.removeAttribute('hidden');

  dropdown.querySelectorAll('.wg-autocomplete-item').forEach(item => {
    item.addEventListener('click', () => {
      dropdown.setAttribute('hidden', '');
      const input = document.getElementById('ss-search-input');
      if (input) input.value = '';
      openSuperStaffNoteModal(item.dataset.serial, item.dataset.name);
    });
  });
}

function initSuperStaffCollapse() {
  const btn = document.getElementById('ss-collapse-btn');
  const section = document.getElementById('ss-collapsible');
  if (!btn || !section) return;
  btn.addEventListener('click', () => {
    const expanded = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', expanded ? 'false' : 'true');
    if (expanded) section.setAttribute('hidden', '');
    else section.removeAttribute('hidden');
  });
}

function renderDashboardPieChart() {
  const canvas = document.getElementById('dashboard-pie-chart');
  if (!canvas || typeof Chart === 'undefined') return;

  const rows = buildUnifiedInventory();
  const inventoryCount = rows.filter(d => d.canCheckout).length;
  const deployedCount  = rows.filter(d => d.canCheckin).length;
  const comingBackCount = 0; // placeholder — no logic defined yet

  if (_dashboardPieChart) {
    _dashboardPieChart.data.datasets[0].data = [inventoryCount, deployedCount, comingBackCount];
    _dashboardPieChart.update();
    return;
  }

  _dashboardPieChart = new Chart(canvas, {
    type: 'pie',
    data: {
      labels: ['Inventory', 'Deployed', 'Comin\u2019 Back'],
      datasets: [{
        data: [inventoryCount, deployedCount, comingBackCount],
        backgroundColor: ['#41AD49', '#25408F', '#FED925'],
        borderWidth: 2,
        borderColor: '#ffffff',
      }],
    },
    options: {
      responsive: false,
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 13 } } },
        tooltip: {
          callbacks: {
            label: ctx => {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const pct = total ? Math.round((ctx.parsed / total) * 100) : 0;
              return ` ${ctx.label}: ${ctx.parsed} (${pct}%)`;
            },
          },
        },
      },
    },
  });
}

function renderTabTable(opts) {
  // opts: { filter, page, search, bodyId, countId, prevId, nextId, pageInfoId }

  // Don't replace "Loading..." until Snipe data has arrived
  if (_allSnipeAssets === null) return;

  const allRows = buildUnifiedInventory().filter(opts.filter);
  const term = opts.search.trim().toLowerCase();
  const filtered = term
    ? allRows.filter(d =>
        [d.name, d.serial, d.assetTag, d.model, d.statusLabel, d.assignedTo, d.os]
          .some(v => v && v.toLowerCase().includes(term))
      )
    : allRows;

  const totalPages = Math.max(1, Math.ceil(filtered.length / DASHBOARD_PAGE_SIZE));
  const page = Math.min(opts.page, totalPages);
  if (page !== opts.page) opts.setPage(page);
  const start = (page - 1) * DASHBOARD_PAGE_SIZE;
  const pageRows = filtered.slice(start, start + DASHBOARD_PAGE_SIZE);

  const countEl = document.getElementById(opts.countId);
  if (countEl) {
    countEl.textContent = term
      ? `${filtered.length} of ${allRows.length} device${allRows.length !== 1 ? 's' : ''}`
      : `${allRows.length} device${allRows.length !== 1 ? 's' : ''}`;
  }

  const prevBtn = document.getElementById(opts.prevId);
  const nextBtn = document.getElementById(opts.nextId);
  const pageInfo = document.getElementById(opts.pageInfoId);
  if (prevBtn) prevBtn.disabled = page <= 1;
  if (nextBtn) nextBtn.disabled = page >= totalPages;
  if (pageInfo) pageInfo.textContent = `Page ${page} of ${totalPages}`;

  const tbody = document.getElementById(opts.bodyId);
  if (!tbody) return;

  if (pageRows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10">No devices found.</td></tr>';
    return;
  }

  tbody.innerHTML = pageRows.map(d => {
    const onlineBadge = d.online === true
      ? '<span class="badge badge-online">Online</span>'
      : d.online === false
        ? '<span class="badge badge-offline">Offline</span>'
        : d.ninjaId ? '<span class="badge badge-unknown">Unknown</span>' : '&mdash;';

    const actionBtn = d.canCheckin
      ? `<button class="btn btn-checkin" data-id="${d.snipeId}">Check In</button>`
      : d.canCheckout
        ? `<button class="btn btn-checkout" data-id="${d.snipeId}">Check Out</button>`
        : '';

    const wgFlagged = isWhiteGlove(d.serial);
    const ssFlagged = isSuperStaff(d.serial);
    const actions = [];
    if (d.snipeId) actions.push({ label: 'Inspect in Snipe', url: `${SNIPE_URL}/hardware/${d.snipeId}` });
    if (d.ninjaId) actions.push({ label: 'Inspect in Ninja', url: `${NINJA_URL}/#/deviceDashboard/${d.ninjaId}/overview` });
    if (d.serial) actions.push({ type: 'white-glove', label: wgFlagged ? 'Remove from Red Alert' : 'Add to Red Alert', serial: d.serial, name: d.name, flagged: wgFlagged });
    const ellipsis = actions.length
      ? `<button class="btn-ellipsis" data-actions='${JSON.stringify(actions)}' aria-label="More actions">⋯</button>`
      : '';

    const wgBtn = d.serial
      ? `<button class="btn-wg-flag${wgFlagged ? ' btn-wg-flagged' : ''}"
           data-serial="${escapeHtml(d.serial)}" data-name="${escapeHtml(d.name)}"
           title="${wgFlagged ? 'Remove from Red Alert' : 'Add to Red Alert'}">🚨</button>`
      : '';

    const ssBtn = d.serial
      ? `<button class="btn-ss-flag${ssFlagged ? ' btn-ss-flagged' : ''}"
           data-serial="${escapeHtml(d.serial)}" data-name="${escapeHtml(d.name)}"
           title="${ssFlagged ? 'Remove from Superstaff' : 'Add to Superstaff'}">⭐</button>`
      : '';

    return `<tr>
      <td>${escapeHtml(d.name) || '&mdash;'}</td>
      <td>${escapeHtml(d.serial) || '&mdash;'}</td>
      <td>${escapeHtml(d.assetTag) || '&mdash;'}</td>
      <td>${escapeHtml(d.model) || '&mdash;'}</td>
      <td>${escapeHtml(d.statusLabel) || '&mdash;'}</td>
      <td>${d.assignedTo ? escapeHtml(d.assignedTo) : '&mdash;'}</td>
      <td>${escapeHtml(d.os) || '&mdash;'}</td>
      <td>${escapeHtml(d.lastSeen) || '&mdash;'}</td>
      <td>${onlineBadge}</td>
      <td>${actionBtn} ${wgBtn} ${ssBtn} ${ellipsis}</td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('.btn-checkout').forEach(btn => {
    btn.addEventListener('click', () => openCheckoutModal(Number(btn.dataset.id)));
  });
  tbody.querySelectorAll('.btn-checkin').forEach(btn => {
    btn.addEventListener('click', () => openCheckinModal(Number(btn.dataset.id)));
  });
  tbody.querySelectorAll('.btn-wg-flag').forEach(btn => {
    btn.addEventListener('click', () => {
      const { serial, name } = btn.dataset;
      if (isWhiteGlove(serial)) removeWhiteGloveDevice(serial);
      else openWhiteGloveNoteModal(serial, name);
    });
  });
  tbody.querySelectorAll('.btn-ss-flag').forEach(btn => {
    btn.addEventListener('click', () => {
      const { serial, name } = btn.dataset;
      if (isSuperStaff(serial)) removeSuperStaffDevice(serial);
      else openSuperStaffNoteModal(serial, name);
    });
  });
}

function renderInventoryTab() {
  renderTabTable({
    filter: d => d.canCheckout,
    page: inventoryPage,
    search: inventorySearch,
    setPage: p => { inventoryPage = p; },
    bodyId: 'inventory-body',
    countId: 'inventory-count',
    prevId: 'inventory-prev',
    nextId: 'inventory-next',
    pageInfoId: 'inventory-page-info',
  });
}

function renderDeployedTab() {
  renderTabTable({
    filter: d => d.canCheckin,
    page: deployedPage,
    search: deployedSearch,
    setPage: p => { deployedPage = p; },
    bodyId: 'deployed-body',
    countId: 'deployed-count',
    prevId: 'deployed-prev',
    nextId: 'deployed-next',
    pageInfoId: 'deployed-page-info',
  });
}

// ─── NinjaOne devices ─────────────────────────────────────────────────────────

async function loadNinjaDevices() {
  const tbody = document.getElementById('ninja-body');
  if (tbody) tbody.innerHTML = '<tr><td colspan="8">Loading…</td></tr>';

  try {
    const raw = await apiFetch('/api/ninja/devices');
    const devices = Array.isArray(raw) ? raw : (Array.isArray(raw.data) ? raw.data : []);
    _allNinjaDevices = devices;
    ninjaNameSet = new Set(devices.map(d => (d.systemName || '').toLowerCase().trim()));
    if (tbody) tbody.dataset.loaded = 'true';
    renderNinjaTable(devices);
    // Re-render Snipe table so "In Ninja?" checkmarks update
    if (snipeAssetMap !== null) loadAssets(currentPage);
    // Update dashboard now that Ninja data is available
    renderDashboardPieChart();
    renderStatCards();
    renderInventoryTab();
    renderDeployedTab();
    renderWhiteGloveSection();
    renderSuperStaffSection();
  } catch (err) {
    showTableError('ninja-body', 8, `Failed to load NinjaOne devices: ${err.message}`);
  }
}

function renderNinjaTable(devices) {
  const tbody = document.getElementById('ninja-body');
  if (!tbody) return;

  _selected.ninja.clear();
  _updateBulkBtn('ninja');

  if (devices.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8">No devices found.</td></tr>';
    return;
  }

  tbody.innerHTML = devices.map(device => {
    const name = escapeHtml(device.systemName || '');
    const serial = escapeHtml((device.system && device.system.serialNumber) || 'N/A');
    const os = escapeHtml((device.os && device.os.name) || 'N/A');

    let lastSeen = 'N/A';
    if (device.lastContact) {
      try {
        lastSeen = new Date(device.lastContact * 1000).toLocaleDateString();
      } catch (_) { /* fallback to N/A */ }
    }

    let onlineBadge;
    if (device.offline === false) {
      onlineBadge = '<span class="badge badge-online">Online</span>';
    } else if (device.offline === true) {
      onlineBadge = '<span class="badge badge-offline">Offline</span>';
    } else {
      onlineBadge = '<span class="badge badge-unknown">Unknown</span>';
    }

    const nameKey = (device.systemName || '').toLowerCase().trim();
    const foundInBoth = (snipeAssetMap !== null && snipeAssetMap.has(nameKey))
      ? '<span title="Found in Snipe-IT">✅</span>'
      : '';

    const inspectUrl = `${NINJA_URL}/#/deviceDashboard/${device.id}/overview`;
    const rawSerial = (device.system && device.system.serialNumber) || '';
    const actions = [{label: 'Inspect in Ninja', url: inspectUrl}];
    if (rawSerial && snipeAssetMap !== null && snipeAssetMap.has(nameKey)) {
      actions.push({label: 'Copy Serial', type: 'copy-serial', serial: rawSerial, deviceName: device.systemName || ''});
    }
    const ellipsis = `<button class="btn-ellipsis" data-actions='${JSON.stringify(actions)}' aria-label="More actions">⋯</button>`;

    return `<tr data-row-id="${device.id}">
      <td class="col-cb"><input type="checkbox" class="row-cb" value="${device.id}" aria-label="Select ${escapeHtml(device.systemName || '')}"></td>
      <td class="col-match">${foundInBoth}</td>
      <td>${name}</td>
      <td>${serial}</td>
      <td>${os}</td>
      <td>${escapeHtml(lastSeen)}</td>
      <td>${onlineBadge}</td>
      <td>${ellipsis}</td>
    </tr>`;
  }).join('');

  // Attach checkbox listeners
  tbody.querySelectorAll('.row-cb').forEach(cb => {
    cb.addEventListener('change', () => {
      if (cb.checked) _selected.ninja.add(cb.value);
      else _selected.ninja.delete(cb.value);
      _syncSelectAllState('ninja');
      _updateBulkBtn('ninja');
    });
  });
}

// ─── Check Out Modal ──────────────────────────────────────────────────────────

// ─── Checkout user search helpers ────────────────────────────────────────────

function _setCheckoutUserResults(items, query) {
  const list = document.getElementById('checkout-user-results');
  if (!list) return;
  list.innerHTML = '';

  if (items === null) {
    // loading state — keep hidden
    list.hidden = true;
    return;
  }

  if (items.length === 0) {
    const li = document.createElement('li');
    li.className = 'user-search-empty';
    li.textContent = query ? `No users found for "${query}"` : 'No results';
    list.appendChild(li);
    list.hidden = false;
    return;
  }

  items.forEach(u => {
    const li = document.createElement('li');
    li.textContent = u.name || u.username || String(u.id);
    li.dataset.userId = u.id;
    li.dataset.userName = u.name || u.username || String(u.id);
    li.setAttribute('role', 'option');
    li.addEventListener('mousedown', e => {
      // mousedown fires before blur so we can capture it
      e.preventDefault();
      _selectCheckoutUser(Number(u.id), li.dataset.userName);
    });
    list.appendChild(li);
  });
  list.hidden = false;
}

function _selectCheckoutUser(id, name) {
  const hiddenInput = document.getElementById('checkout-user-id');
  const searchInput = document.getElementById('checkout-user-search');
  const hint        = document.getElementById('checkout-user-hint');
  const list        = document.getElementById('checkout-user-results');

  if (hiddenInput) hiddenInput.value = id;
  if (searchInput) searchInput.value = name;
  if (hint) { hint.textContent = `✓ Selected: ${name}`; hint.className = 'user-search-hint'; }
  if (list)  list.hidden = true;
}

async function _doCheckoutUserSearch(query) {
  const q = query.trim();
  if (!q) {
    _setCheckoutUserResults([], '');
    return;
  }
  try {
    const data = await apiFetch(`/api/snipe/users?search=${encodeURIComponent(q)}&limit=25`);
    const rows = Array.isArray(data.rows) ? data.rows : (Array.isArray(data) ? data : []);
    _setCheckoutUserResults(rows, q);
  } catch (err) {
    const list = document.getElementById('checkout-user-results');
    const hint = document.getElementById('checkout-user-hint');
    if (list) list.hidden = true;
    if (hint) { hint.textContent = `Error searching users: ${err.message}`; hint.className = 'user-search-hint is-error'; }
  }
}

function openCheckoutModal(assetId) {
  const idInput    = document.getElementById('checkout-asset-id');
  const searchInput = document.getElementById('checkout-user-search');
  const hiddenInput = document.getElementById('checkout-user-id');
  const hint        = document.getElementById('checkout-user-hint');
  const list        = document.getElementById('checkout-user-results');

  if (idInput)     idInput.value     = assetId;
  if (searchInput) searchInput.value = '';
  if (hiddenInput) hiddenInput.value = '';
  if (hint)        { hint.textContent = ''; hint.className = 'user-search-hint'; }
  if (list)        list.hidden        = true;

  openModal('checkout-modal');
  if (searchInput) searchInput.focus();
}

async function submitCheckout(e) {
  e.preventDefault();
  const assetId = (document.getElementById('checkout-asset-id') || {}).value;
  const userId = (document.getElementById('checkout-user-id') || {}).value;
  const expectedCheckin = (document.getElementById('checkout-expected-checkin') || {}).value || undefined;
  const note = (document.getElementById('checkout-notes') || {}).value || '';

  if (!assetId || !userId) {
    alert('Please select a user before checking out.');
    return;
  }

  const body = {
    assigned_user: Number(userId),
    note,
    checkout_to_type: 'user',
  };
  if (expectedCheckin) body.expected_checkin = expectedCheckin;

  try {
    await apiFetch(`/api/snipe/assets/${assetId}/checkout`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    closeModal('checkout-modal');
    loadAssets(currentPage);
    loadAllSnipeAssets();
  } catch (err) {
    alert(`Checkout failed: ${err.message}`);
  }
}

// ─── Check In Modal ───────────────────────────────────────────────────────────

function openCheckinModal(assetId) {
  const idInput = document.getElementById('checkin-asset-id');
  if (idInput) idInput.value = assetId;
  openModal('checkin-modal');
}

async function submitCheckin(e) {
  e.preventDefault();
  const assetId = (document.getElementById('checkin-asset-id') || {}).value;
  const note = (document.getElementById('checkin-notes') || {}).value || '';
  const statusIdRaw = (document.getElementById('checkin-status') || {}).value;
  const statusId = statusIdRaw ? Number(statusIdRaw) : undefined;

  if (!assetId) return;

  const body = { note };
  if (statusId) body.status_id = statusId;

  try {
    await apiFetch(`/api/snipe/assets/${assetId}/checkin`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    closeModal('checkin-modal');
    loadAssets(currentPage);
    loadAllSnipeAssets();
  } catch (err) {
    alert(`Check-in failed: ${err.message}`);
  }
}

// ─── Sync button ──────────────────────────────────────────────────────────────

async function runSync() {
  const spinner = document.getElementById('spinner');
  const statusTime = document.getElementById('sync-status-time');
  const statusResult = document.getElementById('sync-status-result');
  const syncStatus = document.getElementById('sync-status');

  if (spinner) spinner.removeAttribute('hidden');
  if (syncStatus) syncStatus.className = 'sync-chip';
  if (statusResult) statusResult.textContent = '';

  try {
    const result = await apiFetch('/api/sync', { method: 'POST' });
    if (spinner) spinner.setAttribute('hidden', '');

    if (statusTime) statusTime.textContent = new Date().toLocaleTimeString();
    if (statusResult) {
      statusResult.textContent = `Created: ${result.created ?? 0}, Updated: ${result.updated ?? 0}, Skipped: ${result.skipped ?? 0}`;
    }
    if (syncStatus) syncStatus.classList.add('success');

    loadAssets(currentPage);
    loadAllSnipeAssets();
  } catch (err) {
    if (spinner) spinner.setAttribute('hidden', '');
    if (statusTime) statusTime.textContent = new Date().toLocaleTimeString();
    if (statusResult) statusResult.textContent = `Sync error: ${err.message}`;
    if (syncStatus) syncStatus.classList.add('error');
  }
}

// ─── Bulk Import ──────────────────────────────────────────────────────────────

async function runBulkImport() {
  const spinner = document.getElementById('spinner');
  const btn = document.getElementById('bulk-import-btn');

  if (spinner) spinner.removeAttribute('hidden');
  if (btn) btn.disabled = true;

  try {
    const result = await apiFetch('/api/bulk-import', { method: 'POST' });
    if (spinner) spinner.setAttribute('hidden', '');
    if (btn) btn.disabled = false;

    const msg = `Bulk Import done — Created: ${result.created ?? 0}, Already in Snipe: ${result.already_exists ?? 0}, Skipped (no SN): ${result.skipped_no_serial ?? 0}, Errors: ${result.errors?.length ?? 0}`;
    alert(msg);

    loadAssets(currentPage);
    loadAllSnipeAssets();
  } catch (err) {
    if (spinner) spinner.setAttribute('hidden', '');
    if (btn) btn.disabled = false;
    alert(`Bulk Import error: ${err.message}`);
  }
}

// ─── Auto-sync status poller ──────────────────────────────────────────────────

function startSyncStatusPoller() {
  setInterval(async () => {
    try {
      const s = await apiFetch('/api/sync/status');
      if (s.last_run && s.last_run !== _lastKnownSyncTime) {
        _lastKnownSyncTime = s.last_run;
        const statusTime = document.getElementById('sync-status-time');
        const statusResult = document.getElementById('sync-status-result');
        const syncStatus = document.getElementById('sync-status');
        if (statusTime) statusTime.textContent = new Date(s.last_run * 1000).toLocaleTimeString();
        if (statusResult && s.result) {
          statusResult.textContent = `Created: ${s.result.created ?? 0}, Updated: ${s.result.updated ?? 0}, Skipped: ${s.result.skipped ?? 0} (auto)`;
        }
        if (syncStatus) { syncStatus.className = 'sync-chip success'; }
        loadAssets(currentPage);
        loadAllSnipeAssets();
      }
    } catch (_) { /* non-fatal */ }
  }, 60_000);
}

// ─── Copy Serial to Snipe-IT ──────────────────────────────────────────────────

async function copySerialToSnipe({serial, deviceName}) {
  const snipeId = snipeAssetMap && snipeAssetMap.get((deviceName || '').toLowerCase().trim());
  if (!snipeId) {
    alert('Could not find matching Snipe-IT asset.');
    return;
  }
  try {
    await apiFetch(`/api/snipe/assets/${snipeId}`, {
      method: 'PATCH',
      body: JSON.stringify({serial}),
    });
    alert(`Serial "${serial}" saved to Snipe-IT asset.`);
    loadAssets(currentPage);
  } catch (err) {
    alert(`Failed to update serial: ${err.message}`);
  }
}

// ─── Theme toggle ─────────────────────────────────────────────────────────────

function initThemeToggle() {
  const btn = document.getElementById('theme-toggle');
  const icon = document.getElementById('theme-icon');
  if (!btn || !icon) return;

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    icon.textContent = theme === 'dark' ? '☀️' : '🌙';
    localStorage.setItem('theme', theme);
  }

  // Sync icon to current theme (already applied by inline <head> script)
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(current);

  btn.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });
}

// ─── Hamburger menu ───────────────────────────────────────────────────────────

function initHamburgerMenu() {
  const btn = document.getElementById('hamburger-btn');
  const menu = document.getElementById('hamburger-menu');
  if (!btn || !menu) return;

  btn.addEventListener('click', e => {
    e.stopPropagation();
    const open = !menu.hasAttribute('hidden');
    if (open) {
      menu.setAttribute('hidden', '');
      btn.setAttribute('aria-expanded', 'false');
    } else {
      menu.removeAttribute('hidden');
      btn.setAttribute('aria-expanded', 'true');
    }
  });

  document.addEventListener('click', () => {
    menu.setAttribute('hidden', '');
    btn.setAttribute('aria-expanded', 'false');
  });

  const transferItem = document.getElementById('menu-transfer');
  if (transferItem) transferItem.addEventListener('click', openTransferModal);
}


// ─── Transfer Device Modal ────────────────────────────────────────────────────

function openTransferModal() {
  const sourceList = document.getElementById('transfer-source-list');
  const targetList = document.getElementById('transfer-target-list');
  if (sourceList) sourceList.innerHTML = '';
  if (targetList) targetList.innerHTML = '';

  if (_allSnipeAssets) {
    _allSnipeAssets.forEach(asset => {
      const label = `${asset.name || ''}${asset.serial ? ' — ' + asset.serial : ''}`;
      [sourceList, targetList].forEach(dl => {
        if (!dl) return;
        const opt = document.createElement('option');
        opt.value = label;
        opt.dataset.id = asset.id;
        dl.appendChild(opt);
      });
    });
  }

  ['transfer-source-input', 'transfer-target-input'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  ['transfer-source-id', 'transfer-target-id'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const status = document.getElementById('transfer-status');
  if (status) { status.setAttribute('hidden', ''); status.textContent = ''; }

  openModal('transfer-modal');
}

async function submitTransfer(e) {
  e.preventDefault();

  function resolveId(inputId, listId, hiddenId) {
    const input = document.getElementById(inputId);
    const list = document.getElementById(listId);
    const hidden = document.getElementById(hiddenId);
    if (!input || !list || !hidden) return null;
    const val = input.value;
    const opt = [...list.options].find(o => o.value === val);
    if (opt) { hidden.value = opt.dataset.id; return opt.dataset.id; }
    if (_allSnipeAssets && val) {
      const lower = val.toLowerCase();
      const match = _allSnipeAssets.find(a =>
        (a.name || '').toLowerCase().includes(lower) ||
        (a.serial || '').toLowerCase().includes(lower)
      );
      if (match) { hidden.value = match.id; return String(match.id); }
    }
    return hidden.value || null;
  }

  const sourceId = resolveId('transfer-source-input', 'transfer-source-list', 'transfer-source-id');
  const targetId = resolveId('transfer-target-input', 'transfer-target-list', 'transfer-target-id');

  if (!sourceId || !targetId) {
    alert('Please select both a source and target device.');
    return;
  }
  if (sourceId === targetId) {
    alert('Source and target must be different devices.');
    return;
  }

  const status = document.getElementById('transfer-status');
  if (status) {
    status.removeAttribute('hidden');
    status.textContent = 'Transferring... this may take a moment.';
    status.className = 'transfer-status transfer-status--working';
  }

  try {
    const result = await apiFetch('/api/snipe/transfer', {
      method: 'POST',
      body: JSON.stringify({ source_asset_id: Number(sourceId), target_asset_id: Number(targetId) }),
    });
    if (status) {
      const msg = `Done! Transferred to ${result.user_name || 'user'}. Licenses moved: ${result.licenses_transferred ?? 0}.`;
      status.textContent = msg;
      status.className = 'transfer-status transfer-status--success';
    }
    loadAllSnipeAssets();
  } catch (err) {
    if (status) {
      status.textContent = `Transfer failed: ${err.message}`;
      status.className = 'transfer-status transfer-status--error';
    }
  }
}

// ─── Bulk actions ─────────────────────────────────────────────────────────────

// Add entries here to populate each tab's Bulk Actions dropdown.
const _bulkActions = {
  inventory: [
    // { label: 'Example Action', action: 'example' },
  ],
  ninja: [
    { label: 'Add to Snipe-IT', action: 'add-to-snipe' },
  ],
};

function handleBulkAction(tab, action) {
  const ids = [..._selected[tab]];

  if (tab === 'ninja' && action === 'add-to-snipe') {
    const btn = document.getElementById('bulk-btn-ninja');
    if (btn) { btn.disabled = true; btn.textContent = 'Working…'; }

    apiFetch('/api/ninja/bulk-add-to-snipe', {
      method: 'POST',
      body: JSON.stringify({ device_ids: ids }),
    }).then(result => {
      const parts = [
        `Created: ${result.created ?? 0}`,
        `Already in Snipe: ${result.already_exists ?? 0}`,
        `Skipped (no serial): ${result.skipped_no_serial ?? 0}`,
      ];
      if ((result.errors || []).length > 0) {
        parts.push(`Errors: ${result.errors.length}`);
        result.errors.forEach(e => parts.push(`  • ${e.device}: ${e.error}`));
      }
      alert(parts.join('\n'));
      loadAssets(currentPage);
      loadNinjaDevices();
    }).catch(err => {
      alert(`Bulk add failed: ${err.message}`);
    }).finally(() => {
      _selected.ninja.clear();
      _updateBulkBtn('ninja');
    });
    return;
  }

  void ids; void action;
}

function _updateBulkBtn(tab) {
  const btn = document.getElementById(`bulk-btn-${tab}`);
  if (!btn) return;
  const count = _selected[tab].size;
  btn.textContent = count > 0 ? `Bulk Actions (${count})` : 'Bulk Actions';
  btn.disabled = count === 0;
}

function _syncSelectAllState(tab) {
  const tbodyId = tab === 'inventory' ? 'assets-body' : 'ninja-body';
  const tbody = document.getElementById(tbodyId);
  const selectAll = document.getElementById(`select-all-${tab}`);
  if (!tbody || !selectAll) return;
  const allBoxes = [...tbody.querySelectorAll('.row-cb')];
  const checkedCount = allBoxes.filter(cb => cb.checked).length;
  selectAll.checked = allBoxes.length > 0 && checkedCount === allBoxes.length;
  selectAll.indeterminate = checkedCount > 0 && checkedCount < allBoxes.length;
}

function initBulkActions() {
  // Wire up select-all checkboxes
  ['inventory', 'ninja'].forEach(tab => {
    const selectAll = document.getElementById(`select-all-${tab}`);
    const tbodyId = tab === 'inventory' ? 'assets-body' : 'ninja-body';
    if (selectAll) {
      selectAll.addEventListener('change', () => {
        const tbody = document.getElementById(tbodyId);
        if (!tbody) return;
        tbody.querySelectorAll('.row-cb').forEach(cb => {
          cb.checked = selectAll.checked;
          if (cb.checked) _selected[tab].add(cb.value);
          else _selected[tab].delete(cb.value);
        });
        _updateBulkBtn(tab);
      });
    }

    // Populate and wire up the dropdown
    const btn = document.getElementById(`bulk-btn-${tab}`);
    const menu = document.getElementById(`bulk-menu-${tab}`);
    if (!btn || !menu) return;

    (_bulkActions[tab] || []).forEach(item => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'bulk-menu__item';
      el.textContent = item.label;
      el.addEventListener('click', () => {
        menu.setAttribute('hidden', '');
        handleBulkAction(tab, item.action);
      });
      menu.appendChild(el);
    });

    btn.addEventListener('click', e => {
      e.stopPropagation();
      const isOpen = !menu.hasAttribute('hidden');
      // Close all bulk menus first
      document.querySelectorAll('.bulk-menu').forEach(m => m.setAttribute('hidden', ''));
      if (!isOpen) menu.removeAttribute('hidden');
    });
  });

  // Close bulk menus on outside click
  document.addEventListener('click', () => {
    document.querySelectorAll('.bulk-menu').forEach(m => m.setAttribute('hidden', ''));
  });
}

// ─── Ellipsis action menu ─────────────────────────────────────────────────────

let _activeMenu = null;

function closeActiveMenu() {
  if (_activeMenu) {
    _activeMenu.remove();
    _activeMenu = null;
  }
}

function initEllipsisMenus() {
  document.addEventListener('click', e => {
    const btn = e.target.closest('.btn-ellipsis');
    if (btn) {
      e.stopPropagation();
      if (_activeMenu && _activeMenu._trigger === btn) {
        closeActiveMenu();
        return;
      }
      closeActiveMenu();

      const actions = JSON.parse(btn.dataset.actions || '[]');
      const menu = document.createElement('div');
      menu.className = 'action-menu';
      menu._trigger = btn;

      actions.forEach(action => {
        let item;
        if (action.url) {
          item = document.createElement('a');
          item.href = action.url;
          item.target = '_blank';
          item.rel = 'noopener noreferrer';
          item.addEventListener('click', closeActiveMenu);
        } else {
          item = document.createElement('button');
          item.type = 'button';
          item.addEventListener('click', () => {
            closeActiveMenu();
            if (action.type === 'copy-serial') copySerialToSnipe(action);
            else if (action.type === 'white-glove') {
              if (action.flagged) removeWhiteGloveDevice(action.serial);
              else openWhiteGloveNoteModal(action.serial, action.name);
            }
          });
        }
        item.className = 'action-menu__item';
        item.textContent = action.label;
        menu.appendChild(item);
      });

      const rect = btn.getBoundingClientRect();
      menu.style.position = 'absolute';
      menu.style.top = `${rect.bottom + window.scrollY + 4}px`;
      menu.style.left = `${rect.left + window.scrollX}px`;
      document.body.appendChild(menu);
      _activeMenu = menu;
      return;
    }
    closeActiveMenu();
  });
}

// ─── Tabs ─────────────────────────────────────────────────────────────────────

function initTabs() {
  const tabs = ['dashboard', 'local-inventory', 'deployed', 'comin-back', 'inventory', 'ninja'];
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => activateTab(btn.dataset.tab));
  });
  // Keyboard cycling: ArrowRight / ArrowLeft on tab bar
  document.querySelector('.tab-bar').addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const active = document.querySelector('.tab-btn--active');
    const idx = tabs.indexOf(active.dataset.tab);
    const next = e.key === 'ArrowRight'
      ? tabs[(idx + 1) % tabs.length]
      : tabs[(idx - 1 + tabs.length) % tabs.length];
    activateTab(next);
    document.getElementById(`tab-btn-${next}`).focus();
  });
}

function activateTab(target) {
  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.toggle('tab-btn--active', b.dataset.tab === target);
    b.setAttribute('aria-selected', b.dataset.tab === target ? 'true' : 'false');
  });
  document.querySelectorAll('.tab-panel').forEach(panel => {
    const panelTab = panel.id.replace('tab-', '');
    panelTab === target
      ? panel.removeAttribute('hidden')
      : panel.setAttribute('hidden', '');
  });
  if (target === 'inventory') { currentPage = 1; loadAssets(1); }
  else if (target === 'ninja') { loadNinjaDevices(); }
  else if (target === 'dashboard') { renderDashboardPieChart(); }
}

// ─── Event listeners setup ────────────────────────────────────────────────────

function initEventListeners() {
  // Search input — debounced
  const searchInput = document.getElementById('asset-search');
  if (searchInput) {
    searchInput.addEventListener('keyup', debounce(() => {
      currentPage = 1;
      loadAssets(1);
    }, 400));
  }

  // Status filter
  const statusFilter = document.getElementById('status-filter');
  if (statusFilter) {
    statusFilter.addEventListener('change', () => {
      currentPage = 1;
      loadAssets(1);
    });
  }

  // Checkout user search — live API search with debounce
  const checkoutUserSearch = document.getElementById('checkout-user-search');
  if (checkoutUserSearch) {
    checkoutUserSearch.addEventListener('input', () => {
      // Clear selection when user edits the field again
      const hidden = document.getElementById('checkout-user-id');
      const hint   = document.getElementById('checkout-user-hint');
      if (hidden) hidden.value = '';
      if (hint)   { hint.textContent = ''; hint.className = 'user-search-hint'; }

      clearTimeout(_checkoutSearchTimer);
      _checkoutSearchTimer = setTimeout(() => _doCheckoutUserSearch(checkoutUserSearch.value), 300);
    });

    // Hide results on blur (small delay lets mousedown on li fire first)
    checkoutUserSearch.addEventListener('blur', () => {
      setTimeout(() => {
        const list = document.getElementById('checkout-user-results');
        if (list) list.hidden = true;
      }, 150);
    });

    // Re-show results on focus if there is text but no selection
    checkoutUserSearch.addEventListener('focus', () => {
      const hidden = document.getElementById('checkout-user-id');
      if (checkoutUserSearch.value && !hidden?.value) {
        _doCheckoutUserSearch(checkoutUserSearch.value);
      }
    });
  }

  // Checkout form submit
  const checkoutForm = document.getElementById('checkout-form');
  if (checkoutForm) checkoutForm.addEventListener('submit', submitCheckout);

  // Checkin form submit
  const checkinForm = document.getElementById('checkin-form');
  if (checkinForm) checkinForm.addEventListener('submit', submitCheckin);

  // Pagination prev/next (static buttons in HTML)
  const prevBtn = document.getElementById('assets-prev');
  if (prevBtn) prevBtn.addEventListener('click', () => {
    if (currentPage > 1) loadAssets(currentPage - 1);
  });
  const nextBtn = document.getElementById('assets-next');
  if (nextBtn) nextBtn.addEventListener('click', () => {
    loadAssets(currentPage + 1);
  });

  // All data-dismiss buttons (modal close / cancel buttons)
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-dismiss]');
    if (btn) closeModal(btn.dataset.dismiss);
  });

  // Backdrop click → close all modals
  const backdrop = document.getElementById('modal-backdrop');
  if (backdrop) backdrop.addEventListener('click', closeAllModals);

  // Sync button
  const syncBtn = document.getElementById('sync-btn');
  if (syncBtn) syncBtn.addEventListener('click', runSync);

  // Bulk Import button
  const bulkImportBtn = document.getElementById('bulk-import-btn');
  if (bulkImportBtn) bulkImportBtn.addEventListener('click', runBulkImport);

  // Inventory tab search + pagination
  const invSearch = document.getElementById('inventory-search');
  if (invSearch) {
    invSearch.addEventListener('input', debounce(() => {
      inventorySearch = invSearch.value;
      inventoryPage = 1;
      renderInventoryTab();
    }, 300));
  }
  const invPrev = document.getElementById('inventory-prev');
  if (invPrev) invPrev.addEventListener('click', () => {
    if (inventoryPage > 1) { inventoryPage--; renderInventoryTab(); }
  });
  const invNext = document.getElementById('inventory-next');
  if (invNext) invNext.addEventListener('click', () => {
    inventoryPage++;
    renderInventoryTab();
  });

  // Deployed tab search + pagination
  const depSearch = document.getElementById('deployed-search');
  if (depSearch) {
    depSearch.addEventListener('input', debounce(() => {
      deployedSearch = depSearch.value;
      deployedPage = 1;
      renderDeployedTab();
    }, 300));
  }
  const depPrev = document.getElementById('deployed-prev');
  if (depPrev) depPrev.addEventListener('click', () => {
    if (deployedPage > 1) { deployedPage--; renderDeployedTab(); }
  });
  const depNext = document.getElementById('deployed-next');
  if (depNext) depNext.addEventListener('click', () => {
    deployedPage++;
    renderDeployedTab();
  });

  // Transfer form
  const transferForm = document.getElementById('transfer-form');
  if (transferForm) transferForm.addEventListener('submit', submitTransfer);

  // Stat card clicks → navigate to tab
  document.querySelectorAll('.stat-card[data-tab]').forEach(card => {
    card.addEventListener('click', () => activateTab(card.dataset.tab));
  });

  // Red Alert autocomplete search
  const wgInput = document.getElementById('wg-search-input');
  if (wgInput) {
    wgInput.addEventListener('input', debounce(() => renderWgAutocomplete(wgInput.value.trim()), 200));
    wgInput.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        document.getElementById('wg-autocomplete')?.setAttribute('hidden', '');
        wgInput.value = '';
      }
    });
  }

  // Close autocomplete when clicking outside the search wrapper
  document.addEventListener('click', e => {
    if (!e.target.closest('.wg-search-wrapper')) {
      document.getElementById('wg-autocomplete')?.setAttribute('hidden', '');
    }
  });

  // Red Alert note modal buttons
  const wgNoteConfirm = document.getElementById('wg-note-confirm');
  if (wgNoteConfirm) {
    wgNoteConfirm.addEventListener('click', () => {
      const note = (document.getElementById('wg-note-input') || {}).value?.trim() || '';
      addWhiteGloveDevice(_wgPendingSerial, _wgPendingName, note);
      closeModal('wg-note-modal');
    });
  }
  const wgNoteInput = document.getElementById('wg-note-input');
  if (wgNoteInput) {
    wgNoteInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') document.getElementById('wg-note-confirm')?.click();
    });
  }

  // Superstaff autocomplete search
  const ssInput = document.getElementById('ss-search-input');
  if (ssInput) {
    ssInput.addEventListener('input', debounce(() => renderSsAutocomplete(ssInput.value.trim()), 200));
    ssInput.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        document.getElementById('ss-autocomplete')?.setAttribute('hidden', '');
        ssInput.value = '';
      }
    });
  }

  document.addEventListener('click', e => {
    if (!e.target.closest('.wg-search-wrapper')) {
      document.getElementById('ss-autocomplete')?.setAttribute('hidden', '');
    }
  });

  // Superstaff note modal buttons
  const ssNoteConfirm = document.getElementById('ss-note-confirm');
  if (ssNoteConfirm) {
    ssNoteConfirm.addEventListener('click', () => {
      const note = (document.getElementById('ss-note-input') || {}).value?.trim() || '';
      addSuperStaffDevice(_ssPendingSerial, _ssPendingName, note);
      closeModal('ss-note-modal');
    });
  }
  const ssNoteInput = document.getElementById('ss-note-input');
  if (ssNoteInput) {
    ssNoteInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') document.getElementById('ss-note-confirm')?.click();
    });
  }
}

// ─── Init ─────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
  loadWhiteGloveDevices();
  renderWhiteGloveSection();
  loadSuperStaffDevices();
  renderSuperStaffSection();
  initEventListeners();
  initEllipsisMenus();
  initBulkActions();
  initThemeToggle();
  initHamburgerMenu();
  initWhiteGloveCollapse();
  initSuperStaffCollapse();
  initTabs();
  activateTab('dashboard');

  // Fetch config (base URLs) before loading data
  try {
    const cfg = await apiFetch('/api/config');
    SNIPE_URL = cfg.snipe_url || '';
    NINJA_URL = cfg.ninja_url || '';
  } catch (_) { /* non-fatal — inspect links just won't work */ }

  // Load swim lane data (also feeds Inventory cross-reference)
  loadAllSnipeAssets();
  // Load Ninja devices (also feeds swim lanes once available)
  loadNinjaDevices();
  startSyncStatusPoller();
});
