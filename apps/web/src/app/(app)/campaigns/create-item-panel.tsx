"use client";

import { CAMPAIGN_DESIGN_TEMPLATE, starterDesign } from "@hackos/shared/campaign-design";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { CAMPAIGN_NAME_MAX_LENGTH, type Campaign } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Language } from "@hackos/shared/locale";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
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
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveriesApi, storeDelivery } from "@/lib/campaign-deliveries";
import { outgoingApi, templateItemsKey } from "@/lib/campaign-outgoing";
import { piecesApi, storePiece, templatePiecesKey } from "@/lib/campaign-pieces";
import { templateName } from "@/lib/campaign-template-copy";
import { campaignChoicesKey, campaignName, campaignsApi, storeCampaign } from "@/lib/campaigns";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";

export type CreateKind = "email" | "social" | "piece";

const TITLE: Record<CreateKind, MessageKey> = {
  email: "newCampaignEmail",
  social: "newCampaignPost",
  piece: "createCampaignPiece",
};
const FAILURE: Record<CreateKind, MessageKey> = {
  email: "couldNotCreateCampaignEmail",
  social: "couldNotCreateCampaignPost",
  piece: "couldNotCreateCampaignPiece",
};
/** The brand sheet and the sample are for whoever makes templates, not for a campaign. */
const NOT_FOR_CAMPAIGNS: readonly string[] = [
  CAMPAIGN_DESIGN_TEMPLATE,
  CAMPAIGN_TEMPLATES["brand-sheet"].id,
  CAMPAIGN_TEMPLATES.sample.id,
];
const READY_MADE = Object.values(CAMPAIGN_TEMPLATES).filter(
  ({ id }) => !NOT_FOR_CAMPAIGNS.includes(id),
);
const NEW_CAMPAIGN = "new";
const BLANK = "blank";
const PLACE_REMINDER = "place_reminder";

