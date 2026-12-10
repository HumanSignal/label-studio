import { describe, expect, it, mock } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { DateTimeInput } from "./Date";

describe("Date filter value", () => {
  it("sends a picked day as its local midnight, in ISO, as the old picker did", () => {
    const onChange = mock();
    render(<DateTimeInput value={null} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-03-04" } });

    expect(onChange).toHaveBeenCalledWith(new Date(2026, 2, 4).toISOString());
  });

  it("sends a date and time read in local time", () => {
    const onChange = mock();
    render(<DateTimeInput time value={null} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-03-04T10:30" } });

    expect(onChange).toHaveBeenCalledWith(new Date(2026, 2, 4, 10, 30).toISOString());
  });

  it("shows a stored value in the input", () => {
    render(<DateTimeInput value={new Date(2026, 2, 4).toISOString()} onChange={() => {}} />);
    expect(screen.getByLabelText("Date")).toHaveValue("2026-03-04");
  });

  it("shows a stored range on the design system's range trigger", () => {
    render(
      <DateTimeInput
        range
        value={{ min: new Date(2026, 2, 4).toISOString(), max: new Date(2026, 2, 9).toISOString() }}
        onChange={() => {}}
      />,
    );
    const trigger = screen.getByTestId("filter-date-range");
    expect(trigger).toHaveTextContent("to");
    expect(trigger).not.toHaveTextContent("Any time");
  });

  it("does not change while disabled", () => {
    const onChange = mock();
    render(<DateTimeInput value={null} onChange={onChange} disabled />);
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-03-04" } });
    expect(onChange).not.toHaveBeenCalled();
  });
});
