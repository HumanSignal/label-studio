import { useEffect, useRef, useState } from "react";
import { useDropdown } from "../dropdown";
import {
  calculateDisplayMonthsFromSelection,
  convertDateToNumbers,
  type DateOrDateTimeByNumbers,
  type DateOrDateTimeRange,
  type DateTimeRange,
  Field,
  fillTime,
  formatDateByNumbers,
  formatDateString,
  type FormDateValues,
  getNumberOfDaysBetweenDatesToDisplay,
  incrementMonth,
  normalizeSelection,
  removeTimeFromRange,
  type Selected,
  Side,
} from "./date-utils";
import { MonthCarousel } from "./month-carousel";
import { CalendarPicker } from "./calendar-picker";
import { Toggle } from "../toggle/toggle";
import { Button } from "../button/button";
import { Space } from "../space/space";
import { Sidebar } from "./sidebar";
import { DateTimeInput } from "./date-time-input";
import { rangeSetters } from "./range-setters";
import { Typography } from "../typography/typography";
import styles from "./date-range-picker.module.css";

const today = new Date();
const month = today.getMonth();
const year = today.getFullYear();

type VisibleCalendars = {
  month: number;
  year: number;
};

const defaultValue: { start: VisibleCalendars; end: VisibleCalendars } = {
  start: incrementMonth({ month, year, changeValue: -1 }),
  end: {
    month,
    year,
  },
};

const todayNumbers = convertDateToNumbers(today);
const todayFormValues = formatDateByNumbers({
  start: todayNumbers,
  end: todayNumbers,
});

const dateInputIds = ["#start-input", "#end-input"];

const isDatePart = (date: unknown) => {
  const part = date as Partial<DateOrDateTimeByNumbers> | undefined;
  return typeof part?.day === "number" && typeof part.month === "number" && typeof part.year === "number";
};

const isCompleteRange = (range: DateOrDateTimeRange | undefined): range is DateOrDateTimeRange =>
  isDatePart(range?.start) && isDatePart(range?.end);

const toTimestamp = (date: DateOrDateTimeByNumbers, useTime: boolean) => {
  const hour = useTime && "hour" in date ? (date.hour ?? 0) : 0;
  const minute = useTime && "minute" in date ? (date.minute ?? 0) : 0;
  return new Date(date.year, date.month, date.day, hour, minute).getTime();
};

const isStartAfterEnd = (range: Selected | undefined, useTime: boolean) => {
  if (!range?.start || !range?.end) return false;
  return toTimestamp(range.start, useTime) > toTimestamp(range.end, useTime);
};

const initialValidity = {
  [Side.start]: { [Field.date]: true, [Field.time]: true },
  [Side.end]: { [Field.date]: true, [Field.time]: true },
};

type DateRangePickerProps = {
  /**
   * Initial date range to display in the picker.
   * If the dates include `hour` and `minute` properties, time mode will be enabled by default.
   */
  initialDates: DateOrDateTimeRange;
  /**
   * Callback invoked when the user applies a date range selection.
   * @param selected - The selected date range (with or without time depending on time mode)
   * @param datesString - Formatted date strings for display purposes
   */
  setAppliedDates: (selected: DateOrDateTimeRange, datesString: { fromString: string; toString: string }) => void;
  /**
   * Optional creation date used to enable the "All Time" preset option in the sidebar.
   * When provided, an "All Time" button will appear that selects a range from the creation date to today.
   * This is useful for filtering data from when an entity (e.g., project, organization) was created.
   * @example
   * ```tsx
   * <DateRangePicker
   *   creationDate={new Date(project.created_at)}
   *   initialDates={dateRange}
   *   setAppliedDates={handleDates}
   * />
   * ```
   */
  creationDate?: Date;
  /**
   * Optional callback invoked when a floating range preset (e.g., "Last 7 days", "All Time") is selected.
   * This allows the parent component to track which preset is currently active.
   * @param key - The key of the selected preset (e.g., "lastSeven", "allTime"), or undefined if custom dates are selected
   */
  setFloatingNowRange?: (key: string | undefined) => void;
  /**
   * Optional callback invoked after a range is applied, with the preset it came from (undefined for custom dates)
   * and whether time was included.
   */
  onApply?: (selected: DateOrDateTimeRange, details: { preset: string | undefined; timeMode: boolean }) => void;
  /**
   * Optional key of the currently active floating range preset.
   * When provided, the corresponding preset button in the sidebar will be highlighted.
   */
  floatingRangeKey?: string;
  /**
   * Whether the picker is displayed in standalone mode (not inside a dropdown).
   * When `true`, a border will be applied to the picker container.
   * @default false
   */
  standalone?: boolean;
  /**
   * Optional callback invoked when the Clear button is clicked.
   * When provided, a Clear button will appear in the footer to set dates to null.
   */
  onClear?: () => void;
  /**
   * Whether there is currently a date selection (not null).
   * Used to enable/disable the Clear button.
   * @default true
   */
  hasSelection?: boolean;
  /**
   * Optional answer the calendar cannot express (e.g. "Never" for an unset date). It renders under
   * the range presets and takes the calendar out of reach while selected. Omit to stay range-only.
   */
  /**
   * Keeps Apply disabled while the caller's other selections are invalid (e.g. no project picked).
   * @default false
   */
  applyDisabled?: boolean;
  nullMode?: {
    label: string;
    /** Footer copy shown in place of the day count while it is selected. */
    summary?: string;
    /** Whether it is the applied answer. */
    selected?: boolean;
    /** Called on Apply — `false` when the answer went back to the calendar range. */
    onChange: (selected: boolean) => void;
  };
};

