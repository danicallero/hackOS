"use client";

import {
  CAMPAIGN_AUDIENCE_MAX_GROUPS,
  type CampaignAudience,
  type CampaignAudienceGroup,
  type CampaignAudienceOptions,
} from "@hackos/shared/campaign-audience";
import type { CampaignDeliveryProblem } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { Language } from "@hackos/shared/locale";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useId } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { SwitchRow } from "@/components/common/form-rows";
import { MultiSelect } from "@/components/common/multi-select";
import { PageSection, RowList } from "@/components/common/page-section";
import { Property, PropertyList } from "@/components/common/property-list";
import { SkeletonRows } from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import {
  AUDIENCE_GROUP_TYPES,
  type AudienceSide,
  audienceApi,
  audienceFits,
  audienceOptionsKey,
  audienceOrNone,
  NEW_AUDIENCE,
  newGroup,
  reachesPastWithoutConsent,
} from "@/lib/campaign-audience";
import { AUDIENCE_GROUP, groupText } from "@/lib/campaign-audience-copy";
import { audienceProblems } from "@/lib/campaign-deliveries";
import { deliveryProblemText } from "@/lib/campaign-delivery-copy";
import { languageNames } from "@/lib/campaign-pieces";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { AudienceGroup } from "./audience-group";
import { AudiencePeopleNames } from "./audience-people";
import { AudienceReach } from "./audience-reach";

/** Who the email is for (H51). Nothing chosen is nobody, never everyone. */
export function EmailAudience({
  campaignId,
  audience,
  problems,
  showsReach,
  onChange,
}: {
  campaignId: number;
  audience: CampaignAudience | null;
  problems: readonly CampaignDeliveryProblem[];
  showsReach: boolean;
  /** Absent when it can only be read. */
  onChange?: (audience: CampaignAudience) => void;
}) {
  const { t } = useLocale();
  const options = useServerResource(audienceOptionsKey(campaignId), (signal) =>
    audienceApi.options(campaignId, signal),
  );
  return (
    <PageSection prominent title={t("campaignAudience")}>
      <div className="space-y-4">
        {audienceProblems(problems).map((problem) => (
          <FieldError key={problem.reason}>{deliveryProblemText(problem, t)}</FieldError>
        ))}
        {options.error !== null && (
          <ContextualError
            message={apiErrorText(options.error, t, t("couldNotLoadCampaignAudience"))}
            error={options.error}
            onRetry={() => void options.reload()}
            retrying={options.loading}
          />
        )}
        {options.loading && <SkeletonRows rows={2} />}
        {options.data &&
          (onChange ? (
            <AudienceFields
              campaignId={campaignId}
              audience={audience ?? NEW_AUDIENCE}
              options={options.data}
              onChange={onChange}
            />
          ) : (
            audience && (
              <AudienceSummary campaignId={campaignId} audience={audience} options={options.data} />
            )
          ))}
        {showsReach && audience && audienceFits(audience) && hasCountedGroup(audience) && (
          <AudienceReach campaignId={campaignId} audience={audience} />
        )}
      </div>
    </PageSection>
  );
}

/** People chosen by hand are already on screen, one by one. */
const hasCountedGroup = ({ include }: CampaignAudience) =>
  include.some(({ type }) => type !== "people");

const SIDES: readonly AudienceSide[] = ["include", "exclude"];

const SIDE_COPY = {
  include: { title: "campaignAudienceInclude", add: "campaignAudienceAddInclude" },
  exclude: { title: "campaignAudienceExclude", add: "campaignAudienceAddExclude" },
} as const;

