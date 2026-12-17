import type { SVGProps } from "react";
import {
  PredictionCountIcon,
  AnnotationCountIcon,
  LsCommentsIcon,
  LsUnresolvedCommentsIcon,
  LsConsensusIcon,
  LsSkippedIcon,
  LsGroundTruthIcon,
  LsReviewRejectedIcon,
  LsReviewAcceptedIcon,
} from "@humansignal/icons";

type ColumnIconProps = Pick<SVGProps<SVGSVGElement>, "width" | "height" | "className"> & {
  size?: number;
};

/**
 * Icons shown in Data Manager column headers for a small set of task metrics.
 * Same mapping as `TabColumn.icon` — keep Settings and the live grid in sync.
 * The count tiles are distinct from the individual events in History.
 */
export function getColumnIconByAlias(alias: string | null | undefined, props: ColumnIconProps = {}) {
  const { size, width = size ?? 20, height = size ?? 20, className } = props;

  switch (alias) {
    case "total_annotations":
      return <AnnotationCountIcon width={width} height={height} className={className ?? "text-primary-icon"} />;
    case "cancelled_annotations":
      return <LsSkippedIcon width={width} height={height} className={className ?? "text-negative-icon"} />;
    case "total_predictions":
      return <PredictionCountIcon width={width} height={height} className={className ?? "text-accent-plum-bold"} />;
    case "agreement":
      return <LsConsensusIcon width={width} height={height} className={className ?? "text-positive-icon"} />;
    case "reviews_accepted":
      return <LsReviewAcceptedIcon width={width} height={height} className={className ?? "text-positive-icon"} />;
    case "reviews_rejected":
      return <LsReviewRejectedIcon width={width} height={height} className={className ?? "text-negative-icon"} />;
    case "ground_truth":
      return <LsGroundTruthIcon width={width} height={height} className={className ?? "text-warning-icon"} />;
    case "comment_count":
      return <LsCommentsIcon width={width} height={height} className={className ?? "text-accent-fig-bold"} />;
    case "unresolved_comment_count":
      return <LsUnresolvedCommentsIcon width={width} height={height} className={className ?? "text-warning-icon"} />;
    default:
      return null;
  }
}
