import { useId } from "react";
import { type StatTone, statToneSurfaceClass } from "@/components/common/stat-card";
import { Section } from "@/components/ui/surface";
import { cn } from "@/lib/utils";

/**
 * A bounded statistics pane (H27). Its heading row has one fixed height, with or
 * without a state or controls, so panes side by side keep their titles level.
 */
export function StatPanel({
  title,
  state,
  action,
  tone = "neutral",
  className,
  children,
}: {
  title: string;
  state?: React.ReactNode;
  action?: React.ReactNode;
  tone?: StatTone;
  className?: string;
  children: React.ReactNode;
}) {
  const titleId = useId();
  return (
    <Section
      padding="none"
      aria-labelledby={titleId}
      className={cn("flex h-full min-w-0 flex-col", statToneSurfaceClass[tone], className)}
    >
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        {/* Tall enough for the chart type switch (a control plus its 2 px track), so
            panes with and without it keep their titles level. */}
        <div className="flex min-h-[calc(var(--control-height-default)+0.25rem)] items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <h2 id={titleId} className="type-section-title truncate">
              {title}
            </h2>
            {state && <div className="shrink-0">{state}</div>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </div>
      </div>
      <div className="min-w-0 flex-1 p-4 sm:p-5">{children}</div>
    </Section>
  );
}
