import { describe, expect, it } from "vitest";
import {
  WEEKDAYS,
  formatWeekdayLong,
  formatWeekdayShort,
  formatWeekdaysSummary,
  normalizeWeekdays,
} from "@/lib/weekdays";

describe("weekdays helper (backend 0=Monday..6=Sunday)", () => {
  it("maps 0..6 to Monday..Sunday", () => {
    expect(WEEKDAYS).toHaveLength(7);
    expect(formatWeekdayShort(0)).toBe("Mon");
    expect(formatWeekdayLong(0)).toBe("Monday");
    expect(formatWeekdayShort(6)).toBe("Sun");
    expect(formatWeekdayLong(6)).toBe("Sunday");
  });

  it("normalizes, deduplicates, sorts, and restricts to allowed weekdays", () => {
    expect(normalizeWeekdays([4, 0, 2, 0, 7, -1, 1.5])).toEqual([0, 2, 4]);
    expect(normalizeWeekdays([0, 1, 2, 5, 6], [0, 1, 2, 3, 4])).toEqual([
      0, 1, 2,
    ]);
  });

  it("formats weekday summaries accurately", () => {
    expect(formatWeekdaysSummary([])).toBe("No weekdays");
    expect(formatWeekdaysSummary([0, 1, 2, 3, 4, 5, 6])).toBe(
      "Every day (Mon–Sun)"
    );
    expect(formatWeekdaysSummary([4, 2, 0, 3, 1])).toBe("Weekdays (Mon–Fri)");
    expect(formatWeekdaysSummary([5, 0])).toBe("Mon, Sat");
  });
});
