# hackOS design: TV and kiosk surfaces

Venue screens (`apps/web/src/app/(public)/tv/`). One screenful, no scroll, no
hover; sized in `em` off a measured scale so the same view fills a 1080p panel,
a 4K wall and a portrait totem. Cross-surface rules: [`design/README.md`](./README.md);
behavior: [`tv-screens.md`](../features/tv-screens.md).

| Section | Answers |
| --- | --- |
| [Rules](#rules) | Blocks, type, motion, sizing, announcements, QR, visualizations |

## Rules

Screens are read-only, unattended and viewed from across a room.

- **Brand blocks.** Flat blocks in the HackUDC palette, one boundary drawn once.
  Yellow marks the countdown (never who is at the door), red is
  the single live accent, blue names a queue, cream is the default block.
  No rounding, no shadows (the TV mark and charts excepted).
- **Fixed digits.** Arvo has no tabular figures: numbers that change use
  `FixedDigits`. The TV clock is 24 h.
- **Marquee, never ellipsis.** Overflowing names use `MarqueeText`: rest, one
  eased lap, rest, each text on its own phase. Static labels stay outside it.
- **Never scroll the page.** `TvScreen` is `h-dvh` with `overflow-hidden`.
  Content that doesn't fit must shrink, window, or marquee — never rely on a
  scrollbar nobody can reach.
- **Labels in capitals.** Short fixed labels (a column's name, "At the door") are
  uppercase with 0.04 to 0.12em of tracking, so they separate from the names at a
  distance. Only here: other surfaces never use capitals for hierarchy.
- **Size in `em`, not rem steps.** `TvScreen` sets the root font size from
  `useTvScale()`; a `text-2xl` inside it stays pinned to the browser root and
  ignores the screen entirely. Use `text-[1.75em]`, `p-[2em]`, `gap-[1em]`.
- **Nothing may require hover, focus, click, or scroll to be read.** Overflowing
  text, titles included, uses `MarqueeText`, never a tooltip. A title with a
  block to itself wraps to two lines instead.
- **One shared top bar.** The bar never names the mode: the screen shows what it is.
  Every TV mode uses `TvHeader`; dense room grids use
  its compact variant instead of rebuilding brand, event name, and clock. When
  brand, countdown and clock do not fit one row, the countdown moves to a
  second one; a long countdown
  label scrolls. Nothing in the bar may overlap (`e2e/browser/tv-layout.spec.ts`). A cream
  line closes the bar, so an ink block right below never melts into it.
- **Announcements are content, not a TV mode.** An active announcement may
  temporarily replace the base view at full screen or take a band under the top
  bar, in the same place and size in every mode. Embedded announcements never cover schedule, room, sponsor, or
  Wi-Fi content, and a null end keeps them present until deletion.
- **Assume portrait exists.** `TvScreen` reports `portrait`; stack rather than
  squeeze.
- **Set leading explicitly on anything that wraps.** `globals.css` puts a fixed
  `line-height: 1.25rem` on `body`; an `em`-sized TV paragraph inherits that
  20px line box and prints its lines on top of each other. `TvScreen` resets to
  a unitless leading — don't re-introduce a rem line-height underneath it.
- **QR codes are functional, not decorative.** Dark-on-light with a quiet zone
  (`WifiQr` carries its own white plate), generated locally — never through an
  external QR service, which both breaks on a venue with no uplink and hands the
  venue Wi-Fi password to a third party.
- **Data visualizations are silent and guided.** The connections graph
  (`(public)/tv/connections-view.tsx`) is a full-screen graph on an ink block with a
  legend of its marks and counts. A camera tours the network on the
  wall clock (12 s per step, one progress strip) — overview, then one community
  at a time with its names and companies, the rest faded; there is no caption. Never hover, focus or roam. Labels are collision-free and capped,
  node positions stay stable between refreshes, the tour pauses while the page
  is hidden, and `prefers-reduced-motion` steps without animating. All
  people share one color and are sized strongly by degree; links must read from across the
  room at any size; with few people the best connected one sits in the middle and
  nothing is stretched to the edges; companies are their
  logo (negative variant on dark, a cream plate with the name as fallback). The
  canvas is always the brand ink.
- **TV motion tokens.** Transitions use `--tv-motion-*` and `--tv-ease-*`
  (600 ms to 2.4 s): app-feedback timings read as a pop when nobody is at the
  glass.
- Semantic tokens and both color schemes apply as everywhere else — venues run
  screens in both.
