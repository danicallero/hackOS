"use client";

import {
  type Campaign,
  type CampaignDeliveryDetail,
  isCorrectable,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/csr/ShareNetwork";
import { useState } from "react";
import { PostContent } from "@/components/campaigns/post-content";
import { PageSection } from "@/components/common/page-section";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { isConfirmable } from "@/lib/campaign-delivery-copy";
import {
  isUnpublished,
  postContentOf,
  postDraftProblems,
  postFileShape,
  waitingPublication,
} from "@/lib/campaign-posts";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { CreateDesignPanel } from "../../../create-design-panel";
import { CompanyReviews } from "./company-reviews";
import { CorrectPost } from "./correct-post";
import { DeliveryApproval } from "./delivery-approval";
import { DeliveryEditor, useReopening } from "./delivery-editor";
import { OnlyUrgent } from "./only-urgent";
import { PostFiles } from "./post-files";
import { PostForm } from "./post-form";
import { PostPublishing } from "./post-publishing";
import { PublishReview } from "./publish-review";
import { ResolvePublication } from "./resolve-publication";
import type { SendMoment } from "./send-review";
import { usePostActions } from "./use-post-actions";
import { usePostDraft } from "./use-post-draft";
import { usePublicationWatch } from "./use-publication-watch";

/** What this person can do with the post as it is now. */
function useAccess(campaign: Campaign, delivery: CampaignDeliveryDetail, reopened: boolean) {
  const canWrite = useCan(CAPABILITIES.CAMPAIGNS_WRITE);
  const mayApprove = useCan(CAPABILITIES.CAMPAIGNS_APPROVE);
  const mayPublish = useCan(CAPABILITIES.CAMPAIGNS_SEND);
  const isActive = campaign.status === "active";
  const waiting = waitingPublication(delivery);
  const isOpen = isActive && delivery.status !== "canceled" && isUnpublished(delivery);
  const isLocked = delivery.status === "approved" && !reopened;
  return {
    canWrite,
    // A template is copied, never published.
    canApprove: mayApprove && isOpen && !campaign.isTemplate,
    canCancel: canWrite && isOpen,
    canAskCompany: canWrite && isOpen && !campaign.isTemplate,
    canPublish: mayPublish && isOpen && isLocked,
    canSchedule: mayPublish && isActive && waiting !== null && waiting.schedule !== null,
    canHoldBack: mayPublish && isActive && waiting !== null && waiting.schedule === null,
    canResolve: mayPublish && isActive,
    canCorrect:
      mayPublish &&
      mayApprove &&
      isActive &&
      Boolean(delivery.publication && isCorrectable(delivery.publication)),
    readOnly: !canWrite || !isOpen || isLocked,
  };
}

export function PostEditor({
  campaign,
  delivery,
  onStale,
}: {
  campaign: Campaign;
  delivery: CampaignDeliveryDetail;
  /** Reads the campaign and the delivery again. */
  onStale: () => void;
}) {
  const { t, language } = useLocale();
  const mayRender = useCan(CAPABILITIES.CAMPAIGNS_RENDER);
  const [designing, setDesigning] = useState(false);
  const draft = usePostDraft(delivery);
  const actions = usePostActions(delivery, draft, onStale);
  const reopening = useReopening(delivery, draft, actions.clearFailure);
  const [seeingTheirs, setSeeingTheirs] = useState(false);
  const [reviewing, setReviewing] = useState<SendMoment | null>(null);
  const [resolving, setResolving] = useState<"published" | "not_published" | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const publication = delivery.publication ?? null;
  usePublicationWatch(publication, onStale);
  const access = useAccess(campaign, delivery, reopening.reopened);
  const { readOnly } = access;
  const mayReview = access.canPublish || access.canSchedule;
  const isInDoubt = publication?.status === "unknown";
  // Closed for good: neither opens again by itself if the post fails or comes into doubt later.
  if (reviewing && !mayReview) setReviewing(null);
  if (resolving && !isInDoubt) setResolving(null);
  if (correcting && !access.canCorrect) setCorrecting(false);
  const { post, files } = draft.content;
  const problems = postDraftProblems(delivery, draft.content);

  function blocked(): MessageKey | null {
    if (draft.dirty) return "campaignPostApproveSaveFirst";
    if (!post) return "campaignPostChannelFirst";
    if (problems.some(({ reason }) => reason === "empty")) return "campaignPostEmpty";
    const fixes = problems.filter((problem) => !isConfirmable(problem));
    if (fixes.length === 0) return null;
    return fixes.every(({ reason }) => reason === "company_review_pending")
      ? "campaignPostApproveCompanyFirst"
      : "campaignPostApproveFixFirst";
  }

  /** The design is another page, so what is written here is saved before leaving. */
  async function design() {
    if (draft.conflict || (draft.dirty && !(await actions.save()))) return;
    setDesigning(true);
  }

  return (
    <DeliveryEditor
      {...reopening}
      campaign={campaign}
      delivery={delivery}
      draft={draft}
      actions={actions}
      canWrite={access.canWrite}
      canApprove={access.canApprove}
      canCancel={access.canCancel}
      canSchedule={access.canSchedule}
      readOnly={readOnly}
      wentOut={publication?.status === "published"}
      onItsWay={!isUnpublished(delivery)}
      waiting={waitingPublication(delivery)}
      onReschedule={() => setReviewing("later")}
      onSeeTheirs={() => setSeeingTheirs(true)}
      onStale={onStale}
      fields={
        <>
          {!readOnly && <PostForm draft={draft} problems={problems} />}
          {readOnly && post && (
            <PageSection prominent title={t("campaignPostContent")}>
              <div className="space-y-4">
                <PostContent post={post} />
                {delivery.status === "draft" && <OnlyUrgent mentions={post.mentions} />}
              </div>
            </PageSection>
          )}
          <PostFiles
            campaignId={campaign.id}
            post={post}
            files={files}
            problems={isUnpublished(delivery) && delivery.status !== "canceled" ? problems : []}
            draft={readOnly ? undefined : draft}
            onDesign={mayRender ? () => void design() : undefined}
          />
        </>
      }
    >
      {!readOnly && (
        <CreateDesignPanel
          campaignId={campaign.id}
          post={{
            id: delivery.id,
            name: delivery.name,
            language: post?.language ?? language,
            plannedOn: delivery.plannedOn,
            format: postFileShape(post).format,
          }}
          open={designing}
          onOpenChange={setDesigning}
        />
      )}
      <CompanyReviews
        delivery={delivery}
        canAsk={access.canAskCompany}
        unsaved={draft.dirty}
        onStale={onStale}
      />
      {access.canApprove && delivery.status === "draft" && (
        <DeliveryApproval delivery={delivery} blocked={blocked()} actions={actions} />
      )}
      <PostPublishing
        delivery={delivery}
        canPublish={access.canPublish}
        canHoldBack={access.canHoldBack}
        canResolve={access.canResolve}
        canCorrect={access.canCorrect}
        onReview={setReviewing}
        onResolve={setResolving}
        onCorrect={() => setCorrecting(true)}
        actions={actions}
      />
      {reviewing && mayReview && (
        <PublishReview
          delivery={delivery}
          moment={reviewing}
          onClose={() => setReviewing(null)}
          onStale={onStale}
        />
      )}
      {correcting && access.canCorrect && publication && (
        <CorrectPost
          delivery={delivery}
          publication={publication}
          onClose={() => setCorrecting(false)}
          onStale={onStale}
        />
      )}
      {resolving && publication && isInDoubt && (
        <ResolvePublication
          delivery={delivery}
          publication={publication}
          outcome={resolving}
          onClose={() => setResolving(null)}
          onStale={onStale}
        />
      )}
      <SidePanelEditor
        open={seeingTheirs}
        onOpenChange={setSeeingTheirs}
        icon={ShareNetworkIcon}
        size="wide"
        title={t("campaignEmailOtherVersion")}
      >
        <TheirPost delivery={delivery} />
      </SidePanelEditor>
    </DeliveryEditor>
  );
}

function TheirPost({ delivery }: { delivery: CampaignDeliveryDetail }) {
  const { post, files } = postContentOf(delivery);
  return (
    <div className="space-y-(--page-section-gap)">
      {post && <PostContent post={post} />}
      <PostFiles
        campaignId={delivery.campaignId}
        post={post}
        files={files}
        problems={delivery.problems}
      />
    </div>
  );
}
