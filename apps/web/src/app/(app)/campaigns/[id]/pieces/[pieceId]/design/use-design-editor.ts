"use client";

import {
  type CampaignDesign,
  type DesignLayer,
  type DesignLayerKind,
  type DesignLayerOf,
  type DesignPlacement,
  designPlacements,
} from "@hackos/shared/campaign-design";
import type { CampaignFormatId } from "@hackos/shared/campaign-formats";
import { useMemo, useState } from "react";
import type { PieceWork } from "@/lib/campaign-pieces";
import {
  addLayer,
  changeArt,
  changeBackground,
  type DesignWork,
  duplicateLayer,
  orderLayers,
  patchLayer,
  placeLayer,
  removeLayer,
  resetPlacement,
} from "@/lib/design-edit";
import type { PieceDraft } from "../use-piece-draft";

const NOWHERE: ReadonlyMap<string, DesignPlacement> = new Map();

/** What is selected and every change to a piece laid out by hand; null for any other piece. */
export function useDesignEditor(draft: PieceDraft, firstFormat?: CampaignFormatId) {
  const { design, content } = draft;
  const [chosenFormat, setFormat] = useState<CampaignFormatId | null>(null);
  const [selectedId, select] = useState<string | null>(null);
  /** Where the keyboard goes on after a layer appears, or after the one that had it goes away. */
  const [next, setNext] = useState<{ id: string | null } | null>(null);
  const format = chosenFormat ?? firstFormat ?? design?.format ?? "square";
  const placements = useMemo(
    () => (design ? designPlacements(design, format) : NOWHERE),
    [design, format],
  );
  if (!design) return null;

  const change = (update: (work: DesignWork) => DesignWork, step?: string) =>
    draft.change(
      (work: PieceWork) =>
        work.design ? update({ content: work.content, design: work.design }) : work,
      step,
    );
  /** The new layer is the one somebody goes on with. */
  function made({ work, id }: { work: DesignWork; id: string }) {
    draft.change(() => work);
    select(id);
    setNext({ id });
  }
  const now = { content, design };
  return {
    design,
    format,
    setFormat,
    placements,
    /** Null too when an undo has taken it away. */
    selected: design.layers.find(({ id }) => id === selectedId) ?? null,
    select,
    next,
    undo: draft.undo,
    redo: draft.redo,
    add: (kind: DesignLayerKind, art?: string) => made(addLayer(now, kind, art)),
    duplicate: (id: string) => made(duplicateLayer(now, id)),
    remove(id: string) {
      change((work) => removeLayer(work, id));
      select(null);
      setNext({ id: null });
    },
    setBackground: (background: CampaignDesign["background"], slots: readonly string[]) =>
      change((work) => changeBackground(work, background, slots)),
    patch: (id: string, patch: Parameters<typeof patchLayer>[2]) =>
      change((work) => patchLayer(work, id, patch)),
    setArt: (layer: DesignLayerOf<"brand">, art: string) =>
      change((work) => changeArt(work, layer, art)),
    place: (id: string, place: Parameters<typeof placeLayer>[3], step?: string) =>
      change((work) => placeLayer(work, format, id, place), step),
    resetPlace: (id: string) => change((work) => resetPlacement(work, format, id)),
    order: (ids: readonly string[]) => change((work) => orderLayers(work, ids)),
  };
}

export type DesignEditor = NonNullable<ReturnType<typeof useDesignEditor>>;

export const canMove = ({ lock }: DesignLayer) => lock === "none";
export const canRestyle = ({ lock }: DesignLayer) => lock !== "all";
