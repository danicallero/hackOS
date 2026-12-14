"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { useLocale } from "@/lib/i18n";
import { withReturnPath } from "@/lib/return-path";
import { useCan } from "@/lib/session";

/** H61, H66: a helper cannot claim requests until their profile is published. */
export function PublishProfileNotice() {
  const { t } = useLocale();
  const canOffer = useCan(CAPABILITIES.HELPDESK_OFFER);
  const profile = useOwnHelperProfile().data;
  const pathname = usePathname();
  const search = useSearchParams().toString();
  if (!canOffer || !profile?.eligible || profile.published !== false) return null;
  return (
    <Alert role="status">
      <AlertTitle className="line-clamp-none">{t("helpDeskPublishToClaim")}</AlertTitle>
      <AlertDescription className="pt-2">
        <Button asChild size="sm">
          <Link
            href={withReturnPath(
              "/settings/profile?tab=mentoring",
              search ? `${pathname}?${search}` : pathname,
            )}
          >
            {t("helpDeskPublishProfile")}
          </Link>
        </Button>
      </AlertDescription>
    </Alert>
  );
}
