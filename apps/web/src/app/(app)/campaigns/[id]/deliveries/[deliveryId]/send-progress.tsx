"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { StopIcon } from "@phosphor-icons/react/dist/csr/Stop";
import { useEffect, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { FigureList } from "@/components/common/figure-list";
import { PageSection } from "@/components/common/page-section";
import { SkeletonRows } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { storeDelivery } from "@/lib/campaign-deliveries";
import { authorName } from "@/lib/campaign-pieces";
import { SEND_COUNTS, SEND_STATUS } from "@/lib/campaign-send-copy";
import { sendKey, sendsApi } from "@/lib/campaign-sends";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { LeftOut } from "./left-out";
import { SendResults } from "./send-results";

export const PROGRESS_EVERY_MS = 5_000;

export function SendProgress({
  delivery,
  canStop,
}: {
  delivery: CampaignDeliveryDetail;
  canStop: boolean;
}) {
  const { t, language } = useLocale();
  const {
    data: send,
    error,
    loading,
    reload,
    refresh,
    mutate,
  } = useServerResource(sendKey(delivery.id), (signal) => sendsApi.get(delivery, signal));
  const [stopping, setStopping] = useState(false);
  const [pending, setPending] = useState(false);
  const isSending = send?.status === "sending";

  useEffect(() => {
    if (!isSending) return;
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, PROGRESS_EVERY_MS);
    return () => clearInterval(timer);
  }, [isSending, refresh]);

  // The record's own badge comes with the delivery, which is not read again meanwhile.
  useEffect(() => {
    if (send && send.status !== delivery.send?.status) {
      storeDelivery({ ...delivery, send: { status: send.status, startedAt: send.startedAt } });
    }
  }, [send, delivery]);

  async function stop() {
    setPending(true);
    try {
      const answered = await sendsApi.stop(delivery);
      mutate(answered);
      const compactTitle = t("campaignSendStop");
      if (answered.status === "stopped") {
        toast.success(t("campaignSendWasStopped"), { compactTitle });
      } else {
        toast.info(t("campaignSendHadFinished"), { compactTitle });
      }
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotStopCampaignSend")), t("campaignSendStop"));
    } finally {
      setPending(false);
      setStopping(false);
    }
  }

  return (
    <PageSection
      prominent
      title={t("campaignSend")}
      action={
        canStop &&
        isSending && (
          <Button type="button" variant="outline" onClick={() => setStopping(true)}>
            <StopIcon aria-hidden="true" weight="fill" />
            {t("campaignSendStop")}
          </Button>
        )
      }
    >
      {loading && <SkeletonRows rows={4} compact trailing />}
      {error !== null && (
        <ContextualError
          message={apiErrorText(error, t, t("couldNotLoadCampaignSend"))}
          error={error}
          onRetry={() => void reload()}
          retrying={loading}
        />
      )}
      {send && (
        <div className="space-y-(--page-section-gap)">
          <div className="space-y-2">
            <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <StatusBadge tone={SEND_STATUS[send.status].tone}>
                {t(SEND_STATUS[send.status].label)}
              </StatusBadge>
              <span className="text-muted-foreground">
                {t("campaignSendStartedBy", {
                  name: authorName(send.startedBy, t),
                  date: formatEventDate(send.startedAt, language, "dateTime"),
                })}
              </span>
            </p>
            {send.stopReason && (
              <p className="text-sm text-pretty">{t(`campaignSendStop_${send.stopReason}`)}</p>
            )}
            <FigureList
              items={SEND_COUNTS.filter(
                ([count]) => send[count] > 0 || count === "accepted" || count === "waiting",
              ).map(([count, label]) => ({ id: count, label: t(label), value: send[count] }))}
            />
            {send.unconfirmed > 0 && (
              <p className="type-meta text-pretty">{t("campaignSendUnconfirmedHint")}</p>
            )}
          </div>
          {!isSending || send.results ? <SendResults results={send.results} /> : null}
          <LeftOut
            title={t(isSending ? "campaignLeftOut" : "campaignLeftOutDone")}
            counts={send.leftOut}
          />
        </div>
      )}
      <AlertModal
        open={stopping}
        onOpenChange={setStopping}
        title={t("campaignSendStopTitle")}
        description={t("campaignSendStopDesc")}
        cancelLabel={t("campaignSendKeepGoing")}
        confirmLabel={t("campaignSendStop")}
        destructive
        pending={pending}
        onConfirm={() => void stop()}
      />
    </PageSection>
  );
}
