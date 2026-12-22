import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MealPlanDetailContent } from "@/app/plans/[id]/page";
import { MealPlansContent } from "@/app/plans/page";
import { AuthContext } from "@/features/auth/auth-context";
import { ApiError } from "@/lib/api-client";
import { mealService } from "@/services/meal-service";
import { subscriptionService } from "@/services/subscription-service";
import type { Meal, MealPlan, Subscription, Vendor } from "@/types/api";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
  useParams: () => ({ id: "10" }),
  usePathname: () => "/plans",
}));

vi.mock("@/components/layout", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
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
  {
    id: 9,
    name: "Other Vendor",
    contact_person: "Other",
    email: "other@campus.edu",
    phone: "8888888888",
    food_category: "North Indian",
    is_active: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

const samplePlan: MealPlan = {
  id: 10,
  vendor_id: 5,
  name: "Weekday Lunch Plan",
  description: "Monday to Friday campus lunch",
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
  valid_from: "2026-12-01",
  valid_until: "2026-12-31",
  is_active: true,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
};

const sampleMeals: Meal[] = [
  {
    id: 101,
    vendor_id: 5,
    name: "Vendor 5 Thali",
    description: null,
    meal_type: "lunch",
    food_format: "ready_to_eat",
    price: "100.00",
    calories: 650,
    protein_grams: "20.0",
    is_available: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
  {
    id: 102,
    vendor_id: 9,
    name: "Unrelated Vendor Meal",
    description: null,
    meal_type: "lunch",
    food_format: "ready_to_eat",
    price: "120.00",
    calories: 700,
    protein_grams: "22.0",
    is_available: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

function MockStudentAuthProvider({ children }: { children: ReactNode }) {
  return (
    <AuthContext.Provider
      value={{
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
        status: "authenticated",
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

describe("Phase 3B Meal Plans Discovery & Subscription Creation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPush.mockReset();
  });

  it("supports daily duration filter, shows vendor/weekdays/capacity, and hides unpublished plans", async () => {
    const listPlansSpy = vi
      .spyOn(subscriptionService, "listMealPlans")
      .mockResolvedValueOnce([
        samplePlan,
        {
          ...samplePlan,
          id: 11,
          name: "Hidden Draft Plan",
          is_published: false,
        },
      ]);
    vi.spyOn(mealService, "listVendors").mockResolvedValue(sampleVendors);

    render(<MealPlansContent />);

    await waitFor(() => {
      expect(screen.getByText("Weekday Lunch Plan")).toBeInTheDocument();
    });
    expect(screen.queryByText("Hidden Draft Plan")).not.toBeInTheDocument();
    expect(screen.getByText("Campus Kitchen")).toBeInTheDocument();
    expect(screen.getByText("Weekdays (Mon–Fri)")).toBeInTheDocument();
    expect(screen.getByText("Cap: 40/slot/day")).toBeInTheDocument();
    expect(screen.getByText("Max 100 subscribers")).toBeInTheDocument();

    const dailyPlan: MealPlan = {
      ...samplePlan,
      id: 12,
      name: "Daily Breakfast Pass",
      duration_type: "daily",
      duration_days: 1,
      available_weekdays: [0, 1, 2, 3, 4, 5, 6],
    };
    listPlansSpy.mockResolvedValueOnce([dailyPlan]);

    fireEvent.click(screen.getByRole("button", { name: "daily" }));

    await waitFor(() => {
      expect(listPlansSpy).toHaveBeenLastCalledWith({
        is_active: true,
        duration_type: "daily",
      });
      expect(screen.getByText("Daily Breakfast Pass")).toBeInTheDocument();
    });
  });

  it("shows error state when loading plans fails", async () => {
    vi.spyOn(subscriptionService, "listMealPlans").mockRejectedValueOnce(
      new ApiError(500, "Failed to fetch meal plans")
    );
    vi.spyOn(mealService, "listVendors").mockResolvedValue([]);

    render(<MealPlansContent />);

    await waitFor(() => {
      expect(
        screen.getByText("Failed to fetch meal plans")
      ).toBeInTheDocument();
    });
  });

  it("restricts weekday selection to plan availability, filters vendor catalog preview, and validates dates/weekdays", async () => {
    vi.spyOn(subscriptionService, "getMealPlan").mockResolvedValue(samplePlan);
    vi.spyOn(mealService, "listMeals").mockResolvedValue(sampleMeals);
    vi.spyOn(mealService, "listVendors").mockResolvedValue(sampleVendors);
    const createSpy = vi.spyOn(subscriptionService, "createSubscription");

    render(
      <MockStudentAuthProvider>
        <MealPlanDetailContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Weekday Lunch Plan")).toBeInTheDocument();
    });

    expect(screen.getByText("Vendor 5 Thali")).toBeInTheDocument();
    expect(screen.queryByText("Unrelated Vendor Meal")).not.toBeInTheDocument();
    expect(
      screen.getByText(/Plan Validity: 2026-12-01 to 2026-12-31/i)
    ).toBeInTheDocument();

    // Saturday (5) & Sunday (6) are disabled because available_weekdays is [0,1,2,3,4]
    expect(screen.getByRole("button", { name: "Saturday" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sunday" })).toBeDisabled();

    // Deselect all 5 weekdays -> validation error on submit
    for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) {
      fireEvent.click(screen.getByRole("button", { name: day }));
    }
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm Subscription" })
    );

    await waitFor(() => {
      expect(
        screen.getByText("Select at least one available weekday to subscribe.")
      ).toBeInTheDocument();
    });
    expect(createSpy).not.toHaveBeenCalled();

    // Re-select Monday (0) and Wednesday (2), but set out-of-range start date
    fireEvent.click(screen.getByRole("button", { name: "Monday" }));
    fireEvent.click(screen.getByRole("button", { name: "Wednesday" }));
    const dateInput = screen.getByLabelText("Start Date");
    fireEvent.change(dateInput, { target: { value: "2027-01-15" } });
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm Subscription" })
    );

    await waitFor(() => {
      expect(
        screen.getByText("Start date cannot be later than 2026-12-31.")
      ).toBeInTheDocument();
    });
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("sends selected_weekdays and handles active vs pending_payment and service errors", async () => {
    vi.spyOn(subscriptionService, "getMealPlan").mockResolvedValue(samplePlan);
    vi.spyOn(mealService, "listMeals").mockResolvedValue(sampleMeals);
    vi.spyOn(mealService, "listVendors").mockResolvedValue(sampleVendors);

    const pendingSub: Subscription = {
      id: 77,
      student_id: 1,
      vendor_id: 5,
      meal_plan_id: 10,
      renewed_from_subscription_id: null,
      selected_meal_types: ["lunch"],
      selected_weekdays: [0, 2, 4],
      preferred_food_format: "ready_to_eat",
      start_date: "2026-12-21",
      end_date: "2026-12-27",
      total_price: "499.00",
      status: "pending_payment",
      payment_status: "pending",
      paused_at: null,
      cancelled_at: null,
      expired_at: null,
      created_at: "2026-12-21T00:00:00Z",
      updated_at: "2026-12-21T00:00:00Z",
    };

    const createSpy = vi
      .spyOn(subscriptionService, "createSubscription")
      .mockRejectedValueOnce(
        new ApiError(409, "Overlapping active subscription exists.")
      )
      .mockResolvedValueOnce(pendingSub);

    const { unmount } = render(
      <MockStudentAuthProvider>
        <MealPlanDetailContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Weekday Lunch Plan")).toBeInTheDocument();
    });

    // Deselect Tuesday (1) and Thursday (3) -> leaves [0, 2, 4]
    fireEvent.click(screen.getByRole("button", { name: "Tuesday" }));
    fireEvent.click(screen.getByRole("button", { name: "Thursday" }));

    const dateInput = screen.getByLabelText("Start Date");
    fireEvent.change(dateInput, { target: { value: "2026-12-21" } });

    // First submit -> 409 service error
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm Subscription" })
    );
    await waitFor(() => {
      expect(
        screen.getByText("Overlapping active subscription exists.")
      ).toBeInTheDocument();
    });
    expect(mockPush).not.toHaveBeenCalled();

    // Second submit -> pending_payment response redirects to /payments
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm Subscription" })
    );
    await waitFor(() => {
      expect(createSpy).toHaveBeenLastCalledWith(
        {
          meal_plan_id: 10,
          selected_meal_types: ["lunch"],
          selected_weekdays: [0, 2, 4],
          preferred_food_format: "ready_to_eat",
          start_date: "2026-12-21",
        },
        "student-jwt"
      );
      expect(mockPush).toHaveBeenCalledWith("/payments");
    });
    expect(
      screen.queryByText("Subscription Activated")
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Payment Pending — Subscription Not Yet Active")
    ).not.toBeInTheDocument();

    unmount();
    mockPush.mockReset();

    // Active response
    createSpy.mockResolvedValueOnce({
      ...pendingSub,
      status: "active",
      payment_status: "paid",
    });

    render(
      <MockStudentAuthProvider>
        <MealPlanDetailContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Weekday Lunch Plan")).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText("Start Date"), {
      target: { value: "2026-12-21" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm Subscription" })
    );

    await waitFor(() => {
      expect(screen.getByText("Subscription Activated")).toBeInTheDocument();
    });
    expect(mockPush).not.toHaveBeenCalled();

    unmount();
    mockPush.mockReset();

    // Require demo payment checked -> sends require_payment: true and redirects to /payments
    createSpy.mockResolvedValueOnce(pendingSub);
    render(
      <MockStudentAuthProvider>
        <MealPlanDetailContent />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Weekday Lunch Plan")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Start Date"), {
      target: { value: "2026-12-21" },
    });
    fireEvent.click(
      screen.getByLabelText(/Require demo payment before activation/i)
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Confirm Subscription" })
    );

    await waitFor(() => {
      expect(createSpy).toHaveBeenLastCalledWith(
        {
          meal_plan_id: 10,
          selected_meal_types: ["lunch"],
          selected_weekdays: [0, 1, 2, 3, 4],
          preferred_food_format: "ready_to_eat",
          start_date: "2026-12-21",
          require_payment: true,
        },
        "student-jwt"
      );
      expect(mockPush).toHaveBeenCalledWith("/payments");
    });
  });
});
