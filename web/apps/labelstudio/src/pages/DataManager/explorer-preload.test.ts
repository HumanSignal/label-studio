import { afterEach, describe, expect, it, mock } from "bun:test";
import {
  consumeLsoExplorerPreload,
  lsoExplorerPreloadUrls,
  preloadLsoExplorerData,
  resetLsoExplorerPreloadForTests,
} from "./explorer-preload";

describe("LSO explorer-preload", () => {
  afterEach(() => {
    resetLsoExplorerPreloadForTests();
  });

  it("preloads DM chunk, columns, views, project state, and ML backends in parallel once", async () => {
    const fetchedUrls: string[] = [];
    const fetchJson = mock(async (url: string) => {
      fetchedUrls.push(url);
      return { url };
    });
    const loadDataManager = mock(async () => ({ loaded: true }));

    const first = preloadLsoExplorerData(42, { fetchJson, loadDataManager });
    const second = preloadLsoExplorerData(42, { fetchJson, loadDataManager });

    expect(second).toBe(first);
    expect(loadDataManager).toHaveBeenCalledTimes(1);

    const urls = lsoExplorerPreloadUrls(42);
    expect(fetchedUrls).toEqual([urls.columns, urls.views, urls.project, urls.mlBackends]);

    const consumed = consumeLsoExplorerPreload(42);
    expect(consumed).toBe(first);
    expect(consumeLsoExplorerPreload(42)).toBeUndefined();
  });
});
