"use client";

import { type ReactNode, useState } from "react";
import { CountChip } from "@/components/common/count-chip";
import { EMPTY_ART_KINDS, EmptyArt, emptyArtVariants } from "@/components/common/empty-art";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { Code, DocSection, NameCells, Sample, TokenTable } from "./doc-kit";

const SAMPLE_BOX = "size-8 shrink-0 rounded-control border";

interface ColorRow {
  token: string;
  bg: string;
}

export const COLOR_GROUPS: readonly { id: string; title: MessageKey; rows: readonly ColorRow[] }[] =
  [
    {
      id: "surfaces",
      title: "designSystemColorSurfaces",
      rows: [
        { token: "--surface-canvas", bg: "bg-surface-canvas" },
        { token: "--surface-1", bg: "bg-surface-1" },
        { token: "--surface-2", bg: "bg-surface-2" },
        { token: "--surface-overlay", bg: "bg-surface-overlay" },
        { token: "--surface-inset", bg: "bg-surface-inset" },
        { token: "--background", bg: "bg-background" },
        { token: "--foreground", bg: "bg-foreground" },
        { token: "--card", bg: "bg-card" },
        { token: "--popover", bg: "bg-popover" },
        { token: "--muted", bg: "bg-muted" },
        { token: "--secondary", bg: "bg-secondary" },
        { token: "--accent", bg: "bg-accent" },
        { token: "--hackos-shell", bg: "bg-shell" },
        { token: "--sidebar", bg: "bg-sidebar" },
        { token: "--card-foreground", bg: "bg-card-foreground" },
        { token: "--popover-foreground", bg: "bg-popover-foreground" },
        { token: "--secondary-foreground", bg: "bg-secondary-foreground" },
        { token: "--muted-foreground", bg: "bg-muted-foreground" },
        { token: "--accent-foreground", bg: "bg-accent-foreground" },
        { token: "--field-foreground", bg: "bg-(--field-foreground)" },
        { token: "--hero-default", bg: "bg-(--hero-default)" },
      ],
    },
    {
      id: "actions",
      title: "designSystemColorActions",
      rows: [
        { token: "--primary", bg: "bg-primary" },
        { token: "--primary-foreground", bg: "bg-primary-foreground" },
        { token: "--destructive", bg: "bg-destructive" },
        { token: "--destructive-foreground", bg: "bg-destructive-foreground" },
        { token: "--border", bg: "bg-border" },
        { token: "--input", bg: "bg-input" },
        { token: "--ring", bg: "bg-ring" },
      ],
    },
    {
      id: "status",
      title: "designSystemColorStatus",
      rows: [
        { token: "--success", bg: "bg-success" },
        { token: "--warning", bg: "bg-warning" },
        { token: "--info", bg: "bg-info" },
        { token: "--success-foreground", bg: "bg-success-foreground" },
        { token: "--warning-foreground", bg: "bg-warning-foreground" },
        { token: "--destructive", bg: "bg-destructive" },
      ],
    },
    {
      id: "charts",
      title: "designSystemColorCharts",
      rows: [
        { token: "--chart-1", bg: "bg-chart-1" },
        { token: "--chart-2", bg: "bg-chart-2" },
        { token: "--chart-3", bg: "bg-chart-3" },
        { token: "--chart-4", bg: "bg-chart-4" },
        { token: "--chart-5", bg: "bg-chart-5" },
      ],
    },
    {
      id: "schedule",
      title: "designSystemColorSchedule",
      rows: [
        { token: "--schedule-activity", bg: "bg-schedule-activity" },
        { token: "--schedule-meal", bg: "bg-schedule-meal" },
        { token: "--schedule-games", bg: "bg-schedule-games" },
        { token: "--schedule-workshop", bg: "bg-schedule-workshop" },
        { token: "--schedule-talk", bg: "bg-schedule-talk" },
        { token: "--schedule-ceremony", bg: "bg-schedule-ceremony" },
        { token: "--schedule-deadline", bg: "bg-schedule-deadline" },
        { token: "--schedule-other", bg: "bg-schedule-other" },
      ],
    },
    {
      id: "sidebar",
      title: "designSystemColorSidebar",
      rows: [
        { token: "--sidebar-foreground", bg: "bg-sidebar-foreground" },
        { token: "--sidebar-primary", bg: "bg-sidebar-primary" },
        { token: "--sidebar-primary-foreground", bg: "bg-sidebar-primary-foreground" },
        { token: "--sidebar-accent", bg: "bg-sidebar-accent" },
        { token: "--sidebar-accent-foreground", bg: "bg-sidebar-accent-foreground" },
        { token: "--sidebar-border", bg: "bg-sidebar-border" },
        { token: "--sidebar-ring", bg: "bg-sidebar-ring" },
      ],
    },
    {
      id: "print",
      title: "designSystemColorPrint",
      rows: [
        { token: "--print", bg: "bg-print" },
        { token: "--print-dark", bg: "bg-print-dark" },
        { token: "--print-ink", bg: "bg-print-ink" },
      ],
    },
    {
      id: "scrim",
      title: "designSystemColorScrim",
      rows: [
        { token: "--scrim", bg: "bg-scrim" },
        { token: "--on-scrim", bg: "bg-scrim text-on-scrim" },
      ],
    },
  ];

