"use client";

import type { CampaignAsset, CampaignDeliveryProblem } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { PageSection, RowList } from "@/components/common/page-section";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveryProblemText } from "@/lib/campaign-delivery-copy";
import { showsImage } from "@/lib/campaign-email-body";
import { languageNames } from "@/lib/campaign-pieces";
import { formatName } from "@/lib/campaign-template-copy";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import { AssetPreview, RetryPreview, useAssetPreview } from "../../asset-preview";

/** The files that go out with a delivery, each with what stops it. */
export function DeliveryFiles({
  title,
  files,
  problems,
  bodies = {},
  onRemove,
}: {
  title: string;
  files: readonly CampaignAsset[];
  problems: readonly CampaignDeliveryProblem[];
  /** The text of each language, which can show a file and then needs it. */
  bodies?: Partial<Record<Language, string>>;
  onRemove?: (assetId: number) => void;
}) {
  const { t } = useLocale();
  if (files.length === 0) return null;
  return (
    <PageSection prominent title={title}>
      <RowList>
        {files.map((file) => (
          <DeliveryFile
            key={file.id}
            file={file}
            problems={problems.filter(({ assetId }) => assetId === file.id)}
            shownIn={LANGS.filter((language) => showsImage(bodies[language] ?? "", file.id))}
            onRemove={onRemove && (() => onRemove(file.id))}
          />
        ))}
      </RowList>
    </PageSection>
  );
}

function DeliveryFile({
  file,
  problems,
  shownIn,
  onRemove,
}: {
  file: CampaignAsset;
  problems: readonly CampaignDeliveryProblem[];
  shownIn: readonly Language[];
  onRemove?: () => void;
}) {
  const { t } = useLocale();
  const preview = useAssetPreview(file);
  const { madeFrom } = file;
  return (
    <div className="flex items-start gap-3 px-1 py-2.5">
      <span className="block size-14 shrink-0 overflow-hidden rounded-control border bg-muted p-1">
        {!preview.failure && <AssetPreview asset={file} preview={preview} />}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="type-subheading wrap-anywhere">{file.fileName}</p>
        <div className="flex flex-wrap gap-x-3 gap-y-1 type-meta">
          {madeFrom && (
            <>
              <span>{madeFrom.pieceName}</span>
              <span>{t("campaignPieceVersion", { number: madeFrom.version })}</span>
              <span>{`${formatName(madeFrom.format, t)}, ${languageName(madeFrom.language)}`}</span>
            </>
          )}
          {onRemove && (
            <span>
              {shownIn.length > 0
                ? t("campaignEmailImageShownIn", { languages: languageNames(shownIn) })
                : t("campaignEmailImageNotShown")}
            </span>
          )}
        </div>
        {preview.failure && (
          <p className="type-meta">
            {apiErrorText(preview.failure.error, t, t("couldNotLoadCampaignFile"))}
          </p>
        )}
        <RetryPreview asset={file} preview={preview} />
        {problems.map((problem) => (
          <FieldError key={problem.reason} className="pb-0">
            {deliveryProblemText(problem, t)}
          </FieldError>
        ))}
      </div>
      {onRemove && shownIn.length === 0 && (
        <IconButton
          variant="ghost"
          label={t("campaignEmailImageRemove", { name: file.fileName })}
          onClick={onRemove}
        >
          <XIcon aria-hidden="true" />
        </IconButton>
      )}
    </div>
  );
}
