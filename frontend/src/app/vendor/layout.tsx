import type { ReactNode } from "react";

import { VendorAuthProvider } from "@/features/vendor-auth/vendor-auth-context";

export default function VendorRootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <VendorAuthProvider>{children}</VendorAuthProvider>;
}
