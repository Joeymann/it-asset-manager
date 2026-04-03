# IT Asset Manager — Technical Reference

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Setup & Configuration](#setup--configuration)
4. [Starting the Application](#starting-the-application)
5. [UI Tabs & Features](#ui-tabs--features)
6. [Client-Side Queues](#client-side-queues)
7. [Background Sync System](#background-sync-system)
8. [Asset Transfer Workflow](#asset-transfer-workflow)
9. [Backend API Reference](#backend-api-reference)
10. [Troubleshooting](#troubleshooting)

---

## Overview

IT Asset Manager is a Flask-based web application that acts as a **stateless proxy and unified view** over two external systems:

- **NinjaOne (NinjaRMM)** — remote monitoring and management platform; source of truth for live device data (online status, OS, serial numbers)
- **Snipe-IT** — IT asset management platform; source of truth for asset ownership, check-in/checkout state, and software license seat assignments

There is **no local database**. All data is fetched live from NinjaOne and Snipe-IT and merged in the browser. The app adds two things those platforms don't provide on their own:

- A **unified single-pane view** that cross-references both systems by serial number
- **Automated sync** that keeps Snipe-IT assets in sync with NinjaOne devices

---

## Architecture

```
Browser (Vanilla JS SPA)
    │
    ├── Fetches data from Flask proxy routes (/api/ninja/*, /api/snipe/*)
    ├── Merges NinjaOne + Snipe-IT records client-side by serial number
    ├── Stores Red Alert & Superstaff queues in localStorage (client-only)
    └── Renders 6 tabs + Dashboard

Flask Backend (app.py)
    │
    ├── OAuth2 token manager for NinjaOne (thread-safe, auto-refreshes)
    ├── Proxy routes → NinjaOne API (Bearer token auth)
    ├── Proxy routes → Snipe-IT API (API token auth)
    ├── Sync logic (_do_sync) — NinjaOne devices → Snipe-IT assets
    ├── License sync (_do_license_sync) — Snipe-IT seats → NinjaOne custom fields
    └── Background daemon threads for periodic sync
```

**Key design principle:** The Flask layer is thin — it authenticates, proxies, and transforms. All UI logic lives in `static/app.js`. Cross-referencing between systems is done client-side by matching serial numbers (case-insensitive).

---

## Setup & Configuration

### Prerequisites

- Python 3.8+
- Access to a NinjaOne account with API credentials (OAuth2 client credentials)
- Access to a Snipe-IT instance with an API token

### Installation

```bash
pip install flask requests python-dotenv
```

### Environment Variables

Copy `.env.example` to `.env` and populate all values:

| Variable | Required | Description |
|---|---|---|
| `NINJA_CLIENT_ID` | Yes | NinjaOne OAuth2 client ID |
| `NINJA_CLIENT_SECRET` | Yes | NinjaOne OAuth2 client secret |
| `NINJA_BASE_URL` | No | NinjaOne base URL (default: `https://app.ninjarmm.com`) |
| `SNIPEIT_URL` | Yes | Full URL to your Snipe-IT instance (no trailing slash) |
| `SNIPEIT_TOKEN` | Yes | Snipe-IT API token (generated in Snipe-IT user settings) |
| `SNIPEIT_DEFAULT_STATUS_ID` | No | Status ID assigned to newly created assets (default: `2`) |
| `SNIPEIT_DEFAULT_MODEL_ID` | No | Model ID assigned to newly created assets (default: `1`) |
| `SSL_VERIFY` | No | Set to `true` if your servers have valid SSL certs (default: `false`) |
| `SYNC_INTERVAL_MINUTES` | No | How often the device sync runs in the background (default: `15`) |
| `LICENSE_SYNC_INTERVAL_MINUTES` | No | How often the license sync runs (default: `60`) |
| `NINJA_LICENSE_FIELD` | No | NinjaOne custom field name to write license data to (default: `licenses`) |
| `FLASK_DEBUG` | No | Set to `true` to enable Flask debug mode |

**Finding Snipe-IT IDs:** Log into Snipe-IT → navigate to the Status Label or Model you want to use as the default → the ID is in the URL (e.g. `/hardware/models/3` → model ID is `3`).

**NinjaOne OAuth2:** Create an API client in NinjaOne under Administration → Apps → API. Use the `monitoring` scope. Copy the client ID and secret into `.env`.

---

## Starting the Application

```bash
# Option 1: Direct
python app.py

# Option 2: Windows batch script (also opens browser automatically)
start.bat
```

The app runs at `http://127.0.0.1:5000`.

On startup, two background threads launch automatically:
- **Device sync thread** — runs `_do_sync()` every `SYNC_INTERVAL_MINUTES` minutes
- **License sync thread** — runs `_do_license_sync()` every `LICENSE_SYNC_INTERVAL_MINUTES` minutes

Both threads are daemon threads, so they stop when the main process exits.

---

## UI Tabs & Features

### Dashboard

- **Stat cards** — counts for Total Devices, Deployed, Available, and Online Now; click any card to jump to the relevant tab
- **Pie chart** — visual breakdown of Inventory / Deployed / Comin' Back counts
- **Red Alert section** — collapsible queue of flagged devices (see [Client-Side Queues](#client-side-queues))
- **Superstaff section** — collapsible queue of superstaff machines (see [Client-Side Queues](#client-side-queues))

### Inventory

Available (undeployed) devices. Shows NinjaOne + Snipe-IT merged data: Name, Serial, Asset Tag, Model, Status, Assigned To, OS, Last Seen, Online status.

Actions per row:
- **Check Out** — assigns the Snipe-IT asset to a user; opens a user-search modal
- **🚨** — toggles the device into/out of the Red Alert queue
- **⭐** — toggles the device into/out of the Superstaff queue
- **⋯** (ellipsis) — links to inspect the device directly in Snipe-IT or NinjaOne

### Deployed Devices

Assets currently checked out to a user. Same columns as Inventory, with a **Transfer** action that moves the asset (and all its license seats) from its current machine to a new one, and a **Check In** action.

### Comin' Back

Placeholder tab — reserved for future use (currently empty).

### Snipe Inventory

Raw Snipe-IT asset list with filtering by status. Useful for viewing assets that may not yet have a NinjaOne record.

### NinjaOne Devices

Raw NinjaOne device list. Supports bulk selection and a **"Add selected to Snipe-IT"** button that creates Snipe-IT asset records for chosen devices. Devices that already exist in Snipe-IT (matched by serial) are skipped.

---

## Client-Side Queues

Both queues are stored in the browser's `localStorage` — they are **per-browser and not shared** between users or machines.

### Red Alert

Tracks devices that need to be watched or actioned. Stored under `localStorage` key `whiteGloveDevices`.

- Add via: 🚨 button on Inventory rows, or the search bar in the Dashboard Red Alert section
- Each entry stores: `serial`, `name`, `note` (optional), `addedAt` (timestamp)
- The Dashboard section shows live status (Deployed/Available/Unknown) by cross-referencing current inventory data

### Superstaff

Tracks machines designated for superstaff use. Stored under `localStorage` key `superStaffDevices`. Identical structure and behavior to Red Alert.

- Add via: ⭐ button on Inventory rows, or the search bar in the Dashboard Superstaff section
- A device can appear in both Red Alert and Superstaff simultaneously
- Removing from one queue does not affect the other

**Important:** Because these queues live in `localStorage`, clearing browser data or switching browsers/machines will lose the queue contents. They are not synced to NinjaOne or Snipe-IT.

---

## Background Sync System

### Device Sync (`_do_sync`)

Triggered automatically on interval, or manually via `POST /api/sync`.

**What it does:**

1. Fetches all devices from NinjaOne (`/api/v2/devices-detailed`)
2. For each device with a serial number:
   - Searches Snipe-IT for an exact serial match (case-insensitive)
   - If found: updates the asset's name and OS notes
   - If not found: creates a new Snipe-IT asset with the default model and status IDs
3. Devices without a serial number are skipped

**Result payload:**
```json
{ "created": 5, "updated": 42, "skipped": 3, "errors": [] }
```

### License Sync (`_do_license_sync`)

Triggered automatically on interval, manually via `POST /api/sync/licenses`, or automatically after any Transfer operation.

**What it does:**

1. Fetches all NinjaOne devices and builds a `serial → ninja_device_id` map
2. Paginates all Snipe-IT licenses and their seat assignments
3. For each seat assigned to an asset with a known serial, records the license name against the NinjaOne device ID
4. PATCHes each NinjaOne device's custom field (`NINJA_LICENSE_FIELD`) with a newline-separated list of license names

**Result payload:**
```json
{ "updated": 18, "skipped": 24, "errors": [] }
```

### Sync Status

Check last sync results without triggering a new one:

- `GET /api/sync/status` — device sync last run time, result, and configured interval
- `GET /api/sync/license-status` — same for license sync

---

## Asset Transfer Workflow

`POST /api/snipe/transfer` — moves a checked-out asset from one machine to another, carrying all license seats along.

**Request body:**
```json
{ "source_asset_id": 123, "target_asset_id": 456 }
```

**6-step sequence:**

1. Fetch source asset → find the assigned user ID
2. Paginate all Snipe-IT licenses → collect every seat currently assigned to the source asset
3. Check in the source asset (sets status to `2`)
4. Check out the target asset to the same user
5. For each collected license seat: delete the seat from source, check it out to the target asset
6. Trigger a background license sync to push updated license names to NinjaOne

**Response:**
```json
{ "user_name": "Jane Smith", "licenses_transferred": 3, "errors": [] }
```

Steps 3–5 are "atomic-ish" — if one step fails, the others still proceed and any failures are reported in the `errors` array rather than rolling back.

---

## Backend API Reference

| Method | Path | Description |
|---|---|---|
| `GET` | `/` | Serves the main SPA (`index.html`) |
| `GET` | `/api/config` | Returns `snipe_url` and `ninja_url` for client-side link building |
| `GET` | `/api/ninja/devices` | Proxy: all NinjaOne devices (`/api/v2/devices-detailed`) |
| `GET` | `/api/snipe/assets` | Proxy: Snipe-IT hardware list (supports `search`, `status_id`, `limit`, `offset`) |
| `GET` | `/api/snipe/users` | Proxy: Snipe-IT users list (supports `search`, `limit`, `offset`) |
| `PATCH` | `/api/snipe/assets/<id>` | Proxy: update a Snipe-IT asset |
| `POST` | `/api/snipe/assets/<id>/checkout` | Proxy: check out an asset |
| `POST` | `/api/snipe/assets/<id>/checkin` | Proxy: check in an asset |
| `POST` | `/api/snipe/transfer` | Transfer asset + licenses between machines |
| `POST` | `/api/sync` | Trigger a full NinjaOne → Snipe-IT device sync immediately |
| `GET` | `/api/sync/status` | Last device sync result and next interval |
| `POST` | `/api/sync/licenses` | Trigger a license sync immediately |
| `GET` | `/api/sync/license-status` | Last license sync result and next interval |
| `POST` | `/api/bulk-import` | Import all NinjaOne devices into Snipe-IT (skips existing) |
| `POST` | `/api/ninja/bulk-add-to-snipe` | Import specific NinjaOne devices by ID |
| `GET` | `/api/debug` | Diagnostic: tests connectivity to both systems and dumps env state |

---

## Troubleshooting

### App won't start — `RuntimeError: Required environment variable X is not set`

One of `NINJA_CLIENT_ID`, `NINJA_CLIENT_SECRET`, `SNIPEIT_TOKEN`, or `SNIPEIT_URL` is missing from `.env`. Copy `.env.example` to `.env` and fill in all four values.

---

### App starts but shows no devices / "Loading..." never resolves

**Step 1:** Open `http://127.0.0.1:5000/api/debug` in your browser. This endpoint tests both API connections and shows a JSON response.

Look for:
- `snipeit.ok: false` → Snipe-IT connection failed. Check `SNIPEIT_URL` (no trailing slash) and `SNIPEIT_TOKEN`.
- `ninjaone_token.error` → NinjaOne OAuth2 failed. Check `NINJA_CLIENT_ID`, `NINJA_CLIENT_SECRET`, and `NINJA_BASE_URL`.
- `ninjaone_devices.status: 401` → Token obtained but rejected. Verify the API client scope is set to `monitoring`.

**Step 2:** Check the Flask terminal output for stack traces.

---

### SSL errors (`SSLError`, `certificate verify failed`)

Your NinjaOne or Snipe-IT server is using a self-signed or corporate CA certificate that Python doesn't trust.

Set in `.env`:
```
SSL_VERIFY=false
```

This suppresses SSL verification and is the default. If you want SSL verification, ensure your corporate CA cert is in Python's cert store.

---

### NinjaOne returns 401 after running for a while

The OAuth2 token expired and failed to refresh. The token manager (`_get_ninja_token`) refreshes automatically 30 seconds before expiry, but if the refresh call fails (network blip, credentials rotated), subsequent requests will fail with 401.

**Fix:** Restart the app. If it happens repeatedly, verify your NinjaOne client credentials are still valid in the NinjaOne portal under Administration → Apps → API.

---

### Sync creates duplicate assets in Snipe-IT

The sync matches by exact serial number (case-insensitive). Duplicates occur when:

- The same physical device has two different serial numbers in NinjaOne (e.g. a virtual machine with a generated serial)
- Snipe-IT has an asset with the serial in a different field (not the `serial` field)
- A device's serial in NinjaOne contains leading/trailing whitespace vs. Snipe-IT's record

**Fix:** Manually merge duplicates in Snipe-IT. Check the raw serial values in both systems. If NinjaOne is reporting a garbage serial (common on VMs), you cannot deduplicate these automatically — they will be created fresh each sync.

---

### Sync reports many errors in `errors` array

Check the Flask console log (`Auto-sync error: ...`) or call `GET /api/sync/status` to see the last result's error list. Common causes:

- **Snipe-IT rate limiting:** Reduce sync frequency with `SYNC_INTERVAL_MINUTES`.
- **`SNIPEIT_DEFAULT_MODEL_ID` doesn't exist:** Go to Snipe-IT → Models, find the ID of a valid model, and set it in `.env`.
- **`SNIPEIT_DEFAULT_STATUS_ID` doesn't exist:** Go to Snipe-IT → Status Labels, find a valid ID.

---

### License sync runs but NinjaOne devices don't show updated license field

Verify the `NINJA_LICENSE_FIELD` value matches the **exact API name** (not the display label) of the custom field in NinjaOne. Find it under Administration → Devices → Custom Fields. The field must be writable via the API.

Also confirm the NinjaOne API client has write permissions, not just `monitoring` read access.

---

### Transfer fails with "Source device is not assigned to any user"

The source asset in Snipe-IT has no assigned user. The transfer requires the asset to be checked out to a user first. Check in Snipe-IT that the asset's "Checked Out To" field is populated with a user (not a location or asset).

---

### Transfer completes but `licenses_transferred: 0`

The source asset had no license seats assigned to it in Snipe-IT. Confirm by opening the asset in Snipe-IT → Licenses tab. If seats are assigned there, check that the Snipe-IT API token has permission to read license seats (`/api/v1/licenses/{id}/seats`).

---

### Red Alert / Superstaff queue disappeared

These queues are stored in `localStorage` in your browser. They will be lost if:

- Browser data/cache was cleared
- You switched to a different browser or machine
- The site was opened in an Incognito/Private window

There is no server-side backup for these queues. They are intentionally local-only.

---

### "Upstream service error (502)" in the UI

The Flask proxy received an error from NinjaOne or Snipe-IT. Open DevTools → Network tab, find the failing `/api/...` request, and check the response body for the upstream error message. Common causes: API credentials expired, upstream service down, or IP restrictions on the API server.

---

### `FLASK_DEBUG=true` shows a Werkzeug reloader warning about threads

Flask's reloader spawns the app twice in debug mode, which causes the background sync threads to start twice. This is harmless in development but means sync may run at double the expected frequency. In production, do not use `FLASK_DEBUG=true`.
