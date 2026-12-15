import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiContext } from "@humansignal/core";
import { z } from "zod";
import { recordRequests } from "../../forms/testing";
import type { ProviderConfig } from "./types/provider";

globalThis.location ??= window.location;

const { StorageProviderForm } = await import("./index");

const providers: Record<string, ProviderConfig> = {
  s3: {
    name: "s3",
    title: "Amazon S3",
    description: "Configure S3",
    fields: [
      {
        name: "bucket",
        type: "text",
        label: "Bucket Name",
        required: true,
        schema: z.string().min(1, "Bucket name is required"),
      },
      {
        name: "prefix",
        type: "text",
        label: "Bucket prefix",
        schema: z.string().optional().default(""),
        target: "export",
      },
      { name: "region_name", type: "text", label: "Region Name", schema: z.string().optional().default("") },
      {
        name: "aws_access_key_id",
        type: "password",
        label: "Access Key ID",
        required: true,
        accessKey: true,
        schema: z.string().min(1, "Access Key ID is required"),
      },
      {
        name: "aws_session_token",
        type: "password",
        label: "Session Token",
        accessKey: true,
        schema: z.string().optional().default(""),
      },
      {
        name: "presign",
        type: "toggle",
        label: "Use pre-signed URLs",
        schema: z.boolean().default(true),
        target: "import",
        resetConnection: false,
      },
      {
        name: "presign_ttl",
        type: "counter",
        label: "Expire pre-signed URLs (minutes)",
        min: 1,
        max: 10080,
        step: 1,
        schema: z.number().min(1).max(10080).default(15),
        target: "import",
        resetConnection: false,
      },
    ],
    layout: [
      { fields: ["bucket"] },
      { fields: ["prefix"] },
      { fields: ["region_name"] },
      { fields: ["aws_access_key_id"] },
      { fields: ["aws_session_token"] },
      { fields: ["presign", "presign_ttl"] },
    ],
  },
  s3s: {
    name: "s3s",
    title: "Amazon S3 with IAM Role",
    description: "Configure S3 with a role",
    fields: [
      {
        name: "bucket",
        type: "text",
        label: "Bucket Name",
        required: true,
        schema: z.string().min(1, "Bucket name is required"),
      },
      {
        name: "role_arn",
        type: "text",
        label: "Role ARN",
        required: true,
        schema: z.string().min(1, "Role ARN is required"),
      },
      {
        name: "external_id",
        type: "hidden",
        label: "External ID",
        readOnly: true,
        required: true,
        schema: z.string().min(1),
      },
    ],
    layout: [{ fields: ["bucket"] }, { fields: ["role_arn"] }, { fields: ["external_id"] }],
  },
};

