"use client";

import { ImageBrokenIcon } from "@phosphor-icons/react/dist/csr/ImageBroken";
import { Skeleton } from "@/components/ui/skeleton";
import { usePrivateFile } from "@/hooks/use-private-file";
import { apiErrorText } from "@/lib/api-error-text";
import { campaignFilePath } from "@/lib/campaign-pieces";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** An uploaded image, whole over a neutral ground that a logo of any color stands out from. */
export function CampaignImage({
  campaignId,
  assetId,
  alt,
  className,
}: {
  campaignId: number;
  assetId: number;
  alt: string;
  className?: string;
}) {
  const { t } = useLocale();
  const file = usePrivateFile(campaignFilePath(campaignId, assetId));
  const box = cn("aspect-square w-full rounded-control border", className);
  if (file.status === "loading") return <Skeleton className={box} />;
  if (file.status === "error") {
    return (
      <span className={cn(box, "text-muted-foreground flex items-center justify-center bg-muted")}>
        <ImageBrokenIcon aria-hidden="true" className="size-5" />
        <span className="sr-only">
          {alt} {apiErrorText(file.error, t, t("couldNotLoadCampaignFile"))}
        </span>
      </span>
    );
  }
  return (
    // biome-ignore lint/performance/noImgElement: a private file in memory, which next/image cannot fetch.
    <img src={file.url} alt={alt} className={cn(box, "bg-muted object-contain p-1")} />
  );
}
