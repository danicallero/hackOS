"use client";

import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { Spinner } from "@/components/common/spinner";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

/**
 * Kept for shared links. Overview readers land on the live dashboard, the
 * Overview destination (T5); everyone else on the first People or Programme
 * view they can open.
 */
const SCREENS: { href: string; capability: Capability }[] = [
  { href: "/logistics/stats?tab=during", capability: CAPABILITIES.LOGISTICS_STATS },
  { href: "/users?view=accreditation", capability: CAPABILITIES.ACCREDIT_SCAN },
  { href: "/users?view=presence", capability: CAPABILITIES.PRESENCE_SCAN },
  { href: "/schedule?view=attendance", capability: CAPABILITIES.ACTIVITY_SCAN },
  { href: "/schedule?view=rsvp", capability: CAPABILITIES.MEAL_PLANS_EXPORT },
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
