"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CalendarCheck,
  Coins,
  Leaf,
  TrendingUp,
  Utensils,
} from "lucide-react";

import { AppShell } from "@/components/layout";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/ui";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { collectionService } from "@/services/collection-service";
import { mealService } from "@/services/meal-service";
import { subscriptionService } from "@/services/subscription-service";
import type {
  MealSchedule,
  StudentFoodTrackerResponse,
  Subscription,
  Vendor,
} from "@/types/api";

function InsightsContent() {
  const { accessToken } = useAuth();

  const [tracker, setTracker] = useState<StudentFoodTrackerResponse | null>(
    null
  );
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    async function loadInsights() {
      try {
        const [trackerData, subsData, vendorsData] = await Promise.all([
          collectionService.getMyTracker(accessToken ?? undefined),
          subscriptionService.listMySubscriptions(accessToken ?? undefined),
          mealService.listVendors({ limit: 100 }),
        ]);
        if (!active) return;
        setTracker(trackerData);
        setSubscriptions(subsData);
        setVendors(vendorsData);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load student meal insights."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadInsights();
    return () => {
      active = false;
    };
  }, [accessToken, reloadTick]);

  const vendorById = useMemo(
    () => new Map(vendors.map((v) => [v.id, v])),
    [vendors]
  );

  const stats = useMemo(() => {
    if (!tracker) return null;

    const allSchedulesMap = new Map<number, MealSchedule>();
    for (const s of [
      ...tracker.upcoming_meals,
      ...tracker.collected_meals,
      ...tracker.missed_meals,
      ...tracker.cancelled_meals,
    ]) {
      allSchedulesMap.set(s.id, s);
    }
    const allSchedules = Array.from(allSchedulesMap.values());

    const totalScheduled = allSchedules.length;
    const totalCollected = tracker.collected_meals.length;
    const totalMissed = tracker.missed_meals.length;
    const totalAbsences = tracker.absence_history.length;

    const absenceCreditsEarned = tracker.absence_history.reduce(
      (sum, a) => sum + Number(a.credit_amount),
      0
    );
    const walletRedemptionsTotal = tracker.wallet_transactions
      .filter((t) => t.transaction_type === "meal_redemption")
      .reduce((sum, t) => sum + Number(t.amount), 0);
    const subscriptionExpenditure = subscriptions.reduce(
      (sum, s) => sum + Number(s.total_price),
      0
    );

    const eligibleCompletedDenominator = totalCollected + totalMissed;
    const collectionRate =
      eligibleCompletedDenominator > 0
        ? Math.round((totalCollected / eligibleCompletedDenominator) * 100)
        : null;

    const mealTypeCounts: Record<string, number> = {
      breakfast: 0,
      lunch: 0,
      dinner: 0,
      snacks: 0,
    };
    const vendorCounts = new Map<number, number>();

    for (const s of allSchedules) {
      mealTypeCounts[s.meal_type] = (mealTypeCounts[s.meal_type] ?? 0) + 1;
      vendorCounts.set(s.vendor_id, (vendorCounts.get(s.vendor_id) ?? 0) + 1);
    }

    return {
      totalScheduled,
      totalCollected,
      totalAbsences,
      absenceCreditsEarned,
      walletRedemptionsTotal,
      subscriptionExpenditure,
      collectionRate,
      mealTypeCounts,
      vendorCounts: Array.from(vendorCounts.entries()).sort(
        (a, b) => b[1] - a[1]
      ),
    };
  }, [tracker, subscriptions]);

  if (loading) {
    return <LoadingState message="Calculating insights from your meal records..." />;
  }

  if (error || !tracker || !stats) {
    return (
      <ErrorState
        title="Could not load insights"
        message={error ?? "No tracker data returned."}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Meals Collected / Scheduled
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {stats.totalCollected} / {stats.totalScheduled}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Weekly collected: {tracker.weekly_collected_count} &middot;
              Monthly: {tracker.monthly_collected_count}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <TrendingUp className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Collection Rate
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {stats.collectionRate !== null
                ? `${stats.collectionRate}%`
                : "N/A"}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Collected / (Collected + Missed), excluding cancelled absences
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Coins className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Absence Credits Earned
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              ₹{stats.absenceCreditsEarned.toFixed(2)}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Across {stats.totalAbsences} declared absences
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Utensils className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Subscription Expenditure
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              ₹{stats.subscriptionExpenditure.toFixed(2)}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Wallet redemptions: ₹{stats.walletRedemptionsTotal.toFixed(2)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Leaf className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Food Waste Saved
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {tracker.food_waste_indicators.estimated_meals_saved_via_absence}{" "}
              meals
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Cancelled in advance before cutoff
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <BarChart3 className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Nutrition Tracked
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {tracker.nutrition_summary.total_calories !== null
                ? `${tracker.nutrition_summary.total_calories} kcal`
                : "No data"}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              {tracker.nutrition_summary.total_protein_grams !== null
                ? `${tracker.nutrition_summary.total_protein_grams}g protein (${tracker.nutrition_summary.meals_with_nutrition_data} meals)`
                : "Calculated only when collected meals include nutrition info"}
            </p>
          </CardContent>
        </Card>
      </div>

      {stats.totalScheduled === 0 ? (
        <EmptyState
          title="No meal activity to chart yet"
          description="Subscribe to a meal plan and collect or manage meals to view meal type and vendor distributions."
          icon={<BarChart3 className="h-6 w-6" />}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Meal Type Distribution</CardTitle>
              <CardDescription>
                All-time scheduled slots across your subscriptions
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {Object.entries(stats.mealTypeCounts).map(([type, count]) => {
                const pct =
                  stats.totalScheduled > 0
                    ? Math.round((count / stats.totalScheduled) * 100)
                    : 0;
                return (
                  <div key={type} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium capitalize text-foreground">
                        {type}
                      </span>
                      <span className="text-stone-500">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full bg-brand"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Vendor Distribution</CardTitle>
              <CardDescription>
                Scheduled meals grouped by participating campus vendor
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {stats.vendorCounts.map(([vendorId, count]) => {
                const pct =
                  stats.totalScheduled > 0
                    ? Math.round((count / stats.totalScheduled) * 100)
                    : 0;
                return (
                  <div key={vendorId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">
                        {vendorById.get(vendorId)?.name ??
                          `Vendor #${vendorId}`}
                      </span>
                      <span className="text-stone-500">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-surface-muted overflow-hidden">
                      <div
                        className="h-full bg-emerald-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function InsightsPage() {
  return (
    <AppShell pageTitle="Student Insights">
      <ProtectedRoute>
        <InsightsContent />
      </ProtectedRoute>
    </AppShell>
  );
}
