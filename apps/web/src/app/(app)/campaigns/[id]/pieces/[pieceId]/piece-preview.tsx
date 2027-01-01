"use client";

import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormatId,
} from "@hackos/shared/campaign-render";
import {
  type CampaignTemplateSpec,
  campaignFieldProblems,
  campaignImageProblems,
} from "@hackos/shared/campaign-templates";
import type { CampaignPiece, CampaignPieceVariant } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageSection } from "@/components/common/page-section";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { useElementSize } from "@/hooks/use-element-size";
import { apiErrorReason } from "@/lib/api-error-reason";
import { campaignRenderErrorText, isCompanyLogoError } from "@/lib/campaign-render-error";
import { formatName } from "@/lib/campaign-template-copy";
import { languageName, type Translate, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CompanyLogoError } from "./company-logo-error";
import { PieceFrames, useSettledPiece } from "./piece-frames";
import { imagesOfPieceCompanies, usePieceCompanies } from "./use-piece-companies";
import { type ShownPiece, usePiecePreview } from "./use-piece-preview";

/** Tall formats leave the form in sight. */
export const MAX_HEIGHT = 440;

/** The usual words for these two are about a file, which waits in a queue that tries again by itself. */
function failureText(error: unknown, t: Translate): string {
  switch (apiErrorReason(error)) {
    case ERROR_REASONS.CAMPAIGN_RENDER_UNAVAILABLE:
      return t("campaignPiecePreviewUnavailable");
    case ERROR_REASONS.CAMPAIGN_RENDER_FAILED:
      return t("couldNotPreviewCampaignPiece");
    default:
      return campaignRenderErrorText(error, t, t("couldNotPreviewCampaignPiece"));
  }
}

export function PreviewError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useLocale();
  const isLogo = isCompanyLogoError(error);
  return (
    <ContextualError
      message={isLogo ? <CompanyLogoError error={error} /> : failureText(error, t)}
      // A logo is put right in Empresas, and then the same piece can be drawn.
      error={isLogo ? undefined : error}
      onRetry={onRetry}
      // A retry hides this message until it fails again.
      retrying={false}
    />
  );
}

interface Drawable {
  /** Null while something does not fit: what is missing is drawn with an example. */
  ready: CampaignPieceVariant | null;
  isMissing: boolean;
}

/**
 * Blank texts are not sent, as when the piece is saved. `fromCompanies` are the images that
 * companies fill.
 */
export function drawable(
  template: CampaignTemplateSpec,
  { fields, images, companies }: CampaignPieceVariant,
  fromCompanies: readonly string[],
): Drawable {
  const written = Object.fromEntries(Object.entries(fields).filter(([, text]) => text.trim()));
  const problems = [
    ...campaignFieldProblems(template, written),
    ...campaignImageProblems(template, Object.keys(images)),
  ];
  const fits = problems.every(({ reason }) => reason === "missing");
  return {
    ready: fits ? { fields: written, images, ...(companies && { companies }) } : null,
    isMissing: problems.some(
      ({ name, reason }) => reason === "missing" && !fromCompanies.includes(name),
    ),
  };
}

export function PiecePreview({
  piece,
  template,
  language,
  variant,
  firstFormat = "square",
}: {
  piece: CampaignPiece;
  template: CampaignTemplateSpec;
  language: Language;
  variant: CampaignPieceVariant;
  firstFormat?: CampaignFormatId;
}) {
  const { t } = useLocale();
  const [format, setFormat] = useState<CampaignFormatId>(firstFormat);
  const { companies, loading, reload } = usePieceCompanies(template);
  const fromCompanies = imagesOfPieceCompanies(template, variant, companies);
  const { ready: fits, isMissing } = drawable(template, variant, fromCompanies);
  const ready = loading ? null : fits;
  const preview = usePiecePreview(piece, { language, format, variant: ready });
  const { piece: shown, isCurrent, error } = preview;
  const updating = loading || preview.updating;

  function retry() {
    if (isCompanyLogoError(error)) void reload();
    preview.retry();
  }
  return (
    <PageSection
      prominent
      title={t("campaignPiecePreview")}
      action={
        <Select value={format} onValueChange={(next) => setFormat(next as CampaignFormatId)}>
          <SelectTrigger aria-label={t("campaignPiecePreviewFormat")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CAMPAIGN_FORMAT_IDS.map((id) => (
              <SelectItem key={id} value={id}>
                {formatName(id, t)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      <div className="space-y-3">
        {error !== null && <PreviewError error={error} onRetry={retry} />}
        {shown ? (
          <Stage
            piece={shown}
            faded={!isCurrent && !updating}
            title={t("campaignPiecePreviewOf", { language: languageName(language) })}
          />
        ) : updating ? (
          <Skeleton className="w-full rounded-surface" style={{ height: MAX_HEIGHT }} />
        ) : (
          error === null && (
            <EmptyState inline art="list" title={t("campaignPiecePreviewIncomplete")} />
          )
        )}
        <p role="status" className="type-meta empty:hidden">
          {shown && !ready && !loading && t("campaignPiecePreviewIncomplete")}
          {shown && updating && t("campaignPiecePreviewUpdating")}
          {shown && ready && !updating && isMissing && t("campaignPiecePreviewExample")}
        </p>
      </div>
    </PageSection>
  );
}

/** The piece at its real size, scaled to the space there is. */
export function Stage({
  piece,
  faded = false,
  title,
}: {
  piece: ShownPiece;
  faded?: boolean;
  title: string;
}) {
  const area = useElementSize<HTMLDivElement>();
  const { shown, frames, onSettled } = useSettledPiece(piece);
  const { width, height } = CAMPAIGN_FORMATS[(shown ?? piece).format];
  const scale = Math.min(area.width / width, MAX_HEIGHT / height, 1);
  return (
    <Surface padding="compact" className="bg-muted">
      <div ref={area.ref}>
        <div
          className={cn(
            "relative mx-auto overflow-hidden rounded-control transition-opacity",
            faded && "opacity-40",
          )}
          style={{ width: Math.round(width * scale), height: Math.round(height * scale) }}
        >
          <PieceFrames
            frames={frames}
            shown={shown}
            scale={scale}
            title={title}
            onSettled={onSettled}
          />
        </div>
      </div>
    </Surface>
  );
}
