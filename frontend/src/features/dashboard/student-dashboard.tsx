"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CalendarCheck,
  CalendarOff,
  Clock,
  History,
  Play,
  QrCode,
  RefreshCw,
  Store,
  User,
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
import { getTodayIstIso } from "@/lib/dates";
import { formatWeekdaysSummary } from "@/lib/weekdays";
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

function diffCalendarDays(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  if (
    !Number.isInteger(fy) ||
    !Number.isInteger(fm) ||
    !Number.isInteger(fd) ||
    !Number.isInteger(ty) ||
    !Number.isInteger(tm) ||
    !Number.isInteger(td)
  ) {
    return 0;
  }
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

function parseSortMs(isoDatetime: string | null | undefined): number {
  if (!isoDatetime) return 0;
  const ms = new Date(isoDatetime).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function formatIstTime(isoDatetime: string): string {
  const parsed = new Date(isoDatetime);
  if (Number.isNaN(parsed.getTime())) return isoDatetime;
  return parsed.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

function formatIstDateTime(isoDatetime: string | null | undefined): string {
  if (!isoDatetime) return "Unknown time";
  const parsed = new Date(isoDatetime);
  if (Number.isNaN(parsed.getTime())) return isoDatetime;
  return parsed.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" aria-label="Loading dashboard">
      <div className="h-28 rounded-2xl bg-surface-muted border border-border" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {[1, 2, 3, 4, 5].map((idx) => (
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

interface ActivityEvent {
  id: string;
  title: string;
  subtitle: string;
  timestamp: string;
  sortMs: number;
  status: string;
}

export function StudentDashboard() {
  const { student, accessToken } = useAuth();

  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [plans, setPlans] = useState<MealPlan[]>([]);
  const [upcomingRaw, setUpcomingRaw] = useState<MealSchedule[]>([]);
  const [collectedRaw, setCollectedRaw] = useState<MealSchedule[]>([]);
  const [upcomingUnavailable, setUpcomingUnavailable] = useState(false);
  const [collectedUnavailable, setCollectedUnavailable] = useState(false);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [partialWarnings, setPartialWarnings] = useState<string[]>([]);
  const [reloadTick, setReloadTick] = useState(0);

  const [resumingId, setResumingId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const todayIst = useMemo(() => getTodayIstIso(), []);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setPartialWarnings([]);
    setActionError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;

    async function fetchDashboardData() {
      const [
        subsRes,
        upcomingRes,
        collectedRes,
        walletRes,
        plansRes,
        mealsRes,
        vendorsRes,
      ] = await Promise.allSettled([
        subscriptionService.listMySubscriptions(accessToken ?? undefined, 100),
        subscriptionService.listMySchedules(
          { from_date: todayIst, status: "scheduled", limit: 200 },
          accessToken ?? undefined
        ),
        subscriptionService.listMySchedules(
          { status: "collected", limit: 200 },
          accessToken ?? undefined
        ),
        walletService.getMyWallet(accessToken ?? undefined),
        subscriptionService.listMealPlans({ limit: 100 }),
        mealService.listMeals({ limit: 100 }),
        mealService.listVendors({ limit: 100 }),
      ]);

      if (!active) return;

      if (subsRes.status === "rejected") {
        const err = subsRes.reason;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load your subscriptions right now."
        );
        setLoading(false);
        return;
      }

      const warnings: string[] = [];
      setSubscriptions(subsRes.value);

      if (upcomingRes.status === "fulfilled") {
        setUpcomingRaw(upcomingRes.value);
        setUpcomingUnavailable(false);
      } else {
        setUpcomingRaw([]);
        setUpcomingUnavailable(true);
        warnings.push("upcoming meal schedules");
      }

      if (collectedRes.status === "fulfilled") {
        setCollectedRaw(collectedRes.value);
        setCollectedUnavailable(false);
      } else {
        setCollectedRaw([]);
        setCollectedUnavailable(true);
        warnings.push("collected meal history");
      }

      if (walletRes.status === "fulfilled") {
        setWallet(walletRes.value);
      } else {
        setWallet(null);
        warnings.push("wallet balance");
      }

      if (plansRes.status === "fulfilled") {
        setPlans(plansRes.value);
      } else {
        setPlans([]);
        warnings.push("meal plan catalog");
      }

      if (mealsRes.status === "fulfilled") {
        setMeals(mealsRes.value);
      } else {
        setMeals([]);
        warnings.push("meal names");
      }

      if (vendorsRes.status === "fulfilled") {
        setVendors(vendorsRes.value);
      } else {
        setVendors([]);
        warnings.push("vendor names");
      }

      setPartialWarnings(warnings);
      setError(null);
      setLoading(false);
    }

    void fetchDashboardData();
    return () => {
      active = false;
    };
  }, [accessToken, todayIst, reloadTick]);

  const handleResumeSubscription = async (subscriptionId: number) => {
    if (!accessToken || resumingId !== null) return;
    setResumingId(subscriptionId);
    setActionError(null);
    try {
      await subscriptionService.resumeSubscription(subscriptionId, accessToken);
      setReloadTick((prev) => prev + 1);
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.detail
          : "Unable to resume subscription right now."
      );
      if (err instanceof ApiError && (err.status === 400 || err.status === 409)) {
        setReloadTick((prev) => prev + 1);
      }
    } finally {
      setResumingId(null);
    }
  };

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
  const subscriptionById = useMemo(
    () => new Map(subscriptions.map((s) => [s.id, s])),
    [subscriptions]
  );

  const activeSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.status === "active"),
    [subscriptions]
  );
  const pausedSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.status === "paused"),
    [subscriptions]
  );
  const pendingPaymentSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.status === "pending_payment"),
    [subscriptions]
  );
  const expiredSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.status === "expired"),
    [subscriptions]
  );
  const cancelledSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.status === "cancelled"),
    [subscriptions]
  );

  const expiringSoonSubscriptions = useMemo(
    () =>
      activeSubscriptions.filter((sub) => {
        const daysLeft = diffCalendarDays(todayIst, sub.end_date);
        return daysLeft >= 0 && daysLeft <= 3;
      }),
    [activeSubscriptions, todayIst]
  );

  const upcomingSchedules = useMemo(
    () =>
      upcomingRaw
        .filter((s) => {
          if (s.status !== "scheduled" || s.scheduled_date < todayIst) {
            return false;
          }
          const parent = subscriptionById.get(s.subscription_id);
          return parent?.status === "active";
        })
        .sort((a, b) => {
          const dateCmp = a.scheduled_date.localeCompare(b.scheduled_date);
          if (dateCmp !== 0) return dateCmp;
          return a.scheduled_datetime.localeCompare(b.scheduled_datetime);
        }),
    [upcomingRaw, todayIst, subscriptionById]
  );

  const todaysMeals = useMemo(
    () => upcomingSchedules.filter((s) => s.scheduled_date === todayIst),
    [upcomingSchedules, todayIst]
  );

  const collectedSchedules = useMemo(
    () => collectedRaw.filter((s) => s.status === "collected"),
    [collectedRaw]
  );

  const nextScheduleBySubId = useMemo(() => {
    const map = new Map<number, MealSchedule>();
    for (const sched of upcomingSchedules) {
      if (!map.has(sched.subscription_id)) {
        map.set(sched.subscription_id, sched);
      }
    }
    return map;
  }, [upcomingSchedules]);

  const recentActivity = useMemo<ActivityEvent[]>(() => {
    const events: ActivityEvent[] = [];

    for (const sub of subscriptions) {
      const planName =
        planById.get(sub.meal_plan_id)?.name ?? `Meal Plan #${sub.meal_plan_id}`;
      events.push({
        id: `sub-created-${sub.id}`,
        title:
          sub.renewed_from_subscription_id !== null
            ? `Subscription renewed: ${planName}`
            : `Subscription created: ${planName}`,
        subtitle: `${sub.start_date} → ${sub.end_date}`,
        timestamp: formatIstDateTime(sub.created_at),
        sortMs: parseSortMs(sub.created_at),
        status: sub.status,
      });
      if (sub.paused_at) {
        events.push({
          id: `sub-paused-${sub.id}`,
          title: `Subscription paused: ${planName}`,
          subtitle: `Subscription #${sub.id}`,
          timestamp: formatIstDateTime(sub.paused_at),
          sortMs: parseSortMs(sub.paused_at),
          status: "paused",
        });
      }
      if (sub.cancelled_at) {
        events.push({
          id: `sub-cancelled-${sub.id}`,
          title: `Subscription cancelled: ${planName}`,
          subtitle: `Subscription #${sub.id}`,
          timestamp: formatIstDateTime(sub.cancelled_at),
          sortMs: parseSortMs(sub.cancelled_at),
          status: "cancelled",
        });
      }
      if (sub.expired_at) {
        events.push({
          id: `sub-expired-${sub.id}`,
          title: `Subscription expired: ${planName}`,
          subtitle: `Subscription #${sub.id}`,
          timestamp: formatIstDateTime(sub.expired_at),
          sortMs: parseSortMs(sub.expired_at),
          status: "expired",
        });
      }
    }

    for (const sched of collectedSchedules) {
      const mealName =
        mealById.get(sched.meal_id)?.name ?? `Meal #${sched.meal_id}`;
      events.push({
        id: `sched-collected-${sched.id}`,
        title: `Meal collected: ${mealName}`,
        subtitle: `${sched.scheduled_date} • ${sched.meal_type} (scheduled meal slot)`,
        timestamp: formatIstDateTime(sched.scheduled_datetime),
        sortMs: parseSortMs(sched.scheduled_datetime),
        status: "collected",
      });
    }

    return events.sort((a, b) => b.sortMs - a.sortMs).slice(0, 6);
  }, [subscriptions, collectedSchedules, planById, mealById]);

  const attentionCount =
    pausedSubscriptions.length +
    pendingPaymentSubscriptions.length +
    expiringSoonSubscriptions.length;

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
                My Subscriptions
              </Button>
            </Link>
          </div>
        </CardHeader>
      </Card>

      {partialWarnings.length > 0 && (
        <div
          role="status"
          className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
        >
          <span>
            Some dashboard details could not be loaded ({partialWarnings.join(", ")}).
            Showing available subscription data.
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={retryLoad}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Retry
          </Button>
        </div>
      )}

      <DashboardCards
        activeSubscriptionsCount={activeSubscriptions.length}
        totalSubscriptionsCount={subscriptions.length}
        upcomingMealsCount={upcomingUnavailable ? null : upcomingSchedules.length}
        todaysMealsCount={upcomingUnavailable ? null : todaysMeals.length}
        collectedMealsCount={
          collectedUnavailable ? null : collectedSchedules.length
        }
        pendingPaymentsCount={pendingPaymentSubscriptions.length}
        attentionCount={attentionCount}
        walletBalance={wallet?.balance ?? null}
      />

      {/* Active Subscriptions */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>
              Active Subscriptions ({activeSubscriptions.length})
            </CardTitle>
            <CardDescription>
              Your currently active daily and weekly campus meal plans
            </CardDescription>
          </div>
          <Link
            href="/subscription"
            className="text-xs font-semibold text-brand hover:text-brand-hover"
          >
            Manage all
          </Link>
        </CardHeader>
        <CardContent>
          {activeSubscriptions.length === 0 ? (
            <EmptyState
              title="No active meal subscriptions"
              description="Subscribe to a daily or weekly meal plan to start receiving scheduled campus meals."
              icon={<CalendarCheck className="h-6 w-6" />}
              action={
                <Link href="/plans">
                  <Button variant="primary" size="sm">
                    Explore Meal Plans
                  </Button>
                </Link>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {activeSubscriptions.map((sub) => {
                const plan = planById.get(sub.meal_plan_id);
                const vendor =
                  sub.vendor_id !== null
                    ? vendorById.get(sub.vendor_id)
                    : undefined;
                const nextMeal = nextScheduleBySubId.get(sub.id);
                const daysRemaining = Math.max(
                  0,
                  diffCalendarDays(todayIst, sub.end_date) + 1
                );

                return (
                  <div
                    key={sub.id}
                    className="rounded-xl border border-border bg-surface p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-foreground">
                          {plan?.name ?? `Meal Plan #${sub.meal_plan_id}`}
                        </h3>
                        <p className="text-xs text-stone-500 mt-0.5 inline-flex items-center gap-1">
                          <Store className="h-3.5 w-3.5" aria-hidden="true" />
                          {vendor?.name ??
                            (sub.vendor_id !== null
                              ? `Vendor #${sub.vendor_id}`
                              : "Campus Kitchen")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={sub.status} />
                        <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-stone-700">
                          {daysRemaining}d remaining
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 text-xs text-stone-600 sm:grid-cols-2">
                      <div>
                        <span className="font-medium text-stone-800">Dates:</span>{" "}
                        {sub.start_date} → {sub.end_date}
                      </div>
                      <div>
                        <span className="font-medium text-stone-800">
                          Weekdays:
                        </span>{" "}
                        {formatWeekdaysSummary(sub.selected_weekdays)}
                      </div>
                      <div className="capitalize">
                        <span className="font-medium text-stone-800">Meals:</span>{" "}
                        {sub.selected_meal_types.join(", ")}
                      </div>
                      <div>
                        <span className="font-medium text-stone-800">
                          Next meal:
                        </span>{" "}
                        {upcomingUnavailable
                          ? "Schedules unavailable"
                          : nextMeal
                            ? `${nextMeal.scheduled_date} (${nextMeal.meal_type})`
                            : "None scheduled"}
                      </div>
                    </div>

                    <div className="flex justify-end border-t border-border pt-2.5">
                      <Link
                        href="/subscription"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                      >
                        Manage subscription
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Subscription Status & Attention */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-brand" aria-hidden="true" />
            <CardTitle>Subscription Status &amp; Attention</CardTitle>
          </div>
          <CardDescription>
            Overview of paused, pending payment, expiring, expired, and cancelled
            subscriptions
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-lg border border-border bg-surface-muted/40 px-2.5 py-1 font-medium">
              Active: {activeSubscriptions.length}
            </span>
            <span className="rounded-lg border border-border bg-surface-muted/40 px-2.5 py-1 font-medium">
              Paused: {pausedSubscriptions.length}
            </span>
            <span className="rounded-lg border border-border bg-surface-muted/40 px-2.5 py-1 font-medium">
              Pending Payment: {pendingPaymentSubscriptions.length}
            </span>
            <span className="rounded-lg border border-border bg-surface-muted/40 px-2.5 py-1 font-medium">
              Expiring Soon: {expiringSoonSubscriptions.length}
            </span>
            <span className="rounded-lg border border-border bg-surface-muted/40 px-2.5 py-1 font-medium">
              Expired: {expiredSubscriptions.length}
            </span>
            <span className="rounded-lg border border-border bg-surface-muted/40 px-2.5 py-1 font-medium">
              Cancelled: {cancelledSubscriptions.length}
            </span>
          </div>

          {actionError && (
            <p role="alert" className="text-xs font-medium text-red-600">
              {actionError}
            </p>
          )}

          {attentionCount === 0 ? (
            <p className="text-sm text-stone-500">
              No subscriptions require immediate attention.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {pendingPaymentSubscriptions.map((sub) => {
                const planName =
                  planById.get(sub.meal_plan_id)?.name ??
                  `Meal Plan #${sub.meal_plan_id}`;
                return (
                  <li
                    key={`pending-${sub.id}`}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-amber-200 bg-amber-50/60 p-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {planName}
                        </span>
                        <StatusBadge status="pending_payment" />
                      </div>
                      <p className="text-xs text-stone-600">
                        Subscription #{sub.id} ({sub.start_date} → {sub.end_date})
                        is awaiting payment confirmation.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link href="/payments">
                        <Button variant="primary" size="sm">
                          Pay Now (Demo)
                        </Button>
                      </Link>
                      <Link href="/subscription">
                        <Button variant="outline" size="sm">
                          View Subscription
                        </Button>
                      </Link>
                    </div>
                  </li>
                );
              })}

              {pausedSubscriptions.map((sub) => {
                const planName =
                  planById.get(sub.meal_plan_id)?.name ??
                  `Meal Plan #${sub.meal_plan_id}`;
                const isBusy = resumingId === sub.id;
                return (
                  <li
                    key={`paused-${sub.id}`}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-border bg-surface-muted/40 p-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {planName}
                        </span>
                        <StatusBadge status="paused" />
                      </div>
                      <p className="text-xs text-stone-600">
                        Subscription #{sub.id} ({sub.start_date} → {sub.end_date})
                        is currently paused.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={resumingId !== null}
                        onClick={() => handleResumeSubscription(sub.id)}
                        leftIcon={<Play className="h-3.5 w-3.5" />}
                      >
                        {isBusy ? "Resuming..." : "Resume"}
                      </Button>
                      <Link href="/subscription">
                        <Button variant="outline" size="sm">
                          Details
                        </Button>
                      </Link>
                    </div>
                  </li>
                );
              })}

              {expiringSoonSubscriptions.map((sub) => {
                const planName =
                  planById.get(sub.meal_plan_id)?.name ??
                  `Meal Plan #${sub.meal_plan_id}`;
                const daysLeft = diffCalendarDays(todayIst, sub.end_date);
                return (
                  <li
                    key={`expiring-${sub.id}`}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-orange-200 bg-brand-soft/40 p-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {planName}
                        </span>
                        <StatusBadge
                          status="paused"
                          label={
                            daysLeft === 0
                              ? "Expires today"
                              : `Expires in ${daysLeft}d`
                          }
                        />
                      </div>
                      <p className="text-xs text-stone-600">
                        Ends on {sub.end_date}. Renew in My Subscriptions to keep
                        your meal schedule uninterrupted.
                      </p>
                    </div>
                    <Link href="/subscription">
                      <Button variant="outline" size="sm">
                        Renew Plan
                      </Button>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Upcoming Meals + Quick Navigation */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Upcoming Meals</CardTitle>
              <CardDescription>
                Scheduled meals for active subscriptions on or after {todayIst}{" "}
                (IST)
              </CardDescription>
            </div>
            <Link
              href="/meal-history"
              className="text-xs font-semibold text-brand hover:text-brand-hover"
            >
              View meal history
            </Link>
          </CardHeader>
          <CardContent>
            {upcomingUnavailable ? (
              <ErrorState
                title="Upcoming schedules unavailable"
                message="Could not load your upcoming meal schedules."
                onRetry={retryLoad}
              />
            ) : upcomingSchedules.length === 0 ? (
              <EmptyState
                title="No upcoming scheduled meals"
                description="Your upcoming meal schedules will appear here once you have an active subscription."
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
                {upcomingSchedules.slice(0, 6).map((sched) => {
                  const meal = mealById.get(sched.meal_id);
                  const vendor = vendorById.get(sched.vendor_id);
                  const sub = subscriptionById.get(sched.subscription_id);
                  const plan = sub ? planById.get(sub.meal_plan_id) : undefined;
                  return (
                    <li
                      key={sched.id}
                      className="py-3.5 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-foreground">
                            {meal?.name ?? `Meal #${sched.meal_id}`}
                          </span>
                          <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium capitalize text-orange-800">
                            {sched.meal_type}
                          </span>
                          <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-stone-700">
                            {plan?.name ??
                              (sub
                                ? `Meal Plan #${sub.meal_plan_id}`
                                : `Subscription #${sched.subscription_id}`)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                          <span>{sched.scheduled_date}</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {formatIstTime(sched.scheduled_datetime)} IST
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Store className="h-3.5 w-3.5" aria-hidden="true" />
                            {vendor?.name ?? `Vendor #${sched.vendor_id}`}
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
            <CardTitle>Quick Navigation</CardTitle>
            <CardDescription>Jump to your campus meal tools</CardDescription>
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
                <span className="text-sm font-medium">My Subscriptions</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              href="/meal-history"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <History className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">Meal History</span>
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
              href="/absences"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <CalendarOff className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">Declare Absence</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              href="/wallet"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <WalletIcon className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">Food Wallet</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>

            <Link
              href="/profile"
              className="flex items-center justify-between rounded-xl border border-border p-3 hover:border-brand/50 hover:bg-brand-soft/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <User className="h-4 w-4 text-brand" />
                <span className="text-sm font-medium">Student Profile</span>
              </div>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-brand" aria-hidden="true" />
            <CardTitle>Recent Activity</CardTitle>
          </div>
          <CardDescription>
            Subscription lifecycle milestones and verified meal collections
          </CardDescription>
        </CardHeader>
        <CardContent>
          {recentActivity.length === 0 ? (
            <EmptyState
              title="No recent activity"
              description="Subscription updates and meal collections will appear here."
              icon={<Activity className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {recentActivity.map((event) => (
                <li
                  key={event.id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {event.title}
                    </p>
                    <p className="text-xs text-stone-500">
                      {event.subtitle} &middot; {event.timestamp}
                    </p>
                  </div>
                  <StatusBadge status={event.status} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
