export type ApplicationWorkspace = "review" | "waitlist" | "outbox" | "sent";

const WORKSPACE_STATUSES: Record<ApplicationWorkspace, readonly string[]> = {
  review: ["review"],
  waitlist: ["waitlist"],
  outbox: ["accepted_internal", "rejected_internal", "waitlist_internal"],
  sent: ["accepted", "rejected", "confirmed", "declined", "expired"],
};

export function statusesForWorkspace(workspace: ApplicationWorkspace): string[] {
  return [...WORKSPACE_STATUSES[workspace]];
}

/** H57: who only reviews still reads what was decided; who only decides has no review list. */
export function visibleApplicationWorkspaces(can: {
  review: boolean;
  decide: boolean;
}): ApplicationWorkspace[] {
  return [
    ...(can.review ? (["review", "waitlist"] as const) : []),
    ...(can.review || can.decide ? (["outbox", "sent"] as const) : []),
  ];
}

export type ApplicationTone = "neutral" | "info" | "warning" | "success" | "danger";

const STATUS_TONE: Record<string, ApplicationTone> = {
  draft: "neutral",
  review: "warning",
  waitlist: "info",
  waitlist_internal: "warning",
  accepted_internal: "warning",
  rejected_internal: "warning",
  accepted: "success",
  rejected: "danger",
  confirmed: "success",
  declined: "neutral",
  expired: "warning",
};

/** A declined seat is the applicant's choice, not a failure. */
export function applicationStatusTone(status: string): ApplicationTone {
  return STATUS_TONE[status] ?? "neutral";
}

/** H12-H15: whether the viewer, or the applicant they act for, still has something to do about it. */
export function applicationStatusNeedsAction(
  status: string,
  viewer: "staff" | "applicant",
): boolean {
  if (viewer === "applicant") return ["draft", "accepted", "waitlist"].includes(status);
  return status === "review" || status.endsWith("_internal");
}

const STAFF_STATUS_LABEL = {
  draft: "dataStatusDraft",
  review: "dataStatusReview",
  waitlist: "waitlist",
  waitlist_internal: "waitlistInternalOnly",
  accepted_internal: "acceptedInternalOnly",
  rejected_internal: "rejectedInternalOnly",
  accepted: "acceptanceSent",
  rejected: "rejectionSent",
  confirmed: "confirmed",
  declined: "declined",
  expired: "dataStatusExpired",
} as const;

/** H14: what staff call a state, in `common.json`. */
export function applicationStatusLabelKey(status: string, returnOnSend = false) {
  if (status === "rejected_internal" && returnOnSend) return "rejectedForResubmission" as const;
  return STAFF_STATUS_LABEL[status as keyof typeof STAFF_STATUS_LABEL] ?? "unknownStatus";
}

const APPLICANT_STATUS_LABEL = {
  draft: "dataStatusDraft",
  review: "dataStatusReview",
  waitlist: "waitlist",
  accepted: "statusAccepted",
  confirmed: "confirmed",
  rejected: "statusNotSelected",
  declined: "declined",
  expired: "dataStatusExpired",
} as const;

/** H12: what the applicant reads about their own, in `common.json`. */
export function applicantStatusLabelKey(status: string) {
  return APPLICANT_STATUS_LABEL[status as keyof typeof APPLICANT_STATUS_LABEL] ?? "unknownStatus";
}

export type ApplicationDecision =
  | "accept"
  | "reject"
  | "rejectResubmit"
  | "waitlist"
  | "send"
  | "review"
  | "toggleResubmit"
  | "returnToDraft"
  | "resend"
  | "reaccept"
  | "confirmOverride"
  | "revoke"
  | "declineOverride";

const DECISIONS: Record<string, readonly ApplicationDecision[]> = {
  review: ["accept", "reject", "rejectResubmit", "waitlist", "returnToDraft"],
  waitlist: ["accept", "reject", "rejectResubmit", "review", "returnToDraft"],
  waitlist_internal: ["accept", "reject", "rejectResubmit", "send", "review", "returnToDraft"],
  accepted_internal: ["waitlist", "send", "review", "returnToDraft"],
  rejected_internal: ["waitlist", "send", "review", "toggleResubmit", "returnToDraft"],
  accepted: ["returnToDraft", "resend", "review", "confirmOverride", "revoke", "declineOverride"],
  rejected: ["returnToDraft", "resend", "review", "reaccept"],
  confirmed: ["returnToDraft", "revoke", "declineOverride"],
  declined: ["returnToDraft", "reaccept"],
  expired: ["returnToDraft", "resend", "reaccept"],
};

/** H14, H15: what staff can do from each state. Acting for the applicant is its own permission. */
export function applicationDecisions(
  status: string,
  { override }: { override: boolean },
): ApplicationDecision[] {
  return (DECISIONS[status] ?? []).filter(
    (decision) => override || (decision !== "confirmOverride" && decision !== "declineOverride"),
  );
}
