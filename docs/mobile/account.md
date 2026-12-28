# Mobile account, profile editing and onboarding

## Account screen

The account screen displays the shared `/api/me` profile and keeps the
participant-facing overview short. Pulling down refreshes `/api/me` and the
food-intolerance labels; the label dictionary is also cached on device
(`lib/offline-cache.ts`) so a device that goes offline before its first
successful fetch still shows dietary labels instead of bare numeric ids.
The header is the shared profile page ([the profile page](./profiles.md#the-profile-page-h7-h55-935), `components/profile-page.tsx`). The status line is the role and the
accreditation, joined with a comma ("Organizer, Accredited"); the Ticket
button sits in the bar's trailing corner and the wallet's close circle opens
where it stood (H28).

The Account connection warning appears below the profile identity header, before
the profile fields, so it stays outside the avatar’s cutout transition.

Account's Profile section has a row that opens the signed-in
person's applications on the web (H12-H15); there is no native applications screen.

Account language row (`components/account-screen.tsx`) — on iOS the whole row
is the `MenuView` trigger (`components/app-menu.tsx`). On Android that wrapper draws
the iOS-style `MenuPopover`; the row stays a `Pressable` calling `ref.show()`, with
the menu anchored to a 1dp strip at the row's trailing edge.

`lib/i18n.tsx` — react-i18next wrapper (`useLocale()` keeps the original
`{ language, setLanguage, t }` shape) reading `packages/shared/locales/
{en,es,gl}/{mobile,common}.json` — mobile-specific strings plus the subset
shared verbatim with `apps/web/src/lib/i18n.ts`, synced to `me.language`
from `/api/me`. `mobile.json` is intentionally smaller than the web app's
`web.json`: it covers scanner and participant controls, not the full web
admin surface.

### Language and iOS (H7, #1918)

The account holds the language. iOS picks the language of its own buttons, alerts and permission
texts, so `components/language-sync.tsx` and `lib/system-language.ts` keep both in step:

- `app.config.ts` declares English, Spanish and Galician through `locales`. The permission texts are
  in `packages/shared/locales/{en,es,gl}/ios-permissions.json`, never in `app.json` or a plugin
  option; `test/ios-languages.test.ts` fails when a plugin adds one without its three languages.
- Before sign-in the app opens in the phone's first language that hackOS has, else in English.
- At sign-in the account's language wins. It is written to `AppleLanguages`, which iOS reads when the
  app starts: after a language change, Apple's buttons and alerts follow on the next launch.
- Picking a language for hackOS in the iOS Settings app while signed in saves it to the account.
- iOS has no Galician. The app writes `gl, es`, and `CFBundleAllowMixedLocalizations` lets Apple's
  controls take Spanish instead of English.
- Native date pickers get `pickerLocale(language)` (`lib/clock-options.ts`): the app's language with
  the phone's region and 12/24-hour setting. It applies at once.

Standalone profiles, Help desk requests and Account settings
open above the tabs and use the screen's own safe area. Helper affiliations already represented by a linked company
are shown once. Embedded iOS segmented pickers ignore
the hosting window's safe area; the React Native row owns their spacing.

## Food intolerances (H7)

Food intolerances opens `app/others/dietary.tsx` (`components/dietary-screen.tsx`,
`lib/dietary.ts`), drawn like the RSVP page: a `WashPage` with the onboarding food
step's wash and `DietaryFields`. It edits the dietary answer, including an explicit
"No restrictions" option (#933) that `PATCH /api/me` records as a confirmed empty
answer, and the notes that match the web's `foodIntoleranceNotes` (hidden while No
restrictions is on). Save floats while the answer differs from the stored one, rides
above the keyboard, is off without an answer or a connection, and returns to Account;
a failed save says why in the error toast and keeps the answer. The row is read-only
offline or once `dietaryLocked` (H7: after an accepted application the first answer is
allowed, then only staff change it), and so is the page if it locks while open.

## Networking profile editor (#934, #935)

"Edit networking profile" (#934, #935), always shown in the same section, opens the
`app/networking-profile.tsx` modal (`components/networking-profile-screen.tsx`,
`lib/networking-profile.ts`). It is the form card (`RisingFormCard` + `FormCard`,
like the activity and help request creators) and is always the editor. There is no
checkmark: edits save themselves a moment after the last one, and on closing or leaving
the app, so the X or a drag only closes. Saves run one after another (`lib/networking-profile.ts`)
and an answer never overwrites what was typed meanwhile. A failed save keeps the edits and
offers Retry; a link that is invalid or repeated is marked on its row and left out, without
holding back the rest. While a CV or photo uploads, saving and closing wait for it. A glass panel docked at the bottom, in the cards' own column, holds the
"Share my profile" switch with its state (Shared or Not shared) right beside it, also part of
the switch's name, and "More info" (a glass card: wristband scanning, being a
dot in the connections graph on public screens, which can be photographed, and
turning sharing off). "Vista previa" (Preview), opposite the close button,
opens the pending card in the very screen a scan opens
(`PersonProfileScreen` with `preview`; nothing there writes), shared or not. The switch is the only
decision and applies at once: turning it on first asks for confirmation with the full notice
(#934, #935), turning it off never asks, and a failure puts it back. Onboarding never opens this screen: it asks
one question per page with the same pieces (see "Onboarding journey").

The card keeps its layout and is edited in place, with no visible labels: headline, where-to-find-you and bio ([`design/mobile.md`](../design/mobile.md), "Fields without a
label"), the account photo through
`ProfilePhotoMenu`. A photo added or replaced here opens its eye at once,
stored by the upload itself (`?showOnProfile=true`), while the other edits stay
a draft and Save waits for the upload; the Account avatar never changes it
([`directory.md`](../features/public-profile.md)). Small eyes (`VisibilityToggle`, a `switch` role) sit on
the name (full surname), the photo, the project and challenges rows and the CV
tile; open is a filled circle, closed (`eye.slash`) a hollow one that means
scanners do not get it, and the label reads the field and its state ("Project,
Hidden"). A one-step tutorial explains the eye the first time the editor opens,
and "More info" keeps the same explanation. A hidden element stays
on screen grayed instead of disappearing (while projects are hidden the card
carries none, so the last ones seen, or a placeholder row, are shown grayed).

Saving is `PUT /api/me/public-profile` under one `Idempotency-Key` per change
set. Social links are rows in the same card
(network tile, network name, value), up to six. Tiles are neutral gray with a
monochrome glyph (`components/social-glyph.tsx`, inlined Phosphor paths,
since SF Symbols has no brand marks); the read-only card rows use the same
tiles. Tapping the tile or name opens the network picker, the
system menu (`MenuView`, Liquid Glass on iOS 26) like every other menu in the
app: each network with its mark in an inline section and a destructive
Remove below. SF Symbols has no brand marks, so
`plugins/withIosSocialGlyphs.js` turns the same paths
(`lib/social-glyph-paths.json`) into vector template image sets
(`social.<kind>`) in the iOS asset catalog at prebuild, and `MenuView`
renders actions with an `assetImage` through `@expo/ui`'s SwiftUI views
(its community menu passes only SF Symbol names); Android's popover shows
the same `glyph`. New marks need a native build. While GitHub can be linked, the network menu also lists
GitHub, which starts the account link (an empty row is dropped, since
GitHub is not a typed address). The linked GitHub row's menu (open, hide
or show on the profile, link another account) is the same system menu. A new row takes the
first unused network; LinkedIn, X and Instagram show only the handle while
the stored link keeps the full address (a typed `@` or a pasted address is
reduced to the handle, shared with web through
`@hackos/shared/social-links`); empty rows remain editable but are omitted
from the save. The linked GitHub account (`GET /api/me/github`) shows as a
row with an eye (`showGithub`, saved with the rest) and a menu to open it or
link another account; with none linked, a Link GitHub row starts the same
app-callback OAuth flow as projects (`linkGithubAccount` in `lib/github.ts`,
`selectAccount` for another account). Cancel discards the draft. GitHub stays account-managed and does not count toward the six. It
saves `socials` with the text and sends `shareCv` only when a CV exists.

**CV** (the side tile): a CV taken from the application (`cv.source:
  "application"`) always wins and is read-only here, with only the eye. With no
  application CV the phone manages the upload with `expo-document-picker`
  (`lib/profile-cv.ts`): with no CV the tile reads "Upload CV"; an uploaded CV
  shows the tile with its eye plus Replace CV and Remove CV (confirmed) rows.
  A PDF over 5 MB or a non-PDF is refused before sending, and the API's
  400/413/409 answers map to localized errors. Upload and removal save on their
  own (`POST`/`DELETE /api/me/public-profile/cv`, one `Idempotency-Key` per
  attempt, a spinner on the tile) like the photo; only sharing waits for Save.

## Onboarding journey (H59, H61, H73)

`app/onboarding.tsx` (`components/onboarding-journey-screen.tsx`,
  `lib/onboarding-journey.ts`) walks the server-driven `GET /api/me/onboarding`
  one step at a time: food, public profile, mentor profile, meals and activities and
  notifications. It and `/notification-onboarding` take the full screen and cannot
  be swiped or backed away; their own actions leave them. Only `pending` and `deferred` steps are offered, so anything
  completed on any device, skipped or declined never returns. Every page carries the
  edition's lockup (`BRAND_EVENT_LOCKUP` in `lib/brand-artwork.ts`, tinted to the
  backdrop ink). The welcome lists the steps, then "Start" with a quiet "Remind me
  later" above it; it does not restate the person's role or companies.
  Every step has the same dock (H59, H61, H73): Back at the leading edge and one primary,
  "Continue", which stays disabled (`accessibilityState.disabled`) until the step's
  completion condition holds; the only other exit is the same quiet "Remind me later",
  which records `defer` and leaves. It is offered only while the step's server `actions`
  include `defer` (the web's `STEP_EXITS`). Skip appears nowhere on mobile: the one truly optional
  step (share) stays on the web.

  | Step | Continue enabled when | Exits |
  |---|---|---|
  | Welcome | always ("Start") | Remind me later |
  | Food and allergies | an answer: no restrictions, or at least one restriction or note | Remind me later |
  | Food review (this phone only) | always; "Change" beside it while still editable | none |
  | Public profile, the question | one of the two answers is chosen | "Not now" is one of the answers |
  | Mentor profile, the question | one of the two answers is chosen (preselected when turning down is not allowed) | Remind me later |
  | Public and mentor profile, their pages | always ("Skip" while the answer is empty) | Remind me later, which keeps what was typed |
  | Meals and activities | every open item has an answer ("Not sure" counts) | Remind me later |
  | Notifications | always, in every phase | Remind me later |

  The choice steps open with why, in at most three one-sentence points, then the two answers as single-choice cards (the way
  out says what it means under its label; not being a mentor is only offered when the
  server allows `decline`). "Yes" goes on, inside the
  step, to one question per page (`components/onboarding-share-step.tsx`: name and photo, what you
  do, one line, one link; `components/onboarding-mentor-step.tsx`: topics, hours) and a last page
  whose button is the only thing that publishes. That page says what sharing means before the card,
  and there is no second confirmation. Everything else is left to the profile, in Account.
  The pages, what each saves and the facts about sharing are shared with the web
  (`@hackos/shared/guided-profile`), and so are their texts (`common.json`).
  `lib/use-guided-profile.ts` holds the privacy rule: each answer is saved by itself, and only its
  own field, while nobody can see the profile; once anybody can, a save would show at once, so the
  answers wait on the phone until the last page. A published help desk profile counts even with the public
  one hidden, because teams see the whole profile there. The photo has its own eye on the name page
  while there is one; adding it there opens the eye. It reads the server again before every write, so a
  profile shared or hidden elsewhere meanwhile is never undone: the page changes to say so. Somebody who
  already shares or mentors is offered to go through it or to leave it as it is, never "Not now".
  The page reached is kept per phone (`useGuide`, `lib/onboarding-device.ts`) until the step is
  answered. "Not now" and "I won't be a mentor" record `decline` ("Not now" also saves the profile hidden).
  Offering help shares the public profile too, because the server does both together; the mentor's last
  page says it first, before the topics and hours, only to somebody who does not share yet (`AlsoShares`). People who are not
  participants (`attendsAsParticipant`) read neutral scan copy, the mentor step's
  "Mentoring is not judging" point, and in the public profile editor "What you do"
  with no project switch. Food answered elsewhere is read back
  once per phone, with Change while it is still editable and a pointer to the staff
  once it is locked. Meals and activities are grouped by day, each with its time and place,
  and each day says once until when to answer. The notifications step first registers this
  phone for push; when it is registered it walks three sub-steps with the same
  layout (push notifications, Live Activities with the kinds in the same sortable priority list as Settings, email), the first two
  saved as each switch changes, and the email choices, where email is opt-in by default and queue calls can
  be turned off. Without a registered phone only the email choices appear
  (queue email stays on), and the same when the permission is refused here even if
  another phone is registered; the step then says so and offers the system settings (or
  Retry when registering failed), and coming back allowed opens the phone's choices. The choices are read again after registering, so
  email is never judged on an earlier state. The step shows that it is loading while the phone
  answers, and waits five seconds at most for it to register (never while the system's question is
  open): after that it goes on as for a phone without notifications. A step whose data
  cannot be read shows the error with a retry, and "Remind me later" then leaves without recording
  anything if the server does not allow `defer`: no step may end without content or a way out (#1965). It is asked on each phone, but only when the
  server lists the step for this person; one the server no longer has when it is answered just moves on. The last step's Continue closes the
  journey for everyone. Identity and the share card stay on the web.
  `OnboardingPrompts` (`components/onboarding-prompts.tsx`, mounted by `_layout.tsx`) pushes it once per app process and sign-in while
  steps are open, only in the foreground, never over a scanner route (`/scan…`,
  `/activities/:id`, `/activities/person/…`, `/others/person/…`), and not when a link,
  widget, shortcut or notification opened the app (`lib/launch-destination.ts`).
  **Everything asked on entry is a step of this journey**: do not add a sheet of its own
  for a new question. `useOnboardingJourney` reads it again each time the app comes to
  the front, so an activity offered while the app was in the background is asked about
  then, and a failed read is retried. A profile refresh never reads it, and being
  on `/others/rsvps` or `/others/dietary` while steps are open counts as being asked: the
  journey must not open over the page where the person is answering. A step turned down on the web or switched
  off by the organisers is not asked; the Account rows stay.

Signing out while offline with a scanning capability warns first that
re-authentication needs a live server.

## Personal RSVP answers (H59)

Account shows a "Meals and activities" navigation row (RSVP) at the end of Event data only when
`GET /api/me/rsvps` offers the person at least one activity. Role targeting is
resolved by the API; event access alone does not show the row.
It pushes `/others/rsvps`, a subpage in the same native stack as
notification preferences, drawn as the onboarding's RSVP step: the same
ceremony wash, drifting symbol, lead and glass cards, its large title on the page
and only the native Back item in a transparent bar. It reads
`GET /api/me/rsvps`, including non-meal activities and role-targeted offers,
with explicit Yes / No / Not sure choices; there is no bulk answer. Activities are grouped
under their day. The day says once until when to answer, "Answer before …" with the earliest
`closesAt` still open under it, or that its answers are closed when none is. Each activity is its
own card: a round glyph (a meal's fork and knife, otherwise a calendar), the name, and its time and
place on one line. An activity with a description makes that whole header the control that opens
it (a chevron at the right, closed at first), and the Markdown goes under it across the card.
The choices are three pills with a selection haptic. **Three filled pills are a missing answer**:
once there is one, only that pill stays filled, solid light with dark text, and the others are bare
labels, so what is left to answer shows without a badge or a note. It is not a segmented control,
whose track and thumb barely show on a tinted card. At accessibility text sizes the text goes
under the glyph and the pills stack. Closed or cached offline answers are read-only: the choices
stay visible, greyed out with the answer still selected, and one that closed before the rest of its
day says so under them with a lock. An empty offer list has an explicit empty state with its Emilia drawing and no lead; read errors
have Retry. Save floats at the bottom (`WashPage`'s `dock`) only while there are changes and sends only
changed, unlocked answers, leaving unanswered items untouched. One activity that closed meanwhile
rejects the whole save: the error toast says why, the offers are read again and the other answers stay
ready to save. The onboarding's step does the same, with the reason above its buttons, and never
moves on without having saved.

The lead is the page's own (`rsvpLead`): the onboarding's says the answers can be changed in
Account, where this page already is.

## Sub-pages: Statistics, Storage, Legal

The overview is grouped into Profile, Contact, Event
details, App, Account, and Session; staff with personal logistics-statistics
access or `sponsors:manage` also see a Staff section (Statistics and Company
tags respectively, [Company tags](./diary.md#company-tags-935)).

Statistics, Storage, Legal and Delete
account are drawn like Notifications and RSVP (`components/wash-page.tsx`: a wash, a drifting
symbol, the large title on the page, Back alone in a transparent bar) with plain rows and no
icon tiles: Statistics on the activity wash, Storage on the games wash, Legal on the workshop
wash, and Delete account on a red `destructive` wash (`PAGE_MESH` in
`components/activity-hero.tsx`, not a category); its code step keeps a fixed layout above the
keyboard over the same wash. Its Storage row opens
`app/others/storage.tsx`, which contains storage controls only. Staff
Statistics opens `app/others/statistics.tsx`, with personal scan
counts and a link to scan history; Legal opens
`app/others/legal.tsx`, which keeps the privacy policy and terms links (marked as leaving the
app with `arrow.up.right`) together with Open-source licenses (`app/others/licenses/`,
`components/licenses-screen.tsx`): every npm package in the shipped
JavaScript bundle with its notice truncated to four lines and a link to its
source repository (from the manifest's `repository`, else `homepage`), under
a compact transparent header. Each package opens its full notice. Package notices are in
`assets/licenses.json`, generated from the iOS and Android export source maps
by `pnpm --filter @hackos/mobile generate:licenses`
(`scripts/generate-licenses.mjs`); rerun it and commit the result whenever a
dependency is added, removed or upgraded. Third-party native libraries
vendored by those packages (CocoaPods, Gradle) are not listed yet. Sign out is the final action on the main account screen.

The offline scan queue is not here: it opens from the scanners
([Scanner](./scanner.md)). The
Storage screen carries the
"App storage" section (`lib/storage-usage.ts`) showing the size of the offline API
fallback cache (`lib/offline-cache.ts`) and of downloaded files sitting in
the OS cache directory (wallet passes), plus the durable attendance roster
for operators, and a confirmed "Clear cache" action. Clearing never touches the
offline scan queue — the only record of not-yet-synced scans — or the auth
session; see [Scanner cache encryption & isolation](./scanner.md#scanner-cache-encryption--isolation). Ordinary account
caches are namespaced by user/session and are cleared on logout; late writes
that began before cleanup are serialized behind the cleanup.

## Delete account (H54)

Its Delete
account row opens a
dedicated page that reads `GET /api/me/removal-eligibility`: the page has a
consequence screen and an inline verification screen, with no progress
indicator or verification modal. Deletion has no offline fallback — if the
eligibility fetch fails, the screen shows a plain "no internet connection"
message (deletion cannot proceed without a live server) and recovers on its
own via pull-to-refresh or reconnection, with no retry button. Both steps sit on the red
`destructive` wash, the drifting symbol the page's only glyph, with the action floating over
the page (`ActionButton` filled and destructive, no backing panel: a soft bottom `TopEdgeBlur` and bottom
padding the action's height let the last line scroll clear above it). The first step is plain
grouped lists driven entirely by the eligibility (H54), never inferred on the device: a lead of
what is lost (ticket and place only with `activeEventConsequences`) ending in the one sentence
on irreversibility; "What you lose" (participation and ticket with `activeEventConsequences`,
contacts and notes always, named certificates and ECTS only when anonymizing); then a list
titled by the outcome as the privacy policy words it ("Full deletion" for an account with no
event history, nothing kept; "Closure with anonymization" otherwise, with the retained audit
fields behind a disclosure) whose rows read in order (password with
`reauthenticationRequired`, else an emailed code with `securityPinRequired`; sign-out on every
device; the venue exit with `requiresVenueExit`; erasure; what stays), with the integrity note
as its footer under `integrityWarning`. The second step ("Enter the code") drops the drifting
symbol so nothing sits behind the field: six digit boxes sunk into the wash (`onBackdropWell`,
white digits and focus ring) over one hidden field with one-time-code autofill, or sign-in's
secure `AuthField` when `reauthenticationRequired`; a plain resend link with its cooldown under
the boxes; and
"Delete my account permanently", which rides just above the keyboard while it is open and asks
once more in a native destructive alert before sending. Failures show as sign-in's error toast
at the top; a wrong code or password also shakes the field (with an error haptic) and reddens
the boxes, as a wrong sign-in password does.
Each new visit starts at the consequence screen, even when a previous visit
sent a code. The action remains available while the participant is inside;
the API returns a pending-exit state, revokes access, and allows only the
validated staff exit before finalization.

## Statistics (H27)

For staff with a scan capability or
`LOGISTICS_STATS`, the Statistics screen shows a "My stats" section
(`/api/me/logistics/stats`) with totals, a type breakdown, the searchable
scan-history screen (`app/(tabs)/others/scan-log.tsx`,
`/api/logistics/scan-log`, grouped by day into `Section`s with a native list
look). If the stats fetch fails, the totals/breakdown sections are hidden
entirely (rather than showing "—" placeholders) behind a "couldn't load"
message, and pull-to-refresh — not a retry button — is how the screen
recovers. Holders of `LOGISTICS_STATS` (`canViewEventStatistics` in
`lib/tabs.ts`, the same gate as the route) also get the event as a whole
below their own figures (H27, `components/event-statistics.tsx`, reading
`GET /api/logistics/stats` through `lib/event-stats.ts`): inside now,
accredited out of expected and submitted projects first; then arrivals by
hour as a column chart over the event's local hours (quiet hours zero-filled,
the busiest named above it); then one row per role with inside, accredited
out of expected and a share bar; projects by challenge (optional challenges, each
with its count and its share of submitted projects); then the five most attended meals and
activities with the share of those inside who came. Scan operators without
that capability never request it. It refreshes on focus and pull-to-refresh
and retries on reconnect.
