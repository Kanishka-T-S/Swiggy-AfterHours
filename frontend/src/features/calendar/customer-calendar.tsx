"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FilterX,
} from "lucide-react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import {
  type CalendarViewMode,
  formatCalendarHeading,
  getVisibleDateRange,
  shiftCalendarAnchor,
} from "@/lib/calendar";
import { getTodayIstIso } from "@/lib/dates";
import { subscriptionService } from "@/services/subscription-service";
import type {
  MealSchedule,
  MealScheduleStatus,
  MealType,
  Subscription,
} from "@/types/api";
import {
  CalendarMealDetailsModal,
  CalendarStatusLegend,
} from "./calendar-meal-card";
import {
  DayCalendarView,
  MonthCalendarView,
  WeekCalendarView,
} from "./calendar-views";

const VIEW_MODES: { value: CalendarViewMode; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
];

const MEAL_TYPE_OPTIONS: { value: "" | MealType; label: string }[] = [
  { value: "", label: "All Meal Types" },
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "snacks", label: "Snacks" },
  { value: "dinner", label: "Dinner" },
];

const STATUS_OPTIONS: { value: "" | MealScheduleStatus; label: string }[] = [
  { value: "", label: "All Statuses" },
  { value: "scheduled", label: "Scheduled" },
  { value: "collected", label: "Collected" },
  { value: "missed", label: "Missed" },
  { value: "cancelled", label: "Cancelled" },
];

