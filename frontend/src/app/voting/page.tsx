"use client";

import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Calendar, Clock, Vote } from "lucide-react";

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
  StatusBadge,
} from "@/components/ui";
import { ProtectedRoute } from "@/features/auth/protected-route";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { votingService } from "@/services/voting-service";
import type { MenuPoll, PollResultsResponse } from "@/types/api";

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

function VotingContent() {
  const { accessToken } = useAuth();

  const [polls, setPolls] = useState<MenuPoll[]>([]);
  const [resultsByPoll, setResultsByPoll] = useState<
    Record<number, PollResultsResponse>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [nowMs, setNowMs] = useState(0);

  const [votingOptionId, setVotingOptionId] = useState<number | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [voteSuccess, setVoteSuccess] = useState<string | null>(null);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadPolls() {
      try {
        const pollList = await votingService.listPolls();
        const resultPairs = await Promise.all(
          pollList.map(async (poll) => {
            const res = await votingService.getPollResults(poll.id);
            return [poll.id, res] as const;
          })
        );
        if (!active) return;
        setPolls(pollList);
        setResultsByPoll(Object.fromEntries(resultPairs));
        setNowMs(Date.now());
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Unable to load weekly menu polls."
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadPolls();
    return () => {
      active = false;
    };
  }, [reloadTick]);

  async function handleVote(pollId: number, optionId: number) {
    if (!accessToken || votingOptionId !== null) return;
    setVotingOptionId(optionId);
    setVoteError(null);
    setVoteSuccess(null);

    try {
      await votingService.voteInPoll(pollId, { option_id: optionId }, accessToken);
      const updated = await votingService.getPollResults(pollId);
      setResultsByPoll((prev) => ({ ...prev, [pollId]: updated }));
      setVoteSuccess("Your vote has been recorded!");
    } catch (err) {
      setVoteError(
        err instanceof ApiError ? err.detail : "Unable to submit your vote."
      );
    } finally {
      setVotingOptionId(null);
    }
  }

  if (loading) {
    return <LoadingState message="Loading weekly menu polls..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load menu polls"
        message={error}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="space-y-6">
      {voteSuccess && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <BadgeCheck className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>{voteSuccess}</span>
        </div>
      )}
      {voteError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {voteError}
        </div>
      )}

      {polls.length === 0 ? (
        <EmptyState
          title="No menu polls available"
          description="Weekly campus menu polls will appear here when published by administrators."
          icon={<Vote className="h-6 w-6" />}
        />
      ) : (
        <div className="space-y-5">
          {polls.map((poll) => {
            const pollResults = resultsByPoll[poll.id];
            const totalVotes = pollResults?.total_votes ?? 0;
            const deadlineMs = new Date(poll.voting_deadline).getTime();
            const isClosed =
              !poll.is_active ||
              (nowMs > 0 && Number.isFinite(deadlineMs) && nowMs > deadlineMs);

            return (
              <Card key={poll.id}>
                <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        status={isClosed ? "expired" : "active"}
                        label={isClosed ? "Closed" : "Open for Voting"}
                      />
                      <span className="text-xs text-stone-500">
                        {totalVotes} total votes
                      </span>
                    </div>
                    <CardTitle className="mt-2 text-lg">{poll.title}</CardTitle>
                    {poll.description && (
                      <CardDescription>{poll.description}</CardDescription>
                    )}
                  </div>
                  <div className="text-xs text-stone-500 space-y-1">
                    <p className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      Week of {poll.week_start_date}
                    </p>
                    <p className="inline-flex items-center gap-1 block">
                      <Clock className="h-3.5 w-3.5" />
                      Deadline: {formatDateTime(poll.voting_deadline)}
                    </p>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  {poll.options.map((opt) => {
                    const count =
                      pollResults?.results.find((r) => r.option_id === opt.id)
                        ?.vote_count ?? 0;
                    const pct =
                      totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;

                    return (
                      <div
                        key={opt.id}
                        className="rounded-xl border border-border p-3.5 space-y-2"
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="text-sm font-semibold text-foreground">
                              {opt.option_name}
                            </p>
                            <p className="text-xs text-stone-500 capitalize">
                              {opt.meal_type} &middot; {count} votes ({pct}%)
                            </p>
                          </div>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={isClosed || votingOptionId !== null}
                            isLoading={votingOptionId === opt.id}
                            onClick={() => void handleVote(poll.id, opt.id)}
                          >
                            Vote
                          </Button>
                        </div>
                        <div className="h-2 w-full rounded-full bg-surface-muted overflow-hidden">
                          <div
                            className="h-full bg-brand transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function VotingPage() {
  return (
    <AppShell pageTitle="Menu Voting">
      <ProtectedRoute>
        <VotingContent />
      </ProtectedRoute>
    </AppShell>
  );
}
