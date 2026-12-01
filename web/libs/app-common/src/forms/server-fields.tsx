import { type ReactNode, useEffect, useRef } from "react";
import { Message } from "@humansignal/ui";
import { FormCheckbox, FormInput, FormNumberInput, FormSelect, FormToggle } from "./fields";
import { type AppForm, type FormValues, useFormValue } from "./use-app-form";

/** One field as the API describes it. The same JSON the old form builders read. */
export type ServerField = {
  name: string;
  /** `select`, `counter`, `number`, `toggle`, `checkbox`, `message`, or an input type (`text`, `password`). */
  type?: string;
  label?: ReactNode;
  description?: ReactNode;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  options?: unknown[];
  min?: number;
  max?: number;
  step?: number;
  /** Changing this field changes which fields the form has: the form asks for them again. */
  trigger_form_update?: boolean;
  [prop: string]: unknown;
};

export type ServerFieldGroup = {
  columnCount?: number;
  fields?: (ServerField | null)[];
  columns?: { width?: string; fields: (ServerField | null)[] }[];
};

/**
 * The names of the described fields. A form that edits a record with more keys than it shows sends
 * only these: `prepareData: (data) => pick(data, serverFieldNames(groups))`.
 */
export function serverFieldNames(groups: ServerFieldGroup[]): string[] {
  return serverFieldList(groups).map((field) => field.name);
}

/** The described fields that hold a value, in order. */
export function serverFieldList(groups: ServerFieldGroup[]): ServerField[] {
  return groups
    .flatMap((group) => [...(group.fields ?? []), ...(group.columns ?? []).flatMap((column) => column.fields)])
    .filter((field): field is ServerField => Boolean(field?.name) && field?.type !== "message");
}

// Server-described forms have no static shape: their fields are bound by plain names.
type LooseForm = AppForm<Record<string, never>, unknown>;

export type ServerFieldsProps<TIn extends FormValues, TOut> = {
  form: AppForm<TIn, TOut>;
  groups: ServerFieldGroup[];
  /** Called when a field marked `trigger_form_update` changes. Fetch the groups again here. */
  onFieldsChange?: (field: ServerField) => void;
  className?: string;
};

function Refetch({ form, field, onChange }: { form: LooseForm; field: ServerField; onChange: () => void }) {
  const value = useFormValue(form, field.name as never);
  const first = useRef(true);
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => {
    if (first.current) first.current = false;
    else latest.current();
  }, [value]);
  return null;
}

function ServerControl({ form, field }: { form: LooseForm; field: ServerField }) {
  const { type, trigger_form_update, name, ...rest } = field;
  const bound = { form, name: name as never, ...rest };
  switch (type) {
    case "select":
      return <FormSelect {...(bound as never as Parameters<typeof FormSelect>[0])} />;
    case "counter":
    case "number":
      return <FormNumberInput {...bound} />;
    case "toggle":
      return <FormToggle {...(bound as never as Parameters<typeof FormToggle>[0])} />;
    case "checkbox":
      return <FormCheckbox {...(bound as never as Parameters<typeof FormCheckbox>[0])} />;
    case "message":
      return <Message {...(rest as unknown as Parameters<typeof Message>[0])} />;
    default:
      return <FormInput {...bound} type={type} />;
  }
}

/** Renders the fields a server response describes, bound to the form. */
export function ServerFields<TIn extends FormValues, TOut>({
  form: typedForm,
  groups,
  onFieldsChange,
  className,
}: ServerFieldsProps<TIn, TOut>) {
  const form = typedForm as unknown as LooseForm;
  const render = (fields: (ServerField | null)[]) =>
    fields.map((field, index) =>
      field ? (
        <div key={field.name ?? index} className="min-w-0">
          <ServerControl form={form} field={field} />
          {field.trigger_form_update && onFieldsChange && (
            <Refetch form={form} field={field} onChange={() => onFieldsChange(field)} />
          )}
        </div>
      ) : (
        <div key={`spacer-${index}`} />
      ),
    );

  return (
    <div className={`flex flex-col gap-base ${className ?? ""}`}>
      {groups.map(({ columnCount, fields, columns }, index) =>
        columns ? (
          <div key={index} className="flex gap-base">
            {columns.map((column, at) => (
              <div key={at} className="flex min-w-0 flex-col gap-base" style={{ width: column.width }}>
                {render(column.fields)}
              </div>
            ))}
          </div>
        ) : (
          <div
            key={index}
            className="grid gap-base"
            style={{ gridTemplateColumns: `repeat(${columnCount ?? 1}, minmax(0, 1fr))` }}
          >
            {render(fields ?? [])}
          </div>
        ),
      )}
    </div>
  );
}
