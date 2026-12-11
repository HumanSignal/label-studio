import { fireEvent, render, screen } from "@testing-library/react";
import { CollapsiblePanel } from "./collapsible-panel";

const looks = ["filled", "ghost"] as const;

describe("CollapsiblePanel", () => {
  describe.each(looks)("%s look", (look) => {
    const renderPanel = () =>
      render(
        <CollapsiblePanel look={look} title="Task" actions={<button type="button">Show All</button>}>
          <div>Row</div>
        </CollapsiblePanel>,
      );

    it("toggles from the chevron button and reports aria-expanded", () => {
      renderPanel();
      const toggle = screen.getByTestId("collapsible-panel-toggle");
      expect(toggle).toHaveAttribute("aria-expanded", "true");

      fireEvent.click(toggle);

      expect(toggle).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByTestId("collapsible-panel-content")).not.toBeInTheDocument();
    });

    it("toggles from the title", () => {
      renderPanel();

      fireEvent.click(screen.getByTestId("collapsible-panel-title"));

      expect(screen.getByTestId("collapsible-panel-toggle")).toHaveAttribute("aria-expanded", "false");
    });

    it("does not toggle when a header extra is clicked", () => {
      renderPanel();

      fireEvent.click(screen.getByRole("button", { name: "Show All" }));

      expect(screen.getByTestId("collapsible-panel-toggle")).toHaveAttribute("aria-expanded", "true");
    });
  });

  it("renders ghost content without a card border and keeps the border on the header", () => {
    render(
      <CollapsiblePanel look="ghost" variant="primary" title="Task">
        <div>Row</div>
      </CollapsiblePanel>,
    );

    const content = screen.getByTestId("collapsible-panel-content");
    expect(content.className).not.toMatch(/border/);
    expect(content.parentElement?.className).not.toMatch(/\bborder\b/);
    const header = screen.getByTestId("collapsible-panel-title").parentElement as HTMLElement;
    expect(header.className).toMatch(/\bborder\b/);
    expect(header.className).toMatch(/border-primary-border-subtlest/);
  });

  it("keeps the card border around filled content", () => {
    render(
      <CollapsiblePanel title="Task">
        <div>Row</div>
      </CollapsiblePanel>,
    );

    const content = screen.getByTestId("collapsible-panel-content");
    expect(content.className).toMatch(/border-t/);
    expect(content.parentElement?.className).toMatch(/\bborder\b/);
  });
});
