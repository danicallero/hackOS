"use client";

import { useState } from "react";
import { EmptyLine } from "@/components/common/empty-state";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { RowList } from "@/components/common/page-section";
import { RangePager } from "@/components/common/range-pager";
import { SectionRecords } from "@/components/common/section-records";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { allPiecesKey, languageNames, PIECE_PAGE_SIZE, piecesApi } from "@/lib/campaign-pieces";
import { templateName } from "@/lib/campaign-template-copy";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";

/** The designs of every post, or the ones of the templates. */
export function DesignList({ ofTemplates = false }: { ofTemplates?: boolean }) {
  const { t, language } = useLocale();
  const [offset, setOffset] = useState(0);
  const page = usePagedResource(allPiecesKey(ofTemplates, offset), (signal) =>
    piecesApi.all(ofTemplates, offset, signal),
  );
  return (
    <>
      <SectionRecords
        query={{ data: page.data?.items ?? null, error: page.error, refetch: page.reload }}
        failure={t("couldNotLoadCampaignPieces")}
        empty={<EmptyLine>{t("noActiveCampaignPieces")}</EmptyLine>}
      >
        {(pieces) => (
          <RowList>
            {pieces.map((piece) => (
              <MobileLinkRow
                key={piece.id}
                title={piece.name}
                href={`/campaigns/${piece.campaignId}/pieces/${piece.id}`}
              >
                <span>{templateName(piece.templateId, t)}</span>
                <span>{languageNames(piece.languages)}</span>
                <span className="tabular-nums">
                  {formatEventDate(piece.updatedAt, language, "dateTime")}
                </span>
              </MobileLinkRow>
            ))}
          </RowList>
        )}
      </SectionRecords>
      <RangePager
        offset={offset}
        pageSize={PIECE_PAGE_SIZE}
        total={page.data?.total ?? 0}
        onOffsetChange={setOffset}
      />
    </>
  );
}
