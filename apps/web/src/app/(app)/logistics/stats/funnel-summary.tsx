import { useState } from "react";
import { InfoHint } from "@/components/common/info-hint";
import { KpiStrip } from "@/components/common/kpi-strip";
import { KeyFacts } from "@/components/common/record-layout";
import { barTrack } from "@/components/ui/progress";
import { overlayVariants } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { ApplicationFunnel } from "./funnel";

/** H27: the figures of a form, with the same words in Statistics and in the application record. */
export function FunnelFigures({
  funnel: f,
  split = false,
  children,
}: {
  funnel: ApplicationFunnel;
  /**
   * Draws what takes the places as a bar, with the decisions still to send under it. A phone keeps
   * only the words: they already give every count, and the figures come first there.
   */
  split?: boolean;
  /** More facts, after the counts. */
  children?: React.ReactNode;
}) {
  const { t } = useLocale();
  const unanswered = f.acceptedSent > 0 ? t("funnelUnanswered", { count: f.acceptedSent }) : null;
  const droppedOut = [
    { label: t("funnelDeclined"), count: f.declined },
    { label: t("funnelExpired"), count: f.expired },
    { label: t("funnelLeftWaitlist"), count: f.leftWaitlist },
  ].filter(({ count }) => count > 0);
  return (
    <div className="space-y-2">
      <KpiStrip
        label={t("statisticsOverviewPanel")}
        items={[
          {
            id: "submitted",
            label: t("funnelSubmitted"),
            value: f.total,
            context: f.drafts > 0 ? t("nonDraftHint", { n: f.drafts }) : null,
          },
          { id: "review", label: t("funnelInReview"), value: f.inReview },
          {
            id: "accepted",
            label: t("funnelAccepted"),
            value: f.acceptedTotal,
            context: split ? null : unanswered,
          },
          { id: "confirmed", label: t("funnelConfirmed"), value: f.confirmed },
          {
            id: "places",
            label: t("funnelPlacesShort"),
            value:
              f.capacity === null ? (
                f.placesTaken
              ) : (
                <>
                  {f.placesTaken}
                  <span className="text-muted-foreground font-normal"> / {f.capacity}</span>
                </>
              ),
            meter: f.capacity && !split ? f.placesTaken / f.capacity : undefined,
          },
        ]}
      />
      {split && <PlacesSplit funnel={f} unanswered={unanswered} />}
      <KeyFacts>
        {f.rejectedTotal > 0 && <Count label={t("funnelRejected")} count={f.rejectedTotal} />}
        {droppedOut.length > 0 && (
          <span className="flex items-center gap-2">
            <Count
              label={t("funnelDroppedOut")}
              count={droppedOut.reduce((sum, { count }) => sum + count, 0)}
            />
            <InfoHint label={t("funnelDroppedOut")}>
              <ul className="space-y-0.5">
                {droppedOut.map(({ label, count }) => (
                  <li key={label} className="flex justify-between gap-2">
                    {label}
                    <strong className="tabular-nums">{count}</strong>
                  </li>
                ))}
              </ul>
            </InfoHint>
          </span>
        )}
        {f.waitlist > 0 && <Count label={t("waitlist")} count={f.waitlist} />}
      </KeyFacts>
      {children}
    </div>
  );
}

function Count({ label, count }: { label: string; count: number }) {
  return (
    <span className="flex items-center gap-2">
      {label}
      <span className="font-semibold tabular-nums">{count}</span>
    </span>
  );
}

