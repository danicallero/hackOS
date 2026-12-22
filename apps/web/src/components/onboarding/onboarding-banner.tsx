"use client";

import { ListChecksIcon } from "@phosphor-icons/react/dist/csr/ListChecks";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShellBanner } from "@/components/common/shell-banner";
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
 * H72: holds the page hidden until the onboarding read settles, so the banner never pushes content
 * after first paint. The page still mounts and fetches in parallel.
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

/** Stays while steps are pending or put off, so leaving the journey never loses the way back. */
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
