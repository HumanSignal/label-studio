import * as transitionUtils from "@humansignal/core/lib/utils/transition";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DateRangePicker } from "./date-range-picker";
import { DateRangePickerTrigger } from "./date-range-picker-trigger";
import type { DateOrDateTimeRange } from "./date-utils";

type TransitionCallbacks = {
  beforeTransition?: () => void;
  transition?: () => void;
  afterTransition?: () => void;
};

const initialDates: DateOrDateTimeRange = {
  start: { day: 10, month: 8, year: 2026 },
  end: { day: 12, month: 8, year: 2026 },
};

const neverMode = (overrides: { selected?: boolean; onChange?: () => void } = {}) => ({
  label: "Never",
  summary: "Never active",
  selected: overrides.selected,
  onChange: overrides.onChange ?? mock(),
});

const nullButton = () => screen.getByTestId("datetime-sidebar-button-null");

beforeEach(() => {
  const runTransitionSync = (_element: unknown, callbacks: TransitionCallbacks) => {
    callbacks.beforeTransition?.();
    callbacks.transition?.();
    callbacks.afterTransition?.();
  };
  spyOn(transitionUtils, "aroundTransition").mockImplementation(
    runTransitionSync as typeof transitionUtils.aroundTransition,
  );
});

describe("DateRangePicker lifecycle", () => {
  it("leaves focus on the next control while the picker closes", () => {
    useFakeTimers();
    try {
      render(
        <>
          <DateRangePicker initialDates={initialDates} setAppliedDates={mock()} />
          <button type="button">Next action</button>
        </>,
      );
      const next = screen.getByRole("button", { name: "Next action" });
      act(() => next.focus());
      act(() => advanceTimersByTime(100));
      expect(next).toHaveFocus();
    } finally {
      useRealTimers();
    }
  });

  it("does not carry invalid input into a new picker", () => {
    const picker = <DateRangePicker initialDates={initialDates} setAppliedDates={mock()} hasSelection={false} />;
    const first = render(picker);
    const start = screen.getAllByTestId("date-input")[0];
    fireEvent.change(start, { target: { value: "invalid" } });
    fireEvent.blur(start);
    expect(screen.getByRole("button", { name: "Apply date" })).toBeDisabled();
    first.unmount();
    render(picker);
    expect(screen.getByRole("button", { name: "Apply date" })).toBeEnabled();
  });
});

describe("DateRangePicker nullMode", () => {
  it("keeps the sidebar presets-only when no nullMode is given", () => {
    render(<DateRangePicker initialDates={initialDates} setAppliedDates={mock()} />);

    expect(screen.queryByTestId("datetime-sidebar-button-null")).toBeNull();
    expect(screen.getByTestId("datetime-sidebar-button-today")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply date" })).toHaveTextContent("Apply Range");
  });

  it("stays unselected while the range is the answer", () => {
    render(<DateRangePicker initialDates={initialDates} setAppliedDates={mock()} nullMode={neverMode()} />);

    expect(nullButton()).toHaveTextContent("Never");
    expect(nullButton()).toHaveClass("look-ghost");
    expect(screen.getByTestId("days-selected")).toHaveTextContent("3 days");
    expect(screen.getByRole("button", { name: "Apply date" })).toBeDisabled();
  });

  it("takes the calendar out of reach while it is the applied answer", () => {
    render(
      <DateRangePicker initialDates={initialDates} setAppliedDates={mock()} nullMode={neverMode({ selected: true })} />,
    );

    expect(nullButton()).toHaveClass("look-filled");
    expect(screen.getByTestId("days-selected")).toHaveTextContent("Never active");
    expect(screen.getByTestId("time-toggle")).toBeDisabled();
  });

  it("commits on Apply, not on selection", async () => {
    const onChange = mock();
    const setAppliedDates = mock();

    render(
      <DateRangePickerTrigger selected={null} inline dataTestId="date-range-trigger">
        <DateRangePicker
          initialDates={initialDates}
          setAppliedDates={setAppliedDates}
          nullMode={neverMode({ onChange })}
        />
      </DateRangePickerTrigger>,
    );

    fireEvent.click(screen.getByTestId("date-range-trigger"));
    fireEvent.click(await screen.findByTestId("datetime-sidebar-button-null"));

    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Apply date" }));

    expect(onChange).toHaveBeenCalledWith(true);
    // "Never" carries no range, so the picker must not also push dates the filter would ignore.
    expect(setAppliedDates).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("date-range-trigger")).toHaveAttribute("aria-expanded", "false");
    });
  });

  it("hands the answer back to the range when it is re-picked", () => {
    const onChange = mock();

    render(
      <DateRangePicker
        initialDates={initialDates}
        setAppliedDates={mock()}
        nullMode={neverMode({ selected: true, onChange })}
      />,
    );

    fireEvent.click(nullButton());

    expect(nullButton()).toHaveClass("look-ghost");
    expect(screen.getByTestId("days-selected")).toHaveTextContent("3 days");

    fireEvent.click(screen.getByRole("button", { name: "Apply date" }));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("discards a pending selection when the picker is cancelled", async () => {
    const onChange = mock();

    render(
      <DateRangePickerTrigger selected={null} inline dataTestId="date-range-trigger">
        <DateRangePicker initialDates={initialDates} setAppliedDates={mock()} nullMode={neverMode({ onChange })} />
      </DateRangePickerTrigger>,
    );

    fireEvent.click(screen.getByTestId("date-range-trigger"));
    fireEvent.click(await screen.findByTestId("datetime-sidebar-button-null"));
    fireEvent.click(screen.getByRole("button", { name: "Close date picker" }));

    expect(onChange).not.toHaveBeenCalled();
    expect(nullButton()).toHaveClass("look-ghost");
  });

  it("drops the selection when a range preset is picked", () => {
    const onChange = mock();
    const setAppliedDates = mock();

    render(
      <DateRangePicker
        initialDates={initialDates}
        setAppliedDates={setAppliedDates}
        nullMode={neverMode({ selected: true, onChange })}
      />,
    );

    fireEvent.click(screen.getByTestId("datetime-sidebar-button-today"));

    expect(nullButton()).toHaveClass("look-ghost");

    fireEvent.click(screen.getByRole("button", { name: "Apply date" }));

    expect(onChange).toHaveBeenCalledWith(false);
    expect(setAppliedDates).toHaveBeenCalledTimes(1);
  });

  it("restores the applied answer on Reset", () => {
    render(<DateRangePicker initialDates={initialDates} setAppliedDates={mock()} nullMode={neverMode()} />);

    fireEvent.click(nullButton());
    fireEvent.click(screen.getByRole("button", { name: "Reset date" }));

    expect(nullButton()).toHaveClass("look-ghost");
    expect(screen.getByRole("button", { name: "Apply date" })).toBeDisabled();
  });
});

