import { PageState } from "@/components/common/page-state";
import { useLocale } from "@/lib/i18n";

/** Capability-denied page state (issue #298); `ask` is the per-page label. */
export function AccessDenied({ ask }: { ask: string }) {
  const { t } = useLocale();
  return <PageState art="stop" title={t("noAccessTitle")} description={ask} />;
}
