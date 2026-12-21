import {
  calculateDisplayMonthsFromSelection,
  compareRangeEquivalencyByNumber,
  convertDateToNumbers,
  dateForceTime,
  dateToString,
  deleteWhileTypingDate,
  deleteWhileTypingTime,
  findMeridian,
  forceFourDigitsWithColinTime,
  formatDateByNumbers,
  getAllDaysInMonth,
  getNumberOfDaysBetweenDates,
  incrementMonthByDate,
  inputWithMask,
  isCorrectOrder,
  isSameMonth,
  isSameMonthByNumbers,
  isValidDate,
  mapSelected,
  Meridian,
  normalizeSelection,
  Side,
} from "./date-utils";
import {
  dateRangeNumbers,
  day,
  daysInMonthDec22,
  mappedMonth,
  month,
  selectedRangeTwoMonth,
  year,
} from "./date-utils.test-data";

describe("Date utility functions", () => {
  test("should return all days in a month", () => {
    const allDaysInMonth = getAllDaysInMonth(month, year);

    expect(allDaysInMonth).toEqual(daysInMonthDec22);
  });

  test("should map selected object onto month", () => {
    const mappedSelectedOnMonth = mapSelected(selectedRangeTwoMonth, daysInMonthDec22, month, year);

    expect(mappedSelectedOnMonth).toEqual(mappedMonth);
  });

  test("should increment a month", () => {
    const newMonth = incrementMonthByDate(new Date(year, month), -1);

    expect(newMonth).toEqual(new Date(year, month - 1));
  });

  test("should compare range equivalency by number", () => {
    const equivalencyTrue = compareRangeEquivalencyByNumber(dateRangeNumbers, dateRangeNumbers);
    const equivalencyFalse = compareRangeEquivalencyByNumber(dateRangeNumbers, selectedRangeTwoMonth);

    expect(equivalencyTrue).toEqual(true);
    expect(equivalencyFalse).toEqual(false);
  });
  test("should check month equivalency by date", () => {
    const equivalencyTrue = isSameMonth(new Date(year, month), new Date(year, month));
    const equivalencyFalse = isSameMonth(new Date(year, month), new Date(year - 1, month));

    expect(equivalencyTrue).toEqual(true);
    expect(equivalencyFalse).toEqual(false);
  });
  test("should check month equivalency by number", () => {
    const { start, end } = dateRangeNumbers;
    const equivalencyTrue = isSameMonthByNumbers({ start, end: start });
    const equivalencyFalse = isSameMonthByNumbers({ start, end });

    expect(equivalencyTrue).toEqual(true);
    expect(equivalencyFalse).toEqual(false);
  });
  test("should calc display months from selection", () => {
    const months = calculateDisplayMonthsFromSelection(dateRangeNumbers);
    const monthsExpected = {
      end: { day: 2, month: 12, year: 2022, hour: 12, minute: 30 },
      start: { day: 1, month: 11, year: 2022, hour: 12, minute: 30 },
    };

    expect(months).toEqual(monthsExpected);
  });
  test("should determine if dates are in descending order", () => {
    const { start, end } = dateRangeNumbers;

    const correctOrderTrue = isCorrectOrder({ start, end });
    const correctOrderFalse = isCorrectOrder({ start: end, end: start });

    expect(correctOrderTrue).toEqual(true);
    expect(correctOrderFalse).toEqual(false);
  });
  test("should compare the end time, not the start time, on a same-day range", () => {
    const start = { year: 2026, month: 4, day: 27, hour: 9, minute: 0 };
    const end = { year: 2026, month: 4, day: 27, hour: 17, minute: 0 };

    expect(isCorrectOrder({ start, end })).toEqual(true);
    expect(isCorrectOrder({ start: end, end: start })).toEqual(false);
  });
  test("should normalize a calendar selection after the current end date without creating a reversed range", () => {
    const selected = {
      start: { year: 2026, month: 4, day: 27, hour: 15, minute: 0 },
      end: { year: 2026, month: 4, day: 28, hour: 14, minute: 0 },
    };
    const newSelected = { year: 2026, month: 5, day: 2 };
    const normalized = normalizeSelection({ ...selected, start: newSelected }, newSelected, selected);

    expect(normalized).toEqual({
      start: selected.start,
      end: { ...selected.end, ...newSelected },
    });
    expect(isCorrectOrder(normalized)).toEqual(true);
  });
  test("should convert date to string", () => {
    const { start } = dateRangeNumbers;
    const dateString = dateToString(start);

    expect(dateString).toEqual("2022-12-01");
  });
  test("should format range to string", () => {
    const dateString = formatDateByNumbers(dateRangeNumbers);

    expect(dateString).toEqual({
      end: {
        date: "2022-13-02",
        meridiem: "PM",
        time: "12:30",
      },
      start: {
        date: "2022-12-01",
        meridiem: "PM",
        time: "12:30",
      },
    });
  });
  test("should format start and end time", () => {
    const dateString = formatDateByNumbers({
      ...dateRangeNumbers,
      start: { ...dateRangeNumbers.start, hour: 10, minute: 1 },
    });

    expect(dateString).toEqual({
      end: {
        date: "2022-13-02",
        meridiem: "PM",
        time: "12:30",
      },
      start: {
        date: "2022-12-01",
        meridiem: "AM",
        time: "10:01",
      },
    });
  });
  test("should check if date string is a valid date", () => {
    const current = new Date();

    current.setMonth(current.getMonth() + 1);

    const dateStringValid1 = isValidDate("2022-12-02");
    const dateStringValid2 = isValidDate("2021/11/15");
    const dateStringValid3 = isValidDate("2019.01/20");
    const dateStringValid4 = isValidDate("2022-12-02-02");
    const futureDate = isValidDate(dateToString(convertDateToNumbers(current)));
    const wrongCharacterCount = isValidDate("2022-13-2");
    const incorrectRangeForDate = isValidDate("2022-30-02");

    expect(dateStringValid1).toEqual({ day: 2, month: 12, year: 2022 });
    expect(dateStringValid2).toEqual({ day: 15, month: 11, year: 2021 });
    expect(dateStringValid3).toEqual({ day: 20, month: 1, year: 2019 });
    expect(dateStringValid4).toEqual(false);
    expect(futureDate).toEqual(false);
    expect(wrongCharacterCount).toEqual(false);
    expect(incorrectRangeForDate).toEqual(false);
  });
  test("should calc number of days between dates", () => {
    const dateString = getNumberOfDaysBetweenDates(dateRangeNumbers);

    expect(dateString).toEqual(33);
  });
  test("should convert dates to numbers", () => {
    const numbers = convertDateToNumbers(new Date(year, month, day));

    expect(numbers).toEqual({ day, month, year, hour: 0, minute: 0 });
  });
});

