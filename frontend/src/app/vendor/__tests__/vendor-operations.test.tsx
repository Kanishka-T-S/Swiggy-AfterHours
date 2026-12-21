import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { VendorCollectionsContent } from "@/app/vendor/collections/page";
import { VendorDemandContent } from "@/app/vendor/demand/page";
import { QrScannerContent } from "@/app/vendor/qr-scan/page";
import { VendorAuthContext } from "@/features/vendor-auth/vendor-auth-context";
import { ApiError } from "@/lib/api-client";
import { addDaysIso, getTodayIstIso } from "@/lib/dates";
import { vendorService } from "@/services/vendor-service";
import type {
  CollectionVerifyResponse,
  Meal,
  VendorMealDemandItem,
  VendorOrderItem,
} from "@/types/api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/vendor/demand",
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

describe("Phase 4A + 4B Vendor Demand, QR Scanner & Collections", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders demand loading, empty, error, and populated states with food format, capacity, and IST date presets", async () => {
    const todayIst = getTodayIstIso();
    const tomorrowIst = addDaysIso(todayIst, 1);
    const sevenDaysEnd = addDaysIso(todayIst, 6);

    const demandItems: VendorMealDemandItem[] = [
      {
        scheduled_date: todayIst,
        meal_type: "breakfast",
        meal_id: 101,
        meal_name: "Idli Combo",
        food_format: "ready_to_eat",
        scheduled_datetime: `${todayIst}T08:00:00+05:30`,
        scheduled_count: 5,
        collected_count: 2,
        cancelled_count: 1,
        missed_count: 0,
        total_count: 8,
        pending_preparation_count: 5,
        daily_capacity: 10,
        capacity_utilization_pct: 50,
        pickup_point_name: "Main Hub",
      },
      {
        scheduled_date: todayIst,
        meal_type: "lunch",
        meal_id: 102,
        meal_name: "Pulao DIY Kit",
        food_format: "ready_to_cook",
        scheduled_datetime: `${todayIst}T13:00:00+05:30`,
        scheduled_count: 3,
        collected_count: 0,
        cancelled_count: 0,
        missed_count: 0,
        total_count: 3,
        pending_preparation_count: 3,
        daily_capacity: null,
        capacity_utilization_pct: null,
        pickup_point_name: null,
      },
    ];

    const demandSpy = vi
      .spyOn(vendorService, "getDemand")
      .mockResolvedValueOnce(demandItems)
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new ApiError(500, "Demand service down"))
      .mockResolvedValue(demandItems);

    render(
      <MockVendorAuthProvider>
        <VendorDemandContent />
      </MockVendorAuthProvider>
    );

    expect(screen.getByText("Loading kitchen demand...")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Idli Combo")).toBeInTheDocument();
      expect(screen.getByText("Pulao DIY Kit")).toBeInTheDocument();
    });
    expect(screen.getByText("Capacity: 5/10 (50%)")).toBeInTheDocument();
    expect(screen.getByText("5 Prep Needed")).toBeInTheDocument();
    expect(screen.getByText("2 Collected")).toBeInTheDocument();
    expect(screen.getByText("1 Cancelled")).toBeInTheDocument();

    // Today preset -> empty state
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    await waitFor(() => {
      expect(demandSpy).toHaveBeenLastCalledWith(
        "vendor-jwt",
        expect.objectContaining({ from_date: todayIst, to_date: todayIst })
      );
      expect(screen.getByText("No meal demand found")).toBeInTheDocument();
    });

    // Tomorrow preset -> API error
    fireEvent.click(screen.getByRole("button", { name: "Tomorrow" }));
    await waitFor(() => {
      expect(demandSpy).toHaveBeenLastCalledWith(
        "vendor-jwt",
        expect.objectContaining({
          from_date: tomorrowIst,
          to_date: tomorrowIst,
        })
      );
      expect(screen.getByText("Demand service down")).toBeInTheDocument();
    });

    // Next 7 Days & Clear presets
    fireEvent.click(screen.getByRole("button", { name: "Next 7 Days" }));
    await waitFor(() => {
      expect(demandSpy).toHaveBeenLastCalledWith(
        "vendor-jwt",
        expect.objectContaining({
          from_date: todayIst,
          to_date: sevenDaysEnd,
        })
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => {
      expect(demandSpy).toHaveBeenLastCalledWith(
        "vendor-jwt",
        expect.objectContaining({
          from_date: undefined,
          to_date: undefined,
        })
      );
    });
  });

  it("handles camera permission denial, QR rejection errors, duplicate-submit prevention, and successful collection links", async () => {
    const sampleMeals: Meal[] = [
      {
        id: 101,
        vendor_id: 5,
        name: "Idli Combo",
        description: null,
        meal_type: "breakfast",
        food_format: "ready_to_eat",
        price: "60.00",
        calories: 350,
        protein_grams: "12.0",
        is_available: true,
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ];
    vi.spyOn(vendorService, "listMyMeals").mockResolvedValue(sampleMeals);

    // Simulate camera permission denied
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(new Error("Permission denied")),
      },
    });

    let resolveVerify!: (res: CollectionVerifyResponse) => void;
    const verifySpy = vi
      .spyOn(vendorService, "verifyCollectionToken")
      .mockRejectedValueOnce(new ApiError(404, "Invalid QR collection token."))
      .mockRejectedValueOnce(
        new ApiError(400, "QR collection token has expired.")
      )
      .mockRejectedValueOnce(
        new ApiError(409, "QR collection token has already been used.")
      )
      .mockRejectedValueOnce(
        new ApiError(
          403,
          "Vendors can only collect meals assigned to their own kitchen."
        )
      )
      .mockRejectedValueOnce(
        new ApiError(
          400,
          "Meal cannot be collected before its scheduled date (2026-12-25)."
        )
      )
      .mockImplementationOnce(
        () =>
          new Promise<CollectionVerifyResponse>((resolve) => {
            resolveVerify = resolve;
          })
      );

    render(
      <MockVendorAuthProvider>
        <QrScannerContent />
      </MockVendorAuthProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Start Camera" }));
    await waitFor(() => {
      expect(
        screen.getByText(/Camera permission denied or no camera found/i)
      ).toBeInTheDocument();
    });

    const tokenInput = screen.getByLabelText("Manual QR Token Entry");
    const submitBtn = screen.getByRole("button", {
      name: /Verify & Collect Meal/i,
    });

    const errors = [
      "Invalid QR collection token.",
      "QR collection token has expired.",
      "QR collection token has already been used.",
      "Vendors can only collect meals assigned to their own kitchen.",
      "Meal cannot be collected before its scheduled date (2026-12-25).",
    ];

    for (const msg of errors) {
      fireEvent.change(tokenInput, {
        target: { value: "valid-length-token-1234567890" },
      });
      fireEvent.click(submitBtn);
      await waitFor(() => {
        expect(screen.getByText(msg)).toBeInTheDocument();
      });
    }

    // Successful scan + duplicate-submit prevention
    fireEvent.change(tokenInput, {
      target: { value: "valid-length-token-1234567890" },
    });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    expect(verifySpy).toHaveBeenCalledTimes(6);

    resolveVerify({
      meal_schedule_id: 55,
      student_id: 1,
      meal_id: 101,
      vendor_id: 5,
      status: "collected",
      collected_at: "2026-12-21T08:15:00+05:30",
    });

    await waitFor(() => {
      expect(
        screen.getByText("Meal Collected Successfully")
      ).toBeInTheDocument();
      expect(screen.getByText("Idli Combo")).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "View Collection History" })
      ).toHaveAttribute("href", "/vendor/collections");
      expect(
        screen.getByRole("link", { name: "View Kitchen Demand" })
      ).toHaveAttribute("href", "/vendor/demand");
    });
  });

  it("renders collection history with status='collected' and filters", async () => {
    const collectedOrders: VendorOrderItem[] = [
      {
        schedule_id: 55,
        meal_id: 101,
        meal_name: "Idli Combo",
        meal_type: "breakfast",
        student_registration_number: "24CS1001",
        scheduled_date: "2026-12-21",
        scheduled_datetime: "2026-12-21T08:00:00+05:30",
        status: "collected",
        collected_at: "2026-12-21T08:15:00+05:30",
        pickup_point_name: "Main Hub",
        batch_code: "BATCH-01",
        batch_status: "dispatched",
      },
    ];

    const ordersSpy = vi
      .spyOn(vendorService, "getOrders")
      .mockResolvedValue(collectedOrders);

    render(
      <MockVendorAuthProvider>
        <VendorCollectionsContent />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Idli Combo")).toBeInTheDocument();
      expect(screen.getByText("24CS1001")).toBeInTheDocument();
    });
    expect(ordersSpy).toHaveBeenCalledWith(
      "vendor-jwt",
      expect.objectContaining({ status: "collected" })
    );
  });
});
