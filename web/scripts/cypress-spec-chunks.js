#!/usr/bin/env node
/**
 * Discover e2e Cypress specs and split into N time-balanced chunks for parallel CI.
 * Prints a JSON matrix for GitHub Actions: { "include": [ { "chunk": "chunk_1", "specs": "path1,path2,..." }, ... ] }
 *
 * Balancing uses Longest Processing Time first (LPT) bin-packing against measured
 * per-spec weights in `scripts/cypress-spec-timings.json`, plus a fixed per-spec
 * Cypress startup overhead so chunks with many small specs balance evenly against
 * chunks with fewer heavy specs. New specs not yet in the timings table fall back
 * to a heuristic based on `it(...)` test count.
 *
 * Usage (from repo root or web/): node scripts/cypress-spec-chunks.js [--dir <e2e-dir>] [--chunks N] [--timings <json>]
 * Default: --dir libs/editor/tests/integration/e2e, --chunks 2
 * Paths in output are relative to cwd (run from web/ in CI).
 */
const path = require("node:path");
const fs = require("node:fs");

const DEFAULT_TIMINGS_PATH = path.join(__dirname, "cypress-spec-timings.json");
const SPEC_STARTUP_OVERHEAD_SEC = 2.5;
const FALLBACK_SEC_PER_TEST = 1.5;
const FALLBACK_MIN_SPEC_SEC = 3;

function parseArgs(argv = process.argv.slice(2)) {
  let dir = "libs/editor/tests/integration/e2e";
  let chunks = 2;
  let timingsPath = DEFAULT_TIMINGS_PATH;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dir" && argv[i + 1]) dir = argv[++i];
    else if (argv[i] === "--chunks" && argv[i + 1]) chunks = Math.max(1, Number.parseInt(argv[++i], 10) || 2);
    else if (argv[i] === "--timings" && argv[i + 1]) timingsPath = argv[++i];
  }
  return { dir, chunks, timingsPath };
}

function findSpecs(dir, cwd) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    const rel = path.relative(cwd, full).replace(/\\/g, "/");
    if (e.isDirectory()) {
      results.push(...findSpecs(full, cwd));
    } else if (e.isFile() && e.name.endsWith(".cy.ts")) {
      results.push(rel);
    }
  }
  return results;
}

function loadTimings(timingsPath) {
  if (!timingsPath || !fs.existsSync(timingsPath)) return {};
  try {
    const raw = JSON.parse(fs.readFileSync(timingsPath, "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function estimateSpecWeight(relPath, cwd, timings) {
  const recorded = timings?.[relPath];
  if (typeof recorded === "number" && Number.isFinite(recorded) && recorded > 0) {
    return recorded + SPEC_STARTUP_OVERHEAD_SEC;
  }
  // Heuristic for new specs not yet in cypress-spec-timings.json: count `it(` / `specify(`.
  let testCount = 0;
  try {
    const content = fs.readFileSync(path.resolve(cwd, relPath), "utf8");
    const matches = content.match(/\b(?:it|specify)\s*\(/g);
    testCount = matches ? matches.length : 0;
  } catch {
    testCount = 0;
  }
  return Math.max(FALLBACK_MIN_SPEC_SEC, testCount * FALLBACK_SEC_PER_TEST) + SPEC_STARTUP_OVERHEAD_SEC;
}

function balanceSpecs(specs, chunks, weightFn) {
  const bucketCount = Math.max(1, Math.min(chunks, specs.length));
  const weighted = specs
    .map((spec) => ({ spec, weight: weightFn(spec) }))
    .sort((a, b) => b.weight - a.weight || a.spec.localeCompare(b.spec));

  const buckets = Array.from({ length: bucketCount }, () => ({ totalWeight: 0, specs: [] }));

  for (const item of weighted) {
    let bestIndex = 0;
    for (let i = 1; i < buckets.length; i++) {
      if (buckets[i].totalWeight < buckets[bestIndex].totalWeight) {
        bestIndex = i;
      }
    }
    buckets[bestIndex].specs.push(item.spec);
    buckets[bestIndex].totalWeight += item.weight;
  }

  return buckets.map((bucket, index) => {
    const sortedSpecs = [...bucket.specs].sort((a, b) => a.localeCompare(b));
    return {
      chunk: `chunk_${index + 1}`,
      specs: sortedSpecs.join(","),
      estimatedWeightSec: Math.round(bucket.totalWeight * 10) / 10,
      specCount: sortedSpecs.length,
    };
  });
}

function main() {
  const { dir, chunks, timingsPath } = parseArgs();
  const cwd = process.cwd();
  const resolvedDir = path.resolve(cwd, dir);
  const specs = findSpecs(resolvedDir, cwd).sort();
  if (specs.length === 0) {
    console.error("No *.cy.ts specs found under", resolvedDir);
    process.exit(1);
  }
  const timings = loadTimings(timingsPath);
  const balanced = balanceSpecs(specs, chunks, (spec) => estimateSpecWeight(spec, cwd, timings));
  const include = balanced.map(({ chunk, specs: specList }) => ({ chunk, specs: specList }));
  console.log(JSON.stringify({ include }));
}

if (require.main === module) {
  main();
}

module.exports = {
  balanceSpecs,
  estimateSpecWeight,
  findSpecs,
  loadTimings,
  parseArgs,
  SPEC_STARTUP_OVERHEAD_SEC,
};
