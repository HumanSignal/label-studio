/**
 * AI chat kit tool / activity list.
 *
 * Compact tool-call and activity pattern inspired by Beautiful UI Tool Chips / Task Rows
 * (https://beautiful-ui-five.vercel.app) — adapted for HumanSignal semantic tokens.
 * Presentation-only: no tool execution or session logic.
 *
 * In-progress work uses a single AiChatLoadingIcon (dots) — Replit/Lovable:
 * collapsed highwater shows the throbber; expanded view moves it to the active
 * step so the header and children never animate at the same time.
 */
import { CaretDownIcon, CheckCircleIcon, WarningIcon, XCircleIcon } from "@humansignal/icons";
import { type HTMLAttributes, type ReactNode, useState } from "react";
import { cn } from "../../../utils/utils";
import { Badge } from "../../badge/badge";
import { Typography } from "../../typography/typography";
import { AiChatLoadingIcon } from "../ai-chat-loading";
import styles from "./ai-chat-tool-activity.module.css";

/** `attention`: the step finished but left something to act on (e.g. a check that asked for changes). */
export type AiChatToolActivityStatus = "pending" | "running" | "completed" | "failed" | "attention";

export interface AiChatToolActivityItem {
  id: string;
  label: string;
  detail?: string;
  status?: AiChatToolActivityStatus;
  /** Badge text in place of the status's default ("Completed", "Needs attention", …). */
  statusLabel?: string;
  icon?: ReactNode;
  children?: ReactNode;
}

export interface AiChatToolActivityProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  /** Collapsible summary, e.g. `"4 tool calls, 2 messages"`. */
  summary?: string;
  items?: AiChatToolActivityItem[];
  defaultExpanded?: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  /**
   * Shows the busy loader even when no item is running (e.g. the agent is between tool calls).
   * Defaults to "some item is running or pending".
   */
  busy?: boolean;
  /** Custom body replacing the default item list. */
  children?: ReactNode;
}

function StatusIcon({ status }: { status?: AiChatToolActivityStatus }) {
  if (status === "completed") {
    return <CheckCircleIcon size={14} weight="bold" className={styles.statusCompleted} aria-hidden />;
  }
  if (status === "failed") {
    return <XCircleIcon size={14} weight="bold" className={styles.statusFailed} aria-hidden />;
  }
  if (status === "attention") {
    return <WarningIcon size={14} weight="bold" className={styles.statusAttention} aria-hidden />;
  }
  if (status === "running" || status === "pending") {
    return <AiChatLoadingIcon animation="dots" className={styles.statusBusy} />;
  }
  return <span className={styles.statusPending} aria-hidden />;
}

/** In-progress highwater rows always show dots — custom icons only for settled states. */
function ItemLeadingIcon({ item }: { item: AiChatToolActivityItem }) {
  if (item.status === "running" || item.status === "pending") {
    return <StatusIcon status={item.status} />;
  }
  return <>{item.icon ?? <StatusIcon status={item.status} />}</>;
}

function isBusyStatus(status?: AiChatToolActivityStatus) {
  return status === "running" || status === "pending";
}

const STATUS_BADGES: Record<
  AiChatToolActivityStatus,
  { variant: "positive" | "negative" | "primary" | "warning"; label: string }
> = {
  completed: { variant: "positive", label: "Completed" },
  failed: { variant: "negative", label: "Failed" },
  running: { variant: "primary", label: "Running" },
  pending: { variant: "warning", label: "Pending" },
  attention: { variant: "warning", label: "Needs attention" },
};

function statusBadge(status?: AiChatToolActivityStatus, label?: string) {
  if (!status) return null;
  const badge = STATUS_BADGES[status];
  return (
    <Badge variant={badge.variant} size="small">
      {label || badge.label}
    </Badge>
  );
}

export function AiChatToolActivity({
  summary = "Tool activity",
  items = [],
  defaultExpanded = false,
  expanded: controlledExpanded,
  onExpandedChange,
  busy,
  children,
  className,
  ...rest
}: AiChatToolActivityProps) {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);
  const isControlled = controlledExpanded !== undefined;
  const isExpanded = isControlled ? controlledExpanded : internalExpanded;
  const hasBusyItem = items.some((item) => isBusyStatus(item.status));
  const isBusy = busy ?? hasBusyItem;
  // Nothing to list: the summary is a status line, not a disclosure, and never opens an empty panel.
  const hasBody = children != null || items.length > 0;
  const isOpen = isExpanded && hasBody;
  // One throbber: on the header unless the open list shows a running row that carries its own.
  const showHeaderBusyIcon = isBusy && !(isOpen && hasBusyItem);

  const setExpanded = (next: boolean) => {
    if (!hasBody) return;
    if (!isControlled) {
      setInternalExpanded(next);
    }
    onExpandedChange?.(next);
  };

  return (
    <div className={cn(styles.root, className)} data-busy={isBusy || undefined} {...rest}>
      <button
        type="button"
        className={styles.summary}
        aria-expanded={hasBody ? isOpen : undefined}
        aria-busy={isBusy || undefined}
        onClick={() => setExpanded(!isOpen)}
      >
        <CaretDownIcon
          size={12}
          weight="bold"
          className={cn(styles.chevron, !isOpen && styles.chevronClosed)}
          aria-hidden
        />
        {showHeaderBusyIcon ? <AiChatLoadingIcon animation="dots" className={styles.statusBusy} /> : null}
        <Typography variant="label" size="small" as="span" className={styles.summaryLabel}>
          {summary}
        </Typography>
      </button>

      {isOpen ? (
        <div className={styles.panel}>
          {children ?? (
            <ul className={styles.list}>
              {items.map((item) => (
                <li
                  key={item.id}
                  className={styles.item}
                  data-status={item.status ?? "pending"}
                  data-testid={`ai-chat-tool-item-${item.id}`}
                >
                  <span className={styles.itemIcon}>
                    <ItemLeadingIcon item={item} />
                  </span>
                  <div className={styles.itemBody}>
                    <Typography variant="label" size="small" as="span" className={styles.itemLabel}>
                      {item.label}
                    </Typography>
                    {item.detail ? (
                      <Typography variant="label" size="smaller" as="span" className={styles.itemDetail}>
                        {item.detail}
                      </Typography>
                    ) : null}
                    {item.children}
                  </div>
                  <span className={styles.itemBadge}>{statusBadge(item.status, item.statusLabel)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
