import { addDaysIso } from "./dates";

export type CalendarViewMode = "month" | "week" | "day";

export interface IsoDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export interface MonthGridCell {
  isoDate: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export interface MonthGridInfo {
  year: number;
  month: number; // 1..12
  monthStartIso: string;
  monthEndIso: string;
  gridStartIso: string;
  gridEndIso: string;
  monthLabel: string;
  cells: MonthGridCell[];
}

export function parseIsoDate(isoDate: string): IsoDateParts {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (
    !Number.isInteger(y) ||
    !Number.isInteger(m) ||
    !Number.isInteger(d) ||
    m < 1 ||
    m > 12 ||
    d < 1 ||
    d > 31
  ) {
    return { year: 2026, month: 1, day: 1 };
  }
  return { year: y, month: m, day: d };
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(
    2,
    "0"
  )}-${String(day).padStart(2, "0")}`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Return weekday index 0=Monday .. 6=Sunday for an ISO YYYY-MM-DD date.
 */
export function getWeekdayMonZero(isoDate: string): number {
  const { year, month, day } = parseIsoDate(isoDate);
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (utcDay + 6) % 7;
}

export function getWeekDates(anchorIso: string): string[] {
  const monOffset = getWeekdayMonZero(anchorIso);
  const mondayIso = addDaysIso(anchorIso, -monOffset);
  return Array.from({ length: 7 }, (_, i) => addDaysIso(mondayIso, i));
}

export function getMonthGridInfo(anchorIso: string): MonthGridInfo {
  const { year, month } = parseIsoDate(anchorIso);
  const daysInMonth = getDaysInMonth(year, month);
  const monthStartIso = formatIsoDate(year, month, 1);
  const monthEndIso = formatIsoDate(year, month, daysInMonth);

  const leadingDays = getWeekdayMonZero(monthStartIso);
  const trailingDays = 6 - getWeekdayMonZero(monthEndIso);
  const totalCells = leadingDays + daysInMonth + trailingDays;

  const gridStartIso = addDaysIso(monthStartIso, -leadingDays);
  const gridEndIso = addDaysIso(monthEndIso, trailingDays);

  const cells: MonthGridCell[] = Array.from({ length: totalCells }, (_, idx) => {
    const isoDate = addDaysIso(gridStartIso, idx);
    const parts = parseIsoDate(isoDate);
    return {
      isoDate,
      dayNumber: parts.day,
      inCurrentMonth: parts.year === year && parts.month === month,
    };
  });

  const monthLabel = new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(Date.UTC(year, month - 1, 1, 6, 0, 0)));

  return {
    year,
    month,
    monthStartIso,
    monthEndIso,
    gridStartIso,
    gridEndIso,
    monthLabel,
    cells,
  };
}

export function shiftCalendarAnchor(
  anchorIso: string,
  viewMode: CalendarViewMode,
  direction: -1 | 1
): string {
  if (viewMode === "day") {
    return addDaysIso(anchorIso, direction);
  }
  if (viewMode === "week") {
    return addDaysIso(anchorIso, direction * 7);
  }
  const { year, month, day } = parseIsoDate(anchorIso);
  const totalMonths = year * 12 + (month - 1) + direction;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12) + 1;
  const maxDay = getDaysInMonth(nextYear, nextMonth);
  return formatIsoDate(nextYear, nextMonth, Math.min(day, maxDay));
}

export function getVisibleDateRange(
  anchorIso: string,
  viewMode: CalendarViewMode
): { fromDate: string; toDate: string } {
  if (viewMode === "day") {
    return { fromDate: anchorIso, toDate: anchorIso };
  }
  if (viewMode === "week") {
    const week = getWeekDates(anchorIso);
    return { fromDate: week[0], toDate: week[6] };
  }
  const grid = getMonthGridInfo(anchorIso);
  return { fromDate: grid.gridStartIso, toDate: grid.gridEndIso };
}

export function formatReadableIstDate(isoDate: string): string {
  const { year, month, day } = parseIsoDate(isoDate);
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(Date.UTC(year, month - 1, day, 6, 0, 0)));
}

export function formatShortIstDate(isoDate: string): string {
  const { year, month, day } = parseIsoDate(isoDate);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(Date.UTC(year, month - 1, day, 6, 0, 0)));
}

export function formatCalendarHeading(
  anchorIso: string,
  viewMode: CalendarViewMode
): string {
  if (viewMode === "day") {
    return formatReadableIstDate(anchorIso);
  }
  if (viewMode === "week") {
    const week = getWeekDates(anchorIso);
    return `${formatShortIstDate(week[0])} – ${formatShortIstDate(week[6])}`;
  }
  return getMonthGridInfo(anchorIso).monthLabel;
}
