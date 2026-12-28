"use client";

import {
  CAMPAIGN_AUDIENCE_APPLICATION_STATUSES,
  type CampaignAudienceGroup,
  type CampaignAudienceOptions,
} from "@hackos/shared/campaign-audience";
import { ATTENDANCE_KINDS } from "@hackos/shared/onboarding";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useId } from "react";
import { MultiSelect } from "@/components/common/multi-select";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { applicationStatusLabel } from "@/lib/application-workflow";
import { groupFlaw, withEditions } from "@/lib/campaign-audience";
import {
  ATTENDANCE_KIND,
  AUDIENCE_GROUP,
  editionName,
  groupFlawText,
  optionName,
} from "@/lib/campaign-audience-copy";
import { useLocale } from "@/lib/i18n";
import { AudiencePeople } from "./audience-people";

/** One group of an audience, with what it is made of. */
export function AudienceGroup({
  campaignId,
  group,
  options,
  onChange,
  onRemove,
}: {
  campaignId: number;
  group: CampaignAudienceGroup;
  options: CampaignAudienceOptions;
  onChange: (group: CampaignAudienceGroup) => void;
  onRemove: () => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const flaw = groupFlaw(group);
  const name = t(AUDIENCE_GROUP[group.type]);
  return (
    <div className="flex items-start gap-3 px-1 py-2.5">
      <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
        <p className="flex min-h-control items-center self-start type-subheading">{name}</p>
        <div className="grid min-w-0 gap-2">
          <GroupChoices
            campaignId={campaignId}
            group={group}
            options={options}
            name={name}
            describedBy={flaw ? id : undefined}
            onChange={onChange}
          />
          {flaw && <FieldError id={id}>{groupFlawText(flaw, group, t)}</FieldError>}
        </div>
      </div>
      <IconButton variant="ghost" label={t("removeItemLabel", { name })} onClick={onRemove}>
        <XIcon aria-hidden="true" />
      </IconButton>
    </div>
  );
}

function GroupChoices({
  campaignId,
  group,
  options,
  name,
  describedBy,
  onChange,
}: {
  campaignId: number;
  group: CampaignAudienceGroup;
  options: CampaignAudienceOptions;
  name: string;
  describedBy?: string;
  onChange: (group: CampaignAudienceGroup) => void;
}) {
  const { t } = useLocale();
  const field = { "aria-describedby": describedBy };
  switch (group.type) {
    case "attendance":
      return (
        <div className="grid min-w-0 gap-2 sm:grid-flow-col sm:auto-cols-fr">
          <MultiSelect
            {...field}
            aria-label={name}
            options={ATTENDANCE_KINDS.map((kind) => ({
              value: kind,
              label: t(ATTENDANCE_KIND[kind]),
            }))}
            value={group.kinds}
            onChange={(chosen) =>
              onChange({
                ...group,
                kinds: ATTENDANCE_KINDS.filter((kind) => chosen.includes(kind)),
              })
            }
          />
          <EditionSelect
            {...field}
            groupName={name}
            options={options}
            value={group.editions}
            onChange={(editions) =>
              onChange(withEditions(group, editions, options.edition.eventKey))
            }
          />
        </div>
      );
    case "checked_in":
      return (
        <EditionSelect
          {...field}
          groupName={name}
          options={options}
          value={group.editions}
          onChange={(editions) => onChange(withEditions(group, editions, options.edition.eventKey))}
        />
      );
    case "application":
      return (
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <IdSelect
            {...field}
            label={t("campaignAudienceForms")}
            options={options.applications}
            value={group.applicationIds}
            onChange={(applicationIds) => onChange({ ...group, applicationIds })}
          />
          <MultiSelect
            {...field}
            aria-label={t("campaignAudienceStatuses")}
            placeholder={t("campaignAudienceStatuses")}
            options={CAMPAIGN_AUDIENCE_APPLICATION_STATUSES.map((status) => ({
              value: status,
              label: applicationStatusLabel(status, t),
            }))}
            value={group.statuses}
            onChange={(chosen) =>
              onChange({
                ...group,
                statuses: CAMPAIGN_AUDIENCE_APPLICATION_STATUSES.filter((status) =>
                  chosen.includes(status),
                ),
              })
            }
          />
        </div>
      );
    case "role":
      return (
        <IdSelect
          {...field}
          label={name}
          options={options.roles}
          value={group.roleIds}
          onChange={(roleIds) => onChange({ ...group, roleIds })}
        />
      );
    case "people":
      return (
        <AudiencePeople
          {...field}
          label={name}
          campaignId={campaignId}
          userIds={group.userIds}
          onChange={(userIds) => onChange({ ...group, userIds })}
        />
      );
    default:
      return null;
  }
}

/** Without the permission only what somebody else chose is there, to be taken away (#2139). */
function EditionSelect({
  groupName,
  options,
  value,
  onChange,
  ...field
}: {
  groupName: string;
  options: CampaignAudienceOptions;
  value?: string[];
  onChange: (editions: string[]) => void;
  "aria-describedby"?: string;
}) {
  const { t } = useLocale();
  const { edition, pastEditions, canUsePastEditions } = options;
  const chosen = value ?? [edition.eventKey];
  const offered = canUsePastEditions ? pastEditions.map(({ eventKey }) => eventKey) : [];
  const shown = [...new Set([edition.eventKey, ...offered, ...chosen])];
  if (shown.length === 1) return null;
  return (
    <MultiSelect
      {...field}
      aria-label={`${groupName}, ${t("editions")}`}
      placeholder={t("editions")}
      options={shown.map((key) => ({ value: key, label: editionName(options, key, t) }))}
      value={chosen}
      onChange={(keys) => onChange(shown.filter((key) => keys.includes(key)))}
    />
  );
}

function IdSelect({
  label,
  options,
  value,
  onChange,
  ...field
}: {
  label: string;
  options: { id: number; name: string }[];
  value: number[];
  onChange: (ids: number[]) => void;
  "aria-describedby"?: string;
}) {
  const { t } = useLocale();
  const gone = value.filter((id) => !options.some((option) => option.id === id));
  return (
    <MultiSelect
      {...field}
      aria-label={label}
      placeholder={label}
      options={[...options.map(({ id }) => id), ...gone].map((id) => ({
        value: String(id),
        label: optionName(options, id, t),
      }))}
      value={value.map(String)}
      onChange={(chosen) => onChange(chosen.map(Number))}
    />
  );
}
