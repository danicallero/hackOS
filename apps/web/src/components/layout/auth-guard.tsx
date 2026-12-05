"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Spinner } from "@/components/common/spinner";
import { PendingRemovalScreen } from "@/components/layout/pending-removal-screen";
import { OnboardingEntry } from "@/components/onboarding/onboarding-entry";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";

/**
 * Gates the authed area. While the session resolves we show a spinner; if the
 * user isn't authenticated we bounce them to /login. The API is still the real
 * authority — this only keeps unauthenticated users out of the shell.
 *
 * The page the person was trying to reach is carried through as `next`
 * (#188): a deep link into the app while logged out — including an
 * already-used verification link, which Better Auth answers as success
 * without auto-signing in (H2) — must not silently strand the person on a
 * bare /login with no way back to what they were doing. Read straight from
 * `window.location` (rather than `useSearchParams`) so this global guard
 * doesn't force every authenticated page into a Suspense boundary.
 */
export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { me, refresh, status, error } = useSessionContext();
  const router = useRouter();
  const { t } = useLocale();
  // #1367: a stalled or failing API is not a sign-out. Say so and offer Retry.
  const unreachable =
    status === "unauthenticated" &&
    error !== null &&
    (!(error instanceof ApiError) || error.status === 429 || error.status >= 500);

  useEffect(() => {
    if (status === "unauthenticated" && !unreachable) {
      const here = `${window.location.pathname}${window.location.search}`;
      router.replace(withReturnPath("/login", here));
    }
  }, [status, unreachable, router]);

  if (unreachable) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-4">
        <ContextualError
          className="max-w-md"
          message={apiErrorText(error, t, t("pageCouldNotLoad"))}
          onRetry={() => void refresh()}
        />
      </main>
    );
  }

  if (status !== "authenticated") {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Spinner className="size-6" />
      </div>
    );
  }
  if (me?.accountState === "removal_pending" && me.removal) {
    return <PendingRemovalScreen removal={me.removal} onRefresh={refresh} refreshError={error} />;
  }
  return <OnboardingEntry>{children}</OnboardingEntry>;
}
