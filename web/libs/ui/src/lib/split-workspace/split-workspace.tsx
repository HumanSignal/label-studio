import clsx from "clsx";
import { forwardRef, type HTMLAttributes, type ReactNode, useState } from "react";
import { CaretLeftIcon, CaretRightIcon } from "@humansignal/icons";
import { Button } from "../button/button";
import { Typography } from "../typography/typography";
import styles from "./split-workspace.module.css";

export interface SplitWorkspaceProps extends HTMLAttributes<HTMLDivElement> {
  /** Split direction for direct {@link WorkspacePane} children. */
  direction?: "row" | "column";
  /** Omit the single outer hairline frame when the parent already owns the outer boundary. */
  borderless?: boolean;
}

/**
 * Hairline-tiled workspace container that separates adjacent {@link WorkspacePane} regions with a
 * single 1px gutter instead of nesting bordered cards inside cards.
 */
export const SplitWorkspace = forwardRef<HTMLDivElement, SplitWorkspaceProps>(
  ({ direction = "row", borderless = false, className, ...props }, ref) => (
    <div
      ref={ref}
      data-direction={direction}
      data-borderless={borderless ? "true" : undefined}
      className={clsx(styles.workspace, className)}
      {...props}
    />
  ),
);
SplitWorkspace.displayName = "SplitWorkspace";

export type WorkspacePaneSurface = "background" | "surface" | "inset";
export type WorkspacePanePadding = "none" | "tight" | "base";

export interface WorkspacePaneProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** Semantic surface elevation step distinguishing viewport vs. side panels without extra boxes. */
  surface?: WorkspacePaneSurface;
  /** Whether this pane expands to fill remaining space (default `true`). */
  grow?: boolean;
  /** Enables independent scrolling inside the pane body. */
  scroll?: boolean;
  /** Semantic interior padding applied to the pane body (default `"none"` for flush canvases). */
  padding?: WorkspacePanePadding;
  /** Optional single-row hairline pane header title (e.g. `"Regions"`, `"Inspector"`, `"Rubric"`). */
  title?: ReactNode;
  /** Optional muted secondary label beside the pane title (e.g. item count). */
  subtitle?: ReactNode;
  /** Optional trailing controls inside the pane header. */
  headerActions?: ReactNode;
}

/** A single tiled region inside a {@link SplitWorkspace}; may host {@link FloatingShelf} overlays. */
export const WorkspacePane = forwardRef<HTMLDivElement, WorkspacePaneProps>(
  (
    {
      surface = "background",
      grow = true,
      scroll = false,
      padding = "none",
      title,
      subtitle,
      headerActions,
      children,
      className,
      ...props
    },
    ref,
  ) => {
    const hasHeader = title !== undefined || subtitle !== undefined || headerActions !== undefined;
    return (
      <div
        ref={ref}
        data-workspace-pane="true"
        data-surface={surface}
        data-grow={grow ? "true" : "false"}
        data-scroll={!hasHeader && scroll ? "true" : undefined}
        data-padding={!hasHeader && padding !== "none" ? padding : undefined}
        className={clsx(styles.pane, className)}
        {...props}
      >
        {hasHeader ? (
          <>
            <div className={styles.paneHeader}>
              <div className={styles.paneHeaderTitle}>
                {typeof title === "string" ? (
                  <Typography as="span" variant="label" size="small">
                    {title}
                  </Typography>
                ) : (
                  title
                )}
                {typeof subtitle === "string" ? (
                  <Typography as="span" variant="body" size="smaller" className={styles.paneSubtitle}>
                    {subtitle}
                  </Typography>
                ) : (
                  subtitle
                )}
              </div>
              {headerActions ? <div className={styles.paneHeaderActions}>{headerActions}</div> : null}
            </div>
            <div
              className={styles.paneBody}
              data-workspace-pane="true"
              data-scroll={scroll ? "true" : undefined}
              data-padding={padding !== "none" ? padding : undefined}
            >
              {children}
            </div>
          </>
        ) : (
          children
        )}
      </div>
    );
  },
);
WorkspacePane.displayName = "WorkspacePane";

export type FloatingShelfEdge = "top-left" | "top-right" | "bottom-left" | "bottom-right" | "left" | "right";

export interface FloatingShelfProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** Corner or edge where the translucent shelf floats over its containing {@link WorkspacePane}. */
  edge?: FloatingShelfEdge;
  /** Controlled open state. */
  open?: boolean;
  /** Initial open state when uncontrolled (default `true`). */
  defaultOpen?: boolean;
  /** Called when the shelf collapses or expands. */
  onOpenChange?: (open: boolean) => void;
  /** Renders a compact collapse/expand button so the shelf can fold cleanly out of the viewport. */
  collapsible?: boolean;
  /** Accessible name for the shelf region and its toggle button. */
  label?: string;
  /** Optional header content rendered beside the collapse toggle when open. */
  header?: ReactNode;
}

/**
 * Translucent collapsible tool or inspector shelf floating over a viewport corner without
 * displacing canvas geometry when toggled.
 */
export const FloatingShelf = forwardRef<HTMLDivElement, FloatingShelfProps>(
  (
    {
      edge = "top-left",
      open: controlledOpen,
      defaultOpen = true,
      onOpenChange,
      collapsible = false,
      label = "Tool shelf",
      header,
      children,
      className,
      ...props
    },
    ref,
  ) => {
    const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
    const isOpen = controlledOpen ?? uncontrolledOpen;

    const toggle = () => {
      const next = !isOpen;
      if (controlledOpen === undefined) setUncontrolledOpen(next);
      onOpenChange?.(next);
    };

    const isRightSide = edge === "right" || edge === "top-right" || edge === "bottom-right";
    const toggleIcon = isOpen ? (
      isRightSide ? (
        <CaretRightIcon />
      ) : (
        <CaretLeftIcon />
      )
    ) : isRightSide ? (
      <CaretLeftIcon />
    ) : (
      <CaretRightIcon />
    );

    return (
      <div
        ref={ref}
        role="region"
        aria-label={label}
        data-edge={edge}
        data-open={isOpen ? "true" : "false"}
        className={clsx(styles.shelf, className)}
        {...props}
      >
        {(collapsible || header) && (
          <div className={styles.shelfHeader}>
            {isOpen && header ? <div className={styles.shelfHeaderContent}>{header}</div> : null}
            {collapsible && (
              <Button
                type="button"
                variant="neutral"
                look="ghost"
                size="smaller"
                aria-label={isOpen ? `Collapse ${label}` : `Expand ${label}`}
                aria-expanded={isOpen}
                onClick={toggle}
              >
                {toggleIcon}
              </Button>
            )}
          </div>
        )}
        {isOpen && <div className={styles.shelfBody}>{children}</div>}
      </div>
    );
  },
);
FloatingShelf.displayName = "FloatingShelf";
