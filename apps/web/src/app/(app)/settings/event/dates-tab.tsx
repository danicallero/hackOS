"use client";

// Every event date in one chronological form (H14, H17, H24, H39, H47-H49, H52).
// Each row keeps the capability and endpoint of the resource that stores it.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { isValidTimeZone } from "@hackos/shared/event-time";
import { zodResolver } from "@hookform/resolvers/zod";
import { LinkBreakIcon } from "@phosphor-icons/react/dist/csr/LinkBreak";
import { LinkSimpleIcon } from "@phosphor-icons/react/dist/csr/LinkSimple";
import { useCallback, useEffect, useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ContextualError } from "@/components/common/contextual-error";
import { DateTimeInput } from "@/components/common/datetime-input";
import { FormActions } from "@/components/common/form-actions";
import { IconButton } from "@/components/common/icon-button";
import { SectionCard } from "@/components/common/section-card";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { ApplicationForm } from "@/lib/applications";
import { fromLocalInputValue, toLocalInputValue } from "@/lib/datetime";
import { getEventTimeZone } from "@/lib/event-time";
import { type Translate, useLocale } from "@/lib/i18n";
import { getQueueSettings, type QueueSettings, updateQueueSettings } from "@/lib/queue";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { EventConfig } from "@/lib/types";
import { EventConfigLoadState, useEventConfig } from "./event-config-context";

const EVENT_DATES = [
  "eventStartsAt",
  "eventEndsAt",
  "hackingStartsAt",
  "hackingEndsAt",
  "projectGalleryOpensAt",
] as const;

type DateName =
  | (typeof EVENT_DATES)[number]
  | "presenceAutoEntryAt"
  | "projectDraftsOpenAt"
  | "projectSubmissionsCloseAt"
  | "judgingStartsAt"
  | "judgingEndsAt";
type LinkFlag = "presenceLinked" | "draftsLinked" | "submissionsLinked";

type Values = Record<DateName, string> &
  Record<LinkFlag, boolean> & {
    eventReminderScheduledAt: string;
    showStartCountdown: boolean;
    applications: { id: number; name: string; openAt: string; closeAt: string }[];
  };

interface Access {
  event: boolean;
  presence: boolean;
  judging: boolean;
  applications: boolean;
}

interface Sources {
  config: EventConfig | null;
  queue: QueueSettings | null;
  applications: ApplicationForm[];
}

interface Row {
  name: DateName;
  label: string;
  description?: string;
  link?: { flag: LinkFlag; name: DateName; label: string };
  linkBack?: LinkFlag;
}

function fromSources({ config, queue, applications }: Sources, access: Access): Values {
  const zone = config?.timezone || getEventTimeZone();
  const local = (iso: string | null | undefined) => toLocalInputValue(iso ?? null, zone);
  return {
    eventReminderScheduledAt:
      config?.eventReminder?.status === "scheduled" ? local(config.eventReminder.scheduled_at) : "",
    eventStartsAt: local(config?.eventStartsAt),
    eventEndsAt: local(config?.eventEndsAt),
    hackingStartsAt: local(config?.hackingStartsAt),
    hackingEndsAt: local(config?.hackingEndsAt),
    presenceAutoEntryAt: local(config?.presenceAutoEntryAt),
    projectDraftsOpenAt: local(config?.projectDraftsOpenAt),
    projectSubmissionsCloseAt: local(config?.projectSubmissionsCloseAt),
    projectGalleryOpensAt: local(config?.projectGalleryOpensAt),
    judgingStartsAt: local(queue?.schedule_start_at),
    judgingEndsAt: local(queue?.schedule_end_at),
    presenceLinked:
      access.event &&
      access.presence &&
      local(config?.presenceAutoEntryAt) === local(config?.eventStartsAt),
    draftsLinked: !config?.projectDraftsOpenAt,
    submissionsLinked: !config?.projectSubmissionsCloseAt,
    showStartCountdown: config?.showStartCountdown ?? false,
    applications: applications.map((form) => ({
      id: form.id,
      name: form.name,
      openAt: local(form.open_at),
      closeAt: local(form.close_at),
    })),
  };
}

