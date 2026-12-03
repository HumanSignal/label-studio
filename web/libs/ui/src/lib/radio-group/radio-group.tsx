import clsx from "clsx";
import {
  type ChangeEvent,
  createContext,
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  useContext,
  useId,
  useState,
} from "react";
import { InfoIcon } from "@humansignal/icons";
import { Field, type FieldChromeProps } from "../field/field";
import { Tooltip } from "../Tooltip/Tooltip";
import styles from "./radio-group.module.css";

type RadioGroupContextValue = {
  name: string;
  value: string | undefined;
  disabled: boolean;
  invalid: boolean;
  variant: "list" | "card";
  select: (value: string, event: ChangeEvent<HTMLInputElement>) => void;
};

const RadioGroupContext = createContext<RadioGroupContextValue | null>(null);

export interface RadioGroupProps extends Omit<FieldChromeProps, "layout"> {
  /** Shared by the radios; generated when omitted. */
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** `list`: radios with a label and description. `card`: each option is a bordered card in a wrapping grid, icon on top, no radio dot. */
  variant?: "list" | "card";
  orientation?: "vertical" | "horizontal";
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  /** Names the group when there is no visible label. */
  "aria-label"?: string;
  /** Names the group from another element (a question title) when there is no visible label. */
  "aria-labelledby"?: string;
  /** Points at help or an error message rendered outside the group, when there is no visible label. */
  "aria-describedby"?: string;
  /** Marks the group as needing an answer, when there is no visible label to carry `required`. */
  "aria-required"?: boolean;
  children: ReactNode;
}

/**
 * One choice among several described options. Renders native radios in a fieldset, so the browser
 * gives the group one tab stop, arrow-key navigation and its name for screen readers.
 */
export const RadioGroup = ({
  name,
  value,
  defaultValue,
  onValueChange,
  variant = "list",
  orientation = "vertical",
  disabled = false,
  invalid = false,
  className,
  children,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-required": ariaRequired,
  label,
  description,
  info,
  required,
  hint,
  error,
}: RadioGroupProps) => {
  const generated = useId();
  const [inner, setInner] = useState(defaultValue);
  const current = value !== undefined ? value : inner;

  const context: RadioGroupContextValue = {
    name: name ?? `radio-${generated}`,
    value: current,
    disabled,
    invalid: invalid || Boolean(error),
    variant,
    select: (next) => {
      if (value === undefined) setInner(next);
      onValueChange?.(next);
    },
  };

  const options = (
    <div
      className={clsx(styles.options, className)}
      data-orientation={orientation}
      data-variant={variant}
      role={label ? undefined : "radiogroup"}
      aria-label={label || ariaLabelledBy ? undefined : ariaLabel}
      aria-labelledby={label ? undefined : ariaLabelledBy}
      aria-describedby={label ? undefined : ariaDescribedBy}
      aria-required={!label && ariaRequired ? true : undefined}
      aria-invalid={!label && context.invalid ? true : undefined}
    >
      {children}
    </div>
  );

  return (
    <RadioGroupContext.Provider value={context}>
      {label || description || hint || error ? (
        <Field group label={label} description={description} info={info} required={required} hint={hint} error={error}>
          {options}
        </Field>
      ) : (
        options
      )}
    </RadioGroupContext.Provider>
  );
};

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "name"> {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  /** More help, behind an info icon next to the label, like a field's `info`. */
  info?: ReactNode;
  /** Card variant only: an icon above the title. */
  icon?: ReactNode;
}

/** One option of a RadioGroup. */
export const Radio = forwardRef<HTMLInputElement, RadioProps>(
  ({ value, label, description, info, icon, disabled, className, onChange, ...props }, ref) => {
    const group = useContext(RadioGroupContext);
    if (!group) throw new Error("Radio must be rendered inside a RadioGroup");
    const isDisabled = disabled || group.disabled;
    const checked = group.value === value;

    return (
      <label
        className={clsx(styles.option, className)}
        data-variant={group.variant}
        data-checked={checked || undefined}
        data-disabled={isDisabled || undefined}
        data-invalid={group.invalid || undefined}
      >
        <input
          {...props}
          ref={ref}
          type="radio"
          className={styles.radio}
          name={group.name}
          value={value}
          checked={checked}
          disabled={isDisabled}
          aria-invalid={group.invalid || undefined}
          onChange={(event) => {
            group.select(value, event);
            onChange?.(event);
          }}
        />
        {group.variant === "card" && icon && <span className={styles.icon}>{icon}</span>}
        <span className={styles.text}>
          <span className={styles.label}>
            {label}
            {info && (
              <Tooltip title={info}>
                <span className={styles.info} role="img" aria-label="More information">
                  <InfoIcon size={14} />
                </span>
              </Tooltip>
            )}
          </span>
          {description && <span className={styles.description}>{description}</span>}
        </span>
      </label>
    );
  },
);

Radio.displayName = "Radio";
