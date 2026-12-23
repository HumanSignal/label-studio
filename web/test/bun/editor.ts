import { afterEach, mock } from "bun:test";

// ---------------------------------------------------------------------------
// Centralized MST mock: safe try-catch wrappers prevent per-file
// mock.module("mobx-state-tree") from polluting the global module cache.
// Test files that need specific behavior override via .mockImplementation()
// in beforeEach; preload's afterEach resets everything to the safe default.
// ---------------------------------------------------------------------------
const _mst: any = await import("mobx-state-tree");
const _mstExports: Record<string, any> = { ..._mst };
const _origGetRoot = _mst.getRoot;
const _origGetEnv = _mst.getEnv;
const _origGetParentOfType = _mst.getParentOfType;
const _origIsAlive = _mst.isAlive;
const _origDestroy = _mst.destroy;
const _origGetType = _mst.getType;

const _safeGetRoot = mock((node: any) => {
  try {
    return _origGetRoot(node);
  } catch {
    return {};
  }
});
const _safeGetEnv = mock((node: any) => {
  try {
    return _origGetEnv(node);
  } catch {
    return {};
  }
});
const _safeGetParentOfType = mock((...args: any[]) => {
  try {
    return _origGetParentOfType(...args);
  } catch {
    return null;
  }
});
const _safeIsAlive = mock((node: any) => {
  try {
    return _origIsAlive(node);
  } catch {
    return true;
  }
});
const _safeDestroy = mock((...args: any[]) => {
  try {
    return _origDestroy(...args);
  } catch {
    /* noop */
  }
});
const _safeGetType = mock((...args: any[]) => {
  try {
    return _origGetType(...args);
  } catch {
    return { name: "Unknown" };
  }
});

(globalThis as any).__mstOriginals = {
  getRoot: _origGetRoot,
  getEnv: _origGetEnv,
  getParentOfType: _origGetParentOfType,
  isAlive: _origIsAlive,
  destroy: _origDestroy,
  getType: _origGetType,
};

mock.module("mobx-state-tree", () => ({
  ..._mstExports,
  __esModule: true,
  getRoot: _safeGetRoot,
  getEnv: _safeGetEnv,
  getParentOfType: _safeGetParentOfType,
  isAlive: _safeIsAlive,
  destroy: _safeDestroy,
  getType: _safeGetType,
}));

function _resetMstMock(fn: any, impl: Function) {
  if (typeof fn?.mockReset === "function") fn.mockReset();
  if (typeof fn?.mockImplementation === "function") fn.mockImplementation(impl);
}

let destroySharedStores: (() => void) | null = null;
try {
  const sharedStoreModule = await import("../../libs/editor/src/mixins/SharedChoiceStore/mixin");
  destroySharedStores = (sharedStoreModule as any).destroy ?? null;
} catch {
  // editor module may not be available in all test suites
}

afterEach(() => {
  if (destroySharedStores) destroySharedStores();

  _resetMstMock(_safeGetRoot, (node: any) => {
    try {
      return _origGetRoot(node);
    } catch {
      return {};
    }
  });
  _resetMstMock(_safeGetEnv, (node: any) => {
    try {
      return _origGetEnv(node);
    } catch {
      return {};
    }
  });
  _resetMstMock(_safeGetParentOfType, (...a: any[]) => {
    try {
      return _origGetParentOfType(...a);
    } catch {
      return null;
    }
  });
  _resetMstMock(_safeIsAlive, (node: any) => {
    try {
      return _origIsAlive(node);
    } catch {
      return true;
    }
  });
  _resetMstMock(_safeDestroy, (...a: any[]) => {
    try {
      return _origDestroy(...a);
    } catch {
      /* noop */
    }
  });
  _resetMstMock(_safeGetType, (...a: any[]) => {
    try {
      return _origGetType(...a);
    } catch {
      return { name: "Unknown" };
    }
  });
});
