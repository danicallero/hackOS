"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { storeDelivery } from "@/lib/campaign-deliveries";
import { NETWORK } from "@/lib/campaign-delivery-copy";
import { postContentOf, publicationsApi, waitingPublication } from "@/lib/campaign-posts";
import { readSchedule } from "@/lib/campaign-schedule";
import { formatEventDate, toDatetimeLocal } from "@/lib/datetime";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { PostContent } from "./post-content";
import { PostFiles } from "./post-files";
import { ReviewModal } from "./review-modal";
import { ScheduleField } from "./schedule-field";
import type { SendMoment } from "./send-review";
import { CHANGED_ELSEWHERE } from "./use-delivery-actions";

/** The exact post once more, and the button that names the account it goes to. */
export function PublishReview({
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
  const waiting = waitingPublication(delivery);
  const [written, setWritten] = useState(() => toDatetimeLocal(waiting?.schedule?.at ?? null));
  const { schedule, problem } = readSchedule(written, zone, t);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const { post, files } = postContentOf(delivery);
  if (!post) return null;
  const canConfirm = !isLater || schedule !== null;
  const failed = t(isLater ? "couldNotScheduleCampaignPost" : "couldNotPublishCampaignPost");
  const action = t(isLater ? "campaignSchedule" : "campaignPublish");

  async function confirm() {
    if (pending || !canConfirm) return;
    setPending(true);
    setFailure(null);
    try {
      const publication = await publicationsApi.publish(delivery, isLater ? schedule : null);
      storeDelivery({ ...delivery, publication });
      const date = formatEventDate(publication.schedule?.at ?? "", language, "dateTime");
      toast.success(isLater ? t("campaignGoesOut", { date }) : t("campaignPublicationStarted"), {
        compactTitle: action,
      });
      onClose();
    } catch (error) {
      const reason = apiErrorReason(error);
      if (
        reason === ERROR_REASONS.CAMPAIGN_DELIVERY_NOT_APPROVED ||
        CHANGED_ELSEWHERE.includes(reason)
      ) {
        toast.error(apiErrorText(error, t, failed), action);
        onStale();
        onClose();
        return;
      }
      setFailure(error);
    } finally {
      setPending(false);
    }
  }

  return (
    <ReviewModal
      title={t(isLater ? "campaignScheduleTitle" : "campaignPublishTitle", { name: delivery.name })}
      description={isLater ? undefined : t("campaignPublishDesc")}
      confirmLabel={t(isLater ? "campaignScheduleOn" : "campaignPublishOn", {
        network: NETWORK[post.channel.network],
      })}
      canConfirm={canConfirm}
      pending={pending}
      onConfirm={confirm}
      onClose={onClose}
    >
      {failure !== null && <ContextualError message={apiErrorText(failure, t, failed)} />}
      {isLater && <ScheduleField value={written} onChange={setWritten} problem={problem} />}
      <PostContent post={post} />
      <PostFiles campaignId={delivery.campaignId} post={post} files={files} problems={[]} />
    </ReviewModal>
  );
}
