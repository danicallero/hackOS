"use client";

import { useMemo } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import {
  DateProperty,
  MultiSelectProperty,
  NumberProperty,
  PropertyList,
  SelectProperty,
  TextProperty,
} from "@/components/common/property-list";
import { useRoles } from "@/hooks/use-roles";
import { api } from "@/lib/api";
import type { ApplicationForm } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";

/** H11: every change is its own audited PATCH (H53). */
export function ApplicationProperties({
  form,
  onSaved,
}: {
  form: ApplicationForm;
  onSaved: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  const { roles: allRoles, error: rolesError, reload: reloadRoles } = useRoles();
  // The assign route 403s protected roles (H8).
  const roles = useMemo(() => allRoles.filter((role) => !role.isProtected), [allRoles]);
  const patch = async (body: Record<string, unknown>) => {
    await api.patch<ApplicationForm>(`/api/applications/${form.id}`, body);
    await onSaved();
  };
  const yesNo = [
    { value: "yes", label: t("booleanYes") },
    { value: "no", label: t("booleanNo") },
  ];
  const toggle = (
    key: "waitlist_enabled" | "ask_shirt_size" | "ask_food_intolerances",
    label: string,
    hint?: string,
  ) => (
    <SelectProperty
      key={key}
      label={label}
      hint={hint}
      value={form[key] ? "yes" : "no"}
      options={yesNo}
      onSave={(value) => patch({ [key]: value === "yes" })}
    />
  );
  return (
    <>
      <PropertyList title={t("applicationDetails")} fold={false}>
        <TextProperty
          label={t("name")}
          value={form.name}
          maxLength={200}
          required
          onSave={(name) => patch({ name })}
        />
        <DateProperty
          label={t("colOpens")}
          value={form.open_at}
          emptyLabel={t("openImmediately")}
          onSave={(open_at) => patch({ open_at })}
        />
        <DateProperty
          label={t("colCloses")}
          value={form.close_at}
          emptyLabel={t("neverCloses")}
          onSave={(close_at) => patch({ close_at })}
        />
        <NumberProperty
          label={t("colQuota")}
          value={form.capacity}
          emptyLabel={t("unlimitedPlaceholder")}
          onSave={(capacity) => patch({ capacity })}
        />
        <NumberProperty
          label={t("confirmWindowLabel")}
          value={form.confirmation_window_hours}
          required
          onSave={(confirmation_window_hours) => patch({ confirmation_window_hours })}
        />
        {toggle("waitlist_enabled", t("waitlistSettingLabel"))}
        <MultiSelectProperty
          label={t("grantsRolesLabel")}
          hint={form.has_confirmed_responses ? t("grantsRolesNotRetroactiveNotice") : undefined}
          value={form.grants_role_ids.map(String)}
          options={roles.map((role) => ({ value: String(role.id), label: role.name }))}
          onSave={(ids) => patch({ grants_role_ids: ids.map(Number) })}
        />
        {toggle(
          "ask_shirt_size",
          t("askShirtSizeLabel"),
          form.ask_shirt_size ? t("requiredAtSubmitBadge") : undefined,
        )}
        {toggle("ask_food_intolerances", t("askFoodIntolerancesLabel"))}
      </PropertyList>
      {rolesError != null && (
        <ContextualError
          message={t("couldNotLoadRoles")}
          error={rolesError}
          onRetry={reloadRoles}
        />
      )}
    </>
  );
}
