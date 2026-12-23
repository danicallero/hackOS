"use client";

// #1135

import type { Control, FieldValues, Path, UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { MultilingualInput } from "@/components/common/multilingual-input";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { hasI18nText } from "@/lib/application-field-serialize";
import { trimmedI18n } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";

export const ENTERPRISE_NAME_MAX = 200;
const webAddress = z.string().url("Enter a valid URL");
export const isWebAddress = (value: string) => webAddress.safeParse(value).success;
const optionalUrl = webAddress.or(z.literal(""));
const optionalPositiveInt = z
  .string()
  .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) > 0), "Must be a positive number");

export const enterpriseFormSchema = z.object({
  name: z.string().min(1, "Required").max(ENTERPRISE_NAME_MAX),
  website: optionalUrl,
  logoUrl: optionalUrl,
  logoNegativeUrl: optionalUrl,
  description: z.object({
    en: z.string().max(2000),
    es: z.string().max(2000),
    gl: z.string().max(2000),
  }),
  priority: optionalPositiveInt,
  kind: z.enum(["sponsor", "collaborator"]),
  visibility: z.enum(["visible", "hidden"]),
  availableFrom: z.string(),
  representativeLimit: optionalPositiveInt,
});
export type EnterpriseFormValues = z.infer<typeof enterpriseFormSchema>;

/** H44: null clears it. */
export function descriptionPayload(value: EnterpriseFormValues["description"]) {
  if (!hasI18nText(value)) return { description: null, descriptionI18n: null };
  return { descriptionI18n: trimmedI18n(value) };
}

export type EnterpriseDialogValues = Pick<
  EnterpriseFormValues,
  "logoUrl" | "logoNegativeUrl" | "description"
>;

type EnterpriseForm = UseFormReturn<EnterpriseFormValues>;

export function EnterpriseDescriptionField<
  T extends FieldValues & Pick<EnterpriseFormValues, "description">,
>({ control }: { control: Control<T> }) {
  const { t } = useLocale();
  return (
    <FormField
      control={control}
      name={"description" as Path<T>}
      render={({ field }) => (
        <FormItem>
          <MultilingualInput
            label={t("descriptionLabel")}
            textarea
            value={field.value}
            onChange={field.onChange}
          />
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

export function EnterpriseProfileFields({ form }: { form: EnterpriseForm }) {
  const { t } = useLocale();
  return (
    <>
      <div className="grid items-start gap-(--space-within-section) sm:grid-cols-2">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel required>{t("name")}</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="website"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("websiteLabel")}</FormLabel>
              <FormControl>
                <Input type="url" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
      <EnterpriseDescriptionField control={form.control} />
    </>
  );
}

export function EnterpriseKindPriorityFields({ form }: { form: EnterpriseForm }) {
  const { t } = useLocale();
  return (
    <>
      <FormField
        control={form.control}
        name="kind"
        render={({ field }) => (
          <FormItem>
            <FormLabel required>{t("enterpriseKindLabel")}</FormLabel>
            <Select onValueChange={field.onChange} value={field.value}>
              <FormControl>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="sponsor">{t("enterpriseKindSponsor")}</SelectItem>
                <SelectItem value="collaborator">{t("enterpriseKindCollaborator")}</SelectItem>
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="priority"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("priorityLabel")}</FormLabel>
            <FormControl>
              <Input inputMode="numeric" {...field} />
            </FormControl>
            <FormDescription>{t("lowerShowsFirstDesc")}</FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
    </>
  );
}
