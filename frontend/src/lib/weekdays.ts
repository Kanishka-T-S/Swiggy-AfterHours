export interface WeekdayOption {
  value: number;
  short: string;
  label: string;
}

/**
 * Backend weekday indexing: 0 = Monday ... 6 = Sunday (matches Python date.weekday()).
 */
export const WEEKDAYS: readonly WeekdayOption[] = [
  { value: 0, short: "Mon", label: "Monday" },
  { value: 1, short: "Tue", label: "Tuesday" },
  { value: 2, short: "Wed", label: "Wednesday" },
  { value: 3, short: "Thu", label: "Thursday" },
  { value: 4, short: "Fri", label: "Friday" },
  { value: 5, short: "Sat", label: "Saturday" },
  { value: 6, short: "Sun", label: "Sunday" },
] as const;

const WEEKDAY_BY_VALUE = new Map<number, WeekdayOption>(
  WEEKDAYS.map((day) => [day.value, day])
);

export function formatWeekdayShort(day: number): string {
  return WEEKDAY_BY_VALUE.get(day)?.short ?? `Day ${day}`;
}

export function formatWeekdayLong(day: number): string {
  return WEEKDAY_BY_VALUE.get(day)?.label ?? `Day ${day}`;
}

export function normalizeWeekdays(
  days: readonly number[],
  allowedWeekdays?: readonly number[]
): number[] {
  const allowedSet = allowedWeekdays ? new Set(allowedWeekdays) : null;
  const unique = new Set<number>();
  for (const day of days) {
    if (!Number.isInteger(day) || day < 0 || day > 6) continue;
    if (allowedSet && !allowedSet.has(day)) continue;
    unique.add(day);
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function formatWeekdaysSummary(days: readonly number[]): string {
  const normalized = normalizeWeekdays(days);
  if (normalized.length === 0) return "No weekdays";
  if (normalized.length === 7) return "Every day (Mon–Sun)";
  if (
    normalized.length === 5 &&
    normalized.every((d, idx) => d === idx)
  ) {
    return "Weekdays (Mon–Fri)";
  }
  return normalized.map(formatWeekdayShort).join(", ");
}
