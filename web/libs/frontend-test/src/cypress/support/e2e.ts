// Custom commands can be executed with `cy.[command_name]`
import "./commands";

// Output spec steps
require("cypress-terminal-report/src/installLogsCollector")({
  filterLog: ([type, message]: [string, string]) => {
    // Suppress noisy webpack-dev-server warnings
    if (type === "cons:warn" && typeof message === "string" && message.includes("[webpack-dev-server]")) {
      return false;
    }
    return true;
  },
});

// Lightweight in-spec Istanbul coverage accumulator.
// Accumulates window.__coverage__ counters in browser memory across tests in a spec
// and flushes once in after() — sending full AST maps only for files the Node process
// has not recorded yet, and sparse non-zero counters for already-known files.
const collectCoverage = Cypress.expose?.("coverage") === true;

if (collectCoverage) {
  type FileCoverage = {
    path?: string;
    statementMap?: Record<string, unknown>;
    fnMap?: Record<string, unknown>;
    branchMap?: Record<string, unknown>;
    inputSourceMap?: unknown;
    _coverageSchema?: string;
    hash?: string;
    s: Record<string, number>;
    f: Record<string, number>;
    b: Record<string, number[]>;
  };

  let specCoverage: Record<string, FileCoverage> = {};
  let windowCoverageObjects: Array<Record<string, FileCoverage>> = [];

  const mergeIntoSpec = (cov: Record<string, FileCoverage> | undefined) => {
    if (!cov || typeof cov !== "object") return;
    for (const [filePath, entry] of Object.entries(cov)) {
      if (!entry || typeof entry !== "object") continue;
      let dst = specCoverage[filePath];
      if (!dst) {
        const bCopy: Record<string, number[]> = {};
        if (entry.b) {
          for (const [k, arr] of Object.entries(entry.b)) {
            bCopy[k] = Array.isArray(arr) ? arr.slice() : [];
          }
        }
        specCoverage[filePath] = {
          path: entry.path,
          statementMap: entry.statementMap,
          fnMap: entry.fnMap,
          branchMap: entry.branchMap,
          _coverageSchema: entry._coverageSchema,
          hash: entry.hash,
          s: { ...(entry.s || {}) },
          f: { ...(entry.f || {}) },
          b: bCopy,
        };
        continue;
      }
      if (entry.s) {
        for (const [k, v] of Object.entries(entry.s)) {
          if (v > 0) dst.s[k] = (dst.s[k] || 0) + v;
        }
      }
      if (entry.f) {
        for (const [k, v] of Object.entries(entry.f)) {
          if (v > 0) dst.f[k] = (dst.f[k] || 0) + v;
        }
      }
      if (entry.b) {
        for (const [k, arr] of Object.entries(entry.b)) {
          if (!Array.isArray(arr)) continue;
          const targetArr = dst.b[k];
          if (!targetArr) {
            dst.b[k] = arr.slice();
          } else {
            for (let i = 0; i < arr.length; i++) {
              if (arr[i] > 0) targetArr[i] = (targetArr[i] || 0) + arr[i];
            }
          }
        }
      }
    }
  };

  before(() => {
    specCoverage = {};
    cy.task("resetCoverage", { isInteractive: Cypress.config("isInteractive") }, { log: false });
  });

  beforeEach(() => {
    windowCoverageObjects = [];
    const trackWindow = (win: Window & { __coverage__?: Record<string, FileCoverage> }) => {
      try {
        const cov = win?.__coverage__;
        if (cov && !windowCoverageObjects.includes(cov)) {
          windowCoverageObjects.push(cov);
        }
      } catch {
        // ignore cross-origin access
      }
    };
    cy.on("window:load", trackWindow);
    cy.window({ log: false }).then(trackWindow);
  });

  afterEach(() => {
    for (const cov of windowCoverageObjects) {
      mergeIntoSpec(cov);
    }
    windowCoverageObjects = [];
  });

  after(() => {
    const unitCov = (window as unknown as { __coverage__?: Record<string, FileCoverage> }).__coverage__;
    if (unitCov) mergeIntoSpec(unitCov);

    const files = Object.keys(specCoverage);
    if (files.length === 0) return;

    cy.task<string[]>("getKnownCoverageFiles", null, { log: false }).then((knownList) => {
      const known = new Set(knownList || []);
      const delta: Record<string, unknown> = {};

      for (const [filePath, entry] of Object.entries(specCoverage)) {
        if (!known.has(filePath)) {
          delta[filePath] = entry;
          continue;
        }
        const s: Record<string, number> = {};
        const f: Record<string, number> = {};
        const b: Record<string, number[]> = {};
        let hasHits = false;

        for (const [k, v] of Object.entries(entry.s)) {
          if (v > 0) {
            s[k] = v;
            hasHits = true;
          }
        }
        for (const [k, v] of Object.entries(entry.f)) {
          if (v > 0) {
            f[k] = v;
            hasHits = true;
          }
        }
        for (const [k, arr] of Object.entries(entry.b)) {
          if (arr.some((v) => v > 0)) {
            b[k] = arr;
            hasHits = true;
          }
        }
        if (hasHits) {
          delta[filePath] = { s, f, b };
        }
      }

      specCoverage = {};
      if (Object.keys(delta).length > 0) {
        cy.task("combineCoverage", JSON.stringify(delta), { log: false });
      }
    });
  });
}

// Global throttling reset after each test
afterEach(() => {
  const defaultCpuThrottling = Cypress.env("DEFAULT_CPU_THROTTLING");
  const defaultNetworkThrottling = Cypress.env("DEFAULT_NETWORK_THROTTLING");

  if (defaultCpuThrottling) {
    cy.resetCPU();
  }

  if (defaultNetworkThrottling) {
    cy.resetNetwork();
  }
});
