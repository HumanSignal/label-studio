import { CaretDownIcon } from "@humansignal/icons";
import { type ReactNode, useState } from "react";
import { cn } from "../../utils/utils";
import { Button } from "../button/button";

export type CollapsiblePanelProps = {
  /** Color variant of the panel */
  variant?: "primary" | "neutral" | "positive";
  /**
   * Visual look of the panel
   * - filled: Default look, the whole panel (header and content) sits inside a bordered card (default)
   * - ghost: Only the header is bordered; the content has no card border or background and sits directly on the page
   */
  look?: "filled" | "ghost";
  /**
   * Header density
   * - default: Roomy header with a small toggle button (default)
   * - compact: Header sized like a list row, with a smaller toggle button
   */
  size?: "default" | "compact";
  /** Panel title */
  title: ReactNode;
  /** Optional count badge/number to display */
  count?: number;
  /**
   * Extra components rendered in the header, right-aligned after the title (e.g. a count label,
   * "Show All" / "Hide All" buttons). Clicking them never toggles the panel.
   */
  actions?: ReactNode;
  /** Panel content */
  children?: ReactNode;
  /** Additional CSS classes */
  className?: string;
  /** Whether the panel starts expanded */
  defaultExpanded?: boolean;
  /** Keep controls mounted while collapsed to preserve drafts and expensive viewer state. */
  keepMounted?: boolean;
  /** Controlled expanded state */
  expanded?: boolean;
  /** Callback when expanded state changes */
  onExpandedChange?: (expanded: boolean) => void;
  /** Disable the toggle button (prevents collapsing/expanding) */
  disableToggle?: boolean;
  /** Test ID for the panel container */
  dataTestId?: string;
  /** Name used in the toggle's accessible label, e.g. "Expand Languages" */
  toggleLabel?: string;
};

export const CollapsiblePanel = ({
  variant = "neutral",
  look = "filled",
  size = "default",
  title,
  count,
  actions,
  children,
  className,
  defaultExpanded = true,
  keepMounted = false,
  expanded: controlledExpanded,
  onExpandedChange,
  disableToggle = false,
  dataTestId,
  toggleLabel = "panel",
}: CollapsiblePanelProps) => {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);

  // Use controlled state if provided, otherwise use internal state
  const isExpanded = controlledExpanded !== undefined ? controlledExpanded : internalExpanded;
  const isControlled = controlledExpanded !== undefined;

  const handleToggle = () => {
    if (disableToggle) return;

    const newExpanded = !isExpanded;

    if (isControlled && onExpandedChange) {
      onExpandedChange(newExpanded);
    } else {
      setInternalExpanded(newExpanded);
    }
  };

  // Variant styles
  const variantStyles = {
    primary: {
      container: "border-primary-border-subtlest",
      header: "bg-primary-background hover:bg-primary-background-hover",
    },
    neutral: {
      container: "border-neutral-border",
      header: "bg-neutral-surface hover:bg-neutral-surface-hover",
    },
    positive: {
      container: "border-positive-border-subtlest",
      header: "bg-positive-background hover:bg-positive-emphasis",
    },
  };

  const styles = variantStyles[variant];
  const isGhost = look === "ghost";
  const isCompact = size === "compact";

  return (
    <div
      className={cn(
        "flex flex-col shrink-0",
        !isGhost && "border rounded-small overflow-hidden",
        !isGhost && styles.container,
        className,
      )}
      data-testid={dataTestId}
    >
      {/* Header - Always visible */}
      <div
        className={cn(
          "flex items-center gap-tight px-tight",
          isCompact ? "py-tighter" : "py-tight",
          styles.header,
          isGhost && "border rounded-small",
          isGhost && styles.container,
          !disableToggle && "cursor-pointer",
          "transition-colors",
        )}
        onClick={handleToggle}
        data-testid={dataTestId ? `${dataTestId}-header` : undefined}
      >
        <Button
          type="button"
          variant="neutral"
          look="ghost"
          size={isCompact ? "smaller" : "small"}
          className={cn(
            "flex items-center justify-center text-neutral-content-subtle transition-colors",
            !disableToggle && "hover:text-neutral-content",
            disableToggle && "opacity-40 cursor-not-allowed pointer-events-none",
          )}
          disabled={disableToggle}
          aria-label={`${isExpanded ? "Collapse" : "Expand"} ${toggleLabel}`}
          aria-expanded={isExpanded}
          data-testid="collapsible-panel-toggle"
        >
          <CaretDownIcon
            weight="bold"
            size={16}
            className={cn("transition-transform ease-out duration-200", !isExpanded && "-rotate-90")}
          />
        </Button>

        <div className="flex-1 flex items-center gap-2 truncate" data-testid="collapsible-panel-title">
          <span className="text-sm font-medium truncate">{title}</span>
          {count !== undefined && count > 0 && <span className="text-sm text-neutral-content-subtle">({count})</span>}
        </div>

        {actions && (
          <div
            className="shrink-0"
            onClick={(e) => {
              e.stopPropagation();
            }}
            data-testid="collapsible-panel-actions"
          >
            {actions}
          </div>
        )}
      </div>

      {/* Content - Collapsible */}
      {(isExpanded || keepMounted) && children && (
        <div
          hidden={!isExpanded}
          className={cn(!isGhost && "border-t border-inherit")}
          data-testid="collapsible-panel-content"
        >
          {children}
        </div>
      )}
    </div>
  );
};
