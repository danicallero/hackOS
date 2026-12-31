import type { Href } from "expo-router";
import { RequestFeedback } from "@/components/RequestFeedback";
import { ScreenState } from "@/components/screen-state";
import { TitledPage } from "@/components/titled-page";
import { ApiError } from "@/lib/api";
import { useLocale } from "@/lib/i18n";

/** The page of an application while it loads, when it cannot be read and when there is none. */
export function ApplicationUnread({
  title,
  back,
  error,
  load,
}: {
  title: string;
  back: Href;
  error: Error | null;
  load: () => Promise<unknown>;
}) {
  const { t } = useLocale();
  return (
    <TitledPage title={title} back={back} onRefresh={load}>
      {error instanceof ApiError && error.status === 404 ? (
        <ScreenState icon="doc.text" title={t("applicationNotFound")} />
      ) : (
        <RequestFeedback
          loading={!error}
          error={error}
          message={t("couldNotLoadApplication")}
          onRetry={() => void load()}
        />
      )}
    </TitledPage>
  );
}
