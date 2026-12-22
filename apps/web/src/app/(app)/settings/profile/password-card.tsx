"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { KeyIcon } from "@phosphor-icons/react/dist/csr/Key";
import { useMemo, useState } from "react";
import { type Control, useForm } from "react-hook-form";
import { z } from "zod";
import { FieldError } from "@/components/common/form-rows";
import { Modal } from "@/components/common/modal";
import { PasswordInput } from "@/components/common/password-input";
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
import { authClient } from "@/lib/auth-client";
import { type Translate, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

type AuthError = { code?: string };

function passwordSchema(t: Translate) {
  return z
    .object({
      currentPassword: z.string().min(1, t("currentPasswordRequired")),
      newPassword: z.string().min(8, t("atLeastEight")),
      confirmPassword: z.string(),
    })
    .refine((values) => values.newPassword === values.confirmPassword, {
      message: t("passwordsDontMatch"),
      path: ["confirmPassword"],
    });
}

type Values = z.infer<ReturnType<typeof passwordSchema>>;

function PasswordField({
  control,
  name,
  label,
  autoComplete,
  className,
}: {
  control: Control<Values>;
  name: keyof Values;
  label: string;
  autoComplete: "current-password" | "new-password";
  className?: string;
}) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className={className}>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <PasswordInput autoComplete={autoComplete} {...field} />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

export function PasswordRow() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const schema = useMemo(() => passwordSchema(t), [t]);
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  async function onSubmit(values: Values) {
    const { error } = await authClient.changePassword({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
      // Keeps this browser signed in while closing sessions that could still hold the old secret.
      revokeOtherSessions: true,
    });
    if (error) {
      if ((error as AuthError).code?.toUpperCase() === "INVALID_PASSWORD") {
        form.setError("currentPassword", { message: t("currentPasswordIncorrect") });
      } else if ((error as AuthError).code?.toUpperCase() === "PASSWORD_TOO_SHORT") {
        form.setError("newPassword", { message: t("atLeastEight") });
      } else {
        form.setError("root", { message: t("couldNotChangePassword") });
      }
      return;
    }

    form.reset();
    setOpen(false);
    toast.success(t("passwordChanged"), { compactTitle: t("toastChangePassword") });
  }

  return (
    <li className="flex items-center gap-3 py-3">
      <KeyIcon aria-hidden="true" className="text-muted-foreground size-5 shrink-0" />
      <p className="min-w-0 flex-1 type-label">{t("changePassword")}</p>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("updatePassword")}
      </Button>
      <Modal
        open={open}
        onOpenChange={(next) => {
          if (form.formState.isSubmitting) return;
          setOpen(next);
          if (!next) form.reset();
        }}
        title={t("changePassword")}
        icon={KeyIcon}
      >
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-(--page-section-gap)">
            <div className="grid gap-4 sm:grid-cols-2">
              <PasswordField
                control={form.control}
                name="currentPassword"
                label={t("currentPassword")}
                autoComplete="current-password"
                className="sm:col-span-2"
              />
              <PasswordField
                control={form.control}
                name="newPassword"
                label={t("newPassword")}
                autoComplete="new-password"
              />
              <PasswordField
                control={form.control}
                name="confirmPassword"
                label={t("confirmPassword")}
                autoComplete="new-password"
              />
            </div>
            {form.formState.errors.root && (
              <FieldError className="pb-0">{form.formState.errors.root.message}</FieldError>
            )}
            <SubmitButton pending={form.formState.isSubmitting}>{t("updatePassword")}</SubmitButton>
          </form>
        </Form>
      </Modal>
    </li>
  );
}
