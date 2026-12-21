import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthContext } from "@/features/auth/auth-context";
import { CustomerCalendar } from "@/features/calendar/customer-calendar";
import { ApiError } from "@/lib/api-client";
import { getMonthGridInfo, getWeekDates } from "@/lib/calendar";
import { getTodayIstIso } from "@/lib/dates";
import { subscriptionService } from "@/services/subscription-service";
import type { MealSchedule, Subscription } from "@/types/api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/calendar",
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

const sampleSubscriptions: Subscription[] = [
  {
    id: 101,
    student_id: 1,
    vendor_id: 5,
    meal_plan_id: 10,
    renewed_from_subscription_id: null,
    selected_meal_types: ["breakfast", "lunch"],
    selected_weekdays: [0, 1, 2, 3, 4],
    preferred_food_format: "ready_to_eat",
    start_date: "2026-12-01",
    end_date: "2026-12-31",
    total_price: "1200.00",
    status: "active",
    payment_status: "paid",
    paused_at: null,
    cancelled_at: null,
    expired_at: null,
    created_at: "2026-12-01T08:00:00Z",
    updated_at: "2026-12-01T08:00:00Z",
  },
  {
    id: 102,
    student_id: 1,
    vendor_id: 5,
    meal_plan_id: 11,
    renewed_from_subscription_id: null,
    selected_meal_types: ["dinner"],
    selected_weekdays: [0, 1, 2, 3, 4],
    preferred_food_format: "ready_to_cook",
    start_date: "2026-12-01",
    end_date: "2026-12-31",
    total_price: "900.00",
    status: "paused",
    payment_status: "paid",
    paused_at: "2026-12-10T08:00:00Z",
    cancelled_at: null,
    expired_at: null,
    created_at: "2026-12-01T08:00:00Z",
    updated_at: "2026-12-10T08:00:00Z",
  },
];

function makeSchedule(overrides: Partial<MealSchedule>): MealSchedule {
  const todayIst = getTodayIstIso();
  return {
    id: 1,
    subscription_id: 101,
    student_id: 1,
    meal_id: 11,
    vendor_id: 5,
    scheduled_date: todayIst,
    meal_type: "breakfast",
    scheduled_datetime: `${todayIst}T08:00:00+05:30`,
    cutoff_datetime: `${todayIst}T06:00:00+05:30`,
    unit_price: "60.00",
    status: "scheduled",
    meal_name: "Idli Sambar",
    food_format: "ready_to_eat",
    vendor_name: "Campus Kitchen",
    meal_plan_id: 10,
    meal_plan_name: "Monthly Breakfast Plan",
    subscription_status: "active",
    created_at: "2026-12-01T08:00:00Z",
    updated_at: "2026-12-01T08:00:00Z",
    ...overrides,
  };
}

