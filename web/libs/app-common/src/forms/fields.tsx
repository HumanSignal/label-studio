import { type ComponentProps, type ReactElement, type Ref, useEffect, useId } from "react";
import { type FieldPath, useController } from "react-hook-form";
import {
  Checkbox,
  CheckboxGroup,
  type CheckboxGroupProps,
  type CheckboxProps,
  Field,
  type FieldChromeProps,
  Input,
  type InputProps,
  NumberInput,
  type NumberInputProps,
  RadioGroup,
  type RadioGroupProps,
  Select,
  TextArea,
  type TextAreaProps,
  Toggle,
} from "@humansignal/ui";
import type { AppForm, FieldName, FieldNameOf, FieldValue, FormValues } from "./use-app-form";

/** Props the binding owns: a bound field never takes them from its caller. */
type Owned = "form" | "name" | "value" | "defaultValue" | "checked" | "defaultChecked" | "onChange" | "onValueChange";

/** `form` and a `name` that must be a field of that form holding a value of type `V`. */
type Bound<TIn extends FormValues, TOut, V> = {
  form: AppForm<TIn, TOut>;
  name: FieldNameOf<TIn, V>;
};

type Focusable = { focus: () => void };

/** Binds one field: its value and handlers, its error, and whether the form is waiting for its request. */
function useBound<TIn extends FormValues, TOut>(form: AppForm<TIn, TOut>, name: string) {
  const { control, onScreen, autosave } = form._kit;
  const { field, fieldState } = useController({ control, name: name as FieldPath<TIn> });

  useEffect(() => {
    onScreen.add(name);
    return () => {
      onScreen.delete(name);
    };
  }, [onScreen, name]);

  // A form that saves by itself never locks its fields: the user keeps typing while it saves.
  return { field, error: fieldState.error?.message, busy: form.isSubmitting && !autosave };
}

/**
 * For a control with no ref to a focusable element: lets the form focus it, when it is the first invalid field,
 * through an element found inside the form.
 */
function useFocusBy<TIn extends FormValues, TOut>(
  form: AppForm<TIn, TOut>,
  ref: (instance: Focusable | null) => void,
  selector: string,
) {
  const { element } = form._kit;
  // `ref` is left out of the dependencies: the field's ref callback changes on every render.
  useEffect(() => {
    ref({ focus: () => element.current?.querySelector<HTMLElement>(selector)?.focus() });
  }, [element, selector]);
}

const byName = (name: string) => `[name="${CSS.escape(name)}"]`;

export type FormInputProps<TIn extends FormValues, TOut> = Bound<TIn, TOut, string | null | undefined> &
  Omit<InputProps, Owned>;

export function FormInput<TIn extends FormValues, TOut>({ form, name, disabled, ...props }: FormInputProps<TIn, TOut>) {
  const { field, error, busy } = useBound(form, name);
  return (
    <Input
      {...props}
      ref={field.ref}
      name={field.name}
      value={field.value ?? ""}
      onChange={field.onChange}
      onBlur={field.onBlur}
      disabled={disabled || busy}
      error={error ?? props.error}
    />
  );
}

export type FormTextAreaProps<TIn extends FormValues, TOut> = Bound<TIn, TOut, string | null | undefined> &
  Omit<TextAreaProps, Owned>;

export function FormTextArea<TIn extends FormValues, TOut>({
  form,
  name,
  disabled,
  ...props
}: FormTextAreaProps<TIn, TOut>) {
  const { field, error, busy } = useBound(form, name);
  return (
    <TextArea
      {...props}
      ref={field.ref}
      name={field.name}
      value={field.value ?? ""}
      onChange={field.onChange}
      onBlur={field.onBlur}
      disabled={disabled || busy}
      error={error ?? props.error}
    />
  );
}

export type FormNumberInputProps<TIn extends FormValues, TOut> = Bound<TIn, TOut, number | null | undefined> &
  Omit<NumberInputProps, Owned>;

export function FormNumberInput<TIn extends FormValues, TOut>({
  form,
  name,
  disabled,
  ...props
}: FormNumberInputProps<TIn, TOut>) {
  const { field, error, busy } = useBound(form, name);
  return (
    <NumberInput
      {...props}
      ref={field.ref}
      name={field.name}
      value={field.value ?? null}
      onValueChange={field.onChange}
      onBlur={field.onBlur}
      disabled={disabled || busy}
      error={error ?? props.error}
    />
  );
}

type SelectProps = ComponentProps<typeof Select>;

export type FormSelectProps<TIn extends FormValues, TOut> = {
  form: AppForm<TIn, TOut>;
  name: FieldName<TIn>;
} & Omit<SelectProps, Owned | "label" | "description" | "error" | "invalid" | "ref"> &
  Pick<FieldChromeProps, "label" | "description" | "info" | "hint" | "layout">;

export function FormSelect<TIn extends FormValues, TOut>({
  form,
  name,
  disabled,
  label,
  description,
  info,
  hint,
  layout,
  required,
  ...props
}: FormSelectProps<TIn, TOut>) {
  const { field, error, busy } = useBound(form, name);
  useFocusBy(form, field.ref, `[data-name="${CSS.escape(name)}"]`);
  const ownId = useId();
  const id = props.triggerProps?.id ?? ownId;
  const described = [description && `${id}-description`, (error || hint) && `${id}-message`].filter(Boolean).join(" ");
  // Select's props are generic over its options; the bound field passes them through untouched.
  const select = {
    ...props,
    // The label and the messages of the Field point at the trigger button.
    triggerProps: {
      ...props.triggerProps,
      id,
      "aria-describedby": props.triggerProps?.["aria-describedby"] ?? (described || undefined),
    },
    name: field.name,
    value: field.value ?? null,
    onChange: (value: unknown) => field.onChange(value),
    onBlur: field.onBlur,
    disabled: disabled || busy,
    invalid: Boolean(error),
  } as SelectProps;
  return (
    <Field
      id={id}
      label={label}
      description={description}
      info={info}
      hint={hint}
      layout={layout}
      required={required}
      error={error}
      wired
    >
      <Select {...select} />
    </Field>
  );
}

