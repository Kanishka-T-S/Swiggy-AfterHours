"use client";

import { useEffect } from "react";
import type { ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

import { LoadingState } from "@/components/ui";
import { useVendorAuth } from "@/hooks/use-vendor-auth";

export function VendorProtectedRoute({ children }: { children: ReactNode }) {
  const { status, isAuthenticated } = useVendorAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "unauthenticated") {
      const nextParam =
        pathname && pathname !== "/vendor/dashboard"
          ? `?next=${encodeURIComponent(pathname)}`
          : "";
      router.replace(`/vendor/login${nextParam}`);
    }
  }, [status, router, pathname]);

  if (status === "loading" || !isAuthenticated) {
    return <LoadingState message="Checking vendor session..." />;
  }

  return <>{children}</>;
}
