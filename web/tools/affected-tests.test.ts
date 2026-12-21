import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

test("PR selection follows the runtime graph and keeps tests with unknown inputs", () => {
  const root = mkdtempSync(join(tmpdir(), "unit-impact-"));
  const web = join(root, "web");
  const app = "apps/example/src/";
  const script = join(import.meta.dir, "../scripts/affected-tests.ts");
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(web, file)), { recursive: true });
    writeFileSync(join(web, file), text);
  };
  const tests = ["lazy", "require", "actual", "opaque", "scan", "other"].map((name) => app + name + ".test.ts");
  function commit() {
    git("add", ".");
    git(
      "-c",
      "commit.gpgsign=false",
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.org",
      "commit",
      "-qm",
      "fixture",
    );
  }
  function select() {
    return JSON.parse(
      execFileSync(process.execPath, [script, git("rev-parse", "HEAD^")], {
        cwd: web,
        encoding: "utf8",
        input: JSON.stringify(tests),
      }),
    );
  }

  try {
    git("init", "-q");
    write("tsconfig.json", JSON.stringify({ compilerOptions: { baseUrl: ".", paths: { "@/*": [app + "*"] } } }));
    write("test/bun/preload.ts", 'import "../../apps/example/src/shared"; import "./stubs";');
    write("test/bun/stubs.ts", readFileSync(join(import.meta.dir, "fixtures/preload.ts.txt"), "utf8"));
    write(app + "real.ts", "export const flag = true;");
    write(app + "shared.ts", "export const shared = true;");
    write(app + "feature/index.ts", 'export * from "../value"; export * from "../cycle";');
    write(app + "cycle.ts", 'export * from "./feature";');
    write(app + "value.ts", "export const x = 1;");
    write(app + "reader.ts", 'import { readFileSync } from "node:fs";');
    write(tests[0], 'const lazy = () => import("@/feature");');
    write(tests[1], 'const direct = require("./value");');
    write(tests[2], 'const actual = requireActual("@/value");');
    write(tests[3], "const dynamic = name => import(name);");
    write(tests[4], 'import "./reader";');
    write(tests[5], "export {};");
    commit();
    write(app + "value.ts", "export const x = 2;");
    commit();
    expect(select()).toEqual({ files: tests.slice(0, 5).sort(), direct: 3, appOnly: true });

    write(tests[5], "export const changed = true;");
    commit();
    expect(select().files).toEqual(tests.slice(3).sort());
    // A library can depend on the app too. Keep the built-output checks in this case.
    write("libs/widgets/src/widget.ts", 'export { x } from "@/value";');
    write(tests[5], 'import "../../../libs/widgets/src/widget";');
    commit();
    write(app + "value.ts", "export const x = 3;");
    commit();
    expect(select()).toEqual({ files: [...tests].sort(), direct: 4, appOnly: false });

    write(app + "view.css", ".view {}");
    write(tests[1], 'import "./view.css";');
    write(tests[2], 'Bun.file(import.meta.dir + "/view.css");');
    write(tests[3], "Bun.file(import.meta.dir + file);");
    commit();
    write(app + "view.css", ".view { color: red; }");
    const preview = "libs/lso-client-generator/fern/.preview/fern-python-sdk";
    mkdirSync(join(root, preview), { recursive: true });
    writeFileSync(join(root, preview, "reference.md"), "Generated");
    commit();
    expect(select()).toEqual({ files: tests.slice(1, 5).sort(), direct: 2, appOnly: true });
    write(tests[0], "export const edited = true;");
    commit();
    expect(select().files).toEqual([tests[0], tests[3], tests[4]]);
    write(app + "unknown.css", ".unknown {}");
    commit();
    expect(select().reason).toContain("no known dependency");

    write(app + "shared.ts", "export const shared = false;");
    commit();
    expect(select().reason).toContain("preload");

    write(app + "real.ts", "export const flag = false;");
    commit();
    expect(select().reason).toContain("preload");

    write(app + "unknown.ts", "export {};");
    commit();
    expect(select().reason).toContain("no known dependency");
    git("mv", "web/" + app + "value.ts", "web/" + app + "moved.ts");
    commit();
    expect(select().reason).toContain("removed");
    write("bun.lock", "changed");
    commit();
    expect(select().reason).toContain("global");
    writeFileSync(join(root, "outside.json"), "{}");
    commit();
    expect(select().reason).toContain("outside");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30000);
