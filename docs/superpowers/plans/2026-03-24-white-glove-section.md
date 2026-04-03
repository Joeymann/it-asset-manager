# White Glove Section Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "White Glove" section to the Dashboard tab that lets users flag devices needing special attention, with add/remove capability and optional notes, persisted in `localStorage`.

**Architecture:** Purely client-side feature — no backend changes. A new collapsible section is inserted between the pie chart and "All Devices" on the dashboard. A search-to-add autocomplete lets users find devices from the unified inventory. Each flagged device stores `{ serial, name, note, addedAt }` in `localStorage`. The dashboard table also gains a ☆/★ WG toggle button per row. Live status (Deployed/Available) is cross-referenced at render time from `buildUnifiedInventory()`.

**Tech Stack:** Vanilla JS, localStorage, existing CSS design tokens, Flask/Jinja2 (HTML templates only)

---

## File Map

| File | Change | Responsibility |
|------|--------|----------------|
| `templates/index.html` | Modify | White Glove section HTML + note modal |
| `static/app.js` | Modify | WG state, functions, event listeners, init |
| `static/style.css` | Modify | WG-specific CSS classes |

---

### Task 1: Add White Glove HTML to Dashboard

**Files:**
- Modify: `templates/index.html` (between pie chart block and "All Devices" collapsible)

- [x] **Step 1: Insert White Glove collapsible section**

  Add after the `.dashboard-summary` div (line ~103) and before `<!-- Collapsible device list -->`:

  ```html
  <!-- White Glove Section -->
  <div class="collapsible-header wg-collapsible-header">
    <button id="wg-collapse-btn" class="btn-collapse" type="button" aria-expanded="false" aria-controls="wg-collapsible">
      <span class="collapse-chevron">&#9654;</span>
      <span>White Glove</span>
      <span id="wg-count" class="collapse-count"></span>
    </button>
    <div class="wg-search-wrapper">
      <input type="text" id="wg-search-input" class="input input--search" placeholder="Search to add device..." autocomplete="off">
      <div id="wg-autocomplete" class="wg-autocomplete-dropdown" hidden></div>
    </div>
  </div>
  <div id="wg-collapsible" hidden>
    <div id="wg-empty" class="wg-empty-state">No devices flagged for White Glove.</div>
    <div id="wg-table-wrapper" class="table-wrapper" hidden>
      <table class="data-table" aria-label="White Glove devices">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Serial</th>
            <th scope="col">Status</th>
            <th scope="col">Note</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody id="wg-tbody"></tbody>
      </table>
    </div>
  </div>
  ```

- [x] **Step 2: Add White Glove note modal**

  Add before `<!-- MODAL BACKDROP -->`:

  ```html
  <!-- WHITE GLOVE NOTE MODAL -->
  <div
    id="wg-note-modal"
    class="modal"
    role="dialog"
    aria-modal="true"
    aria-labelledby="wg-note-modal-title"
    hidden
  >
    <div class="modal__dialog">
      <div class="modal__header">
        <h2 id="wg-note-modal-title" class="modal__title">Add to White Glove</h2>
        <button class="modal__close btn btn-icon" type="button" data-dismiss="wg-note-modal" aria-label="Close">&times;</button>
      </div>
      <div class="modal__body">
        <p id="wg-note-device-name" class="wg-note-device-name"></p>
        <div class="form-group">
          <label for="wg-note-input" class="form-label">Note (optional)</label>
          <input type="text" id="wg-note-input" class="input" placeholder="e.g. New hire, screen cracked...">
        </div>
      </div>
      <div class="modal__footer">
        <button id="wg-note-confirm" type="button" class="btn btn-primary">Add to White Glove</button>
        <button id="wg-note-cancel" type="button" class="btn btn-secondary" data-dismiss="wg-note-modal">Cancel</button>
      </div>
    </div>
  </div>
  ```

- [x] **Step 3: Verify HTML renders**

  Open app in browser (`python app.py` → `http://127.0.0.1:5000`). Confirm:
  - White Glove header visible above "All Devices" on Dashboard tab
  - Search input visible on the right of the header
  - Clicking the header button toggles the section open/closed

---

### Task 2: Add CSS for White Glove Components

