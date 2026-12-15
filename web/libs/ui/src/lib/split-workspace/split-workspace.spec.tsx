import { render, fireEvent } from "@testing-library/react";
import { FloatingShelf, SplitWorkspace, WorkspacePane } from "./split-workspace";

describe("SplitWorkspace", () => {
  it("renders hairline-tiled panes with direction and borderless attributes", () => {
    const { container, getByText } = render(
      <SplitWorkspace direction="column" borderless>
        <WorkspacePane surface="inset">Viewport</WorkspacePane>
        <WorkspacePane surface="surface" grow={false}>
          Timeline
        </WorkspacePane>
      </SplitWorkspace>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-direction")).toBe("column");
    expect(root.getAttribute("data-borderless")).toBe("true");
    expect(getByText("Viewport")).toBeTruthy();
    expect(getByText("Timeline")).toBeTruthy();
  });

  it("collapses and expands a FloatingShelf cleanly", () => {
    const { getByRole, queryByText, getByText } = render(
      <SplitWorkspace>
        <WorkspacePane>
          <FloatingShelf edge="top-left" collapsible label="Tools">
            <div>Brush tool</div>
          </FloatingShelf>
        </WorkspacePane>
      </SplitWorkspace>,
    );

    expect(getByText("Brush tool")).toBeTruthy();
    const collapseBtn = getByRole("button", { name: "Collapse Tools" });
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(collapseBtn);
    expect(queryByText("Brush tool")).toBeNull();
    const expandBtn = getByRole("button", { name: "Expand Tools" });
    expect(expandBtn.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(expandBtn);
    expect(getByText("Brush tool")).toBeTruthy();
  });

  it("renders a WorkspacePane hairline header, subtitle, padding and workspace-pane marker", () => {
    const { container, getByText } = render(
      <SplitWorkspace>
        <WorkspacePane
          title="Regions"
          subtitle="4"
          padding="base"
          scroll
          headerActions={<button type="button">Clear</button>}
        >
          <div>Pane body</div>
        </WorkspacePane>
      </SplitWorkspace>,
    );

    const pane = container.querySelector('[data-workspace-pane="true"]');
    expect(pane).toBeTruthy();
    expect(getByText("Regions")).toBeTruthy();
    expect(getByText("4")).toBeTruthy();
    expect(getByText("Clear")).toBeTruthy();
    expect(getByText("Pane body")).toBeTruthy();
  });
});
