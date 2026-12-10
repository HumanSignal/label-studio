import { describe, expect, it, mock } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { COLOR_SWATCH_PRESETS, ColorSwatchGroup } from "./color-swatch-group";

describe("ColorSwatchGroup", () => {
  it("renders the presets as native radios named by their colour, in a group named by its label", () => {
    render(<ColorSwatchGroup label="Color" value="#78B757" />);

    expect(screen.getByRole("group", { name: "Color" }).tagName).toBe("FIELDSET");
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios.map((radio) => radio.getAttribute("aria-label"))).toEqual(COLOR_SWATCH_PRESETS.map((p) => p.name));
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1);
    expect((screen.getByRole("radio", { name: "Kiwi" }) as HTMLInputElement).checked).toBe(true);
  });

  it("matches the value whatever its case, and shows the first preset when there is none", () => {
    const { rerender } = render(<ColorSwatchGroup aria-label="Color" value="#78b757" />);
    expect((screen.getByRole("radio", { name: "Kiwi" }) as HTMLInputElement).checked).toBe(true);

    rerender(<ColorSwatchGroup aria-label="Color" value={null} />);
    expect((screen.getByRole("radio", { name: "Neutral" }) as HTMLInputElement).checked).toBe(true);
  });

  it("reports the preset's value when one is picked", () => {
    const onValueChange = mock();
    render(<ColorSwatchGroup aria-label="Color" value="#FFFFFF" onValueChange={onValueChange} />);

    fireEvent.click(screen.getByRole("radio", { name: "Grape" }));
    expect(onValueChange).toHaveBeenCalledWith("#6D87F1");
  });

  it("commits a custom colour when its picker closes, not on every change, in upper case", () => {
    const onValueChange = mock();
    render(<ColorSwatchGroup aria-label="Color" value="#ABCDEF" onValueChange={onValueChange} />);

    const custom = screen.getByLabelText("Change custom color: #ABCDEF");
    expect(custom).toHaveValue("#abcdef");
    expect(screen.getAllByRole("radio").some((radio) => (radio as HTMLInputElement).checked)).toBe(false);

    fireEvent.focus(custom);
    fireEvent.change(custom, { target: { value: "#123456" } });
    expect(onValueChange).not.toHaveBeenCalled();
    fireEvent.blur(custom);
    expect(onValueChange).toHaveBeenCalledWith("#123456");
  });

  it("offers the custom colour only when allowed", () => {
    render(<ColorSwatchGroup aria-label="Color" allowCustom={false} />);
    expect(screen.queryByLabelText("Set a custom color")).toBeNull();
  });

  it("takes its own presets", () => {
    const onValueChange = mock();
    render(
      <ColorSwatchGroup
        aria-label="Color"
        presets={[
          { value: "#111111", name: "Ink" },
          { value: "#EEEEEE", name: "Paper" },
        ]}
        onValueChange={onValueChange}
      />,
    );
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    fireEvent.click(screen.getByRole("radio", { name: "Paper" }));
    expect(onValueChange).toHaveBeenCalledWith("#EEEEEE");
  });

  it("disables every swatch and the custom colour", () => {
    render(<ColorSwatchGroup aria-label="Color" disabled />);
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
    expect(screen.getByLabelText("Set a custom color")).toBeDisabled();
  });

  it("works uncontrolled from a default value", () => {
    render(<ColorSwatchGroup aria-label="Color" defaultValue="#FF7557" variant="condensed" />);
    fireEvent.click(screen.getByRole("radio", { name: "Plum" }));
    expect((screen.getByRole("radio", { name: "Plum" }) as HTMLInputElement).checked).toBe(true);
  });
});
