import { dateForceTime, Side, apiDateStringFormat } from "./date-utils";

describe("Date Utils Timezone Handling", () => {
  // Store original timezone
  const originalTZ = process.env.TZ;

  afterAll(() => {
    // Restore original timezone
    process.env.TZ = originalTZ;
  });

  describe("dateForceTime", () => {
    it("should create UTC dates that don't shift based on timezone", () => {
      // Test date: Nov 26, 2025
      const testDate = {
        year: 2025,
        month: 10, // November (0-indexed)
        day: 26,
      };

      // Test for start of day (00:00)
      const startDate = dateForceTime(testDate, Side.start);
      const startISO = startDate.toISOString();

      // The ISO string should represent midnight UTC on Nov 26, 2025
      // regardless of what timezone the test is running in
      expect(startISO).toBe("2025-11-26T00:00:00.000Z");

      // Test for end of day (23:59)
      const endDate = dateForceTime(testDate, Side.end);
      const endISO = endDate.toISOString();

      // The ISO string should represent 23:59 UTC on Nov 26, 2025
      expect(endISO).toBe("2025-11-26T23:59:00.000Z");
    });

    it("should handle dates at month boundaries correctly", () => {
      // Test last day of October
      const octDate = {
        year: 2025,
        month: 9, // October (0-indexed)
        day: 31,
      };

      const octStartDate = dateForceTime(octDate, Side.start);
      expect(octStartDate.toISOString()).toBe("2025-10-31T00:00:00.000Z");

      // Test first day of November
      const novDate = {
        year: 2025,
        month: 10, // November (0-indexed)
        day: 1,
      };

      const novStartDate = dateForceTime(novDate, Side.start);
      expect(novStartDate.toISOString()).toBe("2025-11-01T00:00:00.000Z");
    });

    it("should handle dates with explicit hour and minute", () => {
      const testDate = {
        year: 2025,
        month: 10,
        day: 26,
        hour: 14,
        minute: 30,
      };

      const date = dateForceTime(testDate, Side.start);
      expect(date.toISOString()).toBe("2025-11-26T14:30:00.000Z");
    });
  });

  describe("apiDateStringFormat", () => {
    it("should create UTC ISO strings without timezone conversion", () => {
      const testDate = {
        year: 2025,
        month: 10,
        day: 26,
        hour: 12,
        minute: 0,
      };

      const isoString = apiDateStringFormat(testDate);

      // Should be exactly noon UTC on Nov 26
      expect(isoString).toBe("2025-11-26T12:00:00.000Z");
    });

    it("should default to midnight when hour/minute not provided", () => {
      const testDate = {
        year: 2025,
        month: 10,
        day: 26,
      };

      const isoString = apiDateStringFormat(testDate);

      // Should be midnight UTC on Nov 26
      expect(isoString).toBe("2025-11-26T00:00:00.000Z");
    });
  });
});
