"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { zodResolver } from "@hookform/resolvers/zod";
import { LightningIcon } from "@phosphor-icons/react/dist/csr/Lightning";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useEffect, useState } from "react";
import { type Control, useForm } from "react-hook-form";
import { z } from "zod";
import { AlertModal } from "@/components/common/alert-modal";
import { EmptyState } from "@/components/common/empty-state";
import { ChoiceRow, FieldRow, RowGroup } from "@/components/common/form-rows";
import { PlainButton } from "@/components/common/plain-button";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Form, FormField } from "@/components/ui/form";
import { IconButton } from "@/components/ui/icon-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { enterprisesResource, fetchListResource } from "@/lib/list-resources";
import { grantRulesKey, PERMISSIONS_RESOURCES } from "@/lib/permissions-resources";
import { rolesApi } from "@/lib/roles-api";
import { invalidateServerState } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import type { EnterpriseSummary, RoleGrantRule, RoleSummary } from "@/lib/types";
import { ALL_TRIGGER_EVENTS, ruleTriggerLabel, triggerEventLabel } from "./helpers";

/**
 * H8, H43-H46: the trigger vocabulary is fixed (role-grant-triggers.ts); which role each grants
 * or revokes, and its enterprise scope, are configurable. A trigger is either a domain
 * `triggerEvent` or `sourceRoleId`; `triggerMode` is local form state that picks which one is
 * submitted.
 */

const ruleSchema = z
  .object({
    roleId: z.string().min(1),
    triggerMode: z.enum(["event", "role"]),
    triggerEvent: z.string(),
    sourceRoleId: z.string(),
    action: z.enum(["grant", "revoke"]),
    enterpriseId: z.string(),
    enabled: z.boolean(),
  })
  .refine((v) => (v.triggerMode === "event" ? v.triggerEvent.length > 0 : true), {
    path: ["triggerEvent"],
  })
  .refine((v) => (v.triggerMode === "role" ? v.sourceRoleId.length > 0 : true), {
    path: ["sourceRoleId"],
  });
type RuleValues = z.infer<typeof ruleSchema>;

function emptyValues(defaultRoleId?: number): RuleValues {
  return {
    roleId: defaultRoleId ? String(defaultRoleId) : "",
    triggerMode: "event",
    triggerEvent: "",
    sourceRoleId: "",
    action: "grant",
    enterpriseId: "",
    enabled: true,
  };
}

function ruleToValues(rule: RoleGrantRule): RuleValues {
  return {
    roleId: String(rule.roleId),
    triggerMode: rule.sourceRoleId !== null ? "role" : "event",
    triggerEvent: rule.triggerEvent ?? "",
    sourceRoleId: rule.sourceRoleId !== null ? String(rule.sourceRoleId) : "",
    action: rule.action,
    enterpriseId: rule.enterpriseId === null ? "" : String(rule.enterpriseId),
    enabled: rule.enabled,
  };
}

/** A Radix select item cannot hold an empty value. */
const EMPTY_VALUE = "any";

const namedOptions = (items: readonly { id: number; name: string }[]) =>
  items.map(({ id, name }) => ({ value: String(id), label: name }));

function RuleSelectField({
  control,
  name,
  label,
  options,
  emptyLabel,
}: {
  control: Control<RuleValues>;
  name: Exclude<keyof RuleValues, "enabled">;
  label: string;
  options: readonly { value: string; label: string }[];
  emptyLabel?: string;
}) {
  const { t } = useLocale();
  const id = `grant-rule-${name}`;
  return (
    <FormField
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FieldRow
          id={id}
          label={label}
          required={!emptyLabel}
          error={fieldState.error ? t("fieldRequired") : undefined}
        >
          <Select
            bare
            value={emptyLabel && field.value === "" ? EMPTY_VALUE : field.value}
            onValueChange={(value) =>
              field.onChange(emptyLabel && value === EMPTY_VALUE ? "" : value)
            }
          >
            <SelectTrigger id={id}>
              <SelectValue placeholder={t("selectPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {emptyLabel && <SelectItem value={EMPTY_VALUE}>{emptyLabel}</SelectItem>}
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldRow>
      )}
    />
  );
}

