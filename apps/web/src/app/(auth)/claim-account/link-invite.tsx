"use client";

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard, OrDivider } from "@/components/auth/auth-card";
import { AuthFormError } from "@/components/auth/auth-fields";
import { SubmitButton } from "@/components/common/submit-button";
import { NO_SHIRT_SIZE, ShirtSizeSelect } from "@/components/profile/shirt-size-select";
import { Button } from "@/components/ui/button";
import { ApiError, api } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { signOut } from "@/lib/auth-client";
import { type Translate, useLocale } from "@/lib/i18n";
import { destinationForKind } from "@/lib/invite-destination";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { InviteLookup, Me } from "@/lib/types";

function linkErrorText(error: ApiError, t: Translate): string {
  if (apiErrorReason(error) === ERROR_REASONS.REPRESENTATIVE_LIMIT_REACHED) {
    return t("apiError_representative_limit_reached");
  }
  if (error.status === 403) return t("inviteEmailMismatch");
  if (error.status === 404 || error.status === 409) return t("inviteUnavailable");
  const field = (error.details as { field?: unknown } | undefined)?.field;
  if (error.status === 400 && field === "shirtSize") return t("shirtSizeRequiredDesc");
  return t("couldNotLinkAccount");
}

/**
 * An invite opened while signed in: use it on this account, or, for a reusable
 * link, create another. An email-bound invite for a different address only
 * offers sign-out to the invited one (H9, H10).
 */
export function LinkInvite({
  lookup,
  me,
  token,
  onCreateInstead,
}: {
  lookup: InviteLookup;
  me: Me;
  token: string;
  onCreateInstead: () => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const { refresh } = useSessionContext();
  const [shirtSize, setShirtSize] = useState(NO_SHIRT_SIZE);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const boundEmail = lookup.reusable ? null : lookup.email;
  const wrongAccount = boundEmail !== null && boundEmail.toLowerCase() !== me.email.toLowerCase();
  const needsShirtSize = lookup.requireShirtSize && !me.shirtSize;
  const name = [me.name, me.surname].filter(Boolean).join(" ") || me.email;

  async function run(action: () => Promise<void>, failure: (err: unknown) => string) {
    setError(undefined);
    setPending(true);
    try {
      await action();
    } catch (err) {
      setError(failure(err));
      setPending(false);
    }
  }

  const signOutToInvitedAccount = () =>
    run(
      async () => {
        const result = await signOut();
        if (result.error) throw new Error(result.error.message);
        const login = withReturnPath("/login", `/claim-account?token=${encodeURIComponent(token)}`);
        router.push(`${login}&email=${encodeURIComponent(boundEmail ?? "")}`);
      },
      () => t("couldNotSignOut"),
    );

  const linkAccount = () =>
    run(
      async () => {
        const { enterpriseId } = await api.post<{ enterpriseId: number | null }>(
          "/api/invites/link-account",
          { token, ...(shirtSize !== NO_SHIRT_SIZE ? { shirtSize } : {}) },
        );
        await refresh();
        // H9, H44: the invite has done its job, so Back must not return to it.
        if (enterpriseId === null) {
          router.replace(destinationForKind(lookup.kind));
          return;
        }
        if (lookup.enterpriseName)
          toast.success(t("inviteLinkedEnterprise", { enterprise: lookup.enterpriseName }));
        router.replace(`/enterprises/${enterpriseId}`);
      },
      (err) => (err instanceof ApiError ? linkErrorText(err, t) : t("couldNotLinkAccount")),
    );

  return (
    <AuthCard
      title={t("inviteOpenedAs", { name })}
      header={<p className="text-muted-foreground text-sm break-all">{me.email}</p>}
      contentClassName="space-y-(--page-section-gap)"
    >
      {wrongAccount ? (
        <p className="text-sm">{t("inviteForOtherEmail", { email: boundEmail })}</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {lookup.enterpriseName && (
            <li>{t("inviteLinkAddsEnterprise", { enterprise: lookup.enterpriseName })}</li>
          )}
          {lookup.roleNames.length > 0 && (
            <li>{t("inviteLinkAddsRoles", { roles: lookup.roleNames.join(", ") })}</li>
          )}
        </ul>
      )}
      {!wrongAccount && needsShirtSize && (
        <div className="space-y-2">
          <label htmlFor="link-shirt-size" className="type-label">
            {t("shirtSize")}
          </label>
          <ShirtSizeSelect id="link-shirt-size" value={shirtSize} onValueChange={setShirtSize} />
        </div>
      )}
      <AuthFormError message={error} />
      <SubmitButton
        className="w-full"
        pending={pending}
        disabled={!wrongAccount && needsShirtSize && shirtSize === NO_SHIRT_SIZE}
        onClick={wrongAccount ? signOutToInvitedAccount : linkAccount}
      >
        {wrongAccount ? t("signOutAndSignIn") : t("addToThisAccount")}
      </SubmitButton>
      {boundEmail === null && (
        <>
          <OrDivider />
          <Button variant="outline" className="w-full" onClick={onCreateInstead}>
            {t("createNewAccountInstead")}
          </Button>
        </>
      )}
    </AuthCard>
  );
}
