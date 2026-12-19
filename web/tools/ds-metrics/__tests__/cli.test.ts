import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { DS_RULES } from "../../ds-check/rules";
import { TEMPLATE_CATALOG } from "../../ds-check/templates";
import { MARKER } from "../compare";

const lsoWebRoot = path.resolve(import.meta.dir, "../../..");
const repoRoot = path.resolve(lsoWebRoot, "../../..");
// The CLI reads the Biome configs for both webs from the tool checkout.
const bothWebs = fs.existsSync(path.join(repoRoot, "services/lse/web/package.json"));
describe.skipIf(!bothWebs)("ds:metrics", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-metrics-cli-"));
  const head = path.join(dir, "head.json");

  const run = (...args: string[]) =>
    Bun.spawnSync(["bun", "tools/ds-metrics/cli.ts", "--repo", dir, ...args], {
      cwd: lsoWebRoot,
      stdout: "pipe",
      stderr: "pipe",
    });
  let r: ReturnType<typeof run>;
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  beforeAll(() => {
    // Keep the CLI, both real scanners and the manifest. The metrics job scans the full checkout.
    for (const web of ["lse", "lso"]) {
      const app = path.join(dir, "services", web, "web/apps/labelstudio/src");
      fs.mkdirSync(app, { recursive: true });
      fs.writeFileSync(path.resolve(app, "../../../.gitignore"), "node_modules/\n");
      fs.writeFileSync(path.join(app, "App.tsx"), "export const App = () => <button>Save</button>;");
    }
    const template = path.join(dir, TEMPLATE_CATALOG, "sample");
    fs.mkdirSync(template, { recursive: true });
    fs.writeFileSync(path.join(template, "Screen.jsx"), "export const Screen = () => <select />;");
    r = run("--json", "--commit", "test0000", "--date", "2026-11-06T00:00:00Z", "--pr", "7", "--out", head);
  });

  test("--json prints one deterministic snapshot of the checkout with the schema", () => {
    expect(r.exitCode, r.stderr.toString()).toBe(0);
    const snap = JSON.parse(r.stdout.toString());
    expect(Object.keys(snap)).toEqual([
      "version",
      "commit",
      "date",
      "pr",
      "prs",
      "totals",
      "rules",
      "clusters",
      "areas",
      "goals",
      "measured_rules",
    ]);
    expect(snap.measured_rules).toEqual([...DS_RULES]);
    expect(snap).toMatchObject({ version: 1, commit: "test0000", pr: 7 });
    expect(snap.totals.violations).toBe(Object.values(snap.rules as Record<string, number>).reduce((a, b) => a + b, 0));
    expect(Object.keys(snap.goals)).toEqual([
      "primitive_implementations_outside_ds",
      "ds_components",
      "raw_controls_lse_app",
      "legacy_icons",
      "raw_controls_templates",
      "forms_on_kit",
      "files_importing_form_engine",
      "raw_inputs",
    ]);
    expect(snap.areas["lse/app"]).toEqual({ violations: expect.any(Number) });
    expect(snap.areas["lse/app"].violations).toBeGreaterThan(0);
    expect(snap.goals.raw_controls_templates.value).toBe(1);
    expect(snap.goals.raw_controls_lse_app.value).toBe(1);
    expect(snap.areas["lse/templates"].violations).toBe(snap.goals.raw_controls_templates.value);
    expect(fs.existsSync(head)).toBe(true);
  });

  test("--from with --compare renders the comment without recomputing", () => {
    const r = run("--from", head, "--compare", head);
    expect(r.exitCode, r.stderr.toString()).toBe(0);
    expect(r.stdout.toString().startsWith(MARKER)).toBe(true);
    expect(r.stdout.toString()).toContain("no change");
  });

  test("--append writes the line once", () => {
    const history = path.join(dir, "history.ndjson");
    expect(run("--from", head, "--append", history).stdout.toString()).toContain("appended");
    expect(run("--from", head, "--append", history).stdout.toString()).toContain("already present");
    expect(fs.readFileSync(history, "utf-8").trim().split("\n")).toHaveLength(1);
  });

  test("--upsert replaces the line of the same commit", () => {
    const history = path.join(dir, "upsert.ndjson");
    const stale = { ...JSON.parse(fs.readFileSync(head, "utf-8")), measured_rules: ["color-literal"] };
    fs.writeFileSync(history, `${JSON.stringify(stale)}\n`);
    expect(run("--from", head, "--upsert", history).stdout.toString()).toContain("replaced");
    const lines = fs.readFileSync(history, "utf-8").trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]).measured_rules).toEqual([...DS_RULES]);
  });

  test("--stale lists the commits measured without one of today's rules, oldest first", () => {
    const history = path.join(dir, "stale.ndjson");
    const current = JSON.parse(fs.readFileSync(head, "utf-8"));
    const lines = [
      { ...current, commit: "new1", date: "2026-11-03T00:00:00Z" },
      { ...current, commit: "old2", date: "2026-11-02T00:00:00Z", measured_rules: ["color-literal"] },
      { ...current, commit: "old1", date: "2026-11-01T00:00:00Z", measured_rules: undefined },
    ];
    fs.writeFileSync(history, lines.map((l) => `${JSON.stringify(l)}\n`).join(""));
    const r = run("--stale", history);
    expect(r.exitCode, r.stderr.toString()).toBe(0);
    expect(r.stdout.toString().trim().split("\n")).toEqual(["old1", "old2"]);
  });

  test("a missing base snapshot is a tool error", () => {
    const r = run("--from", head, "--compare", path.join(dir, "missing.json"));
    expect(r.exitCode).toBe(2);
    expect(r.stderr.toString()).toContain("not found");
  });
});
