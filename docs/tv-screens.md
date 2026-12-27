# TV screens (H41, H42)

How the venue's screens decide what to show, how organizers drive them, and
what each mode renders. Code lives in `apps/api/src/modules/queue/tv*.ts` and
`apps/web/src/app/(public)/tv/`; the control panel is
`apps/web/src/app/(app)/tv/control/`.

## The fleet is one broadcast

There is exactly one public route, `/tv`, and every screen in the venue shows
the same thing — that is the product decision, not a limitation to route
around. What changes over the event is *which* view is on it: the combined
live screen for most of the day or the judging rooms grid while judging runs.
Announcements are a content layer managed from **Program → Announcements**:
they can reserve space inside the current view or temporarily occupy the full
screen without becoming a manually selectable TV mode.

## What's on screen now

`GET /api/tv/mode` (public, no auth — the wall polls it) returns the resolved
state. `resolveTvState()` in `queue/tv.ts` uses the operator's current
selection when there is one, and otherwise returns the rooms view:

| State | Where it lives | `source` |
| --- | --- | --- |
| **Manual selection** — a mode chosen from `/tv/control` | Valkey `tv:mode` (ephemeral display state) | `"manual"` |
| **Default** — the judging rooms grid | constant | `"default"` |

A selection stays visible until somebody selects another mode or resets it
with `DELETE /api/tv/mode`. Resetting returns every screen to rooms. There is
no TV timetable, rotation, or scheduler.

### Public realtime boundary

`/api/tv/stream` and `/api/content/stream` are deliberately invalidation-only
public streams. The TV screen uses only `/api/tv/stream`: its dedicated
`public-tv` topic mirrors `queue`, `tv`, and public `content` changes. The
separate `public-content` topic remains available to content-only consumers
and is mirrored from `content` and explicit public sponsor/challenge changes.
Their `data.changed` envelope is empty — no display, room, account, project,
or source-event payload — so a screen refetches the public
`/api/tv/mode`, sanitized `/api/tv/rooms`, and public content projections after
it arrives without observing unrelated system writes. The room projection includes only
visible room/challenge/team-status fields, never team-member identities, email,
project links, or cross-room operator diagnostics. Raw `tv.mode.changed` and
queue events remain on authenticated operational channels, so opening a venue
screen cannot grant judging access.

## Modes

