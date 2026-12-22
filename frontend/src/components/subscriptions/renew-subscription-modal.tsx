"use client";

import { useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";

import { Button, Input, Modal, StatusBadge } from "@/components/ui";
import { ApiError } from "@/lib/api-client";
import { getDefaultRenewalStartDate, getTodayIstIso } from "@/lib/dates";
import {
  WEEKDAYS,
  formatWeekdaysSummary,
  normalizeWeekdays,
} from "@/lib/weekdays";
import { subscriptionService } from "@/services/subscription-service";
import type {
  FoodFormat,
  MealPlan,
  MealType,
  Subscription,
} from "@/types/api";

export interface RenewSubscriptionModalProps {
  isOpen: boolean;
  subscription: Subscription | null;
  plan: MealPlan | null;
  vendorName: string | null;
  accessToken: string | null;
  onClose: () => void;
  onSuccess: (renewed: Subscription, previous: Subscription) => Promise<void> | void;
}

interface RenewSubscriptionFormProps {
  subscription: Subscription;
  plan: MealPlan | null;
  vendorName: string | null;
  accessToken: string | null;
  onClose: () => void;
  onSuccess: (renewed: Subscription, previous: Subscription) => Promise<void> | void;
  onSubmittingChange: (submitting: boolean) => void;
}

function RenewSubscriptionForm({
  subscription,
  plan,
  vendorName,
  accessToken,
  onClose,
  onSuccess,
  onSubmittingChange,
}: RenewSubscriptionFormProps) {
  const todayIst = useMemo(() => getTodayIstIso(), []);

  const minAllowedStartDate = useMemo(() => {
    const baseMin = getDefaultRenewalStartDate(subscription.end_date, todayIst);
    if (plan?.valid_from && plan.valid_from > baseMin) {
      return plan.valid_from;
    }
    return baseMin;
  }, [plan, subscription.end_date, todayIst]);

  const availableMealTypes = useMemo<MealType[]>(
    () => (plan ? plan.included_meal_types : subscription.selected_meal_types),
    [plan, subscription.selected_meal_types]
  );

  const allowedWeekdays = useMemo<number[]>(
    () =>
      plan
        ? normalizeWeekdays(plan.available_weekdays)
        : normalizeWeekdays(subscription.selected_weekdays),
    [plan, subscription.selected_weekdays]
  );

  const allowedWeekdaysSet = useMemo(
    () => new Set(allowedWeekdays),
    [allowedWeekdays]
  );

  const availableFormats = useMemo<FoodFormat[]>(
    () =>
      plan ? plan.allowed_food_formats : [subscription.preferred_food_format],
    [plan, subscription.preferred_food_format]
  );

  const [startDate, setStartDate] = useState<string>(minAllowedStartDate);
  const [selectedMealTypes, setSelectedMealTypes] = useState<MealType[]>(() =>
    plan
      ? subscription.selected_meal_types.filter((mt) =>
          plan.included_meal_types.includes(mt)
        )
      : [...subscription.selected_meal_types]
  );
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>(() =>
    normalizeWeekdays(subscription.selected_weekdays, allowedWeekdays)
  );
  const [preferredFormat, setPreferredFormat] = useState<FoodFormat>(() =>
    availableFormats.includes(subscription.preferred_food_format)
      ? subscription.preferred_food_format
      : availableFormats[0] ?? "ready_to_eat"
  );
  const [submitting, setSubmitting] = useState(false);
  const [requirePayment, setRequirePayment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const isPlanUnavailable =
    plan !== null && (!plan.is_active || !plan.is_published);

  function toggleMealType(mealType: MealType) {
    if (!availableMealTypes.includes(mealType)) return;
    setSelectedMealTypes((prev) =>
      prev.includes(mealType)
        ? prev.filter((item) => item !== mealType)
        : [...prev, mealType]
    );
  }

  function toggleWeekday(dayValue: number) {
    if (!allowedWeekdaysSet.has(dayValue)) return;
    setSelectedWeekdays((prev) => {
      const next = prev.includes(dayValue)
        ? prev.filter((d) => d !== dayValue)
        : [...prev, dayValue];
      return normalizeWeekdays(next, allowedWeekdays);
    });
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken || inFlightRef.current) return;
    setError(null);

    if (isPlanUnavailable) {
      setError("This meal plan is no longer active or published for renewal.");
      return;
    }
    if (!startDate) {
      setError("Select a renewal start date.");
      return;
    }
    if (startDate < minAllowedStartDate) {
      setError(
        `Renewal start date cannot be earlier than ${minAllowedStartDate}.`
      );
      return;
    }
    if (plan?.valid_until && startDate > plan.valid_until) {
      setError(
        `Renewal start date cannot be later than ${plan.valid_until}.`
      );
      return;
    }
    if (selectedMealTypes.length === 0) {
      setError("Select at least one meal type to renew.");
      return;
    }
    const validWeekdays = normalizeWeekdays(selectedWeekdays, allowedWeekdays);
    if (validWeekdays.length === 0) {
      setError("Select at least one valid weekday to renew.");
      return;
    }
    if (!availableFormats.includes(preferredFormat)) {
      setError("Selected food format is not supported by this plan.");
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    onSubmittingChange(true);
    try {
      const renewed = await subscriptionService.renewSubscription(
        subscription.id,
        {
          start_date: startDate,
          selected_meal_types: selectedMealTypes,
          selected_weekdays: validWeekdays,
          preferred_food_format: preferredFormat,
          require_payment: requirePayment,
        },
        accessToken
      );
      await onSuccess(renewed, subscription);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401 || err.status === 403) {
          setError(
            err.detail ||
              "Your session is not authorized to renew this subscription."
          );
        } else {
          setError(err.detail);
        }
      } else {
        setError(
          "Network error while renewing subscription. Please check your connection and try again."
        );
      }
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
      onSubmittingChange(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-surface-muted p-3.5 text-xs text-stone-700 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-sm text-foreground">
            {plan?.name ?? `Meal Plan #${subscription.meal_plan_id}`}
          </span>
          <StatusBadge status={subscription.status} />
        </div>
        {subscription.vendor_id !== null && (
          <p>Vendor: {vendorName ?? `Vendor #${subscription.vendor_id}`}</p>
        )}
        <p>
          Previous Dates: {subscription.start_date} to {subscription.end_date}
        </p>
        <p className="capitalize">
          Previous Meal Types: {subscription.selected_meal_types.join(", ")}
        </p>
        <p>
          Previous Weekdays:{" "}
          {formatWeekdaysSummary(subscription.selected_weekdays)}
        </p>
        <p className="capitalize">
          Previous Food Format:{" "}
          {subscription.preferred_food_format.replace(/_/g, " ")}
        </p>
        <p>
          Historical Subscription Total: ₹
          {Number(subscription.total_price).toFixed(2)}
        </p>
      </div>

      {isPlanUnavailable && (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800"
        >
          This meal plan is currently inactive or unpublished and cannot be
          renewed.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1">
          <Input
            label="New Start Date"
            type="date"
            value={startDate}
            min={minAllowedStartDate}
            max={plan?.valid_until ?? undefined}
            onChange={(e) => setStartDate(e.target.value)}
            required
          />
          <p className="text-[11px] text-stone-500">
            Earliest allowed start date is {minAllowedStartDate} (the later of
            today in IST or the day after your previous subscription ended).
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-stone-800">
            Selected Meal Types
          </p>
          <div className="flex flex-wrap gap-2">
            {availableMealTypes.map((mealType) => {
              const selected = selectedMealTypes.includes(mealType);
              return (
                <button
                  key={mealType}
                  type="button"
                  aria-pressed={selected}
                  disabled={!plan}
                  onClick={() => toggleMealType(mealType)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                    !plan
                      ? "border-brand bg-brand-soft text-brand opacity-80 cursor-default"
                      : selected
                      ? "border-brand bg-brand-soft text-brand cursor-pointer"
                      : "border-border bg-surface text-stone-600 hover:bg-surface-muted cursor-pointer"
                  }`}
                >
                  {mealType}
                </button>
              );
            })}
          </div>
          {!plan && (
            <p className="text-[11px] text-stone-500">
              Plan catalog metadata is unavailable; your previous meal types are
              preserved.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-stone-800">
            Selected Weekdays
          </p>
          <div
            className="grid grid-cols-4 gap-1.5 sm:grid-cols-7"
            role="group"
            aria-label="Select renewal weekdays"
          >
            {WEEKDAYS.map((day) => {
              const allowed = allowedWeekdaysSet.has(day.value);
              const selected = allowed && selectedWeekdays.includes(day.value);
              return (
                <button
                  key={day.value}
                  type="button"
                  disabled={!allowed}
                  aria-pressed={selected}
                  aria-label={day.label}
                  onClick={() => toggleWeekday(day.value)}
                  className={`rounded-xl border px-2 py-1.5 text-xs font-medium transition-colors ${
                    !allowed
                      ? "border-border bg-surface-muted text-stone-400 cursor-not-allowed opacity-60"
                      : selected
                      ? "border-brand bg-brand-soft text-brand cursor-pointer"
                      : "border-border bg-surface text-stone-600 hover:bg-surface-muted cursor-pointer"
                  }`}
                >
                  {day.short}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="renew_food_format"
            className="text-sm font-medium text-stone-800"
          >
            Preferred Food Format
          </label>
          <select
            id="renew_food_format"
            value={preferredFormat}
            disabled={availableFormats.length <= 1}
            onChange={(e) => setPreferredFormat(e.target.value as FoodFormat)}
            className="w-full h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground capitalize focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand disabled:opacity-70"
          >
            {availableFormats.map((fmt) => (
              <option key={fmt} value={fmt}>
                {fmt.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted/40 px-3 py-2 text-xs text-stone-700 cursor-pointer">
          <input
            type="checkbox"
            checked={requirePayment}
            onChange={(e) => setRequirePayment(e.target.checked)}
            className="h-4 w-4 rounded border-border accent-brand"
          />
          <span>
            Require Demo Payment before activating (complete in Billing &amp;
            Payments)
          </span>
        </label>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            isLoading={submitting}
            disabled={submitting || isPlanUnavailable}
          >
            Confirm Renewal
          </Button>
        </div>
      </form>
    </div>
  );
}

export function RenewSubscriptionModal({
  isOpen,
  subscription,
  plan,
  vendorName,
  accessToken,
  onClose,
  onSuccess,
}: RenewSubscriptionModalProps) {
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen || !subscription) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={`Renew Subscription #${subscription.id}`}
      description="Creates a new subscription linked to your previous plan preferences."
      className="max-w-xl"
    >
      <RenewSubscriptionForm
        key={subscription.id}
        subscription={subscription}
        plan={plan}
        vendorName={vendorName}
        accessToken={accessToken}
        onClose={onClose}
        onSuccess={onSuccess}
        onSubmittingChange={setSubmitting}
      />
    </Modal>
  );
}