/** Section ids and headings of each foundation page, for the "On this page" list. */
export const FOUNDATION_SECTIONS: Record<string, readonly { id: string; title: MessageKey }[]> = {
  colour: COLOR_GROUPS.map(({ id, title }) => ({ id, title })),
  spacing: [
    { id: "rhythm", title: "designSystemSpaceRhythm" },
    { id: "controls", title: "designSystemSpaceControls" },
    { id: "widths", title: "designSystemSpaceWidths" },
  ],
  radius: [{ id: "radius", title: "designSystemRadiusTitle" }],
  shadow: [{ id: "shadow", title: "designSystemShadowTitle" }],
  "z-index": [{ id: "z-index", title: "designSystemZTitle" }],
  typography: [
    { id: "typography", title: "designSystemTypeTitle" },
    { id: "pill-baseline", title: "designSystemPillBaselineTitle" },
  ],
  opacity: [{ id: "opacity", title: "designSystemOpacityTitle" }],
  motion: [
    { id: "duration", title: "designSystemMotionDuration" },
    { id: "easing", title: "designSystemMotionEasing" },
    { id: "venue-screens", title: "designSystemMotionVenue" },
  ],
  "empty-art": [{ id: "empty-art", title: "designSystemArtTitle" }],
};

function ColorTable({ rows }: { rows: readonly ColorRow[] }) {
  return (
    <TokenTable
      columns={[
        "designSystemColLight",
        "designSystemColDark",
        "designSystemColToken",
        "designSystemColUtility",
      ]}
    >
      {rows.map((row) => {
        const prop = row.bg.includes("text-") ? ["backgroundColor", "color"] : "backgroundColor";
        return (
          <TableRow key={`${row.token}-${row.bg}`}>
            {[false, true].map((dark) => (
              <TableCell key={String(dark)}>
                <Sample className={`${SAMPLE_BOX} ${row.bg}`} prop={prop} dark={dark} />
              </TableCell>
            ))}
            <NameCells token={row.token} utility={row.bg.split(" ").at(-1) ?? row.bg} />
          </TableRow>
        );
      })}
    </TokenTable>
  );
}

export function ColourPage() {
  return (
    <div className="space-y-8">
      {COLOR_GROUPS.map((group) => (
        <DocSection key={group.id} id={group.id} title={group.title}>
          <ColorTable rows={group.rows} />
        </DocSection>
      ))}
    </div>
  );
}

interface SizeRow {
  token: string;
  utility: string;
  /** The property the sample is sized with. */
  axis: "width" | "height";
}

export const RHYTHM: readonly SizeRow[] = [
  { token: "--space-related", utility: "gap-(--space-related)", axis: "width" },
  { token: "--space-within-section", utility: "gap-(--space-within-section)", axis: "width" },
  { token: "--page-section-gap", utility: "gap-(--page-section-gap)", axis: "width" },
];

