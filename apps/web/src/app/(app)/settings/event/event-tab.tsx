"use client";

// H19

import { Controller } from "react-hook-form";
import { z } from "zod";
import { CheckboxRow, FieldRow, RowGroup } from "@/components/common/form-rows";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { useOfferTranslations } from "@/components/common/saved-translation-review";
import { AnnotatedSection } from "@/components/common/settings-layout";
import { TimezonePicker } from "@/components/common/timezone-picker";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { asI18n } from "@/lib/challenges";
import { type Translate, useLocale } from "@/lib/i18n";
import { applyReviewedTexts } from "@/lib/translations";
import type { EventConfig } from "@/lib/types";
import { ConfigForm } from "./config-form";
import { EventConfigLoadState, useEventConfig } from "./event-config-context";
import { useConfigForm } from "./use-config-form";

const createSchema = (t: Translate) =>
  z.object({
    name: z.string().max(200, t("tooLong")),
    tagline: z.object({
      en: z.string().max(500, t("tooLong")),
      es: z.string().max(500, t("tooLong")),
      gl: z.string().max(500, t("tooLong")),
    }),
    timezone: z.string().min(1, t("required")).max(100, t("tooLong")),
    projectDraftVisibility: z.enum(["team_only", "attendees", "public"]),
    projectGalleryAudience: z.enum(["staff", "attendees", "public"]),
    projectMaxTeamSize: z
      .string()
      .refine(
        (value) =>
          !value || (Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= 100),
        t("fieldMustBeNumber"),
      ),
    projectGithubRequired: z.boolean(),
  });

type Values = z.infer<ReturnType<typeof createSchema>>;

/** A stored value outside the options renders blank and marks the form dirty on load. */
function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/**
 * A value that arrives through `reset` reaches the select before its options
 * mount, and Radix's hidden native select then reports an empty change that
 * would blank the field and dirty the form. Real picks are never empty.
 */
const audienceChange = (onChange: (value: string) => void) => (value: string) => {
  if (value) onChange(value);
};

const AUDIENCES = [
  {
    name: "projectDraftVisibility",
    id: "project-draft-visibility",
    labelKey: "projectDraftVisibilityLabel",
    options: [
      ["team_only", "projectAudienceTeam"],
      ["attendees", "projectAudienceAttendees"],
      ["public", "projectAudiencePublic"],
    ],
  },
  {
    name: "projectGalleryAudience",
    id: "project-gallery-audience",
    labelKey: "projectGalleryAudienceLabel",
    options: [
      ["staff", "projectAudienceStaff"],
      ["attendees", "projectAudienceAttendees"],
      ["public", "projectAudiencePublic"],
    ],
  },
] as const;

function fromConfig(cfg: EventConfig): Values {
  return {
    name: cfg.name ?? "",
    tagline: asI18n(cfg.taglineI18n, cfg.tagline ?? ""),
    timezone: cfg.timezone || "Europe/Madrid",
    projectDraftVisibility: oneOf(
      cfg.projectDraftVisibility,
      ["team_only", "attendees", "public"],
      "team_only",
    ),
    projectGalleryAudience: oneOf(
      cfg.projectGalleryAudience,
      ["staff", "attendees", "public"],
      "staff",
    ),
    projectMaxTeamSize: cfg.projectMaxTeamSize == null ? "" : String(cfg.projectMaxTeamSize),
    projectGithubRequired: cfg.projectGithubRequired === true,
  };
}

type EventTabView = "general" | "participants";

