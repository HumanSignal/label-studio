import clsx from "clsx";
import {
  DownloadSimpleIcon,
  type Icon,
  NotePencilIcon,
  ProhibitIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
  XIcon,
} from "@humansignal/icons";
// Relative on purpose: the embed-v2 build swaps @humansignal/icons for a slim list (editor-shell/src/icons.ts),
// and this path keeps the custom icons out of that list.
import {
  AnnotationPredictionIcon,
  AnnotationPropagatedIcon,
  AnnotationSubmittedIcon,
  AnnotationUpdatedIcon,
} from "../../assets/icons/custom-icons";
import styles from "./history-action-icon.module.css";

/** Every action an annotation history row can record. */
export const HISTORY_ACTIONS = [
  "prediction",
  "imported",
  "submitted",
  "updated",
  "skipped",
  "accepted",
  "rejected",
  "fixed_and_accepted",
  "draft_created",
  "deleted_review",
  "propagated_annotation",
] as const;

export type HistoryAction = (typeof HISTORY_ACTIONS)[number];

export type HistoryActionIconVariant = "info" | "positive" | "negative" | "warning" | "prediction";

/** Icons from design (FIT-3911); the Data Manager column headers use the same ones. */
const ACTIONS: Record<HistoryAction, { glyph: Icon; variant: HistoryActionIconVariant }> = {
  submitted: { glyph: AnnotationSubmittedIcon, variant: "info" },
  updated: { glyph: AnnotationUpdatedIcon, variant: "info" },
  draft_created: { glyph: NotePencilIcon, variant: "info" },
  accepted: { glyph: ThumbsUpIcon, variant: "positive" },
  fixed_and_accepted: { glyph: ThumbsUpIcon, variant: "warning" },
  rejected: { glyph: ThumbsDownIcon, variant: "negative" },
  skipped: { glyph: ProhibitIcon, variant: "negative" },
  deleted_review: { glyph: XIcon, variant: "negative" },
  imported: { glyph: DownloadSimpleIcon, variant: "positive" },
  propagated_annotation: { glyph: AnnotationPropagatedIcon, variant: "positive" },
  prediction: { glyph: AnnotationPredictionIcon, variant: "prediction" },
};

export type HistoryActionIconProps = {
  /** The history action the row records. Unknown actions render nothing. */
  action: HistoryAction;
  className?: string;
};

/**
 * The outline icon that marks an annotation history row, in the action's colour. Decorative, so always pair it with
 * the action label as text.
 */
export const HistoryActionIcon = ({ action, className }: HistoryActionIconProps) => {
  const spec = ACTIONS[action];
  if (!spec) return null;
  const Glyph = spec.glyph;

  return (
    <span
      className={clsx(styles.root, className)}
      data-action={action}
      data-variant={spec.variant}
      data-testid="history-action-icon"
      aria-hidden="true"
    >
      <Glyph />
    </span>
  );
};
