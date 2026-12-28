"use client";

// H36

import { useCallback, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import {
  type ReviewDraft,
  reviewDraftKey,
  storedReviewDrafts,
  writeReviewDraft,
} from "@/lib/review-draft";
import { useJudgingSource } from "./judging-source";
import { ReviewConflictAlert } from "./review-conflict-alert";
import { saveReviewEdits } from "./save-review-edits";

interface Unsaved {
  draft: ReviewDraft;
  problem: "changed" | "failed";
}

/** Saves what this browser kept of evaluations that are not open, and asks about the rest. */
export function PendingReviewDrafts({
  openEntryId,
}: {
  /** Its own form or window saves it. */
  openEntryId: number | null;
}) {
  const { api, demo } = useJudgingSource();
  const [unsaved, setUnsaved] = useState<Unsaved[]>([]);
  const [busy, setBusy] = useState(false);

  const save = useCallback(
    async (draft: ReviewDraft, overwrite: boolean): Promise<Unsaved | null> => {
      try {
        const saved = await saveReviewEdits(api, draft.entryId, draft.edits, { overwrite });
        return saved ? null : { draft, problem: "changed" };
      } catch (err) {
        // Without an answer from the server, the next connection tries again.
        return overwrite || (err instanceof ApiError && err.status < 500 && err.status !== 401)
          ? { draft, problem: "failed" }
          : null;
      }
    },
    [api],
  );

  useEffect(() => {
    if (demo) return;
    let cancelled = false;
    const saveAll = async () => {
      const left: Unsaved[] = [];
      for (const draft of storedReviewDrafts()) {
        if (cancelled) return;
        if (draft.entryId === openEntryId) continue;
        const result = await save(draft, false);
        if (result) left.push(result);
      }
      if (!cancelled) setUnsaved(left);
    };
    void saveAll();
    window.addEventListener("online", saveAll);
    return () => {
      cancelled = true;
      window.removeEventListener("online", saveAll);
    };
  }, [demo, openEntryId, save]);

  const forget = (entryId: number) =>
    setUnsaved((current) => current.filter(({ draft }) => draft.entryId !== entryId));

  return unsaved
    .filter(({ draft }) => draft.entryId !== openEntryId)
    .map(({ draft, problem }) => (
      <ReviewConflictAlert
        key={draft.entryId}
        team={draft.team}
        problem={problem}
        disabled={busy}
        onDiscard={() => {
          const key = reviewDraftKey(draft.entryId);
          if (key !== null) writeReviewDraft(key, { ...draft, edits: new Map() });
          forget(draft.entryId);
        }}
        onKeep={async () => {
          setBusy(true);
          const result = await save(draft, true);
          setBusy(false);
          if (result) setUnsaved((all) => all.map((one) => (one.draft === draft ? result : one)));
          else forget(draft.entryId);
        }}
      />
    ));
}
