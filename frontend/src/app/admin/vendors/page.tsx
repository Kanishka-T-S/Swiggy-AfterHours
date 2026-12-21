"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  RefreshCw,
  Search,
  ShieldAlert,
  Star,
  XCircle,
} from "lucide-react";
import { AdminShell } from "@/components/admin/admin-shell";
import {
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  StatusBadge,
} from "@/components/ui";
import { AdminProtectedRoute } from "@/features/admin-auth/admin-protected-route";
import { useAdminAuth } from "@/hooks/use-admin-auth";
import { ApiError } from "@/lib/api-client";
import { adminService } from "@/services/admin-service";
import type {
  AdminVendorDetailResponse,
  AdminVendorListItem,
} from "@/types/api";

function formatINR(value: string | number): string {
  const num = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(num)) return "₹0.00";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

function AdminVendorsContent() {
  const { token } = useAdminAuth();

  const [vendors, setVendors] = useState<AdminVendorListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [skip, setSkip] = useState(0);
  const [limit, setLimit] = useState(20);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [categoryInput, setCategoryInput] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] =
    useState<AdminVendorDetailResponse | null>(null);

  const [confirmTarget, setConfirmTarget] =
    useState<AdminVendorListItem | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const loadVendors = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.listVendors(token, {
        search: searchQuery || undefined,
        is_active:
          statusFilter === "all" ? undefined : statusFilter === "active",
        food_category: categoryFilter || undefined,
        skip,
        limit,
      });
      setVendors(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load vendors."
      );
    } finally {
      setLoading(false);
    }
  }, [token, searchQuery, statusFilter, categoryFilter, skip, limit]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadVendors();
      }
    });
    return () => {
      active = false;
    };
  }, [loadVendors]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSkip(0);
    setSearchQuery(searchInput.trim());
    setCategoryFilter(categoryInput.trim());
  };

  const openDetail = async (vendorId: number) => {
    if (!token) return;
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setSelectedDetail(null);
    try {
      const data = await adminService.getVendorDetail(token, vendorId);
      setSelectedDetail(data);
    } catch (err) {
      setDetailError(
        err instanceof ApiError ? err.message : "Failed to load vendor details."
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleConfirmStatusToggle = async () => {
    if (!token || !confirmTarget) return;
    setUpdatingStatus(true);
    setActionMessage(null);
    try {
      const nextActive = !confirmTarget.is_active;
      const updated = await adminService.updateVendorStatus(
        token,
        confirmTarget.id,
        nextActive
      );
      setActionMessage(
        `${updated.name} has been ${
          updated.is_active ? "activated" : "deactivated"
        }.`
      );
      setConfirmTarget(null);
      await loadVendors();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to update vendor status."
      );
      setConfirmTarget(null);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const startIndex = total === 0 ? 0 : skip + 1;
  const endIndex = Math.min(skip + vendors.length, total);

  return (
    <AdminShell
      title="Vendor Management"
      subtitle="Monitor participating campus vendors, menu availability, and account status"
    >
      <div className="space-y-5">
        {actionMessage && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {actionMessage}
          </div>
        )}

        <Card>
          <CardContent className="p-4 sm:p-5">
            <form
              onSubmit={handleFilterSubmit}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
            >
              <div className="lg:col-span-2">
                <label
                  htmlFor="vendor-search"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Search Vendors
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
                  <Input
                    id="vendor-search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Vendor name, email, or contact..."
                    className="pl-9"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="vendor-category-filter"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Food Category
                </label>
                <Input
                  id="vendor-category-filter"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  placeholder="e.g. South Indian"
                />
              </div>

              <div>
                <label
                  htmlFor="vendor-status-filter"
                  className="block text-xs font-medium text-neutral-600 mb-1"
                >
                  Account Status
                </label>
                <select
                  id="vendor-status-filter"
                  value={statusFilter}
                  onChange={(e) => {
                    setSkip(0);
                    setStatusFilter(
                      e.target.value as "all" | "active" | "inactive"
                    );
                  }}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-900 focus:border-[#FC8019] focus:outline-none"
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

              <div className="flex gap-2">
                <Button type="submit" className="flex-1">
                  Apply
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={loadVendors}
                  aria-label="Refresh vendors"
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {loading && vendors.length === 0 ? (
          <LoadingState message="Loading vendors..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadVendors} />
        ) : vendors.length === 0 ? (
          <EmptyState
            title="No vendors found"
            description="Adjust your search or filters to view campus vendors."
          />
        ) : (
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200 bg-[#FAF7F4] text-xs font-semibold uppercase tracking-wider text-neutral-500">
                    <th className="px-4 py-3">Vendor</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Available Meals</th>
                    <th className="px-4 py-3">Scheduled</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-sm">
                  {vendors.map((ven) => (
                    <tr key={ven.id} className="hover:bg-neutral-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-neutral-900">
                          {ven.name}
                        </p>
                        <p className="text-xs text-neutral-500">{ven.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-700">
                        <p className="font-medium">{ven.contact_person}</p>
                        <p className="text-neutral-500">{ven.phone}</p>
                      </td>
                      <td className="px-4 py-3 text-neutral-700">
                        {ven.food_category}
                      </td>
                      <td className="px-4 py-3 text-neutral-700">
                        <strong>{ven.available_meals}</strong> / {ven.total_meals}
                      </td>
                      <td className="px-4 py-3 text-neutral-700">
                        {ven.scheduled_meals_count}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={ven.is_active ? "active" : "inactive"}
                          tone={ven.is_active ? "success" : "danger"}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => openDetail(ven.id)}
                          >
                            <Eye className="h-3.5 w-3.5 mr-1" />
                            View
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={ven.is_active ? "danger" : "primary"}
                            onClick={() => setConfirmTarget(ven)}
                          >
                            {ven.is_active ? (
                              <>
                                <XCircle className="h-3.5 w-3.5 mr-1" />
                                Deactivate
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                                Activate
                              </>
                            )}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 px-4 py-3 text-sm">
              <div className="flex items-center gap-3 text-neutral-600">
                <span>
                  Showing <strong>{startIndex}</strong>–
                  <strong>{endIndex}</strong> of <strong>{total}</strong>
                </span>
                <label htmlFor="vendors-page-size" className="sr-only">
                  Rows per page
                </label>
                <select
                  id="vendors-page-size"
                  value={limit}
                  onChange={(e) => {
                    setSkip(0);
                    setLimit(Number(e.target.value));
                  }}
                  className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs"
                >
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={skip === 0}
                  onClick={() => setSkip(Math.max(0, skip - limit))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={skip + limit >= total}
                  onClick={() => setSkip(skip + limit)}
                >
                  Next
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>

      {/* Vendor Detail Modal */}
      <Modal
        isOpen={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={selectedDetail?.vendor.name ?? "Vendor Details"}
      >
        {detailLoading ? (
          <LoadingState message="Loading vendor profile..." />
        ) : detailError ? (
          <ErrorState message={detailError} />
        ) : selectedDetail ? (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#FAF7F4] p-4">
              <div>
                <p className="text-xs text-neutral-500">Contact Person</p>
                <p className="font-semibold text-neutral-900">
                  {selectedDetail.vendor.contact_person}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Phone</p>
                <p className="font-semibold text-neutral-900">
                  {selectedDetail.vendor.phone}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Category</p>
                <p className="font-semibold text-neutral-900">
                  {selectedDetail.vendor.food_category}
                </p>
              </div>
              <div>
                <p className="text-xs text-neutral-500">Rating & Feedback</p>
                <p className="font-semibold text-neutral-900 inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 text-[#FC8019]" />
                  {selectedDetail.average_rating !== null
                    ? `${selectedDetail.average_rating} (${selectedDetail.feedback_count})`
                    : "No ratings yet"}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-lg border border-neutral-200 p-2">
                <p className="text-[11px] text-neutral-500">Scheduled</p>
                <p className="font-bold text-neutral-900">
                  {selectedDetail.scheduled_count}
                </p>
              </div>
              <div className="rounded-lg border border-neutral-200 p-2">
                <p className="text-[11px] text-neutral-500">Collected</p>
                <p className="font-bold text-emerald-700">
                  {selectedDetail.collected_count}
                </p>
              </div>
              <div className="rounded-lg border border-neutral-200 p-2">
                <p className="text-[11px] text-neutral-500">Cancelled</p>
                <p className="font-bold text-neutral-700">
                  {selectedDetail.cancelled_count}
                </p>
              </div>
              <div className="rounded-lg border border-neutral-200 p-2">
                <p className="text-[11px] text-neutral-500">Missed</p>
                <p className="font-bold text-red-600">
                  {selectedDetail.missed_count}
                </p>
              </div>
            </div>

            <div>
              <h3 className="font-semibold text-neutral-900 mb-2">
                Menu Items ({selectedDetail.meals.length})
              </h3>
              {selectedDetail.meals.length === 0 ? (
                <p className="text-xs text-neutral-500">
                  No menu items added yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selectedDetail.meals.map((meal) => (
                    <div
                      key={meal.id}
                      className="flex items-center justify-between rounded-lg border border-neutral-200 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-neutral-900">
                          {meal.name}
                        </p>
                        <p className="text-neutral-500 capitalize">
                          {meal.meal_type} · {meal.food_format.replaceAll("_", " ")} ·{" "}
                          {formatINR(meal.price)}
                        </p>
                      </div>
                      <StatusBadge
                        status={meal.is_available ? "active" : "inactive"}
                        label={meal.is_available ? "Available" : "Unavailable"}
                        tone={meal.is_available ? "success" : "neutral"}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Confirm Activate/Deactivate Modal */}
      <Modal
        isOpen={Boolean(confirmTarget)}
        onClose={() => !updatingStatus && setConfirmTarget(null)}
        title={
          confirmTarget?.is_active
            ? "Deactivate Vendor Account"
            : "Activate Vendor Account"
        }
      >
        {confirmTarget && (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900">
              <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
              <p>
                Are you sure you want to{" "}
                <strong>
                  {confirmTarget.is_active ? "deactivate" : "activate"}
                </strong>{" "}
                <strong>{confirmTarget.name}</strong> ({confirmTarget.email})?
                This action is recorded in the admin audit log.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={updatingStatus}
                onClick={() => setConfirmTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant={confirmTarget.is_active ? "danger" : "primary"}
                disabled={updatingStatus}
                onClick={handleConfirmStatusToggle}
              >
                {updatingStatus
                  ? "Saving..."
                  : confirmTarget.is_active
                  ? "Confirm Deactivation"
                  : "Confirm Activation"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}

export default function AdminVendorsPage() {
  return (
    <AdminProtectedRoute>
      <AdminVendorsContent />
    </AdminProtectedRoute>
  );
}
