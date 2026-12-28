# Notifications in the app (H50-H52)

The inbox, its settings, announcements and the live connection on the phone. What is sent, to whom and by which channel is
in [features/notifications.md](../features/notifications.md).

## Permission and registration

- Nothing asks for permission at launch. The [onboarding](./account.md#onboarding-journey-h59-h61-h73) asks in its
  notifications step; without that step open the app asks once, after the opening animation. After that only a button
  asks. `notification-permission-gate.ts` decides, and holds a first-visit tutorial until it is settled.
- `readExpoPushToken` gives up after ten seconds, because the system may never answer and registrations wait for each
  other (#1965).
- `lib/push.ts` registers the phone once per person and token. Registering a token that belonged to someone else moves it
  to the new person, and signing out removes it, so their queue calls go back to email.

## Inbox

- A row shows who speaks (a person, or Emilia for the event), the sentence, and the company or activity it is about.
- A tap opens the page of [the shared map](../features/notifications.md#where-a-notice-leads-h50-h51), and a tapped push
  opens the same one. `openNotification` closes the sheet and keeps the tab's first page under it, so Back works.
- **A push that opened the app waits for the account.** Its permissions decide which pages exist, and `MeProvider` mounts
  the app again when it arrives, so the tap is held above it.
- Announcements, applications and reminders of an activity that no longer exists are read in the row.
- Swiping left deletes, after a confirmation; swiping right marks as read or unread. With only unread ones shown, a row
  just read stays until the filter changes (H50).
- The gear opens Account at its Notifications row. Settings are not in the sheet.

## Settings

Changes apply at once and are saved one after another (`lib/use-optimistic-writes.ts`), so a refused one takes back only
itself.

| Row | Control |
| --- | --- |
| A type with several channels | Menu with the channels, and Off |
| A type with one channel to choose | Switch |
| Queue calls | A switch for email only, because they always arrive in the app. Locked on while no phone is registered |
| Activity reminders | Its own page: channels, a switch for each type and one for each activity |
| Promotional email | Its own section, off until the person turns it on ([consent](../features/notifications.md#promotional-email-needs-consent-h51-1420)) |
| Live Activities | [Its own page](./live-activities.md#settings) |

Searching replaces the list with the matching activities, each with its reminder switch.

## Times

Every time follows the phone's 12 or 24-hour setting, not the app's language. Use `formatClock`, `formatDeviceClock` or
`formatEventTime` (`lib/clock-options.ts`), never `toLocaleTimeString`.

## Announcements (H50)

Holders of `announcements:manage` create, edit and delete them from Notifications, Send, with the same fields as the web.
The form says who will receive it and does not save without a destination. People are searched with
`GET /api/announcements/recipient-candidates`, which needs only that capability, not `USERS_READ`. The form shares its
sheet, translations and people picker with the activity form (`components/form-modal-sections.tsx`).

## Live connection

- `lib/server-events.ts` keeps one connection to `/api/realtime/stream` for the whole app, with the scopes the open screens
  need. It pauses in the background. Missed events are not replayed: each scope reads its state again on reconnecting.
  Rules and limits are in [realtime.md](../api/realtime.md).
- Queue and wallet polls run only while it is disconnected.
- `lib/use-cached-api.ts` reads again after a minute away, and keeps the last data on screen while there is no connection.
- `lib/notifications-setup.ts` shows pushes while the app is open and emits their category in `lib/notification-events.ts`,
  so a screen reacts without waiting for its poll. Queue and schedule pushes also refresh
  [Live Activities](./live-activities.md#keeping-them-current).
