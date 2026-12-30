# Edition brand

The colors, typefaces, logos, characters, illustrations and partner logos that campaign pieces draw
(#2138). Each edition has its own; none is copied when an edition is created, and none can be used
in another. The art is not AGPL ([BRANDING.md](../../BRANDING.md)), so it is never in the repo: the
organization uploads it to hackOS.

## Slots

`packages/shared/src/brand.ts` lists the slots. Templates ask for a slot (`characters.emilia`), not
for a file, so changing what is in it changes the pieces made from then on without a deploy. A slot
has a width and a height because layouts are made for that shape. The drawings hackOS ships
(`apps/render/art/`, the hackOS mark) belong to the templates and are not slots.

A new slot is one line in `SHAPES`, with a file name that no other slot has, and its name for people
in `apps/web/src/lib/brand-slot-name.ts`.

## Colors

`packages/shared/src/brand-colors.ts` lists the five colors: `dark`, `light`, `sky`, `accent` and
`highlight`, each with the one of HackUDC 2027 as its default. An edition keeps only the ones it
chose. A template asks for a shade by its name, and every tint is computed from the five, so no
template has a color of its own to forget.

A color is refused when a text would have a contrast under 4.5 with what is behind it (3 for the
time of an activity or a meal and the name of a prize, which are always large). The pairs are in the same file:
a template that puts a text on another shade adds its pair there. `dark` must also be darker than
`light`, `sky` and `highlight`, because contrast is the same both ways and many scanners do not read
a QR code drawn light on dark. A text over a photo is not checked. Each change is checked together
with the colors saved at that moment, because two people can change two of them at once.

## Typefaces

One font for the titles and one for each of the five weights of the texts (`BRAND_FONTS`), all of
them optional. Without a title font the titles are in Arvo, and without any text font the texts are
in Inter. A text weight the edition has not uploaded takes the nearest one it has
(`brandFontUsed`), so the texts of a piece never mix two typefaces. The section says what each
empty weight uses.

- A TTF or an OTF of up to 2 MB, told apart by its bytes. WOFF and WOFF2 are packed, so what they
  hold can be much larger than the file.
- One weight. A variable font is refused: a layout measures its texts with the widths of the file,
  and a variable one has others for each weight.
- The characters of Spanish, Galician and English (`BRAND_FONT_CHARACTERS`), or a word would have a
  letter of another typeface. The answer lists the ones it lacks.
- Every table a browser asks for. Without one the browser refuses the font, and the piece would be
  drawn in another typeface with the widths of this one.
- Read in under five seconds and 128 MB. Glyphs that draw other glyphs can make a small file take
  hours, so `font-process.ts` reads it in a process of its own that is stopped at the limit. A
  thread is not enough: one that runs out of memory can end the API. Each API process reads one
  font at a time and answers everybody else meanwhile. It reads every glyph: a browser does
  too when it loads an OTF, and a text can have any character.

The file is stored as it came, and only `readFont` (`apps/api/src/modules/brand/font.ts`) opens it
in the API. The organization needs a license to use the typeface in its images.

## What a drawing must be

- A PNG or an SVG up to 2 MB, told apart by its bytes. A JPEG has no transparency.
- The proportions of its slot, within 2 %. A drawing of another shape needs transparent margins:
  stretched or cropped, it would end up away from what the layout puts beside it.
- A PNG is at least as wide as its slot. An SVG can have any size.

A PNG is stored without the metadata of its editor. An SVG is written again by `cleanSvg`
(`apps/api/src/modules/brand/svg.ts`) with only a list of drawing elements: scripts, events, links,
animations and other documents are left out. An SVG is refused when it is not well formed, has no
view box or measures, or loads something from outside the file. So is one with `@import` or a
backslash in its styles, which could hide it: leaving its styles out would change the colors without
anybody knowing.

## Screen

Event settings, section Brand (`/settings/event?tab=brand`), shows the five colors, the typefaces
and every slot by group, with its file name and measures. A file goes to one slot from its tile, or
several go at once to the slots their names say (`brandPlaceOfFile`):
`hackudc-2027-horizontal-navy.svg` is the horizontal navy logo. Names that say no slot, or that two
of the files share, are listed and not uploaded. Uploading several over existing files asks first,
because the old ones are deleted. The uploads stop, after a warning, when the person leaves the
section.

## In a piece

The API sends each piece to the render worker with the colors, the typefaces and the files its
template draws ([campaign rendering](./campaign-render.md#brand-library)). A preview or a render
that needs an empty slot answers 409 `campaign_brand_missing` with the slots, and the page names
them. A file that is already made keeps its image; asking for it again after a color, a typeface or
one of its brand files changed makes a new one.

The logos of the companies are not here: a piece takes them from the companies of the edition
([campaigns](./campaigns.md#logos-of-companies-2207)).

## API

| Route | |
|---|---|
| `GET /api/brand/colors` | The colors the viewed edition chose |
| `PATCH /api/brand/colors` | Change some; `null` goes back to the default |
| `GET /api/brand/files` | What the viewed edition has |
| `GET /api/brand/files/:slot` | The bytes, also with `?edition=` for an `<img>` |
| `PUT /api/brand/files/:slot` | Upload or replace |
| `DELETE /api/brand/files/:slot` | Leave the slot empty |

All of them take `brand:manage`, which the Event Director role has by default (H8). A closed
edition is read-only. Every change is audited with the slot and the SHA-256 of the file before and
after, or with the colors before and after (H53), and shows in the history of the event settings.

Files are at `brand/<random id>` in private storage and `edition_brand_files` (migration `1068`)
says which one each slot has. A typeface has no width or height (migration `1070`). A new version
never takes the address of the old one, which is deleted after the change is committed. The colors
are in `edition_brand_colors` (migration `1069`).