"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LockSimpleIcon } from "@phosphor-icons/react/dist/csr/LockSimple";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ContextualError } from "@/components/common/contextual-error";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { JourneyDock } from "@/components/journey/journey-dock";
import { DietaryFields } from "@/components/profile/dietary-fields";
import { ProfilePhoto } from "@/components/profile/profile-photo";
import {
  Form,
  FormControl,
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
import { useSaveError } from "@/hooks/use-save-error";
import { useShirtSizes } from "@/hooks/use-shirt-sizes";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { languageName, type Translate, useLocale } from "@/lib/i18n";
import { LANGS } from "@/lib/locale";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { Language, Me } from "@/lib/types";

function profileSchema(t: Translate) {
  return z.object({
    name: z.string().min(1, t("required")).max(200),
    surname: z.string().min(1, t("required")).max(200),
    language: z.enum(["en", "es", "gl"]),
    shirtSize: z.string(),
    foodIntolerances: z.array(z.string()),
    foodIntoleranceNotes: z.string().max(2000),
    hasRestrictions: z.boolean(),
  });
}

type Values = z.infer<ReturnType<typeof profileSchema>>;

const NONE = "__none__";

function valuesFromMe(me: Me): Values {
  return {
    name: me.name ?? "",
    surname: me.surname ?? "",
    // Stray or empty values would leave the select blank.
    language: (LANGS.includes(me.language as Language) ? me.language : "es") as Language,
    shirtSize: me.shirtSize ?? NONE,
    foodIntolerances: (me.foodIntolerances ?? []).map(String),
    foodIntoleranceNotes: me.foodIntoleranceNotes ?? "",
    hasRestrictions:
      (me.foodIntolerances ?? []).length > 0 || Boolean(me.foodIntoleranceNotes?.trim()),
  };
}

/**
 * Keyed by user id so the form mounts with the right defaultValues: a post-mount reset() of a
 * Select whose options were never rendered is clobbered back to "" by Radix's hidden native-select
 * sync.
 */
export type PersonalDetailsPart = "all" | "identity" | "dietary";

const SHOWS = {
  all: { who: true, prefs: true, dietary: true },
  identity: { who: true, prefs: true, dietary: false },
  dietary: { who: false, prefs: false, dietary: true },
} as const;

export function PersonalDetails({
  onDirtyChange,
  onSaved,
  part = "all",
  submitLabel,
  onCancel,
}: {
  onDirtyChange: (dirty: boolean) => void;
  onSaved?: () => void;
  part?: PersonalDetailsPart;
  /** Inside onboarding the actions sit in its dock and the primary one saves any edits, then moves on. */
  submitLabel?: string;
  onCancel?: () => void;
}) {
  const { me } = useSessionContext();
  if (!me) return null;
  return (
    <PersonalDetailsForm
      key={me.id}
      me={me}
      onDirtyChange={onDirtyChange}
      onSaved={onSaved}
      part={part}
      submitLabel={submitLabel}
      onCancel={onCancel}
    />
  );
}

function PersonalDetailsForm({
  me,
  onDirtyChange,
  onSaved,
  part,
  submitLabel,
  onCancel,
}: {
  me: Me;
  onDirtyChange: (dirty: boolean) => void;
  onSaved?: () => void;
  part: PersonalDetailsPart;
  submitLabel?: string;
  onCancel?: () => void;
}) {
  const formId = useId();
  const { refresh } = useSessionContext();
  const { t } = useLocale();
  const schema = useMemo(() => profileSchema(t), [t]);
  const shirtSizeList = useShirtSizes();
  const shirtSizes = shirtSizeList.sizes;

  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: valuesFromMe(me),
  });
  // H7: name, shirt size and dietary info lock once an application is accepted; staff can still fix
  // them from the user detail page.
  const locked = me.profileLocked;
  // Dietary data takes one late write, then only staff change it.
  const dietaryLocked = me.dietaryLocked;
  const { saveError, failSave, clearSaveError } = useSaveError(useWatch({ control: form.control }));
  const formElement = useRef<HTMLFormElement>(null);
  // The guided step asks outright: an untouched default is not an answer about somebody's food.
  const asksDietary = Boolean(submitLabel) && part === "dietary" && !dietaryLocked;
  const [dietaryChosen, setDietaryChosen] = useState(
    me.dietaryConfirmedAt !== null || valuesFromMe(me).hasRestrictions,
  );
  // The language also changes from the account menu; an unsaved pick here stays.
  const accountLanguage = valuesFromMe(me).language;
  useEffect(() => {
    if (!form.getFieldState("language").isDirty)
      form.resetField("language", { defaultValue: accountLanguage });
  }, [form, accountLanguage]);
  const isDirty = form.formState.isDirty;
  useUnsavedChangesGuard(isDirty);
  useEffect(() => onDirtyChange(isDirty), [onDirtyChange, isDirty]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  async function onSubmit(values: Values) {
    clearSaveError();
    // Continuing past the onboarding step records the answer, also when it is none (#933).
    const confirming = asksDietary && me.dietaryConfirmedAt === null;
    if (asksDietary && !dietaryChosen) {
      form.setError("hasRestrictions", { message: t("onboardingDietaryChoose") });
      focusFirstInvalid(formElement.current);
      return;
    }
    if (!form.formState.isDirty && !confirming) {
      if (submitLabel) onSaved?.();
      return;
    }
    const dirty = form.formState.dirtyFields;
    // Sending dietary fields records an answer (#933), so only send them when edited.
    const dietaryEdited =
      confirming ||
      Boolean(dirty.foodIntolerances || dirty.foodIntoleranceNotes || dirty.hasRestrictions);
    const answer = values.hasRestrictions
      ? values
      : { ...values, foodIntolerances: [], foodIntoleranceNotes: "" };
    if (
      dietaryEdited &&
      answer.hasRestrictions &&
      answer.foodIntolerances.length === 0 &&
      !answer.foodIntoleranceNotes.trim()
    ) {
      // The guided step has no box to untick: what is missing is the list.
      if (asksDietary) {
        form.setError("foodIntolerances", { message: t("dietaryRestrictionsMissing") });
      } else {
        form.setError("hasRestrictions", { message: t("dietaryAnswerRequired") });
      }
      focusFirstInvalid(formElement.current);
      return;
    }
    try {
      await api.patch<Me>("/api/me", {
        name: values.name,
        surname: values.surname,
        ...(dirty.language && { language: values.language }),
        shirtSize: values.shirtSize === NONE ? null : values.shirtSize,
        ...(dietaryEdited && {
          foodIntolerances: answer.foodIntolerances.map(Number),
          foodIntoleranceNotes: answer.foodIntoleranceNotes || null,
        }),
      });
      form.reset(answer);
      await refresh();
      toast.success(t("profileUpdated"), { compactTitle: t("toastSaveProfile") });
      onSaved?.();
    } catch (err) {
      failSave(apiErrorText(err, t, t("couldNotSaveProfile")));
    }
  }

  return (
    <Form {...form}>
      <form
        ref={formElement}
        id={formId}
        noValidate
        className="@container min-w-0"
        onSubmit={form.handleSubmit(onSubmit)}
      >
        <div className="min-w-0 space-y-(--space-within-section)">
          {saveError && submitLabel && <ContextualError message={saveError} />}
          {SHOWS[part].who && (
            <>
              {/* #934 */}
              <div className="flex min-w-0 items-center gap-4">
                <ProfilePhoto />
                <div className="min-w-0">
                  <p className="truncate type-row-title">
                    {[me.name, me.surname].filter(Boolean).join(" ")}
                  </p>
                  <p className="text-muted-foreground truncate text-sm">{me.email}</p>
                  {locked && (
                    <p className="text-muted-foreground mt-1 flex items-start gap-(--space-related) text-pretty text-sm">
                      <LockSimpleIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                      {t("profileLockedNotice")}
                    </p>
                  )}
                </div>
              </div>
              <div className="grid min-w-0 items-start gap-4 @xl:grid-cols-2">
                {!locked && (
                  <>
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel required>{t("firstName")}</FormLabel>
                          <FormControl>
                            <Input autoComplete="given-name" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="surname"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel required>{t("lastName")}</FormLabel>
                          <FormControl>
                            <Input autoComplete="family-name" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </>
                )}
              </div>
            </>
          )}
          {SHOWS[part].prefs && (
            <div className="grid min-w-0 items-start gap-4 @xl:grid-cols-2">
              <FormField
                control={form.control}
                name="language"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel required>{t("language")}</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {LANGS.map((language) => (
                          <SelectItem key={language} value={language}>
                            {languageName(language)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="shirtSize"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("shirtSize")}</FormLabel>
                    {shirtSizeList.error ? (
                      <ContextualError
                        message={apiErrorText(shirtSizeList.error, t, t("couldNotLoadDictionary"))}
                        error={shirtSizeList.error}
                        onRetry={shirtSizeList.reload}
                      />
                    ) : null}
                    <Select onValueChange={field.onChange} value={field.value} disabled={locked}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder={t("notSet")} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NONE}>{t("notSet")}</SelectItem>
                        {shirtSizes.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          )}
          {SHOWS[part].dietary &&
            (asksDietary ? (
              <div className="space-y-4">
                <DietaryFields
                  question={{ answered: dietaryChosen, onAnswer: () => setDietaryChosen(true) }}
                />
              </div>
            ) : (
              <section className="space-y-4 pt-2">
                <h3 className="type-label text-muted-foreground">{t("dietaryRestrictions")}</h3>
                <DietaryFields locked={dietaryLocked} />
              </section>
            ))}
        </div>
        {submitLabel ? (
          <JourneyDock
            pending={form.formState.isSubmitting}
            secondary={onCancel && { label: t("cancel"), onClick: onCancel }}
            primary={{ label: submitLabel, form: formId }}
          />
        ) : (
          <ContextualSaveBar
            dirty={isDirty}
            pending={form.formState.isSubmitting}
            error={saveError}
            onDiscard={() => {
              clearSaveError();
              form.reset();
            }}
          />
        )}
      </form>
    </Form>
  );
}
