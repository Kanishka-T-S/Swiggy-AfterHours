"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  Calendar,
  Clock,
  Percent,
  Store,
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

function MealPlanDetailContent() {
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
  const [preferredFormat, setPreferredFormat] =
    useState<FoodFormat>("ready_to_eat");
  const [startDate, setStartDate] = useState<string>(getTodayIso);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdSub, setCreatedSub] = useState<Subscription | null>(null);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!Number.isFinite(planId) || planId <= 0) {
      return;
    }
    let active = true;

    async function loadPlanDetails() {
      try {
        const [planData, mealsData, vendorsData] = await Promise.all([
          subscriptionService.getMealPlan(planId),
          mealService.listMeals({ is_available: true, limit: 100 }),
          mealService.listVendors({ is_active: true, limit: 100 }),
        ]);
        if (!active) return;
        setPlan(planData);
        setMeals(mealsData);
        setVendors(vendorsData);
        setSelectedMealTypes(planData.included_meal_types);
        if (planData.allowed_food_formats.length > 0) {
          setPreferredFormat(planData.allowed_food_formats[0]);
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
  }, [planId, reloadTick]);

  const vendorById = useMemo(
    () => new Map(vendors.map((v) => [v.id, v])),
    [vendors]
  );

  const matchingMeals = useMemo(() => {
    if (!plan) return [];
    return meals.filter(
      (m) =>
        plan.included_meal_types.includes(m.meal_type) &&
        plan.allowed_food_formats.includes(m.food_format)
    );
  }, [meals, plan]);

  const estimatedPrice = useMemo(() => {
    if (!plan || plan.included_meal_types.length === 0) return "0.00";
    const ratio =
      selectedMealTypes.length / plan.included_meal_types.length;
    return (Number(plan.price) * ratio).toFixed(2);
  }, [plan, selectedMealTypes]);

  function toggleMealType(mealType: MealType) {
    setSelectedMealTypes((prev) =>
      prev.includes(mealType)
        ? prev.filter((item) => item !== mealType)
        : [...prev, mealType]
    );
  }

  async function handleSubscribe(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitError(null);

    if (!isAuthenticated || !accessToken) {
      router.push(`/login?next=${encodeURIComponent(`/plans/${planId}`)}`);
      return;
    }
    if (!plan) return;
    if (selectedMealTypes.length === 0) {
      setSubmitError("Select at least one meal type to subscribe.");
      return;
    }

    setSubmitting(true);
    try {
      const sub = await subscriptionService.createSubscription(
        {
          meal_plan_id: plan.id,
          selected_meal_types: selectedMealTypes,
          preferred_food_format: preferredFormat,
          start_date: startDate,
        },
        accessToken
      );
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

        {loading ? (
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
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          status={plan.is_active ? "active" : "inactive"}
                          label={plan.duration_type}
                        />
                        <span className="text-xs text-stone-500">
                          {plan.duration_days} days
                        </span>
                      </div>
                      <CardTitle className="mt-2 text-2xl">
                        {plan.name}
                      </CardTitle>
                      <CardDescription>
                        {plan.description ??
                          "Campus prepaid meal plan with automated daily scheduling."}
                      </CardDescription>
                    </div>
                    <p className="text-2xl font-bold text-foreground">
                      ₹{Number(plan.price).toFixed(2)}
                    </p>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs text-stone-600">
                  <div className="rounded-xl bg-surface-muted p-3 flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-brand" />
                    <span>Duration: {plan.duration_days} days</span>
                  </div>
                  <div className="rounded-xl bg-surface-muted p-3 flex items-center gap-2">
                    <Percent className="h-4 w-4 text-brand" />
                    <span>
                      Absence Credit: {Number(plan.absence_credit_percentage)}%
                    </span>
                  </div>
                  <div className="rounded-xl bg-surface-muted p-3 flex items-center gap-2">
                    <Clock className="h-4 w-4 text-brand" />
                    <span>Cutoff: {plan.cutoff_hours_before_meal}h prior</span>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Eligible Campus Meals &amp; Vendors</CardTitle>
                  <CardDescription>
                    Available catalog options matching this plan&apos;s meal
                    types and formats
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {matchingMeals.length === 0 ? (
                    <p className="text-sm text-stone-500">
                      No matching catalog meals are currently listed.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {matchingMeals.map((meal) => {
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
                    Customize your meal types and start date.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {createdSub ? (
                    <div className="space-y-4">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 space-y-2">
                        <div className="flex items-center gap-2 font-semibold">
                          <BadgeCheck className="h-5 w-5 text-emerald-600" />
                          Subscription Activated
                        </div>
                        <p className="text-xs">
                          Dates: {createdSub.start_date} to {createdSub.end_date}
                        </p>
                        <p className="text-xs">
                          Total Plan Value: ₹
                          {Number(createdSub.total_price).toFixed(2)}
                        </p>
                      </div>
                      <Link href="/subscription" className="block">
                        <Button variant="primary" className="w-full">
                          View My Subscription &amp; Schedules
                        </Button>
                      </Link>
                    </div>
                  ) : (
                    <form onSubmit={handleSubscribe} className="space-y-4">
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
                        onChange={(e) => setStartDate(e.target.value)}
                        required
                      />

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
