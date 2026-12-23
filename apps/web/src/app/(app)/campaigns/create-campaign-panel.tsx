"use client";

import { CAMPAIGN_NAME_MAX_LENGTH, CAMPAIGN_OBJECTIVE_MAX_LENGTH } from "@hackos/shared/campaigns";
import { zodResolver } from "@hookform/resolvers/zod";
import { BroadcastIcon } from "@phosphor-icons/react/dist/csr/Broadcast";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ContextualError } from "@/components/common/contextual-error";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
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
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { campaignName, campaignsApi, storeCampaign } from "@/lib/campaigns";
import { type Translate, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

const FORM_ID = "create-campaign";

const createSchema = (t: Translate) =>
  z.object({
    name: z.string().refine((value) => campaignName(value) !== "", t("fieldRequired")),
    objective: z.string(),
  });
type CreateValues = z.infer<ReturnType<typeof createSchema>>;

/** Closing the panel keeps what was typed; only a created campaign clears it. */
export function CreateCampaignPanel({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const [failure, setFailure] = useState<unknown>(null);
  // Two Enter presses can both arrive before the button renders as disabled.
  const creating = useRef(false);
  const schema = useMemo(() => createSchema(t), [t]);
  const form = useForm<CreateValues>({
    mode: "onBlur",
    reValidateMode: "onBlur",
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
      router.push(`/campaigns/${campaign.id}`);
    } catch (err) {
      setFailure(err);
    } finally {
      creating.current = false;
    }
  }

  return (
    <SidePanelEditor
      open={open}
      onOpenChange={(next) => !isSubmitting && onOpenChange(next)}
      icon={BroadcastIcon}
      title={t("newCampaign")}
      footer={
        <>
          <Button variant="outline" disabled={isSubmitting} onClick={() => onOpenChange(false)}>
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
                <FormLabel>{t("name")}</FormLabel>
                <FormControl>
                  <Input
                    autoComplete="off"
                    aria-required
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
                <FormLabel>
                  {t("campaignObjective")}
                  {t("optionalSuffix")}
                </FormLabel>
                <FormControl>
                  <Textarea
                    maxLength={CAMPAIGN_OBJECTIVE_MAX_LENGTH}
                    readOnly={isSubmitting}
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </form>
      </Form>
    </SidePanelEditor>
  );
}
