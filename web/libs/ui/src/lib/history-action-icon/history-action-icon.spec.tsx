import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { ComponentType } from "react";
import {
  AnnotationDraftIcon,
  AnnotationPredictionIcon,
  AnnotationPropagatedIcon,
  AnnotationSubmittedIcon,
  AnnotationUpdatedIcon,
  DownloadSimpleIcon,
  ProhibitIcon,
  LsReviewRejectedIcon,
  LsReviewAcceptedIcon,
  XIcon,
} from "@humansignal/icons";
import { HISTORY_ACTIONS, HistoryActionIcon, type HistoryAction } from "./history-action-icon";

/** The expected icon and colour for every history action. */
const EXPECTED: Record<HistoryAction, { icon: ComponentType; variant: string }> = {
  submitted: { icon: AnnotationSubmittedIcon, variant: "info" },
  updated: { icon: AnnotationUpdatedIcon, variant: "info" },
  draft_created: { icon: AnnotationDraftIcon, variant: "info" },
  accepted: { icon: LsReviewAcceptedIcon, variant: "positive" },
  fixed_and_accepted: { icon: LsReviewAcceptedIcon, variant: "positive" },
  rejected: { icon: LsReviewRejectedIcon, variant: "negative" },
  skipped: { icon: ProhibitIcon, variant: "negative" },
  deleted_review: { icon: XIcon, variant: "negative" },
  imported: { icon: DownloadSimpleIcon, variant: "info" },
  propagated_annotation: { icon: AnnotationPropagatedIcon, variant: "info" },
  prediction: { icon: AnnotationPredictionIcon, variant: "prediction" },
};

const drawingOf = (Icon: ComponentType) => render(<Icon />).container.querySelector("svg")?.innerHTML;

describe("HistoryActionIcon", () => {
  it.each(HISTORY_ACTIONS)("draws %s with its design-approved outline icon and colour", (action) => {
    render(<HistoryActionIcon action={action} />);

    const icon = screen.getByTestId("history-action-icon");
    expect(icon).toHaveAttribute("data-action", action);
    expect(icon).toHaveAttribute("data-variant", EXPECTED[action].variant);
    // Decorative: the action label is always rendered as text next to it.
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(icon.querySelector("svg")?.innerHTML).toBe(drawingOf(EXPECTED[action].icon));
  });

  it("renders nothing for an unknown action", () => {
    const { container } = render(<HistoryActionIcon action={"something_new" as HistoryAction} />);
    expect(container).toBeEmptyDOMElement();
  });
});
