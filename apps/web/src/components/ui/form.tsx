"use client"

import * as React from "react"
import { Slot } from "radix-ui"
import {
  Controller,
  FormProvider,
  useFormContext,
  useFormState,
  type ControllerProps,
  type FieldPath,
  type FieldValues,
} from "react-hook-form"

import { skipsBlurCheck } from "@/lib/form-blur"
import { cn } from "@/lib/utils"
import { FieldError } from "@/components/ui/field-error"
import { Label } from "@/components/ui/label"

const Form = FormProvider

type FormFieldContextValue<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
> = {
  name: TName
}

const FormFieldContext = React.createContext<FormFieldContextValue>(
  {} as FormFieldContextValue
)

const FormField = <
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
>({
  ...props
}: ControllerProps<TFieldValues, TName>) => {
  return (
    <FormFieldContext.Provider value={{ name: props.name }}>
      <Controller {...props} />
    </FormFieldContext.Provider>
  )
}

const useFormField = () => {
  const fieldContext = React.useContext(FormFieldContext)
  const itemContext = React.useContext(FormItemContext)
  const { getFieldState } = useFormContext()
  const formState = useFormState({ name: fieldContext.name })
  const fieldState = getFieldState(fieldContext.name, formState)

  const { id, hasDescription, required } = itemContext

  return {
    id,
    name: fieldContext.name,
    formItemId: `${id}-form-item`,
    formDescriptionId: `${id}-form-item-description`,
    formMessageId: `${id}-form-item-message`,
    hasDescription,
    required,
    ...fieldState,
  }
}

type FormItemContextValue = {
  id: string
  hasDescription: boolean
  setHasDescription: (value: boolean) => void
  required: boolean
  setRequired: (value: boolean) => void
}

const FormItemContext = React.createContext<FormItemContextValue>(
  {} as FormItemContextValue
)

function FormItem({ className, ...props }: React.ComponentProps<"div">) {
  const id = React.useId()
  const [hasDescription, setHasDescription] = React.useState(false)
  const [required, setRequired] = React.useState(false)
  const value = React.useMemo(
    () => ({ id, hasDescription, setHasDescription, required, setRequired }),
    [id, hasDescription, required],
  )

  return (
    <FormItemContext.Provider value={value}>
      <div
        data-slot="form-item"
        data-error-room=""
        className={cn("flex flex-col gap-2 pb-3", className)}
        {...props}
      />
    </FormItemContext.Provider>
  )
}

/** `required` draws the mark and gives `FormControl` its `aria-required`. */
function FormLabel({
  className,
  required = false,
  ...props
}: React.ComponentProps<typeof Label>) {
  const { error, formItemId } = useFormField()
  const { setRequired } = React.useContext(FormItemContext)
  React.useEffect(() => {
    setRequired(required)
    return () => setRequired(false)
  }, [required, setRequired])

  return (
    <Label
      data-slot="form-label"
      data-error={!!error}
      className={cn("data-[error=true]:text-destructive", className)}
      htmlFor={formItemId}
      required={required}
      {...props}
    />
  )
}

function FormControl({ ...props }: React.ComponentProps<typeof Slot.Root>) {
  const { error, name, formItemId, formDescriptionId, formMessageId, hasDescription, required } =
    useFormField()
  const describedBy = [hasDescription && formDescriptionId, error && formMessageId]
    .filter(Boolean)
    .join(" ")
  const { trigger, control, getValues, clearErrors } = useFormContext()

  return (
    <Slot.Root
      onBlur={(event) => {
        if (event?.currentTarget) {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
          if (event.currentTarget.getAttribute("aria-expanded") === "true") return
        }
        if (skipsBlurCheck(control, getValues(name))) clearErrors(name)
        else void trigger(name)
      }}
      data-slot="form-control"
      id={formItemId}
      aria-describedby={describedBy || undefined}
      aria-invalid={!!error}
      aria-required={required || undefined}
      {...props}
    />
  )
}

function FormDescription({ className, ...props }: React.ComponentProps<"p">) {
  const { formDescriptionId } = useFormField()
  const { setHasDescription } = React.useContext(FormItemContext)
  React.useEffect(() => {
    setHasDescription(true)
    return () => setHasDescription(false)
  }, [setHasDescription])

  return (
    <p
      data-slot="form-description"
      id={formDescriptionId}
      className={cn("type-meta text-pretty", className)}
      {...props}
    />
  )
}

function FormMessage({ className, ...props }: Omit<React.ComponentProps<"p">, "id">) {
  const { error, formMessageId } = useFormField()
  const body = error ? String(error?.message ?? "") : props.children

  if (!body) {
    return null
  }

  return (
    <FieldError id={formMessageId} slot="form-message" className={className}>
      {body}
    </FieldError>
  )
}

export {
  Form,
  FormItem,
  FormLabel,
  FormControl,
  FormDescription,
  FormMessage,
  FormField,
}
