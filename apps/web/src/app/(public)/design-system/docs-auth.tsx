"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { CredentialFields } from "@/components/auth/account-fields";
import { AuthCard, AuthFooter, OrDivider } from "@/components/auth/auth-card";
import {
  AuthEmailField,
  AuthLanguageSelect,
  AuthNameFields,
  AuthPasswordField,
} from "@/components/auth/auth-fields";
import { AuthForm } from "@/components/auth/auth-form";
import { StepBack, useFormSteps } from "@/components/auth/form-steps";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { handedOverEmail, handOverCard } from "@/lib/card-handover";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { booleanProp, type ComponentDoc, Preview, prop, requiredProp } from "./doc-kit";

const EMPTY = { name: "", surname: "", email: "", password: "", confirmPassword: "" };

/** The real footer is a link to another route; here it changes the card in place. */
function OtherCard({ label, onOpen }: { label: string; onOpen: () => void }) {
  return (
    <AuthFooter className="items-stretch gap-3">
      <OrDivider />
      <Button variant="link" className="self-center" onClick={() => handOverCard(onOpen)}>
        {label}
      </Button>
    </AuthFooter>
  );
}

function ForgotPassword() {
  const { t } = useLocale();
  return (
    <Button variant="link" className="type-meta h-auto p-0">
      {t("forgotPassword")}
    </Button>
  );
}

function SignInCard({ onSignUp }: { onSignUp: () => void }) {
  const { t } = useLocale();
  const form = useForm({ defaultValues: { email: handedOverEmail(), password: "" } });
  return (
    <AuthCard
      headingLevel={2}
      title={t("signIn")}
      footer={<OtherCard label={t("createAccount")} onOpen={onSignUp} />}
    >
      <AuthForm form={form} onSubmit={() => void toast.success(t("signIn"))} submit={t("signIn")}>
        <AuthEmailField control={form.control} name="email" label={t("email")} />
        <AuthPasswordField
          control={form.control}
          name="password"
          label={t("password")}
          autoComplete="current-password"
          labelAction={<ForgotPassword />}
        />
      </AuthForm>
    </AuthCard>
  );
}

function SignUpCard({ onSignIn }: { onSignIn?: () => void }) {
  const { t } = useLocale();
  const steps = useFormSteps(["credentials", "name"]);
  const form = useForm({ defaultValues: { ...EMPTY, email: handedOverEmail() } });
  return (
    <AuthCard
      key={steps.step}
      headingLevel={2}
      title={t(steps.first ? "createYourAccount" : "signUpNameTitle")}
      header={steps.progress}
      footer={
        !steps.first ? (
          <StepBack onBack={steps.back} />
        ) : onSignIn ? (
          <OtherCard label={t("signIn")} onOpen={onSignIn} />
        ) : undefined
      }
    >
      <AuthForm
        form={form}
        onSubmit={() => (steps.last ? void toast.success(t("createAccount")) : steps.next())}
        submit={t(steps.last ? "createAccount" : "continue")}
        legal={steps.last}
      >
        {steps.panel("credentials", <CredentialFields control={form.control} />)}
        {steps.panel(
          "name",
          <>
            <AuthNameFields control={form.control} nameKey="name" surnameKey="surname" />
            <AuthLanguageSelect />
          </>,
        )}
      </AuthForm>
    </AuthCard>
  );
}

function CardsDemo() {
  const [signUp, setSignUp] = useState(false);
  return signUp ? (
    <SignUpCard onSignIn={() => setSignUp(false)} />
  ) : (
    <SignInCard onSignUp={() => setSignUp(true)} />
  );
}

function FieldsDemo() {
  const form = useForm({ defaultValues: EMPTY });
  return (
    <Form {...form}>
      <div className="w-full max-w-md space-y-4">
        <CredentialFields control={form.control} />
        <AuthNameFields control={form.control} nameKey="name" surnameKey="surname" />
        <AuthLanguageSelect />
      </div>
    </Form>
  );
}

