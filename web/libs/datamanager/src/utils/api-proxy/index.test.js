import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { APIProxy } from "./index";

describe("APIProxy network failures", () => {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;

  beforeEach(() => {
    globalThis.fetch = mock(async () => {
      throw new TypeError("Failed to fetch");
    });
    console.error = mock(() => {});
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  });

  it("resolves with an error result instead of rejecting when fetch fails", async () => {
    const api = new APIProxy({
      gateway: "http://localhost/api",
      endpoints: { tasks: "/tasks" },
    });

    const result = await api.tasks();

    expect(result).toMatchObject({ error: "Failed to fetch" });
  });
});
