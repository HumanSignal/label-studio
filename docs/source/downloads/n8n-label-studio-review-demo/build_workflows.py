"""Build the two n8n workflow JSON files for the invoice field-review demo.

Flow A "Invoice review - main":
  Webhook (invoice extraction result) -> split fields by confidence ->
  no low fields: auto-approve -> done
  low fields: create one Label Studio task per field (carrying $execution.resumeUrl) -> Wait (resume on webhook, 48h cap)
  -> merge reviewer corrections -> final invoice JSON

Flow B "Invoice review - Label Studio router":
  Webhook (Label Studio ANNOTATION_CREATED) -> list tasks of the project -> if every field task of that invoice
  is annotated, POST the corrections to the waiting execution's resume URL.
"""
import json
from pathlib import Path

LS = "http://label-studio:8080"          # container name on the shared docker network
PROJECT = 1
TOKEN_HDR = {"name": "Authorization", "value": "Token YOUR_LABEL_STUDIO_LEGACY_TOKEN"}
THRESHOLD = 0.85
OUT = Path(__file__).parent


def node(name, typ, ver, pos, params, **extra):
    n = {"parameters": params, "name": name, "type": typ, "typeVersion": ver, "position": pos,
         "id": name.lower().replace(" ", "-")[:36]}
    n.update(extra)
    return n


SPLIT_JS = f"""
// Input: {{ invoice_id, fields: [{{ name, value, confidence, crop }}] }}
const body = $json.body ?? $json;
const threshold = {THRESHOLD};
const fields = body.fields || [];
const low = fields.filter(f => Number(f.confidence) < threshold);
return [{{ json: {{
  invoice_id: body.invoice_id,
  fields,
  low_fields: low.map(f => f.name),
  needs_review: low.length > 0,
}} }}];
"""

TASKS_JS = """
// One Label Studio task per low-confidence field. Every task carries the resume URL of THIS execution,
// so the router can wake it up once all fields of the invoice are reviewed.
const inv = $json;
const resumeUrl = $execution.resumeUrl;
const low = inv.fields.filter(f => inv.low_fields.includes(f.name));
return [{ json: { tasks: low.map(f => ({ data: {
  invoice_id: inv.invoice_id,
  field: f.name,
  value: String(f.value),
  confidence: Number(f.confidence).toFixed(2),
  image: f.crop || '',
  resume_url: resumeUrl,
  fields_to_review: low.length,
}})) } }];
"""

MERGE_JS = """
// Runs after the Wait node. $json is the body the router POSTed (or empty if the 48h cap hit).
const inv = $('Split by confidence').first().json;
const fixes = ($json.body && $json.body.corrections) || {};
const timedOut = Object.keys(fixes).length === 0;
const fields = inv.fields.map(f => {
  if (!inv.low_fields.includes(f.name)) return { name: f.name, value: f.value, source: 'model' };
  if (timedOut) return { name: f.name, value: f.value, source: 'unreviewed' };
  const c = fixes[f.name];
  return { name: f.name, value: c.value, source: c.verdict === 'Correct' ? 'model, confirmed' : 'human fix' };
});
return [{ json: {
  invoice_id: inv.invoice_id,
  status: timedOut ? 'needs_manual_review' : 'approved',
  fields,
} }];
"""

AUTO_JS = """
const inv = $json;
return [{ json: { invoice_id: inv.invoice_id, status: 'auto_approved',
  fields: inv.fields.map(f => ({ name: f.name, value: f.value, source: 'model' })) } }];
"""

ROUTER_JS = """
// $('LS webhook') = the ANNOTATION_CREATED payload; $json = list of tasks in the project (fields=all).
const hook = $('LS webhook').first().json.body;
const { invoice_id: invoiceId, resume_url: resumeUrl, fields_to_review: expected } = hook.task.data;
// The HTTP node turns a JSON array response into one item per task; an object response stays one item.
const items = $input.all().map(i => i.json);
const all = (items.length === 1 && (items[0].tasks || items[0].results)) ? (items[0].tasks || items[0].results) : items;
const mine = all.filter(t => t.data?.invoice_id === invoiceId && t.data?.resume_url === resumeUrl);
const done = mine.filter(t => (t.annotations || []).some(a => !a.was_cancelled));
if (mine.length === 0 || done.length !== mine.length || done.length !== Number(expected)) {
  return [];   // still waiting for other fields of this invoice
}
const corrections = {};
for (const t of mine) {
  const ann = t.annotations.filter(a => !a.was_cancelled).slice(-1)[0];
  const verdict = (ann.result.find(r => r.from_name === 'verdict')?.value.choices || [])[0];
  const typed = ann.result.find(r => r.from_name === 'fixed')?.value.text?.[0]?.trim();
  if (verdict !== 'Correct' && (verdict !== 'Wrong' || !typed)) return [];
  corrections[t.data.field] = {
    verdict,
    value: verdict === 'Wrong' ? typed : t.data.value,
    reviewer: ann.completed_by,
  };
}
return [{ json: { resume_url: mine[0].data.resume_url, invoice_id: invoiceId, corrections } }];
"""


