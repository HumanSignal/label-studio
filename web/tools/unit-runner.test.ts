import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

test("the parent terminates a blocked test and can still run another file", () => {
  const dir = mkdtempSync(join(tmpdir(), "unit-runner-"));
  try {
    writeFileSync(join(dir, "blocked.test.js"), "while (true) {}");
    writeFileSync(join(dir, "ok.test.js"), 'import {test} from "bun:test"; test("works", () => {});');
    const progress = new URL("../test/bun/progress.ts", import.meta.url);
    writeFileSync(
      join(dir, "progress.test.js"),
      [
        "import " + JSON.stringify(progress.pathname) + ";",
        'import {test} from "bun:test";',
        'for (let i = 0; i < 6; i++) test("work " + i, async () => { await Bun.sleep(250); });',
      ].join("\n"),
    );
    const runner = new URL("../scripts/run-unit-tests.mjs", import.meta.url);
    const result = spawnSync(
      "node",
      [
        "--input-type=module",
        "-e",
        `
      import {runGroup} from ${JSON.stringify(runner.href)};
      const runFile = (name, options, idle) => runGroup({name, files:[name]},options,idle);
      if (await runFile("blocked.test.js", [], 500)) process.exit(1);
      if (!await runFile("progress.test.js", [], 1000)) process.exit(1);
      if (!await runFile("ok.test.js", [], 3000)) process.exit(1);
    `,
      ],
      { cwd: dir, encoding: "utf8", timeout: 10000 },
    );
    expect(result.stderr).toContain("[timeout] blocked.test.js");
    expect(result.stdout).toContain("[pass] progress.test.js");
    expect(result.stdout).toContain("[pass] ok.test.js");
    expect(result.status).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);

test("only tests with compatible preloads and no module replacements share a registry", async () => {
  const { planGroups } = await import("../scripts/run-unit-tests.mjs");
  const sources = new Map([
    ["libs/a/first.test.ts", ""],
    ["libs/a/second.test.ts", ""],
    ["libs/a/browser.test.tsx", ""],
    ["libs/b/other.test.ts", ""],
    ["libs/a/mock.test.ts", "mockModule(moduleName, () => ({}))"],
    ["libs/a/helper.test.ts", "// @isolated-modules"],
    ["libs/a/native.test.ts", "mock.module(moduleName, () => ({}))"],
  ]);
  const files = [...sources.keys()];
  const plan = (paths: string[]) =>
    planGroups(
      paths,
      (file: string) => (file.endsWith("tsx") ? "dom" : "node"),
      (file: string) => sources.get(file),
    );
  const groups = plan(files);
  expect(groups).toEqual(plan([...files].reverse()));
  expect(groups).toHaveLength(4);
  expect(groups[0].isolate).toBe(true);
  expect(groups[0].files).toEqual(["libs/a/helper.test.ts", "libs/a/mock.test.ts", "libs/a/native.test.ts"]);
  expect(groups[1].isolate).toBe(false);
  expect(groups[1].files).toEqual(["libs/a/first.test.ts", "libs/a/second.test.ts"]);
  expect(groups.flatMap((g: { files: string[] }) => g.files).sort()).toEqual(files.sort());
});

test("isolated files get fresh modules and globals, with progress from each realm", async () => {
  const dir = mkdtempSync(join(tmpdir(), "unit-isolation-"));
  try {
    const { planGroups } = await import("../scripts/run-unit-tests.mjs");
    const progress = new URL("../test/bun/progress.ts", import.meta.url);
    const files = Array.from({ length: 9 }, (_, i) => join(dir, i + ".test.ts"));
    for (const file of files) {
      writeFileSync(
        file,
        [
          "// @isolated-modules",
          "import " + JSON.stringify(progress.pathname) + ";",
          'import {test,expect} from "bun:test";',
          'test("clean",async () => { expect(globalThis.testLeak).toBeUndefined(); globalThis.testLeak = 1; await Bun.sleep(180); });',
        ].join("\n"),
      );
    }
    const batches = planGroups(files, () => "node");
    expect(batches.map((batch) => batch.files.length)).toEqual([8, 1]);
    const runner = new URL("../scripts/run-unit-tests.mjs", import.meta.url);
    const result = spawnSync(
      "node",
      [
        "--input-type=module",
        "-e",
        `
      import {runGroup} from ${JSON.stringify(runner.href)};
      if (!await runGroup({name:"isolated",files:${JSON.stringify(files.slice(0, 8).map((f) => f.slice(dir.length + 1)))},isolate:true},[],1000)) process.exit(1);
    `,
      ],
      { cwd: dir, encoding: "utf8", timeout: 10000 },
    );
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 15000);
