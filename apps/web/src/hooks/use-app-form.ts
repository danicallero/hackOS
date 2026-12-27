"use client";

import { useState } from "react";
import {
  type FieldPath,
  type FieldValues,
  type UseFormProps,
  type UseFormRegister,
  useForm,
} from "react-hook-form";
import { skipsBlurCheck } from "@/lib/form-blur";

/** The app's `useForm`: leaving a field checks the format of what was typed, and nothing else. */
export function useAppForm<
  TFieldValues extends FieldValues = FieldValues,
  TContext = unknown,
  TTransformedValues = TFieldValues,
>(props: UseFormProps<TFieldValues, TContext, TTransformedValues>) {
  const form = useForm<TFieldValues, TContext, TTransformedValues>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    ...props,
  });
  // `register` is where react-hook-form hands out the blur handler of every field, `Controller`
  // ones included.
  useState(() => {
    const register = form.control.register;
    const checked: UseFormRegister<TFieldValues> = (name, options) => {
      const field = register(name, options);
      return {
        ...field,
        onBlur: async (event) => {
          const path = name as FieldPath<TFieldValues>;
          if (skipsBlurCheck(form.control, form.getValues(path))) return form.clearErrors(path);
          return field.onBlur(event);
        },
      };
    };
    form.control.register = checked;
    form.register = checked;
  });
  return form;
}
