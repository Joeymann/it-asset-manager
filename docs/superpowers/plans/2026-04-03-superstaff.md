# Superstaff Queue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Superstaff device queue that mirrors Red Alert — a dashboard collapsible section plus a ⭐ toggle button in inventory rows.

**Architecture:** Pure client-side, localStorage-backed. All Superstaff functions are a direct parallel of the existing Red Alert (`whiteGlove`) functions. No backend changes. Three files are touched: `style.css` (new button styles), `templates/index.html` (dashboard section + modal), `static/app.js` (all logic + init wiring).

**Tech Stack:** Vanilla JS, HTML, CSS. No build step. No test framework in repo — verify by loading the app in a browser.

---

## File Map

| File | Change |
|---|---|
| `static/style.css` | Add `.btn-ss-flag` / `.btn-ss-flagged` rules after existing Red Alert button styles (line ~1097) |
| `templates/index.html` | Add Superstaff collapsible section after Red Alert section (line ~134); add `ss-note-modal` before the modal backdrop (line ~491) |
| `static/app.js` | Add `_superStaffDevices` state var + all SS functions after Red Alert block; add `ssBtn` to inventory row template; wire up init + event listeners in `initEventListeners()` and `DOMContentLoaded` |

---

### Task 1: Add CSS for Superstaff button

**Files:**
- Modify: `static/style.css` after line 1097

- [ ] **Step 1: Add `.btn-ss-flag` and `.btn-ss-flagged` rules**

In `static/style.css`, after the line:
```css
.btn-wg-flag.btn-wg-flagged { background: #fde8ef; }
```

Add:
```css
/* Superstaff (⭐) flag button in table rows */
.btn-ss-flag {
  background: #ffffff;
  border: 1.5px solid #b8860b;
  border-radius: var(--radius-sm);
  padding: 0.25rem 0.5rem;
  font-size: 0.85rem;
  line-height: 1;
  cursor: pointer;
  transition: background 0.15s, box-shadow 0.15s;
  white-space: nowrap;
}
.btn-ss-flag:hover { box-shadow: 0 0 0 2px rgba(184,134,11,0.22); }
.btn-ss-flag.btn-ss-flagged { background: #fef9e7; }
```

- [ ] **Step 2: Verify**

Open `http://127.0.0.1:5000` in a browser. No visual change yet — just confirm no CSS errors in DevTools console.

- [ ] **Step 3: Commit**

```bash
git add static/style.css
git commit -m "feat: add btn-ss-flag CSS for Superstaff button"
```

---

### Task 2: Add Superstaff HTML section and note modal

**Files:**
- Modify: `templates/index.html`

- [ ] **Step 1: Add Superstaff collapsible section to dashboard**

In `templates/index.html`, after the closing `</div>` of the Red Alert collapsible (the line `</div>` that ends `id="wg-collapsible"`, around line 134):

```html
      <!-- Superstaff Section -->
      <div class="collapsible-header wg-collapsible-header">
        <button id="ss-collapse-btn" class="btn-collapse" type="button" aria-expanded="false" aria-controls="ss-collapsible">
          <span class="collapse-chevron">&#9654;</span>
          <span>Superstaff</span>
          <span id="ss-count" class="collapse-count"></span>
        </button>
        <div class="wg-search-wrapper">
          <input type="text" id="ss-search-input" class="input input--search" placeholder="Search to add device..." autocomplete="off">
          <div id="ss-autocomplete" class="wg-autocomplete-dropdown" hidden></div>
        </div>
      </div>
      <div id="ss-collapsible" hidden>
        <div id="ss-empty" class="wg-empty-state">No devices in Superstaff queue.</div>
        <div id="ss-table-wrapper" class="table-wrapper" hidden>
          <table class="data-table" aria-label="Superstaff devices">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Serial</th>
                <th scope="col">Status</th>
                <th scope="col">Note</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody id="ss-tbody"></tbody>
          </table>
        </div>
      </div>
```

- [ ] **Step 2: Add Superstaff note modal**

In `templates/index.html`, after the closing `</div>` of the `wg-note-modal` (around line 489), before `<!-- MODAL BACKDROP -->`:

```html
  <!-- SUPERSTAFF NOTE MODAL -->
  <div
    id="ss-note-modal"
    class="modal"
    role="dialog"
    aria-modal="true"
    aria-labelledby="ss-note-modal-title"
    hidden
  >
    <div class="modal__dialog">
      <div class="modal__header">
        <h2 id="ss-note-modal-title" class="modal__title">Add to Superstaff</h2>
        <button class="modal__close btn btn-icon" type="button" data-dismiss="ss-note-modal" aria-label="Close">&times;</button>
      </div>
      <div class="modal__body">
        <p id="ss-note-device-name" class="wg-note-device-name"></p>
        <div class="form-group">
          <label for="ss-note-input" class="form-label">Note (optional)</label>
          <input type="text" id="ss-note-input" class="input" placeholder="e.g. VIP user, executive laptop...">
        </div>
      </div>
      <div class="modal__footer">
        <button id="ss-note-confirm" type="button" class="btn btn-primary">Add to Superstaff</button>
        <button id="ss-note-cancel" type="button" class="btn btn-secondary" data-dismiss="ss-note-modal">Cancel</button>
      </div>
    </div>
  </div>
```

