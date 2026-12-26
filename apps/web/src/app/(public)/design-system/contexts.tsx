"use client";

import type { FormEvent, ReactNode } from "react";
import { LanguageSelect } from "@/components/common/language-select";
import { SubmitButton } from "@/components/common/submit-button";
import { ThemeToggle } from "@/components/common/theme-toggle";
import { Input } from "@/components/ui/input";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { Field } from "./doc-field";
import { Preview } from "./doc-kit";

/** The public bar's preferences, without its session and its link home. */
export function PublicBar() {
  return (
    <Preview>
      <div className="flex w-full items-center justify-between gap-3">
        <span className="type-subheading">HackUDC</span>
        <div className="flex items-center gap-1 sm:gap-3">
          <LanguageSelect />
          <ThemeToggle />
        </div>
      </div>
    </Preview>
  );
}

export function InForm({
  before,
  submit,
  children,
}: {
  before: ReactNode;
  submit: MessageKey;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const send = (event: FormEvent) => {
    event.preventDefault();
    toast.success(t("surfacePreviewSaved"));
  };
  return (
    <Preview>
      <form noValidate className="w-full space-y-6" onSubmit={send}>
        {before}
        {children}
        <SubmitButton>{t(submit)}</SubmitButton>
      </form>
    </Preview>
  );
}

export function SampleEmailField() {
  const { t } = useLocale();
  return (
    <Field label={t("email")}>
      {(field) => (
        <Input {...field} type="email" autoComplete="off" defaultValue="ada@example.com" />
      )}
    </Field>
  );
}

export function SampleEventField() {
  const { t } = useLocale();
  return (
    <Field label={t("name")}>{(field) => <Input {...field} defaultValue="HackUDC 2027" />}</Field>
  );
}
