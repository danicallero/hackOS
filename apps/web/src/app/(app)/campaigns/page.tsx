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
import { CampaignCalendar } from "./campaign-calendar";
import { CreateDialog } from "./create-dialog";
import { DesignList } from "./design-list";
import { OutgoingList } from "./outgoing-list";
import { TemplateList } from "./template-list";

const OLD_VIEWS = { active: "list", archived: "list" } as const;

export default function CampaignsPage() {
  const { t } = useLocale();
  const canRead = useCan(CAPABILITIES.CAMPAIGNS_READ);
  const canWrite = useCan(CAPABILITIES.CAMPAIGNS_WRITE);
  const { tab: view, navItem } = useUrlTab({
    param: "view",
    values: ["calendar", "list", "designs", "templates"] as const,
    defaultValue: "calendar",
    aliases: OLD_VIEWS,
  });
  const [creating, setCreating] = useState(false);
  const [day, setDay] = useState<string>();
  const create = (on?: string) => {
    setDay(on);
    setCreating(true);
  };

  if (!canRead) return <AccessDenied ask={t("campaignsDeniedDesc")} />;

  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("campaigns")}
        primaryAction={
          canWrite && (
            <Button onClick={() => create()}>
              <PlusIcon aria-hidden="true" />
              {t("create")}
            </Button>
          )
        }
        nav={
          <UnderlineNav
            label={t("campaigns")}
            items={[
              navItem("calendar", t("campaignCalendar")),
              navItem("list", t("campaignList")),
              navItem("designs", t("campaignPieces")),
              navItem("templates", t("campaignTemplates")),
            ]}
          />
        }
      />
      {view === "calendar" && <CampaignCalendar canWrite={canWrite} onCreate={create} />}
      {view === "list" && <OutgoingList canWrite={canWrite} />}
      {view === "designs" && <DesignList canWrite={canWrite} />}
      {view === "templates" && <TemplateList canWrite={canWrite} />}
      {canWrite && <CreateDialog day={day} open={creating} onOpenChange={setCreating} />}
    </PageLayout>
  );
}
