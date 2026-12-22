"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BadgeCheck,
  CalendarCheck,
  CalendarDays,
  Clock,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Store,
  XCircle,
} from "lucide-react";

import { AppShell } from "@/components/layout";
import { RenewSubscriptionModal } from "@/components/subscriptions/renew-subscription-modal";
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
  Modal,
  StatusBadge,
} from "@/components/ui";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { formatWeekdaysSummary } from "@/lib/weekdays";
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
type LifecycleActionType = "pause" | "resume" | "cancel";

interface PendingLifecycleAction {
  type: LifecycleActionType;
  subscription: Subscription;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export function SubscriptionContent() {
  const { accessToken } = useAuth();

  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [plans, setPlans] = useState<MealPlan[]>([]);
  const [schedules, setSchedules] = useState<MealSchedule[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);

  const [statusFilter, setStatusFilter] = useState<ScheduleFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncingSubId, setSyncingSubId] = useState<number | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    tone: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const [pendingAction, setPendingAction] =
    useState<PendingLifecycleAction | null>(null);
  const [renewTarget, setRenewTarget] = useState<Subscription | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const actionInFlightRef = useRef(false);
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
            subscriptionService.listMealPlans().catch(() => []),
            subscriptionService.listMySchedules(
              { limit: 150 },
              accessToken ?? undefined
            ),
            mealService.listMeals({ limit: 100 }).catch(() => []),
            mealService.listVendors({ limit: 100 }).catch(() => []),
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

  const hasPausedSubscription = useMemo(
    () => subscriptions.some((s) => s.status === "paused"),
    [subscriptions]
  );

  const filteredSchedules = useMemo(() => {
    if (statusFilter === "all") return schedules;
    return schedules.filter((s) => s.status === statusFilter);
  }, [schedules, statusFilter]);

  const refreshSubscriptionsAndSchedules = useCallback(async () => {
    if (!accessToken) return;
    const [subsData, schedulesData] = await Promise.all([
      subscriptionService.listMySubscriptions(accessToken),
      subscriptionService.listMySchedules({ limit: 150 }, accessToken),
    ]);
    setSubscriptions(subsData);
    setSchedules(schedulesData);
  }, [accessToken]);

  async function handleSyncSchedules(subscriptionId: number) {
    if (!accessToken || syncingSubId !== null) return;
    setSyncingSubId(subscriptionId);
    setActionBanner(null);
    try {
      const res = await subscriptionService.generateSchedules(
        subscriptionId,
        accessToken
      );
      await refreshSubscriptionsAndSchedules();
      setActionBanner({
        tone: "success",
        message: `Schedules synced for Subscription #${subscriptionId} (${res.created_count} created, ${res.total_schedules} total).`,
      });
    } catch (err) {
      setActionBanner({
        tone: "error",
        message:
          err instanceof ApiError ? err.detail : "Failed to sync schedules.",
      });
    } finally {
      setSyncingSubId(null);
    }
  }

  function openLifecycleModal(type: LifecycleActionType, sub: Subscription) {
    setModalError(null);
    setPendingAction({ type, subscription: sub });
  }

  function closeLifecycleModal() {
    if (actionLoading) return;
    setPendingAction(null);
    setModalError(null);
  }

  async function handleConfirmLifecycleAction() {
    if (!accessToken || !pendingAction || actionInFlightRef.current) return;

    actionInFlightRef.current = true;
    setActionLoading(true);
    setModalError(null);
    setActionBanner(null);

    const { type, subscription } = pendingAction;
    const targetId = subscription.id;

    try {
      if (type === "pause") {
        await subscriptionService.pauseSubscription(targetId, accessToken);
        await refreshSubscriptionsAndSchedules();
        setPendingAction(null);
        setActionBanner({
          tone: "success",
          message: `Subscription #${targetId} has been paused. Meal collection is blocked until you resume.`,
        });
      } else if (type === "resume") {
        await subscriptionService.resumeSubscription(targetId, accessToken);
        await refreshSubscriptionsAndSchedules();
        setPendingAction(null);
        setActionBanner({
          tone: "success",
          message: `Subscription #${targetId} has been resumed and eligible schedules were updated.`,
        });
      } else {
        await subscriptionService.cancelSubscription(targetId, accessToken);
        await refreshSubscriptionsAndSchedules();
        setPendingAction(null);
        setActionBanner({
          tone: "success",
          message: `Subscription #${targetId} has been cancelled and future scheduled meals were released.`,
        });
      }
    } catch (err) {
      const detail =
        err instanceof ApiError
          ? err.detail
          : `Unable to ${type} subscription #${targetId}.`;
      setModalError(detail);

      // If backend transitioned an overdue paused subscription to expired before
      // raising an error, refresh subscriptions so UI reflects the persisted status.
      if (type === "resume") {
        try {
          await refreshSubscriptionsAndSchedules();
        } catch {
          // Keep original action error visible if refresh also fails.
        }
      }
    } finally {
      actionInFlightRef.current = false;
      setActionLoading(false);
    }
  }

