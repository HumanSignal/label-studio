import { useRef, useState } from "react";
import { render, fireEvent } from "@testing-library/react";
import { EditorToolbar, EditorToolbarGroup, EditorToolbarMenu, EditorToolbarSeparator } from "./editor-toolbar";

describe("EditorToolbar", () => {
  it("renders start, center, and end slots inside a toolbar landmark", () => {
    const { getByRole, getByText } = render(
      <EditorToolbar
        ariaLabel="Canvas header"
        start={<span>Start</span>}
        center={<span>Center</span>}
        end={<span>End</span>}
      />,
    );

    const toolbar = getByRole("toolbar", { name: "Canvas header" });
    expect(toolbar).toBeTruthy();
    expect(getByText("Start")).toBeTruthy();
    expect(getByText("Center")).toBeTruthy();
    expect(getByText("End")).toBeTruthy();
  });

  it("opens and closes EditorToolbarMenu and closes automatically when disabled", () => {
    function Harness() {
      const [disabled, setDisabled] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setDisabled((v) => !v)}>
            Toggle disabled
          </button>
          <EditorToolbar>
            <EditorToolbarGroup>
              <EditorToolbarMenu id="display" label="Display" disabled={disabled}>
                <div>Menu body</div>
              </EditorToolbarMenu>
              <EditorToolbarSeparator />
            </EditorToolbarGroup>
          </EditorToolbar>
        </div>
      );
    }

    const { getByRole, queryByText, getByText } = render(<Harness />);
    const trigger = getByRole("button", { name: "Display" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(queryByText("Menu body")).toBeNull();

    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(getByText("Menu body")).toBeTruthy();

    fireEvent.click(getByRole("button", { name: "Toggle disabled" }));
    expect(queryByText("Menu body")).toBeNull();
    expect(trigger.hasAttribute("disabled")).toBe(true);

    // Re-enabling must not pop the menu back open by itself.
    fireEvent.click(getByRole("button", { name: "Toggle disabled" }));
    expect(queryByText("Menu body")).toBeNull();
  });

  it("stops Escape propagation from open menu content to outer hotkeys", () => {
    const outerKeyDown = jest.fn();
    function Harness() {
      const scopeRef = useRef<HTMLDivElement>(null);
      return (
        <div ref={scopeRef} onKeyDown={outerKeyDown}>
          <EditorToolbarMenu id="view" label="View" scope={scopeRef}>
            <button type="button">Inside action</button>
          </EditorToolbarMenu>
        </div>
      );
    }

    const { getByRole } = render(<Harness />);
    fireEvent.click(getByRole("button", { name: "View" }));
    const inside = getByRole("button", { name: "Inside action" });
    fireEvent.keyDown(inside, { key: "Escape" });
    expect(outerKeyDown).not.toHaveBeenCalled();
  });
});
