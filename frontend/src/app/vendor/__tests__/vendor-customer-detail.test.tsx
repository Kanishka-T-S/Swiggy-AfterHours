import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { VendorCustomerDetailContent } from "@/app/vendor/customers/[student_id]/page";
import { VendorAuthContext } from "@/features/vendor-auth/vendor-auth-context";
import { ApiError } from "@/lib/api-client";
import { addDaysIso, getTodayIstIso } from "@/lib/dates";
import { vendorService } from "@/services/vendor-service";
import type { VendorCustomerDetailResponse } from "@/types/api";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/vendor/customers/1",
  useParams: () => ({ student_id: "1" }),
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

function buildDetailFixture(): VendorCustomerDetailResponse {
  const todayIst = getTodayIstIso();
  const tomorrowIst = addDaysIso(todayIst, 1);
  const yesterdayIst = addDaysIso(todayIst, -1);

  return {
    student: {
      id: 1,
      registration_number: "23BCE1001",
      name: "Aarav Sharma",
      department: "CSE",
      year_of_study: 2,
      is_active: true,
    },
    subscriptions: [
      {
        id: 202,
        meal_plan_id: 10,
        meal_plan_name: "Weekly Breakfast Plan",
        duration_type: "weekly",
        status: "active",
        payment_status: "paid",
        start_date: yesterdayIst,
        end_date: addDaysIso(todayIst, 5),
        total_price: "420.00",
        selected_meal_types: ["breakfast"],
        selected_weekdays: [0, 1, 2, 3, 4],
        preferred_food_format: "ready_to_eat",
        renewed_from_subscription_id: 201,
        paused_at: null,
        cancelled_at: null,
        expired_at: null,
        created_at: "2026-12-20T08:00:00Z",
        is_renew_eligible: true,
        renewal_ineligible_reason: null,
      },
      {
        id: 201,
        meal_plan_id: 10,
        meal_plan_name: "Weekly Breakfast Plan",
        duration_type: "weekly",
        status: "expired",
        payment_status: "paid",
        start_date: addDaysIso(todayIst, -15),
        end_date: addDaysIso(todayIst, -9),
        total_price: "420.00",
        selected_meal_types: ["breakfast"],
        selected_weekdays: [0, 1, 2, 3, 4],
        preferred_food_format: "ready_to_eat",
        renewed_from_subscription_id: 199,
        paused_at: null,
        cancelled_at: null,
        expired_at: "2026-12-12T23:59:00Z",
        created_at: "2026-12-05T08:00:00Z",
        is_renew_eligible: false,
        renewal_ineligible_reason: "Meal plan is currently unpublished.",
      },
    ],
    schedules: [
      {
        schedule_id: 501,
        meal_id: 11,
        meal_name: "Idli Sambar",
        meal_type: "breakfast",
        student_registration_number: "23BCE1001",
        scheduled_date: tomorrowIst,
        scheduled_datetime: `${tomorrowIst}T08:30:00+05:30`,
        status: "scheduled",
        collected_at: null,
        pickup_point_name: "Hostel Block A",
        batch_code: "BATCH-01",
        batch_status: "planned",
      },
      {
        schedule_id: 500,
        meal_id: 11,
        meal_name: "Masala Dosa",
        meal_type: "breakfast",
        student_registration_number: "23BCE1001",
        scheduled_date: yesterdayIst,
        scheduled_datetime: `${yesterdayIst}T08:30:00+05:30`,
        status: "collected",
        collected_at: `${yesterdayIst}T08:45:00+05:30`,
        pickup_point_name: null,
        batch_code: null,
        batch_status: null,
      },
    ],
    total_schedules: 2,
    notes: [
      {
        id: 901,
        vendor_id: 5,
        student_id: 1,
        subscription_id: 202,
        note_type: "general",
        follow_up_status: "open",
        note_text: "Secret note should not render in Phase 4D.3",
        created_at: "2026-12-20T10:00:00Z",
        updated_at: "2026-12-20T10:00:00Z",
      },
    ],
  };
}

