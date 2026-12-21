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
  clearStoredAccessToken,
  getStoredAccessToken,
  setStoredAccessToken,
} from "@/lib/token-storage";
import { authService } from "@/services/auth-service";
import type { Student } from "@/types/api";
import type { AuthContextValue, AuthSession, AuthStatus } from "@/types/auth";

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [student, setStudent] = useState<Student | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  const logout = useCallback(() => {
    clearStoredAccessToken();
    setAccessToken(null);
    setStudent(null);
    setStatus("unauthenticated");
  }, []);

  const setSession = useCallback((session: AuthSession) => {
    setStoredAccessToken(session.accessToken);
    setAccessToken(session.accessToken);
    setStudent(session.student);
    setStatus("authenticated");
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = accessToken ?? getStoredAccessToken();
    if (!token) {
      logout();
      return;
    }
    try {
      const profile = await authService.getMyProfile(token);
      setStudent(profile);
      setAccessToken(token);
      setStatus("authenticated");
    } catch {
      logout();
    }
  }, [accessToken, logout]);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    let active = true;

    async function hydrateSession() {
      const storedToken = getStoredAccessToken();
      if (!storedToken) {
        if (active) setStatus("unauthenticated");
        return;
      }

      try {
        const profile = await authService.getMyProfile(storedToken);
        if (!active) return;
        setAccessToken(storedToken);
        setStudent(profile);
        setStatus("authenticated");
      } catch {
        if (!active) return;
        clearStoredAccessToken();
        setAccessToken(null);
        setStudent(null);
        setStatus("unauthenticated");
      }
    }

    void hydrateSession();
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      student,
      accessToken,
      isAuthenticated: status === "authenticated" && student !== null,
      setSession,
      logout,
      refreshProfile,
    }),
    [status, student, accessToken, setSession, logout, refreshProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
