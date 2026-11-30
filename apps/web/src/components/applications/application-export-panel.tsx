"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { MinusIcon } from "@phosphor-icons/react/dist/csr/Minus";
import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { api, apiDownload, parseExportFailures } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type I18nText, type MessageKey, pickText, useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { toast } from "@/lib/toast";

/** Statuses by where an application is in the funnel; the group order is the funnel order. */
const STATUS_GROUPS = [
  { key: "progress", label: "applicationExportStatusGroupProgress", statuses: ["draft", "review"] },
  {
    key: "internal",
    label: "applicationExportStatusGroupInternal",
    statuses: ["accepted_internal", "rejected_internal", "waitlist_internal"],
  },
  {
    key: "sent",
    label: "applicationExportStatusGroupSent",
    statuses: ["accepted", "rejected", "waitlist"],
  },
  {
    key: "confirmation",
    label: "applicationExportStatusGroupConfirmation",
    statuses: ["confirmed", "declined", "expired"],
  },
] as const satisfies readonly { key: string; label: MessageKey; statuses: readonly string[] }[];

const EXPORT_STATUSES = STATUS_GROUPS.flatMap((group) => group.statuses);

type ExportStatus = (typeof STATUS_GROUPS)[number]["statuses"][number];

/** Mirrors the API's personal-data columns; the API refuses them in a personal-data-free export. */
const PERSONAL_FIELD_IDS = new Set(
  [
    "profile::name",
    "profile::surname",
    "profile::email",
    "profile::dni",
    "profile::food_intolerance_notes",
    "profile::notes",
    "metadata::staff_notes",
  ].map((id) => id),
);
type DocumentScope = "none" | "all" | "shared";

const STATUS_LABEL_KEYS: Record<ExportStatus, MessageKey> = {
  draft: "dataStatusDraft",
  review: "dataStatusReview",
  waitlist_internal: "waitlistUnsentStatus",
  waitlist: "waitlist",
  accepted_internal: "acceptedUnsentStatus",
  rejected_internal: "rejectedUnsentStatus",
  accepted: "dataStatusAccepted",
  rejected: "dataStatusRejected",
  confirmed: "confirmed",
  declined: "declined",
  expired: "dataStatusExpired",
};

interface CatalogField {
  key: string;
  label: I18nText;
  kind?: string;
  shareable_with_sponsors?: boolean;
}

interface CatalogApplication {
  id: number;
  name: string;
  fields: CatalogField[];
}

interface ExportCatalog {
  profile: CatalogField[];
  metadata: CatalogField[];
  applications: CatalogApplication[];
}

interface FieldSelection {
  source: "profile" | "metadata" | "answer";
  key: string;
  application_id?: number;
}

interface FieldOption {
  id: string;
  label: string;
  description: string;
  group: "profile" | "metadata" | "answer";
  selection: FieldSelection;
}

interface FieldGroup {
  key: string;
  label: string;
  options: FieldOption[];
}

interface MissingFileReport {
  total: number;
  items: Array<{ email: string; responseId: number; fieldKey: string }>;
}

function fieldId(selection: FieldSelection): string {
  return `${selection.source}:${selection.application_id ?? ""}:${selection.key}`;
}

function allFieldIds(catalog: ExportCatalog): string[] {
  return [
    ...catalog.profile.map((field) => fieldId({ source: "profile", key: field.key })),
    ...catalog.metadata.map((field) => fieldId({ source: "metadata", key: field.key })),
    ...catalog.applications.flatMap((application) =>
      application.fields.map((field) =>
        fieldId({ source: "answer", application_id: application.id, key: field.key }),
      ),
    ),
  ];
}

export function filterFieldGroupsBySearch(groups: FieldGroup[], search: string): FieldGroup[] {
  const query = normalizeSearchText(search);
  if (!query) return groups;
  return groups.map((group) => ({
    ...group,
    options: group.options.filter((option) =>
      normalizeSearchText(`${group.label} ${option.label} ${option.description}`).includes(query),
    ),
  }));
}

