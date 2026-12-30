# Campaign rendering

How campaign pieces become PNG and MP4 files (#1420): the templates, the command line and
local lab to work on them, and the worker that renders on the servers. How the API asks it
for files and keeps them is in [campaigns](./campaigns.md#render).

## Pieces

| Where | What |
|---|---|
| `packages/shared/src/campaign-render.ts` | The engine-independent contract: the seven formats with their safe zones, the size of each output, the request schema and the result shape |
| `packages/shared/src/campaign-templates.ts` | What each template takes, `CAMPAIGN_TEMPLATES`: version, fields and their limits, images and what it reveals. The API checks a piece with it, without Chrome, HyperFrames or the templates' HTML |
| `packages/shared/src/campaign-design.ts` | The layers of a piece laid out by hand and where each one goes in every format, for the API, the editor and the template `design` |
| `packages/shared/src/campaign-formats.ts` | The size and safe zone of each format |
| `apps/render/src/engine.ts` | `RenderEngine`, the only thing the rest of hackOS knows about an engine |
| `apps/render/src/hyperframes.ts` | The HyperFrames adapter (pinned `hyperframes` package, run as a child process) |
| `packages/shared/src/campaign-template-brand.ts` | Which slots of the edition's brand each template draws, by format, fields and images |
| `apps/render/src/brand/` | The brand library and the stage that copies its files into a composition |
| `apps/render/src/blocks/` | What any template can use: `qr.ts`, a QR code generated from the request, `text-fit.ts`, which measures text and shrinks it to its block, `poster.ts`, the parts of the 2027 poster every piece repeats, and `scene.ts`, the canvas, measured texts and flying gulls of the activity and countdown pieces, and `stage.ts`, the same for the sponsors, notice and winners pieces |
| `apps/render/src/templates/` | Templates. Each one returns its whole composition as an HTML string: `announcement`, `sponsor`, `sponsors`, `information`, `activity`, `countdown`, `meal`, `notice`, `winners` and `places-left` are the campaign pieces, `design` draws what somebody lays out by hand, `brand-sheet` shows the whole library, `sample` is the smoke test |
| `apps/render/src/input-image.ts` | Images that come with a request (a photo, a sponsor logo): checks their type by their bytes and reads their size |
| `apps/render/src/cli.ts` | The command line |
| `apps/render/src/batch.ts` | `exportBatch`, several pieces in one run; `batch-cli.ts` is its command line |
| `apps/render/src/lab/` | The template lab: a local server and its page; `lab.ts` is its command line |
| `apps/render/src/worker/` | The render worker, a service that renders one piece per request; `worker.ts` starts it and `apps/render/Dockerfile` is its image |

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
| `link-preview` | 1200×627 (1.91:1) | 48 on every side: clear of rounded corners and of X's 2:1 trim |

`link-preview` is the image of a shared link (Open Graph) and of a LinkedIn post. An MP4 only
takes even sides, so its video is 1200×628 (`campaignOutputFormat`), and the result says so.
It is the shortest format: the templates' canvas is never scaled under `LEAST_SCALE`, so
there is less room in it and no word goes under 20 px.

Templates lay out each format on their own; nothing crops one image into the others.

## Brand library

`apps/render/src/brand/hackudc-2027.ts` lists the HackUDC 2027 typefaces, and the logos, characters
and illustrations, each with a width and a height so a template keeps its proportions. The art is
not AGPL ([BRANDING.md](../../BRANDING.md)), so the library only points at what the repo already ships
(Arvo, the mark, the standing Emilia); Inter comes from `@fontsource/inter`. The rest are the slots
of the [edition's brand](./brand.md):

- **On the servers** each edition uploads its files in its event settings, and the API sends the
  ones a piece uses with the piece. Which ones is in `campaignBrandSlots`
  (`packages/shared/src/campaign-template-brand.ts`): a template that starts drawing another slot
  adds it there, and `apps/render/test/brand-slots.test.ts` compares what each template says with
  what it draws. A piece that uses a slot the edition has empty is refused with the names of what
  is missing; nothing takes its place.
- **In the command line and the lab** `--brand <folder>` takes them from a folder outside git,
  matched by file name as the Brand section does when many are uploaded. Without it, a template
  that uses a slot stops with a message naming it.

The files of HackUDC 2027 come from:

| Folder | Files | Source |
|---|---|---|
| `logos/` | `hackudc-2027-{horizontal,compact,vertical}-{navy,cream,blue,red,black}.svg`, unchanged | The official pack, https://hackudc.com/brand/hackudc-2027-logos.zip |
| `characters/` | `emilia.png`, `emilia-kick.png`, `emilia-wave.png`, `crab.png`, `crab-laptop.png`, `shrimp.png`, `scallop.png`, `octopus.png`, each trimmed to the drawing | The organization's design pack; `octopus.png` is Manuel from hackudc.com |
| `characters/` | `emilia-beacon-1.png` … `emilia-beacon-9.png`: Emilia with the lit V16 beacon, one turn of the light from its darkest drawing, 560 × 760 each and not trimmed | Frames 10, 11 and 3 to 9 of the "few places left" notice of hackudc.com |
| `illustrations/` | `cloud.png`, `lighthouse.svg`, `streetlight.svg`, `seagull-wings-up.svg`, `seagull-wings-down.svg`, `compass-rose.png`, `gallery-1.svg` … `gallery-5.svg` | The organization's design pack |
| `partners/` | `gpul.svg`, `mlh-trust-badge-2027.svg` | hackudc.com (`src/assets/stickers/gpul.svg`, `src/assets/brand/mlh-trust-badge-2027-white.svg`) |
| `partners/` | `gpul-cream.svg` | The mark on the laptop of the share images of hackudc.com |

`pnpm --filter @hackos/render brand:check --brand <folder>` checks that a folder has a file for
every slot, with its proportions. The render tests check the repo files on every run. Templates
reach the files through `BrandStage`, which copies the ones a composition uses next to its
`index.html` and records the SHA-256 of each in the result, as `brand:<slot>` for an edition's.

Typefaces are the exception to that rule: an edition without its own draws with Arvo and Inter.
With its own, `brand/own-fonts.ts` reads the widths of its letters from the files, and the templates
fit their texts with them (`measuredWith`); kerning is off in those pieces because the widths do not
count it. The CSS keeps the names Arvo and Inter, and gives the new font the ascent and descent of
the one it replaces, so the letters stand on the same line. In a brand folder their names are
`title-font`, `text-regular`, `text-semibold`, `text-bold`, `text-extrabold` and `text-black`.

Colors come from the edition too. A template writes `shade("red")`, never a hex value, for a color
that follows one of the brand's five; `packages/shared/src/brand-colors.ts` lists the shades and how
each is made. The color of a thing, such as the metal of a medal, stays in its template. The
command line and the lab draw with the defaults.

Drawings made for hackOS itself, in the look of the poster, are not brand art: they live in
`apps/render/art/` and the library names them with `repo(…)`.

## Templates

A template is two files: its entry in `CAMPAIGN_TEMPLATES` says what it takes, and
`apps/render/src/templates/<id>.ts` spreads that entry and adds how it draws it. TypeScript
fails if either is missing. **Raise `version` in the entry whenever the output changes**: a
piece saved for the previous one is not rendered until someone looks at it and saves it again.

### `design`

Draws the [design](./campaigns/designs.md) of a piece laid out by hand, over a flat color or one of the two
skies. It has no fields of its own: each text and image layer takes its content by its id.

- **Every layer is an element with `data-design-layer`**, its id. The editor shows this same page and moves those
  elements, so what is seen there is what the file has. Keep the attribute, and keep the box of the layer
  on that element. It cannot be called `data-layer`: HyperFrames refuses to make a video with that one.
- **A text** starts at its size and shrinks to its box. One without words, or an image that is not chosen,
  is left out.
- **9 seconds**, with the still at 7 s. The flat Emilias make their gesture; a layer of any other kind only
  comes in and leaves.

### `announcement`

The registration piece, a copy of the 2027 registration poster @gpul_ published
(`cartel-registro-16x9.svg`): the cream lockup on navy with the red edition tag, the
headline in a speech bubble with its sparks, the facts with icons, the QR code with the
shrimp on its card, Emilia on the red streetlight, the web address with its round stamp,
the organizer and collaborator row and the MLH 2027 badge. It uses the
poster's own ink, `#141244`, on the hazy sky of the 2027 posts. One template covers every registration state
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
| `organizer`, `partners` | 16, 16 | The labels over GPUL and over the collaborators |

A field over its maximum is refused before the engine starts, like an unknown one; a field
left out is not drawn. The text is the request's, in its language; the template adds no
copy of its own. `link-preview` draws `headline`, `edition` and the four facts; the other
fields are accepted and not drawn there.

- **Link preview.** `link-preview` is not the poster: it copies the 2027 share images of
  hackudc.com (`og-es`, `og-es-fechas`) with the navy lockup and its tag over the galleries,
  the headline in Arvo on one line or two, whichever is larger, and a navy ribbon with the date
  and the other facts under it, on one row or two. Without a date the next fact leads the
  ribbon; without facts there is no ribbon and the galleries show whole. It leaves out `lead`,
  `infoLabel`, `cta`, `qr`, `stamp`, `organizer` and `partners`: the reader is already on the
  link, the app prints its title and domain beside the image, and that text would be too
  small to read. GPUL shows on the crab's laptop and MLH on its badge.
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
- **Collaborators (#2207).** Up to 12 logos, the images `collaborator1` to
  `collaborator12` in that order. `logoRow` (`src/blocks/logo-row.ts`) keeps their proportions and
  gives them about the same surface, on one row or two, whichever draws the smallest larger. A JPEG has no
  transparency, so it is multiplied with the card and its white background does not show. Without
  any, GPUL has a card of its size that the streetlight stands on. They are not in the form of a piece: the API takes them
  from the companies of the edition ([campaigns](./campaigns.md#logos-of-companies-2207)).
- **QR code.** Generated, not shipped as art: see the QR block below.
- **8 seconds.** The lockup, bubble, facts, QR and address come in during the first second,
  the shrimp perches, the stamp spins in and Emilia sways; the still is taken at 4 s. From
  7.2 s everything fades, so the last frame matches the first and a screen can loop the MP4.

### `sponsor`

The welcome of one sponsor: the structure of the 2026 posts (a gold folder holding the logo,
the package as a code tag, a big welcome) in the look of the 2027 poster. The folder's cover
carries the sponsor's name and its tab the package; the logo is on a sheet that comes out of
it. The octopus, the crab with the laptop and the scallop are the cast, with A Coruña's
galleries behind. It takes one image, `logo` (required), uploaded or
[of a company](./campaigns.md#logos-of-companies-2207).

| Field | Max | Shown as |
|---|---|---|
| `headline` (required) | 40 | The welcome in the speech bubble, as in `announcement` |
| `sponsor` (required) | 40 | The name on the cover, in one line or two |
| `package` | 12 | The code tag on the tab; `root`, `<root>` and `</root>` are the same. The tab is red for `root`, navy for `admin`, sky for `user` and cream for `collab`; any other name gets the red one, and without it the tab is plain |
| `lead` | 140 | A short paragraph, shrunk to its box; without it the folder and the crab take its height |
| `edition` | 14 | Red tag beside the lockup |
| `logoSurface` | | `light` (white, the default) or `dark` (navy): the sheet behind the logo |

- **No link.** The piece welcomes someone; it has no address and no QR code.
- **The logo.** Any proportion: it is drawn whole, as large as the sheet allows with 36 units
  clear on every side, above the tab or, when that makes it larger, down to the cover beside
  it. White, so a logo saved on a white box shows no box; a light logo without a
  background needs `logoSurface=dark`, which the template cannot find out by itself. Give it
  cropped to the drawing, since empty margins make it look smaller, and at least 1000 px on
  its long side.
- **Layout per shape.** Wide formats put the text on the left and the folder as tall as the
  frame on the right, with the crab under the text; the others put the folder across the whole
  piece, with the text under it and the octopus saying the welcome. The choice
  depends on the aspect ratio and the safe zone, not on the format's name. No text goes under
  20 px in the seven formats, even at its maximum length.
- **8 seconds.** The first frame is the closed folder with the name and the package. It opens,
  the logo comes out and the rest arrives by 2.2 s; the still is taken at 4 s. From 6.8 s
  everything goes back and the folder closes, so the last frame is the first.

### `sponsors`

Thanks to every sponsor at once (H50): the logos fill the piece, one white card each and all the
same size, in the look of the 2027 poster. Emilia stands on the address card,
or on the frame when there is none. It takes from two to twelve images, `logo1` to `logo12`: the
first two are required and they are drawn by their number, so the order of the sponsors is the
one of the form. Without any uploaded, they are the logos of [the sponsors of the
edition](./campaigns.md#logos-of-companies-2207).

| Field | Max | Shown as |
|---|---|---|
| `headline` (required) | 40 | The thanks, in Arvo capitals as large as their place allows |
| `lead` | 100 | A short paragraph, shrunk to its box |
| `edition` | 14 | Red tag beside the lockup |
| `infoLabel`, `cta` | 24, 24 | The address card, as wide as its words |
| `logoSurface` | | `light` (white, the default) or `dark` (navy): every card at once |

- **The grid.** As many columns as make the logos largest for their number and the format; a
  last row that is not full goes centered.
- **The logos.** Whole and in their proportions, with about the same surface whatever their
  shape, so a square one does not look bigger than a long one. Give them cropped to the
  drawing, as in `sponsor`.
- **8 seconds.** The logos come in one after another by 2.6 s; the still is taken at 4 s and
  everything has left by 7.4 s, so the last frame is the first.

### `information`

An informative post with 2 to 6 short numbered points: the mentors, the prizes, how to get
there, where people come from. The points are the windows of one of A Coruña's galleries, drawn
with the edition's own art, and a drawing stands on the cornice. It takes one optional image, `photo` (a group photo, a map).

| Field | Max | Shown as |
|---|---|---|
| `headline` (required) | 40 | Arvo capitals, as large as their place allows |
| `item1`, `item2` (required), `item3` … `item6` | 28 | The heading of each point |
| `item1Detail` … `item6Detail` | 50 | A line under the heading |
| `item1Figure` … `item6Figure` | 7 | A big red figure: a prize, a percentage |
| `lead` | 100 | A short introduction |
| `illustration` | | `lighthouse` (the default), `compass`, `crab`, `shrimp`, `seagull` or `bus` (`apps/render/art/bus.png`, for how to get there) |
| `edition` | 14 | Red tag beside the lockup |
| `infoLabel`, `cta` | 24, 24 | The address card, as wide as its words |
| `qr` | 80 | What the QR code opens; without it, the web address. With neither there is no code. The shorter, the better it scans |

- **Points.** Numbered in the order they come, without gaps: with `item4` left out, `item5` is
  number 4. A point with only a detail or a figure is drawn too.
- **The layout follows the text.** The piece is tried from its roomiest arrangement to its
  densest, and the first one whose points read comfortably is used; if none does, the one with
  the largest text. Between them change the size of the poster's parts, the height of the
  drawings, the gallery's carved fans and balustrade, one or two columns, and the figure beside
  the text or over it. A short list gives its spare height to the drawings. No text goes under
  20 px in the seven formats with six points at their maximum length. When the points of a
  `link-preview` would be smaller, it gives up the drawing over the gallery, and when that is
  not enough, the details of the points that have a heading.
- **Layout per shape.** Wide formats put the text on the left and the gallery on the right;
  near-square ones put the drawings beside the headline; taller ones, under it.
- **The photo** is shown whole, in its proportions; one more extreme than 2:1 or 7:10 gets a mat.
  With a photo the drawing is only added when the request names one.
- **10 seconds**, two more than the others, because there is more to read. The gallery is there
  from the first frame with its windows unlit; they light up one by one by 2.6 s and the still is
  taken at 5 s. From 8.8 s everything goes back, so the last frame is the first.

### `activity`

One activity of the event (a talk, a workshop, a tournament, dinner) as a ticket in the look of
the 2027 poster. The navy stub says when and where, with the time as the largest text of the
piece; the rest of the ticket says what it is and who gives it. A laptop stands by the ticket,
a gull flies by and A Coruña's galleries are behind. It takes one optional image, `photo`.

| Field | Max | Shown as |
|---|---|---|
| `title` (required) | 60 | What it is, in Arvo, on as many lines as make it largest |
| `day` (required) | 18 | «Sábado 27», in capitals on one line |
| `time` (required) | 13 | «17:30», or «19:00 - 20:00» on one line or two |
| `place` (required) | 32 | The room, with the map icon, on up to two lines |
| `kind` | 20 | The pill over the title: talk, workshop, tournament |
| `speaker`, `role` | 36, 48 | The person and what they do; either one shows without the other |
| `lead` | 110 | A short paragraph under the ticket |
| `edition` | 14 | Red tag beside the lockup |
| `infoLabel`, `cta` | 24, 24 | The address card, as wide as its words |

- **Photo.** Drawn in a circle and cropped to its center, so a portrait with the face in the
  middle works best. Without one, the row of the person is as tall as their words and the title
  takes the rest. Without `speaker`, `role` and `photo`, the octopus and the scallop take
  that place on the ticket.
- **Layout per shape.** Wide formats lay the ticket down across the piece, with the laptop
  between the words and the address under it. Near-square ones lay it down too, with the laptop
  on top; taller ones stand it up with the stub on top and have no room for the laptop.
- **8 seconds.** The stub is on screen from the first frame to the last. The ticket comes out
  of it, the rest arrives by 2.2 s and the still is taken at 4 s. From 6.9 s everything goes
  back into the stub, so the last frame is the first.

### `countdown`

How much is left until something, on a tear-off calendar that two gulls carry over the sea
beside the Tower of Hercules, with the date in large letters. It is not the
places-left counter: that one is a dark photo with an amber number, this one a light scene
with a red number on paper.

| Field | Max | Shown as |
|---|---|---|
| `number` (required) | | A whole number from 1 to 999 |
| `after` (required) | 16 | The unit under the number: «días», «horas», «days to go» |
| `before` | 16 | The words over the number: «Faltan», «Falta»; without them the calendar's strip is thinner |
| `date`, `place` | 28, 36 | The date in Arvo and the place under it; either one shows without the other |
| `edition` | 14 | Red tag by the lockup |
| `infoLabel`, `cta` | 24, 24 | The address card, as wide as its words |

- **The number is the request's.** The template never reads the clock: the same request must
  give the same file on any day, so whoever asks for the piece works out what is left. The words
  around it are fields because their order and number change with the language: «Faltan 3
  días», «Falta 1 día», «3 days to go».
- **Layout per shape.** Wide formats go calendar, words, lighthouse from left to right; the
  others put the calendar over the words, with the lighthouse along the right side.
- **10 seconds.** The gulls bring the calendar in with the number plus two, tear off that page
  and the next, and it lands on the real number at 3.3 s. The words around the number come with
  that last page, so no wrong count is ever written out in full. The still is taken at 5 s. From
  9.2 s the gulls take the calendar away, so the last frame is the first; the date
  and the address are on screen the whole time.

### `meal`

What there is to eat, when and where: one to three dishes, each drawn over its name.

| Field | Max | Shown as |
|---|---|---|
| `headline` (required) | 32 | «¡A comer!», «Hora de cenar» |
| `day`, `time` (required) | 18, 13 | On the navy card, with the time as its largest text |
| `place` | 32 | On the same card, with the map icon |
| `dish1` (required), `dish2`, `dish3` | 32 each | The name of each dish, all at one size |
| `dish1Drawing`, `dish2Drawing`, `dish3Drawing` | | `burger`, `tortilla` or `churros`; a dish without one shows its name alone |
| `edition` | 14 | Red tag beside the lockup |

- **Layout per shape.** Wide and near-square formats stand the dishes on one table with their
  names written on it. Taller ones give each dish a white shelf with its name on it, with the drawing on alternate sides;
  a single dish keeps the table and takes the whole width.
- **8 seconds.** The day, the time and the place are on screen the whole time. The dishes are
  served one by one by 2 s and the still is taken at 4 s. From 7 s they are taken away, so the
  last frame is the first.

### `notice`

An operational notice during the event (H50): a room change, the wifi down, dinner served.
The words fill a panel the size of the screen so it can be read from across a room, and the
character under it says them.

| Field | Max | Shown as |
|---|---|---|
| `headline` (required) | 48 | Arvo capitals, as large as the panel allows |
| `level` (required) | | `info`, `change` or `urgent` |
| `label` | 24 | A short word beside the sign, such as «Urgente» |
| `detail` | 100 | One sentence under the headline |
| `place`, `time` | 32, 24 | A card each, with a pin and a clock, as wide as its words |
| `infoLabel`, `cta`, `qr` | 24, 24, 120 | The address card and the QR code, as in `announcement` |

- **Levels.** Each has its own color, sign and character: a cream panel, a round «i» and
  Emilia for `info`; yellow, a diamond with two arrows and Emilia on one leg for `change`;
  red, a warning triangle, a striped tape and the crab with its claws up for `urgent`. The
  shape says the level without the color.
- **Motion.** The words are there from the first frame to the last, so a screen never shows
  an empty notice; only the sign and the character move. No cycle is shorter than a second
  and nothing blinks, below the three flashes a second that can trigger a seizure.
- **Layout per shape.** Facts, character and QR code go in a row under the panel, the facts
  side by side in wide formats and one over the other in the rest. The character stands on the
  red streetlight and the panel's tail ends just over its head.

### `winners`

One prize and the project that won it (H60). It takes one optional image, `project`, shown whole;
without it a trophy drawn for the piece (`apps/render/art/trophy.png`) takes its place. The medal
is on the corner of either.

| Field | Max | Shown as |
|---|---|---|
| `prize` (required) | 40 | The prize or category, on its card |
| `project` (required) | 40 | The project, on the ribbon |
| `position` | | `1`, `2` or `3`: the number on a gold, silver or bronze medal; a star without it |
| `team` | 40 | The team's name, over the members' names on the same card; either one shows without the other |
| `members` | 120 | The members' names, written as they should read; see below |
| `sponsorLabel`, `sponsor` | 20, 32 | Who gives the prize, such as «Premio de Nimbora» |
| `edition` | 14 | Red tag beside the lockup |

It **reveals a result**, so it needs `--confirm-public winners`, and `members` needs
`--confirm-public member-names` too (next section). The prize comes in first, then the
project and the medal, then who made it; from 7.2 s the words leave, while the rays, the
confetti and the trophy close their own cycles, so a screen can loop it.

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
  stands on its card, or beside it when wide.
- **8 seconds.** The beacon turns once a second for the whole video, under the three flashes
  a second of WCAG 2.3.1. The words come in, the number lands at 0.7 s and everything is
  settled at 2.3 s; the still is taken at 4 s. From 7.2 s the texts fade, so the last frame
  matches the first, with the photo and Emilia, and a screen can loop the MP4.

### `call`

A call for people, such as mentors, volunteers or sponsors, or any news that three facts back
up, in the look of the waitlist posts of 2027: no frame and no cards, the navy logo straight on
the sky with Emilia on its edition tag, few words set large and the white galleries.
`announcement` is the registration poster, with its QR code and its collaborators.

| Field | Max | Shown as |
|---|---|---|
| `headline` (required) | 40 | Arvo in sentence case, on up to three lines |
| `lead` | 100 | A short paragraph under it |
| `fact1`, `fact2`, `fact3` | 8 | The three facts in a row, all at one size: «500+», «36h» |
| `fact1Label`, `fact2Label`, `fact3Label` | 20 | Small capitals under each; either one shows without the other |
| `edition` | 14 | Red pointed tag over the end of the logo |
| `infoLabel`, `cta` | 24, 24 | The address card, as wide as its words |

- **Layout per shape.** Wide formats put the words on the left and a tall building on the right,
  with Emilia on its cornice. The others center everything over the galleries, which show as
  whole as the words let them.
- **8 seconds**, with the still at 4 s. The last frame is the first, the empty sky.

### `greeting`

A greeting for a date or a moment of the edition, with one flat Emilia as large as the piece
allows, cut out with a light edge. `drawing` chooses her and the scene around her:

| `drawing` | Scene |
|---|---|
| `newYear` (the default) | Night with fireworks and confetti; she eats the New Year grapes |
| `party` | Night with confetti |
| `gift` | Red with snow |
| `favourite` | Yellow with confetti: a thank you |
| `hello`, `goodbye`, `ship` | The daytime sky |

The other fields are `headline` (required, 40), `lead` (100) and `edition` (14). Confetti and
fireworks never go over the words. Wide formats put the words on the left. It takes 9 seconds, with the
still at 5.5 s, once her gesture has ended.

### `mosaic`

A wall of flat Emilias on tiles of the brand's colors with the logo in the middle, for a cover, a
teaser or the screen of an empty room. Its only field is `headline` (40, optional), on a red tile
that crosses the wall. No two tiles that touch have the same color. The tiles go to the edges of the
piece; the logo and the headline stay in the safe zone. In its 10 seconds each Emilia makes her
gesture once and nothing leaves, so a screen never goes blank.

### `statistics`

Two to eight quantities compared with bars, such as where people come from. `information` is for
points that are read, each with a figure that is not compared.

| Field | Max | Shown as |
|---|---|---|
| `headline` (required) | 40 | The question or the subject, beside the Emilia with the chart |
| `bar1`, `bar2` (required), `bar3` … `bar8` | 28 | What each bar counts |
| `bar1Value`, `bar2Value` (required), `bar3Value` … `bar8Value` | 1 to 99999 | A whole number, written with the language's separators |
| `unit` | 4 | After every value: «%», «€» |
| `lead` | 100 | Where the data comes from, or what it counts |
| `edition` | 14 | Red pointed tag over the end of the logo |

- **The bars start at zero and keep the proportion of the values**, in the order of the form. The
  largest is red. A bar with a name and no value shows only its name, so what is missing is seen.
- **Labels** go beside the bars, or over them when that sets them larger.
- **9 seconds**, with the still at 5.5 s. The bars grow one after another by 3 s.

## What a piece reveals

No campaign or screen may show the public a winner before its publication (H60), or a member's name
that person chose not to show (H18). A template declares it in the contract: `reveals` for
what it always tells, `fieldReveals` for what one field tells. The render refuses the piece,
before the engine starts, unless the request states each of those facts: in `confirmedPublic`
that it is already public, or in `notPublicYet` that it is not and the caller keeps the file to
itself until then. `notPublicYet` only takes `winners`: a name nobody may show is never drawn.
The result keeps the request, so the statement stays with the file. One about something the
piece does not show, or the two at once, are refused too.

**This is a statement, not a check.** The render command has no database and cannot know
whether it is true. The API that asks for renders does not take either from the
browser: it fills them in after looking these up
([campaigns](./campaigns.md#results-and-names-h60-h18)):

| Fact | What makes it true | Where that lives today |
|---|---|---|
| `winners` | The challenge's `winners_published_at` has passed, its visibility allows it and the gallery audience includes the public | `visibleWinnerRows` in `apps/api/src/modules/projects/winner-publication.ts`, read as an anonymous visitor |
| `member-names` | Each member is active and has a public profile they agreed to (`directory_visible` with `consented_at`); the surname also needs `show_surname` | `NAME_SHARED_SQL` and `SURNAME_SHARED_SQL` in `apps/api/src/lib/shared-identity.ts` |

It looks again before the render and before giving the file out, and a delivery must do it
too, because a person can withdraw their name in between and a result can still be hidden. Free text is outside this guard: a winner typed
into a `notice`, a person's name used as `team` or a face in the project's photo is for
whoever approves the piece to catch.

## Blocks

### Poster parts (`src/blocks/poster.ts`)

The poster's colors, the lockup with its edition tag, the speech bubble, the QR card and the
address card, with their CSS, so every 2027 piece draws them alike. `LEAST_SCALE` and
`legible` keep small text readable in the short formats.

`OPEN_SKY` and `GALLERIES_OPACITY` are the sky and the strength of the galleries behind the 2027
pieces, so they all change together.

### Open air (`src/blocks/open-air.ts`)

What `call`, `greeting` and `statistics` share: the logo without a card and its pointed tag
(`masthead`), the white galleries cut by the bottom edge, and `stacked`, which spreads blocks over
a height.

### Flat Emilias (`src/blocks/flat-emilia.ts`)

The drawings of the empty states (`packages/shared/src/mascot-art.ts`) as inline SVG in the
colors of a `FlatTone`, and `flatMotionCss`, which writes the gestures of `mascot-motion.ts` as CSS
the engine can seek. They come from the repo, so they take no slot of the brand. **A change to one
of those drawings or gestures changes `greeting`, `mosaic` or `statistics`: raise their
`version`.** `gesturesEnd` says when the last gesture is over, which has to be before the piece
ends.

### Motion (`src/blocks/motion.ts`)

The entrances and the exit that the pieces share.

### Scene (`src/blocks/scene.ts`)

What `activity`, `countdown` and `meal` share around those parts: `canvasAt` scales a canvas in design
units to a format and gives its safe zone in those units, `fitText` measures a text to a box
(width, height and lines), `flyingGull` alternates the two drawings of the gull so it flaps, and
`sceneDocument` writes the composition.

### Stage (`src/blocks/stage.ts`)

The canvas scaled to the format's safe zone, its arrangement by shape (wide, near-square or
tall), the galleries, a character in its box, `fitBox` for a text that wraps in a box, and
the page HyperFrames plays.

### QR code (`src/blocks/qr.ts`)

Any template draws a QR code with `qrSvg(text, style)`: inline SVG in module units, sharp at
any size and with no file of the brand. It uses `qrcode`, as the API's stand codes do,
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
brand fonts (Arvo bold; Inter 400, 600 and 700), kept as a table in the file. `fitSize` gives
the size at which a text fits one line, `fitLines` at which it fits several without cutting a
word, and `wrappedLines` how many it takes. Accents add no width, kerning is ignored and an
unknown character counts as a full em, so a measure is never short. Any text with a maximum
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

pnpm --filter @hackos/render render --brand ~/hackos-brand/hackudc-2027 \
  --template announcement --format screen --locale es --output mp4 \
  --field edition="5ª edición" --field headline="¡Inscripciones abiertas!" \
  --field lead="Demuestra tus habilidades, conecta con empresas, y desafía tus límites." \
  --field place="Facultad Informática (UDC)" --field dates="26 - 28 Febrero 2027" \
  --field people="500 Hackers" --field duration="36 horas" --field infoLabel="Más info en:" \
  --field cta=www.hackudc.com --field stamp="Regístrate ahora" \
  --field organizer="Organiza:" --field partners="Colabora:" --out renders/announcement-screen.mp4

pnpm --filter @hackos/render render --brand ~/hackos-brand/hackudc-2027 \
  --template sponsor --format instagram-post --locale es --output png \
  --image logo=nimbora.png --field headline="¡Bienvenido, patrocinador!" \
  --field sponsor=Nimbora --field package=admin --field edition="5ª edición" \
  --field lead="Nimbora se une a HackUDC 2027 con un reto y un stand para conocerte." \
  --out renders/nimbora.png

pnpm --filter @hackos/render render --brand ~/hackos-brand/hackudc-2027 \
  --template activity --format screen --locale es --output mp4 --image photo=ana.png \
  --field title="Contenedores desde cero" --field kind=Taller --field day="Sábado 27" \
  --field time=17:30 --field place="Laboratorio 1.2" --field speaker="Ana Ferreiro" \
  --field role="Ingeniera de plataforma, Nimbora" --field cta=www.hackudc.com \
  --out renders/activity-screen.mp4

pnpm --filter @hackos/render render --brand ~/hackos-brand/hackudc-2027 \
  --template countdown --format story --locale es --output mp4 --field before=Faltan \
  --field number=3 --field after=días \
  --field date="26 - 28 febrero 2027" --field cta=www.hackudc.com --out renders/countdown.mp4

pnpm --filter @hackos/render render --brand ~/hackos-brand/hackudc-2027 \
  --template notice --format screen --locale gl --output mp4 --field level=change \
  --field headline="O obradoiro de Rust cambia de aula" --field label="Cambio de aula" \
  --field place="Aula 2.1" --field time=17:30 --out renders/notice.mp4

pnpm --filter @hackos/render render --brand ~/hackos-brand/hackudc-2027 \
  --template winners --format story --locale es --output png --confirm-public winners \
  --field prize="Premio del público" --field project=Marea --field position=1 \
  --field team="Os Percebes" --image project=marea.png --out renders/winners.png

pnpm --filter @hackos/render render --brand ~/hackos-brand/hackudc-2027 \
  --template meal --format story --locale es --output png --field headline="¡A comer!" \
  --field day="Sábado 27" --field time=14:00 --field place=Cafetería \
  --field dish1=Hamburguesa --field dish1Drawing=burger \
  --field dish2=Tortilla --field dish2Drawing=tortilla --out renders/meal.png

pnpm --filter @hackos/render render --brand ~/hackos-brand/hackudc-2027 \
  --template information --format instagram-post --locale es --output png \
  --image photo=map.png --field illustration=compass --field headline="¿Cómo llegar?" \
  --field item1="En bus urbano" --field item1Detail="Parada Facultades" \
  --field item2="En coche" --field item2Detail="Aparcamiento gratuito en el campus" \
  --field infoLabel="Más info en:" --field cta=www.hackudc.com --out renders/travel.png

pnpm --filter @hackos/render render --brand ~/hackos-brand/hackudc-2027 \
  --template greeting --format square --locale es --output mp4 --field drawing=newYear \
  --field headline="¡Feliz 2027!" --field lead="Nos vemos en febrero." --out renders/new-year.mp4

pnpm --filter @hackos/render render --brand ~/hackos-brand/hackudc-2027 \
  --template brand-sheet --format screen --locale es --output png --out renders/brand.png

pnpm --filter @hackos/render render --brand ~/hackos-brand/hackudc-2027 \
  --template places-left --format story --locale es --output mp4 --image photo=group.jpg \
  --field status="La baliza está encendida" --field before=Quedan --field count=80 \
  --field after=plazas --field dates="26-28 FEB 2027" \
  --field place="A Coruña, 5ª edición, 500 hackers" --field cta=hackudc.com \
  --out renders/places-left-story.mp4
```

A template that takes images lists them in `requiredImages` or `optionalImages`, and the
command gives each with `--image name=path`: a PNG, JPEG or WebP file, checked by its bytes.
The composition gets a copy, and the result records it as `input:<name>` with its SHA-256,
never its path.

It prints the result as JSON on stdout (HyperFrames progress goes to stderr) and exits non-zero with the reason when the request is
invalid (unknown template or field, missing required field, a field longer than the template
allows, outside its set values or breaking its rule, a reveal nobody confirmed, wrong extension) or the engine
fails. A relative `--out` is taken from the folder the command was run in. `--timeout`
(seconds, default 300) stops a render that hangs: HyperFrames gets five seconds to close by
itself, then every process it started (Chrome, FFmpeg) is killed, and only after that is the
work folder removed. On Windows they are all killed at once.

## Exporting a batch

`batch` renders a list of pieces, each in the formats and outputs it asks for, into one
folder:

```sh
pnpm --silent --filter @hackos/render batch --request launch.json --out renders/launch
```

```json
{
  "pieces": [
    {
      "template": "sample",
      "name": "open",
      "locale": "gl",
      "fields": { "title": "Inscricións abertas" },
      "formats": "all",
      "outputs": ["png"]
    },
    {
      "template": "sample",
      "name": "open-video",
      "locale": "es",
      "fields": { "title": "Inscripciones abiertas" },
      "formats": ["story", "screen"],
      "outputs": ["mp4"]
    }
  ]
}
```

A piece is a render request with `formats` (a list, or `"all"` for the seven) and `outputs`
in place of one format and one output. Two keys are optional: `name`, which starts the file
names and is the template's id when left out, and `images`, the path of each image the
template takes, from the folder of the JSON file. A batch takes up to 50 pieces.

- **File names** are `<name>-<locale>-<format>.<png|mp4>`, only lower case letters, digits
  and dashes. Two pieces that would write the same file are refused.
- **Everything is checked first**: the request, the fields of each template and the brand
  files it uses. All the problems come out together, and nothing is written.
- **Progress** goes to stderr, a line per change: files finished and total, the file, the
  percentage of a video as HyperFrames reports it, and the time spent on that file.
- **Failures** do not stop the rest. A render that breaks is tried once more; one that uses
  up its `--timeout` (seconds for each file, default 300) is not. A finished file is moved
  into place whole, so a failure leaves nothing new under that name. A file from an earlier
  run stays there: the manifest says which ones belong to this run.
- **`manifest.json`**, beside the files and on stdout, has an entry for each file asked
  for, in order: `rendered` with the same result as the single command (request, template
  and engine versions, brand files, size, bytes, SHA-256), `failed` with the reason, or
  `canceled`. The exit code is 0 only when every file was rendered.
- **Ctrl+C**, SIGTERM and SIGHUP stop the renders in course with all their processes, start
  no more, and still write the manifest.
- **`--concurrency`** goes from 1 (default) to 3. On 5 threads of a laptop, three videos
  of 4 s took 55 s and 1.0 GB one by one, and 35 s and 1.8 GB at the same time.
  HyperFrames keeps one video at a time per user account by itself; above 1 the batch turns
  that queue off, because waiting in it would use up the timeout.

`exportBatch(request, options)` does the same from code: it takes the engine, an
`AbortSignal` and an `onEvent` callback, and returns the manifest.

## Template lab

A page to design a template or fill one in, and see the piece change while typing:

```sh
pnpm --filter @hackos/render lab --brand ~/hackos-brand/hackudc-2027
```

It prints its address, http://127.0.0.1:4180/ (`--port` changes it), and needs neither FFmpeg
nor HyperFrames' own Chrome until something is exported: the browser it is opened in draws the
piece. Restart it after changing the code of a template.

- **The form** comes from what each template declares: its fields with their maximum or their
  set values, its images and what it reveals. A template added to `TEMPLATES` appears by itself.
  `sampleFields` holds the made-up values it opens with; without them, each required field
  gets its first set value or its own name. An image a template needs starts as a gray card
  with its name.
- **The preview** is what `composePiece` returns, the same function a render calls, in a frame
  of the format's real size scaled to fit. The page holds every animation at one moment
  and sets `text-rendering: geometricPrecision`, as HyperFrames does. With the same Chromium,
  the preview at 100% and the PNG differ in the rounding of gradients and shape edges; another
  browser draws letters its own way.
- **A request that is not valid** shows the renderer's reason beside the field, image or
  statement it is about, and fades the last piece. `RenderRequestError.parts` carries the names;
  a check that leaves them out has its message over the preview instead.
- **What a piece reveals** has to be confirmed by hand, off at the start and again when the field
  is emptied. As in the command, it is a statement, not a check.
- **Safe area** marks the format's safe zone over the piece.
- **The timeline** opens held at `stillAtSeconds`, which has a mark and a button to go back to
  it. It plays in a loop at the 30 frames per second of the MP4 (`VIDEO_FPS`), and each step of
  the slider is one of its frames; the arrow keys move one at a time. The page sets the time of
  each animation, so the piece still runs no script. Changing a field, the format or the
  language keeps the moment; another template starts over. A template with no animation has no
  timeline, and the page says so.
- **Reduced motion** shows what someone who avoids motion should get; see below. It starts on
  when the system of whoever uses the lab asks for it, and turning it off allows playing.
- **Export** renders what the form holds, in the language chosen and the formats and kinds of
  file checked, through `exportBatch`: the same checks, names, retry and timeout as the `batch`
  command, one file at a time. It shows the progress and the reason of a failure for each file,
  and links the finished ones to download. They are in a private folder inside the system's
  temporary one (`TMPDIR` moves it) until the next export starts or the lab stops. There is one export
  at a time for the whole lab. Canceling it, closing its page or stopping the lab ends its
  processes; what was already finished stays until then.

It is a tool for one person's computer, not a service. It listens on 127.0.0.1 only and
refuses any other `Host` or `Origin`. It serves its page and, for each of the last 12 previews,
the files that composition links, looked up by name and never as a path. The frame runs no
scripts, and the content security policy leaves both pages without network. Picked images (25 MB
each, the last 20 used) go to a temporary folder that is removed when the lab stops; a lab
killed by force leaves it, and an export in course, to the system. No image or app imports `src/lab`, and nothing should.

## People who avoid motion

The templates have no version with less motion, and the renderer does not look for one: no
template uses `prefers-reduced-motion`, and an MP4 cannot know who is watching, so it plays the
same for everyone. The equivalent is the PNG, taken once every entrance has settled, with every
word of the piece. So:

- Publish the PNG wherever only one file fits and the words matter, and as the still beside a
  video, in the same post or as its cover.
- On a page of our own, show the PNG under `prefers-reduced-motion: reduce` and do not start the
  MP4 by itself; give it controls.
- On a venue screen everyone sees the same, so a video there must be calm by design, as `notice`
  is (see its motion rules).

## Render worker

`apps/render/src/worker.ts` renders on the servers: a small HTTP service in a container of its
own, because Chrome and FFmpeg take the memory and CPU the API needs and open text and images
people wrote. It takes one request, goes through the same `prepareRender` as the command line
and gives back the file. It has no database, queue or storage, and holds one credential, the
secret its caller proves itself with. Asking for renders, keeping the files and trying again
belong to the caller.

### Protocol

The contract is in `packages/shared/src/campaign-render.ts`; its caller is
`apps/api/src/modules/campaigns/render-client.ts`.

`POST /renders` on port 3002, with `Authorization: Bearer <RENDER_SECRET>` and the JSON of
`campaignRenderJobSchema`:

```json
{
  "request": {
    "template": "sponsor", "format": "square", "locale": "es", "output": "png",
    "fields": { "headline": "¡Bienvenido!", "sponsor": "Nimbora" }
  },
  "images": { "logo": "<base64 of the PNG, JPEG or WebP>" },
  "brand": { "characters.octopus": "<base64 of the PNG or SVG>", "…": "…" }
}
```

Images travel as bytes, never as a path or an address: up to 12, of 5 MB and 50 million pixels
each. `brand` holds the edition's files by slot, only the ones the piece uses; a piece without one
it draws is refused with its slot in `parts.brand`. The worker trusts them: the API checked and
cleaned each one when it was uploaded. The whole body has 60 s to arrive.

**An accepted render answers 200** at once, and its body is written as the render goes: one
JSON object per line (`CampaignRenderEvent`), then the file.

```text
{"type":"progress","percent":0}
{"type":"progress","percent":40}
{"type":"rendered","result":{…,"bytes":812345,"sha256":"…"}}
<exactly result.bytes bytes of the PNG or MP4>
```

- `progress` comes when the percentage goes up and every 10 s in any case, so 30 s of silence
  mean the worker is gone.
- The last line is `rendered`, with the result of the command line without its path, or
  `failed`, with a `code`: `failed` (the engine broke), `timeout` (over
  `RENDER_TIMEOUT_SECONDS`, 300 by default) or `stopping` (the worker is shutting down).
- **An answer cut before its last line, or with fewer bytes than `result.bytes`, is a lost
  connection.** Keep a file only after checking its `sha256`.

**Any other answer** is the JSON of `CampaignRenderRefusal`, with its `code`:

| Status | `code` | What to do |
|---|---|---|
| 401 | `unauthorized` | Fix the secret |
| 400, 404, 413 | `bad_request`, `too_large` | Fix the caller |
| 422 | `invalid_request` | Tell whoever asked: the same request will never work. `parts` names the fields, images, brand slots or statements it is about |
| 500 | `failed` | Try again a limited number of times |
| 503 | `busy`, `not_ready`, `stopping` | Wait the seconds of `Retry-After` and ask again; it does not count as an attempt |

**One connection is one render.** To cancel, close it. A caller that crashes cancels in the
same way: every process of the render is killed, its files are removed and the worker is free
again. Nothing survives a render, so asking twice renders twice. The worker renders one piece
at a time and answers `busy` to the rest; it is free when the previous answer ends, not before.

**`POST /previews`** takes the same secret and body and answers with
`CampaignPiecePreview`: the HTML the render would play, with its images and fonts inside, and
the second a still is taken at. It only writes text, so it needs no Chrome and does not take the
place of a render. There is one preview at a time as well, because its images are in memory
until it leaves: the rest answer `busy` with a `Retry-After` of 1 s, and the API asks again by
itself for up to 20 s. It asks with `Expect: 100-continue`, so the images only travel once the
worker has given it the turn. Closing the connection gives the turn up, which is what the API does when
the person goes on writing. The page carries a policy that lets it run no script
and ask for no address; the web shows it in a frame without scripts and holds its animations at
that second, which draws the same as the image (H53).

`GET /readyz`, without the secret, answers 200 or 503 with `{"problems": []}`. The worker is
ready once it has rendered a sample video by itself, which proves Chrome, FFmpeg and the work
folder under the container's own limits (it tries again every 30 s), and while every file the
templates take from the repo is there with its size. Until then it answers `not_ready` to renders.

### Container

`apps/render/Dockerfile` puts Node, Debian's `chromium-headless-shell` and `ffmpeg`, the bundled
worker and its production packages in one image, without the lab, the command line or the tests.
Debian's packages come from one dated snapshot, so building again gives the same versions;
raise `DEBIAN_SNAPSHOT` for their security updates. It holds no art but the four files the repo
ships: each job brings its edition's.

`deploy/docker-compose.yml` runs it closed:

- **User and files.** The `node` user (uid 1000), no capabilities, `no-new-privileges`, a
  read-only file system and a 1.25 GiB `/tmp` in memory, which goes away with the container. A render writes far less, but
  HyperFrames refuses to start with less than 1 GiB free.
- **Network.** Only an `internal` network of its own: no internet, and none of the networks of the
  database, Valkey or MinIO. It can still reach the ports the host publishes. Only the `worker`
  service joins it, and calls `http://render:3002`.
- **Limits.** 2 GiB of RAM with 1 GiB of swap, 2 CPUs and 512 processes.
  Measured in that container: an 8-second video at 1920×1080 peaked at 1.2 GB and 123
  processes and took from 45 to 95 s depending on what else the computer was doing, a still
  took from 4 to 7 s, and `/tmp` never held more than 21 MB. The timeout of 300 s leaves room
  for a slower host. The largest job, twelve images of 5 MB, fits too: under the same limits, a
  `sponsors` video at 1920×1080 peaked at 1.4 GB while the worker also answered previews of the
  same twelve images, without touching the swap. Twelve images of 50 million pixels stayed under
  1.1 GB.
- **Chrome's own sandbox is off.** It needs to create user namespaces, which Docker's default
  seccomp profile denies without `CAP_SYS_ADMIN`; its older setuid helper cannot work with
  `no-new-privileges`. Allowing either means a custom seccomp profile on every host and a
  larger kernel surface for the whole container, so the container is the boundary instead:
  what escaped from a page would find an unprivileged user, no network, no credentials but the
  render secret, and files it cannot change. HyperFrames turns the sandbox off by itself inside
  a container. The page also has no scripts from outside and no network of its own.

It is optional: Compose starts it only with `COMPOSE_PROFILES=render`, and
[`deploy/README.md`](../../deploy/README.md#render-worker-optional-1420) says how to turn it on.

### On your computer

```sh
RENDER_SECRET=$(openssl rand -hex 32) pnpm --filter @hackos/render worker
```

It needs what [Running it](#running-it) lists, uses the system's temporary folder and listens
on every interface, on port 3002 (`RENDER_PORT` changes it).

## Constraints

- **One Chrome worker per render** and outside files refused: the composition can only
  read what the template wrote into its folder.
- **No network.** Motion is CSS keyframes (seekable by HyperFrames) instead of GSAP from a
  CDN, and telemetry is off (`HYPERFRAMES_NO_TELEMETRY=1`).
- **No files read relative to the code.** Templates return their HTML as a string, and the
  HyperFrames binary is found through package resolution, so the same code runs from `tsx`,
  a bundle or a container (#1258, #1561).
- **Work folder next to the output**, removed afterwards, never the system temp folder:
  renders write many frames and the hosts keep `/tmp` small. The worker's container brings
  its own `/tmp`, sized for one render, and the lab, which runs on a personal computer, uses
  that of the system.

## Not done yet

- The worker has not been checked on the ARM64 staging host.
- `sample` stays as a neutral smoke test.