function AudienceFields({
  campaignId,
  audience,
  options,
  onChange,
}: {
  campaignId: number;
  audience: CampaignAudience;
  options: CampaignAudienceOptions;
  onChange: (audience: CampaignAudience) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const nobody = audience.include.length === 0;
  const isStarted = audienceOrNone(audience) !== null;
  return (
    <>
      <SwitchRow
        plain
        label={t("campaignAudienceEveryone")}
        hint={t("campaignAudienceEveryoneHint")}
        checked={audience.purpose === "event"}
        onCheckedChange={(everyone) => onChange(withPurpose(audience, everyone))}
      />
      {reachesPastWithoutConsent(audience) && (
        <FieldError>{t("campaignAudienceEveryonePast")}</FieldError>
      )}
      {SIDES.map((side) => (
        <GroupList
          key={side}
          campaignId={campaignId}
          side={side}
          groups={audience[side]}
          options={options}
          onChange={(groups) => onChange({ ...audience, [side]: groups })}
        />
      ))}
      {nobody && isStarted && <FieldError>{t("campaignAudienceNobody")}</FieldError>}
      <div className="grid max-w-md gap-2">
        <Label htmlFor={id}>{t("campaignAudienceLanguages")}</Label>
        <MultiSelect
          id={id}
          placeholder={t("campaignAudienceAnyLanguage")}
          options={LANGS.map((language) => ({ value: language, label: languageName(language) }))}
          value={audience.languages ?? []}
          onChange={(chosen) => onChange(withLanguages(audience, chosen))}
        />
      </div>
    </>
  );
}

/** H51: promotional is not naming a purpose, which is how the API keeps it. */
function withPurpose(
  { purpose: _before, ...audience }: CampaignAudience,
  everyone: boolean,
): CampaignAudience {
  return everyone ? { ...audience, purpose: "event" } : audience;
}

/** The API has no empty list of languages: any language is not having the list. */
function withLanguages(
  { languages: _before, ...audience }: CampaignAudience,
  chosen: readonly string[],
): CampaignAudience {
  const languages: Language[] = LANGS.filter((language) => chosen.includes(language));
  return languages.length > 0 ? { ...audience, languages } : audience;
}

/** Only an application can be there twice, each with its own forms and states. */
const keyed = (groups: readonly CampaignAudienceGroup[]) =>
  groups.map((group, index) => ({
    group,
    key: `${group.type}-${groups.slice(0, index).filter(({ type }) => type === group.type).length}`,
  }));

function GroupList({
  campaignId,
  side,
  groups,
  options,
  onChange,
}: {
  campaignId: number;
  side: AudienceSide;
  groups: readonly CampaignAudienceGroup[];
  options: CampaignAudienceOptions;
  onChange: (groups: CampaignAudienceGroup[]) => void;
}) {
  const { t } = useLocale();
  const canSeePeople = useCan(CAPABILITIES.CAMPAIGNS_SEND);
  const copy = SIDE_COPY[side];
  const left = AUDIENCE_GROUP_TYPES.filter(
    (type) =>
      (type !== "people" || canSeePeople) &&
      (type !== "place" || options.canUseApplications) &&
      (type === "application" || !groups.some((group) => group.type === type)),
  );
  return (
    <fieldset className="min-w-0 space-y-1">
      <legend className="type-subheading">{t(copy.title)}</legend>
      <RowList>
        {keyed(groups).map(({ group, key }) => (
          <AudienceGroup
            key={key}
            campaignId={campaignId}
            group={group}
            options={options}
            onChange={(changed) =>
              onChange(groups.map((other) => (other === group ? changed : other)))
            }
            onRemove={() => onChange(groups.filter((other) => other !== group))}
          />
        ))}
      </RowList>
      {groups.length < CAMPAIGN_AUDIENCE_MAX_GROUPS && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline">
              <PlusIcon aria-hidden="true" />
              {t(copy.add)}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {left.map((type) => (
              <DropdownMenuItem key={type} onSelect={() => onChange([...groups, newGroup(type)])}>
                {t(AUDIENCE_GROUP[type])}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </fieldset>
  );
}

function AudienceSummary({
  campaignId,
  audience,
  options,
}: {
  campaignId: number;
  audience: CampaignAudience;
  options: CampaignAudienceOptions;
}) {
  const { t } = useLocale();
  const canSeePeople = useCan(CAPABILITIES.CAMPAIGNS_SEND);
  return (
    <PropertyList title={t("campaignAudience")} fold={false}>
      {SIDES.map(
        (side) =>
          audience[side].length > 0 && (
            <Property key={side} label={t(SIDE_COPY[side].title)}>
              <ul className="space-y-1">
                {keyed(audience[side]).map(({ group, key }) => (
                  <li key={key}>
                    {groupText(group, options, t)}
                    {canSeePeople && group.type === "people" && (
                      <AudiencePeopleNames campaignId={campaignId} userIds={group.userIds} />
                    )}
                  </li>
                ))}
              </ul>
            </Property>
          ),
      )}
      <Property label={t("campaignAudienceLanguages")}>
        {audience.languages ? languageNames(audience.languages) : t("campaignAudienceAnyLanguage")}
      </Property>
      <Property label={t("campaignAudienceConsent")}>
        {t(
          audience.purpose === "event"
            ? "campaignAudienceConsentNotNeeded"
            : "campaignAudienceConsentNeeded",
        )}
      </Property>
    </PropertyList>
  );
}
