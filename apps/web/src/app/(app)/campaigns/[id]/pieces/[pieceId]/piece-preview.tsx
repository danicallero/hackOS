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
import { useLayoutEffect, useRef, useState } from "react";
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
import { apiErrorReason } from "@/lib/api-error-reason";
import { campaignRenderErrorText, isCompanyLogoError } from "@/lib/campaign-render-error";
import { formatName } from "@/lib/campaign-template-copy";
import { languageName, type Translate, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CompanyLogoError } from "./company-logo-error";
import { imagesOfPieceCompanies, usePieceCompanies } from "./use-piece-companies";
import { type ShownPiece, usePiecePreview } from "./use-piece-preview";

/** Tall formats leave the form in sight. */
const MAX_HEIGHT = 440;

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

/**
 * Blank texts are not sent, as when the piece is saved. `fromCompanies` are the images that
 * companies fill.
 */
function drawable(
  template: CampaignTemplateSpec,
  { fields, images, companies }: CampaignPieceVariant,
  fromCompanies: readonly string[],
): CampaignPieceVariant | null {
  const written = Object.fromEntries(Object.entries(fields).filter(([, text]) => text.trim()));
  const problems = [
    ...campaignFieldProblems(template, written),
    ...campaignImageProblems(template, Object.keys(images)),
  ].filter(({ name, reason }) => reason !== "missing" || !fromCompanies.includes(name));
  if (problems.length > 0) return null;
  return { fields: written, images, ...(companies && { companies }) };
}

export function PiecePreview({
  piece,
  template,
  language,
  variant,
}: {
  piece: CampaignPiece;
  template: CampaignTemplateSpec;
  language: Language;
  variant: CampaignPieceVariant;
}) {
  const { t } = useLocale();
  const [format, setFormat] = useState<CampaignFormatId>("square");
  const { companies, loading, reload } = usePieceCompanies(template);
  const fromCompanies = imagesOfPieceCompanies(template, variant, companies);
  const ready = loading ? null : drawable(template, variant, fromCompanies);
  const preview = usePiecePreview(piece, { language, format, variant: ready });
  const { piece: shown, isCurrent, error } = preview;
  const updating = loading || preview.updating;
  const isLogo = isCompanyLogoError(error);

  function retry() {
    if (isLogo) void reload();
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
        {error !== null && (
          <ContextualError
            message={isLogo ? <CompanyLogoError error={error} /> : failureText(error, t)}
            // A logo is put right in Empresas, and then the same piece can be drawn.
            error={isLogo ? undefined : error}
            onRetry={retry}
            // A retry hides this message until it fails again.
            retrying={false}
          />
        )}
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
        </p>
      </div>
    </PageSection>
  );
}

/** The piece at its real size, scaled to the space there is. */
function Stage({ piece, faded, title }: { piece: ShownPiece; faded: boolean; title: string }) {
  const area = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  // The last one stays in sight until the next has its letters, so writing never flashes.
  const [settled, setSettled] = useState<ShownPiece | null>(null);
  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    const measure = () => setRoom(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { width, height } = CAMPAIGN_FORMATS[(settled ?? piece).format];
  const scale = Math.min(room / width, MAX_HEIGHT / height, 1);
  const frames = settled && settled.key !== piece.key ? [settled, piece] : [piece];
  return (
    <Surface padding="compact" className="bg-muted">
      <div ref={area}>
        <div
          className={cn(
            "relative mx-auto overflow-hidden rounded-control transition-opacity",
            faded && "opacity-40",
          )}
          style={{ width: Math.round(width * scale), height: Math.round(height * scale) }}
        >
          {frames.map((frame) => (
            <PieceFrame
              key={frame.key}
              piece={frame}
              scale={scale}
              title={title}
              isShown={frame.key === (settled ?? piece).key}
              onSettled={() => setSettled(frame)}
            />
          ))}
        </div>
      </div>
    </Surface>
  );
}

function PieceFrame({
  piece: { html, stillAtSeconds, format },
  scale,
  title,
  isShown,
  onSettled,
}: {
  piece: ShownPiece;
  scale: number;
  title: string;
  isShown: boolean;
  onSettled: () => void;
}) {
  const { width, height } = CAMPAIGN_FORMATS[format];

  async function settle(page: Document | null) {
    await page?.fonts?.ready;
    for (const animation of page?.getAnimations?.() ?? []) {
      animation.pause();
      animation.currentTime = stillAtSeconds * 1000;
    }
    onSettled();
  }

  return (
    <iframe
      title={title}
      // No scripts. This page has to reach the animations to stop them, hence the origin.
      sandbox="allow-same-origin"
      referrerPolicy="no-referrer"
      srcDoc={html}
      width={width}
      height={height}
      tabIndex={-1}
      aria-hidden={!isShown || undefined}
      onLoad={(event) => void settle(event.currentTarget.contentDocument)}
      className={cn(
        "pointer-events-none absolute top-0 left-0 max-w-none origin-top-left border-0",
        !isShown && "invisible",
      )}
      style={{ transform: `scale(${scale})` }}
    />
  );
}
