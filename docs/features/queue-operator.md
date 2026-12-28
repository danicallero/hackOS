# Queue operations and judging desk (H29-H40, H44, H46)

What staff and judges do on the queue and judging screens, and why they behave that way. The rules
behind them (order, draw, capacity, rest, times) are in [queue-groups.md](./queue-groups.md).

| Screen | For |
|---|---|
| `/queue`, **Rooms** | Arrivals: who is at each door and who comes next |
| `/queue`, **Queues** | Every queue, its rooms and its end, and the plan |
| `/queue`, **Room setup** | Rooms, their location and their company (`queue:admin`) |
| `/judging` | The desk of one room |

The judging hours, the rest between rooms and **Teams choose when to present from** are in Event
settings → Dates and times.

## Rooms

Active and paused rooms are in separate groups. A room is one line until its first call, and from
then on a lane with **At the door** and **Next in queue**. A call from before the queue was cleared
does not count, and an empty door keeps the lane.

| Action | Who | Notes |
|---|---|---|
| **Pause room**, **Resume room** | `queue:operate`, `queue:admin`, `judge:panel` and judges of the room's company | Pausing asks first, because the called teams go back to the queue and resuming does not call them again. A team inside finishes |
| Pause or resume every room | `queue:admin`, in **More actions** | One transaction for all of them. Rooms already in that state are left alone and get no audit record |
| **Remind: wait outside** | `queue:operate` | Repeats the call to the door |
| **Call to enter** | `queue:operate` | Tells the team to come in. A different notice from the one above |
| **Call to the door** | `queue:operate` | Calls a waiting team by hand, also outside the judging hours |
| **Move to top of queue**, **Send to end of queue** | `queue:operate` | Moving never calls a team |
| **Mark no-show** | `queue:operate` | Sends a called team to the end of the queue |
| Disqualify | `queue:admin` | In the team lookup |

Outside the judging hours an open room calls nobody by itself, and the page says when the judging
starts or that it is over (H39).

A judge who does not operate the queue only gets what the public screens show (`GET /api/tv/rooms`)
and not `GET /api/queue/rooms/views`.

### Team lookup

The search of the Rooms and Queues tabs looks through the teams already on screen and then loads
every queue of the chosen one. It does not use the search of one challenge, which would miss the
teams of the other challenges of a shared queue.

| The row says | Blocks |
|---|---|
| **Waiting at {room}**: a member is called to another door | Calling, except to that room |
| **Being judged in {room}**: a member is inside a room | Calling and moving |
| **Resting, {n} min left** | Nothing: calling asks to confirm |
| **Not eligible for judging** | Calling. The team can still be moved |

