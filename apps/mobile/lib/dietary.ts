import { apiFetch } from "./api";
import type { Me } from "./types";

export interface DietaryDraft {
  noRestrictions: boolean;
  intolerances: number[];
  notes: string;
}

export function dietaryDraftFromMe(me: Me): DietaryDraft {
  const notes = me.foodIntoleranceNotes ?? "";
  return {
    noRestrictions:
      Boolean(me.dietaryConfirmedAt) && me.foodIntolerances.length === 0 && notes.trim() === "",
    intolerances: me.foodIntolerances ?? [],
    notes,
  };
}

export function sameDietaryDraft(a: DietaryDraft, b: DietaryDraft): boolean {
  return (
    a.noRestrictions === b.noRestrictions &&
    a.notes.trim() === b.notes.trim() &&
    a.intolerances.length === b.intolerances.length &&
    a.intolerances.every((id) => b.intolerances.includes(id))
  );
}

/** An explicit answer: "No restrictions", or at least one restriction or note. */
export function isDietaryAnswered(draft: DietaryDraft): boolean {
  return draft.noRestrictions || draft.intolerances.length > 0 || draft.notes.trim() !== "";
}

export function toggleIntolerance(draft: DietaryDraft, id: number, on: boolean): DietaryDraft {
  const intolerances = on
    ? [...new Set([...draft.intolerances, id])]
    : draft.intolerances.filter((item) => item !== id);
  return { ...draft, noRestrictions: on ? false : draft.noRestrictions, intolerances };
}

/** "No restrictions" is exclusive: it clears every restriction and note. */
export function setNoRestrictions(draft: DietaryDraft, on: boolean): DietaryDraft {
  return on
    ? { noRestrictions: true, intolerances: [], notes: "" }
    : { ...draft, noRestrictions: false };
}

/** PATCH /api/me records an explicit dietary answer, even an empty one (#933). */
export async function saveDietary(draft: DietaryDraft): Promise<void> {
  const notes = draft.notes.trim();
  await apiFetch("/api/me", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      foodIntolerances: draft.noRestrictions ? [] : draft.intolerances,
      foodIntoleranceNotes: draft.noRestrictions || notes === "" ? null : notes,
    }),
  });
}
