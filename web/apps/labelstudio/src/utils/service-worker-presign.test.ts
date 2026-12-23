import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

// Runs apps/labelstudio/sw.js in a minimal worker context. The workbox imports are replaced by stubs,
// since only the presign/resolve fetch handler is under test.
const serviceWorkerPath = path.resolve(__dirname, "../../sw.js");

const APP_ORIGIN = "https://labelstudio.example";
const STORAGE_URL = "https://bucket.storage.example/object?signature=abc";
const RESOLVE_URL = `${APP_ORIGIN}/tasks/1/resolve/?fileuri=czM6Ly9idWNrZXQvb2JqZWN0`;

type FakeRequest = {
  url: string;
  referrer: string;
  destination: string;
  mode: string;
  headers: Headers;
};

function makeRequest(destination: string, mode = "no-cors"): FakeRequest {
  return { url: RESOLVE_URL, referrer: `${APP_ORIGIN}/projects/1/data`, destination, mode, headers: new Headers() };
}

function storageResponse() {
  // What fetch() returns after following the resolve endpoint's redirect to the storage object.
  const response = new Response("storage object", { headers: { "Cache-Control": "max-age=3600" } });
  Object.defineProperty(response, "redirected", { value: true });
  Object.defineProperty(response, "url", { value: STORAGE_URL });
  return response;
}

function createHarness() {
  const handlers: Record<string, ((event: any) => unknown)[]> = {};
  const cache = { put: jest.fn(() => Promise.resolve()), keys: jest.fn(() => Promise.resolve([])) };
  const fetchMock = jest.fn(() => Promise.resolve(storageResponse()));

  const context = {
    clientsClaim: () => {},
    precacheAndRoute: () => {},
    caches: {
      match: jest.fn(() => Promise.resolve(undefined)),
      open: jest.fn(() => Promise.resolve(cache)),
    },
    clients: { claim: jest.fn(() => Promise.resolve()) },
    console: { ...console, log: jest.fn(), error: jest.fn() },
    fetch: fetchMock,
    Headers,
    Response,
    setInterval: jest.fn(),
    self: {
      __WB_MANIFEST: [],
      addEventListener: (type: string, handler: (event: any) => unknown) => {
        handlers[type] ??= [];
        handlers[type].push(handler);
      },
      location: { origin: APP_ORIGIN },
      skipWaiting: () => {},
    },
  };

  const source = fs.readFileSync(serviceWorkerPath, "utf8").replace(/^import .*$/gm, "");
  vm.runInNewContext(source, context);

  return {
    cache,
    fetchMock,
    dispatchFetch(request: FakeRequest) {
      let response: Promise<Response> | undefined;
      handlers.fetch.forEach((handler) =>
        handler({
          request,
          respondWith: (value: Promise<Response> | Response) => {
            response = Promise.resolve(value);
          },
        }),
      );
      return response;
    },
  };
}

describe("presign service worker", () => {
  it.each([
    ["document", "navigate"],
    ["script", "no-cors"],
    ["style", "no-cors"],
    ["worker", "same-origin"],
    ["object", "no-cors"],
    ["embed", "no-cors"],
    ["iframe", "navigate"],
  ])("leaves %s requests to the browser", (destination, mode) => {
    const harness = createHarness();

    expect(harness.dispatchFetch(makeRequest(destination, mode))).toBeUndefined();
    expect(harness.fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    "image",
    "audio",
    "video",
    "track",
    "",
  ])("handles %j requests and caches the redirect", async (destination) => {
    const harness = createHarness();

    const response = await harness.dispatchFetch(makeRequest(destination));

    expect(harness.fetchMock).toHaveBeenCalledWith(RESOLVE_URL);
    expect(await response?.text()).toBe("storage object");
    await new Promise((resolve) => setTimeout(resolve, 0));
    const [, cached] = harness.cache.put.mock.calls[0] as unknown as [unknown, Response];
    expect(cached.status).toBe(303);
    expect(cached.headers.get("Location")).toBe(STORAGE_URL);
  });
});