describe("inputWithMask", () => {
  test("should return masked values for incomplete dates", () => {
    const input = inputWithMask("12-34-56");

    expect(input).toEqual("0012-34-56");
  });

  test("should ignore non-digit characters and insert dashes", () => {
    const input = inputWithMask("2456.78/90");

    expect(input).toEqual("2456-78-90");
  });

  test("should handle excess digits", () => {
    const input = inputWithMask("123.456.789012345");

    expect(input).toEqual("0123-56-45");
  });

  test("should handle an empty input", () => {
    const input = inputWithMask("");

    expect(input).toEqual("yyyy-mm-dd");
  });
});

describe("forceFourDigitsWithColinTime", () => {
  it("should fill with zeros if input is less four numbers", () => {
    expect(forceFourDigitsWithColinTime("123")).toEqual("12:30");
    expect(forceFourDigitsWithColinTime("12:3")).toEqual("12:30");
    expect(forceFourDigitsWithColinTime("1234")).toEqual("12:34");
    expect(forceFourDigitsWithColinTime("")).toEqual("00:00");
  });
});
describe("formatDateByNumbers", () => {
  const selectedDates: DateTimeRange = {
    start: { year: 2022, month: 10, day: 17, hour: 1, minute: 45 },
    end: { year: 2022, month: 10, day: 17, hour: 16, minute: 30 },
  };

  it("should correctly format dates and times in 12-hour format", () => {
    const expectedOutput = {
      start: { date: "2022-11-17", time: "1:45", meridiem: Meridian.am },
      end: { date: "2022-11-17", time: "4:30", meridiem: Meridian.pm },
    };
    const result = formatDateByNumbers(selectedDates);

    expect(result).toEqual(expectedOutput);
  });

  it("should validate if the date format is correct", () => {
    const expectedOutput = {
      start: { date: "2022-11-17", time: "12:00", meridiem: "AM" },
      end: { date: "2022-11-17", time: "11:59", meridiem: "PM" },
    };
    const result = formatDateByNumbers({
      start: { year: 2022, month: 10, day: 17 },
      end: { year: 2022, month: 10, day: 17 },
    });

    expect(result).toEqual(expectedOutput);
  });
});

describe("findMeridian", () => {
  it('should return "am" for hours before 12', () => {
    expect(findMeridian(0)).toBe(Meridian.am);
    expect(findMeridian(11)).toBe(Meridian.am);
  });

  it('should return "pm" for hours after or equal to 12', () => {
    expect(findMeridian(12)).toBe(Meridian.pm);
    expect(findMeridian(23)).toBe(Meridian.pm);
  });
});