**Files:**
- Modify: `static/style.css` (add before `/* ─── Responsive */` at end of file)

- [x] **Step 1: Add all White Glove styles**

  ```css
  /* ─── White Glove ────────────────────────────────────────────── */

  .wg-collapsible-header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }
  .wg-collapsible-header .btn-collapse { flex: 1; }

  .wg-search-wrapper { position: relative; flex-shrink: 0; }
  .wg-search-wrapper .input--search {
    width: 220px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    padding: 0.45rem 0.85rem;
    font-size: 0.875rem;
    color: var(--text-primary);
    background: var(--surface);
    outline: none;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  .wg-search-wrapper .input--search:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px rgba(37,64,143,0.2);
  }

  .wg-autocomplete-dropdown {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    width: 300px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-md);
    z-index: 160;
    max-height: 260px;
    overflow-y: auto;
  }
  .wg-autocomplete-dropdown[hidden] { display: none; }

  .wg-autocomplete-item {
    padding: 0.55rem 1rem;
    cursor: pointer;
    font-size: 0.875rem;
    border-bottom: 1px solid var(--border);
    transition: background 0.1s;
  }
  .wg-autocomplete-item:last-child { border-bottom: none; }
  .wg-autocomplete-item:hover { background: var(--bg); }
  .wg-autocomplete-item strong { color: var(--text-primary); }

  .wg-empty-state {
    padding: 1rem 0.85rem;
    color: var(--text-secondary);
    font-size: 0.875rem;
  }

  .btn-wg-remove {
    background: none;
    border: 1px solid var(--danger);
    color: var(--danger);
    border-radius: var(--radius-sm);
    padding: 0.25rem 0.65rem;
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.15s;
    white-space: nowrap;
  }
  .btn-wg-remove:hover { background: #fdf2f6; }

  .btn-wg-flag {
    background: none;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 0.25rem 0.65rem;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--text-secondary);
    cursor: pointer;
    transition: border-color 0.15s, color 0.15s, background 0.15s;
    white-space: nowrap;
  }
  .btn-wg-flag:hover { border-color: var(--warning); color: #7a5c00; }
  .btn-wg-flag.btn-wg-flagged {
    border-color: var(--warning);
    color: #7a5c00;
    background: #fffbea;
  }

  .badge-deployed { background: #fffbcc; color: #7a5c00; }
  .badge-available { background: #dcf5e0; color: #1e6a2e; }

  .wg-note-device-name {
    font-weight: 600;
    font-size: 0.95rem;
    color: var(--text-primary);
    margin-bottom: 1rem;
  }
  ```

- [x] **Step 2: Verify styles**

  In browser: open White Glove section, confirm search input is styled consistently with rest of app. No layout breakage.

---

### Task 3: Add White Glove JS State and Core Functions

**Files:**
- Modify: `static/app.js`

- [x] **Step 1: Add state variables** (after `let _dashboardPieChart = null;`)

  ```javascript
  let _whiteGloveDevices = []; // { serial, name, note, addedAt }
  let _wgPendingSerial = null;
  let _wgPendingName = null;
  ```

- [x] **Step 2: Add localStorage helpers and predicate**

  ```javascript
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
  ```

- [x] **Step 3: Add add/remove functions**

  ```javascript
  function addWhiteGloveDevice(serial, name, note) {
    if (!serial || isWhiteGlove(serial)) return;
    _whiteGloveDevices.push({ serial: serial.toLowerCase(), name, note: note || '', addedAt: Date.now() });
    saveWhiteGloveDevices();
    renderWhiteGloveSection();
    renderDashboardTable();
  }

  function removeWhiteGloveDevice(serial) {
    _whiteGloveDevices = _whiteGloveDevices.filter(d => d.serial !== serial.toLowerCase());
    saveWhiteGloveDevices();
    renderWhiteGloveSection();
    renderDashboardTable();
  }
  ```

- [x] **Step 4: Add section renderer**

  ```javascript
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
  ```

- [x] **Step 5: Add note modal opener**

  ```javascript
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
  ```

- [x] **Step 6: Add autocomplete renderer**

  ```javascript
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
  ```

- [x] **Step 7: Add collapse initializer**

  ```javascript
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
  ```