export function CustomerCalendar() {
  const { accessToken } = useAuth();
  const todayIst = useMemo(() => getTodayIstIso(), []);

  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [anchorDate, setAnchorDate] = useState<string>(todayIst);

  const [subscriptionFilter, setSubscriptionFilter] = useState<string>("");
  const [mealTypeFilter, setMealTypeFilter] = useState<"" | MealType>("");
  const [statusFilter, setStatusFilter] = useState<"" | MealScheduleStatus>("");

  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [schedules, setSchedules] = useState<MealSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [selectedMeal, setSelectedMeal] = useState<MealSchedule | null>(null);

  const requestSeqRef = useRef(0);

  const { fromDate, toDate } = useMemo(
    () => getVisibleDateRange(anchorDate, viewMode),
    [anchorDate, viewMode]
  );

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    async function loadSubscriptions() {
      try {
        const subs = await subscriptionService.listMySubscriptions(
          accessToken ?? undefined,
          100
        );
        if (active) setSubscriptions(subs);
      } catch {
        // Non-blocking: calendar still loads schedules even if subscription filter list fails.
      }
    }
    void loadSubscriptions();
    return () => {
      active = false;
    };
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    const reqSeq = requestSeqRef.current + 1;
    requestSeqRef.current = reqSeq;

    const isCancelled = () => !active || requestSeqRef.current !== reqSeq;

    async function loadRangeSchedules() {
      setRefreshing(true);
      setError(null);
      try {
        const parsedSubId = subscriptionFilter
          ? Number(subscriptionFilter)
          : undefined;
        const rows = await subscriptionService.listAllMySchedulesForRange(
          {
            from_date: fromDate,
            to_date: toDate,
            subscription_id:
              parsedSubId && !Number.isNaN(parsedSubId)
                ? parsedSubId
                : undefined,
            status: statusFilter || undefined,
            sort_order: "asc",
          },
          accessToken ?? undefined,
          { isCancelled }
        );
        if (isCancelled()) return;
        setSchedules(rows);
        setError(null);
      } catch (err) {
        if (isCancelled()) return;
        setSchedules([]);
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load meal calendar schedules."
        );
      } finally {
        if (!isCancelled()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    void loadRangeSchedules();
    return () => {
      active = false;
    };
  }, [
    accessToken,
    fromDate,
    toDate,
    subscriptionFilter,
    statusFilter,
    reloadTick,
  ]);

  const filteredSchedules = useMemo(() => {
    if (!mealTypeFilter) return schedules;
    return schedules.filter((s) => s.meal_type === mealTypeFilter);
  }, [schedules, mealTypeFilter]);

  const hasActiveFilters = Boolean(
    subscriptionFilter || mealTypeFilter || statusFilter
  );

  const resetFilters = useCallback(() => {
    setSubscriptionFilter("");
    setMealTypeFilter("");
    setStatusFilter("");
  }, []);

  const retryLoad = useCallback(() => {
    setError(null);
    setLoading((prev) => prev || schedules.length === 0);
    setReloadTick((prev) => prev + 1);
  }, [schedules.length]);

  const handleSelectDay = useCallback((isoDate: string) => {
    setAnchorDate(isoDate);
    setViewMode("day");
  }, []);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle>{formatCalendarHeading(anchorDate, viewMode)}</CardTitle>
              <CardDescription>
                Showing persisted meal schedules from {fromDate} to {toDate} (IST)
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex items-center rounded-xl border border-border bg-surface p-1"
                role="group"
                aria-label="Calendar navigation"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setAnchorDate((prev) =>
                      shiftCalendarAnchor(prev, viewMode, -1)
                    )
                  }
                  aria-label="Previous period"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setAnchorDate(todayIst)}
                >
                  Today
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setAnchorDate((prev) =>
                      shiftCalendarAnchor(prev, viewMode, 1)
                    )
                  }
                  aria-label="Next period"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>

              <div
                className="inline-flex items-center rounded-xl border border-border bg-surface p-1 gap-1"
                role="group"
                aria-label="Calendar view mode"
              >
                {VIEW_MODES.map((mode) => (
                  <button
                    key={mode.value}
                    type="button"
                    onClick={() => setViewMode(mode.value)}
                    aria-pressed={viewMode === mode.value}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      viewMode === mode.value
                        ? "bg-brand text-white"
                        : "text-stone-600 hover:bg-surface-muted"
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 pt-2 border-t border-border">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="cal_subscription_filter"
                className="text-xs font-medium text-stone-700"
              >
                Subscription
              </label>
              <select
                id="cal_subscription_filter"
                value={subscriptionFilter}
                onChange={(e) => setSubscriptionFilter(e.target.value)}
                className="h-9 rounded-xl border border-border bg-surface px-3 text-xs"
              >
                <option value="">All Subscriptions</option>
                {subscriptions.map((sub) => (
                  <option key={sub.id} value={String(sub.id)}>
                    Sub #{sub.id} ({sub.start_date} → {sub.end_date}) •{" "}
                    {sub.status}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="cal_meal_type_filter"
                className="text-xs font-medium text-stone-700"
              >
                Meal Type
              </label>
              <select
                id="cal_meal_type_filter"
                value={mealTypeFilter}
                onChange={(e) =>
                  setMealTypeFilter(e.target.value as "" | MealType)
                }
                className="h-9 rounded-xl border border-border bg-surface px-3 text-xs"
              >
                {MEAL_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value || "all"} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="cal_status_filter"
                className="text-xs font-medium text-stone-700"
              >
                Schedule Status
              </label>
              <select
                id="cal_status_filter"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "" | MealScheduleStatus)
                }
                className="h-9 rounded-xl border border-border bg-surface px-3 text-xs"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value || "all"} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end justify-between gap-2">
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={resetFilters}
                  leftIcon={<FilterX className="h-3.5 w-3.5" />}
                >
                  Reset Filters
                </Button>
              ) : (
                <span className="text-xs text-stone-400 py-2">
                  No filters active
                </span>
              )}
              {refreshing && !loading && (
                <span
                  className="text-xs text-stone-500 py-2"
                  aria-live="polite"
                >
                  Refreshing...
                </span>
              )}
            </div>
          </div>

          <CalendarStatusLegend />
        </CardHeader>

        <CardContent>
          {loading ? (
            <LoadingState message="Loading meal calendar..." />
          ) : error ? (
            <ErrorState
              title="Could not load meal calendar"
              message={error}
              onRetry={retryLoad}
            />
          ) : viewMode !== "day" && filteredSchedules.length === 0 ? (
            <div className="space-y-4">
              <EmptyState
                title="No scheduled meals in this period"
                description={
                  hasActiveFilters
                    ? "No meals match your selected filters in this date range."
                    : "You have no persisted meal schedules for this period."
                }
                icon={<CalendarDays className="h-6 w-6" />}
                action={
                  hasActiveFilters ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={resetFilters}
                    >
                      Reset Filters
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : viewMode === "month" ? (
            <MonthCalendarView
              anchorDate={anchorDate}
              todayIst={todayIst}
              schedules={filteredSchedules}
              onSelectDay={handleSelectDay}
              onSelectMeal={setSelectedMeal}
            />
          ) : viewMode === "week" ? (
            <WeekCalendarView
              anchorDate={anchorDate}
              todayIst={todayIst}
              schedules={filteredSchedules}
              onSelectDay={handleSelectDay}
              onSelectMeal={setSelectedMeal}
            />
          ) : (
            <DayCalendarView
              anchorDate={anchorDate}
              todayIst={todayIst}
              schedules={filteredSchedules}
              onSelectMeal={setSelectedMeal}
            />
          )}
        </CardContent>
      </Card>

      <CalendarMealDetailsModal
        schedule={selectedMeal}
        onClose={() => setSelectedMeal(null)}
      />
    </div>
  );
}
