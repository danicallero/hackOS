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
| `apps/render/src/templates/` | Templates. Each one returns its whole composition as an HTML string: `announcement` is the first campaign piece, `brand-sheet` shows the whole library, `sample` is the smoke test |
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
| `illustrations/` | `lighthouse.svg`, `streetlight.svg`, `seagull-wings-up.svg`, `seagull-wings-down.svg`, `compass-rose.png`, `gallery-1.svg` … `gallery-5.svg` | The organization's design pack |

`HACKOS_BRAND_DIR=… pnpm --filter @hackos/render brand:check` checks that every file
exists at the size the library declares; without the variable it fails, because the art
kept out of git would go unchecked. The render tests check the repo files on every run. Templates reach
the files through `BrandStage`, which copies the ones a composition uses next to its
`index.html` and records the SHA-256 of each in the result. A template that uses art from
the brand folder without `HACKOS_BRAND_DIR` stops with a message naming it.

## Templates

### `announcement`

The registration piece (waitlist, registration open, acceptances, last places), drawn like
the 2027 registration poster: the cream lockup on navy with the red edition tag, the
headline in a speech bubble, the key facts with icons, the web address and a ribbon of
running text. Behind it the Marina galleries; in front Emilia on the red streetlight with
the mascots of past editions (Rosalía the scallop, Manuel the octopus, Arsenio the laptop
crab and Castelao the shrimp) and a flying gull.

| Field | Max | Shown as |
|---|---|---|
| `headline` (required) | 60 | Arvo capitals in the bubble; past 24 characters it shrinks, and the longest word always fits on a line |
| `edition` | 24 | Red tag beside the lockup |
| `lead` | 140 | Paragraph under the bubble |
| `place`, `dates`, `people`, `duration` | 48, 40, 32, 32 | Facts with a pin, calendar, people and clock icon |
| `cta` | 40 | Navy pill (a web address, say) |
| `ribbon` | 80 | Text repeated along a tilted band that scrolls |

A field over its maximum is refused before the engine starts, like an unknown one; a
field left out is not drawn. When the text is long, all of it shrinks together (down to
55 %) until it fits its area, so it never runs into the scene; with every field at its
maximum it fits in all six formats. The text is the request's, in its language; the template adds
no copy of its own.

- **Layout per format.** `x-landscape`, `screen` and `square` put the text in a left
  column with the streetlight and Emilia beside it; `instagram-post`, `story` and
  `screen-vertical` put the text over the scene, shrink the streetlight until Emilia stays
  under the text, and the two tall ones set the text 35 % larger. The text always stays
  inside the format's safe zone; only the scenery reaches the edges.
- **8 seconds.** The lockup, bubble, facts and address come in during the first second,
  the cast pops up and Emilia sways; the still is taken at 4 s. From 7.2 s text and cast
  fade out, the ribbon has scrolled exactly one copy of its text and the gull has flapped
  whole cycles, so the last frame matches the first and a screen can loop the MP4.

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
  --field place="Facultad de Informática (UDC)" --field dates="26-28 de febrero de 2027" \
  --field people="500 hackers" --field duration="36 horas" --field cta=hackudc.com \
  --field ribbon="Inscripciones abiertas · Únete ahora" --out renders/announcement-screen.mp4

HACKOS_BRAND_DIR=~/hackos-brand/hackudc-2027 pnpm --filter @hackos/render render \
  --template brand-sheet --format screen --locale es --output png --out renders/brand.png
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
- The sponsor, places-left counter and information templates come in their own PRs, as
  do a QR code, the organizer and partner logos and a 1.91:1 format for LinkedIn and link
  previews; `sample` stays as a neutral smoke test.
- A reduced-motion still and a preview with play, pause and scrubbing belong to the lab
  PRs; today the PNG is the still at 4 s.
- On the servers the brand folder will live in hackOS storage, per edition; today it is a
  local folder.
