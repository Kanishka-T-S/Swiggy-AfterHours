"use client";

import { Suspense, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Store,
  User,
  UtensilsCrossed,
  X,
} from "lucide-react";

import { Button, StatusBadge } from "@/components/ui";
import { useVendorAuth } from "@/hooks/use-vendor-auth";
import { cn } from "@/lib/cn";

const VENDOR_NAV_ITEMS = [
  { label: "Dashboard", href: "/vendor/dashboard", icon: LayoutDashboard, upcoming: false },
  { label: "Menu Management", href: "/vendor/menu", icon: UtensilsCrossed, upcoming: false },
  { label: "Profile", href: "/vendor/profile", icon: User, upcoming: false },
  { label: "Upcoming Demand", href: "#", icon: ClipboardList, upcoming: true },
  { label: "QR Pickup Scan", href: "#", icon: QrCode, upcoming: true },
];

function VendorNavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { logout } = useVendorAuth();

  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
      {VENDOR_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        if (item.upcoming) {
          return (
            <div
              key={item.label}
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-stone-400 cursor-not-allowed"
              aria-disabled="true"
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
              <span className="text-[10px] rounded-md bg-surface-muted px-1.5 py-0.5 text-stone-500">
                Phase 3C
              </span>
            </div>
          );
        }

        const isActive = pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
              isActive
                ? "bg-brand-soft text-brand"
                : "text-stone-600 hover:bg-surface-muted hover:text-foreground"
            )}
          >
            <Icon
              className={cn(
                "h-4 w-4 shrink-0",
                isActive ? "text-brand" : "text-stone-400"
              )}
              aria-hidden="true"
            />
            <span>{item.label}</span>
          </Link>
        );
      })}

      <div className="pt-4 mt-4 border-t border-border">
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            logout();
          }}
          className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Logout</span>
        </button>
      </div>
    </nav>
  );
}

export function VendorShell({
  children,
  pageTitle,
}: {
  children: ReactNode;
  pageTitle: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { vendor, logout } = useVendorAuth();

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <aside
        className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-surface"
        aria-label="Vendor navigation"
      >
        <div className="flex h-16 items-center gap-3 px-5 border-b border-border">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white shadow-xs">
            <Store className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground truncate">
              Vendor Portal
            </p>
            <p className="text-[11px] font-medium text-brand truncate">
              Swiggy Campus Kitchen
            </p>
          </div>
        </div>
        <Suspense fallback={null}>
          <VendorNavLinks />
        </Suspense>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile vendor navigation"
        >
          <div
            className="fixed inset-0 bg-stone-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-surface border-r border-border shadow-xl">
            <div className="flex h-16 items-center justify-between px-4 border-b border-border">
              <span className="text-sm font-bold">Vendor Portal</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close vendor menu"
                className="rounded-lg p-1.5 text-stone-500 hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <Suspense fallback={null}>
              <VendorNavLinks onNavigate={() => setMobileOpen(false)} />
            </Suspense>
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border bg-surface/95 backdrop-blur-sm px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open vendor menu"
              className="inline-flex lg:hidden items-center justify-center rounded-xl border border-border bg-surface p-2 text-stone-700 hover:bg-surface-muted cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-lg font-semibold text-foreground truncate">
              {pageTitle}
            </h1>
          </div>

          {vendor && (
            <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-2 rounded-xl border border-border bg-surface-muted/60 px-3 py-1.5">
                <Store className="h-4 w-4 text-brand" />
                <span className="text-xs font-medium text-foreground">
                  {vendor.name}
                </span>
                <StatusBadge
                  status={vendor.is_active ? "active" : "inactive"}
                  label={vendor.food_category}
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={logout}
                leftIcon={<LogOut className="h-3.5 w-3.5" />}
              >
                Sign out
              </Button>
            </div>
          )}
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
