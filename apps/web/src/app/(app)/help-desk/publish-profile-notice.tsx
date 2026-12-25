"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { usePathname, useSearchParams } from "next/navigation";
import { ALERT_ACTION, Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/link-button";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { useLocale } from "@/lib/i18n";
import { withReturnPath } from "@/lib/return-path";
import { useCan } from "@/lib/session";

/** H61, H66 */
export function usePublishProfileHref(): string | null {
  const canOffer = useCan(CAPABILITIES.HELPDESK_OFFER);
  const profile = useOwnHelperProfile().data;
  const pathname = usePathname();
  const search = useSearchParams().toString();
  if (!canOffer || !profile?.eligible || profile.published !== false) return null;
  return withReturnPath(
    "/settings/profile?tab=mentoring",
    search ? `${pathname}?${search}` : pathname,
  );
}

/** H61, H66 */
export function PublishProfileNotice({ compact = false }: { compact?: boolean }) {
  const { t } = useLocale();
  const canOffer = useCan(CAPABILITIES.HELPDESK_OFFER);
  const own = useOwnHelperProfile();
  const profile = own.data;
  const pathname = usePathname();
  const search = useSearchParams().toString();
  // Holds the row so a late notice does not push the request down (H72).
  if (!compact && canOffer && !profile && !own.error) {
    return <div aria-hidden="true" className="min-h-11" />;
  }
  if (!canOffer || !profile?.eligible || profile.published !== false) return null;
  const href = withReturnPath(
    "/settings/profile?tab=mentoring",
    search ? `${pathname}?${search}` : pathname,
  );
  if (compact) {
    return (
      <LinkButton variant="outline" title={t("helpDeskPublishToClaim")} href={href}>
        {t("helpDeskPublishProfile")}
      </LinkButton>
    );
  }
  return (
    <Alert
      action={
        <LinkButton {...ALERT_ACTION} href={href}>
          {t("helpDeskMySupportProfile")}
        </LinkButton>
      }
    >
      {t("helpDeskPublishToClaim")}
    </Alert>
  );
}
