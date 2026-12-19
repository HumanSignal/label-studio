import { fireEvent, render, screen } from "@testing-library/react";
import { ApiContext } from "@humansignal/core";
import { Form, useAppForm } from "../../../forms";
import { ProviderForm } from "./provider-form";
import type { FieldDefinition } from "../types/common";
import { coalesceSelectFieldValue, type ProviderConfig } from "../types/provider";
import { z } from "zod";

/**
 * Tests for ProviderForm component with visibleWhen conditional field rendering.
 *
 * These tests validate:
 * - Fields without visibleWhen are always rendered
 * - Fields with visibleWhen are conditionally rendered based on form data
 * - Array values in visibleWhen.value work correctly
 * - Function values in visibleWhen.value work correctly
 */

// The provider's fields inside a form that holds the given values, as the wizard renders them.
const Harness = ({
  provider,
  formData,
  isEditMode,
}: {
  provider: ProviderConfig;
  formData: Record<string, any>;
  isEditMode?: boolean;
}) => {
  const form = useAppForm<Record<string, any>, Record<string, any>>({
    schema: z.looseObject({}),
    defaultValues: formData,
    onSubmit: () => undefined,
  });
  return (
    <Form form={form}>
      <ProviderForm form={form} provider={provider} isEditMode={isEditMode} />
    </Form>
  );
};

const TargetHarness = ({ provider, target }: { provider: ProviderConfig; target: "import" | "export" }) => {
  const form = useAppForm<Record<string, any>, Record<string, any>>({
    schema: z.looseObject({}),
    defaultValues: {},
    onSubmit: () => undefined,
  });
  return (
    <Form form={form}>
      <ProviderForm form={form} provider={provider} target={target} />
    </Form>
  );
};

const renderFields = (provider: ProviderConfig, formData: Record<string, any>, isEditMode = false) =>
  render(
    <ApiContext.Provider value={{ callApi: mock() } as any}>
      <Harness provider={provider} formData={formData} isEditMode={isEditMode} />
    </ApiContext.Provider>,
  );

// Mock provider config for testing visibleWhen functionality
const createTestProvider = (): ProviderConfig => ({
  name: "test-provider",
  title: "Test Provider",
  description: "Test provider for conditional field rendering",
  fields: [
    {
      name: "auth_type",
      type: "select",
      label: "Authentication Type",
      required: true,
      defaultValue: "pat",
      options: [
        { value: "pat", label: "Personal Access Token" },
        { value: "sp", label: "Service Principal" },
        { value: "azure_sp", label: "Azure Service Principal" },
      ],
      schema: z.string(),
    },
    {
      name: "token",
      type: "password",
      label: "Access Token",
      schema: z.string().optional(),
      visibleWhen: { field: "auth_type", value: "pat" },
    },
    {
      name: "client_id",
      type: "text",
      label: "Client ID",
      schema: z.string().optional(),
      visibleWhen: { field: "auth_type", value: ["sp", "azure_sp"] },
    },
    {
      name: "tenant_id",
      type: "text",
      label: "Tenant ID",
      schema: z.string().optional(),
      visibleWhen: { field: "auth_type", value: "azure_sp" },
    },
    {
      name: "always_visible",
      type: "text",
      label: "Always Visible Field",
      schema: z.string().optional(),
      // No visibleWhen - should always be rendered
    },
  ],
  layout: [
    { fields: ["auth_type"] },
    { fields: ["token"] },
    { fields: ["client_id"] },
    { fields: ["tenant_id"] },
    { fields: ["always_visible"] },
  ],
});

