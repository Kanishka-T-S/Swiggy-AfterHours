import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { VendorDashboardContent } from "@/app/vendor/dashboard/page";
import { VendorAuthContext } from "@/features/vendor-auth/vendor-auth-context";
import { ApiError } from "@/lib/api-client";
import { addDaysIso, getTodayIstIso } from "@/lib/dates";
import { vendorService } from "@/services/vendor-service";
import type {
  VendorBusinessAnalyticsResponse,
  VendorDashboardSummaryResponse,
} from "@/types/api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/vendor/dashboard",
}));

function MockVendorAuthProvider({ children }: { children: ReactNode }) {
  return (
    <VendorAuthContext.Provider
      value={{
        status: "authenticated",
        vendor: {
          id: 5,
          name: "Campus Kitchen",
          contact_person: "Chef Raj",
          email: "kitchen@campus.edu",
          phone: "9999999999",
          food_category: "South Indian",
          is_active: true,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
        accessToken: "vendor-jwt",
        isAuthenticated: true,
        setSession: vi.fn(),
        logout: vi.fn(),
        refreshProfile: vi.fn(),
      }}
    >
      {children}
    </VendorAuthContext.Provider>
  );
}

const baseSummary: VendorDashboardSummaryResponse = {
  vendor_id: 5,
  vendor_name: "Campus Kitchen",
  total_menu_items: 4,
  available_menu_items: 3,
  total_scheduled: 12,
  total_collected: 18,
  total_cancelled: 2,
  total_missed: 2,
  today_scheduled: 4,
  today_collected: 6,
  average_rating: 4.5,
  feedback_count: 2,
  rating_distribution: { "5": 1, "4": 1, "3": 0, "2": 0, "1": 0 },
  meal_performance: [],
  upcoming_demand: [],
  recent_feedback: [],
};

const baseAnalytics: VendorBusinessAnalyticsResponse = {
  vendor_id: 5,
  vendor_name: "Campus Kitchen",
  from_date: null,
  to_date: null,
  subscription_metrics: {
    active_subscribers: 8,
    active_subscriptions: 9,
    paused_subscriptions: 2,
    cancelled_subscriptions: 1,
    expired_subscriptions: 1,
    pending_payment_subscriptions: 1,
    total_subscriptions: 14,
    expiring_in_3_days: 2,
    expiring_in_7_days: 4,
    new_subscriptions_in_period: 5,
    renewed_subscriptions_in_period: 3,
    cancelled_in_period: 1,
    customers_who_renewed_count: 3,
    renewal_share_pct: 37.5,
    status_distribution: {
      active: 9,
      paused: 2,
      pending_payment: 1,
      cancelled: 1,
      expired: 1,
    },
    daily_trends: [
      { date: "2026-12-20", new_count: 3, renewed_count: 1, cancelled_count: 0 },
      { date: "2026-12-21", new_count: 2, renewed_count: 2, cancelled_count: 1 },
    ],
  },
  meal_plan_metrics: {
    total_plans: 2,
    published_plans: 1,
    unpublished_or_inactive_plans: 1,
    plans_with_zero_active_subscribers: 1,
    plan_performance: [
      {
        plan_id: 10,
        plan_name: "Weekday Lunch Plan",
        duration_type: "weekly",
        is_published: true,
        is_active: true,
        daily_capacity: 40,
        max_subscribers: 20,
        active_subscribers: 9,
        paused_subscribers: 2,
        period_new_subscriptions: 5,
        period_renewed_subscriptions: 3,
        scheduled_meals: 12,
        collected_meals: 18,
      },
    ],
  },
  collection_metrics: {
    scheduled_in_period: 12,
    collected_in_period: 18,
    awaiting_collection: 12,
    cancelled_in_period: 2,
    missed_in_period: 2,
    collection_completion_pct: 90,
  },
  payment_metrics: {
    has_payment_records: false,
    currency: "INR",
    gross_collected_amount: "0.00",
    refunded_amount: "0.00",
    succeeded_count: 0,
    pending_count: 0,
    failed_count: 0,
    refunded_count: 0,
    subscription_payment_status_counts: {
      paid: 13,
      pending: 1,
      failed: 0,
      not_required: 0,
    },
    unavailable_reason:
      "No subscription payment transactions are recorded yet; subscription payment statuses are shown separately without fabricating revenue.",
  },
  customers: [
    {
      student_id: 1,
      student_name: "Aarav Sharma",
      registration_number: "24CS1001",
      active_subscriptions_count: 1,
      latest_subscription_id: 50,
      current_plan_name: "Weekday Lunch Plan",
      subscription_status: "active",
      start_date: "2026-12-16",
      end_date: "2026-12-23",
      days_until_expiry: 2,
      collected_count: 5,
    },
  ],
  total_customers: 1,
  operational_insights: [
    {
      code: "expiring_soon",
      title: "Subscriptions Expiring Within 3 Days",
      description: "2 active subscription(s) end within the next 3 days.",
      severity: "warning",
      metric_value: "2 expiring",
      target_href: "/vendor/orders",
    },
  ],
};

describe("Phase 4C Vendor Operations & Business Analytics Dashboard", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders KPIs, trend chart, payment unavailable state, customer insights, operational insights, and IST presets", async () => {
    const todayIst = getTodayIstIso();
    const last7Start = addDaysIso(todayIst, -6);

    vi.spyOn(vendorService, "getDashboardSummary").mockResolvedValue(baseSummary);
    const analyticsSpy = vi
      .spyOn(vendorService, "getBusinessAnalytics")
      .mockResolvedValue(baseAnalytics);

    render(
      <MockVendorAuthProvider>
        <VendorDashboardContent />
      </MockVendorAuthProvider>
    );

    expect(screen.getByText("Loading vendor analytics...")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Campus Kitchen")).toBeInTheDocument();
    });

    expect(screen.getByText("Renewal Share")).toBeInTheDocument();
    expect(screen.getByText("37.5%")).toBeInTheDocument();
    expect(
      screen.getByText(/Renewals as a share of new and renewed subscriptions/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Based on resolved meals \(collected \+ missed\); awaiting meals are excluded\./i)
    ).toBeInTheDocument();
    expect(screen.getByText("Collected meals (all-time): 5")).toBeInTheDocument();
    expect(
      screen.getByText(/9 active · 2 paused · 4 expiring ≤ 7d/i)
    ).toBeInTheDocument();
    expect(screen.getByText("90%")).toBeInTheDocument(); // Collection Completion
    expect(screen.getByText("1 / 2 published")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Subscription trend chart" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("Payment analytics unavailable")
    ).toBeInTheDocument();
    expect(screen.getByText("Aarav Sharma")).toBeInTheDocument();
    expect(screen.getByText("24CS1001")).toBeInTheDocument();
    expect(
      screen.getByText("Subscriptions Expiring Within 3 Days")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /2 expiring/i })
    ).toHaveAttribute("href", "/vendor/orders");

    // Last 7 Days preset passes IST range
    fireEvent.click(screen.getByRole("button", { name: "Last 7 Days" }));
    await waitFor(() => {
      expect(analyticsSpy).toHaveBeenLastCalledWith(
        "vendor-jwt",
        expect.objectContaining({
          from_date: last7Start,
          to_date: todayIst,
        })
      );
    });

    // Customer segment filter updates request
    fireEvent.click(screen.getByRole("button", { name: "Expiring ≤ 3d" }));
    await waitFor(() => {
      expect(analyticsSpy).toHaveBeenLastCalledWith(
        "vendor-jwt",
        expect.objectContaining({
          customer_segment: "expiring_3d",
          customer_skip: 0,
        })
      );
    });
  });

  it("renders authoritative payment revenue when payment records exist and handles API error state", async () => {
    vi.spyOn(vendorService, "getDashboardSummary")
      .mockRejectedValueOnce(new ApiError(500, "Analytics backend unavailable"))
      .mockResolvedValueOnce(baseSummary);
    vi.spyOn(vendorService, "getBusinessAnalytics")
      .mockRejectedValueOnce(new ApiError(500, "Analytics backend unavailable"))
      .mockResolvedValueOnce({
        ...baseAnalytics,
        payment_metrics: {
          ...baseAnalytics.payment_metrics,
          has_payment_records: true,
          gross_collected_amount: "980.00",
          refunded_amount: "100.00",
          succeeded_count: 2,
          refunded_count: 1,
          unavailable_reason: null,
        },
      });

    render(
      <MockVendorAuthProvider>
        <VendorDashboardContent />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText("Analytics backend unavailable")
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /try again/i }));

    await waitFor(() => {
      expect(screen.getByText("Gross Collected (Succeeded)")).toBeInTheDocument();
      expect(screen.getByText("₹980.00")).toBeInTheDocument();
      expect(screen.getByText("Refunded Status Total")).toBeInTheDocument();
      expect(screen.getByText("₹100.00")).toBeInTheDocument();
      expect(screen.queryByText("Net Revenue")).not.toBeInTheDocument();
    });
  });
});