export function ApplicationExportPanel({
  trigger,
  applicationId,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  onCloseAutoFocus,
  onExportingChange,
  responseIds,
}: {
  /** The trigger, or a function of the export state so it can show the spinner while a download is being built. */
  trigger?: ReactNode | ((state: { exporting: boolean }) => ReactNode);
  applicationId?: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCloseAutoFocus?: React.ComponentProps<typeof SidePanelEditor>["onCloseAutoFocus"];
  /** Reports while an export is being built, also after the panel was closed. */
  onExportingChange?: (exporting: boolean) => void;
  /** The responses the person is looking at (selection or filtered list); offered as the default scope. */
  responseIds?: number[];
}) {
  const { language, t } = useLocale();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = controlledOnOpenChange ?? setInternalOpen;
  const [catalog, setCatalog] = useState<ExportCatalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selectedStatuses, setSelectedStatuses] = useState<ExportStatus[]>([...EXPORT_STATUSES]);
  const [selectedFields, setSelectedFields] = useState<string[]>([]);
  const [documents, setDocuments] = useState<DocumentScope>("none");
  const [withoutPersonalData, setWithoutPersonalData] = useState(false);
  const [useList, setUseList] = useState(true);
  const listCount = responseIds?.length ?? 0;
  const byList = listCount > 0 && useList;
  const storageKey = `hackos:application-export:${applicationId ?? "all"}`;
  const [fieldSearch, setFieldSearch] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [exportError, setExportError] = useState<string | null>(null);
  const [missingFiles, setMissingFiles] = useState<MissingFileReport | null>(null);
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    onExportingChange?.(exporting);
  }, [exporting, onExportingChange]);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const next = await api.get<ExportCatalog>("/api/exports/applications/catalog", {
        query: applicationId ? { application_id: applicationId } : undefined,
      });
      setCatalog(next);
      const all = allFieldIds(next);
      // Reopen on the last choice; fields that no longer exist are dropped.
      let remembered: { fields?: string[]; noPii?: boolean; documents?: DocumentScope } | null =
        null;
      try {
        remembered = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      } catch {
        remembered = null;
      }
      const kept = remembered?.fields?.filter((id) => all.includes(id)) ?? [];
      setSelectedFields(kept.length > 0 ? kept : all);
      setWithoutPersonalData(remembered?.noPii === true);
      if (remembered?.documents) setDocuments(remembered.documents);
    } catch (error) {
      const message = apiErrorText(error, t, t("applicationExportCatalogFailed"));
      setCatalogError(message);
      toast.error(message, t("toastExportApplications"));
    } finally {
      setCatalogLoading(false);
    }
  }, [applicationId, storageKey, t]);

  useEffect(() => {
    if (controlledOpen && !catalog && !catalogLoading && !catalogError) void loadCatalog();
  }, [controlledOpen, catalog, catalogLoading, catalogError, loadCatalog]);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next && !catalog && !catalogLoading) void loadCatalog();
    if (!next) {
      setExportError(null);
      setMissingFiles(null);
    }
  };

  const fieldOptions = useMemo<FieldOption[]>(() => {
    if (!catalog) return [];
    const options: FieldOption[] = [];
    for (const field of catalog.profile) {
      const selection = { source: "profile" as const, key: field.key };
      options.push({
        id: fieldId(selection),
        label: pickText(field.label, language),
        description: field.key,
        group: "profile",
        selection,
      });
    }
    for (const field of catalog.metadata) {
      const selection = { source: "metadata" as const, key: field.key };
      options.push({
        id: fieldId(selection),
        label: pickText(field.label, language),
        description: field.key,
        group: "metadata",
        selection,
      });
    }
    for (const application of catalog.applications) {
      for (const field of application.fields) {
        const selection = {
          source: "answer" as const,
          application_id: application.id,
          key: field.key,
        };
        options.push({
          id: fieldId(selection),
          label: pickText(field.label, language),
          description: field.key,
          group: "answer",
          selection,
        });
      }
    }
    return options;
  }, [catalog, language]);

  const fieldGroups = useMemo(
    () => [
      {
        key: "profile" as const,
        label: t("applicationExportProfileFields"),
        options: fieldOptions.filter((option) => option.group === "profile"),
      },
      {
        key: "metadata" as const,
        label: t("applicationExportMetadataFields"),
        options: fieldOptions.filter((option) => option.group === "metadata"),
      },
      ...(catalog?.applications ?? []).map((application) => ({
        key: `application-${application.id}`,
        label: application.name,
        options: fieldOptions.filter(
          (option) => option.selection.application_id === application.id,
        ),
      })),
    ],
    [catalog, fieldOptions, t],
  );

  const filteredGroups = useMemo(
    () => filterFieldGroupsBySearch(fieldGroups, fieldSearch),
    [fieldGroups, fieldSearch],
  );

  const toggleStatus = (status: ExportStatus, checked: boolean) => {
    setSelectedStatuses((current) =>
      checked
        ? current.includes(status)
          ? current
          : [...current, status]
        : current.filter((item) => item !== status),
    );
  };

  const isLocked = (id: string) => withoutPersonalData && PERSONAL_FIELD_IDS.has(id);

  const togglePersonalData = (hide: boolean) => {
    setWithoutPersonalData(hide);
    if (hide) setSelectedFields((current) => current.filter((id) => !PERSONAL_FIELD_IDS.has(id)));
  };

  const toggleField = (id: string, checked: boolean) => {
    setSelectedFields((current) =>
      checked
        ? current.includes(id)
          ? current
          : [...current, id]
        : current.filter((item) => item !== id),
    );
  };

  const handleExport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setExportError(null);
    setMissingFiles(null);
    if (!byList && selectedStatuses.length === 0) {
      setExportError(t("applicationExportNoStatusesSelected"));
      return;
    }
    if (selectedFields.length === 0) {
      setExportError(t("applicationExportNoFieldsSelected"));
      return;
    }
    const selected = fieldOptions.filter((option) => selectedFields.includes(option.id));
    if (selected.length !== selectedFields.length) {
      setExportError(t("applicationExportCatalogFailed"));
      return;
    }

    setExporting(true);
    try {
      const headers = await apiDownload(
        "/api/exports/applications.zip",
        "applications-export.zip",
        {
          method: "POST",
          body: {
            statuses: byList ? EXPORT_STATUSES : selectedStatuses,
            fields: selected.map((option) => option.selection),
            ...(applicationId ? { application_ids: [applicationId] } : {}),
            ...(byList ? { response_ids: responseIds } : {}),
            exclude_personal_data: withoutPersonalData,
            documents,
            language,
          },
        },
      );
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({ fields: selectedFields, noPii: withoutPersonalData, documents }),
        );
      } catch {
        // Remembering the choice is a convenience; storage may be unavailable.
      }
      const report = parseExportFailures<MissingFileReport>(headers);
      setMissingFiles(report);
      toast.success(t("applicationExportDownloaded"), {
        compactTitle: t("toastExportApplications"),
      });
      if (report)
        toast.error(
          t("applicationExportMissingFilesDesc", { count: report.total }),
          t("exportFiles"),
        );
    } catch (error) {
      const message = apiErrorText(error, t, t("applicationExportFailed"));
      setExportError(message);
      toast.error(message, t("toastExportApplications"));
    } finally {
      setExporting(false);
    }
  };

  const defaultTrigger = (
    <Button variant="outline">
      <DownloadSimpleIcon aria-hidden="true" />
      {t("exportApplicationData")}
    </Button>
  );

  return (
    <SidePanelEditor
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      trigger={typeof trigger === "function" ? trigger({ exporting }) : (trigger ?? defaultTrigger)}
      title={t("applicationExportTitle")}
      icon={DownloadSimpleIcon}
      className="sm:max-w-2xl"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            {t("cancel")}
          </Button>
          <SubmitButton
            form="application-export-form"
            pending={exporting}
            disabled={catalogLoading || !catalog}
          >
            <DownloadSimpleIcon aria-hidden="true" />
            {t("export")}
          </SubmitButton>
        </>
      }
    >
      <form id="application-export-form" onSubmit={handleExport} className="space-y-6">
        {catalogLoading && <p className="text-muted-foreground text-sm">{t("loading")}</p>}

        {catalogError && (
          <Alert variant="destructive">
            <AlertTitle>{t("applicationExportCatalogFailed")}</AlertTitle>
            <AlertDescription>{catalogError}</AlertDescription>
          </Alert>
        )}

        {exportError && (
          <Alert variant="destructive">
            <AlertTitle>{t("applicationExportFailed")}</AlertTitle>
            <AlertDescription>{exportError}</AlertDescription>
          </Alert>
        )}

        {missingFiles && (
          <Alert variant="destructive">
            <AlertTitle>{t("applicationExportMissingFiles")}</AlertTitle>
            <AlertDescription>
              <p>{t("applicationExportMissingFilesDesc", { count: missingFiles.total })}</p>
              {missingFiles.items.length > 0 && (
                <ul className="list-disc ps-5">
                  {missingFiles.items.slice(0, 5).map((item) => (
                    <li key={`${item.responseId}-${item.fieldKey}`}>
                      {item.email} · {item.fieldKey}
                    </li>
                  ))}
                </ul>
              )}
            </AlertDescription>
          </Alert>
        )}

        {catalog && (
          <>
            <fieldset className="space-y-3">
              <legend className="type-meta font-medium text-foreground">
                {t("applicationExportScope")}
              </legend>
              {listCount > 0 && (
                <div
                  className="flex gap-2"
                  role="radiogroup"
                  aria-label={t("applicationExportScope")}
                >
                  <Button
                    type="button"
                    size="sm"
                    role="radio"
                    aria-checked={byList}
                    variant={byList ? "secondary" : "outline"}
                    onClick={() => setUseList(true)}
                  >
                    {t("applicationExportScopeList", { count: listCount })}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    role="radio"
                    aria-checked={!byList}
                    variant={byList ? "outline" : "secondary"}
                    onClick={() => setUseList(false)}
                  >
                    {t("applicationExportScopeStatuses")}
                  </Button>
                </div>
              )}
              {!byList && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="text-muted-foreground text-sm"
                      role="status"
                      aria-live="polite"
                    >
                      {t("selectedCount", { count: selectedStatuses.length })}
                    </span>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedStatuses([...EXPORT_STATUSES])}
                      >
                        {t("allStatuses")}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedStatuses([])}
                      >
                        {t("clear")}
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                    {STATUS_GROUPS.map((group) => {
                      const chosen = group.statuses.filter((status) =>
                        selectedStatuses.includes(status),
                      ).length;
                      return (
                        <div key={group.key} className="space-y-1">
                          <label
                            htmlFor={`application-export-status-group-${group.key}`}
                            className="flex min-h-9 items-center gap-2 px-2 text-sm font-medium"
                          >
                            <Checkbox
                              id={`application-export-status-group-${group.key}`}
                              checked={
                                chosen === group.statuses.length
                                  ? true
                                  : chosen > 0
                                    ? "indeterminate"
                                    : false
                              }
                              onCheckedChange={(checked) =>
                                setSelectedStatuses((current) => [
                                  ...current.filter(
                                    (status) =>
                                      !(group.statuses as readonly string[]).includes(status),
                                  ),
                                  ...(checked === true ? group.statuses : []),
                                ])
                              }
                            />
                            {t(group.label)}
                          </label>
                          {group.statuses.map((status) => (
                            <label
                              key={status}
                              htmlFor={`application-export-status-${status}`}
                              className="flex min-h-9 items-center gap-2 rounded-control ps-8 pe-2 py-1.5 text-sm hover:bg-muted/50"
                            >
                              <Checkbox
                                id={`application-export-status-${status}`}
                                checked={selectedStatuses.includes(status)}
                                onCheckedChange={(checked) =>
                                  toggleStatus(status, checked === true)
                                }
                              />
                              <span>{t(STATUS_LABEL_KEYS[status])}</span>
                            </label>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </fieldset>

            <div className="flex items-start gap-3 rounded-control border border-border px-3 py-2.5">
              <Switch
                id="application-export-no-pii"
                checked={withoutPersonalData}
                onCheckedChange={togglePersonalData}
                className="mt-0.5"
              />
              <Label htmlFor="application-export-no-pii" className="flex-col items-start gap-0.5">
                <span className="font-medium">{t("applicationExportWithoutPersonalData")}</span>
                <span className="text-muted-foreground text-sm font-normal text-pretty">
                  {t("applicationExportWithoutPersonalDataDesc")}
                </span>
              </Label>
            </div>

            <fieldset className="space-y-3">
              <legend className="type-meta font-medium text-foreground">
                {t("applicationExportFields")}
              </legend>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground text-sm" role="status" aria-live="polite">
                  {t("applicationExportFieldsSelected", { count: selectedFields.length })}
                </span>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setSelectedFields(
                        fieldOptions.map((option) => option.id).filter((id) => !isLocked(id)),
                      )
                    }
                  >
                    {t("selectAll")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedFields([])}
                  >
                    {t("clear")}
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="application-export-field-search">
                  {t("applicationExportFieldSearch")}
                </Label>
                <Input
                  id="application-export-field-search"
                  value={fieldSearch}
                  onChange={(event) => setFieldSearch(event.target.value)}
                  placeholder={t("applicationExportFieldSearch")}
                />
              </div>
              <div className="divide-y divide-border" data-export-fields>
                {filteredGroups.every((group) => group.options.length === 0) ? (
                  <p className="text-muted-foreground py-3 text-sm">
                    {t("applicationExportNoMatchingFields")}
                  </p>
                ) : (
                  filteredGroups.map((group) => {
                    if (group.options.length === 0) return null;
                    const selectedCount = group.options.filter((option) =>
                      selectedFields.includes(option.id),
                    ).length;
                    const expanded = fieldSearch.trim().length > 0 || expandedGroups.has(group.key);
                    const groupId = `application-export-group-${group.key}`;
                    return (
                      <div key={group.key} className="py-2">
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={`${groupId}-select`}
                            className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-control px-2 hover:bg-muted/50"
                          >
                            <span className="relative flex shrink-0 items-center justify-center">
                              <Checkbox
                                id={`${groupId}-select`}
                                checked={
                                  selectedCount === group.options.length
                                    ? true
                                    : selectedCount > 0
                                      ? "indeterminate"
                                      : false
                                }
                                className="[&[data-state=indeterminate]_svg]:invisible data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground"
                                onCheckedChange={(checked) => {
                                  const ids = new Set(
                                    group.options
                                      .map((option) => option.id)
                                      .filter((id) => !isLocked(id)),
                                  );
                                  setSelectedFields((current) =>
                                    checked === true
                                      ? [...new Set([...current, ...ids])]
                                      : current.filter((id) => !ids.has(id)),
                                  );
                                }}
                              />
                              {selectedCount > 0 && selectedCount < group.options.length && (
                                <MinusIcon
                                  aria-hidden="true"
                                  className="pointer-events-none absolute size-3.5 text-primary-foreground"
                                />
                              )}
                            </span>
                            <span className="min-w-0 break-words text-sm font-medium">
                              {group.label}
                            </span>
                            <span className="ms-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                              {selectedCount}/{group.options.length}
                            </span>
                          </label>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="min-h-11 shrink-0"
                            aria-expanded={expanded}
                            aria-controls={groupId}
                            aria-label={`${t("applicationExportChooseFields")}: ${group.label}`}
                            disabled={fieldSearch.trim().length > 0}
                            onClick={(event) => {
                              const button = event.currentTarget;
                              const scrollContainer = button.closest("form")?.parentElement;
                              const top = button.getBoundingClientRect().top;
                              setExpandedGroups((current) => {
                                const next = new Set(current);
                                if (expanded) next.delete(group.key);
                                else next.add(group.key);
                                return next;
                              });
                              requestAnimationFrame(() => {
                                if (scrollContainer)
                                  scrollContainer.scrollTop +=
                                    button.getBoundingClientRect().top - top;
                              });
                            }}
                          >
                            {t("applicationExportChooseFields")}
                            <CaretDownIcon
                              aria-hidden="true"
                              className={expanded ? "rotate-180" : ""}
                            />
                          </Button>
                        </div>
                        <div id={groupId} hidden={!expanded} className="ps-6 pb-2">
                          {group.options.map((option) => (
                            <label
                              key={option.id}
                              htmlFor={`application-export-field-${encodeURIComponent(option.id)}`}
                              className="flex min-h-10 cursor-pointer items-start gap-3 rounded-control px-2 py-2 hover:bg-muted/50"
                            >
                              <Checkbox
                                id={`application-export-field-${encodeURIComponent(option.id)}`}
                                checked={selectedFields.includes(option.id)}
                                disabled={isLocked(option.id)}
                                onCheckedChange={(checked) =>
                                  toggleField(option.id, checked === true)
                                }
                              />
                              <span className="min-w-0">
                                <span className="block break-words text-sm">{option.label}</span>
                                <span className="text-muted-foreground block break-all text-xs">
                                  {option.description}
                                </span>
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="type-meta font-medium text-foreground">
                {t("applicationExportFiles")}
              </legend>
              <div className="space-y-2">
                {(
                  [
                    ["none", "applicationExportFilesNone", "applicationExportFilesNoneDesc"],
                    ["all", "applicationExportFilesAll", "applicationExportFilesAllDesc"],
                    ["shared", "applicationExportFilesShared", "applicationExportFilesSharedDesc"],
                  ] as const
                ).map(([value, labelKey, descriptionKey]) => (
                  <label
                    key={value}
                    className="flex items-start gap-3 rounded-control border border-border px-3 py-2.5 hover:bg-muted/50"
                  >
                    <input
                      type="radio"
                      name="application-export-documents"
                      value={value}
                      checked={documents === value}
                      onChange={() => setDocuments(value)}
                      className="mt-1 size-4 shrink-0 accent-primary focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span className="min-w-0">
                      <span className="block font-medium">{t(labelKey)}</span>
                      <span className="text-muted-foreground block text-sm text-pretty">
                        {t(descriptionKey)}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {catalog.applications.length === 0 && (
              <p className="text-muted-foreground text-sm">
                {t("applicationExportNoApplications")}
              </p>
            )}
          </>
        )}
      </form>
    </SidePanelEditor>
  );
}
