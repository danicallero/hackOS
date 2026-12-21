"use client";

import { sponsorShareKey } from "@hackos/shared/applications";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { FileLink } from "@/components/common/file-link";
import { SkeletonInline } from "@/components/common/skeletons";
import { TemplateFieldControl } from "@/components/common/template-field-control";
import { api } from "@/lib/api";
import { groupApplicationFields } from "@/lib/application-field-groups";
import { applicantTimelineState } from "@/lib/application-workflow";
import type { FormSection, TemplateField } from "@/lib/applications";
import { externalUrlHref } from "@/lib/external-url";
import { pickText, useLocale } from "@/lib/i18n";
import { readServerState } from "@/lib/server-state";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { FieldValue, MyResponseDetail } from "../lib";

/**
 * The applicant's five steps (H12, H15): done steps are ticked, the step the
 * application is at is filled, and later steps stay outlined, so a confirmed
 * place reads as finished rather than five identical dots.
 */
export function ApplicationTimeline({ response }: { response: MyResponseDetail | null }) {
  const { t } = useLocale();
  const status = response?.status ?? "draft";
  const timeline = applicantTimelineState(status, response?.submitted_at ?? null);
  const steps = [
    { label: t("timelineApplication"), reached: timeline.application },
    { label: t("dataStatusSubmitted"), reached: timeline.submitted },
    { label: t("review"), reached: timeline.review },
    { label: t("timelineDecision"), reached: timeline.decision },
    { label: t("timelinePlace"), reached: timeline.place },
  ];
  const firstOpen = steps.findIndex((step) => !step.reached);
  const currentStep = firstOpen === -1 ? steps.length - 1 : Math.max(0, firstOpen - 1);

  return (
    <ol
      aria-label={t("applicantTimeline")}
      className="grid w-full max-w-3xl grid-cols-5"
      data-enter=""
    >
      {steps.map((step, index) => {
        const current = index === currentStep;
        const done = index < currentStep;
        return (
          <li
            key={step.label}
            aria-current={current ? "step" : undefined}
            className={cn(
              "relative flex min-w-0 flex-col items-center gap-(--space-related) text-center text-xs sm:text-sm",
              index > 0 &&
                "before:absolute before:top-3 before:right-1/2 before:h-px before:w-full before:bg-border",
              index > 0 && index <= currentStep && "before:bg-primary",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "relative z-raised inline-flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums",
                current && "border-primary bg-primary text-primary-foreground",
                done && "border-primary bg-background text-primary",
                !current && !done && "bg-background text-muted-foreground",
              )}
            >
              {done || (current && firstOpen === -1) ? (
                <CheckIcon className="size-3.5" weight="bold" />
              ) : (
                index + 1
              )}
            </span>
            <span
              className={cn(
                "max-w-full wrap-anywhere",
                current ? "font-medium" : done ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Fallback for older responses without an available immutable form snapshot. */
export function ReadOnlyAnswers({ responses }: { responses: Record<string, unknown> }) {
  const { t } = useLocale();
  const entries = Object.entries(responses);
  if (entries.length === 0) {
    return <EmptyState art="list" inline title={t("noAnswersSaved")} />;
  }
  return (
    <dl className="divide-y divide-border/60">
      {entries.map(([key, value], index) => (
        <div key={key} className="min-w-0 space-y-0.5 py-2.5">
          <dt className="text-meta leading-5 text-muted-foreground">
            {t("savedAnswerLabel", { number: index + 1 })}
          </dt>
          <dd className="text-sm whitespace-pre-wrap wrap-anywhere">
            {Array.isArray(value) ? value.join(", ") : String(value ?? t("notAvailable"))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A submitted application read back as question and answer pairs (H12): the
 * answers can no longer change, so they read as text, not disabled inputs.
 * Unanswered optional questions are left out.
 */
export function ApplicationAnswers({
  template,
  sections,
  values,
}: {
  template: TemplateField[];
  sections: FormSection[];
  values: Record<string, unknown>;
}) {
  const { t, language } = useLocale();
  const groups = groupApplicationFields(template, sections)
    .map((group) => ({
      ...group,
      fields: group.fields.filter((field) => hasAnswer(values[field.key])),
    }))
    .filter((group) => group.fields.length > 0);
  if (groups.length === 0) return <EmptyState art="list" inline title={t("noAnswersSaved")} />;
  return (
    <div className="space-y-(--page-section-gap)">
      {groups.map((group, i) => (
        <div key={group.section?.key ?? `ungrouped-${i}`} className="min-w-0 space-y-1">
          {group.section && (
            <h3 className="font-semibold text-sm text-balance">
              {pickText(group.section.title, language)}
            </h3>
          )}
          <dl className="grid gap-x-(--page-section-gap) lg:grid-cols-2">
            {group.fields.map((field) => (
              <div key={field.key} className="border-border/60 min-w-0 space-y-0.5 border-b py-2.5">
                <dt className="text-meta leading-5 text-muted-foreground text-pretty">
                  {pickText(field.label, language)}
                </dt>
                <dd className="text-sm whitespace-pre-wrap wrap-anywhere">
                  <AnswerValue
                    field={field}
                    value={values[field.key]}
                    shared={values[sponsorShareKey(field.key)] === true}
                  />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

function hasAnswer(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.values(value).some((part) => part);
  return true;
}

function AnswerValue({
  field,
  value,
  shared,
}: {
  field: TemplateField;
  value: unknown;
  shared: boolean;
}) {
  const { t, language } = useLocale();
  const optionLabel = (option: unknown) => {
    const match = field.options?.find((o) => o.value === option);
    return match ? pickText(match.label, language) : String(option);
  };
  switch (field.kind) {
    case "checkbox":
      return value === true ? t("yesLabel") : t("noLabel");
    case "select":
      return optionLabel(value);
    case "multiselect":
      return (Array.isArray(value) ? value : [value]).map(optionLabel).join(", ");
    case "library":
      return Array.isArray(value) ? value.join(", ") : String(value);
    case "date":
      return typeof value === "string" ? formatAnswerDate(value, language) : String(value);
    case "city": {
      const place = value as Partial<Record<"city" | "province" | "country", string>>;
      return [place.city, place.province, place.country].filter(Boolean).join(", ");
    }
    case "degree":
      return <CatalogueName catalogue="degrees" id={String(value)} />;
    case "university":
      return <CatalogueName catalogue="universities" id={String(value)} />;
    case "file":
      return (
        <span className="block space-y-0.5">
          <FileLink value={String(value)} />
          {shared && (
            <span className="block text-meta leading-5 text-muted-foreground">
              {t("fileSharedWithSponsors")}
            </span>
          )}
        </span>
      );
    default: {
      const text = String(value);
      const href = field.validation?.text_condition === "url" ? externalUrlHref(text) : null;
      return href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="text-primary underline underline-offset-4"
        >
          {text}
        </a>
      ) : (
        text
      );
    }
  }
}

function formatAnswerDate(value: string, language: Language) {
  const day = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(day.getTime())) return value;
  return new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" }).format(day);
}

/** Degree and university answers store an id; the public catalogue names it. */
function CatalogueName({ catalogue, id }: { catalogue: "degrees" | "universities"; id: string }) {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    readServerState(["public", catalogue, { ids: id }], (signal) =>
      api.get<Record<string, { id: number; name: string }[]>>(`/api/public/${catalogue}`, {
        query: { ids: id },
        signal,
      }),
    )
      .then((result) => {
        const match = result[catalogue]?.find((item) => String(item.id) === id);
        if (active) setName(match?.name ?? null);
      })
      .catch((error) => console.error(`[application-answers] ${catalogue} lookup failed`, error));
    return () => {
      active = false;
    };
  }, [catalogue, id]);
  return name ?? <SkeletonInline />;
}

/** The form's questions, grouped under their sections (H12). */
export function ApplicationFields({
  applicationId,
  template,
  sections,
  values,
  fieldErrors,
  disabled,
  onChange,
  onBlur,
}: {
  applicationId: number;
  template: TemplateField[];
  sections: FormSection[];
  values: Record<string, unknown>;
  fieldErrors: Record<string, string | undefined>;
  disabled: boolean;
  onChange: (key: string, value: FieldValue) => void;
  onBlur: (field: TemplateField, value: unknown) => void;
}) {
  const { language } = useLocale();
  return groupApplicationFields(template, sections).map((group, i) => (
    <div
      key={group.section?.key ?? `ungrouped-${i}`}
      className={cn("space-y-4", group.section && i > 0 && "border-t border-border/60 pt-5")}
    >
      {group.section && (
        <div className="space-y-0.5">
          <h3 className="font-semibold text-sm text-balance">
            {pickText(group.section.title, language)}
          </h3>
          {group.section.description && pickText(group.section.description, language) && (
            <p className="text-muted-foreground text-pretty text-sm">
              {pickText(group.section.description, language)}
            </p>
          )}
        </div>
      )}
      <div className="space-y-4">
        {group.fields.map((field) => (
          <TemplateFieldControl
            key={field.key}
            field={field}
            applicationId={applicationId}
            value={values[field.key] as FieldValue}
            onChange={(v) => onChange(field.key, v)}
            onBlur={(value) => onBlur(field, value)}
            disabled={disabled}
            lang={language}
            error={fieldErrors[field.key]}
            sharedWithSponsors={values[sponsorShareKey(field.key)] === true}
            onSharedWithSponsorsChange={(v) => onChange(sponsorShareKey(field.key), v)}
          />
        ))}
      </div>
    </div>
  ));
}
