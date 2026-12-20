"use client";

import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { Spinner } from "@/components/common/spinner";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

/**
 * First logistics screen a user can open, in priority order. Overview readers
 * land on the live dashboard rather than a second copy of its figures (T5).
 */
const SCREENS: { href: string; capability: Capability }[] = [
  { href: "/logistics/stats?tab=during", capability: CAPABILITIES.LOGISTICS_STATS },
  { href: "/logistics/presence", capability: CAPABILITIES.ACCREDIT_SCAN },
  { href: "/logistics/presence", capability: CAPABILITIES.PRESENCE_SCAN },
  { href: "/logistics/activities", capability: CAPABILITIES.ACTIVITY_SCAN },
  { href: "/logistics/rsvps", capability: CAPABILITIES.MEAL_PLANS_EXPORT },
];

export default function LogisticsIndexPage() {
  const router = useRouter();
  const { t } = useLocale();
  const { status, can } = useSessionContext();
  const target = SCREENS.find((s) => can(s.capability))?.href;

  useEffect(() => {
    if (status === "loading") return;
    if (target) router.replace(target);
  }, [status, target, router]);

  if (status !== "loading" && !target) {
    return <AccessDenied ask={t("logisticsDeniedDesc")} />;
  }

  return (
    <div className="flex justify-center py-16">
      <Spinner className="size-6" />
    </div>
  );
}
