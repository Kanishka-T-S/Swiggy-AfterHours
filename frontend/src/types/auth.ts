import type { Student } from "./api";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AuthSession {
  accessToken: string;
  student: Student;
}

export interface AuthContextValue {
  status: AuthStatus;
  student: Student | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  setSession: (session: AuthSession) => void;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}
