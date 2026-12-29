# TV screens (H41, H42)

What the venue screens show, how staff choose it, and what each view needs from the server. How they
must look is in [TV design](../design/tv.md). Code: `apps/api/src/modules/queue/tv*.ts`,
`apps/web/src/app/(public)/tv/` and, for the control panel, `apps/web/src/app/(app)/tv/control/`.

There is one public page, `/tv`, and every screen of the venue shows the same thing. That is a product
decision. There is no timetable and no rotation between modes.

## Which mode is on

`GET /api/tv/mode` is public and gives the mode:

| | Where it lives | `source` |
|---|---|---|
| Chosen in `/tv/control` | Valkey, `tv:mode` | `manual` |
| Nothing chosen, or Valkey is down | constant: `rooms` | `default` |

A chosen mode stays until someone chooses another or resets it (`DELETE /api/tv/mode`). A malformed or
unknown value in Valkey is deleted when it is read.

| Mode | Shows |
|---|---|
| `live` | The everyday screen: countdown, GitHub figures, the connections graph and the activity in turns, the most active projects, the programme, sponsors and Wi-Fi |
| `rooms` | Which teams must be at which door, one block for each queue |
| `schedule` | What is on now, up to three at once, and what comes next. Finished activities leave |
| `sponsors` | The logos of the companies |
| `wifi` | Network, password and the QR to join |
| `github` | The GitHub board ([GitHub activity](../api/github-activity.md)), which changes view every 14 s |
| `connections` | The [graph of attendees and companies](#connections-graph) |

Announcements are not a mode ([below](#announcements)).

### Rooms

The teams that must be at a door lead, and all of them are named, up to four: a "+1" would leave a team
without knowing it has to be there. Then the team that will be called next. Who is presenting is small
beside the room, because that team is already inside.

Up to 15 rooms fit on a page, 10 in portrait or with a notice on. Pages change every 15 s and never split
a shared queue. Before the judging starts the screen lists the rooms with their location and, when public,
their company and challenges ([when teams see their places](./queue-groups.md#when-teams-see-their-places)).

### Live

`payload` chooses the blocks. `liveConfigFrom()` (`apps/web/src/lib/tv.ts`) replaces every missing or
wrong field with its default, so a bad payload never leaves a wall blank. A timer whose date is not set
falls back to the phase of the event, and with no phase left the countdown disappears.

The programme starts at the first activity that has not finished and never shows empty rows at the end.

### Announcements

They come from **Program → Announcements**. Each one chooses `none`, `embedded` (a band under the top bar,
in every mode) or `fullscreen` (over the current mode, which stays chosen). Its dates decide when it is on
screen; without an end it stays until it is deleted.

Screens ask for them every 15 s, because a scheduled one starts without any event. Several with the same
placement take turns every 30 s by the clock, so all the screens show the same one.

## What reaches a public screen

- Every read of the wall leaves out the session cookie, so an organiser who opens `/tv` sees what any
  visitor sees: no staff items and no announcements for a group (H59).
- `/api/tv/stream` only says that something changed (`data.changed`, empty). The screen then reads the
  public routes again. The events with data (`tv.mode.changed`, the queue ones) stay on the signed-in
  streams. See [realtime](../api/realtime.md).
- `/api/tv/rooms` has rooms, challenges and team states. It never has members, emails or project links, and
  a hidden challenge or company is never named, even while it is being judged (H45).
- After a failed load, the screen tries again every 10 s.

## Language

The wall uses the language chosen in `/tv/control` (`editions.tv_language`), or Spanish when there is none.
It never follows the account signed in on that browser, so `LocaleProvider` does not apply the person's
language on `/tv` and only `TvDisplay` sets it.

`GET /api/tv/config` is public. `PATCH /api/tv/config` needs `tv:control` and announces
`tv.config.changed`.

## Venue Wi-Fi

The network and password are in the current edition (`wifi_ssid`, `wifi_password`), edited in Event
settings → Venue. The control panel does not edit them.

- `GET /api/tv/config` serves them without a session: it is a password shown on the wall of the venue. They
  are not on `/api/public/event`, which feeds the public website.
- The audit log records that the password changed, never its value.
- Making another edition current deletes the password of the previous one.
- The QR is made in the browser. A QR service would receive the password, and the screen may have no
  connection. It is only drawn from the saved network.

## Fitting any screen

The same page works on a 1080p panel, a 4K wall and a portrait screen, where nobody can scroll or zoom.

- `TvScreen` is one screen tall and sets the root font size from the **short side**
  (`min(width, height) / 1080`), so a portrait screen gets the size of a 1080p panel. Views use `em` and
  never Tailwind's `rem` steps.
- `rooms` pages instead of shrinking. The programme only shows whole rows. The sponsor wall takes the fewest
  columns that fit, which gives the largest logos.
- Text that does not fit moves once and rests (`MarqueeText`). With reduced motion it wraps.
- Times that rotate go by the clock, so all the screens change together.

### Sponsor logos

On ink, `SponsorInkMark` draws a logo in one colour (`lib/ink-logo.ts`). It converts the pixels, because a CSS
filter turns any logo with a background into a white box. A photo, a gradient or a logo whose host sends no
CORS headers cannot be converted and goes in greys on a cream plate. The sponsor wall and the graph keep the
original colours on cream.

## Control panel

`/tv/control` needs `tv:control`. It has the mode, the language, the settings of the live screen and a preview
of `/tv`. A change of mode reaches the screens when it is sent; until then it is a draft in the preview.

## Connections graph

Who has met whom, from the diary of the attendees and their scans with companies (#934, #935).

### Connections graph API

`GET /api/tv/connections` is public (`tv-connections.ts`), so what it may contain is the main rule.

| | Rule |
|---|---|
| People | Active accounts with access to the event that share their networking profile (`directory_visible`). Without it a person does not appear, not even as a dot. Test accounts never do |
| Companies | The visible ones of the current edition |
| Links | Two people, while either of them keeps the other in the diary, or a person and a company. Both people must be visible. Only nodes with a link are sent |
| Names | Only the ones the screen can draw: everyone up to 30 people, and above that the nine best connected of each group. The rest have a null label. The surname is an initial unless `show_surname` is on |
| Never sent | Other names, user ids, emails, photos, notes, stars and times |
| Node ids | A keyed hash that changes every hour, so two snapshots of different hours cannot be joined |
| Limit | 2000 nodes and 30 000 links. The least connected go first, and `truncated` is true. `degree` and `totals` always describe the whole graph |
| Freshness | Cached 15 s: that is how long a person who stops sharing can still appear |
| Edition | Always the current one. `X-Edition` is ignored, so a past graph with names is never published |

The query runs with `SET LOCAL enable_nestloop = off`. The planner has no statistics of the materialized
CTEs and would otherwise read the diary again for each person.

### How it is drawn

`connections-view.tsx` reads, `connections-layout.ts` places the nodes and `connections-graph.tsx` draws them in
plain SVG. The camera shows the whole graph and then one group at a time, 12 s each, up to 12 groups. Nothing
reacts to a pointer.

Reasons behind choices that are easy to undo by mistake:

- **Groups come only from links between people** (`detectSections`, shared with the API, which uses it to
  choose the names). At an event everybody scans most of the companies, so their links would join all the
  groups into one. For the same reason companies sit on a ring outside and pull very little.
- **The layout is deterministic**: seeded from the node id and never `Math.random`. Known nodes keep their place
  between reads. When the ids change every hour, the old and the new graph cross-fade.
- **Nothing is placed before the box is measured.** With a size of zero, everything starts in the corner.
- **The size of a person depends on their links on a fixed scale**, not on the largest of the moment.
- **Links use `stroke-opacity` and not `opacity`**, which needs one layer for each line: 1300 lines went from
  20 to 145 ms for each frame.
- **One animation loop writes on the DOM.** React draws nothing for each frame, and the loop stops while the page
  is hidden.
- A name that does not fit is left out. Names never overlap.

The screen reads every 15 to 30 s, at random so that the screens do not all ask at once, and a few seconds after
a change. A failed read keeps the last graph.
