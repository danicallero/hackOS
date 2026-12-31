"use client";

import type { CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useId, useState } from "react";
import { PostContent } from "@/components/campaigns/post-content";
import { eventToday } from "@/components/common/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { storeDelivery } from "@/lib/campaign-deliveries";
import { NETWORK } from "@/lib/campaign-delivery-copy";
import { postContentOf, publicationsApi, waitingPublication } from "@/lib/campaign-posts";
import { plannedTime, readSchedule } from "@/lib/campaign-schedule";
import { formatEventDate, toDatetimeLocal } from "@/lib/datetime";
import { useEventTimeZone } from "@/lib/event-time";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { mentionOfAll, OnlyUrgent } from "./only-urgent";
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
  const [written, setWritten] = useState(() =>
    waiting?.schedule ? toDatetimeLocal(waiting.schedule.at) : plannedTime(delivery, eventToday()),
  );
  const { schedule, problem, note } = readSchedule(written, zone, t, language);
  const urgentId = useId();
  const [isUrgent, setIsUrgent] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const { post, files } = postContentOf(delivery);
  if (!post) return null;
  const isForAll = mentionOfAll(post.mentions) !== undefined;
  const canConfirm = (!isLater || schedule !== null) && (!isForAll || isUrgent);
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
      failure={failure === null ? null : apiErrorText(failure, t, failed)}
      fields={
        isLater && (
          <ScheduleField value={written} onChange={setWritten} problem={problem} note={note} />
        )
      }
    >
      <PostContent post={post} />
      {isForAll && (
        <div className="space-y-3">
          <OnlyUrgent mentions={post.mentions} />
          <div className="flex items-center gap-2">
            <Checkbox
              id={urgentId}
              checked={isUrgent}
              onCheckedChange={(checked) => setIsUrgent(checked === true)}
            />
            <Label htmlFor={urgentId}>{t("campaignPostIsUrgent")}</Label>
          </div>
        </div>
      )}
      <PostFiles campaignId={delivery.campaignId} post={post} files={files} problems={[]} />
    </ReviewModal>
  );
}
