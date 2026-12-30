"use client";

import { CertificateIcon } from "@phosphor-icons/react/dist/csr/Certificate";
import { useState } from "react";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { ContextualError } from "@/components/common/contextual-error";
import { type Column, DataTable } from "@/components/common/data-table";
import { editableTableControlProps } from "@/components/common/editable-table-grid";
import { ChoiceRow, FieldRow, Row, RowGroup } from "@/components/common/form-rows";
import { MobileRow } from "@/components/common/mobile-row";
import { MultiSelect } from "@/components/common/multi-select";
import { SegmentedControl } from "@/components/common/segmented-control";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { TranslateButton } from "@/components/common/translation-review";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useServerResource } from "@/hooks/use-server-resource";
import { useTextEdits } from "@/hooks/use-text-edits";
import { apiErrorText } from "@/lib/api-error-text";
import {
  type CertificateType,
  type CertificateTypeInput,
  certificateTypesApi,
} from "@/lib/certificates";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { LANGS, type MessageKey, useLocale } from "@/lib/i18n";
import { applyReviewedTexts, reviewTextsOf } from "@/lib/translations";
import type { Language } from "@/lib/types";
import { useOverlayPresence } from "@/lib/use-overlay-presence";

const GRID = "certificate-type";
const BODY_MAX = 12_000;
const FORM_ID = "certificate-type-form";

const blank = () => ({ es: "", gl: "", en: "" });
const newDefinition = (): CertificateTypeInput => ({
  name: blank(),
  title: blank(),
  body: blank(),
  enabled: true,
  attendancePolicy: false,
  selfService: false,
  audienceRoleIds: null,
  allowGuests: false,
  identityPolicy: "optional",
  requiresActivity: false,
  requiresEventEnd: false,
  demoRequirement: "none",
  demoChallengeId: null,
  exemptRoleIds: null,
});
const FIELDS: [string, MessageKey][] = [
  ["recipient", "certificateFieldRecipient"],
  ["event", "certificateFieldEvent"],
  ["issuer", "certificateIssuerName"],
  ["activity", "certificateTalkActivity"],
  ["hours", "certificateCertifiedHours"],
  ["dates", "certificateFieldDates"],
  ["venue", "certificateFieldVenue"],
];

