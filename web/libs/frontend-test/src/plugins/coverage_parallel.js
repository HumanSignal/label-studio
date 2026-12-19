import fs from "node:fs";
import path from "node:path";

/**
 * Lightweight in-memory Istanbul coverage collector for Cypress.
 *
 * Replaces `@cypress/code-coverage`'s per-test full-map IPC + lockfile + per-spec
 * HTML report generation with:
 * - One metadata transfer per instrumented file per Cypress run (subsequent specs
 *   send only sparse non-zero statement/branch/function hit counters).
 * - In-memory accumulation inside the Cypress Node process (no lockfile churn).
 * - A single compact `.nyc_output/out.json` write in `after:run`.
 *
 * Output schema matches Istanbul `FileCoverageData` expected by `nyc` and
 * `scripts/merge-cypress-coverage.js`.
 */
export const coverageParallel = (on, config, options = {}) => {
  const collectCoverage = Boolean(config?.env?.coverage ?? config?.expose?.coverage);

  config.expose = {
    ...(config.expose || {}),
    coverage: collectCoverage,
    codeCoverageTasksRegistered: collectCoverage,
  };

  if (!collectCoverage) {
    return config;
  }

  const rootDir = options.rootDir || process.cwd();
  const tempDir = path.resolve(rootDir, ".nyc_output");
  const outFile = path.join(tempDir, "out.json");

  /** @type {Record<string, any>} */
  const coverageStore = {};

  function mergeCounters(target, source) {
    if (source.s) {
      for (const [id, count] of Object.entries(source.s)) {
        if (count > 0) target.s[id] = (target.s[id] || 0) + count;
      }
    }
    if (source.f) {
      for (const [id, count] of Object.entries(source.f)) {
        if (count > 0) target.f[id] = (target.f[id] || 0) + count;
      }
    }
    if (source.b) {
      for (const [id, counts] of Object.entries(source.b)) {
        if (!Array.isArray(counts)) continue;
        const dst = target.b[id];
        if (!Array.isArray(dst)) {
          target.b[id] = counts.slice();
        } else {
          for (let i = 0; i < counts.length; i++) {
            if (counts[i] > 0) dst[i] = (dst[i] || 0) + counts[i];
          }
        }
      }
    }
  }

  function flushCoverage() {
    if (Object.keys(coverageStore).length === 0) return null;
    fs.mkdirSync(tempDir, { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(coverageStore));
    return outFile;
  }

  on("task", {
    getKnownCoverageFiles() {
      return Object.keys(coverageStore);
    },
    combineCoverage(payload) {
      const incoming = typeof payload === "string" ? JSON.parse(payload) : payload;
      if (!incoming || typeof incoming !== "object") return null;

      for (const [filePath, entry] of Object.entries(incoming)) {
        if (!entry || typeof entry !== "object") continue;
        const existing = coverageStore[filePath];
        if (!existing) {
          if (entry.statementMap || entry.fnMap || entry.branchMap) {
            coverageStore[filePath] = entry;
          }
        } else {
          mergeCounters(existing, entry);
        }
      }
      return null;
    },
    resetCoverage({ isInteractive } = {}) {
      if (isInteractive) {
        for (const key of Object.keys(coverageStore)) {
          delete coverageStore[key];
        }
      }
      return null;
    },
    coverageReport() {
      return flushCoverage();
    },
  });

  on("after:run", () => {
    flushCoverage();
  });

  return config;
};
