"use client";

import type { Campaign } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useId, useState } from "react";
import { DisclosureButton } from "@/components/common/disclosure-button";
import { PageSection } from "@/components/common/page-section";
import { useServerResource } from "@/hooks/use-server-resource";
import { pieceListKey, piecesApi } from "@/lib/campaign-pieces";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { PieceList } from "./piece-list";

export function PiecesSection({
  campaign,
  onDeleted,
}: {
  campaign: Campaign;
  /** Its generated files went with it. */
  onDeleted: () => void;
}) {
  const { t } = useLocale();
  const archivedId = useId();
  const canChange = useCan(CAPABILITIES.CAMPAIGNS_WRITE) && campaign.status === "active";
  const [archivedOpen, setArchivedOpen] = useState(false);
  // Remounting reads again: a piece that changes state moves from one list to the other.
  const [moves, setMoves] = useState(0);

  const archived = useServerResource(pieceListKey(campaign.id, "archived", 0), (signal) =>
    piecesApi.list(campaign.id, "archived", 0, signal),
  );

  const onStatusChanged = () => {
    setMoves((current) => current + 1);
    void archived.reload();
  };
  const lists = {
    campaignId: campaign.id,
    canChange,
    onStatusChanged,
    onDeleted: () => {
      onStatusChanged();
      onDeleted();
    },
  };
  return (
    <PageSection title={t("campaignPieces")}>
      <PieceList key={`active-${moves}`} {...lists} status="active" />
      {(archivedOpen || (archived.data?.total ?? 0) > 0) && (
        <DisclosureButton open={archivedOpen} controls={archivedId} onOpenChange={setArchivedOpen}>
          {t("campaignPiecesArchived")}
        </DisclosureButton>
      )}
      {archivedOpen && (
        <div id={archivedId}>
          <PieceList key={`archived-${moves}`} {...lists} status="archived" />
        </div>
      )}
    </PageSection>
  );
}
