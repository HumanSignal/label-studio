import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiContext } from "@humansignal/core";
import { ToastContext } from "@humansignal/ui";
import { recordRequests } from "../../forms/testing";

globalThis.location ??= window.location;

// The form is rendered with the settings it edits, so no module is replaced: a replaced module would leak into
// the other test files of the run.
const { createStore, Provider } = await import("jotai");
const { queryClientAtom } = await import("jotai-tanstack-query");
const { TokenSettingsModalView } = await import("./index");

// A store of its own with a stand-in query client: nothing shared with other tests is touched.
const invalidateQueries = mock();
const store = createStore();
store.set(queryClientAtom, { invalidateQueries } as never);

const stored = { api_tokens_enabled: true, legacy_api_tokens_enabled: false, api_token_ttl_days: 30 };
const OLD_NEVER = 200 * 365;

const renderForm = (settings: typeof stored, props: { showTTL?: boolean; onSaved?: () => void } = {}) => {
  const recorder = recordRequests({});
  const view = render(
    <Provider store={store}>
      <ApiContext.Provider value={{ callApi: recorder.callApi } as any}>
        <TokenSettingsModalView settings={settings} showTTL={props.showTTL ?? true} onSaved={props.onSaved} />
      </ApiContext.Provider>
    </Provider>,
  );
  const save = () => fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
  return { recorder, save };
};

const sent = async (recorder: ReturnType<typeof recordRequests>) => {
  await waitFor(() => expect(recorder.requests).toHaveLength(1));
  expect(recorder.requests[0].target).toBe("accessTokenUpdateSettings");
  return recorder.requests[0].body;
};

// Recorded with recordRequests from the form on the old engine, driven the same way, before it was removed.
// One difference: the old form sent the days as text ("30"), the form on the kit sends a number.
describe("Token settings: sends what the form on the old engine sent", () => {
  afterEach(() => invalidateQueries.mockClear());

  it("turning legacy tokens on", async () => {
    const { recorder, save } = renderForm(stored);
    fireEvent.click(screen.getByLabelText(/^Legacy Tokens/));
    save();
    expect(await sent(recorder)).toEqual({
      api_tokens_enabled: true,
      legacy_api_tokens_enabled: true,
      api_token_ttl_days: 30,
    });
    recorder.restore();
  });

  it("turning personal access tokens off still sends the time-to-live", async () => {
    const { recorder, save } = renderForm(stored);
    fireEvent.click(screen.getByLabelText(/^Personal Access Tokens/));
    save();
    expect(await sent(recorder)).toEqual({
      api_tokens_enabled: false,
      legacy_api_tokens_enabled: false,
      api_token_ttl_days: 30,
    });
    recorder.restore();
  });

  it("without the time-to-live on screen, only the two switches are sent", async () => {
    const { recorder, save } = renderForm(stored, { showTTL: false });
    fireEvent.click(screen.getByLabelText(/^Legacy Tokens/));
    save();
    expect(await sent(recorder)).toEqual({ api_tokens_enabled: true, legacy_api_tokens_enabled: true });
    recorder.restore();
  });
});

