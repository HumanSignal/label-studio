import clsx from "clsx";
import { type CSSProperties, useEffect, useId, useState } from "react";
import { CheckIcon } from "@humansignal/icons";
import { Field, type FieldChromeProps } from "../field/field";
import { Tooltip } from "../Tooltip/Tooltip";
import presets from "./color-swatch-presets.json";
import styles from "./color-swatch-group.module.css";

export type ColorSwatchPreset = { value: string; name: string };

/** The project, workspace and course palette: the accent base colours, in the order the pickers show them. */
export const COLOR_SWATCH_PRESETS: readonly ColorSwatchPreset[] = presets;

const HEX = /^#[0-9a-fA-F]{6}$/;

/** `#RRGGBB` in upper case, or null when the value is not a six-digit hex colour. */
export const normalizeHexColor = (value: string | null | undefined) =>
  value && HEX.test(value.trim()) ? value.trim().toUpperCase() : null;

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * The check on a swatch: whichever of a near-black or a near-white check reaches 3:1 (WCAG, graphics); when both
 * do, light on the darker half. Same rule the project badges use.
 */
const onSwatch = (hex: string): "dark" | "light" => {
  const l = luminance(hex);
  const darkOk = (l + 0.05) / 0.05 >= 3;
  const lightOk = 1.03 / (l + 0.05) >= 3;
  if (darkOk && lightOk) return l < 0.55 ? "light" : "dark";
  if (darkOk || lightOk) return darkOk ? "dark" : "light";
  return (l + 0.05) / 0.05 > 1.03 / (l + 0.05) ? "dark" : "light";
};

export interface ColorSwatchGroupProps extends Omit<FieldChromeProps, "layout"> {
  /** The colour, as `#RRGGBB`. Without one, the first preset shows as chosen. */
  value?: string | null;
  defaultValue?: string;
  /** Gets the chosen preset's value, or the custom colour in upper case once its picker closes. */
  onValueChange?: (value: string) => void;
  /** Defaults to the project palette, `COLOR_SWATCH_PRESETS`. */
  presets?: readonly ColorSwatchPreset[];
  /** A last swatch that opens the system colour picker for any colour. */
  allowCustom?: boolean;
  /** `default`: settings pages and dialogs. `condensed`: a row of small swatches for a menu or a card. */
  variant?: "default" | "condensed";
  name?: string;
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  /** Names the group when there is no visible label (inside the form kit's FormControl, pass its label here). */
  "aria-label"?: string;
  /** Points at help or an error rendered outside the group, as FormControl does. */
  "aria-describedby"?: string;
}

/**
 * One colour among preset swatches, plus an optional custom colour. Native radios in a group, so it takes one
 * tab stop and arrow keys; each swatch shows its colour's name on hover and to screen readers.
 */
export const ColorSwatchGroup = ({
  value,
  defaultValue,
  onValueChange,
  presets: options = COLOR_SWATCH_PRESETS,
  allowCustom = true,
  variant = "default",
  name,
  disabled = false,
  invalid = false,
  className,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  label,
  description,
  info,
  required,
  hint,
  error,
}: ColorSwatchGroupProps) => {
  const generated = useId();
  const groupName = name ?? `color-${generated}`;
  const [inner, setInner] = useState(defaultValue);
  const current = normalizeHexColor(value !== undefined ? value : inner);
  const presetIndex = current ? options.findIndex((preset) => preset.value.toUpperCase() === current) : 0;
  const isCustom = allowCustom && presetIndex === -1;
  const isInvalid = invalid || Boolean(error);

  const select = (next: string) => {
    if (value === undefined) setInner(next);
    onValueChange?.(next);
  };

  const swatches = (
    <div
      className={clsx(styles.group, className)}
      data-variant={variant}
      role={label ? undefined : "radiogroup"}
      aria-label={label ? undefined : ariaLabel}
      aria-describedby={label ? undefined : ariaDescribedBy}
      aria-invalid={!label && isInvalid ? true : undefined}
    >
      {options.map((preset, index) => {
        const checked = presetIndex === index;
        return (
          <Tooltip key={preset.value} title={preset.name} alignment="top-center">
            <label className={styles.swatch} data-checked={checked || undefined} data-disabled={disabled || undefined}>
              <input
                type="radio"
                className={styles.input}
                name={groupName}
                // A generated name only groups the radios; it is not form data.
                data-form-unbound={name ? undefined : ""}
                value={preset.value}
                checked={checked}
                disabled={disabled}
                aria-label={preset.name}
                aria-invalid={isInvalid || undefined}
                onChange={() => select(preset.value)}
              />
              <span
                className={styles.dot}
                data-on={onSwatch(preset.value)}
                style={{ "--swatch": preset.value } as CSSProperties}
              >
                {checked && <CheckIcon className={styles.check} size={12} weight="bold" aria-hidden />}
              </span>
            </label>
          </Tooltip>
        );
      })}
      {allowCustom && (
        <CustomSwatch value={isCustom ? current : null} disabled={disabled} onCommit={(hex) => select(hex)} />
      )}
    </div>
  );

  return label || description || hint || error ? (
    <Field group label={label} description={description} info={info} required={required} hint={hint} error={error}>
      {swatches}
    </Field>
  ) : (
    swatches
  );
};

/**
 * The custom colour: the system colour picker behind a swatch. A rainbow until a custom colour is chosen.
 * The colour is committed when the picker closes, not on every step while it is open.
 */
const CustomSwatch = ({
  value,
  disabled,
  onCommit,
}: {
  value: string | null;
  disabled: boolean;
  onCommit: (hex: string) => void;
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [value]);
  const title = value ? `Change custom color: ${value}` : "Set a custom color";

  return (
    <Tooltip title={title} alignment="top-center">
      <label className={styles.swatch} data-checked={value ? true : undefined} data-disabled={disabled || undefined}>
        <input
          type="color"
          className={styles.input}
          value={(draft ?? value ?? "#000000").toLowerCase()}
          disabled={disabled}
          aria-label={title}
          onFocus={() => setDraft(value ?? "#000000")}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => {
            setDraft(null);
            const hex = normalizeHexColor(event.target.value);
            if (hex && hex !== value) onCommit(hex);
          }}
        />
        <span
          className={styles.dot}
          data-custom={value ? undefined : "idle"}
          data-on={value ? onSwatch(value) : undefined}
          style={value ? ({ "--swatch": value } as CSSProperties) : undefined}
        >
          {value && <CheckIcon className={styles.check} size={12} weight="bold" aria-hidden />}
        </span>
      </label>
    </Tooltip>
  );
};
