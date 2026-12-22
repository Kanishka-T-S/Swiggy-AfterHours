"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Calendar,
  CalendarDays,
  Clock,
  Info,
  Percent,
  Store,
  Users,
  Utensils,
} from "lucide-react";

import { AppShell } from "@/components/layout";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import {
  WEEKDAYS,
  formatWeekdaysSummary,
  normalizeWeekdays,
} from "@/lib/weekdays";
import { mealService } from "@/services/meal-service";
import { subscriptionService } from "@/services/subscription-service";
import type {
  FoodFormat,
  Meal,
  MealPlan,
  MealType,
  Subscription,
  Vendor,
} from "@/types/api";

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getSubscriptionOutcomeNotice(sub: Subscription): {
  title: string;
  description: string;
  containerClass: string;
  iconTone: "success" | "warning" | "neutral";
} {
  if (sub.status === "active") {
    return {
      title: "Subscription Activated",
      description:
        "Your subscription is active. View your scheduled meals and QR collection passes.",
      containerClass:
        "border-emerald-200 bg-emerald-50 text-emerald-900",
      iconTone: "success",
    };
  }
  if (sub.status === "pending_payment") {
    return {
      title: "Payment Pending — Subscription Not Yet Active",
      description:
        "Your subscription request was recorded with payment pending. It is not yet active and meal schedules will not be available until payment is completed.",
      containerClass: "border-amber-200 bg-amber-50 text-amber-900",
      iconTone: "warning",
    };
  }
  if (sub.status === "paused") {
    return {
      title: "Subscription Created (Paused)",
      description:
        "Your subscription was created in a paused state and is not currently scheduling meals.",
      containerClass: "border-amber-200 bg-amber-50 text-amber-900",
      iconTone: "warning",
    };
  }
  return {
    title: `Subscription Status: ${sub.status.replace(/_/g, " ")}`,
    description:
      "Your subscription was created. Review its current status in My Subscription.",
    containerClass: "border-stone-200 bg-stone-50 text-stone-900",
    iconTone: "neutral",
  };
}

