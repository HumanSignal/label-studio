import { format, isValid } from "date-fns";
import { observer } from "mobx-react";
import React from "react";
import { DateRangePicker, DateRangePickerTrigger, Input } from "@humansignal/ui";

/** An ISO string as the picker's numbers, in local time; without `time`, the day alone. */
const toNumbers = (iso, time) => {
  const date = iso ? new Date(iso) : null;
  if (!date || !isValid(date)) return null;
  const day = { day: date.getDate(), month: date.getMonth(), year: date.getFullYear() };
  return time ? { ...day, hour: date.getHours(), minute: date.getMinutes() } : day;
};

/** The picker's numbers as the ISO string the filter stores: local midnight without a time, as before. */
const toIso = (numbers, time) => {
  if (!numbers) return null;
  const { day, month, year, hour, minute } = numbers;
  const date = time ? new Date(year, month, day, hour ?? 0, minute ?? 0) : new Date(year, month, day);
  return isValid(date) ? date.toISOString() : null;
};

const RangeInput = ({ value, time, onChange, disabled, size }) => {
  const selected = React.useMemo(() => {
    const start = toNumbers(value?.min, time);
    const end = toNumbers(value?.max, time);
    return start && end ? { start, end } : null;
  }, [value?.min, value?.max, time]);

  const today = toNumbers(new Date().toISOString(), time);

  return (
    <DateRangePickerTrigger
      selected={selected}
      size={size}
      disabled={disabled}
      alignment="bottom-left"
      className="w-full"
      dataTestId="filter-date-range"
      triggerProps={{ "aria-label": "Date range" }}
    >
      <DateRangePicker
        // The picker keeps its own selection: start it again from the filter whenever the filter changes.
        key={selected ? `${value?.min}-${value?.max}` : "empty"}
        initialDates={selected ?? { start: today, end: today }}
        setAppliedDates={(range) => {
          if (disabled || !range?.start || !range?.end) return;
          onChange({ min: toIso(range.start, time), max: toIso(range.end, time) });
        }}
      />
    </DateRangePickerTrigger>
  );
};

/** One date, or a date and a time: the design system's Input with the browser's date picker. */
const SingleInput = ({ value, time, onChange, disabled, size }) => {
  const date = value ? new Date(value) : null;
  const shown = date && isValid(date) ? format(date, time ? "yyyy-MM-dd'T'HH:mm" : "yyyy-MM-dd") : "";

  return (
    <Input
      type={time ? "datetime-local" : "date"}
      size={size}
      className="min-w-[100px]"
      aria-label="Date"
      value={shown}
      disabled={disabled}
      onChange={(event) => {
        if (disabled || !event.target.value) return;
        if (time) {
          // A date and time with no offset is read as local time.
          const next = new Date(event.target.value);
          if (isValid(next)) onChange(next.toISOString());
          return;
        }
        const [year, month, day] = event.target.value.split("-").map(Number);
        onChange(toIso({ year, month: month - 1, day }, false));
      }}
    />
  );
};

export const DateTimeInput = observer(({ value, range, time, onChange, disabled }) => {
  const props = { value, time: time === true, onChange, disabled, size: "smaller" };
  return range ? <RangeInput {...props} /> : <SingleInput {...props} />;
});

export const DateFields = (extraProps) => {
  return [
    {
      key: "less",
      label: "is before",
      valueType: "single",
      input: (props) => <DateTimeInput {...props} {...(extraProps ?? {})} />,
    },
    {
      key: "greater",
      label: "is after",
      valueType: "single",
      input: (props) => <DateTimeInput {...props} {...(extraProps ?? {})} />,
    },
    {
      key: "in",
      label: "is between",
      valueType: "range",
      input: (props) => <DateTimeInput range {...props} {...(extraProps ?? {})} />,
    },
    {
      key: "not_in",
      label: "not between",
      valueType: "range",
      input: (props) => <DateTimeInput range {...props} {...(extraProps ?? {})} />,
    },
  ];
};

export const DateFilter = [...DateFields()];
