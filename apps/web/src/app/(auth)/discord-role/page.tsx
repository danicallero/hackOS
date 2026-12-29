"use client";

import type { DiscordAccountStatus } from "@hackos/shared/campaigns";
import { discordReturnOf } from "@hackos/shared/discord-link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { Celebration } from "@/components/common/celebration";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyArt } from "@/components/common/empty-art";
import { RoleDot } from "@/components/common/role-dot";
import { SubmitButton } from "@/components/common/submit-button";
import { Hint } from "@/components/ui/hint";
import { LinkButton } from "@/components/ui/link-button";
import { discordReturnPath, openDiscordLink } from "@/lib/account-link";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";

const API = "/api/me/discord";
const PAGE = "/discord-role";

/** H43, #2155 */
export default function DiscordRolePage() {
  const { t } = useLocale();
  const { me, status } = useSessionContext();
  if (status === "loading") return <AuthLoading />;
  if (me) return <MyRoles />;
  return (
    <AuthCard
      title={t("discordRoleTitle")}
      description={t("discordRoleSignIn")}
      contentClassName="flex flex-col gap-3"
    >
      <LinkButton href={withReturnPath("/login", PAGE)}>{t("signIn")}</LinkButton>
      <LinkButton variant="outline" href={withReturnPath("/signup", PAGE)}>
        {t("createAccount")}
      </LinkButton>
    </AuthCard>
  );
}

/** What Discord sent back. It works once, so it leaves the address before anything else. */
function takeAnswer(): { code: string; state: string } | "cancelled" | null {
  const { searchParams } = new URL(window.location.href);
  const [code, state] = [searchParams.get("code"), searchParams.get("state")];
  const isCancelled = searchParams.has("error");
  if (code || isCancelled) window.history.replaceState(null, "", PAGE);
  if (isCancelled) return "cancelled";
  return code && state ? { code, state } : null;
}

const readRoles = async () => {
  const now = await api.get<DiscordAccountStatus>(API);
  return now.isAvailable && now.username
    ? await api.post<DiscordAccountStatus>(`${API}/check`)
    : now;
};

const hasEveryRole = ({ roles }: DiscordAccountStatus) =>
  roles.length > 0 && roles.every(({ status }) => status === "given");

function MyRoles() {
  const { t } = useLocale();
  const router = useRouter();
  const [account, setAccount] = useState<DiscordAccountStatus>();
  const [error, setError] = useState<{ message: string; cause?: unknown }>();
  const [pending, setPending] = useState(false);
  const [isCelebrating, setIsCelebrating] = useState(false);
  const hasStarted = useRef(false);

  const fail = useCallback(
    (cause: unknown, otherwise: MessageKey) =>
      setError({ message: apiErrorText(cause, t, t(otherwise)), cause }),
    [t],
  );

  const load = useCallback(async () => {
    setPending(true);
    setError(undefined);
    const returnTo = discordReturnOf(new URLSearchParams(window.location.search).get("state"));
    const answer = takeAnswer();
    // The app takes its own answers before this page opens (proxy.ts).
    if (answer && returnTo && returnTo !== "app") {
      const result =
        answer === "cancelled"
          ? answer
          : await api.post(API, answer).then(
              () => "linked" as const,
              () => "failed" as const,
            );
      router.replace(discordReturnPath(returnTo, result));
      return;
    }
    if (answer === "cancelled") setError({ message: t("discordRoleCancelled") });
    let linked: DiscordAccountStatus | null = null;
    try {
      if (answer && answer !== "cancelled") {
        linked = await api.post<DiscordAccountStatus>(API, answer).catch((failure) => {
          fail(failure, "couldNotLinkDiscord");
          return null;
        });
      }
      const now = await readRoles();
      // The bot answers in a moment and forgets which channel and command it was.
      setAccount(linked ? { ...now, asked: linked.asked, serverUrl: linked.serverUrl } : now);
      setIsCelebrating(linked !== null && hasEveryRole(now));
    } catch (failure) {
      fail(failure, "couldNotGetDiscordRole");
    }
    setPending(false);
  }, [t, fail, router]);

  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;
    void load();
  }, [load]);

  async function connect() {
    setPending(true);
    setError(undefined);
    try {
      await openDiscordLink();
    } catch (failure) {
      fail(failure, "couldNotLinkDiscord");
      setPending(false);
    }
  }

  if (!account && !error) return <AuthLoading />;
  const { isAvailable = false, username = null, serverUrl = null, roles = [] } = account ?? {};
  const isClosed = account && !isAvailable;
  const isDone = account !== undefined && hasEveryRole(account);
  const doneTitle = t("discordRoleDone", { count: roles.length });
  const isForQueue = username !== null && account?.asked === "queue" && roles.length === 0;
  return (
    <AuthCard
      title={isDone ? doneTitle : isForQueue ? t("discordLinkedDone") : t("discordRoleTitle")}
      description={username ? `@${username}` : undefined}
      contentClassName="space-y-(--space-within-section)"
    >
      {isCelebrating && (
        <Celebration
          title={doneTitle}
          description={roles.map(({ name }) => name).join(", ")}
          onDone={() => setIsCelebrating(false)}
        />
      )}
      {(isDone || isForQueue) && (
        <div className="flex justify-center">
          <EmptyArt kind="party" />
        </div>
      )}
      {error && (
        <ContextualError
          message={error.message}
          error={error.cause}
          onRetry={account ? undefined : load}
          retrying={pending}
        />
      )}
      {isClosed && <Hint>{t("discordRolesClosed")}</Hint>}
      {isForQueue && <Hint>{t("discordQueueReady")}</Hint>}
      {account && username && !isForQueue && <RoleList {...account} />}
      {isAvailable && !username && <Hint>{t("discordRoleConnectDesc")}</Hint>}
      <div className="space-y-2">
        {username && serverUrl && (
          <LinkButton className="w-full" href={serverUrl}>
            {t("discordRoleBack")}
          </LinkButton>
        )}
        {isAvailable && !username && (
          <SubmitButton className="w-full" pending={pending} onClick={connect}>
            {t("discordRoleConnect")}
          </SubmitButton>
        )}
        {!pending && !isAvailable && (
          <LinkButton className="w-full" variant="ghost" href="/">
            {t("backHome")}
          </LinkButton>
        )}
      </div>
    </AuthCard>
  );
}

const STATUSES: Record<DiscordAccountStatus["roles"][number]["status"], MessageKey> = {
  given: "discordRoleStatus_given",
  pending: "discordRoleStatus_pending",
  outside: "discordRoleStatus_outside",
};

function RoleList(account: DiscordAccountStatus) {
  const { t } = useLocale();
  const { isAvailable, roles } = account;
  const isDone = hasEveryRole(account);
  if (roles.length > 0) {
    return (
      <ul className="divide-y divide-border border-y border-border">
        {roles.map(({ id, name, color, status }) => (
          <li key={id} className="flex items-baseline justify-between gap-4 py-3">
            <span className="type-label flex items-center gap-2">
              <RoleDot color={color} />
              {name}
            </span>
            {!isDone && (
              <span className="text-right text-sm text-muted-foreground">
                {t(STATUSES[status])}
              </span>
            )}
          </li>
        ))}
      </ul>
    );
  }
  if (!isAvailable) return null;
  return (
    <div className="space-y-1">
      <p className="type-label">{t("discordRoleNothing")}</p>
      <Hint>{t("discordRoleNothingDesc")}</Hint>
    </div>
  );
}
