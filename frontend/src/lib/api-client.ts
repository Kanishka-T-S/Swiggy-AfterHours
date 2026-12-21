import { getStoredAccessToken } from "./token-storage";

const DEFAULT_API_URL = "http://localhost:8000";

export function getApiBaseUrl(): string {
  // In the browser, use same-origin relative paths proxied by Next.js rewrites
  // so FastAPI requests avoid cross-origin CORS issues without modifying backend code.
  if (typeof window !== "undefined") {
    return "";
  }
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim();
  const base = raw && raw.length > 0 ? raw : DEFAULT_API_URL;
  return base.replace(/\/+$/, "");
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export type AuthScope = "student" | "vendor" | "admin";
type UnauthorizedHandler = () => void;

const unauthorizedHandlers: Record<AuthScope, UnauthorizedHandler | null> = {
  student: null,
  vendor: null,
  admin: null,
};

export function setUnauthorizedHandler(
  handler: UnauthorizedHandler | null,
  scope: AuthScope = "student"
): void {
  unauthorizedHandlers[scope] = handler;
}

export interface RequestOptions extends Omit<RequestInit, "body"> {
  token?: string | null;
  body?: unknown;
  skipAuth?: boolean;
  authScope?: AuthScope;
}

interface ValidationDetailItem {
  msg?: string;
}

function extractErrorDetail(payload: unknown, status: number): string {
  if (payload && typeof payload === "object" && "detail" in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === "string") {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const messages = detail
        .map((item: ValidationDetailItem) => item?.msg)
        .filter((msg): msg is string => typeof msg === "string");
      if (messages.length > 0) {
        return messages.join("; ");
      }
    }
  }

  switch (status) {
    case 401:
      return "Your session has expired or is invalid. Please sign in again.";
    case 403:
      return "You do not have permission to perform this action.";
    case 404:
      return "The requested resource was not found.";
    case 500:
      return "An internal server error occurred. Please try again later.";
    default:
      return `Request failed with status ${status}.`;
  }
}

async function request<TResponse>(
  path: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  options: RequestOptions = {}
): Promise<TResponse> {
  const {
    token,
    body,
    skipAuth = false,
    authScope = "student",
    headers: customHeaders,
    ...init
  } = options;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;

  const headers = new Headers(customHeaders);
  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  if (body !== undefined && !(body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  if (!skipAuth) {
    const authToken = token ?? getStoredAccessToken();
    if (authToken) {
      headers.set("Authorization", `Bearer ${authToken}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      method,
      headers,
      body:
        body === undefined
          ? undefined
          : body instanceof FormData
            ? body
            : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      "Unable to reach the Campus Food Wallet server. Check that the backend is running."
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    if (response.status === 401 && !skipAuth) {
      const handler = unauthorizedHandlers[authScope];
      if (handler) {
        handler();
      }
    }
    throw new ApiError(
      response.status,
      extractErrorDetail(payload, response.status)
    );
  }

  return payload as TResponse;
}

export const apiClient = {
  get<TResponse>(path: string, options?: RequestOptions): Promise<TResponse> {
    return request<TResponse>(path, "GET", options);
  },
  post<TResponse>(
    path: string,
    body?: unknown,
    options?: RequestOptions
  ): Promise<TResponse> {
    return request<TResponse>(path, "POST", { ...options, body });
  },
  patch<TResponse>(
    path: string,
    body?: unknown,
    options?: RequestOptions
  ): Promise<TResponse> {
    return request<TResponse>(path, "PATCH", { ...options, body });
  },
  delete<TResponse>(path: string, options?: RequestOptions): Promise<TResponse> {
    return request<TResponse>(path, "DELETE", options);
  },
};
