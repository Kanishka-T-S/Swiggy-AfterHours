"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";

import { setUnauthorizedHandler } from "@/lib/api-client";
import {
  clearStoredVendorToken,
  getStoredVendorToken,
  setStoredVendorToken,
} from "@/lib/vendor-token-storage";
import { vendorService } from "@/services/vendor-service";
import type { Vendor } from "@/types/api";
import type { AuthStatus } from "@/types/auth";

export interface VendorSession {
  accessToken: string;
  vendor: Vendor;
}

export interface VendorAuthContextValue {
  status: AuthStatus;
  vendor: Vendor | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  setSession: (session: VendorSession) => void;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

export const VendorAuthContext = createContext<VendorAuthContextValue | null>(
  null
);

export function VendorAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const logout = useCallback(() => {
    clearStoredVendorToken();
    setAccessToken(null);
    setVendor(null);
    setStatus("unauthenticated");
  }, []);

  const setSession = useCallback((session: VendorSession) => {
    setStoredVendorToken(session.accessToken);
    setAccessToken(session.accessToken);
    setVendor(session.vendor);
    setStatus("authenticated");
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = accessToken ?? getStoredVendorToken();
    if (!token) {
      logout();
      return;
    }
    try {
      const profile = await vendorService.getMyProfile(token);
      setVendor(profile);
      setAccessToken(token);
      setStatus("authenticated");
    } catch {
      logout();
    }
  }, [accessToken, logout]);

  useEffect(() => {
    setUnauthorizedHandler(logout, "vendor");
    return () => setUnauthorizedHandler(null, "vendor");
  }, [logout]);

  useEffect(() => {
    let active = true;

    async function hydrateVendorSession() {
      const storedToken = getStoredVendorToken();
      if (!storedToken) {
        if (active) setStatus("unauthenticated");
        return;
      }

      try {
        const profile = await vendorService.getMyProfile(storedToken);
        if (!active) return;
        setAccessToken(storedToken);
        setVendor(profile);
        setStatus("authenticated");
      } catch {
        if (!active) return;
        clearStoredVendorToken();
        setAccessToken(null);
        setVendor(null);
        setStatus("unauthenticated");
      }
    }

    void hydrateVendorSession();
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo<VendorAuthContextValue>(
    () => ({
      status,
      vendor,
      accessToken,
      isAuthenticated: status === "authenticated" && vendor !== null,
      setSession,
      logout,
      refreshProfile,
    }),
    [status, vendor, accessToken, setSession, logout, refreshProfile]
  );

  return (
    <VendorAuthContext.Provider value={value}>
      {children}
    </VendorAuthContext.Provider>
  );
}
