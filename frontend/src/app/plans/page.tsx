"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Calendar, Clock, Percent, Utensils } from "lucide-react";

import { AppShell } from "@/components/layout";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from "@/components/ui";
import { ApiError } from "@/lib/api-client";
import { subscriptionService } from "@/services/subscription-service";
import type { DurationType, MealPlan } from "@/types/api";

type DurationFilter = "all" | DurationType;

export default function MealPlansPage() {
  const [plans, setPlans] = useState<MealPlan[]>([]);
  const [durationFilter, setDurationFilter] = useState<DurationFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function fetchPlans() {
      try {
        const data = await subscriptionService.listMealPlans({
          is_active: true,
          duration_type:
            durationFilter === "all" ? undefined : durationFilter,
        });
        if (!active) return;
        setPlans(data);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load campus meal plans."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void fetchPlans();
    return () => {
      active = false;
    };
  }, [durationFilter, reloadTick]);

  return (
    <AppShell pageTitle="Meal Plans">
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              Campus Meal Plans
            </h2>
            <p className="text-sm text-stone-500 mt-1">
              Choose a flexible prepaid plan with automatic scheduling and
              cutoff-protected absence credits.
            </p>
          </div>

          <div
            className="inline-flex rounded-xl border border-border bg-surface p-1 gap-1 self-start"
            role="group"
            aria-label="Filter plans by duration"
          >
            {(["all", "weekly", "monthly", "custom"] as DurationFilter[]).map(
              (filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setDurationFilter(filter);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                    durationFilter === filter
                      ? "bg-brand text-white"
                      : "text-stone-600 hover:bg-surface-muted"
                  }`}
                >
                  {filter}
                </button>
              )
            )}
          </div>
        </div>

        {loading ? (
          <LoadingState message="Loading campus meal plans..." />
        ) : error ? (
          <ErrorState
            title="Could not load meal plans"
            message={error}
            onRetry={retryLoad}
          />
        ) : plans.length === 0 ? (
          <EmptyState
            title="No meal plans available"
            description="No active meal plans match this duration filter right now."
            icon={<Utensils className="h-6 w-6" />}
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {plans.map((plan) => (
              <Card key={plan.id} className="flex flex-col justify-between">
                <div>
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <StatusBadge
                        status={plan.is_active ? "active" : "inactive"}
                        label={plan.duration_type}
                      />
                      <span className="text-lg font-bold text-foreground">
                        ₹{Number(plan.price).toFixed(2)}
                      </span>
                    </div>
                    <CardTitle className="mt-3 text-lg">{plan.name}</CardTitle>
                    <CardDescription>
                      {plan.description ??
                        "Flexible campus subscription with scheduled pickups."}
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="space-y-3 text-xs text-stone-600">
                    <div className="flex flex-wrap gap-1.5">
                      {plan.included_meal_types.map((mealType) => (
                        <span
                          key={mealType}
                          className="rounded-lg bg-brand-soft px-2.5 py-1 font-medium capitalize text-orange-800"
                        >
                          {mealType}
                        </span>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-stone-400" />
                        {plan.duration_days} days
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Percent className="h-3.5 w-3.5 text-stone-400" />
                        {Number(plan.absence_credit_percentage)}% credit
                      </span>
                      <span className="inline-flex items-center gap-1.5 col-span-2">
                        <Clock className="h-3.5 w-3.5 text-stone-400" />
                        Absence cutoff: {plan.cutoff_hours_before_meal}h before
                        meal
                      </span>
                    </div>
                  </CardContent>
                </div>

                <CardFooter>
                  <span className="text-xs text-stone-500 capitalize">
                    {plan.allowed_food_formats
                      .map((f) => f.replace(/_/g, " "))
                      .join(", ")}
                  </span>
                  <Link href={`/plans/${plan.id}`}>
                    <Button
                      variant="primary"
                      size="sm"
                      rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                    >
                      View &amp; Subscribe
                    </Button>
                  </Link>
                </CardFooter>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
