import type { CSSProperties } from "react";
import styles from "./spinner.module.css";
import { cn } from "@humansignal/shad/utils";

/** The spinner diameters, in px. `medium` is the default. */
export const SPINNER_SIZES = {
  small: 16,
  medium: 32,
  large: 64,
} as const;
export type SpinnerSize = keyof typeof SPINNER_SIZES;

type SpinnerBaseProps = {
  className?: string;
  /** Accessible name, announced by screen readers. Defaults to "Loading". */
  label?: string;
  /** Centres the spinner in the parent's full width and height. Use it when the spinner replaces the parent's content. */
  fill?: boolean;
};

export type SpinnerProps = SpinnerBaseProps &
  (
    | {
        /** small 16 = a line, medium 32 = a section (default), large 64 = the page. */
        size: "small";
        /** Prints the label beside the spinner. Only for small, as a status sentence. */
        showLabel?: boolean;
      }
    | {
        size?: "medium" | "large";
        showLabel?: never;
      }
  );

export const Spinner = ({ className, size = "medium", fill = false, label = "Loading", showLabel }: SpinnerProps) => {
  const style = { "--spinner-size": `${SPINNER_SIZES[size] ?? SPINNER_SIZES.medium}px` } as CSSProperties;

  return (
    <div
      role="status"
      aria-label={label}
      data-testid="spinner"
      className={cn(styles.spinner, fill && styles.fill, className)}
      style={style}
    >
      <div className={styles.mark} aria-hidden="true">
        <div className={styles.body}>
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
      {showLabel && size === "small" ? (
        <span className={styles.label} aria-hidden="true">
          {label}
        </span>
      ) : null}
    </div>
  );
};
