import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VendorCustomersContent } from "@/app/vendor/customers/page";
import { VendorShell } from "@/components/vendor/vendor-shell";
import { VendorAuthContext } from "@/features/vendor-auth/vendor-auth-context";
import { ApiError } from "@/lib/api-client";
import { vendorService } from "@/services/vendor-service";
import type {
  MealPlan,
  VendorCustomerDirectoryItem,
  VendorCustomerDirectoryResponse,
} from "@/types/api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/vendor/customers",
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
  {
    id: 99,
    vendor_id: 999,
    name: "Other Vendor Plan",
    description: null,
    duration_type: "weekly",
    duration_days: 7,
    included_meal_types: ["lunch"],
    allowed_food_formats: ["ready_to_eat"],
    available_weekdays: [0, 1, 2, 3, 4],
    daily_capacity: null,
    max_subscribers: null,
    price: "500.00",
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

const sampleCustomers: VendorCustomerDirectoryItem[] = [
  {
    student_id: 1,
    student_name: "Aarav Sharma",
    registration_number: "23BCE1001",
    department: "CSE",
    year_of_study: 2,
    is_student_active: true,
    total_subscriptions_count: 2,
    active_subscriptions_count: 1,
    latest_subscription_id: 101,
    latest_meal_plan_id: 10,
    current_plan_name: "Weekly Breakfast Plan",
    subscription_status: "active",
    start_date: "2026-12-15",
    end_date: "2026-12-23",
    days_until_expiry: 2,
    collected_count: 4,
    scheduled_count: 3,
    open_follow_up_notes_count: 1,
    latest_note_at: "2026-12-20T10:00:00Z",
  },
  {
    student_id: 2,
    student_name: "Bhavna Iyer",
    registration_number: "23BCE1002",
    department: "ECE",
    year_of_study: 3,
    is_student_active: true,
    total_subscriptions_count: 1,
    active_subscriptions_count: 0,
    latest_subscription_id: 102,
    latest_meal_plan_id: 10,
    current_plan_name: "Weekly Breakfast Plan",
    subscription_status: "paused",
    start_date: "2026-12-10",
    end_date: "2026-12-25",
    days_until_expiry: null,
    collected_count: 2,
    scheduled_count: 0,
    open_follow_up_notes_count: 0,
    latest_note_at: null,
  },
];

function makeResponse(
  items: VendorCustomerDirectoryItem[],
  total = items.length,
  skip = 0,
  limit = 20
): VendorCustomerDirectoryResponse {
  return { items, total, skip, limit };
}

describe("Vendor Subscriber Directory", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(vendorService, "listVendorMealPlans").mockResolvedValue(samplePlans);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows initial loading state without misleading zero subscriber count, then renders customers", async () => {
    let resolvePromise!: (value: VendorCustomerDirectoryResponse) => void;
    const pending = new Promise<VendorCustomerDirectoryResponse>((resolve) => {
      resolvePromise = resolve;
    });
    vi.spyOn(vendorService, "getCustomers").mockReturnValueOnce(pending);

    render(
      <MockVendorAuthProvider>
        <VendorCustomersContent />
      </MockVendorAuthProvider>
    );

    expect(screen.getByText("Loading subscriber directory...")).toBeTruthy();
    expect(screen.queryByText("0 subscribers")).toBeNull();

    await act(async () => {
      resolvePromise(makeResponse(sampleCustomers, 2));
    });

    await waitFor(() => {
      expect(screen.getByText("2 subscribers")).toBeTruthy();
    });
    expect(screen.getAllByText("Aarav Sharma").length).toBeGreaterThan(0);
    expect(screen.getAllByText("23BCE1001").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Expires in 2d").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1 open").length).toBeGreaterThan(0);

    // View Customer action links to /vendor/customers/[student_id]
    const viewLinks = screen.getAllByRole("link", { name: "View Customer" });
    expect(viewLinks.length).toBeGreaterThan(0);
    const hrefs = viewLinks.map((el) => el.getAttribute("href"));
    expect(hrefs).toContain("/vendor/customers/1");
    expect(hrefs).toContain("/vendor/customers/2");

    // No email or password leakage anywhere in DOM
    expect(screen.queryByText(/@/)).toBeNull();
    // Only vendor's own meal plan appears in filter dropdown
    expect(screen.getByRole("option", { name: "Weekly Breakfast Plan" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Other Vendor Plan" })).toBeNull();
  });

  it("debounces search input and avoids unnecessary requests during rapid typing, plus supports clear search", async () => {
    const getCustomersSpy = vi
      .spyOn(vendorService, "getCustomers")
      .mockResolvedValue(makeResponse(sampleCustomers, 2));

    render(
      <MockVendorAuthProvider>
        <VendorCustomersContent />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(getCustomersSpy).toHaveBeenCalledTimes(1);
    });

    vi.useFakeTimers();
    const searchInput = screen.getByLabelText("Search Name or Reg No");

    fireEvent.change(searchInput, { target: { value: "A" } });
    fireEvent.change(searchInput, { target: { value: "Aa" } });
    fireEvent.change(searchInput, { target: { value: "Aarav" } });

    // Still 1 call before 300ms debounce expires
    expect(getCustomersSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(getCustomersSpy).toHaveBeenCalledTimes(2);
    expect(getCustomersSpy).toHaveBeenLastCalledWith(
      "vendor-jwt",
      expect.objectContaining({ search: "Aarav", skip: 0, limit: 20 })
    );

    vi.useRealTimers();

    // Clear search resets search immediately
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await waitFor(() => {
      expect(getCustomersSpy).toHaveBeenLastCalledWith(
        "vendor-jwt",
        expect.objectContaining({ search: undefined, skip: 0 })
      );
    });
  });

  it("supports combined segment, status, meal plan, and sort filters and resets pagination", async () => {
    const getCustomersSpy = vi
      .spyOn(vendorService, "getCustomers")
      .mockResolvedValue(makeResponse(sampleCustomers, 45));

    render(
      <MockVendorAuthProvider>
        <VendorCustomersContent />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Page 1 of 3/)).toBeTruthy();
    });

    // Go to page 2
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    await waitFor(() => {
      expect(getCustomersSpy).toHaveBeenLastCalledWith(
        "vendor-jwt",
        expect.objectContaining({ skip: 20, limit: 20 })
      );
    });

    // Apply segment + status + meal_plan + sort_by -> resets skip to 0
    fireEvent.change(screen.getByLabelText("Segment"), {
      target: { value: "expiring_soon" },
    });
    fireEvent.change(screen.getByLabelText("Primary Status"), {
      target: { value: "active" },
    });
    fireEvent.change(screen.getByLabelText("Meal Plan"), {
      target: { value: "10" },
    });
    fireEvent.change(screen.getByLabelText("Sort By"), {
      target: { value: "collections" },
    });

    await waitFor(() => {
      expect(getCustomersSpy).toHaveBeenLastCalledWith(
        "vendor-jwt",
        expect.objectContaining({
          segment: "expiring_soon",
          status: "active",
          meal_plan_id: 10,
          sort_by: "collections",
          skip: 0,
          limit: 20,
        })
      );
    });

    expect(screen.getByLabelText("Active filters")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Clear All Filters/i }));
    await waitFor(() => {
      expect(getCustomersSpy).toHaveBeenLastCalledWith(
        "vendor-jwt",
        expect.objectContaining({
          segment: "all",
          status: undefined,
          meal_plan_id: undefined,
          sort_by: "urgency",
          skip: 0,
        })
      );
    });
  });

  it("renders empty directory, no-results state, and API error retry without stale data", async () => {
    const getCustomersSpy = vi
      .spyOn(vendorService, "getCustomers")
      .mockResolvedValueOnce(makeResponse([], 0));

    render(
      <MockVendorAuthProvider>
        <VendorCustomersContent />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("No subscribers yet")).toBeTruthy();
    });

    // Filter returns empty -> "No matching subscribers"
    getCustomersSpy.mockResolvedValueOnce(makeResponse([], 0));
    fireEvent.change(screen.getByLabelText("Segment"), {
      target: { value: "paused" },
    });
    await waitFor(() => {
      expect(screen.getByText("No matching subscribers")).toBeTruthy();
    });

    // API failure hides stale data and allows retry
    getCustomersSpy.mockRejectedValueOnce(
      new ApiError(503, "Service unavailable")
    );
    fireEvent.change(screen.getByLabelText("Segment"), {
      target: { value: "active" },
    });
    await waitFor(() => {
      expect(screen.getByText("Could not load subscribers")).toBeTruthy();
      expect(screen.getByText("Service unavailable")).toBeTruthy();
    });

    getCustomersSpy.mockResolvedValueOnce(makeResponse([sampleCustomers[0]], 1));
    fireEvent.click(screen.getByRole("button", { name: /Try Again/i }));
    await waitFor(() => {
      expect(screen.getAllByText("Aarav Sharma").length).toBeGreaterThan(0);
    });
  });

  it("includes Subscribers navigation entry in VendorShell", () => {
    render(
      <MockVendorAuthProvider>
        <VendorShell pageTitle="Subscribers">
          <div>Child</div>
        </VendorShell>
      </MockVendorAuthProvider>
    );

    const navLink = screen.getByRole("link", { name: "Subscribers" });
    expect(navLink.getAttribute("href")).toBe("/vendor/customers");
  });
});