export const CONTROLS: readonly SizeRow[] = [
  { token: "--control-height-inline", utility: "h-control-xs", axis: "height" },
  { token: "--control-height-default", utility: "h-control", axis: "height" },
  { token: "--control-height-prominent", utility: "h-control-lg", axis: "height" },
  { token: "--target-min", utility: "size-(--target-min)", axis: "height" },
  { token: "--target-touch", utility: "size-(--target-touch)", axis: "height" },
  {
    token: "--control-height-textarea",
    utility: "min-h-(--control-height-textarea)",
    axis: "height",
  },
  { token: "--shell-trigger-room", utility: "pl-(--shell-trigger-room)", axis: "width" },
];

export const WIDTHS: readonly SizeRow[] = [
  { token: "--page-width-content", utility: "max-w-(--page-width-content)", axis: "width" },
  { token: "--page-width-reading", utility: "max-w-(--page-width-reading)", axis: "width" },
  { token: "--page-width-record", utility: "max-w-(--page-width-record)", axis: "width" },
  { token: "--editor-width", utility: "w-(--editor-width)", axis: "width" },
  { token: "--editor-width-wide", utility: "w-(--editor-width-wide)", axis: "width" },
  { token: "--editor-width-expanded", utility: "w-(--editor-width-expanded)", axis: "width" },
  { token: "--modal-width-sm", utility: "sm:max-w-(--modal-width-sm)", axis: "width" },
  { token: "--modal-width-md", utility: "sm:max-w-(--modal-width-md)", axis: "width" },
  { token: "--modal-width-lg", utility: "sm:max-w-(--modal-width-lg)", axis: "width" },
  { token: "--modal-width-xl", utility: "sm:max-w-(--modal-width-xl)", axis: "width" },
];

function SizeTable({ rows }: { rows: readonly SizeRow[] }) {
  return (
    <TokenTable
      columns={["designSystemColSample", "designSystemColToken", "designSystemColUtility"]}
    >
      {rows.map((row) => (
        <TableRow key={row.token}>
          <TableCell className="w-1/2">
            <Sample
              prop={row.token}
              className={
                row.axis === "width"
                  ? "h-3 max-w-full rounded-control bg-primary"
                  : "w-12 rounded-control border bg-secondary"
              }
              style={
                row.axis === "width"
                  ? { width: `calc(var(${row.token}) / 4)` }
                  : { height: `var(${row.token})` }
              }
            />
          </TableCell>
          <NameCells token={row.token} utility={row.utility} />
        </TableRow>
      ))}
    </TokenTable>
  );
}

export function SpacingPage() {
  return (
    <div className="space-y-8">
      <DocSection id="rhythm" title="designSystemSpaceRhythm">
        <SizeTable rows={RHYTHM} />
      </DocSection>
      <DocSection id="controls" title="designSystemSpaceControls">
        <SizeTable rows={CONTROLS} />
      </DocSection>
      <DocSection id="widths" title="designSystemSpaceWidths">
        <SizeTable rows={WIDTHS} />
      </DocSection>
    </div>
  );
}

export const RADII = [
  ["--radius-control", "rounded-control"],
  ["--radius-surface", "rounded-surface"],
  ["--radius-overlay", "rounded-overlay"],
  ["--radius-frame", "rounded-frame"],
  ["--radius-button", "rounded-button"],
  ["--radius-mark", "rounded-mark"],
] as const;

export function RadiusPage() {
  return (
    <DocSection id="radius" title="designSystemRadiusTitle">
      <TokenTable
        columns={["designSystemColSample", "designSystemColToken", "designSystemColUtility"]}
      >
        {RADII.map(([token, utility]) => (
          <TableRow key={token}>
            <TableCell>
              <Sample prop="borderTopLeftRadius" className={`size-12 border bg-card ${utility}`} />
            </TableCell>
            <NameCells token={token} utility={utility} />
          </TableRow>
        ))}
      </TokenTable>
    </DocSection>
  );
}

export const SHADOWS = [
  ["--shadow-floating", "shadow-floating", "shadow-floating"],
  ["--shadow-overlay", "shadow-overlay", "shadow-overlay"],
] as const;

