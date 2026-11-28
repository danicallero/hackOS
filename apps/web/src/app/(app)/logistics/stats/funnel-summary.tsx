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
  const items = [
    { key: "review", label: t("funnelInReview"), value: f.inReview, lines: [] },
    {
      key: "waitlist",
      label: t("waitlist"),
      value: f.waitlist,
      lines: lines([
        f.leftWaitlist > 0 ? `${f.leftWaitlist} ${t("funnelLeftWaitlist").toLowerCase()}` : null,
      ]),
    },
    {
      key: "accepted",
      label: t("funnelAccepted"),
      value: f.acceptedTotal,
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
  // Occupancy: the whole bar is the capacity; segments are the places taken.
  const places = [
    { key: "confirmed", label: t("funnelConfirmed"), n: f.confirmed, color: "bg-success" },
    { key: "awaiting", label: t("funnelAwaiting"), n: f.acceptedSent, color: "bg-success/55" },
    {
      key: "unsent",
      label: t("funnelAcceptedUnsent"),
      n: f.acceptedUnsent,
      color: "bg-success/25",
    },
  ];
  const scale = Math.max(f.capacity ?? 0, f.placesTaken, 1);
  const free = f.capacity === null ? 0 : Math.max(f.capacity - f.placesTaken, 0);
  const hoverable = [
    ...places,
    ...(free > 0
      ? [{ key: "free", label: t("funnelFreePlaces"), n: free, color: "bg-muted" }]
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
              style={{ width: `${(segment.n / scale) * 100}%` }}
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
          <span className={cn("size-2.5 rounded-full", hovered.color)} />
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
          </div>
        ))}
      </dl>
    </div>
  );
}
