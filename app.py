import os
import threading
import time
import urllib3

import requests
from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request

# Suppress SSL warnings for internal corporate servers
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# Set to False for internal servers with self-signed/corporate certs
_SSL_VERIFY = os.environ.get("SSL_VERIFY", "false").lower() != "false"

load_dotenv()

_REQUIRED_ENV = ["NINJA_CLIENT_ID", "NINJA_CLIENT_SECRET", "SNIPEIT_TOKEN", "SNIPEIT_URL"]
for _var in _REQUIRED_ENV:
    if not os.environ.get(_var):
        raise RuntimeError(f"Required environment variable {_var} is not set")

app = Flask(__name__)
app.config['TEMPLATES_AUTO_RELOAD'] = True

# ---------------------------------------------------------------------------
# NinjaOne OAuth2 token cache
# ---------------------------------------------------------------------------

_ninja_token_cache = {
    "access_token": None,
    "expires_at": 0,
}
_ninja_token_lock = threading.Lock()


def _get_ninja_token():
    """Return a valid NinjaOne bearer token, refreshing if necessary."""
    with _ninja_token_lock:
        now = time.time()
        if _ninja_token_cache["access_token"] and now < _ninja_token_cache["expires_at"] - 30:
            return _ninja_token_cache["access_token"]

        base_url = os.environ.get("NINJA_BASE_URL", "https://app.ninjarmm.com")
        token_url = f"{base_url}/ws/oauth/token"

        resp = requests.post(
            token_url,
            data={
                "grant_type": "client_credentials",
                "client_id": os.environ.get("NINJA_CLIENT_ID"),
                "client_secret": os.environ.get("NINJA_CLIENT_SECRET"),
                "scope": "monitoring",
            },
            timeout=30, verify=_SSL_VERIFY)
        resp.raise_for_status()
        token_data = resp.json()

        _ninja_token_cache["access_token"] = token_data["access_token"]
        expires_in = token_data.get("expires_in", 3600)
        _ninja_token_cache["expires_at"] = now + expires_in

        return _ninja_token_cache["access_token"]


def _ninja_headers():
    return {"Authorization": f"Bearer {_get_ninja_token()}"}


# ---------------------------------------------------------------------------
# Snipe-IT helpers
# ---------------------------------------------------------------------------

def _snipe_headers():
    token = os.environ.get("SNIPEIT_TOKEN")
    return {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json",
        "Content-Type": "application/json",
    }


def _snipe_base():
    return os.environ.get("SNIPEIT_URL", "").rstrip("/")


# ---------------------------------------------------------------------------
# Flask routes
# ---------------------------------------------------------------------------

@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/config")
def config():
    return jsonify({
        "snipe_url": _snipe_base(),
        "ninja_url": os.environ.get("NINJA_BASE_URL", "https://app.ninjarmm.com").rstrip("/"),
    })


@app.route("/api/ninja/devices", methods=["GET"])
def ninja_devices():
    base_url = os.environ.get("NINJA_BASE_URL", "https://app.ninjarmm.com")
    try:
        token = _get_ninja_token()
        resp = requests.get(
            f"{base_url}/api/v2/devices-detailed",
            headers={"Authorization": f"Bearer {token}"},
            timeout=30, verify=_SSL_VERIFY)
        if not resp.ok:
            app.logger.error("Upstream error %s: %s", resp.status_code, resp.text)
            return jsonify({"error": f"Upstream service error ({resp.status_code})"}), 502
        return jsonify(resp.json())
    except requests.RequestException as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/snipe/assets", methods=["GET"])
def snipe_assets():
    params = {}
    for key in ("search", "status_id", "limit", "offset"):
        val = request.args.get(key)
        if val is not None:
            params[key] = val

    try:
        resp = requests.get(
            f"{_snipe_base()}/api/v1/hardware",
            headers=_snipe_headers(),
            params=params,
            timeout=30, verify=_SSL_VERIFY)
        if not resp.ok:
            app.logger.error("Upstream error %s: %s", resp.status_code, resp.text)
            return jsonify({"error": f"Upstream service error ({resp.status_code})"}), 502
        return jsonify(resp.json())
    except requests.RequestException as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/snipe/users", methods=["GET"])
