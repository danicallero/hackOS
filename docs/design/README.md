# hackOS design system

What every surface shares: principles, states that must stay distinct, accessibility, copy and event time.
`/design-system` in the web app is the documentation of the interface and wins over these files. Read its
entries first (`pnpm design-system [entry…]`); the docs hold how it is built and what is specific to a
surface.

| You need | Read |
| --- | --- |
| When and how to use a web component | `/design-system` |
| Web page templates, sizes, component composition, motion, enforced bans | [`ui-standard.md`](./ui-standard.md) |
| Web theme, tokens, layout, overlays, saving, shortcuts, branding | [`web.md`](./web.md) |
| Mobile | [`mobile.md`](./mobile.md) |
| TV and kiosk screens | [`tv.md`](./tv.md) |
| Destinations and who sees them | [`navigation.md`](./navigation.md) |

The UI serves two situations with one system: **participants and the public**, who need calm screens they see
a few times, and **staff running a live event**, who need compact screens that stay legible under time
pressure, on bad Wi-Fi and through long shifts. One account can hold both jobs at once.

## Shared rules

- **Access is additive.** Capabilities and association facts (`isSponsorRep`) add tools; nothing hides to make
  room and there is no role switcher. `me.role` is display only (H8, H55).
- **Semantic tokens only**, on a 4 pt grid: no hex values or off-grid spacing in components. Color meaning
  comes from tones (`success`, `warning`, `danger`, `info`, `brand`, `neutral`). Status colors are for actual
  state, never to make neutral UI more colorful.
- **One interactive accent per view**, for the main action and active states.
- **Schedule category colors** identify a category, not a status, and stay the same across dates, filters and
  themes.
- **Hierarchy is scale, weight and color.** No uppercase or letter-spacing for it, except TV labels
  ([`tv.md`](./tv.md)). Numbers in columns are tabular; monospace only for codes, identifiers and countdowns
  to a date.
- **Never color alone, hover alone or a mouse alone** to communicate a state, show data or reach an action.
- **One version of each component.** Extend the shared one by props, or wrap it.
- **Web and mobile share terminology and state models**, even when their interaction patterns are native to
  each platform.
- **Text is the exception.** Layout, state and controls explain the workflow; supporting text is for risk,
  privacy, irreversible consequences or unfamiliar rules. No description that restates a title, no count
  written as a sentence (a figure beside its label), no instruction in a placeholder.
- **No empty destinations.** A concept that is not available yet is not a nav item or a "Soon" badge.

## Domain states that must stay distinct

Blurring one of these is a product bug.

- **Internal and communicated admission decisions** (H14, H15). "Accepted internally" never looks like a
  communicated acceptance. Review, Outbox and Sent decisions are separate spaces.
- **Queue physical states** (H29-H40): Called → In room → Presenting → Scored. "Bring in" and "Start
  presentation" stay separate primary actions. Judging always shows its collaborative save state: saving,
  saved, offline or conflict, who is editing, draft or submitted.
- **Scanner truth** (H22-H26): Ready → **Saved on this device** → Confirmed or Needs attention. A scan queued
  on the phone never looks confirmed by the server, and pending operations stay visible across navigation and
  restart.
- **Ticket and badge** (H22, H23, H28) are different objects everywhere.
- **Mandatory and optional notifications** (H51). A mandatory category is a locked "Always on" row, not a
  disabled switch.
- **Delete and anonymize** (H54). Eligibility is checked first; the confirmation names what is kept and what
  access is revoked.

## Accessibility

- Every interactive element is reachable and operable by keyboard, with visible focus. Dialogs return focus to
  their trigger.
- Inputs are labeled independently of placeholders; help and errors are associated with `aria-describedby`.
- Critical form errors and sync failures are announced. Busy states are exposed and prevent a repeated submit.
- Every chart has a table or text alternative with its exact values.
- The system's reduced-motion, contrast, transparency and text-size preferences are honored.

