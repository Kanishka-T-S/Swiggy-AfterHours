/**
 * Token storage abstraction for the Phase 1 JWT Bearer flow.
 *
 * Security note:
 * The Phase 1 FastAPI backend issues a JWT in JSON and expects
 * `Authorization: Bearer <token>`. Because the backend does not set HttpOnly
 * cookies in Phase 1, we keep the active token in React state and mirror it to
 * `sessionStorage` (tab-scoped, cleared on tab close) rather than `localStorage`.
 */

const SESSION_TOKEN_KEY = "scfw_student_session_token";

export function getStoredAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAccessToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SESSION_TOKEN_KEY, token);
  } catch {
    // Ignore storage quota/privacy-mode errors; in-memory state remains active.
  }
}

export function clearStoredAccessToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // Ignore storage errors on cleanup.
  }
}
