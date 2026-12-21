"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarCheck, Clock, RefreshCw, Store } from "lucide-react";

import { AppShell } from "@/components/layout";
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
  StatusBadge,
} from "@/components/ui";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { mealService } from "@/services/meal-service";
import { subscriptionService } from "@/services/subscription-service";
import type {
  Meal,
  MealPlan,
  MealSchedule,
  MealScheduleStatus,
  Subscription,
  Vendor,
} from "@/types/api";

type ScheduleFilter = "all" | MealScheduleStatus;

function SubscriptionContent() {
  const { accessToken } = useAuth();

  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [plans, setPlans] = useState<MealPlan[]>([]);
  const [schedules, setSchedules] = useState<MealSchedule[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);

  const [statusFilter, setStatusFilter] = useState<ScheduleFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;

    async function loadData() {
      try {
        const [subsData, plansData, schedulesData, mealsData, vendorsData] =
          await Promise.all([
            subscriptionService.listMySubscriptions(accessToken ?? undefined),
            subscriptionService.listMealPlans(),
            subscriptionService.listMySchedules(
              { limit: 150 },
              accessToken ?? undefined
            ),
            mealService.listMeals({ limit: 100 }),
            mealService.listVendors({ limit: 100 }),
          ]);
        if (!active) return;
        setSubscriptions(subsData);
        setPlans(plansData);
        setSchedules(schedulesData);
        setMeals(mealsData);
        setVendors(vendorsData);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load your subscription details."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadData();
    return () => {
      active = false;
    };
  }, [accessToken, reloadTick]);

  const planById = useMemo(
    () => new Map(plans.map((p) => [p.id, p])),
    [plans]
  );
  const mealById = useMemo(
    () => new Map(meals.map((m) => [m.id, m])),
    [meals]
  );
  const vendorById = useMemo(
    () => new Map(vendors.map((v) => [v.id, v])),
    [vendors]
  );

  const activeSub = useMemo(
    () => subscriptions.find((s) => s.status === "active") ?? null,
    [subscriptions]
  );

  const filteredSchedules = useMemo(() => {
    if (statusFilter === "all") return schedules;
    return schedules.filter((s) => s.status === statusFilter);
  }, [schedules, statusFilter]);

  async function handleSyncSchedules(subscriptionId: number) {
    if (!accessToken) return;
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await subscriptionService.generateSchedules(
        subscriptionId,
        accessToken
      );
      setSyncMessage(
        `Schedules synced (${res.created_count} created, ${res.total_schedules} total).`
      );
      setReloadTick((prev) => prev + 1);
    } catch (err) {
      setSyncMessage(
        err instanceof ApiError ? err.detail : "Failed to sync schedules."
      );
    } finally {
      setSyncing(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading your subscriptions and schedules..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load subscriptions"
        message={error}
        onRetry={retryLoad}
      />
    );
  }

  if (subscriptions.length === 0) {
    return (
      <EmptyState
        title="No meal subscriptions yet"
        description="Browse our campus meal plans to activate your weekly or monthly meal subscription."
        icon={<CalendarCheck className="h-6 w-6" />}
        action={
          <Link href="/plans">
            <Button variant="primary">Explore Meal Plans</Button>
          </Link>
        }
      />
    );
  }

  const activePlan = activeSub ? planById.get(activeSub.meal_plan_id) : null;

  return (
    <div className="space-y-6">
      {activeSub && (
        <Card className="border-orange-200/80">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <StatusBadge status={activeSub.status} />
                <span className="text-xs text-stone-500">
                  Subscription #{activeSub.id}
                </span>
              </div>
              <CardTitle className="mt-2 text-xl">
                {activePlan?.name ?? `Meal Plan #${activeSub.meal_plan_id}`}
              </CardTitle>
              <CardDescription>
                {activeSub.start_date} to {activeSub.end_date} &middot;{" "}
                {activeSub.preferred_food_format.replace(/_/g, " ")}
              </CardDescription>
            </div>

            <div className="flex flex-col items-start sm:items-end gap-2">
              <p className="text-xl font-bold text-foreground">
                ₹{Number(activeSub.total_price).toFixed(2)}
              </p>
              <Button
                variant="outline"
                size="sm"
                isLoading={syncing}
                onClick={() => void handleSyncSchedules(activeSub.id)}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Sync Schedules
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {activeSub.selected_meal_types.map((mt) => (
                <span
                  key={mt}
                  className="rounded-lg bg-brand-soft px-2.5 py-1 text-xs font-medium capitalize text-orange-800"
                >
                  {mt}
                </span>
              ))}
            </div>
            {syncMessage && (
              <p className="text-xs font-medium text-stone-700 bg-surface-muted rounded-lg px-3 py-2">
                {syncMessage}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Scheduled Meals</CardTitle>
            <CardDescription>
              Automatically generated daily meal slots from your subscription
            </CardDescription>
          </div>

          <div className="inline-flex flex-wrap rounded-xl border border-border bg-surface p-1 gap-1">
            {(
              [
                "all",
                "scheduled",
                "collected",
                "cancelled",
                "missed",
              ] as ScheduleFilter[]
            ).map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setStatusFilter(filter)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                  statusFilter === filter
                    ? "bg-brand text-white"
                    : "text-stone-600 hover:bg-surface-muted"
                }`}
              >
                {filter}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent>
          {filteredSchedules.length === 0 ? (
            <EmptyState
              title="No matching schedules"
              description="No meal schedules match the selected status filter."
              icon={<Clock className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {filteredSchedules.map((sched) => {
                const meal = mealById.get(sched.meal_id);
                const vendor = vendorById.get(sched.vendor_id);
                return (
                  <li
                    key={sched.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-foreground">
                          {meal?.name ?? `Meal #${sched.meal_id}`}
                        </span>
                        <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium capitalize text-stone-700">
                          {sched.meal_type}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                        <span>{sched.scheduled_date}</span>
                        <span className="inline-flex items-center gap-1">
                          <Store className="h-3.5 w-3.5" />
                          {vendor?.name ?? `Vendor #${sched.vendor_id}`}
                        </span>
                        <span>Unit: ₹{Number(sched.unit_price).toFixed(2)}</span>
                      </div>
                    </div>
                    <StatusBadge status={sched.status} />
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function SubscriptionPage() {
  return (
    <AppShell pageTitle="My Subscription">
      <ProtectedRoute>
        <SubscriptionContent />
      </ProtectedRoute>
    </AppShell>
  );
}
