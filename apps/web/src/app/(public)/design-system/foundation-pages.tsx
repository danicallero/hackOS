"use client";

import {
  EMPTY_ART_KINDS,
  EmptyArt,
  type EmptyArtKind,
  emptyArtVariants,
} from "@/components/common/empty-art";
import { EmptyState } from "@/components/common/empty-state";
import { useDrawingMotion } from "@/hooks/use-drawing-motion";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { Code, DocSection } from "./doc-kit";
import { COLOUR_GROUPS } from "./theme-colours";

export { DURATIONS, EASINGS, MotionPage, VENUE_MOTION } from "./motion-page";
export {
  LAYERS,
  OpacityPage,
  RADII,
  RadiusPage,
  SHADOWS,
  ShadowPage,
  ZIndexPage,
} from "./shape-pages";
export { CONTROLS, RHYTHM, SpacingPage, WIDTHS } from "./spacing-page";
export { POSTERS, SIZES, TYPES, TypographyPage } from "./typography-page";

export const FOUNDATION_SECTIONS: Record<string, readonly { id: string; title: MessageKey }[]> = {
  // "Other" only appears when a new token fits no group, so the index does not link to it.
  colour: COLOUR_GROUPS.filter(({ id }) => id !== "other").map(({ id, title }) => ({ id, title })),
  spacing: [
    { id: "rhythm", title: "designSystemSpaceRhythm" },
    { id: "scale", title: "designSystemSpaceScale" },
    { id: "controls", title: "designSystemSpaceControls" },
    { id: "page-widths", title: "designSystemWidthsPage" },
    { id: "editor-widths", title: "designSystemWidthsEditor" },
    { id: "modal-widths", title: "designSystemWidthsModal" },
  ],
  radius: [{ id: "radius", title: "designSystemRadiusTitle" }],
  shadow: [{ id: "shadow", title: "designSystemShadowTitle" }],
  "z-index": [{ id: "z-index", title: "designSystemZTitle" }],
  typography: [
    { id: "together", title: "designSystemTypeTogether" },
    { id: "styles", title: "designSystemTypeTitle" },
    { id: "sizes", title: "designSystemTypeSizes" },
    { id: "families", title: "designSystemTypeFamilies" },
    { id: "guidelines", title: "designSystemSecGuidelines" },
    { id: "title-count", title: "designSystemTitleCount" },
  ],
  opacity: [{ id: "opacity", title: "designSystemOpacityTitle" }],
  motion: [
    { id: "duration", title: "designSystemMotionDuration" },
    { id: "easing", title: "designSystemMotionEasing" },
    { id: "venue-screens", title: "designSystemMotionVenue" },
  ],
  illustrations: [{ id: "illustrations", title: "designSystemArtTitle" }],
};

function ArtSample({ kind, variant }: { kind: EmptyArtKind; variant: number }) {
  const drawing = useDrawingMotion<HTMLLIElement>();
  return (
    <li {...drawing} className="flex flex-col items-center gap-1 text-xs">
      <EmptyArt kind={kind} variant={variant} className="h-20 w-28" />
      <Code>{kind}</Code>
    </li>
  );
}

export function IllustrationsPage() {
  const { t } = useLocale();
  return (
    <DocSection id="illustrations" title="designSystemArtTitle">
      <ul className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5" aria-hidden="true">
        {EMPTY_ART_KINDS.flatMap((kind) =>
          Array.from({ length: emptyArtVariants(kind) }, (_, variant) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a variant is its position.
            <ArtSample key={`${kind}-${variant}`} kind={kind} variant={variant} />
          )),
        )}
      </ul>
      <div className="grid gap-6 md:grid-cols-2">
        <EmptyState art="list" inline title={t("designSystemSampleEmpty")} />
        <EmptyState art="search" inline title={t("noResultsLabel")} />
      </div>
    </DocSection>
  );
}
