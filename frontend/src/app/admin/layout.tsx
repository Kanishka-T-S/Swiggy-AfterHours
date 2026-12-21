import type { ReactNode } from "react";
import { AdminAuthProvider } from "@/features/admin-auth/admin-auth-context";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminAuthProvider>{children}</AdminAuthProvider>;
}
