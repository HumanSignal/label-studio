import { ListPlusIcon, PlusIcon, TrashIcon } from "@humansignal/icons";
import { Button, Card, Checkbox, ConfirmDialog, EmptyState, Typography } from "@humansignal/ui";
import { useMemo, useState } from "react";
import { z } from "zod";
import {
  Form,
  FormActions,
  FormCheckboxGroup,
  formControlCell,
  FormInput,
  FormMessage,
  FormSection,
  FormToggle,
  settingsSaved,
  url,
  useAppForm,
  useFormRows,
  useFormValue,
} from "@humansignal/app-common/forms";
import { useAPI } from "../../providers/ApiProvider";
import { useProject } from "../../providers/ProjectProvider";

const schema = z.object({
  url: url("Enter a valid URL"),
  is_active: z.boolean(),
  send_payload: z.boolean(),
  send_for_all_actions: z.boolean(),
  headers: z.array(z.object({ key: z.string(), value: z.string() })),
  actions: z.array(z.string()),
});
type Values = z.input<typeof schema>;

type Webhook = Omit<Values, "headers"> & { id: number; headers: Record<string, string> };

type WebhookDetailProps = {
  webhook: Webhook | null;
  webhooksInfo: Record<string, { name: string }>;
  fetchWebhooks: () => Promise<void>;
  onBack: () => void;
  onSelectActive: (id: number | "new" | null) => void;
};

const NEW_WEBHOOK: Values = {
  url: "",
  is_active: true,
  send_payload: true,
  send_for_all_actions: true,
  headers: [],
  actions: [],
};

type ActionInfo = [string, { name: string }];

// What an action is about, by its key prefix: setup on the left, labeling work on the right.
const ACTION_COLUMNS = [
  ["PROJECT", "TASK", "LABEL_LINK"],
  ["ANNOTATION", "REVIEW"],
];

