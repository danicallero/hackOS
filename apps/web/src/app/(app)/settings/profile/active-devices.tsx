"use client";

import { RequestTimeoutError } from "@hackos/shared/request-timeout";
import { DesktopIcon } from "@phosphor-icons/react/dist/csr/Desktop";
import { DeviceMobileIcon } from "@phosphor-icons/react/dist/csr/DeviceMobile";
import { SignOutIcon } from "@phosphor-icons/react/dist/csr/SignOut";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { LoadFailure } from "@/components/common/load-failure";
import { PageRow, RowList } from "@/components/common/page-section";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useServerResource } from "@/hooks/use-server-resource";
import { ApiError, api } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { authClient } from "@/lib/auth-client";
import { formatEventDate } from "@/lib/datetime";
import type { Translate } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

interface DeviceSession {
  token: string;
  userAgent?: string | null;
  updatedAt: Date | string;
}

// `hackOS/42 (iPhone 15 Pro; iOS 18.1)` (apps/mobile/lib/client-build.ts); older builds send the
// platform default.
const APP_USER_AGENT = /^hackOS(?:\/\S+)? \(([^;)]+)/;

export function deviceName(userAgent: string | null | undefined): string {
  if (!userAgent) return "";
  const appModel = APP_USER_AGENT.exec(userAgent)?.[1]?.trim();
  if (appModel) return `hackOS app, ${appModel}`;
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Firefox\//.test(userAgent)
      ? "Firefox"
      : /Chrome\//.test(userAgent)
        ? "Chrome"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : /Expo|okhttp|CFNetwork/i.test(userAgent)
            ? "hackOS app"
            : "";
  const os = /iPhone|iPad|iOS/.test(userAgent)
    ? "iOS"
    : /Android/.test(userAgent)
      ? "Android"
      : /Mac OS X|Macintosh/.test(userAgent)
        ? "macOS"
        : /Windows/.test(userAgent)
          ? "Windows"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "";
  return [browser, os].filter(Boolean).join(", ");
}

const isMobile = (userAgent: string | null | undefined) =>
  /iPhone|iPad|Android|Expo|okhttp|CFNetwork|^hackOS\b/i.test(userAgent ?? "");

export function failureReason(error: unknown, t: Translate): string {
  if (!(error instanceof ApiError) && !(error instanceof RequestTimeoutError))
    return t("apiErrorNetwork");
  return apiErrorText(error, t, t("apiErrorRequestRefused"));
}

type Revocation = { url: string; token?: string; name?: string; success: string };

export function ActiveDevices() {
  const { t, language } = useLocale();
  const [busy, setBusy] = useState(false);
  // H28: a session older than a day re-authenticates before signing others out.
  const [reauth, setReauth] = useState<Revocation | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const {
    data,
    error: loadError,
    reload,
  } = useServerResource(["auth", "devices"], async (signal) => {
    const [sessions, active] = await Promise.all([
      api.get<DeviceSession[]>("/api/auth/list-sessions", { cache: "no-store", signal }),
      authClient.getSession(),
    ]);
    return { sessions, current: active.data?.session.token ?? null };
  });

  async function revoke(revocation: Revocation, withPassword?: string) {
    if (withPassword === "") {
      setPasswordError(t("accountRemovalPasswordRequired"));
      return;
    }
    setBusy(true);
    try {
      await api.post(revocation.url, {
        ...(revocation.token ? { token: revocation.token } : {}),
        ...(withPassword ? { password: withPassword } : {}),
      });
      closeReauth();
      toast.success(revocation.success, { compactTitle: t("activeDevicesTitle") });
      reload();
    } catch (error) {
      const reason = apiErrorReason(error);
      if (reason === "session_revoke_reauthentication_required") {
        setReauth(revocation);
        setReauthOpen(true);
        if (withPassword !== undefined) setPasswordError(t("accountRemovalPasswordRequired"));
      } else if (reason === "session_revoke_reauthentication_invalid") {
        setPasswordError(t("accountRemovalPasswordInvalid"));
      } else {
        closeReauth();
        toast.error(failureReason(error, t), t("couldNotSignOutDevice"));
      }
    } finally {
      setBusy(false);
    }
  }

  function closeReauth() {
    setReauthOpen(false);
    setPassword("");
    setPasswordError(null);
  }

  if (loadError)
    return (
      <LoadFailure
        title={t("couldNotLoadDevicesBecause", { reason: failureReason(loadError, t) })}
        onRetry={canRetry(loadError) ? reload : undefined}
      />
    );
  if (!data) return null;
  const { sessions, current } = data;
  const ordered = [...sessions].sort(
    (a, b) => Number(b.token === current) - Number(a.token === current),
  );
  const others = ordered.filter((session) => session.token !== current);

  return (
    <div className="space-y-3">
      <RowList>
        {ordered.map((session) => {
          const Icon = isMobile(session.userAgent) ? DeviceMobileIcon : DesktopIcon;
          const isCurrent = session.token === current;
          const name = deviceName(session.userAgent) || t("unknownDevice");
          return (
            <PageRow
              key={session.token}
              href={null}
              leading={
                <Icon aria-hidden="true" className="text-muted-foreground size-5 shrink-0" />
              }
              title={name}
              subtitle={
                isCurrent
                  ? null
                  : t("activeDeviceSince", {
                      when: formatEventDate(session.updatedAt, language, "dateTime"),
                    })
              }
              status={isCurrent && <StatusBadge tone="success">{t("thisDevice")}</StatusBadge>}
              trailing={
                isCurrent ? undefined : (
                  <IconButton
                    variant="ghost"
                    label={t("signOutDevice", { name })}
                    disabled={busy}
                    onClick={() =>
                      void revoke({
                        url: "/api/auth/revoke-session",
                        token: session.token,
                        name,
                        success: t("deviceSignedOut"),
                      })
                    }
                  >
                    <SignOutIcon />
                  </IconButton>
                )
              }
            />
          );
        })}
      </RowList>
      {others.length > 0 && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            void revoke({
              url: "/api/auth/revoke-other-sessions",
              success: t("devicesSignedOut"),
            })
          }
        >
          {t("signOutOtherDevices")}
        </Button>
      )}
      <AlertModal
        open={reauthOpen}
        onOpenChange={(open) => !open && closeReauth()}
        title={
          reauth?.name
            ? t("signOutDeviceQuestion", { name: reauth.name })
            : t("signOutOtherDevicesQuestion")
        }
        description={t("accountRemovalPasswordDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("signOut")}
        pending={busy}
        onConfirm={() => reauth && void revoke(reauth, password)}
      >
        <div className="space-y-2">
          <Label htmlFor="revoke-session-password" required>
            {t("accountRemovalPasswordLabel")}
          </Label>
          <Input
            id="revoke-session-password"
            aria-required
            aria-describedby={passwordError ? "revoke-session-password-error" : undefined}
            aria-invalid={passwordError ? true : undefined}
            autoComplete="current-password"
            autoFocus
            maxLength={128}
            onChange={(event) => {
              setPassword(event.target.value);
              setPasswordError(null);
            }}
            type="password"
            value={password}
          />
          {passwordError ? (
            <FieldError id="revoke-session-password-error">{passwordError}</FieldError>
          ) : null}
        </div>
      </AlertModal>
    </div>
  );
}
