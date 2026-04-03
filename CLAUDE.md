# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running the Application

```bash
# Start the Flask app
python app.py

# Or use the Windows batch script (opens browser automatically)
start.bat
```

The app runs at `http://127.0.0.1:5000`. On startup, two background daemon threads start automatically: one for device sync (default every 15 min) and one for license sync (default every 60 min).

## Environment Configuration

Copy `.env.example` to `.env` and populate:
- `NINJA_CLIENT_ID` / `NINJA_CLIENT_SECRET` / `NINJA_BASE_URL` — NinjaOne OAuth2 credentials
- `SNIPEIT_URL` / `SNIPEIT_TOKEN` — Snipe-IT API access
- `SNIPEIT_DEFAULT_STATUS_ID` / `SNIPEIT_DEFAULT_MODEL_ID` — defaults for new asset creation
- `SSL_VERIFY` — set to `true` if target servers have valid certs (defaults to `false`)
- `SYNC_INTERVAL_MINUTES` / `LICENSE_SYNC_INTERVAL_MINUTES` — background sync frequency
- `NINJA_LICENSE_FIELD` — NinjaOne custom field name used for license data (default: `"licenses"`)
- `FLASK_DEBUG` — enable Flask debug mode

## Architecture

This is a **stateless Flask proxy** — there is no local database. All data lives in NinjaOne and Snipe-IT; the backend fetches, transforms, and forwards it.

### Backend (`app.py`)

- **OAuth2 token management** (top of file): Thread-safe caching with a lock; tokens are refreshed 30 seconds before expiration.
- **API proxy routes**: Most `/api/ninja/*` and `/api/snipe/*` routes simply forward requests to the external APIs with appropriate auth headers.
- **Sync logic** (`_do_sync`): Matches NinjaOne devices to Snipe-IT assets by serial number (case-insensitive). Creates new Snipe-IT assets for unmatched devices; updates names for matched ones. Devices without serial numbers are skipped.
- **License sync** (`_do_license_sync`): Reads Snipe-IT license seat assignments, maps them back to NinjaOne device IDs by serial number, and writes license names as a newline-separated string to a NinjaOne custom field.
- **Transfer workflow** (`/api/snipe/transfer`): A 6-step atomic-ish operation: fetch source asset → collect license seats → check in source → check out target → transfer license seats → trigger background license sync.

### Frontend (`static/app.js`, `templates/index.html`)

Vanilla JS single-page app (no framework). State is held in module-level variables. The UI has 6 tabs:
1. **Dashboard** — pie chart summary of all inventory
2. **Inventory** — undeployed/available devices
3. **Deployed Devices** — checked-out assets with assigned users
4. **Comin' Back** — currently empty placeholder tab
5. **Snipe Inventory** — Snipe-IT assets with filtering
6. **NinjaOne Devices** — NinjaOne devices with bulk-add-to-Snipe capability

Cross-referencing between systems is done client-side by matching serial numbers.

### Utility Script

`_bulk_add_all.py` — standalone script for initial bulk import of all NinjaOne devices into Snipe-IT. Checks for existing serials before creating to avoid duplicates.
