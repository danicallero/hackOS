# hackOS design system, UI & UX

The design rules every hackOS surface shares. Product behavior stays owned by
`plan/historias-hackos.md` (H1-H75); this set owns *how things look, read and
feel*. Section numbers are stable references, so they are not consecutive.

`/design-system` is the documentation of the interface and wins over these files.
Read its entries first (`pnpm design-system [entry…]`); what follows is how it is
built, and what is specific to mobile and TV.

## Which file

| You need | Read |
| --- | --- |
| Web components: templates, sizes, headers, tables, in-place editing, overlays, states, motion | [`ui-standard.md`](./ui-standard.md) (the web contract; wins over the other files here) |
| Other web rules: tokens (§2), edition and branding, buttons, filters, icons, lists that open, layout (§4b), shortcuts | [`design-web.md`](./design-web.md) |
| Mobile (§12): component contract, tokens, tabs, editors, wallet, Live Activities | [`design-mobile.md`](./design-mobile.md) |
| TV and kiosk screens (§11b) | [`design-tv.md`](./design-tv.md) |

## Index

| Section | Answers |
| --- | --- |
| [Product brief](#product-brief) | Who the UI serves |
| [1. Principles](#1-principles) | The rules every other rule derives from |
| [2. Shared foundations](#2-shared-foundations) | Tokens and color meaning on every surface |
| [7. Information architecture](#7-information-architecture) | Personal area and additive workspaces |
| [8. Domain states](#8-domain-state-models-that-must-stay-visually-distinct) | Business distinctions the UI must never blur |
| [9. Accessibility](#9-accessibility) | Keyboard, labels, announcements, color |
| [10. Copy and localization](#10-copy-and-localization) | Writing rules, trilingual dictionary, event time |
| [13. Definition of done](#13-definition-of-done-for-ui-work) | The checklist for every UI change |
| [15. Don'ts](#15-donts) | What this system never does |

## Product brief

hackOS runs a hackathon end to end: applications, admissions, accreditation,
live judging queues, sponsors, and communications — one platform replacing
four legacy tools. Its UI serves two very different situations with one design
system: **participants and the public**, who need calm, task-led screens they
see a few times; and **staff running a live event**, who need compact,
state-led screens that stay legible and safe under time pressure, flaky venue
Wi-Fi, and long shifts. A single account can hold both jobs at once —
capabilities add tools, they never switch identities.

## 1. Principles

**Summary: one design system, two densities; capabilities add, never switch;
layout explains, text is the exception.**

- **Participant and public experiences are calm, approachable, task-led.**
- **Staff and live-event experiences are compact, state-led, resilient under
  time pressure.**
- **Access is additive and capability-based.** Roles are illustrative only and
  must never become exclusive workspaces or a role switcher (H8, H55).
- **Layout, state, and affordance explain the workflow.** Supporting text is
  reserved for risk, privacy, irreversible consequences, or genuinely
  unfamiliar domain rules.
- **Web and mobile share terminology and state models**, even when their
  interaction patterns are platform-native.

## 2. Shared foundations

- **Semantic tokens only**, on a 4-pt grid. No hex values or off-grid spacing in
  components. Web values are in [`design-web.md`](./design-web.md#web-tokens),
  mobile ones in [`design-mobile.md`](./design-mobile.md#tokens-and-layout-rules).
- **One interactive accent per view**, for CTAs and active states only. Never
  decorative, never a background wash.
- **Color meaning comes from semantic tones** (`success`, `warning`, `danger`,
  `info`, `brand`, `neutral`), so a color means the same thing everywhere. Status
  colors are reserved for actual state (queue, decision, sync), never to make
  neutral UI more colorful.
- **Schedule category colors** identify a category, not a status, and stay the
  same across surfaces, dates, filters and themes.
- **Hierarchy is scale, weight and color.** No uppercase or letter-spacing for
  it; reserve uppercase for real codes (badge IDs, room codes). TV labels are the
  one exception ([`design-tv.md`](./design-tv.md)). Numbers in columns are tabular;
  monospace only for codes, identifiers and countdowns to a date.

## 7. Information architecture

A stable personal area for every account plus additive capability-gated
workspaces: nothing hides to make room, and there is no role switcher. Concepts
that aren't available yet don't become empty nav items. Each destination has one
name, shared by its nav item and page title. Time-critical work sits above
configuration during the event, and counts and state communicate attention, not
"Soon" badges. Destinations and capability gates for web and mobile:
[`navigation.md`](./navigation.md).

## 8. Domain state models that must stay visually distinct

**Summary: these distinctions are business-critical; blurring them is a
product bug, not a styling choice.**

- **Internal vs communicated admissions decisions** (H14–H15): "accepted
  internally" must never resemble a communicated acceptance. Review → Outbox →
  Sent decisions are separate spaces.
- **Queue physical states** (H29–H40): Called → In room → Presenting →
  Scored. "Bring in" and "Start presentation" stay separate primary actions.
  Judging shows persistent collaborative save state (saving/saved/offline/
  conflict, who's editing, draft vs submitted, attribution of changes).
- **Scanner truth** (H22–H26): Ready → **Saved on this device** → Confirmed /
  Needs attention. A locally queued scan must never look like
  server-confirmed completion; pending device operations stay visible across
  navigation and restart.
- **Ticket vs badge** (H22–H23, H28): visibly distinct objects everywhere.
- **Mandatory vs optional notifications** (H51): mandatory categories render
  as a locked "Always on" row, not a disabled switch.
- **Delete vs anonymize** (H54): eligibility is checked first; the
  confirmation names what is retained and what access is revoked.

## 9. Accessibility

- Keyboard: every interactive element reachable and operable; visible focus on
  buttons, rows, tabs, menus, dialogs; dialogs return focus to their trigger.
- Labels: all inputs labeled independently of placeholders; helper/error text
  associated via `aria-describedby`.
- Announcements: critical form errors and sync failures are announced; busy
  states are programmatically exposed and prevent accidental repeat submits.
- Never rely on color alone for queue, decision, connection, or scan state.
- Charts expose exact values outside hover-only tooltips (table or text
  alternative for every chart).
- Honor the system's reduced-motion, contrast, transparency and text-size
  preferences.

Web landmarks, focus management, target sizes and shortcuts:
[`design-web.md`](./design-web.md#accessibility-web). Dynamic Type:
[`design-mobile.md`](./design-mobile.md#accessibility-mobile).

## 10. Copy and localization

**Summary: every string lives in the i18n dictionary in es/gl/en; copy names
tasks and objects, never internals. Machine-enforced by `pnpm check:copy`.**

`scripts/check-copy.mjs` (part of `pnpm lint`) also rejects the middot as a
separator and a dash standing in for a missing value. It checks every i18next resource
under `packages/shared/locales/{en,es,gl}/{common,web,mobile,email}.json`:
every key carries **es / gl / en**, and copy never leaks story IDs (`H29`) or
capability-key syntax (`queue:admin`).

All translation resources under `packages/shared/locales/{en,es,gl}/` are
canonical runtime JSON and must be edited directly. The four namespaces are
`common.json`, `web.json`, `mobile.json`, and `email.json`; `check-copy.mjs`
validates their locale coverage and copy rules.

Which word names each thing is in `/design-system`, Writing.

Writing rules:

1. Titles name the object or task.
   Do not add an eyebrow that repeats the title or labels an obvious preview.
   Keep a short label when it distinguishes a real state or identifies a metric;
   use normal capitalization and spacing rather than all caps or tracking.
2. Buttons use a verb + concrete object where ambiguity exists.
3. Descriptions explain only risk, consequence, policy, or an unfamiliar
   state.
   Toast headings name the action/event in two or three words (for example,
   “Añadir reto”). Use a single line for simple actions, confirmations and brief
   errors. Reserve title + expanded body for long messages or specific failures
   needing an explanation, and define a contextual heading for long
   feedback in all three languages. Never use a generic failure as a substitute
   for reviewing the operation's copy.
4. Placeholders contain examples, not instructions.
5. Avoid "below", "navigate", "manage", "seamlessly", "get started", and
   enumerations of visible content.
6. Never expose story numbers, capability keys, API concepts, or internal
   state names to ordinary users. Capability-denied states say "Ask the
   organization for access to …", not the capability key.
7. A count earns its place only when it changes what the reader does: progress
   against a quota ("1 of 3"), pending items that need action (including tab and
   filter counts), or the size of a result while a search or filter is active.
   Never total the rows of a short list already on screen; the size of a
   paginated population organizers track stays under the page title. A count is
   a chip, not a sentence.
8. Preserve deliberate brand personality when it is specific and human — the
   cookie notice's political/Ursula joke is explicitly retained (localized and
   tokenized, but not sanitized).

Calibration examples:

| Instead of | Write / do |
| --- | --- |
| "Sign in to hackOS." | Omit — title and fields suffice |
| "Venue preview", "Pass preview" above an obvious configuration preview | Omit the eyebrow; retain labels that distinguish front/back or real/draft state |
| "Upload a standard logo and, optionally, an alternate logo…" above upload buttons | Omit; the upload buttons and fallback hint explain the choice |
| "No applications yet" + "This user hasn’t started any application form" | Keep only the empty-state title |
| "Choose a mode" below "Display mode" | Keep a screen-reader legend; omit the repeated visible heading |
| "Create rooms in Administration to start building queue views." | Empty state "No rooms yet" + **Create room** |
| "The accreditation scan capability is required." | "Ask the organization for access to accreditation." |
| "H19: lets each participant create…" | "Participants can create their own projects." |
| Generic "Pending" on an offline scan | "Saved on this device" |
| "Nothing to show" | Contextual: "No users", "No applications", "No results" |
| "Turn off" on mandatory queue alerts | Locked "Always on" row |
| "Waiting room (2)", "Teams in queue: 4" as headings | Title plus a `CountChip` |
| "Showing the first 511, refine your search" under a list title | Pagination footer "1–50 of 574" |
| "Notes about this user…" as the placeholder of a field labelled Notes | No placeholder; placeholders only give an example |
| "Use these when the participant does not want a Wallet pass" under a QR section | Omit; the section title says what it is |
| "No passes yet" + "No meal or workshop passes scanned" | Keep only the empty-state title |
| A danger zone line repeating the confirmation's consequence | The consequence lives only in the `AlertModal` |
| An API message shown as the error text ("At most 500 slots…") | A translated cause; no Retry for a 4xx (R038) |

### Event time

Every date and time a person reads or types, on web and mobile, is the
**event's** wall clock: the timezone in event settings (H45/H47), delivered to
any signed-in account as `eventTimezone` on `GET /api/me`. It is never the
device's or browser's. This covers the schedule roster and its CSV export, the
schedule forms, every `DateTimeInput` / `DateTimeField`, and clock readings in
queue, presence and application views. Convert only through
`@hackos/shared/event-time` (`instantToWallClock`, `wallClockToInstant`,
`formatInZone`): Intl only, DST-safe (a wall time that repeats when clocks go
back means its first occurrence; one skipped when they go forward moves ahead by
the gap). Web reads the zone through `lib/event-time.ts`, mobile through
`lib/event-time.ts` (`useEventTimeZone`). Show a terse zone name ("CEST") next to
a time or column header only when the event zone differs from the device's;
otherwise add no label. Native mobile pickers only speak the phone's zone, so
`DateTimeField` hands them the event wall clock as device-local fields
(`toPickerDate`) and converts the answer back (`fromPickerDate`). Public pages
and the TV already format with the zone in `GET /api/public/event`.

On web there is one display path: `formatEventDate(value, language, preset)`
(or `eventDateFormat` for a reusable formatter) in `lib/datetime.ts`. It
follows the UI language and the event zone, never the browser's. Any stored
timestamp ("submitted", "created", "opens", "expires", a publish time) uses the
`dateTime` preset ("05 Jan 2026, 14:30"), so it reads the same on every screen.
Presets spell out their fields instead of `dateStyle`/`timeStyle`, because
browsers differ on the glue ("," versus "at"). Add a new named preset for a
genuinely different shape (compact `dayMonthTime`, chart buckets, `clock`);
do not call `Intl.DateTimeFormat` or `toLocale*String` for a displayed
timestamp. Only `datetime-local` input values use `toDatetimeLocal` /
`fromDatetimeLocal`.

## 13. Definition of done for UI work

Every UI change, web or mobile:

- References its Hxx stories; supports capability *combinations*, not fixed
  roles.
- Covers loading, empty, error, success, disabled, and permission-denied
  states; on web, none of them changes the page height after first paint
  ([stable page height](./design-web.md#stable-page-height-and-single-frames-hard-rule)).
- Provides keyboard, focus, accessible-name, and announcement behavior.
- Updates Spanish, Galician, and English together.
- Uses shared tokens and primitives — extends the shared layer rather than
  forking.
- Includes responsive verification, and real-device verification where
  native/offline behavior applies.
- Adds or updates tests for state transitions and interaction semantics.
- Keeps cross-surface UI hooks in `@hackos/shared/ui-test-ids` when a flow needs
  a stable contract across locales; tests prefer accessible roles and names,
  never styling classes or layout text.

## 15. Don'ts

The system never does these. Treat a diff that introduces one as a bug:

1. No role-based UI. `me.role` is display-only; gating is always by
   capability or association fact (`queue:status`, `isEnterpriseJudge`,
   `isSponsorRep`).
2. No hardcoded colors (hex/oklch) or off-token spacing in components.
3. No hardcoded user-facing strings — everything through the i18n dictionary,
   all three locales at once.
4. No story IDs, capability keys, or API/database concepts in user-facing
   copy.
5. No shadows on inline surfaces; elevation belongs to overlays only.
6. No second version of a shared component — extend by props or wrap.
7. No one-off control geometry: use the shared `size` variants and tokens.
8. No mouse-only interactions: no clickable rows without keyboard semantics,
   no hover-only data.
9. No color-alone state communication, and no toast-only critical failures.
10. No descriptions that restate the title or enumerate visible content;
   no "Soon" badges as attention devices; no counts written as sentences
   (use a count chip) and no instructions in placeholders.
11. No UI that makes a locally queued scan look server-confirmed, or an
    internal decision look communicated.
