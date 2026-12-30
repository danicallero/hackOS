"use client";

import type { Campaign } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useId, useState } from "react";
import { DisclosureButton } from "@/components/common/disclosure-button";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { CreatePiecePanel } from "./create-piece-panel";
import { PieceList } from "./piece-list";

export function PiecesSection({ campaign }: { campaign: Campaign }) {
  const { t } = useLocale();
  const archivedId = useId();
  const canChange = useCan(CAPABILITIES.CAMPAIGNS_WRITE) && campaign.status === "active";
  const [createOpen, setCreateOpen] = useState(false);
  const [archivedOpen, setArchivedOpen] = useState(false);
  // Remounting reads again: a piece that changes state moves from one list to the other.
  const [moves, setMoves] = useState(0);

  const lists = {
    campaignId: campaign.id,
    canChange,
    onStatusChanged: () => setMoves((current) => current + 1),
  };
  return (
    <PageSection
      prominent
      title={t("campaignPieces")}
      action={
        canChange && (
          <Button variant="outline" onClick={() => setCreateOpen(true)}>
            <PlusIcon aria-hidden="true" />
            {t("createCampaignPiece")}
          </Button>
        )
      }
    >
      <PieceList key={`active-${moves}`} {...lists} status="active" />
      <DisclosureButton open={archivedOpen} controls={archivedId} onOpenChange={setArchivedOpen}>
        {t("campaignPiecesArchived")}
      </DisclosureButton>
      {archivedOpen && (
        <div id={archivedId}>
          <PieceList key={`archived-${moves}`} {...lists} status="archived" />
        </div>
      )}
      {canChange && (
        <CreatePiecePanel campaignId={campaign.id} open={createOpen} onOpenChange={setCreateOpen} />
      )}
    </PageSection>
  );
}