export function ShadowPage() {
  return (
    <DocSection id="shadow" title="designSystemShadowTitle">
      <TokenTable
        columns={["designSystemColSample", "designSystemColToken", "designSystemColUtility"]}
      >
        {SHADOWS.map(([token, utility, sample]) => (
          <TableRow key={token}>
            <TableCell>
              <Sample
                prop="boxShadow"
                className={`size-16 rounded-surface border bg-card ${sample}`}
              />
            </TableCell>
            <NameCells token={token} utility={utility} />
          </TableRow>
        ))}
      </TokenTable>
    </DocSection>
  );
}

export const LAYERS = [
  ["z-raised", "relative z-raised"],
  ["z-sticky", "relative z-sticky"],
  ["z-pinned", "relative z-pinned"],
  ["z-nav", "relative z-nav"],
  ["z-overlay", "relative z-overlay"],
  ["z-docked", "relative z-docked"],
  ["z-composer", "relative z-composer"],
  ["z-drag", "relative z-drag"],
  ["z-toast", "relative z-(--z-toast)"],
] as const;

export function ZIndexPage() {
  return (
    <DocSection id="z-index" title="designSystemZTitle">
      <TokenTable
        columns={["designSystemColSample", "designSystemColToken", "designSystemColUtility"]}
      >
        {LAYERS.map(([utility, sample]) => (
          <TableRow key={utility}>
            <TableCell>
              <Sample
                prop="zIndex"
                className={`${sample} inline-flex h-8 min-w-12 items-center justify-center rounded-control border bg-card text-xs`}
              />
            </TableCell>
            <NameCells
              token={`--${utility}`}
              utility={utility === "z-toast" ? "z-(--z-toast)" : utility}
            />
          </TableRow>
        ))}
      </TokenTable>
    </DocSection>
  );
}

export const TYPES = [
  "type-page-title",
  "type-section-title",
  "type-subheading",
  "type-label",
  "type-meta",
  "text-meta",
] as const;

export function TypographyPage() {
  return (
    <>
      <DocSection id="typography" title="designSystemTypeTitle">
        <TokenTable columns={["designSystemColSample", "designSystemColUtility"]}>
          {TYPES.map((name) => (
            <TableRow key={name}>
              <TableCell>
                <Sample
                  prop={["fontSize", "lineHeight", "fontWeight"]}
                  className={`${name} min-w-40`}
                >
                  {name}
                </Sample>
              </TableCell>
              <TableCell>
                <Code>{name}</Code>
              </TableCell>
            </TableRow>
          ))}
        </TokenTable>
      </DocSection>
      <PillBaselines />
    </>
  );
}

const PILL_TEXT = ["type-page-title", "type-section-title", "text-sm", "type-meta"] as const;