export function MealPlanDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { isAuthenticated, accessToken } = useAuth();

  const planId = Number(params?.id);

  const [plan, setPlan] = useState<MealPlan | null>(null);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [selectedMealTypes, setSelectedMealTypes] = useState<MealType[]>([]);
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([]);
  const [preferredFormat, setPreferredFormat] =
    useState<FoodFormat>("ready_to_eat");
  const [startDate, setStartDate] = useState<string>(getTodayIso);
  const [requirePayment, setRequirePayment] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdSub, setCreatedSub] = useState<Subscription | null>(null);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  const isInvalidPlanId = !Number.isFinite(planId) || planId <= 0;

  useEffect(() => {
    if (isInvalidPlanId) {
      return;
    }
    let active = true;

    async function loadPlanDetails() {
      try {
        const [planData, mealsData, vendorsData] = await Promise.all([
          subscriptionService.getMealPlan(planId),
          mealService.listMeals({ is_available: true, limit: 100 }).catch(() => []),
          mealService.listVendors({ is_active: true, limit: 100 }).catch(() => []),
        ]);
        if (!active) return;
        setPlan(planData);
        setMeals(mealsData);
        setVendors(vendorsData);
        setSelectedMealTypes(planData.included_meal_types);
        setSelectedWeekdays(normalizeWeekdays(planData.available_weekdays));
        if (planData.allowed_food_formats.length > 0) {
          setPreferredFormat(planData.allowed_food_formats[0]);
        }
        const today = getTodayIso();
        if (planData.valid_from && today < planData.valid_from) {
          setStartDate(planData.valid_from);
        } else if (planData.valid_until && today > planData.valid_until) {
          setStartDate(planData.valid_until);
        }
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load meal plan details."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadPlanDetails();
    return () => {
      active = false;
    };
  }, [isInvalidPlanId, planId, reloadTick]);

  const vendorById = useMemo(
    () => new Map(vendors.map((v) => [v.id, v])),
    [vendors]
  );

  const planVendor = useMemo(() => {
    if (!plan || plan.vendor_id === null) return null;
    return vendorById.get(plan.vendor_id) ?? null;
  }, [plan, vendorById]);

  const allowedWeekdaysSet = useMemo(
    () => new Set(plan ? normalizeWeekdays(plan.available_weekdays) : []),
    [plan]
  );

  const catalogPreviewMeals = useMemo(() => {
    if (!plan) return [];
    return meals.filter((m) => {
      if (plan.vendor_id !== null && m.vendor_id !== plan.vendor_id) {
        return false;
      }
      return (
        plan.included_meal_types.includes(m.meal_type) &&
        plan.allowed_food_formats.includes(m.food_format)
      );
    });
  }, [meals, plan]);

  const estimatedPrice = useMemo(() => {
    if (!plan || plan.included_meal_types.length === 0) return "0.00";
    const ratio =
      selectedMealTypes.length / plan.included_meal_types.length;
    return (Number(plan.price) * ratio).toFixed(2);
  }, [plan, selectedMealTypes]);

  const isPlanOpenForSubscription =
    plan !== null && plan.is_active && plan.is_published;

  function toggleMealType(mealType: MealType) {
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
      return normalizeWeekdays(next, plan?.available_weekdays);
    });
  }

  async function handleSubscribe(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitError(null);

    if (!isAuthenticated || !accessToken) {
      router.push(`/login?next=${encodeURIComponent(`/plans/${planId}`)}`);
      return;
    }
    if (!plan) return;
    if (!plan.is_active || !plan.is_published) {
      setSubmitError("This meal plan is not currently open for subscriptions.");
      return;
    }
    if (selectedMealTypes.length === 0) {
      setSubmitError("Select at least one meal type to subscribe.");
      return;
    }
    const validSelectedWeekdays = normalizeWeekdays(
      selectedWeekdays,
      plan.available_weekdays
    );
    if (validSelectedWeekdays.length === 0) {
      setSubmitError("Select at least one available weekday to subscribe.");
      return;
    }
    if (!startDate) {
      setSubmitError("Select a valid start date.");
      return;
    }
    if (plan.valid_from && startDate < plan.valid_from) {
      setSubmitError(
        `Start date cannot be earlier than ${plan.valid_from}.`
      );
      return;
    }
    if (plan.valid_until && startDate > plan.valid_until) {
      setSubmitError(
        `Start date cannot be later than ${plan.valid_until}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const sub = await subscriptionService.createSubscription(
        {
          meal_plan_id: plan.id,
          selected_meal_types: selectedMealTypes,
          selected_weekdays: validSelectedWeekdays,
          preferred_food_format: preferredFormat,
          start_date: startDate,
          ...(requirePayment ? { require_payment: true } : {}),
        },
        accessToken
      );
      if (sub.status === "pending_payment") {
        router.push("/payments");
        return;
      }
      setCreatedSub(sub);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError
          ? err.detail
          : "Unable to create subscription. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const outcomeNotice = createdSub
    ? getSubscriptionOutcomeNotice(createdSub)
    : null;

  return (
    <AppShell pageTitle="Meal Plan Details">
      <div className="space-y-6">
        <Link
          href="/plans"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-brand"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Meal Plans
        </Link>

        {isInvalidPlanId ? (
          <ErrorState
            title="Plan unavailable"
            message="Invalid meal plan ID."
          />
        ) : loading ? (
          <LoadingState message="Loading meal plan details..." />
        ) : error || !plan ? (
          <ErrorState
            title="Plan unavailable"
            message={error ?? "Meal plan not found."}
            onRetry={retryLoad}
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-6">
              <Card>
                <CardHeader>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          status={isPlanOpenForSubscription ? "active" : "inactive"}
                          label={plan.duration_type}
                        />
                        {!plan.is_published && (
                          <StatusBadge status="inactive" label="Unpublished" />
                        )}
                        <span className="text-xs text-stone-500">
                          {plan.duration_days}{" "}
                          {plan.duration_days === 1 ? "day" : "days"}
                        </span>
                      </div>
                      <CardTitle className="mt-2 text-2xl">
                        {plan.name}
                      </CardTitle>
                      {plan.vendor_id !== null && (
                        <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-stone-700">
                          <Store className="h-4 w-4 text-brand" />
                          {planVendor
                            ? `${planVendor.name} (${planVendor.food_category})`
                            : `Vendor #${plan.vendor_id}`}
                        </p>
                      )}
                      <CardDescription>
                        {plan.description ??
                          "Campus prepaid meal plan with automated weekday-aware scheduling."}
                      </CardDescription>
                    </div>
                    <p className="text-2xl font-bold text-foreground">
                      ₹{Number(plan.price).toFixed(2)}
                    </p>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs text-stone-600">
                  <div className="rounded-xl bg-surface-muted p-3 flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-brand shrink-0" />
                    <span>
                      Duration: {plan.duration_days}{" "}
                      {plan.duration_days === 1 ? "day" : "days"}
                    </span>
                  </div>
                  <div className="rounded-xl bg-surface-muted p-3 flex items-center gap-2">
                    <Percent className="h-4 w-4 text-brand shrink-0" />
                    <span>
                      Absence Credit: {Number(plan.absence_credit_percentage)}%
                    </span>
                  </div>
                  <div className="rounded-xl bg-surface-muted p-3 flex items-center gap-2">
                    <Clock className="h-4 w-4 text-brand shrink-0" />
                    <span>Cutoff: {plan.cutoff_hours_before_meal}h prior</span>
                  </div>
                  <div className="rounded-xl bg-surface-muted p-3 flex items-center gap-2 sm:col-span-2 lg:col-span-3">
                    <CalendarDays className="h-4 w-4 text-brand shrink-0" />
                    <span>
                      Available Weekdays:{" "}
                      {formatWeekdaysSummary(plan.available_weekdays)}
                    </span>
                  </div>
                  {plan.daily_capacity !== null && (
                    <div className="rounded-xl bg-surface-muted p-3 flex items-center gap-2">
                      <Utensils className="h-4 w-4 text-brand shrink-0" />
                      <span>
                        Daily Capacity: {plan.daily_capacity} meals / slot
                      </span>
                    </div>
                  )}
                  {plan.max_subscribers !== null && (
                    <div className="rounded-xl bg-surface-muted p-3 flex items-center gap-2">
                      <Users className="h-4 w-4 text-brand shrink-0" />
                      <span>Max Subscribers: {plan.max_subscribers}</span>
                    </div>
                  )}
                  {(plan.valid_from || plan.valid_until) && (
                    <div className="rounded-xl bg-surface-muted p-3 flex items-center gap-2 sm:col-span-2 lg:col-span-3">
                      <Info className="h-4 w-4 text-brand shrink-0" />
                      <span>
                        Plan Validity:{" "}
                        {plan.valid_from ?? "Anytime"} to{" "}
                        {plan.valid_until ?? "No end limit"}
                      </span>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>
                    {plan.vendor_id !== null
                      ? "Vendor Meal Catalog Preview"
                      : "General Campus Catalog Preview"}
                  </CardTitle>
                  <CardDescription>
                    {plan.vendor_id !== null
                      ? `Sample available meals from ${
                          planVendor?.name ?? `Vendor #${plan.vendor_id}`
                        } matching this plan's meal types and formats.`
                      : "Sample available campus meals matching this plan's meal types and formats. Plan-specific item assignments are not listed separately by the API yet."}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {catalogPreviewMeals.length === 0 ? (
                    <p className="text-sm text-stone-500">
                      No matching catalog meals are currently listed.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {catalogPreviewMeals.map((meal) => {
                        const vendor = vendorById.get(meal.vendor_id);
                        return (
                          <div
                            key={meal.id}
                            className="rounded-xl border border-border p-3.5 space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-foreground">
                                {meal.name}
                              </p>
                              <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium capitalize text-orange-800">
                                {meal.meal_type}
                              </span>
                            </div>
                            <p className="text-xs text-stone-500 inline-flex items-center gap-1">
                              <Store className="h-3.5 w-3.5" />
                              {vendor?.name ?? `Vendor #${meal.vendor_id}`}
                            </p>
                            <div className="flex items-center justify-between text-xs text-stone-500 pt-1">
                              <span className="capitalize">
                                {meal.food_format.replace(/_/g, " ")}
                              </span>
                              {meal.calories !== null && (
                                <span>{meal.calories} kcal</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div>
              <Card className="sticky top-24">
                <CardHeader>
                  <CardTitle>Configure Subscription</CardTitle>
                  <CardDescription>
                    Customize your meal types, weekdays, and start date.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {createdSub && outcomeNotice ? (
                    <div className="space-y-4">
                      <div
                        className={`rounded-xl border p-4 text-sm space-y-2 ${outcomeNotice.containerClass}`}
                      >
                        <div className="flex items-center gap-2 font-semibold">
                          {outcomeNotice.iconTone === "success" ? (
                            <BadgeCheck className="h-5 w-5 text-emerald-600 shrink-0" />
                          ) : (
                            <AlertCircle className="h-5 w-5 text-amber-600 shrink-0" />
                          )}
                          <span>{outcomeNotice.title}</span>
                        </div>
                        <p className="text-xs">{outcomeNotice.description}</p>
                        <div className="pt-1 space-y-1 text-xs">
                          <p>
                            Status:{" "}
                            <span className="font-medium capitalize">
                              {createdSub.status.replace(/_/g, " ")}
                            </span>{" "}
                            (Payment: {createdSub.payment_status})
                          </p>
                          <p>
                            Dates: {createdSub.start_date} to{" "}
                            {createdSub.end_date}
                          </p>
                          <p>
                            Weekdays:{" "}
                            {formatWeekdaysSummary(createdSub.selected_weekdays)}
                          </p>
                          <p>
                            Total Plan Value: ₹
                            {Number(createdSub.total_price).toFixed(2)}
                          </p>
                        </div>
                      </div>
                      {createdSub.status === "pending_payment" && (
                        <Link href="/payments" className="block">
                          <Button variant="primary" className="w-full">
                            Pay Now (Demo)
                          </Button>
                        </Link>
                      )}
                      <Link href="/subscription" className="block">
                        <Button
                          variant={
                            createdSub.status === "pending_payment"
                              ? "outline"
                              : "primary"
                          }
                          className="w-full"
                        >
                          View My Subscription
                        </Button>
                      </Link>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleSubscribe}
                      noValidate
                      className="space-y-4"
                    >
                      {!isPlanOpenForSubscription && (
                        <div
                          role="alert"
                          className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800"
                        >
                          This meal plan is currently inactive or unpublished and
                          cannot accept new subscriptions.
                        </div>
                      )}

                      {submitError && (
                        <div
                          role="alert"
                          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                        >
                          {submitError}
                        </div>
                      )}

                      <div className="space-y-2">
                        <p className="text-sm font-medium text-stone-800">
                          Select Meal Types
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {plan.included_meal_types.map((mealType) => {
                            const selected =
                              selectedMealTypes.includes(mealType);
                            return (
                              <button
                                key={mealType}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => toggleMealType(mealType)}
                                className={`rounded-xl border px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                                  selected
                                    ? "border-brand bg-brand-soft text-brand"
                                    : "border-border bg-surface text-stone-600 hover:bg-surface-muted"
                                }`}
                              >
                                {mealType}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <p className="text-sm font-medium text-stone-800">
                          Select Weekdays
                        </p>
                        <div
                          className="grid grid-cols-4 gap-1.5 sm:grid-cols-7 lg:grid-cols-4"
                          role="group"
                          aria-label="Select subscription weekdays"
                        >
                          {WEEKDAYS.map((day) => {
                            const allowed = allowedWeekdaysSet.has(day.value);
                            const selected =
                              allowed && selectedWeekdays.includes(day.value);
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
                        <p className="text-[11px] text-stone-500">
                          Only weekdays offered by this plan can be selected.
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="food_format"
                          className="text-sm font-medium text-stone-800"
                        >
                          Preferred Food Format
                        </label>
                        <select
                          id="food_format"
                          value={preferredFormat}
                          onChange={(e) =>
                            setPreferredFormat(e.target.value as FoodFormat)
                          }
                          className="w-full h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground capitalize focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
                        >
                          {plan.allowed_food_formats.map((fmt) => (
                            <option key={fmt} value={fmt}>
                              {fmt.replace(/_/g, " ")}
                            </option>
                          ))}
                        </select>
                      </div>

                      <Input
                        label="Start Date"
                        type="date"
                        value={startDate}
                        min={plan.valid_from ?? undefined}
                        max={plan.valid_until ?? undefined}
                        onChange={(e) => setStartDate(e.target.value)}
                        required
                      />

                      <label className="flex items-start gap-2.5 rounded-xl border border-border bg-surface p-3 text-xs text-stone-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={requirePayment}
                          onChange={(e) => setRequirePayment(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-border accent-brand"
                        />
                        <span>
                          <span className="font-medium text-foreground block">
                            Require demo payment before activation
                          </span>
                          Starts as pending payment; schedules are generated
                          after completing demo checkout on the Billing page.
                        </span>
                      </label>

                      <div className="rounded-xl bg-surface-muted p-3.5 flex items-center justify-between">
                        <span className="text-xs font-medium text-stone-600">
                          Calculated Plan Price
                        </span>
                        <span className="text-lg font-bold text-foreground">
                          ₹{estimatedPrice}
                        </span>
                      </div>

                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        isLoading={submitting}
                        disabled={!isPlanOpenForSubscription}
                        className="w-full"
                      >
                        {isAuthenticated
                          ? "Confirm Subscription"
                          : "Sign In to Subscribe"}
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function MealPlanDetailPage() {
  return (
    <Suspense
      fallback={
        <AppShell pageTitle="Meal Plan Details">
          <LoadingState message="Loading meal plan details..." />
        </AppShell>
      }
    >
      <MealPlanDetailContent />
    </Suspense>
  );
}
