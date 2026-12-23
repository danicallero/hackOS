"use client";

import type { CampaignRender } from "@hackos/shared/campaigns";
import { LoadFailure } from "@/components/common/load-failure";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { usePrivateFile } from "@/hooks/use-private-file";
import { campaignFilePath } from "@/lib/campaign-pieces";
import { useLocale } from "@/lib/i18n";

export function RenderPreview({
  render,
  assetId,
  title,
  downloading,
  onDownload,
  onClose,
}: {
  render: CampaignRender;
  assetId: number;
  title: string;
  downloading: boolean;
  onDownload: () => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      size="lg"
      title={title}
      footer={
        <Button type="button" variant="outline" loading={downloading} onClick={onDownload}>
          {t("campaignDownloadFile")}
        </Button>
      }
    >
      <PreviewFile render={render} assetId={assetId} title={title} />
    </Modal>
  );
}

function PreviewFile({
  render,
  assetId,
  title,
}: {
  render: CampaignRender;
  assetId: number;
  title: string;
}) {
  const { t } = useLocale();
  const file = usePrivateFile(campaignFilePath(render.campaignId, assetId));
  if (file.status === "loading") {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <Spinner className="size-6" />
      </div>
    );
  }
  if (file.status === "error") {
    return (
      <LoadFailure
        title={t("couldNotLoadCampaignFile")}
        error={file.error}
        onRetry={file.reload}
        retrying={false}
      />
    );
  }
  const className = "mx-auto max-h-[65dvh] max-w-full rounded-control border object-contain";
  return render.output === "mp4" ? (
    // biome-ignore lint/a11y/useMediaCaption: the videos have no sound.
    <video src={file.url} controls playsInline aria-label={title} className={className} />
  ) : (
    // biome-ignore lint/performance/noImgElement: a private file in memory, which next/image cannot fetch.
    <img src={file.url} alt={title} className={className} />
  );
}
