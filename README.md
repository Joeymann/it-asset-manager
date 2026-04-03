# IT Asset Manager

A web-based IT asset management tool that bridges **NinjaOne RMM** and **Snipe-IT**, keeping devices and license assignments in sync between both platforms.

## Overview

This is a stateless Flask proxy application — there is no local database. All data lives in NinjaOne and Snipe-IT. The app fetches, transforms, and forwards data between the two systems, providing a unified UI for managing inventory and license assignments.

**Key features:**
- Dashboard with inventory summary
- View undeployed and deployed assets
- Sync NinjaOne devices to Snipe-IT automatically (every 15 min by default)
- Sync license seat assignments back to NinjaOne custom fields (every 60 min by default)
- Transfer assets between users, carrying license seats along
- Bulk-add NinjaOne devices to Snipe-IT

---

## Prerequisites

- **Python 3.10+** — [python.org/downloads](https://www.python.org/downloads/)
- A **NinjaOne** account with API credentials (Client ID + Secret)
- A **Snipe-IT** instance with an API token

---

## Installation

### 1. Clone or copy the project

Place the project folder on the target machine. No special location is required.

### 2. Create a virtual environment (recommended)

```bash
python -m venv venv
```

Activate it:

- **Windows:** `venv\Scripts\activate`
- **Mac/Linux:** `source venv/bin/activate`

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure environment variables

Copy the example file and fill in your credentials:

```bash
cp .env.example .env
```

Open `.env` in a text editor and populate all values:

```env
# NinjaOne API credentials
NINJA_CLIENT_ID=your_ninja_client_id
NINJA_CLIENT_SECRET=your_ninja_client_secret
NINJA_BASE_URL=https://app.ninjarmm.com

# Snipe-IT API credentials
SNIPEIT_URL=https://your-snipeit-instance.com
SNIPEIT_TOKEN=your_snipeit_api_token

# Snipe-IT defaults for new assets created during sync
# Find these IDs in your Snipe-IT instance under Settings
SNIPEIT_DEFAULT_STATUS_ID=2
SNIPEIT_DEFAULT_MODEL_ID=1

# Optional settings (defaults shown)
SSL_VERIFY=false                      # Set to true if your servers have valid SSL certs
SYNC_INTERVAL_MINUTES=15              # How often to sync NinjaOne devices to Snipe-IT
LICENSE_SYNC_INTERVAL_MINUTES=60      # How often to sync license assignments to NinjaOne
NINJA_LICENSE_FIELD=licenses          # NinjaOne custom field name for license data
FLASK_DEBUG=false                     # Set to true for development/debugging
```

#### How to get your credentials

**NinjaOne:**
1. Log in to NinjaOne > Administration > Apps > API
2. Create a new API application with `client_credentials` grant type
3. Copy the Client ID and Client Secret

**Snipe-IT:**
1. Log in to Snipe-IT > your profile (top right) > API Tokens
2. Generate a new token and copy it

**Snipe-IT Status ID and Model ID:**
- Status IDs: Admin > Settings > Statuses (note the ID in the URL when editing)
- Model IDs: Assets > Asset Models (note the ID in the URL when editing)
- A status of `2` is typically "Ready to Deploy" in a default Snipe-IT install

---

## Running the Application

### Windows (recommended)

Double-click `start.bat` or run from a terminal:

```bat
start.bat
```

This opens your browser to `http://127.0.0.1:5000` and starts the Flask server.

### Any platform

```bash
python app.py
```

Then open `http://127.0.0.1:5000` in your browser.

---

## Background Sync

On startup, two background threads start automatically:

| Thread | Default Interval | What it does |
|---|---|---|
| Device sync | Every 15 minutes | Matches NinjaOne devices to Snipe-IT assets by serial number; creates new assets for unmatched devices |
| License sync | Every 60 minutes | Reads Snipe-IT license seat assignments and writes them to a NinjaOne custom field |

Intervals are controlled by `SYNC_INTERVAL_MINUTES` and `LICENSE_SYNC_INTERVAL_MINUTES` in `.env`.

---

## Initial Bulk Import

If you have existing NinjaOne devices that aren't yet in Snipe-IT, run the one-time bulk import script:

```bash
python _bulk_add_all.py
```

This checks for existing serial numbers before creating assets to avoid duplicates.

---

## Troubleshooting

**App fails to start with "Required environment variable is not set"**
- Ensure your `.env` file exists and all four required variables are set: `NINJA_CLIENT_ID`, `NINJA_CLIENT_SECRET`, `SNIPEIT_TOKEN`, `SNIPEIT_URL`

**SSL errors connecting to NinjaOne or Snipe-IT**
- If your servers use self-signed or corporate proxy certificates, keep `SSL_VERIFY=false`
- If your servers have valid public certificates, set `SSL_VERIFY=true`

**NinjaOne token errors**
- Verify your `NINJA_BASE_URL` matches your NinjaOne region (e.g., `https://app.ninjarmm.com` for US)
- Confirm the API application in NinjaOne is active and credentials are correct

**Assets not syncing**
- Devices without serial numbers are skipped by design
- Check the terminal output for sync logs when the background thread runs
