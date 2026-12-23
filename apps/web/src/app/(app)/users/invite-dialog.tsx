"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { LinkIcon } from "@phosphor-icons/react/dist/csr/Link";
import { UserPlusIcon } from "@phosphor-icons/react/dist/csr/UserPlus";
import { useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { DateTimeInput } from "@/components/common/datetime-input";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { MultiSelect } from "@/components/common/multi-select";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioOption } from "@/components/ui/radio-group";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { fromDatetimeLocal } from "@/lib/datetime";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { useLocale } from "@/lib/i18n";
import { PERMISSIONS_RESOURCES } from "@/lib/permissions-resources";
import { rolesApi } from "@/lib/roles-api";
import type { EnterpriseSummary, Invite, InviteKind, UserInviteLink } from "@/lib/types";

type Method = "email" | "link";
type Uses = "unlimited" | "limited";
type Expiration = "week" | "custom" | "never";
type InviteField = "email" | "enterprise" | "roles" | "uses" | "expiration";

function OptionLoadError({
  id,
  message,
  onRetry,
}: {
  id: string;
  message: string;
  /** Omitted for a failure retrying cannot fix (R038). */
  onRetry?: () => Promise<unknown>;
}) {
  return (
    <div id={id}>
      <ContextualError message={message} onRetry={onRetry} />
    </div>
  );
}