/** #1083 */
export function CertificateTypesManager({
  creating,
  onCreatingEnd,
}: {
  /** The page header owns the create action. */
  creating: boolean;
  onCreatingEnd: () => void;
}) {
  const { t, language } = useLocale();
  const catalog = useServerResource(["certificate-types"], certificateTypesApi.list);
  const [editing, setEditing] = useState<CertificateType | undefined>(undefined);
  const {
    open: editorOpen,
    value: editor,
    key: editorKey,
  } = useOverlayPresence(creating ? { original: null } : editing ? { original: editing } : null);
  const close = () => {
    setEditing(undefined);
    onCreatingEnd();
  };
  const recipientsOf = (type: CertificateType) => {
    if (type.legacyVariant === "accepted_spot") return t("certificateAllEventAccess");
    if (type.audienceRoleIds == null) return t("certificateAllAccounts");
    return (
      type.audienceRoleIds
        .map((id) => catalog.data?.roles.find((r) => r.id === id)?.name)
        .filter(Boolean)
        .join(", ") || t("certificateNoRecipientRoles")
    );
  };
  const statusOf = (type: CertificateType) =>
    type.enabled ? null : <StatusBadge>{t("certificateTypeDisabled")}</StatusBadge>;
  const editButton = (type: CertificateType) => (
    <Button
      variant="ghost"
      size="xs"
      onClick={() => setEditing(type)}
      {...editableTableControlProps(GRID)}
    >
      {t("edit")}
      <span className="sr-only"> {type.name[language]}</span>
    </Button>
  );
  const columns: Column<CertificateType>[] = [
    {
      id: "name",
      header: t("certificateType"),
      className: "type-row-title",
      sortValue: (type) => type.name[language].toLowerCase(),
      cell: (type) => type.name[language],
    },
    {
      id: "recipients",
      header: t("certificateRecipients"),
      className: "whitespace-normal",
      cell: recipientsOf,
    },
    // A column with nothing but blanks would read as missing data.
    ...(catalog.data?.items.some((type) => !type.enabled)
      ? [{ id: "status", header: t("statusColumn"), width: "w-36", cell: statusOf }]
      : []),
  ];
  return (
    <>
      {/* H24 */}
      <div className="grid content-start gap-2">
        <DataTable
          label={t("certificateTypes")}
          empty={{ title: t("noCertificateTypesTitle"), art: "diploma" }}
          grid={GRID}
          columns={columns}
          data={catalog.data?.items ?? []}
          getRowId={(type) => String(type.id)}
          loading={catalog.loading}
          error={
            catalog.error
              ? {
                  title: t("couldNotLoadCertificates"),
                  cause: catalog.error,
                  onRetry: catalog.reload,
                }
              : undefined
          }
          onRowClick={(type) => setEditing(type)}
          renderMobileRow={(type) => (
            <MobileRow
              title={type.name[language]}
              name={type.name[language]}
              control={editButton(type)}
            >
              <span>{recipientsOf(type)}</span>
              {statusOf(type)}
            </MobileRow>
          )}
        />
      </div>
      {editor && (
        <DefinitionEditor
          key={editorKey}
          open={editorOpen}
          onClose={close}
          original={editor.original}
          roles={catalog.data?.roles ?? []}
          challenges={catalog.data?.challenges ?? []}
          onSaved={() => {
            void catalog.reload();
            close();
          }}
        />
      )}
    </>
  );
}
function DefinitionEditor({
  open,
  onClose,
  original,
  roles,
  challenges,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  original: CertificateType | null;
  roles: { id: number; name: string }[];
  challenges: { id: number; title: string; mandatory: boolean }[];
  onSaved: () => void;
}) {
  const { t, language } = useLocale();
  const [draft, setDraft] = useState<CertificateTypeInput>(
    original ? { ...original } : newDefinition(),
  );
  const acceptedSpot = original?.legacyVariant === "accepted_spot";
  const [locale, setLocale] = useState<Language>(language);
  const edits = useTextEdits();
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [pending, setPending] = useState(false);
  function writeText(field: "name" | "title" | "body", text: string) {
    const current = draft[field] ?? blank();
    edits.mark(field, locale, current[locale], text);
    patch({ [field]: { ...current, [locale]: text } });
  }
  function patch(value: Partial<CertificateTypeInput>) {
    setDraft((d) => ({ ...d, ...value }));
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitted(true);
    for (const lang of LANGS)
      if (
        !draft.name[lang].trim() ||
        !draft.title[lang].trim() ||
        (draft.body && (!draft.body[lang].trim() || overLimit(draft.body[lang], BODY_MAX)))
      ) {
        setLocale(lang);
        focusFirstInvalid(document.getElementById(FORM_ID));
        return;
      }
    setPending(true);
    try {
      const {
        name,
        title,
        body,
        enabled,
        attendancePolicy,
        selfService,
        audienceRoleIds,
        allowGuests,
        identityPolicy,
        requiresActivity,
        requiresEventEnd,
        demoRequirement,
        demoChallengeId,
        exemptRoleIds,
      } = draft;
      const definition = {
        name,
        title,
        body,
        enabled,
        attendancePolicy,
        selfService,
        audienceRoleIds,
        allowGuests,
        identityPolicy,
        requiresActivity,
        requiresEventEnd,
        demoRequirement,
        demoChallengeId: demoRequirement === "challenge" ? demoChallengeId : null,
        exemptRoleIds: exemptRoleIds?.length ? exemptRoleIds : null,
      };
      if (original) await certificateTypesApi.update(original.id, original.revision, definition);
      else await certificateTypesApi.create(definition);
      onSaved();
    } catch (err) {
      setError(apiErrorText(err, t, t("couldNotSaveEventSettings")));
    } finally {
      setPending(false);
    }
  }
  const missing = (field: "name" | "title" | "body") =>
    submitted && draft[field] !== null && !draft[field][locale].trim();
  const problem = (field: "name" | "title" | "body") => ({
    "aria-invalid": missing(field),
    "aria-describedby": missing(field) ? `type-${field}-error` : undefined,
  });
  const problemText = (field: "name" | "title" | "body") =>
    missing(field) && (
      <FieldError id={`type-${field}-error`}>{t("allLanguagesRequired")}</FieldError>
    );
  const toggle = (
    key:
      | "enabled"
      | "attendancePolicy"
      | "selfService"
      | "allowGuests"
      | "requiresActivity"
      | "requiresEventEnd",
    label: MessageKey,
  ) => (
    <ChoiceRow
      type="checkbox"
      id={`type-${key}`}
      label={t(label)}
      checked={draft[key]}
      disabled={
        (acceptedSpot && key !== "enabled") || (key === "selfService" && draft.requiresActivity)
      }
      onChange={({ target }) =>
        patch({
          [key]: target.checked,
          ...(key === "requiresActivity" && target.checked ? { selfService: false } : {}),
        })
      }
    />
  );
  return (
    <SidePanelEditor
      icon={CertificateIcon}
      open={open}
      pending={pending}
      onOpenChange={(next) => !next && onClose()}
      title={t(original ? "certificateEditType" : "certificateCreateType")}
      size="wide"
      footer={
        <SubmitButton form={FORM_ID} pending={pending}>
          {t(original ? "saveChanges" : "certificateCreateType")}
        </SubmitButton>
      }
    >
      <form
        id={FORM_ID}
        noValidate
        onSubmit={(event) => void save(event)}
        className="space-y-(--space-within-section)"
      >
        {error && <ContextualError message={error} />}
        <fieldset disabled={pending} className="grid min-w-0 gap-(--space-within-section)">
          <h3 className="type-subheading text-muted-foreground">{t("certificateEditorWording")}</h3>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl
              label={t("language")}
              value={locale}
              onValueChange={setLocale}
              items={LANGS.map((lang) => ({ value: lang, label: lang.toUpperCase() }))}
            />
            <TranslateButton
              texts={reviewTextsOf({ name: draft.name, title: draft.title, body: draft.body }, t)}
              edits={edits}
              onApply={(approved) =>
                setDraft((current) => ({
                  ...current,
                  ...applyReviewedTexts(
                    { name: current.name, title: current.title, body: current.body },
                    approved,
                  ),
                }))
              }
            />
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor="type-name" required>
              {t("certificateTypeName")}
            </Label>
            <Input
              id="type-name"
              value={draft.name[locale]}
              onChange={(e) => writeText("name", e.target.value)}
              maxLength={500}
              required
              {...problem("name")}
            />
            {problemText("name")}
          </div>
          <div className="grid content-start gap-2">
            <Label htmlFor="type-title" required>
              {t("certificateDocumentTitle")}
            </Label>
            <Input
              id="type-title"
              value={draft.title[locale]}
              onChange={(e) => writeText("title", e.target.value)}
              maxLength={500}
              required
              {...problem("title")}
            />
            {problemText("title")}
          </div>
          {original?.legacyVariant && !acceptedSpot && (
            <div className="flex items-center gap-2">
              <Checkbox
                id="type-custom-text"
                checked={draft.body !== null}
                onCheckedChange={(value) => patch({ body: value === true ? blank() : null })}
              />
              <Label htmlFor="type-custom-text">{t("certificateCustomWording")}</Label>
            </div>
          )}
          {draft.body && (
            <div className="grid content-start gap-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="type-body" required>
                  {t("certificateDocumentText")}
                </Label>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline">
                      {t("certificateInsertField")}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    {FIELDS.map(([field, label]) => (
                      <DropdownMenuItem
                        key={field}
                        onSelect={() =>
                          writeText("body", `${draft.body?.[locale] ?? ""}{${field}}`)
                        }
                      >
                        {t(label)}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <Textarea
                id="type-body"
                value={draft.body[locale]}
                onChange={(e) => writeText("body", e.target.value)}
                rows={6}
                required
                {...problem("body")}
                aria-invalid={missing("body") || overLimit(draft.body[locale], BODY_MAX)}
                aria-describedby={`type-body-count${missing("body") ? " type-body-error" : ""}`}
              />
              <CharacterCount id="type-body-count" value={draft.body[locale]} max={BODY_MAX} />
              {problemText("body")}
            </div>
          )}
          <RowGroup title={t("certificateEditorRecipients")}>
            {toggle("enabled", "certificateTypeEnabled")}
            {toggle("selfService", "certificateSelfService")}
            {toggle("allowGuests", "certificateAllowGuests")}
            {acceptedSpot ? (
              <Row>
                <span className="text-sm">{t("certificateAllEventAccess")}</span>
              </Row>
            ) : (
              <ChoiceRow
                type="checkbox"
                id="type-all-accounts"
                label={t("certificateAllAccounts")}
                checked={draft.audienceRoleIds === null}
                onChange={({ target }) => patch({ audienceRoleIds: target.checked ? null : [] })}
              />
            )}
            {draft.audienceRoleIds !== null && (
              <FieldRow id="type-role-ids" label={t("certificateRecipientRoles")}>
                <MultiSelect
                  id="type-role-ids"
                  options={roles.map((r) => ({ value: String(r.id), label: r.name }))}
                  value={draft.audienceRoleIds.map(String)}
                  onChange={(ids) => patch({ audienceRoleIds: ids.map(Number) })}
                />
              </FieldRow>
            )}
          </RowGroup>
          <RowGroup title={t("certificateEditorRules")}>
            {toggle("attendancePolicy", "certificateUseAttendancePolicy")}
            {toggle("requiresActivity", "certificateRequiresTalk")}
            {toggle("requiresEventEnd", "certificateRequiresEventEnd")}
            <SelectRow
              id="type-demo-requirement"
              label={t("certificateDemoRequirement")}
              value={draft.demoRequirement}
              disabled={acceptedSpot}
              onChange={(v) =>
                patch({
                  demoRequirement: v as CertificateTypeInput["demoRequirement"],
                  demoChallengeId: v === "challenge" ? (challenges[0]?.id ?? null) : null,
                })
              }
              options={[
                ["none", t("certificateDemoNone")],
                ["any", t("certificateDemoAny")],
                ["mandatory", t("certificateDemoMandatory")],
                ["challenge", t("certificateDemoChallenge")],
              ]}
            />
            {draft.demoRequirement === "challenge" && (
              <SelectRow
                id="type-demo-challenge"
                label={t("certificateDemoChallenge")}
                value={draft.demoChallengeId == null ? "" : String(draft.demoChallengeId)}
                onChange={(v) => patch({ demoChallengeId: Number(v) })}
                options={challenges.map((challenge) => [String(challenge.id), challenge.title])}
              />
            )}
            {!acceptedSpot && (
              <FieldRow id="type-exempt-roles" label={t("certificateExemptRoles")}>
                <MultiSelect
                  id="type-exempt-roles"
                  options={roles.map((r) => ({ value: String(r.id), label: r.name }))}
                  value={(draft.exemptRoleIds ?? []).map(String)}
                  onChange={(ids) => patch({ exemptRoleIds: ids.map(Number) })}
                />
              </FieldRow>
            )}
            <SelectRow
              id="type-identity-policy"
              label={t("certificateIdentificationPolicy")}
              value={draft.identityPolicy}
              onChange={(v) =>
                patch({ identityPolicy: v as CertificateTypeInput["identityPolicy"] })
              }
              options={[
                ["none", t("certificateNameOnly")],
                ["optional", t("certificateIdOptional")],
                ["required", t("certificateIdRequired")],
              ]}
            />
          </RowGroup>
        </fieldset>
      </form>
    </SidePanelEditor>
  );
}

function SelectRow({
  id,
  label,
  value,
  disabled,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  options: readonly (readonly [value: string, label: string])[];
}) {
  return (
    <FieldRow id={id} label={label}>
      <Select bare value={value} disabled={disabled} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([option, text]) => (
            <SelectItem key={option} value={option}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FieldRow>
  );
}