def snipe_users():
    params = {}
    for key in ("search", "limit", "offset"):
        val = request.args.get(key)
        if val is not None:
            params[key] = val

    try:
        resp = requests.get(
            f"{_snipe_base()}/api/v1/users",
            headers=_snipe_headers(),
            params=params,
            timeout=30, verify=_SSL_VERIFY)
        if not resp.ok:
            app.logger.error("Upstream error %s: %s", resp.status_code, resp.text)
            return jsonify({"error": f"Upstream service error ({resp.status_code})"}), 502
        return jsonify(resp.json())
    except requests.RequestException as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/snipe/assets/<int:asset_id>", methods=["PATCH"])
def snipe_patch_asset(asset_id):
    try:
        resp = requests.patch(
            f"{_snipe_base()}/api/v1/hardware/{asset_id}",
            headers=_snipe_headers(),
            json=request.get_json(silent=True) or {},
            timeout=30, verify=_SSL_VERIFY)
        if not resp.ok:
            app.logger.error("Upstream error %s: %s", resp.status_code, resp.text)
            return jsonify({"error": f"Upstream service error ({resp.status_code})"}), 502
        return jsonify(resp.json())
    except requests.RequestException as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/snipe/assets/<int:asset_id>/checkout", methods=["POST"])
def snipe_checkout(asset_id):
    try:
        resp = requests.post(
            f"{_snipe_base()}/api/v1/hardware/{asset_id}/checkout",
            headers=_snipe_headers(),
            json=request.get_json(silent=True) or {},
            timeout=30, verify=_SSL_VERIFY)
        if not resp.ok:
            app.logger.error("Upstream error %s: %s", resp.status_code, resp.text)
            return jsonify({"error": f"Upstream service error ({resp.status_code})"}), 502
        return jsonify(resp.json())
    except requests.RequestException as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/snipe/assets/<int:asset_id>/checkin", methods=["POST"])
def snipe_checkin(asset_id):
    try:
        resp = requests.post(
            f"{_snipe_base()}/api/v1/hardware/{asset_id}/checkin",
            headers=_snipe_headers(),
            json=request.get_json(silent=True) or {},
            timeout=30, verify=_SSL_VERIFY)
        if not resp.ok:
            app.logger.error("Upstream error %s: %s", resp.status_code, resp.text)
            return jsonify({"error": f"Upstream service error ({resp.status_code})"}), 502
        return jsonify(resp.json())
    except requests.RequestException as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/snipe/transfer", methods=["POST"])