function PasswordStates() {
  const { t } = useLocale();
  const form = useForm({
    defaultValues: { current: "", next: "", email: "ada@example.com" },
    errors: { next: { type: "min", message: t("atLeastEight") } },
  });
  return (
    <Form {...form}>
      <Preview>
        <div className="w-full max-w-md space-y-4">
          <AuthPasswordField
            control={form.control}
            name="current"
            label={t("password")}
            autoComplete="current-password"
            labelAction={<ForgotPassword />}
          />
          <AuthPasswordField
            control={form.control}
            name="next"
            label={t("password")}
            labelAction={<span className="type-meta">{t("atLeastEight")}</span>}
          />
          <AuthEmailField
            control={form.control}
            name="email"
            label={t("email")}
            readOnly
            hint={t("enterpriseInviteEmailNote")}
          />
        </div>
      </Preview>
    </Form>
  );
}

export const AUTH_CARD_DOC: ComponentDoc = {
  purpose: "dsDocAuthCardPurpose",
  usage: "dsDocAuthCardUsage",
  accessibility: "dsDocAuthCardA11y",
  preview: (
    <Preview className="justify-center">
      <CardsDemo />
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropAuthCardTitle"),
    prop("description", "ReactNode", "dsPropAuthCardDescription"),
    prop("header", "ReactNode", "dsPropAuthCardHeader"),
    prop("footer", "ReactNode", "dsPropAuthCardFooter"),
    booleanProp("wide", "dsPropAuthCardWide"),
    prop("headingLevel", "1 | 2", "dsPropAuthCardHeadingLevel", "1"),
    prop("headingRef", "Ref<HTMLHeadingElement>", "dsPropAuthCardHeadingRef"),
    prop("contentClassName", "string", "dsPropClassName"),
    requiredProp("AuthCardFooter href", "string", "dsPropAuthCardFooterHref"),
  ],
  guidelines: [{ do: { text: "dsDocAuthCardDo1" }, dont: { text: "dsDocAuthCardDont1" } }],
  related: ["form-steps", "auth-fields", "surface", "auth"],
};

export const AUTH_FIELDS_DOC: ComponentDoc = {
  purpose: "dsDocAuthFieldsPurpose",
  usage: "dsDocAuthFieldsUsage",
  accessibility: "dsDocAuthFieldsA11y",
  preview: (
    <Preview>
      <FieldsDemo />
    </Preview>
  ),
  states: <PasswordStates />,
  props: [
    requiredProp(
      "AuthPasswordField control / name",
      "Control / FieldPath",
      "dsPropAuthFieldControl",
    ),
    requiredProp("AuthPasswordField label", "string", "dsPropAuthFieldLabel"),
    prop("AuthPasswordField labelAction", "ReactNode", "dsPropAuthFieldLabelAction"),
    prop(
      "AuthPasswordField autoComplete",
      '"new-password" | "current-password"',
      "dsPropPasswordAutocomplete",
      '"new-password"',
    ),
    booleanProp("AuthEmailField readOnly", "dsPropAuthFieldReadOnly"),
    prop("AuthEmailField hint", "ReactNode", "dsPropAuthFieldHint"),
    booleanProp("CredentialFields emailLocked", "dsPropAuthFieldReadOnly"),
    requiredProp("AuthNameFields nameKey / surnameKey", "FieldPath", "dsPropAuthFieldNames"),
  ],
  guidelines: [{ do: { text: "dsDocAuthFieldsDo1" }, dont: { text: "dsDocAuthFieldsDont1" } }],
  related: ["password-input", "form", "field-error", "auth-card", "form-steps"],
};

export const FORM_STEPS_DOC: ComponentDoc = {
  purpose: "dsDocFormStepsPurpose",
  usage: "dsDocFormStepsUsage",
  accessibility: "dsDocFormStepsA11y",
  preview: (
    <Preview className="justify-center">
      <SignUpCard />
    </Preview>
  ),
  props: [
    prop("useFormSteps(steps)", "readonly string[]", "dsPropFormStepsSteps"),
    prop("steps.panel(name, children)", "ReactNode", "dsPropFormStepsPanel"),
    prop("steps.progress", "ReactNode", "dsPropFormStepsProgress"),
    prop("steps.next() / back() / restart()", "() => void", "dsPropFormStepsMove"),
    prop("steps.first / last", "boolean", "dsPropFormStepsEnds"),
    requiredProp("StepBack onBack", "() => void", "dsPropFormStepsBack"),
  ],
  guidelines: [{ do: { text: "dsDocFormStepsDo1" }, dont: { text: "dsDocFormStepsDont1" } }],
  related: ["auth-card", "auth-fields", "progress", "form"],
};
