# Judging demo

`/judging/demo` is the Judging workspace (H29-H39) over invented teams, for
practising the queue, the waiting room, presentations and evaluations. It is
available to anyone who can open Judging or write judging forms (sponsor
representatives, `sponsors:manage` and `challenges:manage`).

| Opened from | Form | Leave demo |
|---|---|---|
| Graduation cap in Judging's top bar, same tab | The room's, saved | Judging |
| **Try in the demo** in the section of any judging form, new tab | As it stands in the editor, saved or not | Closes the tab |
| `/judging/demo`, or any of the above while the form has no questions | The demo's own | Judging, or Challenges for who cannot open it |

Everything runs in the browser. The only API read the demo adds is the event's
project form (`GET /api/projects/form`). It writes nothing, opens no queue stream
and notifies nobody. Each tab has its own simulation; a reload or **Start over**
begins a new one.

## The seam

The screens are the real ones. Components under
`apps/web/src/app/(app)/judging/` never call `@/lib/queue` directly: they read
`useJudgingSource()` (`judging-source.tsx`), whose default is the API.

| Member | Live | Demo |
|---|---|---|
| `api` | `@/lib/queue`, projects and timing routes | the engine |
| `demo` | `false` | `true` |
| `cacheScope` | `"judging"` | `"judging-demo-<n>"`, new for each run |
| `queueScope`, `reviewScope(entryId)` | realtime scopes | empty: no stream |
| `subscribe` | absent | engine changes, which re-read the view, pace and progress |
| `useProjectActivity`, `projectHref` | GitHub activity, `/projects/:id` | invented totals, `/judging/demo/projects/:id` |

A new request in the judging workspace goes into `JudgingApi`, with an answer in
`demo/demo-source.ts`. TypeScript fails until both exist.

`TrackTiming` is shared with the challenge page, so it takes its source as the
optional `source` prop.

The demo differs from the live workspace only in these points:

- everyone can evaluate; queue operation and administration follow the person's
  own capabilities;
- there are no exports, and no companion evaluation window, because another
  document cannot see the simulation;
- View project is not remembered.

## Trying a judging form

`lib/judging-demo-form.ts` hands the form and the name of its challenge or shared
queue to the demo in the tab's `sessionStorage` (H39, H44), so nothing is saved or
sent and a reload keeps it. `?form=` says that there is one: `builder` for a tab
opened from an editor, `room` for Judging. An editor's form that could not be saved is
not opened either. Later edits need opening the demo again.

A copied link has no form: the page says so instead of showing another one. Open
project is another tab, so its page names the demo's own challenge.

## Engine

`demo/engine.ts` is plain TypeScript: no React, storage or network. It mirrors
`apps/api/src/modules/queue`; a transition rule that changes there changes here
too. `demo/engine.test.ts` covers the rules.

```ts
const engine = new JudgingDemoEngine(content, judge, now?);
```

| Member | Purpose |
|---|---|
| `getSnapshot()` | State for a guide; the same object until something changes |
| `subscribe(listener)` | Called after every change with `{ action, entryId }`; returns the unsubscribe function |
| `entryAction(id, action, body)` | `bring-in`, `start`, `pause-timer`, `complete`, `no-show`… with the API's names and bodies |
| `moveTo(id, rank)` | Move to a place in the queue |
| `setPaused(paused)` | Pause or resume the room |
| `saveReview(id, patch)` | Save or submit an evaluation |
| `setTiming(…)` | Change the target and preparation times |
| `tick()` | The pump's periodic pass; `JudgingDemo` calls it every 5 seconds |
| `roomView()`, `pace()`, `progress()`, `search()`, `review()`… | Reads, in the API's shapes |

Refused actions throw the `ApiError` the API would answer with.

`snapshot.lastAction` is the last thing the person did. Automatic calls only
reach `subscribe`, as `call`.

The simulation starts with two teams called, five waiting (one has a member
busy in another room for five minutes, one missed an earlier call) and one
already evaluated. The target is 6 minutes, preparation 2 minutes, and judging
closes in two hours. Entry ids are the same in every run: 1-7 in queue order,
8 the evaluated team.

Not simulated: other judges' edits, the queue history and rooms that share a
queue.

## Content

`demo/content.ts` holds the teams. Their texts are translated
(`judgingDemo*` keys) and fixed for a run; changing the language starts over.
Project answers are generated from the event's project form, one per question
by kind, so a demo project shows the fields organizers created. With an empty
form the project shows its description. Links use `example.com`, uploads use the
files in `apps/web/public/judging-demo/`, and the video is a rickroll on YouTube.

## Tutorial

`demo/judging-tour.tsx` is a non-modal popover that points at the real controls.
It opens by itself until the person finishes or skips it, remembered per account
in the browser's `localStorage`, and again from **Tutorial** in the demo notice.

Steps are in `demo/tour-steps.ts`. A step with `action` has no Next: it moves on
when the person uses the control. `resolveTourStep` follows the engine's
snapshot: a step the person already did is skipped when the tour reaches it,
once a team is finished (`finishedOne`) the tour goes to its last step, and
sending the team back returns to bringing one in. Below 1280 px the popover stays
at the bottom of the screen and the control scrolls into view.

A ring drawn over the page (`TourRing`) marks the control, cut off where the
control is. Between steps the ring and the popover glide to the next control
while the page scrolls there; with reduced motion they move at once.

`JudgingDemo` also renders its children inside the demo's providers. There,
`useJudgingDemo()` returns `{ engine, reset, startTour }`. Children remount on
reset.

Anchors are `data-judging-anchor` attributes, defined in `judging-anchors.ts`
and present in both the live and demo workspaces. Use
`judgingAnchorSelector(JUDGING_ANCHORS.bringIn, entryId)`; anchors on a team also
carry `data-entry-id`.

| Anchor | Element | Entry id |
|---|---|---|
| `room`, `stats`, `view-project`, `pause-room` | Top bar | |
| `waiting-room` | Called teams | |
| `notify`, `bring-in`, `entry-menu` | Actions of a called team | yes |
| `evaluated` | Teams that finished presenting | |
| `open-evaluated`, `call-back` | Actions of a finished team | yes |
| `queue`, `search` | Waiting teams and their search | |
| `call`, `skip` | Actions of a waiting team | yes |
| `project` | Project card | when a team is inside |
| `open-project`, `timers`, `start`, `timer-toggle`, `end-presentation`, `send-back` | Project card | yes |
| `review` | Evaluation form | yes |
| `criteria`, `notes` | Parts of the form | |
| `save-draft`, `submit-review` | Form actions | yes |
| `demo-banner`, `demo-tour`, `demo-reset`, `demo-exit` | Demo notice | |

`view-project`, and `pause-room` while the room is paused, are in the page twice, one for
each width; pick the visible one.
View project hides the waiting room and the queue, and the project's answers
only show there.
