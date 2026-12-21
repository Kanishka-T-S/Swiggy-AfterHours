"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FilterX, Search, Store, UtensilsCrossed } from "lucide-react";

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
  Input,
  LoadingState,
  Modal,
  StatusBadge,
} from "@/components/ui";
import { ApiError } from "@/lib/api-client";
import { mealService } from "@/services/meal-service";
import type { FoodFormat, Meal, MealType, Vendor } from "@/types/api";

type SortOption = "name_asc" | "price_asc" | "price_desc";

export default function DiscoverMealsPage() {
  const [meals, setMeals] = useState<Meal[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [mealTypeFilter, setMealTypeFilter] = useState<"all" | MealType>("all");
  const [formatFilter, setFormatFilter] = useState<"all" | FoodFormat>("all");
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [maxPrice, setMaxPrice] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("name_asc");
  const [selectedMeal, setSelectedMeal] = useState<Meal | null>(null);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadCatalog() {
      try {
        const [mealsData, vendorsData] = await Promise.all([
          mealService.listMeals({ limit: 100 }),
          mealService.listVendors({ limit: 100 }),
        ]);
        if (!active) return;
        setMeals(mealsData);
        setVendors(vendorsData);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load campus vendors and meals."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadCatalog();
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const vendorById = useMemo(
    () => new Map(vendors.map((v) => [v.id, v])),
    [vendors]
  );

  const filteredMeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const maxPriceNum = maxPrice.trim() ? Number(maxPrice) : null;

    const list = meals.filter((meal) => {
      if (onlyAvailable && !meal.is_available) return false;
      if (mealTypeFilter !== "all" && meal.meal_type !== mealTypeFilter) {
        return false;
      }
      if (formatFilter !== "all" && meal.food_format !== formatFilter) {
        return false;
      }
      if (
        maxPriceNum !== null &&
        Number.isFinite(maxPriceNum) &&
        Number(meal.price) > maxPriceNum
      ) {
        return false;
      }
      if (q) {
        const vendorName =
          vendorById.get(meal.vendor_id)?.name.toLowerCase() ?? "";
        const matchesMeal = meal.name.toLowerCase().includes(q);
        const matchesVendor = vendorName.includes(q);
        if (!matchesMeal && !matchesVendor) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "price_asc") return Number(a.price) - Number(b.price);
      if (sortBy === "price_desc") return Number(b.price) - Number(a.price);
      return a.name.localeCompare(b.name);
    });
  }, [
    meals,
    vendorById,
    searchQuery,
    mealTypeFilter,
    formatFilter,
    onlyAvailable,
    maxPrice,
    sortBy,
  ]);

  function clearFilters() {
    setSearchQuery("");
    setMealTypeFilter("all");
    setFormatFilter("all");
    setOnlyAvailable(true);
    setMaxPrice("");
    setSortBy("name_asc");
  }

  return (
    <AppShell pageTitle="Discover Meals">
      <div className="space-y-6">
        {loading ? (
          <LoadingState message="Loading campus vendors and meal catalog..." />
        ) : error ? (
          <ErrorState
            title="Could not load meal catalog"
            message={error}
            onRetry={retryLoad}
          />
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Participating Campus Vendors</CardTitle>
                <CardDescription>
                  Active kitchens connected to Swiggy Campus Food Wallet
                </CardDescription>
              </CardHeader>
              <CardContent>
                {vendors.length === 0 ? (
                  <p className="text-sm text-stone-500">
                    No participating vendors registered yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {vendors.map((vendor) => (
                      <div
                        key={vendor.id}
                        className="rounded-xl border border-border p-3.5 flex items-start justify-between gap-2"
                      >
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-foreground inline-flex items-center gap-1.5">
                            <Store className="h-4 w-4 text-brand" />
                            {vendor.name}
                          </p>
                          <p className="text-xs text-stone-500">
                            {vendor.food_category}
                          </p>
                        </div>
                        <StatusBadge
                          status={vendor.is_active ? "active" : "inactive"}
                          label={vendor.is_active ? "Open" : "Inactive"}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Filter &amp; Search Meals</CardTitle>
                <CardDescription>
                  Client-side filtering across loaded campus meals
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <Input
                    placeholder="Search meal or vendor..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    leftIcon={<Search className="h-4 w-4" />}
                  />
                  <select
                    aria-label="Filter by meal type"
                    value={mealTypeFilter}
                    onChange={(e) =>
                      setMealTypeFilter(e.target.value as "all" | MealType)
                    }
                    className="h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground"
                  >
                    <option value="all">All Meal Types</option>
                    <option value="breakfast">Breakfast</option>
                    <option value="lunch">Lunch</option>
                    <option value="dinner">Dinner</option>
                    <option value="snacks">Snacks</option>
                  </select>
                  <select
                    aria-label="Filter by food format"
                    value={formatFilter}
                    onChange={(e) =>
                      setFormatFilter(e.target.value as "all" | FoodFormat)
                    }
                    className="h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground"
                  >
                    <option value="all">All Formats</option>
                    <option value="ready_to_eat">Ready to Eat</option>
                    <option value="ready_to_cook">Ready to Cook</option>
                  </select>
                  <Input
                    type="number"
                    min="0"
                    placeholder="Max price (₹)"
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                  />
                  <select
                    aria-label="Sort meals"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground"
                  >
                    <option value="name_asc">Sort: Name (A–Z)</option>
                    <option value="price_asc">Sort: Price (Low–High)</option>
                    <option value="price_desc">Sort: Price (High–Low)</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyAvailable}
                      onChange={(e) => setOnlyAvailable(e.target.checked)}
                      className="rounded border-border text-brand focus:ring-brand"
                    />
                    Show available meals only
                  </label>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearFilters}
                    leftIcon={<FilterX className="h-3.5 w-3.5" />}
                  >
                    Clear Filters
                  </Button>
                </div>
              </CardContent>
            </Card>

            {filteredMeals.length === 0 ? (
              <EmptyState
                title="No matching meals found"
                description="Try clearing or adjusting your search and filter criteria."
                icon={<UtensilsCrossed className="h-6 w-6" />}
                action={
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Reset Filters
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredMeals.map((meal) => {
                  const vendor = vendorById.get(meal.vendor_id);
                  return (
                    <Card key={meal.id} className="flex flex-col justify-between">
                      <CardHeader>
                        <div className="flex items-start justify-between gap-2">
                          <span className="rounded-lg bg-brand-soft px-2.5 py-1 text-xs font-medium capitalize text-orange-800">
                            {meal.meal_type}
                          </span>
                          <span className="text-base font-bold text-foreground">
                            ₹{Number(meal.price).toFixed(2)}
                          </span>
                        </div>
                        <CardTitle className="mt-2">{meal.name}</CardTitle>
                        <CardDescription>
                          {vendor?.name ?? `Vendor #${meal.vendor_id}`} &middot;{" "}
                          <span className="capitalize">
                            {meal.food_format.replace(/_/g, " ")}
                          </span>
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="flex items-center justify-between pt-0">
                        <StatusBadge
                          status={meal.is_available ? "active" : "inactive"}
                          label={meal.is_available ? "Available" : "Unavailable"}
                        />
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedMeal(meal)}
                        >
                          Details
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </>
        )}

        <Modal
          isOpen={selectedMeal !== null}
          onClose={() => setSelectedMeal(null)}
          title={selectedMeal?.name ?? "Meal Details"}
          description={
            selectedMeal
              ? vendorById.get(selectedMeal.vendor_id)?.name ??
                `Vendor #${selectedMeal.vendor_id}`
              : undefined
          }
        >
          {selectedMeal && (
            <div className="space-y-4 text-sm">
              {selectedMeal.description && (
                <p className="text-stone-600">{selectedMeal.description}</p>
              )}
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-muted p-4 text-xs">
                <div>
                  <p className="text-stone-500">Category</p>
                  <p className="font-semibold capitalize">
                    {selectedMeal.meal_type}
                  </p>
                </div>
                <div>
                  <p className="text-stone-500">Format</p>
                  <p className="font-semibold capitalize">
                    {selectedMeal.food_format.replace(/_/g, " ")}
                  </p>
                </div>
                <div>
                  <p className="text-stone-500">Price</p>
                  <p className="font-semibold">
                    ₹{Number(selectedMeal.price).toFixed(2)}
                  </p>
                </div>
                <div>
                  <p className="text-stone-500">Nutrition</p>
                  <p className="font-semibold">
                    {selectedMeal.calories !== null
                      ? `${selectedMeal.calories} kcal`
                      : "Not provided"}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <Link href="/plans">
                  <Button variant="primary" size="sm">
                    Browse Meal Plans
                  </Button>
                </Link>
              </div>
            </div>
          )}
        </Modal>
      </div>
    </AppShell>
  );
}
