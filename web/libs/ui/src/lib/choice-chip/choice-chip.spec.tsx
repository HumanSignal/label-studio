import { fireEvent, render, screen } from "@testing-library/react";
import { ChoiceChip } from "./choice-chip";

describe("ChoiceChip", () => {
  it("is a named radio by default and a checkbox when several can be selected", () => {
    const { rerender } = render(<ChoiceChip label="Vehicle" selected />);
    expect(screen.getByRole("radio", { name: "Vehicle" })).toHaveAttribute("aria-checked", "true");
    rerender(<ChoiceChip label="Vehicle" selected={false} multiple />);
    expect(screen.getByRole("checkbox", { name: "Vehicle" })).toHaveAttribute("aria-checked", "false");
  });

  it("shows the label colour as a dot and passes it to CSS, never as an inline fill", () => {
    render(<ChoiceChip label="Zone" color="#0D8562" selected />);
    const chip = screen.getByRole("radio", { name: "Zone" });
    expect(chip.style.getPropertyValue("--choice-chip-color")).toBe("#0D8562");
    expect(chip.style.backgroundColor).toBe("");
    expect(screen.getByTestId("choice-chip-dot")).toBeInTheDocument();
  });

  it("marks the legacy solid selection only when selectedColor is given", () => {
    const { rerender } = render(<ChoiceChip label="A" color="#3E6FE3" selected />);
    expect(screen.getByRole("radio")).not.toHaveAttribute("data-solid");
    rerender(<ChoiceChip label="A" color="#3E6FE3" selectedColor="#ffffff" selected />);
    expect(screen.getByRole("radio")).toHaveAttribute("data-solid");
    expect(screen.getByRole("radio").style.getPropertyValue("--choice-chip-selected-color")).toBe("#ffffff");
  });

  it("shows the hotkey as a badge and exposes it as a keyboard shortcut", () => {
    render(<ChoiceChip label="Person" hotkey="3" selected={false} />);
    expect(screen.getByRole("radio", { name: "Person" })).toHaveAttribute("aria-keyshortcuts", "3");
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("clicks unless disabled", () => {
    const onClick = mock();
    const { rerender } = render(<ChoiceChip label="A" selected={false} onClick={onClick} />);
    fireEvent.click(screen.getByRole("radio"));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<ChoiceChip label="A" selected={false} onClick={onClick} disabled />);
    fireEvent.click(screen.getByRole("radio"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders custom content but keeps the label as its name", () => {
    render(
      <ChoiceChip label="Custom" selected={false}>
        <span>Shown</span>
      </ChoiceChip>,
    );
    expect(screen.getByRole("radio", { name: "Custom" })).toHaveTextContent("Shown");
  });
});
