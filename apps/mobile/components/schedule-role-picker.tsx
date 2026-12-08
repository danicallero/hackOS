import { useMemo } from "react";
import { EntityPicker, type PickerEntity } from "@/components/entity-picker";
import { useLocale } from "@/lib/i18n";

/** Choose among the publicly visible roles; `roles` is null while they load. */
export function ScheduleRolePicker({
  title,
  roles,
  selectedIds,
  onChange,
  emptyLabel,
}: {
  title: string;
  roles: { id: number; name: string }[] | null;
  selectedIds: number[];
  onChange: (ids: number[]) => void;
  emptyLabel?: string;
}) {
  const { t } = useLocale();
  const entities = useMemo(
    () =>
      (roles ?? []).map(
        (role): PickerEntity => ({
          key: `role:${role.id}`,
          kind: "plain",
          name: role.name,
          userId: role.id,
        }),
      ),
    [roles],
  );
  const source = useMemo(
    () => ({ type: "options" as const, options: roles === null ? null : entities }),
    [roles, entities],
  );
  const items = selectedIds.flatMap((id) => entities.filter((entity) => entity.userId === id));
  return (
    <EntityPicker
      title={title}
      addLabel={t("scheduleAudienceAdd")}
      searchPlaceholder={t("scheduleAudienceSearch")}
      items={items}
      source={source}
      onAdd={(entity) => {
        if (entity.userId !== undefined && !selectedIds.includes(entity.userId))
          onChange([...selectedIds, entity.userId]);
      }}
      onRemove={(entity) => onChange(selectedIds.filter((id) => id !== entity.userId))}
      emptyLabel={emptyLabel}
    />
  );
}
