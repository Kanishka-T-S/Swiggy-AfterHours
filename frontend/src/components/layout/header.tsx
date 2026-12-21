"use client";

import Link from "next/link";
import { LogOut, Menu, UserCircle2, Utensils } from "lucide-react";

import { Button, StatusBadge } from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";

export interface HeaderProps {
  onOpenMobileNav: () => void;
  pageTitle?: string;
}

export function Header({ onOpenMobileNav, pageTitle }: HeaderProps) {
  const { isAuthenticated, student, logout } = useAuth();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border bg-surface/95 backdrop-blur-sm px-4 sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="inline-flex lg:hidden items-center justify-center rounded-xl border border-border bg-surface p-2 text-stone-700 hover:bg-surface-muted cursor-pointer"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2 lg:hidden">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white">
            <Utensils className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="text-sm font-bold text-foreground truncate">
            Campus Food Wallet
          </span>
        </div>

        {pageTitle && (
          <h1 className="hidden lg:block text-lg font-semibold text-foreground truncate">
            {pageTitle}
          </h1>
        )}
      </div>

      <div className="flex items-center gap-3">
        {isAuthenticated && student ? (
          <>
            <div className="hidden sm:flex items-center gap-2 rounded-xl border border-border bg-surface-muted/60 px-3 py-1.5">
              <UserCircle2
                className="h-4 w-4 text-brand"
                aria-hidden="true"
              />
              <span className="text-xs font-medium text-foreground">
                {student.name}
              </span>
              <StatusBadge status="active" label={student.registration_number} />
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={logout}
              leftIcon={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Sign out
            </Button>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <Link href="/login">
              <Button variant="outline" size="sm">
                Sign in
              </Button>
            </Link>
            <Link href="/register">
              <Button variant="primary" size="sm">
                Register
              </Button>
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
