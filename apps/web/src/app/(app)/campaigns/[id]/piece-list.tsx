"use client";

import type { CampaignPiece, CampaignStatus } from "@hackos/shared/campaigns";
import { ArchiveIcon } from "@phosphor-icons/react/dist/csr/Archive";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { EmptyState } from "@/components/common/empty-state";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { RowList } from "@/components/common/page-section";
import { RangePager } from "@/components/common/range-pager";
import { RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { languageNames, PIECE_PAGE_SIZE, pieceListKey, piecesApi } from "@/lib/campaign-pieces";
import { templateName } from "@/lib/campaign-template-copy";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { usePieceStatus } from "../use-campaign-status";

export function PieceList({
  campaignId,
  status,
  canChange,
  onStatusChanged,
}: {
  campaignId: number;
  status: CampaignStatus;
  canChange: boolean;
  /** The piece leaves this list for the other one. */
  onStatusChanged: () => void;
}) {
  const { t, language } = useLocale();
  const [offset, setOffset] = usePersistedState(`campaign-${campaignId}-${status}:offset`, 0);
  const page = usePagedResource(pieceListKey(campaignId, status, offset), (signal) =>
    piecesApi.list(campaignId, status, offset, signal),
  );
  const { pendingId, toggle } = usePieceStatus(onStatusChanged);
  const total = page.data?.total ?? 0;

  // Archiving the only piece of the last page leaves that page empty.
  const lastOffset = Math.max(0, Math.ceil(total / PIECE_PAGE_SIZE) - 1) * PIECE_PAGE_SIZE;
  if (page.data && offset > lastOffset) setOffset(lastOffset);

  const archived = status === "archived";
  const updated = (piece: CampaignPiece) => formatEventDate(piece.updatedAt, language, "dateTime");

  return (
    <>
      <SectionRecords
        query={{ data: page.data?.items ?? null, error: page.error, refetch: page.reload }}
        failure={t("couldNotLoadCampaignPieces")}
        skeletonMeta
        empty={
          <EmptyState
            art={archived ? "folder" : "document"}
            title={t(archived ? "noArchivedCampaignPieces" : "noActiveCampaignPieces")}
          />
        }
      >
        {(pieces) => (
          <RowList>
            {pieces.map((piece) => (
              <MobileLinkRow
                key={piece.id}
                title={piece.name}
                href={`/campaigns/${campaignId}/pieces/${piece.id}`}
                control={
                  canChange && (
                    <RowActions
                      menuOnly
                      menuLabel={t("rowActionsAria", { name: piece.name })}
                      actions={[
                        {
                          id: "status",
                          label: t(archived ? "restore" : "archive"),
                          icon: archived ? (
                            <ArrowUUpLeftIcon aria-hidden="true" />
                          ) : (
                            <ArchiveIcon aria-hidden="true" />
                          ),
                          loading: pendingId === piece.id,
                          disabled: pendingId !== null,
                          onSelect: () => void toggle(piece),
                        },
                      ]}
                    />
                  )
                }
              >
                <span>{templateName(piece.templateId, t)}</span>
                <span>{languageNames(piece.languages)}</span>
                <span className="tabular-nums">{updated(piece)}</span>
              </MobileLinkRow>
            ))}
          </RowList>
        )}
      </SectionRecords>
      <RangePager
        offset={offset}
        pageSize={PIECE_PAGE_SIZE}
        total={total}
        onOffsetChange={setOffset}
      />
    </>
  );
}
