"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyArt } from "@/components/common/empty-art";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { useNow } from "@/hooks/use-now";
import { ApiError, api } from "@/lib/api";
import { canRetry, errorText } from "@/lib/api-error-text";
import { signOut } from "@/lib/auth-client";
import { useLocale } from "@/lib/i18n";
import { clearAccountRemovalProgress } from "@/lib/privacy-removal";
import type { Me } from "@/lib/types";

type RemovalState = Exclude<Me["removal"], null>;

export function PendingRemovalScreen({
  removal,
  onRefresh,
  refreshError,
}: {
  removal: RemovalState;
  onRefresh: () => Promise<void>;
  refreshError?: Error | null;
}) {
  const { t } = useLocale();
  const now = useNow(1_000);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshFailure, setRefreshFailure] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);
  const refreshInFlight = useRef(false);
  const expiresAt = removal.expiresAt ? Date.parse(removal.expiresAt) : Number.NaN;
  const secondsRemaining = Number.isFinite(expiresAt)
    ? Math.max(0, Math.ceil((expiresAt - now) / 1_000))
    : null;
  const countdown = useMemo(
    () =>
      secondsRemaining == null
        ? t("accountRemovalExpiryUnknown")
        : formatCountdown(secondsRemaining),
    [secondsRemaining, t],
  );
  const refreshCause = refreshFailure ?? refreshError;
  const pendingExit = removal.status === "pending_exit";
  const processing = removal.status === "processing" || secondsRemaining === 0;
  const canCancel = pendingExit && !processing;

  const refresh = useCallback(async () => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    setRefreshing(true);
    try {
      await onRefresh();
      setRefreshFailure(null);
    } catch (cause) {
      // A failed refresh is not a sign-out: AuthGuard redirects only on a confirmed 401.
      setRefreshFailure(cause);
    } finally {
      refreshInFlight.current = false;
      setRefreshing(false);
    }
  }, [onRefresh]);

  useEffect(() => {
    const refreshTimer = setInterval(() => void refresh(), 15_000);
    return () => clearInterval(refreshTimer);
  }, [refresh]);

  useEffect(() => {
    if (secondsRemaining === 0) void refresh();
  }, [refresh, secondsRemaining]);

  async function cancel() {
    if (!canCancel || cancelling) return;
    setCancelling(true);
    setError(null);
    try {
      await api.post<{ status: "cancelled" }>("/api/me/anonymize/cancel", {});
      clearAccountRemovalProgress();
      setCancelOpen(false);
      await refresh();
    } catch (cause) {
      if (
        cause instanceof ApiError &&
        ["removal_expired", "removal_exit_recorded", "removal_not_cancellable"].includes(cause.code)
      ) {
        setCancelOpen(false);
        await refresh();
      } else {
        setError(errorText(cause, t, t("accountRemovalCancelError")));
      }
    } finally {
      setCancelling(false);
    }
  }

  async function endSession() {
    if (signingOut) return;
    setSigningOut(true);
    setError(null);
    try {
      const result = await signOut();
      if (result.error) throw new Error(t("couldNotSignOut"));
      window.location.assign("/login");
    } catch (cause) {
      setError(errorText(cause, t, t("couldNotSignOut")));
      setSigningOut(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-8">
      <Surface
        as="section"
        padding="spacious"
        aria-labelledby="pending-removal-title"
        className="w-full max-w-lg space-y-(--space-within-section) shadow-floating"
      >
        <EmptyArt kind="goodbye" className="mx-auto mt-4" />
        <div className="space-y-2 text-center">
          <h1 id="pending-removal-title" className="type-page-title text-balance">
            {t(processing ? "accountRemovalProcessingTitle" : "accountRemovalPendingTitle")}
          </h1>
          <p className="text-muted-foreground text-pretty">
            {t(
              processing
                ? "accountRemovalProcessingDescription"
                : "accountRemovalPendingDescription",
            )}
          </p>
        </div>

        <Alert variant="destructive" role="status">
          {t(processing ? "accountRemovalProcessingBody" : "accountRemovalPendingBody")}
        </Alert>

        {!processing && (
          <div>
            <p className="text-muted-foreground text-sm">{t("accountRemovalExpiryLabel")}</p>
            <p className="mt-1 font-mono type-figure">{countdown}</p>
            <p className="text-muted-foreground mt-1 text-sm">{t("accountRemovalExpiryHint")}</p>
          </div>
        )}

        {Boolean(error || refreshCause) && (
          <ContextualError message={error ?? t("accountRemovalRefreshError")} />
        )}

        {Boolean(refreshCause) && canRetry(refreshCause) && (
          <Button
            type="button"
            variant="outline"
            disabled={refreshing}
            onClick={() => void refresh()}
            loading={refreshing}
          >
            {t("retry")}
          </Button>
        )}

        {!processing && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              disabled={!canCancel || cancelling}
              onClick={() => setCancelOpen(true)}
            >
              {t("accountRemovalCancel")}
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm">
          <Link href="/privacy" className="text-muted-foreground underline underline-offset-2">
            {t("privacyPolicy")}
          </Link>
          <Button
            type="button"
            variant="ghost"
            disabled={signingOut}
            onClick={() => void endSession()}
            loading={signingOut}
          >
            {t("signOut")}
          </Button>
        </div>
      </Surface>

      <AlertModal
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={t("accountRemovalCancelTitle")}
        description={t("accountRemovalCancelBody")}
        cancelLabel={t("keepAnonymization")}
        confirmLabel={t("accountRemovalCancel")}
        pending={cancelling}
        onConfirm={() => void cancel()}
      />
    </main>
  );
}

function formatCountdown(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${hours}h ${minutes.toString().padStart(2, "0")}m`
    : `${minutes}m ${seconds.toString().padStart(2, "0")}s`;
}
