"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Coins,
  Store,
  UtensilsCrossed,
  Wallet as WalletIcon,
} from "lucide-react";

import { AppShell } from "@/components/layout";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  StatusBadge,
} from "@/components/ui";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { mealService } from "@/services/meal-service";
import { walletService } from "@/services/wallet-service";
import type { Meal, Vendor, Wallet, WalletTransaction } from "@/types/api";

const TX_PAGE_SIZE = 15;

const TRANSACTION_TYPE_LABELS: Record<
  WalletTransaction["transaction_type"],
  string
> = {
  absence_credit: "Absence Credit",
  meal_redemption: "Meal Redemption",
  subscription_debit: "Subscription Debit",
  refund: "Refund",
  admin_adjustment: "Admin Adjustment",
};

function formatInr(value: string | number): string {
  const num = Number(value);
  return `₹${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `redeem-${crypto.randomUUID()}`;
  }
  return `redeem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function WalletContent() {
  const { accessToken } = useAuth();

  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [allTransactionsForTotals, setAllTransactionsForTotals] = useState<
    WalletTransaction[]
  >([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [page, setPage] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [selectedMeal, setSelectedMeal] = useState<Meal | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>("");
  const [redeeming, setRedeeming] = useState(false);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemSuccess, setRedeemSuccess] = useState<string | null>(null);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;

    async function loadWalletData() {
      try {
        const [walletData, pagedTx, summaryTx, mealsData, vendorsData] =
          await Promise.all([
            walletService.getMyWallet(accessToken ?? undefined),
            walletService.listMyTransactions(
              accessToken ?? undefined,
              TX_PAGE_SIZE,
              page * TX_PAGE_SIZE
            ),
            walletService.listMyTransactions(accessToken ?? undefined, 100, 0),
            mealService.listMeals({ is_available: true, limit: 50 }),
            mealService.listVendors({ is_active: true, limit: 100 }),
          ]);
        if (!active) return;
        setWallet(walletData);
        setTransactions(pagedTx);
        setAllTransactionsForTotals(summaryTx);
        setMeals(mealsData);
        setVendors(vendorsData);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load your campus food wallet."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadWalletData();
    return () => {
      active = false;
    };
  }, [accessToken, page, reloadTick]);

  const vendorById = useMemo(
    () => new Map(vendors.map((v) => [v.id, v])),
    [vendors]
  );

  const { totalCredits, totalDebits } = useMemo(() => {
    let credits = 0;
    let debits = 0;
    for (const tx of allTransactionsForTotals) {
      const amt = Number(tx.amount);
      if (!Number.isFinite(amt)) continue;
      if (tx.direction === "credit") credits += amt;
      else if (tx.direction === "debit") debits += amt;
    }
    return { totalCredits: credits, totalDebits: debits };
  }, [allTransactionsForTotals]);

  function openRedeemModal(meal: Meal) {
    setSelectedMeal(meal);
    setIdempotencyKey(generateIdempotencyKey());
    setRedeemError(null);
  }

  function closeRedeemModal() {
    if (redeeming) return;
    setSelectedMeal(null);
    setRedeemError(null);
  }

  async function confirmRedeem() {
    if (!accessToken || !selectedMeal || redeeming) return;
    setRedeeming(true);
    setRedeemError(null);
    setRedeemSuccess(null);

    try {
      const tx = await walletService.redeemMeal(
        {
          meal_id: selectedMeal.id,
          idempotency_key: idempotencyKey,
        },
        accessToken
      );
      setRedeemSuccess(
        `Redeemed "${selectedMeal.name}" for ${formatInr(tx.amount)}. Updated balance: ${formatInr(tx.balance_after)}.`
      );
      setSelectedMeal(null);
      setPage(0);
      setReloadTick((prev) => prev + 1);
    } catch (err) {
      setRedeemError(
        err instanceof ApiError
          ? err.detail
          : "Unable to complete meal redemption."
      );
    } finally {
      setRedeeming(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading campus food wallet..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load wallet"
        message={error}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="space-y-6">
      {redeemSuccess && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <BadgeCheck className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>{redeemSuccess}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="border-orange-200/80">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <WalletIcon className="h-5 w-5" />
              </div>
              <StatusBadge status="active" label="Available" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Wallet Balance
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {formatInr(wallet?.balance ?? "0.00")}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Internal campus meal credits
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <ArrowDownLeft className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Total Credits Received
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {formatInr(totalCredits)}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              From up to 100 recent ledger entries
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <ArrowUpRight className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-medium uppercase tracking-wider text-stone-500">
              Total Debits Spent
            </p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {formatInr(totalDebits)}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Meal redemptions &amp; adjustments
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle>Transaction Ledger</CardTitle>
              <CardDescription>
                Auditable history of meal credits and redemptions
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.max(0, p - 1));
                }}
                leftIcon={<ChevronLeft className="h-4 w-4" />}
              >
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={transactions.length < TX_PAGE_SIZE}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => p + 1);
                }}
                rightIcon={<ChevronRight className="h-4 w-4" />}
              >
                Next
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {transactions.length === 0 ? (
              <EmptyState
                title="No wallet transactions yet"
                description="Absence credits and meal redemptions will appear here automatically."
                icon={<Coins className="h-6 w-6" />}
              />
            ) : (
              <ul className="divide-y divide-border">
                {transactions.map((tx) => {
                  const isCredit = tx.direction === "credit";
                  return (
                    <li
                      key={tx.id}
                      className="py-3.5 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {TRANSACTION_TYPE_LABELS[tx.transaction_type] ??
                              tx.transaction_type}
                          </span>
                          <StatusBadge
                            status={isCredit ? "credited" : "scheduled"}
                            label={tx.direction}
                            tone={isCredit ? "success" : "warning"}
                          />
                        </div>
                        <p className="text-xs text-stone-600">
                          {tx.description ?? "Wallet ledger entry"}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          {formatDateTime(tx.created_at)}
                        </p>
                      </div>
                      <div className="text-left sm:text-right">
                        <p
                          className={`text-sm font-bold ${
                            isCredit ? "text-emerald-700" : "text-foreground"
                          }`}
                        >
                          {isCredit ? "+" : "-"}
                          {formatInr(tx.amount)}
                        </p>
                        <p className="text-xs text-stone-500">
                          Balance: {formatInr(tx.balance_after)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Redeem Credits for a Meal</CardTitle>
            <CardDescription>
              Use your earned absence credits on available campus meals
            </CardDescription>
          </CardHeader>
          <CardContent>
            {meals.length === 0 ? (
              <EmptyState
                title="No redeemable meals"
                description="No available catalog meals are listed right now."
                icon={<UtensilsCrossed className="h-6 w-6" />}
              />
            ) : (
              <ul className="space-y-3">
                {meals.slice(0, 8).map((meal) => {
                  const vendor = vendorById.get(meal.vendor_id);
                  return (
                    <li
                      key={meal.id}
                      className="rounded-xl border border-border p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-semibold text-foreground truncate">
                          {meal.name}
                        </p>
                        <p className="text-xs text-stone-500 inline-flex items-center gap-1 truncate">
                          <Store className="h-3 w-3 shrink-0" />
                          {vendor?.name ?? `Vendor #${meal.vendor_id}`}
                        </p>
                        <p className="text-xs font-medium text-brand">
                          {formatInr(meal.price)} &middot;{" "}
                          <span className="capitalize">{meal.meal_type}</span>
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openRedeemModal(meal)}
                      >
                        Redeem
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Modal
        isOpen={selectedMeal !== null}
        onClose={closeRedeemModal}
        title="Confirm Meal Redemption"
        description="Review the meal credit deduction before confirming."
      >
        {selectedMeal && (
          <div className="space-y-4">
            {redeemError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {redeemError}
              </div>
            )}

            <div className="rounded-xl bg-surface-muted p-4 space-y-1.5 text-sm">
              <p className="font-semibold text-foreground">
                {selectedMeal.name}
              </p>
              <p className="text-xs text-stone-500">
                Vendor:{" "}
                {vendorById.get(selectedMeal.vendor_id)?.name ??
                  `Vendor #${selectedMeal.vendor_id}`}
              </p>
              <div className="flex items-center justify-between pt-2 border-t border-border">
                <span className="text-xs text-stone-600">Debit Amount</span>
                <span className="font-bold text-foreground">
                  {formatInr(selectedMeal.price)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-stone-600">
                  Current Wallet Balance
                </span>
                <span className="font-semibold text-foreground">
                  {formatInr(wallet?.balance ?? "0.00")}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                onClick={closeRedeemModal}
                disabled={redeeming}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                isLoading={redeeming}
                onClick={() => void confirmRedeem()}
              >
                Confirm Redemption
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function WalletPage() {
  return (
    <AppShell pageTitle="Food Wallet">
      <ProtectedRoute>
        <WalletContent />
      </ProtectedRoute>
    </AppShell>
  );
}
