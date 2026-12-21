import { AppShell } from "@/components/layout";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { CustomerCalendar } from "@/features/calendar/customer-calendar";

export default function CalendarPage() {
  return (
    <AppShell pageTitle="Meal Calendar">
      <ProtectedRoute>
        <CustomerCalendar />
      </ProtectedRoute>
    </AppShell>
  );
}
