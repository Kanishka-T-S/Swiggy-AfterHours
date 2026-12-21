"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck,
  CalendarOff,
  Clock,
  History,
  QrCode,
  Store,
  UtensilsCrossed,
  Wallet as WalletIcon,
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
  StatusBadge,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { mealService } from "@/services/meal-service";
import { subscriptionService } from "@/services/subscription-service";
import { walletService } from "@/services/wallet-service";
import type {
  Meal,
  MealPlan,
  MealSchedule,
  Subscription,
  Vendor,
  Wallet,
} from "@/types/api";
import { DashboardCards } from "./dashboard-cards";

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatTime(isoDatetime: string): string {
  const parsed = new Date(isoDatetime);
  if (Number.isNaN(parsed.getTime())) return isoDatetime;
  return parsed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-label="Loading dashboard">
      <div className="h-28 rounded-2xl bg-surface-muted border border-border" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="h-36 rounded-2xl bg-surface-muted border border-border"
          />
        ))}
      </div>
      <div className="h-64 rounded-2xl bg-surface-muted border border-border" />
    </div>
  );
}

export function StudentDashboard() {
  const { student, accessToken } = useAuth();

  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [plans, setPlans] = useState<MealPlan[]>([]);
  const [schedules, setSchedules] = useState<MealSchedule[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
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

    async function fetchDashboardData() {
      try {
        const [
          walletData,
          subsData,
          plansData,
          schedulesData,
          mealsData,
          vendorsData,
        ] = await Promise.all([
          walletService.getMyWallet(accessToken ?? undefined),
          subscriptionService.listMySubscriptions(accessToken ?? undefined),
          subscriptionService.listMealPlans(),
          subscriptionService.listMySchedules(
            { limit: 100 },
            accessToken ?? undefined
          ),
          mealService.listMeals({ limit: 100 }),
          mealService.listVendors({ limit: 100 }),
        ]);
        if (!active) return;
        setWallet(walletData);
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
            : "Unable to load your student dashboard right now."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void fetchDashboardData();
    return () => {
      active = false;
    };
  }, [accessToken, reloadTick]);

  const mealById = useMemo(
    () => new Map(meals.map((m) => [m.id, m])),
    [meals]
  );
  const vendorById = useMemo(
    () => new Map(vendors.map((v) => [v.id, v])),
    [vendors]
  );
  const planById = useMemo(
    () => new Map(plans.map((p) => [p.id, p])),
    [plans]
  );

  const activeSubscription = useMemo(
    () => subscriptions.find((s) => s.status === "active") ?? null,
    [subscriptions]
  );
  const activePlanName = activeSubscription
    ? planById.get(activeSubscription.meal_plan_id)?.name ?? null
    : null;

  const todayIso = getLocalTodayIso();
  const todaysMeals = useMemo(
    () => schedules.filter((s) => s.scheduled_date === todayIso),
    [schedules, todayIso]
  );
  const upcomingSchedules = useMemo(
    () =>
      schedules.filter(
        (s) => s.status === "scheduled" && s.scheduled_date >= todayIso
      ),
    [schedules, todayIso]
  );

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load dashboard"
        message={error}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Card className="border-orange-200/80">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand">
              Welcome back
            </p>
            <CardTitle className="text-xl sm:text-2xl mt-0.5">
              {student?.name ?? "Student"}
            </CardTitle>
            <CardDescription>
              {student?.registration_number} &middot; {student?.department} &middot;
              Year {student?.year_of_study}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/plans">
              <Button variant="primary" size="sm">
                Browse Meal Plans
              </Button>
            </Link>
            <Link href="/subscription">
              <Button variant="outline" size="sm">
                My Subscription
              </Button>
            </Link>
          </div>
        </CardHeader>
      </Card>

      <DashboardCards
        walletBalance={wallet?.balance ?? "0.00"}
        activeSubscription={activeSubscription}
        activePlanName={activePlanName}
        todaysMealsCount={todaysMeals.length}
        upcomingCollectionsCount={upcomingSchedules.length}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Today&apos;s Meals</CardTitle>
              <CardDescription>
                Scheduled meals and collection status for {todayIso}
              </CardDescription>
            </div>
            <Link
              href="/subscription"
              className="text-xs font-semibold text-brand hover:text-brand-hover"
            >
              View full schedule
            </Link>
          </CardHeader>
          <CardContent>
            {todaysMeals.length === 0 ? (
              <EmptyState
                title="No meals scheduled for today"
                description="Subscribe to a campus meal plan to automatically schedule your daily breakfast, lunch, or dinner."
                icon={<UtensilsCrossed className="h-6 w-6" />}
                action={
                  <Link href="/plans">
                    <Button variant="primary" size="sm">
                      Explore Meal Plans
                    </Button>
                  </Link>
                }
              />
            ) : (
              <ul className="divide-y divide-border">
                {todaysMeals.map((sched) => {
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
                          <span className="inline-flex items-center gap-1">
                            <Store className="h-3.5 w-3.5" aria-hidden="true" />
                            {vendor?.name ?? `Vendor #${sched.vendor_id}`}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatTime(sched.scheduled_datetime)}
                          </span>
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

        <Card>
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>Jump to your campus food tools</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <Link
              href="/plans"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <UtensilsCrossed className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">Explore Meal Plans</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              href="/subscription"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <CalendarCheck className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">View Subscription</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              href="/wallet"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <WalletIcon className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">Food Wallet Ledger</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              href="/absences"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <CalendarOff className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">Mark Absence</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              href="/qr-collection"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <QrCode className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">QR Meal Collection</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              href="/discover"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <UtensilsCrossed className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">Discover Meals</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              href="/voting"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <CalendarCheck className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">Vote for Menu</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              href="/feedback"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <History className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">Submit Feedback</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>
            <Link
              href="/meal-history"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <History className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">Meal History &amp; Insights</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Upcoming Meal Schedules</CardTitle>
            <CardDescription>
              Next scheduled meals from your active subscription
            </CardDescription>
          </div>
          <Link
            href="/subscription"
            className="text-xs font-semibold text-brand hover:text-brand-hover"
          >
            Manage schedules
          </Link>
        </CardHeader>
        <CardContent>
          {upcomingSchedules.length === 0 ? (
            <EmptyState
              title="No upcoming scheduled meals"
              description="Your upcoming meal schedules will appear here once you subscribe to an active meal plan."
              icon={<CalendarCheck className="h-6 w-6" />}
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {upcomingSchedules.slice(0, 6).map((sched) => {
                const meal = mealById.get(sched.meal_id);
                const vendor = vendorById.get(sched.vendor_id);
                return (
                  <div
                    key={sched.id}
                    className="rounded-xl border border-border p-3.5 bg-surface flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {meal?.name ?? `Meal #${sched.meal_id}`}
                        </p>
                        <p className="text-xs text-stone-500">
                          {vendor?.name ?? `Vendor #${sched.vendor_id}`}
                        </p>
                      </div>
                      <StatusBadge status={sched.status} />
                    </div>
                    <div className="flex items-center justify-between text-xs text-stone-500 pt-2 border-t border-border">
                      <span>{sched.scheduled_date}</span>
                      <span className="capitalize font-medium text-stone-700">
                        {sched.meal_type} &middot;{" "}
                        {formatTime(sched.scheduled_datetime)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
