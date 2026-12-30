"use client";

import { FileLink } from "@/components/common/file-link";
import { LinkifiedText } from "@/components/common/linkified-text";
import { NewTabNote } from "@/components/ui/new-tab-note";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import type { TemplateField } from "@/lib/applications";
import { formatEventDate } from "@/lib/datetime";
import { externalUrlHref } from "@/lib/external-url";
import { pickText, useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";

/** Answers stored as the id of a catalogue entry. */
const CATALOGUES = {
  degree: { path: "degrees", unknown: "degreeNumberFallback" },
  university: { path: "universities", unknown: "universityNumberFallback" },
} as const;

/** H13: an answer to read. A disabled control is for one that can be changed later. */
export function TemplateFieldAnswer({
  field,
  label,
  value,
  lang,
  sharedWithSponsors,
  onExternalLinkClick,
}: {
  field: TemplateField;
  /** For a value that is not shown as it was answered, such as an age. */
  label?: string;
  value: unknown;
  lang: Language;
  /** H56 */
  sharedWithSponsors?: boolean;
  onExternalLinkClick?: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="space-y-1">
      <dt className="text-pretty type-meta">
        <LinkifiedText text={label ?? pickText(field.label, lang)} />
      </dt>
      <dd className="text-sm wrap-anywhere">
        <AnswerValue
          field={field}
          value={value}
          lang={lang}
          onExternalLinkClick={onExternalLinkClick}
        />
        {field.kind === "file" && field.shareable_with_sponsors && Boolean(value) && (
          <p className="type-meta">
            {t(sharedWithSponsors ? "shareWithSponsorsStaffYes" : "shareWithSponsorsStaffNo")}
          </p>
        )}
      </dd>
    </div>
  );
}

function AnswerValue({
  field,
  value,
  lang,
  onExternalLinkClick,
}: {
  field: TemplateField;
  value: unknown;
  lang: Language;
  onExternalLinkClick?: () => void;
}) {
  const { t, language } = useLocale();
  if (field.kind === "checkbox") return t(value === true ? "booleanYes" : "booleanNo");
  if (value == null || value === "" || (Array.isArray(value) && value.length === 0)) {
    return <span className="text-muted-foreground">{t("columnUnanswered")}</span>;
  }
  const optionLabel = (item: unknown) => {
    const option = field.options?.find((candidate) => candidate.value === item);
    return option ? pickText(option.label, lang) : String(item);
  };
  if (Array.isArray(value)) return value.map(optionLabel).join(", ");
  if (typeof value === "object") {
    const { city, province, country } = value as Record<string, string | undefined>;
    return [city, province, country].filter(Boolean).join(", ");
  }
  if (field.kind === "file") return <FileLink value={String(value)} />;
  if (field.kind === "date") return formatEventDate(String(value), language, "date");
  if (field.kind === "degree" || field.kind === "university") {
    return <CatalogueName kind={field.kind} id={String(value)} />;
  }
  const text = optionLabel(value);
  const href = field.validation?.text_condition === "url" ? externalUrlHref(text.trim()) : null;
  if (!href) return <LinkifiedText text={text} className="whitespace-pre-wrap" />;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-primary break-all underline underline-offset-4"
      onClick={onExternalLinkClick}
    >
      {text.trim()}
      <NewTabNote />
    </a>
  );
}

function CatalogueName({ kind, id }: { kind: keyof typeof CATALOGUES; id: string }) {
  const { t } = useLocale();
  const { path, unknown } = CATALOGUES[kind];
  const { data, loading } = useServerResource(["public", path, { ids: id }], (signal) =>
    api.get<Record<string, { id: number; name: string }[]>>(`/api/public/${path}`, {
      query: { ids: id },
      signal,
    }),
  );
  const name = data?.[path]?.find((entry) => String(entry.id) === id)?.name;
  if (name) return name;
  return loading ? t("loading") : t(unknown, { id });
}
