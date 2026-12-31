# Brand of the campaign pieces

The colors, typefaces, logos, characters, illustrations and organizer logo that campaign pieces draw
(#2138). It comes with the deployment, not from a screen: whoever runs hackOS for another event
prepares a folder and says where it is in `BRAND_DIR`.

`apps/api/assets/brand/hackudc-2027/` is the brand of HackUDC 2027 and the one used without
`BRAND_DIR`. That art is not AGPL ([BRANDING.md](../../BRANDING.md)): another event brings its own.

## Slots

`packages/shared/src/brand.ts` lists the slots. Templates ask for a slot (`characters.emilia`), not
for a file, so changing the folder changes the pieces made from then on. A slot
has a width and a height because layouts are made for that shape. The drawings hackOS ships
(`apps/render/art/`, the hackOS mark) belong to the templates and are not slots.

A new slot is one line in `SHAPES`, with a file name that no other slot has, and its name for people
in `apps/web/src/lib/brand-slot-name.ts`. The logos of the collaborators and the badge of the league
change with each event, so they are images of a piece and not slots; the only logo of an institution
here is the organizer's.

## The folder

A file goes to the slot its name says (`brandFilesByPlace`), in any subfolder:
`hackudc-2027-horizontal-navy.svg` is the horizontal navy logo and `our-crab.png` the crab. Files that
name no slot are ignored. Two files for one slot are an error.

`brand.json`, at the root of the folder and optional, has the colors:

```json
{ "colors": { "dark": "#1f3a5f", "accent": "#d0432b" } }
```

The API and its workers read the folder when they start (`apps/api/src/modules/brand/deployment.ts`).
With a file or a color that cannot be used they do not start, and the error lists every problem of
the folder. An empty slot is not an error: only the pieces that use it are refused. A change in the
folder needs a restart. `pnpm --filter @hackos/render brand:check --brand <folder>` checks the
drawings before.

## Colors

`packages/shared/src/brand-colors.ts` lists the five colors: `dark`, `light`, `sky`, `accent` and
`highlight`, each with the one of HackUDC 2027 as its default. A brand has only the ones it
chooses. A template asks for a shade by its name, and every tint is computed from the five, so no
template has a color of its own to forget.

A color is refused when a text would have a contrast under 4.5 with what is behind it (3 for the
time of an activity or a meal and the name of a prize, which are always large). The pairs are in the same file:
a template that puts a text on another shade adds its pair there. `dark` must also be darker than
`light`, `sky` and `highlight`, because contrast is the same both ways and many scanners do not read
a QR code drawn light on dark. A text over a photo is not checked.

## Typefaces

One font for the titles and one for each of the five weights of the texts (`BRAND_FONTS`), all of
them optional. Without a title font the titles are in Arvo, and without any text font the texts are
in Inter. A text weight the brand lacks takes the nearest one it has
(`brandFontUsed`), so the texts of a piece never mix two typefaces.

- A TTF or an OTF of up to 2 MB, told apart by its bytes. WOFF and WOFF2 are packed, so what they
  hold can be much larger than the file.
- One weight. A variable font is refused: a layout measures its texts with the widths of the file,
  and a variable one has others for each weight.
- The characters of Spanish, Galician and English (`BRAND_FONT_CHARACTERS`), or a word would have a
  letter of another typeface. The error lists the ones it lacks.
- Every table a browser asks for. Without one the browser refuses the font, and the piece would be
  drawn in another typeface with the widths of this one.
- Read in under five seconds and 128 MB. Glyphs that draw other glyphs can make a small file take
  hours, so `font-process.ts` reads it in a process of its own that is stopped at the limit. It reads every glyph: a browser does
  too when it loads an OTF, and a text can have any character.

Only `readFont` (`apps/api/src/modules/brand/font.ts`) opens it
in the API. The organization needs a license to use the typeface in its images.

## What a drawing must be

- A PNG or an SVG up to 2 MB, told apart by its bytes. A JPEG has no transparency.
- The proportions of its slot, within 2 %. A drawing of another shape needs transparent margins:
  stretched or cropped, it would end up away from what the layout puts beside it.
- A PNG is at least as wide as its slot. An SVG can have any size.

A PNG is used without the metadata of its editor. An SVG is written again by `cleanSvg`
(`apps/api/src/modules/brand/svg.ts`) with only a list of drawing elements: scripts, events, links,
animations and other documents are left out. An SVG is refused when it is not well formed, has no
view box or measures, or loads something from outside the file. So is one with `@import` or a
backslash in its styles, which could hide it: leaving its styles out would change the colors without
anybody knowing.

## In a piece

The API sends each piece to the render worker with the colors, the typefaces and the files its
template draws ([campaign rendering](./campaign-render.md#brand-library)). A preview or a render
that needs an empty slot answers 409 `campaign_brand_missing` with the slots, and the page names
them. A file that is already made keeps its image; asking for it again after a color, a typeface or
one of its brand files changed makes a new one.

The logos of the companies are not here: a piece takes them from the companies of the edition
([campaigns](./campaigns.md#logos-of-companies-2207)).

The editor of designs reads the drawings with `GET /api/campaigns/brand` and
`GET /api/campaigns/brand/:slot` (`campaigns:read`). Nothing writes them.

## What earlier releases had

Each edition uploaded its brand in the event settings. The migration `1081` removes the capability
`brand:manage`. The tables `edition_brand_files` and `edition_brand_colors` are no longer read, and stay
one release so that the previous one works while it is being replaced.
