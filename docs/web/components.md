# Component library

Where shared web code lives, how to add to it, and the rules of the pieces that are easy to break. When and
how to use each component is in `/design-system` (`pnpm design-system [entry…]`); sizes and templates in
[`ui-standard.md`](../design/ui-standard.md); theme, buttons, icons and tokens in
[`design/web.md`](../design/web.md).

## Dependency layers

Imports flow from `src/app` to `src/components`, then `src/hooks`, then `src/lib`. A file may import from its
own layer or a lower one, and domain and route folders have no cycles.
`node scripts/check-architecture.mjs web` checks it.

| Folder | Holds |
| --- | --- |
| `components/ui/` | shadcn primitives and their visual contract. No domain behavior |
| `components/common/` | App widgets used across screens |
| `components/layout/` | The shell |
| `components/<domain>/` | Views reused inside one domain |

- Look for an existing piece in that order before building. Each one has a single version configured by props:
  never fork it.
- Add a primitive with `pnpm dlx shadcn@latest add <name> -y`. Then align its geometry and states with the
  shared tokens, because the CLI brings its own. `components.json` selects Phosphor icons; its zinc preset
  does not own the theme.
- A project-specific variant of a primitive is a wrapper in `components/common/`.
- Every shared component has a `/design-system` entry or a reason in `design-system/coverage.test.ts`.
- `pnpm check:patterns` rejects raw spacing steps, hand-made boxes and the other bans of [`ui-standard.md`
  §6](../design/ui-standard.md).

## Pages and records

| Page | Built from |
| --- | --- |
| Sections and rows | `PageSection`, `RowList`, `PageRow`, `LimitedSection` (`page-section.tsx`): flat sections and hairline rows, never cards |
| Record | `RecordLayout` with `KeyFacts`, beside a `PropertyList`, the only place where one field is edited on the page |
| Inbox | `SplitView` |
| Company planning sheet | `SponsorSheet` ([sponsors](../features/sponsors.md)) |

## Text in three languages

`WritingLanguageMenu` picks the language being written, for every text of the form. It names the missing
languages and marks its button with a dot. Never add a grid with the three. A form with several texts adds one
`TranslateButton`, which opens the review of all of them; `useOfferTranslations` offers it after saving
([translations](../features/translations.md)).

## Avatars

- `UserAvatar` draws the account's photo from `/api/users/:id/photo`. Without one it draws the [default
  avatar](../features/public-profile.md#default-avatars-934-h55) of the person's id, so pass `userId`.
- A list of accounts always passes the photo of its row. `image={null}` is only for people without an account,
  such as guest speakers (`check:patterns`).
- `enlarge` shows the photo bigger over the page. Use it where staff recognize people. `"control"` makes the
  photo a button; `"nested"` is for a photo inside the link of its row (`e2e/browser/enlarge-photo.spec.ts`).

## Sortable builders

The form and judging builders share `common/builder-row.tsx` (`BuilderList`, `BuilderRow`, `BuilderRowMenu`).
Open and close through `toggleInPlace`, which keeps the row under the pointer and moves the focus. Dragging an
open question closes it first (`closeForDrag`).

- Every list lives in a `SortableArea`, never a bare `DndContext`: it brings the sensors, the translated
  announcements and a stable id. A drop target that is not a row passes its name as `data: { label }`.
- Previews use `SortableOverlay`, never dnd-kit's `DragOverlay`. It hangs from the body, so an animated
  ancestor cannot move it and pick the wrong destination. The preview is the row itself at its size
  (`BuilderRowPreview`).
- With an overlay, set `hideWhileDragging`: the item keeps its size and marks the destination (#849). Without
  one, `SortableItem` lifts the row.
- A row that cannot be a `SortableItem`, such as a table row, uses `sortableRowStyle` and `LIFTED_ROW`. Never
  `CSS.Transform`, which stretches rows of different heights.
- Starting a drag never changes the layout. A drop zone that shows only while dragging has its height
  reserved.
- Keyboard dragging keeps pick up, arrows, drop and Escape. Your own sortable wrapper adds
  `motion-reduce:transition-none!`.

**Sections of a form.** A field has `section_key` (inside a section) or `after_section_key` (loose, after
one), never both. Removing a section clears both from its fields. Each group ends with its own Add field.
