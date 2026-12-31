"use client";

import { CAMPAIGN_DESIGN_TEMPLATE, starterDesign } from "@hackos/shared/campaign-design";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { CAMPAIGN_NAME_MAX_LENGTH, type Campaign } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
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
  SelectItem,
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
/** The one that starts with nothing decided goes first. */
const TEMPLATES = [
  CAMPAIGN_TEMPLATES.design,
  ...Object.values(CAMPAIGN_TEMPLATES).filter(({ id }) => id !== CAMPAIGN_DESIGN_TEMPLATE),
];
const NEW_CAMPAIGN = "new";
const BLANK = "blank";
const PLACE_REMINDER = "place_reminder";

/** Closing the dialog keeps what was typed; only what gets created clears it. */
export function CreateItemPanel({
  kind,
  campaign,
  open,
  onOpenChange,
}: {
  kind: CreateKind;
  /** The one it is created in; without it, the dialog asks. */
  campaign?: Campaign;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, language } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const id = useId();
  const canRemind = useCan(CAPABILITIES.APPLICATIONS_REVIEW) && kind === "email";
  const [name, setName] = useState("");
  const [start, setStart] = useState(BLANK);
  const [chosen, setChosen] = useState("");
  const [newName, setNewName] = useState("");
  const [templateId, setTemplateId] = useState<string>("");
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
  // With no campaign to choose from, the only thing left to say is the name of the first one.
  const target = chosen || (choices.data && campaigns.length === 0 ? NEW_CAMPAIGN : "");
  useUnsavedChangesGuard(
    (name !== "" || start !== BLANK || chosen !== "" || newName !== "" || templateId !== "") &&
      !pending,
  );

  const original = starts.find(({ id: startId }) => String(startId) === start);
  const template = TEMPLATES.find((candidate) => candidate.id === templateId);
  const missing = {
    name: campaignName(name) === "",
    campaign: !campaign && target === "",
    newName: !campaign && target === NEW_CAMPAIGN && campaignName(newName) === "",
    template: kind === "piece" && !original && !template,
  };

  /** Its name is the best guess until somebody writes one. */
  function startFrom(next: string) {
    const nameOf = (value: string) =>
      value === PLACE_REMINDER
        ? t("campaignPlaceReminderName")
        : (starts.find(({ id: startId }) => String(startId) === value)?.name ?? "");
    if (name === "" || name === nameOf(start)) setName(nameOf(next));
    setStart(next);
  }

  async function campaignId(): Promise<number> {
    if (campaign) return campaign.id;
    if (target !== NEW_CAMPAIGN) return Number(target);
    const created = await campaignsApi.create({ name: campaignName(newName), objective: null });
    storeCampaign(created);
    // If the rest fails, trying again uses this one instead of making another.
    setChosen(String(created.id));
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
      content: { [language]: { fields: isDesign ? { text1: own } : {}, images: {} } },
      ...(isDesign && {
        design: starterDesign((await piecesApi.brand()).files.map(({ slot }) => slot)),
      }),
    };
  }

  async function createIn(owner: number): Promise<string> {
    if (kind === "piece") {
      const piece = await piecesApi.create(owner, await newPiece());
      storePiece(piece);
      return `/campaigns/${owner}/pieces/${piece.id}`;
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
    if (creating.current || Object.values(missing).some(Boolean)) return;
    creating.current = true;
    setPending(true);
    setFailure(null);
    try {
      const href = await createIn(await campaignId());
      onOpenChange(false);
      setName("");
      setStart(BLANK);
      setChosen("");
      setNewName("");
      setTemplateId("");
      setAsked(false);
      if (mounted.current) router.push(href);
    } catch (err) {
      setFailure(err);
    } finally {
      creating.current = false;
      setPending(false);
    }
  }

  const invalid = (field: keyof typeof missing) => ({
    "aria-invalid": (asked && missing[field]) || undefined,
    "aria-describedby": asked && missing[field] ? `${id}-${field}-error` : undefined,
  });
  const error = (field: keyof typeof missing) =>
    asked &&
    missing[field] && <FieldError id={`${id}-${field}-error`}>{t("fieldRequired")}</FieldError>;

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
        {(canRemind || starts.length > 0) && (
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
                {starts.map((item) => (
                  <SelectItem key={item.id} value={String(item.id)}>
                    {`${item.name} (${item.campaign.name})`}
                  </SelectItem>
                ))}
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
            {...invalid("name")}
          />
          {error("name")}
        </div>
        {kind === "piece" && !original && (
          <div className="grid gap-2">
            <Label htmlFor={`${id}-template`} required>
              {t("campaignPieceTemplate")}
            </Label>
            <Select value={templateId} onValueChange={setTemplateId} disabled={pending}>
              <SelectTrigger
                id={`${id}-template`}
                className="w-full"
                aria-required
                {...invalid("template")}
              >
                <SelectValue placeholder={t("notSet")} />
              </SelectTrigger>
              <SelectContent>
                {TEMPLATES.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {templateName(option.id, t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {error("template") || (
              <p className="text-muted-foreground text-sm">{t("campaignPieceTemplateFixed")}</p>
            )}
          </div>
        )}
        {!campaign && campaigns.length > 0 && (
          <div className="grid gap-2">
            <Label htmlFor={`${id}-campaign`} required>
              {t("campaignLabel")}
            </Label>
            <Select value={target} onValueChange={setChosen} disabled={pending}>
              <SelectTrigger
                id={`${id}-campaign`}
                className="w-full"
                aria-required
                {...invalid("campaign")}
              >
                <SelectValue placeholder={t("notSet")} />
              </SelectTrigger>
              <SelectContent>
                {campaigns.map((option) => (
                  <SelectItem key={option.id} value={String(option.id)}>
                    {option.name}
                  </SelectItem>
                ))}
                <SelectItem value={NEW_CAMPAIGN}>{t("createCampaign")}</SelectItem>
              </SelectContent>
            </Select>
            {error("campaign")}
          </div>
        )}
        {!campaign && target === NEW_CAMPAIGN && (
          <div className="grid gap-2">
            <Label htmlFor={`${id}-new`} required>
              {t("campaignNameOf")}
            </Label>
            <Input
              id={`${id}-new`}
              autoComplete="off"
              maxLength={CAMPAIGN_NAME_MAX_LENGTH}
              readOnly={pending}
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              aria-required
              {...invalid("newName")}
            />
            {error("newName")}
          </div>
        )}
      </form>
    </Modal>
  );
}
