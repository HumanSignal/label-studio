import { describe, expect, test } from "bun:test";
import path from "node:path";
import {
  balanceSpecs,
  estimateSpecWeight,
  findSpecs,
  loadTimings,
  SPEC_STARTUP_OVERHEAD_SEC,
} from "../scripts/cypress-spec-chunks.js";

const webRoot = path.resolve(import.meta.dir, "..");
const timingsPath = path.join(webRoot, "scripts/cypress-spec-timings.json");

describe("cypress-spec-chunks LPT balancer", () => {
  test("assigns every discovered LSO spec exactly once across 4 balanced chunks", () => {
    const e2eDir = path.join(webRoot, "libs/editor/tests/integration/e2e");
    const allSpecs = findSpecs(e2eDir, webRoot).sort();
    const timings = loadTimings(timingsPath);

    const balanced = balanceSpecs(allSpecs, 4, (spec) => estimateSpecWeight(spec, webRoot, timings));
    expect(balanced).toHaveLength(4);

    const assigned = balanced.flatMap((bucket) => bucket.specs.split(",")).sort();
    expect(assigned).toEqual(allSpecs);

    // Chunks should stay tightly balanced (max within 10% of min).
    const weights = balanced.map((bucket) => bucket.estimatedWeightSec);
    const minWeight = Math.min(...weights);
    const maxWeight = Math.max(...weights);
    expect(maxWeight / minWeight).toBeLessThan(1.1);
  });

  test("falls back to test-count heuristic for unrecorded specs", () => {
    const weights = balanceSpecs(
      ["heavy.cy.ts", "medium.cy.ts", "small-a.cy.ts", "small-b.cy.ts"],
      2,
      (spec) => ({ "heavy.cy.ts": 30, "medium.cy.ts": 15, "small-a.cy.ts": 10, "small-b.cy.ts": 5 })[spec] ?? 5,
    );
    expect(weights.map((w) => w.estimatedWeightSec)).toEqual([30, 30]);
    expect(estimateSpecWeight("nonexistent.cy.ts", webRoot, {})).toBe(3 + SPEC_STARTUP_OVERHEAD_SEC);
  });
});
