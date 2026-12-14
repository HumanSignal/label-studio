import { describe, expect, it, mock } from "bun:test";
import { createRef, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { NumberInput } from "./number-input";

const field = () => screen.getByRole("spinbutton") as HTMLInputElement;

describe("NumberInput", () => {
  it("reports numbers, not strings, and null when emptied", () => {
    const onValueChange = mock();
    render(<NumberInput aria-label="Overlap" defaultValue={3} onValueChange={onValueChange} />);

    fireEvent.change(field(), { target: { value: "12" } });
    fireEvent.change(field(), { target: { value: "" } });
    expect(onValueChange.mock.calls.map((call) => call[0])).toEqual([12, null]);
  });

  it("steps with the buttons and the arrow keys, within min and max", () => {
    const onValueChange = mock();
    render(<NumberInput aria-label="Tasks" defaultValue={9} min={0} max={10} onValueChange={onValueChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Increase" }));
    expect(field().value).toBe("10");
    expect((screen.getByRole("button", { name: "Increase" }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    expect(field().value).toBe("8");
    expect(onValueChange.mock.calls.map((call) => call[0])).toEqual([10, 9, 8]);
  });

  it.each([
    ["min 1", { min: 1 }, 1],
    ["min 0", { min: 0 }, 1],
    ["no min", {}, 1],
    ["min above the step", { min: 5 }, 5],
  ])("steps an empty field with %s to the first allowed value", (_, bounds, expected) => {
    render(<NumberInput aria-label="Limit" defaultValue={null} {...bounds} />);

    fireEvent.click(screen.getByRole("button", { name: "Increase" }));
    expect(field().value).toBe(String(expected));
  });

  it("empties a field below min when empty means no limit, and stops there", () => {
    const onValueChange = mock();
    render(<NumberInput aria-label="Limit" defaultValue={2} min={1} emptyBelowMin onValueChange={onValueChange} />);
    const decrease = () => screen.getByRole("button", { name: "Decrease" }) as HTMLButtonElement;

    fireEvent.click(decrease());
    expect(decrease().disabled).toBe(false);
    fireEvent.click(decrease());
    expect(field().value).toBe("");
    expect(decrease().disabled).toBe(true);
    expect(onValueChange.mock.calls.map((call) => call[0])).toEqual([1, null]);
  });

  it("takes the wide width when asked", () => {
    const { container } = render(<NumberInput aria-label="Limit" wide />);

    expect(container.querySelector("[class*='wide']")).not.toBeNull();
  });

  it("takes the narrow width when asked", () => {
    const { container } = render(<NumberInput aria-label="Weight" narrow max={1} />);

    expect(container.querySelector("[class*='narrow']")).not.toBeNull();
    expect(container.querySelector("[class*='wide']")).toBeNull();
  });

  it("lets the user type freely and clamps when the field is left", () => {
    const onValueChange = mock();
    render(<NumberInput aria-label="Score" defaultValue={50} min={0} max={100} onValueChange={onValueChange} />);

    fireEvent.change(field(), { target: { value: "140" } });
    expect(field().value).toBe("140");
    fireEvent.blur(field());
    expect(field().value).toBe("100");
    expect(onValueChange.mock.calls.at(-1)?.[0]).toBe(100);
  });

  it("with clampTyped off, keeps a typed number out of range so a form can refuse it, and still steps within range", () => {
    const onValueChange = mock();
    render(
      <NumberInput
        aria-label="Days"
        defaultValue={30}
        min={10}
        max={73000}
        clampTyped={false}
        onValueChange={onValueChange}
      />,
    );

    fireEvent.change(field(), { target: { value: "5" } });
    fireEvent.blur(field());
    expect(field().value).toBe("5");
    fireEvent.change(field(), { target: { value: "99999999" } });
    fireEvent.blur(field());
    expect(field().value).toBe("99999999");
    expect(onValueChange.mock.calls.at(-1)?.[0]).toBe(99999999);

    fireEvent.keyDown(field(), { key: "ArrowUp" });
    expect(field().value).toBe("73000");
  });

  it("is the browser's number field, so the browser reads and shows decimals in the user's format", () => {
    render(<NumberInput aria-label="Score" defaultValue={95.5} step={0.1} />);
    expect(field().type).toBe("number");
    expect(field().getAttribute("step")).toBe("any");
    expect(field().value).toBe("95.5");
  });

  it("keeps the value while the browser cannot read the text, and goes back to it when the field is left", () => {
    const onValueChange = mock();
    render(<NumberInput aria-label="Score" defaultValue={95} onValueChange={onValueChange} />);
    const unreadable = (bad: boolean) =>
      Object.defineProperty(field(), "validity", { value: { badInput: bad }, configurable: true });

    fireEvent.focus(field());
    // The browser reports text it cannot read, such as `1,2,3`, as an empty value with badInput.
    unreadable(true);
    fireEvent.change(field(), { target: { value: "" } });
    expect(onValueChange).not.toHaveBeenCalled();
    fireEvent.blur(field());
    unreadable(false);
    expect(field().value).toBe("95");
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("shows the value again when an emptied field is left and its owner keeps the value", () => {
    const Kept = () => {
      const [value, setValue] = useState(20);
      return <NumberInput aria-label="Maximum" value={value} onValueChange={(next) => setValue(next ?? value)} />;
    };
    render(<Kept />);

    fireEvent.change(field(), { target: { value: "" } });
    expect(field().value).toBe("");
    fireEvent.blur(field());
    expect(field().value).toBe("20");
  });

  it("allows callers to override inputMode", () => {
    render(<NumberInput aria-label="Score" defaultValue={3.123} inputMode="decimal" />);
    expect(field().getAttribute("inputmode")).toBe("decimal");
  });

  it("rounds to precision when the field is left", () => {
    render(<NumberInput aria-label="Rate" defaultValue={0} precision={2} step={0.05} />);
    fireEvent.change(field(), { target: { value: "0.256" } });
    fireEvent.blur(field());
    expect(field().value).toBe("0.26");
  });

  it("steps decimals without floating-point noise", () => {
    render(<NumberInput aria-label="Rate" defaultValue={0.1} step={0.2} stepper="compact" />);
    fireEvent.click(screen.getByRole("button", { name: "Increase" }));
    expect(field().value).toBe("0.3");
  });

  it("follows a controlled value", () => {
    function Controlled() {
      const [value, setValue] = useState<number | null>(2);
      return (
        <>
          <NumberInput aria-label="Count" value={value} onValueChange={setValue} />
          <button type="button" onClick={() => setValue(7)}>
            Set seven
          </button>
        </>
      );
    }
    render(<Controlled />);
    fireEvent.click(screen.getByRole("button", { name: "Set seven" }));
    expect(field().value).toBe("7");
    fireEvent.click(screen.getByRole("button", { name: "Increase" }));
    expect(field().value).toBe("8");
  });

  it("exposes its value to assistive technology and forwards the ref to the native input", () => {
    const ref = createRef<HTMLInputElement>();
    render(<NumberInput ref={ref} aria-label="Seats" defaultValue={5} min={1} max={50} />);
    expect(ref.current).toBe(field());
    expect(field().getAttribute("aria-valuenow")).toBe("5");
    expect(field().getAttribute("aria-valuemin")).toBe("1");
    expect(field().getAttribute("aria-valuemax")).toBe("50");
  });

  it("shows the unit, and no buttons with stepper none", () => {
    render(<NumberInput aria-label="Lock" defaultValue={15} unit="minutes" stepper="none" />);
    expect(screen.getByText("minutes")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Increase" })).toBeNull();
  });

  it("renders a label and an error through Field", () => {
    render(<NumberInput label="Overlap" error="Must be at least 1" defaultValue={0} />);
    expect(screen.getByLabelText("Overlap").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Must be at least 1")).toBeTruthy();
  });

  it("takes the wider width when its largest number has five digits", () => {
    const { rerender } = render(<NumberInput aria-label="Days" defaultValue={30} min={10} max={73000} />);
    const frame = () => field().parentElement as HTMLElement;
    const wide = frame().className;
    rerender(<NumberInput aria-label="Days" defaultValue={30} min={10} max={9999} />);
    expect(wide).not.toBe(frame().className);
    expect(wide.split(" ").length).toBe(frame().className.split(" ").length + 1);
  });

  it("takes the wider width when its unit is a word, and keeps the text inset at the end", () => {
    const frame = () => field().parentElement as HTMLElement;
    const classes = () => new Set(frame().className.split(" "));
    const { rerender } = render(<NumberInput aria-label="Time" defaultValue={50} max={100} stepper="none" />);
    const plain = classes();
    rerender(<NumberInput aria-label="Time" defaultValue={50} max={100} unit="Minutes" stepper="none" />);
    const word = [...classes()].filter((c) => !plain.has(c));
    rerender(<NumberInput aria-label="Time" defaultValue={50} max={100} unit="%" stepper="none" />);
    const short = [...classes()].filter((c) => !plain.has(c));
    // A word gets the wide width only; a short unit gets the slot by the edge only.
    expect(word).toHaveLength(1);
    expect(short).toHaveLength(1);
    expect(word[0]).not.toBe(short[0]);
  });
});
