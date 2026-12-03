import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ApiContext } from "@humansignal/core";
import { z } from "zod";
import type { ProviderConfig } from "./types/provider";

globalThis.location ??= window.location;

const { StorageProviderForm } = await import("./index");
const { ProviderSelectionStep } = await import("./Steps");
const { Form, useAppForm } = await import("../../forms");
const { CodeBlock } = await import("@humansignal/ui");

const providers: Record<string, ProviderConfig> = {
  s3: {
    name: "s3",
    title: "Amazon S3",
    description: "",
    fields: [{ name: "bucket", type: "text", label: "Bucket", required: true, schema: z.string() }],
    layout: [{ fields: ["bucket"] }],
  },
};

const renderForm = (onClose = mock(), api: Record<string, unknown> = {}, props: Record<string, unknown> = {}) => {
  render(
    <ApiContext.Provider value={{ callApi: mock(), ...api } as any}>
      <StorageProviderForm
        title="Add Source Storage"
        target="import"
        project={1}
        storageTypes={[{ name: "s3", title: "Amazon S3" }]}
        providers={providers}
        dataTestId="storage-form-modal"
        onSubmit={mock()}
        onClose={onClose}
        {...props}
      />
    </ApiContext.Provider>,
  );
  return onClose;
};

const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("StorageProviderForm dialog", () => {
  it("uses the dialog header for the title and description", () => {
    renderForm();

    const dialog = screen.getByTestId("storage-form-modal");
    const header = dialog.querySelector('[data-slot="modal-window-header"]');

    expect(header).toHaveTextContent("Add Source Storage");
    expect(header).toHaveTextContent("Select the cloud storage service where your data is stored");
  });

  it("names the chosen provider in the dialog title from the connection step on", async () => {
    renderForm();
    const header = () => screen.getByTestId("storage-form-modal").querySelector('[data-slot="modal-window-header"]');
    expect(header()).not.toHaveTextContent("Amazon S3");

    press("Next");

    await waitFor(() => expect(header()).toHaveTextContent("Add Source Storage: Amazon S3"));
  });

  it("names the provider of a stored storage from the start", () => {
    renderForm(mock(), {}, { title: "Edit Source Storage", storage: { id: 5, type: "s3", title: "Task source" } });

    expect(
      screen.getByTestId("storage-form-modal").querySelector('[data-slot="modal-window-header"]'),
    ).toHaveTextContent("Edit Source Storage: Amazon S3");
  });

  it("puts the wizard actions in the dialog footer, outside the scrolling body", () => {
    renderForm();

    const footer = screen.getByTestId("modal-window-footer");
    const body = screen.getByTestId("storage-form-modal").querySelector('[data-slot="modal-window-body"]');

    expect(within(footer).getByRole("button", { name: "Previous" })).toBeInTheDocument();
    expect(within(footer).getByRole("button", { name: "Next" })).toBeInTheDocument();
    expect(within(body as HTMLElement).queryByRole("button", { name: "Next" })).toBeNull();
    expect(within(body as HTMLElement).getByTestId("storage-provider-form-stepper")).toBeInTheDocument();
  });

  it("closes from the dialog close button", () => {
    const onClose = renderForm();

    fireEvent.click(screen.getByTestId("modal-window-close-button"));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows the schema's messages on the fields and stays on the step", async () => {
    renderForm();
    press("Next");
    await waitFor(() => expect(field("title")).toBeTruthy());

    press("Test Connection");

    await waitFor(() => expect(screen.getByText("Storage title is required")).toBeInTheDocument());
    expect(screen.getByText("Bucket is required")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Test Connection" })).toBeInTheDocument();
  });

  const failWith = (validation_errors: Record<string, string[]>) =>
    mock(async () => ({
      error: "Bad Request",
      response: { validation_errors },
      $meta: { ok: false, status: 400 },
    }));

  const fillConnection = async () => {
    press("Next");
    await waitFor(() => expect(field("title")).toBeTruthy());
    fireEvent.change(field("title"), { target: { value: "Source" } });
    fireEvent.change(field("bucket"), { target: { value: "my-bucket" } });
  };

  it("puts an error the API names on its field", async () => {
    renderForm(mock(), { callApi: failWith({ bucket: ["Bucket name is not valid"] }) });
    await fillConnection();

    press("Test Connection");

    await waitFor(() => expect(screen.getByText("Bucket name is not valid")).toBeInTheDocument());
    expect(field("bucket")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("shows a failed connection test that names no field as the form's message", async () => {
    renderForm(mock(), {
      callApi: failWith({ non_field_errors: ["Cannot connect to S3 my-bucket with specified AWS credentials"] }),
    });
    await fillConnection();

    press("Test Connection");

    const error = await screen.findByRole("alert");
    expect(error.className).toContain("message");
    expect(error).toHaveTextContent("Cannot connect to S3 my-bucket with specified AWS credentials");
    expect(document.querySelector(".lsf-inline-error")).toBeNull();
  });

  it("forgets a tested connection when a connection field changes", async () => {
    renderForm(mock(), { callApi: mock(async () => ({ $meta: { ok: true, status: 200 } })) });
    await fillConnection();
    press("Test Connection");
    await waitFor(() => expect(screen.getByRole("button", { name: "Connection Verified" })).toBeInTheDocument());

    fireEvent.change(field("bucket"), { target: { value: "other-bucket" } });

    await waitFor(() => expect(screen.getByRole("button", { name: "Test Connection" })).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("starts a stored storage on its connection, with its values", () => {
    renderForm(mock(), {}, { storage: { id: 5, type: "s3", title: "Task source", bucket: "b1" } });

    expect(field("title").value).toBe("Task source");
    expect(field("bucket").value).toBe("b1");
    expect(screen.queryByText("Select Provider")).toBeNull();
  });
});

describe("StorageProviderForm controls inside the connection step", () => {
  const secretProviders: Record<string, ProviderConfig> = {
    s3: {
      name: "s3",
      title: "Amazon S3",
      description: "",
      fields: [
        { name: "info", type: "message", content: () => <CodeBlock code="{}" allowCopy /> },
        { name: "bucket", type: "text", label: "Bucket", required: true, schema: z.string() },
        { name: "secret", type: "password", label: "Secret", accessKey: true, schema: z.string().optional() },
      ],
      layout: [{ fields: ["info", "bucket", "secret"] }],
    },
  };
  const stored = { id: 5, type: "s3", title: "Task source", bucket: "b1" };

  it("copies the policy without testing or saving the connection", async () => {
    const callApi = mock(async () => ({ $meta: { ok: true, status: 200 } }));
    renderForm(mock(), { callApi }, { providers: secretProviders, storage: stored, target: "export" });
    press("Test Connection");
    await waitFor(() => expect(screen.getByRole("button", { name: "Connection Verified" })).toBeInTheDocument());
    const calls = callApi.mock.calls.length;

    press("Copy");

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(callApi.mock.calls.length).toBe(calls);
    expect(screen.getByRole("button", { name: "Connection Verified" })).toBeInTheDocument();
  });

  it("shows a typed replacement secret again after Next and Previous, as the value it will send", async () => {
    renderForm(
      mock(),
      { callApi: mock(async () => ({ $meta: { ok: true, status: 200 } })) },
      {
        providers: secretProviders,
        storage: stored,
      },
    );
    press("Change");
    fireEvent.change(field("secret"), { target: { value: "TYPO" } });
    press("Test Connection");
    await waitFor(() => expect(screen.getByRole("button", { name: "Next" })).toBeEnabled());

    press("Next");
    await waitFor(() => expect(field("bucket")).toBeNull());
    press("Previous");

    await waitFor(() => expect(field("secret")).toBeTruthy());
    expect(field("secret").value).toBe("TYPO");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });
});

describe("ProviderSelectionStep", () => {
  const Harness = ({ onPick }: { onPick: (provider: string) => void }) => {
    const form = useAppForm<Record<string, any>, Record<string, any>>({
      schema: z.looseObject({}),
      defaultValues: { provider: "s3" },
      onSubmit: () => undefined,
    });
    return (
      <Form form={form}>
        <ProviderSelectionStep form={form} providers={providers} onPick={onPick} />
      </Form>
    );
  };

  it("reports every click on a provider card, the selected one included", () => {
    const onPick = mock();
    render(
      <ApiContext.Provider value={{ callApi: mock() } as any}>
        <Harness onPick={onPick} />
      </ApiContext.Provider>,
    );

    fireEvent.click(screen.getByTestId("storage-provider-s3"));
    fireEvent.click(screen.getByTestId("storage-provider-s3"));

    expect(onPick.mock.calls).toEqual([["s3"], ["s3"]]);
  });
});
