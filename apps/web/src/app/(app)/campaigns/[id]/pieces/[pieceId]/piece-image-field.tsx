"use client";

import { CAMPAIGN_RENDER_IMAGE_MAX_BYTES } from "@hackos/shared/campaign-render";
import type { CampaignAsset, CampaignRenderProblem } from "@hackos/shared/campaigns";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useRef, useState } from "react";
import { EmptyLine } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Spinner } from "@/components/ui/spinner";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { expireCampaignAssets } from "@/lib/campaign-assets";
import { campaignImagesKey, piecesApi } from "@/lib/campaign-pieces";
import { imageName, problemText } from "@/lib/campaign-template-copy";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CampaignImage } from "./campaign-image";
import { type PieceInput, pieceInputId } from "./use-piece-draft";

const ACCEPT = "image/png,image/jpeg,image/webp";
const MAX_MB = CAMPAIGN_RENDER_IMAGE_MAX_BYTES / 1024 / 1024;
const SHOWN = 12;

export function PieceImageField({
  campaignId,
  input,
  assetId,
  required,
  problem,
  readOnly,
  onChange,
}: {
  campaignId: number;
  input: PieceInput;
  assetId: number | undefined;
  required: boolean;
  problem?: CampaignRenderProblem;
  readOnly: boolean;
  onChange: (assetId: number | null) => void;
}) {
  const { t } = useLocale();
  const id = pieceInputId(input);
  const [open, setOpen] = useState(false);
  const label = imageName(input.name, t);
  const control = useRef<HTMLButtonElement>(null);

  function choose(chosen: number | null) {
    onChange(chosen);
    setOpen(false);
    // The tile or the button that was pressed is gone.
    control.current?.focus();
  }

  return (
    <fieldset
      className="grid min-w-0 gap-2 sm:col-span-2"
      aria-describedby={problem ? `${id}-error` : undefined}
      disabled={readOnly}
    >
      <legend className="type-label mb-2">
        {label}
        {!required && t("optionalSuffix")}
      </legend>
      <div className="flex items-center gap-3">
        {assetId !== undefined && (
          <CampaignImage
            campaignId={campaignId}
            assetId={assetId}
            alt={label}
            className="size-24 shrink-0"
          />
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            ref={control}
            id={id}
            type="button"
            variant="outline"
            aria-expanded={open}
            aria-controls={open ? `${id}-picker` : undefined}
            onClick={() => setOpen(!open)}
          >
            {t(assetId === undefined ? "campaignChooseImage" : "campaignChangeImage")}
          </Button>
          {assetId !== undefined && (
            <Button type="button" variant="ghost" onClick={() => choose(null)}>
              {t("remove")}
            </Button>
          )}
        </div>
      </div>
      {problem && (
        <FieldError id={`${id}-error`} className="pb-0">
          {problemText(problem, t)}
        </FieldError>
      )}
      {open && (
        <div id={`${id}-picker`}>
          <ImagePicker campaignId={campaignId} chosen={assetId} onChoose={choose} />
        </div>
      )}
    </fieldset>
  );
}

function ImagePicker({
  campaignId,
  chosen,
  onChoose,
}: {
  campaignId: number;
  chosen: number | undefined;
  onChoose: (assetId: number) => void;
}) {
  const { t } = useLocale();
  const images = useServerResource(campaignImagesKey(campaignId), (signal) =>
    piecesApi.images(campaignId, signal),
  );
  const [shown, setShown] = useState(SHOWN);

  return (
    <div className="space-y-3 rounded-surface border p-3">
      <ImageUpload
        campaignId={campaignId}
        onUploaded={(asset) => {
          // The same bytes answer with the file that is already there.
          const others = (images.data ?? []).filter(({ id }) => id !== asset.id);
          if (images.data) images.mutate([asset, ...others]);
          expireCampaignAssets(campaignId);
          onChoose(asset.id);
        }}
      />
      {images.loading && <Spinner className="size-5" />}
      {!images.data && images.error !== null && (
        <LoadFailure
          title={t("couldNotLoadCampaignImages")}
          error={images.error}
          onRetry={images.reload}
        />
      )}
      {images.data?.length === 0 && <EmptyLine>{t("noCampaignImages")}</EmptyLine>}
      {images.data && images.data.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-3">
          {images.data.slice(0, shown).map((asset) => (
            <li key={asset.id} className="min-w-0">
              <PlainButton
                type="button"
                aria-pressed={asset.id === chosen}
                onClick={() => onChoose(asset.id)}
                className={cn(
                  "button-interaction focus-visible:ring-ring block w-full rounded-control p-1 text-left outline-none hover:bg-muted focus-visible:ring-2",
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
      {images.data && images.data.length > shown && (
        <Button type="button" variant="link" onClick={() => setShown(shown + SHOWN)}>
          {t("loadMore")}
        </Button>
      )}
    </div>
  );
}

function ImageUpload({
  campaignId,
  onUploaded,
}: {
  campaignId: number;
  onUploaded: (asset: CampaignAsset) => void;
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
      onUploaded(await piecesApi.uploadImage(campaignId, file));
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
        accept={ACCEPT}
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
      <p className="text-xs text-muted-foreground">
        {t("campaignUploadImageHint", { maxMb: MAX_MB })}
      </p>
      {failure && <FieldError className="pb-0">{failure}</FieldError>}
    </div>
  );
}