/** The wall-clock values each resource would be sent; linked rows resolve here. */
function eventPayload(values: Values, access: Access): Record<string, string | boolean> {
  const payload: Record<string, string | boolean> = {};
  if (access.event) {
    for (const name of EVENT_DATES) payload[name] = values[name];
    payload.projectDraftsOpenAt = values.draftsLinked ? "" : values.projectDraftsOpenAt;
    payload.projectSubmissionsCloseAt = values.submissionsLinked
      ? ""
      : values.projectSubmissionsCloseAt;
    payload.eventReminderScheduledAt = values.eventReminderScheduledAt;
    payload.showStartCountdown = values.showStartCountdown;
  }
  if (access.presence) {
    payload.presenceAutoEntryAt = values.presenceLinked
      ? values.eventStartsAt
      : values.presenceAutoEntryAt;
  }
  return payload;
}

const createSchema = (t: Translate, config: EventConfig | null) =>
  z.custom<Values>().superRefine((values, ctx) => {
    const after = (end: string, start: string, path: (string | number)[]) => {
      if (start && end && end <= start)
        ctx.addIssue({ code: "custom", path, message: t("mustBeAfterStartTime") });
    };
    after(values.eventEndsAt, values.eventStartsAt, ["eventEndsAt"]);
    after(values.hackingEndsAt, values.hackingStartsAt, ["hackingEndsAt"]);
    after(values.judgingEndsAt, values.judgingStartsAt, ["judgingEndsAt"]);
    values.applications.forEach((form, index) => {
      after(form.closeAt, form.openAt, ["applications", index, "closeAt"]);
    });

    const sendAt = values.eventReminderScheduledAt;
    if (!sendAt) return;
    const fail = (message: string) =>
      ctx.addIssue({ code: "custom", path: ["eventReminderScheduledAt"], message });
    if (!config?.name?.trim() || !values.eventStartsAt) return fail(t("eventReminderNeedsDetails"));
    const zone = config.timezone || getEventTimeZone();
    const sendInstant = Date.parse(fromLocalInputValue(sendAt, zone) ?? "");
    const startInstant = Date.parse(fromLocalInputValue(values.eventStartsAt, zone) ?? "");
    if (!(sendInstant > Date.now() && sendInstant < startInstant))
      fail(t("eventReminderInvalidDate"));
  });

function CountdownPreview({ values, zone }: { values: Values; zone: string }) {
  const phase = useEventPhase({
    name: null,
    tagline: null,
    timezone: "",
    hackingStartsAt: fromLocalInputValue(values.hackingStartsAt, zone),
    hackingEndsAt: fromLocalInputValue(values.hackingEndsAt, zone),
    showStartCountdown: values.showStartCountdown,
    judgingStartsAt: fromLocalInputValue(values.judgingStartsAt, zone),
    judgingEndsAt: fromLocalInputValue(values.judgingEndsAt, zone),
  });

  if (phase.kind === "none") return null;

  return (
    <div className="rounded-lg border p-4">
      <EventPhaseDisplay phase={phase} className="type-page-title tabular-nums" />
    </div>
  );
}

