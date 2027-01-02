"use client";

import type { CampaignOutgoing, CampaignStarter } from "@hackos/shared/campaigns";
import { ArchiveIcon } from "@phosphor-icons/react/dist/csr/Archive";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageSection, RowList } from "@/components/common/page-section";
import { RangePager } from "@/components/common/range-pager";
import { RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { Button } from "@/components/ui/button";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { LIST_PAGE_SIZE, outgoingApi, templateItemsKey } from "@/lib/campaign-outgoing";
import { allPiecesKey, piecesApi } from "@/lib/campaign-pieces";
import { campaignsApi, storeCampaign } from "@/lib/campaigns";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { DeleteModal, templateDeletion } from "./delete-modal";
import { DesignList } from "./design-list";
import { OutgoingRow } from "./outgoing-row";
import { useCampaignStatusOf } from "./use-campaign-status";
import { STARTER_NAME, useStarters } from "./use-starters";

/** #1420: what the create dialog offers to start from, to change it here. */
export function TemplateList({ canWrite }: { canWrite: boolean }) {
  const { t } = useLocale();
  const [offset, setOffset] = useState(0);
  const page = usePagedResource(templateItemsKey(offset), (signal) =>
    outgoingApi.templates(offset, signal),
  );
  const designs = useServerResource(allPiecesKey(true, 0), (signal) =>
    piecesApi.all(true, 0, signal),
  );
  const hasDesigns = (designs.data?.total ?? 0) > 0;
  const starters = useStarters(canWrite);
  const { pendingId, toggle } = useCampaignStatusOf(() => void page.reload());
  const [deleting, setDeleting] = useState<CampaignOutgoing["campaign"] | null>(null);
  const [adding, setAdding] = useState<CampaignStarter | null>(null);

  async function add(starter: CampaignStarter) {
    if (adding) return;
    setAdding(starter);
    try {
      storeCampaign(await campaignsApi.addStarter(starter));
      await Promise.all([page.reload(), starters.reload()]);
    } catch (error) {
      toast.error(apiErrorText(error, t, t("couldNotLoadCampaignTemplates")), t("addAction"));
    } finally {
      setAdding(null);
    }
  }

  return (
    <div className="space-y-(--page-section-gap)">
      <div>
        <SectionRecords
          query={{ data: page.data?.items ?? null, error: page.error, refetch: page.reload }}
          failure={t("couldNotLoadCampaignTemplates")}
          empty={
            <EmptyState
              // docs/design/ui-standard.md § Coherence: never as tall as a page above another section.
              inline={starters.left.length > 0 || hasDesigns}
              art="folder"
              title={t("noCampaignTemplates")}
            />
          }
        >
          {(items) => (
            <RowList>
              {items.map((item) => (
                <OutgoingRow
                  key={item.id}
                  item={item}
                  isTemplate
                  control={
                    canWrite && (
                      <RowActions
                        menuOnly
                        menuLabel={t("rowActionsAria", { name: item.name })}
                        actions={[
                          {
                            id: "archive",
                            label: t("archive"),
                            icon: <ArchiveIcon aria-hidden="true" />,
                            loading: pendingId === item.campaign.id,
                            disabled: pendingId !== null,
                            onSelect: () => void toggle(item.campaign.id, "archive"),
                          },
                          {
                            id: "delete",
                            label: t("deleteAction"),
                            icon: <TrashIcon aria-hidden="true" />,
                            destructive: true,
                            onSelect: () => setDeleting(item.campaign),
                          },
                        ]}
                      />
                    )
                  }
                />
              ))}
            </RowList>
          )}
        </SectionRecords>
        <RangePager
          offset={offset}
          pageSize={LIST_PAGE_SIZE}
          total={page.data?.total ?? 0}
          onOffsetChange={setOffset}
        />
      </div>
      {starters.error !== null && (
        <ContextualError
          message={apiErrorText(starters.error, t, t("couldNotLoadCampaignTemplates"))}
          error={starters.error}
          onRetry={starters.reload}
        />
      )}
      {starters.left.length > 0 && (
        <PageSection title={t("campaignStarters")}>
          <RowList>
            {starters.left.map((starter) => (
              <div key={starter} className="flex items-center justify-between gap-4 px-2 py-3">
                <span className="type-subheading">{t(STARTER_NAME[starter])}</span>
                <Button
                  variant="outline"
                  loading={adding === starter}
                  onClick={() => void add(starter)}
                >
                  <PlusIcon aria-hidden="true" />
                  {t("addAction")}
                </Button>
              </div>
            ))}
          </RowList>
        </PageSection>
      )}
      {hasDesigns && (
        <PageSection title={t("campaignTemplateDesigns")}>
          <DesignList ofTemplates canWrite={canWrite} />
        </PageSection>
      )}
      <DeleteModal
        deletion={deleting && templateDeletion(deleting)}
        onClose={() => setDeleting(null)}
        onDeleted={() => void Promise.all([page.reload(), designs.reload(), starters.reload()])}
      />
    </div>
  );
}
