import { ActionButton, EmptyState } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";

export function NoResultsState({ onClear }: { onClear?: () => void }) {
  const { t } = useLocale();
  return (
    <EmptyState
      icon="magnifyingglass"
      title={t("scannerNoResults")}
      action={onClear ? <ActionButton label={t("scheduleFilterClear")} onPress={onClear} /> : null}
    />
  );
}
