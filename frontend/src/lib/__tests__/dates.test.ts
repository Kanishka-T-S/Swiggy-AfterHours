import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  getDefaultRenewalStartDate,
  getTodayIstIso,
} from "@/lib/dates";

describe("IST date and renewal start-date helpers", () => {
  it("computes IST date even when UTC is on the previous calendar day", () => {
    // 2026-12-21T19:00:00Z is 2026-12-22 00:30 IST
    const utcEvening = new Date("2026-12-21T19:00:00.000Z");
    expect(getTodayIstIso(utcEvening)).toBe("2026-12-22");
  });

  it("adds calendar days safely across month/year boundaries", () => {
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysIso("2026-12-27", 1)).toBe("2026-12-28");
  });

  it("calculates max(today_ist, previous_end_date + 1 day)", () => {
    expect(getDefaultRenewalStartDate("2026-12-10", "2026-12-21")).toBe(
      "2026-12-21"
    );
    expect(getDefaultRenewalStartDate("2026-12-27", "2026-12-21")).toBe(
      "2026-12-28"
    );
  });
});
