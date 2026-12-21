"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { BadgeCheck, Mail, Phone, Store, User, Utensils } from "lucide-react";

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
import { VendorShell } from "@/components/vendor/vendor-shell";
import { VendorProtectedRoute } from "@/features/vendor-auth/vendor-protected-route";
import { useVendorAuth } from "@/hooks/use-vendor-auth";
import { ApiError } from "@/lib/api-client";
import { vendorService } from "@/services/vendor-service";

function VendorProfileContent() {
  const { vendor, accessToken, setSession } = useVendorAuth();

  const [contactPerson, setContactPerson] = useState(
    vendor?.contact_person ?? ""
  );
  const [phone, setPhone] = useState(vendor?.phone ?? "");
  const [foodCategory, setFoodCategory] = useState(
    vendor?.food_category ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!vendor || !accessToken) return null;

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken || saving) return;

    if (contactPerson.trim().length < 2) {
      setErrorMessage("Contact person must be at least 2 characters.");
      return;
    }
    if (phone.trim().length < 7) {
      setErrorMessage("Phone number must be at least 7 characters.");
      return;
    }
    if (foodCategory.trim().length < 2) {
      setErrorMessage("Food category must be at least 2 characters.");
      return;
    }

    setSaving(true);
    setSuccessMessage(null);
    setErrorMessage(null);
    try {
      const updated = await vendorService.updateMyProfile(
        {
          contact_person: contactPerson.trim(),
          phone: phone.trim(),
          food_category: foodCategory.trim(),
        },
        accessToken
      );
      setSession({ accessToken, vendor: updated });
      setSuccessMessage("Vendor profile updated successfully.");
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.detail
          : "Unable to update vendor profile."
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
            <CardTitle className="flex items-center gap-2">
              <Store className="h-5 w-5 text-brand" />
              {vendor.name}
            </CardTitle>
            <CardDescription>{vendor.email}</CardDescription>
          </div>
          <StatusBadge
            status={vendor.is_active ? "active" : "inactive"}
            label={vendor.is_active ? "Active Vendor" : "Inactive"}
          />
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs text-stone-600">
          <div className="flex items-center gap-2 rounded-xl bg-surface-muted px-3.5 py-2.5">
            <Mail className="h-4 w-4 text-brand" />
            <span className="truncate font-medium">{vendor.email}</span>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-surface-muted px-3.5 py-2.5">
            <Utensils className="h-4 w-4 text-brand" />
            <span className="font-medium">{vendor.food_category}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Update Vendor Details</CardTitle>
          <CardDescription>
            Edit your contact person, phone number, or food category. (Vendor
            name and email are read-only.)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {errorMessage}
              </div>
            )}
            {successMessage && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800"
              >
                <BadgeCheck className="h-4 w-4 shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            <Input
              label="Contact Person"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              leftIcon={<User className="h-4 w-4" />}
              required
            />
            <Input
              label="Phone Number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              leftIcon={<Phone className="h-4 w-4" />}
              required
            />
            <Input
              label="Food Category"
              value={foodCategory}
              onChange={(e) => setFoodCategory(e.target.value)}
              leftIcon={<Utensils className="h-4 w-4" />}
              required
            />

            <Button type="submit" variant="primary" isLoading={saving}>
              Save Profile Changes
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export default function VendorProfilePage() {
  return (
    <VendorProtectedRoute>
      <VendorShell pageTitle="Vendor Profile">
        <VendorProfileContent />
      </VendorShell>
    </VendorProtectedRoute>
  );
}