describe("ProviderForm visibleWhen", () => {
  const provider = createTestProvider();

  it("renders fields without visibleWhen condition", () => {
    renderFields(provider, { auth_type: "pat" });

    // auth_type selector should always be visible
    expect(screen.getByText("Authentication Type")).toBeInTheDocument();
    // Field without visibleWhen should be visible
    expect(screen.getByText("Always Visible Field")).toBeInTheDocument();
  });

  it("shows token field when auth_type is 'pat'", () => {
    renderFields(provider, { auth_type: "pat" });

    // token should be visible in PAT mode
    expect(screen.getByText("Access Token")).toBeInTheDocument();
    // client_id should NOT be visible in PAT mode
    expect(screen.queryByText("Client ID")).not.toBeInTheDocument();
    // tenant_id should NOT be visible in PAT mode
    expect(screen.queryByText("Tenant ID")).not.toBeInTheDocument();
  });

  it("shows client_id field when auth_type is 'sp'", () => {
    renderFields(provider, { auth_type: "sp" });

    // token should NOT be visible in SP mode
    expect(screen.queryByText("Access Token")).not.toBeInTheDocument();
    // client_id should be visible in SP mode (matches array value)
    expect(screen.getByText("Client ID")).toBeInTheDocument();
    // tenant_id should NOT be visible in SP mode (only azure_sp)
    expect(screen.queryByText("Tenant ID")).not.toBeInTheDocument();
  });

  it("shows both client_id and tenant_id when auth_type is 'azure_sp'", () => {
    renderFields(provider, { auth_type: "azure_sp" });

    // token should NOT be visible in Azure SP mode
    expect(screen.queryByText("Access Token")).not.toBeInTheDocument();
    // client_id should be visible (matches array value)
    expect(screen.getByText("Client ID")).toBeInTheDocument();
    // tenant_id should be visible (exact match)
    expect(screen.getByText("Tenant ID")).toBeInTheDocument();
  });

  it("hides fields when visibleWhen condition is not met", () => {
    renderFields(provider, { auth_type: "sp" });

    // token has visibleWhen: { field: "auth_type", value: "pat" }
    // Current auth_type is "sp", so token should be hidden
    expect(screen.queryByText("Access Token")).not.toBeInTheDocument();
  });

  it("handles empty form data gracefully", () => {
    renderFields(provider, {});

    // Fields without visibleWhen should still render
    expect(screen.getByText("Authentication Type")).toBeInTheDocument();
    expect(screen.getByText("Always Visible Field")).toBeInTheDocument();
    // Fields with visibleWhen should not render (no matching value)
    expect(screen.queryByText("Access Token")).not.toBeInTheDocument();
    expect(screen.queryByText("Client ID")).not.toBeInTheDocument();
    expect(screen.queryByText("Tenant ID")).not.toBeInTheDocument();
  });
});

describe("ProviderForm visibleWhen with function values", () => {
  const createProviderWithFunctionCondition = (): ProviderConfig => ({
    name: "test-provider-func",
    title: "Test Provider",
    description: "Test provider with function-based visibleWhen",
    fields: [
      {
        name: "enable_advanced",
        type: "toggle",
        label: "Enable Advanced Options",
        schema: z.boolean().optional(),
      },
      {
        name: "advanced_option",
        type: "text",
        label: "Advanced Option",
        schema: z.string().optional(),
        visibleWhen: {
          field: "enable_advanced",
          value: (value: boolean) => value === true,
        },
      },
    ],
    layout: [{ fields: ["enable_advanced"] }, { fields: ["advanced_option"] }],
  });

  it("shows field when function condition returns true", () => {
    renderFields(createProviderWithFunctionCondition(), { enable_advanced: true });

    expect(screen.getByText("Advanced Option")).toBeInTheDocument();
  });

  it("hides field when function condition returns false", () => {
    renderFields(createProviderWithFunctionCondition(), { enable_advanced: false });

    expect(screen.queryByText("Advanced Option")).not.toBeInTheDocument();
  });
});

describe("ProviderForm message visibleWhen", () => {
  const createProviderWithMessages = (): ProviderConfig => ({
    name: "test-provider-messages",
    title: "Test Provider",
    description: "Test provider with conditional message banners",
    fields: [
      {
        name: "auth_mode",
        type: "select",
        label: "Authentication Method",
        required: true,
        defaultValue: "service_principal",
        options: [
          { value: "service_principal", label: "Service Principal (client secret)" },
          { value: "workload_identity", label: "Workload identity / managed identity (no secret)" },
        ],
        schema: z.string(),
      },
      {
        name: "info_sp",
        type: "message",
        content: <div>Service principal permissions docs</div>,
        visibleWhen: { field: "auth_mode", value: "service_principal" },
      },
      {
        name: "info_wi",
        type: "message",
        content: <div>Cluster identity and Blob RBAC</div>,
        visibleWhen: { field: "auth_mode", value: "workload_identity" },
      },
      {
        name: "info_always",
        type: "message",
        content: <div>Always visible banner</div>,
      },
    ],
    layout: [{ fields: ["auth_mode"] }, { fields: ["info_sp"] }, { fields: ["info_wi"] }, { fields: ["info_always"] }],
  });

  it("shows the matching message and hides the other when visibleWhen is set", () => {
    renderFields(createProviderWithMessages(), { auth_mode: "service_principal" });

    expect(screen.getByText("Service principal permissions docs")).toBeInTheDocument();
    expect(screen.queryByText("Cluster identity and Blob RBAC")).not.toBeInTheDocument();
    expect(screen.getByText("Always visible banner")).toBeInTheDocument();
  });

  it("swaps message banners when the dependency value changes", () => {
    renderFields(createProviderWithMessages(), { auth_mode: "workload_identity" });

    expect(screen.queryByText("Service principal permissions docs")).not.toBeInTheDocument();
    expect(screen.getByText("Cluster identity and Blob RBAC")).toBeInTheDocument();
    expect(screen.getByText("Always visible banner")).toBeInTheDocument();
  });
});

