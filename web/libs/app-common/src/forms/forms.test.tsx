import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { z } from "zod";

globalThis.location ??= window.location;

const { ApiContext } = await import("@humansignal/core");
const { Button, Checkbox, Radio } = await import("@humansignal/ui");
const {
  Form,
  FormCheckbox,
  FormCheckboxGroup,
  FormControl,
  FormInput,
  FormMessage,
  FormNumberInput,
  FormRadioGroup,
  FormSelect,
  FormTextArea,
  FormToggle,
  useAppForm,
  useFormValue,
} = await import("./index");
type AppForm<TIn extends Record<string, unknown>, TOut = TIn> = import("./index").AppForm<TIn, TOut>;

// Shaped like the ML backend form: text, number, a choice that shows another field, a toggle.
const backendSchema = z.object({
  title: z.string().min(1, "Enter a name"),
  url: z.url("Enter a valid URL"),
  timeout: z.number().int().min(1, "At least 1 second").nullable(),
  auth_method: z.enum(["NONE", "BASIC_AUTH"]),
  basic_auth_user: z.string().optional(),
  is_interactive: z.boolean(),
  description: z.string().optional(),
});
type Backend = z.input<typeof backendSchema> & { id: number };

const backend: Backend = {
  id: 7,
  title: "Sentiment",
  url: "https://ml.example.com",
  timeout: 100,
  auth_method: "NONE",
  basic_auth_user: "",
  is_interactive: false,
  description: "",
};

type Result = Record<string, unknown> | null;
const ok = (extra: Record<string, unknown> = {}): Result => ({
  ...extra,
  response: {},
  $meta: { ok: true, status: 200 },
});
const failed = (status: number, response: Record<string, unknown>): Result => ({
  error: "Request failed",
  response,
  $meta: { ok: false, status },
});

function renderWithApi(ui: ReactNode, result: Result = ok()) {
  const callApi = mock(async (_method: string, _options?: Record<string, unknown>) => result);
  const view = render(<ApiContext.Provider value={{ callApi } as never}>{ui}</ApiContext.Provider>);
  const rerender = (next: ReactNode) =>
    view.rerender(<ApiContext.Provider value={{ callApi } as never}>{next}</ApiContext.Provider>);
  return { callApi, rerender };
}

type BackendFormProps = {
  record?: Backend;
  onSubmit?: (data: z.output<typeof backendSchema>) => unknown;
  onSuccess?: (response: unknown, data: z.output<typeof backendSchema>) => void;
  onError?: (result: unknown) => void;
  expose?: (form: AppForm<z.input<typeof backendSchema>, z.output<typeof backendSchema>>) => void;
};

function BackendForm({ record = backend, onSubmit, onSuccess, onError, expose }: BackendFormProps) {
  const form = useAppForm({
    schema: backendSchema,
    values: record,
    ...(onSubmit ? { onSubmit } : { action: "updateMLBackend", params: { pk: record.id } }),
    onSuccess,
    onError,
  });
  const auth = useFormValue(form, "auth_method");
  expose?.(form);

  return (
    <Form form={form}>
      <FormInput form={form} name="title" label="Name" />
      <FormInput form={form} name="url" label="Backend URL" />
      <FormNumberInput form={form} name="timeout" label="Timeout" />
      <FormRadioGroup form={form} name="auth_method" label="Authentication">
        <Radio value="NONE" label="No authentication" />
        <Radio value="BASIC_AUTH" label="Basic authentication" />
      </FormRadioGroup>
      {auth === "BASIC_AUTH" && <FormInput form={form} name="basic_auth_user" label="Username" />}
      <FormToggle form={form} name="is_interactive" label="Interactive preannotations" />
      <FormTextArea form={form} name="description" label="Description" />
      <FormMessage />
      <Button type="submit">Save</Button>
      <span data-testid="dirty">{form.isDirty ? "dirty" : "clean"}</span>
    </Form>
  );
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  });
};
const describedBy = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