def main_flow():
    nodes = [
        node("Invoice in", "n8n-nodes-base.webhook", 2, [0, 300],
             {"httpMethod": "POST", "path": "invoice-in", "responseMode": "onReceived", "options": {}},
             webhookId="b1c0a7a2-1111-4a8e-9e10-000000000001"),
        node("Split by confidence", "n8n-nodes-base.code", 2, [220, 300], {"jsCode": SPLIT_JS}),
        node("Any low field?", "n8n-nodes-base.if", 2.2, [440, 300], {
            "conditions": {
                "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "strict", "version": 2},
                "conditions": [{"id": "c1", "leftValue": "={{ $json.needs_review }}", "rightValue": "",
                                "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
                "combinator": "and"},
            "options": {}}),
        node("Build review tasks", "n8n-nodes-base.code", 2, [660, 200], {"jsCode": TASKS_JS}),
        node("Create Label Studio tasks", "n8n-nodes-base.httpRequest", 4.2, [880, 200], {
            "method": "POST", "url": f"{LS}/api/projects/{PROJECT}/import",
            "sendHeaders": True, "headerParameters": {"parameters": [TOKEN_HDR]},
            "sendBody": True, "specifyBody": "json", "jsonBody": "={{ JSON.stringify($json.tasks) }}",
            "options": {}}),
        node("Wait for reviewer", "n8n-nodes-base.wait", 1.1, [1100, 200], {
            "resume": "webhook", "httpMethod": "POST", "limitWaitTime": True,
            "limitType": "afterTimeInterval", "resumeAmount": 48, "resumeUnit": "hours", "options": {}},
            webhookId="b1c0a7a2-1111-4a8e-9e10-000000000002"),
        node("Merge corrections", "n8n-nodes-base.code", 2, [1320, 200], {"jsCode": MERGE_JS}),
        node("Auto-approve", "n8n-nodes-base.code", 2, [660, 420], {"jsCode": AUTO_JS}),
    ]
    c = lambda a, b, i=0: (a, b, i)
    links = [c("Invoice in", "Split by confidence"), c("Split by confidence", "Any low field?"),
             c("Any low field?", "Build review tasks", 0), c("Any low field?", "Auto-approve", 1),
             c("Build review tasks", "Create Label Studio tasks"), c("Create Label Studio tasks", "Wait for reviewer"),
             c("Wait for reviewer", "Merge corrections")]
    return {"name": "Invoice review - main", "nodes": nodes, "connections": conns(links),
            "settings": {"executionOrder": "v1", "saveDataSuccessExecution": "all"}}


def router_flow():
    nodes = [
        node("LS webhook", "n8n-nodes-base.webhook", 2, [0, 300],
             {"httpMethod": "POST", "path": "ls-annotation", "responseMode": "onReceived", "options": {}},
             webhookId="b1c0a7a2-1111-4a8e-9e10-000000000003"),
        node("List project tasks", "n8n-nodes-base.httpRequest", 4.2, [220, 300], {
            "method": "GET", "url": f"={LS}/api/tasks?project={{{{ $json.body.project.id }}}}&fields=all&page_size=100",
            "sendHeaders": True, "headerParameters": {"parameters": [TOKEN_HDR]}, "options": {}},
            alwaysOutputData=False),
        node("All fields reviewed?", "n8n-nodes-base.code", 2, [440, 300],
             {"jsCode": ROUTER_JS, "mode": "runOnceForAllItems"}),
        node("Resume main workflow", "n8n-nodes-base.httpRequest", 4.2, [660, 300], {
            "method": "POST", "url": "={{ $json.resume_url }}",
            "sendBody": True, "specifyBody": "json",
            "jsonBody": "={{ JSON.stringify({ corrections: $json.corrections }) }}", "options": {}},
            onError="continueRegularOutput"),
    ]
    links = [("LS webhook", "List project tasks", 0), ("List project tasks", "All fields reviewed?", 0),
             ("All fields reviewed?", "Resume main workflow", 0)]
    return {"name": "Invoice review - Label Studio router", "nodes": nodes, "connections": conns(links),
            "settings": {"executionOrder": "v1", "saveDataSuccessExecution": "all"}}


def conns(links):
    out = {}
    for a, b, i in links:
        main = out.setdefault(a, {"main": []})["main"]
        while len(main) <= i:
            main.append([])
        main[i].append({"node": b, "type": "main", "index": 0})
    return out


if __name__ == "__main__":
    for wf, fn in ((main_flow(), "workflow-main.json"), (router_flow(), "workflow-router.json")):
        (OUT / fn).write_text(json.dumps(wf, indent=2) + "\n", encoding="utf-8")
        print("wrote", fn)
