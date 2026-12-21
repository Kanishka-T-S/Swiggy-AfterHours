"use client";

import { Clock, Store, UtensilsCrossed } from "lucide-react";

import { Modal, StatusBadge } from "@/components/ui";
import type { MealSchedule } from "@/types/api";

function formatIstSlotTime(isoDatetime: string): string {
  const parsed = new Date(isoDatetime);
  if (Number.isNaN(parsed.getTime())) return isoDatetime;
  return parsed.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

function formatFoodFormat(value: string | null | undefined): string {
  if (!value) return "Unavailable";
  return value.replace(/_/g, " ");
}

export function CalendarStatusLegend() {
  return (
    <div
      className="flex flex-wrap items-center gap-2 text-xs text-stone-600"
      aria-label="Schedule status legend"
    >
      <span className="font-medium text-stone-700 mr-1">Legend:</span>
      <StatusBadge status="scheduled" label="Scheduled (upcoming)" />
      <StatusBadge status="collected" label="Collected" />
      <StatusBadge status="missed" label="Missed" />
      <StatusBadge status="cancelled" label="Cancelled" />
      <StatusBadge status="paused" label="Subscription Paused" />
    </div>
  );
}

export function CalendarMealCard({
  schedule,
  compact = false,
  onSelect,
}: {
  schedule: MealSchedule;
  compact?: boolean;
  onSelect: (schedule: MealSchedule) => void;
}) {
  const isPausedSub = schedule.subscription_status === "paused";
  const mealTitle = schedule.meal_name ?? `Scheduled ${schedule.meal_type}`;

  if (compact) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelect(schedule);
        }}
        className="w-full text-left rounded-lg border border-border bg-surface px-2 py-1 text-[11px] hover:border-brand/60 hover:bg-brand-soft/30 transition-colors cursor-pointer space-y-0.5"
      >
        <div className="flex items-center justify-between gap-1">
          <span className="font-semibold text-foreground truncate">
            {mealTitle}
          </span>
          <span className="capitalize text-[10px] text-stone-500 shrink-0">
            {schedule.meal_type}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <StatusBadge
            status={schedule.status}
            className="text-[10px] px-1.5 py-0"
          />
          {isPausedSub && (
            <StatusBadge
              status="paused"
              label="Paused sub"
              className="text-[10px] px-1.5 py-0"
            />
          )}
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(schedule)}
      className="w-full text-left rounded-xl border border-border bg-surface p-3.5 hover:border-brand/60 hover:bg-brand-soft/20 transition-colors cursor-pointer space-y-2"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-foreground">
              {mealTitle}
            </span>
            <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium capitalize text-orange-800">
              {schedule.meal_type}
            </span>
          </div>
          <p className="text-xs text-stone-500 mt-1">
            {schedule.meal_plan_name ?? "Meal Plan"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={schedule.status} />
          {isPausedSub && (
            <StatusBadge status="paused" label="Subscription: Paused" />
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
        <span className="inline-flex items-center gap-1">
          <Store className="h-3.5 w-3.5" aria-hidden="true" />
          {schedule.vendor_name ?? "Campus Vendor"}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {formatIstSlotTime(schedule.scheduled_datetime)} IST
        </span>
      </div>
    </button>
  );
}

export function CalendarMealDetailsModal({
  schedule,
  onClose,
}: {
  schedule: MealSchedule | null;
  onClose: () => void;
}) {
  if (!schedule) return null;

  const isPausedSub = schedule.subscription_status === "paused";

  return (
    <Modal
      isOpen={Boolean(schedule)}
      onClose={onClose}
      title={schedule.meal_name ?? `Scheduled ${schedule.meal_type}`}
      description={`Scheduled for ${schedule.scheduled_date} (${formatIstSlotTime(
        schedule.scheduled_datetime
      )} IST)`}
    >
      <div className="mt-4 space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            status={schedule.status}
            label={`Schedule: ${schedule.status}`}
          />
          {schedule.subscription_status && (
            <StatusBadge
              status={schedule.subscription_status}
              label={`Subscription: ${schedule.subscription_status.replace(
                /_/g,
                " "
              )}`}
            />
          )}
        </div>

        {isPausedSub && schedule.status === "scheduled" && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            This meal remains scheduled, but its parent subscription is currently
            paused. Resume the subscription on the My Subscription page to
            collect upcoming meals.
          </div>
        )}

        <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 rounded-xl border border-border bg-surface-muted/40 p-3.5 text-xs">
          <div>
            <dt className="font-medium text-stone-500">Meal Type</dt>
            <dd className="mt-0.5 font-semibold text-foreground capitalize">
              {schedule.meal_type}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-stone-500">Food Format</dt>
            <dd className="mt-0.5 font-semibold text-foreground capitalize">
              {formatFoodFormat(schedule.food_format)}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-stone-500">Vendor</dt>
            <dd className="mt-0.5 font-semibold text-foreground">
              {schedule.vendor_name ?? "Unavailable"}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-stone-500">Meal Plan</dt>
            <dd className="mt-0.5 font-semibold text-foreground">
              {schedule.meal_plan_name ?? "Unavailable"}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-stone-500">Scheduled Date</dt>
            <dd className="mt-0.5 font-semibold text-foreground">
              {schedule.scheduled_date}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-stone-500">Meal Slot Time</dt>
            <dd className="mt-0.5 font-semibold text-foreground">
              {formatIstSlotTime(schedule.scheduled_datetime)} IST
            </dd>
          </div>
        </dl>

        <div className="flex items-center justify-between pt-2 text-xs text-stone-500">
          <span className="inline-flex items-center gap-1">
            <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
            Read-only schedule view
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border bg-surface px-3 py-1.5 font-medium text-foreground hover:bg-surface-muted cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
