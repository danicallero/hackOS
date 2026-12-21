"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { useLocale } from "@/lib/i18n";
import { withReturnPath } from "@/lib/return-path";
import { useCan } from "@/lib/session";

/** Where an eligible helper publishes their profile; null once it is published or when they cannot offer help (H61, H66). */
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

/** H61, H66: a helper cannot claim requests until their profile is published. */
export function PublishProfileNotice({ compact = false }: { compact?: boolean }) {
  const { t } = useLocale();
  const canOffer = useCan(CAPABILITIES.HELPDESK_OFFER);
  const own = useOwnHelperProfile();
  const profile = own.data;
  const pathname = usePathname();
  const search = useSearchParams().toString();
  // Holds the notice's row until the profile settles so a late notice does not push the request down (H72).
  if (!compact && canOffer && !profile && !own.error) {
    return <div aria-hidden="true" className="min-h-control" />;
  }
  if (!canOffer || !profile?.eligible || profile.published !== false) return null;
  const href = withReturnPath(
    "/settings/profile?tab=mentoring",
    search ? `${pathname}?${search}` : pathname,
  );
  if (compact) {
    return (
      <Button asChild variant="outline" title={t("helpDeskPublishToClaim")}>
        <Link href={href}>{t("helpDeskPublishProfile")}</Link>
      </Button>
    );
  }
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="type-label">{t("helpDeskPublishToClaim")}</p>
      <Button asChild>
        <Link href={href}>{t("helpDeskPublishProfile")}</Link>
      </Button>
    </div>
  );
}
