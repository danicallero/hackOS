"use client";

import { sponsorShareKey } from "@hackos/shared/applications";
import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { FileLink } from "@/components/common/file-link";
import { PageSection } from "@/components/common/page-section";
import { SkeletonInline } from "@/components/common/skeletons";
import { api } from "@/lib/api";
import { applicantTimeline } from "@/lib/application-workflow";
import type { FormSection, TemplateField } from "@/lib/applications";
import { externalUrlHref } from "@/lib/external-url";
import { pickText, useLocale } from "@/lib/i18n";
import type { MyResponseDetail } from "@/lib/my-applications";
import { readServerState } from "@/lib/server-state";
import type { Language } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ApplicationSectionList } from "./application-section-list";

/** H12, H14, H15 */
export function ApplicationTimeline({
  response,
  loading = false,
}: {
  response: MyResponseDetail | null;
  /** Holds the row's place without claiming a step. */
  loading?: boolean;
}) {
  const { t } = useLocale();
  const timeline = applicantTimeline(response?.status ?? "draft");
  const steps = (
    [
      [t("timelineApplication"), timeline.application],
      [t("review"), timeline.review],
      [t("timelinePlace"), timeline.place],
    ] as const
  ).map(([label, state]) => ({ label, state: loading ? "upcoming" : state }));

  return (
    <ol
      aria-label={t("applicantTimeline")}
      className="grid w-full max-w-(--page-width-form) grid-cols-3"
      data-enter=""
    >
      {steps.map(({ label, state }, index) => {
        const last = index === steps.length - 1;
        const line = (reached: boolean) => (
          <span className={cn("h-px flex-1", reached ? "bg-primary" : "bg-border")} />
        );
        return (
          <li
            key={label}
            aria-current={state === "current" ? "step" : undefined}
            // The row starts and ends where the column does, level with the panels below.
            className={cn(
              "flex min-w-0 flex-col gap-(--space-related) text-sm",
              index > 0 && (last ? "text-right" : "text-center"),
            )}
          >
            <span aria-hidden="true" className="flex items-center gap-(--space-related)">
              {index > 0 && line(state !== "upcoming")}
              <span
                className={cn(
                  "inline-flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums",
                  state === "current" && "border-primary bg-primary text-primary-foreground",
                  state === "done" && "border-primary bg-background text-primary",
                  state === "ended" && "border-foreground bg-background text-foreground",
                  state === "upcoming" && "bg-background text-muted-foreground",
                )}
              >
                {state === "done" ? (
                  <CheckIcon className="size-3.5" weight="bold" />
                ) : state === "ended" ? (
                  <XIcon className="size-3.5" weight="bold" />
                ) : (
                  index + 1
                )}
              </span>
              {!last && line(steps[index + 1]?.state !== "upcoming")}
            </span>
            <span
              className={cn(
                state === "current" || state === "ended"
                  ? "font-medium"
                  : state === "upcoming" && "text-muted-foreground",
              )}
            >
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function ReadOnlyAnswers({ responses }: { responses: Record<string, unknown> }) {
  const { t } = useLocale();
  const entries = Object.entries(responses);
  if (entries.length === 0) {
    return <EmptyState art="document" inline title={t("noAnswersSaved")} />;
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

/** H12: submitted answers cannot change, so they read as text rather than disabled inputs. */
export function ApplicationAnswers({
  template,
  sections,
  values,
  title,
}: {
  template: TemplateField[];
  sections: FormSection[];
  values: Record<string, unknown>;
  title: string;
}) {
  const { t, language } = useLocale();
  const answered = template.filter((field) => hasAnswer(values[field.key]));
  if (answered.length === 0) {
    return (
      <PageSection prominent title={title}>
        <EmptyState art="document" inline title={t("noAnswersSaved")} />
      </PageSection>
    );
  }
  return (
    <ApplicationSectionList template={answered} sections={sections} untitled={title}>
      {(fields) => (
        <dl className="divide-y divide-border/60">
          {fields.map((field) => (
            <div
              key={field.key}
              className={cn(
                "grid min-w-0 gap-x-4 gap-y-0.5 py-3 text-sm",
                field.kind !== "textarea" && "sm:grid-cols-[13rem_minmax(0,1fr)]",
              )}
            >
              <dt className="text-muted-foreground text-pretty wrap-anywhere">
                {pickText(field.label, language)}
              </dt>
              <dd className="min-w-0 whitespace-pre-wrap wrap-anywhere">
                <AnswerValue
                  field={field}
                  value={values[field.key]}
                  shared={values[sponsorShareKey(field.key)] === true}
                />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </ApplicationSectionList>
  );
}

export function hasAnswer(value: unknown): boolean {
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
