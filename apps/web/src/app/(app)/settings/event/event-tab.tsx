"use client";

// Event category (EVENT_MANAGE): identity (name, tagline, timezone),
// whether participants may self-create projects (H19), the doors-open/event
// window, and the hacking window that drives the public countdown (H47,
// H49) and TV panels (H42). Merged from the former separate Event/Schedule
// tabs — both are edited by the same "event lead" persona and now share one
// capability and one save scope. Date/time fields are the event's wall clock
// in the zone chosen on this form, not the browser's, and the
// section previews exactly what the public countdown will show once saved
// (H45's "reveal, no manual toggling" idea applied to the countdown handoff)
// by reusing the same phase logic the public site and TV run.

import { isValidTimeZone, wallClockToInstant } from "@hackos/shared/event-time";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useId } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { DateTimeInput } from "@/components/common/datetime-input";
import { FormActions } from "@/components/common/form-actions";
import { SectionCard } from "@/components/common/section-card";
import { TimezonePicker } from "@/components/common/timezone-picker";
import { EventPhaseDisplay, useEventPhase } from "@/components/public/timer";
import {
  Form,
  FormControl,
  FormDescription,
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
import { fromLocalInputValue, toLocalInputValue } from "@/lib/datetime";
import { getEventTimeZone } from "@/lib/event-time";
import { type Translate, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import type { EventConfig } from "@/lib/types";
import { EventConfigLoadState, useEventConfig } from "./event-config-context";

const createSchema = (t: Translate) =>
  z
    .object({
      eventReminderScheduledAt: z.string(),
      name: z.string().max(200, t("tooLong")),
      tagline: z.string().max(500, t("tooLong")),
      timezone: z.string().min(1, t("required")).max(100, t("tooLong")),
      projectDraftsOpenAt: z.string(),
      projectSubmissionsCloseAt: z.string(),
      projectDraftVisibility: z.enum(["team_only", "attendees", "public"]),
      projectGalleryOpensAt: z.string(),
      projectGalleryAudience: z.enum(["staff", "attendees", "public"]),
      projectMaxTeamSize: z
        .string()
        .refine(
          (value) =>
            !value ||
            (Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= 100),
          t("fieldMustBeNumber"),
        ),
      projectGithubRequired: z.boolean(),
      eventStartsAt: z.string(),
      eventEndsAt: z.string(),
      hackingStartsAt: z.string(),
      hackingEndsAt: z.string(),
      showStartCountdown: z.boolean(),
    })
    .superRefine((values, ctx) => {
      if (!values.eventReminderScheduledAt) return;
      if (!values.name.trim() || !values.eventStartsAt) {
        ctx.addIssue({
          code: "custom",
          path: ["eventReminderScheduledAt"],
          message: t("eventReminderNeedsDetails"),
        });
        return;
      }
      // Both are wall clocks in the zone chosen on this form.
      const zone = isValidTimeZone(values.timezone.trim())
        ? values.timezone.trim()
        : getEventTimeZone();
      const sendAt = Date.parse(wallClockToInstant(values.eventReminderScheduledAt, zone) ?? "");
      const startsAt = Date.parse(wallClockToInstant(values.eventStartsAt, zone) ?? "");
      if (!Number.isFinite(sendAt) || sendAt <= Date.now() || !(sendAt < startsAt)) {
        ctx.addIssue({
          code: "custom",
          path: ["eventReminderScheduledAt"],
          message: t("eventReminderInvalidDate"),
        });
      }
    });

// Once a value is set the time input gains right padding for the clear button,
// skewing the date/time split against empty rows (R010); reserving it on both
// inputs keeps every row identical.
const EQUAL_SPLIT = "pr-9";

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
  const zone = cfg.timezone || "Europe/Madrid";
  return {
    eventReminderScheduledAt:
      cfg.eventReminder?.status === "scheduled"
        ? toLocalInputValue(cfg.eventReminder.scheduled_at, zone)
        : "",
    name: cfg.name ?? "",
    tagline: cfg.tagline ?? "",
    timezone: cfg.timezone || "Europe/Madrid",
    projectDraftsOpenAt: toLocalInputValue(cfg.projectDraftsOpenAt, zone),
    projectSubmissionsCloseAt: toLocalInputValue(cfg.projectSubmissionsCloseAt, zone),
    projectDraftVisibility: oneOf(
      cfg.projectDraftVisibility,
      ["team_only", "attendees", "public"],
      "team_only",
    ),
    projectGalleryOpensAt: toLocalInputValue(cfg.projectGalleryOpensAt, zone),
    projectGalleryAudience: oneOf(
      cfg.projectGalleryAudience,
      ["staff", "attendees", "public"],
      "staff",
    ),
    projectMaxTeamSize: cfg.projectMaxTeamSize == null ? "" : String(cfg.projectMaxTeamSize),
    eventStartsAt: toLocalInputValue(cfg.eventStartsAt, zone),
    eventEndsAt: toLocalInputValue(cfg.eventEndsAt, zone),
    hackingStartsAt: toLocalInputValue(cfg.hackingStartsAt, zone),
    hackingEndsAt: toLocalInputValue(cfg.hackingEndsAt, zone),
    showStartCountdown: cfg.showStartCountdown,
    projectGithubRequired: cfg.projectGithubRequired === true,
  };
}

function CountdownPreview({
  values,
  timeZone,
  judgingStartsAt,
  judgingEndsAt,
}: {
  timeZone: string;
  values: Pick<Values, "hackingStartsAt" | "hackingEndsAt" | "showStartCountdown">;
  judgingStartsAt: string | null;
  judgingEndsAt: string | null;
}) {
  const phase = useEventPhase({
    name: null,
    tagline: null,
    timezone: "",
    hackingStartsAt: fromLocalInputValue(values.hackingStartsAt, timeZone),
    hackingEndsAt: fromLocalInputValue(values.hackingEndsAt, timeZone),
    showStartCountdown: values.showStartCountdown,
    judgingStartsAt,
    judgingEndsAt,
  });

  // No hacking window yet: nothing to preview, so no empty box.
  if (phase.kind === "none") return null;

  return (
    <div className="rounded-lg border p-4">
      <EventPhaseDisplay phase={phase} className="type-page-title tabular-nums" />
    </div>
  );
}

type EventTabView = "general" | "schedule" | "participants";

export function EventTab({
  view,
  onDirtyChange,
}: {
  view: EventTabView;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const reminderLabelId = useId();
  const { config, status, applyConfig } = useEventConfig();
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(createSchema(t)),
    defaultValues: {
      eventReminderScheduledAt: "",
      name: "",
      tagline: "",
      timezone: "Europe/Madrid",
      projectDraftsOpenAt: "",
      projectSubmissionsCloseAt: "",
      projectDraftVisibility: "team_only",
      projectGalleryOpensAt: "",
      projectGalleryAudience: "staff",
      projectMaxTeamSize: "",
      projectGithubRequired: false,
      eventStartsAt: "",
      eventEndsAt: "",
      hackingStartsAt: "",
      hackingEndsAt: "",
      showStartCountdown: false,
    },
  });
  const { reset, formState, control } = form;
  const dirtyFields = formState.dirtyFields;
  // The subscription lets react-hook-form preserve dirty values during reset.
  void dirtyFields;
  const values = useWatch({ control });
  const [saveState, setSaveState] = useCategorySaveState(formState.isDirty, onDirtyChange);

  useEffect(() => {
    if (config) reset(fromConfig(config), { keepDirtyValues: true });
  }, [config, reset]);

  async function onSubmit(values: Values) {
    setSaveState("saving");
    const zone = isValidTimeZone(values.timezone.trim())
      ? values.timezone.trim()
      : getEventTimeZone();
    try {
      const next = await api.put<EventConfig>("/api/event", {
        ...(form.formState.dirtyFields.eventReminderScheduledAt
          ? {
              eventReminderScheduledAt: fromLocalInputValue(values.eventReminderScheduledAt, zone),
            }
          : {}),
        name: values.name.trim() || null,
        tagline: values.tagline.trim() || null,
        timezone: values.timezone.trim(),
        projectDraftsOpenAt: fromLocalInputValue(values.projectDraftsOpenAt, zone),
        projectSubmissionsCloseAt: fromLocalInputValue(values.projectSubmissionsCloseAt, zone),
        projectDraftVisibility: values.projectDraftVisibility,
        projectGalleryOpensAt: fromLocalInputValue(values.projectGalleryOpensAt, zone),
        projectGalleryAudience: values.projectGalleryAudience,
        projectMaxTeamSize: values.projectMaxTeamSize ? Number(values.projectMaxTeamSize) : null,
        projectGithubRequired: values.projectGithubRequired,
        eventStartsAt: fromLocalInputValue(values.eventStartsAt, zone),
        eventEndsAt: fromLocalInputValue(values.eventEndsAt, zone),
        hackingStartsAt: fromLocalInputValue(values.hackingStartsAt, zone),
        hackingEndsAt: fromLocalInputValue(values.hackingEndsAt, zone),
        showStartCountdown: values.showStartCountdown,
      });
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
  const timezone = isValidTimeZone(values.timezone?.trim())
    ? values.timezone.trim()
    : config.timezone;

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
          {view === "schedule" && (
            <div className="space-y-(--space-within-section)">
              <div className="grid items-start gap-4 sm:grid-cols-2">
                {(
                  [
                    {
                      name: "eventStartsAt",
                      label: "eventStartsLabel",
                      description: "eventStartsDesc",
                    },
                    { name: "eventEndsAt", label: "eventEndsLabel", description: "eventEndsDesc" },
                    { name: "hackingStartsAt", label: "hackingStartsLabel" },
                    { name: "hackingEndsAt", label: "hackingEndsLabel" },
                  ] as const
                ).map((date) => (
                  <FormField
                    key={date.name}
                    control={form.control}
                    name={date.name}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t(date.label)}</FormLabel>
                        <FormControl>
                          <DateTimeInput
                            value={field.value}
                            onChange={field.onChange}
                            className={EQUAL_SPLIT}
                          />
                        </FormControl>
                        {"description" in date && (
                          <FormDescription>{t(date.description)}</FormDescription>
                        )}
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ))}
              </div>
              <FormField
                control={form.control}
                name="showStartCountdown"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center justify-between gap-4 py-3">
                      <div>
                        <FormLabel className="font-normal">{t("countdownToStartLabel")}</FormLabel>
                        <FormDescription>{t("countdownDesc")}</FormDescription>
                      </div>
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                      </FormControl>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <CountdownPreview
                timeZone={timezone}
                values={{
                  hackingStartsAt: values.hackingStartsAt ?? "",
                  hackingEndsAt: values.hackingEndsAt ?? "",
                  showStartCountdown: values.showStartCountdown ?? false,
                }}
                judgingStartsAt={config.judgingStartsAt}
                judgingEndsAt={config.judgingEndsAt}
              />
              <div className="border-t pt-4 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <h3 id={reminderLabelId} className="type-subheading text-balance">
                    {t("eventReminderTitle")}
                  </h3>
                  <Switch
                    aria-labelledby={reminderLabelId}
                    checked={!!values.eventReminderScheduledAt}
                    onCheckedChange={(checked) =>
                      form.setValue(
                        "eventReminderScheduledAt",
                        checked
                          ? toLocalInputValue(
                              new Date(
                                Math.max(
                                  Date.now() + 3600000,
                                  new Date(
                                    fromLocalInputValue(values.eventStartsAt ?? "", timezone) ??
                                      Date.now(),
                                  ).getTime() - 86400000,
                                ),
                              ).toISOString(),
                              timezone,
                            )
                          : "",
                        { shouldDirty: true, shouldValidate: true },
                      )
                    }
                  />
                </div>
                {values.eventReminderScheduledAt && (
                  <>
                    <p className="text-muted-foreground text-sm">{t("eventReminderAudience")}</p>
                    <FormField
                      control={form.control}
                      name="eventReminderScheduledAt"
                      render={({ field }) => (
                        <FormItem className="max-w-md">
                          <FormLabel>{t("eventReminderSendAt")}</FormLabel>
                          <FormControl>
                            <DateTimeInput
                              value={field.value}
                              onChange={field.onChange}
                              max={values.eventStartsAt}
                              className={EQUAL_SPLIT}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </>
                )}
                {config.eventReminder?.status === "queued" && (
                  <p className="text-sm">
                    {t("eventReminderQueued", { count: config.eventReminder.recipient_count })}
                  </p>
                )}
                {config.eventReminder?.status === "expired" && (
                  <p className="text-sm">{t("eventReminderExpired")}</p>
                )}
              </div>
            </div>
          )}
          {view === "participants" && (
            <div className="space-y-(--space-within-section)">
              <div className="grid items-start gap-4 sm:grid-cols-2">
                {(
                  [
                    ["projectDraftsOpenAt", "projectDraftsOpenAtLabel", "projectOpensWithHacking"],
                    [
                      "projectSubmissionsCloseAt",
                      "projectSubmissionsCloseAtLabel",
                      "projectClosesWithHacking",
                    ],
                    [
                      "projectGalleryOpensAt",
                      "projectGalleryOpensAtLabel",
                      "projectGalleryNeverOpens",
                    ],
                  ] as const
                ).map(([name, label, blank]) => (
                  <FormField
                    key={name}
                    control={form.control}
                    name={name}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t(label)}</FormLabel>
                        <FormControl>
                          <DateTimeInput
                            value={field.value}
                            onChange={field.onChange}
                            nullOption={{ label: t(blank) }}
                            className={EQUAL_SPLIT}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ))}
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
