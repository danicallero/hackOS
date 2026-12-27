"use client";

import { CAMPAIGN_RENDER_IMAGE_MAX_BYTES } from "@hackos/shared/campaign-render";
import type { CampaignAsset } from "@hackos/shared/campaigns";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useEffect, useRef, useState } from "react";
import { EmptyLine } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Spinner } from "@/components/ui/spinner";
import { surfaceVariants } from "@/components/ui/surface";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { expireCampaignAssets } from "@/lib/campaign-assets";
import { campaignImagesKey, piecesApi } from "@/lib/campaign-pieces";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { peekServerState } from "@/lib/server-state";
import { cn } from "@/lib/utils";
import { CampaignImage } from "./campaign-image";

const MAX_MB = CAMPAIGN_RENDER_IMAGE_MAX_BYTES / 1024 / 1024;
const SHOWN = 12;

/** What can be chosen, and uploaded, for one use of an image. */
export interface ImageUse {
  accept: string;
  hint: MessageKey;
  allows: (asset: CampaignAsset) => boolean;
}

/** Chooses one of the campaign's active images, or uploads another. */
export function ImagePicker({
  campaignId,
  use,
  chosen,
  onChoose,
}: {
  campaignId: number;
  use: ImageUse;
  chosen?: number;
  onChoose: (asset: CampaignAsset) => void;
}) {
  const { t } = useLocale();
  const images = useServerResource(campaignImagesKey(campaignId), (signal) =>
    piecesApi.images(campaignId, signal),
  );
  const [shown, setShown] = useState(SHOWN);
  const choices = images.data?.filter(use.allows);
  // A slow upload must not replace what was chosen after it, nor choose once the picker is gone.
  const turn = useRef(0);
  useEffect(
    () => () => {
      turn.current += 1;
    },
    [],
  );

  function choose(asset: CampaignAsset) {
    turn.current += 1;
    onChoose(asset);
  }

  async function upload(file: File) {
    turn.current += 1;
    const asked = turn.current;
    const asset = await piecesApi.uploadImage(campaignId, file);
    const listed = peekServerState<CampaignAsset[]>(campaignImagesKey(campaignId));
    // The same bytes answer with the file that is already there.
    if (listed) images.mutate([asset, ...listed.filter(({ id }) => id !== asset.id)]);
    expireCampaignAssets(campaignId);
    if (turn.current === asked) onChoose(asset);
  }

  return (
    <div className={cn(surfaceVariants({ padding: "compact" }), "space-y-3")}>
      <ImageUpload use={use} onUpload={upload} />
      {images.loading && <Spinner className="size-5" />}
      {!images.data && images.error !== null && (
        <LoadFailure
          title={t("couldNotLoadCampaignImages")}
          error={images.error}
          onRetry={images.reload}
        />
      )}
      {choices?.length === 0 && <EmptyLine>{t("noCampaignImages")}</EmptyLine>}
      {choices && choices.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-3">
          {choices.slice(0, shown).map((asset) => (
            <li key={asset.id} className="min-w-0">
              <PlainButton
                type="button"
                aria-pressed={asset.id === chosen}
                onClick={() => choose(asset)}
                className={cn(
                  "button-interaction block w-full rounded-control p-1 text-left hover:bg-muted",
                  asset.id === chosen && "bg-primary/10 ring-1 ring-primary",
                )}
              >
                <CampaignImage campaignId={campaignId} assetId={asset.id} alt="" />
                <span className="mt-1 block truncate text-xs">{asset.fileName}</span>
              </PlainButton>
            </li>
          ))}
        </ul>
      )}
      {choices && choices.length > shown && (
        <Button type="button" variant="link" onClick={() => setShown(shown + SHOWN)}>
          {t("loadMore")}
        </Button>
      )}
    </div>
  );
}

function ImageUpload({
  use,
  onUpload,
}: {
  use: ImageUse;
  onUpload: (file: File) => Promise<void>;
}) {
  const { t } = useLocale();
  const picker = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function upload(file: File) {
    setFailure(null);
    if (file.size > CAMPAIGN_RENDER_IMAGE_MAX_BYTES) {
      setFailure(t("fileTooLarge", { maxMb: MAX_MB }));
      return;
    }
    setUploading(true);
    try {
      await onUpload(file);
    } catch (err) {
      setFailure(apiErrorText(err, t, t("uploadFailed")));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-1">
      <input
        ref={picker}
        type="file"
        accept={use.accept}
        className="hidden"
        aria-label={t("campaignUploadImage")}
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          // The same file can be chosen again after a failure.
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
      <Button
        type="button"
        variant="outline"
        loading={uploading}
        onClick={() => picker.current?.click()}
      >
        <UploadSimpleIcon aria-hidden="true" />
        {t("campaignUploadImage")}
      </Button>
      <p className="type-meta">{t(use.hint, { maxMb: MAX_MB })}</p>
      {failure && <FieldError className="pb-0">{failure}</FieldError>}
    </div>
  );
}
