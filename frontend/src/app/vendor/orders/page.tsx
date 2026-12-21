"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  QrCode,
  Search,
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
import type { MealScheduleStatus, MealType, VendorOrderItem } from "@/types/api";

const PAGE_SIZE = 20;

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function VendorOrdersContent() {
  const { accessToken } = useVendorAuth();

  const [orders, setOrders] = useState<VendorOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [statusFilter, setStatusFilter] = useState<"all" | MealScheduleStatus>(
    "all"
  );
  const [mealType, setMealType] = useState<"all" | MealType>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    async function loadOrders() {
      try {
        const data = await vendorService.getOrders(accessToken ?? "", {
          status: statusFilter === "all" ? undefined : statusFilter,
          meal_type: mealType === "all" ? undefined : mealType,
          from_date: fromDate || undefined,
          to_date: toDate || undefined,
          search: search.trim() || undefined,
          skip: page * PAGE_SIZE,
          limit: PAGE_SIZE,
        });
        if (!active) return;
        setOrders(data);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load vendor scheduled orders."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadOrders();
    return () => {
      active = false;
    };
  }, [accessToken, statusFilter, mealType, fromDate, toDate, search, page, reloadTick]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-stone-500">
          Scheduled meals transition to <strong className="text-foreground">collected</strong>{" "}
          only upon backend QR token verification.
        </p>
        <Link href="/vendor/qr-scan">
          <Button
            variant="primary"
            size="sm"
            leftIcon={<QrCode className="h-4 w-4" />}
          >
            Open QR Scanner
          </Button>
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filter Orders &amp; Schedules</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            label="Search Meal or Reg No"
            placeholder="e.g., 24CS1001"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            leftIcon={<Search className="h-4 w-4" />}
          />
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
              htmlFor="orders_meal_type"
              className="text-sm font-medium text-stone-800"
            >
              Meal Type
            </label>
            <select
              id="orders_meal_type"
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
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="orders_status"
              className="text-sm font-medium text-stone-800"
            >
              Status
            </label>
            <select
              id="orders_status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as "all" | MealScheduleStatus);
                setPage(0);
              }}
              className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
            >
              <option value="all">All Statuses</option>
              <option value="scheduled">Scheduled</option>
              <option value="collected">Collected</option>
              <option value="cancelled">Cancelled</option>
              <option value="missed">Missed</option>
            </select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>Assigned Meal Schedules</CardTitle>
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
              disabled={orders.length < PAGE_SIZE}
              onClick={() => setPage((p) => p + 1)}
              rightIcon={<ChevronRight className="h-4 w-4" />}
            >
              Next
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingState message="Loading scheduled orders..." />
          ) : error ? (
            <ErrorState
              title="Could not load orders"
              message={error}
              onRetry={retryLoad}
            />
          ) : orders.length === 0 ? (
            <EmptyState
              title="No matching orders"
              description="No meal schedules match your selected filters."
              icon={<CheckCircle2 className="h-6 w-6" />}
            />
          ) : (
            <ul className="divide-y divide-border">
              {orders.map((order) => (
                <li
                  key={order.schedule_id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {order.meal_name}
                      </span>
                      <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium capitalize text-orange-800">
                        {order.meal_type}
                      </span>
                      <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-mono text-stone-700">
                        {order.student_registration_number}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                      <span>{order.scheduled_date}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {formatTime(order.scheduled_datetime)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {order.pickup_point_name ?? "No batch assigned"}
                      </span>
                      {order.batch_code && (
                        <span className="font-mono text-[11px]">
                          {order.batch_code} ({order.batch_status})
                        </span>
                      )}
                    </div>
                  </div>
                  <StatusBadge status={order.status} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function VendorOrdersPage() {
  return (
    <VendorProtectedRoute>
      <VendorShell pageTitle="Orders & Schedules">
        <VendorOrdersContent />
      </VendorShell>
    </VendorProtectedRoute>
  );
}
