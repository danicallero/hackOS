"use client";

import type { CampaignPiece } from "@hackos/shared/campaigns";
import { useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { RangePager } from "@/components/common/range-pager";
import { RowActions } from "@/components/common/row-actions";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { allPiecesKey, languageNames, PIECE_PAGE_SIZE, piecesApi } from "@/lib/campaign-pieces";
import { templateName } from "@/lib/campaign-template-copy";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { usePieceActions } from "./use-piece-actions";

const designHref = ({ campaignId, id }: CampaignPiece) => `/campaigns/${campaignId}/pieces/${id}`;

/** The designs of every post, or the ones of the templates. */
export function DesignList({
  ofTemplates = false,
  canWrite,
}: {
  ofTemplates?: boolean;
  canWrite: boolean;
}) {
  const { t, language } = useLocale();
  const [offset, setOffset] = useState(0);
  const page = usePagedResource(allPiecesKey(ofTemplates, offset), (signal) =>
    piecesApi.all(ofTemplates, offset, signal),
  );
  const reload = () => void page.reload();
  const { actionsOf, modal } = usePieceActions({ onStatusChanged: reload, onDeleted: reload });
  const total = page.data?.total ?? 0;

  // Without the only design of the last page, that page is empty.
  const lastOffset = Math.max(0, Math.ceil(total / PIECE_PAGE_SIZE) - 1) * PIECE_PAGE_SIZE;
  if (page.data && offset > lastOffset) setOffset(lastOffset);

  const updated = ({ updatedAt }: CampaignPiece) =>
    formatEventDate(updatedAt, language, "dateTime");
  const columns: Column<CampaignPiece>[] = [
    {
      id: "name",
      header: t("name"),
      cell: ({ name }) => <p className="truncate type-row-title">{name}</p>,
    },
    {
      id: "base",
      header: t("campaignPieceTemplate"),
      width: "w-48",
      cell: ({ templateId }) => templateName(templateId, t),
    },
    {
      id: "languages",
      header: t("campaignPieceLanguages"),
      width: "w-56",
      cell: ({ languages }) => languageNames(languages),
    },
    {
      id: "updated",
      header: t("lastUpdated"),
      width: "w-48",
      className: "tabular-nums",
      cell: updated,
    },
  ];
  return (
    <>
      <DataTable
        label={t("campaignPieces")}
        tableClassName="min-w-[44rem]"
        columns={columns}
        data={page.data?.items ?? []}
        getRowId={({ id }) => String(id)}
        getRowHref={designHref}
        rowName={({ name }) => name}
        rowActions={canWrite ? actionsOf : undefined}
        loading={page.initialLoading}
        error={
          page.error !== null && page.data === null
            ? { title: t("couldNotLoadCampaignPieces"), cause: page.error, onRetry: page.reload }
            : undefined
        }
        renderMobileRow={(piece) => (
          <MobileLinkRow
            title={piece.name}
            href={designHref(piece)}
            control={
              canWrite && (
                <RowActions
                  menuOnly
                  menuLabel={t("rowActionsAria", { name: piece.name })}
                  actions={actionsOf(piece)}
                />
              )
            }
          >
            <span>{templateName(piece.templateId, t)}</span>
            <span>{languageNames(piece.languages)}</span>
            <span className="tabular-nums">{updated(piece)}</span>
          </MobileLinkRow>
        )}
        pageSize={PIECE_PAGE_SIZE}
        empty={{ title: t("noActiveCampaignPieces"), art: "build" }}
      />
      <RangePager
        offset={offset}
        pageSize={PIECE_PAGE_SIZE}
        total={total}
        onOffsetChange={setOffset}
      />
      {modal}
    </>
  );
}
