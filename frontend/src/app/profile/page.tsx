"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { Building2, GraduationCap, IdCard, Mail, User } from "lucide-react";

import { AppShell } from "@/components/layout";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  StatusBadge,
} from "@/components/ui";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { authService } from "@/services/auth-service";

function ProfileContent() {
  const { student, accessToken, setSession } = useAuth();
  const [name, setName] = useState(student?.name ?? "");
  const [department, setDepartment] = useState(student?.department ?? "");
  const [yearOfStudy, setYearOfStudy] = useState(
    String(student?.year_of_study ?? 1)
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!student || !accessToken) return null;

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const updated = await authService.updateMyProfile(
        {
          name: name.trim(),
          department: department.trim(),
          year_of_study: Number(yearOfStudy),
        },
        accessToken
      );
      setSession({ accessToken, student: updated });
      setMessage("Profile updated successfully.");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.detail : "Failed to update profile."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>{student.name}</CardTitle>
            <CardDescription>{student.email}</CardDescription>
          </div>
          <StatusBadge
            status={student.is_active ? "active" : "inactive"}
            label={student.is_active ? "Active Student" : "Inactive"}
          />
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-sm">
          <div className="flex items-center gap-2 rounded-xl bg-surface-muted px-3.5 py-2.5">
            <IdCard className="h-4 w-4 text-brand" />
            <span className="text-stone-500">Reg No:</span>
            <span className="font-semibold text-foreground">
              {student.registration_number}
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-surface-muted px-3.5 py-2.5">
            <Mail className="h-4 w-4 text-brand" />
            <span className="truncate font-medium text-foreground">
              {student.email}
            </span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Update Academic Profile</CardTitle>
          <CardDescription>
            Update your display name, department, or year of study.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {error}
              </div>
            )}
            {message && (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
              >
                {message}
              </div>
            )}

            <Input
              label="Full Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              leftIcon={<User className="h-4 w-4" />}
              required
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Department"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                leftIcon={<Building2 className="h-4 w-4" />}
                required
              />
              <div className="flex flex-col gap-1.5 w-full">
                <label
                  htmlFor="profile_year"
                  className="text-sm font-medium text-stone-800"
                >
                  Year of Study
                </label>
                <div className="relative flex items-center">
                  <GraduationCap
                    className="absolute left-3 h-4 w-4 text-stone-400 pointer-events-none"
                    aria-hidden="true"
                  />
                  <select
                    id="profile_year"
                    value={yearOfStudy}
                    onChange={(e) => setYearOfStudy(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border bg-surface pl-10 pr-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
                  >
                    {[1, 2, 3, 4, 5, 6].map((year) => (
                      <option key={year} value={year}>
                        Year {year}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <Button type="submit" variant="primary" isLoading={saving}>
              Save Changes
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <AppShell pageTitle="Student Profile">
      <ProtectedRoute>
        <ProfileContent />
      </ProtectedRoute>
    </AppShell>
  );
}