describe("Token settings form", () => {
  afterEach(() => invalidateQueries.mockClear());

  it("sends the days the user typed", async () => {
    const { recorder, save } = renderForm(stored);
    const days = screen.getByLabelText(/^Time-to-Live/);
    fireEvent.change(days, { target: { value: "45" } });
    fireEvent.blur(days);
    save();
    expect(await sent(recorder)).toEqual({
      api_tokens_enabled: true,
      legacy_api_tokens_enabled: false,
      api_token_ttl_days: 45,
    });
    recorder.restore();
  });

  it("offers no never-expires option", () => {
    const { recorder } = renderForm(stored);
    expect(screen.queryByLabelText(/^Never expires/)).toBeNull();
    recorder.restore();
  });

  it("shows the old 200-year time-to-live as the 366-day cap and sends the cap on save", async () => {
    const { recorder, save } = renderForm({ ...stored, api_token_ttl_days: OLD_NEVER });
    expect((screen.getByLabelText(/^Time-to-Live/) as HTMLInputElement).value).toBe("366");
    fireEvent.click(screen.getByLabelText(/^Legacy Tokens/));
    save();
    expect(await sent(recorder)).toEqual({
      api_tokens_enabled: true,
      legacy_api_tokens_enabled: true,
      api_token_ttl_days: 366,
    });
    recorder.restore();
  });

  it("disables the time-to-live while personal access tokens are off", () => {
    const { recorder } = renderForm({ ...stored, api_tokens_enabled: false });
    expect(screen.getByLabelText(/^Time-to-Live/)).toBeDisabled();
    recorder.restore();
  });

  it.each([
    ["5", "Time-to-live must be at least 10 days"],
    ["367", "Time-to-live cannot exceed 366 days"],
    ["99999999", "Time-to-live cannot exceed 366 days"],
  ])("refuses %s typed days on the field when the user clicks away, instead of changing them", async (typed, error) => {
    const { recorder, save } = renderForm(stored);
    const days = screen.getByLabelText(/^Time-to-Live/) as HTMLInputElement;
    fireEvent.focus(days);
    fireEvent.change(days, { target: { value: typed } });
    fireEvent.blur(days);
    expect(days.value).toBe(typed);
    save();
    expect(await screen.findByText(error)).toBeInTheDocument();
    expect(recorder.requests).toHaveLength(0);
    recorder.restore();
  });

  it("refuses fewer than ten days, but not while personal access tokens are off", async () => {
    const { recorder, save } = renderForm({ ...stored, api_token_ttl_days: 5 });
    fireEvent.click(screen.getByLabelText(/^Legacy Tokens/));
    save();
    expect(await screen.findByText("Time-to-live must be at least 10 days")).toBeInTheDocument();
    expect(recorder.requests).toHaveLength(0);

    fireEvent.click(screen.getByLabelText(/^Personal Access Tokens/));
    save();
    expect(await sent(recorder)).toEqual({
      api_tokens_enabled: false,
      legacy_api_tokens_enabled: true,
      api_token_ttl_days: 5,
    });
    recorder.restore();
  });

  it("reloads the settings and tells the caller once saved", async () => {
    const onSaved = mock();
    const { recorder, save } = renderForm(stored, { onSaved });
    fireEvent.click(screen.getByLabelText(/^Legacy Tokens/));
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["api-settings"] });
    recorder.restore();
  });

  it("confirms the save with the one settings toast", async () => {
    const show = mock(() => "toast");
    const recorder = recordRequests({});
    const view = render(
      <ToastContext.Provider value={{ show, dismiss: mock() }}>
        <Provider store={store}>
          <ApiContext.Provider value={{ callApi: recorder.callApi } as any}>
            <TokenSettingsModalView settings={stored} showTTL />
          </ApiContext.Provider>
        </Provider>
      </ToastContext.Provider>,
    );
    fireEvent.click(screen.getByLabelText(/^Legacy Tokens/));
    fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
    await waitFor(() => expect(show).toHaveBeenCalledTimes(1));
    expect(show).toHaveBeenCalledWith({ message: "Settings saved successfully" });
    recorder.restore();
  });
});

describe("Token settings with an identity check", () => {
  const challenged = {
    $meta: { ok: false, status: 403 },
    response: {
      detail: "Confirm your identity to continue.",
      display_context: { step_up: { method: "password", reauthenticate_url: "/user/login/" } },
    },
  };

  it("shows no error and keeps Save enabled when the user cancels the check", async () => {
    const { StepUpProvider } = await import("../../components/step-up/step-up-provider");
    const callApi = mock(async () => challenged);
    const onSaved = mock();
    const view = render(
      <Provider store={store}>
        <ApiContext.Provider value={{ callApi } as any}>
          <StepUpProvider>
            <TokenSettingsModalView settings={stored} showTTL onSaved={onSaved} />
          </StepUpProvider>
        </ApiContext.Provider>
      </Provider>,
    );
    fireEvent.click(screen.getByLabelText(/^Legacy Tokens/));
    fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);

    fireEvent.click(await screen.findByTestId("step-up-cancel"));

    await waitFor(() => expect(screen.queryByTestId("step-up-cancel")).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: "Save Changes" })).toBeEnabled());
    expect(screen.queryByTestId("form-message")).toBeNull();
    expect(screen.queryByText("Confirm your identity to continue.")).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
    expect(callApi).toHaveBeenCalledTimes(1);
  });
});
