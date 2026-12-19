/**
 * Test helper for moving a form onto the kit: records the requests a form sends, so the new form can be
 * shown to send what the old one sent.
 *
 * A form on the kit goes through the API context: render it with `recorder.callApi`. An old engine form
 * brings its own API provider and ends in `fetch`, which the recorder replaces until `restore()`.
 *
 *   const recorder = recordRequests();
 *   renderWithProviders(<OldForm />);           // or <NewForm /> with { callApi: recorder.callApi }
 *   ...drive the form and submit it...
 *   await waitFor(() => expect(recorder.requests).toHaveLength(1));
 *   expect(recorder.requests[0].body).toEqual(expected);
 *   recorder.restore();
 */
export type RecordedRequest = {
  /** How the request left the form. */
  via: "callApi" | "fetch";
  /** The API method name (`updateWebhook`) for `callApi`; `METHOD url` for `fetch`. */
  target: string;
  params?: unknown;
  body: unknown;
};

const readBody = (body: unknown) => {
  if (typeof body !== "string") return body ?? null;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
};

/** Starts recording. Every request is answered with `response` as a successful result. */
export function recordRequests(response: Record<string, unknown> = {}) {
  const requests: RecordedRequest[] = [];
  const realFetch = globalThis.fetch;

  const callApi = async (action: string, options: { params?: unknown; body?: unknown } = {}) => {
    requests.push({ via: "callApi", target: action, params: options.params, body: options.body ?? null });
    return { ...response, $meta: { ok: true, status: 200 } };
  };

  globalThis.fetch = (async (url: unknown, init?: { method?: string; body?: unknown }) => {
    requests.push({ via: "fetch", target: `${init?.method ?? "GET"} ${String(url)}`, body: readBody(init?.body) });
    return new Response(JSON.stringify(response), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  return {
    requests,
    callApi,
    /** The requests that write: what a form sends, without the reads a page makes around it. */
    writes: () => requests.filter((request) => request.via === "callApi" || !request.target.startsWith("GET ")),
    restore: () => {
      globalThis.fetch = realFetch;
    },
  };
}
