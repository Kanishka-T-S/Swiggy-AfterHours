"use client";

import Link from "next/link";
import { BellOff } from "lucide-react";

import { AppShell } from "@/components/layout";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { notificationService } from "@/services/notification-service";

export default function NotificationsPage() {
  return (
    <AppShell pageTitle="Notifications">
      <ProtectedRoute>
        <Card className="max-w-2xl">
          <CardHeader className="flex flex-row items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
              <BellOff className="h-5 w-5" />
            </div>
            <div>
              <CardTitle>Student Notifications</CardTitle>
              <p className="text-xs text-stone-500 mt-0.5">
                Backend status:{" "}
                {notificationService.isBackendSupported
                  ? "Connected"
                  : "Not yet available in Phase 1 backend"}
              </p>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-stone-600">
            <p>
              The Phase 1 FastAPI backend does not currently provide a
              notifications endpoint or stored notification feed. No simulated
              notifications are displayed.
            </p>
            <p className="text-xs text-stone-500">
              You can check real-time updates for your meal schedules, absence
              credits, and wallet transactions directly in Meal History and Food
              Wallet.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link href="/meal-history">
                <Button variant="primary" size="sm">
                  View Meal History
                </Button>
              </Link>
              <Link href="/wallet">
                <Button variant="outline" size="sm">
                  View Food Wallet
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </ProtectedRoute>
    </AppShell>
  );
}
