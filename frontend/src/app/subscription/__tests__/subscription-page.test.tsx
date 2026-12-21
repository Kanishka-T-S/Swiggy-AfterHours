import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SubscriptionContent } from "@/app/subscription/page";
import { AuthContext } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api-client";
import { mealService } from "@/services/meal-service";
import { subscriptionService } from "@/services/subscription-service";
import type {
  Meal,
  MealPlan,
  MealSchedule,
  Subscription,
  Vendor,
} from "@/types/api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/subscription",
}));

const sampleVendors: Vendor[] = [
  {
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
];

const samplePlans: MealPlan[] = [
  {
    id: 10,
    vendor_id: 5,
    name: "Weekday Lunch Plan",
    description: null,
    duration_type: "weekly",
    duration_days: 7,
    included_meal_types: ["lunch"],
    allowed_food_formats: ["ready_to_eat"],
    available_weekdays: [0, 1, 2, 3, 4],
    daily_capacity: 40,
    max_subscribers: 100,
    price: "499.00",
    absence_credit_percentage: "80.00",
    cutoff_hours_before_meal: 4,
    is_published: true,
    valid_from: null,
    valid_until: null,
    is_active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const sampleMeals: Meal[] = [
  {
    id: 101,
    vendor_id: 5,
    name: "Mini Thali",
    description: null,
    meal_type: "lunch",
    food_format: "ready_to_eat",
    price: "100.00",
    calories: 600,
    protein_grams: "18.0",
    is_available: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

function makeSub(overrides: Partial<Subscription>): Subscription {
  return {
    id: 1,
    student_id: 1,
    vendor_id: 5,
    meal_plan_id: 10,
    renewed_from_subscription_id: null,
    selected_meal_types: ["lunch"],
    selected_weekdays: [0, 1, 2, 3, 4],
    preferred_food_format: "ready_to_eat",
    start_date: "2026-12-21",
    end_date: "2026-12-27",
    total_price: "499.00",
    status: "active",
    payment_status: "paid",
    paused_at: null,
    cancelled_at: null,
    expired_at: null,
    created_at: "2026-12-21T00:00:00Z",
    updated_at: "2026-12-21T00:00:00Z",
    ...overrides,
  };
}

const sampleSchedules: MealSchedule[] = [
  {
    id: 201,
    subscription_id: 1,
    student_id: 1,
    meal_id: 101,
    vendor_id: 5,
    scheduled_date: "2026-12-22",
    meal_type: "lunch",
    scheduled_datetime: "2026-12-22T13:00:00+05:30",
    cutoff_datetime: "2026-12-22T09:00:00+05:30",
    unit_price: "100.00",
    status: "scheduled",
    created_at: "2026-12-21T00:00:00Z",
    updated_at: "2026-12-21T00:00:00Z",
  },
  {
    id: 202,
    subscription_id: 2,
    student_id: 1,
    meal_id: 101,
    vendor_id: 5,
    scheduled_date: "2026-12-20",
    meal_type: "lunch",
    scheduled_datetime: "2026-12-20T13:00:00+05:30",
    cutoff_datetime: "2026-12-20T09:00:00+05:30",
    unit_price: "100.00",
    status: "collected",
    created_at: "2026-12-19T00:00:00Z",
    updated_at: "2026-12-20T13:30:00Z",
  },
];

function MockStudentAuthProvider({ children }: { children: ReactNode }) {
  return (
    <AuthContext.Provider
      value={{
        status: "authenticated",
        student: {
          id: 1,
          registration_number: "REG001",
          name: "Test Student",
          email: "student@campus.edu",
          department: "CSE",
          year_of_study: 3,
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

describe("Phase 3C Multi-Subscription Management & Lifecycle UI", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(subscriptionService, "listMealPlans").mockResolvedValue(
      samplePlans
    );
    vi.spyOn(mealService, "listMeals").mockResolvedValue(sampleMeals);
    vi.spyOn(mealService, "listVendors").mockResolvedValue(sampleVendors);
  });

  it("renders empty state when student has no subscriptions", async () => {
    vi.spyOn(subscriptionService, "listMySubscriptions").mockResolvedValue([]);
    vi.spyOn(subscriptionService, "listMySchedules").mockResolvedValue([]);

    render(
      <MockStudentAuthProvider>
        <SubscriptionContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("No meal subscriptions yet")).toBeInTheDocument();
    });
  });

  it("displays all subscription statuses with status-appropriate lifecycle actions and schedule filters", async () => {
    const subs: Subscription[] = [
      makeSub({ id: 1, status: "active" }),
      makeSub({
        id: 2,
        status: "paused",
        paused_at: "2026-12-21T08:00:00Z",
      }),
      makeSub({
        id: 3,
        status: "pending_payment",
        payment_status: "pending",
      }),
      makeSub({
        id: 4,
        status: "cancelled",
        cancelled_at: "2026-12-20T09:00:00Z",
      }),
      makeSub({
        id: 5,
        status: "expired",
        expired_at: "2026-12-19T10:00:00Z",
      }),
    ];

    vi.spyOn(subscriptionService, "listMySubscriptions").mockResolvedValue(
      subs
    );
    vi.spyOn(subscriptionService, "listMySchedules").mockResolvedValue(
      sampleSchedules
    );

    render(
      <MockStudentAuthProvider>
        <SubscriptionContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Your Subscriptions (5)")).toBeInTheDocument();
    });

    // Active (#1): Pause + Cancel
    expect(
      screen.getByRole("button", { name: "Pause subscription #1" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cancel subscription #1" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Resume subscription #1" })
    ).not.toBeInTheDocument();

    // Paused (#2): Resume + Cancel
    expect(
      screen.getByRole("button", { name: "Resume subscription #2" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Cancel subscription #2" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Pause subscription #2" })
    ).not.toBeInTheDocument();

    // Pending payment (#3): Cancel only
    expect(
      screen.getByRole("button", { name: "Cancel subscription #3" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Pause subscription #3" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Renew subscription #3" })
    ).not.toBeInTheDocument();

    // Cancelled (#4) and Expired (#5): Renew only
    expect(
      screen.getByRole("button", { name: "Renew subscription #4" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Renew subscription #5" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancel subscription #4" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Cancel subscription #5" })
    ).not.toBeInTheDocument();

    // Scheduled meals filters work across subscriptions
    expect(screen.getAllByText("Mini Thali")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "collected" }));
    expect(screen.getAllByText("Mini Thali")).toHaveLength(1);
    expect(screen.getByText("2026-12-20")).toBeInTheDocument();
  });

  it("pauses active subscription with confirmation, prevents duplicate submits, and refreshes subscriptions and schedules", async () => {
    const activeSub = makeSub({ id: 1, status: "active" });
    const pausedSub = makeSub({
      id: 1,
      status: "paused",
      paused_at: "2026-12-21T10:00:00Z",
    });

    const listSubsSpy = vi
      .spyOn(subscriptionService, "listMySubscriptions")
      .mockResolvedValueOnce([activeSub])
      .mockResolvedValueOnce([pausedSub]);
    const listSchedSpy = vi
      .spyOn(subscriptionService, "listMySchedules")
      .mockResolvedValue(sampleSchedules);

    let resolvePause!: (sub: Subscription) => void;
    const pauseSpy = vi
      .spyOn(subscriptionService, "pauseSubscription")
      .mockImplementation(
        () =>
          new Promise<Subscription>((resolve) => {
            resolvePause = resolve;
          })
      );

    render(
      <MockStudentAuthProvider>
        <SubscriptionContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Pause subscription #1" })
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Pause subscription #1" })
    );
    expect(screen.getByText("Pause Subscription #1")).toBeInTheDocument();

    const confirmBtn = screen.getByRole("button", { name: "Confirm Pause" });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(pauseSpy).toHaveBeenCalledWith(1, "student-jwt");

    resolvePause(pausedSub);

    await waitFor(() => {
      expect(listSubsSpy).toHaveBeenCalledTimes(2);
      expect(listSchedSpy).toHaveBeenCalledTimes(2);
      expect(
        screen.getByText(/Subscription #1 has been paused/i)
      ).toBeInTheDocument();
    });
  });

  it("displays conflict error on failed resume and refreshes subscriptions", async () => {
    const pausedSub = makeSub({
      id: 2,
      status: "paused",
      paused_at: "2026-12-21T08:00:00Z",
    });
    const listSubsSpy = vi
      .spyOn(subscriptionService, "listMySubscriptions")
      .mockResolvedValue([pausedSub]);
    vi.spyOn(subscriptionService, "listMySchedules").mockResolvedValue([]);
    vi.spyOn(subscriptionService, "resumeSubscription").mockRejectedValueOnce(
      new ApiError(
        409,
        "Cannot resume subscription #2: overlaps with active subscription #1."
      )
    );

    render(
      <MockStudentAuthProvider>
        <SubscriptionContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Resume subscription #2" })
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Resume subscription #2" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm Resume" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Cannot resume subscription #2: overlaps with active subscription #1."
        )
      ).toBeInTheDocument();
      expect(listSubsSpy).toHaveBeenCalledTimes(2);
    });
  });

  it("cancels a pending_payment subscription and refreshes data", async () => {
    const pendingSub = makeSub({
      id: 3,
      status: "pending_payment",
      payment_status: "pending",
    });
    const cancelledSub = makeSub({
      id: 3,
      status: "cancelled",
      payment_status: "pending",
      cancelled_at: "2026-12-21T11:00:00Z",
    });

    const listSubsSpy = vi
      .spyOn(subscriptionService, "listMySubscriptions")
      .mockResolvedValueOnce([pendingSub])
      .mockResolvedValueOnce([cancelledSub]);
    const listSchedSpy = vi
      .spyOn(subscriptionService, "listMySchedules")
      .mockResolvedValue([]);
    const cancelSpy = vi
      .spyOn(subscriptionService, "cancelSubscription")
      .mockResolvedValueOnce(cancelledSub);

    render(
      <MockStudentAuthProvider>
        <SubscriptionContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Cancel subscription #3" })
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Cancel subscription #3" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm Cancel" }));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith(3, "student-jwt");
      expect(listSubsSpy).toHaveBeenCalledTimes(2);
      expect(listSchedSpy).toHaveBeenCalledTimes(2);
      expect(
        screen.getByText(/Subscription #3 has been cancelled/i)
      ).toBeInTheDocument();
    });
  });

  it("opens renewal modal with prepopulated preferences, validates inputs, prevents duplicate submits, and refreshes after renewal", async () => {
    const expiredSub = makeSub({
      id: 5,
      status: "expired",
      start_date: "2026-12-01",
      end_date: "2026-12-07",
      selected_meal_types: ["lunch"],
      selected_weekdays: [0, 2, 4],
      preferred_food_format: "ready_to_eat",
      total_price: "499.00",
      expired_at: "2026-12-08T00:00:00Z",
    });
    const renewedSub = makeSub({
      id: 9,
      status: "active",
      renewed_from_subscription_id: 5,
      start_date: "2099-01-01",
      end_date: "2099-01-07",
      selected_meal_types: ["lunch"],
      selected_weekdays: [0, 2, 4],
      preferred_food_format: "ready_to_eat",
      total_price: "499.00",
    });

    const listSubsSpy = vi
      .spyOn(subscriptionService, "listMySubscriptions")
      .mockResolvedValueOnce([expiredSub])
      .mockResolvedValueOnce([renewedSub, expiredSub]);
    const listSchedSpy = vi
      .spyOn(subscriptionService, "listMySchedules")
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(sampleSchedules);

    let resolveRenew!: (sub: Subscription) => void;
    const renewSpy = vi
      .spyOn(subscriptionService, "renewSubscription")
      .mockImplementation(
        () =>
          new Promise<Subscription>((resolve) => {
            resolveRenew = resolve;
          })
      );

    render(
      <MockStudentAuthProvider>
        <SubscriptionContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Renew subscription #5" })
      ).toBeInTheDocument();
    });

    // Open and cancel modal -> no API call
    fireEvent.click(
      screen.getByRole("button", { name: "Renew subscription #5" })
    );
    expect(screen.getByText("Renew Subscription #5")).toBeInTheDocument();
    expect(
      screen.getByText(/Previous Dates: 2026-12-01 to 2026-12-07/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Historical Subscription Total: ₹499.00/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(renewSpy).not.toHaveBeenCalled();

    // Re-open modal -> test validation (0 weekdays rejected, early start date rejected)
    fireEvent.click(
      screen.getByRole("button", { name: "Renew subscription #5" })
    );
    const dateInput = screen.getByLabelText("New Start Date");
    fireEvent.change(dateInput, { target: { value: "2020-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm Renewal" }));
    await waitFor(() => {
      expect(
        screen.getByText(/Renewal start date cannot be earlier than/i)
      ).toBeInTheDocument();
    });
    expect(renewSpy).not.toHaveBeenCalled();

    // Valid future date + submit twice -> only 1 API call with require_payment: false
    fireEvent.change(dateInput, { target: { value: "2099-01-01" } });
    const confirmBtn = screen.getByRole("button", { name: "Confirm Renewal" });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    expect(renewSpy).toHaveBeenCalledTimes(1);
    expect(renewSpy).toHaveBeenCalledWith(
      5,
      {
        start_date: "2099-01-01",
        selected_meal_types: ["lunch"],
        selected_weekdays: [0, 2, 4],
        preferred_food_format: "ready_to_eat",
        require_payment: false,
      },
      "student-jwt"
    );

    resolveRenew(renewedSub);

    await waitFor(() => {
      expect(listSubsSpy).toHaveBeenCalledTimes(2);
      expect(listSchedSpy).toHaveBeenCalledTimes(2);
      expect(
        screen.getByText(/Subscription #9 created \(renewed from #5\)/i)
      ).toBeInTheDocument();
      expect(screen.getByText("Your Subscriptions (2)")).toBeInTheDocument();
      expect(screen.getByText(/· Renewed from #5/i)).toBeInTheDocument();
    });
  });

  it("handles 400, 403, 409, and network errors during renewal without closing modal", async () => {
    const cancelledSub = makeSub({
      id: 4,
      status: "cancelled",
      start_date: "2026-12-01",
      end_date: "2026-12-07",
      cancelled_at: "2026-12-03T00:00:00Z",
    });

    vi.spyOn(subscriptionService, "listMySubscriptions").mockResolvedValue([
      cancelledSub,
    ]);
    vi.spyOn(subscriptionService, "listMySchedules").mockResolvedValue([]);

    const renewSpy = vi
      .spyOn(subscriptionService, "renewSubscription")
      .mockRejectedValueOnce(new ApiError(400, "Invalid renewal dates."))
      .mockRejectedValueOnce(new ApiError(403, "Forbidden subscription."))
      .mockRejectedValueOnce(
        new ApiError(409, "Cannot renew: overlaps with active subscription.")
      )
      .mockRejectedValueOnce(new Error("Network down"));

    render(
      <MockStudentAuthProvider>
        <SubscriptionContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Renew subscription #4" })
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Renew subscription #4" })
    );
    const confirmBtn = screen.getByRole("button", { name: "Confirm Renewal" });

    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(screen.getByText("Invalid renewal dates.")).toBeInTheDocument();
    });

    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(screen.getByText("Forbidden subscription.")).toBeInTheDocument();
    });

    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(
        screen.getByText("Cannot renew: overlaps with active subscription.")
      ).toBeInTheDocument();
    });

    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(
        screen.getByText(/Network error while renewing subscription/i)
      ).toBeInTheDocument();
    });

    expect(renewSpy).toHaveBeenCalledTimes(4);
  });
});