function PlacesSplit({
  funnel: f,
  unanswered,
}: {
  funnel: ApplicationFunnel;
  unanswered: string | null;
}) {
  const { t } = useLocale();
  const waves = [...new Set(f.internalDecisionsByWave.map(({ wave }) => wave))].sort(
    (a, b) => a - b,
  );
  const byWave = waves.length > 1 ? f.internalDecisionsByWave : [];
  const waveColors = new Map(
    waves.map((wave, index) => {
      const strength = 100 - (30 * index) / Math.max(waves.length - 1, 1);
      return [wave, `color-mix(in oklch, var(--warning) ${strength}%, var(--background))`];
    }),
  );
  const acceptedWaves = byWave
    .filter(({ status }) => status === "accepted_internal")
    .map(({ wave, count }) => ({
      key: `wave-${wave}`,
      label: t("decisionWave", { wave }),
      n: count,
      color: "bg-warning",
      backgroundColor: waveColors.get(wave),
    }));
  const unsent = [
    { status: "accepted_internal", label: t("funnelAccepted"), n: f.acceptedUnsent },
    { status: "waitlist_internal", label: t("waitlist"), n: f.waitlistUnsent },
    { status: "rejected_internal", label: t("funnelRejected"), n: f.rejectedUnsent },
  ].filter(({ n }) => n > 0);
  const ungrouped = f.acceptedUnsent - acceptedWaves.reduce((sum, segment) => sum + segment.n, 0);
  // H27: internal decisions reserve capacity too.
  const places: Array<{
    key: string;
    label: string;
    n: number;
    color: string;
    backgroundColor?: string;
  }> = [
    { key: "confirmed", label: t("funnelConfirmed"), n: f.confirmed, color: "bg-success" },
    { key: "awaiting", label: t("funnelAwaiting"), n: f.acceptedSent, color: "bg-success/50" },
    ...acceptedWaves,
    { key: "unsent", label: t("funnelAcceptedUnsent"), n: ungrouped, color: "bg-warning" },
  ];
  const scale = Math.max(f.capacity ?? 0, f.placesTaken, 1);
  const free = f.capacity === null ? 0 : Math.max(f.capacity - f.placesTaken, 0);
  const hoverable = [
    ...places,
    ...(free > 0
      ? [
          {
            key: "free",
            label: t("funnelFreePlaces"),
            n: free,
            color: "bg-border",
            backgroundColor: undefined,
          },
        ]
      : []),
  ];
  const [hover, setHover] = useState<{ x: number; y: number; key: string } | null>(null);
  const hovered = hover ? hoverable.find((segment) => segment.key === hover.key) : null;
  return (
    <div className="space-y-2 pt-1">
      <div
        role="img"
        aria-label={`${t("funnelPlaces")}: ${f.placesTaken}${f.capacity === null ? "" : ` / ${f.capacity}`}`}
        className={cn(barTrack(), "relative flex gap-px max-sm:hidden")}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const key = (event.target as HTMLElement).dataset.segment;
          setHover(key ? { x: event.clientX, y: event.clientY, key } : null);
        }}
      >
        {hoverable
          .filter((segment) => segment.n > 0)
          .map((segment) => (
            <div
              key={segment.key}
              className={segment.color}
              data-segment={segment.key}
              style={{
                width: `${(segment.n / scale) * 100}%`,
                backgroundColor: segment.backgroundColor,
              }}
            />
          ))}
        {f.capacity !== null && f.placesTaken > f.capacity && (
          <div
            className="bg-foreground absolute inset-y-0 w-0.5"
            style={{ left: `${(f.capacity / scale) * 100}%` }}
          />
        )}
      </div>
      {/* ui/tooltip anchors to a trigger element, so it cannot follow the pointer over these unfocusable segments. */}
      {hover && hovered && (
        <div
          role="tooltip"
          className={cn(
            overlayVariants({ elevation: "floating" }),
            "pointer-events-none fixed z-overlay flex items-center gap-2 px-2.5 py-2 text-xs",
          )}
          style={{ left: hover.x + 12, top: hover.y + 16 }}
        >
          <span
            className={cn("size-2.5 rounded-full", hovered.color)}
            style={{ backgroundColor: hovered.backgroundColor }}
          />
          <span>{hovered.label}</span>
          <strong className="tabular-nums">{hovered.n}</strong>
        </div>
      )}
      <KeyFacts>
        {unanswered && (
          <span className="flex items-center gap-(--space-related)">
            <FunnelSwatches awaitingReply />
            {unanswered}
          </span>
        )}
        {unsent.map(({ status, label, n }) => {
          const accepted = status === "accepted_internal";
          const entries = byWave.filter((entry) => entry.status === status);
          return (
            <span key={status} className="flex items-center gap-(--space-related)">
              {accepted && (
                <FunnelSwatches colors={entries.map(({ wave }) => waveColors.get(wave))} />
              )}
              {`${label}, ${t("statUnsentCount", { n })}`}
              {entries.length > 0 && (
                <WaveCounts
                  label={`${label}, ${t("pendingDecisionsByWave")}`}
                  waves={entries}
                  waveColors={accepted ? waveColors : undefined}
                />
              )}
            </span>
          );
        })}
      </KeyFacts>
    </div>
  );
}

function FunnelSwatches({
  colors,
  awaitingReply = false,
}: {
  colors?: Array<string | undefined>;
  awaitingReply?: boolean;
}) {
  const swatches = colors?.length ? colors : [undefined];
  return (
    <span aria-hidden="true" data-slot="funnel-swatches" className="flex shrink-0 max-sm:hidden">
      {swatches.map((backgroundColor) => (
        <span
          key={backgroundColor ?? "default"}
          className={cn(
            "ring-background -ms-1 size-1.5 shrink-0 rounded-full ring-1 first:ms-0",
            awaitingReply ? "bg-success/50" : "bg-warning",
          )}
          style={{ backgroundColor }}
        />
      ))}
    </span>
  );
}

function WaveCounts({
  label,
  waves,
  waveColors,
}: {
  label: string;
  waves: Array<{ wave: number; count: number }>;
  waveColors?: Map<number, string>;
}) {
  const { t } = useLocale();
  return (
    <InfoHint label={label}>
      <ul className="space-y-0.5">
        {waves.map(({ wave, count }) => (
          <li key={wave} className="flex items-center gap-(--space-related)">
            {waveColors && (
              <span
                aria-hidden="true"
                className="size-1.5 shrink-0 rounded-full bg-warning"
                style={{ backgroundColor: waveColors.get(wave) }}
              />
            )}
            <span>{t("decisionWave", { wave })}</span>
            <strong className="ms-auto ps-2 tabular-nums">{count}</strong>
          </li>
        ))}
      </ul>
    </InfoHint>
  );
}
