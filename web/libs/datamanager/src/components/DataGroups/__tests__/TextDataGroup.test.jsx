import { describe, expect, it } from "bun:test";
import { render } from "@testing-library/react";
import { MAX_CELL_TEXT_LENGTH } from "../../CellViews/StringCell";
import { TextDataGroup } from "../TextDataGroup";

const hugeObject = { font: `data:font/woff2;base64,${"B".repeat(200_000)}` };

describe("TextDataGroup", () => {
  it("renders short values in full, with the same title", () => {
    const { container } = render(<TextDataGroup value={{ title: "Deck" }} />);
    const el = container.firstChild;
    expect(el.textContent).toBe('{"title":"Deck"}');
    expect(el.getAttribute("title")).toBe('{"title":"Deck"}');
  });

  it("renders a prototype function value (e.g. data.toString) as empty text instead of throwing", () => {
    const { container } = render(<TextDataGroup value={Object.prototype.toString} hasImage={false} />);
    expect(container.firstChild.textContent).toBe("");
  });

  it("caps the text and the title of a huge JSON value", () => {
    const { container } = render(<TextDataGroup value={hugeObject} hasImage />);
    const el = container.firstChild;
    expect(el.textContent.length).toBeLessThanOrEqual(MAX_CELL_TEXT_LENGTH + 1);
    expect(el.textContent.endsWith("…")).toBe(true);
    expect(el.getAttribute("title").length).toBeLessThanOrEqual(MAX_CELL_TEXT_LENGTH + 1);
  });
});