afterEach(() => {
  mock.restore();
});

describe("useAppForm: submit", () => {
  it("sends the validated values to the API action with its params", async () => {
    const onSuccess = mock();
    const { callApi } = renderWithApi(<BackendForm onSuccess={onSuccess} />, ok({ id: 7 }));

    type("Name", "Sentiment v2");
    fireEvent.click(screen.getByLabelText("Interactive preannotations"));
    await save();

    expect(callApi).toHaveBeenCalledTimes(1);
    const [method, options] = callApi.mock.calls[0];
    expect(method).toBe("updateMLBackend");
    expect(options?.params).toEqual({ pk: 7 });
    // The schema's output: the record's `id` is not a form field, so it is not sent.
    expect(options?.body).toEqual({
      title: "Sentiment v2",
      url: "https://ml.example.com",
      timeout: 100,
      auth_method: "NONE",
      basic_auth_user: "",
      is_interactive: true,
      description: "",
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onSuccess.mock.calls[0][1].title).toBe("Sentiment v2");
  });

  it("calls onSubmit with the validated values and leaves the API alone", async () => {
    const onSubmit = mock();
    const { callApi } = renderWithApi(<BackendForm onSubmit={onSubmit} />);

    type("Timeout", "30");
    await save();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].timeout).toBe(30);
    expect(callApi).not.toHaveBeenCalled();
  });

  it("is clean after a save and dirty after an edit", async () => {
    renderWithApi(<BackendForm />);
    expect(screen.getByTestId("dirty").textContent).toBe("clean");

    type("Name", "Other");
    expect(screen.getByTestId("dirty").textContent).toBe("dirty");

    await save();
    expect(screen.getByTestId("dirty").textContent).toBe("clean");
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Other");
  });
});

describe("useAppForm: client errors", () => {
  it("shows the schema's messages on the fields and sends nothing", async () => {
    const { callApi } = renderWithApi(<BackendForm />);

    type("Name", "");
    type("Backend URL", "not a url");
    await save();

    const name = screen.getByLabelText("Name");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(name)).toContain("Enter a name");
    expect(describedBy(screen.getByLabelText("Backend URL"))).toContain("Enter a valid URL");
    expect(callApi).not.toHaveBeenCalled();
  });

  it("moves focus to the first invalid field", async () => {
    renderWithApi(<BackendForm />);

    type("Backend URL", "nope");
    type("Timeout", "0");
    await save();

    expect(document.activeElement).toBe(screen.getByLabelText("Backend URL"));
  });
});

