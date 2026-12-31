"use client";

// #1420

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useParams, useSearchParams } from "next/navigation";
import { AccessDenied } from "@/components/common/access-denied";
import { PageState } from "@/components/common/page-state";
import { SkeletonRecord } from "@/components/common/skeletons";
import { useServerResource } from "@/hooks/use-server-resource";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveriesApi, deliveryKey } from "@/lib/campaign-deliveries";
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
  const postId = Number(useSearchParams().get("post"));
  const post = useServerResource(
    deliveryKey(campaignId, postId),
    (signal) => deliveriesApi.get({ campaignId, id: postId }, signal),
    { enabled: enabled && isId(postId) },
  );
  const error = piece.error ?? campaign.error;

  if (!enabled || isNotFoundError(error)) {
    return <PageState art="lost" title={t("campaignPieceNotFound")} />;
  }
  if (campaign.data && piece.data && !post.loading) {
    return (
      <PieceEditor
        key={piece.data.id}
        campaign={campaign.data}
        piece={piece.data}
        post={post.data ?? undefined}
        onStale={() => {
          campaign.refresh();
          piece.refresh();
        }}
      />
    );
  }
  if (campaign.loading || piece.loading || post.loading) return <SkeletonRecord />;
  return (
    <PageState
      title={t("couldNotLoadCampaignPiece")}
      description={apiErrorText(error, t, t("couldNotLoadCampaignPiece"))}
      error={error}
      onRetry={() => Promise.all([campaign.reload(), piece.reload()])}
    />
  );
}
