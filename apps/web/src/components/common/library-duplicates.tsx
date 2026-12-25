"use client";

import { ArrowsMergeIcon } from "@phosphor-icons/react/dist/csr/ArrowsMerge";
import { Alert, AlertAction } from "@/components/ui/alert";
import type { useDuplicateReview } from "@/hooks/use-duplicate-review";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { ContextualError } from "./contextual-error";

/** H12, H16, H61: goes between the toolbar of a library and its values. */
export function LibraryDuplicates({
  duplicates: { loading, error, reload, count, open },
  listed,
}: {
  duplicates: Pick<
    ReturnType<typeof useDuplicateReview>,
    "loading" | "error" | "reload" | "count" | "open"
  >;
  /** The values are on screen: while they load or fail there is nothing to compare. */
  listed: boolean;
}) {
  const { t } = useLocale();
  if (!listed || loading) return null;
  if (error)
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotFindDuplicates"))}
        error={error}
        onRetry={reload}
      />
    );
  if (count === 0) return null;
  return (
    <Alert
      icon={<ArrowsMergeIcon weight="bold" />}
      action={<AlertAction onClick={open}>{t("review")}</AlertAction>}
    >
      {t("possibleDuplicates", { count })}
    </Alert>
  );
}
