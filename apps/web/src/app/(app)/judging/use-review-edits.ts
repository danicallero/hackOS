"use client";

// H36

import type { Question } from "@hackos/shared/questions";
import { useMemo, useRef, useState } from "react";
import {
  keepReviewEdits,
  type ReviewEdits,
  type ReviewVersion,
  readReviewDraft,
  reconcileReviewEdits,
  reviewDraftKey,
  reviewValue,
  settleReviewDraft,
  withoutSavedEdits,
  writeReviewDraft,
} from "@/lib/review-draft";

/**
 * What a judge changed and the server has not confirmed. The browser keeps a copy, so a reload or a
 * closed tab does not lose it; with storage blocked or full it lives in memory only.
 */
export function useReviewEdits(
  entryId: number,
  team: string,
  { stored = true }: { stored?: boolean } = {},
) {
  const [dirty, setDirty] = useState(false);
  const [kept, setKept] = useState(false);
  const pendingRef = useRef<ReviewEdits>(new Map());
  const serverRef = useRef<ReviewVersion>({ status: "draft" });
  // The status the pending edits were made over, which a later read of the server may change.
  const statusRef = useRef<string | null>("draft");
  const teamRef = useRef(team);
  teamRef.current = team;

  const actions = useMemo(() => {
    const key = stored ? reviewDraftKey(entryId) : null;
    const setPending = (next: ReviewEdits) => {
      pendingRef.current = next;
      setDirty(next.size > 0);
    };
    return {
      key,
      edit(field: string, value: unknown, text: boolean) {
        const previous = pendingRef.current.get(field);
        const base = previous ? previous.base : reviewValue(serverRef.current, field);
        const edit = { value, base, text };
        if (pendingRef.current.size === 0) statusRef.current = serverRef.current.status;
        setPending(new Map(pendingRef.current).set(field, edit));
        setKept(
          key !== null &&
            keepReviewEdits(key, {
              entryId,
              team: teamRef.current,
              status: statusRef.current,
              edits: new Map([[field, edit]]),
            }),
        );
      },
      /** Takes what the server holds and puts the pending edits back over it. */
      restore(review: ReviewVersion, panel: Question[]) {
        const draft = key === null ? null : readReviewDraft(key);
        const status = draft?.status ?? statusRef.current;
        const result = reconcileReviewEdits(
          { status, edits: new Map([...(draft?.edits ?? []), ...pendingRef.current]) },
          review,
          panel,
        );
        serverRef.current = review;
        statusRef.current = status;
        setPending(result.edits);
        setKept(
          key !== null &&
            writeReviewDraft(key, { entryId, team: teamRef.current, status, edits: result.edits }),
        );
        return result;
      },
      settle(saved: ReviewEdits, review: ReviewVersion) {
        serverRef.current = review;
        statusRef.current = review.status;
        setPending(withoutSavedEdits(pendingRef.current, saved));
        if (key !== null) settleReviewDraft(key, saved, review.status);
      },
      /** Forgets them here only: the browser's copy stays for whoever saves it later. */
      leave() {
        const left = { status: statusRef.current, edits: pendingRef.current };
        setPending(new Map());
        return left;
      },
      discard() {
        setPending(new Map());
        if (key !== null)
          writeReviewDraft(key, { entryId, team: "", status: "draft", edits: new Map() });
      },
    };
  }, [entryId, stored]);

  return { ...actions, actions, dirty, kept, pendingRef, serverRef };
}
