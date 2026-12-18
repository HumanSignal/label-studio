import type { DateTimeRange } from "./date-utils";

export const month = 11;
export const year = 2022;
export const day = 1;

export const DateByNumbers = { day, month, year, hour: 12, minute: 30 };
export const DateByNumbersOnlyDate = { day, month, year };
export const dateRangeNumbers = {
  start: DateByNumbers,
  end: { day: day + 1, month: month + 1, year, hour: 12, minute: 30 },
};
export const selectedRangeTwoMonth: DateTimeRange = {
  end: { day: 29, month, year, hour: 12, minute: 30 },
  start: { day: 29, month: 10, year, hour: 12, minute: 30 },
};

export const selectedRangeOneMonth: DateTimeRange = {
  end: { day: 29, month, year, hour: 20, minute: 30 },
  start: { day: 10, month, year, hour: 10, minute: 30 },
};

export const daysInMonthDec22 = [
  [null, null, null, null, 1, 2, 3],
  [4, 5, 6, 7, 8, 9, 10],
  [11, 12, 13, 14, 15, 16, 17],
  [18, 19, 20, 21, 22, 23, 24],
  [25, 26, 27, 28, 29, 30, 31],
];

export const mappedMonth = [
  [
    {
      selected: false,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: false,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: false,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: false,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
  ],
  [
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
  ],
  [
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
  ],
  [
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
  ],
  [
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: true,
      selectionEnd: true,
      selectionStart: false,
    },
    {
      selected: false,
      selectionEnd: false,
      selectionStart: false,
    },
    {
      selected: false,
      selectionEnd: false,
      selectionStart: false,
    },
  ],
];
