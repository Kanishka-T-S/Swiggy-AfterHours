"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  CheckCircle2,
  Clock,
  QrCode,
  RefreshCw,
  ShieldCheck,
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
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { collectionService } from "@/services/collection-service";
import { mealService } from "@/services/meal-service";
import { subscriptionService } from "@/services/subscription-service";
import type {
  CollectionTokenResponse,
  Meal,
  MealSchedule,
  Vendor,
} from "@/types/api";

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function QrCollectionContent() {
  const { accessToken } = useAuth();

  const [schedules, setSchedules] = useState<MealSchedule[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [activeSchedule, setActiveSchedule] = useState<MealSchedule | null>(
    null
  );
  const [qrTokenData, setQrTokenData] =
    useState<CollectionTokenResponse | null>(null);
  const [generating, setGenerating] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);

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
        const [schedulesData, mealsData, vendorsData] = await Promise.all([
          subscriptionService.listMySchedules(
            { limit: 150 },
            accessToken ?? undefined
          ),
          mealService.listMeals({ limit: 100 }),
          mealService.listVendors({ limit: 100 }),
        ]);
        if (!active) return;
        setSchedules(schedulesData);
        setMeals(mealsData);
        setVendors(vendorsData);
        setNowMs(Date.now());
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load your scheduled meals."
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

  const mealById = useMemo(
    () => new Map(meals.map((m) => [m.id, m])),
    [meals]
  );
  const vendorById = useMemo(
    () => new Map(vendors.map((v) => [v.id, v])),
    [vendors]
  );

  const todayIso = getLocalTodayIso();
  const todaysEligible = useMemo(
    () =>
      schedules.filter(
        (s) => s.scheduled_date === todayIso && s.status === "scheduled"
      ),
    [schedules, todayIso]
  );
  const otherEligible = useMemo(
    () =>
      schedules.filter(
        (s) => s.scheduled_date > todayIso && s.status === "scheduled"
      ),
    [schedules, todayIso]
  );
  const collectedMeals = useMemo(
    () => schedules.filter((s) => s.status === "collected").slice(0, 6),
    [schedules]
  );

  async function handleGenerateQr(schedule: MealSchedule) {
    if (!accessToken || generating) return;
    setGenerating(true);
    setTokenError(null);
    setActiveSchedule(schedule);

    try {
      const res = await collectionService.generateToken(
        { meal_schedule_id: schedule.id },
        accessToken
      );
      setQrTokenData(res);
    } catch (err) {
      setQrTokenData(null);
      setTokenError(
        err instanceof ApiError
          ? err.detail
          : "Unable to generate QR collection token."
      );
    } finally {
      setGenerating(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading eligible meals for QR pickup..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load QR collection"
        message={error}
        onRetry={retryLoad}
      />
    );
  }

  const isQrExpired =
    qrTokenData !== null &&
    nowMs > 0 &&
    nowMs > new Date(qrTokenData.expires_at).getTime();

  const refreshedActiveSchedule = activeSchedule
    ? schedules.find((s) => s.id === activeSchedule.id) ?? activeSchedule
    : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle>Today&apos;s Eligible Meals ({todayIso})</CardTitle>
                <CardDescription>
                  Select a scheduled meal to generate your single-use pickup QR
                  code.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={retryLoad}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Refresh Status
              </Button>
            </CardHeader>
            <CardContent>
              {todaysEligible.length === 0 ? (
                <EmptyState
                  title="No meals scheduled for pickup today"
                  description="Scheduled meals for today will appear here when ready for QR collection."
                  icon={<QrCode className="h-6 w-6" />}
                />
              ) : (
                <ul className="divide-y divide-border">
                  {todaysEligible.map((sched) => {
                    const meal = mealById.get(sched.meal_id);
                    const vendor = vendorById.get(sched.vendor_id);
                    return (
                      <li
                        key={sched.id}
                        className="py-3.5 first:pt-0 last:pb-0 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-foreground">
                              {meal?.name ?? `Meal #${sched.meal_id}`}
                            </span>
                            <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium capitalize text-orange-800">
                              {sched.meal_type}
                            </span>
                            <StatusBadge status={sched.status} />
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                            <span className="inline-flex items-center gap-1">
                              <Store className="h-3.5 w-3.5" />
                              {vendor?.name ?? `Vendor #${sched.vendor_id}`}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              {formatTime(sched.scheduled_datetime)}
                            </span>
                          </div>
                        </div>
                        <Button
                          variant="primary"
                          size="sm"
                          isLoading={
                            generating && activeSchedule?.id === sched.id
                          }
                          onClick={() => void handleGenerateQr(sched)}
                          leftIcon={<QrCode className="h-4 w-4" />}
                        >
                          Generate QR
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          {otherEligible.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Upcoming Scheduled Pickups</CardTitle>
                <CardDescription>
                  Future scheduled meals from your active subscription
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-border">
                  {otherEligible.slice(0, 6).map((sched) => {
                    const meal = mealById.get(sched.meal_id);
                    const vendor = vendorById.get(sched.vendor_id);
                    return (
                      <li
                        key={sched.id}
                        className="py-3 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-semibold text-foreground">
                            {meal?.name ?? `Meal #${sched.meal_id}`}
                          </p>
                          <p className="text-xs text-stone-500">
                            {sched.scheduled_date} &middot;{" "}
                            <span className="capitalize">{sched.meal_type}</span>{" "}
                            &middot; {vendor?.name ?? `Vendor #${sched.vendor_id}`}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          isLoading={
                            generating && activeSchedule?.id === sched.id
                          }
                          onClick={() => void handleGenerateQr(sched)}
                        >
                          Preview QR
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>

        <div>
          <Card className="sticky top-24">
            <CardHeader>
              <CardTitle>Active Pickup QR Pass</CardTitle>
              <CardDescription>
                Present this code to the campus vendor for verification.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col items-center text-center space-y-4">
              {tokenError && (
                <div
                  role="alert"
                  className="w-full rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 text-left"
                >
                  {tokenError}
                </div>
              )}

              {qrTokenData && refreshedActiveSchedule ? (
                <>
                  <div className="rounded-2xl border border-border bg-white p-4 shadow-xs">
                    <QRCodeSVG
                      value={qrTokenData.qr_token}
                      size={192}
                      level="M"
                      includeMargin
                    />
                  </div>

                  <div className="w-full space-y-2 text-left rounded-xl bg-surface-muted p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">
                        {mealById.get(refreshedActiveSchedule.meal_id)?.name ??
                          `Meal #${refreshedActiveSchedule.meal_id}`}
                      </span>
                      <StatusBadge
                        status={
                          refreshedActiveSchedule.status === "collected"
                            ? "collected"
                            : isQrExpired
                              ? "expired"
                              : "scheduled"
                        }
                        label={
                          refreshedActiveSchedule.status === "collected"
                            ? "Collected"
                            : isQrExpired
                              ? "Expired"
                              : "QR Generated"
                        }
                      />
                    </div>
                    <p className="text-stone-600">
                      Vendor:{" "}
                      {vendorById.get(refreshedActiveSchedule.vendor_id)
                        ?.name ?? `Vendor #${refreshedActiveSchedule.vendor_id}`}
                    </p>
                    <p className="text-stone-600">
                      Scheduled: {refreshedActiveSchedule.scheduled_date} at{" "}
                      {formatTime(refreshedActiveSchedule.scheduled_datetime)}
                    </p>
                    <p className="text-stone-500">
                      Expires: {formatDateTime(qrTokenData.expires_at)}
                    </p>
                  </div>

                  <div className="w-full flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      isLoading={generating}
                      disabled={refreshedActiveSchedule.status === "collected"}
                      onClick={() =>
                        void handleGenerateQr(refreshedActiveSchedule)
                      }
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    >
                      Regenerate
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      onClick={retryLoad}
                    >
                      Check Status
                    </Button>
                  </div>

                  <p className="text-[11px] text-stone-500 inline-flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    Single-use cryptographic token; verified only by vendor.
                  </p>
                </>
              ) : (
                <div className="py-8 space-y-2 text-stone-500">
                  <QrCode className="h-10 w-10 mx-auto text-stone-300" />
                  <p className="text-sm font-medium text-stone-700">
                    No QR generated yet
                  </p>
                  <p className="text-xs">
                    Select a scheduled meal to generate your pickup QR pass.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {collectedMeals.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recently Collected Meals</CardTitle>
            <CardDescription>
              Meals confirmed as collected via QR verification
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {collectedMeals.map((sched) => (
                <li
                  key={sched.id}
                  className="rounded-xl border border-border p-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {mealById.get(sched.meal_id)?.name ??
                        `Meal #${sched.meal_id}`}
                    </p>
                    <p className="text-xs text-stone-500">
                      {sched.scheduled_date} &middot;{" "}
                      <span className="capitalize">{sched.meal_type}</span>
                    </p>
                  </div>
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function QrCollectionPage() {
  return (
    <AppShell pageTitle="QR Meal Collection">
      <ProtectedRoute>
        <QrCollectionContent />
      </ProtectedRoute>
    </AppShell>
  );
}
