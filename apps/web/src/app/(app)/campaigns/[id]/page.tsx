"use client";

// #1420

import type { Campaign } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { useParams } from "next/navigation";
import { useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import { SkeletonRecord } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useServerResource } from "@/hooks/use-server-resource";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { expireCampaignAssets } from "@/lib/campaign-assets";
import { campaignKey, campaignsApi } from "@/lib/campaigns";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { useCampaignStatus } from "../use-campaign-status";
import { CampaignFiles } from "./campaign-files";
import { PiecesSection } from "./pieces-section";
import { useAssetDownloads } from "./use-asset-downloads";
import { useCampaignUploads } from "./use-campaign-uploads";

export default function CampaignPage() {
  const { t } = useLocale();
  const { id } = useParams<{ id: string }>();
  const canRead = useCan(CAPABILITIES.CAMPAIGNS_READ);
  if (!canRead) return <AccessDenied ask={t("campaignsDeniedDesc")} />;
  return <CampaignLoader id={Number(id)} />;
}

function CampaignLoader({ id }: { id: number }) {
  const { t } = useLocale();
  const validId = Number.isSafeInteger(id) && id > 0;
  const { data, error, loading, reload, refresh } = useServerResource(
    campaignKey(id),
    (signal) => campaignsApi.get(id, signal),
    { enabled: validId },
  );

  if (!validId || isNotFoundError(error))
    return <PageState art="lost" title={t("campaignNotFound")} />;
  if (loading) return <SkeletonRecord />;
  if (!data)
    return (
      <PageState
        title={t("couldNotLoadCampaign")}
        description={apiErrorText(error, t, t("couldNotLoadCampaign"))}
        error={error}
        onRetry={reload}
      />
    );
  return <FilesPage key={data.id} campaign={data} onStale={refresh} />;
}

/** The images, videos and designs an email or a post has at hand. */
function FilesPage({ campaign, onStale }: { campaign: Campaign; onStale: () => void }) {
  const { t } = useLocale();
  const canWrite = useCan(CAPABILITIES.CAMPAIGNS_WRITE);
  const archived = campaign.status === "archived";
  const { pendingId, toggle } = useCampaignStatus();
  const [filesRevision, setFilesRevision] = useState(0);
  const filesChanged = () => {
    expireCampaignAssets(campaign.id);
    setFilesRevision((current) => current + 1);
  };
  const uploads = useCampaignUploads(campaign, { onChanged: filesChanged, onArchived: onStale });
  const downloads = useAssetDownloads(campaign.id);
  useUnsavedChangesGuard(uploads.transfers.busy || downloads.transfers.busy, {
    guardBrowserBack: true,
  });
  return (
    <PageLayout width="workspace">
      <PageHeader
        context={
          <BackLink
            href={campaign.isTemplate ? "/campaigns?view=templates" : "/campaigns"}
            label={t(campaign.isTemplate ? "campaignTemplates" : "campaigns")}
          />
        }
        title={t("campaignFilesOf", { name: campaign.name })}
        state={archived && <StatusBadge tone="neutral">{t("campaignArchived")}</StatusBadge>}
        secondaryActions={
          archived &&
          canWrite && (
            <Button
              variant="outline"
              loading={pendingId !== null}
              onClick={() => void toggle(campaign)}
            >
              <ArrowUUpLeftIcon aria-hidden="true" />
              {t("restore")}
            </Button>
          )
        }
      />
      <div className="space-y-(--page-section-gap)">
        <PiecesSection campaign={campaign} onDeleted={filesChanged} />
        <CampaignFiles
          campaignId={campaign.id}
          locked={!canWrite || archived}
          revision={filesRevision}
          onChanged={filesChanged}
          uploads={uploads}
          downloads={downloads}
        />
      </div>
    </PageLayout>
  );
}
