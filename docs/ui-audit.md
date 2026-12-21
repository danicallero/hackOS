# UI audit: screens, components and styles

Findings from the 2026-12-21 audit and how each was resolved. Rules live in
[DESIGN.md](./DESIGN.md); this file only tracks deviations from them.

## Resolved

### Components (web)

- Page instructions longer than 280 characters start folded; expanded they cap at 40 % of the viewport. The side-panel header description has a maximum height.
- `JudgingEmptyState` merged into `EmptyState`; unused `ProjectImage` removed.
- Seven pickers share `common/combobox-shell.tsx` (`entity-combobox`, `user-picker`, `university-picker`, `degree-picker`, `timezone-picker`, `multi-select`, `projects/project-picker`). `ProjectPicker` takes `onChange` like the rest. `city-picker` stays as is: it is a text input with an inline list and a manual-entry fallback, not a button trigger.
- Raw `<input type="radio">` is gone: `ui/radio-group.tsx` (`RadioGroup`, `RadioOption`), `ChoiceRow` and `SegmentedControl` are the only owners, and `check:patterns` fails on any other.
- Status markers: `Dot` and `useQueueStage` are shared by `StatusDot`, `QueueStatusBadge`, `QueueStatusDot`, `time-grid` and `inbox-tabs`. The other badges were already `StatusBadge` plus a tone map.
- Error notices in the `(auth)` pages and the invite dialog use `ContextualError` and offer Retry only when the failure is transient (R038).

### Screens

- Eleven redirect-only pages became `PUBLISHED_URL_REDIRECTS` in `lib/redirects.ts`, used by `next.config.ts`.
- Pure applicants open the personal Projects entry straight on `/gallery` (`personalProjectsNavItem`), with no client redirect flash.
- The project form lives under `/projects/settings`; the event-settings tab redirects there.
- Mobile person, presence and directory routes are one-line exports of `components/person-route.tsx`; the `scan` copy now gets `transparentDetailHeaderOptions`.
- `lib/tabs.test.ts` pins that `visibleTabs()` never repeats a key.
- **My applications** is visible to everyone on web, and Account on mobile has a row that opens it on the web.

### Styles

- Web: `text-xs` is the sanctioned 12 px compact size (documented), `--z-*` ladder in `theme.css`, `--print-ink`, `--hero-default` and `--page-width-record` tokens replace literals, `rounded-button` is a documented radius role.
- Mobile: `zIndex` ladder, `radius.full` for round controls, `colors.cameraGround`, `colors.shadow`, `colors.destructiveFill`, `colors.onBadge` and `fixedTitle` replace raw values. `radius.container` (24) above `radius.sheet` (22) is intentional, pinned by `test/pressable-feedback.test.tsx`.

## Left as is, with the reason

- `layout/shell-banner` and `verification-banner` keep their own style: `Alert` is a larger-radius grid and would change the look.
- `logistics/stats/funnel-summary` keeps its tooltip: `ui/tooltip` anchors to a trigger and cannot follow the cursor over unfocusable bar segments.
- `onboarding/social-sharing` (canvas artwork, cannot read CSS variables) and the TV connections graph (always dark) keep their palettes in one constant each.
- `judging/presentation-panel` timers (`text-4xl`) and the landing hero sizes are deliberate large text.
- `help-desk/inbox`, `help-desk/requests`, `queue/rooms`, `logistics/presence`, `logistics/rsvps`, `logistics/presence/[userId]`, `sponsor-merch` and `logistics` stay pages because they render content or compute their destination.
- Web/mobile token drift (mobile spacing 2, 6, 10, 20; larger control radii) is platform-native.

## Not verified visually

Mobile changes (title colours, Account row, round buttons, wallet button stacking) were checked by typecheck and tests only, not on a simulator. On web, the QR `fill` through `var(--print)` and the stats decal in light mode were not compared side by side.