export function InviteUserDialog({
  onChanged,
  sponsorOnly = false,
}: {
  onChanged?: (method: Method) => void;
  /** Sponsor managers without invites:manage create sponsor links only (#929). */
  sponsorOnly?: boolean;
}) {
  const { t } = useLocale();
  const copy = useCopyToClipboard();
  const [open, setOpen] = useState(false);
  const initialMethod: Method = sponsorOnly ? "link" : "email";
  const [method, setMethod] = useState<Method>(initialMethod);
  const [email, setEmail] = useState("");
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [enterpriseId, setEnterpriseId] = useState("");
  const [applicationAccess, setApplicationAccess] = useState(false);
  const [applicationId, setApplicationId] = useState("");
  const [uses, setUses] = useState<Uses>("unlimited");
  const [maxUses, setMaxUses] = useState("10");
  const [expiration, setExpiration] = useState<Expiration>("week");
  const [customExpiresAt, setCustomExpiresAt] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ email?: string; url?: string; summary: string } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ field: InviteField; message: string } | null>(null);
  const refuse = (field: InviteField, message: string) => {
    setProblem({ field, message });
    focusFirstInvalid(body.current);
  };
  const problemProps = (field: InviteField) =>
    problem?.field === field
      ? { "aria-invalid": true as const, "aria-describedby": `invite-${field}-error` }
      : {};
  const problemText = (field: InviteField) =>
    problem?.field === field && (
      <FieldError id={`invite-${field}-error`}>{problem.message}</FieldError>
    );
  const body = useRef<HTMLDivElement>(null);
  const edited =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setProblem(null);
      set(value);
    };

  const roleOptions = useServerResource(
    PERMISSIONS_RESOURCES.roles,
    (signal) => rolesApi.list(signal),
    { enabled: open && !sponsorOnly },
  );
  const roles = (roleOptions.data ?? []).filter(
    (role) => !role.isProtected && role.name.toLowerCase() !== "sponsor",
  );
  const { loading: rolesLoading, error: roleError, reload: loadRoles } = roleOptions;
  const rolesError = roleError ? apiErrorText(roleError, t, t("couldNotLoadRoles")) : null;
  const enterpriseOptions = useServerResource(
    ["invites", "enterprise-options"],
    (signal) =>
      api.get<{ enterprises: EnterpriseSummary[] }>("/api/invites/enterprise-options", { signal }),
    { enabled: open },
  );
  const {
    loading: enterprisesLoading,
    error: enterpriseError,
    reload: loadEnterprises,
  } = enterpriseOptions;
  const enterprises = enterpriseOptions.data?.enterprises ?? [];
  const enterprisesError = enterpriseError
    ? apiErrorText(enterpriseError, t, t("couldNotLoadEnterprises"))
    : null;

  const formOptions = useServerResource(
    ["invites", "application-options"],
    (signal) =>
      api.get<{ applications: Array<{ id: number; name: string }> }>(
        "/api/invites/application-options",
        { signal },
      ),
    { enabled: open && !sponsorOnly },
  );
  const { loading: formsLoading, error: formError, reload: loadForms } = formOptions;
  const forms = formOptions.data?.applications ?? [];
  const formsError = formError
    ? apiErrorText(formError, t, t("couldNotLoadApplicationForms"))
    : null;

  useLiveReload(
    domainScope(SSE_TOPICS.APPLICATIONS),
    [EVENTS.DOMAIN_CHANGED],
    formOptions.refresh,
    {
      enabled: open && !sponsorOnly,
    },
  );
  useLiveReload(
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    enterpriseOptions.refresh,
    {
      enabled: open,
    },
  );
  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], roleOptions.refresh, {
    enabled: open && !sponsorOnly,
  });

  function reset() {
    setMethod(initialMethod);
    setEmail("");
    setRoleIds([]);
    setEnterpriseId("");
    setApplicationAccess(false);
    setApplicationId("");
    setUses("unlimited");
    setMaxUses("10");
    setExpiration("week");
    setCustomExpiresAt("");
    setResult(null);
    setError(null);
    setProblem(null);
  }

  const rolesRequired = method === "link" && !enterpriseId && !applicationId;

  async function submit() {
    setError(null);
    setProblem(null);
    if (method === "email" && !email.trim()) return refuse("email", t("emailRequired"));
    if (sponsorOnly && !enterpriseId) return refuse("enterprise", t("companyRequired"));
    const participant = method === "email" ? applicationAccess : applicationId !== "";
    const kind: InviteKind = enterpriseId ? "sponsor" : participant ? "participant" : "staff";
    if (method === "link" && kind === "staff" && roleIds.length === 0)
      return refuse("roles", t("staffLinkGroupsRequired"));
    const limitedUses = Number(maxUses);
    if (
      method === "link" &&
      uses === "limited" &&
      (!Number.isInteger(limitedUses) || limitedUses < 1)
    )
      return refuse("uses", t("enterAtLeastOneUse"));
    const customMinutes = customExpiresAt
      ? Math.ceil((Date.parse(fromDatetimeLocal(customExpiresAt) ?? "") - Date.now()) / 60_000)
      : 0;
    if (method === "link" && expiration === "custom" && customMinutes < 1)
      return refuse("expiration", t("selectExpirationDate"));
    setPending(true);
    try {
      if (method === "email") {
        const invite = await api.post<Invite>("/api/invites", {
          email: email.trim().toLowerCase(),
          kind,
          ...(kind === "sponsor" ? { enterpriseId: Number(enterpriseId) } : {}),
          roleIds: roleIds.map(Number),
        });
        setResult({ email: invite.email, summary: invite.email });
      } else {
        const link = await api.post<UserInviteLink>("/api/invites/user-links", {
          kind,
          ...(kind === "sponsor" ? { enterpriseId: Number(enterpriseId) } : {}),
          ...(kind === "participant" ? { applicationId: Number(applicationId) } : {}),
          roleIds: roleIds.map(Number),
          maxRedeems: uses === "limited" ? limitedUses : null,
          expiresInMinutes:
            expiration === "never" ? null : expiration === "week" ? 10_080 : customMinutes,
        });
        const selectedEnterprise = enterprises.find(
          (enterprise) => String(enterprise.id) === enterpriseId,
        )?.name;
        setResult({
          url: link.url,
          summary: [
            selectedEnterprise,
            uses === "limited"
              ? t("redeemedCountLabel", { used: 0, maximum: limitedUses })
              : t("unlimitedRedeems"),
            expiration === "never" ? t("linkNeverExpires") : t("sevenDays"),
          ]
            .filter(Boolean)
            .join(", "),
        });
      }
      onChanged?.(method);
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotCreateInvite")));
    } finally {
      setPending(false);
    }
  }

  const fieldClass = "space-y-2";
  return (
    <SidePanelEditor
      open={open}
      pending={pending}
      dirty={result ? false : undefined}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
      trigger={
        <Button>
          <UserPlusIcon aria-hidden="true" />
          {t("inviteUser")}
        </Button>
      }
      className="w-[min(40rem,calc(100vw-1rem))] sm:w-[min(40rem,calc(100vw-2rem))]"
      icon={method === "email" ? EnvelopeSimpleIcon : LinkIcon}
      title={method === "email" ? t("inviteUser") : t("createLink")}
      footer={
        result ? (
          <div className="flex gap-2">
            <Button variant="outline" onClick={reset}>
              {t(method === "email" ? "inviteAnotherUser" : "createAnotherLink")}
            </Button>
            <Button onClick={() => setOpen(false)}>{t("close")}</Button>
          </div>
        ) : (
          <SubmitButton pending={pending} onClick={submit}>
            {t(method === "email" ? "inviteUser" : "createLink")}
          </SubmitButton>
        )
      }
    >
      {result ? (
        <div className="space-y-4">
          <h2 className="type-section-title">
            {result.url ? t("inviteLinkCreated") : t("invitationSent")}
          </h2>
          {result.email && <p className="font-medium">{result.email}</p>}
          {result.url && (
            <>
              <div className="flex gap-2">
                <Input
                  aria-label={t("inviteLink")}
                  value={result.url}
                  readOnly
                  className="font-mono text-xs"
                />
                <Button variant="outline" onClick={() => void copy(result.url as string)}>
                  <CopyIcon className="size-4" aria-hidden="true" /> {t("copyInviteLink")}
                </Button>
              </div>
              <p className="text-muted-foreground text-sm">{result.summary}</p>
            </>
          )}
        </div>
      ) : (
        <div ref={body} className="space-y-(--page-section-gap)">
          {!sponsorOnly && (
            <fieldset className="grid min-w-0 grid-cols-2 gap-2" aria-label={t("inviteUser")}>
              <Button
                type="button"
                variant="outline"
                aria-pressed={method === "email"}
                onClick={() => setMethod("email")}
              >
                <EnvelopeSimpleIcon className="size-4" aria-hidden="true" /> {t("emailInvitation")}
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-pressed={method === "link"}
                onClick={() => setMethod("link")}
              >
                <LinkIcon className="size-4" aria-hidden="true" /> {t("inviteLink")}
              </Button>
            </fieldset>
          )}
          {method === "email" && (
            <div className={fieldClass}>
              <Label htmlFor="invite-email" required>
                {t("email")}
              </Label>
              <Input
                id="invite-email"
                type="email"
                value={email}
                placeholder={t("emailPlaceholder")}
                aria-required
                {...problemProps("email")}
                onChange={(event) => edited(setEmail)(event.target.value)}
              />
              {problemText("email")}
            </div>
          )}
          <section className="space-y-4">
            <h2 className="type-section-title">{t("access")}</h2>
            {!sponsorOnly && (
              <div className={fieldClass}>
                <Label htmlFor="invite-roles" required={rolesRequired}>
                  {t("rolesTitle")}
                </Label>
                <MultiSelect
                  id="invite-roles"
                  options={roles.map((role) => ({ value: String(role.id), label: role.name }))}
                  value={roleIds}
                  onChange={edited(setRoleIds)}
                  aria-required={rolesRequired || undefined}
                  disabled={rolesLoading || rolesError !== null}
                  aria-describedby={rolesError ? "invite-roles-load-error" : undefined}
                  {...problemProps("roles")}
                  placeholder={t("selectRolesPlaceholder")}
                  searchPlaceholder={t("searchRolesPlaceholder")}
                  emptyText={t("noRolesYet")}
                />
                {problemText("roles")}
                {rolesError && (
                  <OptionLoadError
                    id="invite-roles-load-error"
                    message={rolesError}
                    onRetry={canRetry(roleError) ? () => loadRoles() : undefined}
                  />
                )}
              </div>
            )}
            <div className={fieldClass}>
              <Label htmlFor="invite-enterprise" required={sponsorOnly}>
                {t("enterpriseLabel")}
              </Label>
              <EntityCombobox
                id="invite-enterprise"
                options={enterprises}
                value={enterpriseId}
                onChange={edited(setEnterpriseId)}
                aria-required={sponsorOnly || undefined}
                getId={(enterprise) => enterprise.id}
                getLabel={(enterprise) => enterprise.name}
                disabled={enterprisesLoading || enterprisesError !== null}
                aria-describedby={enterprisesError ? "invite-enterprises-error" : undefined}
                {...problemProps("enterprise")}
                placeholder={t("selectEnterprisePlaceholder")}
              />
              {problemText("enterprise")}
              {enterpriseId && <p className="type-meta">{t("sponsorRoleAutomatic")}</p>}
              {enterprisesError && (
                <OptionLoadError
                  id="invite-enterprises-error"
                  message={enterprisesError}
                  onRetry={canRetry(enterpriseError) ? () => loadEnterprises() : undefined}
                />
              )}
            </div>
            {!sponsorOnly && method === "email" && (
              <div className="space-y-3">
                <h3 className="type-label">{t("applicationAccess")}</h3>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="invite-application-access"
                    checked={applicationAccess}
                    disabled={Boolean(enterpriseId)}
                    onCheckedChange={(checked) => setApplicationAccess(checked === true)}
                  />
                  <Label htmlFor="invite-application-access">{t("allowClosedFormsLabel")}</Label>
                </div>
              </div>
            )}
            {!sponsorOnly && method === "link" && (
              <div className={fieldClass}>
                <Label htmlFor="invite-form">{t("lateFormLabel")}</Label>
                <EntityCombobox
                  id="invite-form"
                  options={[{ id: "", name: t("lateFormPlaceholder") }, ...forms]}
                  value={enterpriseId ? "" : applicationId}
                  onChange={(value) => setApplicationId(value)}
                  getId={(form) => form.id}
                  getLabel={(form) => form.name}
                  disabled={Boolean(enterpriseId) || formsLoading || formsError !== null}
                  aria-describedby={formsError ? "invite-forms-error" : undefined}
                  placeholder={t("lateFormPlaceholder")}
                />
                {formsError && (
                  <OptionLoadError
                    id="invite-forms-error"
                    message={formsError}
                    onRetry={canRetry(formError) ? () => loadForms() : undefined}
                  />
                )}
              </div>
            )}
          </section>
          {method === "link" && (
            <section className="space-y-4">
              <h2 className="type-section-title">{t("linkSettings")}</h2>
              <RadioGroup
                label={t("uses")}
                required
                showLabel
                name="invite-uses"
                layout="inline"
                value={uses}
                onValueChange={setUses}
              >
                <RadioOption value="unlimited" label={t("unlimitedRedeems")} />
                <RadioOption value="limited" label={t("limitTo")} />
                {uses === "limited" && (
                  <Input
                    className="w-20"
                    type="number"
                    min="1"
                    aria-label={t("uses")}
                    aria-required
                    {...problemProps("uses")}
                    value={maxUses}
                    onChange={(event) => edited(setMaxUses)(event.target.value)}
                  />
                )}
              </RadioGroup>
              {problemText("uses")}
              <div className="space-y-2">
                <RadioGroup
                  label={t("expiration")}
                  required
                  showLabel
                  name="invite-expiration"
                  layout="inline"
                  value={expiration}
                  onValueChange={setExpiration}
                >
                  <RadioOption value="week" label={t("sevenDays")} />
                  <RadioOption value="custom" label={t("custom")} />
                  <RadioOption value="never" label={t("never")} />
                </RadioGroup>
                {expiration === "custom" && (
                  <DateTimeInput
                    aria-label={t("expiration")}
                    aria-required
                    {...problemProps("expiration")}
                    value={customExpiresAt}
                    onChange={edited(setCustomExpiresAt)}
                  />
                )}
                {problemText("expiration")}
              </div>
            </section>
          )}
          {error && <FieldError>{error}</FieldError>}
        </div>
      )}
    </SidePanelEditor>
  );
}
