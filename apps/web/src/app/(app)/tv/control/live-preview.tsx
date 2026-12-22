"use client";

import { LiveScreen } from "@/app/(public)/tv/live-screen";
import { LoadFailure } from "@/components/common/load-failure";
import type { PublicSponsor } from "@/components/public/public-types";
import { Skeleton } from "@/components/ui/skeleton";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { logisticsApi } from "@/lib/logistics";
import { getPublicEvent } from "@/lib/public-content";
import { type LiveScreenConfig, readTvVenueConfig } from "@/lib/tv";
import { cn } from "@/lib/utils";

export function LiveModePreview({ config }: { config: LiveScreenConfig }) {
  const { t } = useLocale();
  const { data, error, reload } = useServerResource(["tv", "draft-preview"], async (signal) => {
    const [event, schedule, sponsorResult, venue] = await Promise.all([
      getPublicEvent(),
      logisticsApi.publicSchedule(),
      api.get<{ items: PublicSponsor[] }>("/api/public/sponsors?kind=sponsor", { signal }),
      readTvVenueConfig(),
    ]);
    return { event, schedule: schedule.items, sponsors: sponsorResult.items, venue };
  });

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="type-label">{t("draftPreviewLabel")}</span>
      </div>
      <div
        className={cn(
          "aspect-video w-full overflow-hidden rounded-surface border",
          !error && "bg-print-dark",
        )}
      >
        {data ? (
          <div className="pointer-events-none h-full w-full">
            <LiveScreen
              config={config}
              event={data.event}
              schedule={data.schedule}
              sponsors={data.sponsors}
              venue={data.venue}
              fill
            />
          </div>
        ) : error ? (
          <LoadFailure
            className="h-full"
            title={t("draftPreviewUnavailable")}
            error={error}
            onRetry={reload}
          />
        ) : (
          <Skeleton className="h-full w-full rounded-none" />
        )}
      </div>
    </div>
  );
}
