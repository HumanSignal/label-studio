import { z } from "zod";
import { Button, ModalWindow } from "@humansignal/ui";
import {
  Form,
  FormInput,
  FormMessage,
  FormSelect,
  FormTextArea,
  FormToggle,
  requiredText,
  secret,
  settingsSaved,
  useAppForm,
  useFormValue,
} from "@humansignal/app-common/forms";

const schema = z.object({
  title: requiredText("Enter a name"),
  url: requiredText("Enter the backend URL"),
  auth_method: z.enum(["NONE", "BASIC_AUTH"]),
  basic_auth_user: z.string().nullish(),
  basic_auth_pass: secret(),
  extra_params: z.string().nullish(),
  is_interactive: z.boolean(),
});

type Backend = Partial<Omit<z.input<typeof schema>, "extra_params">> & {
  id: number;
  basic_auth_pass_is_set?: boolean;
  extra_params?: unknown;
};

// Extra params stored as a JSON object (through the API or the SDK) are edited as JSON text and sent back as an object.
const extraParamsText = (value: unknown) =>
  typeof value === "string" ? value : value == null ? "" : JSON.stringify(value, null, 2);

const extraParamsValue = (text: string | null | undefined, stored: unknown) => {
  if (!text || stored == null || typeof stored === "string") return text;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

type CustomBackendDialogProps = {
  open: boolean;
  action: "addMLBackend" | "updateMLBackend";
  backend?: Backend | null;
  project: { id: number };
  onSubmit: (response: unknown) => void;
  onClose: () => void;
};

const CUSTOM_BACKEND_FORM_ID = "ml-backend-form";

const AUTH_METHODS = [
  { label: "No Authentication", value: "NONE" },
  { label: "Basic Authentication", value: "BASIC_AUTH" },
];

/** Connect Model and Edit Model: the backend form in a dialog, with Cancel and Validate and Save in its footer. */
const CustomBackendDialog = ({ open, action, backend, project, onSubmit, onClose }: CustomBackendDialogProps) => {
  const form = useAppForm({
    schema,
    defaultValues: {
      title: backend?.title ?? "",
      url: backend?.url ?? "",
      auth_method: backend?.auth_method ?? "NONE",
      basic_auth_user: backend?.basic_auth_user ?? "",
      basic_auth_pass: "",
      extra_params: extraParamsText(backend?.extra_params),
      is_interactive: backend?.is_interactive ?? false,
    },
    action,
    params: { pk: backend?.id },
    // The credentials belong to basic authentication: with another method they are not part of the request.
    // The API wants the password key with that method, and keeps the stored password when it comes empty.
    prepareData: ({ basic_auth_user, basic_auth_pass, ...data }) => ({
      ...data,
      extra_params: extraParamsValue(data.extra_params, backend?.extra_params),
      ...(data.auth_method === "BASIC_AUTH" ? { basic_auth_user, basic_auth_pass: basic_auth_pass ?? "" } : {}),
      project: project.id,
    }),
    // The API answers 200 with `error_message` when it saved nothing because the backend did not validate.
    failureMessage: (response) => {
      const error = (response as { error_message?: string } | null)?.error_message;
      return error ? `Failed to ${backend ? "save" : "add new"} ML backend. ${error}` : null;
    },
    ...settingsSaved,
    onSuccess: onSubmit,
  });
  const authMethod = useFormValue(form, "auth_method");

  return (
    <ModalWindow
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={`${backend ? "Edit" : "Connect"} Model`}
      size="medium"
      closeOnScrimClick={false}
      dataTestId="ml-settings-modal"
      footer={
        <div className="flex justify-end gap-tight">
          <Button type="button" variant="neutral" look="outlined" onClick={onClose}>
            Cancel
          </Button>
          {/* Validating the connection again with nothing changed is a real use, as before: never disabled. */}
          <Button type="submit" form={CUSTOM_BACKEND_FORM_ID} waiting={form.isSubmitting}>
            Validate and Save
          </Button>
        </div>
      }
    >
      <Form form={form} id={CUSTOM_BACKEND_FORM_ID}>
        <FormInput form={form} name="title" label="Name" placeholder="Enter a name" required />
        <FormInput form={form} name="url" label="Backend URL" required />

        <div className="grid grid-cols-2 gap-base">
          <FormSelect form={form} name="auth_method" label="Select authentication method" options={AUTH_METHODS} />
        </div>

        {authMethod === "BASIC_AUTH" && (
          <div className="grid grid-cols-2 gap-base">
            <FormInput form={form} name="basic_auth_user" label="Basic auth user" />
            <FormInput
              form={form}
              name="basic_auth_pass"
              label="Basic auth pass"
              type="password"
              storedSecret={Boolean(backend?.basic_auth_pass_is_set)}
            />
          </div>
        )}

        <FormTextArea
          form={form}
          name="extra_params"
          label="Any extra params to pass during model connection"
          rows={5}
        />

        <FormToggle
          form={form}
          name="is_interactive"
          label="Interactive preannotations"
          description="If enabled some labeling tools will send requests to the ML Backend interactively during the annotation process."
        />

        <FormMessage />
      </Form>
    </ModalWindow>
  );
};

export { CustomBackendDialog };
