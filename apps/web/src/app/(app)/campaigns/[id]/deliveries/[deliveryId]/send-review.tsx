"use client";

import type {
  CampaignDeliveryDetail,
  CampaignRecipientPage,
  CampaignSchedule,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { type ReactNode, useState } from "react";
import { eventToday } from "@/components/common/calendar";
import { ContextualError } from "@/components/common/contextual-error";
import { Disclosure } from "@/components/common/disclosure-button";
import { EmptyState } from "@/components/common/empty-state";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { Property, PropertyList } from "@/components/common/property-list";
import { RangePager } from "@/components/common/range-pager";
import { SkeletonRows } from "@/components/common/skeletons";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { storeDelivery } from "@/lib/campaign-deliveries";
import { authorName } from "@/lib/campaign-pieces";
import { plannedTime, readSchedule, waitingSchedule } from "@/lib/campaign-schedule";
import { RECIPIENT_PAGE_SIZE, recipientsKey, sendKey, sendsApi } from "@/lib/campaign-sends";
import { formatEventDate, toDatetimeLocal } from "@/lib/datetime";
import { useEventTimeZone } from "@/lib/event-time";
import { languageName, useLocale } from "@/lib/i18n";
import { writeServerState } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { LeftOut } from "./left-out";
import { ReviewModal } from "./review-modal";
import { ScheduleField } from "./schedule-field";
import { CHANGED_ELSEWHERE } from "./use-delivery-actions";

export type SendMoment = "now" | "later";

/** Who gets it right now, and the button that says to how many: the API takes no other number. */
export function SendReview({
  delivery,
  moment,
  onClose,
  onStale,
}: {
  delivery: CampaignDeliveryDetail;
  moment: SendMoment;
  onClose: () => void;
  onStale: () => void;
}) {
  const { t, language } = useLocale();
  const zone = useEventTimeZone();
  const isLater = moment === "later";
  const waiting = waitingSchedule(delivery);
  const [written, setWritten] = useState(() =>
    waiting ? toDatetimeLocal(waiting.schedule.at) : plannedTime(delivery, eventToday()),
  );
  const { schedule, problem, note } = readSchedule(written, zone, t, language);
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
  const canConfirm = total > 0 && page.error === null && (!isLater || schedule !== null);
  const failed = t(isLater ? "couldNotScheduleCampaignSend" : "couldNotStartCampaignSend");
  const confirmLabel =
    total === 0
      ? t(isLater ? "campaignSchedule" : "send")
      : t(isLater ? "campaignScheduleTo" : "campaignSendTo", { count: total });
  // Two people can have the same name, and the API gives no other way to tell them apart.
  const people = (page.data?.items ?? []).map((person, index) => ({
    person,
    position: offset + index,
  }));

  async function start() {
    const send = await sendsApi.start(delivery, total);
    writeServerState(sendKey(delivery.id), send);
    storeDelivery({ ...delivery, send: { status: send.status, startedAt: send.startedAt } });
    toast.success(t("campaignSendStarted"), { compactTitle: t("campaignSend") });
  }

  async function putOff(chosen: CampaignSchedule) {
    const scheduledSend = await sendsApi.schedule(delivery, total, chosen);
    storeDelivery({ ...delivery, scheduledSend });
    const date = formatEventDate(scheduledSend.schedule.at, language, "dateTime");
    toast.success(t("campaignGoesOut", { date }), { compactTitle: t("campaignSchedule") });
  }

  async function confirm() {
    if (pending || !canConfirm) return;
    setPending(true);
    setFailure(null);
    try {
      if (!isLater) await start();
      else if (schedule) await putOff(schedule);
      onClose();
    } catch (error) {
      const reason = apiErrorReason(error);
      if (
        reason === ERROR_REASONS.CAMPAIGN_DELIVERY_NOT_APPROVED ||
        CHANGED_ELSEWHERE.includes(reason)
      ) {
        toast.error(
          apiErrorText(error, t, failed),
          t(isLater ? "campaignSchedule" : "campaignSend"),
        );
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
    <ReviewModal
      title={t(isLater ? "campaignScheduleTitle" : "campaignSendTitle", { name: delivery.name })}
      description={isLater ? undefined : t("campaignSendDesc")}
      confirmLabel={confirmLabel}
      canConfirm={canConfirm}
      pending={pending}
      onConfirm={confirm}
      onClose={onClose}
      failure={failure === null ? null : apiErrorText(failure, t, failed)}
      fields={
        isLater && (
          <ScheduleField
            value={written}
            onChange={setWritten}
            problem={problem}
            note={note}
            hint={t("campaignScheduleHint")}
          />
        )
      }
    >
      {page.error !== null && (
        <ContextualError
          message={apiErrorText(page.error, t, t("couldNotLoadCampaignRecipients"))}
          error={page.error}
          onRetry={() => void page.reload()}
          retrying={page.loading}
        />
      )}
      {page.loading && <SkeletonRows compact rows={6} trailing />}
      {seen && seen.editions.length > 0 && (
        <PropertyList title={t("editions")} fold={false}>
          <Property label={t("editions")}>
            {seen.editions.map(({ name }) => name).join(", ")}
          </Property>
        </PropertyList>
      )}
      {page.data && (
        <People total={page.data.total} folded={isLater}>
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
        </People>
      )}
      {seen && <LeftOut title={t("campaignLeftOut")} counts={seen.leftOut} />}
    </ReviewModal>
  );
}

/** To choose a time the number is enough; right before sending, the names are in sight. */
function People({
  total,
  folded,
  children,
}: {
  total: number;
  folded: boolean;
  children: ReactNode;
}) {
  const { t } = useLocale();
  if (folded && total > 0) {
    return <Disclosure label={t("campaignSeeRecipients", { count: total })}>{children}</Disclosure>;
  }
  return (
    <PageSection title={t("campaignSendPeople")} count={total}>
      {children}
    </PageSection>
  );
}
