# hackOS design: TV and kiosk screens

How venue screens (`apps/web/src/app/(public)/tv/`) are designed. They are read-only, unattended and read from
across a room. What each mode shows and how it is controlled: [TV screens](../features/tv-screens.md).

## Fitting the screen

- **One screenful.** `TvScreen` is `h-dvh` with `overflow-hidden`. What does not fit shrinks, windows or
  scrolls by itself; nobody can reach a scrollbar.
- **Nothing needs hover, focus, a click or scroll to be read.**
- **Size in `em`.** `TvScreen` sets the root size from `useTvScale()`, so one view fills a 1080p panel, a 4K
  wall and a portrait totem. A `text-2xl` inside it ignores the screen: use `text-[1.75em]`, `p-[2em]`,
  `gap-[1em]`.
- **Line height.** `globals.css` puts a fixed `line-height: 1.25rem` on `body`, which would print the lines of
  large text over each other. `TvScreen` resets it to one without units; never put a `rem` line height under
  it.
- **Portrait exists.** `TvScreen` reports `portrait`: stack instead of squeezing.
- **Long names** use `MarqueeText`, never an ellipsis or a tooltip: rest, one eased lap, rest, each on its own
  phase. A title with a block to itself wraps to two lines. Static labels stay outside it.

## Look

- **Flat blocks in the brand palette**, one boundary drawn once, no rounding and no shadows, except the TV
  mark and charts. Yellow marks the countdown (never who is at the door), red is the single live accent, blue
  names a queue and cream is the default block.
- **Labels in capitals.** Short fixed labels (a column's name, "At the door") are uppercase with 0.04 to
  0.12em of tracking, to separate them from names at a distance. No other surface does it.
- **Numbers that change use `FixedDigits`**, because Arvo has no tabular figures. The clock is 24 h.
- **Motion** uses `--tv-motion-*` and `--tv-ease-*` (600 ms to 2.4 s). The timings of the app read as a pop
  when nobody is at the glass.
- Tokens and both color schemes apply: venues use both.

## Shared pieces

- **Top bar.** Every mode uses `TvHeader`, with its compact variant over dense room grids. It never names the
  mode. When brand, countdown and clock do not fit in a row, the countdown takes a second one and a long label
  scrolls. Nothing in it overlaps (`e2e/browser/tv-layout.spec.ts`). A cream line closes the bar, so an ink
  block below never melts into it.
- **Announcements are content, not a mode.** An active one replaces the view at full screen or takes a band
  under the top bar, in the same place and size in every mode. A band never covers the schedule, rooms,
  sponsors or Wi-Fi. Without an end it stays until it is deleted.
- **QR codes** are dark on light with a quiet zone (`WifiQr` brings its own white plate) and are always made
  locally. An external service would fail in a venue without internet and would receive the Wi-Fi password.

## Connections graph

`connections-view.tsx` is silent and guided. The canvas is always the brand ink.

- A camera tours the network by the clock, 12 s a step: the whole, then one community at a time with its names
  and companies and the rest faded. There is no caption. The tour stops while the page is hidden, and with
  reduced motion it changes step without animating.
- People share one color and are sized by their connections. Companies are their logo, in the negative
  version, or a cream plate with the name.
- Labels never collide and are capped, and nodes keep their place between refreshes. Links must read across
  the room. With few people, the best connected one is in the middle and nothing is stretched to the edges.
