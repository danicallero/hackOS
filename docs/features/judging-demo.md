# Judging demo (H29-H39)

`/judging/demo` is the judging desk over invented teams, to practise the queue, the presentations
and the evaluations. Whoever can open Judging or write judging forms can use it (company
representatives, `sponsors:manage`, `challenges:manage`).

| Opened from | Form | **Leave** goes to |
|---|---|---|
| **Demo mode** in Judging's **More actions**, same tab | The room's, saved | Judging |
| **Try in the demo** in any judging form, new tab | As it stands in the editor, saved or not | Closes the tab |
| `/judging/demo`, or any of the above when the form has no questions | The demo's own | Judging, or Challenges for who cannot open it |

Everything runs in the browser: it writes nothing, opens no queue stream and notifies nobody. The only
read of its own is the event's project form (`GET /api/projects/form`). Each tab has its own
simulation, and a reload or **Restart** begins a new one.

## The seam with the real desk

The screens are the real ones. Components under `apps/web/src/app/(app)/judging/` never call
`@/lib/queue` directly: they read `useJudgingSource()` (`judging-source.tsx`), whose default is the
API and which the demo replaces with its engine. A new request of the desk goes into `JudgingApi`, with
its answer in `demo/demo-source.ts`; TypeScript fails until both exist.

`cacheScope` is new for each run, and the realtime scopes are empty.

The demo differs from the real desk only in this:

- Everyone can evaluate. Operating the queue follows the person's own capabilities.
- There are no exports and no companion window, because another document cannot see the simulation.
- Other judges, one judge scoring for the room, the queue history and rooms that share a queue are not
  simulated.

## Trying a judging form

`lib/judging-demo-form.ts` hands the form and the name of its challenge or queue to the demo through the
tab's `sessionStorage` (H39, H44), so nothing is saved or sent and a reload keeps it. `?form=` says there
is one: `builder` from an editor, `room` from Judging. Later edits need opening the demo again. A copied
link has no form, and the page says so instead of showing another one.

## Engine

`demo/engine.ts` is plain TypeScript, without React, storage or network. **It mirrors
`apps/api/src/modules/queue`: a transition rule that changes there changes here too.** It takes the
names and bodies of the API, and refused actions throw the `ApiError` the API would answer.

- `JudgingDemo` calls `tick()` every 5 seconds, like the pump.
- `snapshot.lastAction` is the last thing the person did. Automatic calls only reach `subscribe`.
- Each presentation has 6 minutes and 2 of preparation, two teams wait at the door, and the judging closes
  in two hours.
- Entry ids are the same in every run: 1 to 7 in queue order and 8 for the evaluated team. One waiting
  team has a member busy in another room, and one missed an earlier call.

## Content

`demo/content.ts` has the teams. Their texts are translated (`judgingDemo*` keys), and changing the
language starts over. Answers are made from the event's project form, one for each question by its kind,
so a demo project shows the fields the organisers created. Links use `example.com` and uploads the files
in `apps/web/public/judging-demo/`.

## Tutorial

`demo/judging-tour.tsx` is a non-modal popover that points at the real controls. It opens by itself until
the person finishes or skips it, remembered for each account in `localStorage`, and again from
**Tutorial**.

- Steps are in `demo/tour-steps.ts`. A step with `action` has no Next: it moves on when the person uses
  the control.
- `resolveTourStep` follows the snapshot. A step already done is skipped, a finished team takes the tour to
  its last step, and sending the team back returns to bringing one in.
- Below 1280 px the popover stays at the bottom and the control scrolls into view.

Controls are found by `data-judging-anchor`, defined in `judging-anchors.ts` and present in the real desk
too, so do not remove one from a component without checking the tour. Anchors on a team also carry
`data-entry-id`. A control can be on the page twice, once for each width: point at the visible one.
