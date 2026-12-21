"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  MapPin,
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
  Input,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { VendorShell } from "@/components/vendor/vendor-shell";
import { VendorProtectedRoute } from "@/features/vendor-auth/vendor-protected-route";
import { useVendorAuth } from "@/hooks/use-vendor-auth";
import { ApiError } from "@/lib/api-client";
import { vendorService } from "@/services/vendor-service";
import type { MealType, VendorOrderItem } from "@/types/api";

const PAGE_SIZE = 20;

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "Timestamp unavailable";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export function VendorCollectionsContent() {
  const { accessToken } = useVendorAuth();

  const [items, setItems] = useState<VendorOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [mealType, setMealType] = useState<"all" | MealType>("all");
  const [page, setPage] = useState(0);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    async function loadCollections() {
      try {
        const data = await vendorService.getOrders(accessToken ?? "", {
          status: "collected",
          meal_type: mealType === "all" ? undefined : mealType,
          from_date: fromDate || undefined,
          to_date: toDate || undefined,
          skip: page * PAGE_SIZE,
          limit: PAGE_SIZE,
        });
        if (!active) return;
        setItems(data);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load collection history."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadCollections();
    return () => {
      active = false;
    };
  }, [accessToken, mealType, fromDate, toDate, page, reloadTick]);

  function applyPreset(preset: "today" | "7days" | "all") {
    setPage(0);
    if (preset === "today") {
      const today = isoDateDaysAgo(0);
      setFromDate(today);
      setToDate(today);
    } else if (preset === "7days") {
      setFromDate(isoDateDaysAgo(7));
      setToDate(isoDateDaysAgo(0));
    } else {
      setFromDate("");
      setToDate("");
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Filter Collection History</CardTitle>
            <CardDescription>
              Completed meal pickups verified for your kitchen
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => applyPreset("today")}
            >
              Today
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => applyPreset("7days")}
            >
              Last 7 Days
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => applyPreset("all")}
            >
              All Time
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input
            label="From Date"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(0);
            }}
          />
          <Input
            label="To Date"
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(0);
            }}
          />
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="collections_meal_type"
              className="text-sm font-medium text-stone-800"
            >
              Meal Type
            </label>
            <select
              id="collections_meal_type"
              value={mealType}
              onChange={(e) => {
                setMealType(e.target.value as "all" | MealType);
                setPage(0);
              }}
              className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
            >
              <option value="all">All Types</option>
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
              <option value="snacks">Snacks</option>
            </select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>Collected Meals</CardTitle>
            <CardDescription>Page {page + 1}</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              leftIcon={<ChevronLeft className="h-4 w-4" />}
            >
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={items.length < PAGE_SIZE}
              onClick={() => setPage((p) => p + 1)}
              rightIcon={<ChevronRight className="h-4 w-4" />}
            >
              Next
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingState message="Loading collection history..." />
          ) : error ? (
            <ErrorState
              title="Could not load collection history"
              message={error}
              onRetry={retryLoad}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title="No collected meals found"
              description="Collected meals verified via QR pickup will appear here."
              icon={<History className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => (
                <li
                  key={item.schedule_id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      <span className="text-sm font-semibold text-foreground">
                        {item.meal_name}
                      </span>
                      <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium capitalize text-stone-700">
                        {item.meal_type}
                      </span>
                      <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-mono text-stone-700">
                        {item.student_registration_number}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                      <span>Schedule Date: {item.scheduled_date}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        Collected: {formatDateTime(item.collected_at)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {item.pickup_point_name ?? "Direct kitchen pickup"}
                      </span>
                    </div>
                  </div>
                  <StatusBadge status={item.status} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function VendorCollectionsPage() {
  return (
    <VendorProtectedRoute>
      <VendorShell pageTitle="Collection History">
        <VendorCollectionsContent />
      </VendorShell>
    </VendorProtectedRoute>
  );
}
