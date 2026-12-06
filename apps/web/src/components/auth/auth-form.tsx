"use client";

import type { ReactNode } from "react";
import type { FieldValues, SubmitHandler, UseFormReturn } from "react-hook-form";
import { AuthFormError } from "@/components/auth/auth-fields";
import { SubmitButton } from "@/components/common/submit-button";
import { Form } from "@/components/ui/form";

/**
 * The form frame of every unauthenticated screen: fields, the root error
 * right above the action, the full-width submit, and an optional note below.
 */
export function AuthForm<T extends FieldValues>({
  form,
  onSubmit,
  submit,
  submitTestId,
  errorTestId,
  note,
  children,
}: {
  form: UseFormReturn<T>;
  onSubmit: SubmitHandler<T>;
  submit: ReactNode;
  submitTestId?: string;
  errorTestId?: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        {children}
        <AuthFormError
          message={(form.formState.errors.root as { message?: string } | undefined)?.message}
          testId={errorTestId}
        />
        <SubmitButton
          data-testid={submitTestId}
          className="w-full"
          pending={form.formState.isSubmitting}
        >
          {submit}
        </SubmitButton>
        {note}
      </form>
    </Form>
  );
}
