# Queue operator console

The **Rooms** tab in Queue operations is the room-first console for queue
operators. Its live bar counts active rooms, teams at the door, and teams in
judging queues. Active rooms and paused rooms are shown in separate groups. Until its first
call a room is one line: its name, its queue, the teams waiting and its **Pause room** or
**Resume room** button. From then on it is a lane that answers two questions in order: who is
waiting at the door, and which teams are next in the queue? A call from before the queue was
cleared does not count, and a door that empties again keeps the lane.
Sponsor queue configuration remains in the **Queues** tab and the queue detail
route. Administrators edit room definitions and enterprise pooling in the
**Room setup** tab; `/queue/rooms` remains the standalone stable URL.
Event-wide judging hours belong to Event settings → Dates and times, and so does
the [rest between rooms](#rest-between-rooms).

Room setup is a table with the location, the company, the queue and the status of each
room. A column with the same value in every room is hidden. At narrow widths each row has
the room name and actions, with the rest below. Nothing is edited in a row: pressing it
opens the side panel with the name, the location and the company. The queue is chosen on
the queue's own page. **Create room** is in the title row, and **Delete room** in the
actions menu, with a confirmation.

Judging shows **No judging rooms available** after a successful room lookup
returns an empty list. A failed setup request shows its error.

Paused rooms stay visible in their own group, including when every room starts
paused. **Open judging desk** links to `/judging`, where an operator can resume
the selected room (H35). With no paused rooms, that group and action are absent.

Each room of the overview has its own **Pause room** or **Resume room** button, and
so does each row of Room setup. Pausing names the room and asks first;
resuming does not ask.

Outside the judging hours (H39) an open room calls nobody by itself, though a team can still
be called by hand. While a room is open then, the overview says when judging starts or when
it ended.

Queue operators, queue administrators, panel judges and judges of the room's
enterprise can pause and resume a room; the judging screen and the overview show the control to
exactly those people. Pause asks for confirmation, because called teams go back
to the queue and resuming does not call them again. Sending a team in the room
back to waiting is confirmed too: it clears the presentation clock, which
nothing restores.

On the judging desk, **End presentation** lets the team go and frees the room without
submitting the evaluation (H36). The form stays open for every judge who had it, also when the
next team comes in, until it is submitted or closed. **Evaluated** lists the teams that finished in
that room, the evaluations still to submit first. **Open** edits one without calling anybody;
**Call back** sends the team to the door again with a new presentation clock and the same
evaluation (H33, H37), asking first when the team is resting.

Queue administrators can also pause or resume every room of the edition at once,
from **More actions** on the Rooms tab. The confirmation says how many
rooms change; rooms already in that state are left alone and get no audit record.
Each room behaves as when it is paused or resumed alone: a team inside finishes,
called teams go back to the top of their queue in the order they were called, also
when several rooms share the queue, and resuming refills the waiting areas. All
the rooms change in one transaction or none does.

**Export** has **All queues**, one CSV to print in case the system goes down (H40).
It has one row per team and queue, with the room, position, project, status and
estimated call time in the event's time zone. A waiting team shows every room that
may call it; a team in two queues has two rows, and a shared queue (H46) lists it
once. Only waiting teams have a call time. It needs `judging:export` plus `queue:admin` or `projects:read`; a judge
without those only exports their own challenges. It has no team members, like the
export of one challenge.

Each room lane contains the room name, its queue name, the **At the door**
waiting list, and the numbered **Next in queue** list. The active/paused group
provides room state, and the list headings show their counts. Location is
intentionally omitted from this operational view.

The queue page is the only place that changes how many teams wait at the door and the
times of a queue (H39, H46). The judging desk and the challenge page show both and link
to the queue, for whoever may open it: queue and sponsor administrators, and
representatives of the company that owns it. Who only judges sees the values without the
link. The [plan](#queues-and-plan) can try other numbers, which change the queue when it is
applied.

Each queue has one waiting room capacity (H46). When several rooms serve it, whoever can
change the queue's can also give one room its own, on the same page.
Changing the queue's leaves that room as it is; emptying the room's on the queue
page returns it to the queue's.

The queues list and the queue page show each queue's **Presentation time** and
**Preparation time** (H39), as configured, never as measured. The queue page
edits both when the queue has one challenge. A shared queue applies the shortest
presentation and the longest preparation of its challenges, so its page edits
them in each challenge. The judging desk shows the same two times; when there is
not enough time left, the presentation one says what it was shortened from.

**Remind waiting room** stays visible on a called team row and repeats the
original “come to room X and wait” notification without asking the team to
enter. **Notify room entry** is the separate participant notification for
telling a team to enter the judging room and lives in the row's overflow menu.
The overflow trigger sits in the top-right corner of each team card, keeping
the numbered name and its visible action easy to scan.
Adding a team to a waiting area, prioritizing it, or sending it to the end of
the queue are exceptional actions shown in the team lookup when the row has
room for them.

The search icon of the Rooms and Queues tabs opens a shared team
lookup. It searches the teams currently visible to the operator, then loads
every active queue membership for the selected team, including its position,
plain-text queue status, and approximate call time when available. Teams at the
door are numbered too, with the same position the team sees
([queue groups](./queue-groups.md#ordering)). Position
changes and other exceptional queue actions remain visible inline: move the
team to the top, send it to the end, or (for queue administrators) disqualify
it. Adding a waiting team to a judging room uses one compact dropdown
containing every room that serves that queue, so a shared queue can be routed
to the correct room without making the row wider for each room.
The normal room board remains focused on arrivals rather than calling teams.
The inline actions follow the judging-panel safety rules: a team already in a
waiting room is not offered another waiting-room call; a team being evaluated
cannot be reordered; and queue actions are blocked while one of the team's
members is actively being evaluated in another room. The API enforces the
same guard inside the transaction, so a stale screen cannot bypass it.

Each queue row shows where a member is occupied before any action is tried
(#931): “Waiting at {room}” when a member is called to another room's door,
which only blocks calling the team, and “Being judged in {room}” when a member
is in a room or presenting, which also blocks moves. Occupancy is resolved
through the same shared-member relation as the H30 guard, so a member shared
with another team counts, and it clears as soon as that entry leaves
`called`/`in_room`/`presenting`. `move-top` on a team in the waiting room sends it right behind the head of the queue, so the head takes the freed slot first instead of the same team being called straight back in; on a queued team it goes to the top. Reordering (`move-top`, `move-to`, `skip`,
`requeue`) never calls a team, so project eligibility does not block it; an
ineligible project is still never called (a submitted project is ineligible only
by explicit organizer override or a team-size violation, H21): the row says “Not eligible for
judging”, Manual add is not offered, and a manual call answers “Project is
not eligible for judging” instead of reporting it busy. Eligibility is a
separate call-time check (`isRepoIneligibleForJudging`) that call-next, the
pump and manual calls run before the occupancy guard (`findBusyMemberEntry`),
and the judging panel's `crossRoomSkips` labels each skip with
`reason: "ineligible"` or `reason: "busy_member"`. A member occupied in a room
only blocks calling into other rooms, so Manual add keeps that room enabled.
Completed and disqualified rows carry no occupancy warning. A blocked move
names the room where the shared member is being evaluated (`Busy in {room}`).

## The draw

**Generate queues** draws the places of every queue at once (H29). Until the first
call, the **Queues** tab shows queue administrators how it went: how many teams got the
time they asked for, how many have little rest between two rooms and how many wait more
than an hour and a half. The time asked for is the one each team saw, for its first
presentation.

The table gives the expected end of each queue, or its length when there is no judging
start, also before generating the queues. Under its name, a queue says when it has no
room, when it would end after the judging and how many rooms it would need, or when it
ends long after the others. These are warnings and block nothing. Everything follows the
rooms at once. If they change after the draw, the result says so and already counts the
new ones, and it can be drawn again until the first call.

**Draw again** changes every place, so it asks to confirm. It disappears with the
first call. Teams added later go to the end. The rules are in
[queue groups](./queue-groups.md#the-draw).

**Teams choose when to present from**, in Event settings → Dates and times, holds the
choice back until there are more projects, because the hours come from how many there
are. Empty, teams can choose from the creation of the project.

## Queues and plan

The **Queues** tab lists every queue of the event in one table: its company, its teams, its
rooms and when it ends (H29, H39, H46). The answer is on top: between which two times the
judging ends, a usual day and a bad one, and whether there is time. During the judging the
teams already evaluated come first. A queue without enough rooms says how many it lacks beside
their number. Pressing a queue opens it.

For queue administrators, **Plan** turns the same table into one they can change. A bar at the
bottom says so, with **Apply to the event** and **Discard**, or **Leave** while nothing has
changed. The menu of each queue (generate, clear, split, shared queue) and **Generate queues**
always work on the event, never on the plan. Everybody else sees the same table with the times
of each queue in place of its end, and without a plan.

| To, after pressing **Plan** | Do |
|---|---|
| Try another number of projects, or other hours | Type them above the table |
| Try another number of teams in one queue | Type it in its row |
| Add or take a room | **−** and **+** in the row. Free rooms of the event go first, then trial ones |
| See what one room changes | Press the queue: the same one with fewer and more rooms. Pressing one chooses it |
| Move a room by name, or change times and teams at the door | The same panel, which also says how many teams should wait at each door |
| Give each queue the rooms it needs | **Use N rooms**, beside the answer, when there is not enough time. It also sets the teams at the doors |
| Try a queue that does not exist yet | **Add a trial queue** |

Nothing changes in the event until **Apply to the event**. It lists every change before
and after, and saves all of them or none. If somebody changed the same thing in the
meantime, it shows both and asks which one stays. Trial queues are never created; trial
rooms only when ticked, with the name you give them there. Two rooms cannot share a name.
A room with a team inside or at its door cannot move. The number of teams and the hours
stay in the plan.

The plan is kept in the browser of whoever makes it, for each edition.

### Before there are projects

The table shows the projects there are. While more can come, **Simulate N projects** fills the
plan with the ones to expect: the places of the participant forms, or the people accepted when
a form has no limit, at three people per team. The projects that are not there yet are
spread over the queues. Nobody knows which challenge will be the popular one, so the
teams in the list are only one possible spread, and **Simulate another spread** draws a
different one. The end of each queue, and so the first hour on top, is for the spread shown.
The last hour, the rooms and the teams at the doors come from 40 spreads and do not depend
on it. For a challenge that is always full, tick **It
usually fills up** in its panel.

Real projects always count, and they shape the rest more and more as they arrive. A typed
number is never changed.

### How it is worked out

A spread takes an ordinary hackathon in round numbers. When this installation has an
earlier edition with at least ten projects, the last one replaces them by itself.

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

So the first hour on top is always the end of the last queue in the list. The rooms each
queue lacks are said only while the whole may end late, and with the queues that have rooms
to spare they add up to the number on top.

## Rest between rooms

A team that has just presented is not called to another room until its rest ends
(H30). **Rest between rooms** is set in Event settings → Dates and times, after
the judging dates: whole minutes from 0 to 60, where 0 means no rest. It needs
`queue:admin`, is audited, and applies from the next call.

The judging desk, its search, the team lookup and the queue page show
“Resting, 3 min left” where they give other reasons for a wait. The team can
still be called by hand: the screen says who is resting and for how long, and
asks to confirm. The rules are in
[queue groups](./queue-groups.md#rest-between-rooms).

## Data contract

The board consumes the live `RoomView[]` projection of `GET /api/queue/rooms/views`
through `getOperatorRoomViews()`, which has every room also before the judging starts.
A judge without `queue:operate` or `queue:admin` gets the public `GET /api/tv/rooms`,
which leaves a room out until teams can see their places or it calls one. `has_called` says
whether the room has made its first call. The team lookup deliberately searches the
projection already on screen instead of calling the per-challenge search API.
That matters for shared queues: `RoomView.next` is already deduplicated by the
queue group, while a per-challenge search would miss teams belonging to the
other challenges in that group.

Waiting entries are deduplicated with `challenge.queue_group_id` plus
`repo_id`. A waiting team is shown once, with every room serving that group as
its destination. Active and called entries remain attached to their concrete
room because those states are room-specific.

## Operator actions

The board is capability-gated by `QUEUE_OPERATE` (or `QUEUE_ADMIN`) and uses
the existing audited entry actions:

- notify a called team that it can enter the judging room;
- remind a called team to come to the waiting room again;
- manually send an exceptional waiting team to a room's waiting area;
- prioritize a team or send it to the end of the queue;
- disqualify a team from the team lookup (queue administrators only);
- requeue or mark a called team absent.

Every mutation uses a fresh idempotency key and refreshes the live projection
after success. The board does not edit queue names, judging forms, or room
assignments; those sponsor/admin operations belong to the queue configuration
and detail surfaces in PR #528. Queue ordering still goes through the existing
audited position engine.

## Door buffer policy

The number of teams called to wait at a room door is a buffer, not a second
queue. It must be sized per room and per queue group, and must count distinct
teams (`repo_id`), not people or challenge memberships. A project entered in
several challenges of the same shared queue is still one team to call.

The buffer is the queue's waiting room capacity, or the room's own when it has
one ([Waiting room capacity](queue-groups.md#waiting-room-capacity)).

The operational rule is:

- large or busy queue: keep **two teams** called and waiting at each active
  room door;
- small queue: keep **one team** called and waiting at each active room door;
- never call more teams than the number of eligible teams still waiting;
- after one team enters, refill the room's buffer immediately when another
  eligible team exists.

For an initial event-day policy, treat a queue with five or fewer eligible
teams remaining as small and use a one-team door buffer. Above five, use two.
This threshold is an operational starting point, not a domain invariant: it
can be tuned per queue or per room from observed travel time, no-shows, and the
average judging duration.

The trade-off is intentional. Two teams are the safer default because one
team can be late or unavailable while the other remains ready. One team is
more appropriate for a five-project queue because pre-calling half the queue
creates unnecessary movement and makes the “wait at the door” state harder to
understand. With a one-team buffer, the operator must refill immediately when
the team enters; a completely idle-free guarantee is only possible while a
second team is already at the door.

If a queue group is served by `R` active rooms, the target is `R` or `2R`
called teams respectively. It is not multiplied by the number of challenges
in the group. The target is capped by the eligible, non-busy teams available;
the cross-room member-busy guard may therefore leave a room below target.

Before the judging starts teams only see their challenges and the hour, never a place, a wait or a
room. The queues tab and the judging start in the event times say so, and without a start the first
call shows the places to everyone, a rehearsal included (`docs/queue-groups.md`, “When teams see
their places”).

Participant-facing stages must remain explicit:

1. **Pre-call:** “Get ready. We will call you soon. Do not go to the room
   yet.”
2. **Called to door:** “Go to the door of Room X and wait outside. Do not
   enter yet.”
3. **Enter:** “Enter Room X now. It is your turn.”

The `called` state must never be labeled as “your turn” without saying that
the team is waiting outside. The operator actions should use equally explicit
labels: **Call to door**, **Remind: wait outside**, and **Call to enter**.

## Emergency full reset

Event settings → **Danger zone** contains an event-wide recovery reset. The tab
and the API are gated by the `ADMIN_ALL` wildcard (`*`); `QUEUE_ADMIN`, project
import, and sponsor permissions are not enough. The control opens one
confirmation that lists what is deleted and kept; its destructive action stays
disabled until the exact confirmation phrase is typed.

`POST /api/queue/admin/reset` runs as one transaction with exclusive locks on
the project/queue/judging tables and writes one `queue_reset` audit row
in that same transaction. It removes projects, project
memberships, project-to-challenge selections,
queue entries and movement history, reviews and review versions, judging
sessions, winners, judge assignments, queue routing/pools, queue preferences,
project/queue notifications, and related idempotency records.
It then restores paused/default room and queue settings and recreates one
empty queue group per existing challenge.

The reset deliberately preserves user accounts, applications, event settings,
challenge definitions, room definitions, unrelated notifications, and the
audit trail. It cannot recall emails already delivered by a provider. Clients
receive queue, project, and audit invalidations after the transaction commits;
the request also accepts an `Idempotency-Key` so a retried browser request
cannot repeat the reset. The reset transaction opts out of the normal
statement timeout so large deletes can finish, but it still needs an available
database connection and should be run during a quiet operational window.

## Judging panel layout and evaluation

The top bar of `/judging` holds the room selector, live figures (scored,
average time per team, estimated finish, judging close and pacing target),
a link to the times of the queue, **Demo mode**, and a direct **Pause** or **Resume** control.
The **More actions** menu holds exports and view preferences, not room state.
The bar stays visible in both layouts. Below `md` the page title sits above it,
beside the sidebar button.

While nobody is inside, the right column says what the room is waiting for:

| State | Shown |
|---|---|
| Queue with evaluated teams and none left, here or in another room | **No teams left to evaluate**, with a link to Reviews for `queue:admin` and sponsor representatives |
| Room paused, as every room starts | **Room paused** and **Resume** |
| Otherwise | The next team, to notify or bring in |

A paused room with a team inside keeps that team on screen and says it is paused in a
notice under the top bar. On phones that notice also holds **Resume**.

The right column is the team in the room. Its header carries the team name and a
small **Open project** link, then the preparation time as text, one thin
presentation bar with `elapsed / target` above it and its alerts (Wrap up, Time
limit exceeded, Timer paused) beside the time, and the Start/Pause and Re-queue
actions aligned to the bar. Below: members (one per line), *Presenting for*
(every challenge the project is queued in, the one in the room first, each with its
state as a dot and label), commits and pull requests during the hacking window
(`projects:read`) beside the links (repository and any URL-validated or **Judging
panel link** question, never a YouTube video, which stays embedded in the project
information). The card never shows project information: the summary, answers,
technologies and demo video appear only in **View project**. The card scrolls inside its own container.

By default the right column stacks the project (top) and the evaluation form
(bottom), each scrolling inside its own container, with the queues on the left.
**View project** is a standing preference (remembered per browser): while a
team is in the room, the queue hides, the sidebar collapses, the project fills the
left with its details unfolded and the evaluation form sits on the right; when the
team leaves, the queue view returns with a short transition, and View project comes
back with the next team. A
project link opens the project in a new tab first and the evaluation follows in its
own small window (`/judging-popup/:entryId`, Document Picture-in-Picture where
available); it closes when you return to the judging tab.

Criteria read in the judge's language, or in English where they are not translated.
No criterion starts answered, a yes or no one included, and a cleared one is
unanswered again.

There is nothing to submit and no confirmation (H36). Everything saves as it is
typed, and the bar under the form says how many answers are left, with a button that
goes to the next one, or that the evaluation is complete. Completing it does not end
the presentation, and ending the presentation does not close the form: it stays open
until the next team comes in. If it is still unfinished then, it stays and a notice
offers the team in the room (`use-followed-team.ts`). **Evaluated** lists the
unfinished ones first.

With a weighted form the bar shows the total out of 100 once every weighted criterion
has a score, and each criterion says what part of the total it decides.

How a challenge is judged is chosen in its form (H44):

| Kind | Judging desk |
|---|---|
| Just the queue | Queue, project and clock; no form, and nothing is left to finish |
| Notes | One notes field |
| Score sheet | The criteria and notes |
| Weighted score | The same, with a total |

Each judge fills in their own evaluation and sees the others' once theirs is
complete. Where one judge scores for the room, the rest watch the answers arrive, keep
private notes and can take over with **Take over scoring**; whoever was scoring turns
into a watcher, and is shown any text that had not been saved.

### Unsaved evaluations

An answer or note stays in the judge's browser until the server confirms it, so a
reload, a closed tab or a lost connection loses nothing (H36). `lib/review-draft.ts`
stores one draft per person, edition and evaluation; `useReviewEdits` uses it in the
judging desk and its companion window. The demo stores nothing.

- On return the edits are put back over the latest version and saved.
- Each edit remembers what the server held when it began. If that answer is different
  now, nothing is sent until the judge chooses the latest version or their own changes. A change to another answer is not a
  conflict. The same check runs after every lost connection.
- A number out of its range is not sent until it is corrected.
- An answer the form no longer accepts is not sent; the form says so and shows its text.
- Drafts of evaluations that are not open are saved when the desk opens or the
  connection returns. The desk lists those that cannot be saved.
- A draft is removed when saved, on sign-out, when another person signs in, and 12 hours after it was last edited or opened.
  An expired session keeps it for the same person.
- With storage blocked or full the edits live in memory only, and the offline notice
  asks to keep the form open.
