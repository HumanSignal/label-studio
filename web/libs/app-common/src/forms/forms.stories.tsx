import type { Meta, StoryObj } from "@storybook/react";
import { ApiContext } from "@humansignal/core";
import { PlusIcon, TrashIcon } from "@humansignal/icons";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Radio,
  Typography,
} from "@humansignal/ui";
import { useState } from "react";
import { z } from "zod";
import {
  Form,
  FormActions,
  FormCheckbox,
  FormCheckboxGroup,
  FormInput,
  FormMessage,
  FormModal,
  FormNumberInput,
  FormRadioGroup,
  FormSection,
  FormSelect,
  FormTextArea,
  FormToggle,
  ServerFields,
  type ServerFieldGroup,
  origin,
  secret,
  url,
  useAppForm,
  useFormRows,
  useFormValue,
} from "./index";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Stands in for the API: slow enough to see the saving state, and it rejects a few values on purpose. */
const fakeApi = {
  callApi: async (_method: string, options: { body?: Record<string, unknown> } = {}) => {
    await wait(900);
    const body = options.body ?? {};
    const validation: Record<string, string[]> = {};
    if (String(body.url).includes("unreachable")) validation.url = ["Could not reach this URL"];
    if (body.title === "Taken") validation.title = ["A model with this name already exists"];
    if (body.title === "Archived") validation.project = ["This project is archived"];
    if (Object.keys(validation).length > 0) {
      return {
        error: "Validation error",
        response: { validation_errors: validation },
        $meta: { ok: false, status: 400 },
      };
    }
    return { response: body, $meta: { ok: true, status: 200 } };
  },
};

const meta: Meta = {
  title: "Forms/Forms",
  decorators: [
    (Story) => (
      <ApiContext.Provider value={fakeApi as never}>
        <div style={{ width: 520, maxWidth: "100%" }}>{Story()}</div>
      </ApiContext.Provider>
    ),
  ],
};
export default meta;
type Story = StoryObj;

const schema = z.object({
  title: z.string().min(1, "Enter a name"),
  url: z.url("Enter a valid URL"),
  timeout: z.number().int().min(1, "At least 1 second").max(600, "At most 600 seconds").nullable(),
  method: z.string().min(1, "Choose a method"),
  auth_method: z.enum(["NONE", "BASIC_AUTH"]),
  basic_auth_user: z.string().optional(),
  events: z.array(z.string()).min(1, "Choose at least one event"),
  is_interactive: z.boolean(),
  send_payload: z.boolean(),
  description: z.string().min(1, "Enter a description"),
});

const record: z.input<typeof schema> = {
  title: "Sentiment",
  url: "https://ml.example.com",
  timeout: 100,
  method: "POST",
  auth_method: "NONE",
  basic_auth_user: "",
  events: ["TASK_CREATED"],
  is_interactive: false,
  send_payload: true,
  description: "",
};

function ModelForm({ values }: { values: z.input<typeof schema> }) {
  const form = useAppForm({ schema, values, action: "updateModel", params: { pk: 7 } });
  const auth = useFormValue(form, "auth_method");

  return (
    <Form form={form}>
      <FormInput form={form} name="title" label="Name" required />
      <FormInput form={form} name="url" label="Backend URL" description="Where requests are sent." required />
      <div className="grid grid-cols-2 gap-base">
        <FormNumberInput form={form} name="timeout" label="Timeout" unit="s" />
        <FormSelect
          form={form}
          name="method"
          label="Method"
          options={[
            { value: "POST", label: "POST" },
            { value: "PUT", label: "PUT" },
          ]}
        />
      </div>
      <FormRadioGroup form={form} name="auth_method" label="Authentication">
        <Radio value="NONE" label="No authentication" />
        <Radio value="BASIC_AUTH" label="Basic authentication" />
      </FormRadioGroup>
      {auth === "BASIC_AUTH" && <FormInput form={form} name="basic_auth_user" label="Username" />}
      <FormCheckboxGroup form={form} name="events" label="Events">
        <Checkbox value="TASK_CREATED" label="Task created" />
        <Checkbox value="TASK_DELETED" label="Task deleted" />
      </FormCheckboxGroup>
      <FormToggle form={form} name="is_interactive" label="Interactive preannotations" />
      <FormCheckbox form={form} name="send_payload" label="Send payload" />
      <FormTextArea form={form} name="description" label="Description" required />
      <FormMessage />
      <FormActions>
        <Button type="button" variant="neutral" look="outlined" onClick={() => form.reset()}>
          Reset
        </Button>
      </FormActions>
    </Form>
  );
}

