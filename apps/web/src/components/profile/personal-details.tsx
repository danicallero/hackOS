"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LockSimpleIcon } from "@phosphor-icons/react/dist/csr/LockSimple";
import { useEffect, useId, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ContextualError } from "@/components/common/contextual-error";
import { FormActions } from "@/components/common/form-actions";
import { JourneyDock } from "@/components/onboarding/journey/journey-dock";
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
import { useShirtSizes } from "@/hooks/use-shirt-sizes";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { languageName, type Translate, useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { Language, Me } from "@/lib/types";

const LANGS: Language[] = ["es", "gl", "en"];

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
    // Coerce to a known locale — stray/empty values would leave the select blank.
    language: (LANGS.includes(me.language as Language) ? me.language : "es") as Language,
    shirtSize: me.shirtSize ?? NONE,
    foodIntolerances: (me.foodIntolerances ?? []).map(String),
    foodIntoleranceNotes: me.foodIntoleranceNotes ?? "",
    hasRestrictions:
      (me.foodIntolerances ?? []).length > 0 || Boolean(me.foodIntoleranceNotes?.trim()),
  };
}

/**
 * Personal details and the dietary answer, saved together through one Save.
 * Keyed by user id so the form (and its Radix Selects) mounts fresh with the
 * right defaultValues instead of flipping value post-mount via reset() — a
 * post-mount value change on a Select whose options were never rendered gets
 * silently clobbered back to "" by Radix's hidden native-select sync.
 */
/** Onboarding shows the identity fields and the dietary answer as separate steps. */
export type PersonalDetailsPart = "all" | "identity" | "dietary" | "account" | "preferences";

/** Which blocks a part shows: the photo and names, language and shirt size, the dietary answer. */
const SHOWS = {
  all: { who: true, prefs: true, dietary: true },
  identity: { who: true, prefs: true, dietary: false },
  dietary: { who: false, prefs: false, dietary: true },
  account: { who: true, prefs: false, dietary: false },
  preferences: { who: false, prefs: true, dietary: true },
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
  /** Onboarding: drop the edits and go back to reading the stored answer. */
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
  const _lang = (me.language as Language) ?? "es";
  const schema = useMemo(() => profileSchema(t), [t]);
  const shirtSizeList = useShirtSizes();
  const shirtSizes = shirtSizeList.sizes;

  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: valuesFromMe(me),
  });
  // H7: name and logistics data (shirt size, dietary info) are locked once
  // an application is accepted — staff can still fix them via the user detail page.
  const locked = me.profileLocked;
  // Dietary data takes one late write, then only staff change it.
  const dietaryLocked = me.dietaryLocked;
  const [saveError, setSaveError] = useState<string | null>(null);
  // The guided step asks outright: an untouched default is not an answer about somebody's food.
  const asksDietary = Boolean(submitLabel) && part === "dietary" && !dietaryLocked;
  const [dietaryChosen, setDietaryChosen] = useState(
    me.dietaryConfirmedAt !== null || valuesFromMe(me).hasRestrictions,
  );
  const isDirty = form.formState.isDirty;
  const [hasRestrictions, intolerances, notes] = form.watch([
    "hasRestrictions",
    "foodIntolerances",
    "foodIntoleranceNotes",
  ]);
  // The onboarding step's Continue waits until the answer can be saved.
  const dietaryReady =
    !asksDietary ||
    (dietaryChosen && (!hasRestrictions || intolerances.length > 0 || notes.trim() !== ""));
  const ready = form.formState.isValid && dietaryReady;
  useUnsavedChangesGuard(isDirty);
  useEffect(() => onDirtyChange(isDirty), [onDirtyChange, isDirty]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  async function onSubmit(values: Values) {
    setSaveError(null);
    // Continuing past the onboarding step records the answer, also when it is none (#933).
    const confirming = asksDietary && me.dietaryConfirmedAt === null;
    if (asksDietary && !dietaryChosen) {
      form.setError("hasRestrictions", { message: t("onboardingDietaryChoose") });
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
      form.setError("hasRestrictions", { message: t("dietaryAnswerRequired") });
      return;
    }
    try {
      await api.patch<Me>("/api/me", {
        name: values.name,
        surname: values.surname,
        language: values.language,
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
      setSaveError(apiErrorText(err, t, t("couldNotSaveProfile")));
      toast.error(apiErrorText(err, t, t("couldNotSaveProfile")), t("toastSaveProfile"));
    }
  }

  return (
    <Form {...form}>
      <form id={formId} className="@container min-w-0" onSubmit={form.handleSubmit(onSubmit)}>
        <div className="min-w-0 space-y-6">
          {saveError && <ContextualError message={saveError} />}
          {SHOWS[part].who && (
            <>
              {/* The account photo saves on its own and leads the details it belongs to (#934). */}
              <div className="flex min-w-0 items-center gap-4">
                <ProfilePhoto />
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {[me.name, me.surname].filter(Boolean).join(" ")}
                  </p>
                  <p className="text-muted-foreground truncate text-sm">{me.email}</p>
                  {locked && (
                    <p className="text-muted-foreground mt-1 flex items-start gap-1.5 text-pretty text-sm">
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
                          <FormLabel>{t("firstName")}</FormLabel>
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
                          <FormLabel>{t("lastName")}</FormLabel>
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
                    <FormLabel>{t("language")}</FormLabel>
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
                        message={t("couldNotLoadDictionary")}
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
            primary={{ label: submitLabel, form: formId, disabled: !ready }}
          />
        ) : (
          <div className="mt-6">
            <FormActions
              pending={form.formState.isSubmitting}
              disabled={!isDirty}
              state={saveError ? "error" : isDirty ? "unsaved" : "saved"}
            />
          </div>
        )}
      </form>
    </Form>
  );
}
