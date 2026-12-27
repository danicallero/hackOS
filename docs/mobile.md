# Mobile app (`apps/mobile`)

Native Expo Router client for hackOS: Better Auth session continuity,
capability-driven tabs, participant screens, authenticated realtime, and offline
SQLite scanners for accreditation, badge rotation, presence, meals and
registrable activities. This page is the index; read only the area you touch.

Mobile dependencies flow from `app` to `components` to `lib` to `theme`; a file may import from its own layer or a lower layer, and file cycles are forbidden. Window-measurement primitives belong to `theme`.

## Rules that apply everywhere

- **Capabilities, never roles** (H8, H55). Tabs, routes and actions gate on
  `/api/me` capabilities; hidden tab stacks check their own and redirect to
  Schedule.
- **Shared primitives and tokens** (`theme/`, [`design-mobile.md`](./design-mobile.md),
  [UI building blocks](./mobile/ui.md)). `zIndex` in `theme/tokens.ts` is the only
  ladder for numeric stacking; never write a literal `zIndex`. Every on/off
  control is `AppSwitch`. Every SF Symbol needs a Material alias in
  `lib/symbol-names.ts`: a name without one does not compile. A control smaller than 44 pt still gets a 44 pt hit
  area (#1168).
- **Layout follows the window**, never a device model or fold posture
  ([foldables](./mobile/adaptive.md)).
- **Failures say why.** Failed actions use `showError` / `showFailure`, Retry only
  for transient errors (R038); a failed load never reads as an empty list. A Retry
  sends what the screen holds when pressed (`lib/use-latest-callback.ts`).
- **Time.** Dates and times are the event's clock (H45/H47): `formatEventTime`,
  never `toLocaleTimeString`. The screens listed in
  [event time](./mobile/schedule.md#event-time-h45h47) keep `formatDeviceClock`.
- **Critical mutations** carry an `Idempotency-Key`; scanners persist it across
  retries and always act on the current edition.
- **Copy** comes from `packages/shared/locales/{es,gl,en}` (`lib/i18n.tsx`).
- **Native modules** (local `modules/*`, config plugins, new native dependencies,
  patches) need a rebuilt development client and store build.
- **Screen changes need screenshots** ([`ui-testing.md`](./ui-testing.md));
  native fixtures do not prove appearance. Build, signing and release:
  [`mobile-release.md`](./mobile-release.md).

## Areas

| Area | Stories | Doc |
| --- | --- | --- |
| Tabs, overflow, tab bar, back navigation | H55, H8 | [shell](./mobile/shell.md) |
| Foldables, large screens, panes, safe areas | H55 | [adaptive](./mobile/adaptive.md) |
| Errors, loading, filters, sheets, haptics, Dynamic Type, Android chrome | H50, H63 | [ui](./mobile/ui.md) |
| Sign-in, session, sign-out, offline launch, editions, developer mode | H4, H10, H12 | [auth](./mobile/auth.md) |
| Account, profile editor, onboarding, RSVP, statistics, deletion | H7, H27, H54, H59 | [account](./mobile/account.md) |
| Person and company profiles, photos, CV | H44, H45, H55 | [profiles](./mobile/profiles.md) |
| Diary (Contacts tab) and company tags | #935 | [diary](./mobile/diary.md) |
| Ticket/badge wallet, Apple and Google Wallet | H28 | [wallet](./mobile/wallet.md) |
| Projects, gallery, My queue | H16-H21, H38, H60 | [projects](./mobile/projects.md) |
| Schedule, activity detail, schedule editing | H45, H47-H49, H59 | [schedule](./mobile/schedule.md) |
| Notifications, settings, announcements, push, realtime | H50-H52 | [notifications](./mobile/notifications.md) |
| Help desk | H61-H67 | [help-desk](./mobile/help-desk.md) |
| Scanners, offline queue, cache encryption | H22-H27 | [scanner](./mobile/scanner.md) |
| NFC badges and NFC-first scanner surfaces | H22-H26 | [nfc](./mobile/nfc.md) |
| Queue operations and activity scanning list | H25-H31 | [operator](./mobile/operator.md) |
| Live Activities (iOS) and shared orchestration | #966, H19, H22, H38, H59 | [live-activities](./mobile/live-activities.md) |
| Android Live Updates rendering | #966 | [live-updates-android](./mobile/live-updates-android.md) |
| API endpoints and schema the app relies on | | [api](./mobile/api.md) |
| UI tests and surface-state coverage | | [testing](./mobile/testing.md) |
