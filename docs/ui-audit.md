# UI audit: screens, components and styles

Findings from the 2026-12-21 audit, with their status. Rules live in
[DESIGN.md](./DESIGN.md); this file only tracks what deviates from them.

## Done (PR #1762)

- Page instructions longer than 280 characters start folded; expanded they cap at 40 % of the viewport.
- The side-panel header description has a maximum height.
- `JudgingEmptyState` merged into `EmptyState`; unused `ProjectImage` removed.
- **My applications** is visible to everyone on web.

## Open

### Components (web)

1. Eight pickers repeat one popover/combobox shell (about 1,700 lines): `entity-combobox`, `user-picker`, `university-picker`, `degree-picker`, `timezone-picker`, `multi-select`, `city-picker`, `projects/project-picker`. Extract one `ComboboxShell`; `onChange` signatures and id types also differ (`UserPicker` `(value, user)`, `ProjectPicker` `onSelect(number)`).
2. Fourteen hand-styled `<input type="radio">`: `settings/event/date-row`, `schedule/schedule-form-modal`, `schedule-sponsorship-section`, `help-desk/request-list`, `tv/control/page`, `users/invite-dialog`, `applications/[id]/duplicates-tab`, `(auth)/applications/duplicate/page`, `exports/activity-export-panel`, `applications/application-export-panel`. No `ui/radio-group`, and `check:patterns` does not flag them.
3. Status badges: `QueueStatusBadge`, `ReviewStatusBadge`, `VisibilityBadge`, `presentation-status` are `StatusBadge` plus a tone map; `QueueStatusDot` overlaps `StatusDot`.
4. Hand-written notices and tooltips: `layout/shell-banner`, `layout/verification-banner`, `logistics/stats/funnel-summary` (tooltip), about twelve `(auth)` pages with `<span role="alert">`.
5. The design-system page lists about 65 exclusions in `INTERNAL`; pickers, `TimeGrid` and `QuestionField` could have specimens with sample data.

### Screens

1. Web: about fifteen stub `page.tsx` files only redirect (`help-desk/inbox`, `help-desk/requests`, `my-queue`, `company-tags`, `projects/form`, `users/invites`, `queue/*`, `logistics/*`, `wallet`). Move them to `next.config` redirects.
2. Web: the Projects entry opens `/my-project` and `router.replace`s pure applicants to `/gallery`; decide the destination in `nav.ts`.
3. Web: the project form is listed under two settings areas (`nav.ts` and `/projects/settings?tab=form`).
4. Mobile: people directory, person profile and presence are mounted under `activities`, `scan` and `others`; the `scan` copy lacks `transparentDetailHeaderOptions`. Use one route factory.
5. Mobile: diary, help desk, queue, operations and scan log exist as tab and as Others page; no test pins that `visibleTabs()` never lists one key twice.

### Styles

1. Mobile: raw colours (`app/_layout.tsx`, `QrCamera`, `opaque-router-tabs`, inline dark/light ternaries in `diary-screen` and `activities-screen`).
2. Mobile: 35 numeric `zIndex` values with no token ladder (web has one).
3. Mobile: `borderRadius: 22` on 44 px round buttons in `native-ui.tsx` should be `radius.full`; `radius.container` (24) exceeds `radius.sheet` (22).
4. Web: `text-xs` used 290 times against the `type-*` scale in DESIGN.md; check it is remapped.
5. Web: literal colours in `onboarding/social-sharing`, `confetti`, `lib/company.ts`, `stats-chart` (ECharts), TV palette without dark variant.
6. Web/mobile token drift: mobile spacing adds 2, 6, 10 and 20; control radii differ (6 px vs 12 px).
