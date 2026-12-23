"use client";

import {
  NumberProperty,
  PropertyList,
  SelectProperty,
  TextProperty,
} from "@/components/common/property-list";
import { PublicationProperties } from "@/components/common/publication-properties";
import { api } from "@/lib/api";
import type { Enterprise } from "@/lib/enterprises";
import { useLocale } from "@/lib/i18n";
import { ENTERPRISE_NAME_MAX, isWebAddress } from "../enterprise-form-fields";

/** H43-H45: representatives change the website only; the rest is staff's to set. */
export function EnterpriseProperties({
  enterprise,
  canManage,
  onSaved,
}: {
  enterprise: Enterprise;
  canManage: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  const patch = async (body: Record<string, unknown>) => {
    await api.patch(`/api/enterprises/${enterprise.id}`, body);
    await onSaved();
  };
  return (
    <PropertyList title={t("companyDetails")}>
      <TextProperty
        label={t("name")}
        hint={canManage ? undefined : t("contactStaffToChangeName")}
        value={enterprise.name}
        maxLength={ENTERPRISE_NAME_MAX}
        disabled={!canManage}
        required
        onSave={(name) => patch({ name })}
      />
      <TextProperty
        label={t("websiteLabel")}
        value={enterprise.website}
        validate={(next) => (isWebAddress(next) ? null : t("invalidUrl"))}
        onSave={(website) => patch({ website })}
      />
      {canManage && [
        <SelectProperty
          key="kind"
          label={t("enterpriseKindLabel")}
          value={enterprise.kind}
          options={[
            { value: "sponsor", label: t("enterpriseKindSponsor") },
            { value: "collaborator", label: t("enterpriseKindCollaborator") },
          ]}
          onSave={(kind) => patch({ kind })}
        />,
        <NumberProperty
          key="priority"
          label={t("priorityLabel")}
          hint={t("lowerShowsFirstDesc")}
          value={enterprise.priority}
          onSave={(priority) => patch({ priority })}
        />,
        <NumberProperty
          key="representatives"
          label={t("representativeLimitLabel")}
          value={enterprise.representative_limit}
          emptyLabel={t("unlimited")}
          onSave={(representativeLimit) => patch({ representativeLimit })}
        />,
        <PublicationProperties
          key="publication"
          visibility={enterprise.visibility}
          availableFrom={enterprise.available_from}
          onSave={patch}
        />,
      ]}
    </PropertyList>
  );
}
