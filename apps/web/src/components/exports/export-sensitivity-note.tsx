import { useLocale } from "@/lib/i18n";

export function ExportSensitivityNote() {
  const { t } = useLocale();

  return (
    <span className="text-muted-foreground text-xs font-medium">{t("exportContainsPii")}</span>
  );
}
