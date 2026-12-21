import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { useState } from "react";
import { IconButton } from "@/components/common/icon-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { ApplicationFunnel } from "./funnel";

/**
 * H27 funnel summary. Open layout: total, the figures that matter, and a
 * places bar against capacity. Discards are listed by reason because "we
 * rejected them", "they declined their place" and "they left the waitlist"
 * mean different things (the last never had a place).
 */
export function FunnelSummary({
  funnel: f,
  className,
}: {
  funnel: ApplicationFunnel;
  className?: string;
}) {
  const { t } = useLocale();
  const lines = (parts: Array<string | null>) => parts.filter((p): p is string => p !== null);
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
  const items = [
    { key: "review", label: t("funnelInReview"), value: f.inReview, lines: [] },
    {
      key: "waitlist",
      label: t("waitlist"),
      value: f.waitlist,
      unsent: f.waitlistUnsent,
      waves: byWave.filter((entry) => entry.status === "waitlist_internal"),
      lines: lines([
        f.leftWaitlist > 0 ? `${f.leftWaitlist} ${t("funnelLeftWaitlist").toLowerCase()}` : null,
      ]),
    },
    {
      key: "accepted",
      label: t("funnelAccepted"),
      value: f.acceptedTotal,
      unsent: f.acceptedUnsent,
      waves: byWave.filter((entry) => entry.status === "accepted_internal"),
      awaitingReply: f.acceptedSent,
      lines: [],
    },
    {
      key: "confirmed",
      label: t("funnelConfirmed"),
      value: f.confirmed,
      lines: [],
    },
    {
      key: "rejected",
      label: t("funnelRejected"),
      value: f.rejectedTotal,
      unsent: f.rejectedUnsent,
      waves: byWave.filter((entry) => entry.status === "rejected_internal"),
      lines: [],
    },
    {
      key: "dropped",
      label: t("funnelDroppedOut"),
      value: f.declined + f.expired,
      lines: lines([
        f.declined > 0 ? `${f.declined} ${t("funnelDeclined").toLowerCase()}` : null,
        f.expired > 0 ? `${f.expired} ${t("funnelExpired").toLowerCase()}` : null,
      ]),
    },
  ];
  const ungrouped = f.acceptedUnsent - acceptedWaves.reduce((sum, segment) => sum + segment.n, 0);
  // H27: sent acceptances and confirmations are green. Internal decisions
  // reserve capacity too, with amber segments for the pending waves.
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
            color: "bg-muted",
            backgroundColor: undefined,
          },
        ]
      : []),
  ];
  const [hover, setHover] = useState<{ x: number; y: number; key: string } | null>(null);
  const hovered = hover ? hoverable.find((segment) => segment.key === hover.key) : null;
  return (
    <div className={cn("space-y-(--page-section-gap)", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-(--page-section-gap) gap-y-2">
        <div>
          <div className="text-2xl font-semibold tabular-nums">{f.total}</div>
          <div className="text-muted-foreground text-sm">
            {t("submittedApplications")}
            {f.drafts > 0 && ` · ${t("nonDraftHint", { n: f.drafts })}`}
          </div>
        </div>
        <div className="sm:text-right">
          <div className="text-2xl font-semibold tabular-nums">
            {f.placesTaken}
            {f.capacity !== null && (
              <span className="text-muted-foreground font-normal"> / {f.capacity}</span>
            )}
          </div>
          <div className="text-muted-foreground text-sm">{t("funnelPlaces")}</div>
        </div>
      </div>
      <div
        role="img"
        aria-label={`${t("funnelPlaces")}: ${f.placesTaken}${f.capacity === null ? "" : ` / ${f.capacity}`}`}
        className="bg-muted relative flex h-3 gap-px overflow-hidden rounded-full"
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
      {/* A cursor-following readout over unfocusable bar segments: ui/tooltip anchors to a trigger element, so it cannot follow the pointer. */}
      {hover && hovered && (
        <div
          role="tooltip"
          className="bg-popover text-popover-foreground pointer-events-none fixed z-overlay flex items-center gap-2 rounded-control border px-2.5 py-2 text-meta shadow-overlay"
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
      <dl className="grid grid-cols-2 gap-x-(--page-section-gap) gap-y-(--page-section-gap) sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => (
          <div key={item.key} className="min-w-0">
            <dt className="text-muted-foreground text-sm">{item.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{item.value}</dd>
            {Boolean(item.unsent) && (
              <div className="text-muted-foreground flex items-center gap-1 text-xs">
                <span className="relative">
                  {item.key === "accepted" && (
                    <FunnelSwatches colors={item.waves?.map(({ wave }) => waveColors.get(wave))} />
                  )}
                  {t("statUnsentCount", { n: item.unsent ?? 0 })}
                </span>
                {item.waves && item.waves.length > 0 && (
                  <WaveCountTooltip
                    label={`${item.label} · ${t("pendingDecisionsByWave")}`}
                    waves={item.waves}
                    waveColors={item.key === "accepted" ? waveColors : undefined}
                  />
                )}
              </div>
            )}
            {Boolean(item.awaitingReply) && (
              <p className="text-muted-foreground text-xs">
                <span className="relative">
                  <FunnelSwatches awaitingReply />
                  {item.awaitingReply} {t("funnelAwaiting").toLowerCase()}
                </span>
              </p>
            )}
            {item.lines.map((line) => (
              <p key={line} className="text-muted-foreground text-xs">
                {line}
              </p>
            ))}
          </div>
        ))}
      </dl>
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
  // Capped so the hanging dots stay inside the card padding.
  const swatches = colors?.length ? colors.slice(0, 3) : [undefined];
  return (
    <span
      aria-hidden="true"
      data-slot="funnel-swatches"
      className="pointer-events-none absolute end-full top-1/2 me-1 flex -translate-y-1/2"
    >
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

function WaveCountTooltip({
  label,
  waves,
  waveColors,
}: {
  label: string;
  waves: Array<{ wave: number; count: number }>;
  waveColors?: Map<number, string>;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <IconButton
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground -my-1"
          label={label}
          onClick={(event) => {
            event.preventDefault();
            setOpen(true);
          }}
        >
          <InfoIcon className="size-3" aria-hidden="true" />
        </IconButton>
      </TooltipTrigger>
      <TooltipContent sideOffset={4}>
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
      </TooltipContent>
    </Tooltip>
  );
}
