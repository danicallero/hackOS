# Schedule screens

Part of the [web conventions](../../apps/web/README.md).

## Schedule editor table (H59)

The schedule's fixed-layout table sets its minimum width to the sum of its
visible column widths, including selection/actions for editors. Avoid intrinsic
`min-width: max-content` with percentage-width fixed tables: Firefox can inflate
columns and push their content outside the viewport (H59). The browser regression
in `e2e/browser/schedule-layout.spec.ts` covers geometry, resizing and scrolling.

## Calendar and timetable

The calendar toolbar combines search,
categorical FilterMenu, previous/next date arrows and day/week controls in one desktop
row. Its internal viewport fills the remaining window height; all timed activities
(including long sessions) retain their real duration and category metadata.

At narrow widths the Day view presents a chronological agenda with readable event
metadata; desktop Day and Week keep the hour grid. Overlapping grid events expand
into available lanes. Audience filtering offers "Everyone" (items without audience) and the named roles the viewer can see, once there are at least two.

Schedule filters retain the unfiltered day/hour grid and only remove event blocks.

Short blocks use compact padding and line heights so title, category and time fit
inside their actual duration; filtering does not collapse the calendar to a single hour.

The calendar retains a full 00:00–24:00 axis. The current event-local time appears
as a red time label in the gutter, a dot and line across today, and a quiet guide
across other visible dates. It updates every 30 seconds; Today scrolls to it.

Calendar Day/Week reuses the content-width `SegmentedControl`; Today is a secondary
outlined action beside date navigation, rather than a third view toggle.

Day navigation arrows sit at the left/right ends of the calendar day header, including
the narrow agenda; its full date is centered. The top toolbar keeps search, filters,
Today and the Day/Week view selector without repeating that date.

## Creating items and audience

An item's audience is a set of publicly visible roles; empty means everyone. The Manage
Schedule creator (side panel) leads with title, dates, type, location and description (the
language menu switches title, location and description together), then
audience (role picker), publication, scanner and Live Activity switches; speakers, RSVP,
translations and staff notes sit under More options.

## Speakers and companies on activities (H44, H48)

`components/public/schedule-links.tsx` is the one renderer: `SpeakerStack`
(overlapping avatars, `+N` overflow, so 1, 3 or ~15 speakers take one line),
`CompanyMarks` (small logos), `ScheduleLinks` (compact, for rows and blocks)
and `ScheduleLinksDetail` (full lists; rows link to `/people/:id` and
`/companies/:id` only for signed-in viewers, both reads need a session). The
staff editor (`schedule-links-fields.tsx`) keeps speakers as an ordered,
height-bounded list with drag handle, move up/down and remove. The timetable
marks the live activity (red "Now") and the next one, offers a day strip, a
company filter, search over speaker and company names, and opens
`/timetable?activity=ID` (read once on mount, never written back). The company
page (`/companies/:id`, `components/sponsors/company-profile.tsx`) reads
`GET /api/enterprises/:id/profile` and renders the T2 record
(`CompanyRecordHeader`, H44); `useLogoBleed` in `lib/company.ts` tells whether a
logo runs into its edges, so its tile adds a margin (cached per URL, no bleed
when the canvas is tainted). The description is the
viewer's language from `descriptionTranslations`, else `description`
(`companyDescription`); the enterprise editor edits it with `MultilingualInput`. `/people/:userId` lists the person's companies and talks;
the CV stays scan-only. Tolerates both the legacy single-company and the
`enterprises[]` API shapes (`speakerCompanies`, `personCompanies`).
