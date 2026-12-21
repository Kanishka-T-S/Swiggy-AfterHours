"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarCheck,
  CalendarRange,
  CheckCircle2,
  Clock,
  RefreshCw,
  Store,
  Users,
  XCircle,
} from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { AdminProtectedRoute } from "@/features/admin-auth/admin-protected-route";
import { useAdminAuth } from "@/hooks/use-admin-auth";
import { ApiError } from "@/lib/api-client";
import { adminService } from "@/services/admin-service";
import type { AdminDashboardSummaryResponse } from "@/types/api";

function formatINR(value: string | number): string {
  const num = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(num)) return "₹0.00";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

function AdminDashboardContent() {
  const { token } = useAdminAuth();
  const [summary, setSummary] =
    useState<AdminDashboardSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await adminService.getDashboardSummary(token);
      setSummary(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Failed to load campus overview.");
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadSummary();
      }
    });
    return () => {
      active = false;
    };
  }, [loadSummary]);

  return (
    <AdminShell
      title="Campus Dashboard"
      subtitle="Live campus overview, today's meal operations (IST), and recent activity"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-neutral-600">
            {summary ? (
              <span>
                Campus Date (IST):{" "}
                <strong className="text-neutral-900">
                  {summary.campus_date_ist}
                </strong>
              </span>
            ) : (
              <span>Swiggy Campus Food Wallet Operations</span>
            )}
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={loadSummary}
            disabled={loading}
          >
            <RefreshCw
              className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </div>

        {loading && !summary ? (
          <LoadingState message="Loading campus summary..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadSummary} />
        ) : summary ? (
          <>
            {/* Campus Overview */}
            <section aria-labelledby="campus-overview-heading">
              <h2
                id="campus-overview-heading"
                className="text-sm font-semibold uppercase tracking-wider text-neutral-500 mb-3"
              >
                Campus Overview
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-xs font-medium text-neutral-500">
                          Registered Students
                        </p>
                        <p className="mt-1 text-2xl font-bold text-neutral-900">
                          {summary.total_students}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#FFF3E8] p-2.5 text-[#FC8019]">
                        <Users className="h-5 w-5" />
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-4 text-xs text-neutral-600">
                      <span>
                        Active:{" "}
                        <strong className="text-emerald-700">
                          {summary.active_students}
                        </strong>
                      </span>
                      <span>
                        Inactive:{" "}
                        <strong className="text-neutral-700">
                          {summary.inactive_students}
                        </strong>
                      </span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-xs font-medium text-neutral-500">
                          Participating Vendors
                        </p>
                        <p className="mt-1 text-2xl font-bold text-neutral-900">
                          {summary.total_vendors}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#FFF3E8] p-2.5 text-[#FC8019]">
                        <Store className="h-5 w-5" />
                      </div>
                    </div>
                    <div className="mt-3 flex items-center gap-4 text-xs text-neutral-600">
                      <span>
                        Active:{" "}
                        <strong className="text-emerald-700">
                          {summary.active_vendors}
                        </strong>
                      </span>
                      <span>
                        Inactive:{" "}
                        <strong className="text-neutral-700">
                          {summary.inactive_vendors}
                        </strong>
                      </span>
                    </div>
                  </CardContent>
                </Card>

                <Card className="sm:col-span-2 lg:col-span-1">
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-xs font-medium text-neutral-500">
                          Active Subscriptions
                        </p>
                        <p className="mt-1 text-2xl font-bold text-neutral-900">
                          {summary.active_subscriptions}
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#FFF3E8] p-2.5 text-[#FC8019]">
                        <CalendarRange className="h-5 w-5" />
                      </div>
                    </div>
                    <div className="mt-3">
                      <Link
                        href="/admin/subscriptions"
                        className="text-xs font-semibold text-[#FC8019] hover:underline"
                      >
                        Manage subscriptions →
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </section>

            {/* Today's Meal Operations (IST) */}
            <section aria-labelledby="today-ops-heading">
              <h2
                id="today-ops-heading"
                className="text-sm font-semibold uppercase tracking-wider text-neutral-500 mb-3"
              >
                Today&apos;s Meal Operations ({summary.campus_date_ist})
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                <Card>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-xs font-medium text-neutral-500">
                      <CalendarCheck className="h-4 w-4 text-[#FC8019]" />
                      Scheduled
                    </div>
                    <p className="mt-2 text-xl font-bold text-neutral-900">
                      {summary.today_scheduled_meals}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-xs font-medium text-neutral-500">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      Collected
                    </div>
                    <p className="mt-2 text-xl font-bold text-emerald-700">
                      {summary.today_collected_meals}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-xs font-medium text-neutral-500">
                      <Clock className="h-4 w-4 text-amber-600" />
                      Pending
                    </div>
                    <p className="mt-2 text-xl font-bold text-amber-700">
                      {summary.today_pending_collections}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-xs font-medium text-neutral-500">
                      <XCircle className="h-4 w-4 text-neutral-500" />
                      Cancelled
                    </div>
                    <p className="mt-2 text-xl font-bold text-neutral-700">
                      {summary.today_cancelled_meals}
                    </p>
                  </CardContent>
                </Card>

                <Card className="col-span-2 sm:col-span-1">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 text-xs font-medium text-neutral-500">
                      <XCircle className="h-4 w-4 text-red-500" />
                      Missed
                    </div>
                    <p className="mt-2 text-xl font-bold text-red-600">
                      {summary.today_missed_meals}
                    </p>
                  </CardContent>
                </Card>
              </div>
            </section>

            {/* Recent Activity */}
            <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-base">
                    Recent Subscriptions
                  </CardTitle>
                  <Link
                    href="/admin/subscriptions"
                    className="text-xs font-semibold text-[#FC8019] hover:underline"
                  >
                    View all
                  </Link>
                </CardHeader>
                <CardContent className="space-y-3">
                  {summary.recent_subscriptions.length === 0 ? (
                    <EmptyState
                      title="No subscriptions yet"
                      description="New student meal subscriptions will appear here."
                    />
                  ) : (
                    summary.recent_subscriptions.map((sub) => (
                      <div
                        key={sub.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-neutral-100 bg-[#FAF7F4] p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-neutral-900 truncate">
                            {sub.student_name}
                          </p>
                          <p className="text-xs text-neutral-500 truncate">
                            {sub.meal_plan_name} ·{" "}
                            {formatINR(sub.total_price)}
                          </p>
                        </div>
                        <StatusBadge status={sub.status} />
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-base">Recent Students</CardTitle>
                  <Link
                    href="/admin/students"
                    className="text-xs font-semibold text-[#FC8019] hover:underline"
                  >
                    View all
                  </Link>
                </CardHeader>
                <CardContent className="space-y-3">
                  {summary.recent_students.length === 0 ? (
                    <EmptyState
                      title="No students yet"
                      description="Registered students will appear here."
                    />
                  ) : (
                    summary.recent_students.map((stu) => (
                      <div
                        key={stu.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-neutral-100 bg-[#FAF7F4] p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-neutral-900 truncate">
                            {stu.name}
                          </p>
                          <p className="text-xs text-neutral-500 truncate">
                            {stu.registration_number} · {stu.department}
                          </p>
                        </div>
                        <StatusBadge
                          status={stu.is_active ? "active" : "inactive"}
                          tone={stu.is_active ? "success" : "danger"}
                        />
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-base">Recent Vendors</CardTitle>
                  <Link
                    href="/admin/vendors"
                    className="text-xs font-semibold text-[#FC8019] hover:underline"
                  >
                    View all
                  </Link>
                </CardHeader>
                <CardContent className="space-y-3">
                  {summary.recent_vendors.length === 0 ? (
                    <EmptyState
                      title="No vendors yet"
                      description="Participating campus vendors will appear here."
                    />
                  ) : (
                    summary.recent_vendors.map((ven) => (
                      <div
                        key={ven.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-neutral-100 bg-[#FAF7F4] p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-neutral-900 truncate">
                            {ven.name}
                          </p>
                          <p className="text-xs text-neutral-500 truncate">
                            {ven.food_category} · {ven.contact_person}
                          </p>
                        </div>
                        <StatusBadge
                          status={ven.is_active ? "active" : "inactive"}
                          tone={ven.is_active ? "success" : "danger"}
                        />
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </section>
          </>
        ) : null}
      </div>
    </AdminShell>
  );
}

export default function AdminDashboardPage() {
  return (
    <AdminProtectedRoute>
      <AdminDashboardContent />
    </AdminProtectedRoute>
  );
}
