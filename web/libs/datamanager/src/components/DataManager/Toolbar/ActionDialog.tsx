import { useEffect, useMemo, useState } from "react";
import { Button, ModalWindow, Spinner, Typography } from "@humansignal/ui";
import {
  type AppForm,
  Form,
  FormMessage,
  ServerFields,
  type ServerFieldGroup,
  serverFieldList,
  serverFieldsSchema,
  useAppForm,
  useFormValue,
  visibleServerValues,
} from "@humansignal/app-common/forms";
import { cn } from "../../../utils/bem";

const ACTION_FORM_ID = "dm-action-form";

type ActionStore = {
  fetchActionForm: (actionId: string) => Promise<unknown>;
  invokeAction: (actionId: string, options?: { body?: Record<string, unknown> }) => Promise<any>;
  SDK: { invoke: (event: string, ...args: unknown[]) => void };
};

export type ActionDialogProps = {
  action: { id: string };
  store: ActionStore;
  title: string;
  text?: string;
  details?: { title: string; description: string }[];
  /** The fields the action describes; fetched from the API when the action list did not carry them. */
  form?: ServerFieldGroup[] | { toJSON: () => ServerFieldGroup[] } | null;
  destructive?: boolean;
  okText: string;
  onClose: () => void;
};

const asGroups = (form: ActionDialogProps["form"]): ServerFieldGroup[] | null => {
  if (!form) return null;
  const plain = "toJSON" in form ? form.toJSON() : form;
  // A group may also come as a bare list of fields.
  return (plain ?? []).map((group) => (Array.isArray(group) ? { fields: group } : group));
};

const emptyValue = (type?: string) => (type === "number" ? null : type === "multiselect" ? [] : "");

/** What each described field starts with: its `value`, or empty, as the old form builder sent it. */
const startingValues = (groups: ServerFieldGroup[]) =>
  Object.fromEntries(serverFieldList(groups).map((field) => [field.name, field.value ?? emptyValue(field.type)]));

/** What a failed action sends back, as a result the form shows: errors on their fields, the rest in its message. */
const failure = (result: { validationErrors?: unknown; errorMessages?: { messages: string[] }[] }) => ({
  $meta: { ok: false, status: 400 },
  response: {
    validation_errors: result.validationErrors ?? undefined,
    detail: (result.errorMessages ?? []).map((error) => error.messages[0]).join(" "),
  },
});

/**
 * A Data Manager action that asks first: its text, the fields the action describes, and Cancel / OK.
 * OK validates the fields, keeps the dialog open on an error (shown on the field when the API names it), and
 * closes once the action ran.
 */
export const ActionDialog = ({
  action,
  store,
  title,
  text,
  details = [],
  form: describedForm,
  destructive,
  okText,
  onClose,
}: ActionDialogProps) => {
  const [groups, setGroups] = useState<ServerFieldGroup[] | null>(() => asGroups(describedForm));
  const [loading, setLoading] = useState(!describedForm);

  useEffect(() => {
    if (describedForm) return;
    let current = true;
    store
      .fetchActionForm(action.id)
      .then((fetched) => current && setGroups(asGroups(fetched as ActionDialogProps["form"])))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [describedForm, store, action.id]);

  const schema = useMemo(() => serverFieldsSchema(groups ?? []), [groups]);
  const defaults = useMemo(() => startingValues(groups ?? []), [groups]);

  const form = useAppForm({
    schema,
    defaultValues: defaults,
    onSubmit: async (values) => {
      // Fields hidden by `visible_when` are not sent, as the old form builder did.
      const body = groups?.length ? visibleServerValues(groups, values as Record<string, unknown>) : undefined;
      store.SDK.invoke("actionDialogOk", action.id, { body });
      const result = await store.invokeAction(action.id, { body });
      // A failed action keeps the dialog open with its reasons, so the input is not lost.
      if (result?.errorMessages?.length) return failure(result);
      return { $meta: { ok: true, status: 200 } };
    },
    onSuccess: onClose,
  });

  // Fields fetched after the dialog opened start from their own values.
  useEffect(() => {
    form.reset(defaults);
  }, [defaults]);

  return (
    <ModalWindow
      open
      onOpenChange={() => {}}
      title={title}
      size="medium"
      showCloseButton={false}
      closeOnScrimClick={false}
      dataTestId="dm-action-dialog"
      footer={
        <div className="flex justify-end gap-tight">
          <Button
            onClick={onClose}
            look="outlined"
            variant="neutral"
            autoFocus
            aria-label="Cancel"
            data-testid="dialog-cancel-button"
          >
            Cancel
          </Button>
          <OkButton form={form as never} groups={groups} okText={okText} destructive={destructive} />
        </div>
      }
    >
      <div className="flex flex-col gap-base">
        {text && (
          // dialog-content__text is the hook test automation reads the text by.
          <Typography variant="body" size="medium" className={cn("dialog-content").elem("text").toClassName()}>
            {text}
          </Typography>
        )}
        {details.length > 0 && (
          <div className="flex flex-col gap-tight">
            {details.map(({ title: detailTitle, description }) => (
              <Typography key={detailTitle} variant="body" size="small">
                <strong>{detailTitle}</strong> {description}
              </Typography>
            ))}
          </div>
        )}
        {loading && (
          <div className="flex justify-center">
            <Spinner />
          </div>
        )}
        <Form form={form} id={ACTION_FORM_ID}>
          {groups && groups.length > 0 && <ServerFields form={form} groups={groups} />}
          <FormMessage />
        </Form>
      </div>
    </ModalWindow>
  );
};

/** The options of the Column field of Add or Update Columns: the columns that already exist. */
const existingColumns = (groups: ServerFieldGroup[] | null) =>
  new Set(
    ((serverFieldList(groups ?? []).find((field) => field.name === "column_name")?.options ?? []) as unknown[]).map(
      (option) => String((option as { value?: unknown })?.value ?? option),
    ),
  );

/** OK submits the action form. For Add or Update Columns it says which of the two it will do for the chosen column. */
const OkButton = ({
  form,
  groups,
  okText,
  destructive,
}: {
  form: AppForm<Record<string, unknown>, unknown>;
  groups: ServerFieldGroup[] | null;
  okText: string;
  destructive?: boolean;
}) => {
  const column = useFormValue(form, "column_name" as never) as unknown;
  const columns = useMemo(() => existingColumns(groups), [groups]);
  const label = column ? (columns.has(String(column)) ? "Update Column" : "Add Column") : okText;

  return (
    <Button
      type="submit"
      form={ACTION_FORM_ID}
      variant={destructive ? "negative" : "primary"}
      waiting={form.isSubmitting}
      aria-label={label}
      data-testid="dialog-ok-button"
    >
      {label}
    </Button>
  );
};
