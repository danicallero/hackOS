# Projects and My queue on the phone (H16-H21, H38, H60)

The Projects tab: the person's projects, the gallery, and their place in the judging queues. The rules are in
[projects](../features/projects.md) and [judging queues](../features/queue-groups.md).

- [What the tab opens with](#what-the-tab-opens-with)
- [Projects](#projects-h16-h21-1011)
- [Answers and photos](#answers-and-photos)
- [Gallery and challenges](#gallery-and-challenges-h60)
- [My queue](#my-queue-h38)

## What the tab opens with

`ProjectTab` chooses between My queue and My Projects (`opensWithQueue` in `lib/project-tab.ts`, H38).

| Situation | Opens |
| --- | --- |
| A team waits, its place is shown and the judging has not ended | My queue |
| A team is called, in a room or presenting, also after the end | My queue |
| No queue, places still hidden, every team done, or a past edition | My Projects |

It chooses each time the tab or the app opens: first from what the phone remembers and then from the server. It never
changes the page someone is reading, nor closes a project being created. Whoever has queues sees neither page until the
first answer, so the wrong title does not flash.

Each page has a button to the other. My queue opens over My Projects, in the same overlay as the wallet
(`RevealOverlay`). The first time someone has a queue, a [coach mark](./ui.md#measured-positions) points at that button;
it is drawn over the window and takes no touches.

## Projects (H16-H21, #1011)

- **New project** shows only when the server's `canCreate` is true. If not, `projectCreationHold` says why from the event's
  public dates, or only that it is not possible now.
- **Submitted projects are frozen.** The page shows Withdraw submission instead, inside the submission window (H20). Staff
  return and correct projects on the web.
- **Invitations** are answered in their own page. Accept and Decline leave at once and come back with the reason on
  failure. Invite teammate suggests the person's contacts, who are invited by account; anyone else, by email.
- **GitHub** is linked through the GitHub App in the browser, which returns to `hackos://github-callback`
  ([GitHub activity](../api/github-activity.md)). Commit counts are only on the web (H18).
- Challenges are saved on each tap and undone if the server refuses. Mandatory ones are locked.
- The web link is offered only when the project can be read without signing in.
- A 403 or 404 shows no Retry, because trying again cannot change the audience.
- A winner (H60) is gold, the same for every prize, and nothing tells the place, not even to a screen reader or by the
  order. Prizes follow the order of the project's challenges (`@hackos/shared/project-prizes`).

## Answers and photos

`DynamicForm` draws the template shared with applications (`@hackos/shared/forms`). Required answers are checked only on
submitting.

- **Saving.** `ProjectDraftWriter` saves one draft after another with a revision. Newer edits survive an older save that
  finishes later, a failure keeps them for Retry, and a conflict asks to reload.
- **Writers live for the session, not for the screen.** Leaving never blocks: saves and uploads finish in the background,
  and opening the project again waits for them (`settleProjectDrafts`).
- **Photos** are turned into JPEG on the phone (the API never gets HEIC) and sent one by one, each with its own
  `Idempotency-Key`. Uploads need Expo's `File`: Expo's fetch does not send React Native's `{ uri }` parts.
- **Library** questions let people propose new values ([form libraries](../features/form-libraries.md)).

## Gallery and challenges (H60)

- It is never stored on the phone. The last result of each filter stays in memory, so coming back from a project does not
  blank the list.
- Before it opens the API answers 403 with `gallery_closed` or `gallery_audience`, and the page says when it opens instead
  of a permission error.
- Its streams ask for one quiet refresh after a random delay of up to 3 seconds, and it polls each minute only while one
  is disconnected (`useStreamRefresh`).
- An answer that arrives after the filter changed is ignored.
- Members without a public profile have no name. The team lists only the named ones.
- A challenge's page comes from `GET /api/public/challenges`. It links to its projects only once the gallery has some.

## My queue (H38)

It reads `GET /api/queue/me` on each queue push or event, and every 15 seconds while open. Without connection it shows the
last answer, marked as offline. My Projects uses the same copy.

### Rows and states

The page opens with one sentence, what the team should do now, about the most urgent queue. While waiting it is when they
will be called ("We'll call you around 17:40"), "very soon" under five minutes, and no time without an estimate. From the
call on, it is the room.

- Below there is a row for each project and challenge, with the place, the wait and the possible rooms. The project is named
  only when the person has several.
- The queue in the sentence leaves the list once it has a room. A second one called stays.
- The place is an ordinal (`@hackos/shared/ordinal`), and [the wait](../features/queue-groups.md#how-the-wait-is-written)
  is written as everywhere else.
- While a team waits and this phone's notifications are off, a line says so with a button to turn them on (H29, H51).

### Queue ladder

`@hackos/shared/queue-ladder` turns every status into one step, shared with the web:

| Step | From |
| --- | --- |
| Waiting | `waiting`, and also `returned_to_queue` and `skipped` |
| Coming up soon | `waiting` with `precalled`. Get ready, but do not go yet |
| Go to the door | `called`. Wait outside |
| Your turn | `called` with `letIn`: the last call was `notify_enter`. A reminder or another room goes back to the door |
| Presenting | `in_room`, `presenting` |
| Presented | `completed`, `no_show`, `disqualified`, `cancelled` |

Both marks come in the answer, so the step is the same after closing the app.

The help button opens a tutorial of these steps. Its examples are the real `QueueRow` and `QueueNow` with sample data, and a
test checks there is one for each step.
