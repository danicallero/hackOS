"use client";

// Event identity and project participation settings (EVENT_MANAGE, H19).
// Their dates live in the dates section (dates-tab.tsx).

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FormActions } from "@/components/common/form-actions";
import { SectionCard } from "@/components/common/section-card";
import { TimezonePicker } from "@/components/common/timezone-picker";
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
import { Switch } from "@/components/ui/switch";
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
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <SectionCard
          variant="plain"
          footerClassName="justify-start"
          stickyFooter
          footer={<FormActions pending={formState.isSubmitting} state={saveState} />}
        >
          {view === "general" && (
            <div className="space-y-(--space-within-section)">
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("name")}</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="tagline"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("taglineLabel")}</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="timezone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("timezoneLabel")}</FormLabel>
                      <FormControl>
                        <TimezonePicker value={field.value} onChange={field.onChange} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>
          )}
          {view === "participants" && (
            <div className="space-y-(--space-within-section)">
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="projectDraftVisibility"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("projectDraftVisibilityLabel")}</FormLabel>
                      <Select value={field.value} onValueChange={audienceChange(field.onChange)}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="team_only">{t("projectAudienceTeam")}</SelectItem>
                          <SelectItem value="attendees">{t("projectAudienceAttendees")}</SelectItem>
                          <SelectItem value="public">{t("projectAudiencePublic")}</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="projectGalleryAudience"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("projectGalleryAudienceLabel")}</FormLabel>
                      <Select value={field.value} onValueChange={audienceChange(field.onChange)}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="staff">{t("projectAudienceStaff")}</SelectItem>
                          <SelectItem value="attendees">{t("projectAudienceAttendees")}</SelectItem>
                          <SelectItem value="public">{t("projectAudiencePublic")}</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="projectMaxTeamSize"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("projectMaxTeamSize")}</FormLabel>
                      <FormControl>
                        <Input type="number" min={1} max={100} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="projectGithubRequired"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex items-center justify-between gap-4 py-3">
                        <FormLabel className="font-normal">{t("projectGithubRequired")}</FormLabel>
                        <FormControl>
                          <Switch checked={field.value} onCheckedChange={field.onChange} />
                        </FormControl>
                      </div>
                    </FormItem>
                  )}
                />
              </div>
            </div>
          )}
        </SectionCard>
      </form>
    </Form>
  );
}
