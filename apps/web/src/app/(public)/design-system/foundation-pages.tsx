"use client";

import { SAMPLE_LOGO_SIDE } from "@hackos/shared/mascot-art";
import type { CSSProperties } from "react";
import { Part } from "@/components/common/emilia";
import { EmptyArt, type EmptyArtKind, Sketch } from "@/components/common/empty-art";
import { EmptyState } from "@/components/common/empty-state";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { CAMPAIGN_PIECE_SECTIONS } from "./campaign-pieces-page";
import { Code, DocSection, DoDont } from "./doc-kit";
import { ICON_SECTIONS } from "./icons-page";
import { SAMPLE_PEOPLE } from "./samples";
import { COLOUR_GROUPS } from "./theme-colours";
import { WRITING_SECTIONS } from "./writing-page";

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
export { CONTROLS, INSETS, RHYTHM, SpacingPage, WIDTHS } from "./spacing-page";
export { POSTERS, SIZES, TYPES, TypographyPage } from "./typography-page";

interface ArtGroup {
  id: string;
  title: MessageKey;
  use?: MessageKey;
  kinds: readonly EmptyArtKind[];
}

export const ART_GROUPS: readonly ArtGroup[] = [
  { id: "lost", title: "dsArtLostTitle", kinds: ["lost"] },
  { id: "no-permission", title: "dsArtStopTitle", use: "dsArtStop", kinds: ["locked"] },
  {
    id: "not-loaded",
    title: "dsArtWarningTitle",
    use: "dsArtWarning",
    kinds: ["unplugged"],
  },
  { id: "no-connection", title: "dsArtOfflineTitle", use: "dsArtOffline", kinds: ["noSignal"] },
  { id: "whole-app", title: "dsArtWholeTitle", use: "dsArtWhole", kinds: ["key"] },
  { id: "no-results", title: "dsArtSearchTitle", kinds: ["search"] },
  {
    id: "nothing-yet",
    title: "dsArtThingsTitle",
    use: "dsArtThings",
    kinds: [
      "list",
      "contacts",
      "folder",
      "schedule",
      "clock",
      "inbox",
      "envelope",
      "megaphone",
      "stand",
      "challenges",
      "diploma",
      "favourite",
      "chart",
      "help",
      "meals",
      "build",
      "scan",
    ],
  },
  {
    id: "outcome",
    title: "dsArtOutcomeTitle",
    kinds: ["party", "gift", "sad", "goodbye", "done", "trophy", "ship", "blocks"],
  },
  {
    id: "queue",
    title: "dsArtQueueTitle",
    kinds: [
      "queue",
      "queueWaiting",
      "queueGetReady",
      "queueGoToDoor",
      "queueEnterNow",
      "queuePresenting",
      "queueDone",
    ],
  },
  {
    id: "guide",
    title: "dsArtGuideTitle",
    use: "dsArtGuide",
    kinds: ["hello", "newYear", "incognito", "robot", "robotConfused", "rack"],
  },
];

export const FOUNDATION_SECTIONS: Record<string, readonly { id: string; title: MessageKey }[]> = {
  writing: WRITING_SECTIONS,
  "campaign-pieces": CAMPAIGN_PIECE_SECTIONS,
  icons: ICON_SECTIONS,
  // "Other" only appears when a new token fits no group, so the index does not link to it.
  colour: [
    ...COLOUR_GROUPS.filter(({ id }) => id !== "other").map(({ id, title }) => ({ id, title })),
    { id: "pairs", title: "dsColourPairsTitle" },
  ],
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
    { id: "events", title: "dsMotionEvents" },
    { id: "still", title: "dsMotionStill" },
    { id: "adding", title: "dsMotionAdd" },
    { id: "tokens", title: "dsMotionTokens" },
    { id: "venue-screens", title: "designSystemMotionVenue" },
  ],
  illustrations: [
    ...ART_GROUPS.map(({ id, title }) => ({ id, title })),
    ...(BRAND_ARTWORK ? [{ id: "sample-logos", title: "dsArtLogosTitle" } as const] : []),
    { id: "guidelines", title: "designSystemSecGuidelines" },
  ],
};

const drawingsOf = (kind: EmptyArtKind): readonly string[] =>
  BRAND_ARTWORK?.emptyArtNames[kind] ?? [kind];

