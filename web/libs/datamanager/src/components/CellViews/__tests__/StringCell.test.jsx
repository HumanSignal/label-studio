import { describe, expect, it } from "bun:test";
import { render } from "@testing-library/react";
import { MAX_CELL_TEXT_LENGTH, StringCell, valueToPreview } from "../StringCell";

// A task field like a map of base64 images: megabytes of JSON in one column.
const hugeObject = { image: `data:image/webp;base64,${"A".repeat(200_000)}` };

describe("StringCell", () => {
  it("renders short values in full", () => {
    const { container } = render(<StringCell value={{ title: "Deck" }} />);
    expect(container.textContent).toBe('{"title":"Deck"}');
  });

  it("caps a huge JSON value so the browser doesn't lay out megabytes of text", () => {
    const { container } = render(<StringCell value={hugeObject} />);
    const text = container.textContent;
    expect(text.length).toBeLessThanOrEqual(MAX_CELL_TEXT_LENGTH + 1);
    expect(text.startsWith('{"image":"data:image/webp;base64,AAAA')).toBe(true);
    expect(text.endsWith("…")).toBe(true);
  });

  it("caps a huge plain string", () => {
    const { container } = render(<StringCell value={"x".repeat(50_000)} />);
    expect(container.textContent.length).toBe(MAX_CELL_TEXT_LENGTH + 1);
  });
});

describe("MAX_CELL_TEXT_LENGTH", () => {
  it("covers everything the largest cell can show", () => {
    // A grid card at one card per row fits ~1,900 densely wrapped characters on a 1920 px
    // screen and ~3,400 on a 3440 px ultrawide. The cap must stay well above that.
    expect(MAX_CELL_TEXT_LENGTH).toBeGreaterThanOrEqual(3400 * 2);
  });
});

describe("valueToPreview", () => {
  it.each([
    [null, ""],
    [undefined, ""],
    ["short", "short"],
    [42, "42"],
  ])("leaves %p as %p", (value, expected) => {
    expect(valueToPreview(value)).toBe(expected);
  });

  it("does not split an emoji at the cut", () => {
    const value = `${"z".repeat(MAX_CELL_TEXT_LENGTH - 1)}😀 and more`;
    const preview = valueToPreview(value);
    expect(preview).toBe(`${"z".repeat(MAX_CELL_TEXT_LENGTH - 1)}…`);
    expect(preview).not.toContain("�");
  });

  it.each([
    ["a function (e.g. data.constructor resolved through the prototype chain)", Object],
    ["a symbol", Symbol("x")],
    ["an object whose toJSON returns undefined", { toJSON: () => undefined }],
  ])("renders %s as empty text instead of throwing", (_, value) => {
    expect(valueToPreview(value)).toBe("");
    const { container } = render(<StringCell value={value} />);
    expect(container.textContent).toBe("");
  });

  it("keeps a value of exactly the limit without an ellipsis", () => {
    const value = "y".repeat(MAX_CELL_TEXT_LENGTH);
    expect(valueToPreview(value)).toBe(value);
  });
});