export function EventTab({
  view,
  onDirtyChange,
}: {
  view: EventTabView;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const offerTranslations = useOfferTranslations();
  const { applyConfig } = useEventConfig();
  const { form, save, saveError, discard, ready } = useConfigForm<Values>({
    schema: createSchema(t),
    defaultValues: {
      name: "",
      tagline: { en: "", es: "", gl: "" },
      timezone: "Europe/Madrid",
      projectDraftVisibility: "team_only",
      projectGalleryAudience: "staff",
      projectMaxTeamSize: "",
      projectGithubRequired: false,
    },
    fromConfig,
    toastKey: "toastEventSettings",
    onDirtyChange,
    onSaved: (saved) => {
      if (view !== "general") return;
      let content = { tagline: saved.taglineI18n };
      offerTranslations({
        type: "event",
        id: 1,
        content,
        onApproved: (approved) => {
          content = applyReviewedTexts(content, approved);
          applyConfig({ ...saved, taglineI18n: content.tagline });
        },
      });
    },
  });
  const { formState } = form;
  const { en, es, gl } = formState.errors.tagline ?? {};
  const taglineError = (en ?? es ?? gl)?.message;

  async function onSubmit(values: Values) {
    await save(
      view === "general"
        ? {
            name: values.name.trim() || null,
            taglineI18n: values.tagline,
            timezone: values.timezone.trim(),
          }
        : {
            projectDraftVisibility: values.projectDraftVisibility,
            projectGalleryAudience: values.projectGalleryAudience,
            projectMaxTeamSize: values.projectMaxTeamSize
              ? Number(values.projectMaxTeamSize)
              : null,
            projectGithubRequired: values.projectGithubRequired,
          },
    );
  }

  if (!ready) {
    return <EventConfigLoadState />;
  }

  return (
    <ConfigForm
      onSubmit={form.handleSubmit(onSubmit)}
      pending={formState.isSubmitting}
      dirty={formState.isDirty}
      error={saveError}
      onDiscard={discard}
    >
      {view === "general" && (
        <AnnotatedSection>
          <RowGroup>
            <FieldRow id="event-name" label={t("name")} error={formState.errors.name?.message}>
              <Input id="event-name" className="w-full" {...form.register("name")} />
            </FieldRow>
            <Controller
              control={form.control}
              name="tagline"
              render={({ field }) => (
                <div className="space-y-(--space-related) py-2">
                  <MultilingualInput
                    label={t("taglineLabel")}
                    errorId={taglineError ? "event-tagline-error" : undefined}
                    value={field.value}
                    onChange={field.onChange}
                  />
                  {taglineError && <FieldError id="event-tagline-error">{taglineError}</FieldError>}
                </div>
              )}
            />
            <Controller
              control={form.control}
              name="timezone"
              render={({ field, fieldState }) => (
                <FieldRow
                  id="event-timezone"
                  label={t("timezoneLabel")}
                  required
                  error={fieldState.error?.message}
                >
                  <TimezonePicker
                    id="event-timezone"
                    className="w-full"
                    value={field.value}
                    onChange={field.onChange}
                  />
                </FieldRow>
              )}
            />
          </RowGroup>
        </AnnotatedSection>
      )}
      {view === "participants" && (
        <AnnotatedSection>
          <RowGroup>
            {AUDIENCES.map(({ name, id, labelKey, options }) => (
              <Controller
                key={name}
                control={form.control}
                name={name}
                render={({ field }) => (
                  <FieldRow id={id} label={t(labelKey)} required>
                    <Select value={field.value} onValueChange={audienceChange(field.onChange)}>
                      <SelectTrigger id={id} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {options.map(([value, key]) => (
                          <SelectItem key={value} value={value}>
                            {t(key)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FieldRow>
                )}
              />
            ))}
            <FieldRow
              id="project-max-team-size"
              label={t("projectMaxTeamSize")}
              error={formState.errors.projectMaxTeamSize?.message}
            >
              <Input
                id="project-max-team-size"
                type="number"
                min={1}
                max={100}
                className="w-24"
                {...form.register("projectMaxTeamSize")}
              />
            </FieldRow>
            <Controller
              control={form.control}
              name="projectGithubRequired"
              render={({ field }) => (
                <CheckboxRow
                  framed
                  id="project-github-required"
                  label={t("projectGithubRequired")}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              )}
            />
          </RowGroup>
        </AnnotatedSection>
      )}
    </ConfigForm>
  );
}