const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { name, value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

const renderForm = (props: Record<string, unknown>, recorder: ReturnType<typeof recordRequests>) =>
  render(
    <ApiContext.Provider value={{ callApi: recorder.callApi } as any}>
      <StorageProviderForm
        title="Storage"
        project={7}
        storageTypes={[{ name: "s3", title: "Amazon S3" }]}
        providers={providers}
        defaultValues={{ s3s: { external_id: "org-ext" } }}
        onSubmit={mock()}
        onClose={mock()}
        {...(props as any)}
      />
    </ApiContext.Provider>,
  );

// Recorded with recordRequests from the wizard on its own state and the old engine controls, driven the same way,
// before it moved to the form kit.
describe("Storage wizard: sends what it sent before it moved to the form kit", () => {
  it("a new S3 source: test, preview, save and sync", async () => {
    const recorder = recordRequests({
      id: 91,
      files: [{ key: "a.json", size: 10, last_modified: "2026-01-01T00:00:00Z" }],
    });
    renderForm({ target: "import" }, recorder);
    press("Next");
    await waitFor(() => expect(field("title")).toBeTruthy());
    type("title", "My source");
    type("bucket", "my-bucket");
    type("region_name", "eu-west-1");
    type("aws_access_key_id", "AKIA");
    press("Test Connection");
    await waitFor(() => expect(screen.getByRole("button", { name: "Connection Verified" })).toBeTruthy());
    press("Next");
    await waitFor(() => expect(field("prefix")).toBeTruthy());
    type("prefix", "data/");
    type("regex_filter", ".*\\.json$");
    press("Load Preview");
    await waitFor(() => expect(recorder.requests).toHaveLength(2));
    press("Next");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save & Sync" })).toBeTruthy());
    press("Save & Sync");
    await waitFor(() => expect(recorder.requests).toHaveLength(4));
    const connection = {
      project: 7,
      provider: "s3",
      title: "My source",
      use_blob_urls: false,
      recursive_scan: false,
      bucket: "my-bucket",
      region_name: "eu-west-1",
      aws_access_key_id: "AKIA",
      aws_session_token: "",
      presign: true,
      presign_ttl: 15,
    };
    const filtered = { ...connection, prefix: "data/", regex_filter: ".*\\.json$" };
    expect(recorder.requests).toEqual([
      {
        via: "callApi",
        target: "validateStorage",
        params: { target: "import", type: "s3" },
        body: { ...connection, prefix: "", regex_filter: "" },
      },
      { via: "callApi", target: "storageFiles", params: { target: "import", type: "s3" }, body: filtered },
      { via: "callApi", target: "createStorage", params: { target: "import", type: "s3", project: 7 }, body: filtered },
      { via: "callApi", target: "syncStorage", params: { target: "import", type: "s3", pk: 91 }, body: null },
    ]);
    recorder.restore();
  });

  it("a new S3 target with an IAM role: the hidden external id is sent", async () => {
    const recorder = recordRequests({ id: 92 });
    renderForm({ target: "export" }, recorder);
    fireEvent.click(screen.getByTestId("storage-provider-s3s"));
    press("Next");
    await waitFor(() => expect(field("role_arn")).toBeTruthy());
    type("title", "My target");
    type("bucket", "out-bucket");
    type("role_arn", "arn:aws:iam::1:role/x");
    press("Test Connection");
    await waitFor(() => expect(screen.getByRole("button", { name: "Connection Verified" })).toBeTruthy());
    press("Save");
    await waitFor(() => expect(recorder.requests).toHaveLength(2));
    const body = {
      project: 7,
      provider: "s3s",
      title: "My target",
      use_blob_urls: false,
      recursive_scan: false,
      regex_filter: "",
      bucket: "out-bucket",
      prefix: "",
      role_arn: "arn:aws:iam::1:role/x",
      external_id: "org-ext",
    };
    expect(recorder.requests).toEqual([
      { via: "callApi", target: "validateStorage", params: { target: "export", type: "s3s" }, body },
      { via: "callApi", target: "createStorage", params: { target: "export", type: "s3s", project: 7 }, body },
    ]);
    recorder.restore();
  });

  it("an edited S3 source: untouched secrets and unknown keys are left out", async () => {
    const recorder = recordRequests({ id: 56 });
    const storage = {
      id: 56,
      type: "s3",
      title: "Task source",
      bucket: "b1",
      prefix: "tasks/",
      region_name: null,
      presign: true,
      presign_ttl: 0,
      use_blob_urls: false,
      regex_filter: null,
      recursive_scan: true,
      project: 7,
      status: "completed",
      last_sync: "2026-01-01",
      synchronizable: true,
    };
    renderForm({ target: "import", storage }, recorder);
    await waitFor(() => expect(field("title").value).toBe("Task source"));
    type("title", "Renamed");
    press("Test Connection");
    await waitFor(() => expect(recorder.requests).toHaveLength(1));
    press("Next");
    await waitFor(() => expect(field("regex_filter")).toBeTruthy());
    press("Next");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeTruthy());
    press("Save");
    await waitFor(() => expect(recorder.requests).toHaveLength(2));
    const body = {
      id: 56,
      project: 7,
      provider: "s3",
      title: "Renamed",
      use_blob_urls: false,
      recursive_scan: true,
      regex_filter: null,
      bucket: "b1",
      prefix: "tasks/",
      region_name: "",
      presign: true,
      presign_ttl: 15,
    };
    expect(recorder.requests).toEqual([
      { via: "callApi", target: "validateStorage", params: { target: "import", type: "s3" }, body },
      {
        via: "callApi",
        target: "updateStorage",
        params: { target: "import", type: "s3", project: 7, pk: 56 },
        body,
      },
    ]);
    recorder.restore();
  });
});
