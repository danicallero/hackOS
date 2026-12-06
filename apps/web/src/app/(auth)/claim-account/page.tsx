"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard, AuthCardFooter } from "@/components/auth/auth-card";
import {
  AuthEmailField,
  AuthFormError,
  AuthLanguageField,
  AuthNameFields,
  AuthPasswordField,
} from "@/components/auth/auth-fields";
import { ContextualError } from "@/components/common/contextual-error";
import { MultiSelect } from "@/components/common/multi-select";
import { Spinner } from "@/components/common/spinner";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useShirtSizes } from "@/hooks/use-shirt-sizes";
import { ApiError, api } from "@/lib/api";
import { signIn, signOut } from "@/lib/auth-client";
import { pickText, type Translate, useLocale } from "@/lib/i18n";
import { destinationForKind } from "@/lib/invite-destination";
import { ONBOARDING_PATH } from "@/lib/onboarding";
import { passwordSchema } from "@/lib/password-schema";
import { withReturnPath } from "@/lib/return-path";
import { useSessionContext } from "@/lib/session";
import type { InviteLookup, Me } from "@/lib/types";

function claimSchema(t: Translate) {
  return z
    .object({
      email: z.string().email(t("validEmail")).or(z.literal("")),
      name: z.string().min(1, t("required")).max(200),
      surname: z.string().min(1, t("required")).max(200),
      password: passwordSchema(t),
      confirmPassword: z.string(),
      language: z.enum(["en", "es", "gl"]),
      shirtSize: z.string(),
      foodIntolerances: z.array(z.string()),
      // Optional free-text dietary notes (M1.3). Optional here and everywhere else.
      foodIntoleranceNotes: z.string().max(2000),
    })
    .refine((values) => values.password === values.confirmPassword, {
      message: t("passwordsDontMatch"),
      path: ["confirmPassword"],
    });
}
type Values = z.infer<ReturnType<typeof claimSchema>>;
const NONE = "__none__";

function detailsField(details: unknown): string | undefined {
  if (typeof details !== "object" || details === null) return undefined;
  const field = (details as { field?: unknown }).field;
  return typeof field === "string" ? field : undefined;
}

/** Keep API details in diagnostics while preserving H9/H10 recovery copy. */
function localizedClaimError(error: ApiError, t: Translate): string {
  const code = error.code.toUpperCase();
  console.error("[auth:claim-account] request failed", {
    code,
    status: error.status,
    error,
  });

  if (code === "BAD_REQUEST" && detailsField(error.details) === "shirtSize") {
    return t("shirtSizeRequiredDesc");
  }
  if (code === "NOT_FOUND" || code === "CONFLICT" || error.status === 404 || error.status === 409) {
    return t("inviteUnavailable");
  }
  return t("couldNotCreateAccount");
}

function localizedLinkError(error: ApiError, t: Translate): string {
  if (error.status === 403) return t("inviteEmailMismatch");
  if (error.status === 404 || error.status === 409) return t("inviteUnavailable");
  if (error.status === 400 && detailsField(error.details) === "shirtSize") {
    return t("shirtSizeRequiredDesc");
  }
  return t("couldNotLinkAccount");
}

function openedAsProps(me: Me, t: Translate) {
  const name = [me.name, me.surname].filter(Boolean).join(" ") || me.email;
  return {
    title: t("inviteOpenedAs", { name }),
    header: <p className="text-muted-foreground text-sm break-all">{me.email}</p>,
  };
}

