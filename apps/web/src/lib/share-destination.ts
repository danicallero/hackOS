import type { MessageKey } from "@/lib/i18n";
import { safeReturnPath } from "@/lib/return-path";

/**
 * Where a shared link leads, as far as its preview may say. Private records
 * resolve to their section only, and no token, code or person ever survives
 * into a destination, so none can reach a preview.
 */
export type Destination =
  | { kind: "home" }
  | { kind: "page"; page: MessageKey }
  | { kind: RecordKind; id: number };

/** Records whose name an anonymous visitor may already read. */
type RecordKind = "form" | "challenge" | "project";

const RECORDS: [RegExp, RecordKind][] = [
  [/^\/my-applications\/(\d{1,9})(?:\/|$)/, "form"],
  [/^\/challenge\/(\d{1,9})(?:\/|$)/, "challenge"],
  [/^\/gallery\/(\d{1,9})(?:\/|$)/, "project"],
];

/** First prefix wins, so longer paths come before their parents. */
const PAGES: [string, MessageKey][] = [
  ["/announcements", "announcements"],
  ["/applications/confirm", "shareConfirmPlace"],
  ["/applications/decline", "shareDeclinePlace"],
  ["/applications/duplicate", "shareDuplicate"],
  ["/applications", "applications"],
  ["/audit", "auditLog"],
  ["/certificates/settings", "certificateSettingsTitle"],
  ["/certificates", "certificates"],
  ["/challenges", "challenges"],
  ["/claim-account", "shareClaimAccount"],
  ["/companies", "enterprises"],
  ["/company-tags", "companyTags"],
  ["/delete-account", "deleteAccount"],
  ["/enterprises", "enterprises"],
  ["/forgot-password", "shareForgotPassword"],
  ["/gallery", "projectGallery"],
  ["/help-desk", "helpDeskTitle"],
  ["/inbox", "inbox"],
  ["/judging-popup", "judging"],
  ["/judging", "judging"],
  ["/login", "logIn"],
  ["/logistics/accreditation", "accreditationAndPresence"],
  ["/logistics/activities", "mealsAndActivities"],
  ["/logistics/meals", "mealsAndActivities"],
  ["/logistics/presence", "accreditationAndPresence"],
  ["/logistics/rsvps", "rsvpAndDiets"],
  ["/logistics/stats", "logisticsStats"],
  ["/logistics", "logistics"],
  ["/my-applications", "myApplications"],
  ["/my-project", "myProject"],
  ["/my-queue", "myQueue"],
  ["/people", "diary"],
  ["/permissions", "rolesTitle"],
  ["/privacy", "privacyPolicy"],
  ["/projects/settings", "projectSettingsTitle"],
  ["/projects", "manageProjects"],
  ["/queue/reviews", "reviewsOverview"],
  ["/queue", "queueOperations"],
  ["/reports", "contentReports"],
  ["/reset-password", "shareResetPassword"],
  ["/review-popup", "reviewsOverview"],
  ["/s", "companyTagSignInTitle"],
  ["/schedule", "manageSchedule"],
  ["/settings/event", "eventSettings"],
  ["/settings/libraries", "libraries"],
  ["/settings/profile", "myProfile"],
  ["/signup", "createYourAccount"],
  ["/sponsor-faq", "sponsorFaq"],
  ["/sponsor-logistics", "sponsorLogistics"],
  ["/sponsor-merch", "sponsorMerch"],
  ["/terms", "shareTerms"],
  ["/timetable", "schedule"],
  ["/tv/control", "tvControl"],
  ["/users", "users"],
  ["/verify-email", "verifyEmail"],
  ["/verify", "certificateVerifyTitle"],
  ["/wallet", "wallet"],
];

function destinationOfPath(path: string): Destination {
  for (const [pattern, kind] of RECORDS) {
    const id = pattern.exec(path)?.[1];
    if (id) return { kind, id: Number(id) };
  }
  const page = PAGES.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`))?.[1];
  return page ? { kind: "page", page } : { kind: "home" };
}

/** A sign-in or sign-up link is about the `?next=` page behind it (#188). */
export function destinationOf(pathname: string, next: string | null): Destination {
  if ((pathname === "/login" || pathname === "/signup") && next) {
    const behind = destinationOfPath(safeReturnPath(next, "").split(/[?#]/)[0] ?? "");
    if (behind.kind !== "home") return behind;
  }
  return destinationOfPath(pathname);
}

/** The `to` parameter of the share image. */
export function encodeDestination(destination: Destination): string {
  if (destination.kind === "home") return "home";
  if (destination.kind === "page") return destination.page;
  return `${destination.kind}-${destination.id}`;
}

/** Only destinations this module can produce are drawn, never text from the URL. */
export function decodeDestination(value: string | null): Destination {
  const record = /^(form|challenge|project)-(\d{1,9})$/.exec(value ?? "");
  if (record) return { kind: record[1] as RecordKind, id: Number(record[2]) };
  const page = PAGES.find(([, key]) => key === value)?.[1];
  return page ? { kind: "page", page } : { kind: "home" };
}
