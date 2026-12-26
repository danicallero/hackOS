import { PageState } from "@/components/common/page-state";
import { useLocale } from "@/lib/i18n";

/** #298 */
export function AccessDenied({ ask }: { ask: string }) {
  const { t } = useLocale();
  return <PageState art="locked" title={t("noAccessTitle")} description={ask} />;
}
