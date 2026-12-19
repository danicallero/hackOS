"use client";

import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { accountShape, CredentialFields, passwordsMatch } from "@/components/auth/account-fields";
import { AuthCard, AuthCardFooter, OrDivider } from "@/components/auth/auth-card";
import { AuthLanguageSelect, AuthNameFields } from "@/components/auth/auth-fields";
import { AuthForm } from "@/components/auth/auth-form";
import { SubmitButton } from "@/components/common/submit-button";
import { DietaryFields } from "@/components/profile/dietary-fields";
import { NO_SHIRT_SIZE, ShirtSizeField } from "@/components/profile/shirt-size-select";
import { Button } from "@/components/ui/button";
import { CardFooter } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ApiError, api } from "@/lib/api";
import { apiErrorReason } from "@/lib/api-error-reason";
import { signIn } from "@/lib/auth-client";
import { type Translate, useLocale } from "@/lib/i18n";
import { destinationForKind } from "@/lib/invite-destination";
import { ONBOARDING_PATH } from "@/lib/onboarding";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import type { InviteLookup } from "@/lib/types";

type Step = "name" | "credentials" | "event";

const STEP_TITLES = {
  name: "createYourAccount",
  credentials: "claimCredentialsTitle",
  event: "claimEventTitle",
} as const;

function claimShape(t: Translate) {
  return {
    ...accountShape(t),
    email: z.string().email(t("validEmail")),
    shirtSize: z.string(),
    hasRestrictions: z.boolean(),
    foodIntolerances: z.array(z.string()),
    // Optional free-text dietary notes (M1.3). Optional here and everywhere else.
    foodIntoleranceNotes: z.string().max(2000),
  };
}

/** Each step validates only what has been on screen so far. */
function claimSchema(t: Translate, lookup: InviteLookup, step: Step) {
  const shape = claimShape(t);
  const { name, surname, email, password, confirmPassword } = shape;
  if (step === "name") return z.object({ name, surname }).passthrough();
  if (step === "credentials") {
    return z
      .object({ name, surname, email, password, confirmPassword })
      .passthrough()
      .refine(...passwordsMatch(t));
  }
  return z
    .object(shape)
    .refine(...passwordsMatch(t))
    .superRefine((values, ctx) => {
      const refuse = (path: "hasRestrictions" | "shirtSize", message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message });
      if (
        values.hasRestrictions &&
        values.foodIntolerances.length === 0 &&
        !values.foodIntoleranceNotes.trim()
      ) {
        refuse("hasRestrictions", t("dietaryAnswerRequired"));
      }
      if (lookup.requireShirtSize && values.shirtSize === NO_SHIRT_SIZE) {
        refuse("shirtSize", t("shirtSizeRequiredDesc"));
      }
    });
}
type Values = z.infer<z.ZodObject<ReturnType<typeof claimShape>>>;

/** Keep API details in diagnostics while preserving H9/H10 recovery copy. */
function claimErrorText(error: ApiError, t: Translate): string {
  if (apiErrorReason(error) === ERROR_REASONS.REPRESENTATIVE_LIMIT_REACHED) {
    return t("apiError_representative_limit_reached");
  }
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
  // One subject per step; the event one only when the invite asks for it.
  const asksForEvent = lookup.requireShirtSize || lookup.requireDietary;
  const steps: Step[] = asksForEvent ? ["name", "credentials", "event"] : ["name", "credentials"];
  const [index, setIndex] = useState(0);
  const step = steps[index] ?? "name";
  const lastStep = index === steps.length - 1;
  const panels = useRef<Partial<Record<Step, HTMLDivElement | null>>>({});
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    panels.current[step]?.querySelector<HTMLElement>("input:not([readonly]), button")?.focus();
  }, [step]);
  function goTo(next: number) {
    moved.current = true;
    setIndex(next);
  }
  const schema = useMemo(
    () => claimSchema(t, lookup, step) as unknown as z.ZodType<Values, Values>,
    [t, lookup, step],
  );
  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: {
      email: lookup.email ?? "",
      name: "",
      surname: "",
      password: "",
      confirmPassword: "",
      shirtSize: NO_SHIRT_SIZE,
      hasRestrictions: false,
      foodIntolerances: [],
      foodIntoleranceNotes: "",
    },
  });
  async function onSubmit(values: Values) {
    if (!lastStep) return goTo(index + 1);
    try {
      const account = await api.post<{ email: string }>("/api/invites/accept", {
        token,
        ...(lookup.reusable ? { email: values.email.trim().toLowerCase() } : {}),
        name: values.name,
        surname: values.surname,
        password: values.password,
        language,
        ...(values.shirtSize !== NO_SHIRT_SIZE ? { shirtSize: values.shirtSize } : {}),
        ...(lookup.requireDietary
          ? { foodIntolerances: values.hasRestrictions ? values.foodIntolerances.map(Number) : [] }
          : {}),
        ...(lookup.requireDietary && values.hasRestrictions && values.foodIntoleranceNotes.trim()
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
      title={t(STEP_TITLES[step])}
      header={
        <>
          <Progress
            className="h-1"
            value={((index + 1) / steps.length) * 100}
            aria-label={`${index + 1} / ${steps.length}`}
          />
          {index === 0 && lookup.reusable && (
            <p className="text-muted-foreground text-pretty text-sm">
              {t("reusableInviteRole", { role: t(role) })}
            </p>
          )}
          {index === 0 && lookup.enterpriseName && (
            <p className="text-muted-foreground text-pretty text-sm">
              {t("enterpriseInviteJoin", { enterprise: lookup.enterpriseName })}
            </p>
          )}
        </>
      }
      footer={
        index > 0 ? (
          <CardFooter className="flex-col">
            <Button variant="link" onClick={() => goTo(index - 1)}>
              {t("back")}
            </Button>
          </CardFooter>
        ) : signedIn ? (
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
      <AuthForm
        form={form}
        onSubmit={onSubmit}
        submit={lastStep ? t("createAccount") : t("continue")}
        legal={lastStep}
      >
        <div
          ref={(node) => {
            panels.current.name = node;
          }}
          className="space-y-4"
          hidden={step !== "name"}
        >
          <AuthNameFields control={form.control} nameKey="name" surnameKey="surname" />
          <AuthLanguageSelect />
        </div>
        <div
          ref={(node) => {
            panels.current.credentials = node;
          }}
          className="space-y-4"
          hidden={step !== "credentials"}
        >
          <CredentialFields
            control={form.control}
            emailLocked={!lookup.reusable}
            emailHint={lookup.reusable ? t("enterpriseInviteEmailNote") : undefined}
          />
        </div>
        {asksForEvent && (
          <div
            ref={(node) => {
              panels.current.event = node;
            }}
            className="space-y-4"
            hidden={step !== "event"}
          >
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
          </div>
        )}
      </AuthForm>
    </AuthCard>
  );
}
