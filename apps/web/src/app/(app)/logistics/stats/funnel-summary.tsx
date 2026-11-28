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
    { key: "review", label: t("funnelInReview"), value: f.inReview, color: "bg-info", lines: [] },
    { key: "waitlist", label: t("waitlist"), value: f.waitlist, color: "bg-info", lines: [] },
    {
      key: "accepted",
      label: t("funnelAccepted"),
      value: f.acceptedTotal,
      color: "bg-success/45",
      lines: lines([
        f.acceptedUnsent > 0 ? t("statUnsentCount", { n: f.acceptedUnsent }) : null,
        f.acceptedSent > 0 ? `${f.acceptedSent} ${t("funnelAwaiting").toLowerCase()}` : null,
      ]),
    },
    {
      key: "confirmed",
      label: t("funnelConfirmed"),
      value: f.confirmed,
      color: "bg-success",
      lines: [],
    },
    {
      key: "rejected",
      label: t("funnelRejected"),
      value: f.rejectedTotal,
      color: "bg-destructive/60",
      lines: lines([f.rejectedUnsent > 0 ? t("statUnsentCount", { n: f.rejectedUnsent }) : null]),
    },
    {
      key: "dropped",
      label: t("funnelDroppedOut"),
      value: f.declined + f.expired + f.leftWaitlist,
      color: "bg-muted-foreground/50",
      lines: lines([
        f.declined > 0 ? `${f.declined} ${t("funnelDeclined").toLowerCase()}` : null,
        f.expired > 0 ? `${f.expired} ${t("funnelExpired").toLowerCase()}` : null,
        f.leftWaitlist > 0 ? `${f.leftWaitlist} ${t("funnelLeftWaitlist").toLowerCase()}` : null,
      ]),
    },
  ];
  const bar = [
    { key: "review", n: f.inReview, color: "bg-info" },
    { key: "waitlist", n: f.waitlist, color: "bg-info/40" },
    { key: "pending", n: f.acceptedUnsent + f.acceptedSent, color: "bg-success/45" },
    { key: "confirmed", n: f.confirmed, color: "bg-success" },
    { key: "rejected", n: f.rejectedTotal, color: "bg-destructive/60" },
    { key: "dropped", n: f.declined + f.expired + f.leftWaitlist, color: "bg-muted-foreground/50" },
  ];
  return (
    <div className={cn("space-y-5", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div>
          <div className="text-3xl font-semibold tabular-nums">
            {f.placesTaken}
            {f.capacity !== null && (
              <span className="text-muted-foreground font-normal"> / {f.capacity}</span>
            )}
          </div>
          <div className="text-muted-foreground text-sm">{t("funnelPlaces")}</div>
        </div>
        <div className="sm:text-right">
          <div className="text-3xl font-semibold tabular-nums">{f.total}</div>
          <div className="text-muted-foreground text-sm">
            {t("submittedApplications")}
            {f.drafts > 0 && ` · ${t("nonDraftHint", { n: f.drafts })}`}
          </div>
        </div>
      </div>
      <div className="bg-muted flex h-3 gap-px overflow-hidden rounded-full">
        {bar
          .filter((segment) => segment.n > 0)
          .map((segment) => (
            <div
              key={segment.key}
              className={segment.color}
              style={{ width: `${(segment.n / Math.max(f.total, 1)) * 100}%` }}
            />
          ))}
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => (
          <div key={item.key} className="min-w-0">
            <dt className="text-muted-foreground flex items-center gap-2 text-sm">
              <span className={cn("size-2.5 shrink-0 rounded-full", item.color)} />
              {item.label}
            </dt>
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
