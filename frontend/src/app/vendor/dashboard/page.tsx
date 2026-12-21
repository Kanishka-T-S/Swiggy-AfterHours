"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarCheck,
  CheckCircle2,
  Star,
  Store,
  UtensilsCrossed,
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
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { VendorShell } from "@/components/vendor/vendor-shell";
import { VendorProtectedRoute } from "@/features/vendor-auth/vendor-protected-route";
import { useVendorAuth } from "@/hooks/use-vendor-auth";
import { ApiError } from "@/lib/api-client";
import { vendorService } from "@/services/vendor-service";
import type { VendorDashboardSummaryResponse } from "@/types/api";

function VendorDashboardContent() {
  const { vendor, accessToken } = useVendorAuth();
  const [summary, setSummary] =
    useState<VendorDashboardSummaryResponse | null>(null);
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
    async function loadSummary() {
      try {
        const data = await vendorService.getDashboardSummary(
          accessToken ?? ""
        );
        if (!active) return;
        setSummary(data);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load vendor dashboard metrics."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadSummary();
    return () => {
      active = false;
    };
  }, [accessToken, reloadTick]);

  if (loading) {
    return <LoadingState message="Loading vendor dashboard..." />;
  }

  if (error || !summary) {
    return (
      <ErrorState
        title="Could not load vendor dashboard"
        message={error ?? "No dashboard data returned."}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Card className="border-orange-200/80">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <StatusBadge
                status={vendor?.is_active ? "active" : "inactive"}
                label={vendor?.is_active ? "Active Kitchen" : "Inactive"}
              />
              <span className="text-xs text-stone-500">
                {vendor?.food_category}
              </span>
            </div>
            <CardTitle className="mt-2 text-2xl">
              {summary.vendor_name}
            </CardTitle>
            <CardDescription>
              Contact: {vendor?.contact_person} &middot; {vendor?.email}
            </CardDescription>
          </div>
          <Link href="/vendor/menu">
            <Button variant="primary" size="sm">
              Manage Menu
            </Button>
          </Link>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Menu Items
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {summary.available_menu_items} / {summary.total_menu_items}
            </p>
            <p className="mt-1 text-xs text-stone-500">Available / Total</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Scheduled Meals
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {summary.total_scheduled}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Cancelled: {summary.total_cancelled}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Collected Meals
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {summary.total_collected}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Verified via QR pickup
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Star className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Average Rating
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {summary.average_rating !== null
                ? `${summary.average_rating} / 5`
                : "No ratings"}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              {summary.feedback_count} student reviews
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Upcoming Demand Overview</CardTitle>
          <CardDescription>
            Live meal quantities grouped by date and meal type
          </CardDescription>
        </CardHeader>
        <CardContent>
          {summary.upcoming_demand.length === 0 ? (
            <EmptyState
              title="No scheduled demand yet"
              description="Demand slots will appear here as students subscribe to plans with your meals."
              icon={<Store className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {summary.upcoming_demand.slice(0, 8).map((slot) => (
                <li
                  key={`${slot.scheduled_date}-${slot.meal_type}`}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-sm"
                >
                  <div>
                    <span className="font-semibold text-foreground">
                      {slot.scheduled_date}
                    </span>{" "}
                    <span className="rounded-md bg-surface-muted px-2 py-0.5 text-xs font-medium capitalize text-stone-700 ml-1">
                      {slot.meal_type}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-stone-600">
                    <span>Scheduled: {slot.scheduled_quantity}</span>
                    <span className="text-emerald-700 font-medium">
                      Collected: {slot.collected_quantity}
                    </span>
                    <span className="text-stone-400">
                      Cancelled: {slot.cancelled_quantity}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function VendorDashboardPage() {
  return (
    <VendorProtectedRoute>
      <VendorShell pageTitle="Vendor Dashboard">
        <VendorDashboardContent />
      </VendorShell>
    </VendorProtectedRoute>
  );
}
