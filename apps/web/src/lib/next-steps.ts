import type { MyResponseSummary, PublicForm } from "@/lib/my-applications";
import type { NativeProject } from "@/lib/native-projects";
import { pendingRsvps, type RsvpItem } from "@/lib/rsvp";
import type { Me, PublicEvent } from "@/lib/types";

type QueuedChallenge = NativeProject["challenges"][number];

export type NextStep =
  | { kind: "called"; project: NativeProject; challenge: QueuedChallenge }
  | { kind: "confirm"; response: MyResponseSummary }
  | { kind: "returned" | "draft"; response: MyResponseSummary; deadline: string | null }
  | { kind: "review" | "waitlist"; response: MyResponseSummary }
  | { kind: "apply"; forms: PublicForm[] }
  | { kind: "rsvp"; items: RsvpItem[] }
  | { kind: "submit"; project: NativeProject; deadline: string | null };

const CALLED = new Set(["called", "in_room", "presenting"]);

/**
 * H11/H12: whether asking for a place concerns this account. Judges, sponsor
 * representatives and staff can lack event access without being applicants.
 */
export function mayNeedPlace(me: Me | null): boolean {
  return (
    !!me &&
    !me.hasEventAccess &&
    !me.isEnterpriseJudge &&
    !me.isSponsorRep &&
    me.capabilities.length === 0
  );
}

function applicationStep(response: MyResponseSummary, forms: PublicForm[]): NextStep | null {
  if (response.closed) return null;
  if (response.status === "draft")
    return {
      kind: response.can_delete_draft ? "draft" : "returned",
      response,
      deadline: forms.find((form) => form.id === response.application_id)?.close_at ?? null,
    };
  if (response.status === "review" || response.status === "waitlist")
    return { kind: response.status, response };
  return null;
}

/** H12, H15, H20, H38, H59: most urgent first. */
export function nextSteps({
  me,
  responses,
  forms,
  projects,
  rsvps,
  event,
  now,
}: {
  me: Me;
  responses: MyResponseSummary[];
  forms: PublicForm[];
  projects: NativeProject[];
  rsvps: RsvpItem[];
  event: Pick<PublicEvent, "hackingEndsAt" | "projectSubmissionsCloseAt"> | null;
  now: number;
}): NextStep[] {
  const called = projects.flatMap((project) =>
    project.challenges
      .filter((challenge) => CALLED.has(challenge.status ?? ""))
      .map((challenge): NextStep => ({ kind: "called", project, challenge })),
  );
  const confirm = responses
    .filter((response) => response.status === "accepted")
    .map((response): NextStep => ({ kind: "confirm", response }));
  // With a place already held, an unfinished or undecided form is not a next step.
  const applications = me.hasEventAccess
    ? []
    : responses.map((response) => applicationStep(response, forms)).filter((step) => step !== null);
  const apply: NextStep[] =
    mayNeedPlace(me) && forms.length > 0 && responses.every((response) => response.closed)
      ? [{ kind: "apply", forms }]
      : [];
  const unanswered = pendingRsvps(rsvps, now);
  const rsvp: NextStep[] = unanswered.length ? [{ kind: "rsvp", items: unanswered }] : [];
  // H17: the same fallback the API applies to the submission window.
  const closesAt = event?.projectSubmissionsCloseAt ?? event?.hackingEndsAt ?? null;
  // A project reopened after the close stays submittable with no date to show.
  const deadline = closesAt && Date.parse(closesAt) > now ? closesAt : null;
  const submit = projects
    .filter((project) => project.canSubmit && project.submissionStatus === "draft")
    .map((project): NextStep => ({ kind: "submit", project, deadline }));
  return [...called, ...confirm, ...applications, ...apply, ...rsvp, ...submit];
}
