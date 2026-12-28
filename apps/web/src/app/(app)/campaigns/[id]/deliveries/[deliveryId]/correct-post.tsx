"use client";

import {
  campaignPostProblems,
  campaignSentText,
  campaignTextLength,
} from "@hackos/shared/campaign-networks";
import {
  CAMPAIGN_THREAD_TITLE_MAX_LENGTH,
  type CampaignDeliveryDetail,
  type CampaignPublication,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useId, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { storeDelivery } from "@/lib/campaign-deliveries";
import { NETWORK } from "@/lib/campaign-delivery-copy";
import { placementRule, postContentOf, publicationsApi } from "@/lib/campaign-posts";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { TextLength } from "../../text-length";
import { FieldNote, TextLine } from "./text-line";

/** What Discord said about it, as `automod`, which no copy of ours can know. */
function reasonOf(error: unknown): string | null {
  const details = error instanceof ApiError ? (error.details as { reason?: unknown }) : null;
  const reason = details?.reason;
  return typeof reason === "string" ? reason : null;
}

/** Changes what people already see, so it says where and that nobody is told again. */
export function CorrectPost({
  delivery,
  publication,
  onClose,
  onStale,
}: {
  delivery: CampaignDeliveryDetail;
  publication: CampaignPublication;
  onClose: () => void;
  onStale: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  // The one it started from: what somebody else corrects meanwhile is refused, never lost.
  const [seen] = useState(publication);
  const { post, files } = postContentOf(delivery);
  const [text, setText] = useState(post?.text ?? "");
  const [title, setTitle] = useState(post?.thread?.title ?? "");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  if (!post) return null;
  const { network } = post.channel;
  const thread = post.thread && { ...post.thread, title: title.trim() };
  const written = { ...post, text: text.trim(), thread };
  const problems = campaignPostProblems({
    ...{ ...written, network },
    files: files.map(({ asset, altText }) => ({ ...asset, altText })),
  });
  const ofTitle = problems.filter(({ reason }) => reason === "title_missing");
  const ofText = problems.filter(({ reason }) => reason !== "title_missing");
  const isTitleLong = title.trim().length > CAMPAIGN_THREAD_TITLE_MAX_LENGTH;
  const isSame = written.text === post.text && thread?.title === post.thread?.title;
  const canSend =
    problems.length === 0 && !isTitleLong && !(isSame && seen.correction?.isConfirmed !== false);
  const failed = t("couldNotCorrectCampaignPost");
  const said = reasonOf(failure);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !canSend) return;
    setPending(true);
    setFailure(null);
    try {
      const corrected = await publicationsApi.correct(delivery, seen, {
        text: written.text,
        ...(thread && { title: thread.title }),
      });
      storeDelivery({ ...delivery, publication: corrected });
      if (corrected.correction?.isConfirmed) {
        toast.success(t("campaignPostCorrected"), { compactTitle: t("campaignPostCorrect") });
      }
      onClose();
    } catch (error) {
      if (apiErrorReason(error) === ERROR_REASONS.CAMPAIGN_PUBLICATION_CORRECTED) onStale();
      setFailure(error);
      setPending(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      pending={pending}
      size="lg"
      title={t("campaignPostCorrectTitle", { network: NETWORK[network] })}
      description={t("campaignPostCorrectDesc")}
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            {t("cancel")}
          </Button>
          <SubmitButton form={id} pending={pending} disabled={!canSend}>
            {t("campaignPostCorrect")}
          </SubmitButton>
        </>
      }
    >
      <form id={id} noValidate className="space-y-4" onSubmit={send}>
        {failure !== null && (
          <ContextualError
            title={said ? apiErrorText(failure, t, failed) : undefined}
            message={said ?? apiErrorText(failure, t, failed)}
          />
        )}
        {thread && (
          <TextLine
            id={`${id}-title`}
            label={t("campaignPostTitle")}
            value={title}
            max={CAMPAIGN_THREAD_TITLE_MAX_LENGTH}
            problems={ofTitle}
            required
            onChange={setTitle}
          />
        )}
        <div className="grid gap-2">
          <Label htmlFor={`${id}-text`}>{t("campaignEmailBody")}</Label>
          <Textarea
            id={`${id}-text`}
            lang={post.language}
            className="min-h-40 max-h-[60vh]"
            aria-invalid={ofText.length > 0 || undefined}
            aria-describedby={`${id}-text-note`}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <FieldNote id={`${id}-text`} problems={ofText}>
            <TextLength
              length={campaignTextLength(network, campaignSentText(written))}
              max={placementRule(post)?.maxText ?? 0}
            />
          </FieldNote>
        </div>
      </form>
    </Modal>
  );
}
