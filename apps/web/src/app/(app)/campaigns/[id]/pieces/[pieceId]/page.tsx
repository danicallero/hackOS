"use client";

// #1420

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useParams } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { PageState } from "@/components/common/page-state";
import { SkeletonRecord } from "@/components/common/skeletons";
import { useServerResource } from "@/hooks/use-server-resource";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { pieceKey, piecesApi } from "@/lib/campaign-pieces";
import { campaignKey, campaignsApi } from "@/lib/campaigns";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { PieceEditor } from "./piece-editor";

const isId = (id: number) => Number.isSafeInteger(id) && id > 0;

export default function CampaignPiecePage() {
  const { t } = useLocale();
  const { id, pieceId } = useParams<{ id: string; pieceId: string }>();
  const canRead = useCan(CAPABILITIES.CAMPAIGNS_READ);
  if (!canRead) return <AccessDenied ask={t("campaignsDeniedDesc")} />;
  return <PieceLoader campaignId={Number(id)} pieceId={Number(pieceId)} />;
}

function PieceLoader({ campaignId, pieceId }: { campaignId: number; pieceId: number }) {
  const { t } = useLocale();
  const enabled = isId(campaignId) && isId(pieceId);
  const campaign = useServerResource(
    campaignKey(campaignId),
    (signal) => campaignsApi.get(campaignId, signal),
    { enabled },
  );
  const piece = useServerResource(
    pieceKey(campaignId, pieceId),
    (signal) => piecesApi.get(campaignId, pieceId, signal),
    { enabled },
  );
  const error = piece.error ?? campaign.error;

  if (!enabled || isNotFoundError(error)) {
    return <PageState art="lost" title={t("campaignPieceNotFound")} />;
  }
  if (campaign.data && piece.data) {
    return (
      <PieceEditor
        key={piece.data.id}
        campaign={campaign.data}
        piece={piece.data}
        onStale={() => {
          campaign.refresh();
          piece.refresh();
        }}
      />
    );
  }
  if (campaign.loading || piece.loading) return <SkeletonRecord />;
  return (
    <PageState
      title={t("couldNotLoadCampaignPiece")}
      description={apiErrorText(error, t, t("couldNotLoadCampaignPiece"))}
      error={error}
      onRetry={() => {
        campaign.reload();
        piece.reload();
      }}
    />
  );
}