| Mode | Shows |
| --- | --- |
| `live` | The everyday screen (H41, H42): the hacking countdown with a segmented progress bar in the top bar (the hopping red square is the current slot), four KPI blocks (commits, pull requests, merged, active projects) each with a faint real line behind the figure, the connections graph over a low activity strip, the most active projects, the agenda, and a footer with the sponsor ticker (one-colour logos on ink, see § Sponsor logos) and the Wi-Fi name, password and QR |
| `rooms` | Tells teams when to come up (H41). One block per queue. The teams that must be at each door lead, all of them named (up to four); then the one team called next, at the bottom of its queue. Who is presenting is small beside the room name, because that team is already inside. Up to 15 rooms per page, 10 in portrait or while a notice is on, paged every 15 s without splitting a shared queue. Before the judging starts it lists every room with its location and, where public, its company and challenges; once a team is called or inside, only those rooms take the screen, without the next one (`docs/queue-groups.md`) |
| `schedule` | What is on now in one block, with how far along it is (up to three at once; with nothing running, what starts next), and the rest of the programme in the other (`agendaAt()`). Finished activities leave the screen; only another day is named |
| `sponsors` | Event name and sponsor logo wall, without a redundant “Sponsors” wordmark |
| `wifi` | Full-screen: a Wi-Fi drawing in the pen of our illustrations (`WifiArt`) whose signal fills from the dot outwards, the network name as the headline, the password on a yellow plate and the join QR, without labels |
| `github` | A stock-exchange board (H18, H41) that rotates every 14 s by wall clock between views with data: projects (rank, 12 h trend, commits, PRs, change against the previous hour), heatmap (projects by hour in GitHub's own contribution greens), hour by hour (busiest hour, or busiest slot with its time range when a slot is not one hour, in the event timezone; projects active in the current slot, none outside the window; merged share, stacked commits and PRs per slot), challenges (from `project_challenges`, mandatory ones left out) and people (from five people; named only as their public profile allows, else by GitHub username). A side column, as wide as the live screen's (32%), keeps the biggest risers and fallers against the previous hour and the programme; the blue tape of every project runs under the top bar, a slim sponsor and Wi-Fi footer sits at the bottom, and a strip fills left to right over each view. Colour carries only direction: yellow up, outlined cream down. From `GET /api/tv/github` (polled every 15 s, each project carries `series` and `delta`); see [GitHub activity](./github-activity.md); `GET /api/tv/pulse` adds totals and a 24-slot timeline |
| `connections` | Networking graph of attendees and companies from `GET /api/tv/connections` (#934, #935); see [Connections graph view](#connections-graph-view) |

Only the seven modes above are valid in a Valkey selection. Migration 0404
removes the retired timetable and its stored entries. A stale or malformed
Valkey payload is discarded on read; it is never translated into a current
mode. The countdown remains available as a block of the `live` composition.

### Connections graph view

`connections-view.tsx` (+ `connections-graph.tsx`, `connections-layout.ts`)
renders the typed `TvConnectionsResponse` from `@hackos/shared/tv-connections`
(#934, #935). Only people who share their networking profile are in the data, and
only the people the view can name carry one; every other person has a null label. The graph owns the screen on an ink block, with a cream legend (people, companies, connections, each with its mark and count) in the bottom-left corner and the shared progress strip along the bottom. Above 60 people the overview draws only the best connected fifth; a section brings back the quieter people linked to its group. A name is only drawn next to a visible dot: the overview names the people it draws, a section only its own. An active embedded announcement is a flat plate over the bottom-right corner. Display rules:

- Plain SVG drawn by `connections-graph.tsx` (no chart library), styled after
  org-roam-ui: flat ink canvas (`#030846`, always dark, whatever the theme), thin translucent
  straight links (the fewer on screen, the thicker and more opaque, from 5 px down to 1 px per 1000 px of height; lower opacity on hubs), every person the same single flat color (no glow), radius from
  `personRadius(degree)` (power law `2.9*d^0.568` through a tanh soft cap at 34 px at 1000 px
  height: leaf ~5.8 px diameter, 4 → 12.6, 10 → 20.8, 50 → 44.6, 120 → 58.4; fixed scale, never
  normalized to the snapshot; no controls). Communities steer only the camera and dimming, never color.
- Companies are drawn as their logo inside a cream square plate (SVG `<image>`, the plain logo variant since the plate is light), always bigger
  than any person, with no name label (their logo is the node). Each URL is probed off-DOM, a failed variant
  falls back to the other, and a company with no loadable logo is a cream
  plate with its name on up to two lines, the same footprint as a logo. People are sky blue, never under 8 px per 1000 px of height; companies 34 to 52 px by a log scale of the people connected to them (full size at 400); named people use yellow bold labels with an ink halo sized from the screen em. Out-of-focus nodes stay at 28 % so the group reads by contrast, not by blanking the rest. The logos are the already-public sponsor URLs (`logoUrl`,
  `logoNegativeUrl` on company nodes); the web app sets no CSP and `<image>` needs
  no CORS since nothing reads pixels.
- Sections: `detectSections` (shared with the API, which uses it to decide whose name
  to publish) runs a deterministic label propagation over the
  people over **person-person links only**: company links are ignored, because at a
  sponsor-scan event every person links to most sponsors and they would merge all groups
  into one (visit order comes from a hash of the id, never `Math.random`). A company's
  home section, used for the camera, is only a tally of where its people sit. Communities of 3+ people become
  sections, biggest first, at most 12. Graphs under 6 people, or with no 3-person
  community, only show the overview.
- Layout of a small graph (up to 24 nodes, people and companies): stress majorization, so
  distance on screen follows the number of links between two nodes and the best connected
  person ends up in the middle. It tries up to 16 deterministic starting points and keeps the one
  with the fewest crossed links and lines through a node (`countTangles`); logos keep
  extra distance from each other. Once something is on screen it only relaxes from
  there. Marks are up to 1.6 times bigger with few nodes (`markScale`).
- Layout of a bigger graph (`layoutGraph`, community-aware): `detectSections` communities (hub votes
  diluted by degree so hubs do not merge groups) get anchors on an ellipse around the
  center, biggest first (`communityAnchors`); people gravitate to their anchor. Logos are
  never the center of gravity: each sits on a ring outside the community ring
  (`COMPANY_RING`), at the angle of its dominant group (>= 60 % of its people) or, when its
  people are spread over many groups, in an even slot between groups (`placeCompanyAngles`
  keeps a minimum angular gap). Logos are seeded on their ring slot, pulled strongly to it,
  repel lightly, and company links are very weak springs (stiffness 0.004 vs 0.6 inside a
  group), so spokes never collapse people onto a logo; a final pass still guarantees every
  logo clears every other node. Links inside a group are short and stiff, across groups
  long and weak. Known nodes keep their previous positions and only relax. `fitToBox` centers
  the result with a ~6% margin (never less than a logo radius), stretches one axis at
  most 1.5 times the other, caps the length of a link so two people never sit in opposite
  corners, and turns the graph on its side on a portrait screen; logos draw on top of
  people. Link opacity (`linkAlpha`) comes from the most connected person at either end:
  hub bundles are faint, the overview is quiet, the focused section is at full strength.
  Company links are fainter than links between people, so the groups read first: in the
  overview `min(0.03, 3 / companyDegree)`, raised to `24 / links` (people: `5 / sqrt(links)`), both
  capped at 0.95; in focus 0.6 (only where both ends are lit), otherwise 0.02. Only the links
  the overview draws count, so hidden people never thin them out. Edges are `<line>`s that carry `stroke-opacity`, not CSS `opacity` (a group opacity
  per line forces an offscreen layer each: ~1300 translucent lines took the overview from
  ~20 ms to ~145 ms per frame in software GL), and the animation loop only rewrites edges whose
  opacity or width actually change. At 500 people (332 visible, 885 person-person and 1314
  person-company edges) the layout settles in ~0.1 s.
- Camera loop (`buildSequence`): overview (6 s, calm, no names) →
  section 1 … section 3 → overview → section 4 … The camera is one SVG transform
  tweened per frame (1.6 s ease-in-out, zoom interpolated in log space) by one
  rAF loop that writes the transform, the company counter-scale and every dim/focus
  opacity and stroke width directly onto stable DOM nodes (React renders nothing per
  frame, elements keep their keys; dimming eases instead of popping; labels fade out
  300 ms before the move starts);
  a data update is a transition on the same loop (`DATA_MS` 1 s, or the camera move's
  length): content-equal snapshots are ignored (`snapshotSignature`), new nodes grow in
  from their neighbours' centroid, removed nodes and edges stay mounted as ghosts while
  they fade (`diffSnapshots`), survivors glide to their new positions, and updates that
  land mid-transition are coalesced (`createCoalescer`) into one. The tour cursor
  survives: a vanished section's slot resolves to whatever is there and the camera eases
  there from where it is. Reduced motion applies updates at once;
  `cameraFor` frames the section's own people (trimming the outer ~6 % of big
  groups); a company joins the frame only if it already sits within 20 % of that
  box, a far logo never drives the framing. In a section, people and logos that are
  members and fully inside the frame are lit; everything else is drawn small (constant
  screen size, logos at 40 %) at ~7 % opacity, and a node or logo the frame edge would
  clip fades to nothing. A link is full strength (`linkAlpha` "focus") only when both
  ends are lit; any other link is "dim" (2.5 %), so no long line crosses the screen.
  All of it eases on the same rAF loop (opacity, scale, width).
  A new node starts on the centroid of its on-screen neighbors, else on its own laid-out
  spot (`spawnPoint`), and nothing is seeded before the box is measured (a zero-size world
  is all origin: that made logos appear in the top-left corner on load). An update that
  replaces nearly every id (the hourly id rotation) is a crossfade in place: new nodes
  fade in at their final spot at full size, old ones fade out where they are. Names are placed only once the camera settles, by
  `selectLabels` (each on the side of its dot where it hides the least of the links; only the section's top 9 people by degree, `namedPeople` in
  `@hackos/shared/tv-connections`; ones that do not fit are dropped, never overlapped, in small plain text with no
  stroke, halo or box; the overview names nobody; every node is an obstacle;
  collision-free, inside the frame), and fade in. Nothing else is drawn on the canvas: no caption.
- Motion: the loop pauses while the page is hidden; with
  `prefers-reduced-motion` it still steps through sections but jumps without
  animation. Nothing reacts to hover, focus or clicks, and there is no roam.
- Layout is computed by our own deterministic force pass (`layoutGraph`); repulsion
  and a collision radius scale with each node's drawn radius, so logos repel clearly
  more than people and keep their distance from each other and from dots:
  positions are seeded from the node id, kept by id across polls, new nodes start
  next to their neighbors, and the simulation runs a bounded number of steps
  then stops. Node ids rotate server-side, so a rotation re-seeds the layout once.
  A poll retargets the camera from where it currently is, so it never resets
  mid-transition.
- Refresh: polled every 15–30 s with random spacing, plus the public TV stream's
  `data.changed` (forwarded by `TvDisplay` as an `invalidation` counter, jittered
  3 s, never more often than every 5 s). A failed poll keeps the last snapshot and
  shows the reconnecting note; with no snapshot yet it shows an error state.
- `truncated` shows a short note; an empty snapshot shows a friendly "no
  connections yet" state.

### Sponsor logos

`SponsorInkMark` shows a logo in one colour on ink (`lib/ink-logo.ts`). It
converts the pixels in the browser instead of using a CSS filter, which turns
any logo with a background into a solid white box:

- a flat background, whatever its colour, is dropped and the artwork cropped to
  its bounds;
- on a transparent logo, white inside the artwork stays open, and white on its
  outline counts as artwork;
- parts of different lightness keep different opacities, so they stay apart.

A photo, a gradient or a logo whose host sends no CORS headers cannot be
converted: it goes in greys on a cream plate. The sponsor wall and the graph
keep the original colours on cream plates; a white logo gets an ink plate.

### Announcements on screens

An announcement independently chooses whether it sends user notifications and
how it appears on TVs: `none`, `embedded`, or `fullscreen`. Its
`publish_at`/`expires_at` window controls both public visibility and screen
presence; no expiry means it remains until deletion. Screens refetch the notices
every 15 s, so a scheduled one appears without any event, and drop an expired one
on their own clock. Notices sharing a placement take turns every 30 s by wall
clock.

- `fullscreen` occupies the TV frame above the current base mode, while the
  underlying manual selection continues unchanged.
- `embedded` is a full-width red band right under the top bar, the same in every
  mode, and the view below gets the remaining height. Pass the notice to
  `TvScreen`; `TvHeader` draws it. It is for something important, so its title
  is never below 48 px and its body 30 px on a 1080p screen.

Deleting an announcement broadcasts a public-content invalidation so an
indefinite message disappears from already-open screens immediately.

### Public data only

Every read the wall makes (`/api/tv/*`, the public schedule, sponsors, event and announcements) omits session cookies, so a signed-in organiser opening `/tv` sees exactly what an anonymous visitor does: no staff-only schedule items, no audience-targeted announcements (H59).

### The live screen's stage

The header, the four KPIs, the side column (top three projects and the programme, whose next row is ink, not yellow) and the sponsor and Wi-Fi footer never move. The middle block rotates every 14 s by wall clock between the connections graph and the activity pulse; with no connections yet the pulse stays up alone, each arriving with the shared fade and rise and a progress strip (H18, H41).

### The live screen's payload

Both an override and a slot item carry the same shape, normalized by
`liveConfigFrom()` in `apps/web/src/lib/tv.ts` — every field falls back to its
default rather than disappearing, so a malformed payload never blanks a wall:

```ts
{
  timer:    { show, target, label, endsAt },  // target: auto | hackingStartsAt |
                                              // hackingEndsAt | judgingStartsAt |
                                              // judgingEndsAt | custom
  schedule: { show, upcoming },               // upcoming = rows the block is tall
  sponsors: { show },
  wifi:     { show, showPassword, showQr },
}
```

`label` replaces the phase's own label for any target. `target: "auto"` defers to the shared hacking/judging phase logic in
`components/public/timer.tsx` (the same countdown the public site runs). With
more than 48 hours left it reads in days, `61d 08:55:37`; from 48 hours down, in hours. A
target whose date isn't configured falls back to that phase logic too. When no
phase is left to count, the countdown block leaves the top bar on every screen
instead of freezing on `--:--:--`.

The schedule block parks itself on the first activity that hasn't finished —
whatever is running stays visible, past entries dim and scroll away — and stops
scrolling once the last page would show blank rows (`upcomingWindow()`, unit
tested in `apps/web/src/lib/tv.test.ts`).

## Display language

The wall renders in a fixed, operator-chosen language — never a signed-in
caller's own account preference. A staff session cookie sitting in the kiosk
browser must never change what a public screen shows, so `LocaleProvider`
(`apps/web/src/lib/i18n.ts`) skips its usual "follow the caller's own
language" sync on `/tv`; `TvDisplay`'s own `load()` is the only thing that
calls `setLanguage` there, driven by the venue config it already fetches.

`language` lives in the current edition's `editions.tv_language` (nullable —
null means "no override", the wall falls back to Spanish) alongside the Wi-Fi
fields, so it survives control-page reloads and applies even when nobody is
at the control page. `GET /api/tv/config` serves it publicly; `PATCH
/api/tv/config` (capability `TV_CONTROL`, audited under `event_config`)
sets it from the **Display language** section of `/tv/control` and broadcasts
`tv.config.changed` on the `tv` topic, mirrored to the public wall like every
other TV change.

## Venue Wi-Fi

Credentials live in the current edition's row of `editions` (`wifi_ssid`, `wifi_password`), edited in
**Settings → Event → Venue** behind
`VENUE_MANAGE`. `GET /api/tv/config` serves them to the screens; both the
`live` screen and the full-screen `wifi` mode read from there, so a *scheduled*
Wi-Fi slot works with nobody at the control page.

They are **not** on `/api/public/event` — that feed backs the public website.
`/api/tv/config` is public like the rest of the TV feed: this is a password
printed on the venue wall, and the screens showing it are unauthenticated
kiosks. An audit entry records that the password changed, never its value.

The TV control page never edits or overrides those credentials. Both the live
block and full-screen Wi-Fi mode always read the event configuration, keeping a
single source of truth for the network shown across the venue.

The control page reads the broadcast state and venue config through the browser
server-state cache (`TV_STATE_KEY`, `TV_CONFIG_KEY`), so the page and its draft
preview make one request per URL; the embedded `/tv` mirror is a separate
document and loads its own data (#1495).

Both surfaces render a **join QR** (`WifiQr`, `wifiJoinCode()`): the standard
`WIFI:T:…;S:…;P:…;;` payload a phone camera joins from, so nobody types a
password off a wall. It is generated locally with `qrcode.react` — a venue
screen may have no uplink (the Wi-Fi it is advertising is often exactly what
isn't working yet), and the password must not travel to a QR service to be
turned into pixels. Security type is inferred: password present → `WPA`,
absent → `nopass`. The QR only renders from stored venue config, never from a
half-typed operator payload that would fail to connect anyone.

## Adapting to the screen

Nobody can scroll, zoom, or squint at a TV, and the same page has to work on a
1080p panel, a 4K wall and a portrait totem. Two mechanisms, deliberately:

- **`TvScreen`** (`tv-screen.tsx`) — the frame for every mode, with one shared
  `TvHeader`; below 100 em of width (portrait, 4:3) the countdown takes a second
  row of the bar. It is exactly one screen tall (`h-dvh`, never scrolls) and sets a root font
  size from `useTvScale()` (see the short-side rule below). Views
  size themselves in **`em`** (`text-[2em]`, `p-[1.5em]`), never in Tailwind's
  rem steps, which would stay pinned to the browser root and ignore the screen.
  It also reports `portrait` so views can stack instead of squeezing.
- **The rooms grid** pages instead of shrinking. `roomColumns()` picks the most
  columns the page may use and never goes below the largest shared queue, up to
  five; `balancedRows()` splits the queues into the fewest, most even rows, and
  each row fills the width. One font size, from container units, serves the
  whole page, so blocks level side by side.

Scaling is off the **short side** (`min(width, height) / 1080`): a portrait
totem then matches a 1080p panel instead of rendering at 0.56x, which is what
`min(w/1920, h/1080)` would give it.

Text that overflows uses `MarqueeText`, titles included; only the large current activity on `schedule` wraps to two lines (`marquee-text.tsx`) —
on a kiosk nobody can reveal the rest. Overflowing text rests flush left, then
takes one eased lap leftward (2.5 em/s, 75% of each cycle) and lands back on the
same pose; fades at the edges replace hard clipping. Each text keeps its own
phase, so marquees never move in lockstep. Reduced motion wraps the full text
instead. Static labels stay outside the component and only the value scrolls.

Blocks that can't be sized by text alone measure their own box and decide:
the agenda splits its height into whole rows (`scheduleRows()`; bounded, so a
tall screen doesn't turn six activities into six islands, and never cut: `live`
shows the operator's row count or as many as fit, the other views fill the block), and the sponsor grid takes the fewest columns
whose logo-shaped tiles still fit — fewest columns meaning biggest logos, never
fewer than two (`bestSponsorColumns`).

## Control panel

`/tv/control` (capability `TV_CONTROL`) has three parts:

1. **Current display** — live preview, SSE connection state, and the current
   manual/default state, with **Reset to rooms** when a mode is selected.
2. **Display mode** — choose what is visible now: live, rooms, schedule, sponsors,
   and Wi-Fi. Wi-Fi has no credential editor; it reads event configuration.
   Announcements and standalone countdowns are not selectable modes.
3. **Display language** — sets the wall's fixed render language (or clears the
   language override back to the default), independent of the selected mode.

## Related

- Events: `TV_MODE_CHANGED` and `TV_CONFIG_CHANGED` in
  `packages/shared/src/events.ts`, both on the `tv` SSE topic.
- [TV design rules](./design-tv.md) — TV surface rules.
- [Event config & Wallet pass](./event-config-wallet.md) — the
  other settings of the edition.

## Multiplexed realtime transport (#892)

A screen refetches when the stream resyncs and retries a failed load every 10 s.
TV keeps one public payload-free stream for every rendered domain. Details are
in [realtime transport](./realtime-transport.md).

<!-- BEGIN connections-graph-api (T3: API part only; the display is documented elsewhere in this file) -->
## Connections graph API (#934, #935)

Mode `connections` (`TV_CONNECTIONS_MODE`, shared contract
`packages/shared/src/tv-connections.ts`) is accepted by `PATCH /api/tv/mode`
and returned by `GET /api/tv/mode` like any other mode. Its data comes from
the public, unauthenticated `GET /api/tv/connections` (`public:public-tv`),
implemented in `apps/api/src/modules/queue/tv-connections.ts` and tested in
`apps/api/test/queue/tv-connections.test.ts`.

- **One aggregate SQL**, not `visibleDirectoryEntries`, scoped by
  `current_edition()`. Eligibility is computed once (inlined `user_event_access`
  logic in a MATERIALIZED CTE), diary entries of the edition are scanned once,
  and pairs are deduped with LEAST/GREATEST. The query runs after
  `SET LOCAL enable_nestloop = off` (same implicit transaction) because the
  planner underestimates the CTEs and otherwise nested-loops the diary
  (~800 ms vs ~4 ms at 500 attendees). `sharedCache` already single-flights
  expiry (in-process promise plus Valkey lock). Cached in the shared cache for **15 s** for the current edition (an `X-Edition` header is ignored on this route, so a past edition's graph is never served);
  that TTL is the stale-data bound for sharing changes, account removal and edition
  switches (nothing else caches it). SSE stays payload-free and nothing is
  broadcast per scan: screens refetch on their own poll or on the existing TV
  invalidations.
- **Who is a node.** People with event access (active, not removal-pending or
  anonymized), not a test account, with `directory_visible` true (networking
  profile shared; no profile row or sharing off means absent, with no anonymous
  dot); companies of the active edition that are `visible` and
  not synthetic. Only nodes with at least one edge are returned.
- **Edges.** A person pair is one undirected edge while *either* side keeps
  the diary entry (one-way, reciprocal and one-sided deletion converge on one
  edge). A person–company edge exists only for a visible person. Both person
  endpoints must be visible, so turning sharing off removes every incident edge,
  and `degree` and `totals` count visible people only.
- **Labels.** The body is public, so it carries only the person names the wall can
  draw (`wallNamedPeople`, over the bounded snapshot), as display name (surname only if
  `show_surname`, else initial): everyone when the graph has at most 30 people; above that,
  the nine most connected of each section (`namedPeople`), or of the whole graph when it has
  no sections. Everyone else's `label` is null. Company label is its name.
  No photos. Company nodes (only) also carry `logoUrl` and `logoNegativeUrl`
  (`string | null`): the already-public sponsor logo fields, in the same form
  as `/api/public/sponsors` and the sponsors TV mode
  (`COALESCE(logo_negative_url, logo_url)` for the negative). Person nodes have
  neither key.
- **Node ids** are `base64url(HMAC-SHA256(key, kind:id))[0..22]`, where `key`
  is derived from `BETTER_AUTH_SECRET` and the current UTC hour. Ids are stable
  within the hour (layout continuity) and uncorrelatable across hours; raw user
  or enterprise ids never appear. A snapshot cached across an hour boundary
  keeps its ids for at most one TTL.
- **Bound.** At most 2000 nodes and 30 000 edges (`TV_GRAPH_MAX_NODES`,
  `TV_GRAPH_MAX_EDGES`; a 600-person graph with 40 scans each, 24 000 edges, is
  under the cap, ~1.3 MB JSON before compression). Over the cap the lowest-degree
  nodes, then the edges between the lowest-degree endpoints, are dropped
  deterministically (degree, kind, internal id), nodes left without an edge are
  omitted, and `truncated` is `true`. `totals` and each node's `degree` always
  describe the full eligible graph.
- **Never in the body:** names the wall does not draw, user ids, emails, notes, stars, timestamps.
<!-- END connections-graph-api -->

## Brand blocks, clock and motion

All TV sizing is in `em` (1em = 16px at 1080p). Surfaces are flat brand
blocks (ink, red, blue, cream, yellow) separated by one hairline or an ink gap;
yellow marks the countdown (the door block on `rooms` stays cream on purpose), red is
the single live accent. The clock is always 24 h. Arvo has no tabular figures,
so changing numbers use `FixedDigits` (fixed-width cells). Motion tokens
`--tv-motion-enter/update/move/mark` and `--tv-ease-in-out` in
`styles/theme.css` are slower than the app's, because a wall is read from far
away. `TvMark` (the little TV with antennas) sits next to the event lockup in
the header.

### Motion on the boards (H18, H41)

Figures on the boards ease from the old value to the new one (`CountUp`), ranked rows slide to their new place when the order changes (`useFlipList`), and every rotating screen shows a strip that fills over its turn (`RotationProgress`: GitHub views, room pages). All of it is off under `prefers-reduced-motion`.
