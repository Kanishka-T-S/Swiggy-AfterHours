import { AppShell } from "@/components/layout";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { StudentDashboard } from "@/features/dashboard/student-dashboard";

export default function HomePage() {
  return (
    <AppShell pageTitle="Dashboard">
      <ProtectedRoute>
        <StudentDashboard />
      </ProtectedRoute>
    </AppShell>
  );
}
