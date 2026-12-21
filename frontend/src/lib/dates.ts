/**
 * Return today's YYYY-MM-DD date in IST (Asia/Kolkata) to match backend date rules.
 */
export function getTodayIstIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Add `days` calendar days to an ISO YYYY-MM-DD date string using UTC arithmetic.
 */
export function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n))) {
    return isoDate;
  }
  const [year, month, day] = parts;
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Backend renewal default start date: max(today_ist, prev_end_date + 1 day).
 */
export function getDefaultRenewalStartDate(
  previousEndDateIso: string,
  todayIstIso: string = getTodayIstIso()
): string {
  const dayAfterPrevious = addDaysIso(previousEndDateIso, 1);
  return dayAfterPrevious > todayIstIso ? dayAfterPrevious : todayIstIso;
}
