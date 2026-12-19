import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { mock, spyOn } from "bun:test";
// ---------------------------------------------------------------------------
// Module mock helper — merges factory output with real module exports so that
// unmocked exports remain available (unlike Bun's native mock.module which
// fully replaces). Set `__skipMerge: true` in the factory return to opt out.
// ---------------------------------------------------------------------------
type ModuleFactory = () => unknown;

const _moduleActuals = new Map<string, unknown>();
const _requireModule = createRequire(import.meta.url);

function _loadActualModule(specifier: string): unknown {
  if (_moduleActuals.has(specifier)) return _moduleActuals.get(specifier);
  try {
    const loaded = _requireModule(specifier);
    _moduleActuals.set(specifier, loaded);
    return loaded;
  } catch {
    return undefined;
  }
}

function _resolveModuleIds(specifier: string): string[] {
  const ids = new Set<string>();
  ids.add(specifier);

  const callerFile = Bun.main;
  if (callerFile) {
    try {
      const callerRequire = createRequire(callerFile);
      const resolved = callerRequire.resolve(specifier);
      ids.add(resolved);
      ids.add(pathToFileURL(resolved).href);
    } catch {
      // Fallback: compute absolute path manually for relative specifiers
      if (specifier.startsWith(".") || specifier.startsWith("/")) {
        const abs = path.resolve(path.dirname(callerFile), specifier);
        ids.add(abs);
        ids.add(pathToFileURL(abs).href);
      }
    }
  }

  return [...ids];
}

function registerMock(specifier: string, factory?: ModuleFactory) {
  if (process.env.UNIT_SHARED === "1") throw new Error("A shared test cannot replace a module. Use a scoped spy.");
  if (!factory) return;
  const ids = _resolveModuleIds(specifier);
  const produced = factory();
  let value = produced;

  if (
    produced &&
    typeof produced === "object" &&
    !Array.isArray(produced) &&
    !(produced as Record<string, unknown>).__skipMerge
  ) {
    // Try the resolved path first (most likely to succeed), then fall back
    let actual: unknown;
    for (const id of ids) {
      actual = _loadActualModule(id);
      if (actual && typeof actual === "object") break;
    }
    if (actual && typeof actual === "object") {
      const actualObj = actual as Record<string, unknown>;
      const producedObj = produced as Record<string, unknown>;
      try {
        // Spreading `actual` can throw ReferenceError (e.g. `default` in TDZ) during circular imports.
        const merged: Record<string, unknown> = { ...actualObj, ...producedObj };
        if (producedObj.default && typeof producedObj.default === "object") {
          const actualDefaultCandidate =
            actualObj.default && typeof actualObj.default === "object" ? actualObj.default : actualObj;
          const actualDefault = actualDefaultCandidate as object;
          const producedDefault = producedObj.default as object;
          const mergedDefault = Object.assign(
            Object.create(Object.getPrototypeOf(actualDefault)),
            actualDefault as Record<string, unknown>,
          );
          for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(producedDefault))) {
            try {
              Object.defineProperty(mergedDefault, key, descriptor);
            } catch {
              if ("value" in descriptor) {
                (mergedDefault as Record<string, unknown>)[key] = descriptor.value;
              }
            }
          }
          merged.default = mergedDefault;
        }
        value = merged;
      } catch {
        // Spread/merge can throw (e.g. TDZ on `default` during circular ESM load); use mock only.
        value = produced;
      }
    }
  }

  for (const id of ids) {
    mock.module(id, () => value as any);
  }
}

export function resetMockState() {
  _moduleActuals.clear();
}

(globalThis as any).mock = mock;
(globalThis as any).spyOn = spyOn;

const bunTestModule = await import("bun:test");
export const bunJest = (bunTestModule as any).jest;
if (bunJest) {
  bunJest.requireActual = (specifier: string) => {
    if (specifier.startsWith(".") || specifier.startsWith("/")) {
      const caller = Bun.main;
      if (caller) return createRequire(caller)(specifier);
    }
    return _requireModule(specifier);
  };
  bunJest.resetModules = () => {};
}
(globalThis as any).useFakeTimers = (opts?: { now?: number | Date }) => bunJest.useFakeTimers(opts);
(globalThis as any).useRealTimers = () => bunJest.useRealTimers();
(globalThis as any).advanceTimersByTime = (ms: number) => bunJest.advanceTimersByTime(ms);
(globalThis as any).runAllTimers = () => bunJest.runAllTimers();
(globalThis as any).setSystemTime = (now?: number | Date) => bunJest.setSystemTime(now);
(globalThis as any).mockModule = registerMock;
(globalThis as any).requireActual = bunJest.requireActual;
(globalThis as any).clearAllMocks = () => bunJest.clearAllMocks();
(globalThis as any).resetAllMocks = () => bunJest.resetAllMocks();
(globalThis as any).restoreAllMocks = () => bunJest.restoreAllMocks();
(globalThis as any).resetModules = () => {};
