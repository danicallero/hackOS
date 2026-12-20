"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { LinkIcon } from "@phosphor-icons/react/dist/csr/Link";
import { UserPlusIcon } from "@phosphor-icons/react/dist/csr/UserPlus";
import { useState } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { MultiSelect } from "@/components/common/multi-select";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { fromDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { PERMISSIONS_RESOURCES } from "@/lib/permissions-resources";
import { rolesApi } from "@/lib/roles-api";
import type { EnterpriseSummary, Invite, InviteKind, UserInviteLink } from "@/lib/types";

type Method = "email" | "link";
type Uses = "unlimited" | "limited";
type Expiration = "week" | "custom" | "never";

function OptionLoadError({
  id,
  message,
  onRetry,
}: {
  id: string;
  message: string;
  onRetry: () => void;
}) {
  const { t } = useLocale();
  return (
    <div id={id} className="flex items-center justify-between gap-3" role="alert">
      <p className="text-destructive text-sm">{message}</p>
      <Button type="button" variant="outline" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}

export function InviteUserDialog({
  onChanged,
  sponsorOnly = false,
  open: openedElsewhere,
  onOpenChange,
}: {
  onChanged?: (method: Method) => void;
  /** Sponsor managers without invites:manage create sponsor links only (#929). */
  sponsorOnly?: boolean;
  /** Opened from another control (a phone's header menu); the panel then has no button of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { t } = useLocale();
  const copy = useCopyToClipboard();
  const [ownOpen, setOwnOpen] = useState(false);
  const controlled = openedElsewhere !== undefined;
  const open = controlled ? openedElsewhere : ownOpen;
  const setOpen = (next: boolean) => (controlled ? onOpenChange?.(next) : setOwnOpen(next));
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

  useLiveReload(domainScope(SSE_TOPICS.APPLICATIONS), [EVENTS.DOMAIN_CHANGED], loadForms, {
    enabled: open && !sponsorOnly,
  });
  useLiveReload(domainScope(SSE_TOPICS.SPONSORS), [EVENTS.DOMAIN_CHANGED], loadEnterprises, {
    enabled: open,
  });
  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], loadRoles, {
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
  }

  async function submit() {
    setError(null);
    if (method === "email" && !email.trim()) return setError(t("emailRequired"));
    if (sponsorOnly && !enterpriseId) return setError(t("selectEnterprisePlaceholder"));
    const participant = method === "email" ? applicationAccess : applicationId !== "";
    const kind: InviteKind = enterpriseId ? "sponsor" : participant ? "participant" : "staff";
    if (method === "link" && kind === "staff" && roleIds.length === 0)
      return setError(t("staffLinkGroupsRequired"));
    const limitedUses = Number(maxUses);
    if (
      method === "link" &&
      uses === "limited" &&
      (!Number.isInteger(limitedUses) || limitedUses < 1)
    )
      return setError(t("enterAtLeastOneUse"));
    const customMinutes = customExpiresAt
      ? Math.ceil((Date.parse(fromDatetimeLocal(customExpiresAt) ?? "") - Date.now()) / 60_000)
      : 0;
    if (method === "link" && expiration === "custom" && customMinutes < 1)
      return setError(t("selectExpirationDate"));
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
            .join(" · "),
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
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
      trigger={
        controlled ? undefined : (
          <Button className="max-sm:w-(--control-height-default) max-sm:px-0 max-sm:has-[>svg:first-child]:pl-0">
            <UserPlusIcon className="size-4" aria-hidden="true" />
            <span className="max-sm:sr-only">{t("inviteUser")}</span>
          </Button>
        )
      }
      className="w-[min(40rem,calc(100vw-1rem))] sm:w-[min(40rem,calc(100vw-2rem))]"
      icon={method === "email" ? EnvelopeSimpleIcon : LinkIcon}
      title={method === "email" ? t("inviteUser") : t("createLink")}
      footer={
        result ? (
          <div className="flex gap-2">
            <Button variant="outline" onClick={reset}>
              {t("createAnotherLink")}
            </Button>
            <Button onClick={() => setOpen(false)}>{t("done")}</Button>
          </div>
        ) : (
          <SubmitButton pending={pending} onClick={submit}>
            {method === "email" ? t("sendInvite") : t("createLink")}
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
        <div className="space-y-6">
          {!sponsorOnly && (
            <fieldset className="grid min-w-0 grid-cols-2 gap-2" aria-label={t("inviteUser")}>
              <Button
                type="button"
                variant={method === "email" ? "default" : "outline"}
                aria-pressed={method === "email"}
                onClick={() => setMethod("email")}
              >
                <EnvelopeSimpleIcon className="size-4" aria-hidden="true" /> {t("emailInvitation")}
              </Button>
              <Button
                type="button"
                variant={method === "link" ? "default" : "outline"}
                aria-pressed={method === "link"}
                onClick={() => setMethod("link")}
              >
                <LinkIcon className="size-4" aria-hidden="true" /> {t("inviteLink")}
              </Button>
            </fieldset>
          )}
          {method === "email" && (
            <div className={fieldClass}>
              <Label htmlFor="invite-email">{t("email")}</Label>
              <Input
                id="invite-email"
                type="email"
                value={email}
                placeholder={t("emailPlaceholder")}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
          )}
          <section className="space-y-4">
            <h2 className="type-section-title">{t("access")}</h2>
            {!sponsorOnly && (
              <div className={fieldClass}>
                <Label htmlFor="invite-roles">{t("rolesTitle")}</Label>
                <MultiSelect
                  id="invite-roles"
                  options={roles.map((role) => ({ value: String(role.id), label: role.name }))}
                  value={roleIds}
                  onChange={setRoleIds}
                  disabled={rolesLoading || rolesError !== null}
                  aria-describedby={rolesError ? "invite-roles-error" : undefined}
                  placeholder={t("selectRolesPlaceholder")}
                  searchPlaceholder={t("searchRolesPlaceholder")}
                  emptyText={t("noRolesYet")}
                />
                {rolesError && (
                  <OptionLoadError
                    id="invite-roles-error"
                    message={rolesError}
                    onRetry={() => void loadRoles()}
                  />
                )}
              </div>
            )}
            <div className={fieldClass}>
              <Label htmlFor="invite-enterprise">{t("enterpriseLabel")}</Label>
              <EntityCombobox
                id="invite-enterprise"
                options={enterprises}
                value={enterpriseId}
                onChange={(value) => setEnterpriseId(value)}
                getId={(enterprise) => enterprise.id}
                getLabel={(enterprise) => enterprise.name}
                disabled={enterprisesLoading || enterprisesError !== null}
                aria-describedby={enterprisesError ? "invite-enterprises-error" : undefined}
                placeholder={t("selectEnterprisePlaceholder")}
              />
              {enterpriseId && (
                <p className="text-muted-foreground text-xs">{t("sponsorRoleAutomatic")}</p>
              )}
              {enterprisesError && (
                <OptionLoadError
                  id="invite-enterprises-error"
                  message={enterprisesError}
                  onRetry={() => void loadEnterprises()}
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
                    onRetry={() => void loadForms()}
                  />
                )}
              </div>
            )}
          </section>
          {method === "link" && (
            <section className="space-y-4">
              <h2 className="type-section-title">{t("linkSettings")}</h2>
              <div className="space-y-2">
                <Label>{t("uses")}</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="invite-uses"
                      checked={uses === "unlimited"}
                      onChange={() => setUses("unlimited")}
                    />{" "}
                    {t("unlimitedRedeems")}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="invite-uses"
                      checked={uses === "limited"}
                      onChange={() => setUses("limited")}
                    />{" "}
                    {t("limitTo")}
                  </label>
                  {uses === "limited" && (
                    <Input
                      className="w-20"
                      type="number"
                      min="1"
                      aria-label={t("uses")}
                      value={maxUses}
                      onChange={(event) => setMaxUses(event.target.value)}
                    />
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label>{t("expiration")}</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="invite-expiration"
                      checked={expiration === "week"}
                      onChange={() => setExpiration("week")}
                    />{" "}
                    {t("sevenDays")}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="invite-expiration"
                      checked={expiration === "custom"}
                      onChange={() => setExpiration("custom")}
                    />{" "}
                    {t("custom")}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="invite-expiration"
                      checked={expiration === "never"}
                      onChange={() => setExpiration("never")}
                    />{" "}
                    {t("never")}
                  </label>
                </div>
                {expiration === "custom" && (
                  <DateTimeInput
                    aria-label={t("expiration")}
                    value={customExpiresAt}
                    onChange={setCustomExpiresAt}
                  />
                )}
              </div>
            </section>
          )}
          {error && (
            <p className="text-destructive text-sm" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </SidePanelEditor>
  );
}
