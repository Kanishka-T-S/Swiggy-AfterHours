"use client";

import { useEffect } from "react";
import type { ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

import { LoadingState } from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";

export interface ProtectedRouteProps {
  children: ReactNode;
  loginHref?: string;
}

export function ProtectedRoute({
  children,
  loginHref = "/login",
}: ProtectedRouteProps) {
  const { status, isAuthenticated } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "unauthenticated") {
      const nextParam =
        pathname && pathname !== "/"
          ? `?next=${encodeURIComponent(pathname)}`
          : "";
      router.replace(`${loginHref}${nextParam}`);
    }
  }, [status, router, loginHref, pathname]);

  if (status === "loading" || !isAuthenticated) {
    return <LoadingState message="Checking student session..." />;
  }

  return <>{children}</>;
}
