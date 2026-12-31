"use client";

// #1420

import {
  CAMPAIGN_NAME_MAX_LENGTH,
  CAMPAIGN_OBJECTIVE_MAX_LENGTH,
  type Campaign,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { ArchiveIcon } from "@phosphor-icons/react/dist/csr/Archive";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { useParams } from "next/navigation";
import { useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import { PageState } from "@/components/common/page-state";
import { Property, PropertyList, TextProperty } from "@/components/common/property-list";
import { RecordLayout } from "@/components/common/record-layout";
import { SkeletonRecord } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { UploadButton } from "@/components/common/upload-button";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useServerResource } from "@/hooks/use-server-resource";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { isNotFoundError } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { CAMPAIGN_ASSET_ACCEPT, expireCampaignAssets } from "@/lib/campaign-assets";
import { campaignKey, campaignName, campaignsApi, storeCampaign } from "@/lib/campaigns";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import { CreateCampaignPanel } from "../create-campaign-panel";
import { CreateMenu } from "../create-menu";
import { useCampaignStatus } from "../use-campaign-status";
import { CampaignFiles } from "./campaign-files";
import { DeliveriesSection } from "./deliveries-section";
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
  return <CampaignRecord key={data.id} campaign={data} onStale={refresh} />;
}

const OLD_VIEWS = { overview: "deliveries" } as const;

function CampaignRecord({ campaign, onStale }: { campaign: Campaign; onStale: () => void }) {
  const { t, language } = useLocale();
  const canWrite = useCan(CAPABILITIES.CAMPAIGNS_WRITE);
  const { isTemplate } = campaign;
  const [copying, setCopying] = useState(false);
  const { pendingId, toggle } = useCampaignStatus();
  const archived = campaign.status === "archived";
  const locked = !canWrite || archived;
  const { tab: view, setTab: setView } = useUrlTab({
    param: "view",
    values: ["deliveries", "pieces", "files"],
    defaultValue: "deliveries",
    aliases: OLD_VIEWS,
  });
  const inFiles = view === "files";
  const [filesRevision, setFilesRevision] = useState(0);
  const filesChanged = () => {
    expireCampaignAssets(campaign.id);
    setFilesRevision((current) => current + 1);
  };
  // Here, so that changing the view does not cancel them.
  const uploads = useCampaignUploads(campaign, { onChanged: filesChanged, onArchived: onStale });
  const downloads = useAssetDownloads(campaign.id);
  useUnsavedChangesGuard(uploads.transfers.busy || downloads.transfers.busy, {
    guardBrowserBack: true,
  });

  async function save(patch: Parameters<typeof campaignsApi.update>[1]) {
    try {
      storeCampaign(await campaignsApi.update(campaign.id, patch));
    } catch (err) {
      // Someone archived it meanwhile: the page then shows the Restore the message asks for.
      if (apiErrorReason(err) === ERROR_REASONS.CAMPAIGN_ARCHIVED) onStale();
      throw err;
    }
  }

  return (
    <Tabs value={view} onValueChange={setView} className="block">
      <RecordLayout
        wide={inFiles}
        header={
          <PageHeader
            nav={
              <UnderlineNav
                label={campaign.name}
                value={view}
                onValueChange={setView}
                items={[
                  { value: "deliveries", label: t("campaignDeliveries") },
                  { value: "pieces", label: t("campaignPieces") },
                  { value: "files", label: t("campaignFiles") },
                ]}
              />
            }
            context={
              <BackLink
                href={isTemplate ? "/campaigns?view=templates" : "/campaigns"}
                label={t(isTemplate ? "campaignTemplates" : "campaigns")}
              />
            }
            title={campaign.name}
            state={
              (archived || isTemplate) && (
                <StatusBadge tone="neutral">
                  {t(archived ? "campaignArchived" : "campaignTemplate")}
                </StatusBadge>
              )
            }
            secondaryActions={
              canWrite && (
                <>
                  {!isTemplate && (
                    <Button variant="outline" onClick={() => setCopying(true)}>
                      <CopyIcon aria-hidden="true" />
                      {t("campaignSaveAsTemplate")}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    loading={pendingId !== null}
                    onClick={() => void toggle(campaign)}
                  >
                    {archived ? (
                      <ArrowUUpLeftIcon aria-hidden="true" />
                    ) : (
                      <ArchiveIcon aria-hidden="true" />
                    )}
                    {t(archived ? "restore" : "archive")}
                  </Button>
                  {isTemplate && !locked && !inFiles && (
                    <CreateMenu campaign={campaign} variant="outline" />
                  )}
                </>
              )
            }
            primaryAction={
              !locked &&
              (inFiles ? (
                <UploadButton accept={CAMPAIGN_ASSET_ACCEPT} onFiles={uploads.start} />
              ) : isTemplate ? (
                <Button onClick={() => setCopying(true)}>{t("campaignUseTemplate")}</Button>
              ) : (
                <CreateMenu campaign={campaign} />
              ))
            }
          />
        }
        aside={
          !inFiles && (
            <PropertyList title={t("campaignDetails")}>
              <TextProperty
                label={t("name")}
                value={campaign.name}
                maxLength={CAMPAIGN_NAME_MAX_LENGTH}
                required
                disabled={locked}
                onSave={(name) => save({ name: campaignName(name ?? "") })}
              />
              {(!locked || campaign.objective) && (
                <TextProperty
                  label={t("campaignObjective")}
                  value={campaign.objective}
                  maxLength={CAMPAIGN_OBJECTIVE_MAX_LENGTH}
                  multiline
                  disabled={locked}
                  onSave={(objective) => save({ objective })}
                />
              )}
              <Property label={t("created")}>
                {formatEventDate(campaign.createdAt, language, "dateTime")}
              </Property>
              <Property label={t("lastUpdated")}>
                {formatEventDate(campaign.updatedAt, language, "dateTime")}
              </Property>
            </PropertyList>
          )
        }
      >
        <TabsContent value="deliveries">
          <DeliveriesSection campaign={campaign} />
        </TabsContent>
        <TabsContent value="pieces">
          <PiecesSection campaign={campaign} />
        </TabsContent>
        <TabsContent value="files">
          <CampaignFiles
            campaignId={campaign.id}
            locked={locked}
            revision={filesRevision}
            onChanged={filesChanged}
            uploads={uploads.transfers}
            downloads={downloads}
          />
        </TabsContent>
      </RecordLayout>
      {canWrite && (
        <CreateCampaignPanel
          from={campaign}
          isTemplate={!isTemplate}
          open={copying}
          onOpenChange={setCopying}
        />
      )}
    </Tabs>
  );
}
