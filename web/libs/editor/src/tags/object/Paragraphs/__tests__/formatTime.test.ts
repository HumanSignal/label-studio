// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import { formatTime } from "../Phrases";

describe("Phrases formatTime", () => {
  it("carries rounded seconds into the minutes and hours", () => {
    expect(formatTime(59.6)).toBe("00:01:00");
    expect(formatTime(119.5)).toBe("00:02:00");
    expect(formatTime(3599.7)).toBe("01:00:00");
  });

  it("never shows 60 seconds", () => {
    for (let tenths = 0; tenths < 2 * 36000; tenths++) {
      expect(formatTime(tenths / 10)).not.toMatch(/:60$/);
    }
  });

  it("formats times away from the edges as before", () => {
    expect(formatTime(0)).toBe("00:00:00");
    expect(formatTime(12.3)).toBe("00:00:12");
    expect(formatTime(75.4)).toBe("00:01:15");
    expect(formatTime(3725)).toBe("01:02:05");
    expect(formatTime(Number.NaN)).toBe("");
  });
});
