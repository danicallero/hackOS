"use client";

import { CAMPAIGN_DESIGN_TEMPLATE, starterDesign } from "@hackos/shared/campaign-design";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { Language } from "@hackos/shared/locale";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMounted } from "@/hooks/use-mounted";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { piecesApi, storePiece, templatePiecesKey } from "@/lib/campaign-pieces";
import { templateName } from "@/lib/campaign-template-copy";
import { useLocale } from "@/lib/i18n";

/** The brand sheet and the sample are for whoever makes templates, not for a campaign. */
const NOT_FOR_CAMPAIGNS: readonly string[] = [
  CAMPAIGN_DESIGN_TEMPLATE,
  CAMPAIGN_TEMPLATES["brand-sheet"].id,
  CAMPAIGN_TEMPLATES.sample.id,
];
const READY_MADE = Object.values(CAMPAIGN_TEMPLATES).filter(
  ({ id }) => !NOT_FOR_CAMPAIGNS.includes(id),
);
const _NEW_CAMPAIGN = "new";
const BLANK = "blank";
const _PLACE_REMINDER = "place_reminder";

/** #1420: a design for a post, which gives it its name and its language. */
export function CreateDesignPanel({
  campaignId,
  post,
  open,
  onOpenChange,
}: {
  campaignId: number;
  post: { id: number; name: string; language: Language };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const id = useId();
  const [start, setStart] = useState(BLANK);
  const [failure, setFailure] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  // Two Enter presses can both arrive before the button renders as disabled.
  const creating = useRef(false);
  const source = useServerResource(templatePiecesKey, (signal) => piecesApi.inTemplates(signal), {
    enabled: open,
  });
  const starts = source.data?.items ?? [];
  const { name, language } = post;

  async function newPiece(): Promise<Parameters<typeof piecesApi.create>[1]> {
    const original = starts.find((piece) => String(piece.id) === start);
    if (original) {
      return { name, copyFrom: { campaignId: original.campaign.id, pieceId: original.id } };
    }
    const template = READY_MADE.find((ready) => ready.id === start) ?? CAMPAIGN_TEMPLATES.design;
    const isDesign = template.id === CAMPAIGN_DESIGN_TEMPLATE;
    return {
      name,
      template: { id: template.id, version: template.version },
      content: { [language]: { fields: isDesign ? { text1: name } : {}, images: {} } },
      ...(isDesign && {
        design: starterDesign((await piecesApi.brand()).files.map(({ slot }) => slot)),
      }),
    };
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (creating.current) return;
    creating.current = true;
    setPending(true);
    setFailure(null);
    try {
      const piece = await piecesApi.create(campaignId, await newPiece());
      storePiece(piece);
      onOpenChange(false);
      if (mounted.current)
        router.push(`/campaigns/${campaignId}/pieces/${piece.id}?post=${post.id}`);
    } catch (error) {
      setFailure(error);
    } finally {
      creating.current = false;
      setPending(false);
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      pending={pending}
      title={t("createCampaignPiece")}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            {t("cancel")}
          </Button>
          <SubmitButton form={id} pending={pending}>
            {t("create")}
          </SubmitButton>
        </>
      }
    >
      <form id={id} noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
        {failure !== null && (
          <ContextualError message={apiErrorText(failure, t, t("couldNotCreateCampaignPiece"))} />
        )}
        {source.error !== null && (
          <ContextualError
            message={apiErrorText(source.error, t, t("couldNotLoadCampaignTemplates"))}
            error={source.error}
            onRetry={source.reload}
          />
        )}
        <div className="grid gap-2">
          <Label htmlFor={`${id}-start`}>{t("campaignStartFrom")}</Label>
          <Select value={start} onValueChange={setStart} disabled={pending}>
            <SelectTrigger id={`${id}-start`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={BLANK}>{t("campaignStartBlank")}</SelectItem>
              {starts.length > 0 && (
                <SelectGroup>
                  <SelectLabel>{t("campaignStartTemplates")}</SelectLabel>
                  {starts.map((item) => (
                    <SelectItem key={item.id} value={String(item.id)}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              <SelectGroup>
                <SelectLabel>{t("campaignDesignReadyMade")}</SelectLabel>
                {READY_MADE.map(({ id: templateId }) => (
                  <SelectItem key={templateId} value={templateId}>
                    {templateName(templateId, t)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </form>
    </Modal>
  );
}
