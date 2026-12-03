import { createContext, type FormHTMLAttributes, type ReactNode, useContext, useEffect, useRef } from "react";
import { Button, Message, Typography } from "@humansignal/ui";
import sanitizeHtml from "sanitize-html";
import styles from "./form.module.css";
import { LeaveGuard } from "./leave-guard";
import type { AppForm, FormValues } from "./use-app-form";

// The parts of a form that read it from context are not generic, so the context holds it untyped.
type AnyForm = AppForm<FormValues, unknown>;
const FormContext = createContext<AnyForm | null>(null);

function useFormContext(part: string): AnyForm {
  const form = useContext(FormContext);
  if (!form) throw new Error(`${part} must be rendered inside a Form.`);
  return form;
}

/** The space between a form's fields, as a spacing token. Every form uses the default unless it has a reason not to. */
export type FormGap = "tight" | "base" | "wide" | "wider";

type FormProps<TIn extends FormValues, TOut> = Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit"> & {
  form: AppForm<TIn, TOut>;
  children: ReactNode;
  /** Space between fields; sections and their fields use it too. */
  gap?: FormGap;
};

/** The form element. Submits through the form's own `submit`; browser validation is off, the schema validates. */
export function Form<TIn extends FormValues, TOut>({
  form,
  children,
  gap = "wide",
  className,
  ...rest
}: FormProps<TIn, TOut>) {
  const { element, onScreen, leaveGuard } = form._kit;
  const warned = useRef(new Set<string>());

  // A plain control with a `name` inside a form looks bound and is not: its value is never validated or sent.
  useEffect(() => {
    if (process.env.NODE_ENV === "production" || !element.current) return;
    const named = element.current.querySelectorAll<HTMLInputElement>("input[name], textarea[name], select[name]");
    for (const input of named) {
      const name = input.name;
      if (!name || onScreen.has(name) || warned.current.has(name)) continue;
      warned.current.add(name);
      console.warn(
        `[forms] The input "${name}" is inside a Form but is not bound to it, so its value is not validated or sent. ` +
          "Use a bound field (FormInput, FormControl, ...), or drop its name if it is not form data.",
      );
    }
  });

  return (
    <FormContext.Provider value={form as unknown as AnyForm}>
      <form
        noValidate
        {...rest}
        className={className ? `${styles.form} ${className}` : styles.form}
        data-gap={gap}
        ref={element}
        onSubmit={form.submit}
      >
        {children}
      </form>
      {leaveGuard && <LeaveGuard form={form as unknown as AnyForm} />}
    </FormContext.Provider>
  );
}

/**
 * The error of the last submit that belongs to no field on screen. A field shows its own error next to it,
 * so this renders nothing while every error has a field.
 */
export function FormMessage({ className }: { className?: string }) {
  const form = useFormContext("FormMessage");
  if (!form.formError) return null;
  return (
    <Message variant="negative" role="alert" className={className} data-testid="form-message">
      {/* A server message can carry a link ("Learn more"): sanitised like the global error dialog. */}
      <span dangerouslySetInnerHTML={{ __html: sanitizeHtml(form.formError) }} />
    </Message>
  );
}

export type FormActionsProps = {
  /** Other buttons, at the left of Save: Cancel, Delete. */
  children?: ReactNode;
  /** Content at the far left of the bar: a summary or another control. */
  start?: ReactNode;
  saveLabel?: string;
  /** Save stays enabled with nothing to save. For a form that creates something from its defaults. */
  allowUnchanged?: boolean;
  disabled?: boolean;
  className?: string;
  "data-testid"?: string;
};

/**
 * The actions bar. The Save button carries the state of the form: disabled with nothing to save,
 * waiting while it saves, then Saved for a moment. A failed save leaves it as it was: the errors say why.
 */
export function FormActions({
  children,
  start,
  saveLabel = "Save",
  allowUnchanged = false,
  disabled = false,
  className,
  "data-testid": testId,
}: FormActionsProps) {
  const form = useFormContext("FormActions");
  const { status } = form;
  const nothingToSave = !allowUnchanged && !form.isDirty && status === "idle";

  return (
    <div className={`flex items-center justify-between gap-base ${className ?? ""}`}>
      <div className="min-w-0 flex-1">{start}</div>
      <div className="flex shrink-0 items-center gap-tight">
        {children}
        <Button
          type="submit"
          className="min-w-[120px]"
          variant={status === "saved" ? "positive" : "primary"}
          waiting={status === "saving"}
          waitingClickable={false}
          disabled={disabled || nothingToSave || status === "saving"}
          data-testid={testId}
        >
          {status === "saving" ? "Saving..." : status === "saved" ? "Saved" : saveLabel}
        </Button>
      </div>
    </div>
  );
}

export type FormSectionProps = {
  title: ReactNode;
  description?: ReactNode;
  /** Controls at the top right of the header. */
  headerActions?: ReactNode;
  /** A line under the header that sums up what the section is set to. */
  summary?: ReactNode;
  /** A group of dependent settings inside another section: a smaller header. */
  nested?: boolean;
  children: ReactNode;
  id?: string;
  className?: string;
};

/** A titled group of fields. Layout only: it works inside a Form or around one. */
export function FormSection({
  title,
  description,
  headerActions,
  summary,
  nested = false,
  children,
  id,
  className,
}: FormSectionProps) {
  return (
    <section id={id} className={`${styles.section} ${nested ? styles.nested : styles.stack} ${className ?? ""}`}>
      <div className="flex items-start justify-between gap-base">
        <div className="flex min-w-0 flex-1 flex-col gap-tighter">
          <Typography variant={nested ? "title" : "headline"} size={nested ? "medium" : "small"}>
            {title}
          </Typography>
          {description && (
            <Typography variant="body" className={nested ? "text-neutral-content-subtler" : undefined}>
              {description}
            </Typography>
          )}
        </div>
        {headerActions && <div className="flex shrink-0 items-center gap-tight">{headerActions}</div>}
      </div>
      {summary && (
        <Typography variant="body" className="text-neutral-content-subtler">
          {summary}
        </Typography>
      )}
      {children}
    </section>
  );
}

/** A column of fields inside a form (a fieldset, a group) at the form's gap. */
export const formStack = styles.stack;

/** A cell for a control with no label of its own (a toggle) beside a labelled field: it lines up with that field's control. */
export const formControlCell = styles.controlCell;