- [ ] **Step 3: Verify**

Reload the app. The Superstaff collapsible section should appear below Red Alert on the dashboard. Clicking the collapse button should expand/contract it (JS not wired yet, so the chevron won't animate — that's expected).

- [ ] **Step 4: Commit**

```bash
git add templates/index.html
git commit -m "feat: add Superstaff dashboard section and note modal HTML"
```

---

### Task 3: Add Superstaff JS core functions

**Files:**
- Modify: `static/app.js`

- [ ] **Step 1: Add state variable**

In `static/app.js`, after line 36 (after `let _wgPendingName = null;`):

```js
let _superStaffDevices = []; // { serial, name, note, addedAt }
let _ssPendingSerial = null;
let _ssPendingName = null;
```

- [ ] **Step 2: Add Superstaff core functions**

In `static/app.js`, after the `initWhiteGloveCollapse` function (around line 461, before `function renderDashboardPieChart`):

```js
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
```

- [ ] **Step 3: Verify**

Reload the app. Open DevTools console — no JS errors. The Superstaff section count should show nothing (empty). Functions are defined but not yet wired to buttons.

- [ ] **Step 4: Commit**

```bash
git add static/app.js
git commit -m "feat: add Superstaff JS core functions"
```

---

### Task 4: Wire up inventory button, autocomplete, modal, and init

**Files:**
- Modify: `static/app.js`

- [ ] **Step 1: Add ⭐ button to inventory row template**

In `static/app.js`, find the inventory row render block (around line 572). The current code is:

```js
    const wgBtn = d.serial
      ? `<button class="btn-wg-flag${wgFlagged ? ' btn-wg-flagged' : ''}"
           data-serial="${escapeHtml(d.serial)}" data-name="${escapeHtml(d.name)}"
           title="${wgFlagged ? 'Remove from Red Alert' : 'Add to Red Alert'}">🚨</button>`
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
      <td>${actionBtn} ${wgBtn} ${ellipsis}</td>
    </tr>`;
```

Replace it with:

```js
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
```

- [ ] **Step 2: Add event listener for ⭐ button in the tbody loop**

In `static/app.js`, after the existing `tbody.querySelectorAll('.btn-wg-flag')` block (around line 603):

```js
  tbody.querySelectorAll('.btn-ss-flag').forEach(btn => {
    btn.addEventListener('click', () => {
      const { serial, name } = btn.dataset;
      if (isSuperStaff(serial)) removeSuperStaffDevice(serial);
      else openSuperStaffNoteModal(serial, name);
    });
  });
```

- [ ] **Step 3: Wire up Superstaff autocomplete and close-on-outside-click in `initEventListeners()`**

In `static/app.js`, inside `initEventListeners()`, after the existing Red Alert autocomplete block (around line 1475):

```js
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
```

- [ ] **Step 4: Wire up init calls in `DOMContentLoaded`**

In `static/app.js`, inside the `DOMContentLoaded` handler, after `loadWhiteGloveDevices()` and `renderWhiteGloveSection()` (around line 1497):

```js
  loadSuperStaffDevices();
  renderSuperStaffSection();
```

And after `initWhiteGloveCollapse()` (around line 1503):

```js
  initSuperStaffCollapse();
```

- [ ] **Step 5: Also call `renderSuperStaffSection()` where `renderWhiteGloveSection()` is called after data loads**

Find the data-load callback around line 655 where `renderWhiteGloveSection()` is called after fetching NinjaOne/Snipe data:

```js
    renderWhiteGloveSection();
```

Add directly after it:

```js
    renderSuperStaffSection();
```

- [ ] **Step 6: Verify end-to-end**

1. Reload the app — no JS errors in console
2. Go to Inventory tab — each row shows ⭐ button after 🚨
3. Click ⭐ on a device — note modal opens titled "Add to Superstaff"
4. Add a note and confirm — device appears in Superstaff section on dashboard
5. ⭐ button on that row is now highlighted (`btn-ss-flagged`)
6. Click ⭐ again — device removed from Superstaff, button returns to normal
7. Test dashboard search bar — type a device name, select it, confirm — device appears in table
8. Expand/collapse the Superstaff section using the toggle button

- [ ] **Step 7: Commit**

```bash
git add static/app.js
git commit -m "feat: wire up Superstaff inventory button, autocomplete, modal, and init"
```
