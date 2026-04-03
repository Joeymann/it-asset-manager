# Superstaff Queue — Design Spec
**Date:** 2026-04-03
**Status:** Approved

## Overview

Add a "Superstaff" device queue that parallels the existing Red Alert section. Superstaff tracks machines assigned to or designated for superstaff use, in the same way Red Alert tracks machines that need watching. Devices can be added from the Inventory tab via a new button, or directly from the Superstaff dashboard section via a search bar.

## Dashboard Changes (`templates/index.html`)

A new collapsible section is added directly below the Red Alert section, using the identical structural pattern:

- **Header:** Collapse toggle button with label "Superstaff" + count badge (`ss-count`)
- **Search bar:** Autocomplete search input (`ss-search-input` / `ss-autocomplete`) to add devices directly from the dashboard
- **Collapsible body:** (`ss-collapsible`)
  - Empty state: `"No devices in Superstaff queue."` (`ss-empty`)
  - Table (`ss-table-wrapper` / `ss-tbody`) with columns: Name, Serial, Status, Note, Actions
- **Note modal:** Dedicated modal `ss-note-modal` (mirrors `wg-note-modal`) to avoid shared state with Red Alert

## Inventory Tab Changes (`static/app.js`, `templates/index.html`)

A ⭐ button (`btn-ss-flag`) is added immediately after the 🚨 button in each inventory row's Actions cell.

- When the device is **not** in Superstaff: button shows ⭐, title "Add to Superstaff"
- When the device **is** in Superstaff: button gains class `btn-ss-flagged`, title "Remove from Superstaff"
- Clicking when not flagged → opens `ss-note-modal`
- Clicking when flagged → removes device immediately (same toggle pattern as Red Alert)

## JavaScript (`static/app.js`)

New parallel set of functions, mirroring the Red Alert (`whiteGlove`) implementation:

| New function | Mirrors |
|---|---|
| `_superStaffDevices` (array) | `_whiteGloveDevices` |
| `loadSuperStaffDevices()` | `loadWhiteGloveDevices()` |
| `saveSuperStaffDevices()` | `saveWhiteGloveDevices()` |
| `isSuperStaff(serial)` | `isWhiteGlove(serial)` |
| `addSuperStaffDevice(serial, name, note)` | `addWhiteGloveDevice()` |
| `removeSuperStaffDevice(serial)` | `removeWhiteGloveDevice()` |
| `renderSuperStaffSection()` | `renderWhiteGloveSection()` |
| `openSuperStaffNoteModal(serial, name)` | `openWhiteGloveNoteModal()` |
| `renderSsAutocomplete(query)` | `renderWgAutocomplete()` |
| `initSuperStaffCollapse()` | `initWhiteGloveCollapse()` |

**Storage:** `localStorage` key `superStaffDevices` (JSON array of `{ serial, name, note, addedAt }`)

**Init:** `loadSuperStaffDevices()`, `renderSuperStaffSection()`, and `initSuperStaffCollapse()` called in the app init block alongside their Red Alert counterparts. Autocomplete and modal event listeners wired up in the same init block.

**Re-render:** `addSuperStaffDevice` and `removeSuperStaffDevice` call both `renderSuperStaffSection()` and `renderInventoryTab()` to keep the ⭐ button state in sync.

## CSS

Reuses existing classes: `.collapsible-header`, `.wg-collapsible-header`, `.btn-collapse`, `.collapse-count`, `.collapse-chevron`, `.wg-autocomplete-dropdown`, `.wg-autocomplete-item`, `.wg-empty-state`, `.table-wrapper`, `.data-table`.

Two new rules added:

```css
.btn-ss-flag { /* matches .btn-wg-flag styling */ }
.btn-ss-flagged { /* matches .btn-wg-flagged styling — active/highlighted state */ }
```

## Out of Scope

- No backend changes — Superstaff is client-side localStorage only, same as Red Alert
- No cross-queue deduplication — a device can be in both Red Alert and Superstaff simultaneously
- No staff assignment field — the queue tracks machines, not assignments
