import { useEffect, useMemo, useState } from "react";
import { companyEntity, EntityPicker, personEntity } from "@/components/entity-picker";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { fetchScheduleOwnerCandidates } from "@/lib/schedule";

/** H48/H59: a speaker of an activity; the list order is the display order. */
export type SpeakerEntry = { userId: number; name: string };

const speakerEntity = (speaker: SpeakerEntry) =>
  personEntity({ id: speaker.userId, name: speaker.name, surname: null });

/** Ordered speakers. They travel with the item itself, in create and edit alike. */
export function SpeakersField({
  speakers,
  onChange,
  flat,
}: {
  speakers: SpeakerEntry[];
  onChange: (speakers: SpeakerEntry[]) => void;
  flat?: boolean;
}) {
  const { t } = useLocale();
  const source = useMemo(
    () => ({
      type: "search" as const,
      search: async (query: string) =>
        (await fetchScheduleOwnerCandidates(query)).map(personEntity),
    }),
    [],
  );
  return (
    <EntityPicker
      flat={flat}
      title={t("scheduleSpeakersLabel")}
      addLabel={t("pickerAddSpeaker")}
      searchPlaceholder={t("scheduleOwnerSearchPlaceholder")}
      items={speakers.map(speakerEntity)}
      source={source}
      onAdd={(entity) => {
        if (entity.userId === undefined) return;
        onChange([...speakers, { userId: entity.userId, name: entity.name }]);
      }}
      onRemove={(entity) =>
        onChange(speakers.filter((speaker) => speaker.userId !== entity.userId))
      }
      onMove={(from, to) => {
        if (to < 0 || to >= speakers.length) return;
        const next = [...speakers];
        next.splice(to, 0, ...next.splice(from, 1));
        onChange(next);
      }}
    />
  );
}

type CompanyOption = { id: number; name: string };

/** Companies linked to an activity, chosen from the staff list. */
export function CompaniesField({
  enterpriseIds,
  onChange,
  flat,
}: {
  enterpriseIds: number[];
  onChange: (enterpriseIds: number[]) => void;
  flat?: boolean;
}) {
  const { t } = useLocale();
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

  const source = useMemo(
    () => ({ type: "options" as const, options: options?.map(companyEntity) ?? null }),
    [options],
  );
  if (failed || (options !== null && options.length === 0)) return null;
  return (
    <EntityPicker
      flat={flat}
      title={t("scheduleCompaniesLabel")}
      addLabel={t("pickerAddCompany")}
      searchPlaceholder={t("scheduleCompaniesLabel")}
      items={(options ?? [])
        .filter((company) => enterpriseIds.includes(company.id))
        .map(companyEntity)}
      source={source}
      onAdd={(entity) => {
        const id = Number(entity.key.slice("company:".length));
        if (!enterpriseIds.includes(id)) onChange([...enterpriseIds, id]);
      }}
      onRemove={(entity) => onChange(enterpriseIds.filter((id) => `company:${id}` !== entity.key))}
    />
  );
}
