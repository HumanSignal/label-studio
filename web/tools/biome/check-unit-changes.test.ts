import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runBiomePlugins } from "../ds-check/biome";
import { checkUnitChanges } from "./check-unit-changes";

test("the PR guard reports new test hazards without charging a file for old waits", () => {
  const root = mkdtempSync(join(tmpdir(), "unit-lint-"));
  const web = join(root, "web");
  const source = resolve(import.meta.dir, "../..");
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "commit.gpgsign=false", "-c", "user.name=Test", "-c", "user.email=test@example.org", ...args],
      { cwd: root, encoding: "utf8" },
    ).trim();
  const commit = () => {
    git("add", "web");
    git("commit", "-qm", "fixture");
    return git("rev-parse", "HEAD");
  };
  try {
    git("init", "-q");
    cpSync(join(source, "tools/biome/plugins"), join(web, "tools/biome/plugins"), { recursive: true });
    cpSync(join(source, "biome.json"), join(web, "biome.json"));
    writeFileSync(join(web, ".gitignore"), "node_modules/\n");
    const file = join(web, "with space.test.ts");
    const old = "await new Promise(resolve => setTimeout(resolve, 150));\n";
    writeFileSync(file, old);
    const migration = join(web, "migration.test.ts");
    writeFileSync(migration, readFileSync(join(import.meta.dir, "fixtures/mock-migration-before.ts.txt")));
    const base = commit();
    writeFileSync(migration, readFileSync(join(import.meta.dir, "fixtures/mock-migration-after.ts.txt")));
    writeFileSync(file, old + readFileSync(join(import.meta.dir, "fixtures/unit-changes.ts.txt"), "utf8"));
    writeFileSync(join(web, "other.spec.jsx"), "beforeAll(() => useFakeTimers());");
    writeFileSync(join(web, "production.ts"), "await Bun.sleep(100);");
    commit();
    symlinkSync(join(source, "node_modules"), join(web, "node_modules"), "dir");
    mkdirSync(join(web, "test/bun"), { recursive: true });
    const setup = "test/bun/preload.ts";
    writeFileSync(
      join(web, setup),
      [
        'import * as core from "@humansignal/core";',
        'import { Button } from "@humansignal/ui";',
        'await import("../../libs/editor/src/core/Hotkey");',
        'require("../../libs/core/src/index.ts");',
        'import { cn } from "@humansignal/core/lib/utils/bem";',
      ].join("\n"),
    );
    expect(
      runBiomePlugins(web, [setup, "production.ts"], "unit")
        .map(({ line }) => line)
        .sort(),
    ).toEqual([1, 2, 3, 4]);
    expect(
      checkUnitChanges(base, web)
        .map(({ file, line, rule }) => `${file}:${line} ${rule}`)
        .sort(),
    ).toEqual([
      "migration.test.ts:2 module-mock",
      "migration.test.ts:3 sleep",
      "migration.test.ts:4 module-mock",
      "other.spec.jsx:1 suite-clock",
      "with space.test.ts:2 module-mock",
      "with space.test.ts:3 module-mock",
      "with space.test.ts:4 timed-wait",
      "with space.test.ts:5 suite-clock",
      "with space.test.ts:6 sleep",
      "with space.test.ts:7 jest-mock",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 15000);
