"use client";

// Event identity and project participation settings (EVENT_MANAGE, H19).
// Their dates live in the dates section (dates-tab.tsx).

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { FormActions } from "@/components/common/form-actions";
import { FieldRow, RowGroup, SwitchRow } from "@/components/common/form-rows";
import { SectionCard } from "@/components/common/section-card";
import { TimezonePicker } from "@/components/common/timezone-picker";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type Translate, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import type { EventConfig } from "@/lib/types";
import { EventConfigLoadState, useEventConfig } from "./event-config-context";

const createSchema = (t: Translate) =>
  z.object({
    name: z.string().max(200, t("tooLong")),
    tagline: z.string().max(500, t("tooLong")),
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

/** A stored value outside the select's options would render blank and mark the form dirty on load. */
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
    tagline: cfg.tagline ?? "",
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
  const { config, status, applyConfig } = useEventConfig();
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(createSchema(t)),
    defaultValues: {
      name: "",
      tagline: "",
      timezone: "Europe/Madrid",
      projectDraftVisibility: "team_only",
      projectGalleryAudience: "staff",
      projectMaxTeamSize: "",
      projectGithubRequired: false,
    },
  });
  const { reset, formState } = form;
  const dirtyFields = formState.dirtyFields;
  // The subscription lets react-hook-form preserve dirty values during reset.
  void dirtyFields;
  const [saveState, setSaveState] = useCategorySaveState(formState.isDirty, onDirtyChange);

  useEffect(() => {
    if (config) reset(fromConfig(config), { keepDirtyValues: true });
  }, [config, reset]);

  async function onSubmit(values: Values) {
    setSaveState("saving");
    try {
      const next = await api.put<EventConfig>(
        "/api/event",
        view === "general"
          ? {
              name: values.name.trim() || null,
              tagline: values.tagline.trim() || null,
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
      applyConfig(next);
      reset(fromConfig(next));
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("toastEventSettings") });
    } catch (err) {
      setSaveState("error");
      toast.error(apiErrorText(err, t, t("couldNotSaveEventSettings")), t("toastEventSettings"));
    }
  }

  if (!config || status === "error") {
    return <EventConfigLoadState />;
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-4xl">
      <SectionCard
        variant="plain"
        stickyFooter
        bodyClassName="pt-0"
        footer={<FormActions pending={formState.isSubmitting} state={saveState} />}
      >
        {view === "general" && (
          <RowGroup>
            <FieldRow id="event-name" label={t("name")} error={formState.errors.name?.message}>
              <Input id="event-name" className="w-full" {...form.register("name")} />
            </FieldRow>
            <FieldRow
              id="event-tagline"
              label={t("taglineLabel")}
              error={formState.errors.tagline?.message}
            >
              <Input id="event-tagline" className="w-full" {...form.register("tagline")} />
            </FieldRow>
            <Controller
              control={form.control}
              name="timezone"
              render={({ field, fieldState }) => (
                <FieldRow
                  id="event-timezone"
                  label={t("timezoneLabel")}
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
        )}
        {view === "participants" && (
          <RowGroup>
            {AUDIENCES.map(({ name, id, labelKey, options }) => (
              <Controller
                key={name}
                control={form.control}
                name={name}
                render={({ field }) => (
                  <FieldRow id={id} label={t(labelKey)}>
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
                <SwitchRow
                  id="project-github-required"
                  label={t("projectGithubRequired")}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              )}
            />
          </RowGroup>
        )}
      </SectionCard>
    </form>
  );
}
