"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Utensils } from "lucide-react";

import { cn } from "@/lib/cn";
import { STUDENT_NAV_ITEMS } from "@/lib/navigation";

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside
      className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-surface"
      aria-label="Primary student navigation"
    >
      <div className="flex h-16 items-center gap-3 px-5 border-b border-border">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white shadow-xs">
          <Utensils className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-foreground tracking-tight truncate">
            Campus Food Wallet
          </p>
          <p className="text-[11px] font-medium text-brand truncate">
            Swiggy Campus Ecosystem
          </p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {STUDENT_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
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
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-border">
        <div className="rounded-xl bg-surface-muted px-3 py-2.5">
          <p className="text-xs font-medium text-stone-700">Student Portal</p>
          <p className="text-[11px] text-stone-500 mt-0.5">
            Prepaid meals &amp; credit ledger
          </p>
        </div>
      </div>
    </aside>
  );
}
