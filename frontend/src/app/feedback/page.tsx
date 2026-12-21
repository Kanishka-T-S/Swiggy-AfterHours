"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { BadgeCheck, Lightbulb, MessageSquare, Star } from "lucide-react";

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
  StatusBadge,
} from "@/components/ui";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { feedbackService } from "@/services/feedback-service";
import { mealService } from "@/services/meal-service";
import { subscriptionService } from "@/services/subscription-service";
import { votingService } from "@/services/voting-service";
import type {
  Meal,
  MealFeedback,
  MealSchedule,
  MealSuggestion,
  MealType,
} from "@/types/api";

function FeedbackContent() {
  const { accessToken } = useAuth();

  const [collectedSchedules, setCollectedSchedules] = useState<MealSchedule[]>(
    []
  );
  const [meals, setMeals] = useState<Meal[]>([]);
  const [myFeedback, setMyFeedback] = useState<MealFeedback[]>([]);
  const [suggestions, setSuggestions] = useState<MealSuggestion[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [selectedScheduleId, setSelectedScheduleId] = useState("");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [qualityIssue, setQualityIssue] = useState(false);
  const [issueCategory, setIssueCategory] = useState("");
  const [submittingFb, setSubmittingFb] = useState(false);
  const [fbError, setFbError] = useState<string | null>(null);
  const [fbSuccess, setFbSuccess] = useState<string | null>(null);

  const [dishName, setDishName] = useState("");
  const [suggestionMealType, setSuggestionMealType] =
    useState<MealType>("lunch");
  const [dishDesc, setDishDesc] = useState("");
  const [submittingSug, setSubmittingSug] = useState(false);
  const [sugError, setSugError] = useState<string | null>(null);
  const [sugSuccess, setSugSuccess] = useState<string | null>(null);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    async function loadData() {
      try {
        const [scheds, mealsData, fbList, sugList] = await Promise.all([
          subscriptionService.listMySchedules(
            { status: "collected", limit: 100 },
            accessToken ?? undefined
          ),
          mealService.listMeals({ limit: 100 }),
          feedbackService.listMyFeedback(accessToken ?? undefined),
          votingService.listSuggestions(),
        ]);
        if (!active) return;
        setCollectedSchedules(scheds);
        setMeals(mealsData);
        setMyFeedback(fbList);
        setSuggestions(sugList);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load feedback and suggestions."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadData();
    return () => {
      active = false;
    };
  }, [accessToken, reloadTick]);

  const mealById = useMemo(
    () => new Map(meals.map((m) => [m.id, m])),
    [meals]
  );

  const ratedScheduleIds = useMemo(
    () => new Set(myFeedback.map((f) => f.meal_schedule_id)),
    [myFeedback]
  );

  const unratedCollected = useMemo(
    () => collectedSchedules.filter((s) => !ratedScheduleIds.has(s.id)),
    [collectedSchedules, ratedScheduleIds]
  );

  async function handleSubmitFeedback(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken || submittingFb) return;
    const schedId = Number(selectedScheduleId || unratedCollected[0]?.id);
    if (!Number.isFinite(schedId) || schedId <= 0) {
      setFbError("Select a collected meal to rate.");
      return;
    }

    setSubmittingFb(true);
    setFbError(null);
    setFbSuccess(null);
    try {
      await feedbackService.submitFeedback(
        {
          meal_schedule_id: schedId,
          rating,
          comment: comment.trim() || undefined,
          quality_issue_reported: qualityIssue,
          issue_category: qualityIssue
            ? issueCategory.trim() || "General Quality"
            : undefined,
        },
        accessToken
      );
      setFbSuccess("Feedback submitted! Thank you for rating your meal.");
      setComment("");
      setQualityIssue(false);
      setIssueCategory("");
      setSelectedScheduleId("");
      setReloadTick((prev) => prev + 1);
    } catch (err) {
      setFbError(
        err instanceof ApiError ? err.detail : "Unable to submit feedback."
      );
    } finally {
      setSubmittingFb(false);
    }
  }

  async function handleSubmitSuggestion(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken || submittingSug) return;
    if (dishName.trim().length < 2) {
      setSugError("Dish name must be at least 2 characters.");
      return;
    }

    setSubmittingSug(true);
    setSugError(null);
    setSugSuccess(null);
    try {
      await votingService.createSuggestion(
        {
          dish_name: dishName.trim(),
          meal_type: suggestionMealType,
          description: dishDesc.trim() || undefined,
        },
        accessToken
      );
      setSugSuccess("Dish suggestion submitted for review!");
      setDishName("");
      setDishDesc("");
      setReloadTick((prev) => prev + 1);
    } catch (err) {
      setSugError(
        err instanceof ApiError ? err.detail : "Unable to submit suggestion."
      );
    } finally {
      setSubmittingSug(false);
    }
  }

  if (loading) {
    return <LoadingState message="Loading feedback and dish suggestions..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load feedback"
        message={error}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Rate a Collected Meal</CardTitle>
            <CardDescription>
              Submit ratings or report quality issues on meals you have
              collected.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {unratedCollected.length === 0 ? (
              <EmptyState
                title="No unrated collected meals"
                description="Once you collect a scheduled meal via QR, you can rate it here."
                icon={<MessageSquare className="h-6 w-6" />}
              />
            ) : (
              <form onSubmit={handleSubmitFeedback} className="space-y-4">
                {fbError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                  >
                    {fbError}
                  </div>
                )}
                {fbSuccess && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800"
                  >
                    <BadgeCheck className="h-4 w-4 shrink-0" />
                    <span>{fbSuccess}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="fb_schedule"
                    className="text-sm font-medium text-stone-800"
                  >
                    Collected Meal
                  </label>
                  <select
                    id="fb_schedule"
                    value={selectedScheduleId || String(unratedCollected[0].id)}
                    onChange={(e) => setSelectedScheduleId(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground"
                  >
                    {unratedCollected.map((s) => (
                      <option key={s.id} value={s.id}>
                        {mealById.get(s.meal_id)?.name ?? `Meal #${s.meal_id}`} —{" "}
                        {s.scheduled_date} ({s.meal_type})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <span className="text-sm font-medium text-stone-800">
                    Rating
                  </span>
                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        aria-label={`Rate ${star} stars`}
                        className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                          rating >= star
                            ? "border-brand bg-brand-soft text-brand"
                            : "border-border bg-surface text-stone-400"
                        }`}
                      >
                        <Star className="h-4 w-4 fill-current" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="fb_comment"
                    className="text-sm font-medium text-stone-800"
                  >
                    Comment (optional)
                  </label>
                  <textarea
                    id="fb_comment"
                    rows={3}
                    maxLength={1000}
                    placeholder="Share taste, portion, or packaging feedback..."
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qualityIssue}
                    onChange={(e) => setQualityIssue(e.target.checked)}
                    className="rounded border-border text-brand"
                  />
                  Report a food quality issue
                </label>

                {qualityIssue && (
                  <Input
                    label="Issue Category"
                    placeholder="e.g., Temperature, Hygiene, Packaging"
                    value={issueCategory}
                    onChange={(e) => setIssueCategory(e.target.value)}
                  />
                )}

                <Button
                  type="submit"
                  variant="primary"
                  isLoading={submittingFb}
                  className="w-full"
                >
                  Submit Feedback
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Suggest a New Dish</CardTitle>
            <CardDescription>
              Propose dishes for upcoming campus menu polls
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitSuggestion} className="space-y-4">
              {sugError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                >
                  {sugError}
                </div>
              )}
              {sugSuccess && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800"
                >
                  <BadgeCheck className="h-4 w-4 shrink-0" />
                  <span>{sugSuccess}</span>
                </div>
              )}

              <Input
                label="Dish Name"
                placeholder="e.g., Millet Khichdi"
                value={dishName}
                onChange={(e) => setDishName(e.target.value)}
                required
              />

              <div className="space-y-1.5">
                <label
                  htmlFor="sug_type"
                  className="text-sm font-medium text-stone-800"
                >
                  Meal Type
                </label>
                <select
                  id="sug_type"
                  value={suggestionMealType}
                  onChange={(e) =>
                    setSuggestionMealType(e.target.value as MealType)
                  }
                  className="w-full h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground"
                >
                  <option value="breakfast">Breakfast</option>
                  <option value="lunch">Lunch</option>
                  <option value="dinner">Dinner</option>
                  <option value="snacks">Snacks</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="sug_desc"
                  className="text-sm font-medium text-stone-800"
                >
                  Description (optional)
                </label>
                <textarea
                  id="sug_desc"
                  rows={3}
                  maxLength={500}
                  placeholder="Why students would enjoy this dish..."
                  value={dishDesc}
                  onChange={(e) => setDishDesc(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground"
                />
              </div>

              <Button
                type="submit"
                variant="secondary"
                isLoading={submittingSug}
                className="w-full"
                leftIcon={<Lightbulb className="h-4 w-4" />}
              >
                Submit Dish Suggestion
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>My Submitted Feedback</CardTitle>
          </CardHeader>
          <CardContent>
            {myFeedback.length === 0 ? (
              <p className="text-sm text-stone-500">
                You have not submitted any meal ratings yet.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {myFeedback.map((fb) => (
                  <li key={fb.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">
                        {mealById.get(fb.meal_id)?.name ?? `Meal #${fb.meal_id}`}
                      </span>
                      <span className="text-xs font-semibold text-brand">
                        {fb.rating} / 5 ★
                      </span>
                    </div>
                    {fb.comment && (
                      <p className="text-xs text-stone-600">{fb.comment}</p>
                    )}
                    {fb.quality_issue_reported && (
                      <StatusBadge
                        status="rejected"
                        label={`Issue: ${fb.issue_category ?? "Reported"}`}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Dish Suggestions</CardTitle>
          </CardHeader>
          <CardContent>
            {suggestions.length === 0 ? (
              <p className="text-sm text-stone-500">
                No dish suggestions submitted yet.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {suggestions.slice(0, 10).map((s) => (
                  <li
                    key={s.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-semibold">{s.dish_name}</p>
                      <p className="text-xs text-stone-500 capitalize">
                        {s.meal_type}
                        {s.description ? ` — ${s.description}` : ""}
                      </p>
                    </div>
                    <StatusBadge status={s.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function FeedbackPage() {
  return (
    <AppShell pageTitle="Feedback & Suggestions">
      <ProtectedRoute>
        <FeedbackContent />
      </ProtectedRoute>
    </AppShell>
  );
}
