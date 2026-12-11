import { render, screen } from "@testing-library/react";

// The template is parsed with the browser's XML tools, and AsyncPage reads the bare `location` while it loads.
globalThis.location ??= window.location;
globalThis.XMLSerializer ??= window.XMLSerializer;
globalThis.DOMParser ??= window.DOMParser;

const ApiProviderModule = await import("../../../providers/ApiProvider");
const { ConfigPage } = await import("./Config");

const config =
  '<View><Image name="img" value="$image"/><RectangleLabels name="tag" toName="img"><Label value="Cat" background="#FF0000"/></RectangleLabels></View>';

describe("Visual labeling setup", () => {
  let consoleError;

  beforeEach(() => {
    spyOn(ApiProviderModule, "useAPI").mockReturnValue({ callApi: mock(async () => ({})) });
    consoleError = spyOn(console, "error");
    render(<ConfigPage config={config} columns={[]} project={{ id: 1 }} onUpdate={() => {}} />);
  });

  it("keeps the label colour picker a bare input inside its swatch", () => {
    expect(screen.getByLabelText("Color of Cat").parentElement?.tagName).toBe("LABEL");
  });

  it("draws the region border width as a small field", () => {
    const field = screen.getByLabelText("Width of region borders").closest("[data-size]");
    expect(field?.getAttribute("data-size")).toBe("small");
  });

  it("renders the manual data field without nesting a block in a paragraph", () => {
    expect(screen.getByLabelText("Data field name").closest("p")).toBeNull();
    const nesting = consoleError.mock.calls.filter((args) =>
      /validateDOMNesting|descendant of <p>/.test(String(args[0])),
    );
    expect(nesting).toEqual([]);
  });
});
