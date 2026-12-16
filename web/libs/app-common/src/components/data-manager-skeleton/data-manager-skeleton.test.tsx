import { describe, expect, it, afterEach } from "bun:test";
import { render, screen } from "@testing-library/react";
import {
  DataManagerGridSkeleton,
  DataManagerInlineProgressBar,
  DataManagerShellSkeleton,
  DataManagerTableRowsSkeleton,
  inferSkeletonColumnKind,
  readSavedDensityRowHeight,
} from "./data-manager-skeleton";

describe("DataManager skeleton components", () => {
  afterEach(() => {
    localStorage.removeItem("dm:table:density");
  });

  it("renders DataManagerShellSkeleton with status role and row placeholders", () => {
    render(<DataManagerShellSkeleton rowCount={6} />);

    expect(screen.getByTestId("dm-shell-skeleton")).toBeInTheDocument();
    expect(screen.getAllByTestId("dm-skeleton-row")).toHaveLength(6);
  });

  it("matches saved density preference for row heights", () => {
    expect(readSavedDensityRowHeight()).toBe(70);

    localStorage.setItem("dm:table:density", "compact");
    expect(readSavedDensityRowHeight()).toBe(50);

    render(<DataManagerTableRowsSkeleton rowCount={3} />);
    const rows = screen.getAllByTestId("dm-skeleton-row");
    expect(rows).toHaveLength(3);
    expect(rows[0].style.height).toBe("50px");
  });

  it("infers semantic skeleton column kinds from DM column descriptors", () => {
    expect(inferSkeletonColumnKind({ id: "select" })).toBe("checkbox");
    expect(inferSkeletonColumnKind({ id: "show-source" })).toBe("action");
    expect(inferSkeletonColumnKind({ id: "tasks:id", alias: "id" })).toBe("id");
    expect(inferSkeletonColumnKind({ id: "tasks:annotators", alias: "annotators" })).toBe("avatars");
    expect(inferSkeletonColumnKind({ id: "tasks:state", type: "TaskState" })).toBe("badge");
    expect(inferSkeletonColumnKind({ id: "tasks:completed_at", type: "Datetime" })).toBe("date");
    expect(inferSkeletonColumnKind({ id: "tasks:agreement", type: "Number" })).toBe("number");
    expect(inferSkeletonColumnKind({ id: "tasks:data.text", type: "String" })).toBe("text");
  });

  it("renders DataManagerGridSkeleton with requested card count", () => {
    render(<DataManagerGridSkeleton columnCount={3} cardCount={6} />);
    const grid = screen.getByTestId("dm-grid-skeleton");
    expect(grid).toBeInTheDocument();
    expect(grid.children).toHaveLength(6);
  });

  it("renders DataManagerInlineProgressBar only when active", () => {
    const { rerender } = render(<DataManagerInlineProgressBar active={false} />);
    expect(screen.queryByTestId("dm-inline-progress")).toBeNull();

    rerender(<DataManagerInlineProgressBar active={true} />);
    expect(screen.getByTestId("dm-inline-progress")).toHaveAttribute("role", "progressbar");
  });
});
