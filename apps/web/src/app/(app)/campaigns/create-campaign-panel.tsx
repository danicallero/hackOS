"use client";

import {
  CAMPAIGN_NAME_MAX_LENGTH,
  CAMPAIGN_OBJECTIVE_MAX_LENGTH,
  CAMPAIGN_STARTERS,
  type Campaign,
  type CampaignStarter,
} from "@hackos/shared/campaigns";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAppForm } from "@/hooks/use-app-form";
import { useMounted } from "@/hooks/use-mounted";
import { useServerResource } from "@/hooks/use-server-resource";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { campaignName, campaignsApi, storeCampaign, templateChoicesKey } from "@/lib/campaigns";
import { type MessageKey, type Translate, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { STARTER_NAME, useStarters } from "./use-starters";

const BLANK = "blank";
const starterValue = (starter: CampaignStarter) => `starter:${starter}`;

const titleOf = (isTemplate: boolean, copies: boolean): MessageKey => {
  if (copies) return isTemplate ? "campaignSaveAsTemplate" : "campaignUseTemplate";
  return isTemplate ? "createCampaignTemplate" : "createCampaign";
};

const createSchema = (t: Translate) =>
  z.object({
    name: z.string().refine((value) => campaignName(value) !== "", t("fieldRequired")),
    // Its counter says it under the field.
    objective: z.string().refine((value) => !overLimit(value, CAMPAIGN_OBJECTIVE_MAX_LENGTH)),
  });
type CreateValues = z.infer<ReturnType<typeof createSchema>>;

/** Closing the dialog keeps what was typed; only a created campaign clears it. */
export function CreateCampaignPanel({
  from,
  starter,
  isTemplate = false,
  open,
  onOpenChange,
}: {
  /** What to copy. Without it, a campaign can still start from a template. */
  from?: Campaign;
  /** The ready-made template of hackOS to use. */
  starter?: CampaignStarter;
  isTemplate?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  // Two of them are on the page at once.
  const formId = useId();
  const router = useRouter();
  const mounted = useMounted();
  const [templateId, setTemplateId] = useState(BLANK);
  const asksForStart = !from && !starter && !isTemplate;
  const templates = useServerResource(
    templateChoicesKey,
    (signal) => campaignsApi.templateChoices(signal),
    { enabled: open && asksForStart },
  );
  const { left: starters } = useStarters(open && asksForStart);
  const choices = templates.data?.items ?? [];
  const readyMade =
    starter ?? CAMPAIGN_STARTERS.find((candidate) => starterValue(candidate) === templateId);
  const original = from ?? choices.find(({ id }) => String(id) === templateId);
  const title = t(titleOf(isTemplate, from !== undefined || starter !== undefined));
  const [failure, setFailure] = useState<unknown>(null);
  // Two Enter presses can both arrive before the button renders as disabled.
  const creating = useRef(false);
  const schema = useMemo(() => createSchema(t), [t]);
  const form = useAppForm<CreateValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: starter ? t(STARTER_NAME[starter]) : (from?.name ?? ""), objective: "" },
  });
  const { isDirty, isSubmitting } = form.formState;
  useUnsavedChangesGuard((isDirty || templateId !== BLANK) && !isSubmitting);

  async function onSubmit(values: CreateValues) {
    if (creating.current) return;
    creating.current = true;
    setFailure(null);
    try {
      const name = campaignName(values.name);
      // Adding it again gives the same one, so trying again after a failure is safe.
      const source = readyMade ? await campaignsApi.addStarter(readyMade) : original;
      const campaign = source
        ? await campaignsApi.copy(source.id, { name, isTemplate })
        : await campaignsApi.create({
            name,
            objective: values.objective.trim() || null,
            isTemplate,
          });
      storeCampaign(campaign);
      toast.success(t(isTemplate ? "campaignTemplateCreated" : "campaignCreated"), {
        compactTitle: title,
      });
      onOpenChange(false);
      form.reset();
      setTemplateId(BLANK);
      if (mounted.current) router.push(`/campaigns/${campaign.id}`);
    } catch (err) {
      setFailure(err);
    } finally {
      creating.current = false;
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      pending={isSubmitting}
      title={title}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            {t("cancel")}
          </Button>
          <SubmitButton form={formId} pending={isSubmitting}>
            {t("create")}
          </SubmitButton>
        </>
      }
    >
      <Form {...form}>
        <form
          id={formId}
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-(--page-section-gap)"
        >
          {failure !== null && (
            <ContextualError message={apiErrorText(failure, t, t("couldNotCreateCampaign"))} />
          )}
          {choices.length + starters.length > 0 && asksForStart && (
            <div className="grid gap-2">
              <Label htmlFor={`${formId}-template`}>{t("campaignStartFrom")}</Label>
              <Select value={templateId} onValueChange={setTemplateId} disabled={isSubmitting}>
                <SelectTrigger id={`${formId}-template`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={BLANK}>{t("campaignStartBlank")}</SelectItem>
                  {choices.map(({ id, name }) => (
                    <SelectItem key={id} value={String(id)}>
                      {name}
                    </SelectItem>
                  ))}
                  {starters.map((candidate) => (
                    <SelectItem key={candidate} value={starterValue(candidate)}>
                      {t(STARTER_NAME[candidate])}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel required>{t("name")}</FormLabel>
                <FormControl>
                  <Input
                    autoComplete="off"
                    maxLength={CAMPAIGN_NAME_MAX_LENGTH}
                    readOnly={isSubmitting}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          {!original && !readyMade && (
            <FormField
              control={form.control}
              name="objective"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("campaignObjective")}</FormLabel>
                  <FormControl>
                    <Textarea
                      readOnly={isSubmitting}
                      {...field}
                      aria-invalid={overLimit(field.value, CAMPAIGN_OBJECTIVE_MAX_LENGTH)}
                      aria-describedby={`${formId}-objective-count`}
                    />
                  </FormControl>
                  <CharacterCount
                    id={`${formId}-objective-count`}
                    value={field.value}
                    max={CAMPAIGN_OBJECTIVE_MAX_LENGTH}
                  />
                </FormItem>
              )}
            />
          )}
        </form>
      </Form>
    </Modal>
  );
}
