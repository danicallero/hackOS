"use client";

import { useCallback, useRef, useState } from "react";
import { useServerResource } from "@/hooks/use-server-resource";
import { GUIDE_ANSWERS_PREFIX } from "@/lib/onboarding";
import { useSessionContext } from "@/lib/session";

interface GuidedProfile<Stored, Draft extends object> {
  guide: string;
  read: (signal?: AbortSignal) => Promise<Stored>;
  /** Whether anybody else can already see it, so that any save would show at once. */
  isPublic: (stored: Stored) => boolean;
  /** All that the pages say about who can see it. */
  audience: (stored: Stored) => readonly boolean[];
  draftOf: (stored: Stored) => Draft;
  /** Writes `change` over what the server holds, and never changes who can see it. */
  save: (stored: Stored, change: Partial<Draft>) => Promise<Stored>;
  /** The draft as it is compared with what is stored, without ids of this browser. */
  comparable?: (draft: Draft) => Draft;
}

function readAnswers<Draft>(key: string): Partial<Draft> {
  try {
    return JSON.parse(window.sessionStorage.getItem(key) ?? "{}") as Partial<Draft>;
  } catch {
    return {};
  }
}

/**
 * H55, H61: a profile filled in one question at a time, and published only by the last page. Each
 * answer is saved by itself while nobody can see the profile. Once somebody can, a save would show
 * at once, so the answers wait in this tab, where a reload or the trip to GitHub does not lose them.
 */
export function useGuidedProfile<Stored, Draft extends object>({
  guide,
  read,
  isPublic,
  audience,
  draftOf,
  save,
  comparable = (draft) => draft,
}: GuidedProfile<Stored, Draft>) {
  const { me } = useSessionContext();
  const key = `${GUIDE_ANSWERS_PREFIX}${guide}.${me?.id}`;
  const { data, error, reload, mutate } = useServerResource(["me", "guided-profile", guide], read);
  const [answers, setAnswers] = useState(() => readAnswers<Draft>(key));
  const latest = useRef(answers);
  // Somebody shared, hid or edited the profile elsewhere while these pages were open.
  const [moved, setMoved] = useState(false);
  const draft = data && { ...draftOf(data), ...answers };

  const store = useCallback(
    (next: Partial<Draft>) => {
      latest.current = next;
      setAnswers(next);
      try {
        window.sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* Storage unavailable: the answers last as long as the page. */
      }
    },
    [key],
  );
  const patch = useCallback(
    (change: Partial<Draft>) => store({ ...latest.current, ...change }),
    [store],
  );

  /** Which of `fields` the person changed over what is stored, as a change to save. */
  function changes(fields: readonly (keyof Draft)[]): Partial<Draft> {
    if (!data || !draft) return {};
    const before = comparable(draftOf(data));
    const after = comparable(draft);
    return Object.fromEntries(
      fields
        .filter((field) => JSON.stringify(after[field]) !== JSON.stringify(before[field]))
        .map((field) => [field, draft[field]]),
    ) as Partial<Draft>;
  }

  async function keep(fields: readonly (keyof Draft)[]): Promise<void> {
    if (!data || isPublic(data)) return;
    const change = changes(fields);
    if (Object.keys(change).length === 0) return;
    const sent = latest.current;
    const now = await read();
    if (isPublic(now)) return mutate(now);
    mutate(await save(now, change));
    // What was typed while it saved is still an answer to save.
    store(
      Object.fromEntries(
        Object.entries(latest.current).filter(
          ([field, value]) => !(field in change) || value !== sent[field as keyof Draft],
        ),
      ) as Partial<Draft>,
    );
  }

  /**
   * What the server holds now, or null when it is no longer what these pages showed: they then say
   * so, and nothing is decided on what they said before.
   */
  async function recheck(): Promise<Stored | null> {
    const seen = (stored: Stored) =>
      JSON.stringify([audience(stored), comparable(draftOf(stored))]);
    const now = await read();
    const same = data !== null && seen(now) === seen(data);
    mutate(now);
    setMoved(!same);
    return same ? now : null;
  }

  return {
    stored: data,
    draft,
    error,
    reload,
    changes,
    keep,
    patch,
    recheck,
    moved,
    isPublic: data !== null && isPublic(data),
    /** After publishing or leaving it as it is; `now` is what the server answered. */
    finish: (now?: Stored) => {
      if (now) mutate(now);
      store({});
    },
  };
}