---

### Task 4: Wire Up Event Listeners and Modify Dashboard Table

**Files:**
- Modify: `static/app.js`

- [x] **Step 1: Add WG flag button to `renderDashboardTable()`**

  In the `tbody.innerHTML = pageRows.map(d => {` block inside `renderDashboardTable` (NOT `renderTabTable`), add before the `return` template literal:

  ```javascript
  const wgFlagged = isWhiteGlove(d.serial);
  const wgBtn = d.serial
    ? `<button class="btn-wg-flag${wgFlagged ? ' btn-wg-flagged' : ''}"
         data-serial="${escapeHtml(d.serial)}" data-name="${escapeHtml(d.name)}"
         title="${wgFlagged ? 'Remove from White Glove' : 'Add to White Glove'}">${wgFlagged ? '★ WG' : '☆ WG'}</button>`
    : '';
  ```

  Update the actions cell to include `${wgBtn}`:
  ```html
  <td>${actionBtn} ${wgBtn} ${ellipsis}</td>
  ```

  Add event listener after the existing `btn-checkin` loop:
  ```javascript
  tbody.querySelectorAll('.btn-wg-flag').forEach(btn => {
    btn.addEventListener('click', () => {
      const { serial, name } = btn.dataset;
      if (isWhiteGlove(serial)) removeWhiteGloveDevice(serial);
      else openWhiteGloveNoteModal(serial, name);
    });
  });
  ```

- [x] **Step 2: Add WG event listeners to `initEventListeners()`**

  Before the closing `}` of `initEventListeners()`:

  ```javascript
  // White Glove autocomplete search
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

  document.addEventListener('click', e => {
    if (!e.target.closest('.wg-search-wrapper')) {
      document.getElementById('wg-autocomplete')?.setAttribute('hidden', '');
    }
  });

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
  ```

- [x] **Step 3: Add `renderWhiteGloveSection()` to data-load callbacks**

  In `loadAllSnipeAssets()`, after `renderDeployedTab()`:
  ```javascript
  renderWhiteGloveSection();
  ```

  In `loadNinjaDevices()`, after `renderDeployedTab()`:
  ```javascript
  renderWhiteGloveSection();
  ```

- [x] **Step 4: Update `DOMContentLoaded` init**

  ```javascript
  loadWhiteGloveDevices();
  renderWhiteGloveSection();
  initEventListeners();
  // ...existing inits...
  initDashboardCollapse();
  initWhiteGloveCollapse();
  ```

---

### Task 5: End-to-End Verification

**Files:** None (testing only)

- [x] **Step 1: Start app and open Dashboard**

  ```bash
  python app.py
  ```
  Navigate to `http://127.0.0.1:5000` → Dashboard tab.

- [x] **Step 2: Test add via search**

  1. Type 2+ characters in the "Search to add device..." input
  2. Autocomplete dropdown appears with matching devices
  3. Click a result → note modal opens with device name shown
  4. Type a note (or leave blank) → click "Add to White Glove"
  5. Device appears in White Glove table with correct status badge

- [x] **Step 3: Test add via table button**

  1. Expand "All Devices" section
  2. Find a device → click "☆ WG" → note modal opens → confirm
  3. Button changes to "★ WG" (amber background)
  4. Device appears in White Glove section

- [x] **Step 4: Test remove**

  1. Click "Remove" in White Glove table → row disappears
  2. Corresponding "★ WG" in dashboard table reverts to "☆ WG"

- [x] **Step 5: Test persistence**

  1. Add a device, then refresh the page
  2. White Glove list is still populated

- [x] **Step 6: Test toggle**

  1. Click "White Glove" header button → section collapses
  2. Click again → section expands with data intact

---

## Notes

- No backend changes required — purely client-side
- The `isWhiteGlove()` check in `renderDashboardTable` runs per-row on every render; acceptable for typical inventory sizes (<5000 devices)
- Live status in WG table reflects current Snipe-IT assignment — will say "Unknown" if data hasn't loaded yet
- The WG flag button is only added in `renderDashboardTable()`, NOT in `renderTabTable()` (used by Inventory/Deployed tabs), to keep those tabs focused