/**
 * Every bound field on one form. Change any value and Save to see the schema's errors, with focus on the
 * first invalid field: Description is required and starts empty, so the TextArea shows its error too.
 * Server errors: a URL containing "unreachable" or the name "Taken" lands on the field; the name "Archived"
 * has no field and shows in the form message.
 */
export const EveryField: Story = {
  render: () => <ModelForm values={record} />,
};

const webhookSchema = z.object({
  url: url(),
  token: secret(),
  headers: z.array(z.object({ key: z.string().min(1, "Enter a header name"), value: z.string() })),
  origins: z.array(z.object({ value: origin() })).transform((rows) => rows.map((row) => row.value).filter(Boolean)),
});

function RowsForm() {
  const form = useAppForm({
    schema: webhookSchema,
    values: {
      url: "https://example.com/hook",
      token: "",
      headers: [{ key: "X-Team", value: "utc" }],
      origins: [{ value: "app.example.com" }],
    },
    action: "updateWebhook",
    savedMessage: "Webhook saved",
  });
  const headers = useFormRows(form, "headers");
  const origins = useFormRows(form, "origins");

  return (
    <Form form={form}>
      <FormInput form={form} name="url" label="Payload URL" required />
      <FormInput form={form} name="token" label="Token" type="password" storedSecret />
      <FormSection title="Headers" description={`${headers.rows.length} sent with every request.`}>
        {headers.rows.map((row) => (
          <div key={row.id} className="grid grid-cols-[1fr_1fr_auto] items-start gap-tight">
            <FormInput form={form} name={`headers.${row.index}.key`} placeholder="header" aria-label="Header name" />
            <FormInput form={form} name={`headers.${row.index}.value`} placeholder="value" aria-label="Header value" />
            <Button
              type="button"
              variant="negative"
              look="ghost"
              leading={<TrashIcon size={16} weight="bold" />}
              aria-label="Remove header"
              tooltip="Remove header"
              onClick={() => headers.remove(row.index)}
            />
          </div>
        ))}
        <div>
          <Button
            type="button"
            look="ghost"
            size="small"
            leading={<PlusIcon size={16} weight="bold" />}
            onClick={() => headers.add({ key: "", value: "" })}
          >
            Add Header
          </Button>
        </div>
      </FormSection>
      <FormSection title="Allowed origins" description="A pasted URL is reduced to its host.">
        {origins.rows.map((row) => (
          <div key={row.id} className="grid grid-cols-[1fr_auto] items-start gap-tight">
            <FormInput
              form={form}
              name={`origins.${row.index}.value`}
              placeholder="app.example.com or *.example.com"
              aria-label="Origin"
            />
            <Button
              type="button"
              variant="negative"
              look="ghost"
              leading={<TrashIcon size={16} weight="bold" />}
              aria-label="Remove origin"
              tooltip="Remove origin"
              onClick={() => origins.remove(row.index)}
            />
          </div>
        ))}
        <div>
          <Button
            type="button"
            look="ghost"
            size="small"
            leading={<PlusIcon size={16} weight="bold" />}
            onClick={() => origins.add({ value: "" })}
          >
            Add Origin
          </Button>
        </div>
      </FormSection>
      <FormMessage />
      <FormActions />
    </Form>
  );
}

/**
 * A form with sections on a page. The form has no title: "Webhook" belongs to the page and sits outside the form.
 * Sections group fields under it, with list rows that carry their own errors and a secret that is only sent when
 * typed.
 */
