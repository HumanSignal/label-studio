import { findMatchingPresetKey, rangeSetters } from "./range-setters";

describe("findMatchingPresetKey", () => {
  it("returns the preset key when the range matches that presets newRange()", () => {
    const setters = rangeSetters(undefined);
    expect(findMatchingPresetKey(setters.thisYear.newRange())).toBe("thisYear");
    expect(findMatchingPresetKey(setters.lastThirty.newRange())).toBe("lastThirty");
    expect(findMatchingPresetKey(setters.today.newRange())).toBe("today");
  });

  it("returns undefined when the range does not match any preset", () => {
    const custom = {
      start: { year: 2020, month: 5, day: 1 },
      end: { year: 2020, month: 5, day: 15 },
    };
    expect(findMatchingPresetKey(custom)).toBeUndefined();
  });

  it("considers allTime when creationDate is set", () => {
    const creation = new Date("2024-06-01T12:00:00Z");
    const setters = rangeSetters(creation);
    expect(setters.allTime).toBeDefined();
    expect(findMatchingPresetKey(setters.allTime!.newRange(), creation)).toBe("allTime");
  });
});