def transfer_asset():
    data = request.get_json() or {}
    source_id = data.get("source_asset_id")
    target_id = data.get("target_asset_id")
    if not source_id or not target_id:
        return jsonify({"error": "source_asset_id and target_asset_id required"}), 400

    base = _snipe_base()
    hdrs = _snipe_headers()
    errors = []

    # Step 1: Get source asset to find assigned user
    r = requests.get(f"{base}/api/v1/hardware/{source_id}",
                     headers=hdrs, timeout=30, verify=_SSL_VERIFY)
    r.raise_for_status()
    asset_data = r.json()
    assigned_to = asset_data.get("assigned_to") or {}
    user_id = assigned_to.get("id")
    user_name = assigned_to.get("name", "Unknown")
    if not user_id:
        return jsonify({"error": "Source device is not assigned to any user"}), 400

    # Step 2: Collect license seats assigned to source asset
    seats_to_transfer = []  # list of (license_id, seat_id)
    offset = 0
    while True:
        lr = requests.get(f"{base}/api/v1/licenses",
                          headers=hdrs,
                          params={"limit": 500, "offset": offset},
                          timeout=30, verify=_SSL_VERIFY)
        if not lr.ok:
            break
        ldata = lr.json()
        licenses = ldata.get("rows") or []
        for lic in licenses:
            lic_id = lic.get("id")
            s_offset = 0
            while True:
                sr = requests.get(f"{base}/api/v1/licenses/{lic_id}/seats",
                                  headers=hdrs,
                                  params={"limit": 500, "offset": s_offset},
                                  timeout=30, verify=_SSL_VERIFY)
                if not sr.ok:
                    break
                sdata = sr.json()
                seats = sdata.get("rows") or []
                for seat in seats:
                    aa = seat.get("assigned_asset") or {}
                    if aa.get("id") == source_id:
                        seats_to_transfer.append((lic_id, seat.get("id")))
                if len(seats) < 500:
                    break
                s_offset += 500
        if len(licenses) < 500:
            break
        offset += 500

    # Step 3: Check in source asset
    ci_r = requests.post(f"{base}/api/v1/hardware/{source_id}/checkin",
                         headers=hdrs,
                         json={"status_id": 2},
                         timeout=30, verify=_SSL_VERIFY)
    if not ci_r.ok:
        errors.append(f"Source checkin failed: {ci_r.text}")

    # Step 4: Check out target asset to the same user
    co_r = requests.post(f"{base}/api/v1/hardware/{target_id}/checkout",
                         headers=hdrs,
                         json={"checkout_to_type": "user", "assigned_user": user_id},
                         timeout=30, verify=_SSL_VERIFY)
    if not co_r.ok:
        errors.append(f"Target checkout failed: {co_r.text}")

    # Step 5: Transfer license seats
    licenses_transferred = 0
    for lic_id, seat_id in seats_to_transfer:
        del_r = requests.delete(f"{base}/api/v1/licenses/{lic_id}/seats/{seat_id}",
                                headers=hdrs, timeout=30, verify=_SSL_VERIFY)
        if not del_r.ok:
            errors.append(f"License {lic_id} seat checkin failed: {del_r.text}")
            continue
        out_r = requests.post(f"{base}/api/v1/licenses/{lic_id}/checkout",
                              headers=hdrs,
                              json={"checkout_to_type": "asset", "asset_id": target_id},
                              timeout=30, verify=_SSL_VERIFY)
        if out_r.ok:
            licenses_transferred += 1
        else:
            errors.append(f"License {lic_id} checkout to target failed: {out_r.text}")

    # Step 6: Trigger NinjaOne license sync in background
    threading.Thread(target=_do_license_sync, daemon=True).start()

    return jsonify({
        "user_name": user_name,
        "licenses_transferred": licenses_transferred,
        "errors": errors,
    })


# ---------------------------------------------------------------------------
# Sync helper + state
# ---------------------------------------------------------------------------

_last_sync = {"time": None, "result": None}
_last_license_sync = {"time": None, "result": None}


def _build_snipe_payload(device, model_id, status_id):
    """Return a Snipe-IT asset creation payload for a NinjaRMM device dict."""
    device_name = device.get("systemName") or device.get("name") or "Unknown"
    serial = device.get("system", {}).get("serialNumber") or device.get("serialNumber", "")

    os_info = device.get("os") if isinstance(device.get("os"), dict) else {}
    sys_info = device.get("system") if isinstance(device.get("system"), dict) else {}

    notes_parts = []
    if os_info.get("name"):
        os_str = os_info["name"]
        if os_info.get("version"):
            os_str += f" {os_info['version']}"
        notes_parts.append(f"OS: {os_str}")
    if sys_info.get("manufacturer"):
        notes_parts.append(f"Mfr: {sys_info['manufacturer']}")
    if sys_info.get("model"):
        notes_parts.append(f"Model: {sys_info['model']}")
    if sys_info.get("domain"):
        notes_parts.append(f"Domain: {sys_info['domain']}")

    name_parts = device_name.rsplit("-", 1)
    asset_tag = name_parts[-1] if len(name_parts) > 1 and name_parts[-1].isdigit() else serial

    return {
        "name": device_name,
        "asset_tag": asset_tag,
        "serial": serial,
        "notes": " | ".join(notes_parts),
        "model_id": model_id,
        "status_id": status_id,
    }


