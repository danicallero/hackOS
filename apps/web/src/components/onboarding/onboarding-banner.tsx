"use client";

import { ListChecksIcon } from "@phosphor-icons/react/dist/csr/ListChecks";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShellBanner } from "@/components/layout/shell-banner";
import { Button } from "@/components/ui/button";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { forPerson, ONBOARDING_PATH, openSteps, readOnboarding } from "@/lib/onboarding";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import { cn } from "@/lib/utils";

function useOnboardingBannerState() {
  const { me } = useSessionContext();
  const pathname = usePathname();
  const eligible =
    Boolean(me?.hasEventAccess && me.emailVerified) && !pathname.startsWith(ONBOARDING_PATH);
  const state = useServerResource(["me", "onboarding"], (signal) => readOnboarding(signal), {
    enabled: eligible,
  });
  return { me, pathname, eligible, state };
}

/**
 * Holds the page out of sight until the onboarding read settles, so the banner
 * above it never pushes content after first paint (H72). The page still mounts
 * and fetches in parallel; a failed read settles it too.
 */
export function OnboardingSettled({ children }: { children: React.ReactNode }) {
  const { eligible, state } = useOnboardingBannerState();
  const pending = eligible && !state.data && !state.error;
  return (
    <div className={cn("contents", pending && "invisible")} inert={pending}>
      {children}
    </div>
  );
}

/**
 * Stays in the app while the onboarding journey still has steps to answer
 * (pending, or put off with Later), so leaving it never loses the way back.
 * Nothing is shown once everything is answered, skipped or declined.
 */
export function OnboardingBanner() {
  const { t } = useLocale();
  const { me, pathname, eligible, state } = useOnboardingBannerState();
  if (!eligible || !me || !state.data) return null;
  if (openSteps(forPerson(state.data, me)).length === 0) return null;
  return (
    <ShellBanner
      tone="info"
      icon={<ListChecksIcon aria-hidden="true" className="text-primary size-4 shrink-0" />}
      action={
        <Button asChild variant="outline">
          <Link href={withReturnPath(ONBOARDING_PATH, pathname)}>{t("onboardingContinue")}</Link>
        </Button>
      }
    >
      {t("onboardingBanner")}
    </ShellBanner>
  );
}
