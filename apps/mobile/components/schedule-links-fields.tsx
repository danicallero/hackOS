import { useMemo, useState } from "react";
import {
  companyEntity,
  EntityPicker,
  type PickerEntity,
  personEntity,
} from "@/components/entity-picker";
import { RequestFeedback } from "@/components/RequestFeedback";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { fetchScheduleOwnerCandidates } from "@/lib/schedule";
import { useRead } from "@/lib/use-read";

/** H48/H59: list order is display order. */
export type SpeakerEntry = { userId: number; name: string };

const speakerEntity = (speaker: SpeakerEntry) =>
  personEntity({ id: speaker.userId, name: speaker.name, surname: null });

const GUEST_NAME_MAX = 120;

/** H69: speakers with and without an account are stored apart. */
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

const fetchCompanies = async () =>
  (await apiFetch<{ enterprises: CompanyOption[] }>("/api/enterprises")).enterprises;

/** `available` is false when there are none to offer. */
export function useCompanies() {
  const [options, setOptions] = useState<CompanyOption[] | null>(null);
  const read = useRead(fetchCompanies, setOptions);
  return { options, available: options?.length !== 0, read };
}

export type Companies = ReturnType<typeof useCompanies>;

export const chosenCompanies = (options: CompanyOption[] | null, ids: number[]) =>
  ids.flatMap((id) => options?.filter((company) => company.id === id) ?? []);

export function CompaniesField({
  companies: { options, available, read },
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
  if (read.error) return <RequestFeedback error={read.error} onRetry={read.retry} />;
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