Web landmarks, focus, checks and shortcuts: [`web.md`](./web.md#accessibility-web). Mobile:
[`mobile.md`](./mobile.md).

## Copy and localization

How to write is in `/design-system`: `pnpm design-system writing messages button`. Three rules have no page
there:

- The cookie notice keeps its political joke on purpose. It is translated, never softened.
- An API message is never shown as the error text. Translate the cause, and offer no Retry for a 4xx (R038).
- The consequence of a dangerous action is said once, in its `AlertModal`, not also beside the button.

**Where text lives.** `packages/shared/locales/{en,es,gl}/`, edited directly: `common.json` for a text both
apps show with the same words, `web.json`, `mobile.json`, `email.json`, `audit.json` and
`ios-permissions.json`. When a shared text needs each app's own name for a place, it quotes it with `$t(key)`,
and every app must have that key.

`pnpm check:copy` (in `pnpm lint`) rejects a key missing in one language, a key nothing uses, a text repeated
in both apps' files, story ids (`H29`) and capability keys (`queue:admin`) in copy, a middot between parts, a
dash standing in for a missing value, "enterprise" for "company", a unit glued to its number, and stock
phrases of generated text (`/design-system`, Writing, AI tone). `pnpm check:docs` rejects the same phrases
in the docs and in the API's descriptions and errors.

**Settled names.** One name per concept, in every surface:

| Concept | es | gl | en |
|---|---|---|---|
| Whoever helps teams: mentors, sponsors and staff | Equipo de apoyo | Equipo de apoio | Support team |
| What each of them publishes | Perfil de apoyo | Perfil de apoio | Support profile |
| `/queue` | Colas | Colas | Queues |
| `/judging` | Evaluación | Avaliación | Judging |
| Answering whether you will come | Asistencia | Asistencia | Attendance |
| Those answers, beside recorded attendance | Asistencia prevista | Asistencia prevista | Expected attendance |

"Mentor" is only the role of a person, and "RSVP" is only a name in the code.

### Event time

Every date and time a person reads or types, on web and mobile, is the **event's** wall clock: the timezone in
event settings (H45, H47), delivered to a signed-in account as `eventTimezone` on `GET /api/me`. It is never
the device's or browser's. Public pages and the TV read the zone from `GET /api/public/event`.

- Convert only through `@hackos/shared/event-time` (`instantToWallClock`, `wallClockToInstant`,
  `formatInZone`). It is safe across clock changes: a wall time that repeats means its first occurrence, and
  one that is skipped moves ahead by the gap. Both apps read the zone through their `lib/event-time.ts`.
- Show a short zone name ("CEST") next to a time or column header only when the event zone differs from the
  device's.
- Native mobile pickers only speak the phone's zone, so `DateTimeField` hands them the event wall clock as
  device-local fields (`toPickerDate`) and converts the answer back (`fromPickerDate`).
- On web, display goes through `formatEventDate(value, language, preset)`, or `eventDateFormat` for a reusable
  formatter (`lib/datetime.ts`). A stored timestamp uses the `dateTime` preset. Presets spell out their fields
  instead of `dateStyle`/`timeStyle`, because browsers differ on the glue ("," or "at"). Add a named preset
  for a different shape; do not call `Intl.DateTimeFormat` or `toLocale*String` for a displayed timestamp.

## Definition of done for UI work

- References its stories and supports capability combinations.
- Covers loading, empty, error, success, disabled and permission-denied states; on web, none of them changes
  the page height after first paint ([stable page
  height](./web.md#stable-page-height-and-single-frames-hard-rule)).
- Has keyboard, focus, accessible names and announcements.
- Updates Spanish, Galician and English together, and the `/design-system` entry it changes.
- Is checked at narrow and wide sizes, and on a real device where native or offline behavior applies.
- Has tests for state transitions and interaction. They use accessible roles and names; a flow that needs a
  stable hook across locales or apps takes it from `@hackos/shared/ui-test-ids`.
