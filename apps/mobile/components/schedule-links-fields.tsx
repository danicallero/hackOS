import { useEffect, useMemo, useState } from "react";
import {
  companyEntity,
  EntityPicker,
  type PickerEntity,
  personEntity,
} from "@/components/entity-picker";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { fetchScheduleOwnerCandidates } from "@/lib/schedule";

/** H48/H59: a speaker of an activity; the list order is the display order. */
export type SpeakerEntry = { userId: number; name: string };

const speakerEntity = (speaker: SpeakerEntry) =>
  personEntity({ id: speaker.userId, name: speaker.name, surname: null });

const GUEST_NAME_MAX = 120;

/** Ordered speakers, then those without an account (H69): the item stores the two apart. */
export function SpeakersField({
  speakers,
  onChange,
  guests,
  onGuestsChange,
}: {
  speakers: SpeakerEntry[];
  onChange: (speakers: SpeakerEntry[]) => void;
  guests: string[];
  onGuestsChange: (guests: string[]) => void;
}) {
  const { t } = useLocale();
  const source = useMemo(
    () => ({
      type: "search" as const,
      // No email here: a saved speaker comes without one, so it would vanish once the search ends.
      search: async (query: string) =>
        (await fetchScheduleOwnerCandidates(query)).map((candidate) => ({
          ...personEntity(candidate),
          detail: null,
        })),
    }),
    [],
  );
  return (
    <EntityPicker
      title={t("scheduleSpeakersLabel")}
      addLabel={t("pickerAddSpeaker")}
      searchPlaceholder={t("scheduleOwnerSearchPlaceholder")}
      items={[
        ...speakers.map(speakerEntity),
        ...guests.map(
          (name): PickerEntity => ({
            key: `text:${name}`,
            kind: "text",
            name,
            detail: t("pickerNotInHackos"),
          }),
        ),
      ]}
      source={source}
      onAdd={(entity) => {
        if (entity.userId === undefined) return;
        onChange([...speakers, { userId: entity.userId, name: entity.name }]);
      }}
      onAddText={(name) => onGuestsChange([...guests, name.slice(0, GUEST_NAME_MAX)])}
      onRemove={(entity) => {
        if (entity.kind === "text") onGuestsChange(guests.filter((name) => name !== entity.name));
        else onChange(speakers.filter((speaker) => speaker.userId !== entity.userId));
      }}
      onReorder={(order) => {
        onChange(
          order.flatMap((entity) => speakers.filter((speaker) => speaker.userId === entity.userId)),
        );
        onGuestsChange(
          order.filter((entity) => entity.kind === "text").map((entity) => entity.name),
        );
      }}
    />
  );
}

type CompanyOption = {
  id: number;
  name: string;
  logo_url: string | null;
  logo_negative_url: string | null;
};

const companyOption = (company: CompanyOption) =>
  companyEntity({
    id: company.id,
    name: company.name,
    logoUrl: company.logo_url,
    logoNegativeUrl: company.logo_negative_url,
  });

/** The companies an activity can link; `available` is false when there are none to offer. */
export function useCompanies() {
  const [options, setOptions] = useState<CompanyOption[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ enterprises: CompanyOption[] }>("/api/enterprises")
      .then((response) => {
        if (!cancelled) setOptions(response.enterprises);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { options, available: !failed && options?.length !== 0 };
}

export type Companies = ReturnType<typeof useCompanies>;

/** The linked companies in the activity's order. */
export const chosenCompanies = (options: CompanyOption[] | null, ids: number[]) =>
  ids.flatMap((id) => options?.filter((company) => company.id === id) ?? []);

/** Ordered companies linked to an activity, chosen from the staff list. */
export function CompaniesField({
  companies: { options, available },
  enterpriseIds,
  onChange,
}: {
  companies: Companies;
  enterpriseIds: number[];
  onChange: (enterpriseIds: number[]) => void;
}) {
  const { t } = useLocale();
  const source = useMemo(
    () => ({ type: "options" as const, options: options?.map(companyOption) ?? null }),
    [options],
  );
  if (!available) return null;
  return (
    <EntityPicker
      title={t("scheduleCompaniesLabel")}
      addLabel={t("pickerAddCompany")}
      searchPlaceholder={t("scheduleCompaniesLabel")}
      items={chosenCompanies(options, enterpriseIds).map(companyOption)}
      source={source}
      onAdd={(entity) => {
        const id = Number(entity.key.slice("company:".length));
        if (!enterpriseIds.includes(id)) onChange([...enterpriseIds, id]);
      }}
      onRemove={(entity) => onChange(enterpriseIds.filter((id) => `company:${id}` !== entity.key))}
      onReorder={(order) => onChange(order.map((entity) => Number(entity.key.split(":")[1])))}
    />
  );
}