type ToggleProps = ComponentProps<typeof Toggle>;

export type FormToggleProps<TIn extends FormValues, TOut> = Bound<TIn, TOut, boolean | null | undefined> &
  Omit<ToggleProps, Owned | "ref">;

export function FormToggle<TIn extends FormValues, TOut>({
  form,
  name,
  disabled,
  ...props
}: FormToggleProps<TIn, TOut>) {
  const { field, error, busy } = useBound(form, name);
  // A given id stays: settings pages and the command palette link to it.
  const ownId = useId();
  const id = props.id ?? ownId;
  return (
    <Field id={id} error={error} wired>
      <Toggle
        {...props}
        id={id}
        ref={field.ref as Ref<HTMLInputElement>}
        name={field.name}
        checked={Boolean(field.value)}
        onChange={(event) => field.onChange(event.target.checked)}
        onBlur={field.onBlur}
        disabled={disabled || busy}
        invalid={Boolean(error)}
        aria-describedby={error ? `${id}-message` : undefined}
      />
    </Field>
  );
}

export type FormCheckboxProps<TIn extends FormValues, TOut> = Bound<TIn, TOut, boolean | null | undefined> &
  Omit<CheckboxProps, Owned>;

export function FormCheckbox<TIn extends FormValues, TOut>({
  form,
  name,
  disabled,
  ...props
}: FormCheckboxProps<TIn, TOut>) {
  const { field, error, busy } = useBound(form, name);
  const ownId = useId();
  const id = props.id ?? ownId;
  return (
    <Field id={id} error={error} wired>
      <Checkbox
        {...props}
        id={id}
        ref={field.ref}
        name={field.name}
        checked={Boolean(field.value)}
        onChange={(event) => field.onChange(event.target.checked)}
        onBlur={field.onBlur}
        disabled={disabled || busy}
        invalid={Boolean(error)}
        aria-describedby={error ? `${id}-message` : undefined}
      />
    </Field>
  );
}

export type FormCheckboxGroupProps<TIn extends FormValues, TOut> = Bound<TIn, TOut, string[] | null | undefined> &
  Omit<CheckboxGroupProps, Owned>;

export function FormCheckboxGroup<TIn extends FormValues, TOut>({
  form,
  name,
  disabled,
  ...props
}: FormCheckboxGroupProps<TIn, TOut>) {
  const { field, error, busy } = useBound(form, name);
  useFocusBy(form, field.ref, byName(name));
  return (
    <CheckboxGroup
      {...props}
      name={field.name}
      value={field.value ?? []}
      onValueChange={field.onChange}
      disabled={disabled || busy}
      error={error ?? props.error}
    />
  );
}

export type FormRadioGroupProps<TIn extends FormValues, TOut> = Bound<TIn, TOut, string | null | undefined> &
  Omit<RadioGroupProps, Owned>;

export function FormRadioGroup<TIn extends FormValues, TOut>({
  form,
  name,
  disabled,
  ...props
}: FormRadioGroupProps<TIn, TOut>) {
  const { field, error, busy } = useBound(form, name);
  useFocusBy(form, field.ref, byName(name));
  return (
    <RadioGroup
      {...props}
      name={field.name}
      value={field.value ?? ""}
      onValueChange={field.onChange}
      disabled={disabled || busy}
      error={error ?? props.error}
    />
  );
}

/** What `FormControl` hands to the control it binds. */
export type BoundControl<V> = {
  id: string;
  name: string;
  value: V;
  onChange: (value: V) => void;
  onBlur: () => void;
  /** Give it to the element that should take focus when this field is the first invalid one. */
  ref: (instance: Focusable | null) => void;
  invalid: boolean;
  disabled: boolean;
  "aria-describedby": string | undefined;
};

export type FormControlProps<TIn extends FormValues, TOut, N extends FieldName<TIn>> = {
  form: AppForm<TIn, TOut>;
  name: N;
  className?: string;
  children: (field: BoundControl<FieldValue<TIn, N>>) => ReactElement;
} & FieldChromeProps;

/**
 * Binds any control that has no wrapper of its own (a tag picker, a date, a tree, a code editor).
 * Draws the label, description and error around it, and hands it the value and the handlers.
 */
export function FormControl<TIn extends FormValues, TOut, N extends FieldName<TIn>>({
  form,
  name,
  className,
  children,
  ...chrome
}: FormControlProps<TIn, TOut, N>) {
  const { field, error, busy } = useBound(form, name);
  const id = useId();
  const described = [chrome.description && `${id}-description`, (error || chrome.hint) && `${id}-message`]
    .filter(Boolean)
    .join(" ");

  return (
    <Field {...chrome} id={id} error={error ?? chrome.error} className={className} wired>
      {children({
        id,
        name: field.name,
        value: field.value as FieldValue<TIn, N>,
        onChange: field.onChange,
        onBlur: field.onBlur,
        ref: field.ref,
        invalid: Boolean(error),
        disabled: busy,
        "aria-describedby": described || undefined,
      })}
    </Field>
  );
}