describe("ProviderForm legacy null auth_mode edit", () => {
  const createLegacySpiProvider = (): ProviderConfig => ({
    name: "azure_spi",
    title: "Azure SPI",
    description: "Legacy edit parity",
    fields: [
      {
        name: "auth_mode",
        type: "select",
        label: "Authentication Method",
        required: true,
        defaultValue: "service_principal",
        options: [
          { value: "service_principal", label: "Service Principal (client secret)" },
          { value: "workload_identity", label: "Workload identity / managed identity (no secret)" },
        ],
        schema: z.string(),
      },
      {
        name: "tenant_id",
        type: "text",
        label: "Tenant ID",
        required: true,
        schema: z.string(),
        visibleWhen: { field: "auth_mode", value: "service_principal" },
      },
      {
        name: "client_id",
        type: "text",
        label: "Client ID",
        schema: z.string().optional(),
      },
    ],
    layout: [{ fields: ["auth_mode"] }, { fields: ["tenant_id"] }, { fields: ["client_id"] }],
  });

  it("hides Tenant ID when auth_mode is still null", () => {
    renderFields(createLegacySpiProvider(), { auth_mode: null, tenant_id: "tenant", client_id: "client" });

    expect(screen.queryByText("Tenant ID")).not.toBeInTheDocument();
    expect(screen.getByText("Client ID")).toBeInTheDocument();
  });

  it("shows Tenant ID after coalescing null auth_mode to the select default", () => {
    const provider = createLegacySpiProvider();
    const authMode = provider.fields.find((field) => field.name === "auth_mode") as FieldDefinition;
    const coalescedAuthMode = coalesceSelectFieldValue(authMode, null);

    renderFields(provider, { auth_mode: coalescedAuthMode, tenant_id: "tenant", client_id: "client" });

    expect(screen.getByText("Tenant ID")).toBeInTheDocument();
    expect(screen.getByText("Client ID")).toBeInTheDocument();
  });
});

