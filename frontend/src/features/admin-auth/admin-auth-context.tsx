"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  clearAdminToken,
  getAdminToken,
  setAdminToken,
} from "@/lib/admin-token-storage";
import { setUnauthorizedHandler } from "@/lib/api-client";
import { adminService } from "@/services/admin-service";
import type { AdminLoginRequest, AdminUser } from "@/types/api";
import type { AuthStatus } from "@/types/auth";

export interface AdminAuthContextValue {
  admin: AdminUser | null;
  token: string | null;
  status: AuthStatus;
  login: (payload: AdminLoginRequest) => Promise<void>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

export const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  const logout = useCallback(() => {
    clearAdminToken();
    setToken(null);
    setAdmin(null);
    setStatus("unauthenticated");
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout();
    }, "admin");
    return () => {
      setUnauthorizedHandler(null, "admin");
    };
  }, [logout]);

  useEffect(() => {
    let active = true;
    const storedToken = getAdminToken();

    if (!storedToken) {
      Promise.resolve().then(() => {
        if (!active) return;
        setStatus("unauthenticated");
      });
      return () => {
        active = false;
      };
    }

    adminService
      .getMe(storedToken)
      .then((profile) => {
        if (!active) return;
        setToken(storedToken);
        setAdmin(profile);
        setStatus("authenticated");
      })
      .catch(() => {
        if (!active) return;
        clearAdminToken();
        setToken(null);
        setAdmin(null);
        setStatus("unauthenticated");
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (payload: AdminLoginRequest) => {
    const res = await adminService.login(payload);
    setAdminToken(res.access_token);
    setToken(res.access_token);
    setAdmin(res.admin);
    setStatus("authenticated");
  }, []);

  const refreshProfile = useCallback(async () => {
    const activeToken = token ?? getAdminToken();
    if (!activeToken) {
      logout();
      return;
    }
    const profile = await adminService.getMe(activeToken);
    setAdmin(profile);
  }, [token, logout]);

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      admin,
      token,
      status,
      login,
      logout,
      refreshProfile,
    }),
    [admin, token, status, login, logout, refreshProfile]
  );

  return (
    <AdminAuthContext.Provider value={value}>
      {children}
    </AdminAuthContext.Provider>
  );
}
