import clsx from "clsx";
import { type ButtonHTMLAttributes, type CSSProperties, forwardRef, type ReactNode } from "react";
import type { Align } from "@humansignal/core/lib/utils/dom";
import type { ControlSize } from "../../ds-manifest/control-sizes";
import { Badge } from "../badge/badge";
import { Tooltip } from "../Tooltip/Tooltip";
import { Typography } from "../typography/typography";
import styles from "./choice-chip.module.css";

export type ChoiceChipSize = ControlSize;

export interface ChoiceChipProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "color" | "type" | "role"> {
  /** Visible text and accessible name. */
  label: string;
  selected: boolean;
  /** Several chips can be selected together (a checkbox), or one at a time (a radio, the default). */
  multiple?: boolean;
  /** A label colour from the data (annotation labels, choice colours): the dot, and the selected border, ring and tint. */
  color?: string;
  /**
   * Legacy saved interfaces: the selected chip is filled with `color` and its text is drawn in this colour. Without
   * it a selected chip keeps a light tint, so label colours never become a fill.
   */
  selectedColor?: string;
  /** Shown as a neutral Badge at the end of the chip. */
  hotkey?: string;
  showHotkey?: boolean;
  /** Short text after the label, such as a label alias. */
  alias?: ReactNode;
  /** Long labels wrap onto several lines (list and sidebar layouts) instead of truncating. */
  wrap?: boolean;
  /** `small` (32px, the default) in a bar or panel, `smaller` (24px) inside a repeated row, `medium` (40px) in a form. */
  size?: ControlSize;
  tooltip?: ReactNode;
  tooltipAlignment?: Align;
  /** Replaces the default content (dot, label, alias, hotkey); the chip keeps `label` as its accessible name. */
  children?: ReactNode;
  "data-testid"?: string;
}

/**
 * A selectable chip: one option among labels or choices, shown as a compact bordered chip with an optional label
 * colour dot, alias and hotkey. Rows of chips select one (radio) or several (checkbox) values.
 */
export const ChoiceChip = forwardRef<HTMLButtonElement, ChoiceChipProps>(
  (
    {
      label,
      selected,
      multiple = false,
      color,
      selectedColor,
      hotkey,
      showHotkey = true,
      alias,
      wrap = false,
      size = "small",
      tooltip,
      tooltipAlignment,
      children,
      className,
      style,
      ...props
    },
    ref,
  ) => {
    const chip = (
      <button
        {...props}
        ref={ref}
        type="button"
        role={multiple ? "checkbox" : "radio"}
        aria-checked={selected}
        aria-label={label}
        aria-keyshortcuts={hotkey}
        className={clsx(styles.chip, className)}
        data-size={size}
        data-selected={selected || undefined}
        data-solid={selectedColor ? true : undefined}
        data-wrap={wrap || undefined}
        style={
          {
            ...style,
            ...(color ? { "--choice-chip-color": color } : {}),
            ...(selectedColor ? { "--choice-chip-selected-color": selectedColor } : {}),
          } as CSSProperties
        }
      >
        {children ?? (
          <>
            {color && <span className={styles.dot} aria-hidden="true" data-testid="choice-chip-dot" />}
            <Typography as="span" variant="label" size={size} className={styles.label}>
              {label}
            </Typography>
            {alias}
            {showHotkey && hotkey && (
              <Badge variant="neutral" size="small" className={styles.hotkey} aria-hidden="true">
                {hotkey}
              </Badge>
            )}
          </>
        )}
      </button>
    );

    return tooltip ? (
      <Tooltip title={tooltip} alignment={tooltipAlignment}>
        {chip}
      </Tooltip>
    ) : (
      chip
    );
  },
);

ChoiceChip.displayName = "ChoiceChip";
