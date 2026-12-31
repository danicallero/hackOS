"use client";

// #1420

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { AccessDenied } from "@/components/common/access-denied";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { UnderlineNav } from "@/components/common/underline-nav";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { useUrlTab } from "@/lib/url-tab";
import { CampaignCalendar } from "./campaign-calendar";
import { CampaignList } from "./campaign-list";
import { CreateMenu } from "./create-menu";

export default function CampaignsPage() {
  const { t } = useLocale();
  const canRead = useCan(CAPABILITIES.CAMPAIGNS_READ);
  const canWrite = useCan(CAPABILITIES.CAMPAIGNS_WRITE);
  const { tab: view, navItem } = useUrlTab({
    param: "view",
    values: ["calendar", "active", "templates", "archived"] as const,
    defaultValue: "calendar",
  });

  if (!canRead) return <AccessDenied ask={t("campaignsDeniedDesc")} />;

  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("campaigns")}
        primaryAction={canWrite && <CreateMenu />}
        nav={
          <UnderlineNav
            label={t("campaigns")}
            items={[
              navItem("calendar", t("campaignCalendar")),
              navItem("active", t("campaignsActive")),
              navItem("templates", t("campaignTemplates")),
              navItem("archived", t("campaignsArchived")),
            ]}
          />
        }
      />
      {view === "calendar" ? (
        <CampaignCalendar />
      ) : (
        <CampaignList key={view} view={view} canWrite={canWrite} />
      )}
    </PageLayout>
  );
}