export function DatesTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const reminderLabelId = useId();
  const access: Access = {
    event: useCan(CAPABILITIES.EVENT_MANAGE),
    presence: useCan(CAPABILITIES.PRESENCE_MANAGE),
    judging: useCan(CAPABILITIES.QUEUE_ADMIN),
    applications: useCan(CAPABILITIES.APPLICATIONS_MANAGE),
  };
  const needsConfig = access.event || access.presence;
  const { config, status, applyConfig } = useEventConfig();
  const [own, setOwn] = useState<Pick<Sources, "queue" | "applications"> | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);

  const load = useCallback(async () => {
    const [queue, forms] = await Promise.all([
      access.judging ? getQueueSettings() : null,
      access.applications
        ? api.get<{ applications: ApplicationForm[] }>("/api/applications")
        : null,
    ]);
    return { queue, applications: forms?.applications ?? [] };
  }, [access.judging, access.applications]);

  const reload = useCallback(() => {
    setLoadError(null);
    load().then(setOwn, setLoadError);
  }, [load]);

  useEffect(reload, [reload]);

  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(createSchema(t, config)),
    defaultValues: fromSources({ config: null, queue: null, applications: [] }, access),
  });
  const { reset, formState, control, setValue } = form;
  const dirtyFields = formState.dirtyFields;
  // The subscription lets react-hook-form preserve dirty values during reset.
  void dirtyFields;
  const values = useWatch({ control }) as Values;
  const [saveState, setSaveState] = useCategorySaveState(formState.isDirty, onDirtyChange);
  const ready = own !== null && (!needsConfig || config !== null);

  useEffect(() => {
    if (!own || (needsConfig && !config)) return;
    reset(
      fromSources(
        { config, ...own },
        {
          event: access.event,
          presence: access.presence,
          judging: access.judging,
          applications: access.applications,
        },
      ),
      { keepDirtyValues: true },
    );
  }, [
    config,
    own,
    needsConfig,
    reset,
    access.event,
    access.presence,
    access.judging,
    access.applications,
  ]);

  if (needsConfig && status === "error") return <EventConfigLoadState />;
  if (loadError) {
    return (
      <ContextualError
        message={apiErrorText(loadError, t, t("couldNotLoadDates"))}
        onRetry={reload}
      />
    );
  }
  if (!ready) {
    return (
      <div className="space-y-4" role="status" aria-busy="true" aria-label={t("loading")}>
        <Skeleton className="h-[var(--control-height-default)] w-full" />
        <Skeleton className="h-[var(--control-height-default)] w-full" />
      </div>
    );
  }

  const zone =
    config?.timezone && isValidTimeZone(config.timezone) ? config.timezone : getEventTimeZone();
  const instant = (value: string) => fromLocalInputValue(value, zone);

  async function onSubmit(next: Values) {
    setSaveState("saving");
    const saved = formState.defaultValues as Values;
    try {
      const before = eventPayload(saved, access);
      const event = Object.fromEntries(
        Object.entries(eventPayload(next, access))
          .filter(([key, value]) => before[key] !== value)
          .map(([key, value]) => [key, typeof value === "string" ? instant(value) : value]),
      );
      const nextConfig =
        Object.keys(event).length > 0 ? await api.put<EventConfig>("/api/event", event) : config;
      if (nextConfig) applyConfig(nextConfig);

      if (
        access.judging &&
        (next.judgingStartsAt !== saved.judgingStartsAt ||
          next.judgingEndsAt !== saved.judgingEndsAt)
      ) {
        await updateQueueSettings({
          scheduleStartAt: instant(next.judgingStartsAt),
          scheduleEndAt: instant(next.judgingEndsAt),
        });
      }

      for (const [index, application] of next.applications.entries()) {
        const previous = saved.applications[index];
        if (application.openAt === previous?.openAt && application.closeAt === previous?.closeAt) {
          continue;
        }
        await api.patch(`/api/applications/${application.id}`, {
          open_at: instant(application.openAt),
          close_at: instant(application.closeAt),
        });
      }

      const fresh = await load();
      reset(fromSources({ config: nextConfig, ...fresh }, access));
      setOwn(fresh);
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("datesSettingsTitle") });
    } catch (err) {
      setSaveState("error");
      toast.error(apiErrorText(err, t, t("couldNotSaveDates")), t("datesSettingsTitle"));
    }
  }

  const rows: Row[] = [];
  if (access.event) {
    rows.push({
      name: "eventStartsAt",
      label: t("eventStartsLabel"),
      description: t("eventStartsDesc"),
      link: access.presence
        ? { flag: "presenceLinked", name: "presenceAutoEntryAt", label: t("automaticEntryTime") }
        : undefined,
    });
  }
  if (access.presence && !values.presenceLinked) {
    rows.push({
      name: "presenceAutoEntryAt",
      label: t("automaticEntryTime"),
      description: t("automaticEntryTimeDesc"),
      linkBack: access.event ? "presenceLinked" : undefined,
    });
  }
  if (access.event) {
    rows.push({
      name: "hackingStartsAt",
      label: t("hackingStartsLabel"),
      link: {
        flag: "draftsLinked",
        name: "projectDraftsOpenAt",
        label: t("projectDraftsOpenAtLabel"),
      },
    });
    if (!values.draftsLinked) {
      rows.push({
        name: "projectDraftsOpenAt",
        label: t("projectDraftsOpenAtLabel"),
        linkBack: "draftsLinked",
      });
    }
    rows.push({
      name: "hackingEndsAt",
      label: t("hackingEndsLabel"),
      link: {
        flag: "submissionsLinked",
        name: "projectSubmissionsCloseAt",
        label: t("projectSubmissionsCloseAtLabel"),
      },
    });
    if (!values.submissionsLinked) {
      rows.push({
        name: "projectSubmissionsCloseAt",
        label: t("projectSubmissionsCloseAtLabel"),
        linkBack: "submissionsLinked",
      });
    }
  }
  if (access.judging) {
    rows.push(
      { name: "judgingStartsAt", label: t("judgingStartsLabel") },
      { name: "judgingEndsAt", label: t("judgingEndsLabel") },
    );
  }
  if (access.event) {
    rows.push(
      { name: "eventEndsAt", label: t("eventEndsLabel"), description: t("eventEndsDesc") },
      { name: "projectGalleryOpensAt", label: t("projectGalleryOpensAtLabel") },
    );
  }

  // An empty row proposes the day of the nearest filled row above it. The
  // proposal is never stored, so a date set further down stays put (H47).
  let day = "";
  const dayFor = new Map<DateName, string>();
  for (const row of rows) {
    dayFor.set(row.name, day);
    day = values[row.name].slice(0, 10) || day;
  }

  function toggleLink(flag: LinkFlag, linked: boolean, name: DateName, primary: DateName) {
    setValue(flag, linked, { shouldDirty: true });
    if (!linked) setValue(name, values[primary], { shouldDirty: true });
  }

  const linkTargets: Record<LinkFlag, [name: DateName, primary: DateName]> = {
    presenceLinked: ["presenceAutoEntryAt", "eventStartsAt"],
    draftsLinked: ["projectDraftsOpenAt", "hackingStartsAt"],
    submissionsLinked: ["projectSubmissionsCloseAt", "hackingEndsAt"],
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
        <SectionCard
          variant="plain"
          footerClassName="justify-start"
          stickyFooter
          footer={<FormActions pending={formState.isSubmitting} state={saveState} />}
        >
          <div className="max-w-md space-y-4">
            {values.applications.flatMap((application, index) =>
              (
                [
                  ["openAt", "applicationOpensAt"],
                  ["closeAt", "applicationClosesAt"],
                ] as const
              ).map(([key, label]) => (
                <FormField
                  key={`${application.id}-${key}`}
                  control={control}
                  name={`applications.${index}.${key}`}
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t(label, { name: application.name })}</FormLabel>
                      <FormControl>
                        <DateTimeInput value={field.value} onChange={field.onChange} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )),
            )}

            {access.event && (
              <div className="space-y-4 py-2">
                <div className="flex items-center justify-between gap-4">
                  <span id={reminderLabelId} className="font-medium text-sm">
                    {t("eventReminderTitle")}
                  </span>
                  <Switch
                    aria-labelledby={reminderLabelId}
                    checked={!!values.eventReminderScheduledAt}
                    onCheckedChange={(checked) => {
                      const start = instant(values.eventStartsAt);
                      const dayBefore = start ? Date.parse(start) - 86_400_000 : 0;
                      setValue(
                        "eventReminderScheduledAt",
                        checked
                          ? toLocalInputValue(
                              new Date(Math.max(Date.now() + 3_600_000, dayBefore)).toISOString(),
                              zone,
                            )
                          : "",
                        { shouldDirty: true, shouldValidate: true },
                      );
                    }}
                  />
                </div>
                {values.eventReminderScheduledAt && (
                  <FormField
                    control={control}
                    name="eventReminderScheduledAt"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t("eventReminderSendAt")}</FormLabel>
                        <FormControl>
                          <DateTimeInput
                            value={field.value}
                            onChange={field.onChange}
                            max={values.eventStartsAt}
                          />
                        </FormControl>
                        <FormDescription>{t("eventReminderAudience")}</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
                {config?.eventReminder?.status === "queued" && (
                  <p className="text-sm">
                    {t("eventReminderQueued", { count: config.eventReminder.recipient_count })}
                  </p>
                )}
                {config?.eventReminder?.status === "expired" && (
                  <p className="text-sm">{t("eventReminderExpired")}</p>
                )}
              </div>
            )}

            {rows.map((row) => {
              const suggested = dayFor.get(row.name);
              const gallery = row.name === "projectGalleryOpensAt";
              return (
                <FormField
                  key={row.name}
                  control={control}
                  name={row.name}
                  render={({ field }) => {
                    const linked = row.link && values[row.link.flag];
                    return (
                      <FormItem>
                        <div className="flex min-h-8 items-center justify-between gap-2">
                          <FormLabel>
                            {linked ? `${row.label}, ${row.link?.label}` : row.label}
                          </FormLabel>
                          {linked && row.link && (
                            <IconButton
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              label={t("unlinkDates", { name: row.link.label })}
                              onClick={() =>
                                row.link &&
                                toggleLink(row.link.flag, false, row.link.name, row.name)
                              }
                            >
                              <LinkSimpleIcon aria-hidden="true" className="size-4" />
                            </IconButton>
                          )}
                          {row.linkBack && (
                            <IconButton
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              label={t("linkDates", { name: row.label })}
                              onClick={() =>
                                row.linkBack &&
                                toggleLink(row.linkBack, true, ...linkTargets[row.linkBack])
                              }
                            >
                              <LinkBreakIcon aria-hidden="true" className="size-4" />
                            </IconButton>
                          )}
                        </div>
                        <FormControl>
                          <DateTimeInput
                            value={field.value}
                            onChange={field.onChange}
                            suggestedDate={suggested}
                            nullOption={
                              gallery
                                ? {
                                    label: t("projectGalleryNeverOpens"),
                                    defaultValue: suggested
                                      ? () => `${suggested}T00:00`
                                      : undefined,
                                  }
                                : undefined
                            }
                          />
                        </FormControl>
                        {row.description && <FormDescription>{row.description}</FormDescription>}
                        <FormMessage />
                      </FormItem>
                    );
                  }}
                />
              );
            })}

            {access.event && (
              <>
                <FormField
                  control={control}
                  name="showStartCountdown"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex items-center justify-between gap-4 py-3">
                        <div>
                          <FormLabel className="font-normal">
                            {t("countdownToStartLabel")}
                          </FormLabel>
                          <FormDescription>{t("countdownDesc")}</FormDescription>
                        </div>
                        <FormControl>
                          <Switch checked={field.value} onCheckedChange={field.onChange} />
                        </FormControl>
                      </div>
                    </FormItem>
                  )}
                />
                <CountdownPreview values={values} zone={zone} />
              </>
            )}
          </div>
        </SectionCard>
      </form>
    </Form>
  );
}
