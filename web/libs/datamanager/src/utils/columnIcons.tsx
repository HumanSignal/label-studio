import type { SVGProps } from "react";
import {
  AnnotationPredictionIcon,
  AnnotationSubmittedIcon,
  ChatCircleTextIcon,
  ChatCircleWarningIcon,
  ProhibitIcon,
  StarIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "@humansignal/icons";

type ColumnIconProps = Pick<SVGProps<SVGSVGElement>, "width" | "height" | "className"> & {
  size?: number;
};

/**
 * Icons shown in Data Manager column headers for a small set of task metrics.
 * Same mapping as `TabColumn.icon` — keep Settings and the live grid in sync.
 * Outline icons with no square behind them, the same ones the History panel uses (FIT-3911).
 */
export function getColumnIconByAlias(alias: string | null | undefined, props: ColumnIconProps = {}) {
  const { size, width = size ?? 20, height = size ?? 20, className } = props;

  switch (alias) {
    case "total_annotations":
      return (
        <AnnotationSubmittedIcon width={width} height={height} className={className ?? "text-accent-grape-base"} />
      );
    case "cancelled_annotations":
      return <ProhibitIcon width={width} height={height} className={className ?? "text-accent-persimmon-base"} />;
    case "total_predictions":
      return <AnnotationPredictionIcon width={width} height={height} className={className ?? "text-accent-fig-base"} />;
    case "reviews_accepted":
      return <ThumbsUpIcon width={width} height={height} className={className ?? "text-accent-kale-base"} />;
    case "reviews_rejected":
      return <ThumbsDownIcon width={width} height={height} className={className ?? "text-accent-persimmon-base"} />;
    case "ground_truth":
      return <StarIcon width={width} height={height} className={className ?? "text-accent-canteloupe-base"} />;
    case "comment_count":
      return <ChatCircleTextIcon width={width} height={height} className={className ?? "text-accent-fig-bold"} />;
    case "unresolved_comment_count":
      return (
        <ChatCircleWarningIcon width={width} height={height} className={className ?? "text-accent-canteloupe-base"} />
      );
    default:
      return null;
  }
}