def _do_sync():
    """Run a full NinjaOne → Snipe-IT sync and return result dict."""
    base_url = os.environ.get("NINJA_BASE_URL", "https://app.ninjarmm.com")
    try:
        default_model_id = int(os.environ.get("SNIPEIT_DEFAULT_MODEL_ID", 1))
        default_status_id = int(os.environ.get("SNIPEIT_DEFAULT_STATUS_ID", 2))
    except ValueError:
        raise ValueError("SNIPEIT_DEFAULT_MODEL_ID or SNIPEIT_DEFAULT_STATUS_ID is not a valid integer")

    created = 0
    updated = 0
    skipped = 0
    errors = []

    # 1. Fetch all NinjaOne devices
    token = _get_ninja_token()
    ninja_resp = requests.get(
        f"{base_url}/api/v2/devices-detailed",
        headers={"Authorization": f"Bearer {token}"},
        timeout=30, verify=_SSL_VERIFY)
    ninja_resp.raise_for_status()
    devices = ninja_resp.json()

    # devices may be a list or a dict with a "devices" key depending on NinjaOne version
    if isinstance(devices, dict):
        devices = devices.get("devices", [])

    # 2. Process each device
    for device in devices:
        device_name = device.get("systemName") or device.get("name") or "Unknown"
        serial = device.get("system", {}).get("serialNumber") or device.get("serialNumber")

        # Skip devices with no serial number
        if not serial:
            skipped += 1
            continue

        try:
            # Search Snipe-IT for this serial
            search_resp = requests.get(
                f"{_snipe_base()}/api/v1/hardware",
                headers=_snipe_headers(),
                params={"search": serial},
                timeout=30, verify=_SSL_VERIFY)
            search_resp.raise_for_status()
            search_data = search_resp.json()

            rows = search_data.get("rows", [])
            matched = [r for r in rows if r.get("serial", "").strip().lower() == serial.strip().lower()]

            if matched:
                # Update existing asset (serial verified exact match)
                existing_id = matched[0]["id"]
                patch_resp = requests.patch(
                    f"{_snipe_base()}/api/v1/hardware/{existing_id}",
                    headers=_snipe_headers(),
                    json={"name": device_name, "notes": device.get("os", {}).get("name", "") if isinstance(device.get("os"), dict) else ""},
                    timeout=30, verify=_SSL_VERIFY)
                patch_resp.raise_for_status()
                updated += 1
            else:
                # Create new asset
                payload = _build_snipe_payload(device, default_model_id, default_status_id)
                create_resp = requests.post(
                    f"{_snipe_base()}/api/v1/hardware",
                    headers=_snipe_headers(),
                    json=payload,
                    timeout=30, verify=_SSL_VERIFY)
                create_resp.raise_for_status()
                created += 1

        except Exception as exc:
            errors.append({"device": device_name, "error": str(exc)})
            continue

    return {"created": created, "updated": updated, "skipped": skipped, "errors": errors}


