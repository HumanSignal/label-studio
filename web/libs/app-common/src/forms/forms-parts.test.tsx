import { afterEach, describe, expect, it, mock } from "bun:test";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { z } from "zod";

globalThis.location ??= window.location;

const { ApiContext } = await import("@humansignal/core");
const { Button, Checkbox, ToastContext } = await import("@humansignal/ui");
const { useState } = await import("react");
const {
  Form,
  FormActions,
  FormCheckboxGroup,
  FormInput,
  FormMessage,
  FormModal,
  FormSection,
  FormSelect,
  FormToggle,
  ServerFields,
  origin,
  registerLeaveGuard,
  requiredText,
  secret,
  url,
  useAppForm,
  useFormRows,
  useFormValues,
  useOpenCount,
} = await import("./index");
type ServerFieldGroup = import("./index").ServerFieldGroup;

type Result = Record<string, unknown> | null;
const ok = (): Result => ({ response: {}, $meta: { ok: true, status: 200 } });
const failed = (response: Record<string, unknown>): Result => ({
  error: "Request failed",
  response,
  $meta: { ok: false, status: 400 },
});

/** An API whose requests stay open until the test settles them, one by one. */
function manualApi() {
  const pending: ((result: Result) => void)[] = [];
  const callApi = mock(
    (_method: string, _options?: { body?: Record<string, unknown> }) =>
      new Promise<Result>((resolve) => pending.push(resolve)),
  );
  const settle = async (result: Result = ok()) => {
    await act(async () => {
      pending.shift()?.(result);
    });
  };
  return { callApi, settle };
}

const withApi = (ui: ReactNode, callApi: unknown, show = mock()) => ({
  show,
  ...render(
    <ToastContext.Provider value={{ show } as never}>
      <ApiContext.Provider value={{ callApi } as never}>{ui}</ApiContext.Provider>
    </ToastContext.Provider>,
  ),
});

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};
const bodyOf = (callApi: ReturnType<typeof mock>, call = 0) =>
  (callApi.mock.calls[call][1] as { body: Record<string, unknown> }).body;

afterEach(() => {
  mock.restore();
  registerLeaveGuard(null);
});

const settingsSchema = z.object({ title: requiredText("Enter a name"), url: url() });

function SettingsForm({
  savedMessage,
  allowUnchanged,
  onUnchanged,
}: {
  savedMessage?: string;
  allowUnchanged?: boolean;
  onUnchanged?: () => void;
}) {
  const form = useAppForm({
    schema: settingsSchema,
    values: { title: "Sentiment", url: "https://ml.example.com" },
    action: "updateProject",
    savedMessage,
    onUnchanged,
  });
  return (
    <Form form={form}>
      <FormSection title="Model" description="Where requests go." headerActions={<Button type="button">Test</Button>}>
        <FormInput form={form} name="title" label="Name" />
        <FormInput form={form} name="url" label="Backend URL" />
        <FormMessage />
        <FormActions start={<span>2 fields</span>} allowUnchanged={allowUnchanged}>
          <Button type="button" look="outlined">
            Cancel
          </Button>
          <Button type="button" look="outlined" onClick={() => void form.submit()}>
            Submit From Code
          </Button>
        </FormActions>
      </FormSection>
    </Form>
  );
}

function EmptyForm({ disabledReason }: { disabledReason?: string }) {
  const form = useAppForm({
    schema: settingsSchema,
    defaultValues: { title: "", url: "" },
    action: "createProject",
  });
  return (
    <Form form={form}>
      <FormInput form={form} name="title" label="Name" />
      <FormInput form={form} name="url" label="Backend URL" />
      {disabledReason ? <FormActions disabled disabledReason={disabledReason} /> : <FormActions />}
    </Form>
  );
}