export function GrantRulesPanel({
  roles = [],
  scopedRole,
  disabled = false,
}: {
  /** Unused when `scopedRole` is set. */
  roles?: RoleSummary[];
  /** H8 */
  scopedRole?: RoleSummary;
  /** A protected role's rules can never be created or edited. */
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RoleGrantRule | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RoleGrantRule | null>(null);
  const [deleting, setDeleting] = useState(false);

  const roleId = scopedRole?.id;
  const rulesResource = useServerResource(grantRulesKey(roleId), (signal) =>
    api.get<RoleGrantRule[]>("/api/role-grant-rules", {
      signal,
      query: roleId === undefined ? undefined : { roleId },
    }),
  );
  const enterpriseOptions = useServerResource(enterprisesResource.key, (signal) =>
    fetchListResource<{ enterprises: EnterpriseSummary[] }>(enterprisesResource, signal),
  );
  const rolesResource = useServerResource(PERMISSIONS_RESOURCES.roles, (signal) =>
    rolesApi.list(signal),
  );
  const rules = rulesResource.data ?? [];
  const enterprises = enterpriseOptions.data?.enterprises ?? [];
  const loading = rulesResource.loading || enterpriseOptions.loading || rolesResource.loading;
  const rulesError = rulesResource.error;

  useEffect(() => {
    if (rulesError) toast.error(t("couldNotLoadGrantRules"), t("toastGrantRules"));
  }, [rulesError, t]);

  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], () => {
    rolesResource.refresh();
    rulesResource.refresh();
  });
  useLiveReload(domainScope(SSE_TOPICS.SPONSORS), [EVENTS.DOMAIN_CHANGED], () => {
    enterpriseOptions.refresh();
    rulesResource.refresh();
  });

  function refreshRules(...affectedRoles: number[]) {
    for (const affectedRole of affectedRoles) {
      if (affectedRole !== roleId) invalidateServerState(grantRulesKey(affectedRole));
    }
    if (roleId !== undefined) invalidateServerState(grantRulesKey());
    void rulesResource.reload();
  }

  const assignableRoles = roles.filter((r) => !r.isProtected);
  const sourceRoleOptions = (rolesResource.data ?? []).filter(
    (r) => !r.isProtected && r.id !== roleId,
  );

  const schema = ruleSchema;
  const form = useForm<RuleValues>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: emptyValues(scopedRole?.id),
  });

  function openCreate() {
    setEditing(null);
    form.reset(emptyValues(scopedRole?.id));
    setModalOpen(true);
  }

  function openEdit(rule: RoleGrantRule) {
    setEditing(rule);
    form.reset(ruleToValues(rule));
    setModalOpen(true);
  }

  async function onSubmit(values: RuleValues) {
    const payload = {
      roleId: scopedRole ? scopedRole.id : Number(values.roleId),
      // The API rejects both or neither (H8).
      triggerEvent: values.triggerMode === "event" ? values.triggerEvent : null,
      sourceRoleId: values.triggerMode === "role" ? Number(values.sourceRoleId) : null,
      action: values.action,
      // Enterprise scoping only applies to a domain trigger_event.
      enterpriseId:
        values.triggerMode === "event" && values.enterpriseId ? Number(values.enterpriseId) : null,
      enabled: values.enabled,
    };
    try {
      if (editing) {
        await api.patch<RoleGrantRule>(`/api/role-grant-rules/${editing.id}`, payload);
        toast.success(t("grantRuleUpdated"), { compactTitle: t("toastSaveGrantRule") });
      } else {
        await api.post<RoleGrantRule>("/api/role-grant-rules", payload);
        toast.success(t("grantRuleCreated"), { compactTitle: t("toastSaveGrantRule") });
      }
      setModalOpen(false);
      refreshRules(payload.roleId, editing?.roleId ?? payload.roleId);
    } catch (err) {
      toast.error(
        apiErrorText(err, t, t(editing ? "couldNotSaveGrantRule" : "couldNotCreateGrantRule")),
        t("toastSaveGrantRule"),
      );
    }
  }

  async function toggleEnabled(rule: RoleGrantRule, enabled: boolean) {
    try {
      await api.patch<RoleGrantRule>(`/api/role-grant-rules/${rule.id}`, { enabled });
      refreshRules(rule.roleId);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveGrantRule")), t("toastSaveGrantRule"));
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/role-grant-rules/${deleteTarget.id}`);
      toast.success(t("grantRuleDeleted"), { compactTitle: t("deleteGrantRule") });
      setDeleteTarget(null);
      refreshRules(deleteTarget.roleId);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotDeleteGrantRule")), t("deleteGrantRule"));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-3">
      {!disabled && (
        <Button onClick={openCreate}>
          <PlusIcon aria-hidden="true" /> {t("createGrantRule")}
        </Button>
      )}

      <div>
        {(!scopedRole || disabled) && (
          <div className="space-y-1">
            {!scopedRole && <h2 className="type-section-title">{t("grantRulesTitle")}</h2>}
            {disabled && (
              <p className="mb-3 flex min-h-control items-center text-muted-foreground text-sm text-pretty">
                {t("superadminLockedDesc")}
              </p>
            )}
          </div>
        )}
        {loading ? (
          <SkeletonRegion>
            <SkeletonRows rows={3} meta trailing framed />
          </SkeletonRegion>
        ) : rules.length === 0 ? (
          <EmptyState art="locked" title={t("noGrantRulesYetTitle")} />
        ) : (
          <ul className="divide-border border-border divide-y border-y">
            {rules.map((rule) => (
              <li
                key={rule.id}
                className="list-row flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <PlainButton
                  type="button"
                  className="row-target min-w-0 flex-1 text-left"
                  disabled={disabled}
                  onClick={() => openEdit(rule)}
                >
                  <p className="truncate type-label">{ruleTriggerLabel(rule, t)}</p>
                  <p className="truncate type-meta">
                    {t(rule.action === "grant" ? "grantActionGrant" : "grantActionRevoke")}
                    {scopedRole ? "" : `, ${rule.roleName}`}
                    {rule.enterpriseName ? `, ${rule.enterpriseName}` : ""}
                  </p>
                </PlainButton>
                {!disabled && (
                  <div className="flex shrink-0 items-center gap-2">
                    <Switch
                      checked={rule.enabled}
                      onCheckedChange={(checked) => toggleEnabled(rule, checked)}
                      aria-label={t("grantRuleEnabledLabel")}
                    />
                    <IconButton
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => setDeleteTarget(rule)}
                      label={t("deleteGrantRuleAria", {
                        role: rule.roleName,
                        trigger: ruleTriggerLabel(rule, t),
                      })}
                    >
                      <TrashIcon aria-hidden="true" />
                    </IconButton>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <SidePanelEditor
        open={modalOpen}
        pending={form.formState.isSubmitting}
        dirty={form.formState.isDirty}
        onOpenChange={setModalOpen}
        icon={LightningIcon}
        title={t(editing ? "editGrantRule" : "createGrantRule")}
        footer={
          <SubmitButton form="grant-rule-form" pending={form.formState.isSubmitting}>
            {editing ? t("saveChanges") : t("createGrantRule")}
          </SubmitButton>
        }
      >
        <Form {...form}>
          <form
            noValidate
            id="grant-rule-form"
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-(--space-within-section)"
          >
            <RowGroup>
              <RuleSelectField
                control={form.control}
                name="triggerMode"
                label={t("grantRuleTriggerModeLabel")}
                options={[
                  { value: "event", label: t("grantRuleTriggerModeEvent") },
                  { value: "role", label: t("grantRuleTriggerModeRole") },
                ]}
              />
              {form.watch("triggerMode") === "event" ? (
                <RuleSelectField
                  control={form.control}
                  name="triggerEvent"
                  label={t("grantRuleTriggerLabel")}
                  options={ALL_TRIGGER_EVENTS.map((event) => ({
                    value: event,
                    label: triggerEventLabel(event, t),
                  }))}
                />
              ) : (
                <RuleSelectField
                  control={form.control}
                  name="sourceRoleId"
                  label={t("grantRuleSourceRoleLabel")}
                  options={namedOptions(sourceRoleOptions)}
                />
              )}
              <RuleSelectField
                control={form.control}
                name="action"
                label={t("grantRuleActionLabel")}
                options={[
                  { value: "grant", label: t("grantActionGrant") },
                  { value: "revoke", label: t("grantActionRevoke") },
                ]}
              />
              {!scopedRole && (
                <RuleSelectField
                  control={form.control}
                  name="roleId"
                  label={t("grantRuleRoleLabel")}
                  options={namedOptions(assignableRoles)}
                />
              )}
              {form.watch("triggerMode") === "event" && (
                <RuleSelectField
                  control={form.control}
                  name="enterpriseId"
                  label={t("grantRuleEnterpriseLabel")}
                  emptyLabel={t("anyEnterpriseOption")}
                  options={namedOptions(enterprises)}
                />
              )}
              <FormField
                control={form.control}
                name="enabled"
                render={({ field }) => (
                  <ChoiceRow
                    type="checkbox"
                    label={t("grantRuleEnabledLabel")}
                    checked={field.value}
                    onChange={(event) => field.onChange(event.target.checked)}
                  />
                )}
              />
            </RowGroup>
          </form>
        </Form>
      </SidePanelEditor>

      <AlertModal
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("deleteGrantRuleQuestion")}
        description={deleteTarget ? ruleTriggerLabel(deleteTarget, t) : ""}
        cancelLabel={t("cancel")}
        confirmLabel={t("deleteGrantRule")}
        destructive
        pending={deleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
