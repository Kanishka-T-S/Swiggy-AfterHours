"use client";

import { CalendarDays } from "lucide-react";

import { EmptyState } from "@/components/ui";
import {
  formatReadableIstDate,
  formatShortIstDate,
  getMonthGridInfo,
  getWeekDates,
} from "@/lib/calendar";
import { cn } from "@/lib/cn";
import type { MealSchedule, MealType } from "@/types/api";
import { CalendarMealCard } from "./calendar-meal-card";

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MEAL_TYPE_ORDER: MealType[] = ["breakfast", "lunch", "snacks", "dinner"];

function groupByDate(schedules: MealSchedule[]): Map<string, MealSchedule[]> {
  const map = new Map<string, MealSchedule[]>();
  for (const sched of schedules) {
    const existing = map.get(sched.scheduled_date);
    if (existing) {
      existing.push(sched);
    } else {
      map.set(sched.scheduled_date, [sched]);
    }
  }
  return map;
}

export function MonthCalendarView({
  anchorDate,
  todayIst,
  schedules,
  onSelectDay,
  onSelectMeal,
}: {
  anchorDate: string;
  todayIst: string;
  schedules: MealSchedule[];
  onSelectDay: (isoDate: string) => void;
  onSelectMeal: (schedule: MealSchedule) => void;
}) {
  const grid = getMonthGridInfo(anchorDate);
  const byDate = groupByDate(schedules);

  return (
    <div className="space-y-3">
      {/* Desktop 7-column month grid */}
      <div className="hidden md:block">
        <div className="grid grid-cols-7 gap-px rounded-t-xl border border-b-0 border-border bg-border overflow-hidden">
          {WEEKDAY_HEADERS.map((label) => (
            <div
              key={label}
              className="bg-surface-muted px-2.5 py-2 text-center text-xs font-semibold uppercase tracking-wide text-stone-600"
            >
              {label}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px rounded-b-xl border border-border bg-border overflow-hidden">
          {grid.cells.map((cell) => {
            const dayMeals = byDate.get(cell.isoDate) ?? [];
            const isToday = cell.isoDate === todayIst;
            const visibleMeals = dayMeals.slice(0, 2);
            const extraCount = dayMeals.length - visibleMeals.length;

            return (
              <div
                key={cell.isoDate}
                className={cn(
                  "min-h-[116px] p-2 flex flex-col gap-1.5 text-left transition-colors",
                  cell.inCurrentMonth
                    ? "bg-surface hover:bg-surface-muted/40"
                    : "bg-surface-muted/50 text-stone-400 hover:bg-surface-muted/70"
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectDay(cell.isoDate)}
                  aria-label={`View ${cell.isoDate}, ${dayMeals.length} scheduled meal(s)`}
                  className="w-full flex items-center justify-between rounded-md px-0.5 py-0.5 text-left cursor-pointer hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <span
                    className={cn(
                      "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-semibold",
                      isToday
                        ? "bg-brand text-white"
                        : cell.inCurrentMonth
                          ? "text-foreground"
                          : "text-stone-400"
                    )}
                  >
                    {cell.dayNumber}
                  </span>
                  {dayMeals.length > 0 && (
                    <span className="text-[10px] font-medium text-stone-500">
                      {dayMeals.length} meal{dayMeals.length > 1 ? "s" : ""}
                    </span>
                  )}
                </button>

                <div className="space-y-1">
                  {visibleMeals.map((meal) => (
                    <CalendarMealCard
                      key={meal.id}
                      schedule={meal}
                      compact
                      onSelect={onSelectMeal}
                    />
                  ))}
                  {extraCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onSelectDay(cell.isoDate)}
                      className="block text-[10px] font-semibold text-brand px-1 rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand cursor-pointer"
                    >
                      +{extraCount} more
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mobile month list */}
      <div className="md:hidden space-y-2">
        {grid.cells
          .filter((c) => c.inCurrentMonth)
          .map((cell) => {
            const dayMeals = byDate.get(cell.isoDate) ?? [];
            const isToday = cell.isoDate === todayIst;
            return (
              <div
                key={cell.isoDate}
                className={cn(
                  "rounded-xl border border-border bg-surface p-3 space-y-2",
                  isToday && "border-brand"
                )}
              >
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => onSelectDay(cell.isoDate)}
                    className="text-sm font-semibold text-foreground hover:text-brand cursor-pointer"
                  >
                    {formatShortIstDate(cell.isoDate)}
                    {isToday ? " (Today)" : ""}
                  </button>
                  <span className="text-xs text-stone-500">
                    {dayMeals.length} meal{dayMeals.length !== 1 ? "s" : ""}
                  </span>
                </div>
                {dayMeals.length > 0 && (
                  <div className="space-y-1.5">
                    {dayMeals.map((meal) => (
                      <CalendarMealCard
                        key={meal.id}
                        schedule={meal}
                        compact
                        onSelect={onSelectMeal}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
}

export function WeekCalendarView({
  anchorDate,
  todayIst,
  schedules,
  onSelectDay,
  onSelectMeal,
}: {
  anchorDate: string;
  todayIst: string;
  schedules: MealSchedule[];
  onSelectDay: (isoDate: string) => void;
  onSelectMeal: (schedule: MealSchedule) => void;
}) {
  const weekDates = getWeekDates(anchorDate);
  const byDate = groupByDate(schedules);

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
      {weekDates.map((isoDate, idx) => {
        const dayMeals = byDate.get(isoDate) ?? [];
        const isToday = isoDate === todayIst;
        return (
          <div
            key={isoDate}
            className={cn(
              "rounded-xl border border-border bg-surface p-3 flex flex-col gap-2 min-h-[160px]",
              isToday && "border-brand ring-1 ring-brand/20"
            )}
          >
            <button
              type="button"
              onClick={() => onSelectDay(isoDate)}
              className="flex items-center justify-between md:flex-col md:items-start gap-0.5 border-b border-border pb-2 text-left cursor-pointer hover:text-brand"
            >
              <span className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                {WEEKDAY_HEADERS[idx]}
              </span>
              <span
                className={cn(
                  "text-sm font-bold",
                  isToday ? "text-brand" : "text-foreground"
                )}
              >
                {formatShortIstDate(isoDate)}
                {isToday ? " • Today" : ""}
              </span>
            </button>

            {dayMeals.length === 0 ? (
              <p className="text-xs text-stone-400 py-2">No meals</p>
            ) : (
              <div className="space-y-1.5">
                {dayMeals.map((meal) => (
                  <CalendarMealCard
                    key={meal.id}
                    schedule={meal}
                    compact
                    onSelect={onSelectMeal}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function DayCalendarView({
  anchorDate,
  todayIst,
  schedules,
  onSelectMeal,
}: {
  anchorDate: string;
  todayIst: string;
  schedules: MealSchedule[];
  onSelectMeal: (schedule: MealSchedule) => void;
}) {
  const dayMeals = schedules.filter((s) => s.scheduled_date === anchorDate);
  const isToday = anchorDate === todayIst;

  const grouped = MEAL_TYPE_ORDER.map((mealType) => ({
    mealType,
    items: dayMeals.filter((s) => s.meal_type === mealType),
  })).filter((g) => g.items.length > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/40 px-4 py-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            {formatReadableIstDate(anchorDate)}
          </h3>
          <p className="text-xs text-stone-500">
            {isToday ? "Today (IST) • " : ""}
            {dayMeals.length} meal{dayMeals.length !== 1 ? "s" : ""} in view
          </p>
        </div>
      </div>

      {dayMeals.length === 0 ? (
        <EmptyState
          title="No meals scheduled for this date"
          description="Try selecting another date or clearing active filters."
          icon={<CalendarDays className="h-6 w-6" />}
        />
      ) : (
        <div className="space-y-4">
          {grouped.map((group) => (
            <div key={group.mealType} className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-stone-500 capitalize">
                {group.mealType}
              </h4>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {group.items.map((meal) => (
                  <CalendarMealCard
                    key={meal.id}
                    schedule={meal}
                    onSelect={onSelectMeal}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
