// Initialize the dropdown barrel before its circular trigger dependency.
import "../dropdown/dropdown";
import * as transitionUtils from "@humansignal/core/lib/utils/transition";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DateRangePickerTrigger } from "./date-range-picker-trigger";

type TransitionCallbacks = {
  beforeTransition?: () => void;
  transition?: () => void;
  afterTransition?: () => void;
};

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

describe("DateRangePickerTrigger", () => {
  it("exposes aria-expanded on the trigger when the dropdown opens", async () => {
    render(
      <DateRangePickerTrigger selected={null} inline dataTestId="date-range-trigger">
        <div>Picker panel</div>
      </DateRangePickerTrigger>,
    );

    const trigger = screen.getByTestId("date-range-trigger");
    expect(trigger).toHaveAttribute("aria-haspopup", "true");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);

    await waitFor(() => {
      expect(trigger).toHaveAttribute("aria-expanded", "true");
    });
  });

  it("forwards onToggle when the dropdown opens", async () => {
    const onToggle = mock();

    render(
      <DateRangePickerTrigger selected={null} inline dataTestId="date-range-trigger" onToggle={onToggle}>
        <div>Picker panel</div>
      </DateRangePickerTrigger>,
    );

    fireEvent.click(screen.getByTestId("date-range-trigger"));

    await waitFor(() => {
      expect(onToggle).toHaveBeenCalledWith(true);
    });
  });

  it("keeps the calendar icon at the right edge when the trigger is wider than its label", () => {
    render(
      <DateRangePickerTrigger selected={null} inline dataTestId="date-range-trigger" className="min-w-[320px]">
        <div>Picker panel</div>
      </DateRangePickerTrigger>,
    );

    const trigger = screen.getByTestId("date-range-trigger");
    expect(trigger.className).toMatch(/(^|\s)justify-between(\s|$)/);
    expect(trigger.lastElementChild?.tagName.toLowerCase()).toBe("svg");
  });

  it("keeps standalone chrome (height, border, radius) when className is decorative, and drops it only for ownChrome", () => {
    const { rerender } = render(
      <DateRangePickerTrigger selected={null} inline dataTestId="date-range-trigger">
        <div>Picker panel</div>
      </DateRangePickerTrigger>,
    );

    expect(screen.getByTestId("date-range-trigger").className).toMatch(/\bh-1000\b/);
    expect(screen.getByTestId("date-range-trigger").className).toMatch(/(^|\s)border(\s|$)/);
    expect(screen.getByTestId("date-range-trigger").className).toMatch(/(^|\s)rounded-small(\s|$)/);

    rerender(
      <DateRangePickerTrigger selected={null} inline dataTestId="date-range-trigger" className="custom-trigger">
        <div>Picker panel</div>
      </DateRangePickerTrigger>,
    );

    expect(screen.getByTestId("date-range-trigger").className).toMatch(/\bh-1000\b/);
    expect(screen.getByTestId("date-range-trigger").className).toMatch(/\bcustom-trigger\b/);

    rerender(
      <DateRangePickerTrigger
        selected={null}
        inline
        dataTestId="date-range-trigger"
        className="custom-trigger"
        ownChrome
      >
        <div>Picker panel</div>
      </DateRangePickerTrigger>,
    );

    expect(screen.getByTestId("date-range-trigger").className).not.toMatch(/\bh-1000\b/);
    // The pill shape (flush left, round right) belongs to FilterShell's `.filterShellValueTrigger`; a
    // standalone border/radius utility here ties with it and can win depending on stylesheet order.
    expect(screen.getByTestId("date-range-trigger").className).not.toMatch(/(^|\s)border(\s|$)/);
    expect(screen.getByTestId("date-range-trigger").className).not.toMatch(/(^|\s)border-neutral-border(\s|$)/);
    expect(screen.getByTestId("date-range-trigger").className).not.toMatch(/(^|\s)rounded-small(\s|$)/);
    expect(screen.getByTestId("date-range-trigger").className).toMatch(/\bcustom-trigger\b/);
  });
});
