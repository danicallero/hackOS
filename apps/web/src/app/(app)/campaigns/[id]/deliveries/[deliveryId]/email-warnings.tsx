"use client";

import type { EmailContentWarning } from "@hackos/shared/email-content";
import { Alert } from "@/components/ui/alert";
import { emailWarningText } from "@/lib/campaign-delivery-copy";
import { useLocale } from "@/lib/i18n";

/** What the email does not keep as it was written. */
export function EmailWarnings({ warnings }: { warnings: readonly EmailContentWarning[] }) {
  const { t } = useLocale();
  if (warnings.length === 0) return null;
  return (
    <Alert variant="warning" title={t("campaignEmailWarnings")}>
      <ul className="list-disc space-y-1 pl-4">
        {warnings.map((warning) => (
          <li key={`${warning.code}-${warning.detail ?? ""}`} className="wrap-anywhere">
            {emailWarningText(warning, t)}
            {warning.detail && (
              <>
                {" "}
                {/* Whoever wrote the source chose this text: it cannot turn the rest around. */}
                <bdi className="font-mono text-xs">{warning.detail}</bdi>
              </>
            )}
            {warning.count > 1 && ` (${t("campaignEmailWarningTimes", { count: warning.count })})`}
          </li>
        ))}
      </ul>
    </Alert>
  );
}