describe("DateRangePicker with nothing applied", () => {
  it("applies the prefilled range as is", () => {
    const setAppliedDates = mock();
    render(<DateRangePicker initialDates={initialDates} setAppliedDates={setAppliedDates} hasSelection={false} />);

    const apply = screen.getByRole("button", { name: "Apply date" });
    expect(apply).toBeEnabled();
    fireEvent.click(apply);

    expect(setAppliedDates).toHaveBeenCalledTimes(1);
  });

  it("keeps Apply disabled for an unchanged range that is already applied", () => {
    render(<DateRangePicker initialDates={initialDates} setAppliedDates={mock()} />);

    expect(screen.getByRole("button", { name: "Apply date" })).toBeDisabled();
  });
});

describe("DateRangePicker applyDisabled", () => {
  it("keeps Apply disabled for a changed range while the caller blocks it", () => {
    render(<DateRangePicker initialDates={initialDates} setAppliedDates={mock()} hasSelection={false} applyDisabled />);

    expect(screen.getByRole("button", { name: "Apply date" })).toBeDisabled();
  });

  it("enables Apply again once the caller allows it", () => {
    const { rerender } = render(
      <DateRangePicker initialDates={initialDates} setAppliedDates={mock()} hasSelection={false} applyDisabled />,
    );
    rerender(<DateRangePicker initialDates={initialDates} setAppliedDates={mock()} hasSelection={false} />);

    expect(screen.getByRole("button", { name: "Apply date" })).toBeEnabled();
  });
});

describe("DateRangePicker with an incomplete range", () => {
  it("falls back to the last 7 days instead of failing", () => {
    const incomplete = { start: { day: 10, month: 8, year: 2026 } } as unknown as DateOrDateTimeRange;

    render(<DateRangePicker initialDates={incomplete} setAppliedDates={mock()} />);

    expect(screen.getByTestId("days-selected")).toHaveTextContent("7 days");
  });
});

describe("DateRangePicker test hooks", () => {
  it("exposes a stable test id on its root for end-to-end locators", () => {
    render(<DateRangePicker initialDates={initialDates} setAppliedDates={mock()} />);

    expect(screen.getByTestId("date-range-picker-calendar")).toBeInTheDocument();
  });
});

describe("DateRangePicker calendar clicks", () => {
  const monthWrappers = () => Array.from(document.querySelectorAll<HTMLElement>("#month_wrapper"));
  const dayIn = (wrapper: HTMLElement, day: number) =>
    Array.from(wrapper.querySelectorAll<HTMLElement>("div")).find(
      (el) => el.childElementCount === 0 && el.textContent === String(day),
    ) as HTMLElement;

  it("keeps the day under the pointer when the focused date input blurs", () => {
    render(<DateRangePicker initialDates={initialDates} setAppliedDates={mock()} />);
    const september = monthWrappers()[0];
    const day = dayIn(september, 3);
    const start = screen.getAllByTestId("date-input")[0];

    act(() => start.focus());
    fireEvent.blur(start);

    expect(day.isConnected).toBe(true);
  });

  it("sets the start with the first click and the end with the second", () => {
    render(<DateRangePicker initialDates={initialDates} setAppliedDates={mock()} />);
    const [start, end] = screen.getAllByTestId("date-input") as HTMLInputElement[];

    fireEvent.click(dayIn(monthWrappers()[0], 3));
    fireEvent.click(dayIn(monthWrappers()[0], 5));

    expect(start.value).toBe("2026-09-03");
    expect(end.value).toBe("2026-09-05");
  });
});
