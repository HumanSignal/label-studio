# Form kit

Every form that sends data to the API is built on this kit. It holds the values, validates them with a
schema, submits, and shows the API's errors on the fields. Import it as `@humansignal/app-common/forms`,
from LSO and from LSE.

A control that applies at once and has no Save (a filter, a table toggle) is not a form and stays a plain
design-system control.

## A form

```tsx
import { z } from "zod";
import {
  Form,
  FormActions,
  FormInput,
  FormMessage,
  FormNumberInput,
  FormToggle,
  requiredText,
  url,
  useAppForm,
} from "@humansignal/app-common/forms";

const schema = z.object({
  title: requiredText("Enter a name"),
  url: url(),
  timeout: z.number().int().min(1).nullable(),
  is_active: z.boolean(),
});

function WebhookForm({ webhook }: { webhook: Webhook }) {
  const form = useAppForm({
    schema,
    values: webhook,
    action: "updateWebhook",
    params: { pk: webhook.id },
    savedMessage: "Webhook saved",
  });

  return (
    <Form form={form}>
      <FormInput form={form} name="title" label="Name" required />
      <FormInput form={form} name="url" label="Payload URL" required />
      <FormNumberInput form={form} name="timeout" label="Timeout" unit="s" />
      <FormToggle form={form} name="is_active" label="Active" />
      <FormMessage />
      <FormActions />
    </Form>
  );
}
```

`name` is checked against the schema: a name that is not a field, or a number control on a text field, does
not compile.

## The pieces

| Piece | What it is for |
|---|---|
| `useAppForm` | The form: `schema`, `values` (a record the form follows) or `defaultValues` (a form that creates), and `action` + `params` or a custom `onSubmit`. |
| `Form` | The `<form>` element. Never write a raw `<form>`. It stacks the fields with one gap, `wide` by default, which its sections reuse; `gap` (`tight`, `base`, `wide`, `wider`) overrides it for a form that needs to. Don't space fields with your own classes. |
| `FormInput`, `FormTextArea`, `FormNumberInput`, `FormSelect`, `FormToggle`, `FormCheckbox`, `FormCheckboxGroup`, `FormRadioGroup` | One per design-system control that holds a value. Each takes the control's own props plus `form` and `name`. |
| `FormControl` | Binds any other control (a tag picker, a date, a tree, a code editor) through a render function that receives `value`, `onChange`, `ref`, `invalid` and `disabled`. Also the way to change a value as it is typed. |
| `FormMessage` | The error that belongs to no field on screen. A field shows its own error, so this stays empty while every error has a field. Put it above the actions. |
| `FormActions` | The actions bar. Save is always enabled: on Save, an empty or invalid field shows its error and nothing is sent. It waits while saving, shows Saved for a moment, and stays as it was when the save failed: the errors on the fields and in `FormMessage` say why, so the button never turns red. A missing or invalid value is an error on its field, not a disabled Save. With valid values and nothing changed, Save sends nothing, stays as it is and shows a "No changes to save" toast (`NO_CHANGES_MESSAGE`); `onUnchanged` in `useAppForm` runs instead, so a modal can close as Cancel would. `allowUnchanged` sends the values anyway, for a form that creates something from its defaults, runs an action, or keeps changes outside its fields. A submit from code (`form.submit()`) always sends. When Save must stay disabled (a plan limit, a missing permission, data still loading, a pick made outside the fields), pass `disabledReason`: the tooltip says why. Other buttons go in as children. |
| `FormModal` | A form in a dialog: the DS `ModalWindow` with the fields in its body and `actions` (a `FormActions`) in its footer. Save sits outside the form element and still submits and carries the state. Never put `FormActions` in a `ModalWindow` body. `before` puts content above the form, outside the form element, so its buttons never submit (the invite link above the invite form). |
| `FormSection` | A titled group of fields; `nested` for dependent settings inside another section, `info` for help behind an icon after the title. |
| `FormSummary` | The sentence at the start of `FormActions` that says what the section is set to: one icon (`tone` `info` or `warning`, or your own) at 18px and small body text. |
| `formDependent` | Class for fields that only apply while the toggle above them is on: a column at the form's gap, indented under the toggle's text. |
| `useFormValue(form, name)` | The current value of one field, to show or hide others. |
| `useFormValues(form)` | Every value, for a form whose fields depend on rules over several others. Re-renders on every change. |
| `useFormRows(form, name)` | The rows of a list field, with `add` and `remove`. Bind a row's field as `` `headers.${row.index}.key` ``. |
| `ServerFields` | Renders fields the API describes (`select`, `counter`, `number`, `toggle`, `checkbox`, `message`, or an input type). |
| `form.submit`, `reset`, `getValues`, `setValue`, `setError`, `clearError`, `isDirty`, `isSubmitting`, `status`, `formError` | The form object. It is the kit's own API, not the form library's. |

