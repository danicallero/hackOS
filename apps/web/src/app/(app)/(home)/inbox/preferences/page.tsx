"use client";

import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import { useLocale } from "@/lib/i18n";
import { PreferencesTab } from "../inbox-tabs";

/** H51 */
export default function InboxPreferencesPage() {
  const { t } = useLocale();
  return (
    <>
      <PageHeader
        title={t("notificationSettings")}
        context={<BackLink href="/inbox" label={t("inbox")} />}
      />
      <div className="max-w-200">
        <PreferencesTab />
      </div>
    </>
  );
}
