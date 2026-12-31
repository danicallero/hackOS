"use client";

import type { Campaign } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useId, useState } from "react";
import { DisclosureButton } from "@/components/common/disclosure-button";
import { PageSection } from "@/components/common/page-section";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { PieceList } from "./piece-list";

export function PiecesSection({ campaign }: { campaign: Campaign }) {
  const { t } = useLocale();
  const archivedId = useId();
  const canChange = useCan(CAPABILITIES.CAMPAIGNS_WRITE) && campaign.status === "active";
  const [archivedOpen, setArchivedOpen] = useState(false);
  // Remounting reads again: a piece that changes state moves from one list to the other.
  const [moves, setMoves] = useState(0);

  const lists = {
    campaignId: campaign.id,
    canChange,
    onStatusChanged: () => setMoves((current) => current + 1),
  };
  return (
    <PageSection title={t("campaignPieces")} namedBy="view">
      <PieceList key={`active-${moves}`} {...lists} status="active" />
      <DisclosureButton open={archivedOpen} controls={archivedId} onOpenChange={setArchivedOpen}>
        {t("campaignPiecesArchived")}
      </DisclosureButton>
      {archivedOpen && (
        <div id={archivedId}>
          <PieceList key={`archived-${moves}`} {...lists} status="archived" />
        </div>
      )}
    </PageSection>
  );
}
