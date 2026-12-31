# Mobile app (`apps/mobile`)

The Expo Router app for iOS and Android. This is the index: read it, and then only the area you touch.

- What screens look like and which component to use: [design/mobile.md](../design/mobile.md).
- What the product must do: the `docs/features/` document linked from each area.

Dependencies go one way: `app`, `components`, `lib`, `theme`. A file imports from its own layer or a lower one, and never
in a cycle. What measures the window belongs to `theme`.

## Rules that apply everywhere

- **Capabilities, never roles** (H8, H55). Tabs, routes and actions depend on the capabilities of `/api/me`. A hidden tab
  checks its own and sends the person to Schedule.
- **The layout follows the window**, never a device model or how it is folded ([adaptive](./adaptive.md)).
- **Failures say why.** A failed action uses `showError` or `showFailure`, Retry shows only when trying again can help
  (R038), and a failed load never looks like an empty list. Retry sends what the screen holds when it is pressed
  (`lib/use-latest-callback.ts`).
- **Mutations** go through `apiMutation` or `jsonBody`, and caught values through `toError`. `pnpm check:patterns` rejects
  copies. Critical ones carry an `Idempotency-Key`.
- **Times** are on the event's clock (H45, H47): `formatEventTime`, never `toLocaleTimeString`
  ([exceptions](./schedule.md#event-time-h45h47)).
- **Texts** are in `packages/shared/locales/{es,gl,en}`. Those are the app's only languages, and
  `plugins/withAndroidResConfigs.js` leaves the rest out of the Android app.
- **Stacking** uses `zIndex` of `theme/tokens.ts`, never a number.
- **Symbols** need a Material name in `lib/symbol-names.ts`, or they do not compile.
- **Touch targets** are 44 pt, also for a smaller control (#1168). Every switch is `AppSwitch`.
- **Native changes** (`modules/*`, plugins, patches, native packages) need a new development build and a store build. Expo
  Go cannot run the app ([dev-setup](./dev-setup.md)).

## Tests

Screens in `test/ui` render through `renderMobile` (`test/ui/render.tsx`), with the gesture root and fixed safe areas.
`jest.setup.js` replaces Reanimated and the gesture handler: gestures do nothing, and `Swipeable` draws its actions. Ids
shared with the browser and device tests are in `@hackos/shared/ui-test-ids`.

They do not show what a screen looks like: a visible change needs
[screenshots](../testing/ui-testing.md).

## Areas

| Area | Stories | Document |
| --- | --- | --- |
| Tabs, overflow, Account and wallet entry | H55, H8 | [shell](./shell.md) |
| How the tab shell works inside | H55 | [router-tabs](./router-tabs.md) |
| Foldables, large screens, panes, safe areas | H55 | [adaptive](./adaptive.md) |
| Errors, loading, titles, filters, sheets, haptics, text size | H50, H63 | [ui](./ui.md) |
| Sign-in, session, launch without connection, developer mode | H4, H10, H12 | [auth](./auth.md) |
| Account, language, profile editor, onboarding, deletion | H7, H27, H54, H59 | [account](./account.md) |
| My applications, reading and deciding them | H12-H15, H57 | [applications](./applications.md) |
| Person and company profiles, photos, CV | H44, H45, H55 | [profiles](./profiles.md) |
| Contacts and company tags | #935 | [diary](./diary.md) |
| Ticket and badge wallet | H28 | [wallet](./wallet.md) |
| Projects, gallery, My queue | H16-H21, H38, H60 | [projects](./projects.md) |
| Schedule, activities and their form | H45, H47-H49, H59 | [schedule](./schedule.md) |
| Inbox, settings, announcements, live connection | H50-H52 | [notifications](./notifications.md) |
| Help desk | H61-H67 | [help-desk](./help-desk.md) |
| Scanners, offline queue, encryption | H22-H27 | [scanner](./scanner.md) |
| NFC badges | H22-H26 | [nfc](./nfc.md) |
| Queues and activity list | H25-H31 | [operator](./operator.md) |
| Live Activities, on both platforms | #966 | [live-activities](./live-activities.md) |
| Android's drawing of them | #966 | [live-updates-android](./live-updates-android.md) |

## Build and release

| Task | Document |
| --- | --- |
| Run it on a phone or simulator, variants, patches | [dev-setup](./dev-setup.md) |
| Signing, push and store keys | [credentials](./credentials.md) |
| Build and publish a version, minimum supported build | [release](./release.md) |