/** Situations share drawings: each is shown under the one it is named after, or the first to use it. */
function drawingsShownBy(kind: EmptyArtKind) {
  const kinds = ART_GROUPS.flatMap((group) => group.kinds);
  return drawingsOf(kind).flatMap((name, variant) => {
    const home =
      kinds.find((other) => other === name) ??
      kinds.find((other) => drawingsOf(other).includes(name));
    return home === kind ? [{ name, variant }] : [];
  });
}

function ArtSample({ kind, name, variant }: { kind: EmptyArtKind; name: string; variant: number }) {
  return (
    <li
      id={`art-${name}`}
      data-art={name}
      className="flex scroll-mt-6 flex-col items-center gap-1 text-xs"
    >
      <EmptyArt kind={kind} variant={variant} className="h-20 w-28" />
      <Code>{name}</Code>
    </li>
  );
}

/** Only for a situation that is not simply the drawing of its own name. */
function ArtTurns({ kind }: { kind: EmptyArtKind }) {
  const { t } = useLocale();
  const names = drawingsOf(kind);
  if (names.length === 1 && names[0] === kind) return null;
  return (
    <li className="flex flex-wrap items-baseline gap-x-2">
      <Code>{kind}</Code>
      <span>{t(names.length > 1 ? "dsArtTurns" : "dsArtUses")}</span>
      {names.map((name) => (
        <a key={name} href={`#art-${name}`} className="underline underline-offset-4">
          <Code>{name}</Code>
        </a>
      ))}
    </li>
  );
}

type SampleLogo = NonNullable<typeof BRAND_ARTWORK>["sampleLogos"][number];

/** A logo's tile is white in both appearances, so its ink and fills are too. */
function LogoSample({ name, shade, markup }: SampleLogo) {
  return (
    <li data-sample-logo={name} className="flex flex-col items-center gap-1 text-xs">
      <span
        className="rounded-xl border bg-white p-2"
        style={{ "--background": "white", "--muted": shade } as CSSProperties}
      >
        <Sketch
          viewBox={`0 0 ${SAMPLE_LOGO_SIDE} ${SAMPLE_LOGO_SIDE}`}
          className="size-16 text-black"
        >
          <Part name="logo" markup={markup} />
        </Sketch>
      </span>
      <Code>{name}</Code>
    </li>
  );
}

function RowsWithArt() {
  return (
    <ul className="w-full divide-y">
      {SAMPLE_PEOPLE.slice(0, 2).map((person) => (
        <li key={person.id} className="flex items-center gap-3 py-2 text-sm">
          <EmptyArt kind="contacts" variant={0} className="h-10 w-14" />
          {person.name}
        </li>
      ))}
    </ul>
  );
}

export function IllustrationsPage() {
  const { t } = useLocale();
  return (
    <div className="space-y-8">
      {ART_GROUPS.map((group) => (
        <DocSection key={group.id} id={group.id} title={group.title}>
          {group.use && <p className="max-w-prose text-pretty">{t(group.use)}</p>}
          <ul className="flex flex-wrap gap-6 pt-4">
            {group.kinds.flatMap((kind) =>
              drawingsShownBy(kind).map((drawing) => (
                <ArtSample key={drawing.name} kind={kind} {...drawing} />
              )),
            )}
          </ul>
          <ul className="space-y-1 text-sm empty:hidden">
            {group.kinds.map((kind) => (
              <ArtTurns key={kind} kind={kind} />
            ))}
          </ul>
        </DocSection>
      ))}
      {BRAND_ARTWORK ? (
        <DocSection id="sample-logos" title="dsArtLogosTitle">
          <p className="max-w-prose text-pretty">{t("dsArtLogos")}</p>
          <ul className="grid grid-cols-2 gap-6 pt-4 sm:grid-cols-3 lg:grid-cols-5">
            {BRAND_ARTWORK.sampleLogos.map((logo) => (
              <LogoSample key={logo.name} {...logo} />
            ))}
          </ul>
        </DocSection>
      ) : null}
      <DocSection id="guidelines" title="designSystemSecGuidelines">
        <DoDont
          items={[
            {
              rule: "dsArtOne",
              why: "dsArtOneWhy",
              do: {
                text: "dsArtOneDo",
                demo: <EmptyState art="contacts" inline title={t("designSystemSampleEmpty")} />,
              },
              dont: { text: "dsArtOneDont", demo: <RowsWithArt /> },
            },
          ]}
        />
      </DocSection>
    </div>
  );
}