def _do_license_sync():
    """Read Snipe-IT license assignments and write them to NinjaRMM device custom fields."""
    base_url = os.environ.get("NINJA_BASE_URL", "https://app.ninjarmm.com")
    license_field = os.environ.get("NINJA_LICENSE_FIELD", "licenses")

    updated = 0
    skipped = 0
    errors = []

    # Step 1: Build Ninja serial → device_id map
    token = _get_ninja_token()
    ninja_resp = requests.get(
        f"{base_url}/api/v2/devices-detailed",
        headers={"Authorization": f"Bearer {token}"},
        timeout=30, verify=_SSL_VERIFY)
    ninja_resp.raise_for_status()
    ninja_devices_raw = ninja_resp.json()
    if isinstance(ninja_devices_raw, dict):
        ninja_devices_raw = ninja_devices_raw.get("devices", [])

    ninja_serial_map = {}
    for device in ninja_devices_raw:
        serial = (
            device.get("system", {}).get("serialNumber")
            or device.get("serialNumber") or ""
        ).strip()
        if serial:
            ninja_serial_map[serial.lower()] = device["id"]

    # Step 2: Paginate Snipe-IT licenses and collect seat assignments
    device_licenses = {}  # ninja_device_id -> [license_name, ...]
    license_offset = 0
    license_limit = 500

    while True:
        lic_resp = requests.get(
            f"{_snipe_base()}/api/v1/licenses",
            headers=_snipe_headers(),
            params={"limit": license_limit, "offset": license_offset},
            timeout=30, verify=_SSL_VERIFY)
        lic_resp.raise_for_status()
        licenses = lic_resp.json().get("rows", [])
        if not licenses:
            break

        for lic in licenses:
            lic_id = lic.get("id")
            lic_name = lic.get("name") or f"License #{lic_id}"
            try:
                seat_offset = 0
                seat_limit = 500
                while True:
                    seat_resp = requests.get(
                        f"{_snipe_base()}/api/v1/licenses/{lic_id}/seats",
                        headers=_snipe_headers(),
                        params={"limit": seat_limit, "offset": seat_offset},
                        timeout=30, verify=_SSL_VERIFY)
                    seat_resp.raise_for_status()
                    seats = seat_resp.json().get("rows", [])
                    if not seats:
                        break
                    for seat in seats:
                        assigned_asset = seat.get("assigned_asset")
                        if not assigned_asset:
                            continue
                        serial = (assigned_asset.get("serial") or "").strip()
                        if not serial:
                            continue
                        ninja_id = ninja_serial_map.get(serial.lower())
                        if ninja_id is None:
                            continue
                        device_licenses.setdefault(ninja_id, []).append(lic_name)
                    if len(seats) < seat_limit:
                        break
                    seat_offset += seat_limit
            except Exception as exc:
                errors.append({"license": lic_name, "error": str(exc)})
                continue

        if len(licenses) < license_limit:
            break
        license_offset += license_limit

    # Step 3: PATCH NinjaRMM devices
    for ninja_id, lic_names in device_licenses.items():
        field_value = "\n".join(sorted(set(lic_names)))
        try:
            patch_resp = requests.patch(
                f"{base_url}/api/v2/device/{ninja_id}",
                headers=_ninja_headers(),
                json={"customFields": {license_field: field_value}},
                timeout=30, verify=_SSL_VERIFY)
            if not patch_resp.ok:
                errors.append({
                    "ninja_device_id": ninja_id,
                    "error": f"PATCH {patch_resp.status_code}: {patch_resp.text[:200]}",
                })
                continue
            updated += 1
        except Exception as exc:
            errors.append({"ninja_device_id": ninja_id, "error": str(exc)})

    skipped = max(0, len(ninja_serial_map) - len(device_licenses))
    return {"updated": updated, "skipped": skipped, "errors": errors}


def _sync_worker(interval_seconds):
    while True:
        time.sleep(interval_seconds)
        try:
            result = _do_sync()
            _last_sync["time"] = time.time()
            _last_sync["result"] = result
            app.logger.info("Auto-sync complete: %s", result)
        except Exception as exc:
            app.logger.error("Auto-sync error: %s", exc)


def _license_sync_worker(interval_seconds):
    while True:
        time.sleep(interval_seconds)
        try:
            result = _do_license_sync()
            _last_license_sync["time"] = time.time()
            _last_license_sync["result"] = result
            app.logger.info("Auto-license-sync complete: %s", result)
        except Exception as exc:
            app.logger.error("Auto-license-sync error: %s", exc)


# ---------------------------------------------------------------------------
# Sync routes
# ---------------------------------------------------------------------------

@app.route("/api/sync", methods=["POST"])
def sync():
    try:
        result = _do_sync()
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 500
    except requests.RequestException as exc:
        return jsonify({"error": f"Failed to fetch NinjaOne devices: {exc}"}), 502
    _last_sync["time"] = time.time()
    _last_sync["result"] = result
    return jsonify(result)


@app.route("/api/sync/status")
def sync_status():
    return jsonify({
        "last_run": _last_sync["time"],
        "result": _last_sync["result"],
        "interval_minutes": int(os.environ.get("SYNC_INTERVAL_MINUTES", "15")),
    })


@app.route("/api/sync/licenses", methods=["POST"])
def sync_licenses():
    try:
        result = _do_license_sync()
    except requests.RequestException as exc:
        return jsonify({"error": f"Failed to fetch data: {exc}"}), 502
    _last_license_sync["time"] = time.time()
    _last_license_sync["result"] = result
    return jsonify(result)


@app.route("/api/sync/license-status")
def license_sync_status():
    return jsonify({
        "last_run": _last_license_sync["time"],
        "result": _last_license_sync["result"],
        "interval_minutes": int(os.environ.get("LICENSE_SYNC_INTERVAL_MINUTES", "60")),
    })