  function openRenewModal(sub: Subscription) {
    setActionBanner(null);
    setRenewTarget(sub);
  }

  async function handleRenewSuccess(
    renewed: Subscription,
    previous: Subscription
  ) {
    setRenewTarget(null);
    await refreshSubscriptionsAndSchedules();
    setActionBanner({
      tone: "success",
      message:
        renewed.status === "pending_payment"
          ? `Subscription #${renewed.id} created as pending payment (renewed from #${previous.id}). Complete demo payment in Billing & Payments.`
          : `Subscription #${renewed.id} created (renewed from #${previous.id}) for ${renewed.start_date} to ${renewed.end_date}.`,
    });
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
        description="Browse our campus meal plans to activate your daily, weekly, or monthly meal subscription."
        icon={<CalendarCheck className="h-6 w-6" />}
        action={
          <Link href="/plans">
            <Button variant="primary">Explore Meal Plans</Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {actionBanner && (
        <div
          role={actionBanner.tone === "error" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm flex items-center gap-2 ${
            actionBanner.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : actionBanner.tone === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          {actionBanner.tone === "success" ? (
            <BadgeCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{actionBanner.message}</span>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              Your Subscriptions ({subscriptions.length})
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Manage active, paused, pending-payment, cancelled, and expired
              meal plans.
            </p>
          </div>
          <Link href="/plans">
            <Button variant="outline" size="sm">
              Browse Plans
            </Button>
          </Link>
        </div>

        <div className="space-y-4">
          {subscriptions.map((sub) => {
            const plan = planById.get(sub.meal_plan_id);
            const vendor =
              sub.vendor_id !== null ? vendorById.get(sub.vendor_id) : null;
            const canPause = sub.status === "active";
            const canResume = sub.status === "paused";
            const canCancel =
              sub.status === "active" ||
              sub.status === "paused" ||
              sub.status === "pending_payment";
            const canRenew =
              sub.status === "cancelled" || sub.status === "expired";

            return (
              <Card
                key={sub.id}
                className={
                  sub.status === "active"
                    ? "border-orange-200/80"
                    : "border-border"
                }
              >
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={sub.status} />
                      <span className="text-xs text-stone-500">
                        Subscription #{sub.id}
                      </span>
                      {sub.renewed_from_subscription_id !== null && (
                        <span className="text-xs text-stone-500">
                          &middot; Renewed from #{sub.renewed_from_subscription_id}
                        </span>
                      )}
                    </div>
                    <CardTitle className="pt-1 text-xl">
                      {plan?.name ?? `Meal Plan #${sub.meal_plan_id}`}
                    </CardTitle>
                    {sub.vendor_id !== null && (
                      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600">
                        <Store className="h-3.5 w-3.5 text-brand" />
                        {vendor?.name ?? `Vendor #${sub.vendor_id}`}
                      </p>
                    )}
                    <CardDescription>
                      {sub.start_date} to {sub.end_date} &middot;{" "}
                      <span className="capitalize">
                        {sub.preferred_food_format.replace(/_/g, " ")}
                      </span>{" "}
                      &middot; Payment:{" "}
                      <span className="capitalize">
                        {sub.payment_status.replace(/_/g, " ")}
                      </span>
                    </CardDescription>
                  </div>

                  <div className="flex flex-col items-start sm:items-end gap-2">
                    <p className="text-xl font-bold text-foreground">
                      ₹{Number(sub.total_price).toFixed(2)}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {sub.status === "pending_payment" && (
                        <Link href="/payments">
                          <Button variant="primary" size="sm">
                            Pay Now (Demo)
                          </Button>
                        </Link>
                      )}
                      {sub.status === "active" && (
                        <Button
                          variant="outline"
                          size="sm"
                          isLoading={syncingSubId === sub.id}
                          disabled={syncingSubId !== null || actionLoading}
                          onClick={() => void handleSyncSchedules(sub.id)}
                          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                          aria-label={`Sync schedules for subscription #${sub.id}`}
                        >
                          Sync Schedules
                        </Button>
                      )}
                      {canPause && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={actionLoading}
                          onClick={() => openLifecycleModal("pause", sub)}
                          leftIcon={<PauseCircle className="h-3.5 w-3.5" />}
                          aria-label={`Pause subscription #${sub.id}`}
                        >
                          Pause
                        </Button>
                      )}
                      {canResume && (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={actionLoading}
                          onClick={() => openLifecycleModal("resume", sub)}
                          leftIcon={<PlayCircle className="h-3.5 w-3.5" />}
                          aria-label={`Resume subscription #${sub.id}`}
                        >
                          Resume
                        </Button>
                      )}
                      {canCancel && (
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={actionLoading}
                          onClick={() => openLifecycleModal("cancel", sub)}
                          leftIcon={<XCircle className="h-3.5 w-3.5" />}
                          aria-label={`Cancel subscription #${sub.id}`}
                        >
                          Cancel
                        </Button>
                      )}
                      {canRenew && (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={actionLoading || renewTarget !== null}
                          onClick={() => openRenewModal(sub)}
                          leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                          aria-label={`Renew subscription #${sub.id}`}
                        >
                          Renew
                        </Button>
                      )}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {sub.selected_meal_types.map((mt) => (
                      <span
                        key={mt}
                        className="rounded-lg bg-brand-soft px-2.5 py-1 text-xs font-medium capitalize text-orange-800"
                      >
                        {mt}
                      </span>
                    ))}
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-muted px-2.5 py-1 text-xs text-stone-700">
                      <CalendarDays className="h-3.5 w-3.5 text-stone-500" />
                      {formatWeekdaysSummary(sub.selected_weekdays)}
                    </span>
                  </div>

                  {(sub.paused_at || sub.cancelled_at || sub.expired_at) && (
                    <div className="flex flex-wrap gap-4 text-xs text-stone-500">
                      {sub.paused_at && (
                        <span>Paused: {formatDateTime(sub.paused_at)}</span>
                      )}
                      {sub.cancelled_at && (
                        <span>
                          Cancelled: {formatDateTime(sub.cancelled_at)}
                        </span>
                      )}
                      {sub.expired_at && (
                        <span>Expired: {formatDateTime(sub.expired_at)}</span>
                      )}
                    </div>
                  )}

                  {sub.status === "paused" && (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      This subscription is paused. Meal collection is blocked
                      until resumed, and the end date ({sub.end_date}) is not
                      extended.
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Scheduled Meals</CardTitle>
            <CardDescription>
              Automatically generated daily meal slots across your subscriptions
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

        <CardContent className="space-y-4">
          {hasPausedSubscription && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              Note: Scheduled meals belonging to a paused subscription cannot be
              collected while paused.
            </div>
          )}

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
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-foreground">
                          {meal?.name ?? `Meal #${sched.meal_id}`}
                        </span>
                        <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium capitalize text-stone-700">
                          {sched.meal_type}
                        </span>
                        <span className="rounded-md border border-border px-2 py-0.5 text-[11px] text-stone-500">
                          Subscription #{sched.subscription_id}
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

      <Modal
        isOpen={pendingAction !== null}
        onClose={closeLifecycleModal}
        title={
          pendingAction
            ? `${
                pendingAction.type === "pause"
                  ? "Pause"
                  : pendingAction.type === "resume"
                  ? "Resume"
                  : "Cancel"
              } Subscription #${pendingAction.subscription.id}`
            : ""
        }
        description={
          pendingAction?.type === "pause"
            ? "Review pause terms before continuing."
            : pendingAction?.type === "resume"
            ? "Review resume rules before continuing."
            : "This action cancels future scheduled meals."
        }
      >
        {pendingAction && (
          <div className="space-y-4">
            {pendingAction.type === "pause" && (
              <div className="rounded-xl bg-surface-muted p-3.5 text-xs text-stone-700 space-y-1.5">
                <p>
                  Meal collection and QR token generation will be blocked while
                  this subscription is paused.
                </p>
                <p>
                  Pausing does not automatically extend your subscription end
                  date ({pendingAction.subscription.end_date}).
                </p>
              </div>
            )}

            {pendingAction.type === "resume" && (
              <div className="rounded-xl bg-surface-muted p-3.5 text-xs text-stone-700 space-y-1.5">
                <p>
                  Resuming re-checks plan subscriber capacity, daily slot
                  capacity, and overlapping active subscriptions. If limits are
                  reached, resuming may be rejected.
                </p>
                <p>
                  Past uncollected schedules from the pause period will be
                  cancelled, and remaining eligible future dates will be
                  restored.
                </p>
              </div>
            )}

            {pendingAction.type === "cancel" && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 space-y-1.5">
                <p>
                  All future scheduled meals from today onward will be cancelled
                  and their unused QR tokens will be invalidated.
                </p>
                <p className="font-medium">
                  Cancellation cannot be undone through this action.
                </p>
              </div>
            )}

            {modalError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {modalError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={actionLoading}
                onClick={closeLifecycleModal}
              >
                Keep Current State
              </Button>
              <Button
                type="button"
                variant={
                  pendingAction.type === "cancel" ? "danger" : "primary"
                }
                size="sm"
                isLoading={actionLoading}
                disabled={actionLoading}
                onClick={() => void handleConfirmLifecycleAction()}
              >
                {pendingAction.type === "pause"
                  ? "Confirm Pause"
                  : pendingAction.type === "resume"
                  ? "Confirm Resume"
                  : "Confirm Cancel"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <RenewSubscriptionModal
        isOpen={renewTarget !== null}
        subscription={renewTarget}
        plan={renewTarget ? planById.get(renewTarget.meal_plan_id) ?? null : null}
        vendorName={
          renewTarget && renewTarget.vendor_id !== null
            ? vendorById.get(renewTarget.vendor_id)?.name ?? null
            : null
        }
        accessToken={accessToken}
        onClose={() => setRenewTarget(null)}
        onSuccess={handleRenewSuccess}
      />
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
