import { SAVED_SECRET_MASK } from "./saved-secret-mask";
import { type ControlSize, controlIconWeight } from "../../ds-manifest/control-sizes";
import { CheckIcon, CopyIcon, EyeIcon, EyeSlashIcon, XIcon } from "@humansignal/icons";
import { useCopyText } from "@humansignal/core";
import clsx from "clsx";
import {
  type ChangeEvent,
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Button } from "../button/button";
import { type FieldChromeProps, fieldIds, hasFieldChrome, withField } from "../field/field";
import styles from "./input.module.css";
import { useFieldFocus } from "./use-field-focus";

export type InputSize = ControlSize;

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size">, FieldChromeProps {
  size?: ControlSize;
  /** Draws the error state and sets `aria-invalid`. The message itself is rendered next to the field. */
  invalid?: boolean;
  /** Content before the text: an icon, or fixed text such as `https://`. */
  leading?: ReactNode;
  /** Content after the text: an icon, or a unit such as `%`. */
  trailing?: ReactNode;
  /** Shows a button that empties the field. It fires `onChange` with an empty value. */
  clearable?: boolean;
  /** With `type="password"`, shows a button that reveals the value. */
  revealable?: boolean;
  /**
   * With `revealable`, runs before the value is shown, for a value fetched only when asked for (a token behind an
   * identity check). The button waits while it runs, and the value stays hidden when it resolves `false`.
   */
  onReveal?: () => Promise<boolean> | boolean;
  /** Shows a button that copies the value, for read-only values such as URLs and ids. */
  copyable?: boolean;
  /**
   * For a secret the API never sends back (a password, a token) when one is stored. The field shows it as a saved,
   * read-only value with a Change button; Change opens an empty field, and Cancel goes back to the saved one. The
   * form's value stays empty until something is typed, so the stored secret is kept.
   */
  storedSecret?: boolean;
  /** Class for the field's frame. `className` goes to the native input. */
  wrapperClassName?: string;
}

const setNativeValue = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