describe("useAppForm: a rule with no field", () => {
  const ruleSchema = z
    .object({ email: z.boolean(), sms: z.boolean() })
    .refine((v) => v.email || v.sms, { path: ["channel"], message: "Pick at least one channel." });

  function RuleForm({ onSubmit }: { onSubmit: () => unknown }) {
    const form = useAppForm({ schema: ruleSchema, defaultValues: { email: false, sms: false }, onSubmit });
    return (
      <Form form={form}>
        <FormToggle form={form} name="email" label="Email" />
        <FormToggle form={form} name="sms" label="SMS" />
        <FormMessage />
        <Button type="submit">Save</Button>
      </Form>
    );
  }

  it("shows its message on submit and clears it on the next change", async () => {
    const onSubmit = mock(() => ({}));
    renderWithApi(<RuleForm onSubmit={onSubmit} />);
    await save();
    expect(screen.getByText("Pick at least one channel.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("Email"));
    await waitFor(() => expect(screen.queryByText("Pick at least one channel.")).toBeNull());
  });
});

describe("useAppForm: server errors", () => {
  it("puts validation_errors on the matching field and the rest in the form message", async () => {
    const onError = mock();
    renderWithApi(
      <BackendForm onError={onError} />,
      failed(400, { validation_errors: { url: ["Could not reach this URL"], project: ["Project is archived"] } }),
    );

    await save();

    const url = screen.getByLabelText("Backend URL");
    expect(url.getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(url)).toContain("Could not reach this URL");
    expect(screen.getByTestId("form-message").textContent).toContain("Project is archived");
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("sends an error for a field that is not on screen to the form message", async () => {
    renderWithApi(<BackendForm />, failed(400, { validation_errors: { basic_auth_user: ["Username is required"] } }));

    await save();

    expect(screen.queryByLabelText("Username")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Username is required");
  });

  it("shows the response detail when the API names no field", async () => {
    renderWithApi(<BackendForm />, failed(403, { detail: "You cannot edit this model" }));

    await save();

    expect(screen.getByRole("alert").textContent).toContain("You cannot edit this model");
  });

  it("handles request errors itself and leaves server faults to the global dialog", async () => {
    const { callApi } = renderWithApi(<BackendForm />);
    await save();

    const errorFilter = callApi.mock.calls[0][1]?.errorFilter as (response: unknown) => boolean;
    // true means "handled here": the API provider then shows no global error.
    expect(errorFilter(failed(400, {}))).toBe(true);
    expect(errorFilter(failed(500, {}))).toBe(false);
  });

  it("shows nothing of its own when the global dialog took the error", async () => {
    const onSuccess = mock();
    renderWithApi(<BackendForm onSuccess={onSuccess} />, null);

    await save();

    expect(screen.queryByRole("alert")).toBeNull();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("clears a server error when the field is edited and saved again", async () => {
    const { callApi } = renderWithApi(<BackendForm />, failed(400, { validation_errors: { url: ["Unreachable"] } }));
    await save();
    expect(describedBy(screen.getByLabelText("Backend URL"))).toContain("Unreachable");

    callApi.mockImplementation(async () => ok());
    type("Backend URL", "https://other.example.com");
    await save();

    expect(screen.getByLabelText("Backend URL").getAttribute("aria-invalid")).toBeNull();
    expect(callApi).toHaveBeenCalledTimes(2);
  });
});

describe("useAppForm: prefill", () => {
  it("has the record's values on the first render", () => {
    renderWithApi(<BackendForm />);

    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Sentiment");
    expect((screen.getByLabelText("Timeout") as HTMLInputElement).value).toBe("100");
    expect((screen.getByLabelText("No authentication") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Interactive preannotations") as HTMLInputElement).checked).toBe(false);
  });

  it("has them inside the first render, before any effect runs", () => {
    const seen: string[] = [];
    function Probe() {
      const form = useAppForm({
        schema: z.object({ title: z.string() }),
        values: { title: "Sentiment" },
        action: "save",
      });
      seen.push(form.getValues().title);
      return (
        <Form form={form}>
          <FormControl form={form} name="title">
            {(field) => {
              seen.push(field.value);
              return <input id={field.id} />;
            }}
          </FormControl>
        </Form>
      );
    }
    renderWithApi(<Probe />);

    expect(seen.slice(0, 2)).toEqual(["Sentiment", "Sentiment"]);
  });

  it("follows the record when it changes", async () => {
    const { rerender } = renderWithApi(<BackendForm />);

    rerender(
      <BackendForm
        record={{ ...backend, title: "Toxicity", timeout: 5, auth_method: "BASIC_AUTH", basic_auth_user: "ana" }}
      />,
    );

    await waitFor(() => expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Toxicity"));
    expect((screen.getByLabelText("Timeout") as HTMLInputElement).value).toBe("5");
    expect((screen.getByLabelText("Username") as HTMLInputElement).value).toBe("ana");
    expect(screen.getByTestId("dirty").textContent).toBe("clean");
  });
});

describe("the form object", () => {
  it("sets values and errors, and resets", async () => {
    let form!: AppForm<z.input<typeof backendSchema>, z.output<typeof backendSchema>>;
    renderWithApi(<BackendForm expose={(current) => (form = current)} />);

    act(() => form.setValue("title", "Set by code"));
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Set by code");
    expect(screen.getByTestId("dirty").textContent).toBe("dirty");

    act(() => form.setError("title", "Already taken"));
    expect(describedBy(screen.getByLabelText("Name"))).toContain("Already taken");

    act(() => form.reset());
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Sentiment");
    expect(screen.getByTestId("dirty").textContent).toBe("clean");
    expect(form.getValues().title).toBe("Sentiment");
  });

  it("keeps the errors on screen when a reset asks to", () => {
    let form!: AppForm<z.input<typeof backendSchema>, z.output<typeof backendSchema>>;
    renderWithApi(<BackendForm expose={(current) => (form = current)} />);

    act(() => form.setValue("title", "Set by code"));
    act(() => form.setError("title", "Already taken"));
    act(() => form.reset(undefined, { keepErrors: true }));

    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Sentiment");
    expect(describedBy(screen.getByLabelText("Name"))).toContain("Already taken");
  });

  it("shows a field that depends on another through useFormValue", () => {
    renderWithApi(<BackendForm />);
    expect(screen.queryByLabelText("Username")).toBeNull();

    fireEvent.click(screen.getByLabelText("Basic authentication"));

    expect(screen.getByLabelText("Username")).toBeTruthy();
  });
});

// Shaped like the webhook form: a select, a checkbox, a group of checkboxes and a control with no wrapper.
const webhookSchema = z.object({
  method: z.string().min(1, "Choose a method"),
  send_payload: z.boolean(),
  actions: z.array(z.string()).min(1, "Choose at least one event"),
  headers: z.string(),
});

function WebhookForm({ method = "POST" }: { method?: string }) {
  const form = useAppForm({
    schema: webhookSchema,
    defaultValues: { method, send_payload: true, actions: ["TASK_CREATED"], headers: "" },
    action: "createWebhook",
  });

  return (
    <Form form={form}>
      <FormControl form={form} name="headers" label="Headers">
        {(field) => (
          <input
            id={field.id}
            data-testid="headers"
            ref={field.ref}
            aria-describedby={field["aria-describedby"]}
            value={field.value}
            onChange={(event) => field.onChange(event.target.value)}
            onBlur={field.onBlur}
            aria-invalid={field.invalid || undefined}
            disabled={field.disabled}
          />
        )}
      </FormControl>
      <FormSelect
        form={form}
        name="method"
        label="Method"
        options={[
          { value: "POST", label: "POST" },
          { value: "PUT", label: "PUT" },
        ]}
      />
      <FormCheckbox form={form} name="send_payload" label="Send payload" />
      <FormCheckboxGroup form={form} name="actions" label="Events">
        <Checkbox value="TASK_CREATED" label="Task created" />
        <Checkbox value="TASK_DELETED" label="Task deleted" />
      </FormCheckboxGroup>
      <FormMessage />
      <Button type="submit">Save</Button>
    </Form>
  );
}

describe("bound fields", () => {
  it("binds Select, Checkbox, CheckboxGroup and a control without a wrapper", async () => {
    const { callApi } = renderWithApi(<WebhookForm />);

    fireEvent.change(screen.getByTestId("headers"), { target: { value: "X-Token: 1" } });
    fireEvent.click(screen.getByLabelText("Send payload"));
    fireEvent.click(screen.getByLabelText("Task deleted"));
    await save();

    expect(callApi.mock.calls[0][1]?.body).toEqual({
      method: "POST",
      send_payload: false,
      actions: ["TASK_CREATED", "TASK_DELETED"],
      headers: "X-Token: 1",
    });
  });

  it("shows a group's error and a select's invalid state", async () => {
    const { callApi } = renderWithApi(<WebhookForm method="" />);

    fireEvent.click(screen.getByLabelText("Task created"));
    await save();

    expect(screen.getByText("Choose at least one event")).toBeTruthy();
    expect(screen.getByText("Choose a method")).toBeTruthy();
    const trigger = document.querySelector('[data-name="method"]');
    expect(trigger?.getAttribute("aria-invalid")).toBe("true");
    // The select comes first in the form, so it takes the focus.
    expect(document.activeElement).toBe(trigger);
    expect(callApi).not.toHaveBeenCalled();
  });

  it("moves focus into a group when it is the first invalid field", async () => {
    renderWithApi(<WebhookForm />);

    fireEvent.click(screen.getByLabelText("Task created"));
    await save();

    expect(document.activeElement).toBe(screen.getByLabelText("Task created"));
  });

  it("puts a server error on a control without a wrapper", async () => {
    renderWithApi(<WebhookForm />, failed(400, { validation_errors: { headers: ["Not valid JSON"] } }));

    await save();

    expect(screen.getByText("Not valid JSON")).toBeTruthy();
    expect(screen.getByTestId("headers").getAttribute("aria-invalid")).toBe("true");
  });

  it("disables the fields while the request is in flight", async () => {
    let finish!: (result: Result) => void;
    const callApi = mock(() => new Promise<Result>((resolve) => (finish = resolve)));
    render(
      <ApiContext.Provider value={{ callApi } as never}>
        <BackendForm />
      </ApiContext.Provider>,
    );

    await save();
    expect((screen.getByLabelText("Name") as HTMLInputElement).disabled).toBe(true);

    await act(async () => finish(ok()));
    expect((screen.getByLabelText("Name") as HTMLInputElement).disabled).toBe(false);
  });
});

describe("bound fields: ids", () => {
  function LinkedForm() {
    const form = useAppForm({
      schema: z.object({ on: z.boolean(), agree: z.boolean() }),
      defaultValues: { on: false, agree: false },
      action: "save",
    });
    return (
      <Form form={form}>
        <FormToggle form={form} name="on" id="turn-it-on" label="On" />
        <FormCheckbox form={form} name="agree" id="agree-to-it" label="Agree" />
        <FormToggle form={form} name="on" label="Unnamed" />
      </Form>
    );
  }

  // Settings pages and the command palette link to a field by its id.
  it("keeps the id given to a toggle or a checkbox, and labels it", () => {
    renderWithApi(<LinkedForm />);

    expect(document.getElementById("turn-it-on")).toBe(screen.getByLabelText("On"));
    expect(document.getElementById("agree-to-it")).toBe(screen.getByLabelText("Agree"));
    expect(screen.getByLabelText("Unnamed").id).not.toBe("");
  });
});

describe("Form: development checks", () => {
  function StrayForm() {
    const form = useAppForm({ schema: z.object({ title: z.string() }), defaultValues: { title: "" }, action: "save" });
    return (
      <Form form={form}>
        <FormInput form={form} name="title" label="Title" />
        <input name="stray" aria-label="Stray" />
        <input aria-label="Search" />
      </Form>
    );
  }

  it("warns about a named input that is not bound to the form", async () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    renderWithApi(<StrayForm />);

    await waitFor(() => expect(warn).toHaveBeenCalled());
    const messages = warn.mock.calls.map((call) => String(call[0])).join("\n");
    expect(messages).toContain('"stray"');
    expect(messages).not.toContain('"title"');
  });
});

// Never called: these lines only have to compile, or fail to, as marked.
export function typeChecks() {
  const form = useAppForm({ schema: backendSchema, values: backend, action: "updateMLBackend" });
  return (
    <Form form={form}>
      <FormInput form={form} name="title" />
      <FormNumberInput form={form} name="timeout" />
      <FormToggle form={form} name="is_interactive" />
      {/* @ts-expect-error not a field of the schema */}
      <FormInput form={form} name="titel" />
      {/* @ts-expect-error a text field is not a number */}
      <FormNumberInput form={form} name="title" />
      {/* @ts-expect-error a number is not a boolean */}
      <FormToggle form={form} name="timeout" />
      {/* @ts-expect-error the form is required */}
      <FormInput name="title" />
    </Form>
  );
}
