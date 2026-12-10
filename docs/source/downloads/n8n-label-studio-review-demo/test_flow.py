"""Send a sample invoice and either review it in the UI or submit answers through the API."""
import argparse
import base64
import io
import json
import os
import time
import urllib.request
import uuid

from PIL import Image, ImageDraw, ImageFont

def crop(label, text):
    """Fake 'region crop' of a scanned invoice: what the reviewer sees next to the extracted value."""
    img = Image.new("RGB", (520, 70), (250, 248, 240))
    d = ImageDraw.Draw(img)
    try:
        f1, f2 = ImageFont.truetype("arial.ttf", 14), ImageFont.truetype("cour.ttf", 26)
    except OSError:
        f1 = f2 = ImageFont.load_default()
    d.text((10, 6), label, fill=(90, 90, 90), font=f1)
    d.text((10, 28), text, fill=(20, 20, 60), font=f2)
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def call(url, data=None, method=None, headers=None):
    req = urllib.request.Request(url, data=json.dumps(data).encode() if data is not None else None,
                                 headers=headers or {"Content-Type": "application/json"}, method=method)
    with urllib.request.urlopen(req, timeout=15) as r:
        body = r.read()
        return json.loads(body) if body else None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-id", type=int, required=True)
    parser.add_argument("--n8n-url", default="http://localhost:5678")
    parser.add_argument("--label-studio-url", default="http://localhost:8081")
    parser.add_argument("--ui", action="store_true", help="Send the invoice and review it in Label Studio.")
    args = parser.parse_args()
    token = os.environ.get("LABEL_STUDIO_LEGACY_TOKEN")
    if not args.ui and not token:
        parser.error("set LABEL_STUDIO_LEGACY_TOKEN or use --ui")

    n8n_url = args.n8n_url.rstrip("/")
    label_studio_url = args.label_studio_url.rstrip("/")
    inv_id = f"INV-{uuid.uuid4().hex[:12]}"
    invoice = {"invoice_id": inv_id, "fields": [
        {"name": "vendor", "value": "Northwind Supplies Ltd", "confidence": 0.97, "crop": crop("Vendor", "Northwind Supplies Ltd")},
        {"name": "invoice_number", "value": "NW-20931", "confidence": 0.93, "crop": crop("Invoice #", "NW-20931")},
        # OCR read 1,248.00 as 1,240.00 -> reviewer must fix it
        {"name": "total", "value": "1,240.00", "confidence": 0.62, "crop": crop("Total due (USD)", "1,248.00")},
        # low confidence but actually right -> reviewer confirms
        {"name": "due_date", "value": "2026-12-31", "confidence": 0.71, "crop": crop("Due date", "31 Dec 2026")},
    ]}
    call(f"{n8n_url}/webhook/invoice-in", invoice)
    print("Sent", inv_id)
    if args.ui:
        print("Review the total and due_date tasks at", f"{label_studio_url}/projects/{args.project_id}/data")
        return

    headers = {"Authorization": f"Token {token}", "Content-Type": "application/json"}
    tasks_url = f"{label_studio_url}/api/tasks?project={args.project_id}&fields=all&page_size=100"
    deadline = time.monotonic() + 15
    while True:
        response = call(tasks_url, headers=headers)
        tasks = response["tasks"] if isinstance(response, dict) else response
        invoice_tasks = [task for task in tasks if task["data"].get("invoice_id") == inv_id]
        if sorted(task["data"]["field"] for task in invoice_tasks) == ["due_date", "total"]:
            break
        if time.monotonic() >= deadline:
            raise SystemExit(f"Expected total and due_date tasks for {inv_id}. Check the main n8n execution.")
        time.sleep(1)

    for task in invoice_tasks:
        field = task["data"]["field"]
        verdict = "Wrong" if field == "total" else "Correct"
        result = [{"from_name": "verdict", "to_name": "extracted", "type": "choices",
                   "value": {"choices": [verdict]}}]
        if verdict == "Wrong":
            result.append({"from_name": "fixed", "to_name": "extracted", "type": "textarea",
                           "value": {"text": ["1,248.00"]}})
        call(f"{label_studio_url}/api/tasks/{task['id']}/annotations", {"result": result}, "POST", headers)
        print("Reviewed", field)
        time.sleep(2)
    print(f"Open Executions in the main n8n workflow and check Merge corrections for {inv_id}.")


if __name__ == "__main__":
    main()
