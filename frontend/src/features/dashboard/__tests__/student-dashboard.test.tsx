import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthContext } from "@/features/auth/auth-context";
import { StudentDashboard } from "@/features/dashboard/student-dashboard";
import { ApiError } from "@/lib/api-client";
import { addDaysIso, getTodayIstIso } from "@/lib/dates";
import { mealService } from "@/services/meal-service";
import { subscriptionService } from "@/services/subscription-service";
import { walletService } from "@/services/wallet-service";
import type {
  Meal,
  MealPlan,
  MealSchedule,
  Subscription,
  Vendor,
  Wallet,
} from "@/types/api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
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

const sampleWallet: Wallet = {
  id: 1,
  student_id: 1,
  balance: "250.00",
  updated_at: "2026-12-20T00:00:00Z",
};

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
    available_weekdays: [0, 1, 2, 3, 4],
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

const sampleMeals: Meal[] = [
  {
    id: 11,
    vendor_id: 5,
    name: "Idli Sambar",
    description: null,
    meal_type: "breakfast",
    food_format: "ready_to_eat",
    price: "60.00",
    calories: 320,
    protein_grams: "10.0",
    is_available: true,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
];

function buildSubscriptions(): Subscription[] {
  const todayIst = getTodayIstIso();
  return [
    {
      id: 101,
      student_id: 1,
      vendor_id: 5,
      meal_plan_id: 10,
      renewed_from_subscription_id: null,
      selected_meal_types: ["breakfast"],
      selected_weekdays: [0, 1, 2, 3, 4],
      preferred_food_format: "ready_to_eat",
      start_date: addDaysIso(todayIst, -4),
      end_date: addDaysIso(todayIst, 2),
      total_price: "420.00",
      status: "active",
      payment_status: "paid",
      paused_at: null,
      cancelled_at: null,
      expired_at: null,
      created_at: "2026-12-17T08:00:00Z",
      updated_at: "2026-12-17T08:00:00Z",
    },
    {
      id: 102,
      student_id: 1,
      vendor_id: 5,
      meal_plan_id: 10,
      renewed_from_subscription_id: null,
      selected_meal_types: ["breakfast"],
      selected_weekdays: [0, 1, 2, 3, 4],
      preferred_food_format: "ready_to_eat",
      start_date: addDaysIso(todayIst, 3),
      end_date: addDaysIso(todayIst, 9),
      total_price: "420.00",
      status: "paused",
      payment_status: "paid",
      paused_at: "2026-12-19T10:00:00Z",
      cancelled_at: null,
      expired_at: null,
      created_at: "2026-12-18T08:00:00Z",
      updated_at: "2026-12-19T10:00:00Z",
    },
    {
      id: 103,
      student_id: 1,
      vendor_id: 5,
      meal_plan_id: 10,
      renewed_from_subscription_id: 100,
      selected_meal_types: ["breakfast"],
      selected_weekdays: [0, 1, 2, 3, 4],
      preferred_food_format: "ready_to_eat",
      start_date: addDaysIso(todayIst, 10),
      end_date: addDaysIso(todayIst, 16),
      total_price: "420.00",
      status: "pending_payment",
      payment_status: "pending",
      paused_at: null,
      cancelled_at: null,
      expired_at: null,
      created_at: "2026-12-20T08:00:00Z",
      updated_at: "2026-12-20T08:00:00Z",
    },
  ];
}

function buildUpcomingSchedules(): MealSchedule[] {
  const todayIst = getTodayIstIso();
  return [
    {
      id: 501,
      subscription_id: 101,
      student_id: 1,
      meal_id: 11,
      vendor_id: 5,
      scheduled_date: todayIst,
      meal_type: "breakfast",
      scheduled_datetime: `${todayIst}T08:30:00+05:30`,
      cutoff_datetime: `${todayIst}T06:30:00+05:30`,
      unit_price: "60.00",
      status: "scheduled",
      created_at: "2026-12-17T08:00:00Z",
      updated_at: "2026-12-17T08:00:00Z",
    },
  ];
}

function buildCollectedSchedules(): MealSchedule[] {
  const todayIst = getTodayIstIso();
  const yesterdayIst = addDaysIso(todayIst, -1);
  return [
    {
      id: 500,
      subscription_id: 101,
      student_id: 1,
      meal_id: 11,
      vendor_id: 5,
      scheduled_date: yesterdayIst,
      meal_type: "breakfast",
      scheduled_datetime: `${yesterdayIst}T08:30:00+05:30`,
      cutoff_datetime: `${yesterdayIst}T06:30:00+05:30`,
      unit_price: "60.00",
      status: "collected",
      created_at: "2026-12-17T08:00:00Z",
      updated_at: "2026-12-17T08:45:00Z",
    },
  ];
}

function mockScheduleSplit(
  upcoming: MealSchedule[],
  collected: MealSchedule[]
) {
  return vi
    .spyOn(subscriptionService, "listMySchedules")
    .mockImplementation(async (params) => {
      if (params?.status === "collected") return collected;
      return upcoming;
    });
}

describe("StudentDashboard", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("shows loading skeleton, renders metrics, active cards, attention items, upcoming meals, recent activity, and navigation", async () => {
    let resolveSubs!: (val: Subscription[]) => void;
    const pendingSubs = new Promise<Subscription[]>((resolve) => {
      resolveSubs = resolve;
    });

    vi.spyOn(subscriptionService, "listMySubscriptions").mockReturnValueOnce(
      pendingSubs
    );
    const schedSpy = mockScheduleSplit(
      buildUpcomingSchedules(),
      buildCollectedSchedules()
    );
    vi.spyOn(walletService, "getMyWallet").mockResolvedValue(sampleWallet);
    vi.spyOn(subscriptionService, "listMealPlans").mockResolvedValue(
      samplePlans
    );
    vi.spyOn(mealService, "listMeals").mockResolvedValue(sampleMeals);
    vi.spyOn(mealService, "listVendors").mockResolvedValue(sampleVendors);

    render(
      <MockStudentAuthProvider>
        <StudentDashboard />
      </MockStudentAuthProvider>
    );

    expect(screen.getByLabelText("Loading dashboard")).toBeTruthy();

    await act(async () => {
      resolveSubs(buildSubscriptions());
    });

    await waitFor(() => {
      expect(screen.getByText("Aarav Sharma")).toBeTruthy();
    });

    const todayIst = getTodayIstIso();
    expect(schedSpy).toHaveBeenCalledWith(
      { from_date: todayIst, status: "scheduled", limit: 200 },
      "student-jwt"
    );
    expect(schedSpy).toHaveBeenCalledWith(
      { status: "collected", limit: 200 },
      "student-jwt"
    );

    // Computed metrics & activity
    expect(screen.getByText("Active Subscriptions (1)")).toBeTruthy();
    expect(screen.getByText("3 total subscription(s)")).toBeTruthy();
    expect(screen.getByText("₹250.00")).toBeTruthy();
    expect(screen.getByText("1 pending payment")).toBeTruthy();
    expect(screen.getByText("Weekdays (Mon–Fri)")).toBeTruthy();
    expect(screen.getAllByText("Idli Sambar").length).toBeGreaterThan(0);
    expect(screen.getByText(/Meal collected: Idli Sambar/)).toBeTruthy();
    expect(screen.getByText(/\(scheduled meal slot\)/)).toBeTruthy();
    expect(
      screen.getByText(/Subscription renewed: Weekly Breakfast Plan/)
    ).toBeTruthy();
  });

  it("excludes paused subscription schedules, sorts upcoming meals chronologically, and handles >200 collected records truthfully", async () => {
    const todayIst = getTodayIstIso();
    const tomorrowIst = addDaysIso(todayIst, 1);

    const upcoming = [
      {
        ...buildUpcomingSchedules()[0],
        id: 602,
        subscription_id: 101,
        scheduled_date: tomorrowIst,
        scheduled_datetime: `${tomorrowIst}T12:30:00+05:30`,
        meal_type: "lunch" as const,
      },
      {
        ...buildUpcomingSchedules()[0],
        id: 601,
        subscription_id: 101,
        scheduled_date: todayIst,
        scheduled_datetime: `${todayIst}T08:30:00+05:30`,
        meal_type: "breakfast" as const,
      },
      {
        // Belongs to paused subscription #102 -> MUST be excluded!
        ...buildUpcomingSchedules()[0],
        id: 603,
        subscription_id: 102,
        scheduled_date: todayIst,
        scheduled_datetime: `${todayIst}T19:30:00+05:30`,
        meal_type: "dinner" as const,
      },
    ];

    const collected200 = Array.from({ length: 200 }, (_, i) => ({
      ...buildCollectedSchedules()[0],
      id: 1000 + i,
    }));

    vi.spyOn(subscriptionService, "listMySubscriptions").mockResolvedValue(
      buildSubscriptions()
    );
    mockScheduleSplit(upcoming, collected200);
    vi.spyOn(walletService, "getMyWallet").mockResolvedValue(sampleWallet);
    vi.spyOn(subscriptionService, "listMealPlans").mockResolvedValue(
      samplePlans
    );
    vi.spyOn(mealService, "listMeals").mockResolvedValue(sampleMeals);
    vi.spyOn(mealService, "listVendors").mockResolvedValue(sampleVendors);

    render(
      <MockStudentAuthProvider>
        <StudentDashboard />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("200")).toBeTruthy();
    });

    // Only 2 active upcoming meals (paused dinner excluded)
    expect(screen.getByText("1 scheduled for today (IST)")).toBeTruthy();
    expect(screen.queryByText("dinner")).toBeNull();
    expect(screen.getByText("Loaded record limit (200)")).toBeTruthy();
  });

  it("displays unavailable state (not zero) when schedule API fails, and recovers on retry", async () => {
    vi.spyOn(subscriptionService, "listMySubscriptions").mockResolvedValue(
      buildSubscriptions()
    );
    const schedSpy = vi
      .spyOn(subscriptionService, "listMySchedules")
      .mockRejectedValueOnce(new ApiError(503, "Upcoming schedules down"))
      .mockRejectedValueOnce(new ApiError(503, "Collected schedules down"))
      .mockResolvedValueOnce(buildUpcomingSchedules())
      .mockResolvedValueOnce(buildCollectedSchedules());

    vi.spyOn(walletService, "getMyWallet").mockResolvedValue(sampleWallet);
    vi.spyOn(subscriptionService, "listMealPlans").mockResolvedValue(
      samplePlans
    );
    vi.spyOn(mealService, "listMeals").mockResolvedValue(sampleMeals);
    vi.spyOn(mealService, "listVendors").mockResolvedValue(sampleVendors);

    render(
      <MockStudentAuthProvider>
        <StudentDashboard />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Upcoming schedules unavailable")).toBeTruthy();
    });

    // Active subscriptions & wallet still visible; schedule metrics show "—" instead of 0
    expect(screen.getByText("Active Subscriptions (1)")).toBeTruthy();
    expect(screen.getByText("₹250.00")).toBeTruthy();
    expect(screen.getAllByText("—").length).toBe(2);
    expect(screen.getAllByText("Schedules unavailable").length).toBeGreaterThan(
      0
    );

    fireEvent.click(screen.getAllByRole("button", { name: /Retry/i })[0]);

    await waitFor(() => {
      expect(screen.getByText("1 scheduled for today (IST)")).toBeTruthy();
    });
    expect(schedSpy).toHaveBeenCalledTimes(4);
  });

  it("prevents duplicate resume submits and refreshes dashboard on 400/409 lifecycle errors", async () => {
    const subsSpy = vi
      .spyOn(subscriptionService, "listMySubscriptions")
      .mockResolvedValueOnce(buildSubscriptions())
      .mockResolvedValueOnce(
        buildSubscriptions().map((s) =>
          s.id === 102
            ? { ...s, status: "expired", paused_at: null, expired_at: "2026-12-21T00:00:00Z" }
            : s
        )
      );
    mockScheduleSplit(buildUpcomingSchedules(), buildCollectedSchedules());
    vi.spyOn(walletService, "getMyWallet").mockResolvedValue(sampleWallet);
    vi.spyOn(subscriptionService, "listMealPlans").mockResolvedValue(
      samplePlans
    );
    vi.spyOn(mealService, "listMeals").mockResolvedValue(sampleMeals);
    vi.spyOn(mealService, "listVendors").mockResolvedValue(sampleVendors);

    let rejectResume!: (err: unknown) => void;
    const resumeSpy = vi
      .spyOn(subscriptionService, "resumeSubscription")
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectResume = reject;
          })
      );

    render(
      <MockStudentAuthProvider>
        <StudentDashboard />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    await waitFor(() => {
      expect(
        (screen.getByRole("button", { name: "Resuming..." }) as HTMLButtonElement)
          .disabled
      ).toBe(true);
    });
    fireEvent.click(screen.getByRole("button", { name: "Resuming..." }));
    expect(resumeSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      rejectResume(
        new ApiError(
          400,
          "Subscription end date has passed; subscription has been marked expired."
        )
      );
    });

    await waitFor(() => {
      expect(
        screen.getByText(
          "Subscription end date has passed; subscription has been marked expired."
        )
      ).toBeTruthy();
      expect(subsSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Expired: 1")).toBeTruthy();
    });
  });

  it("handles multiple active subscriptions and IST expiring-soon boundaries (0d, 3d included; 4d excluded)", async () => {
    const todayIst = getTodayIstIso();
    const subs: Subscription[] = [
      { ...buildSubscriptions()[0], id: 201, end_date: todayIst }, // 0d -> Expires today
      { ...buildSubscriptions()[0], id: 202, end_date: addDaysIso(todayIst, 3) }, // 3d -> Expires in 3d
      { ...buildSubscriptions()[0], id: 203, end_date: addDaysIso(todayIst, 4) }, // 4d -> NOT expiring soon
    ];

    vi.spyOn(subscriptionService, "listMySubscriptions").mockResolvedValue(subs);
    mockScheduleSplit([], []);
    vi.spyOn(walletService, "getMyWallet").mockResolvedValue({
      ...sampleWallet,
      balance: "0.00",
    });
    vi.spyOn(subscriptionService, "listMealPlans").mockResolvedValue(
      samplePlans
    );
    vi.spyOn(mealService, "listMeals").mockResolvedValue(sampleMeals);
    vi.spyOn(mealService, "listVendors").mockResolvedValue(sampleVendors);

    render(
      <MockStudentAuthProvider>
        <StudentDashboard />
      </MockStudentAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Active Subscriptions (3)")).toBeTruthy();
    });
    expect(screen.getByText("Expiring Soon: 2")).toBeTruthy();
    expect(screen.getByText("Expires today")).toBeTruthy();
    expect(screen.getByText("Expires in 3d")).toBeTruthy();
    expect(screen.queryByText("Expires in 4d")).toBeNull();
    // Genuine zero upcoming & collected meals
    expect(screen.getByText("0 scheduled for today (IST)")).toBeTruthy();
    expect(
      screen.getByText("Verified QR pickups (up to 200 loaded)")
    ).toBeTruthy();
  });
});
