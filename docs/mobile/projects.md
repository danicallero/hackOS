# Mobile projects, gallery and My queue (H16-H21, H38, H60)

Shared project rules: [`projects.md`](../features/projects.md). The queue screen also serves H29-H33 participant states.

## My Projects (H16-H20, H38, H60; #1011)

The personal `queue` tab and overflow route open **My Projects**,
a native stack (`app/(tabs)/queue/`): the list, a [`TitledPage`](./ui.md#page-titles), **New
project** (`NewProjectModal`, the rising creator card of the activity creator:
colour wash, a glass row for the name (focused when tapped, not on open), Cancel / Create floating
at its corners, Create disabled until the name is valid; the card is offered
only when the server's `canCreate` is true, and a successful creation replaces
it with the project editor, avoiding a native dismissal/push race) and the **Invitations** inbox (`/queue/invites`: inviter
and project per row, Decline / Accept glass buttons, the row leaves at once and
returns with the server's reason on failure).

### Project list

The list shows every project as an
open row (hairlines, no card) with its first photo, a state marker (draft,
submitted or winner) and one status line per challenge in the queue (position
and wait, called, presenting) from `/api/queue/me`; an Invitations row appears
above it only while invitations are pending, and the Gallery link sits below. The live queue
view opens from the queue button over My Projects (`QueueReveal`), with its tutorial, pre-call
notifications, SSE updates and polling.

### What the tab opens with

During the judging the tab opens with My queue, and a hammer in its bar pushes My Projects
(`/queue/projects`), which then has a back button and no queue button. `ProjectTab`
(`components/project-tab.tsx`) chooses the page with `opensWithQueue` (`lib/project-tab.ts`, H38): My queue while a
team of the person is waiting with its place already shown and `judgingEndsAt` has not passed, or is
called, in a room or presenting, even past that hour. So a person with no queue, one whose teams have all presented and
a past edition get My Projects.

It chooses each time the tab or the app opens, from what the device remembers and then from the
server's answer, and never changes the page under the reader or closes a project being created. A person with queues
sees neither page until the first answer, so the wrong title never flashes.

### Submission screen

`/projects/:id` is the submission
screen: a state marker and the save state above the name field (the deadline row
follows it when the server provides `submissionsCloseAt`), grouped form
sections, a Judging section with each presentation's queue status, challenge
rows, team with an Invite row, and a floating Submit / Resubmit glass button. A frozen submitted project (`canWithdraw`, inside the submission window) shows a **Withdraw submission** button instead, never the main one, with a confirmation, which calls `POST /api/me/projects/:id/withdraw-submission`; the project becomes a draft again and leaves the gallery and queue until it is submitted again (H20, H21). Staff return and manual repositories stay web-only.
A **GitHub** section links the project to a repository through the GitHub App (the system browser returns via `hackos://github-callback`, see [github-activity](../api/github-activity.md)), unlinks it, and the read view shows the repository link; commit and pull-request counts stay web-only (H18).
Queue context lives on My Projects and the queue screen, not in the editor. Leaving a team uses the authenticated
`DELETE /api/me/projects/:id/leave` route after confirmation. No planning-record conversion or
external submission path remains in the native client.

It says that projects are created, submitted and viewed here or
on the web, and when creating is not
offered, why: `projectCreationHold` (`@hackos/shared/event-dates`) reads the public
event dates and answers the opening date, the passed deadline or, when the dates do
not prove a reason (no event access, dates unset, unreadable, or a past edition),
only that projects cannot be created right now. The web page uses the same helper.

Several projects list as one grouped row section (name, draft/submitted,
chevron); the editor lists the chosen challenges (mandatory ones with a lock) and an
Add challenge row that opens a picker sheet (`/projects/challenges?id=`,
presented modally like Invite teammate, with a confirm circle): mandatory
challenges pinned and locked under "Required", every other challenge below with
checkmarks and native search, so any number of challenges stays usable; changes
apply at once and revert with the server's reason, and everything is read-only
when the server closes editing. A 403 from the project or gallery reads shows
the permission message without a retry action (retrying cannot change the
audience), 404/403 on gallery detail likewise. A failed invitation read does not
hide the participant's projects, and a failed accept/decline refreshes the
invitation list. The Invite teammate sheet suggests the participant's diary
contacts (people whose badge they scanned, minus current members), filtered
by what is typed; a contact is invited by account (`{ userId }`, accepted by
the API only for the inviter's own diary contacts), anyone else by email. Uploads surface server rejections (413 uses the too-large copy).

Project detail validates required project collections before mounting the editor (H20). A malformed response uses the existing retryable RequestFeedback state. Gallery offers Clear filters when a challenge filter returns no results, distinguishes filtered emptiness with a search symbol, removes the unused detail column when there are no results, centers its empty detail placeholder, and avoids inheriting the large-title offset for its embedded project header. The New project sheet uses matching header/body backgrounds with native X/check toolbar actions.

Project creator does not autofocus the name on entry; empty text answers show an input placeholder, and newly uploaded images use a local preview while their answer saves. The project challenge picker uses the shared glass sheet, and teammate invitations put diary contacts first with the shared entity choices.

## Forms and drafts

The reusable `DynamicForm` consumes `TemplateField` and `FormSection` from
`@hackos/shared/forms`, the application/project schema. File fields use the
system document picker; a file answer is one attachment row (thumbnail or
document icon, name, type and size, with a spinner while it downloads) that opens the in-app viewer
(`components/file-viewer.tsx`: photos with pinch zoom, PDFs in Quick Look on
iOS and as rendered pages on Android, Share in the header). Photo fields (`images`, project form
only, up to `MAX_IMAGES_PER_FIELD`) open the system photo picker with
multi-select; each photo is re-encoded on device as a JPEG of at most 2048 px
(HEIC never reaches the API) and uploaded one by one with its own
Idempotency-Key. The answer is a horizontal carousel of 4:3 tiles with a corner
remove button and an Add photos tile; a tap opens `components/photo-carousel.tsx`
(full screen, swipe between photos, pinch zoom, "2 / 5"). Uploads use
project-scoped multipart requests with Expo `File` parts (Expo fetch does not
serialize legacy React Native URI-only parts). Required answers are validated
by the server on submission, without blocking drafts.
`ProjectDraftWriter` serializes autosaves with optimistic revisions; newer
edits survive an older save completing. A failed save retains answers for retry,
and a conflict requires explicitly reloading the project. Writers live per
project for the app session (`projectDraftWriter` in `lib/projects.ts`), not
per screen: leaving the editor (back button or swipe) never blocks, saves and
running uploads finish in the background (`trackProjectTask`), an upload that
completes after the editor closed still saves its answer, and reopening the
project or My Projects waits for them (`settleProjectDrafts`); answers that
could not be saved are resumed by the next editor instead of dropped.

Dynamic forms render `library` fields with a searchable native checklist and an
inline proposal action. Selections and new proposals have no count limit. The
catalog belongs to its question; curation remains in the web form editor.
Read-only projects display the saved names, including historical answers after
catalog deletion. See [question-owned libraries](../features/form-libraries.md).

## Project rows, coach mark and detail title

A project row is a 72pt thumb (photo,
else the first challenge's sponsor logo on a flat tile, else a name-seeded mesh), then the name, with
`Draft` in the warning colour under it while unsent. A sent project says nothing: it is the expected state.
Each open queue is one line (`QueuePlaceLine`, `components/queue-place.tsx`, H38): the
place, the challenge it is for, and the time left at the end. A called one has a door instead of the
place and its room at the end, in the colour of the step. The challenges without a queue share the last
line, and every challenge of a row starts at the same column. The detail screen's challenge rows show
the same place as a figure (`QueuePlaceFigure`) and join `/api/queue/me` by challenge id.

The place is an ordinal, `4th` or `4.º` (`@hackos/shared/ordinal`), so no caption has to explain the number;
its ending is small and grey, and nothing is drawn around it.

A published winner (H60) is gold everywhere (`StateTone` `gold`), the same gold for every prize, and no
screen tells the place, not even to a screen reader or by the order: winners keep the order of the
gallery, and prizes the order of the project's challenges (`projectPrizes`, `@hackos/shared/project-prizes`). The seal is the web's too
(`@hackos/shared/winner-medal`), the same in light and dark: `WinnerBadge` with its word, `PrizeLine`
beside a prize, or `WinnerMedal`, only the mark, where the word does not fit. A row has one line for each
prize, "Winner of" its challenge, and a quiet one with what else the project entered (`prizeWords`); its
thumb is the same as any other's. Its page opens with one plaque
per challenge (`WinnerPlaques`). The gallery starts with the `WinnerCard` shelf. Light crosses the gold
once as it appears, never with Reduce Motion.

The first time a device has an open queue entry, `components/coach-mark.tsx`
dims the tab (a darker `coachScrim` with a circular spotlight) and points at
the My queue button. The words stand on a surface of their own, because the dimmed rows run under them (#1997). It waits until the projects have loaded, because they decide
whether "+" stands beside that button, and keeps following it while it shows (see
[measured positions](./ui.md#measured-positions)). The hint never costs
a press: it is drawn over the window with no touches of its own, so what is under it answers the first
time. That press, leaving the screen or opening My queue puts it away for good, with the seen flag in
SecureStore (`lib/coach-mark.ts`). Leaving before it has faded in does not count, and another screen
on top never shows it. A screen reader reaches it as one button that opens My queue, with Dismiss
as an action. Sign-out clears it (`lib/auth-client.ts`), so the next
sign-in sees it once more. The scrim, arrow and callout fade in staggered after
a short delay and the ring pulses; reduced motion shows them static.

The project viewer and editor are a [`DetailPage`](./ui.md#detail-bar-titles), like the
challenge, company and activity pages, with the state under the bar title: it rises
and fades in 1:1 with the finger as the large name leaves, and reverses on the
way back. Android, and iOS beside a side column, draw the page's own wash instead of a blur; reduced motion
keeps the fade and drops the rise.

## Gallery and challenge brief

Gallery list/detail (`/projects/gallery`, `/projects/:id?gallery=1`) use the
server's phase/audience projection, never a persisted mobile gallery cache. The last result per account and
filter is kept in memory only: returning from a project shows it untouched and
refetches quietly only after 30 s, and the list never blanks while refreshing.
Before the gallery opens (`project_gallery_opens_at`, unset = closed) the API
answers 403 with `details.reason` `gallery_closed` (and `opensAt`) or
`gallery_audience`; the gallery shows "The gallery opens …" / "The gallery
isn't open yet" instead of a permission error. Project staff (PROJECTS_READ)
browse it at any time. Search and challenge filters are paginated (the challenge filter is Schedule's native `FilterMenu`, a constant toolbar item that never waits on the catalogue to appear); outdated responses cannot replace
a newer filter result. The gallery listens to the `domain:projects`, `domain:directory` and
`public-content` streams: any signal schedules one quiet refresh after a random
0–3 s delay (re-reading the pages already shown), and a 60 s poll runs only while one of
those streams is disconnected (`useStreamRefresh`, also used by the schedule, reminders
and challenge brief screens). A refresh merges by project id, so unchanged rows are not repainted. Only returned member photos and published winner fields
are rendered. The gallery photo follows the networking-profile photo toggle,
which is the only photo control; My Projects has none. A member without a public
profile has no name: the avatars under the title keep them and write only the names
there are, and the Team section lists only named members and hides when there is none.

Challenge rows on the project page and editor open the challenge brief
(`/projects/challenge?challengeId=`, `components/challenge-detail.tsx`): the
company (logo, name, website), description, public evaluation criteria and
prizes from `GET /api/public/challenges`, plus a Projects row to the filtered
gallery only once the gallery answers with projects for it (it is 403 before
publication). A company's challenges open the same brief from the company page. Each project on a profile opens its page;
the server decides who may read it.

On a project, a team member who is one of the reader's contacts opens their profile (H18, #935). The gallery challenge filter is the native filter menu (multi-select, kept open while choosing; the glass toolbar button is the only filter control) so it scales past a dozen challenges. The gallery presents projects in one list without grouping by their first challenge. Project reading and editing views offer the stable web project link in their action tiles only when the submitted project is accessible without signing in. The destination uses `EXPO_PUBLIC_EVENT_WEBSITE_URL`. A native rebuild is required after adding `expo-clipboard`.

## My queue (H38)

`components/my-queue-screen.tsx` refetches immediately on a "queue" push and also polls `GET /api/queue/me` every 15s while focused as a
fallback. Position 1 is the next team to enter, so teams at the door count
([queue groups](../features/queue-groups.md#ordering)); ranks exclude waiting sibling entries of teams already
called, in a room, presenting or completed in the same shared queue. My queue
refreshes when the tab regains focus and keeps its last response on the device
(`cacheFirst`), shown under the quiet "Offline mode" line when the server does
not answer; My Projects shares that cache entry.

Outside the judging ([what the tab opens with](#what-the-tab-opens-with)) it opens out of its
button in My Projects' bar over the whole display, exactly like the wallet (`RevealOverlay` in
`components/reveal-overlay.tsx`, shared by `WalletReveal` and `QueueReveal`): a card grows from the
button, and the page closes with the close circle, the system back on Android, or a pull down or
sideways while the list rests at its top (the list does not bounce nor pull to refresh, since
the queue is live over SSE). Closing lands on My Projects, which never left. There is no native
bar: "My queue" is a fixed title on the circles' line at the left, the help and close circles
trail (help, then close right-most), and the list scrolls under a soft `TopEdgeBlur` that has
nothing under it at rest. Beside a side column (H55) that line keeps its place at the top of the
page, below the display's rounded corner (`useBarTop`): the button that opened it stands halfway
down the column, so nothing in a titled overlay takes its height from it. Opening a project from
a row closes the overlay first.

#### Rows and states

The page opens with what the team should do now (`QueueNow`, `components/queue-now.tsx`): one sentence in
`type.title`, the place and the instruction under it, and Emilia beside them. It speaks of the most urgent
queue by the ladder below or, when all of them wait, of the one that calls first (`firstCalled`), whatever
its place. While waiting the sentence is when the team will be called ("We’ll call you around 17:40"),
"very soon" under five minutes, and no time without an estimate; from the call on it is the room ("Go to
Main Hall"). With several queues a line over it says which one it means. While the places are hidden, the
sentence is when they will be shown. Nothing is drawn around it, and at the accessibility text sizes she
goes under the words.

Below, one `QueueRow` (`components/queue-row.tsx`) per project and challenge, sorted by the ladder, then by
position, with hairlines between them: the place (`QueuePlaceFigure`: `type.title2`, one line, a size fixed per digit
count that never shrinks to fit) on the line of the challenge (`headline`), the wait at the right
([how it is written](../features/queue-groups.md#ordering)), and under the challenge the rooms it could present in
("You present in 2.4", "Possible rooms: 2.0, 2.1, 2.4"). The project is named only for a person with queues of
several. The queue the page opens with leaves the list once it is at a room, since the sentence says all there
is to know; a second one called stays, with a door and its room. A done row recedes behind a tick. The
row shows no state in words: the screen reader hears it. Loading shows skeleton
rows with the row's geometry; a successful empty read shows the empty state.

While a team waits and this phone's notifications are off, one line above says so
(`components/queue-notifications-notice.tsx`, an `InfoNotice` with an action): Turn on where the
system still allows the question, otherwise Open Settings. It reads the permission again when the
app comes back to the foreground, and registers the phone once it is granted (H29, H51). Queue calls
have no switch of their own to turn off.

#### Queue ladder

The ladder lives in `@hackos/shared/queue-ladder` (`queueStepOf`), shared with web, and maps every `queue_status`
to exactly one step, with the same name in the accessibility label and the tutorial: Waiting (`waiting`, no need to stay near the door), Coming up soon (`waiting` with
`precalled`, optional preparation but do not go to the room yet), Go to the door (`called`, wait outside
the room, do not enter), Your turn (`called` with `letIn`, "Enter ROOM now"), Presenting (`in_room`, `presenting`) and Presented (`completed`,
`no_show`, `disqualified`, `cancelled`). `returned_to_queue` and `skipped` keep the Waiting step.
`GET /api/queue/me`
carries both marks, so the step is the same after closing the app; the live events only read it
again. `letIn` is true while the team's last call-room action is `notify_enter`: a reminder or a
move to another room sends it to a door again.

#### Queue tutorial

The help circle opens a tutorial in the onboarding's format (Back/Next,
Skip, `StepNavigationRow`), with a drifting symbol for each step that slides out as the next enters, plus directional step entrances (opacity only with Reduce Motion); the main instruction precedes its example, with extra door guidance below: Present your project (the project screen's real `ActionTile`s, Submit and
Challenges: the team joins the queue of every challenge set on the project), Waiting (nothing to
do; a push says when the team is close; the real row with its position, estimated wait and
possible rooms numbered by `QueueMark` and explained in a note below: the estimate is the time
until the team must go up to the door, not until it presents, since the door can add 5 to 10
minutes; an average that changes with each room's pace; one room means that room, several mean
any of them), Get ready (soon, not necessarily next: get together and prepare the demo), Go to the
door (the real sentence; wait outside, maybe with other teams; do not knock or enter, keep quiet;
several teams can wait at one door, and a team waiting at one is not called into another
challenge, the H30 guard in `apps/api/src/modules/queue/guard.ts`) and Your turn (enter on the
push or when someone from the room calls). Every mockup is the very same `QueueRow` or `QueueNow` with sample
data from `sampleQueueEntry`; a test asserts they are drawn for each ladder step. The tutorial does not
change the queue state machine.

## The state of a sent project

`ProjectStatus` (`components/project-ui.tsx`, H20) shows a sent or winning project as the web does: the
drawing, the state under it and the day it was sent. Once it can no longer be edited, the lock stands
over the drawing, at the column's trailing edge. A draft keeps its state beside the name, with the save state.
