"use client";

import type { CampaignDeliveryDetail, CampaignPublication } from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useId, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { storeDelivery } from "@/lib/campaign-deliveries";
import { publicationsApi } from "@/lib/campaign-posts";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { CHANGED_ELSEWHERE } from "./use-delivery-actions";

/** Somebody has looked at the network, which hackOS could not (docs/features/campaigns/social-provider.md). */
export function ResolvePublication({
  delivery,
  publication,
  outcome,
  onClose,
  onStale,
}: {
  delivery: CampaignDeliveryDetail;
  publication: CampaignPublication;
  outcome: "published" | "not_published";
  onClose: () => void;
  onStale: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const isOut = outcome === "published";
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const action = t(isOut ? "campaignPublicationIsOut" : "campaignPublicationIsNotOut");
  const failed = t("couldNotResolveCampaignPublication");

  async function confirm() {
    if (pending) return;
    setPending(true);
    setFailure(null);
    try {
      const resolved = await publicationsApi.resolve(
        delivery,
        publication,
        isOut
          ? { outcome, ...(url.trim() && { url: url.trim() }) }
          : { outcome, ...(publication.risk && { acceptedRisk: publication.risk }) },
      );
      storeDelivery({ ...delivery, publication: resolved });
      toast.success(t("campaignPublicationResolved"), { compactTitle: action });
      onClose();
    } catch (error) {
      const reason = apiErrorReason(error);
      // Stays open: the risk it shows changes with the delivery, and the person accepts that one.
      if (reason === ERROR_REASONS.CAMPAIGN_PUBLICATION_RISK) onStale();
      if (CHANGED_ELSEWHERE.includes(reason)) {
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
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      pending={pending}
      title={t(isOut ? "campaignPublicationIsOutTitle" : "campaignPublicationIsNotOutTitle")}
      description={
        isOut || !publication.risk ? undefined : t(`campaignPublicationAccept_${publication.risk}`)
      }
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="button" loading={pending} onClick={() => void confirm()}>
            {action}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {failure !== null && <ContextualError message={apiErrorText(failure, t, failed)} />}
        {isOut && (
          <div className="grid gap-2">
            <Label htmlFor={id}>{t("campaignPublicationUrl")}</Label>
            <Input
              id={id}
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="https://"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
          </div>
        )}
      </div>
    </Modal>
  );
}
