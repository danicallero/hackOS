import { applicationStatusLabelKey } from "@hackos/shared/application-workflow";
import type { Translate } from "@/lib/i18n";

/** H12-H15: sort by this, not by status key. */
export const APPLICATION_STATUS_ORDER: readonly string[] = [
  "draft",
  "review",
  "waitlist",
  "waitlist_internal",
  "accepted_internal",
  "accepted",
  "confirmed",
  "rejected_internal",
  "rejected",
  "declined",
  "expired",
];

/** H14. */
export function applicationStatusLabel(status: string, t: Translate, returnOnSend = false): string {
  return t(applicationStatusLabelKey(status, returnOnSend));
}

export function generatedFieldKey(label: string, existing: string[] = []): string {
  const base =
    label
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.join("_") || "question";
  if (!existing.includes(base)) return base;
  let suffix = 2;
  while (existing.includes(`${base}_${suffix}`)) suffix++;
  return `${base}_${suffix}`;
}

export type ApplicantStepState = "done" | "current" | "ended" | "upcoming";

/**
 * H12, H14, H15: the current step is the one still waiting on someone. An application that stops
 * ends on the step that stopped it, so it never reads as a place won.
 */
export function applicantTimeline(
  status: string,
): Record<"application" | "review" | "place", ApplicantStepState> {
  switch (status) {
    case "draft":
      return { application: "current", review: "upcoming", place: "upcoming" };
    case "accepted":
      return { application: "done", review: "done", place: "current" };
    case "confirmed":
      return { application: "done", review: "done", place: "done" };
    case "rejected":
      return { application: "done", review: "ended", place: "upcoming" };
    case "declined":
    case "expired":
      return { application: "done", review: "done", place: "ended" };
    default:
      return { application: "done", review: "current", place: "upcoming" };
  }
}
