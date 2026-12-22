import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BillingContent } from "@/app/payments/page";
import { AuthContext } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api-client";
import { paymentService } from "@/services/payment-service";
import { subscriptionService } from "@/services/subscription-service";
import type {
  MealPlan,
  StudentPaymentHistoryResponse,
  Subscription,
  SubscriptionPayment,
} from "@/types/api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/payments",
}));

function MockStudentAuthProvider({ children }: { children: ReactNode }) {
  return (
    <AuthContext.Provider
      value={{
        status: "authenticated",
        student: {
          id: 1,
          registration_number: "23BCE1001",
          name: "Aarav Sharma",
          email: "aarav@campus.edu",
          department: "CSE",
          year_of_study: 2,
          is_active: true,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
        accessToken: "student-jwt",
        isAuthenticated: true,
        setSession: vi.fn(),
        logout: vi.fn(),
        refreshProfile: vi.fn(),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

const samplePlans: MealPlan[] = [
  {
    id: 10,
    vendor_id: 5,
    name: "Weekly Breakfast Plan",
    description: null,
    duration_type: "weekly",
    duration_days: 7,
    included_meal_types: ["breakfast"],
    allowed_food_formats: ["ready_to_eat"],
    available_weekdays: [0, 1, 2, 3, 4, 5, 6],
    daily_capacity: 50,
    max_subscribers: 30,
    price: "420.00",
    absence_credit_percentage: "80.00",
    cutoff_hours_before_meal: 2,
    is_active: true,
    is_published: true,
    valid_from: null,
    valid_until: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const pendingSub: Subscription = {
  id: 105,
  student_id: 1,
  vendor_id: 5,
  meal_plan_id: 10,
  renewed_from_subscription_id: 100,
  selected_meal_types: ["breakfast"],
  selected_weekdays: [0, 1, 2, 3, 4, 5, 6],
  preferred_food_format: "ready_to_eat",
  start_date: "2026-12-22",
  end_date: "2026-12-28",
  total_price: "420.00",
  status: "pending_payment",
  payment_status: "pending",
  paused_at: null,
  cancelled_at: null,
  expired_at: null,
  created_at: "2026-12-21T10:00:00Z",
  updated_at: "2026-12-21T10:00:00Z",
};

const pendingPayment: SubscriptionPayment = {
  id: 901,
  subscription_id: 105,
  student_id: 1,
  meal_plan_id: 10,
  meal_plan_name: "Weekly Breakfast Plan",
  subscription_status: "pending_payment",
  amount: "420.00",
  currency: "INR",
  payment_method: "demo_upi",
  payment_mode: "demo",
  payment_status: "pending",
  payment_reference: "DEMO-105-AABBCC",
  failure_reason: null,
  paid_at: null,
  created_at: "2026-12-21T10:05:00Z",
  updated_at: "2026-12-21T10:05:00Z",
};

const failedPayment: SubscriptionPayment = {
  ...pendingPayment,
  id: 900,
  payment_status: "failed",
  payment_reference: "DEMO-105-OLD111",
  failure_reason: "Simulated demo payment failure by student.",
};

const succeededPayment: SubscriptionPayment = {
  ...pendingPayment,
  id: 902,
  payment_status: "succeeded",
  subscription_status: "active",
  payment_reference: "DEMO-105-NEW222",
  paid_at: "2026-12-21T10:10:00Z",
};

function makeHistory(
  items: SubscriptionPayment[],
  counts?: Partial<StudentPaymentHistoryResponse>
): StudentPaymentHistoryResponse {
  return {
    items,
    total: items.length,
    total_succeeded_count:
      counts?.total_succeeded_count ??
      items.filter((i) => i.payment_status === "succeeded").length,
    total_pending_count:
      counts?.total_pending_count ??
      items.filter((i) => i.payment_status === "pending").length,
    total_failed_count:
      counts?.total_failed_count ??
      items.filter((i) => i.payment_status === "failed").length,
    total_refunded_count:
      counts?.total_refunded_count ??
      items.filter((i) => i.payment_status === "refunded").length,
    skip: 0,
    limit: 20,
  };
}

describe("BillingContent", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(subscriptionService, "listMealPlans").mockResolvedValue(
      samplePlans
    );
  });

  it("shows loading state, demo-mode banner, and empty states when no payments or pending subscriptions exist", async () => {
    let resolveHist!: (val: StudentPaymentHistoryResponse) => void;
    vi.spyOn(paymentService, "listMyPayments").mockReturnValueOnce(
      new Promise((resolve) => {
        resolveHist = resolve;
      })
    );
    vi.spyOn(subscriptionService, "listMySubscriptions").mockResolvedValue([]);

    render(
      <MockStudentAuthProvider>
        <BillingContent />
      </MockStudentAuthProvider>
    );

    expect(
      screen.getByText("Loading billing and payment history...")
    ).toBeTruthy();

    await act(async () => {
      resolveHist(makeHistory([]));
    });

    await waitFor(() => {
      expect(
        screen.getByText("DEMO MODE — No real money will be charged.")
      ).toBeTruthy();
    });
    expect(screen.getByText("No pending subscription payments")).toBeTruthy();
    expect(screen.getByText("No payment records")).toBeTruthy();
  });

  it("supports initiating, failing, retrying, and completing demo payment with duplicate-click guard and refresh", async () => {
    const histSpy = vi
      .spyOn(paymentService, "listMyPayments")
      // 1. Initial: pendingSub has no payment yet
      .mockResolvedValueOnce(makeHistory([]))
      // 2. After initiate: pendingPayment exists
      .mockResolvedValueOnce(makeHistory([pendingPayment]))
      // 3. After fail: failedPayment exists
      .mockResolvedValueOnce(makeHistory([failedPayment]))
      // 4. After retry: new pendingPayment + failedPayment
      .mockResolvedValueOnce(
        makeHistory([{ ...pendingPayment, id: 902, payment_reference: "DEMO-105-NEW222" }, failedPayment])
      )
      // 5. After complete: succeeded + failed
      .mockResolvedValueOnce(makeHistory([succeededPayment, failedPayment]));

    vi.spyOn(subscriptionService, "listMySubscriptions")
      .mockResolvedValueOnce([pendingSub])
      .mockResolvedValueOnce([pendingSub])
      .mockResolvedValueOnce([pendingSub])
      .mockResolvedValueOnce([pendingSub])
      .mockResolvedValueOnce([
        { ...pendingSub, status: "active", payment_status: "paid" },
      ]);

    let resolveInit!: (val: SubscriptionPayment) => void;
    const initSpy = vi
      .spyOn(paymentService, "initiatePayment")
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveInit = resolve;
          })
      )
      .mockResolvedValueOnce({
        ...pendingPayment,
        id: 902,
        payment_reference: "DEMO-105-NEW222",
      });

    const failSpy = vi
      .spyOn(paymentService, "failDemoPayment")
      .mockResolvedValueOnce(failedPayment);

    const completeSpy = vi
      .spyOn(paymentService, "completeDemoPayment")
      .mockResolvedValueOnce(succeededPayment);

    render(
      <MockStudentAuthProvider>
        <BillingContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Renewal of #100")).toBeTruthy();
      expect(screen.getByText("₹420.00")).toBeTruthy();
    });

    // Initiate with Demo Card & verify duplicate-click prevention
    fireEvent.change(screen.getByLabelText("Demo Payment Method"), {
      target: { value: "demo_card" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Start Demo Payment" }));
    await waitFor(() => {
      expect(
        (screen.getByRole("button", { name: "Starting..." }) as HTMLButtonElement)
          .disabled
      ).toBe(true);
    });
    fireEvent.click(screen.getByRole("button", { name: "Starting..." }));
    expect(initSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveInit(pendingPayment);
    });

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Simulate Payment Failure" })
      ).toBeTruthy();
    });

    // Simulate failure
    fireEvent.click(
      screen.getByRole("button", { name: "Simulate Payment Failure" })
    );
    await waitFor(() => {
      expect(failSpy).toHaveBeenCalledWith(
        901,
        { failure_reason: "Simulated demo payment failure by student." },
        "student-jwt"
      );
      expect(screen.getByRole("button", { name: "Retry Payment" })).toBeTruthy();
    });

    // Retry failed payment -> creates new attempt -> simulate success
    fireEvent.click(screen.getByRole("button", { name: "Retry Payment" }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Simulate Payment Success" })
      ).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Simulate Payment Success" })
    );
    await waitFor(() => {
      expect(completeSpy).toHaveBeenCalledWith(902, "student-jwt");
      expect(screen.getByText("No pending subscription payments")).toBeTruthy();
      expect(histSpy).toHaveBeenCalledTimes(5);
    });
  });

  it("handles API errors with retry and supports status filter tabs", async () => {
    const histSpy = vi
      .spyOn(paymentService, "listMyPayments")
      .mockRejectedValueOnce(new ApiError(500, "Billing service offline"))
      .mockResolvedValueOnce(makeHistory([succeededPayment]))
      .mockResolvedValueOnce(makeHistory([]));
    vi.spyOn(subscriptionService, "listMySubscriptions").mockResolvedValue([]);

    render(
      <MockStudentAuthProvider>
        <BillingContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Could not load billing")).toBeTruthy();
      expect(screen.getByText("Billing service offline")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Try Again/i }));
    await waitFor(() => {
      expect(screen.getByText("DEMO-105-NEW222")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Failed" }));
    await waitFor(() => {
      expect(histSpy).toHaveBeenLastCalledWith(
        { payment_status: "failed", skip: 0, limit: 20 },
        "student-jwt"
      );
    });
  });
});
