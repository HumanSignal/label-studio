export type LsoExplorerPreload = {
  projectId: string;
  bundle: Promise<unknown>;
  columns: Promise<unknown>;
  views: Promise<unknown>;
  project: Promise<unknown>;
  mlBackends: Promise<unknown>;
  createdAt: number;
};

/** Unconsumed preloads older than this are discarded so a later visit is not served stale data. */
export const LSO_EXPLORER_PRELOAD_TTL_MS = 8_000;

const inflight = new Map<string, LsoExplorerPreload>();

export function lsoExplorerPreloadUrls(projectId: number | string) {
  const origin = String(window.APP_SETTINGS?.hostname ?? "").replace(/\/$/, "");
  const id = encodeURIComponent(String(projectId));
  return {
    columns: `${origin}/api/dm/columns?project=${id}`,
    views: `${origin}/api/dm/views?project=${id}`,
    project: `${origin}/api/dm/project?project=${id}`,
    mlBackends: `${origin}/api/ml?project=${id}`,
  };
}

async function defaultFetchJson(url: string) {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) {
    throw new Error(`Data Manager preload failed (${response.status})`);
  }
  return response.json();
}

function attachIdleCatch<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => {});
  return promise;
}

function isFresh(entry: LsoExplorerPreload) {
  return Date.now() - entry.createdAt < LSO_EXPLORER_PRELOAD_TTL_MS;
}

/**
 * Start the LSO Data Manager chunk plus columns, views, DM project state, and ML backends
 * in parallel as soon as the route has a project id. Editor chunk and hotkeys stay deferred
 * until labeling opens (mirroring LSE's FIT-2914 architecture).
 */
export function preloadLsoExplorerData(
  projectId: number | string,
  deps?: {
    fetchJson?: (url: string) => Promise<unknown>;
    loadDataManager?: () => Promise<unknown>;
  },
) {
  const key = String(projectId);
  const existing = inflight.get(key);
  if (existing && isFresh(existing)) return existing;

  const fetchJson = deps?.fetchJson ?? defaultFetchJson;
  const loadDataManager = deps?.loadDataManager ?? (() => import("@humansignal/datamanager"));
  const urls = lsoExplorerPreloadUrls(projectId);
  const entry: LsoExplorerPreload = {
    projectId: key,
    bundle: attachIdleCatch(loadDataManager()),
    columns: attachIdleCatch(fetchJson(urls.columns)),
    views: attachIdleCatch(fetchJson(urls.views)),
    project: attachIdleCatch(fetchJson(urls.project)),
    mlBackends: attachIdleCatch(fetchJson(urls.mlBackends)),
    createdAt: Date.now(),
  };
  inflight.set(key, entry);
  return entry;
}

export function peekLsoExplorerPreload(projectId: number | string | undefined | null) {
  if (projectId == null || projectId === "") return undefined;
  const entry = inflight.get(String(projectId));
  if (!entry || !isFresh(entry)) return undefined;
  return entry;
}

export function loadLsoExplorerBundle(projectId: number | string | undefined | null): Promise<unknown> {
  const peeked = peekLsoExplorerPreload(projectId)?.bundle;
  const pending = peeked ?? import("@humansignal/datamanager");
  return pending.catch(() => {
    if (projectId != null && projectId !== "") {
      inflight.delete(String(projectId));
    }
    return import("@humansignal/datamanager");
  });
}

export function consumeLsoExplorerPreload(projectId: number | string | undefined | null) {
  if (projectId == null || projectId === "") return undefined;
  const key = String(projectId);
  const entry = inflight.get(key);
  inflight.delete(key);
  if (!entry || !isFresh(entry)) return undefined;
  return entry;
}

export function resetLsoExplorerPreloadForTests() {
  inflight.clear();
}