function PillBaselines() {
  return (
    <DocSection id="pill-baseline" title="designSystemPillBaselineTitle">
      <div className="space-y-4">
        {PILL_TEXT.map((name) => (
          <div key={name} className="relative flex items-center gap-4">
            <div className="heading-pair relative">
              <span className={`${name} text-foreground`}>People</span>
              <CountChip className="heading-pair-count -mb-1.5">18</CountChip>
              {/* The guide marks the title's baseline; the digits centre on its lowercase band, above it. */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-destructive"
              />
            </div>
            <Code>{name}</Code>
          </div>
        ))}
      </div>
    </DocSection>
  );
}

const OPACITIES = [
  ["5", "bg-foreground/5"],
  ["10", "bg-foreground/10"],
  ["20", "bg-foreground/20"],
  ["30", "bg-foreground/30"],
  ["40", "bg-foreground/40"],
  ["50", "bg-foreground/50"],
  ["60", "bg-foreground/60"],
  ["70", "bg-foreground/70"],
  ["80", "bg-foreground/80"],
  ["90", "bg-foreground/90"],
] as const;

export function OpacityPage() {
  return (
    <DocSection id="opacity" title="designSystemOpacityTitle">
      <TokenTable
        columns={["designSystemColSample", "designSystemColToken", "designSystemColUtility"]}
      >
        {OPACITIES.map(([step, utility]) => (
          <TableRow key={step}>
            <TableCell>
              <Sample prop="backgroundColor" className={`h-8 w-16 rounded-control ${utility}`} />
            </TableCell>
            <NameCells token={`/${step}`} utility={utility} />
          </TableRow>
        ))}
        <TableRow>
          <TableCell>
            <Sample
              prop="opacity"
              className="h-8 w-16 rounded-control bg-foreground opacity-(--button-disabled-opacity)"
            />
          </TableCell>
          <NameCells
            token="--button-disabled-opacity"
            utility="opacity-(--button-disabled-opacity)"
          />
        </TableRow>
      </TokenTable>
    </DocSection>
  );
}

export const DURATIONS = [
  "--motion-instant",
  "--motion-fast",
  "--motion-base",
  "--motion-slow",
] as const;
export const EASINGS = ["--ease-out", "--ease-in", "--ease-move"] as const;
export const VENUE_MOTION = [
  "--tv-motion-enter",
  "--tv-motion-update",
  "--tv-motion-move",
  "--tv-motion-scene",
  "--tv-motion-attention",
  "--tv-ease-out",
  "--tv-ease-in-out",
] as const;

function RawRow({
  token,
  utility,
  children,
}: {
  token: string;
  utility: string;
  children?: ReactNode;
}) {
  return (
    <TableRow>
      <TableCell>
        <Sample prop={token} className="inline-block">
          {children}
        </Sample>
      </TableCell>
      <NameCells token={token} utility={utility} />
    </TableRow>
  );
}

function EasingTrack({ easing }: { easing: (typeof EASINGS)[number] }) {
  const { t } = useLocale();
  const [moved, setMoved] = useState(false);
  return (
    <div className="flex items-center gap-3">
      <Button type="button" variant="outline" size="xs" onClick={() => setMoved((value) => !value)}>
        {t("designSystemPlay")}
      </Button>
      <div className="relative h-3 w-40 rounded-full bg-muted" aria-hidden="true">
        <span
          className="absolute top-0 left-0 size-3 rounded-full bg-primary transition-transform motion-reduce:transition-none"
          style={{
            transform: moved ? "translateX(calc(10rem - 0.75rem))" : "translateX(0)",
            transitionDuration: "var(--motion-slow)",
            transitionTimingFunction: `var(${easing})`,
          }}
        />
      </div>
    </div>
  );
}

export function MotionPage() {
  return (
    <div className="space-y-8">
      <DocSection id="duration" title="designSystemMotionDuration">
        <TokenTable
          columns={["designSystemColValue", "designSystemColToken", "designSystemColUtility"]}
        >
          {DURATIONS.map((token) => (
            <RawRow key={token} token={token} utility={`duration-(${token})`} />
          ))}
        </TokenTable>
      </DocSection>
      <DocSection id="easing" title="designSystemMotionEasing">
        <TokenTable
          columns={["designSystemColValue", "designSystemColToken", "designSystemColUtility"]}
        >
          {EASINGS.map((token) => (
            <RawRow key={token} token={token} utility={`ease-(${token})`}>
              <EasingTrack easing={token} />
            </RawRow>
          ))}
        </TokenTable>
      </DocSection>
      <DocSection id="venue-screens" title="designSystemMotionVenue">
        <TokenTable
          columns={["designSystemColValue", "designSystemColToken", "designSystemColUtility"]}
        >
          {VENUE_MOTION.map((token) => (
            <RawRow key={token} token={token} utility={`var(${token})`} />
          ))}
        </TokenTable>
      </DocSection>
    </div>
  );
}

export function EmptyArtPage() {
  const { t } = useLocale();
  return (
    <DocSection id="empty-art" title="designSystemArtTitle">
      <ul className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5" aria-hidden="true">
        {EMPTY_ART_KINDS.flatMap((kind) =>
          Array.from({ length: emptyArtVariants(kind) }, (_, variant) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a variant is its position.
            <li key={`${kind}-${variant}`} className="flex flex-col items-center gap-1 text-xs">
              <EmptyArt kind={kind} variant={variant} className="h-20 w-28" />
              <Code>{kind}</Code>
            </li>
          )),
        )}
      </ul>
      <div className="grid gap-6 md:grid-cols-2">
        <EmptyState art="list" inline title={t("designSystemSampleEmpty")} />
        <EmptyState art="filters" inline title={t("noResultsLabel")} />
      </div>
    </DocSection>
  );
}
