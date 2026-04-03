import os, requests, urllib3
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

SSL_VERIFY = os.environ.get("SSL_VERIFY", "false").lower() != "false"
SNIPE_BASE = os.environ.get("SNIPEIT_URL", "").rstrip("/")
NINJA_BASE = os.environ.get("NINJA_BASE_URL", "https://app.ninjarmm.com")
DEFAULT_MODEL_ID = int(os.environ.get("SNIPEIT_DEFAULT_MODEL_ID", 1))
DEFAULT_STATUS_ID = int(os.environ.get("SNIPEIT_DEFAULT_STATUS_ID", 2))


def snipe_headers():
    return {
        "Authorization": f"Bearer {os.environ.get('SNIPEIT_TOKEN')}",
        "Accept": "application/json",
        "Content-Type": "application/json",
    }


def get_ninja_token():
    resp = requests.post(
        f"{NINJA_BASE}/ws/oauth/token",
        data={
            "grant_type": "client_credentials",
            "client_id": os.environ.get("NINJA_CLIENT_ID"),
            "client_secret": os.environ.get("NINJA_CLIENT_SECRET"),
            "scope": "monitoring",
        },
        timeout=30, verify=SSL_VERIFY)
    resp.raise_for_status()
    return resp.json()["access_token"]


print("Fetching NinjaOne devices...")
token = get_ninja_token()
resp = requests.get(
    f"{NINJA_BASE}/api/v2/devices-detailed",
    headers={"Authorization": f"Bearer {token}"},
    timeout=60, verify=SSL_VERIFY)
resp.raise_for_status()
raw = resp.json()
devices = raw if isinstance(raw, list) else raw.get("devices", [])
print(f"Got {len(devices)} devices\n")

created = already_exists = skipped_no_serial = 0
errors = []

for i, device in enumerate(devices, 1):
    device_name = device.get("systemName") or device.get("name") or "Unknown"
    serial = (device.get("system") or {}).get("serialNumber") or device.get("serialNumber")

    if not serial:
        skipped_no_serial += 1
        continue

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
    notes = " | ".join(notes_parts)

    name_parts = device_name.rsplit("-", 1)
    asset_tag = name_parts[-1] if len(name_parts) > 1 and name_parts[-1].isdigit() else serial

    try:
        search_resp = requests.get(
            f"{SNIPE_BASE}/api/v1/hardware",
            headers=snipe_headers(),
            params={"search": serial},
            timeout=30, verify=SSL_VERIFY)
        search_resp.raise_for_status()
        rows = search_resp.json().get("rows", [])
        matched = [r for r in rows if r.get("serial", "").strip().lower() == serial.strip().lower()]

        if matched:
            already_exists += 1
        else:
            cr = requests.post(
                f"{SNIPE_BASE}/api/v1/hardware",
                headers=snipe_headers(),
                json={
                    "name": device_name,
                    "asset_tag": asset_tag,
                    "serial": serial,
                    "notes": notes,
                    "model_id": DEFAULT_MODEL_ID,
                    "status_id": DEFAULT_STATUS_ID,
                },
                timeout=30, verify=SSL_VERIFY)
            cr.raise_for_status()
            cd = cr.json()
            if cd.get("status") == "error":
                msg = cd.get("messages") or cd.get("message") or "unknown"
                errors.append({"device": device_name, "error": str(msg)})
            else:
                created += 1

    except Exception as exc:
        errors.append({"device": device_name, "error": str(exc)})

    if i % 50 == 0:
        print(f"[{i}/{len(devices)}] created={created} exists={already_exists} skipped={skipped_no_serial} errors={len(errors)}")

print(f"\nDone.")
print(f"  Created:          {created}")
print(f"  Already in Snipe: {already_exists}")
print(f"  Skipped (no SN):  {skipped_no_serial}")
print(f"  Errors:           {len(errors)}")
if errors:
    print("\nFirst 10 errors:")
    for e in errors[:10]:
        print(f"  {e['device']}: {e['error']}")