export const WithSections: Story = {
  render: () => (
    <div className="flex flex-col gap-wide">
      <div className="flex flex-col gap-tighter">
        <Typography variant="headline" size="small">
          Webhook
        </Typography>
        <Typography variant="body" className="text-neutral-content-subtler">
          The page's title, not the form's.
        </Typography>
      </div>
      <RowsForm />
    </div>
  ),
};

/** The same form in a card: the card gives the title and the description, the sections sit one level under it. */
export const InACard: Story = {
  render: () => (
    <Card>
      <CardHeader>
        <CardTitle>Webhook</CardTitle>
        <CardDescription>The card's title, not the form's.</CardDescription>
      </CardHeader>
      <CardContent>
        <RowsForm />
      </CardContent>
    </Card>
  ),
};

function ModalForm() {
  const [open, setOpen] = useState(false);
  const form = useAppForm({
    schema: z.object({ title: z.string().min(1, "Enter a name"), url: url() }),
    values: { title: "Sentiment", url: "https://ml.example.com" },
    action: "updateProject",
  });
  return (
    <>
      <Button onClick={() => setOpen(true)}>Edit Model</Button>
      <FormModal
        form={form}
        open={open}
        onOpenChange={setOpen}
        title="Edit model"
        size="small"
        actions={
          <FormActions saveLabel="Save Model">
            <Button type="button" variant="neutral" look="outlined" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </FormActions>
        }
      >
        <FormInput form={form} name="title" label="Name" description='"Taken" fails on the server.' />
        <FormInput form={form} name="url" label="Backend URL" />
        <FormMessage />
      </FormModal>
    </>
  );
}

/**
 * A form in a dialog: the modal gives the title, the form has none. Save and Cancel sit in the modal footer, and
 * Save is always enabled: an empty or invalid field shows its error on Save.
 */
export const InAModal: Story = {
  render: () => <ModalForm />,
};

function AutosaveForm() {
  const form = useAppForm({
    schema: z.object({ show_instruction: z.boolean(), title: z.string().max(20, "At most 20 characters") }),
    values: { show_instruction: false, title: "Review" },
    action: "updateProject",
    autosave: true,
  });
  return (
    <Form form={form}>
      <FormToggle form={form} name="show_instruction" label="Show before reviewing" align="end" />
      <FormInput form={form} name="title" label="Title" description={`Saves by itself. Status: ${form.status}`} />
      <FormMessage />
    </Form>
  );
}

/** No Save button: each change is saved after a short pause, one request at a time, fields stay enabled. */
export const Autosave: Story = {
  render: () => <AutosaveForm />,
};

const metricGroups = (metric: string): ServerFieldGroup[] => [
  {
    columnCount: 1,
    fields: [
      {
        name: "metric_name",
        type: "select",
        label: "Agreement metric",
        options: [
          { value: "default", label: "Basic matching function" },
          { value: "iou", label: "Intersection over union" },
        ],
        trigger_form_update: true,
      },
    ],
  },
  ...(metric === "iou"
    ? [
        {
          columnCount: 2,
          fields: [
            { name: "threshold", type: "number", label: "Threshold", min: 0, max: 100 },
            { name: "per_label", type: "toggle", label: "Per label" },
          ],
        },
      ]
    : []),
];

function ServerDrivenForm() {
  const [metric, setMetric] = useState("default");
  const form = useAppForm({
    schema: z.looseObject({}),
    values: { metric_name: "default", threshold: 50, per_label: false } as Record<string, unknown>,
    action: "updateMetricParam",
  });
  return (
    <Form form={form}>
      <ServerFields
        form={form}
        groups={metricGroups(metric)}
        onFieldsChange={() => setMetric(String(form.getValues().metric_name))}
      />
      <FormMessage />
      <FormActions allowUnchanged />
    </Form>
  );
}

/** Fields described by the API. Picking another metric asks for the fields again. */
export const ServerDriven: Story = {
  render: () => <ServerDrivenForm />,
};
