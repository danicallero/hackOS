"use client";

import type {
  CampaignPieceContent,
  CampaignPieceDetail,
  CampaignPieceVersionSummary,
} from "@hackos/shared/campaigns";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { useState } from "react";
import { LoadFailure } from "@/components/common/load-failure";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { PageSection, RowList } from "@/components/common/page-section";
import { RangePager } from "@/components/common/range-pager";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonRows } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useServerResource } from "@/hooks/use-server-resource";
import {
  authorName,
  languageNames,
  piecesApi,
  pieceVersionKey,
  pieceVersionsKey,
  VERSION_PAGE_SIZE,
} from "@/lib/campaign-pieces";
import { formatEventDate } from "@/lib/datetime";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import { PieceContent } from "./piece-content";

/** Versions are only read here; starting from one loads it in the form, still unsaved. */
export function PieceHistory({
  piece,
  shown,
  onShownChange,
  onClose,
  onStartFrom,
}: {
  piece: CampaignPieceDetail;
  /** The version being read; null for the list, undefined while the panel is closed. */
  shown: number | null | undefined;
  onShownChange: (version: number | null) => void;
  onClose: () => void;
  onStartFrom?: (content: CampaignPieceContent) => void;
}) {
  const { t } = useLocale();
  return (
    <SidePanelEditor
      open={shown !== undefined}
      onOpenChange={(open) => !open && onClose()}
      icon={ClockCounterClockwiseIcon}
      size="wide"
      title={shown ? t("campaignPieceVersion", { number: shown }) : t("versionHistory")}
      back={shown ? { onClick: () => onShownChange(null), label: t("versionHistory") } : undefined}
    >
      {shown === null && <VersionList piece={piece} onOpen={onShownChange} />}
      {shown && <Version key={shown} piece={piece} number={shown} onStartFrom={onStartFrom} />}
    </SidePanelEditor>
  );
}

function VersionList({
  piece,
  onOpen,
}: {
  piece: CampaignPieceDetail;
  onOpen: (version: number) => void;
}) {
  const { t, language } = useLocale();
  const [offset, setOffset] = useState(0);
  const page = usePagedResource(pieceVersionsKey(piece.id, offset), (signal) =>
    piecesApi.versions(piece.campaignId, piece.id, offset, signal),
  );
  if (page.initialLoading) return <SkeletonRows rows={5} meta />;
  if (!page.data) {
    return (
      <LoadFailure title={t("couldNotLoadVersions")} error={page.error} onRetry={page.reload} />
    );
  }
  const facts = ({ author, createdAt, languages }: CampaignPieceVersionSummary) => [
    formatEventDate(createdAt, language, "dateTime"),
    authorName(author, t),
    languageNames(languages),
  ];
  return (
    <div className="space-y-4">
      <RowList>
        {page.data.items.map((version) => (
          <MobileLinkRow
            key={version.number}
            title={t("campaignPieceVersion", { number: version.number })}
            onOpen={() => onOpen(version.number)}
          >
            {facts(version).map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </MobileLinkRow>
        ))}
      </RowList>
      <RangePager
        offset={offset}
        pageSize={VERSION_PAGE_SIZE}
        total={page.data.total}
        onOffsetChange={setOffset}
      />
    </div>
  );
}

function Version({
  piece,
  number,
  onStartFrom,
}: {
  piece: CampaignPieceDetail;
  number: number;
  onStartFrom?: (content: CampaignPieceContent) => void;
}) {
  const { t } = useLocale();
  const { data, error, loading, reload } = useServerResource(
    pieceVersionKey(piece.id, number),
    (signal) => piecesApi.version(piece.campaignId, piece.id, number, signal),
  );
  if (loading) return <SkeletonRows rows={5} />;
  if (!data) {
    return <LoadFailure title={t("couldNotLoadVersions")} error={error} onRetry={reload} />;
  }
  return (
    <div className="space-y-(--page-section-gap)">
      {onStartFrom && number !== piece.latestVersion && (
        <div className="space-y-2">
          <Button type="button" variant="outline" onClick={() => onStartFrom(data.content)}>
            {t("campaignPieceStartFromVersion")}
          </Button>
          <p className="text-sm text-muted-foreground">{t("campaignPieceStartFromVersionHint")}</p>
        </div>
      )}
      {LANGS.map((language) => {
        const variant = data.content[language];
        return (
          variant && (
            <PageSection key={language} title={languageName(language)}>
              <PieceContent
                campaignId={piece.campaignId}
                templateId={data.template.id}
                language={language}
                variant={variant}
                title={languageName(language)}
              />
            </PageSection>
          )
        );
      })}
    </div>
  );
}
