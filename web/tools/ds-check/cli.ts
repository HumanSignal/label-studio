#!/usr/bin/env bun
/**
 * The design-system gate every moment calls (edit-time hook, pre-push, CI, review).
 *
 *   bun run ds:check                 files changed against the merge base with origin/main
 *   bun run ds:check <files…>        only those files, against their version at the merge base
 *   bun run ds:check --all           report the whole web (totals for the metrics); never fails
 *   --library <name>                 restrict --all to one library under libs/
 *   --base <ref>                     compare with another branch (default: $DS_CHECK_BASE, else origin/main)
 *   --json                           machine-readable counts and deltas
 *   --repo <path>                    another checkout, measured with this tool's rules and manifest (metrics backfill)
 *   --templates [files…]             the built-in Custom Interface templates (all, or those files): raw controls,
 *                                    against their merge-base version like the rest; with --all, the totals only
 *
 * The baseline is the target branch itself, so there is nothing to update or commit: a file fails when a rule's
 * count rises against its merge-base version (a new file must be clean), and improvements are locked in on merge.
 * Run from services/lso/web or services/lse/web (LSE calls this file with `--web lse`).
 */
import fs from "node:fs";
import path from "node:path";
import { countFindings } from "./baseline";
import { annotate } from "./findings";
import { runBiomePlugins } from "./biome";
import { checkChanges, removeStaleMirrors } from "./check";
import { type Change, changedFiles, mergeBase, prefetchBaseBlobs, readAtBase } from "./git";
import { buildContext, inScope, listScanFiles, loadTokenNames, scanSource } from "./scan";
import { listTemplateFiles, scanTemplateSource } from "./templates";
import type { Finding, ManifestSlice } from "./types";

const lsoWebRoot = path.resolve(import.meta.dir, "../..");

const fail = (message: string): never => {
  console.error(`[ds-check] ${message}`);
  process.exit(2);
};
// Exit 1 means regressions and nothing else; anything unexpected is a tool error (2).
process.on("uncaughtException", (error) => fail(error.message));

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const valueOf = (name: string) => (flag(name) ? args[args.indexOf(name) + 1] : undefined);
const toolRepoRoot = path.resolve(lsoWebRoot, "../../..");
const repoRoot = valueOf("--repo") ? path.resolve(valueOf("--repo") as string) : toolRepoRoot;
const web = valueOf("--web") ?? (process.cwd().includes(`${path.sep}lse${path.sep}`) ? "lse" : "lso");
if (web !== "lso" && web !== "lse") fail(`--web must be lso or lse, got ${web}`);
const webRoot = path.join(repoRoot, "services", web, "web");
// Another checkout is linted with this checkout's Biome config and plugins (Biome processes no file outside its
// config's project, so they are copied in). The checkout is disposable: a sparse worktree of the metrics backfill.
if (repoRoot !== toolRepoRoot) {
  fs.copyFileSync(path.join(toolRepoRoot, "services", web, "web/biome.json"), path.join(webRoot, "biome.json"));
  const plugins = path.join(toolRepoRoot, "services/lso/web/tools/biome/plugins");
  const mirror = path.join(repoRoot, "services/lso/web/tools/biome/plugins");
  fs.mkdirSync(mirror, { recursive: true });
  for (const name of fs.readdirSync(plugins)) {
    if (name.endsWith(".grit")) fs.copyFileSync(path.join(plugins, name), path.join(mirror, name));
  }
}
const positional = args.filter(
  (arg, i) => !arg.startsWith("--") && !["--web", "--base", "--repo"].includes(args[i - 1]),
);

const manifest = JSON.parse(
  fs.readFileSync(path.join(lsoWebRoot, "libs/ui/components.manifest.json"), "utf-8"),
) as ManifestSlice;
const tokenNames = loadTokenNames(
  fs.readFileSync(path.join(lsoWebRoot, "libs/ui/src/tokens/tokens.prefix.css"), "utf-8"),
);
const ctx = buildContext({ repoRoot, webRoot, tokenNames, manifest });
const readCurrent = (file: string) => fs.readFileSync(path.join(webRoot, file), "utf-8");

const byRule = (findings: Finding[]) => {
  const rules: Record<string, number> = {};
  for (const f of findings) rules[f.rule] = (rules[f.rule] ?? 0) + 1;
  return Object.fromEntries(Object.entries(rules).sort(([a], [b]) => a.localeCompare(b)));
};

if (flag("--templates")) {
  const toRepoRelative = (file: string) =>
    path.relative(repoRoot, path.resolve(process.cwd(), file)).split(path.sep).join("/");
  const files = positional.length ? positional.map(toRepoRelative) : listTemplateFiles(repoRoot);
  const scanAt = (file: string, text: string | null) => (text === null ? [] : scanTemplateSource(file, text));
  const current = files.flatMap((file) =>
    scanAt(file, fs.existsSync(path.join(repoRoot, file)) ? fs.readFileSync(path.join(repoRoot, file), "utf-8") : null),
  );
  if (flag("--all")) {
    console.log(JSON.stringify({ scope: "templates", files: files.length, violations: current.length }, null, 2));
    process.exit(0);
  }
  const templateBaseRef = valueOf("--base") || process.env.DS_CHECK_BASE || "origin/main";
  const templateBase = mergeBase(repoRoot, templateBaseRef);
  const atBase = (file: string) => {
    const shown = Bun.spawnSync(["git", "show", `${templateBase}:${file}`], {
      cwd: repoRoot,
      stdout: "pipe",
      stderr: "pipe",
    });
    return shown.exitCode === 0 ? shown.stdout.toString() : null;
  };
  const rose = files.filter((file) => {
    const now = current.filter((f) => f.file === file).length;
    return now > scanAt(file, atBase(file)).length;
  });
  if (rose.length) {
    console.error(`[ds-check] templates: raw controls rose against ${templateBaseRef} in ${rose.length} file(s).\n`);
    for (const f of current.filter((x) => rose.includes(x.file))) console.error(`  ${f.file}:${f.line}  ${f.message}`);
    console.error(
      "\n  Use the EditorUI component, or mark a control EditorUI cannot cover with `ds-allow-raw: <reason>`.",
    );
    process.exit(1);
  }
  console.log(
    `[ds-check] templates: no regressions in ${files.length} file(s) (${current.length} known raw controls).`,
  );
  process.exit(0);
}

