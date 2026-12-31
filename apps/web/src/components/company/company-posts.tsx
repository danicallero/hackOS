"use client";

import {
  CAMPAIGN_COMPANY_REVIEW_COMMENT_MAX_LENGTH,
  type CompanyPostReview,
  type CompanyPostReviewList,
} from "@hackos/shared/campaigns";
import { companyPostHref } from "@hackos/shared/notification-destinations";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/csr/ShareNetwork";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { PostContent } from "@/components/campaigns/post-content";
import { CampaignStateBadge } from "@/components/campaigns/state-badge";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { ContextualError } from "@/components/common/contextual-error";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiFileError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { NETWORK } from "@/lib/campaign-delivery-copy";
import {
  COMPANY_REVIEW_STATUS,
  companyPostFilePath,
  companyPostFileUrl,
  companyPostsApi,
  type PostAnswer,
} from "@/lib/company-posts";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { toast } from "@/lib/toast";

const ReviewStatus = ({ status }: Pick<CompanyPostReview, "status">) => (
  <CampaignStateBadge state={COMPANY_REVIEW_STATUS[status]} />
);

/** #2207: the posts about the company, and the one that is open. What waits for it is in Pending. */
export function CompanyPosts({
  enterpriseId,
  reviews: { items, canDecide },
  onAnswered,
}: {
  enterpriseId: number;
  reviews: CompanyPostReviewList;
  onAnswered: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  const requested = Number(useSearchParams().get("post"));
  const open = items.find(({ deliveryId }) => deliveryId === requested);
  const listed = items.filter(({ status }) => !canDecide || status !== "pending");
  return (
    <>
      {listed.length > 0 && (
        <PageSection prominent title={t("companyPosts")}>
          <RowList>
            {listed.map(({ deliveryId, status, post }) => (
              <PageRow
                key={deliveryId}
                href={companyPostHref(enterpriseId, deliveryId)}
                title={NETWORK[post.channel.network]}
                subtitle={post.text || undefined}
                status={<ReviewStatus status={status} />}
              />
            ))}
          </RowList>
        </PageSection>
      )}
      {open && (
        <PostPanel
          key={`${open.deliveryId}-${open.revision}`}
          enterpriseId={enterpriseId}
          review={open}
          canDecide={canDecide && open.status === "pending"}
          onAnswered={onAnswered}
        />
      )}
    </>
  );
}

function PostPanel({
  enterpriseId,
  review,
  canDecide,
  onAnswered,
}: {
  enterpriseId: number;
  review: CompanyPostReview;
  canDecide: boolean;
  onAnswered: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  const id = useId();
  const [writing, setWriting] = useState(false);
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState<PostAnswer["decision"] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const router = useRouter();
  const close = () =>
    router.replace(sponsorLogisticsHref("company", enterpriseId), { scroll: false });

  async function answer(what: PostAnswer, said: MessageKey) {
    setPending(what.decision);
    setFailure(null);
    try {
      await companyPostsApi.decide(enterpriseId, review, what);
      toast.success(t(said));
      setComment("");
      close();
    } catch (error) {
      setFailure(error);
    } finally {
      setPending(null);
      await onAnswered();
    }
  }

  const written = comment.trim();
  const isTooLong = overLimit(comment, CAMPAIGN_COMPANY_REVIEW_COMMENT_MAX_LENGTH);
  const sendable = written !== "" && !isTooLong;
  const footer = writing ? (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={pending !== null}
        onClick={() => setWriting(false)}
      >
        {t("back")}
      </Button>
      <Button
        type="submit"
        form={`${id}-form`}
        disabled={!sendable}
        loading={pending === "changes_requested"}
      >
        {t("send")}
      </Button>
    </>
  ) : (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={pending !== null}
        onClick={() => setWriting(true)}
      >
        {t("companyPostAskChanges")}
      </Button>
      <Button
        type="button"
        loading={pending === "approved"}
        onClick={() => void answer({ decision: "approved" }, "companyPostWasApproved")}
      >
        {t("companyPostApprove")}
      </Button>
    </>
  );

  return (
    <SidePanelEditor
      open
      onOpenChange={(open) => !open && close()}
      icon={ShareNetworkIcon}
      size="wide"
      title={t("companyPostTitle")}
      state={canDecide ? undefined : <ReviewStatus status={review.status} />}
      footer={canDecide ? footer : undefined}
      cancel={false}
      pending={pending !== null}
      dirty={written !== ""}
    >
      <div className="space-y-(--page-section-gap)">
        {failure !== null && (
          <ContextualError message={apiErrorText(failure, t, t("couldNotAnswerCompanyPost"))} />
        )}
        {canDecide && writing && (
          <form
            id={`${id}-form`}
            noValidate
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!sendable) return;
              void answer(
                { decision: "changes_requested", comment: written },
                "companyPostChangesSent",
              );
            }}
          >
            <Label htmlFor={id}>{t("companyPostWhatToChange")}</Label>
            <Textarea
              id={id}
              autoFocus
              className="min-h-24"
              aria-invalid={isTooLong || undefined}
              aria-describedby={`${id}-count`}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
            />
            <CharacterCount
              id={`${id}-count`}
              value={comment}
              max={CAMPAIGN_COMPANY_REVIEW_COMMENT_MAX_LENGTH}
            />
          </form>
        )}
        {review.comment && (
          <p className="text-sm whitespace-pre-wrap wrap-anywhere">{review.comment}</p>
        )}
        <PostContent post={review.post} />
        {review.files.map((file) => (
          <PostFile
            key={file.id}
            enterpriseId={enterpriseId}
            deliveryId={review.deliveryId}
            file={file}
          />
        ))}
      </div>
    </SidePanelEditor>
  );
}

function PostFile({
  enterpriseId,
  deliveryId,
  file: { id, kind, width, height, fileName, altText },
}: {
  enterpriseId: number;
  deliveryId: number;
  file: CompanyPostReview["files"][number];
}) {
  const { t } = useLocale();
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  if (failure) {
    return (
      <ContextualError message={apiErrorText(failure.error, t, t("couldNotLoadCampaignFile"))} />
    );
  }
  const media = {
    src: companyPostFileUrl(enterpriseId, deliveryId, id),
    ...{ width, height, className: "h-auto w-full rounded-control border" },
    onError: () =>
      void apiFileError(companyPostFilePath(enterpriseId, deliveryId, id)).then((error) =>
        setFailure({ error }),
      ),
  };
  return kind === "image" ? (
    // biome-ignore lint/performance/noImgElement: private and served by the API, which next/image cannot read.
    <img {...media} alt={altText || fileName} />
  ) : (
    <video {...media} controls playsInline preload="metadata" aria-label={altText || fileName} />
  );
}
