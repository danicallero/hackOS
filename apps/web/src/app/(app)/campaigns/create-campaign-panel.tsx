"use client";

import { CAMPAIGN_NAME_MAX_LENGTH, CAMPAIGN_OBJECTIVE_MAX_LENGTH } from "@hackos/shared/campaigns";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { useAppForm } from "@/hooks/use-app-form";
import { useMounted } from "@/hooks/use-mounted";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { campaignName, campaignsApi, storeCampaign } from "@/lib/campaigns";
import { type Translate, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

const FORM_ID = "create-campaign";

const createSchema = (t: Translate) =>
  z.object({
    name: z.string().refine((value) => campaignName(value) !== "", t("fieldRequired")),
    // Its counter says it under the field.
    objective: z.string().refine((value) => !overLimit(value, CAMPAIGN_OBJECTIVE_MAX_LENGTH)),
  });
type CreateValues = z.infer<ReturnType<typeof createSchema>>;

/** Closing the dialog keeps what was typed; only a created campaign clears it. */
export function CreateCampaignPanel({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const [failure, setFailure] = useState<unknown>(null);
  // Two Enter presses can both arrive before the button renders as disabled.
  const creating = useRef(false);
  const schema = useMemo(() => createSchema(t), [t]);
  const form = useAppForm<CreateValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", objective: "" },
  });
  const { isDirty, isSubmitting } = form.formState;
  useUnsavedChangesGuard(isDirty && !isSubmitting);

  async function onSubmit(values: CreateValues) {
    if (creating.current) return;
    creating.current = true;
    setFailure(null);
    try {
      const campaign = await campaignsApi.create({
        name: campaignName(values.name),
        objective: values.objective.trim() || null,
      });
      storeCampaign(campaign);
      toast.success(t("campaignCreated"), { compactTitle: t("createCampaign") });
      onOpenChange(false);
      form.reset();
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
      title={t("createCampaign")}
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
          <SubmitButton form={FORM_ID} pending={isSubmitting}>
            {t("createCampaign")}
          </SubmitButton>
        </>
      }
    >
      <Form {...form}>
        <form
          id={FORM_ID}
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-(--page-section-gap)"
        >
          {failure !== null && (
            <ContextualError message={apiErrorText(failure, t, t("couldNotCreateCampaign"))} />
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
                    aria-describedby={`${FORM_ID}-objective-count`}
                  />
                </FormControl>
                <CharacterCount
                  id={`${FORM_ID}-objective-count`}
                  value={field.value}
                  max={CAMPAIGN_OBJECTIVE_MAX_LENGTH}
                />
              </FormItem>
            )}
          />
        </form>
      </Form>
    </Modal>
  );
}
