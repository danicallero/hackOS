# Pieces laid out by hand (H55, #1420)

The rest of a piece is in [Campaigns](../campaigns.md#piece), the canvas in
[Campaigns on the web](./web.md#a-piece-laid-out-by-hand) and the drawing in
[Campaign rendering](../campaign-render.md#design).

A piece of the template `design` is laid out by hand. Its version also has a `design` (migration
`1075_campaign_piece_designs.sql`), whose contract is `packages/shared/src/campaign-design.ts`: the
format it was made in, a background and up to 30 layers, from back to front. A layer is a text,
an image, a drawing of the brand or a shape, with its box, opacity, lock and visibility.

- **The design is one for every language.** What a text says and which image a layer has are in the
  content, under the id of the layer (`text1`, `image2`).
- **Every other format places the layers by itself** (`designPlacements`). What touches an edge or a margin
  keeps touching it, and somebody can give a layer its own place in one format (`placements`).
- **Refused on save** with `campaign_piece_design`: a `design` template without a design, or any other
  template with one. Its shape and limits are the schema's.
- Copying a piece copies its design, and its images get the ids of their copies.

## Routes

| Route | Capability | Answer |
|---|---|---|
| `POST /api/campaigns/:id/pieces` | `campaigns:write` | With `copyFrom`, a copy of the latest version of another piece |
| `GET /api/campaigns/pieces` | `campaigns:read` | One page of the active pieces of the edition's templates, to start another from, or with `template=false` of everything else |
| `GET /api/campaigns/brand` | `campaigns:read` | The brand files the edition has, with their hash, and its colors |
| `GET /api/campaigns/brand/:slot` | `campaigns:read` | One of those files |