@app.route("/api/bulk-import", methods=["POST"])
def bulk_import():
    """Import all NinjaOne devices into Snipe-IT, skipping ones that already exist."""
    try:
        default_model_id = int(os.environ.get("SNIPEIT_DEFAULT_MODEL_ID", 1))
        default_status_id = int(os.environ.get("SNIPEIT_DEFAULT_STATUS_ID", 2))
    except ValueError:
        return jsonify({"error": "SNIPEIT_DEFAULT_MODEL_ID or SNIPEIT_DEFAULT_STATUS_ID is not a valid integer"}), 500

    try:
        token = _get_ninja_token()
        base_url = os.environ.get("NINJA_BASE_URL", "https://app.ninjarmm.com")
        ninja_resp = requests.get(
            f"{base_url}/api/v2/devices-detailed",
            headers={"Authorization": f"Bearer {token}"},
            timeout=60, verify=_SSL_VERIFY)
        ninja_resp.raise_for_status()
        raw = ninja_resp.json()
        devices = raw if isinstance(raw, list) else raw.get("devices", [])
    except requests.RequestException as exc:
        return jsonify({"error": f"Failed to fetch NinjaOne devices: {exc}"}), 502

    created = already_exists = skipped_no_serial = 0
    errors = []

    for device in devices:
        device_name = device.get("systemName") or device.get("name") or "Unknown"
        sys_info = device.get("system") if isinstance(device.get("system"), dict) else {}
        serial = sys_info.get("serialNumber") or device.get("serialNumber")

        if not serial:
            skipped_no_serial += 1
            continue

        try:
            search_resp = requests.get(
                f"{_snipe_base()}/api/v1/hardware",
                headers=_snipe_headers(),
                params={"search": serial},
                timeout=30, verify=_SSL_VERIFY)
            search_resp.raise_for_status()
            rows = search_resp.json().get("rows", [])
            matched = [r for r in rows if r.get("serial", "").strip().lower() == serial.strip().lower()]

            if matched:
                already_exists += 1
            else:
                payload = _build_snipe_payload(device, default_model_id, default_status_id)
                cr = requests.post(
                    f"{_snipe_base()}/api/v1/hardware",
                    headers=_snipe_headers(),
                    json=payload,
                    timeout=30, verify=_SSL_VERIFY)
                cr.raise_for_status()
                cd = cr.json()
                if cd.get("status") == "error":
                    errors.append({"device": device_name, "error": str(cd.get("messages") or cd.get("message") or "unknown")})
                else:
                    created += 1
        except Exception as exc:
            errors.append({"device": device_name, "error": str(exc)})

    return jsonify({
        "created": created,
        "already_exists": already_exists,
        "skipped_no_serial": skipped_no_serial,
        "errors": errors,
    })


