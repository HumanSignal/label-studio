import clsx from "clsx";
import { forwardRef, type HTMLAttributes, type ReactNode, type RefObject, useEffect, useState } from "react";
import { CaretDownIcon } from "@humansignal/icons";
import { Button, type ButtonProps } from "../button/button";
import { Popover } from "../popover/popover";
import styles from "./editor-toolbar.module.css";

export type EditorToolbarSurface = "surface" | "background" | "translucent";

export interface EditorToolbarProps extends HTMLAttributes<HTMLDivElement> {
  /** Leading items (mode switchers, primary menus, tool buttons). */
  start?: ReactNode;
  /** Centered controls (transform, snap, alignment, active-tool options). */
  center?: ReactNode;
  /** Trailing controls (viewport overlays, display popovers, zoom, view toggles). */
  end?: ReactNode;
  /** Surface elevation behind the single-row header strip. */
  surface?: EditorToolbarSurface;
  /** Hairline border edge; `"bottom"` for top headers, `"top"` for bottom footers, `"none"` when unframed. */
  border?: "bottom" | "top" | "none";
  /** Accessible toolbar label. */
  ariaLabel?: string;
}

/**
 * Compact single-row editor header bar with start/center/end slots and hairline framing.
 * Keeps mode menus, quick actions, and popover triggers on one stable row without stacking disclosures.
 */
export const EditorToolbar = forwardRef<HTMLDivElement, EditorToolbarProps>(
  (
    {
      start,
      center,
      end,
      children,
      surface = "surface",
      border = "bottom",
      ariaLabel = "Editor toolbar",
      className,
      ...props
    },
    ref,
  ) => {
    const hasSlots = start !== undefined || center !== undefined || end !== undefined;
    return (
      <div
        ref={ref}
        role="toolbar"
        aria-label={ariaLabel}
        data-surface={surface}
        data-border={border}
        className={clsx(styles.toolbar, className)}
        {...props}
      >
        {hasSlots ? (
          <>
            <div className={styles.slotStart}>{start}</div>
            {center !== undefined && <div className={styles.slotCenter}>{center}</div>}
            <div className={styles.slotEnd}>{end}</div>
          </>
        ) : (
          children
        )}
      </div>
    );
  },
);
EditorToolbar.displayName = "EditorToolbar";

export interface EditorToolbarGroupProps extends HTMLAttributes<HTMLDivElement> {}

/** Clusters closely related controls inside an {@link EditorToolbar} with tight uniform spacing. */
export const EditorToolbarGroup = forwardRef<HTMLDivElement, EditorToolbarGroupProps>(
  ({ className, ...props }, ref) => <div ref={ref} className={clsx(styles.group, className)} {...props} />,
);
EditorToolbarGroup.displayName = "EditorToolbarGroup";

export interface EditorToolbarSeparatorProps extends HTMLAttributes<HTMLDivElement> {}

/** Vertical hairline separator between control groups in an {@link EditorToolbar}. */
export function EditorToolbarSeparator({ className, ...props }: EditorToolbarSeparatorProps) {
  return <div aria-hidden="true" className={clsx(styles.separator, className)} {...props} />;
}

export interface EditorToolbarMenuProps {
  /** Stable identifier stamped as `data-editor-toolbar-menu` (and optional `menuDataAttr`). */
  id: string;
  /** Visible trigger label and accessible popover name. */
  label: string;
  /** Optional leading icon on the trigger button. */
  leading?: ReactNode;
  /** Disables the trigger and automatically closes an open popover. */
  disabled?: boolean;
  /** Controlled open state. */
  open?: boolean;
  /** Controlled open state callback. */
  onOpenChange?: (open: boolean) => void;
  /** Resolved colour scheme applied to the portaled popover content. */
  colorScheme?: "light" | "dark";
  /**
   * Optional workspace scope ref: pointer interactions inside this element (except on another
   * `EditorToolbarMenu` trigger) keep the popover open so canvas tools remain interactive.
   */
  scope?: RefObject<HTMLElement | null>;
  /** Popover alignment relative to the trigger. */
  align?: "start" | "center" | "end";
  /** Popover side relative to the trigger. */
  side?: "top" | "right" | "bottom" | "left";
  /** Popover content class name. */
  contentClassName?: string;
  /** Extra props forwarded to the trigger button. */
  triggerProps?: Omit<ButtonProps, "children" | "disabled" | "trailing" | "leading" | "variant" | "size">;
  /** Optional additional data attribute name (e.g. `"data-scene-menu"`) for backward-compatible test selectors. */
  extraTriggerDataAttr?: string;
  children: ReactNode;
}

/**
 * Compact header menu trigger opening a portaled {@link Popover} without shifting viewport geometry.
 * Automatically closes when disabled, on Escape (without leaking to canvas hotkeys), or on outside click.
 */
export function EditorToolbarMenu({
  id,
  label,
  leading,
  disabled = false,
  open: controlledOpen,
  onOpenChange,
  colorScheme,
  scope,
  align = "start",
  side = "bottom",
  contentClassName,
  triggerProps,
  extraTriggerDataAttr,
  children,
}: EditorToolbarMenuProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isOpen = (controlledOpen ?? uncontrolledOpen) && !disabled;

  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const extraAttrs: Record<string, string> = extraTriggerDataAttr ? { [extraTriggerDataAttr]: id } : {};

  return (
    <Popover.Root open={isOpen} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          type="button"
          variant="neutral"
          look={isOpen ? "outlined" : "ghost"}
          size="small"
          leading={leading}
          trailing={<CaretDownIcon />}
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          data-editor-toolbar-menu={id}
          data-active={isOpen ? "true" : undefined}
          {...extraAttrs}
          {...triggerProps}
        >
          {label}
        </Button>
      </Popover.Trigger>
      <Popover.Content
        align={align}
        side={side}
        sideOffset={6}
        className={clsx(styles.menuContent, contentClassName)}
        aria-label={label}
        data-theme={colorScheme}
        data-color-scheme={colorScheme}
        onInteractOutside={(event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (!target) return;
          if (target.closest("[data-editor-toolbar-menu]")) return;
          if (extraTriggerDataAttr && target.closest(`[${extraTriggerDataAttr}]`)) return;
          if (scope?.current?.contains(target)) event.preventDefault();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") event.stopPropagation();
        }}
      >
        {children}
      </Popover.Content>
    </Popover.Root>
  );
}
