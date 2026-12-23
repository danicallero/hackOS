"use client";

// H11

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AccessDenied } from "@/components/common/access-denied";
import { ActionGroup } from "@/components/common/action-group";
import { DateTimeInput } from "@/components/common/datetime-input";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SubmitButton } from "@/components/common/submit-button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type ApplicationForm, fromLocalInput } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";

type CreateValues = {
  name: string;
  open_at: string;
  close_at: string;
};

const EMPTY: CreateValues = {
  name: "",
  open_at: "",
  close_at: "",
};

export default function NewApplicationFormPage() {
  const router = useRouter();
  const { t } = useLocale();
  const canManage = useCan(CAPABILITIES.APPLICATIONS_MANAGE);
  const localizedCreateSchema = useMemo(
    () =>
      z.object({
        name: z.string().min(1, t("required")).max(200),
        open_at: z.string(),
        close_at: z.string(),
      }),
    [t],
  );

  const form = useForm<CreateValues>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(localizedCreateSchema),
    defaultValues: EMPTY,
  });

  async function onCreate(values: CreateValues) {
    try {
      // H11: optional form policy is set later in the builder.
      const created = await api.post<ApplicationForm>("/api/applications", {
        name: values.name.trim(),
        template: [],
        open_at: fromLocalInput(values.open_at),
        close_at: fromLocalInput(values.close_at),
      });
      toast.success(t("formCreated"), { compactTitle: t("createForm") });
      router.push(`/applications/${created.id}`);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotCreateForm")), t("createForm"));
    }
  }

  if (!canManage) {
    return <AccessDenied ask={t("applicationsAccessDeniedDesc")} />;
  }

  return (
    <PageLayout width="reading">
      <PageHeader title={t("newApplicationForm")} />

      <Form {...form}>
        <form noValidate onSubmit={form.handleSubmit(onCreate)}>
          <div className="space-y-(--space-within-section)">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>{t("name")}</FormLabel>
                  <FormControl>
                    <Input placeholder={t("exampleFormNamePlaceholder")} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="open_at"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("colOpens")}</FormLabel>
                    <FormControl>
                      <DateTimeInput
                        value={field.value}
                        onChange={field.onChange}
                        nullOption={{ label: t("openImmediately") }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="close_at"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("colCloses")}</FormLabel>
                    <FormControl>
                      <DateTimeInput
                        value={field.value}
                        onChange={field.onChange}
                        nullOption={{ label: t("neverCloses") }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <ActionGroup className="pt-4">
              <SubmitButton pending={form.formState.isSubmitting}>{t("createForm")}</SubmitButton>
            </ActionGroup>
          </div>
        </form>
      </Form>
    </PageLayout>
  );
}
