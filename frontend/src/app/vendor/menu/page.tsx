"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  BadgeCheck,
  Edit3,
  Plus,
  Search,
  UtensilsCrossed,
} from "lucide-react";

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
import { VendorShell } from "@/components/vendor/vendor-shell";
import { VendorProtectedRoute } from "@/features/vendor-auth/vendor-protected-route";
import { useVendorAuth } from "@/hooks/use-vendor-auth";
import { ApiError } from "@/lib/api-client";
import { vendorService } from "@/services/vendor-service";
import type { FoodFormat, Meal, MealType } from "@/types/api";

function VendorMenuContent() {
  const { vendor, accessToken } = useVendorAuth();

  const [meals, setMeals] = useState<Meal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | MealType>("all");
  const [availabilityFilter, setAvailabilityFilter] = useState<
    "all" | "available" | "unavailable"
  >("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMeal, setEditingMeal] = useState<Meal | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [mealType, setMealType] = useState<MealType>("lunch");
  const [foodFormat, setFoodFormat] = useState<FoodFormat>("ready_to_eat");
  const [price, setPrice] = useState("");
  const [calories, setCalories] = useState("");
  const [proteinGrams, setProteinGrams] = useState("");
  const [isAvailable, setIsAvailable] = useState(true);

  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!vendor) return;
    let active = true;
    async function loadMeals() {
      try {
        const data = await vendorService.listMyMeals(vendor?.id ?? 0);
        if (!active) return;
        setMeals(data);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load your kitchen menu."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadMeals();
    return () => {
      active = false;
    };
  }, [vendor, reloadTick]);

  const filteredMeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return meals.filter((meal) => {
      if (categoryFilter !== "all" && meal.meal_type !== categoryFilter) {
        return false;
      }
      if (availabilityFilter === "available" && !meal.is_available) {
        return false;
      }
      if (availabilityFilter === "unavailable" && meal.is_available) {
        return false;
      }
      if (q) {
        const matchName = meal.name.toLowerCase().includes(q);
        const matchDesc = (meal.description ?? "").toLowerCase().includes(q);
        if (!matchName && !matchDesc) return false;
      }
      return true;
    });
  }, [meals, searchQuery, categoryFilter, availabilityFilter]);

  function openCreateModal() {
    setEditingMeal(null);
    setName("");
    setDescription("");
    setMealType("lunch");
    setFoodFormat("ready_to_eat");
    setPrice("");
    setCalories("");
    setProteinGrams("");
    setIsAvailable(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(meal: Meal) {
    setEditingMeal(meal);
    setName(meal.name);
    setDescription(meal.description ?? "");
    setMealType(meal.meal_type);
    setFoodFormat(meal.food_format);
    setPrice(String(meal.price));
    setCalories(meal.calories !== null ? String(meal.calories) : "");
    setProteinGrams(
      meal.protein_grams !== null ? String(meal.protein_grams) : ""
    );
    setIsAvailable(meal.is_available);
    setFormError(null);
    setModalOpen(true);
  }

  function closeModal() {
    if (saving) return;
    setModalOpen(false);
    setFormError(null);
  }

  async function handleSaveMeal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken || saving) return;

    const trimmedName = name.trim();
    const numericPrice = Number(price);
    if (trimmedName.length < 2) {
      setFormError("Meal name must be at least 2 characters.");
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setFormError("Price must be a positive number greater than 0.");
      return;
    }
    const parsedCalories =
      calories.trim() !== "" ? Number(calories.trim()) : null;
    if (
      parsedCalories !== null &&
      (!Number.isInteger(parsedCalories) || parsedCalories < 0)
    ) {
      setFormError("Calories must be a non-negative whole number.");
      return;
    }
    const parsedProtein =
      proteinGrams.trim() !== "" ? Number(proteinGrams.trim()) : null;
    if (
      parsedProtein !== null &&
      (!Number.isFinite(parsedProtein) || parsedProtein < 0)
    ) {
      setFormError("Protein must be a non-negative number.");
      return;
    }

    setSaving(true);
    setFormError(null);
    setBannerMessage(null);

    const payload = {
      name: trimmedName,
      description: description.trim() || undefined,
      meal_type: mealType,
      food_format: foodFormat,
      price: numericPrice.toFixed(2),
      calories: parsedCalories,
      protein_grams:
        parsedProtein !== null ? parsedProtein.toFixed(2) : null,
      is_available: isAvailable,
    };

    try {
      if (editingMeal) {
        await vendorService.updateMeal(editingMeal.id, payload, accessToken);
        setBannerMessage(`Updated "${trimmedName}" successfully.`);
      } else {
        await vendorService.createMeal(payload, accessToken);
        setBannerMessage(`Added "${trimmedName}" to your menu.`);
      }
      setModalOpen(false);
      setReloadTick((prev) => prev + 1);
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.detail : "Unable to save meal."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleAvailability(meal: Meal) {
    if (!accessToken || togglingId !== null) return;
    setTogglingId(meal.id);
    setBannerMessage(null);
    setError(null);

    try {
      const updated = await vendorService.updateMeal(
        meal.id,
        { is_available: !meal.is_available },
        accessToken
      );
      setMeals((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setBannerMessage(
        `"${updated.name}" is now ${
          updated.is_available ? "available" : "unavailable"
        }.`
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : "Unable to update meal availability."
      );
    } finally {
      setTogglingId(null);
    }
  }

  if (loading) {
    return <LoadingState message="Loading vendor menu..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load menu"
        message={error}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="space-y-6">
      {bannerMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <BadgeCheck className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>{bannerMessage}</span>
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">
            Kitchen Menu Catalog
          </h2>
          <p className="text-sm text-stone-500 mt-0.5">
            Create, edit, and control availability for your meals.
          </p>
        </div>
        <Button
          variant="primary"
          onClick={openCreateModal}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Add New Meal
        </Button>
      </div>

      <Card>
        <CardContent className="p-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input
            placeholder="Search meal name..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
          <select
            aria-label="Filter by meal category"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as "all" | MealType)
            }
            className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
          >
            <option value="all">All Categories</option>
            <option value="breakfast">Breakfast</option>
            <option value="lunch">Lunch</option>
            <option value="dinner">Dinner</option>
            <option value="snacks">Snacks</option>
          </select>
          <select
            aria-label="Filter by availability"
            value={availabilityFilter}
            onChange={(e) =>
              setAvailabilityFilter(
                e.target.value as "all" | "available" | "unavailable"
              )
            }
            className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
          >
            <option value="all">All Availability</option>
            <option value="available">Available Only</option>
            <option value="unavailable">Unavailable Only</option>
          </select>
        </CardContent>
      </Card>

      {filteredMeals.length === 0 ? (
        <EmptyState
          title="No meals found"
          description="Add a new meal to your kitchen catalog or clear your current filters."
          icon={<UtensilsCrossed className="h-6 w-6" />}
          action={
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              Add New Meal
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredMeals.map((meal) => (
            <Card key={meal.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-brand-soft px-2.5 py-1 text-xs font-medium capitalize text-orange-800">
                      {meal.meal_type}
                    </span>
                    <StatusBadge
                      status={meal.is_available ? "active" : "inactive"}
                      label={meal.is_available ? "Available" : "Unavailable"}
                    />
                  </div>
                  <span className="text-base font-bold text-foreground">
                    ₹{Number(meal.price).toFixed(2)}
                  </span>
                </div>
                <CardTitle className="mt-2">{meal.name}</CardTitle>
                <CardDescription>
                  {meal.description ?? "No description provided."}
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3 pt-0">
                <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                  <span className="capitalize">
                    {meal.food_format.replace(/_/g, " ")}
                  </span>
                  {meal.calories !== null && <span>{meal.calories} kcal</span>}
                  {meal.protein_grams !== null && (
                    <span>{meal.protein_grams}g protein</span>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-3 border-t border-border">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => openEditModal(meal)}
                    leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                  >
                    Edit
                  </Button>
                  <Button
                    variant={meal.is_available ? "secondary" : "primary"}
                    size="sm"
                    className="flex-1"
                    isLoading={togglingId === meal.id}
                    onClick={() => void handleToggleAvailability(meal)}
                  >
                    {meal.is_available ? "Disable" : "Enable"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={closeModal}
        title={editingMeal ? `Edit "${editingMeal.name}"` : "Add New Meal"}
        description="All fields match the Campus Food Wallet meal catalog schema."
      >
        <form onSubmit={handleSaveMeal} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              {formError}
            </div>
          )}

          <Input
            label="Meal Name"
            placeholder="e.g., Paneer Tikka Bowl"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <div className="space-y-1.5">
            <label
              htmlFor="meal_desc"
              className="text-sm font-medium text-stone-800"
            >
              Description (optional)
            </label>
            <textarea
              id="meal_desc"
              rows={2}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="meal_type"
                className="text-sm font-medium text-stone-800"
              >
                Meal Type
              </label>
              <select
                id="meal_type"
                value={mealType}
                onChange={(e) => setMealType(e.target.value as MealType)}
                className="w-full h-10 rounded-xl border border-border bg-surface px-3 text-sm"
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="dinner">Dinner</option>
                <option value="snacks">Snacks</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="food_format"
                className="text-sm font-medium text-stone-800"
              >
                Food Format
              </label>
              <select
                id="food_format"
                value={foodFormat}
                onChange={(e) => setFoodFormat(e.target.value as FoodFormat)}
                className="w-full h-10 rounded-xl border border-border bg-surface px-3 text-sm"
              >
                <option value="ready_to_eat">Ready to Eat</option>
                <option value="ready_to_cook">Ready to Cook</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Price (₹)"
              type="number"
              step="0.01"
              min="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
            />
            <Input
              label="Calories (opt)"
              type="number"
              min="0"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
            />
            <Input
              label="Protein g (opt)"
              type="number"
              step="0.1"
              min="0"
              value={proteinGrams}
              onChange={(e) => setProteinGrams(e.target.value)}
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isAvailable}
              onChange={(e) => setIsAvailable(e.target.checked)}
              className="rounded border-border text-brand"
            />
            Available for campus ordering
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={closeModal}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={saving}>
              {editingMeal ? "Save Changes" : "Create Meal"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function VendorMenuPage() {
  return (
    <VendorProtectedRoute>
      <VendorShell pageTitle="Menu Management">
        <VendorMenuContent />
      </VendorShell>
    </VendorProtectedRoute>
  );
}