describe("FormActions", () => {
  it("is enabled with nothing changed, waits while saving and shows Saved for a moment", async () => {
    const { callApi, settle } = manualApi();
    const { show } = withApi(<SettingsForm savedMessage="Settings saved successfully" />, callApi);

    expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();

    type("Name", "Sentiment v2");
    expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled();

    await click("Save");
    expect(screen.getByRole("button", { name: /Saving/ })).toBeDisabled();

    await settle();
    expect(screen.getByRole("button", { name: "Saved" })).toBeInTheDocument();
    expect(show).toHaveBeenCalledWith({ message: "Settings saved successfully" });

    // The saved form is the new starting point: editing it again offers Save.
    type("Name", "Sentiment v3");
    await waitFor(() => expect(screen.getByRole("button", { name: /Save/ })).not.toBeDisabled());
  });

  it("stays available after a failed save, until the user changes something", async () => {
    const { callApi, settle } = manualApi();
    const { show } = withApi(<SettingsForm savedMessage="Saved" />, callApi);

    type("Name", "Taken");
    await click("Save");
    await settle(failed({ validation_errors: { title: ["A model with this name already exists"] } }));

    const button = screen.getByRole("button", { name: "Save" });
    expect(button).not.toBeDisabled();
    expect(show).not.toHaveBeenCalled();
    expect(screen.getByText("A model with this name already exists")).toBeInTheDocument();
  });

  it("shows the field errors on Save instead of waiting for a change", async () => {
    const callApi = mock();
    withApi(<EmptyForm />, callApi);

    await click("Save");

    expect(screen.getByText("Enter a name")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
    expect(callApi).not.toHaveBeenCalled();
  });

  it("sends nothing on Save with valid values and nothing changed, and says so in a toast", async () => {
    const callApi = mock();
    const { show } = withApi(<SettingsForm savedMessage="Settings saved successfully" />, callApi);

    await click("Save");

    await waitFor(() => expect(show).toHaveBeenCalledWith({ message: "No changes to save", type: "info" }));
    expect(show).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Saved" })).not.toBeInTheDocument();
    expect(callApi).not.toHaveBeenCalled();
  });

  it("sends nothing on Enter with nothing changed either", async () => {
    const callApi = mock();
    const { show } = withApi(<SettingsForm />, callApi);

    await act(async () => {
      fireEvent.submit(screen.getByLabelText("Name").closest("form") as HTMLFormElement);
    });

    await waitFor(() => expect(show).toHaveBeenCalledWith({ message: "No changes to save", type: "info" }));
    expect(callApi).not.toHaveBeenCalled();
  });

  it("runs onUnchanged instead of a request, so a modal can close", async () => {
    const callApi = mock();
    const onUnchanged = mock();
    const { show } = withApi(<SettingsForm onUnchanged={onUnchanged} />, callApi);

    await click("Save");

    await waitFor(() => expect(onUnchanged).toHaveBeenCalledTimes(1));
    expect(callApi).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
  });

  it("sends unchanged values when the form allows it", async () => {
    const { callApi, settle } = manualApi();
    withApi(<SettingsForm allowUnchanged />, callApi);

    await click("Save");

    expect(callApi).toHaveBeenCalledTimes(1);
    expect(bodyOf(callApi)).toEqual({ title: "Sentiment", url: "https://ml.example.com" });
    await settle();
    expect(screen.getByRole("button", { name: "Saved" })).toBeInTheDocument();
  });

  it("sends unchanged values when the form submits itself from code", async () => {
    const { callApi } = manualApi();
    withApi(<SettingsForm />, callApi);

    await click("Submit From Code");

    expect(callApi).toHaveBeenCalledTimes(1);
  });

  it("explains a disabled Save in a tooltip", async () => {
    withApi(<EmptyForm disabledReason="Only the organization owner can change this." />, mock());

    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await act(async () => {
      fireEvent.mouseEnter(save.parentElement ?? save);
    });
    expect(await screen.findByText("Only the organization owner can change this.")).toBeInTheDocument();
  });

  it("renders the section header, the extra buttons and the start slot", () => {
    withApi(<SettingsForm />, mock());

    expect(screen.getByText("Model")).toBeInTheDocument();
    expect(screen.getByText("Where requests go.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Test" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(screen.getByText("2 fields")).toBeInTheDocument();
  });
});

function ModalForm({ before }: { before?: ReactNode }) {
  const form = useAppForm({
    schema: settingsSchema,
    values: { title: "Sentiment", url: "https://ml.example.com" },
    action: "updateProject",
  });
  return (
    <FormModal
      form={form}
      open
      title="Edit model"
      before={before}
      actions={
        <FormActions saveLabel="Save Model" start={<span>2 fields</span>}>
          <Button type="button" look="outlined">
            Cancel
          </Button>
        </FormActions>
      }
    >
      <FormInput form={form} name="title" label="Name" />
      <FormInput form={form} name="url" label="Backend URL" />
      <FormMessage />
    </FormModal>
  );
}

describe("FormModal", () => {
  it("puts the actions in the modal footer, outside the form element", () => {
    withApi(<ModalForm />, mock());

    const footer = screen.getByTestId("modal-window-footer");
    const save = screen.getByRole("button", { name: "Save Model" });
    expect(footer).toContainElement(save);
    expect(footer).toContainElement(screen.getByRole("button", { name: "Cancel" }));
    expect(footer).toContainElement(screen.getByText("2 fields"));
    expect(save.closest("form")).toBeNull();
    expect(save.getAttribute("form")).toBe(screen.getByLabelText("Name").closest("form")?.id ?? "missing");
  });

  it("puts the before content above the form, where its buttons cannot submit it", async () => {
    const callApi = mock();
    withApi(
      <ModalForm
        before={
          <Button look="outlined" onClick={() => {}}>
            Copy link
          </Button>
        }
      />,
      callApi,
    );

    const copy = screen.getByRole("button", { name: "Copy link" });
    expect(copy.closest("form")).toBeNull();
    type("Name", "Sentiment v2");
    await click("Copy link");
    expect(callApi).not.toHaveBeenCalled();
  });

  it("submits from the footer and carries the state of the form", async () => {
    const { callApi, settle } = manualApi();
    withApi(<ModalForm />, callApi);

    expect(screen.getByRole("button", { name: "Save Model" })).not.toBeDisabled();
    type("Name", "Sentiment v2");
    await click("Save Model");

    expect(callApi).toHaveBeenCalledTimes(1);
    expect(bodyOf(callApi).title).toBe("Sentiment v2");
    expect(screen.getByRole("button", { name: /Saving/ })).toBeDisabled();
    await settle();
    expect(screen.getByRole("button", { name: "Saved" })).toBeInTheDocument();
  });

  it("shows the field errors of an invalid submit from the footer", async () => {
    const callApi = mock();
    withApi(<ModalForm />, callApi);

    type("Name", "");
    await click("Save Model");

    expect(callApi).not.toHaveBeenCalled();
    expect(await screen.findByText("Enter a name")).toBeInTheDocument();
  });

  it("still submits on Enter in a field", async () => {
    const { callApi } = manualApi();
    withApi(<ModalForm />, callApi);

    type("Name", "Sentiment v2");
    await act(async () => {
      fireEvent.submit(screen.getByLabelText("Name").closest("form") as HTMLFormElement);
    });

    expect(callApi).toHaveBeenCalledTimes(1);
  });
});

describe("useOpenCount", () => {
  it("counts each opening, starting at 0 while it has never opened", () => {
    const Count = ({ open }: { open: boolean }) => <span>{useOpenCount(open)}</span>;
    const { rerender } = render(<Count open={false} />);
    expect(screen.getByText("0")).toBeInTheDocument();
    rerender(<Count open />);
    expect(screen.getByText("1")).toBeInTheDocument();
    rerender(<Count open={false} />);
    expect(screen.getByText("1")).toBeInTheDocument();
    rerender(<Count open />);
    expect(screen.getByText("2")).toBeInTheDocument();
  });
});

describe("FormMessage", () => {
  it("stays out of the way while every error has a field to show it", async () => {
    const callApi = mock(async () => ok());
    withApi(<SettingsForm />, callApi);

    type("Name", "");
    type("Backend URL", "nope");
    await click("Save");

    expect(screen.getByText("Enter a name")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid URL")).toBeInTheDocument();
    // Each field announces its own error; the form's message has nothing to add.
    expect(screen.getByText("Enter a name").closest('[role="alert"]')).not.toBeNull();
    expect(screen.queryByTestId("form-message")).toBeNull();
    expect(callApi).not.toHaveBeenCalled();
  });
});

const instructionsSchema = z.object({ show_instruction: z.boolean(), instruction: z.string().max(20, "Too long") });

function AutosaveForm() {
  const form = useAppForm({
    schema: instructionsSchema,
    values: { show_instruction: false, instruction: "" },
    action: "updateProject",
    autosave: 20,
  });
  return (
    <Form form={form}>
      <FormToggle form={form} name="show_instruction" label="Show before labeling" />
      <FormInput form={form} name="instruction" label="Instruction" />
      <span data-testid="status">{form.status}</span>
    </Form>
  );
}

const pause = (ms = 60) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));

describe("autosave", () => {
  it("saves a change by itself, once the user stops", async () => {
    const { callApi, settle } = manualApi();
    withApi(<AutosaveForm />, callApi);

    type("Instruction", "a");
    type("Instruction", "ab");
    type("Instruction", "abc");
    expect(callApi).not.toHaveBeenCalled();

    await pause();
    expect(callApi).toHaveBeenCalledTimes(1);
    expect(bodyOf(callApi)).toEqual({ show_instruction: false, instruction: "abc" });

    await settle();
    expect(screen.getByTestId("status")).toHaveTextContent("saved");
  });

  it("keeps the fields enabled and saves what was typed during a save right after it", async () => {
    const { callApi, settle } = manualApi();
    withApi(<AutosaveForm />, callApi);

    type("Instruction", "first");
    await pause();
    expect(callApi).toHaveBeenCalledTimes(1);

    // The first request is still open.
    expect(screen.getByLabelText("Instruction")).not.toBeDisabled();
    type("Instruction", "first and more");
    await pause();
    expect(callApi).toHaveBeenCalledTimes(1);

    await settle();
    await waitFor(() => expect(callApi).toHaveBeenCalledTimes(2));
    expect(bodyOf(callApi, 1)).toEqual({ show_instruction: false, instruction: "first and more" });
    expect(screen.getByLabelText("Instruction")).toHaveValue("first and more");

    await settle();
    await pause();
    expect(callApi).toHaveBeenCalledTimes(2);
  });

  it("does not save an invalid form and leaves the focus where it is", async () => {
    const { callApi } = manualApi();
    withApi(<AutosaveForm />, callApi);

    const toggle = screen.getByLabelText("Show before labeling");
    toggle.focus();
    type("Instruction", "x".repeat(30));
    await pause();

    expect(callApi).not.toHaveBeenCalled();
    expect(screen.getByText("Too long")).toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it("does not save when the form only follows its record", async () => {
    const { callApi } = manualApi();
    withApi(<AutosaveForm />, callApi);

    await pause();
    expect(callApi).not.toHaveBeenCalled();
  });
});

const webhookSchema = z.object({
  url: url(),
  headers: z.array(z.object({ key: z.string().min(1, "Enter a header name"), value: z.string() })),
  origins: z.array(z.object({ value: origin() })).transform((rows) => rows.map((row) => row.value).filter(Boolean)),
  token: secret(),
  actions: z.array(z.string()),
});

function RowsForm({ leaveGuard = false }: { leaveGuard?: boolean }) {
  const form = useAppForm({
    schema: webhookSchema,
    values: {
      url: "https://example.com/hook",
      headers: [{ key: "X-Team", value: "utc" }],
      origins: [{ value: "app.example.com" }],
      token: "",
      actions: [],
    },
    action: "updateWebhook",
    leaveGuard,
  });
  const headers = useFormRows(form, "headers");
  const origins = useFormRows(form, "origins");

  return (
    <Form form={form}>
      <FormInput form={form} name="url" label="Payload URL" />
      {headers.rows.map((row) => (
        <div key={row.id}>
          <FormInput form={form} name={`headers.${row.index}.key`} aria-label={`Header ${row.index + 1}`} />
          <FormInput form={form} name={`headers.${row.index}.value`} aria-label={`Value ${row.index + 1}`} />
          <Button type="button" onClick={() => headers.remove(row.index)}>{`Remove header ${row.index + 1}`}</Button>
        </div>
      ))}
      <Button type="button" onClick={() => headers.add({ key: "", value: "" })}>
        Add header
      </Button>
      {origins.rows.map((row) => (
        <FormInput
          key={row.id}
          form={form}
          name={`origins.${row.index}.value`}
          aria-label={`Origin ${row.index + 1}`}
        />
      ))}
      <Button type="button" onClick={() => origins.add({ value: "" })}>
        Add origin
      </Button>
      <FormInput form={form} name="token" label="Token" type="password" />
      <FormCheckboxGroup form={form} name="actions" label="Send for">
        <Checkbox value="TASK_CREATED" label="Task created" />
      </FormCheckboxGroup>
      <FormMessage />
      <FormActions />
    </Form>
  );
}

describe("useFormRows", () => {
  it("adds and removes rows and sends them in order", async () => {
    const callApi = mock(async () => ok());
    withApi(<RowsForm />, callApi);

    await click("Add header");
    type("Header 2", "X-Env");
    type("Value 2", "prod");
    await click("Remove header 1");
    await click("Save");

    expect(bodyOf(callApi).headers).toEqual([{ key: "X-Env", value: "prod" }]);
  });

  it("shows a client error and a server error on the row they belong to", async () => {
    const callApi = mock(async () => failed({ validation_errors: { headers: [{}, { value: ["Too long"] }] } }));
    withApi(<RowsForm />, callApi);

    await click("Add header");
    await click("Save");
    expect(screen.getByLabelText("Header 2")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Header 1")).not.toHaveAttribute("aria-invalid", "true");
    expect(callApi).not.toHaveBeenCalled();

    type("Header 2", "X-Env");
    await click("Save");
    await waitFor(() => expect(screen.getByLabelText("Value 2")).toHaveAttribute("aria-invalid", "true"));
    expect(screen.getByText("Too long")).toBeInTheDocument();
  });
});

describe("shared schemas", () => {
  it("leaves a secret out of the request unless the user typed one", async () => {
    const callApi = mock(async () => ok());
    withApi(<RowsForm />, callApi);

    type("Payload URL", "https://example.com/hook2");
    await click("Save");
    expect("token" in bodyOf(callApi)).toBe(false);

    type("Token", "s3cret");
    await click(/^Save/);
    expect(bodyOf(callApi, 1).token).toBe("s3cret");
  });

  it("reduces an origin to its host, drops empty rows and rejects what is not a host", async () => {
    const callApi = mock(async () => ok());
    withApi(<RowsForm />, callApi);

    type("Origin 1", "https://app.example.com/path");
    await click("Add origin");
    await click("Save");
    expect(bodyOf(callApi).origins).toEqual(["app.example.com"]);

    type("Origin 2", "not a host");
    await click(/^Save/);
    expect(screen.getByText('Invalid domain "not a host". Use app.example.com or *.example.com')).toBeInTheDocument();
    expect(callApi).toHaveBeenCalledTimes(1);
  });

  it("trims required text and validates a URL", () => {
    expect(requiredText().safeParse("   ").success).toBe(false);
    expect(requiredText().parse("  Name ")).toBe("Name");
    expect(url().safeParse("example.com").success).toBe(false);
    expect(url().parse(" https://example.com ")).toBe("https://example.com");
  });
});

describe("leaveGuard", () => {
  it("guards only while there are unsaved changes, and lets the user leave once saved", async () => {
    const probe = mock((_props: { hasChanges: boolean; onSave: () => unknown }) => null);
    registerLeaveGuard(probe);
    const callApi = mock(async () => ok());
    withApi(<RowsForm leaveGuard />, callApi);
    const last = () => probe.mock.calls[probe.mock.calls.length - 1][0];

    expect(last().hasChanges).toBe(false);

    type("Payload URL", "nope");
    expect(last().hasChanges).toBe(true);

    // Save and leave on an invalid form: stay.
    let left: unknown;
    await act(async () => {
      left = await last().onSave();
    });
    expect(left).toBe(false);

    type("Payload URL", "https://example.com/next");
    await act(async () => {
      left = await last().onSave();
    });
    expect(left).toBe(true);
    expect(last().hasChanges).toBe(false);
  });

  it("is not mounted unless the form asks for it", () => {
    const probe = mock(() => null);
    registerLeaveGuard(probe);
    withApi(<RowsForm />, mock());

    expect(probe).not.toHaveBeenCalled();
  });
});

const metricGroups = (metric: string): ServerFieldGroup[] => [
  {
    columnCount: 1,
    fields: [
      {
        name: "metric_name",
        type: "select",
        label: "Metric",
        trigger_form_update: true,
        options: [
          { value: "default", label: "Basic" },
          { value: "iou", label: "Intersection over union" },
        ],
      },
    ],
  },
  ...(metric === "iou"
    ? [
        {
          columnCount: 2,
          fields: [
            { name: "threshold", type: "counter", label: "Threshold", min: 0, max: 100 },
            { name: "per_label", type: "toggle", label: "Per label" },
            { name: "strict", type: "checkbox", label: "Strict" },
            { name: "note", type: "message", children: "Applies to boxes only." },
            { name: "lambda_tags", label: "Tags" },
          ],
        },
      ]
    : []),
];

function MetricForm({ onFieldsChange }: { onFieldsChange: () => void }) {
  const form = useAppForm({
    schema: z.looseObject({ metric_name: z.string() }),
    values: { metric_name: "iou", threshold: 50, per_label: true, strict: false, lambda_tags: "a" } as Record<
      string,
      unknown
    > & { metric_name: string },
    action: "updateMetricParam",
  });
  return (
    <Form form={form}>
      <ServerFields form={form} groups={metricGroups("iou")} onFieldsChange={onFieldsChange} />
      <FormActions />
    </Form>
  );
}

describe("ServerFields", () => {
  it("renders each described field with the control for its type, bound to the form", async () => {
    const callApi = mock(async () => ok());
    const onFieldsChange = mock();
    withApi(<MetricForm onFieldsChange={onFieldsChange} />, callApi);

    expect(screen.getByLabelText("Threshold")).toHaveValue(50);
    expect(screen.getByLabelText("Per label")).toBeChecked();
    expect(screen.getByLabelText("Strict")).not.toBeChecked();
    expect(screen.getByLabelText("Tags")).toHaveValue("a");
    expect(screen.getByText("Applies to boxes only.")).toBeInTheDocument();
    expect(onFieldsChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("Strict"));
    type("Tags", "a,b");
    await click("Save");

    expect(bodyOf(callApi)).toEqual({
      metric_name: "iou",
      threshold: 50,
      per_label: true,
      strict: true,
      lambda_tags: "a,b",
    });
  });
});

describe("recordRequests", () => {
  it("records a kit form through callApi and an old form through fetch, and puts fetch back", async () => {
    const { recordRequests } = await import("./testing");
    const realFetch = globalThis.fetch;
    const recorder = recordRequests({ id: 3 });

    withApi(<SettingsForm />, recorder.callApi);
    type("Name", "Sentiment v2");
    await click("Save");
    await fetch("/api/projects/3", { method: "GET" });
    const answer = await fetch("/api/webhooks/3", { method: "PATCH", body: JSON.stringify({ url: "https://a.test" }) });

    expect(await answer.json()).toEqual({ id: 3 });
    expect(recorder.requests[0]).toEqual({
      via: "callApi",
      target: "updateProject",
      params: {},
      body: { title: "Sentiment v2", url: "https://ml.example.com" },
    });
    expect(recorder.writes().map((request) => request.target)).toEqual(["updateProject", "PATCH /api/webhooks/3"]);
    expect(recorder.writes()[1].body).toEqual({ url: "https://a.test" });

    recorder.restore();
    expect(globalThis.fetch).toBe(realFetch);
  });
});

describe("review fixes", () => {
  function FollowingToggle() {
    const { useState } = require("react");
    const [record, setRecord] = useState({ show_instruction: false, instruction: "" });
    const form = useAppForm({
      schema: instructionsSchema,
      values: record,
      action: "updateProject",
      autosave: 20,
      // The response carries what was sent, and the record follows it, as a store does.
      onSuccess: (_response, data) => setRecord(data),
    });
    return (
      <Form form={form}>
        <FormToggle form={form} name="show_instruction" label="Show before labeling" />
      </Form>
    );
  }

  it("keeps a change made during an autosave when the record then follows the response", async () => {
    const { callApi, settle } = manualApi();
    withApi(<FollowingToggle />, callApi);
    const toggle = screen.getByLabelText("Show before labeling");

    fireEvent.click(toggle);
    await pause();
    expect(callApi).toHaveBeenCalledTimes(1);
    fireEvent.click(toggle);
    await pause();

    await settle();
    await waitFor(() => expect(callApi).toHaveBeenCalledTimes(2));
    expect(bodyOf(callApi, 0).show_instruction).toBe(true);
    expect(bodyOf(callApi, 1).show_instruction).toBe(false);
    await settle();
    await pause();
    expect(screen.getByLabelText("Show before labeling")).not.toBeChecked();
  });

  function HiddenFieldForm() {
    const form = useAppForm({
      schema: z.object({ title: requiredText("Enter a name"), limit: z.number({ error: "Enter a limit" }) }),
      values: { title: "Sentiment", limit: null as unknown as number },
      action: "updateProject",
    });
    return (
      <Form form={form}>
        <FormInput form={form} name="title" label="Name" />
        <Button type="button" onClick={() => form.setValue("title", "Fixed")}>
          Fix
        </Button>
        <FormMessage />
        <FormActions />
      </Form>
    );
  }

  it("says why it did not save when the invalid value has no field on screen", async () => {
    const callApi = mock(async () => ok());
    withApi(<HiddenFieldForm />, callApi);

    await click("Save");

    expect(callApi).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a limit");
  });

  it("validates a value set through the form again after a submit attempt", async () => {
    withApi(
      <HiddenFieldForm />,
      mock(async () => ok()),
    );

    type("Name", "");
    await click("Save");
    expect(screen.getByText("Enter a name")).toBeInTheDocument();

    await click("Fix");
    await waitFor(() => expect(screen.queryByText("Enter a name")).toBeNull());
  });

  it("does not report a save when a custom submit hands back the provider's null", async () => {
    function NullForm() {
      const form = useAppForm({
        schema: settingsSchema,
        values: { title: "Sentiment", url: "https://ml.example.com" },
        onSubmit: async () => null,
        savedMessage: "Saved",
      });
      return (
        <Form form={form}>
          <FormInput form={form} name="title" label="Name" />
          <FormActions />
          <span data-testid="status">{form.status}</span>
        </Form>
      );
    }
    const { show } = withApi(<NullForm />, mock());

    type("Name", "Sentiment v2");
    await click("Save");

    // A failed save is not a state of the button: the form goes back to idle.
    expect(screen.getByTestId("status")).toHaveTextContent("idle");
    expect(show).not.toHaveBeenCalled();
  });

  it("goes back to Save as soon as the user edits a form that was just saved", async () => {
    withApi(
      <SettingsForm />,
      mock(async () => ok()),
    );

    type("Name", "Sentiment v2");
    await click("Save");
    expect(screen.getByRole("button", { name: "Saved" })).toBeInTheDocument();

    type("Name", "Sentiment v3");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
  });

  it("leaves the Save button as it was when a save fails: the error says why", async () => {
    withApi(
      <SettingsForm />,
      mock(async () => failed({ detail: "The backend did not answer" })),
    );

    type("Name", "Sentiment v2");
    await click("Save");

    expect(screen.getByRole("alert")).toHaveTextContent("The backend did not answer");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save.className).not.toMatch(/negative/);
    expect(save.className).toMatch(/primary/);
  });

  it("builds the rules of a server-described form from its description", async () => {
    const { serverFieldsSchema } = await import("./index");
    const schema = serverFieldsSchema([
      {
        fields: [
          { name: "metric_name", type: "select", label: "Metric", required: true },
          { name: "iou_threshold", type: "number", label: "IoU threshold", required: true, min: 0, max: 100 },
          { name: "note", type: "message" },
        ],
      },
    ]);
    const messages = (data: Record<string, unknown>) =>
      (schema.safeParse(data).error?.issues ?? []).map((issue) => `${issue.path.join(".")}: ${issue.message}`);

    expect(messages({ metric_name: "iou", iou_threshold: 50, extra: true })).toEqual([]);
    expect(messages({ metric_name: "iou", iou_threshold: null })).toEqual(["iou_threshold: IoU threshold is required"]);
    expect(messages({ metric_name: "", iou_threshold: 120 })).toEqual([
      "metric_name: Metric is required",
      "iou_threshold: IoU threshold cannot exceed 100",
    ]);
  });
});

describe("second review fixes", () => {
  type Toggle = { show_instruction: boolean; instruction: string };
  type Exposed = { reset: () => void };

  /** The record follows each save response, as the project store does for Reviewer instructions. */
  function StoreToggle({ expose }: { expose?: (form: Exposed) => void }) {
    const [record, setRecord] = useState<Toggle>({ show_instruction: false, instruction: "" });
    const form = useAppForm({
      schema: instructionsSchema,
      values: record,
      action: "updateProject",
      autosave: 20,
      onSuccess: (_response, data) => setRecord({ ...data }),
    });
    expose?.(form);
    return (
      <Form form={form}>
        <FormToggle form={form} name="show_instruction" label="Show before labeling" />
        <span data-testid="status">{form.status}</span>
      </Form>
    );
  }

  it("saves one click once when the record follows the response, and shows Saved", async () => {
    const { callApi, settle } = manualApi();
    withApi(<StoreToggle />, callApi);

    fireEvent.click(screen.getByLabelText("Show before labeling"));
    await pause();
    await settle();
    await pause(150);

    expect(callApi).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("status")).toHaveTextContent("saved");
  });

  it("ends on the user's last choice and stops when they click during a save", async () => {
    const { callApi, settle } = manualApi();
    withApi(<StoreToggle />, callApi);
    const toggle = screen.getByLabelText("Show before labeling");

    fireEvent.click(toggle);
    await pause();
    fireEvent.click(toggle);
    await pause();
    await settle();
    await waitFor(() => expect(callApi).toHaveBeenCalledTimes(2));
    await settle();
    await pause(150);

    expect(callApi).toHaveBeenCalledTimes(2);
    expect(bodyOf(callApi, 1).show_instruction).toBe(false);
    expect(screen.getByLabelText("Show before labeling")).not.toBeChecked();
  });

  function ControlledToggle({ record }: { record: Toggle }) {
    const form = useAppForm({ schema: instructionsSchema, values: record, action: "updateProject", autosave: 20 });
    return (
      <Form form={form}>
        <FormToggle form={form} name="show_instruction" label="Show before labeling" />
      </Form>
    );
  }

  it("does not let a record update overwrite a change that is being saved", async () => {
    const { callApi, settle } = manualApi();
    const { rerender } = withApi(<ControlledToggle record={{ show_instruction: false, instruction: "" }} />, callApi);
    const toggle = screen.getByLabelText("Show before labeling");

    fireEvent.click(toggle);
    await pause();
    await settle();
    fireEvent.click(toggle);
    await pause();
    expect(callApi).toHaveBeenCalledTimes(2);

    // A refetch from the first save lands while the second is open.
    rerender(
      <ToastContext.Provider value={{ show: mock() } as never}>
        <ApiContext.Provider value={{ callApi } as never}>
          <ControlledToggle record={{ show_instruction: true, instruction: "" }} />
        </ApiContext.Provider>
      </ToastContext.Provider>,
    );
    await pause();
    expect(screen.getByLabelText("Show before labeling")).not.toBeChecked();

    await settle();
    await pause(150);
    expect(callApi).toHaveBeenCalledTimes(2);
  });

  it("cancels a waiting autosave on reset", async () => {
    const { callApi } = manualApi();
    let form: Exposed | undefined;
    withApi(<StoreToggle expose={(f) => (form = f)} />, callApi);

    fireEvent.click(screen.getByLabelText("Show before labeling"));
    act(() => form?.reset());
    await pause(150);

    expect(callApi).not.toHaveBeenCalled();
  });

  function MatchForm() {
    const form = useAppForm({
      schema: z.object({ a: z.string(), b: z.string() }).refine((d) => d.a === d.b, { message: "Fields must match" }),
      values: { a: "x", b: "y" },
      action: "updateProject",
    });
    return (
      <Form form={form}>
        <FormInput form={form} name="a" label="A" />
        <FormInput form={form} name="b" label="B" />
        <FormMessage />
        <FormActions />
      </Form>
    );
  }

  it("shows a form-level schema error in the form message", async () => {
    const callApi = mock(async () => ok());
    withApi(<MatchForm />, callApi);

    await click("Save");

    expect(callApi).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Fields must match");
  });

  function TitleForm({ onSuccess }: { onSuccess?: () => void }) {
    const form = useAppForm({
      schema: settingsSchema,
      values: { title: "Sentiment", url: "https://ml.example.com" },
      action: "updateProject",
      onSuccess,
    });
    return (
      <Form form={form}>
        <FormInput form={form} name="title" label="Name" />
        <FormMessage />
        <FormActions />
        <span data-testid="dirty">{form.isDirty ? "dirty" : "clean"}</span>
      </Form>
    );
  }

  it("treats a bare Response from the API layer as a failed save", async () => {
    const onSuccess = mock();
    const callApi = mock(async () => new Response("TypeError: Load failed", { status: 500 }));
    withApi(<TitleForm onSuccess={onSuccess} />, callApi);

    type("Name", "Renamed");
    await click("Save");

    expect(onSuccess).not.toHaveBeenCalled();
    expect(screen.getByTestId("dirty")).toHaveTextContent("dirty");
    expect(screen.getByRole("alert")).toHaveTextContent("Could not save. Try again.");
  });

  it("renders a link in a server message as a link, not as markup", async () => {
    const detail = 'Could not connect. <a href="https://labelstud.io/guide/ml.html">Learn more</a>';
    const callApi = mock(async () => failed({ detail }));
    withApi(<TitleForm />, callApi);

    type("Name", "Renamed");
    await click("Save");

    const alert = screen.getByRole("alert");
    expect(alert.textContent).not.toContain("<a");
    expect(screen.getByRole("link", { name: "Learn more" })).toHaveAttribute(
      "href",
      "https://labelstud.io/guide/ml.html",
    );
  });

  function MethodForm() {
    const form = useAppForm({
      schema: z.object({ method: z.string({ error: "Choose a method" }).min(1, "Choose a method") }),
      values: { method: "" },
      action: "updateProject",
    });
    return (
      <Form form={form}>
        <FormSelect
          form={form}
          name="method"
          label="Method"
          description="HTTP verb"
          options={[{ value: "POST", label: "POST" }]}
        />
        <FormActions />
      </Form>
    );
  }

  it("ties a select's label, description and error to its trigger", async () => {
    withApi(
      <MethodForm />,
      mock(async () => ok()),
    );
    await click("Save");

    const trigger = screen.getByLabelText("Method");
    expect(trigger.tagName).toBe("BUTTON");
    const described = (trigger.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    expect(described).toContain("HTTP verb");
    expect(described).toContain("Choose a method");
  });
});

describe("useFormValues", () => {
  const schema = z.object({ first: z.string(), last: z.string() });

  function NameForm() {
    const form = useAppForm({ schema, defaultValues: { first: "Ada", last: "Lovelace" }, onSubmit: () => undefined });
    const values = useFormValues(form);
    return (
      <Form form={form}>
        <FormInput form={form} name="first" label="First" />
        <FormInput form={form} name="last" label="Last" />
        <output data-testid="full-name">{`${values.first} ${values.last}`}</output>
      </Form>
    );
  }

  it("gives every value and follows each change", () => {
    render(
      <ApiContext.Provider value={{ callApi: mock() } as never}>
        <NameForm />
      </ApiContext.Provider>,
    );
    expect(screen.getByTestId("full-name")).toHaveTextContent("Ada Lovelace");

    fireEvent.change(screen.getByLabelText("First"), { target: { value: "Augusta" } });
    fireEvent.change(screen.getByLabelText("Last"), { target: { value: "King" } });

    expect(screen.getByTestId("full-name")).toHaveTextContent("Augusta King");
  });
});

describe("FormSection", () => {
  // Descriptions are dimmed like every design-system description (Card, Field, Radio, Toggle), nested or not.
  it("dims the description of a section and of a nested one", () => {
    render(
      <FormSection title="Model" description="Where requests go.">
        <FormSection nested title="Credentials" description="Sent with every request." />
      </FormSection>,
    );
    expect(screen.getByText("Where requests go.").className).toContain("text-neutral-content-subtler");
    expect(screen.getByText("Sent with every request.").className).toContain("text-neutral-content-subtler");
  });
});

describe("errorToast", () => {
  const schema = z.object({ name: z.string().min(1, "Name is required") });

  function ToastForm({ onSubmit, failureMessage }: { onSubmit?: () => unknown; failureMessage?: () => string | null }) {
    const form = useAppForm({
      schema,
      defaultValues: { name: "" },
      action: "saveThing",
      onSubmit,
      failureMessage,
      errorToast: "Failed to save the thing",
    });
    return (
      <Form form={form}>
        <FormInput form={form} name="name" label="Name" />
        <FormMessage />
        <FormActions />
      </Form>
    );
  }

  it("shows the server's reason in an error toast, not on the field or in FormMessage", async () => {
    const callApi = mock(async () => failed({ validation_errors: { name: ["Name is taken."] } }));
    const { show } = withApi(<ToastForm />, callApi);

    type("Name", "Alpha");
    await click("Save");

    await waitFor(() => expect(show).toHaveBeenCalledWith({ message: "Name is taken.", type: "error" }));
    expect(screen.queryByText("Name is taken.")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falls back to its own message when the server gives no reason", async () => {
    const callApi = mock(async () => ({ $meta: { ok: false, status: 400 } }));
    const { show } = withApi(<ToastForm />, callApi);

    type("Name", "Alpha");
    await click("Save");

    await waitFor(() => expect(show).toHaveBeenCalledWith({ message: "Failed to save the thing", type: "error" }));
  });

  it("toasts a thrown error and a failureMessage", async () => {
    const thrown = withApi(
      <ToastForm
        onSubmit={() => {
          throw new Error("Network down");
        }}
      />,
      mock(),
    );
    type("Name", "Alpha");
    await click("Save");
    await waitFor(() => expect(thrown.show).toHaveBeenCalledWith({ message: "Network down", type: "error" }));
    thrown.unmount();

    const reported = withApi(<ToastForm onSubmit={() => ({})} failureMessage={() => "Nothing was saved"} />, mock());
    type("Name", "Alpha");
    await click("Save");
    await waitFor(() => expect(reported.show).toHaveBeenCalledWith({ message: "Nothing was saved", type: "error" }));
  });

  it("keeps the schema's errors on their fields", async () => {
    const callApi = mock(async () => ok());
    const { show } = withApi(<ToastForm />, callApi);

    await click("Save");

    expect(await screen.findByText("Name is required")).toBeInTheDocument();
    expect(callApi).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
  });
});
