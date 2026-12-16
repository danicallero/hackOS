"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AccountFields, accountShape } from "@/components/auth/account-fields";
import { AuthCard, AuthCardFooter, OrDivider } from "@/components/auth/auth-card";
import { AuthForm } from "@/components/auth/auth-form";
import { SubmitButton } from "@/components/common/submit-button";
import { DietaryFields } from "@/components/profile/dietary-fields";
import { NO_SHIRT_SIZE, ShirtSizeField } from "@/components/profile/shirt-size-select";
import { Button } from "@/components/ui/button";
import { CardFooter } from "@/components/ui/card";
import { ApiError, api } from "@/lib/api";
import { signIn } from "@/lib/auth-client";
import { type Translate, useLocale } from "@/lib/i18n";
import { destinationForKind } from "@/lib/invite-destination";
import { ONBOARDING_PATH } from "@/lib/onboarding";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import type { InviteLookup } from "@/lib/types";

function claimSchema(t: Translate, lookup: InviteLookup) {
  return z
    .object({
      ...accountShape(t),
      email: z.string().email(t("validEmail")),
      shirtSize: z.string(),
      noRestrictions: z.boolean(),
      foodIntolerances: z.array(z.string()),
      // Optional free-text dietary notes (M1.3). Optional here and everywhere else.
      foodIntoleranceNotes: z.string().max(2000),
    })
    .superRefine((values, ctx) => {
      const refuse = (path: "noRestrictions" | "shirtSize", message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message });
      if (
        lookup.requireDietary &&
        !values.noRestrictions &&
        values.foodIntolerances.length === 0 &&
        !values.foodIntoleranceNotes.trim()
      ) {
        refuse("noRestrictions", t("dietaryAnswerRequired"));
      }
      if (lookup.requireShirtSize && values.shirtSize === NO_SHIRT_SIZE) {
        refuse("shirtSize", t("shirtSizeRequiredDesc"));
      }
    });
}
type Values = z.infer<ReturnType<typeof claimSchema>>;

/** Keep API details in diagnostics while preserving H9/H10 recovery copy. */
function claimErrorText(error: ApiError, t: Translate): string {
  const code = error.code.toUpperCase();
  console.error("[auth:claim-account] request failed", { code, status: error.status, error });
  const field = (error.details as { field?: unknown } | undefined)?.field;
  if (code === "BAD_REQUEST" && field === "shirtSize") return t("shirtSizeRequiredDesc");
  if (code === "NOT_FOUND" || code === "CONFLICT" || error.status === 404 || error.status === 409) {
    return t("inviteUnavailable");
  }
  return t("couldNotCreateAccount");
}

/** Creating the account an invite is for (H9, H10); signed-in visitors can go back to linking. */
export function CreateAccount({
  lookup,
  token,
  signedIn,
  onLinkInstead,
}: {
  lookup: InviteLookup;
  token: string;
  signedIn: boolean;
  onLinkInstead: () => void;
}) {
  const { t, language } = useLocale();
  const router = useRouter();
  const { refresh } = useSessionContext();
  const [done, setDone] = useState(false);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (done) confirmationHeading.current?.focus();
  }, [done]);
  const schema = useMemo(() => claimSchema(t, lookup), [t, lookup]);
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: {
      email: lookup.email ?? "",
      name: "",
      surname: "",
      password: "",
      shirtSize: NO_SHIRT_SIZE,
      noRestrictions: false,
      foodIntolerances: [],
      foodIntoleranceNotes: "",
    },
  });
  async function onSubmit(values: Values) {
    try {
      const account = await api.post<{ email: string }>("/api/invites/accept", {
        token,
        ...(lookup.reusable ? { email: values.email.trim().toLowerCase() } : {}),
        name: values.name,
        surname: values.surname,
        password: values.password,
        language,
        ...(values.shirtSize !== NO_SHIRT_SIZE ? { shirtSize: values.shirtSize } : {}),
        foodIntolerances: values.foodIntolerances.map(Number),
        ...(values.foodIntoleranceNotes.trim()
          ? { foodIntoleranceNotes: values.foodIntoleranceNotes.trim() }
          : {}),
      });
      // H10: the new account enters its profile step in the same flow.
      try {
        const result = await signIn.email({ email: account.email, password: values.password });
        if (!result.error) {
          await refresh();
          // The address still needs verifying; the verification page continues into onboarding.
          router.push(`/verify-email?pending=1&next=${encodeURIComponent(ONBOARDING_PATH)}`);
          return;
        }
      } catch {
        /* Account creation succeeded; offer sign-in recovery below. */
      }
      setDone(true);
    } catch (err) {
      form.setError("root", {
        message: err instanceof ApiError ? claimErrorText(err, t) : t("couldNotCreateAccount"),
      });
      if (!(err instanceof ApiError)) console.error("[auth:claim-account] request failed", err);
    }
  }

  if (done) {
    return (
      <AuthCard centered title={t("accountCreated")} headingRef={confirmationHeading}>
        <SubmitButton
          onClick={() =>
            // H9/H10/#188: every invitation kind lands somewhere specific
            // after signing in — login honors the `next` param.
            router.push(withReturnPath("/login", destinationForKind(lookup.kind)))
          }
        >
          {t("signIn")}
        </SubmitButton>
      </AuthCard>
    );
  }

  const role = { staff: "roleStaff", sponsor: "roleSponsor", participant: "roleParticipant" }[
    lookup.kind
  ] as "roleStaff" | "roleSponsor" | "roleParticipant";
  const loginHref = `${withReturnPath("/login", `/claim-account?token=${encodeURIComponent(token)}`)}${
    lookup.reusable ? "" : `&email=${encodeURIComponent(lookup.email ?? "")}`
  }`;

  return (
    <AuthCard
      title={t("createYourAccount")}
      header={
        lookup.reusable && (
          <>
            <p className="text-muted-foreground text-pretty text-sm">
              {t("reusableInviteRole", { role: t(role) })}
            </p>
            {lookup.enterpriseName && (
              <p className="text-muted-foreground text-pretty text-sm">
                {t("enterpriseInviteJoin", { enterprise: lookup.enterpriseName })}
              </p>
            )}
          </>
        )
      }
      footer={
        signedIn ? (
          <CardFooter className="text-muted-foreground flex-col items-stretch gap-3 text-sm">
            <OrDivider />
            <Button variant="link" onClick={onLinkInstead}>
              {t("addToThisAccount")}
            </Button>
          </CardFooter>
        ) : (
          <AuthCardFooter divided href={loginHref}>
            {t("useExistingAccountInstead")}
          </AuthCardFooter>
        )
      }
    >
      <AuthForm form={form} onSubmit={onSubmit} submit={t("createAccount")} legal>
        <AccountFields
          control={form.control}
          emailLocked={!lookup.reusable}
          emailHint={lookup.reusable ? t("enterpriseInviteEmailNote") : undefined}
        />
        {lookup.requireShirtSize && <ShirtSizeField control={form.control} name="shirtSize" />}
        {lookup.requireDietary && (
          <section className="space-y-4 pt-2">
            <h3 className="type-label text-muted-foreground flex items-center gap-3">
              {t("dietaryRestrictions")}
              <span aria-hidden="true" className="bg-border/60 h-px flex-1" />
            </h3>
            <DietaryFields note={t("dietaryDataHandlingNote")} />
          </section>
        )}
      </AuthForm>
    </AuthCard>
  );
}
