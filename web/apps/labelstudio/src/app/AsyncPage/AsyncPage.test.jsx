import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryHistory } from "history";
import { Router } from "react-router-dom";
import { ConfigContext } from "../../providers/ConfigProvider";

// AsyncPage reads the bare `location` while its module loads, which this app's test setup does not define.
globalThis.location ??= window.location;
const { AsyncPage } = await import("./AsyncPage");

describe("AsyncPage load errors", () => {
  let history;
  let fetchSpy;
  let page = 0;

  const renderPage = () => {
    history = createMemoryHistory();
    page += 1;
    return render(
      <Router history={history}>
        <ConfigContext.Provider value={{ update: mock() }}>
          <AsyncPage>
            <a href={`/async-page-${page}`} data-testid="link">
              go
            </a>
            <a href={`/async-page-${page}-other`} data-testid="other-link">
              go elsewhere
            </a>
          </AsyncPage>
        </ConfigContext.Provider>
      </Router>,
    );
  };

  afterEach(() => {
    fetchSpy?.mockRestore();
  });

  it("shows no dialog until a page fails to load", () => {
    renderPage();

    expect(screen.queryByTestId("page-error-dialog")).toBeNull();
  });

  it("shows the status, an error id and the response when the server answers with an error", async () => {
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
      async () => new Response("<h1>Boom</h1>", { status: 500, statusText: "Internal Server Error" }),
    );
    renderPage();

    fireEvent.click(screen.getByTestId("link"));

    const dialog = await screen.findByTestId("page-error-dialog");
    expect(dialog).toHaveTextContent("Error 500: Internal Server Error");
    expect(dialog).toHaveTextContent("Error ID: 500");
    expect(dialog).toHaveTextContent("Cannot load url");
    expect(dialog).toHaveTextContent(`/async-page-${page}`);
    expect(history.location.pathname).toBe("/");
  });

  it("says the server is not responding when the request itself fails", async () => {
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    renderPage();

    fireEvent.click(screen.getByTestId("link"));

    const dialog = await screen.findByTestId("page-error-dialog");
    expect(dialog).toHaveTextContent("Connection refused");
    expect(dialog).toHaveTextContent("Server not responding. Is it still running?");
    expect(history.location.pathname).toBe("/");
  });

  it("cannot be dismissed, as before", async () => {
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    renderPage();
    fireEvent.click(screen.getByTestId("link"));
    await screen.findByTestId("page-error-dialog");

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(screen.getByTestId("page-error-dialog")).toHaveTextContent("Connection refused");
    expect(screen.queryByTestId("modal-window-close-button")).toBeNull();
  });

  it("keeps the first error when another page fails after it", async () => {
    const responses = [
      () => new Response("first", { status: 500, statusText: "Internal Server Error" }),
      () => new Response("second", { status: 502, statusText: "Bad Gateway" }),
    ];
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation(async () => (responses.shift() ?? responses[0])());
    renderPage();

    fireEvent.click(screen.getByTestId("link"));
    await screen.findByTestId("page-error-dialog");
    fireEvent.click(screen.getByTestId("other-link"));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(screen.getAllByTestId("page-error-dialog")).toHaveLength(1);
    expect(screen.getByTestId("page-error-dialog")).toHaveTextContent("Error 500: Internal Server Error");
  });
});

describe("AsyncPage page swaps", () => {
  let history;
  let fetchSpy;
  let assignSpy;
  let page = 0;

  /** A response as fetch returns it after following redirects: `type` and final `url` are read-only on Response. */
  const fetched = (body, { type, url, contentType = "text/html; charset=utf-8" }) => {
    const response = new Response(body, { status: 200, headers: { "content-type": contentType } });
    Object.defineProperty(response, "type", { value: type });
    Object.defineProperty(response, "url", { value: url });
    return response;
  };

  const renderPage = (href) => {
    history = createMemoryHistory();
    page += 1;
    return render(
      <Router history={history}>
        <ConfigContext.Provider value={{ update: mock() }}>
          <AsyncPage>
            <a href={href ?? `/async-swap-${page}`} data-testid="link">
              go
            </a>
          </AsyncPage>
        </ConfigContext.Provider>
      </Router>,
    );
  };

  beforeEach(() => {
    assignSpy = spyOn(window.location, "assign").mockImplementation(() => {});
  });

  afterEach(() => {
    fetchSpy?.mockRestore();
    assignSpy?.mockRestore();
    delete window.__asyncPageInjected;
    document.getElementById("dynamic-content")?.remove();
  });

  it("does not insert a page another origin answered with, and opens it as a normal navigation", async () => {
    const storagePage =
      "<html><head><script>window.__asyncPageInjected = true;</script></head>" +
      '<body><div id="dynamic-content">stored file</div></body></html>';
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation(async () =>
      fetched(storagePage, { type: "cors", url: "https://bucket.example-storage.com/file.html" }),
    );
    renderPage(`/async-redirect-${page + 1}`);

    fireEvent.click(screen.getByTestId("link"));
    // The loader navigates and returns before reading the body, so nothing is swapped in after this
    await waitFor(() => expect(assignSpy).toHaveBeenCalledTimes(1));

    expect(assignSpy.mock.calls[0][0]).toBe(`${location.origin}/async-redirect-${page}`);
    expect(document.body.textContent).not.toContain("stored file");
    expect(document.head.innerHTML).not.toContain("__asyncPageInjected");
    expect(window.__asyncPageInjected).toBeUndefined();
    expect(history.location.pathname).toBe("/");
  });

  it("opens storage links as a normal navigation without fetching them", async () => {
    fetchSpy = spyOn(globalThis, "fetch");
    renderPage("/tasks/1/resolve/?fileuri=czM6Ly9idWNrZXQvZmlsZS5odG1s");

    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    // The handler skips storage links synchronously, before any await
    screen.getByTestId("link").dispatchEvent(click);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(click.defaultPrevented).toBe(false);
  });

  it("opens a same-origin file that is not an HTML page as a normal navigation", async () => {
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation(async () =>
      fetched('{"a": 1}', { type: "basic", url: `${location.origin}/async-json`, contentType: "application/json" }),
    );
    renderPage();

    fireEvent.click(screen.getByTestId("link"));
    await waitFor(() => expect(assignSpy).toHaveBeenCalledTimes(1));

    expect(history.location.pathname).toBe("/");
  });

  it("still swaps in a page from this app", async () => {
    const appPage =
      '<html><head><title>Settings</title></head><body><div id="dynamic-content">app settings page</div></body></html>';
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      fetched(appPage, { type: "basic", url: String(url) }),
    );
    // The server-rendered part of the page that AsyncPage replaces, outside the React tree
    const content = document.createElement("div");
    content.id = "dynamic-content";
    content.textContent = "app projects page";
    document.body.prepend(content);
    renderPage();

    fireEvent.click(screen.getByTestId("link"));

    await waitFor(() => expect(history.location.pathname).toBe(`/async-swap-${page}`));
    expect(document.getElementById("dynamic-content")).toHaveTextContent("app settings page");
    expect(assignSpy).not.toHaveBeenCalled();
  });
});
