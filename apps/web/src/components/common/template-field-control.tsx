"use client";

import { EmptyState } from "@/components/common/empty-state";

// Value types follow the API's validateResponses: number for number/birth_year/university/degree,
// string for text/file, {city, province, country} for city, string[] for multiselect, boolean for
// checkbox.

import { useRef } from "react";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { CityPicker } from "@/components/common/city-picker";
import { DateTimeInput } from "@/components/common/datetime-input";
import { DirectoryPicker } from "@/components/common/directory-picker";
import { FileLink } from "@/components/common/file-link";
import { FileUploadField } from "@/components/common/file-upload-field";
import { LibraryPicker } from "@/components/common/library-picker";
import { LinkifiedText } from "@/components/common/linkified-text";
import { MultiSelect } from "@/components/common/multi-select";
import {
  type ProjectImageFile,
  ProjectImagesField,
} from "@/components/common/project-images-field";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { Hint } from "@/components/ui/hint";
import { Input } from "@/components/ui/input";
import { Label, RequiredMark } from "@/components/ui/label";
import { NewTabNote } from "@/components/ui/new-tab-note";
import { PhoneInput } from "@/components/ui/phone-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { externalUrlHref } from "@/lib/external-url";
import type { I18nText } from "@/lib/i18n";
import { pickText, useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";

export type FieldValue =
  | string
  | number
  | boolean
  | string[]
  | { city: string; province: string; country: string }
  | null
  | undefined;

interface TemplateFieldLike {
  key: string;
  label: I18nText;
  kind: string;
  required: boolean;
  library_id?: string;
  options?: { value: string; label: I18nText }[];
  allowed_file_types?: string[];
  max_file_size_mb?: number;
  /** H56: see sponsorShareKey for the response-key convention. */
  shareable_with_sponsors?: boolean;
  /** H11 */
  help_text?: I18nText;
  placeholder?: I18nText;
  validation?: {
    text_condition?: string;
    min_length?: number;
    max_length?: number;
    min_age?: number;
  };
}

const NONE = "__none__";
const MAXIMUM_BIRTH_AGE = 120;

/** Labels, validation messages and focus recovery share these ids. */
export function templateFieldId(fieldKey: string, applicationId?: number): string {
  const scope = applicationId == null ? "staff" : `application-${applicationId}`;
  const safeKey = fieldKey.replace(/[^a-zA-Z0-9_-]/g, "-");
  return `template-field-${scope}-${safeKey}`;
}

export function TemplateFieldControl({
  field,
  value,
  onChange: onValueChange = () => {},
  disabled,
  lang,
  error,
  applicationId,
  uploadPath,
  downloadUrl,
  responseId,
  sharedWithSponsors,
  onSharedWithSponsorsChange,
  onExternalLinkClick,
  onBlur: onFieldBlur,
  files = [],
  hideHelpText = false,
}: {
  field: TemplateFieldLike;
  /** Off in staff review panels. */
  hideHelpText?: boolean;
  value: FieldValue;
  onChange?: (value: FieldValue) => void;
  disabled?: boolean;
  lang: Language;
  error?: string;
  applicationId?: number;
  uploadPath?: string;
  downloadUrl?: string;
  responseId?: number;
  /** H56: a checkbox when the applicant edits (applicationId set), a read-only badge for staff. */
  sharedWithSponsors?: boolean;
  onSharedWithSponsorsChange?: (value: boolean) => void;
  /** H16: photo answers preview these. */
  files?: ProjectImageFile[];
  onExternalLinkClick?: () => void;
  onBlur?: (value: FieldValue) => void;
}) {
  const latestValue = useRef(value);
  latestValue.current = value;
  const onChange = (next: FieldValue) => {
    latestValue.current = next;
    onValueChange(next);
  };
  const onBlur = () => onFieldBlur?.(latestValue.current);
  const { t } = useLocale();
  const label = pickText(field.label, lang);
  const options = (field.options ?? []).map((o) => ({
    value: o.value,
    label: pickText(o.label, lang),
  }));
  const helpText = !hideHelpText && field.help_text ? pickText(field.help_text, lang) : "";
  const customPlaceholder = field.placeholder ? pickText(field.placeholder, lang) : "";
  const id = templateFieldId(field.key, applicationId);
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  const countId = `${id}-count`;
  const limit =
    !disabled && (field.kind === "text" || field.kind === "textarea")
      ? field.validation?.max_length
      : undefined;
  const text = typeof value === "string" ? value : "";
  const tooLong = limit != null && overLimit(text, limit);
  // The count already says what is wrong with a text that is too long.
  const shownError = tooLong ? undefined : error;
  const hasError = Boolean(error) || tooLong;
  const externalUrl = typeof value === "string" ? value.trim() : "";
  const externalUrlHrefValue = externalUrl ? externalUrlHref(externalUrl) : null;
  const isReadOnlyUrl =
    disabled &&
    (field.kind === "text" || field.kind === "textarea") &&
    field.validation?.text_condition === "url" &&
    externalUrlHrefValue !== null;
  const describedBy =
    [helpText && helpId, limit != null && countId, shownError && errorId]
      .filter(Boolean)
      .join(" ") || undefined;

  let control: React.ReactNode;
  switch (field.kind) {
    case "library":
      control = (
        <LibraryPicker
          onBlur={onBlur}
          libraryId={field.library_id}
          value={Array.isArray(value) ? value : []}
          onChange={onChange}
          disabled={disabled}
          id={id}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
          aria-required={field.required || undefined}
        />
      );
      break;
    case "textarea":
      control = isReadOnlyUrl ? (
        <a
          id={id}
          aria-labelledby={`${labelId} ${id}`}
          aria-describedby={describedBy}
          href={externalUrlHrefValue}
          target="_blank"
          rel="noreferrer"
          className="text-primary block break-all text-sm underline underline-offset-4"
          onClick={onExternalLinkClick}
        >
          {externalUrl}
          <NewTabNote />
        </a>
      ) : (
        <Textarea
          id={id}
          name={field.key}
          rows={4}
          placeholder={customPlaceholder || undefined}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
          aria-required={field.required || undefined}
        />
      );
      break;
    case "select": {
      const current = typeof value === "string" ? value : "";
      control = (
        <Select
          value={current}
          onValueChange={(v) => onChange(v === NONE ? "" : v)}
          onOpenChange={(open) => !open && onBlur?.()}
          disabled={disabled}
        >
          <SelectTrigger
            onBlur={(event) => {
              if (event.currentTarget.getAttribute("aria-expanded") !== "true") onBlur();
            }}
            id={id}
            className="w-full"
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            aria-invalid={hasError || undefined}
            aria-required={field.required || undefined}
          >
            <SelectValue placeholder={t("selectPlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            {!field.required && current && <SelectItem value={NONE}>{t("notSet")}</SelectItem>}
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
      break;
    }
    case "multiselect":
      control = (
        <MultiSelect
          options={options}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={(v) => onChange(v)}
          onBlur={onBlur}
          disabled={disabled}
          id={id}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
          aria-required={field.required || undefined}
        />
      );
      break;
    case "checkbox":
      // Consent text needs working links to what it asks the applicant to accept, so bare URLs are
      // linked.
      control = (
        <div className="flex items-center gap-2">
          <Checkbox
            id={id}
            name={field.key}
            checked={value === true}
            onCheckedChange={(c) => onChange(c === true)}
            onBlur={onBlur}
            disabled={disabled}
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            aria-invalid={hasError || undefined}
            aria-required={field.required || undefined}
          />
          <Label id={labelId} htmlFor={id} className="font-normal">
            <span>
              <LinkifiedText text={label} />
              {field.required && <RequiredMark />}
            </span>
          </Label>
        </div>
      );
      break;
    case "date":
      control = (
        <DateTimeInput
          type="date"
          // A native date input goes blank on an ISO datetime.
          id={id}
          name={field.key}
          value={typeof value === "string" ? value.slice(0, 10) : ""}
          onChange={(v) => onChange(v)}
          onBlur={onBlur}
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
          aria-required={field.required || undefined}
        />
      );
      break;
    case "phone":
      control = (
        <PhoneInput
          id={id}
          name={field.key}
          placeholder={customPlaceholder || undefined}
          value={typeof value === "string" ? value : ""}
          onChange={onChange}
          onBlur={onBlur}
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
          aria-required={field.required || undefined}
        />
      );
      break;
    case "birth_year":
      control = (
        <Input
          id={id}
          name={field.key}
          type="number"
          inputMode="numeric"
          min={new Date().getFullYear() - MAXIMUM_BIRTH_AGE}
          max={new Date().getFullYear() - (field.validation?.min_age ?? 0)}
          step={1}
          placeholder={t("birthYearPlaceholder")}
          value={typeof value === "number" ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
          onBlur={onBlur}
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
          aria-required={field.required || undefined}
        />
      );
      break;
    case "number":
      control = (
        <Input
          id={id}
          name={field.key}
          type="number"
          inputMode="numeric"
          placeholder={customPlaceholder || undefined}
          value={typeof value === "number" ? value : ""}
          onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
          onBlur={onBlur}
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
          aria-required={field.required || undefined}
        />
      );
      break;
    case "file": {
      const shareId = `${id}-shared-with-sponsors`;
      control = (
        <div className="space-y-2">
          {applicationId != null || uploadPath ? (
            <FileUploadField
              applicationId={applicationId}
              uploadPath={uploadPath}
              downloadUrl={downloadUrl}
              fileName={files.find((file) => file.objectKey === value)?.fileName}
              responseId={responseId}
              fieldKey={field.key}
              value={typeof value === "string" ? value : ""}
              onChange={(url) => onChange(url)}
              onBlur={onBlur}
              allowedTypes={field.allowed_file_types}
              maxSizeMb={field.max_file_size_mb}
              disabled={disabled}
              id={id}
              aria-label={t("chooseFileForField", { field: label })}
              aria-labelledby={labelId}
              aria-describedby={describedBy}
              aria-invalid={hasError || undefined}
            />
          ) : value ? (
            <FileLink value={downloadUrl ?? String(value)} />
          ) : (
            <EmptyState art="document" inline title={t("noFileUploadedPeriod")} />
          )}
          {field.shareable_with_sponsors &&
            (applicationId != null ? (
              <div className="flex items-center gap-2">
                <Checkbox
                  id={shareId}
                  checked={sharedWithSponsors === true}
                  onCheckedChange={(c) => onSharedWithSponsorsChange?.(c === true)}
                  disabled={disabled}
                />
                <Label htmlFor={shareId} className="font-normal">
                  {t("shareWithSponsorsConsentLabel")}
                </Label>
              </div>
            ) : value ? (
              <p className="type-meta">
                {sharedWithSponsors
                  ? t("shareWithSponsorsStaffYes")
                  : t("shareWithSponsorsStaffNo")}
              </p>
            ) : null)}
        </div>
      );
      break;
    }
    case "images":
      control = (
        <ProjectImagesField
          id={id}
          uploadPath={uploadPath}
          value={Array.isArray(value) ? value : []}
          files={files}
          onChange={(keys) => {
            onChange(keys);
            onBlur?.();
          }}
          disabled={disabled}
          maxSizeMb={field.max_file_size_mb}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
        />
      );
      break;
    case "degree":
      control = (
        <DirectoryPicker
          directory="degrees"
          value={value != null && value !== "" ? String(value) : ""}
          onChange={(v) => onChange(v ? Number(v) : null)}
          onBlur={onBlur}
          disabled={disabled}
          id={id}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
          aria-required={field.required || undefined}
        />
      );
      break;
    case "city":
      control = (
        <CityPicker
          value={
            typeof value === "object" && value !== null && !Array.isArray(value)
              ? {
                  city: typeof value.city === "string" ? value.city : "",
                  province: typeof value.province === "string" ? value.province : "",
                  country: typeof value.country === "string" ? value.country : "",
                }
              : { city: "", province: "", country: "" }
          }
          onChange={onChange}
          onBlur={onBlur}
          disabled={disabled}
          id={id}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
          aria-required={field.required || undefined}
        />
      );
      break;
    case "university":
      // The API stores a university as a numeric id; the picker uses strings.
      control = (
        <DirectoryPicker
          directory="universities"
          onBlur={onBlur}
          value={value != null && value !== "" ? String(value) : ""}
          onChange={(v) => onChange(v ? Number(v) : null)}
          disabled={disabled}
          id={id}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
          aria-required={field.required || undefined}
        />
      );
      break;
    default:
      control = isReadOnlyUrl ? (
        <a
          id={id}
          aria-labelledby={`${labelId} ${id}`}
          aria-describedby={describedBy}
          href={externalUrlHrefValue}
          target="_blank"
          rel="noreferrer"
          className="text-primary block break-all text-sm underline underline-offset-4"
          onClick={onExternalLinkClick}
        >
          {externalUrl}
          <NewTabNote />
        </a>
      ) : (
        <Input
          id={id}
          name={field.key}
          type="text"
          placeholder={customPlaceholder || undefined}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={hasError || undefined}
          aria-required={field.required || undefined}
        />
      );
  }

  return (
    <div data-error-room="" className="space-y-2 pb-3">
      {field.kind !== "checkbox" && (
        <Label id={labelId} htmlFor={id} required={field.required}>
          {label}
        </Label>
      )}
      {control}
      {helpText && (
        <Hint id={helpId}>
          <LinkifiedText text={helpText} />
        </Hint>
      )}
      {limit != null && <CharacterCount id={countId} value={text} max={limit} />}
      {shownError && <FieldError id={errorId}>{shownError}</FieldError>}
    </div>
  );
}