## Options of `useAppForm`

| Option | Use |
|---|---|
| `prepareData` | Shapes the request body from the validated values (nest them, add a fixed key, leave some out). |
| `onSuccess`, `onError` | After the request. |
| `savedMessage` | A toast after each successful save. On a settings form, spread `settingsSaved` instead: every settings page confirms a save with the same message (`SETTINGS_SAVED_MESSAGE`). |
| `errorToast` | For a form whose failed saves show in an error toast, as the screen did before the kit: the message when the server gives no reason. Server errors, thrown errors and `failureMessage` go to the toast, not to the fields or FormMessage; values the schema refuses still show on their fields. |
| `autosave` | Saves on change, with no Save button: one request at a time, a change made during a save is saved next, fields stay enabled. |
| `leaveGuard` | Asks before leaving the page with unsaved changes. Mark the buttons that leave the view with `data-leave`. |

## Schemas

Any Standard Schema validator works; the codebase uses zod. Shared rules live in `schemas.ts`:
`requiredText`, `url`, `origin` and `secret`. A secret (a password, a token) starts empty and is left out of
the request unless the user typed a new one, so saving keeps the stored value. Pass `storedSecret` to the
field when the API says one is stored: it shows as saved and read-only with a Change button, and Change opens an empty field with Cancel. Add a rule here when a second
form needs it.

## Errors

- The schema's messages show on the fields, and focus moves to the first invalid one.
- A request error (4xx) is shown by the form: on the field when the API names one that is on screen,
  otherwise in `FormMessage`.
- A server fault (5xx) keeps the global error dialog.

## Rules

- Only this folder imports the form library. A form never does.
- Button labels use Title Case: "Validate and Save", "Add Webhook".
- A required field shows the Required badge through `required`. Never write "Optional".
- A form does not keep a copy of its values in `useState`. Read one with `useFormValue`, change one with
  `form.setValue`.
- In development, `Form` warns about a named input inside it that no field binds. An input that keeps a `name` on
  purpose outside the form data (a hook test automation reads) says so with `data-form-unbound`.

`bun run ds:check` enforces the first rule and the ones about old engines and raw elements:
`form-library-import`, `form-engine-import`, `raw-form` and `raw-input`. Inside a kit `Form` it also counts
what a moved form must not keep: a control that is not bound (`kit-form-unbound`), a submit button instead of
`FormActions` (`kit-form-submit`), the legacy `ErrorWrapper` (`kit-form-error`), inline styles
(`kit-form-inline-style`), hand-written titles and text such as `<div className="font-bold">`, `<p>` or `<h3>`
where `FormSection`, `Typography` or `Message` belong (`kit-form-raw-text`), and forced `!` classes that override
a design-system component (`kit-form-override`), and an option's row written as JSX in its `label` where the
Select's `optionRenderer` belongs (`kit-form-option-label`, checked anywhere in a file that has a kit form); a kit form in a `.jsx` file is `kit-form-jsx`. A file's count
may only go down, so a new file starts at zero. The `kit-form-*` rules look inside a kit `Form` and inside a piece
of one written outside it (a body held in a variable or a render function that holds kit fields), and nowhere
else, so moving one form never makes you move the other forms on the same page.

## Moving an old form

1. While the old form still exists, record what it sends with `recordRequests` from
   `@humansignal/app-common/forms/testing`: render it, drive it, submit, read `recorder.writes()`.
2. Build the form on the kit and drive it the same way with `callApi: recorder.callApi`.
3. Keep a parity test that compares the new request with the recorded one, and name any difference in a
   comment. Then delete the old form.

A moved form is done when everything inside its `Form` is on the kit and the design system: bound fields,
`FormActions`, `FormMessage`, every titled group in a `FormSection` (which sets the title size and the gaps, so
no group spaces itself), Phosphor icons, classes instead of inline styles, no forced `!` classes, and a `.tsx`
file. Anything
you keep on purpose goes in the PR description with the reason.

`Forms.parity.test.tsx`, `WebhookDetail.parity.test.tsx` and `AnnotatorEvaluationSettings.parity.test.tsx`
in the LSE app are examples.

## Testing a form

Render it inside the API context with a `callApi` you control, change fields with `fireEvent.change`, submit,
and assert the method, `params` and `body` of the call. A required field's label carries its badge, so match
it by how it starts (`/^Name/`). Storybook has a form for every piece under Forms / Form kit.
