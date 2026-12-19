import { render } from "@testing-library/react";
import type { ComponentType } from "react";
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
import { getColumnIconByAlias } from "../columnIcons";

/** Same outline icons as the History panel (FIT-3911): no tinted square behind them. */
const EXPECTED: Record<string, ComponentType> = {
  total_annotations: AnnotationSubmittedIcon,
  cancelled_annotations: ProhibitIcon,
  total_predictions: AnnotationPredictionIcon,
  reviews_accepted: ThumbsUpIcon,
  reviews_rejected: ThumbsDownIcon,
  ground_truth: StarIcon,
  comment_count: ChatCircleTextIcon,
  unresolved_comment_count: ChatCircleWarningIcon,
};

const drawingOf = (Icon: ComponentType) => render(<Icon />).container.querySelector("svg")?.innerHTML;

describe("getColumnIconByAlias", () => {
  it.each(Object.keys(EXPECTED))("returns the design-approved icon for %s", (alias) => {
    const { container } = render(<>{getColumnIconByAlias(alias)}</>);
    expect(container.querySelector("svg")?.innerHTML).toBe(drawingOf(EXPECTED[alias]));
  });

  it("keeps the requested size and the metric colour", () => {
    const { container } = render(<>{getColumnIconByAlias("reviews_rejected", { size: 16 })}</>);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("16");
    expect(svg?.getAttribute("height")).toBe("16");
    expect(svg?.getAttribute("class")).toContain("text-accent-persimmon-base");
  });

  it("returns null for columns without a header icon", () => {
    expect(getColumnIconByAlias("id")).toBeNull();
    expect(getColumnIconByAlias(undefined)).toBeNull();
  });
});