export const DateRangePicker = ({
  creationDate,
  setAppliedDates,
  onApply,
  setFloatingNowRange,
  floatingRangeKey: initialFloatingRangeKey,
  standalone = false,
  onClear,
  hasSelection = true,
  nullMode,
  applyDisabled = false,
  initialDates: requestedDates,
}: DateRangePickerProps) => {
  // A caller can pass a partial range while its own state initializes; show a usable default instead.
  const initialDates = isCompleteRange(requestedDates)
    ? requestedDates
    : rangeSetters(creationDate, false).lastSeven.newRange();
  const initialDatesWithTime = fillTime(initialDates);
  const initialFormDates = formatDateByNumbers(initialDatesWithTime);
  const [selectedDates, setSelectedDates] = useState<Selected>(initialDatesWithTime);
  const [visibleCalendars, setVisibleCalendars] = useState(
    initialDates ? calculateDisplayMonthsFromSelection(initialDatesWithTime) : defaultValue,
  );
  const [formValuesDate, setFormValuesDate] = useState<FormDateValues>(
    initialDates ? { ...initialFormDates } : todayFormValues,
  );
  const hasInitialTime = initialDates?.start.hour !== undefined;
  const [timeMode, setTimeMode] = useState<boolean>(hasInitialTime);
  const timeModeChanged = hasInitialTime !== timeMode;
  const dateChanged = JSON.stringify(initialFormDates) !== JSON.stringify(formValuesDate);
  const [canApply, setCanApply] = useState(initialValidity);
  const validDates = Object.values(canApply).every((side) => side[Field.date] && (!timeMode || side[Field.time]));
  const validOrder = !isStartAfterEnd(selectedDates, timeMode);
  const [resetTime, setTimeReset] = useState<boolean>(false);
  const [startOrEnd, setStartOrEnd] = useState<0 | 1 | undefined>();
  const [floatingRangeKey, setFloatingRangeKey] = useState<string | undefined>(initialFloatingRangeKey);
  const appliedNull = Boolean(nullMode?.selected);
  const [pendingNull, setPendingNull] = useState(appliedNull);
  const dropdown = useDropdown();
  const inputsRef = useRef<HTMLDivElement>(null);
  const calendarBodyRef = useRef<HTMLDivElement>(null);

  const rangePending = !pendingNull;
  const modeChanged = pendingNull !== appliedNull;

  useEffect(() => {
    setPendingNull(appliedNull);
  }, [appliedNull]);

  // The calendar cannot answer "Never", so take it out of pointer and tab reach entirely rather
  // than leaving a range on screen that the filter is not using.
  useEffect(() => {
    const body = calendarBodyRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (body) body.inert = pendingNull;
  }, [pendingNull]);

  // Focus while the picker owns the interaction. A delayed callback can
  // otherwise dismiss the next menu while this picker is animating out.
  useEffect(() => {
    if (rangePending && startOrEnd === undefined) {
      inputsRef.current?.querySelector<HTMLInputElement>(dateInputIds[0])?.focus();
    }
  }, [rangePending, startOrEnd]);

  const handleCalenderSelectionChange = (newSelected: DateOrDateTimeByNumbers, suppressFocusSwitch?: boolean) => {
    const selectionSelection = startOrEnd ? { end: newSelected } : { start: newSelected };
    const newSelectedState = { ...selectedDates, ...selectionSelection };
    const newSelectedNormalized = normalizeSelection(newSelectedState, newSelected, selectedDates);

    handleDateSelection(newSelectedNormalized);
    if (!suppressFocusSwitch) inputsRef.current?.querySelector<HTMLInputElement>(dateInputIds[1])?.focus();
    setFloatingRangeKey(undefined);
  };

  const handleDateSelection = (range: DateOrDateTimeRange) => {
    setPendingNull(false);
    setCanApply(initialValidity);
    setFormValuesDate({ ...formatDateByNumbers(range as DateTimeRange) });
    const mergedWithExisting = selectedDates
      ? {
          start: { ...selectedDates.start, ...range.start },
          end: { ...selectedDates.end, ...range.end },
        }
      : (range as Selected);

    setSelectedDates(mergedWithExisting);
    const selectedMonths = calculateDisplayMonthsFromSelection(range);

    setVisibleCalendars(selectedMonths);
  };

  const changeMonth = ({ month, year }: { month: number; year: number }, calendar: number) => {
    const changedCalendar = calendar === 0 ? { start: { month, year } } : { end: { month, year } };

    setVisibleCalendars({ ...visibleCalendars, ...changedCalendar });
  };

  const handleDateFromSidebar = (range: DateOrDateTimeRange, key: string) => {
    setStartOrEnd(0);
    handleDateSelection(range);
    setFloatingRangeKey(key);
  };

  const handleApply = () => {
    if (pendingNull) {
      nullMode?.onChange(true);
      dropdown?.close();
      return;
    }
    if (!selectedDates || !validDates || !validOrder) return;
    if (modeChanged) nullMode?.onChange(false);
    const { start: startDate, end: endDate } = selectedDates;
    const fromString = formatDateString({ date: startDate, useTime: timeMode, showMeridian: true });
    const toString = formatDateString({ date: endDate, useTime: timeMode, showMeridian: true });
    const selectedModeAdjusted = timeMode ? selectedDates : removeTimeFromRange(selectedDates);

    setAppliedDates(selectedModeAdjusted, { fromString, toString });
    setFloatingNowRange && setFloatingNowRange(floatingRangeKey);
    onApply?.(selectedModeAdjusted, { preset: floatingRangeKey, timeMode });
    dropdown?.close();
  };

  const handleSetCanApply = (side: Side, field: Field, value: boolean) => {
    setCanApply((current) => ({ ...current, [side]: { ...current[side], [field]: value } }));
  };

  const { value: numberOfDaysValue, text: numberOfDaysText } = getNumberOfDaysBetweenDatesToDisplay(selectedDates);
  // With nothing applied (`hasSelection` false) the prefilled range is only a suggestion, so it can be applied as is.
  const applyEnabled =
    !applyDisabled &&
    (rangePending
      ? (dateChanged || timeModeChanged || modeChanged || !hasSelection) && validDates && validOrder
      : modeChanged);

  return (
    <div
      className={`${styles.datePickerCalendar} ${standalone ? styles.standalone : ""}`}
      data-testid="date-range-picker-calendar"
    >
      <div className={styles.top}>
        <div className={styles.sidebar}>
          <Sidebar
            floatingRangeKey={floatingRangeKey}
            creationDate={creationDate}
            setDates={handleDateFromSidebar}
            selectedDates={selectedDates}
            nullMode={nullMode ? { label: nullMode.label, selected: pendingNull, onSelect: setPendingNull } : undefined}
          />
        </div>
        <div
          ref={calendarBodyRef}
          className={`${styles.mainContentWrapper} ${rangePending ? "" : styles.mainContentInert}`}
        >
          <div
            className={styles.inputsWrapper}
            ref={inputsRef}
            onFocusCapture={(event) => {
              if (event.target.matches(dateInputIds[0])) setStartOrEnd(0);
              if (event.target.matches(dateInputIds[1])) setStartOrEnd(1);
            }}
          >
            <DateTimeInput
              timeMode={timeMode}
              handleCalenderSelectionChange={handleCalenderSelectionChange}
              setFormValuesDate={setFormValuesDate}
              formValuesDate={formValuesDate}
              setSelectedDates={setSelectedDates}
              selectedDates={selectedDates}
              setCanApply={handleSetCanApply}
              resetTime={resetTime}
              setTimeReset={setTimeReset}
              side={Side.start}
            />
            <Typography variant="body" size="medium" className="text-neutral-content-subtler text-center">
              to
            </Typography>
            <DateTimeInput
              timeMode={timeMode}
              handleCalenderSelectionChange={handleCalenderSelectionChange}
              setFormValuesDate={setFormValuesDate}
              formValuesDate={formValuesDate}
              setSelectedDates={setSelectedDates}
              selectedDates={selectedDates}
              setCanApply={handleSetCanApply}
              resetTime={resetTime}
              setTimeReset={setTimeReset}
              side={Side.end}
            />
          </div>
          <div className={styles.calendarsWrapper}>
            <div className={styles.calendarContainer}>
              <MonthCarousel
                month={visibleCalendars.start.month}
                year={visibleCalendars.start.year}
                changeMonth={(props) => changeMonth(props, 0)}
                neighboringCalendar={visibleCalendars.end}
              />
              <CalendarPicker
                month={visibleCalendars.start.month}
                year={visibleCalendars.start.year}
                selectedDates={selectedDates}
                dayClickCallback={handleCalenderSelectionChange}
              />
            </div>
            <div className={styles.calendarContainer}>
              <MonthCarousel
                month={visibleCalendars.end.month}
                year={visibleCalendars.end.year}
                changeMonth={(props) => changeMonth(props, 1)}
                neighboringCalendar={visibleCalendars.start}
              />
              <CalendarPicker
                month={visibleCalendars.end.month}
                year={visibleCalendars.end.year}
                selectedDates={selectedDates}
                dayClickCallback={handleCalenderSelectionChange}
              />
            </div>
          </div>
        </div>
      </div>
      <div className={styles.footer}>
        <div className={styles.daysSelected} data-testid="days-selected">
          {pendingNull ? (
            <Typography variant="body" size="medium" className="text-neutral-content-subtler">
              {nullMode?.summary}
            </Typography>
          ) : (
            <>
              <Typography variant="body" size="medium">
                {numberOfDaysValue}
              </Typography>{" "}
              <Typography variant="body" size="medium" className="text-neutral-content-subtler">
                {numberOfDaysText}
              </Typography>
            </>
          )}
        </div>
        <Space align="end">
          <div className={styles.timeToggle}>
            <Toggle
              data-testid="time-toggle"
              checked={timeMode}
              disabled={!rangePending}
              onChange={() => setTimeMode(!timeMode)}
            />
            <Typography variant="body" size="medium">
              Include time
            </Typography>
          </div>
          {onClear && (
            <Button
              aria-label="Clear date selection"
              variant="negative"
              look="outlined"
              className="clear"
              disabled={!hasSelection}
              onClick={() => {
                onClear();
                dropdown?.close();
              }}
            >
              Clear
            </Button>
          )}
          <Button
            aria-label="Reset date"
            variant="negative"
            look="outlined"
            className="reset"
            disabled={!dateChanged && !modeChanged}
            onClick={() => {
              setCanApply(initialValidity);
              setTimeReset(true);
              if (initialDates) handleDateSelection(initialDates);
              else {
                setSelectedDates(initialDates);
                setFormValuesDate(todayFormValues);
              }
              setPendingNull(appliedNull);
            }}
          >
            Reset
          </Button>
          <Button
            aria-label="Close date picker"
            look="outlined"
            className="cancel"
            onClick={() => {
              // The picker stays mounted after the dropdown closes, so drop the uncommitted mode here.
              setPendingNull(appliedNull);
              dropdown?.close();
            }}
          >
            Cancel
          </Button>
          <Button aria-label="Apply date" className="apply" disabled={!applyEnabled} onClick={handleApply}>
            {nullMode ? "Apply" : "Apply Range"}
          </Button>
        </Space>
      </div>
    </div>
  );
};
