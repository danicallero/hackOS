# Campaign rendering

How campaign pieces become PNG and MP4 files (#1420). This is the first milestone of the
epic: a local lab with no database, API or web surface yet.

## Pieces

| Where | What |
|---|---|
| `packages/shared/src/campaign-render.ts` | The engine-independent contract: the six formats with their safe zones, the request schema and the result shape |
| `apps/render/src/engine.ts` | `RenderEngine`, the only thing the rest of hackOS knows about an engine |
| `apps/render/src/hyperframes.ts` | The HyperFrames adapter (pinned `hyperframes` package, run as a child process) |
| `apps/render/src/brand/` | The brand library of each edition and the stage that copies its files into a composition |
| `apps/render/src/blocks/` | What any template can use: `qr.ts`, a QR code generated from the request, `text-fit.ts`, which measures text and shrinks it to its block, and `box.ts`, which places a block |
| `apps/render/src/templates/` | Templates. Each one returns its whole composition as an HTML string: `announcement` and `places-left` are the campaign pieces, `brand-sheet` shows the whole library, `sample` is the smoke test |
| `apps/render/src/input-image.ts` | Images that come with a request (a photo, a sponsor logo): checks their type by their bytes and reads their size |
| `apps/render/src/cli.ts` | The command line |

A request names a template, a format, a language (`es`, `gl`, `en`), an output (`png` or
`mp4`) and the template's text fields. The result repeats the request and adds the template
version, the engine name and version, the size, the duration (videos only), the byte count
and a SHA-256, which is what a stored result needs to be reproduced later.

## Formats

| Id | Size | Safe zone (top, right, bottom, left) |
|---|---|---|
| `instagram-post` | 1080×1350 | 80 on every side |
| `square` | 1080×1080 | 80 on every side |
| `story` | 1080×1920 | 250, 80, 340, 80 (Instagram header and reply bar) |
| `x-landscape` | 1600×900 | 60, 80, 60, 80 |
| `screen` | 1920×1080 | 54, 96, 54, 96 (5 % title-safe) |
| `screen-vertical` | 1080×1920 | 96, 54, 96, 54 (5 % title-safe) |

Templates lay out each format on their own; nothing crops one image into the others.

## Brand library

`apps/render/src/brand/hackudc-2027.ts` lists the HackUDC 2027 palette, typefaces, logos,
mark, characters and illustrations, each with the width and height of its file so a
template keeps its proportions. The art is not AGPL ([BRANDING.md](../BRANDING.md)), so the
library only points at what the repo already ships (Arvo, the mark, the standing Emilia,
the cloud); Inter comes from `@fontsource/inter`, and the rest lives in a folder outside
git named by `HACKOS_BRAND_DIR`:

| Folder | Files | Source |
|---|---|---|
| `logos/` | `hackudc-2027-{horizontal,compact,vertical}-{navy,cream,blue,red,black}.svg`, unchanged | The official pack, https://hackudc.com/brand/hackudc-2027-logos.zip |
| `characters/` | `emilia.png`, `emilia-kick.png`, `emilia-wave.png`, `crab.png`, `crab-laptop.png`, `shrimp.png`, `scallop.png`, `octopus.png`, each trimmed to the drawing | The organization's design pack; `octopus.png` is Manuel from hackudc.com |
| `characters/` | `emilia-beacon-1.png` … `emilia-beacon-9.png`: Emilia with the lit V16 beacon, one turn of the light from its darkest drawing, 560 × 760 each and not trimmed | Frames 10, 11 and 3 to 9 of the "few places left" notice of hackudc.com |
| `illustrations/` | `lighthouse.svg`, `streetlight.svg`, `seagull-wings-up.svg`, `seagull-wings-down.svg`, `compass-rose.png`, `gallery-1.svg` … `gallery-5.svg` | The organization's design pack |
| `partners/` | `gpul.svg`, `mlh-trust-badge-2027.svg` | hackudc.com (`src/assets/stickers/gpul.svg`, `src/assets/brand/mlh-trust-badge-2027-white.svg`) |
| `partners/` | `udc.svg`, `amtega.svg` | Cut from the published 2027 registration poster, on its white card |

`HACKOS_BRAND_DIR=… pnpm --filter @hackos/render brand:check` checks that every file
exists at the size the library declares; without the variable it fails, because the art
kept out of git would go unchecked. The render tests check the repo files on every run. Templates reach
the files through `BrandStage`, which copies the ones a composition uses next to its
`index.html` and records the SHA-256 of each in the result. A template that uses art from
the brand folder without `HACKOS_BRAND_DIR` stops with a message naming it.

## Templates

### `announcement`

The registration piece, a copy of the 2027 registration poster @gpul_ published
(`cartel-registro-16x9.svg`): the cream lockup on navy with the red edition tag, the
headline in a speech bubble with its sparks, the facts with icons, the QR code with the
shrimp on its card, Emilia on the red streetlight, the web address with its round stamp,
the organizer and partner row (GPUL, UDC, AMTEGA) and the MLH 2027 badge. It uses the
poster's own ink, `#141244`, and sky gradient. One template covers every registration state
(waitlist, open, acceptances, last places), because only the words change.

| Field | Max | Shown as |
|---|---|---|
| `headline` (required) | 40 | Arvo capitals in the bubble, at the poster's size; shrunk until it takes two lines and no word is cut |
| `edition` | 20 | Red tag beside the lockup, shrunk to end in the safe zone |
| `lead` | 120 | Paragraph under the bubble; in 16:9 a long one shrinks to keep two lines |
| `place`, `people`, `dates`, `duration` | 36, 20, 28, 20 | Facts with a map, people, calendar and clock icon, read across in two columns; a closing `(…)` is set smaller, as «(UDC)», and a long one shrinks all four to fit its column |
| `infoLabel`, `cta` | 24, 24 | The navy address card: a small label and the web address, shrunk to end before the stamp; without a web address the label takes its place |
| `qr` | 120 | What the QR code opens; without it, the web address with `https://` added. With neither, the QR card and the shrimp are left out, and a `story` never has them: it is read on the phone that would have to scan it |
| `stamp` | 24 | The round stamp on the address card; its first word small and the rest large, on one row or two, shrunk to stay inside its ring |
| `organizer`, `partners` | 16, 16 | The labels over GPUL and over UDC and AMTEGA |

A field over its maximum is refused before the engine starts, like an unknown one; a field
left out is not drawn. The text is the request's, in its language; the template adds no
copy of its own.

- **Layout per format.** `screen` and `x-landscape` keep the poster's geometry, scaled so
  every block with words fits the safe zone; the sky, the MLH badge hanging from the top
  edge and the streetlight's post still reach the edges. `square` and `instagram-post` stack
  the same blocks at the same sizes: lockup, the framed text, then the address card, Emilia on
  the streetlight beside the QR card, and the organizer row at the bottom, with the post going
  behind it. The square has no height left under the text, so its QR card docks on the frame's
  right edge beside the facts, with the address card under it. `story` and `screen-vertical` set
  the words larger, with the facts in one column: the screen docks its QR card beside the last
  ones, and the story gives that place to Emilia on a larger streetlight. The bubble's tail
  points at whoever is speaking: the shrimp, or Emilia where there is none.
- **QR code.** Generated, not shipped as art: see the QR block below.
- **8 seconds.** The lockup, bubble, facts, QR and address come in during the first second,
  the shrimp perches, the stamp spins in and Emilia sways; the still is taken at 4 s. From
  7.2 s everything fades, so the last frame matches the first and a screen can loop the MP4.

### `places-left`

How many places are left, a copy of the covers HackUDC made for the last weeks of the 2027
registration: the group photo under navy, the status pill, a huge number in the amber of the
beacon between its words, the date, place and red web address, and Emilia with the V16
beacon lit.

| Field | Max | Shown as |
|---|---|---|
| `count` (required) | 1 to 9999 | The number; anything but a whole number in that range is refused |
| `before`, `after` | 20, 24 | The words over and under the number, in Arvo capitals of one size. Either can be missing, because the order changes with the language: «Quedan / 80 / plazas», "80 / places left" |
| `status` | 32 | The amber pill at the top, with its light |
| `dates` | 28 | The date, on one line |
| `place` | 48 | The line under the date; on two lines when one would be too small |
| `cta` | 24 | The web address, in the red pill |
| `qr` | 120 | What a QR code opens. Unlike in `announcement`, the web address alone does not add a code, because the covers have none |

The `photo` image is optional (`--image photo=group.jpg`). It fills the frame at any
proportion, cropped around its center, and the navy over it follows the texts: at least 80 %
opaque under each of them, which keeps 4.5:1 for the texts and 3:1 for the number over a plain
white photo, and nearly clear over the people. Without it the ground is plain navy with the
beam of the beacon, and Emilia grows into the free space. A photo of people needs their
permission to be published and never goes in the repo.

- **Layout by shape.** Wide formats put the texts on the left, the date and address in a row
  at the bottom and Emilia on the right; the others stack them, with Emilia in the bottom
  right corner. The sizes are the covers', and shrink to the safe zone. With a QR code Emilia
  stands on its card, or beside it when wide. Any other size works too (a test covers
  1200×627).
- **8 seconds.** The beacon turns once a second for the whole video, under the three flashes
  a second of WCAG 2.3.1. The words come in, the number lands at 0.7 s and everything is
  settled at 2.3 s; the still is taken at 4 s. From 7.2 s the texts fade, so the last frame
  matches the first, with the photo and Emilia, and a screen can loop the MP4.

## Blocks

### QR code (`src/blocks/qr.ts`)

Any template draws a QR code with `qrSvg(text, style)`: inline SVG in module units, sharp at
any size and with no file in the brand folder. It uses `qrcode`, as the API's stand codes do,
with the same error correction (Q), so a worn print or a sticker over a corner still scans.

- `style.color` paints the modules, `style.background` the square behind them (transparent
  when left out) and `style.quietZone` sets the light margin in modules (4 by default; a card
  that is already light can use 2).
- `style.shape: "rounded"` joins neighboring modules and rounds only their outer corners,
  with softened corner eyes, as on the 2027 poster; `"square"` is the plain code. Modules
  stay whole squares in both, which is what scanners need.
- `qrTarget(fields)` is the convention for templates: the request's `qr` field, or its `cta`
  web address with `https://` added when it has no scheme. A template that draws a QR code
  lists `qr` among its fields and leaves the code out when this returns null.
- Text from 1 to 300 characters; a template sets a lower maximum when its code is small.

### Text fit (`src/blocks/text-fit.ts`)

A template returns its HTML without a browser, so it measures text with the advances of the
brand fonts (Arvo bold; Inter 400, 600, 700, 800 and 900), kept as a table in the file. `fitSize` gives
the size at which a text fits one line, `fitLines` at which it fits several without cutting a
word, and `wrappedLines` how many it takes. Accents add no width and an unknown character
counts as a full em. Kerning is ignored: Arvo's only narrows, but Inter's widens some pairs by
up to 0.024 of the size, so an Inter text that must end where measured is drawn with
`font-kerning: none`. Any text with a maximum
length needs one of them, or room for its widest letters.

## Running it

Requirements: Node 22, FFmpeg and FFprobe on `PATH` (or `HYPERFRAMES_FFMPEG_PATH`) and a
Chrome that HyperFrames can drive. `pnpm --filter @hackos/render exec hyperframes browser
ensure` downloads one (it needs `unzip` on Linux); `HYPERFRAMES_BROWSER_PATH` points to an
existing one instead. `pnpm --filter @hackos/render exec hyperframes doctor` checks all of it.

```sh
pnpm --filter @hackos/render render \
  --template sample --format story --locale gl --output mp4 \
  --field title="Inscricións abertas" --field subtitle="Do 12 ao 14 de marzo" \
  --out renders/story.mp4

HACKOS_BRAND_DIR=~/hackos-brand/hackudc-2027 pnpm --filter @hackos/render render \
  --template announcement --format screen --locale es --output mp4 \
  --field edition="5ª edición" --field headline="¡Inscripciones abiertas!" \
  --field lead="Demuestra tus habilidades, conecta con empresas, y desafía tus límites." \
  --field place="Facultad Informática (UDC)" --field dates="26 - 28 Febrero 2027" \
  --field people="500 Hackers" --field duration="36 horas" --field infoLabel="Más info en:" \
  --field cta=www.hackudc.com --field stamp="Regístrate ahora" \
  --field organizer="Organiza:" --field partners="Colabora:" --out renders/announcement-screen.mp4

HACKOS_BRAND_DIR=~/hackos-brand/hackudc-2027 pnpm --filter @hackos/render render \
  --template brand-sheet --format screen --locale es --output png --out renders/brand.png
```

A template that takes images lists them in `requiredImages` or `optionalImages`, and the
command gives each with `--image name=path`: a PNG, JPEG or WebP file, checked by its bytes.
The composition gets a copy, and the result records it as `input:<name>` with its SHA-256,
never its path.

```sh
HACKOS_BRAND_DIR=~/hackos-brand/hackudc-2027 pnpm --filter @hackos/render render \
  --template places-left --format story --locale es --output mp4 --image photo=group.jpg \
  --field status="La baliza está encendida" --field before=Quedan --field count=80 \
  --field after=plazas --field dates="26–28 FEB 2027" \
  --field place="A Coruña · 5ª edición · 500 hackers" --field cta=hackudc.com \
  --out renders/places-left-story.mp4
```

It prints the result as JSON on stdout (HyperFrames progress goes to stderr) and exits non-zero with the reason when the request is
invalid (unknown template or field, missing required field, a field longer than the template
allows, wrong extension) or the engine
fails. A relative `--out` is taken from the folder the command was run in. `--timeout`
(seconds, default 300) stops a render that hangs.

## Constraints

- **One Chrome worker per render** and outside files refused: the composition can only
  read what the template wrote into its folder.
- **No network.** Motion is CSS keyframes (seekable by HyperFrames) instead of GSAP from a
  CDN, and telemetry is off (`HYPERFRAMES_NO_TELEMETRY=1`).
- **No files read relative to the code.** Templates return their HTML as a string, and the
  HyperFrames binary is found through package resolution, so the same code runs from `tsx`,
  a bundle or a container (#1258, #1561).
- **Work folder next to the output**, removed afterwards, never the system temp folder:
  renders write many frames and the hosts keep `/tmp` small.

## Not done yet

- The isolated render container, its memory and CPU limits and the ARM64 check of the
  staging host belong to the second milestone, after the question on where it runs.
- The sponsor and information templates come in their own PRs, as
  does a 1.91:1 format for LinkedIn and link previews; `sample` stays as a neutral smoke test.
- A reduced-motion still and a preview with play, pause and scrubbing belong to the lab
  PRs; today the PNG is the still at 4 s.
- On the servers the brand folder will live in hackOS storage, per edition; today it is a
  local folder.
