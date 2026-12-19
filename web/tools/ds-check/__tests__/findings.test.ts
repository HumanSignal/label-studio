import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "bun:test";
import { annotate } from "../findings";

const finding = (rule: string, message: string) => ({ file: "apps/x.tsx", line: 1, rule, message });

describe("annotate", () => {
  test("raw controls carry the element and the component to use", () => {
    expect(
      annotate(finding("raw-control", "Use Button from @humansignal/ui (look filled), not a raw <button>.")),
    ).toMatchObject({
      element: "button",
      component: "Button",
    });
    expect(annotate(finding("raw-control", "Use Select from @humansignal/ui, not a raw <select>."))).toMatchObject({
      element: "select",
      component: "Select",
    });
    expect(annotate(finding("raw-control", "Use DataTable from @humansignal/ui, not a raw <table>."))).toMatchObject({
      element: "table",
      component: "DataTable",
    });
    expect(
      annotate(
        finding("raw-control", "Use Checkbox from @humansignal/ui (Toggle for a setting), not a raw checkbox input."),
      ),
    ).toMatchObject({ element: "checkbox", component: "Checkbox" });
    expect(annotate(finding("raw-control", "something about a raw radio input")).element).toBeUndefined();
  });

  test("replaced and deprecated imports carry the component", () => {
    expect(
      annotate(
        finding(
          "replaced-import",
          "Menu (via ../Menu) is a local copy that Dropdown replaces: import Dropdown from @humansignal/ui.",
        ),
      ),
    ).toMatchObject({ component: "Dropdown" });
    expect(
      annotate(finding("deprecated-import", "Userpic is deprecated: use Avatar from @humansignal/ui.")),
    ).toMatchObject({
      component: "Avatar",
    });
  });

  test("rules without a component stay as they are", () => {
    const f = finding("color-literal", "Colour literal #fff: use a semantic token.");
    expect(annotate(f)).toEqual(f);
  });
});

// ds:check only runs in the monorepo.
const inMonorepo = fs.existsSync(path.resolve(import.meta.dir, "../../../../../../services/lso/web"));

describe.skipIf(!inMonorepo)("ds:check --all --json", () => {
  test("lists every finding with its annotations", () => {
    const webRoot = path.resolve(import.meta.dir, "../../..");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-findings-"));
    const app = path.join(dir, "services/lso/web/apps/labelstudio/src");
    try {
      fs.mkdirSync(app, { recursive: true });
      fs.writeFileSync(path.resolve(app, "../../../.gitignore"), "node_modules/\n");
      fs.writeFileSync(
        path.join(app, "App.tsx"),
        'export const App = () => <><button>Save</button><select /><input type="checkbox" /><table /></>;',
      );
      const library = path.join(dir, "services/lso/web/libs/sample");
      fs.mkdirSync(library, { recursive: true });
      fs.writeFileSync(path.join(library, "Form.tsx"), "export const Form = () => <button>Save</button>;");
      const scan = (...args: string[]) =>
        Bun.spawnSync(["bun", "tools/ds-check/cli.ts", "--repo", dir, "--web", "lso", "--all", "--json", ...args], {
          cwd: webRoot,
          stdout: "pipe",
          stderr: "pipe",
        });
      const result = scan();
      expect(result.exitCode, result.stderr.toString()).toBe(0);
      const out = JSON.parse(result.stdout.toString());
      expect(out.findings.length).toBe(out.totals.violations);
      const raw = out.findings.filter((f: { rule: string }) => f.rule === "raw-control");
      expect(raw.map((f: { element: string }) => f.element).sort()).toEqual([
        "button",
        "button",
        "checkbox",
        "select",
        "table",
      ]);
      expect(out.findings.every((f: { file: string; line: number }) => typeof f.file === "string" && f.line >= 0)).toBe(
        true,
      );
      const scoped = scan("--library", "sample");
      expect(scoped.exitCode, scoped.stderr.toString()).toBe(0);
      const report = JSON.parse(scoped.stdout.toString());
      expect(report.totals.scanned).toBe(1);
      expect(report.findings).toEqual(out.findings.filter((f: { file: string }) => f.file.startsWith("libs/sample/")));
      expect(scan("--library", "missing").exitCode).toBe(2);
      expect(scan("--library", "../apps").exitCode).toBe(2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