function ShirtSizeSelect({
  value,
  onValueChange,
  sizes,
  t,
  ...triggerProps
}: {
  value: string;
  onValueChange: (value: string) => void;
  sizes: string[];
  t: Translate;
} & Omit<React.ComponentProps<typeof SelectTrigger>, "value" | "onChange">) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className="w-full" {...triggerProps}>
        <SelectValue placeholder={t("notSet")} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{t("notSet")}</SelectItem>
        {sizes.map((size) => (
          <SelectItem key={size} value={size}>
            {size}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ClaimInner() {
  const { t, language, setLanguage } = useLocale();
  const schema = useMemo(() => claimSchema(t), [t]);
  const token = useSearchParams().get("token");
  const router = useRouter();
  const { refresh, me, status } = useSessionContext();
  const [createInstead, setCreateInstead] = useState(false);
  const [linkShirtSize, setLinkShirtSize] = useState(NONE);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [lookup, setLookup] = useState<InviteLookup | null | "error">(null);
  const [done, setDone] = useState(false);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (done) confirmationHeading.current?.focus();
  }, [done]);
  const { sizes: shirtSizes, error: shirtSizesError, reload: reloadShirtSizes } = useShirtSizes();
  const { intolerances, error: dictionaryError, reload: reloadDictionary } = useFoodIntolerances();

  const form = useForm<Values>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: {
      email: "",
      name: "",
      surname: "",
      password: "",
      confirmPassword: "",
      language,
      shirtSize: NONE,
      foodIntolerances: [],
      foodIntoleranceNotes: "",
    },
  });

  const { setValue } = form;
  useEffect(() => {
    // H7/H10: the account preference follows language changes during onboarding.
    setValue("language", language);
  }, [language, setValue]);

  useEffect(() => {
    if (!token) {
      setLookup("error");
      return;
    }
    api
      .get<InviteLookup>("/api/invites/lookup", {
        query: { token },
      })
      .then(setLookup)
      .catch(() => setLookup("error"));
  }, [token]);

  async function onSubmit(values: Values) {
    if (!token) return;
    if (lookup !== null && lookup !== "error" && lookup.reusable && !values.email?.trim()) {
      form.setError("email", { message: t("validEmail") });
      return;
    }
    const requireShirtSize = lookup !== null && lookup !== "error" && lookup.requireShirtSize;
    if (requireShirtSize && values.shirtSize === NONE) {
      form.setError("shirtSize", { message: t("shirtSizeRequiredDesc") });
      return;
    }
    try {
      const account = await api.post<{ email: string }>("/api/invites/accept", {
        token,
        ...(lookup !== null && lookup !== "error" && lookup.reusable
          ? { email: values.email?.trim().toLowerCase() }
          : {}),
        name: values.name,
        surname: values.surname,
        password: values.password,
        language,
        ...(values.shirtSize !== NONE ? { shirtSize: values.shirtSize } : {}),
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
        message: err instanceof ApiError ? localizedClaimError(err, t) : t("couldNotCreateAccount"),
      });
      if (!(err instanceof ApiError)) console.error("[auth:claim-account] request failed", err);
    }
  }

  const claimPath = `/claim-account?token=${encodeURIComponent(token ?? "")}`;
  const boundEmail =
    lookup !== null && lookup !== "error" && !lookup.reusable ? lookup.email : null;

  const signInHref = `${withReturnPath("/login", claimPath)}${
    boundEmail ? `&email=${encodeURIComponent(boundEmail)}` : ""
  }`;

  async function switchToInvitedAccount() {
    if (!boundEmail) return;
    setLinkError(null);
    setLinking(true);
    try {
      const result = await signOut();
      if (result.error) throw new Error(result.error.message);
      router.push(`${withReturnPath("/login", claimPath)}&email=${encodeURIComponent(boundEmail)}`);
    } catch {
      setLinkError(t("couldNotSignOut"));
      setLinking(false);
    }
  }

  async function linkExistingAccount() {
    if (!token || lookup === null || lookup === "error") return;
    setLinkError(null);
    setLinking(true);
    try {
      await api.post("/api/invites/link-account", {
        token,
        ...(linkShirtSize !== NONE ? { shirtSize: linkShirtSize } : {}),
      });
      await refresh();
      router.push(destinationForKind(lookup.kind));
    } catch (err) {
      setLinkError(err instanceof ApiError ? localizedLinkError(err, t) : t("couldNotLinkAccount"));
      setLinking(false);
    }
  }

  if (lookup === null || status === "loading") {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-10">
          <Spinner className="size-6" />
        </CardContent>
      </Card>
    );
  }

  if (lookup === "error" || lookup.expired) {
    return (
      <AuthCard title={t("inviteUnavailable")}>
        <Link href="/login" className="text-sm underline underline-offset-4">
          {t("signIn")}
        </Link>
      </AuthCard>
    );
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

  if (
    status === "authenticated" &&
    me &&
    boundEmail &&
    me.email.toLowerCase() !== boundEmail.toLowerCase()
  ) {
    return (
      <AuthCard {...openedAsProps(me, t)} contentClassName="space-y-5">
        <p className="text-sm">{t("inviteForOtherEmail", { email: boundEmail })}</p>
        <AuthFormError message={linkError ?? undefined} />
        <SubmitButton className="w-full" pending={linking} onClick={switchToInvitedAccount}>
          {t("signOutAndSignIn")}
        </SubmitButton>
      </AuthCard>
    );
  }

  if (status === "authenticated" && me && !createInstead) {
    const needsShirtSize = lookup.requireShirtSize && !me.shirtSize;
    return (
      <AuthCard {...openedAsProps(me, t)} contentClassName="space-y-5">
        <ul className="space-y-1 text-sm">
          {lookup.enterpriseName && (
            <li>{t("inviteLinkAddsEnterprise", { enterprise: lookup.enterpriseName })}</li>
          )}
          {lookup.roleNames.length > 0 && (
            <li>{t("inviteLinkAddsRoles", { roles: lookup.roleNames.join(", ") })}</li>
          )}
        </ul>
        <AuthFormError message={linkError ?? undefined} />
        {needsShirtSize && (
          <div className="space-y-2">
            <label htmlFor="link-shirt-size" className="text-sm font-medium">
              {t("shirtSize")}
            </label>
            {shirtSizesError ? (
              <ContextualError message={t("couldNotLoadDictionary")} onRetry={reloadShirtSizes} />
            ) : null}
            <ShirtSizeSelect
              id="link-shirt-size"
              value={linkShirtSize}
              onValueChange={setLinkShirtSize}
              sizes={shirtSizes}
              t={t}
            />
          </div>
        )}
        <SubmitButton
          className="w-full"
          pending={linking}
          disabled={needsShirtSize && linkShirtSize === NONE}
          onClick={linkExistingAccount}
        >
          {t("addToThisAccount")}
        </SubmitButton>
        {!boundEmail && (
          <>
            <p className="text-muted-foreground text-center text-sm">{t("orSeparator")}</p>
            <Button variant="outline" className="w-full" onClick={() => setCreateInstead(true)}>
              {t("createNewAccountInstead")}
            </Button>
          </>
        )}
      </AuthCard>
    );
  }

  const intoleranceOptions = intolerances.map((i) => ({
    value: String(i.id),
    label: pickText(i.label, language),
  }));
  const inviteRole =
    lookup.kind === "staff"
      ? t("roleStaff")
      : lookup.kind === "sponsor"
        ? t("roleSponsor")
        : t("roleParticipant");

  return (
    <AuthCard
      title={t("createYourAccount")}
      header={
        <>
          {lookup.reusable && (
            <p className="text-muted-foreground text-pretty text-sm">
              {t("reusableInviteRole", { role: inviteRole })}
            </p>
          )}
          {lookup.reusable && lookup.enterpriseName && (
            <p className="text-muted-foreground text-pretty text-sm">
              {t("enterpriseInviteJoin", { enterprise: lookup.enterpriseName })}
            </p>
          )}
        </>
      }
      footer={
        status === "authenticated" ? (
          <CardFooter className="text-muted-foreground flex-col items-center gap-1 border-t text-center text-sm">
            {t("orSeparator")}
            <Button variant="link" onClick={() => setCreateInstead(false)}>
              {t("addToThisAccount")}
            </Button>
          </CardFooter>
        ) : (
          <AuthCardFooter lead={t("orSeparator")} href={signInHref}>
            {t("useExistingAccountInstead")}
          </AuthCardFooter>
        )
      }
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
          <AuthFormError message={form.formState.errors.root?.message} />
          {lookup.reusable && (
            <AuthEmailField
              control={form.control}
              name="email"
              label={t("email")}
              hint={t("enterpriseInviteEmailNote")}
            />
          )}
          <AuthNameFields control={form.control} nameKey="name" surnameKey="surname" />
          <div className="grid gap-3 sm:grid-cols-2">
            <AuthPasswordField control={form.control} name="password" label={t("password")} />
            <AuthPasswordField
              control={form.control}
              name="confirmPassword"
              label={t("confirmPassword")}
            />
          </div>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <AuthLanguageField control={form.control} name="language" />
            {lookup.requireShirtSize && (
              <FormField
                control={form.control}
                name="shirtSize"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("shirtSize")}</FormLabel>
                    {shirtSizesError ? (
                      <ContextualError
                        message={t("couldNotLoadDictionary")}
                        onRetry={reloadShirtSizes}
                      />
                    ) : null}
                    <FormControl>
                      <ShirtSizeSelect
                        value={field.value}
                        onValueChange={field.onChange}
                        sizes={shirtSizes}
                        t={t}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}
          </div>
          {lookup.requireDietary && (
            <fieldset className="border-border/60 space-y-4 border-t pt-6">
              <legend className="type-label text-muted-foreground pr-2">
                {t("dietaryRestrictions")}
              </legend>
              <FormField
                control={form.control}
                name="foodIntolerances"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("foodIntolerances")}</FormLabel>
                    {dictionaryError ? (
                      <ContextualError
                        message={t("couldNotLoadDictionary")}
                        onRetry={reloadDictionary}
                      />
                    ) : null}
                    <FormControl>
                      <MultiSelect
                        options={intoleranceOptions}
                        value={field.value}
                        onChange={field.onChange}
                        placeholder={t("selectIntolerances")}
                        searchPlaceholder={t("searchIntolerances")}
                        emptyText={t("noIntolerances")}
                      />
                    </FormControl>
                    <p className="text-muted-foreground text-xs">{t("dietaryDataHandlingNote")}</p>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="foodIntoleranceNotes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("otherDietaryNotes")}</FormLabel>
                    <FormControl>
                      <Textarea rows={3} placeholder={t("cateringNotes")} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </fieldset>
          )}
          <SubmitButton className="w-full" pending={form.formState.isSubmitting}>
            {t("createAccount")}
          </SubmitButton>
        </form>
      </Form>
    </AuthCard>
  );
}

export default function ClaimAccountPage() {
  return (
    <Suspense>
      <ClaimInner />
    </Suspense>
  );
}