/**
 * Single-line text entry. Every native input prop passes through and the ref points at the native
 * `<input>`, so a form can register it directly. It holds no label, message or form logic.
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      size = "medium",
      invalid = false,
      leading,
      trailing,
      clearable = false,
      revealable = false,
      onReveal,
      copyable = false,
      storedSecret = false,
      wrapperClassName,
      className,
      label,
      description,
      info,
      hint,
      error,
      layout,
      controlSize,
      type = "text",
      disabled,
      readOnly,
      onChange,
      onFocus,
      onBlur,
      ...props
    },
    forwardedRef,
  ) => {
    const inputRef = useRef<HTMLInputElement>(null);
    useImperativeHandle(forwardedRef, () => inputRef.current as HTMLInputElement);

    const controlled = props.value !== undefined;
    const [uncontrolledEmpty, setUncontrolledEmpty] = useState(
      props.defaultValue === undefined || String(props.defaultValue) === "",
    );
    const empty = controlled ? String(props.value ?? "") === "" : uncontrolledEmpty;

    const [revealed, setRevealed] = useState(false);
    const [revealing, setRevealing] = useState(false);
    const toggleReveal = async () => {
      if (revealed || !onReveal) {
        setRevealed(!revealed);
        return;
      }
      setRevealing(true);
      try {
        if (await onReveal()) setRevealed(true);
      } finally {
        setRevealing(false);
      }
    };
    const [copy, copied] = useCopyText();
    const { focusVisible, handlers } = useFieldFocus<HTMLInputElement>(onFocus, onBlur);

    const handleChange = useCallback(
      (event: ChangeEvent<HTMLInputElement>) => {
        if (!controlled) setUncontrolledEmpty(event.target.value === "");
        onChange?.(event);
      },
      [controlled, onChange],
    );

    const clear = () => {
      const input = inputRef.current;
      if (!input) return;
      setNativeValue(input, "");
      input.focus();
    };

    const isInvalid = invalid || Boolean(error);
    const generatedId = useId();
    const controlId = props.id ?? `field-${generatedId}`;
    // A stored secret starts saved; Change opens the field to type a new one. A field mounted again with a typed
    // replacement (a wizard step left and reopened) stays open, so the value that will be sent is the one shown.
    const [replacing, setReplacing] = useState(() => storedSecret && !empty);
    const saved = storedSecret && !replacing;
    const focusAfterChange = useRef(false);
    useEffect(() => {
      if (!replacing || !focusAfterChange.current) return;
      focusAfterChange.current = false;
      const input = inputRef.current;
      input?.focus();
    }, [replacing, controlled]);
    // Back to saved once the field is empty again and the user is elsewhere: a save that went through, a reset.
    useEffect(() => {
      if (replacing && empty && document.activeElement !== inputRef.current) setReplacing(false);
    }, [replacing, empty]);
    const startReplacing = () => {
      focusAfterChange.current = true;
      setReplacing(true);
    };
    const cancelReplacing = () => {
      const input = inputRef.current;
      if (input && input.value !== "") setNativeValue(input, "");
      setReplacing(false);
    };

    const chrome = { label, description, info, hint, error, layout, controlSize };
    const wiring = hasFieldChrome(chrome) ? fieldIds(chrome, controlId) : {};
    const editable = !disabled && !readOnly;
    const showClear = clearable && editable && !empty;
    const isPassword = type === "password";

    return withField(
      { ...chrome, required: props.required, id: controlId },
      <div
        className={clsx(styles.field, wrapperClassName)}
        data-size={size}
        data-invalid={isInvalid || undefined}
        data-disabled={disabled || undefined}
        data-readonly={readOnly || saved || undefined}
        data-saved={saved || undefined}
        data-focus-visible={focusVisible || undefined}
        onPointerDown={handlers.onPointerDown}
      >
        {leading && <span className={styles.affix}>{leading}</span>}
        {saved ? (
          // A saved secret is shown, not edited: no input at all, so no browser can focus it or put a caret in it.
          // biome-ignore lint/a11y/useFocusableInteractive: like a disabled input, it is read but takes no focus
          <span
            id={controlId}
            {...wiring}
            role="textbox"
            aria-readonly="true"
            aria-disabled="true"
            aria-roledescription="saved secret"
            aria-label={typeof label === "string" ? label : props["aria-label"]}
            data-testid={(props as Record<string, unknown>)["data-testid"] as string | undefined}
            className={clsx(styles.input, styles.savedSecret, className)}
          >
            {SAVED_SECRET_MASK}
          </span>
        ) : (
          <input
            {...props}
            {...wiring}
            ref={inputRef}
            type={isPassword && revealed ? "text" : type}
            disabled={disabled}
            readOnly={readOnly}
            aria-invalid={isInvalid || undefined}
            className={clsx(styles.input, className)}
            onChange={handleChange}
            onFocus={handlers.onFocus}
            onBlur={(event) => {
              handlers.onBlur(event);
              // Change, then nothing typed: leaving the field puts the saved secret back.
              if (
                replacing &&
                event.target.value === "" &&
                !event.currentTarget.parentElement?.contains(event.relatedTarget as Node)
              )
                setReplacing(false);
            }}
          />
        )}
        {storedSecret && !disabled && !readOnly && (
          <Button
            type="button"
            look="ghost"
            variant="primary"
            size="smaller"
            className={styles.textAction}
            onClick={saved ? startReplacing : cancelReplacing}
            data-testid={saved ? "stored-secret-change" : "stored-secret-cancel"}
          >
            {saved ? "Change" : "Cancel"}
          </Button>
        )}
        {showClear && !saved && (
          <Button
            type="button"
            look="ghost"
            variant="neutral"
            size="smaller"
            className={styles.action}
            aria-label="Clear"
            icon={<XIcon weight={controlIconWeight(size)} />}
            onClick={clear}
          />
        )}
        {isPassword && revealable && !saved && (
          <Button
            type="button"
            look="ghost"
            variant="neutral"
            size="smaller"
            className={styles.action}
            aria-label={revealed ? "Hide password" : "Show password"}
            aria-pressed={revealed}
            icon={
              revealed ? (
                <EyeSlashIcon weight={controlIconWeight(size)} />
              ) : (
                <EyeIcon weight={controlIconWeight(size)} />
              )
            }
            onClick={toggleReveal}
            waiting={revealing}
            disabled={disabled}
          />
        )}
        {copyable && !saved && (
          <Button
            type="button"
            look="ghost"
            variant="neutral"
            size="smaller"
            className={styles.action}
            aria-label={copied ? "Copied" : "Copy"}
            icon={
              copied ? <CheckIcon weight={controlIconWeight(size)} /> : <CopyIcon weight={controlIconWeight(size)} />
            }
            onClick={() => copy(inputRef.current?.value ?? "")}
          />
        )}
        {trailing && <span className={styles.affix}>{trailing}</span>}
      </div>,
    );
  },
);

Input.displayName = "Input";