/** Closing the dialog keeps what was typed; only what gets created clears it. */
export function CreateItemPanel({
  kind,
  campaign,
  forPost,
  open,
  onOpenChange,
}: {
  kind: CreateKind;
  /** The one it is created in; without it, the dialog asks. */
  campaign?: Campaign;
  /** The post a design is made for, which gives it its name and its language. */
  forPost?: { id: number; name: string; language: Language };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, language } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const id = useId();
  const canRemind = useCan(CAPABILITIES.APPLICATIONS_REVIEW) && kind === "email";
  const [name, setName] = useState(forPost?.name ?? "");
  const [start, setStart] = useState(BLANK);
  const [target, setTarget] = useState(NEW_CAMPAIGN);
  const [asked, setAsked] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  // Two Enter presses can both arrive before the button renders as disabled.
  const creating = useRef(false);
  const choices = useServerResource(campaignChoicesKey, (signal) => campaignsApi.choices(signal), {
    enabled: open && !campaign,
  });
  const deliveryKind = kind === "social" ? "social" : "email";
  const templates = useServerResource(
    templateItemsKey(deliveryKind),
    (signal) => outgoingApi.inTemplates(deliveryKind, signal),
    { enabled: open && kind !== "piece" },
  );
  const templatePieces = useServerResource(
    templatePiecesKey,
    (signal) => piecesApi.inTemplates(signal),
    { enabled: open && kind === "piece" },
  );
  const source = kind === "piece" ? templatePieces : templates;
  const starts = source.data?.items ?? [];
  const campaigns = choices.data?.items ?? [];
  useUnsavedChangesGuard(
    (name !== (forPost?.name ?? "") || start !== BLANK || target !== NEW_CAMPAIGN) && !pending,
  );

  const original = starts.find(({ id: startId }) => String(startId) === start);
  const template = READY_MADE.find(({ id: templateId }) => templateId === start);
  const isUnnamed = campaignName(name) === "";

  /** Its name is the best guess until somebody writes one. */
  function startFrom(next: string) {
    const nameOf = (value: string) => {
      if (value === PLACE_REMINDER) return t("campaignPlaceReminderName");
      if (value === BLANK) return "";
      return (
        starts.find(({ id: startId }) => String(startId) === value)?.name ?? templateName(value, t)
      );
    };
    if (!forPost && (name === "" || name === nameOf(start))) setName(nameOf(next));
    setStart(next);
  }

  async function campaignId(): Promise<number> {
    if (campaign) return campaign.id;
    if (target !== NEW_CAMPAIGN) return Number(target);
    const created = await campaignsApi.create({ name: campaignName(name), objective: null });
    storeCampaign(created);
    // If the rest fails, trying again uses this one instead of making another.
    setTarget(String(created.id));
    choices.refresh();
    return created.id;
  }

  async function newPiece(): Promise<Parameters<typeof piecesApi.create>[1]> {
    const own = campaignName(name);
    if (original) {
      return { name: own, copyFrom: { campaignId: original.campaign.id, pieceId: original.id } };
    }
    const { id: chosenId, version } = template ?? CAMPAIGN_TEMPLATES.design;
    const isDesign = chosenId === CAMPAIGN_DESIGN_TEMPLATE;
    return {
      name: own,
      template: { id: chosenId, version },
      // The API asks for a language: the author starts in their own and adds the others.
      content: {
        [forPost?.language ?? language]: { fields: isDesign ? { text1: own } : {}, images: {} },
      },
      ...(isDesign && {
        design: starterDesign((await piecesApi.brand()).files.map(({ slot }) => slot)),
      }),
    };
  }

  async function createIn(owner: number): Promise<string> {
    if (kind === "piece") {
      const piece = await piecesApi.create(owner, await newPiece());
      storePiece(piece);
      return `/campaigns/${owner}/pieces/${piece.id}${forPost ? `?post=${forPost.id}` : ""}`;
    }
    const delivery = await deliveriesApi.create(owner, {
      kind: deliveryKind,
      name: campaignName(name),
      ...(start === PLACE_REMINDER && { startFrom: start }),
      ...(original && {
        copyFrom: { campaignId: original.campaign.id, deliveryId: original.id },
      }),
    });
    storeDelivery(delivery);
    return `/campaigns/${owner}/deliveries/${delivery.id}`;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setAsked(true);
    if (creating.current || isUnnamed) return;
    creating.current = true;
    setPending(true);
    setFailure(null);
    try {
      const href = await createIn(await campaignId());
      onOpenChange(false);
      setName(forPost?.name ?? "");
      setStart(BLANK);
      setTarget(NEW_CAMPAIGN);
      setAsked(false);
      if (mounted.current) router.push(href);
    } catch (err) {
      setFailure(err);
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
      title={t(TITLE[kind])}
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
      <form
        id={id}
        noValidate
        onSubmit={(event) => void submit(event)}
        className="space-y-(--page-section-gap)"
      >
        {failure !== null && (
          <ContextualError message={apiErrorText(failure, t, t(FAILURE[kind]))} />
        )}
        {source.error !== null && (
          <ContextualError
            message={apiErrorText(source.error, t, t("couldNotLoadCampaignTemplates"))}
            error={source.error}
            onRetry={source.reload}
          />
        )}
        {choices.error !== null && (
          <ContextualError
            message={apiErrorText(choices.error, t, t("couldNotLoadCampaigns"))}
            error={choices.error}
            onRetry={choices.reload}
          />
        )}
        {(kind === "piece" || canRemind || starts.length > 0) && (
          <div className="grid gap-2">
            <Label htmlFor={`${id}-start`}>{t("campaignStartFrom")}</Label>
            <Select value={start} onValueChange={startFrom} disabled={pending}>
              <SelectTrigger id={`${id}-start`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={BLANK}>{t("campaignStartBlank")}</SelectItem>
                {canRemind && (
                  <SelectItem value={PLACE_REMINDER}>{t("newCampaignPlaceReminder")}</SelectItem>
                )}
                {starts.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>{t("campaignStartTemplates")}</SelectLabel>
                    {starts.map((item) => (
                      <SelectItem key={item.id} value={String(item.id)}>
                        {`${item.name} (${item.campaign.name})`}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
                {kind === "piece" && (
                  <SelectGroup>
                    <SelectLabel>{t("campaignDesignReadyMade")}</SelectLabel>
                    {READY_MADE.map(({ id: templateId }) => (
                      <SelectItem key={templateId} value={templateId}>
                        {templateName(templateId, t)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor={`${id}-name`} required>
            {t("name")}
          </Label>
          <Input
            id={`${id}-name`}
            autoComplete="off"
            maxLength={CAMPAIGN_NAME_MAX_LENGTH}
            readOnly={pending}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-required
            aria-invalid={(asked && isUnnamed) || undefined}
            aria-describedby={asked && isUnnamed ? `${id}-name-error` : undefined}
          />
          {asked && isUnnamed && (
            <FieldError id={`${id}-name-error`}>{t("fieldRequired")}</FieldError>
          )}
        </div>
        {!campaign && campaigns.length > 0 && (
          <div className="grid gap-2">
            <Label htmlFor={`${id}-campaign`}>{t("campaignLabel")}</Label>
            <Select value={target} onValueChange={setTarget} disabled={pending}>
              <SelectTrigger id={`${id}-campaign`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NEW_CAMPAIGN}>{t("campaignNewWithName")}</SelectItem>
                {campaigns.map((option) => (
                  <SelectItem key={option.id} value={String(option.id)}>
                    {option.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </form>
    </Modal>
  );
}