describe("deleteWhileTypingDate", () => {
  const dateString = "2022-05-10";

  it("should delete a character when there is a non special character after and an appropriate number of characters for the section", () => {
    expect(
      deleteWhileTypingDate(
        {
          target: {
            selectionStart: 1,
            selectionEnd: 1,
            value: "20322-05-10",
          },
        },
        dateString,
      ),
    ).toEqual({
      value: "2322-05-10",
      nextIndex: 1,
    });
    expect(
      deleteWhileTypingDate(
        {
          target: {
            selectionStart: 5,
            selectionEnd: 5,
            value: "20221-05-10",
          },
        },
        dateString,
      ),
    ).toEqual({
      value: "2022-15-10",
      nextIndex: 6,
    });
    expect(
      deleteWhileTypingDate(
        {
          target: {
            selectionStart: 7,
            selectionEnd: 7,
            value: "2022-051-10",
          },
        },
        dateString,
      ),
    ).toEqual({
      value: "2022-05-10",
      nextIndex: 7,
    });
  });

  it("should not allow more characters than necessary", () => {
    expect(
      deleteWhileTypingDate(
        {
          target: {
            selectionStart: 9,
            selectionEnd: 9,
            value: "2022-05-112",
          },
        },
        dateString,
      ),
    ).toEqual({
      value: "2022-05-12",
      nextIndex: 9,
    });
    expect(
      deleteWhileTypingDate(
        {
          target: {
            selectionStart: 2,
            selectionEnd: 2,
            value: "21022-05-11",
          },
        },
        dateString,
      ),
    ).toEqual({
      value: "2122-05-11",
      nextIndex: 2,
    });
  });
});

describe("deleteWhileTypingTime", () => {
  const timeString = "00:00";

  it("should remove a character at the given position", () => {
    const event = { target: { selectionStart: 2, selectionEnd: 2, value: "010:00" } };
    const result = deleteWhileTypingTime(event, timeString);

    expect(result.value).toEqual("01:00");
    expect(result.nextIndex).toEqual(2);
  });

  it("should remove character on the other side of the colin if the next character is a colin ", () => {
    const event = { target: { selectionStart: 3, selectionEnd: 3, value: "012:00" } };
    const result = deleteWhileTypingTime(event, timeString);

    expect(result.value).toEqual("01:20");
    expect(result.nextIndex).toEqual(4);
  });

  it("should not allow more than 2 characters in minutes", () => {
    const event = { target: { selectionStart: 6, selectionEnd: 6, value: "23:061" } };
    const result = deleteWhileTypingTime(event, timeString);

    expect(result.value).toEqual("23:01");
    expect(result.nextIndex).toEqual(6);
  });

  it("should not allow more than 4 characters in total", () => {
    const event = { target: { selectionStart: 3, selectionEnd: 3, value: "000:00" } };
    const result = deleteWhileTypingTime(event, timeString);

    expect(result.value).toEqual("00:00");
    expect(result.nextIndex).toEqual(4);
  });

  it("should not remove a character at the given position if it's a one character start hour", () => {
    const event = { target: { selectionStart: 1, selectionEnd: 1, value: "3:00" } };
    const result = deleteWhileTypingTime(event, timeString);

    expect(result.value).toEqual("3:00");
    expect(result.nextIndex).toEqual(1);
  });

  it("should not remove a character at the given position if it's a two character start hour", () => {
    const event = { target: { selectionStart: 2, selectionEnd: 2, value: "10:00" } };
    const result = deleteWhileTypingTime(event, timeString);

    expect(result.value).toEqual("10:00");
    expect(result.nextIndex).toEqual(2);
  });
});
describe("dateForceTime", () => {
  it('should return a Date object with the time set to midnight for the "start" side with empty hour and minute', () => {
    const date = { year: 2022, month: 9, day: 25 };
    const expectedOutput = new Date(2022, 9, 25, 0, 0);
    const result = dateForceTime(date, Side.start);

    expect(result).toEqual(expectedOutput);
  });

  it('should return a Date object with the time set to 23:59 for the "end" side with empty hour and minute', () => {
    const date = { year: 2022, month: 9, day: 25 };
    const expectedOutput = new Date(2022, 9, 25, 23, 59);
    const result = dateForceTime(date, Side.end);

    expect(result).toEqual(expectedOutput);
  });

  it("should set the hour and minute values of the Date object when provided in the input", () => {
    const date = { year: 2022, month: 9, day: 25, hour: 10, minute: 30 };
    const expectedOutput = new Date(2022, 9, 25, 10, 30);
    const result = dateForceTime(date, Side.start);

    expect(result).toEqual(expectedOutput);
  });
});