describe("ProviderForm bound to the form", () => {
  const createProvider = (): ProviderConfig => ({
    name: "bound",
    title: "Bound",
    description: "",
    fields: [
      { name: "presign", type: "toggle", label: "Use pre-signed URLs", schema: z.boolean().default(true) },
      {
        name: "presign_ttl",
        type: "counter",
        label: "Expire pre-signed URLs (minutes)",
        min: 1,
        schema: z.number().min(1).default(15),
        dependsOn: { field: "presign", value: true },
      },
      {
        name: "advanced_option",
        type: "text",
        label: "Advanced Option",
        schema: z.string().optional(),
        visibleWhen: { field: "presign", value: (value: boolean) => value === false },
      },
      {
        name: "secret_key",
        type: "password",
        label: "Secret Key",
        accessKey: true,
        required: true,
        schema: z.string(),
      },
      { name: "external_id", type: "hidden", label: "External ID", schema: z.string() },
      { name: "notes", type: "textarea", label: "Notes", schema: z.string().optional() },
    ],
    layout: [
      { fields: ["presign", "presign_ttl"] },
      { fields: ["advanced_option"] },
      { fields: ["secret_key"] },
      { fields: ["external_id"] },
      { fields: ["notes"] },
    ],
  });

  it("shows and hides a field as the value it depends on changes", () => {
    renderFields(createProvider(), { presign: true, presign_ttl: 15 });
    expect(screen.queryByText("Advanced Option")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Use pre-signed URLs"));

    expect(screen.getByText("Advanced Option")).toBeInTheDocument();
  });

  it("disables a field while its dependsOn rule does not hold", () => {
    renderFields(createProvider(), { presign: false, presign_ttl: 15 });

    expect(document.querySelector('[name="presign_ttl"]')).toBeDisabled();
  });

  it("renders no control for a hidden field and a text area for a textarea field", () => {
    renderFields(createProvider(), { presign: true, external_id: "org-ext", notes: "" });

    expect(document.querySelector('[name="external_id"]')).toBeNull();
    expect(document.querySelector('textarea[name="notes"]')).not.toBeNull();
  });

  it("shows a secret of a stored storage as saved, with Change to replace it", () => {
    renderFields(createProvider(), { presign: true, secret_key: "" }, true);

    expect(screen.getByTestId("stored-secret-change")).toBeInTheDocument();
    // A stored secret may stay as it is, so the field is not required.
    expect(screen.getByText("Secret Key").closest("label")).not.toHaveTextContent("Required");
  });

  it("asks for the secret of a new storage", () => {
    renderFields(createProvider(), { presign: true, secret_key: "" });

    expect(screen.queryByTestId("stored-secret-change")).toBeNull();
    expect(document.querySelector('[name="secret_key"]')).toHaveAttribute("type", "password");
  });
});

describe("ProviderForm rows and groups", () => {
  const createProvider = (): ProviderConfig => ({
    name: "layout",
    title: "Layout",
    description: "",
    fields: [
      { name: "bucket", type: "text", label: "Bucket Name", schema: z.string() },
      { name: "region_name", type: "text", label: "Region Name", schema: z.string().optional() },
      { name: "prefix", type: "text", label: "Bucket prefix", schema: z.string().optional(), target: "export" },
      { name: "key_id", type: "password", label: "Access Key ID", schema: z.string() },
      { name: "secret", type: "password", label: "Secret Access Key", schema: z.string() },
      { name: "presign", type: "toggle", label: "Use pre-signed URLs", schema: z.boolean(), target: "import" },
      { name: "note", type: "text", label: "Note", schema: z.string().optional() },
    ],
    layout: [
      { fields: ["bucket", "region_name"], spans: [8, 4], group: "Location" },
      { fields: ["prefix"], group: "Location" },
      { fields: ["key_id", "secret"], group: "Credentials" },
      { fields: ["presign"], group: "File access" },
      { fields: ["note"] },
    ],
  });

  const cell = (name: string) => document.querySelector(`[name="${name}"]`)?.closest('[class*="col-span"]');

  it("gives each field of a row the columns its spans name, of twelve", () => {
    renderFields(createProvider(), {});

    expect(cell("bucket")?.className).toContain("md:col-span-8");
    expect(cell("region_name")?.className).toContain("md:col-span-4");
    expect(cell("bucket")?.parentElement?.className).toContain("md:grid-cols-12");
    // One column below the breakpoint: the fields stack.
    expect(cell("bucket")?.parentElement?.className).toContain("grid-cols-1");
  });

  it("shares a row equally when it names no spans", () => {
    renderFields(createProvider(), {});

    expect(cell("key_id")?.className).toContain("md:col-span-6");
    expect(cell("secret")?.className).toContain("md:col-span-6");
    expect(cell("note")?.className).toContain("md:col-span-12");
  });

  it("lets the remaining field take the row when its neighbour is hidden", () => {
    const provider = createProvider();
    (provider.fields[1] as FieldDefinition).visibleWhen = { field: "bucket", value: "show-region" };
    renderFields(provider, { bucket: "other" });

    expect(cell("region_name")).toBeFalsy();
    expect(cell("bucket")?.className).toContain("md:col-span-12");
  });

  it("puts consecutive rows of a group under one title", () => {
    renderFields(createProvider(), {});

    const location = screen.getByText("Location").closest("section") as HTMLElement;
    expect(location).toContainElement(document.querySelector('[name="bucket"]') as HTMLElement);
    expect(location).toContainElement(document.querySelector('[name="region_name"]') as HTMLElement);
    expect(location).not.toContainElement(document.querySelector('[name="key_id"]') as HTMLElement);
    expect(screen.getByText("Credentials").closest("section")).toContainElement(
      document.querySelector('[name="secret"]') as HTMLElement,
    );
    // A row with no group is not inside any section.
    expect(document.querySelector('[name="note"]')?.closest("section")).toBeNull();
  });

  it("leaves out a group whose rows are all for another target", () => {
    render(
      <ApiContext.Provider value={{ callApi: mock() } as any}>
        <TargetHarness provider={createProvider()} target="export" />
      </ApiContext.Provider>,
    );

    expect(screen.queryByText("File access")).toBeNull();
    expect(screen.getByText("Bucket prefix")).toBeInTheDocument();
  });
});
