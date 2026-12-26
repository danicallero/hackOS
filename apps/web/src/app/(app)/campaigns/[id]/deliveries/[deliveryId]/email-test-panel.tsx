"use client";

import {
  CAMPAIGN_EMAIL_TEST_MAX_RECIPIENTS,
  type CampaignDeliveryDetail,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Language } from "@hackos/shared/locale";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { useId, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { FieldError } from "@/components/ui/field-error";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ApiError } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import { addressesIn, sendsApi } from "@/lib/campaign-sends";
import { LANGS, languageName, type Translate, useLocale } from "@/lib/i18n";
import { useMe } from "@/lib/session";
import { toast } from "@/lib/toast";
import { Choices } from "../../choices";

const isAddress = (written: string) => /^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(written);

function flawOf(addresses: readonly string[], t: Translate): string | null {
  const unknown = addresses.filter((address) => !isAddress(address));
  if (unknown.length > 0) {
    return t("campaignEmailTestNotAddress", { addresses: unknown.join(", ") });
  }
  return addresses.length > CAMPAIGN_EMAIL_TEST_MAX_RECIPIENTS
    ? t("campaignEmailTestTooMany", { max: CAMPAIGN_EMAIL_TEST_MAX_RECIPIENTS })
    : null;
}

/** The API answers with positions, so that no address travels back. */
function refusedAddresses(error: unknown, sent: readonly string[]): string[] {
  if (apiErrorReason(error) !== ERROR_REASONS.CAMPAIGN_EMAIL_TEST_RECIPIENT_REFUSED) return [];
  const { refused } = (error as ApiError).details as { refused?: number[] };
  return (refused ?? []).flatMap((position) => sent[position] ?? []);
}

export function EmailTestPanel({
  delivery,
  unsaved,
  open,
  onOpenChange,
}: {
  delivery: CampaignDeliveryDetail;
  /** What goes out is what is saved, not what is on screen. */
  unsaved: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const me = useMe();
  const id = useId();
  const [to, setTo] = useState(me?.email ?? "");
  const [skipped, setSkipped] = useState<Language[]>([]);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{ error: unknown; sent: string[] } | null>(null);
  const written = LANGS.filter((language) => delivery.email?.[language]);
  const languages = written.filter((language) => !skipped.includes(language));
  const addresses = addressesIn(to);
  const flaw = flawOf(addresses, t);
  const refused = failure ? refusedAddresses(failure.error, failure.sent) : [];
  const message =
    flaw ??
    (refused.length > 0 ? t("campaignEmailTestRefused", { addresses: refused.join(", ") }) : null);
  const isReady = addresses.length > 0 && !flaw && languages.length > 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !isReady) return;
    setPending(true);
    setFailure(null);
    try {
      const { messages } = await sendsApi.test(delivery, addresses, languages);
      toast.success(t("campaignEmailTestQueued", { count: messages }), {
        compactTitle: t("campaignEmailTest"),
      });
      onOpenChange(false);
    } catch (error) {
      setFailure({ error, sent: addresses });
    } finally {
      setPending(false);
    }
  }

  return (
    <SidePanelEditor
      open={open}
      onOpenChange={onOpenChange}
      pending={pending}
      icon={PaperPlaneTiltIcon}
      title={t("campaignEmailTest")}
      footer={
        <SubmitButton form={id} pending={pending} disabled={!isReady}>
          {t("campaignEmailTest")}
        </SubmitButton>
      }
    >
      <form
        id={id}
        noValidate
        className="space-y-(--page-section-gap)"
        onSubmit={(event) => void submit(event)}
      >
        {failure && refused.length === 0 && (
          <ContextualError
            message={apiErrorText(failure.error, t, t("couldNotSendCampaignEmailTest"))}
          />
        )}
        {unsaved && <p className="text-sm text-pretty">{t("campaignEmailTestSaved")}</p>}
        <div className="grid gap-2">
          <Label htmlFor={`${id}-to`} required>
            {t("campaignEmailTestTo")}
          </Label>
          <Textarea
            id={`${id}-to`}
            rows={2}
            inputMode="email"
            autoComplete="off"
            disabled={pending}
            aria-required
            aria-invalid={message !== null || undefined}
            aria-describedby={`${id}-to-hint${message ? ` ${id}-to-error` : ""}`}
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setFailure(null);
            }}
          />
          {message && <FieldError id={`${id}-to-error`}>{message}</FieldError>}
          <Hint id={`${id}-to-hint`}>
            {t("campaignEmailTestToHint", { max: CAMPAIGN_EMAIL_TEST_MAX_RECIPIENTS })}
          </Hint>
        </div>
        <Choices
          legend={t("campaignPieceLanguages")}
          options={written}
          chosen={languages}
          disabled={pending}
          label={languageName}
          onChange={(next) => setSkipped(written.filter((language) => !next.includes(language)))}
        />
      </form>
    </SidePanelEditor>
  );
}
