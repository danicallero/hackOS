import { useState } from "react";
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
  const waveColors = new Map(
    waves.map((wave, index) => {
      const strength = 100 - (30 * index) / Math.max(waves.length - 1, 1);
      return [wave, `color-mix(in oklch, var(--warning) ${strength}%, var(--background))`];
    }),
  );
  function segmentsFor(status: (typeof f.internalDecisionsByWave)[number]["status"]) {
    return f.internalDecisionsByWave
      .filter((entry) => entry.status === status)
      .map(({ wave, count }) => ({
        key: `wave-${wave}`,
        label: t("decisionWave", { wave }),
        n: count,
        color: "bg-warning",
        backgroundColor: waveColors.get(wave),
      }));
  }
  const acceptedWaves = segmentsFor("accepted_internal");
  const items = [
    { key: "review", label: t("funnelInReview"), value: f.inReview, lines: [] },
    {
      key: "waitlist",
      label: t("waitlist"),
      value: f.waitlist,
      waveSegments: segmentsFor("waitlist_internal"),
      waveLabel: t("waitlistUnsentStatus"),
      lines: lines([
        f.waitlistUnsent > 0 ? t("statUnsentCount", { n: f.waitlistUnsent }) : null,
        f.leftWaitlist > 0 ? `${f.leftWaitlist} ${t("funnelLeftWaitlist").toLowerCase()}` : null,
      ]),
    },
    {
      key: "accepted",
      label: t("funnelAccepted"),
      value: f.acceptedTotal,
      waveSegments: acceptedWaves,
      waveLabel: t("funnelAcceptedUnsent"),
      lines: lines([
        f.acceptedUnsent > 0 ? t("statUnsentCount", { n: f.acceptedUnsent }) : null,
        f.acceptedSent > 0 ? `${f.acceptedSent} ${t("funnelAwaiting").toLowerCase()}` : null,
      ]),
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
      waveSegments: segmentsFor("rejected_internal"),
      waveLabel: t("rejectedUnsentStatus"),
      lines: lines([f.rejectedUnsent > 0 ? t("statUnsentCount", { n: f.rejectedUnsent }) : null]),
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
    { key: "awaiting", label: t("funnelAwaiting"), n: f.acceptedSent, color: "bg-success/55" },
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
    <div className={cn("space-y-5", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div>
          <div className="text-3xl font-semibold tabular-nums">{f.total}</div>
          <div className="text-muted-foreground text-sm">
            {t("submittedApplications")}
            {f.drafts > 0 && ` · ${t("nonDraftHint", { n: f.drafts })}`}
          </div>
        </div>
        <div className="sm:text-right">
          <div className="text-3xl font-semibold tabular-nums">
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
      {hover && hovered && (
        <div
          role="tooltip"
          className="bg-popover text-popover-foreground pointer-events-none fixed z-50 flex items-center gap-2 rounded-[7px] border px-2.5 py-2 text-[13px] shadow-lg"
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
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => (
          <div key={item.key} className="min-w-0">
            <dt className="text-muted-foreground text-sm">{item.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{item.value}</dd>
            {item.lines.map((line) => (
              <p key={line} className="text-muted-foreground text-xs">
                {line}
              </p>
            ))}
            {item.waveSegments && item.waveSegments.length > 0 && (
              <ul aria-label={item.waveLabel} className="mt-1 space-y-0.5">
                {item.waveSegments.map((segment) => (
                  <li
                    key={segment.key}
                    className="text-muted-foreground flex items-center gap-1.5 text-xs"
                  >
                    <span
                      aria-hidden="true"
                      className={cn("size-2 shrink-0 rounded-full", segment.color)}
                      style={{ backgroundColor: segment.backgroundColor }}
                    />
                    <span>
                      {segment.label} · <span className="tabular-nums">{segment.n}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </dl>
    </div>
  );
}
