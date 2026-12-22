"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Info,
  Receipt,
  RotateCcw,
  XCircle,
} from "lucide-react";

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
import { paymentService } from "@/services/payment-service";
import { subscriptionService } from "@/services/subscription-service";
import type {
  DemoPaymentMethod,
  MealPlan,
  PaymentRecordStatus,
  StudentPaymentHistoryResponse,
  Subscription,
  SubscriptionPayment,
} from "@/types/api";

const PAGE_SIZE = 20;

const STATUS_TABS: { value: "all" | PaymentRecordStatus; label: string }[] = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "succeeded", label: "Succeeded" },
  { value: "failed", label: "Failed" },
  { value: "refunded", label: "Refunded" },
];

function formatIstDateTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });
}

function formatMethodLabel(method: string): string {
  if (method === "demo_upi") return "Demo UPI";
  if (method === "demo_card") return "Demo Card";
  return method.replace(/_/g, " ");
}

export function BillingContent() {
  const { accessToken } = useAuth();

  const [history, setHistory] =
    useState<StudentPaymentHistoryResponse | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [plans, setPlans] = useState<MealPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [statusFilter, setStatusFilter] = useState<"all" | PaymentRecordStatus>(
    "all"
  );
  const [page, setPage] = useState(0);
  const [selectedMethods, setSelectedMethods] = useState<
    Record<number, DemoPaymentMethod>
  >({});

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const requestSeqRef = useRef(0);

  const refreshData = useCallback(() => {
    setReloadTick((prev) => prev + 1);
  }, []);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setActionBanner(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    const reqSeq = requestSeqRef.current + 1;
    requestSeqRef.current = reqSeq;

    async function loadBilling() {
      try {
        const [payData, subsData, plansData] = await Promise.all([
          paymentService.listMyPayments(
            {
              payment_status:
                statusFilter === "all" ? undefined : statusFilter,
              skip: page * PAGE_SIZE,
              limit: PAGE_SIZE,
            },
            accessToken ?? undefined
          ),
          subscriptionService.listMySubscriptions(accessToken ?? undefined, 100),
          subscriptionService.listMealPlans({ limit: 100 }).catch(() => []),
        ]);
        if (!active || requestSeqRef.current !== reqSeq) return;
        setHistory(payData);
        setSubscriptions(subsData);
        setPlans(plansData);
        setError(null);
      } catch (err) {
        if (!active || requestSeqRef.current !== reqSeq) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load billing and payment records."
        );
      } finally {
        if (active && requestSeqRef.current === reqSeq) {
          setLoading(false);
        }
      }
    }

    void loadBilling();
    return () => {
      active = false;
    };
  }, [accessToken, statusFilter, page, reloadTick]);

  const planById = useMemo(
    () => new Map(plans.map((p) => [p.id, p])),
    [plans]
  );
  const subscriptionById = useMemo(
    () => new Map(subscriptions.map((s) => [s.id, s])),
    [subscriptions]
  );

  const pendingSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.status === "pending_payment"),
    [subscriptions]
  );

  const pendingPaymentBySubId = useMemo(() => {
    const map = new Map<number, SubscriptionPayment>();
    for (const item of history?.items ?? []) {
      if (item.payment_status === "pending" && !map.has(item.subscription_id)) {
        map.set(item.subscription_id, item);
      }
    }
    return map;
  }, [history?.items]);

  const handleInitiatePayment = async (
    subscriptionId: number,
    methodOverride?: DemoPaymentMethod
  ) => {
    if (!accessToken || busyKey !== null) return;
    const method =
      methodOverride ?? selectedMethods[subscriptionId] ?? "demo_upi";
    setBusyKey(`init-${subscriptionId}`);
    setActionBanner(null);
    try {
      const payment = await paymentService.initiatePayment(
        { subscription_id: subscriptionId, payment_method: method },
        accessToken
      );
      setActionBanner({
        tone: "success",
        message: `Demo payment ${payment.payment_reference} initiated for Subscription #${subscriptionId}. Complete or simulate failure below.`,
      });
      refreshData();
    } catch (err) {
      setActionBanner({
        tone: "error",
        message:
          err instanceof ApiError
            ? err.detail
            : "Unable to initiate demo payment.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCompleteDemo = async (payment: SubscriptionPayment) => {
    if (!accessToken || busyKey !== null) return;
    setBusyKey(`complete-${payment.id}`);
    setActionBanner(null);
    try {
      const updated = await paymentService.completeDemoPayment(
        payment.id,
        accessToken
      );
      setActionBanner({
        tone: "success",
        message: `Payment ${updated.payment_reference} succeeded! Subscription #${updated.subscription_id} is now active.`,
      });
      refreshData();
    } catch (err) {
      setActionBanner({
        tone: "error",
        message:
          err instanceof ApiError
            ? err.detail
            : "Unable to complete demo payment.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleFailDemo = async (payment: SubscriptionPayment) => {
    if (!accessToken || busyKey !== null) return;
    setBusyKey(`fail-${payment.id}`);
    setActionBanner(null);
    try {
      const updated = await paymentService.failDemoPayment(
        payment.id,
        { failure_reason: "Simulated demo payment failure by student." },
        accessToken
      );
      setActionBanner({
        tone: "error",
        message: `Payment ${updated.payment_reference} marked as failed. Subscription #${updated.subscription_id} remains pending payment — you can retry anytime.`,
      });
      refreshData();
    } catch (err) {
      setActionBanner({
        tone: "error",
        message:
          err instanceof ApiError
            ? err.detail
            : "Unable to simulate payment failure.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  if (loading && history === null) {
    return <LoadingState message="Loading billing and payment history..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load billing"
        message={error}
        onRetry={retryLoad}
      />
    );
  }

  const items = history?.items ?? [];
  const total = history?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      {/* Explicit Demo Mode Banner */}
      <div
        role="note"
        className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
      >
        <Info className="h-5 w-5 shrink-0 text-amber-700 mt-0.5" />
        <div>
          <p className="font-semibold">
            DEMO MODE — No real money will be charged.
          </p>
          <p className="text-xs text-amber-900 mt-0.5">
            Simulate Demo UPI or Demo Card payments to test subscription
            activation, failed payment recovery, and renewal payments.
          </p>
        </div>
      </div>

      {actionBanner && (
        <div
          role={actionBanner.tone === "error" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm flex items-center gap-2 ${
            actionBanner.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {actionBanner.tone === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          )}
          <span>{actionBanner.message}</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Successful Payments
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {history?.total_succeeded_count ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Pending Payments
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-700">
              {history?.total_pending_count ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Failed Payments
            </p>
            <p className="mt-1 text-2xl font-bold text-red-700">
              {history?.total_failed_count ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Refunded
            </p>
            <p className="mt-1 text-2xl font-bold text-stone-700">
              {history?.total_refunded_count ?? 0}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Outstanding Pending Subscriptions */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>
              Outstanding Subscriptions ({pendingSubscriptions.length})
            </CardTitle>
            <CardDescription>
              Subscriptions awaiting demo payment confirmation before meal
              schedules are generated
            </CardDescription>
          </div>
          <Link
            href="/subscription"
            className="text-xs font-semibold text-brand hover:underline"
          >
            My Subscriptions
          </Link>
        </CardHeader>
        <CardContent>
          {pendingSubscriptions.length === 0 ? (
            <EmptyState
              title="No pending subscription payments"
              description="All your subscriptions are paid or active."
              icon={<CheckCircle2 className="h-6 w-6" />}
            />
          ) : (
            <ul className="space-y-3">
              {pendingSubscriptions.map((sub) => {
                const planName =
                  planById.get(sub.meal_plan_id)?.name ??
                  `Meal Plan #${sub.meal_plan_id}`;
                const existingPending = pendingPaymentBySubId.get(sub.id);
                const chosenMethod = selectedMethods[sub.id] ?? "demo_upi";

                return (
                  <li
                    key={sub.id}
                    className="rounded-xl border border-border bg-surface p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-foreground">
                            {planName}
                          </h3>
                          <StatusBadge status={sub.status} />
                          {sub.renewed_from_subscription_id !== null && (
                            <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-orange-800">
                              Renewal of #{sub.renewed_from_subscription_id}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-stone-500 mt-1">
                          Subscription #{sub.id} • {sub.start_date} →{" "}
                          {sub.end_date}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-stone-500">Payable Amount</p>
                        <p className="text-lg font-bold text-foreground">
                          ₹{sub.total_price}
                        </p>
                      </div>
                    </div>

                    {existingPending ? (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                        <div className="text-xs text-stone-700">
                          <span className="font-semibold">
                            Pending Attempt:
                          </span>{" "}
                          <span className="font-mono">
                            {existingPending.payment_reference}
                          </span>{" "}
                          ({formatMethodLabel(existingPending.payment_method)})
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={busyKey !== null}
                            onClick={() => handleCompleteDemo(existingPending)}
                            leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                          >
                            {busyKey === `complete-${existingPending.id}`
                              ? "Completing..."
                              : "Simulate Payment Success"}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyKey !== null}
                            onClick={() => handleFailDemo(existingPending)}
                            leftIcon={<XCircle className="h-3.5 w-3.5" />}
                          >
                            {busyKey === `fail-${existingPending.id}`
                              ? "Failing..."
                              : "Simulate Payment Failure"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-t border-border pt-3">
                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor={`demo_method_${sub.id}`}
                            className="text-xs font-medium text-stone-700"
                          >
                            Demo Payment Method
                          </label>
                          <select
                            id={`demo_method_${sub.id}`}
                            value={chosenMethod}
                            onChange={(e) =>
                              setSelectedMethods((prev) => ({
                                ...prev,
                                [sub.id]: e.target.value as DemoPaymentMethod,
                              }))
                            }
                            className="h-9 rounded-xl border border-border bg-surface px-3 text-xs"
                          >
                            <option value="demo_upi">Demo UPI</option>
                            <option value="demo_card">Demo Card</option>
                          </select>
                        </div>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={busyKey !== null}
                          onClick={() => handleInitiatePayment(sub.id)}
                          leftIcon={<CreditCard className="h-3.5 w-3.5" />}
                        >
                          {busyKey === `init-${sub.id}`
                            ? "Starting..."
                            : "Start Demo Payment"}
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Payment History */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-brand" aria-hidden="true" />
              <CardTitle>Payment History ({total})</CardTitle>
            </div>
            <CardDescription>
              Page {page + 1} of {totalPages}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              leftIcon={<ChevronLeft className="h-4 w-4" />}
            >
              Prev
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={(page + 1) * PAGE_SIZE >= total}
              onClick={() => setPage((p) => p + 1)}
              rightIcon={<ChevronRight className="h-4 w-4" />}
            >
              Next
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter payments by status"
          >
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.value);
                  setPage(0);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  statusFilter === tab.value
                    ? "bg-brand text-white"
                    : "border border-border bg-surface text-stone-600 hover:bg-surface-muted"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {items.length === 0 ? (
            <EmptyState
              title="No payment records"
              description={
                statusFilter === "all"
                  ? "Your demo subscription payments will appear here."
                  : `No payments found with status "${statusFilter}".`
              }
              icon={<Receipt className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {items.map((payment) => {
                const sub = subscriptionById.get(payment.subscription_id);
                const canRetry =
                  payment.payment_status === "failed" &&
                  (sub?.status ?? payment.subscription_status) ===
                    "pending_payment";
                const isPendingDemo =
                  payment.payment_status === "pending" &&
                  payment.payment_mode === "demo";

                return (
                  <li
                    key={payment.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {payment.meal_plan_name ??
                            `Subscription #${payment.subscription_id}`}
                        </span>
                        <StatusBadge status={payment.payment_status} />
                        <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-semibold uppercase text-stone-700">
                          {payment.payment_mode}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                        <span className="font-mono">
                          {payment.payment_reference}
                        </span>
                        <span>{formatMethodLabel(payment.payment_method)}</span>
                        <span>₹{payment.amount}</span>
                        <span>
                          {formatIstDateTime(
                            payment.paid_at ?? payment.created_at
                          )}{" "}
                          IST
                        </span>
                      </div>
                      {payment.failure_reason && (
                        <p className="text-xs text-red-600">
                          Reason: {payment.failure_reason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isPendingDemo && (
                        <>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={busyKey !== null}
                            onClick={() => handleCompleteDemo(payment)}
                          >
                            Simulate Success
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyKey !== null}
                            onClick={() => handleFailDemo(payment)}
                          >
                            Simulate Failure
                          </Button>
                        </>
                      )}
                      {canRetry && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busyKey !== null}
                          onClick={() =>
                            handleInitiatePayment(
                              payment.subscription_id,
                              payment.payment_method === "demo_card"
                                ? "demo_card"
                                : "demo_upi"
                            )
                          }
                          leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        >
                          Retry Payment
                        </Button>
                      )}
                    </div>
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

export default function PaymentsPage() {
  return (
    <AppShell pageTitle="Billing & Payments">
      <ProtectedRoute>
        <BillingContent />
      </ProtectedRoute>
    </AppShell>
  );
}