/** The actions in two columns of groups, so related actions sit together. An unknown action goes last. */
const actionColumns = (info: Record<string, { name: string }>): [string, ActionInfo[]][][] => {
  const subject = (key: string) => key.replace(/_(CREATED|UPDATED|DELETED)$/, "").replace(/S$/, "");
  const groups = new Map<string, ActionInfo[]>();
  for (const entry of Object.entries(info)) {
    const key = subject(entry[0]);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  const columns = ACTION_COLUMNS.map((subjects) =>
    subjects.filter((key) => groups.has(key)).map((key) => [key, groups.get(key) ?? []] as [string, ActionInfo[]]),
  );
  const known = new Set(ACTION_COLUMNS.flat());
  for (const [key, entries] of groups) if (!known.has(key)) columns[1].push([key, entries]);
  return columns;
};

const toValues = (webhook: Webhook | null): Values =>
  webhook
    ? {
        url: webhook.url,
        is_active: webhook.is_active,
        send_payload: webhook.send_payload,
        send_for_all_actions: webhook.send_for_all_actions,
        headers: Object.entries(webhook.headers ?? {}).map(([key, value]) => ({ key, value })),
        actions: webhook.actions ?? [],
      }
    : NEW_WEBHOOK;

const WebhookDetail = ({ webhook, webhooksInfo, fetchWebhooks, onBack, onSelectActive }: WebhookDetailProps) => {
  const api = useAPI();
  const { project } = useProject();
  // An organization webhook has no project: the page then runs with an empty project object.
  const projectId = Object.keys(project ?? {}).length === 0 ? null : project.id;
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const values = useMemo(() => toValues(webhook), [webhook]);

  const form = useAppForm({
    onUnchanged: onBack,
    schema,
    values,
    action: webhook === null ? "createWebhook" : "updateWebhook",
    params: { pk: webhook?.id },
    prepareData: (data) => ({
      ...data,
      project: projectId,
      headers: Object.fromEntries(data.headers.filter((header) => header.key !== "").map((h) => [h.key, h.value])),
    }),
    ...settingsSaved,
    onSuccess: async () => {
      await fetchWebhooks();
      onSelectActive(null);
    },
    leaveGuard: true,
  });
  const headers = useFormRows(form, "headers");
  const sendForAllActions = useFormValue(form, "send_for_all_actions");

  const addHeaderButton = (
    <Button
      type="button"
      size="small"
      look="outlined"
      variant="primary"
      leading={<PlusIcon size={16} weight="bold" />}
      onClick={() => headers.add({ key: "", value: "" })}
    >
      Add Header
    </Button>
  );

  const onDelete = async () => {
    if (!webhook) return;
    await api.callApi("deleteWebhook", { params: { pk: webhook.id } });
    onBack();
    await fetchWebhooks();
  };

  if (projectId === undefined) return null;

  return (
    <>
      <header className="page-header flex items-center gap-tight">
        <Typography
          as="a"
          variant="headline"
          size="medium"
          data-leave
          onClick={() => onSelectActive(null)}
          className="cursor-pointer text-neutral-content-subtler hover:text-neutral-content-subtle"
        >
          Webhooks
        </Typography>
        <Typography variant="headline" size="medium" className="text-neutral-content-subtler">
          / {webhook === null ? "New Webhook" : "Edit Webhook"}
        </Typography>
      </header>
      <Card className="mt-base">
        <Card.Content>
          <Form form={form}>
            <div className="grid grid-cols-[1fr_135px] items-start gap-tight">
              <FormInput form={form} name="url" label="Payload URL" placeholder="URL" />
              <div className={`${formControlCell} justify-end`}>
                <FormToggle form={form} name="is_active" label="Is Active" />
              </div>
            </div>

            <FormSection title="Headers">
              {headers.rows.length === 0 && (
                <EmptyState
                  size="small"
                  icon={<ListPlusIcon />}
                  title="No headers"
                  description="Headers are sent with every request to the payload URL, for example an authorization token."
                  actions={addHeaderButton}
                />
              )}
              {headers.rows.map((row) => (
                <div key={row.id} className="grid grid-cols-[1fr_1fr_40px] items-start gap-tight">
                  <FormInput
                    form={form}
                    name={`headers.${row.index}.key`}
                    placeholder="header"
                    aria-label={`Header ${row.index + 1} name`}
                  />
                  <FormInput
                    form={form}
                    name={`headers.${row.index}.value`}
                    placeholder="value"
                    aria-label={`Header ${row.index + 1} value`}
                  />
                  <Button
                    type="button"
                    variant="negative"
                    look="ghost"
                    leading={<TrashIcon size={16} weight="bold" />}
                    onClick={() => headers.remove(row.index)}
                    tooltip="Remove Header"
                    aria-label="Remove Header"
                  />
                </div>
              ))}
              {headers.rows.length > 0 && <div>{addHeaderButton}</div>}
            </FormSection>

            <FormSection title="Payload">
              <FormToggle form={form} name="send_payload" label="Send payload" />
              <FormToggle form={form} name="send_for_all_actions" label="Send for all actions" />
            </FormSection>

            {!sendForAllActions && (
              <FormSection nested title="Send Payload For">
                <FormCheckboxGroup form={form} name="actions" aria-label="Send Payload For">
                  <div className="grid grid-cols-2 gap-x-wide">
                    {actionColumns(webhooksInfo).map((column) => (
                      <div key={column[0]?.[0] ?? "empty"} className="flex flex-col gap-base">
                        {column.map((group) => (
                          <div key={group[0]} className="flex flex-col gap-tight">
                            {group[1].map(([key, value]) => (
                              <Checkbox key={key} value={key} label={value.name} />
                            ))}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </FormCheckboxGroup>
              </FormSection>
            )}

            <FormMessage />
            <FormActions
              saveLabel={webhook === null ? "Add Webhook" : "Save Changes"}
              allowUnchanged={webhook === null}
              start={
                webhook !== null && (
                  <Button
                    type="button"
                    variant="negative"
                    look="outlined"
                    aria-label="Delete webhook"
                    onClick={() => setConfirmDeleteOpen(true)}
                  >
                    Delete Webhook
                  </Button>
                )
              }
            >
              <Button
                variant="neutral"
                look="outlined"
                type="button"
                data-leave
                onClick={onBack}
                aria-label="Cancel webhook edit"
              >
                Cancel
              </Button>
            </FormActions>
          </Form>
        </Card.Content>
      </Card>
      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete"
        okText="Delete Webhook"
        buttonLook="negative"
        onOk={onDelete}
        dataTestId="webhook-delete-modal"
      >
        Are you sure you want to delete the webhook? This action cannot be undone.
      </ConfirmDialog>
    </>
  );
};

export default WebhookDetail;
