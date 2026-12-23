"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthCard, AuthLoading } from "@/components/auth/auth-card";
import { LinkButton } from "@/components/ui/link-button";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import type { InviteLookup } from "@/lib/types";
import { CreateAccount } from "./create-account";
import { LinkInvite } from "./link-invite";

/** H9/H10 */
function ClaimInner() {
  const { t } = useLocale();
  const token = useSearchParams().get("token");
  const { me, status } = useSessionContext();
  const [lookup, setLookup] = useState<InviteLookup | null | "error">(null);
  const [createInstead, setCreateInstead] = useState(false);

  useEffect(() => {
    if (!token) {
      setLookup("error");
      return;
    }
    api
      .get<InviteLookup>("/api/invites/lookup", { query: { token } })
      .then(setLookup)
      .catch(() => setLookup("error"));
  }, [token]);

  if (token && (lookup === null || status === "loading")) return <AuthLoading />;

  if (!token || lookup === null || lookup === "error" || lookup.expired) {
    return (
      <AuthCard title={t("inviteUnavailable")} description={t("inviteUnavailableHelp")}>
        <LinkButton variant="outline" className="w-full" href="/login">
          {t("backToSignIn")}
        </LinkButton>
      </AuthCard>
    );
  }

  if (lookup.representativeLimitReached) {
    return (
      <AuthCard
        title={t("inviteUnavailable")}
        description={t("apiError_representative_limit_reached")}
      >
        <LinkButton variant="outline" className="w-full" href="/login">
          {t("backToSignIn")}
        </LinkButton>
      </AuthCard>
    );
  }

  const signedIn = status === "authenticated" && me !== null;
  const emailBound = !lookup.reusable;
  if (signedIn && (emailBound || !createInstead)) {
    return (
      <LinkInvite
        lookup={lookup}
        me={me}
        token={token}
        onCreateInstead={() => setCreateInstead(true)}
      />
    );
  }
  return (
    <CreateAccount
      lookup={lookup}
      token={token}
      signedIn={signedIn}
      onLinkInstead={() => setCreateInstead(false)}
    />
  );
}

export default function ClaimAccountPage() {
  return (
    <Suspense>
      <ClaimInner />
    </Suspense>
  );
}
