import { ActionButton, EmptyState } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";

export function NoResultsState({
  onClear,
  inline = false,
}: {
  onClear?: () => void;
  /** Inside a picker or a sheet, where the mascot is out of place. */
  inline?: boolean;
}) {
  const { t } = useLocale();
  return (
    <EmptyState
      icon="magnifyingglass"
      art={inline ? undefined : "search"}
      title={t("scannerNoResults")}
      action={onClear ? <ActionButton label={t("scheduleFilterClear")} onPress={onClear} /> : null}
    />
  );
}
