"use client";

import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { CAMPAIGN_NAME_MAX_LENGTH } from "@hackos/shared/campaigns";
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
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { piecesApi, storePiece } from "@/lib/campaign-pieces";
import { templateName } from "@/lib/campaign-template-copy";
import { campaignName } from "@/lib/campaigns";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

const TEMPLATES = Object.values(CAMPAIGN_TEMPLATES);

/** Closing the dialog keeps what was typed; only a created piece clears it. */
export function CreatePiecePanel({
  campaignId,
  open,
  onOpenChange,
}: {
  campaignId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, language } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const id = useId();
  const [name, setName] = useState("");
  const [templateId, setTemplateId] = useState<string>("");
  const [asked, setAsked] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  // Two Enter presses can both arrive before the button renders as disabled.
  const creating = useRef(false);
  useUnsavedChangesGuard((name !== "" || templateId !== "") && !pending);

  const template = TEMPLATES.find((candidate) => candidate.id === templateId);
  const missingName = asked && campaignName(name) === "";
  const missingTemplate = asked && !template;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setAsked(true);
    if (creating.current || campaignName(name) === "" || !template) return;
    creating.current = true;
    setPending(true);
    setFailure(null);
    try {
      const piece = await piecesApi.create(campaignId, {
        name: campaignName(name),
        template: { id: template.id, version: template.version },
        // The API asks for a language: the author starts in their own and adds the others.
        content: { [language]: { fields: {}, images: {} } },
      });
      storePiece(piece);
      toast.success(t("campaignPieceCreated"), { compactTitle: t("createCampaignPiece") });
      onOpenChange(false);
      setName("");
      setTemplateId("");
      setAsked(false);
      if (mounted.current) router.push(`/campaigns/${campaignId}/pieces/${piece.id}`);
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
            {t("createCampaignPiece")}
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
          <ContextualError message={apiErrorText(failure, t, t("couldNotCreateCampaignPiece"))} />
        )}
        <div className="grid gap-2">
          <Label htmlFor={`${id}-name`} required>
            {t("name")}
          </Label>
          <Input
            id={`${id}-name`}
            autoComplete="off"
            aria-required
            aria-invalid={missingName || undefined}
            aria-describedby={missingName ? `${id}-name-error` : undefined}
            maxLength={CAMPAIGN_NAME_MAX_LENGTH}
            readOnly={pending}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          {missingName && <FieldError id={`${id}-name-error`}>{t("fieldRequired")}</FieldError>}
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-template`} required>
            {t("campaignPieceTemplate")}
          </Label>
          <Select value={templateId} onValueChange={setTemplateId} disabled={pending}>
            <SelectTrigger
              id={`${id}-template`}
              className="w-full"
              aria-required
              aria-invalid={missingTemplate || undefined}
              aria-describedby={`${id}-template-note`}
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
          {missingTemplate ? (
            <FieldError id={`${id}-template-note`}>{t("fieldRequired")}</FieldError>
          ) : (
            <p id={`${id}-template-note`} className="text-muted-foreground text-sm">
              {t("campaignPieceTemplateFixed")}
            </p>
          )}
        </div>
      </form>
    </Modal>
  );
}
