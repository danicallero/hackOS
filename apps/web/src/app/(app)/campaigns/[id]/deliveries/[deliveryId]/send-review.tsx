"use client";

import type { CampaignDeliveryDetail, CampaignRecipientPage } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { Modal } from "@/components/common/modal";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { RangePager } from "@/components/common/range-pager";
import { SkeletonRows } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { storeDelivery } from "@/lib/campaign-deliveries";
import { authorName } from "@/lib/campaign-pieces";
import { RECIPIENT_PAGE_SIZE, recipientsKey, sendKey, sendsApi } from "@/lib/campaign-sends";
import { languageName, useLocale } from "@/lib/i18n";
import { writeServerState } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { LeftOut } from "./left-out";
import { CHANGED_ELSEWHERE } from "./use-email-actions";

/** Who gets it right now, and the button that says to how many: the API sends to no other number. */
export function SendReview({
  delivery,
  onClose,
  onStale,
}: {
  delivery: CampaignDeliveryDetail;
  onClose: () => void;
  onStale: () => void;
}) {
  const { t } = useLocale();
  const [offset, setOffset] = useState(0);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  // Pages read before the number changed must not put the old one back on the button.
  const [round, setRound] = useState(0);
  const page = useServerResource(
    recipientsKey(delivery.id, delivery.revision, round, offset),
    (signal) => sendsApi.recipients(delivery, offset, signal),
  );
  // The number stays on the button while another page of names loads.
  const [seen, setSeen] = useState<CampaignRecipientPage | null>(null);
  if (page.data && page.data !== seen) setSeen(page.data);
  const total = seen?.total ?? 0;
  // Two people can have the same name, and the API gives no other way to tell them apart.
  const people = (page.data?.items ?? []).map((person, index) => ({
    person,
    position: offset + index,
  }));

  async function send() {
    if (pending || total === 0) return;
    setPending(true);
    setFailure(null);
    try {
      const send = await sendsApi.start(delivery, total);
      writeServerState(sendKey(delivery.id), send);
      storeDelivery({ ...delivery, send: { status: send.status, startedAt: send.startedAt } });
      toast.success(t("campaignSendStarted"), { compactTitle: t("campaignSend") });
      onClose();
    } catch (error) {
      const reason = apiErrorReason(error);
      if (
        reason === ERROR_REASONS.CAMPAIGN_DELIVERY_NOT_APPROVED ||
        CHANGED_ELSEWHERE.includes(reason)
      ) {
        toast.error(apiErrorText(error, t, t("couldNotStartCampaignSend")), t("campaignSend"));
        onStale();
        onClose();
        return;
      }
      if (reason === ERROR_REASONS.CAMPAIGN_SEND_RECIPIENTS_CHANGED) {
        setRound(round + 1);
        setOffset(0);
        setSeen(null);
      }
      setFailure(error);
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      pending={pending}
      size="lg"
      title={t("campaignSendTitle", { name: delivery.name })}
      description={t("campaignSendDesc")}
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            type="button"
            loading={pending}
            disabled={total === 0 || page.error !== null}
            onClick={() => void send()}
          >
            {total > 0 ? t("campaignSendTo", { count: total }) : t("send")}
          </Button>
        </>
      }
    >
      <div className="space-y-(--page-section-gap)">
        {failure !== null && (
          <ContextualError message={apiErrorText(failure, t, t("couldNotStartCampaignSend"))} />
        )}
        {page.error !== null && (
          <ContextualError
            message={apiErrorText(page.error, t, t("couldNotLoadCampaignRecipients"))}
            error={page.error}
            onRetry={() => void page.reload()}
            retrying={page.loading}
          />
        )}
        {page.loading && <SkeletonRows compact rows={6} trailing />}
        {page.data && (
          <PageSection title={t("campaignSendPeople")} count={page.data.total}>
            {page.data.total === 0 ? (
              <EmptyState art="contacts" title={t("campaignSendNobody")} />
            ) : (
              <>
                <RowList>
                  {people.map(({ person, position }) => (
                    <PageRow
                      key={position}
                      href={null}
                      compact
                      title={authorName(person, t)}
                      trailing={languageName(person.language)}
                    />
                  ))}
                </RowList>
                <RangePager
                  offset={offset}
                  pageSize={RECIPIENT_PAGE_SIZE}
                  total={page.data.total}
                  onOffsetChange={setOffset}
                />
              </>
            )}
          </PageSection>
        )}
        {seen && <LeftOut title={t("campaignLeftOut")} counts={seen.leftOut} />}
      </div>
    </Modal>
  );
}
