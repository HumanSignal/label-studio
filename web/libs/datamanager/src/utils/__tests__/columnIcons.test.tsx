import { render } from "@testing-library/react";
import type { ComponentType } from "react";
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
import { getColumnIconByAlias } from "../columnIcons";

const EXPECTED: Record<string, ComponentType> = {
  total_annotations: AnnotationCountIcon,
  cancelled_annotations: LsSkippedIcon,
  total_predictions: PredictionCountIcon,
  agreement: LsConsensusIcon,
  reviews_accepted: LsReviewAcceptedIcon,
  reviews_rejected: LsReviewRejectedIcon,
  ground_truth: LsGroundTruthIcon,
  comment_count: LsCommentsIcon,
  unresolved_comment_count: LsUnresolvedCommentsIcon,
};

const drawingOf = (Icon: ComponentType) => render(<Icon />).container.querySelector("svg")?.innerHTML;

describe("getColumnIconByAlias", () => {
  it.each(Object.keys(EXPECTED))("returns the design-approved icon for %s", (alias) => {
    const { container } = render(<>{getColumnIconByAlias(alias)}</>);
    expect(container.querySelector("svg")).not.toBeNull();
    expect(container.querySelector("svg")?.innerHTML).toBe(drawingOf(EXPECTED[alias]));
  });

  it("keeps the requested size and the metric colour", () => {
    const { container } = render(<>{getColumnIconByAlias("reviews_rejected", { size: 16 })}</>);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("16");
    expect(svg?.getAttribute("height")).toBe("16");
    expect(svg?.getAttribute("class")).toContain("text-negative-icon");
  });

  it("returns null for columns without a header icon", () => {
    expect(getColumnIconByAlias("id")).toBeNull();
    expect(getColumnIconByAlias("agreement_selected")).toBeNull();
    expect(getColumnIconByAlias("dimension_agreement_quality")).toBeNull();
    expect(getColumnIconByAlias(undefined)).toBeNull();
  });
});
