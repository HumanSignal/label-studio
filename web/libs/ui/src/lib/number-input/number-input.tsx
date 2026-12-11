import { CaretDownIcon, CaretUpIcon, MinusIcon, PlusIcon } from "@humansignal/icons";
import clsx from "clsx";
import { type FocusEvent, forwardRef, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { type ControlSize, controlIconWeight } from "../../ds-manifest/control-sizes";
import { Button } from "../button/button";
import { Input, type InputProps } from "../input/input";
import styles from "./number-input.module.css";

export interface NumberInputProps
  extends Omit<InputProps, "value" | "defaultValue" | "onChange" | "type" | "min" | "max" | "step" | "trailing"> {
  size?: ControlSize;
  /** The number, or null when empty. */
  value?: number | null;
  defaultValue?: number | null;
  /** Fires with the parsed number (null when empty) on every valid edit, step and clamp. */
  onValueChange?: (value: number | null) => void;
  min?: number;
  max?: number;
  /**
   * With false, min and max bound only the buttons and the arrow keys: a typed number outside them is kept when the
   * field is left, so a form can refuse it with a message instead of the value changing silently.
   */
  clampTyped?: boolean;
  /** Amount added or removed by the buttons and the arrow keys. */
  step?: number;
  /** Decimal places kept when the field is left. */
  precision?: number;
  /** Text after the number, such as `%` or `minutes`. */
  unit?: ReactNode;
  /**
   * `side`: minus and plus buttons on both ends, larger targets (the default). `compact`: up and down
   * arrows at the right edge, for tight layouts. `none`: no buttons; arrow keys still step.
   */
  stepper?: "side" | "compact" | "none";
  /** The wide width, for a word placeholder such as "No limit", or to line up with a field that has a unit. */
  wide?: boolean;
  /** The narrow width, for a number of a few characters, such as a weight or a threshold between 0 and 1. */
  narrow?: boolean;
  /** For a field where empty means "no limit": stepping down from min empties the field instead of stopping there. */
  emptyBelowMin?: boolean;
}

/** From five digits on, the largest number would not fit the standard width of a field. */
const WIDE_FROM = 10000;

/** A unit written as a word ("Minutes", "days") takes most of a standard field, leaving the number no room. */
const isWordUnit = (unit: ReactNode) => typeof unit === "string" && /[a-z]{3,}/i.test(unit);

const parse = (text: string): number | null => {
  const trimmed = text.trim();
  if (trimmed === "" || trimmed === "-") return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
};

const format = (value: number | null): string => (value === null ? "" : String(value));

/**
 * A number field whose value is a number, never a string. It is the browser's own number field, so the browser reads
 * a comma or a dot as the decimal separator and shows the value in the user's regional format. The value is clamped
 * to min and max and rounded to precision when the field is left; text that is not a number goes back to the value
 * the field had when it was entered. Arrow keys and the buttons step.
 */
export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(
  (
    {
      value,
      defaultValue = null,
      onValueChange,
      min,
      max,
      clampTyped = true,
      step = 1,
      precision,
      unit,
      stepper = "side",
      wide = false,
      narrow = false,
      emptyBelowMin = false,
      size = "medium",
      disabled,
      readOnly,
      onBlur,
      onFocus,
      onKeyDown,
      leading,
      inputMode,
      className,
      wrapperClassName,
      ...props
    },
    ref,
  ) => {
    const controlled = value !== undefined;
    const [inner, setInner] = useState<number | null>(defaultValue);
    const current = controlled ? (value ?? null) : inner;
    const [draft, setDraft] = useState<string>(format(current));
    const editing = useRef(false);
    // The value when the field was entered: text that is not a number goes back to it on leave.
    const valueOnFocus = useRef<number | null>(current);

    // Counts the times the field was left, so the text is read again from the value even when the value did not
    // change (a field emptied over a value its owner keeps shows that value again).
    const [leaves, setLeaves] = useState(0);

    useEffect(() => {
      if (!editing.current) setDraft(format(current));
    }, [current, leaves]);

    const clamp = (n: number) => {
      let next = n;
      if (min !== undefined) next = Math.max(min, next);
      if (max !== undefined) next = Math.min(max, next);
      if (precision !== undefined) next = Number(next.toFixed(precision));
      return next;
    };

    const commit = (next: number | null) => {
      if (!controlled) setInner(next);
      setDraft(format(next));
      if (next !== current) onValueChange?.(next);
    };

    const stepBy = (direction: 1 | -1) => {
      if (disabled || readOnly) return;
      // An empty field steps from 0, so the first step lands on the first allowed value, as in the browser's field.
      const base = parse(draft) ?? current ?? 0;
      if (direction === -1 && emptyBelowMin && min !== undefined && base <= min) {
        commit(null);
        return;
      }
      commit(clamp(Number((base + direction * step).toFixed(10))));
    };

    const editable = !disabled && !readOnly;
    const atMin = emptyBelowMin ? current === null : min !== undefined && current !== null && current <= min;
    const atMax = max !== undefined && current !== null && current >= max;

    const stepButton = (direction: 1 | -1, compact = false) => (
      <Button
        type="button"
        look="ghost"
        variant="neutral"
        size="smaller"
        tabIndex={-1}
        className={clsx(styles.step, compact && styles.compactStep)}
        aria-label={direction === 1 ? "Increase" : "Decrease"}
        disabled={!editable || (direction === 1 ? atMax : atMin)}
        onClick={() => stepBy(direction)}
        icon={
          compact ? (
            direction === 1 ? (
              <CaretUpIcon size={12} weight="bold" />
            ) : (
              <CaretDownIcon size={12} weight="bold" />
            )
          ) : direction === 1 ? (
            <PlusIcon weight={controlIconWeight(size)} />
          ) : (
            <MinusIcon weight={controlIconWeight(size)} />
          )
        }
      />
    );

    // A short unit ($, %) takes the plus button's slot; a word keeps the text's own inset from the edge.
    const shortUnitEnd = stepper === "none" && unit !== undefined && !isWordUnit(unit);
    const unitNode = unit !== undefined && <span className={clsx(shortUnitEnd && styles.unitSlot)}>{unit}</span>;

    return (
      <Input
        {...props}
        ref={ref}
        size={size}
        type="number"
        step="any"
        inputMode={
          inputMode ?? (precision === 0 || (precision === undefined && Number.isInteger(step)) ? "numeric" : "decimal")
        }
        role="spinbutton"
        aria-valuenow={current ?? undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        disabled={disabled}
        readOnly={readOnly}
        value={draft}
        className={clsx(stepper === "side" && styles.centered, className)}
        wrapperClassName={clsx(
          styles.field,
          stepper === "side" && styles.side,
          shortUnitEnd && styles.unitEnd,
          (wide || (max !== undefined && Math.abs(Math.trunc(max)) >= WIDE_FROM) || isWordUnit(unit)) && styles.wide,
          narrow && styles.narrow,
          wrapperClassName,
        )}
        leading={stepper === "side" ? stepButton(-1) : leading}
        trailing={
          stepper === "side" ? (
            <>
              {unitNode}
              {stepButton(1)}
            </>
          ) : stepper === "compact" ? (
            <>
              {unitNode}
              <span className={styles.compact}>
                {stepButton(1, true)}
                {stepButton(-1, true)}
              </span>
            </>
          ) : (
            unitNode || undefined
          )
        }
        onChange={(event) => {
          editing.current = true;
          setDraft(event.target.value);
          // Text the browser cannot read yet (`0,` on the way to `0,5`) comes as an empty value: not a cleared field.
          if (event.target.validity?.badInput) return;
          const parsed = parse(event.target.value);
          if (parsed !== null || event.target.value.trim() === "") {
            if (!controlled) setInner(parsed);
            if (parsed !== current) onValueChange?.(parsed);
          }
        }}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            stepBy(event.key === "ArrowUp" ? 1 : -1);
          }
          onKeyDown?.(event);
        }}
        onFocus={(event: FocusEvent<HTMLInputElement>) => {
          valueOnFocus.current = current;
          onFocus?.(event);
        }}
        onBlur={(event: FocusEvent<HTMLInputElement>) => {
          editing.current = false;
          const parsed = parse(draft);
          if (event.target.validity?.badInput) {
            // The browser shows text it could not read; writing the old value needs the field emptied first.
            event.target.value = "";
            commit(valueOnFocus.current);
          } else commit(parsed === null ? null : clampTyped ? clamp(parsed) : parsed);
          setLeaves((count) => count + 1);
          onBlur?.(event);
        }}
      />
    );
  },
);

NumberInput.displayName = "NumberInput";
