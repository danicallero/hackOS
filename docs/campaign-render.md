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
| `apps/render/src/templates/` | Templates. Each one returns its whole composition as an HTML string; `brand-sheet` shows the whole library |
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
| `characters/` | `emilia.png`, `emilia-kick.png`, `emilia-wave.png`, `crab.png`, `crab-laptop.png`, `shrimp.png`, `scallop.png` | The organization's design pack |
| `illustrations/` | `lighthouse.svg`, `streetlight.svg`, `seagull-wings-up.svg`, `seagull-wings-down.svg`, `compass-rose.png`, `gallery-1.svg` … `gallery-5.svg` | The organization's design pack |

`HACKOS_BRAND_DIR=… pnpm --filter @hackos/render brand:check` checks that every file
exists at the size the library declares; without the variable it fails, because the art
kept out of git would go unchecked. The render tests check the repo files on every run. Templates reach
the files through `BrandStage`, which copies the ones a composition uses next to its
`index.html` and records the SHA-256 of each in the result. A template that uses art from
the brand folder without `HACKOS_BRAND_DIR` stops with a message naming it.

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
  --template brand-sheet --format screen --locale es --output png --out renders/brand.png
```

It prints the result as JSON on stdout (HyperFrames progress goes to stderr) and exits non-zero with the reason when the request is
invalid (unknown template or field, missing required field, wrong extension) or the engine
fails. A relative `--out` is taken from the folder the command was run in. `--timeout`
(seconds, default 300) stops a render that hangs: HyperFrames gets five seconds to close by
itself, then every process it started (Chrome, FFmpeg) is killed, and only after that is the
work folder removed. On Windows they are all killed at once.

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
- The announcement and sponsor templates come in their own PRs; `sample` is a neutral
  smoke test.
- On the servers the brand folder will live in hackOS storage, per edition; today it is a
  local folder.
