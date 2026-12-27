"use client";

import type { CampaignAsset } from "@hackos/shared/campaigns";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { campaignAssetsApi, campaignFileUrl } from "@/lib/campaign-assets";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Enough to have the next row ready while scrolling. */
const NEAR = "200px";

/** A video has no `loading="lazy"`. */
function useNearScreen<T extends Element>(enabled: boolean) {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(!enabled);
  useEffect(() => {
    const element = ref.current;
    if (near || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: NEAR },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);
  return { ref, near };
}

/** Why the file does not show. In the grid the preview is inside a button, so its Retry is apart. */
export function useAssetPreview(asset: CampaignAsset) {
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  return {
    failure,
    onError: () =>
      void campaignAssetsApi.previewError(asset).then((error) => setFailure({ error })),
    retry: failure && canRetry(failure.error) ? () => setFailure(null) : null,
  };
}

type AssetPreviewState = ReturnType<typeof useAssetPreview>;

export function RetryPreview({
  asset,
  preview: { retry },
  className,
}: {
  asset: CampaignAsset;
  preview: AssetPreviewState;
  className?: string;
}) {
  const { t } = useLocale();
  if (!retry) return null;
  return (
    <Button variant="outline" onClick={retry} className={className}>
      {t("retry")} <span className="sr-only">{asset.fileName}</span>
    </Button>
  );
}

/** Beside a preview too small to say why it does not show. */
export function PreviewFailure({
  asset,
  preview,
}: {
  asset: CampaignAsset;
  preview: AssetPreviewState;
}) {
  const { t } = useLocale();
  if (!preview.failure) return null;
  return (
    <>
      <p className="type-meta">
        {apiErrorText(preview.failure.error, t, t("couldNotLoadCampaignFile"))}
      </p>
      <RetryPreview asset={asset} preview={preview} />
    </>
  );
}

/**
 * The file itself: there are no thumbnails yet. In the grid (`controls` off) an image loads when it
 * is about to be seen, and a video reads only its start.
 */
export function AssetPreview({
  asset,
  preview: { failure, onError },
  controls = false,
  className,
}: {
  asset: CampaignAsset;
  preview: AssetPreviewState;
  controls?: boolean;
  className?: string;
}) {
  const { t } = useLocale();
  const { ref, near } = useNearScreen<HTMLSpanElement>(asset.kind === "video" && !controls);
  const url = campaignFileUrl(asset);
  const media = cn("size-full object-contain", className);

  if (failure) {
    return (
      <span className="grid size-full place-content-center p-3 text-center text-pretty type-meta">
        {apiErrorText(failure.error, t, t("couldNotLoadCampaignFile"))}
      </span>
    );
  }
  if (asset.kind === "image") {
    return (
      // biome-ignore lint/performance/noImgElement: private and served by the API, which next/image cannot read.
      <img
        src={url}
        alt={controls ? asset.fileName : ""}
        width={asset.width}
        height={asset.height}
        loading={controls ? undefined : "lazy"}
        decoding="async"
        className={media}
        onError={onError}
      />
    );
  }
  return (
    <span ref={ref} className="grid size-full min-h-0 place-items-center">
      {near && (
        <video
          // The fragment draws a first frame where `preload` alone leaves it blank.
          src={controls ? url : `${url}#t=0.1`}
          preload="metadata"
          muted={!controls}
          controls={controls}
          playsInline
          aria-label={controls ? asset.fileName : undefined}
          aria-hidden={!controls}
          tabIndex={controls ? undefined : -1}
          className={media}
          onError={onError}
        />
      )}
    </span>
  );
}
