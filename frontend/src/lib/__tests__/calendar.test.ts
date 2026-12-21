import { describe, expect, it } from "vitest";

import {
  getDaysInMonth,
  getMonthGridInfo,
  getVisibleDateRange,
  getWeekDates,
  getWeekdayMonZero,
  shiftCalendarAnchor,
} from "@/lib/calendar";

describe("IST Calendar Date Utilities", () => {
  it("computes days in month for 28, 29 (leap), 30, and 31-day months", () => {
    expect(getDaysInMonth(2024, 2)).toBe(29); // leap year
    expect(getDaysInMonth(2025, 2)).toBe(28); // non-leap year
    expect(getDaysInMonth(2026, 2)).toBe(28); // non-leap year
    expect(getDaysInMonth(2026, 4)).toBe(30);
    expect(getDaysInMonth(2026, 12)).toBe(31);
  });

  it("aligns month grid Monday-to-Sunday and includes leading/trailing cells", () => {
    // Dec 2026: Dec 1 is Tuesday (weekday 1), Dec 31 is Thursday (weekday 3)
    const decGrid = getMonthGridInfo("2026-12-15");
    expect(decGrid.monthStartIso).toBe("2026-12-01");
    expect(decGrid.monthEndIso).toBe("2026-12-31");
    expect(decGrid.gridStartIso).toBe("2026-11-30"); // Monday
    expect(decGrid.gridEndIso).toBe("2027-01-03"); // Sunday
    expect(getWeekdayMonZero(decGrid.gridStartIso)).toBe(0);
    expect(getWeekdayMonZero(decGrid.gridEndIso)).toBe(6);
    expect(decGrid.cells.length).toBe(35);
    expect(decGrid.cells[0].inCurrentMonth).toBe(false);
    expect(decGrid.cells[1].inCurrentMonth).toBe(true);
  });

  it("builds Monday-to-Sunday weeks crossing month and year boundaries", () => {
    // 2026-12-31 is Thursday -> week spans Dec 28, 2026 .. Jan 3, 2027
    const week = getWeekDates("2026-12-31");
    expect(week).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
  });

  it("handles month, year, leap-year clamping, week, and day transitions", () => {
    // Jan 31 -> Feb 29 (leap) / Feb 28 (non-leap)
    expect(shiftCalendarAnchor("2024-01-31", "month", 1)).toBe("2024-02-29");
    expect(shiftCalendarAnchor("2026-01-31", "month", 1)).toBe("2026-02-28");
    // Year transitions
    expect(shiftCalendarAnchor("2026-12-15", "month", 1)).toBe("2027-01-15");
    expect(shiftCalendarAnchor("2027-01-15", "month", -1)).toBe("2026-12-15");
    // Week & day transitions
    expect(shiftCalendarAnchor("2026-12-31", "day", 1)).toBe("2027-01-01");
    expect(shiftCalendarAnchor("2026-12-28", "week", 1)).toBe("2027-01-04");
  });

  it("computes exact visible date ranges for month, week, and day modes", () => {
    expect(getVisibleDateRange("2026-12-15", "month")).toEqual({
      fromDate: "2026-11-30",
      toDate: "2027-01-03",
    });
    expect(getVisibleDateRange("2026-12-31", "week")).toEqual({
      fromDate: "2026-12-28",
      toDate: "2027-01-03",
    });
    expect(getVisibleDateRange("2026-12-31", "day")).toEqual({
      fromDate: "2026-12-31",
      toDate: "2026-12-31",
    });
  });
});
