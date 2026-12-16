import { execFileSync } from "node:child_process";
import { runBiomePlugins } from "../ds-check/biome";

// Existing sleeps and module replacements are warnings in the editor. Only
// enforce those warnings on new lines, without a permanent exception list.
export function changedTests(patch: string) {
  const files = new Map<string, { added: Set<number>; migrated: Set<number> }>();
  let file: ReturnType<typeof files.get>;
  let start = 0;
  let offset = 0;
  let removed: string[] = [];
  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git ")) {
      file = undefined;
      start = 0;
    } else if (!file && line.startsWith("+++ b/")) {
      file = { added: new Set(), migrated: new Set() };
      files.set(line.slice(6).split("\t")[0], file);
    } else if (file && line.startsWith("@@ ")) {
      start = Number(/^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line)?.[1]);
      offset = 0;
      removed = [];
    } else if (file && start && line.startsWith("-")) {
      removed.push(line.slice(1));
    } else if (file && start && line.startsWith("+")) {
      const number = start + offset;
      file.added.add(number);
      // A one-for-one API rename keeps the existing module override. Pair lines
      // within this zero-context hunk so copies and changed targets still count.
      const before = removed[offset++];
      if (before && /^\s*jest\.mock\(/.test(before) && line.slice(1) === before.replace("jest.mock(", "mockModule(")) {
        file.migrated.add(number);
      }
    }
  }
  return files;
}

export function checkUnitChanges(base: string, webRoot = process.cwd()) {
  if (!/^[a-f0-9]{40}$/.test(base)) throw new Error("Expected the PR base SHA");
  const patch = execFileSync(
    "git",
    [
      "-c",
      "core.quotePath=false",
      "diff",
      "--relative",
      "--no-color",
      "--no-ext-diff",
      "--unified=0",
      "--diff-filter=AMR",
      "--src-prefix=a/",
      "--dst-prefix=b/",
      base + "...HEAD",
      "--",
      "*.test.*",
      "*.spec.*",
      "**/__tests__/*",
    ],
    { cwd: webRoot, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const files = changedTests(patch);
  const paths = [...files.keys()].filter((name) => /\.[cm]?[jt]sx?$/.test(name));
  return runBiomePlugins(webRoot, paths, "unit").filter(({ file, line, rule }) => {
    const changes = files.get(file);
    return changes?.added.has(line) && !(rule === "module-mock" && changes.migrated.has(line));
  });
}

if (import.meta.main) {
  for (const { file, line, rule, message } of checkUnitChanges(Bun.argv[2])) {
    console.error(`${file}:${line} [unit/${rule}] ${message}`);
    process.exitCode = 1;
  }
}