@app.route("/api/ninja/bulk-add-to-snipe", methods=["POST"])
def ninja_bulk_add_to_snipe():
    data = request.get_json(silent=True) or {}
    requested_ids = {str(i) for i in data.get("device_ids", [])}
    if not requested_ids:
        return jsonify({"error": "No device_ids provided"}), 400

    try:
        default_model_id = int(os.environ.get("SNIPEIT_DEFAULT_MODEL_ID", 1))
        default_status_id = int(os.environ.get("SNIPEIT_DEFAULT_STATUS_ID", 2))
    except ValueError:
        return jsonify({"error": "SNIPEIT_DEFAULT_MODEL_ID or SNIPEIT_DEFAULT_STATUS_ID is not a valid integer"}), 500

    # Fetch NinjaOne devices once
    base_url = os.environ.get("NINJA_BASE_URL", "https://app.ninjarmm.com")
    try:
        token = _get_ninja_token()
        ninja_resp = requests.get(
            f"{base_url}/api/v2/devices-detailed",
            headers={"Authorization": f"Bearer {token}"},
            timeout=30, verify=_SSL_VERIFY)
        ninja_resp.raise_for_status()
        all_devices = ninja_resp.json()
    except requests.RequestException as exc:
        return jsonify({"error": f"Failed to fetch NinjaOne devices: {exc}"}), 502

    if isinstance(all_devices, dict):
        all_devices = all_devices.get("devices", [])

    # Filter to requested IDs
    devices = [d for d in all_devices if str(d.get("id")) in requested_ids]

    created = 0
    already_exists = 0
    skipped_no_serial = 0
    errors = []

    for device in devices:
        device_name = device.get("systemName") or device.get("name") or "Unknown"
        serial = device.get("system", {}).get("serialNumber") or device.get("serialNumber")

        if not serial:
            skipped_no_serial += 1
            continue

        try:
            # Check if serial already in Snipe-IT
            search_resp = requests.get(
                f"{_snipe_base()}/api/v1/hardware",
                headers=_snipe_headers(),
                params={"search": serial},
                timeout=30, verify=_SSL_VERIFY)
            search_resp.raise_for_status()
            rows = search_resp.json().get("rows", [])
            matched = [r for r in rows if r.get("serial", "").strip().lower() == serial.strip().lower()]

            if matched:
                already_exists += 1
            else:
                payload = _build_snipe_payload(device, default_model_id, default_status_id)
                create_resp = requests.post(
                    f"{_snipe_base()}/api/v1/hardware",
                    headers=_snipe_headers(),
                    json=payload,
                    timeout=30, verify=_SSL_VERIFY)
                create_resp.raise_for_status()
                create_data = create_resp.json()
                if create_data.get("status") == "error":
                    msg = create_data.get("messages") or create_data.get("message") or "unknown error"
                    errors.append({"device": device_name, "error": f"Snipe-IT: {msg}"})
                else:
                    created += 1

        except Exception as exc:
            errors.append({"device": device_name, "error": str(exc)})

    return jsonify({
        "created": created,
        "already_exists": already_exists,
        "skipped_no_serial": skipped_no_serial,
        "errors": errors,
    })


# ---------------------------------------------------------------------------
# Diagnostic endpoint (temporary — remove before production)
# ---------------------------------------------------------------------------

@app.route("/api/debug")
def debug_connections():
    result = {}

    # Test Snipe-IT
    try:
        resp = requests.get(
            f"{_snipe_base()}/api/v1/hardware",
            headers=_snipe_headers(),
            params={"limit": 1},
            timeout=30, verify=_SSL_VERIFY)
        result["snipeit"] = {"status": resp.status_code, "ok": resp.ok, "body_preview": resp.text[:300]}
    except Exception as exc:
        result["snipeit"] = {"error": str(exc)}

    # Test NinjaOne token
    try:
        token = _get_ninja_token()
        result["ninjaone_token"] = {"ok": True, "token_preview": token[:10] + "..."}
    except Exception as exc:
        result["ninjaone_token"] = {"error": str(exc)}

    # Test NinjaOne devices
    try:
        base_url = os.environ.get("NINJA_BASE_URL", "https://app.ninjarmm.com")
        resp = requests.get(
            f"{base_url}/api/v2/devices",
            headers={"Authorization": f"Bearer {_ninja_token_cache.get('access_token', '')}"},
            timeout=30, verify=_SSL_VERIFY)
        result["ninjaone_devices"] = {"status": resp.status_code, "ok": resp.ok, "body_preview": resp.text[:300]}
    except Exception as exc:
        result["ninjaone_devices"] = {"error": str(exc)}

    result["env"] = {
        "SNIPEIT_URL": os.environ.get("SNIPEIT_URL", "(not set)"),
        "NINJA_BASE_URL": os.environ.get("NINJA_BASE_URL", "https://app.ninjarmm.com (default)"),
        "NINJA_CLIENT_ID": ("set" if os.environ.get("NINJA_CLIENT_ID") else "NOT SET"),
        "SNIPEIT_TOKEN": ("set" if os.environ.get("SNIPEIT_TOKEN") else "NOT SET"),
    }

    return jsonify(result)


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    interval = int(os.environ.get("SYNC_INTERVAL_MINUTES", "15")) * 60
    if interval > 0:
        t = threading.Thread(target=_sync_worker, args=(interval,), daemon=True)
        t.start()
    license_interval = int(os.environ.get("LICENSE_SYNC_INTERVAL_MINUTES", "60")) * 60
    if license_interval > 0:
        lt = threading.Thread(target=_license_sync_worker, args=(license_interval,), daemon=True)
        lt.start()
    app.run(debug=os.environ.get("FLASK_DEBUG", "false").lower() == "true")
