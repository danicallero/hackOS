"use client";

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard, OrDivider } from "@/components/auth/auth-card";
import { AuthFormError } from "@/components/auth/auth-fields";
import { SubmitButton } from "@/components/common/submit-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { NO_SHIRT_SIZE, ShirtSizeSelect } from "@/components/profile/shirt-size-select";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { Surface } from "@/components/ui/surface";
import { ApiError, api } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { signOut } from "@/lib/auth-client";
import { type Translate, useLocale } from "@/lib/i18n";
import { destinationForKind } from "@/lib/invite-destination";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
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

/** H9, H10 */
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
  const [sizeMissing, setSizeMissing] = useState(false);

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
        if (result.error) throw new Error();
        const login = withReturnPath("/login", `/claim-account?token=${encodeURIComponent(token)}`);
        router.push(`${login}&email=${encodeURIComponent(boundEmail ?? "")}`);
      },
      () => t("couldNotSignOut"),
    );

  const linkAccount = () => {
    if (needsShirtSize && shirtSize === NO_SHIRT_SIZE) {
      setSizeMissing(true);
      document.getElementById("link-shirt-size")?.focus();
      return;
    }
    return run(
      async () => {
        const { enterpriseId } = await api.post<{ enterpriseId: number | null }>(
          "/api/invites/link-account",
          { token, ...(shirtSize !== NO_SHIRT_SIZE ? { shirtSize } : {}) },
        );
        await refresh();
        // H9, H44: the invite is used up, so Back must not return to it.
        if (enterpriseId === null) {
          router.replace(destinationForKind(lookup.kind));
          return;
        }
        if (lookup.enterpriseName)
          toast.success(t("inviteLinkedEnterprise", { enterprise: lookup.enterpriseName }));
        router.replace(sponsorLogisticsHref("company", enterpriseId));
      },
      (err) => (err instanceof ApiError ? linkErrorText(err, t) : t("couldNotLinkAccount")),
    );
  };

  return (
    <AuthCard
      title={
        wrongAccount
          ? t("inviteOtherAccount")
          : lookup.enterpriseName
            ? t("inviteJoinEnterprise", { enterprise: lookup.enterpriseName })
            : t("inviteAcceptTitle")
      }
      description={
        wrongAccount
          ? t("inviteForOtherEmail", { email: boundEmail })
          : lookup.roleNames.length > 0 &&
            t("inviteLinkAddsRoles", { roles: lookup.roleNames.join(", ") })
      }
      contentClassName="space-y-(--space-within-section)"
    >
      <Surface padding="compact" className="flex items-center gap-3">
        <UserAvatar userId={me.id} decorative name={name} image={me.image} className="size-10" />
        <div className="min-w-0">
          <p className="truncate type-label">{name}</p>
          {name !== me.email && <p className="type-meta break-all">{me.email}</p>}
        </div>
      </Surface>
      {!wrongAccount && needsShirtSize && (
        <div className="space-y-2">
          <Label htmlFor="link-shirt-size" required>
            {t("shirtSize")}
          </Label>
          <ShirtSizeSelect
            id="link-shirt-size"
            value={shirtSize}
            onValueChange={(size) => {
              setShirtSize(size);
              setSizeMissing(false);
            }}
            aria-required
            aria-invalid={sizeMissing}
            aria-describedby={sizeMissing ? "link-shirt-size-error" : undefined}
          />
          {sizeMissing && <FieldError id="link-shirt-size-error">{t("fieldRequired")}</FieldError>}
        </div>
      )}
      <AuthFormError message={error} />
      <SubmitButton
        className="w-full"
        pending={pending}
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
