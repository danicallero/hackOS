"use client";

// #1420

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import { CampaignList } from "./campaign-list";
import { CreateCampaignPanel } from "./create-campaign-panel";

export default function CampaignsPage() {
  const { t } = useLocale();
  const canRead = useCan(CAPABILITIES.CAMPAIGNS_READ);
  const canWrite = useCan(CAPABILITIES.CAMPAIGNS_WRITE);
  const [createOpen, setCreateOpen] = useState(false);
  const { tab: status, navItem } = useUrlTab({
    param: "view",
    values: ["active", "archived"] as const,
    defaultValue: "active",
  });

  if (!canRead) return <AccessDenied ask={t("campaignsDeniedDesc")} />;

  const openCreate = () => setCreateOpen(true);
  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("campaigns")}
        primaryAction={
          canWrite && (
            <Button onClick={openCreate}>
              <PlusIcon aria-hidden="true" />
              {t("newCampaign")}
            </Button>
          )
        }
        nav={
          <UnderlineNav
            label={t("campaigns")}
            items={[
              navItem("active", t("campaignsActive")),
              navItem("archived", t("campaignsArchived")),
            ]}
          />
        }
      />
      <CampaignList
        key={status}
        status={status}
        canWrite={canWrite}
        createAction={
          canWrite && (
            <Button variant="outline" onClick={openCreate}>
              <PlusIcon aria-hidden="true" />
              {t("createCampaign")}
            </Button>
          )
        }
      />
      {canWrite && <CreateCampaignPanel open={createOpen} onOpenChange={setCreateOpen} />}
    </PageLayout>
  );
}