describe("CustomerCalendar", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(subscriptionService, "listMySubscriptions").mockResolvedValue(
      sampleSubscriptions
    );
  });

  it("shows loading state, renders monthly grid, opens meal details with paused subscription notice, and switches Week/Day views", async () => {
    const todayIst = getTodayIstIso();
    const monthGrid = getMonthGridInfo(todayIst);
    const weekDates = getWeekDates(todayIst);

    const schedules = [
      makeSchedule({
        id: 1,
        scheduled_date: todayIst,
        meal_name: "Idli Sambar",
        meal_type: "breakfast",
        status: "scheduled",
        subscription_status: "active",
      }),
      makeSchedule({
        id: 2,
        subscription_id: 102,
        scheduled_date: todayIst,
        meal_name: "Chapati Paneer",
        meal_type: "dinner",
        food_format: "ready_to_cook",
        status: "scheduled",
        subscription_status: "paused",
        meal_plan_name: "Paused Dinner Plan",
      }),
    ];

    let resolveFirst!: (val: MealSchedule[]) => void;
    const schedSpy = vi
      .spyOn(subscriptionService, "listMySchedules")
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        })
      )
      .mockResolvedValue(schedules);

    render(
      <MockStudentAuthProvider>
        <CustomerCalendar />
      </MockStudentAuthProvider>
    );

    expect(screen.getByText("Loading meal calendar...")).toBeTruthy();

    await act(async () => {
      resolveFirst(schedules);
    });

    await waitFor(() => {
      expect(screen.getAllByText("Idli Sambar").length).toBeGreaterThan(0);
    });

    expect(schedSpy).toHaveBeenCalledWith(
      {
        from_date: monthGrid.gridStartIso,
        to_date: monthGrid.gridEndIso,
        subscription_id: undefined,
        status: undefined,
        sort_order: "asc",
        skip: 0,
        limit: 200,
      },
      "student-jwt"
    );

    // Click paused meal card -> modal opens showing both Schedule: scheduled & Subscription: paused
    // and stays in Month view (does NOT trigger day navigation)
    fireEvent.click(screen.getAllByText("Chapati Paneer")[0]);
    expect(screen.getByText("Schedule: scheduled")).toBeTruthy();
    expect(screen.getByText("Subscription: paused")).toBeTruthy();
    expect(screen.getByText(/parent subscription is currently paused/)).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Month" }).getAttribute("aria-pressed")
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    // Verify zero nested interactive elements in MonthCalendarView
    const dayButton = screen.getByRole("button", {
      name: `View ${todayIst}, 2 scheduled meal(s)`,
    });
    expect(dayButton.querySelector("button, [role='button']")).toBeNull();

    // Clicking the day button navigates to Day view
    fireEvent.click(dayButton);
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Day" }).getAttribute("aria-pressed")
      ).toBe("true");
    });

    // Switch back to Month view before Week/Day assertions
    fireEvent.click(screen.getByRole("button", { name: "Month" }));

    // Switch to Week view
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    await waitFor(() => {
      expect(schedSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          from_date: weekDates[0],
          to_date: weekDates[6],
        }),
        "student-jwt"
      );
    });

    // Switch to Day view
    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    await waitFor(() => {
      expect(schedSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          from_date: todayIst,
          to_date: todayIst,
        }),
        "student-jwt"
      );
    });
  });

  it("paginates across >200 records without duplicates and handles pagination API failure with retry", async () => {
    const todayIst = getTodayIstIso();
    const page1 = Array.from({ length: 200 }, (_, idx) =>
      makeSchedule({
        id: idx + 1,
        scheduled_date: todayIst,
        meal_name: `Meal ${idx + 1}`,
      })
    );
    const page2 = [
      // Duplicate id=200 + 2 new items
      makeSchedule({ id: 200, scheduled_date: todayIst, meal_name: "Meal 200" }),
      makeSchedule({ id: 201, scheduled_date: todayIst, meal_name: "Meal 201" }),
      makeSchedule({ id: 202, scheduled_date: todayIst, meal_name: "Meal 202" }),
    ];

    const schedSpy = vi
      .spyOn(subscriptionService, "listMySchedules")
      .mockResolvedValueOnce(page1)
      .mockResolvedValueOnce(page2)
      // Retry sequence on page 2 failure
      .mockResolvedValueOnce(page1)
      .mockRejectedValueOnce(new ApiError(503, "Page 2 failed"))
      .mockResolvedValueOnce(page1)
      .mockResolvedValueOnce(page2);

    render(
      <MockStudentAuthProvider>
        <CustomerCalendar />
      </MockStudentAuthProvider>
    );

    // Switch to Day view? First wait for initial 2-page Month fetch to finish
    await waitFor(() => {
      expect(schedSpy).toHaveBeenCalledTimes(2);
    });
    expect(schedSpy).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ skip: 200, limit: 200 }),
      "student-jwt"
    );
    expect(screen.getAllByText("202 meals").length).toBeGreaterThan(0);

    // Trigger next period -> page 2 fails -> ErrorState shown -> Retry succeeds
    fireEvent.click(screen.getByRole("button", { name: "Next period" }));
    await waitFor(() => {
      expect(screen.getByText("Could not load meal calendar")).toBeTruthy();
      expect(screen.getByText("Page 2 failed")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Try Again/i }));
    await waitFor(() => {
      expect(screen.queryByText("Could not load meal calendar")).toBeNull();
    });
  });

  it("applies subscription, meal type (client-side), and status filters, resets filters, and ignores stale responses", async () => {
    const todayIst = getTodayIstIso();
    const initialSchedules = [
      makeSchedule({
        id: 1,
        scheduled_date: todayIst,
        meal_name: "Idli Sambar",
        meal_type: "breakfast",
        status: "scheduled",
      }),
      makeSchedule({
        id: 2,
        scheduled_date: todayIst,
        meal_name: "Veg Biryani",
        meal_type: "lunch",
        status: "collected",
      }),
    ];

    let resolveStale!: (val: MealSchedule[]) => void;
    const schedSpy = vi
      .spyOn(subscriptionService, "listMySchedules")
      .mockResolvedValueOnce(initialSchedules)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStale = resolve;
          })
      )
      .mockResolvedValueOnce([initialSchedules[1]]);

    render(
      <MockStudentAuthProvider>
        <CustomerCalendar />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText("Idli Sambar").length).toBeGreaterThan(0);
    });

    // Meal type filter filters client-side WITHOUT making a new API call
    fireEvent.change(screen.getByLabelText("Meal Type"), {
      target: { value: "lunch" },
    });
    expect(screen.queryByText("Idli Sambar")).toBeNull();
    expect(screen.getAllByText("Veg Biryani").length).toBeGreaterThan(0);
    expect(schedSpy).toHaveBeenCalledTimes(1);

    // Rapidly change Subscription filter then Status filter -> stale response ignored
    fireEvent.change(screen.getByLabelText("Subscription"), {
      target: { value: "101" },
    });
    fireEvent.change(screen.getByLabelText("Schedule Status"), {
      target: { value: "collected" },
    });

    await waitFor(() => {
      expect(schedSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ subscription_id: 101, status: "collected" }),
        "student-jwt"
      );
    });

    // Resolve the stale request with "Stale Meal" -> must NOT overwrite current data
    await act(async () => {
      resolveStale([
        makeSchedule({
          id: 999,
          scheduled_date: todayIst,
          meal_name: "Stale Meal",
          meal_type: "lunch",
        }),
      ]);
    });
    expect(screen.queryByText("Stale Meal")).toBeNull();

    // Reset Filters
    fireEvent.click(screen.getByRole("button", { name: /Reset Filters/i }));
    await waitFor(() => {
      expect(schedSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ subscription_id: undefined, status: undefined }),
        "student-jwt"
      );
    });
  });

  it("renders empty state when no meals exist in the selected period", async () => {
    vi.spyOn(subscriptionService, "listMySchedules").mockResolvedValue([]);

    render(
      <MockStudentAuthProvider>
        <CustomerCalendar />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText("No scheduled meals in this period")
      ).toBeTruthy();
    });
  });
});
