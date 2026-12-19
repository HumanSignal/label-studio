import {
  createContext,
  type FormHTMLAttributes,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { ClipboardTextIcon, InfoIcon, WarningIcon } from "@humansignal/icons";
import { Button, Message, ModalWindow, type ModalWindowProps, Tooltip, Typography } from "@humansignal/ui";
import sanitizeHtml from "sanitize-html";
import styles from "./form.module.css";
import { LeaveGuard } from "./leave-guard";
import type { AppForm, FormValues } from "./use-app-form";

// The parts of a form that read it from context are not generic, so the context holds it untyped.
type AnyForm = AppForm<FormValues, unknown>;
const FormContext = createContext<AnyForm | null>(null);
// The id of the form element, for actions rendered outside it (a modal's footer).
const FormIdContext = createContext<string | null>(null);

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
      // `data-form-unbound` marks a name kept on purpose outside the form data (a hook test automation reads).
      if (!name || onScreen.has(name) || warned.current.has(name) || input.hasAttribute("data-form-unbound")) continue;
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
        onSubmit={form._kit.saveFromButton}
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

type FormActionsBaseProps = {
  /** Other buttons, at the left of Save: Cancel, Delete. */
  children?: ReactNode;
  /** Content at the far left of the bar: a summary or another control. */
  start?: ReactNode;
  saveLabel?: string;
  /**
   * Save sends the values even when nothing changed: for a form that creates something from its defaults, runs an
   * action, or keeps changes outside its fields. Otherwise Save with nothing changed sends nothing and a toast says so.
   */
  allowUnchanged?: boolean;
  className?: string;
  "data-testid"?: string;
  /** `negative` for a Save that destroys or removes something (Reset, Remove Seats). */
  tone?: "primary" | "negative";
  /** An accessible name for Save that differs from its label (a locator test automation reads). */
  "aria-label"?: string;
};

/** A disabled Save always says why, in a tooltip. */
type FormActionsDisabledProps =
  | { disabled?: false; disabledReason?: never }
  | { disabled: boolean; disabledReason: string };

export type FormActionsProps = FormActionsBaseProps & FormActionsDisabledProps;

/**
 * The actions bar. Save is enabled whether or not anything changed: clicking it with invalid or missing values
 * shows the errors on the fields, and with nothing changed it sends nothing and toasts "No changes to save" (see
 * `allowUnchanged`). It waits while it saves, then shows Saved for a moment. A failed save leaves it as it was: the errors say why. A form that must
 * disable Save passes `disabled` with a `disabledReason`.
 */
export function FormActions({
  children,
  start,
  saveLabel = "Save",
  allowUnchanged = false,
  disabled = false,
  disabledReason,
  className,
  "data-testid": testId,
  "aria-label": ariaLabel,
  tone = "primary",
}: FormActionsProps) {
  const form = useFormContext("FormActions");
  const formId = useContext(FormIdContext);
  const { status } = form;
  const unchanged = form._kit.allowUnchanged;
  unchanged.current = allowUnchanged;
  // A form whose Save is gone (a step without one) sends what it is asked to send.
  useEffect(() => {
    unchanged.current = allowUnchanged;
    return () => {
      unchanged.current = true;
    };
  }, [unchanged, allowUnchanged]);
  // Outside the form element Save names the form, and submits it itself where `form=` is not followed.
  const outside = formId
    ? {
        form: formId,
        onClick: (event: { preventDefault: () => void }) => {
          event.preventDefault();
          void form._kit.saveFromButton();
        },
      }
    : {};

  return (
    <div className={`flex items-center justify-between gap-base ${className ?? ""}`}>
      <div className="min-w-0 flex-1">{start}</div>
      <div className="flex shrink-0 items-center gap-tight">
        {children}
        <Button
          type="submit"
          className="min-w-[120px]"
          variant={status === "saved" ? "positive" : tone}
          waiting={status === "saving"}
          waitingClickable={false}
          disabled={disabled || status === "saving"}
          tooltip={disabled ? disabledReason : undefined}
          data-testid={testId}
          aria-label={ariaLabel}
          {...outside}
        >
          {status === "saving" ? "Saving..." : status === "saved" ? "Saved" : saveLabel}
        </Button>
      </div>
    </div>
  );
}

export type FormModalProps<TIn extends FormValues, TOut> = Omit<
  ModalWindowProps,
  "children" | "footer" | "footerMeta"
> & {
  form: AppForm<TIn, TOut>;
  children: ReactNode;
  /** The modal's footer: `FormActions`, with Cancel and other buttons as its children. */
  actions: ReactNode;
  gap?: FormGap;
  formClassName?: string;
  /** Body content above the form, outside the form element: its buttons never submit the form. */
  before?: ReactNode;
};

/** A form in a `ModalWindow`: the fields in the body, `actions` in the footer, Save still submits and carries the state. */
export function FormModal<TIn extends FormValues, TOut>({
  form,
  children,
  actions,
  gap,
  formClassName,
  before,
  ...modal
}: FormModalProps<TIn, TOut>) {
  const id = useId();
  const body = (
    <Form form={form} id={id} gap={gap} className={formClassName}>
      {children}
    </Form>
  );
  return (
    <FormContext.Provider value={form as unknown as AnyForm}>
      <FormIdContext.Provider value={id}>
        <ModalWindow {...modal} footer={actions}>
          {before == null ? (
            body
          ) : (
            <div className="flex flex-col gap-widest">
              {before}
              {body}
            </div>
          )}
        </ModalWindow>
      </FormIdContext.Provider>
    </FormContext.Provider>
  );
}

/**
 * How many times a dialog has opened, 0 before the first. As the `key` of the component that owns the form, it gives
 * each opening a fresh form while the closing one stays mounted for its animation.
 */
export function useOpenCount(open: boolean) {
  const [count, setCount] = useState(open ? 1 : 0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setCount(count + 1);
  }
  return count;
}

export type FormSectionProps = {
  title: ReactNode;
  description?: ReactNode;
  /** Controls at the top right of the header. */
  headerActions?: ReactNode;
  /** A line under the header that sums up what the section is set to. */
  summary?: ReactNode;
  /** More help, behind an info icon after the title, like a field's `info`. */
  info?: ReactNode;
  /** A group inside another section: a smaller header. */
  nested?: boolean;
  children: ReactNode;
  id?: string;
  className?: string;
};

/**
 * A titled group of fields inside a form. A form has no title of its own: the page, the card or the modal that
 * holds it gives the title, and a section's title is always smaller than that one. Layout only: it works inside a
 * Form or around one.
 */
export function FormSection({
  title,
  description,
  headerActions,
  summary,
  info,
  nested = false,
  children,
  id,
  className,
}: FormSectionProps) {
  return (
    <section id={id} className={`${styles.section} ${nested ? styles.nested : styles.stack} ${className ?? ""}`}>
      <div className="flex items-start justify-between gap-base">
        <div className="flex min-w-0 flex-1 flex-col gap-tighter">
          <Typography variant="title" size={nested ? "small" : "medium"}>
            {title}
            {info && (
              <Tooltip title={info}>
                <span className={styles.info} role="img" aria-label="More information">
                  <InfoIcon size={16} />
                </span>
              </Tooltip>
            )}
          </Typography>
          {description && (
            <Typography variant="body" className="text-neutral-content-subtler">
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

/** Fields that only apply while the toggle above them is on: a column at the form's gap, under the toggle's text. */
export const formDependent = styles.dependent;

export type FormSummaryProps = {
  children: ReactNode;
  /** `warning` when the sentence is about something that will not work as set up. */
  tone?: "info" | "warning";
  /** Another icon than the tone's own, at the same size. */
  icon?: ReactNode;
  "data-testid"?: string;
  /** A test id for the sentence alone. */
  textTestId?: string;
};

/** The sentence at the start of the actions bar that says what the section is set to. Goes in `FormActions start`. */
export function FormSummary({ children, tone = "info", icon, "data-testid": testId, textTestId }: FormSummaryProps) {
  const Icon = tone === "warning" ? WarningIcon : ClipboardTextIcon;
  return (
    <div className="flex items-start gap-tight" data-testid={testId}>
      <span className={tone === "warning" ? styles["summary-warning"] : styles["summary-primary"]}>
        {icon ?? <Icon size={18} weight="bold" />}
      </span>
      <Typography variant="body" size="small" className="text-neutral-content-subtler" data-testid={textTestId}>
        {children}
      </Typography>
    </div>
  );
}

/** A cell for a control with no label of its own (a toggle) beside a labelled field: it lines up with that field's control. */
export const formControlCell = styles.controlCell;