A member shared with another team counts (#931). The API makes the same checks inside the
transaction, so an old screen cannot skip them. It checks eligibility before the busy members, so an
ineligible project is never reported as busy. A submitted project is only ineligible because an
organiser said so or because of the team size (H21).

### Print in case the system goes down

**Export** → **All queues** is one CSV with a row for each team and queue: room, position, project,
status and estimated call time in the event's time zone (H40). A waiting team lists every room that
may call it. It has no team members. It needs `judging:export`, plus `queue:admin` or
`projects:read`; a judge without those only exports their own challenges.

## Queues and plan

The **Queues** tab lists every queue with its teams, rooms and end (H29, H39, H46). Its company sees
its own, with the times in place of the end and without a plan. The answer is on top: between which
two hours the judging ends, on a usual day and on a bad one, and whether there is time. A queue says
how many rooms it lacks. These are warnings and block nothing. A queue that no room serves can only
be reached here.

The teams of a queue are counted once, at their furthest status. Withdrawn and disqualified ones stay
in the total, a no-show is waiting again, and teams taken out by clearing the queue do not count.

**Generate queues** draws the places of every queue at once. Until the first call the tab shows how
the draw went, and **Draw again** changes every place after a confirmation. If the rooms change
later, the result already counts the new ones.

The page of a queue is the only place that changes its times and how many teams wait at its doors.
A shared queue edits the times in each challenge.

**Plan** (`queue:admin`) turns the table into one that can be changed without touching the event:

| To | Do |
|---|---|
| Try another number of projects, or other hours | Type them above the table |
| Try another number of teams in one queue | Type it in its row |
| Add or take a room | **−** and **+** in the row. Free rooms of the event go first, then trial ones |
| See what one room changes, move a room by name, or change times and teams at the door | Press the queue |
| Give each queue the rooms it needs | **Use N rooms**, beside the answer, when there is not enough time. It also sets the teams at the doors |
| Try a queue that does not exist yet | **Add a trial queue** |

- Nothing changes in the event until **Apply to the event**, which lists every change and saves all of
  them or none. If somebody changed the same thing meanwhile, it shows both and asks which one stays.
- Trial queues are never created. Trial rooms only when ticked. The number of teams and the hours stay
  in the plan.
- A room with a team inside or at its door cannot move.
- The menu of each queue and **Generate queues** always work on the event and never on the plan.
- The plan is kept in the browser of whoever makes it, for each edition.

### Before there are projects

**Simulate N projects** fills the plan with the ones to expect: the places of the participant forms,
or the people accepted when a form has no limit, at three people per team. Nobody knows which
challenge will be the popular one, so the teams on screen are one possible spread, and **Simulate
another spread** draws a different one. The end of each queue and the usual end belong to the spread
shown. The bad day, the rooms and the teams at the doors come from 40 spreads. **It usually fills
up** marks a challenge that is always full.

Real projects always count, and weigh more as they arrive. A typed number is never changed.

### How it is worked out

The last edition of this installation with at least ten projects gives the spread. Without one, an
ordinary hackathon:

| What | Ordinary hackathon |
|---|---|
| General challenge | Every project |
| Company challenges per project | One for 75 of every 100 projects, two for 5, none for 20 |
| Most and least chosen challenge | Four times the teams |
| People per team | 3 |
| Teams that bring two projects | 1 in 20. The same people are never in two rooms at once |

Each spread is played as one day, minute by minute:

| What | Value |
|---|---|
| From the call to the door | 2 to 4 minutes, and 10 more for one team in five |
| Each turn | 80 to 120% of its time |
| Rest between two rooms | The one of the event |
| End of each queue | The middle one of the 40 days, with the teams the list shows |
| Usual end | The one of the last queue |
| Bad day | One day in ten ends later |
| Rooms a queue needs | Those that finish it on a bad day with a sixth of the time to spare |
| Teams at each door | The fewest, from 1 to 3, that end within 10 minutes of the best |

### How many teams at each door

Two is the default: if one is late, the other is ready. One is enough for a queue with few teams,
where calling half of it only moves people around, but the room then waits when that team is late.
The plan proposes a number for each queue.

## What a team is told

A called team waits outside, so no text may say it is its turn before it is told to enter.

| Moment | Message |
|---|---|
| Pre-call | Get ready, and do not go to the room yet |
| Called | Go to the door of the room and wait outside |
| Told to enter | Come in, it is your turn |

## Judging desk

`/judging` has one line on top (the room, the teams evaluated, the estimated finish and **More
actions**), the page of one team in two halves, and a bar at the bottom that is always in view.

| Half | Holds |
|---|---|
| Left | **Private notes**, **Project** and **Queue** |
| Right | The evaluation, or a large clock where the challenge only uses the queue |

With nobody in the room, the left is the queue and the right the project of the next team. On a narrow
screen the right half is the first tab.

The bar has the clock, who is at the door and for how long, and one main button that is always the
next step:

| Room | Main button |
|---|---|
| Empty, a team at the door | **Bring in** and its name, with **Mark no-show** beside it |
| Empty, nobody at the door | **Call** and the first team that can be called |
| A team preparing | **Start presentation**, and the bar is yellow until it is pressed |
| Presenting | **End presentation** |

- The button ignores presses for a second after the step changes, so a double press or another judge's
  never triggers the next one. When two judges press at once, the second gets a 409, reads the room
  again and shows no error.
- Every judge of the room is on the same team. When one comes in, all the desks go to it, also those
  reading another evaluation and the companion window.
- Sending a team back to the door asks first: it clears the presentation clock and nothing restores it.
- Ending the presentation empties the room and does not depend on the evaluation. Each judge's
  unfinished ones wait under **To finish** and the rest under **Evaluated**. **Open** edits one without
  calling anybody. **Call back** calls the team again with a new clock and the same evaluation (H37).
- Number keys score the question in focus, or the first one without a score. 1 and 0 typed together are
  a 10, and Enter goes to the next question. They do nothing while writing or just after the team
  changes.
- A project link can open in a new tab with the evaluation in its own small window
  (`/judging-popup/:entryId`). It is a preference of each judge.

### Evaluation

There is nothing to submit: everything saves as it is typed (H36). How a challenge is judged is chosen
in its form (H44):

| Kind | Desk |
|---|---|
| Just the queue | The team and its clock, with no form |
| Notes | One text field |
| Score sheet | The criteria |
| Weighted score | The criteria, what part of the total each one decides, and a total out of 100 once every weighted one has a score |

- No criterion starts answered, a yes or no one included. A cleared one is unanswered again.
- Each judge sees the others' evaluations once theirs is complete. Nobody else reads their private notes.
- Where one judge scores for the room, the rest watch and can use **Take over scoring**. Whoever was
  scoring is shown any text that had not been saved.
- A criterion without a translation is shown in English.

Who fills in each sheet and how the result is worked out is in
[judging](../api/judging.md#evaluation-sheets-h36-h44).

### Unsaved evaluations

An answer stays in the judge's browser until the server confirms it, so a reload, a closed tab or a
lost connection loses nothing (H36). `lib/review-draft.ts` keeps one draft for each person, edition and
evaluation.

- On return the edits are put back over the latest version and saved. Drafts of evaluations that are not
  open are saved when the desk opens or the connection returns, and the desk lists those it cannot save.
- Each edit remembers what the server held when it began. If that answer has changed, nothing is sent
  until the judge chooses one version. A change to another answer is not a conflict.
- A number out of range, or an answer the form no longer accepts, is not sent, and the form says so.
- A draft is removed when saved, on sign-out, when another person signs in, and 12 hours after it was
  last edited or opened. An expired session keeps it for the same person.
- With storage blocked or full the edits are only in memory, and the notice asks to keep the form open.

## Emergency full reset

Event settings → **Danger zone** deletes the projects and the judging of the current edition. The tab
and `POST /api/queue/admin/reset` need the `*` capability. The screen asks for a phrase, and the API for
its own phrase and an acknowledgement.

| Deleted | Kept |
|---|---|
| Projects, teams and their challenges | Accounts and applications |
| Queue entries and history, evaluations with their versions, winners | Challenges, rooms with their name and location, companies |
| The company, the queue and the scorer of each room | The audit log |
| Queue and project notifications, and the preferences of the queue ones | Other notifications |
| The judging hours and the opening of the wish. The rest and the notice times return to their defaults | The rest of the event settings |

Rooms are left paused and each challenge gets an empty queue again, so merged queues are split. Emails
already delivered cannot be recalled.

It is one transaction with exclusive locks on those tables and no statement timeout, so run it when
nobody is using the platform. It writes one `queue_reset` audit entry with the counts. With the same
`Idempotency-Key` a repeated request does not reset again.
