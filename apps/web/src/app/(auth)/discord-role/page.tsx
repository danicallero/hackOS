"use client";

import type { DiscordSponsorStatus } from "@hackos/shared/campaigns";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { ContextualError } from "@/components/common/contextual-error";
import { SubmitButton } from "@/components/common/submit-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { LinkButton } from "@/components/ui/link-button";
import { Surface } from "@/components/ui/surface";
import { useEmailLinkToken } from "@/hooks/use-email-link-token";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import type { Me } from "@/lib/types";

const PATH = "/api/discord/sponsor-role";
const TOKEN_KEY = "discord-role-token";

/** The link leaves the address bar at once, so it waits here while the person signs in. */
function useDiscordToken(): string | null {
  const fromLink = useEmailLinkToken(useSearchParams().get("token"));
  const [kept, setKept] = useState<string | null>(null);
  useEffect(() => setKept(sessionStorage.getItem(TOKEN_KEY)), []);
  useEffect(() => {
    if (fromLink) sessionStorage.setItem(TOKEN_KEY, fromLink);
  }, [fromLink]);
  return fromLink ?? kept;
}

/** #1420, H43 */
function DiscordRole() {
  const { t } = useLocale();
  const token = useDiscordToken();
  const { me, status } = useSessionContext();
  if (status === "loading") return <AuthLoading />;
  if (!token) {
    return (
      <AuthCard title={t("discordRoleTitle")}>
        <ContextualError message={t("apiError_discord_link_invalid")} />
      </AuthCard>
    );
  }
  if (!me) {
    return (
      <AuthCard
        title={t("discordRoleTitle")}
        description={t("discordRoleSignIn")}
        contentClassName="flex flex-col gap-3"
      >
        <LinkButton href={withReturnPath("/login", "/discord-role")}>{t("signIn")}</LinkButton>
        <LinkButton variant="outline" href={withReturnPath("/signup", "/discord-role")}>
          {t("createAccount")}
        </LinkButton>
      </AuthCard>
    );
  }
  return <Confirm me={me} token={token} />;
}

const RESULTS: Record<DiscordSponsorStatus, { title: MessageKey; description: MessageKey }> = {
  given: { title: "discordRoleGiven", description: "discordRoleGivenDesc" },
  pending: { title: "discordRolePending", description: "discordRolePendingDesc" },
  waiting: { title: "discordRoleWaiting", description: "discordRoleWaitingDesc" },
};

function Confirm({ me, token }: { me: Me; token: string }) {
  const { t } = useLocale();
  const [discordName, setDiscordName] = useState<string>();
  const [result, setResult] = useState<DiscordSponsorStatus>();
  const [error, setError] = useState<unknown>();
  const [pending, setPending] = useState(true);

  const run = useCallback(async (action: () => Promise<void>) => {
    setPending(true);
    setError(undefined);
    try {
      await action();
    } catch (failure) {
      setError(failure);
    }
    setPending(false);
  }, []);

  const load = useCallback(
    () =>
      run(async () => {
        const { name } = await api.post<{ name: string }>(`${PATH}/account`, { token });
        setDiscordName(name);
      }),
    [run, token],
  );
  useEffect(() => void load(), [load]);

  const ask = () =>
    run(async () => {
      const { status } = await api.post<{ status: DiscordSponsorStatus }>(PATH, { token });
      sessionStorage.removeItem(TOKEN_KEY);
      setResult(status);
    });

  if (result) {
    const { title, description } = RESULTS[result];
    return <AuthCard title={t(title)} description={t(description)} />;
  }
  if (!discordName && !error) return <AuthLoading />;

  const name = [me.name, me.surname].filter(Boolean).join(" ") || me.email;
  return (
    <AuthCard title={t("discordRoleTitle")} contentClassName="space-y-(--space-within-section)">
      {discordName && (
        <>
          <Surface padding="compact" className="flex items-center gap-3">
            <UserAvatar
              userId={me.id}
              decorative
              name={name}
              image={me.image}
              className="size-10"
            />
            <div className="min-w-0">
              <p className="truncate type-label">{name}</p>
              {name !== me.email && <p className="type-meta break-all">{me.email}</p>}
            </div>
          </Surface>
          <Surface padding="compact">
            <p className="type-meta">{t("discordRoleAccount")}</p>
            <p className="break-all type-label">@{discordName}</p>
          </Surface>
        </>
      )}
      {error !== undefined && (
        <ContextualError
          message={apiErrorText(error, t, t("couldNotGetDiscordRole"))}
          error={error}
          onRetry={discordName ? ask : load}
          retrying={pending}
        />
      )}
      {discordName && (
        <SubmitButton className="w-full" pending={pending} onClick={ask}>
          {t("discordRoleConfirm")}
        </SubmitButton>
      )}
    </AuthCard>
  );
}

export default function DiscordRolePage() {
  return (
    <Suspense fallback={<AuthLoading />}>
      <DiscordRole />
    </Suspense>
  );
}
