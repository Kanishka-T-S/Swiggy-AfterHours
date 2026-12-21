const VENDOR_SESSION_TOKEN_KEY = "scfw_vendor_session_token";

export function getStoredVendorToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(VENDOR_SESSION_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredVendorToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(VENDOR_SESSION_TOKEN_KEY, token);
  } catch {
    // Ignore storage errors; in-memory state remains active.
  }
}

export function clearStoredVendorToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(VENDOR_SESSION_TOKEN_KEY);
  } catch {
    // Ignore storage errors on cleanup.
  }
}
