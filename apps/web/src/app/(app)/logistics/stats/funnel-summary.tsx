import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { ApplicationFunnel } from "./funnel";

/**
 * H27 funnel summary. Open layout, no per-metric boxes: what still needs a
 * decision leads, then outcomes, then a places bar against capacity.
 */
export function FunnelSummary({
  funnel: f,
  className,
}: {
  funnel: ApplicationFunnel;
  className?: string;
}) {
  const { t } = useLocale();
  const hint = (parts: Array<string | null>) => parts.filter(Boolean).join(" · ") || undefined;
  const items: Array<{
    key: string;
    label: string;
    value: number;
    hint?: string;
    emphasis?: "todo" | "success";
  }> = [
    { key: "review", label: t("funnelInReview"), value: f.inReview, emphasis: "todo" },
    { key: "waitlist", label: t("waitlist"), value: f.waitlist, emphasis: "todo" },
    {
      key: "accepted",
      label: t("funnelAccepted"),
      value: f.acceptedTotal,
      hint: hint([
        f.acceptedUnsent > 0 ? t("statUnsentCount", { n: f.acceptedUnsent }) : null,
        f.acceptedSent > 0 ? t("funnelAwaitingReply", { n: f.acceptedSent }) : null,
      ]),
    },
    { key: "confirmed", label: t("funnelConfirmed"), value: f.confirmed, emphasis: "success" },
    {
      key: "discarded",
      label: t("funnelDiscarded"),
      value: f.rejectedTotal + f.declined + f.expired,
      hint: hint([
        f.rejectedTotal > 0
          ? `${t("statDeclinedCount", { n: f.rejectedTotal })}${
              f.rejectedUnsent > 0 ? ` (${t("statUnsentCount", { n: f.rejectedUnsent })})` : ""
            }`
          : null,
        f.declined > 0 ? t("statDeclinedPlaces", { n: f.declined }) : null,
        f.expired > 0 ? t("statExpiredCount", { n: f.expired }) : null,
      ]),
    },
  ];
  const scale = Math.max(f.capacity ?? 0, f.placesTaken, 1);
  const pct = (n: number) => `${(n / scale) * 100}%`;
  return (
    <section className={cn("space-y-6 border-y py-6", className)}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-4xl font-semibold tabular-nums">{f.total}</span>
        <span className="text-muted-foreground text-sm">
          {t("submittedApplications")}
          {f.drafts > 0 && ` · ${t("nonDraftHint", { n: f.drafts })}`}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
        {items.map((item) => (
          <div key={item.key} className="min-w-0">
            <dt className="text-muted-foreground text-sm">{item.label}</dt>
            <dd
              className={cn(
                "text-2xl font-semibold tabular-nums",
                item.emphasis === "success" && "text-success",
                item.emphasis === "todo" && item.value > 0 && "text-info",
              )}
            >
              {item.value}
            </dd>
            {item.hint && <p className="text-muted-foreground mt-0.5 text-xs">{item.hint}</p>}
          </div>
        ))}
      </dl>
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
          <span className="text-muted-foreground">{t("funnelPlaces")}</span>
          <span className="tabular-nums">
            <span className="font-semibold">{f.placesTaken}</span>
            {f.capacity !== null && <span className="text-muted-foreground"> / {f.capacity}</span>}
            {f.freePlaces !== null && (
              <span
                className={cn(
                  "ml-3 text-xs",
                  f.freePlaces < 0 ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {t("funnelFreePlaces", { n: f.freePlaces })}
              </span>
            )}
          </span>
        </div>
        <div className="bg-muted relative flex h-2 overflow-hidden rounded-full">
          <div className="bg-success" style={{ width: pct(f.confirmed) }} />
          <div className="bg-info" style={{ width: pct(f.acceptedSent) }} />
          <div className="bg-info/40" style={{ width: pct(f.acceptedUnsent) }} />
          {f.capacity !== null && f.placesTaken > f.capacity && (
            <div
              className="bg-foreground absolute inset-y-0 w-0.5"
              style={{ left: pct(f.capacity) }}
            />
          )}
        </div>
        <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {[
            ["bg-success", `${f.confirmed} ${t("funnelConfirmed").toLowerCase()}`, f.confirmed],
            ["bg-info", t("funnelAwaitingReply", { n: f.acceptedSent }), f.acceptedSent],
            ["bg-info/40", t("statUnsentCount", { n: f.acceptedUnsent }), f.acceptedUnsent],
          ]
            .filter(([, , n]) => (n as number) > 0)
            .map(([color, label]) => (
              <li key={label as string} className="flex items-center gap-1.5">
                <span className={cn("size-2 rounded-full", color as string)} />
                {label}
              </li>
            ))}
        </ul>
      </div>
    </section>
  );
}
