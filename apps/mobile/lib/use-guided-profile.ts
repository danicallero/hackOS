import { useState } from "react";
import { useRead } from "@/lib/use-read";

interface GuidedProfile<Stored, Draft extends object> {
  /** Memoized. */
  read: () => Promise<Stored>;
  /** Whether others can already see it, so that any save shows at once. */
  isPublic: (stored: Stored) => boolean;
  /** All that the pages say about who can see it. */
  audience: (stored: Stored) => readonly boolean[];
  draftOf: (stored: Stored) => Draft;
  /** Writes `change` over what the server holds, and never changes who can see it. */
  save: (stored: Stored, change: Partial<Draft>) => Promise<Stored>;
  /** The draft as it is compared with what is stored, without ids of this phone. */
  comparable?: (draft: Draft) => object;
}

/**
 * H55, H61: a profile filled in one question at a time, and published only by the last page. Each
 * answer is saved by itself while nobody can see the profile. Once it is public a save would show
 * at once, so the answers wait on this phone for that last page.
 */
export function useGuidedProfile<Stored, Draft extends object>({
  read,
  isPublic,
  audience,
  draftOf,
  save,
  comparable = (draft) => draft,
}: GuidedProfile<Stored, Draft>) {
  const [stored, setStored] = useState<Stored | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const { error, retry } = useRead(read, (next) => {
    setStored(next);
    setDraft((typed) => typed ?? draftOf(next));
  });

  function changed(field: keyof Draft): boolean {
    if (!stored || !draft) return false;
    const value = (of: Draft) =>
      JSON.stringify((comparable(of) as Record<keyof Draft, unknown>)[field]);
    return value(draft) !== value(draftOf(stored));
  }

  async function keep(fields: readonly (keyof Draft)[]): Promise<void> {
    if (!stored || !draft || isPublic(stored)) return;
    const change = Object.fromEntries(
      fields.filter(changed).map((field) => [field, draft[field]]),
    ) as Partial<Draft>;
    if (Object.keys(change).length === 0) return;
    const now = await read();
    setStored(isPublic(now) ? now : await save(now, change));
  }

  /**
   * What the server holds now, or null when who can see it changed meanwhile (on the web, say):
   * the page then says so, and nothing is decided on what it said before.
   */
  async function recheck(): Promise<Stored | null> {
    const now = await read();
    const told = stored && audience(stored).join();
    setStored(now);
    return audience(now).join() === told ? now : null;
  }

  return {
    stored,
    draft,
    error,
    retry,
    changed,
    keep,
    recheck,
    isPublic: stored !== null && isPublic(stored),
    patch: (change: Partial<Draft>) => setDraft((typed) => typed && { ...typed, ...change }),
  };
}
