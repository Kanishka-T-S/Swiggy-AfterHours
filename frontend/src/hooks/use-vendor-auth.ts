"use client";

import { useContext } from "react";

import {
  VendorAuthContext,
  type VendorAuthContextValue,
} from "@/features/vendor-auth/vendor-auth-context";

export function useVendorAuth(): VendorAuthContextValue {
  const context = useContext(VendorAuthContext);
  if (!context) {
    throw new Error("useVendorAuth must be used within a VendorAuthProvider.");
  }
  return context;
}
