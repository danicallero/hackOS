"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { SwitchRow } from "@/components/common/form-rows";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { useSaveError } from "@/hooks/use-save-error";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { CertificateSettings } from "@/lib/certificates";
import { type Translate, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { ConfigForm } from "../../settings/event/config-form";

const schema = (t: Translate) =>
  z
    .object({
      automatic: z.boolean(),
      minReviewHours: z
        .string()
        .refine(
          (value) =>
            value.trim() === "" ||
            (Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 999),
          t("fieldMustBeNumber"),
        ),
      minHours: z
        .string()
        .refine(
          (value) =>
            value.trim() === "" ||
            (Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 999),
          t("fieldMustBeNumber"),
        ),
      awardHours: z
        .string()
        .refine(
          (value) =>
            value.trim() === "" ||
            (Number.isFinite(Number(value)) && Number(value) > 0 && Number(value) <= 999),
          t("fieldMustBeNumber"),
        ),
      issuerName: z.string().trim().min(1, t("required")).max(200, t("tooLong")),
      issuerTaxId: z.string().trim().max(30, t("tooLong")),
    })
    .superRefine((values, ctx) => {
      if (values.automatic && values.minHours.trim() === "")
        ctx.addIssue({ code: "custom", path: ["minHours"], message: t("required") });
    });
type Values = z.infer<ReturnType<typeof schema>>;
const fromSettings = (settings: CertificateSettings): Values => ({
  automatic: settings.minHours !== null,
  minReviewHours: settings.minReviewHours == null ? "" : String(settings.minReviewHours),
  minHours: settings.minHours == null ? "" : String(settings.minHours),
  awardHours: settings.awardHours == null ? "" : String(settings.awardHours),
  issuerName: settings.issuerName,
  issuerTaxId: settings.issuerTaxId ?? "",
});

/** H24, #1083 */
export function CertificatePolicyForm({
  settings,
  onSaved,
  onDirtyChange,
}: {
  settings: CertificateSettings;
  onSaved: (settings: CertificateSettings) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema(t)),
    defaultValues: fromSettings(settings),
  });
  const [, setSaveState] = useCategorySaveState(form.formState.isDirty, onDirtyChange);
  const { saveError, failSave, clearSaveError } = useSaveError(useWatch({ control: form.control }));
  const automatic = form.watch("automatic");
  async function save(values: Values) {
    clearSaveError();
    setSaveState("saving");
    try {
      const dirty = form.formState.dirtyFields;
      const next = await api.put<CertificateSettings>("/api/certificates/settings", {
        ...((dirty.automatic || dirty.minHours) && {
          minHours: values.automatic ? Number(values.minHours) : null,
        }),
        ...(dirty.minReviewHours && {
          minReviewHours:
            values.minReviewHours.trim() === "" ? null : Number(values.minReviewHours),
        }),
        ...(dirty.awardHours && {
          awardHours: values.awardHours.trim() === "" ? null : Number(values.awardHours),
        }),
        ...(dirty.issuerName && { issuerName: values.issuerName }),
        ...(dirty.issuerTaxId && { issuerTaxId: values.issuerTaxId.trim() || null }),
      });
      onSaved(next);
      form.reset(fromSettings(next));
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("certificates") });
    } catch (err) {
      setSaveState("error");
      failSave(apiErrorText(err, t, t("couldNotSaveEventSettings")));
    }
  }
  return (
    <Form {...form}>
      <ConfigForm
        onSubmit={form.handleSubmit(save)}
        pending={form.formState.isSubmitting}
        dirty={form.formState.isDirty}
        error={saveError}
        onDiscard={() => form.reset(fromSettings(settings))}
      >
        <fieldset
          disabled={form.formState.isSubmitting}
          className="space-y-(--space-within-section)"
        >
          <FormField
            control={form.control}
            name="automatic"
            render={({ field }) => (
              <SwitchRow
                plain
                label={t("certificateAutomaticIssue")}
                labelClassName="font-medium"
                checked={field.value}
                onCheckedChange={field.onChange}
              />
            )}
          />
          {automatic && (
            <FormField
              control={form.control}
              name="minHours"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>{t("certificateMinConfirmedHours")}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="number"
                      min={0}
                      max={999}
                      step={0.01}
                      className="max-w-48 tabular-nums"
                    />
                  </FormControl>
                  <FormDescription>{t("certificateConfirmedHoursHelp")}</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
          <FormField
            control={form.control}
            name="minReviewHours"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("certificateMinReviewHours")}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    type="number"
                    min={0}
                    max={999}
                    step={0.01}
                    className="max-w-48 tabular-nums"
                  />
                </FormControl>
                <FormDescription>{t("certificateReviewThresholdHelp")}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="awardHours"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("certificatePolicyAwardHours")}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    type="number"
                    min={0.01}
                    max={999}
                    step={0.01}
                    className="max-w-48 tabular-nums"
                  />
                </FormControl>
                <FormDescription>{t("certificatePolicyAwardHoursHelp")}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="issuerName"
            render={({ field }) => (
              <FormItem>
                <FormLabel required>{t("certificateIssuerName")}</FormLabel>
                <FormControl>
                  <Input {...field} maxLength={200} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="issuerTaxId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("certificateIssuerTaxId")}</FormLabel>
                <FormControl>
                  <Input {...field} maxLength={30} className="max-w-48" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </fieldset>
      </ConfigForm>
    </Form>
  );
}