describe("Vendor Customer 360° Profile", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("shows initial loading state, renders overview, subscriptions, renewal chains, upcoming meals, and history without notes or email", async () => {
    let resolvePromise!: (val: VendorCustomerDetailResponse) => void;
    const pending = new Promise<VendorCustomerDetailResponse>((resolve) => {
      resolvePromise = resolve;
    });
    const detailSpy = vi
      .spyOn(vendorService, "getCustomerDetail")
      .mockReturnValueOnce(pending);

    render(
      <MockVendorAuthProvider>
        <VendorCustomerDetailContent studentIdParam="1" />
      </MockVendorAuthProvider>
    );

    expect(
      screen.getByText("Loading customer 360° profile...")
    ).toBeTruthy();

    await act(async () => {
      resolvePromise(buildDetailFixture());
    });

    await waitFor(() => {
      expect(screen.getByText("Aarav Sharma")).toBeTruthy();
    });

    expect(detailSpy).toHaveBeenCalledWith("vendor-jwt", 1, {
      schedule_status: undefined,
      schedule_skip: 0,
      schedule_limit: 20,
    });

    // Overview & privacy (no email; notes now render in Phase 4D.4)
    expect(screen.getByText("23BCE1001")).toBeTruthy();
    expect(screen.getByText(/CSE • Year 2/)).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
    expect(
      screen.getByText("Secret note should not render in Phase 4D.3")
    ).toBeTruthy();

    // Subscription grouping (1 current, 1 historical) & renewal relationships (present + missing parent)
    expect(screen.getByText("Current Subscriptions (1)")).toBeTruthy();
    expect(screen.getByText("Historical Subscriptions (1)")).toBeTruthy();
    expect(screen.getAllByText(/Weekdays \(Mon–Fri\)/).length).toBe(2);
    expect(
      screen.getByText(/Renewed from Subscription #201 \(Weekly Breakfast Plan/)
    ).toBeTruthy();
    expect(
      screen.getByText("Renewed from Subscription #199")
    ).toBeTruthy();
    expect(
      screen.getByText("Structurally eligible for renewal")
    ).toBeTruthy();
    expect(
      screen.getByText(/Not eligible — Meal plan is currently unpublished\./)
    ).toBeTruthy();
    expect(
      screen.getAllByText(/Final eligibility.*checked when the customer submits/)
        .length
    ).toBeGreaterThan(0);

    // Upcoming meals & collection history + pickup fallback
    expect(screen.getAllByText("Idli Sambar").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Masala Dosa").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Hostel Block A").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Not assigned").length).toBeGreaterThan(0);

    // Back to Subscribers link
    const backLink = screen.getByRole("link", { name: /Back to Subscribers/i });
    expect(backLink.getAttribute("href")).toBe("/vendor/customers");
  });

  it("blocks invalid student_id without calling the API", () => {
    const detailSpy = vi.spyOn(vendorService, "getCustomerDetail");

    render(
      <MockVendorAuthProvider>
        <VendorCustomerDetailContent studentIdParam="abc" />
      </MockVendorAuthProvider>
    );

    expect(screen.getByText("Invalid customer ID")).toBeTruthy();
    expect(detailSpy).not.toHaveBeenCalled();
  });

  it("handles 404 customer not found and generic API error with retry", async () => {
    const detailSpy = vi
      .spyOn(vendorService, "getCustomerDetail")
      .mockRejectedValueOnce(new ApiError(404, "Customer not found for this vendor"));

    const { unmount } = render(
      <MockVendorAuthProvider>
        <VendorCustomerDetailContent studentIdParam="999" />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Customer not found")).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: /Try Again/i })).toBeNull();
    unmount();

    detailSpy
      .mockRejectedValueOnce(new ApiError(500, "Server error"))
      .mockResolvedValueOnce(buildDetailFixture());

    render(
      <MockVendorAuthProvider>
        <VendorCustomerDetailContent studentIdParam="1" />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Could not load customer profile")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Try Again/i }));
    await waitFor(() => {
      expect(screen.getByText("Aarav Sharma")).toBeTruthy();
    });
  });

  it("supports schedule status filtering, pagination, reset on filter change, and empty states", async () => {
    const fixture = buildDetailFixture();
    fixture.total_schedules = 25;

    const detailSpy = vi
      .spyOn(vendorService, "getCustomerDetail")
      .mockResolvedValue(fixture);

    render(
      <MockVendorAuthProvider>
        <VendorCustomerDetailContent studentIdParam="1" />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Page 1 of 2/)).toBeTruthy();
    });

    // Next page -> schedule_skip: 20
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    await waitFor(() => {
      expect(detailSpy).toHaveBeenLastCalledWith("vendor-jwt", 1, {
        schedule_status: undefined,
        schedule_skip: 20,
        schedule_limit: 20,
      });
    });

    // Filter by Collected -> resets schedule_skip to 0
    fireEvent.click(screen.getByRole("button", { name: "Collected" }));
    await waitFor(() => {
      expect(detailSpy).toHaveBeenLastCalledWith("vendor-jwt", 1, {
        schedule_status: "collected",
        schedule_skip: 0,
        schedule_limit: 20,
      });
    });

    // No matching schedules for filter
    detailSpy.mockResolvedValueOnce({
      ...fixture,
      schedules: [],
      total_schedules: 0,
    });
    fireEvent.click(screen.getByRole("button", { name: "Missed" }));
    await waitFor(() => {
      expect(screen.getByText("No matching schedules")).toBeTruthy();
    });

    // Show All Schedules omits schedule_status and shows empty schedule history if total=0
    detailSpy.mockResolvedValueOnce({
      ...fixture,
      schedules: [],
      total_schedules: 0,
    });
    fireEvent.click(screen.getByRole("button", { name: "Show All Schedules" }));
    await waitFor(() => {
      expect(detailSpy).toHaveBeenLastCalledWith("vendor-jwt", 1, {
        schedule_status: undefined,
        schedule_skip: 0,
        schedule_limit: 20,
      });
      expect(screen.getByText("No meal schedule history")).toBeTruthy();
    });
  });

  it("renders note types, follow-up statuses, counts, subscription associations, and filter empty states", async () => {
    const fixture = buildDetailFixture();
    fixture.notes = [
      {
        id: 1,
        vendor_id: 5,
        student_id: 1,
        subscription_id: 202,
        note_type: "renewal_followup",
        follow_up_status: "open",
        note_text: "Follow up on breakfast renewal.",
        created_at: "2026-12-20T09:00:00Z",
        updated_at: "2026-12-20T09:00:00Z",
      },
      {
        id: 2,
        vendor_id: 5,
        student_id: 1,
        subscription_id: 9999, // missing subscription fallback
        note_type: "issue",
        follow_up_status: "resolved",
        note_text: "Resolved packaging issue.",
        created_at: "2026-12-21T09:00:00Z",
        updated_at: "2026-12-21T10:00:00Z",
      },
    ];

    vi.spyOn(vendorService, "getCustomerDetail").mockResolvedValueOnce(fixture);

    render(
      <MockVendorAuthProvider>
        <VendorCustomerDetailContent studentIdParam="1" />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Follow up on breakfast renewal.")).toBeTruthy();
    });

    // Note types, follow-up statuses, subscription association & fallback
    expect(screen.getByText("Renewal Follow-up")).toBeTruthy();
    expect(screen.getByText("Issue")).toBeTruthy();
    expect(screen.getByText("Open Follow-up")).toBeTruthy();
    expect(screen.getByText("Resolved")).toBeTruthy();
    expect(
      screen.getByText(/Subscription #202 \(Weekly Breakfast Plan/)
    ).toBeTruthy();
    expect(screen.getByText("Subscription #9999")).toBeTruthy();
    expect(screen.getAllByText(/Updated:/).length).toBe(1);

    // Filter by Open follow-ups, Resolved follow-ups, and No follow-up (empty)
    const filterGroup = screen.getByRole("group", {
      name: "Filter customer notes by follow-up status",
    });
    const openBtn = filterGroup.querySelector("button:nth-child(2)")!;
    const resolvedBtn = filterGroup.querySelector("button:nth-child(3)")!;
    const noneBtn = filterGroup.querySelector("button:nth-child(4)")!;

    fireEvent.click(openBtn);
    expect(screen.getByText("Follow up on breakfast renewal.")).toBeTruthy();
    expect(screen.queryByText("Resolved packaging issue.")).toBeNull();

    fireEvent.click(resolvedBtn);
    expect(screen.getByText("Resolved packaging issue.")).toBeTruthy();
    expect(screen.queryByText("Follow up on breakfast renewal.")).toBeNull();

    fireEvent.click(noneBtn);
    expect(screen.getByText("No notes matching the selected filter")).toBeTruthy();
  });

  it("validates, prevents duplicate submits, preserves text on error, creates notes, and updates/resolves/reopens follow-ups", async () => {
    const emptyFixture = buildDetailFixture();
    emptyFixture.notes = [];

    const createdNote = {
      id: 301,
      vendor_id: 5,
      student_id: 1,
      subscription_id: 202,
      note_type: "renewal_followup" as const,
      follow_up_status: "open" as const,
      note_text: "Call before Friday",
      created_at: "2026-12-21T11:00:00Z",
      updated_at: "2026-12-21T11:00:00Z",
    };

    const afterCreateFixture = buildDetailFixture();
    afterCreateFixture.notes = [createdNote];

    const resolvedNote = {
      ...createdNote,
      follow_up_status: "resolved" as const,
      updated_at: "2026-12-21T11:05:00Z",
    };
    const afterResolveFixture = buildDetailFixture();
    afterResolveFixture.notes = [resolvedNote];

    const reopenedNote = {
      ...resolvedNote,
      follow_up_status: "open" as const,
      note_text: "Reopened & edited",
      updated_at: "2026-12-21T11:10:00Z",
    };
    const afterEditFixture = buildDetailFixture();
    afterEditFixture.notes = [reopenedNote];

    const detailSpy = vi
      .spyOn(vendorService, "getCustomerDetail")
      .mockResolvedValueOnce(emptyFixture)
      .mockResolvedValueOnce(afterCreateFixture)
      .mockResolvedValueOnce(afterResolveFixture)
      .mockResolvedValueOnce(afterEditFixture);

    let resolveCreate!: (val: typeof createdNote) => void;
    const createSpy = vi
      .spyOn(vendorService, "createCustomerNote")
      .mockRejectedValueOnce(new ApiError(500, "Failed to save note"))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveCreate = resolve;
          })
      );

    const updateSpy = vi
      .spyOn(vendorService, "updateCustomerNote")
      .mockResolvedValueOnce(resolvedNote)
      .mockResolvedValueOnce(reopenedNote);

    render(
      <MockVendorAuthProvider>
        <VendorCustomerDetailContent studentIdParam="1" />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("No notes yet")).toBeTruthy();
    });

    // Open Add Note form
    fireEvent.click(screen.getByRole("button", { name: /Add Note/i }));
    expect(screen.getByText("0/1000 characters")).toBeTruthy();

    // Blank validation
    fireEvent.click(screen.getByRole("button", { name: "Save Note" }));
    expect(screen.getByText("Note text cannot be empty.")).toBeTruthy();
    expect(createSpy).not.toHaveBeenCalled();

    // Fill form & verify character counter
    fireEvent.change(screen.getByLabelText("Note Type"), {
      target: { value: "renewal_followup" },
    });
    fireEvent.change(screen.getByLabelText("Follow-up Status"), {
      target: { value: "open" },
    });
    fireEvent.change(screen.getByLabelText("Associated Subscription (Optional)"), {
      target: { value: "202" },
    });
    fireEvent.change(screen.getByLabelText("Note Text"), {
      target: { value: "Call before Friday" },
    });
    expect(screen.getByText("18/1000 characters")).toBeTruthy();

    // First submit fails -> preserves text
    fireEvent.click(screen.getByRole("button", { name: "Save Note" }));
    await waitFor(() => {
      expect(screen.getByText("Failed to save note")).toBeTruthy();
    });
    expect(
      (screen.getByLabelText("Note Text") as HTMLTextAreaElement).value
    ).toBe("Call before Friday");

    // Second submit succeeds & prevents duplicate clicks while pending
    const saveBtn = screen.getByRole("button", { name: "Save Note" });
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(
        (screen.getByRole("button", { name: "Saving..." }) as HTMLButtonElement)
          .disabled
      ).toBe(true);
    });
    fireEvent.click(screen.getByRole("button", { name: "Saving..." }));
    expect(createSpy).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveCreate(createdNote);
    });

    await waitFor(() => {
      expect(screen.getByText("Call before Friday")).toBeTruthy();
    });
    expect(detailSpy).toHaveBeenCalledTimes(2);

    // Quick Mark Resolved
    fireEvent.click(screen.getByRole("button", { name: /Mark Resolved/i }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith("vendor-jwt", 1, 301, {
        follow_up_status: "resolved",
      });
      expect(
        screen.getByRole("button", { name: /Reopen Follow-up/i })
      ).toBeTruthy();
    });

    // Inline Edit + reopen
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Follow-up Status"), {
      target: { value: "open" },
    });
    fireEvent.change(screen.getByLabelText("Note Text"), {
      target: { value: "Reopened & edited" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(screen.getByText("Reopened & edited")).toBeTruthy();
    });
    expect(detailSpy).toHaveBeenCalledTimes(4);
  });

  it("handles failed PATCH edit and failed resolve/reopen without losing input or falsely updating status", async () => {
    const fixture = buildDetailFixture();
    fixture.notes = [
      {
        id: 401,
        vendor_id: 5,
        student_id: 1,
        subscription_id: null,
        note_type: "general",
        follow_up_status: "open",
        note_text: "Original note text",
        created_at: "2026-12-21T08:00:00Z",
        updated_at: "2026-12-21T08:00:00Z",
      },
    ];

    vi.spyOn(vendorService, "getCustomerDetail").mockResolvedValueOnce(fixture);
    const updateSpy = vi
      .spyOn(vendorService, "updateCustomerNote")
      .mockRejectedValueOnce(new ApiError(500, "Resolve failed"))
      .mockRejectedValueOnce(new ApiError(500, "Edit update failed"));

    render(
      <MockVendorAuthProvider>
        <VendorCustomerDetailContent studentIdParam="1" />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Original note text")).toBeTruthy();
    });

    // Failed resolve keeps "Open Follow-up" and "Mark Resolved" visible
    fireEvent.click(screen.getByRole("button", { name: /Mark Resolved/i }));
    await waitFor(() => {
      expect(screen.getByText("Resolve failed")).toBeTruthy();
    });
    expect(screen.getByText("Open Follow-up")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Mark Resolved/i })).toBeTruthy();

    // Failed edit preserves edited note text
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Note Text"), {
      target: { value: "Edited unsaved text" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));

    await waitFor(() => {
      expect(screen.getByText("Edit update failed")).toBeTruthy();
    });
    expect(
      (screen.getByLabelText("Note Text") as HTMLTextAreaElement).value
    ).toBe("Edited unsaved text");
    expect(updateSpy).toHaveBeenCalledTimes(2);
  });

  it("shows empty Open follow-ups and Resolved follow-ups filter states", async () => {
    const fixture = buildDetailFixture();
    fixture.notes = [
      {
        id: 402,
        vendor_id: 5,
        student_id: 1,
        subscription_id: null,
        note_type: "general",
        follow_up_status: "none",
        note_text: "General note only",
        created_at: "2026-12-21T08:00:00Z",
        updated_at: "2026-12-21T08:00:00Z",
      },
    ];

    vi.spyOn(vendorService, "getCustomerDetail").mockResolvedValueOnce(fixture);

    render(
      <MockVendorAuthProvider>
        <VendorCustomerDetailContent studentIdParam="1" />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("General note only")).toBeTruthy();
    });

    const filterGroup = screen.getByRole("group", {
      name: "Filter customer notes by follow-up status",
    });
    const openBtn = filterGroup.querySelector("button:nth-child(2)")!;
    const resolvedBtn = filterGroup.querySelector("button:nth-child(3)")!;

    fireEvent.click(openBtn);
    expect(screen.getByText("No open follow-ups")).toBeTruthy();

    fireEvent.click(resolvedBtn);
    expect(screen.getByText("No resolved follow-ups")).toBeTruthy();
  });

  it("enforces 1000-character boundary (accepts 1000, rejects >1000) and formats note timestamps in Asia/Kolkata", async () => {
    // 2026-12-21T18:30:00Z == 2026-12-22 00:00:00 IST (date crosses midnight in IST)
    const utcCrossMidnight = "2026-12-21T18:30:00Z";
    const expectedIstFormatted = new Date(utcCrossMidnight).toLocaleString([], {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Kolkata",
    });
    const toLocaleSpy = vi.spyOn(Date.prototype, "toLocaleString");

    const text1000 = "a".repeat(1000);
    const text1001 = "a".repeat(1001);

    const initialFixture = buildDetailFixture();
    initialFixture.notes = [
      {
        id: 501,
        vendor_id: 5,
        student_id: 1,
        subscription_id: null,
        note_type: "general",
        follow_up_status: "none",
        note_text: "Timezone check note",
        created_at: utcCrossMidnight,
        updated_at: utcCrossMidnight,
      },
    ];

    const created1000Note = {
      id: 502,
      vendor_id: 5,
      student_id: 1,
      subscription_id: null,
      note_type: "general" as const,
      follow_up_status: "none" as const,
      note_text: text1000,
      created_at: utcCrossMidnight,
      updated_at: utcCrossMidnight,
    };
    const afterFixture = buildDetailFixture();
    afterFixture.notes = [initialFixture.notes[0], created1000Note];

    vi.spyOn(vendorService, "getCustomerDetail")
      .mockResolvedValueOnce(initialFixture)
      .mockResolvedValueOnce(afterFixture);
    const createSpy = vi
      .spyOn(vendorService, "createCustomerNote")
      .mockResolvedValueOnce(created1000Note);

    render(
      <MockVendorAuthProvider>
        <VendorCustomerDetailContent studentIdParam="1" />
      </MockVendorAuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Timezone check note")).toBeTruthy();
    });

    // Verify IST formatting regardless of browser timezone
    expect(screen.getByText(`Created: ${expectedIstFormatted}`)).toBeTruthy();
    expect(toLocaleSpy).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ timeZone: "Asia/Kolkata" })
    );

    fireEvent.click(screen.getByRole("button", { name: /Add Note/i }));
    const textarea = screen.getByLabelText("Note Text");

    // >1000 chars rejected
    fireEvent.change(textarea, { target: { value: text1001 } });
    fireEvent.click(screen.getByRole("button", { name: "Save Note" }));
    expect(
      screen.getByText("Note text cannot exceed 1000 characters.")
    ).toBeTruthy();
    expect(createSpy).not.toHaveBeenCalled();

    // Exactly 1000 chars succeeds
    fireEvent.change(textarea, { target: { value: text1000 } });
    expect(screen.getByText("1000/1000 characters")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save Note" }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith("vendor-jwt", 1, {
        subscription_id: null,
        note_type: "general",
        follow_up_status: "none",
        note_text: text1000,
      });
    });
  });
});