if (flag("--all")) {
  const library = valueOf("--library");
  if (
    flag("--library") &&
    (!library ||
      !/^[a-zA-Z0-9_-]+$/.test(library) ||
      !fs.statSync(path.join(webRoot, "libs", library), { throwIfNoEntry: false })?.isDirectory())
  )
    fail("Expected an existing library name");
  const roots = library
    ? [`libs/${library}`]
    : ["apps", "libs"].filter((dir) => fs.existsSync(path.join(webRoot, dir)));
  const files = listScanFiles(webRoot, roots);
  const findings = files.flatMap((file) => scanSource(path.join(webRoot, file), readCurrent(file), ctx));
  findings.push(...runBiomePlugins(webRoot, roots).filter((f) => inScope(f.file)));
  const counts = countFindings(findings);
  if (flag("--json")) {
    const totals = { violations: findings.length, files: Object.keys(counts).length, scanned: files.length };
    console.log(
      JSON.stringify(
        {
          web,
          scope: library ? roots[0] : "all",
          totals,
          rules: byRule(findings),
          files: counts,
          findings: findings.map(annotate),
        },
        null,
        2,
      ),
    );
  } else {
    console.log(
      `[ds-check] ${web}: ${findings.length} violations in ${Object.keys(counts).length} of ${files.length} files.`,
    );
    for (const [rule, count] of Object.entries(byRule(findings))) console.log(`  ${rule.padEnd(20)} ${count}`);
  }
  process.exit(0);
}

const baseRef = valueOf("--base") || process.env.DS_CHECK_BASE || "origin/main";
if (/^0+$/.test(baseRef)) {
  console.log("[ds-check] new branch with no previous commit to compare with: nothing to check.");
  process.exit(0);
}
let base = "";
let changes: Change[] = [];
try {
  base = mergeBase(repoRoot, baseRef);
  changes = changedFiles(repoRoot, webRoot, base);
} catch (error) {
  fail((error as Error).message);
}

if (positional.length) {
  const toWebRelative = (file: string) =>
    path.relative(webRoot, path.resolve(process.cwd(), file)).split(path.sep).join("/");
  const missing = positional.filter((file) => !fs.existsSync(path.join(webRoot, toWebRelative(file))));
  if (missing.length) {
    fail(
      `not found: ${missing.join(", ")}. Paths are relative to services/${web}/web (bun run starts there) or absolute.`,
    );
  }
  const requested = new Set(positional.map(toWebRelative));
  changes = changes.filter((change) => requested.has(change.file));
}

const prefetched = prefetchBaseBlobs(
  repoRoot,
  webRoot,
  base,
  changes.filter((c) => c.baseFile && inScope(c.file)).map((c) => c.baseFile as string),
);
const note = flag("--json") ? console.error : console.log;
if (prefetched) note(`[ds-check] fetched ${prefetched} base version(s) in one request (partial clone).`);
for (const name of removeStaleMirrors(webRoot)) note(`[ds-check] removed a mirror left by an interrupted run: ${name}`);
const result = checkChanges({
  webRoot,
  changes,
  ctx,
  readCurrent,
  readBase: (file) => readAtBase(repoRoot, webRoot, base, file),
  lint: runBiomePlugins,
});
const { regressions, improvements, findings } = result;

if (flag("--json")) {
  console.log(
    JSON.stringify(
      {
        web,
        scope: "changes",
        base: { ref: baseRef, sha: base },
        totals: { files: result.files.length, violations: findings.length },
        rules: byRule(findings),
        files: result.current,
        regressions,
        improvements,
        findings: findings.map(annotate),
      },
      null,
      2,
    ),
  );
  process.exit(regressions.length ? 1 : 0);
}

if (regressions.length) {
  console.error(
    `[ds-check] ${web}: ${regressions.length} design-system regression(s) against ${baseRef}; a file's count may only go down.\n`,
  );
  for (const delta of regressions) {
    console.error(`  ${delta.file}  ${delta.rule} ${delta.was} → ${delta.now}`);
    for (const f of findings.filter((x) => x.file === delta.file && x.rule === delta.rule)) {
      console.error(`    ${f.file}:${f.line}  ${f.message}`);
    }
  }
  console.error("\n  Fix the new violations. The component to use is in each message and in the design-system skill.");
  process.exit(1);
}

console.log(
  `[ds-check] ${web}: no regressions in ${result.files.length} changed file(s) against ${baseRef} (${findings.length} known violations).`,
);
if (improvements.length) {
  const dropped = improvements.reduce((sum, d) => sum + (d.was - d.now), 0);
  console.log(`[ds-check] ${dropped} violation(s) fewer than ${baseRef}; they are locked in when this merges.`);
}
