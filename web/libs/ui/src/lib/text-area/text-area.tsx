import clsx from "clsx";
import {
  type ChangeEvent,
  forwardRef,
  type TextareaHTMLAttributes,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ControlSize } from "../../ds-manifest/control-sizes";
import { Button } from "../button/button";
import { type FieldChromeProps, fieldIds, hasFieldChrome, withField } from "../field/field";
import { SAVED_SECRET_MASK } from "../input/saved-secret-mask";
import { useFieldFocus } from "../input/use-field-focus";
import styles from "./text-area.module.css";

export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldChromeProps {
  /** Text size, padding and the height of one row; the height of the field itself comes from `rows`. */
  size?: ControlSize;
  /** Draws the error state and sets `aria-invalid`. The message itself is rendered next to the field. */
  invalid?: boolean;
  /** Grows with the content instead of scrolling, up to `maxHeight`. */
  autosize?: boolean;
  /** Largest height in px when `autosize` is on; past it the content scrolls. */
  maxHeight?: number;
  /** `vertical` lets the user drag the bottom edge; `none` fixes the size. */
  resize?: "vertical" | "none";
  /**
   * For a secret the API never sends back (a key file, a certificate) when one is stored. The field shows it as a
   * saved, read-only value with a Change button; Change opens an empty textarea, and Cancel goes back to the saved
   * one. The form's value stays empty until something is typed, so the stored secret is kept. Same as Input's.
   */
  storedSecret?: boolean;
  /** Class for the field's frame. `className` goes to the native textarea. */
  wrapperClassName?: string;
}

const setNativeValue = (textarea: HTMLTextAreaElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(textarea, value);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
};

/**
 * Multi-line text entry. Every native textarea prop passes through and the ref points at the native
 * `<textarea>`, so a form can register it directly. It holds no label, message or form logic.
 */
export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(
  (
    {
      size = "medium",
      invalid = false,
      autosize = false,
      maxHeight,
      resize = "vertical",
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
      rows = 3,
      disabled,
      readOnly,
      onChange,
      onFocus,
      onBlur,
      ...props
    },
    forwardedRef,
  ) => {
    const ref = useRef<HTMLTextAreaElement>(null);
    useImperativeHandle(forwardedRef, () => ref.current as HTMLTextAreaElement);
    const { focusVisible, handlers } = useFieldFocus<HTMLTextAreaElement>(onFocus, onBlur);

    const controlled = props.value !== undefined;
    const [uncontrolledEmpty, setUncontrolledEmpty] = useState(
      props.defaultValue === undefined || String(props.defaultValue) === "",
    );
    const empty = controlled ? String(props.value ?? "") === "" : uncontrolledEmpty;

    const fit = useCallback(() => {
      const textarea = ref.current;
      if (!autosize || !textarea) return;
      textarea.style.height = "auto";
      const height = maxHeight ? Math.min(textarea.scrollHeight, maxHeight) : textarea.scrollHeight;
      textarea.style.height = `${height}px`;
    }, [autosize, maxHeight]);

    useLayoutEffect(fit, [fit, props.value]);

    const handleChange = useCallback(
      (event: ChangeEvent<HTMLTextAreaElement>) => {
        fit();
        if (!controlled) setUncontrolledEmpty(event.target.value === "");
        onChange?.(event);
      },
      [fit, controlled, onChange],
    );

    // A stored secret starts saved; Change opens the field to type a new one. A field mounted again with a typed
    // replacement stays open, so the value that will be sent is the one shown.
    const [replacing, setReplacing] = useState(() => storedSecret && !empty);
    const saved = storedSecret && !replacing;
    const focusAfterChange = useRef(false);
    useEffect(() => {
      if (!replacing || !focusAfterChange.current) return;
      focusAfterChange.current = false;
      ref.current?.focus();
    }, [replacing]);
    // Back to saved once the field is empty again and the user is elsewhere: a save that went through, a reset.
    useEffect(() => {
      if (replacing && empty && document.activeElement !== ref.current) setReplacing(false);
    }, [replacing, empty]);
    const startReplacing = () => {
      focusAfterChange.current = true;
      setReplacing(true);
    };
    const cancelReplacing = () => {
      const textarea = ref.current;
      if (textarea && textarea.value !== "") setNativeValue(textarea, "");
      setReplacing(false);
    };

    const isInvalid = invalid || Boolean(error);
    const generatedId = useId();
    const controlId = props.id ?? `field-${generatedId}`;
    const chrome = { label, description, info, hint, error, layout, controlSize };
    const wiring = hasFieldChrome(chrome) ? fieldIds(chrome, controlId) : {};
    return withField(
      { ...chrome, required: props.required, id: controlId },
      <div
        className={clsx(styles.field, wrapperClassName)}
        data-size={size}
        data-resize={autosize || saved ? "none" : resize}
        data-invalid={isInvalid || undefined}
        data-disabled={disabled || undefined}
        data-readonly={readOnly || saved || undefined}
        data-saved={saved || undefined}
        data-focus-visible={focusVisible || undefined}
        onPointerDown={handlers.onPointerDown}
      >
        {saved ? (
          // A saved secret is shown, not edited: no textarea at all, so no browser can focus it or put a caret in it.
          // biome-ignore lint/a11y/useFocusableInteractive: like a disabled textarea, it is read but takes no focus
          <span
            id={controlId}
            {...wiring}
            role="textbox"
            aria-multiline="true"
            aria-readonly="true"
            aria-disabled="true"
            aria-roledescription="saved secret"
            aria-label={typeof label === "string" ? label : props["aria-label"]}
            data-testid={(props as Record<string, unknown>)["data-testid"] as string | undefined}
            className={clsx(styles.textarea, styles.savedSecret, className)}
          >
            {SAVED_SECRET_MASK}
          </span>
        ) : (
          <textarea
            {...props}
            {...wiring}
            ref={ref}
            rows={rows}
            disabled={disabled}
            readOnly={readOnly}
            aria-invalid={isInvalid || undefined}
            className={clsx(styles.textarea, className)}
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
      </div>,
    );
  },
);

TextArea.displayName = "TextArea";
