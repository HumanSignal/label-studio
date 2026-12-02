import { InfoIcon } from "@humansignal/icons";
import { forwardRef, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { Tooltip } from "../Tooltip/Tooltip";
import styles from "./toggle.module.css";

type ToggleProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange"> & {
  className?: string;
  label?: ReactNode;
  /** Attributes for the label element that wraps the switch and its text. */
  labelProps?: React.LabelHTMLAttributes<HTMLLabelElement>;
  description?: ReactNode;
  /** More help, behind an info icon next to the label, like a field's `info`. */
  info?: ReactNode;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** Draws the error state and sets `aria-invalid`. */
  invalid?: boolean;
  /**
   * With a label: `start` puts the toggle before the label (the default); `end` puts it at the right
   * edge, for narrow forms where it stays close to its label.
   */
  align?: "start" | "end";
  required?: boolean;
  style?: React.CSSProperties;
  disabled?: boolean;
  alwaysBlue?: boolean;
};

export const Toggle = forwardRef<HTMLInputElement, ToggleProps>(
  (
    {
      className,
      label,
      labelProps,
      description,
      info,
      checked,
      defaultChecked,
      onChange,
      required,
      style,
      alwaysBlue,
      invalid = false,
      align = "start",
      ...props
    },
    ref,
  ) => {
    const initialChecked = useMemo(() => defaultChecked ?? checked ?? false, [defaultChecked, checked]);
    const [isChecked, setIsChecked] = useState<boolean>(defaultChecked ?? checked ?? false);
    useEffect(() => {
      setIsChecked(initialChecked);
    }, [initialChecked]);

    const onChangeHandler = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => {
        if (typeof checked === "undefined") {
          setIsChecked(e.target.checked);
        }
        onChange?.(e);
      },
      [onChange, checked],
    );

    const formField = (
      <div
        className={clsx(
          styles.toggle,
          {
            [styles.toggle_disabled]: props.disabled,
            [styles.toggle_checked]: isChecked,
            [styles.toggle_alwaysBlue]: alwaysBlue,
            [styles.toggle_invalid]: invalid,
          },
          className,
        )}
        style={style}
      >
        <input
          {...props}
          ref={ref}
          className={clsx(styles.toggle__input)}
          type="checkbox"
          required={required}
          checked={isChecked}
          aria-invalid={invalid || undefined}
          onChange={onChangeHandler}
        />
        <span className={clsx(styles.toggle__indicator)} />
      </div>
    );

    if (!label) return formField;

    // The same label as Checkbox: the switch and its words in one clickable row, help under the words.
    const text = (
      <span className={styles.toggle__text}>
        <span className={styles.toggle__title}>
          {label}
          {info && (
            <Tooltip title={info}>
              <span className={styles.toggle__info} role="img" aria-label="More information">
                <InfoIcon size={14} />
              </span>
            </Tooltip>
          )}
        </span>
        {description && <span className={styles.toggle__description}>{description}</span>}
      </span>
    );
    return (
      <label
        {...labelProps}
        className={clsx(styles.toggle_label, align === "end" && styles.toggle_alignEnd, labelProps?.className)}
      >
        {align === "end" ? text : formField}
        {align === "end" ? formField : text}
      </label>
    );
  },
);
