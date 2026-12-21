/**
 * Published URLs that moved (#935). Next appends the query string to the destination, so
 * `?add=` and `?challenge=` survive; redirects that rewrite it or read the session stay as pages.
 */
const MOVED: readonly [string, string][] = [
  // H55: stands are a Companies view.
  ["/company-tags", "/enterprises?view=stands"],
  // H19: the project form editor lives behind the Projects gear.
  ["/projects/form", "/projects/settings?tab=form"],
  // H61: the helper profile is published under Mentoring in My profile.
  ["/help-desk/profile", "/settings/profile?tab=mentoring"],
  // H10: invitations are a People view.
  ["/users/invites", "/users?view=invites"],
  // H39: the judging settings URL.
  ["/queue/settings", "/settings/event?tab=notifications"],
  // H46: reviews live in the projects table; `?challenge=` rides along.
  ["/queue/reviews", "/projects"],
  // H28, H52: reminder emails link here; `?add=` rides along.
  ["/wallet", "/settings/profile?tab=wallet"],
  // Queue status belongs to its project.
  ["/my-queue", "/my-project"],
  // H22-H24: accreditation is a People view.
  ["/logistics/accreditation", "/users?view=accreditation"],
  // H25, H26: meal and activity scans are the Programme's Attendance view.
  ["/logistics/meals", "/schedule?view=attendance"],
  ["/logistics/activities", "/schedule?view=attendance"],
];

export const PUBLISHED_URL_REDIRECTS = MOVED.map(([source, destination]) => ({
  source,
  destination,
  permanent: false,
}));
