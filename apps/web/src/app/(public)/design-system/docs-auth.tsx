"use client";

import { type ReactNode, useState } from "react";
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
import { ContextualError } from "@/components/common/contextual-error";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { handedOverEmail, handOverCard } from "@/lib/card-handover";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { Field } from "./doc-field";
import { booleanProp, type ComponentDoc, Preview, prop, requiredProp } from "./doc-kit";

const EMPTY = { name: "", surname: "", email: "", password: "", confirmPassword: "" };

/** The real footer is a link to another route; here it changes the card in place. */
function OtherCard({ label, onOpen }: { label: string; onOpen?: () => void }) {
  return (
    <AuthFooter className="items-stretch gap-3">
      <OrDivider />
      <Button variant="link" className="self-center" onClick={() => onOpen && handOverCard(onOpen)}>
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

/** The animation between cards needs one card per page, so the still ones leave it. */
function StillCard(props: Partial<React.ComponentProps<typeof AuthCard>>) {
  const { t } = useLocale();
  return (
    <div className="flex w-full justify-center [&_*]:[view-transition-name:none]!">
      <AuthCard headingLevel={2} title={t("resetPassword")} {...props}>
        {props.children ?? <SampleEmail />}
      </AuthCard>
    </div>
  );
}

function SampleFields({
  error,
  children,
}: {
  error?: string;
  children: (control: ReturnType<typeof useSampleForm>["control"]) => ReactNode;
}) {
  const form = useSampleForm(error);
  return (
    <Form {...form}>
      <div className="w-full max-w-md">{children(form.control)}</div>
    </Form>
  );
}

function useSampleForm(error?: string) {
  return useForm({
    defaultValues: { ...EMPTY, sample: "ada@example.com", blank: "" },
    errors: error ? { blank: { type: "min", message: error } } : undefined,
  });
}

function SampleEmail(props: { readOnly?: boolean; hint?: ReactNode }) {
  const { t } = useLocale();
  return (
    <SampleFields>
      {(control) => (
        <AuthEmailField control={control} name="sample" label={t("email")} {...props} />
      )}
    </SampleFields>
  );
}

function SamplePassword({ rule, error }: { rule?: ReactNode; error?: string }) {
  const { t } = useLocale();
  return (
    <SampleFields error={error}>
      {(control) => (
        <AuthPasswordField
          control={control}
          name="blank"
          label={t("password")}
          labelAction={rule}
        />
      )}
    </SampleFields>
  );
}

function PasswordRuleFirst({ late = false }: { late?: boolean }) {
  const { t } = useLocale();
  const rule = t("atLeastEight");
  return (
    <SamplePassword
      rule={late ? undefined : <span className="type-meta">{rule}</span>}
      error={late ? rule : undefined}
    />
  );
}

function EmptyPassword({ scolded = false }: { scolded?: boolean }) {
  const { t } = useLocale();
  return <SamplePassword error={scolded ? t("required") : undefined} />;
}

function SampleCredentials() {
  return <SampleFields>{(control) => <CredentialFields control={control} />}</SampleFields>;
}

function SampleNames() {
  return (
    <SampleFields>
      {(control) => <AuthNameFields control={control} nameKey="name" surnameKey="surname" />}
    </SampleFields>
  );
}

function OtherCardLink({ asks = false }: { asks?: boolean }) {
  const { t } = useLocale();
  if (!asks) return <StillCard footer={<OtherCard label={t("createAccount")} />} />;
  return (
    <StillCard
      footer={
        <AuthFooter className="items-center text-sm">
          <span>
            {t("dsSampleNoAccount")}{" "}
            <Button variant="link" className="h-auto p-0">
              {t("createAccount")}
            </Button>
          </span>
        </AuthFooter>
      }
    />
  );
}

function StepError({ late = false }: { late?: boolean }) {
  const { t } = useLocale();
  return (
    <StillCard
      title={t(late ? "signUpNameTitle" : "createYourAccount")}
      header={
        <Progress size="thin" value={late ? 100 : 50} aria-label={late ? "2 / 2" : "1 / 2"} />
      }
    >
      {late ? (
        <div className="space-y-4">
          <ContextualError message={`${t("password")}: ${t("atLeastEight")}`} />
          <SampleNames />
        </div>
      ) : (
        <SamplePassword error={t("atLeastEight")} />
      )}
    </StillCard>
  );
}

function CardHeader() {
  return <StillCard header={<Progress size="thin" value={50} aria-label="1 / 2" />} />;
}

function CardDescription() {
  const { t } = useLocale();
  return <StillCard description={t("dsSampleResetBody")} />;
}

function CardWide() {
  const { t } = useLocale();
  return (
    <StillCard wide title={t("placeConfirmed")}>
      <div className="space-y-2">
        <h3 className="type-section-title">{t("walletAddTicket")}</h3>
        <p className="text-muted-foreground text-sm">{t("confirmTicketAtDoor")}</p>
      </div>
    </StillCard>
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

function CardWithOptional() {
  const { t } = useLocale();
  return (
    <StillCard>
      <div className="space-y-4">
        <SampleEmail />
        <Field label={t("designSystemSamplePhone")} className="max-w-none">
          {(field) => <Input {...field} type="tel" />}
        </Field>
      </div>
    </StillCard>
  );
}

/** The label writes its own asterisk: the card would hide the shared mark. */
function CardAllMarked() {
  const { t } = useLocale();
  return (
    <StillCard>
      <div className="space-y-4">
        {(["email", "password"] as const).map((key) => (
          <Field key={key} label={`${t(key)} *`} className="max-w-none">
            {(field) => <Input {...field} />}
          </Field>
        ))}
      </div>
    </StillCard>
  );
}

function CardAllRequired() {
  return (
    <StillCard>
      <div className="space-y-4">
        <SampleEmail />
        <EmptyPassword />
      </div>
    </StillCard>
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
  playground: ({ title, description, wide }) => (
    <StillCard title={String(title)} description={String(description)} wide={wide === true} />
  ),
  variantNotes: [
    {
      label: "description",
      title: "dsVariantAuthDescription",
      text: "dsVariantAuthDescriptionText",
      demo: <CardDescription />,
    },
    {
      label: "header",
      title: "dsVariantAuthHeader",
      text: "dsVariantAuthHeaderText",
      demo: <CardHeader />,
    },
    {
      label: "wide",
      title: "dsVariantAuthWide",
      text: "dsVariantAuthWideText",
      demo: <CardWide />,
    },
    {
      label: "optional",
      title: "dsVariantAuthOptional",
      text: "dsVariantAuthOptionalText",
      demo: <CardWithOptional />,
    },
  ],
  props: [
    { ...requiredProp("title", "string", "dsPropAuthCardTitle"), sample: "resetPassword" },
    {
      ...prop("description", "ReactNode", "dsPropAuthCardDescription"),
      sample: "dsSampleResetBody",
    },
    prop("header", "ReactNode", "dsPropAuthCardHeader"),
    prop("footer", "ReactNode", "dsPropAuthCardFooter"),
    booleanProp("wide", "dsPropAuthCardWide"),
    prop("headingLevel", "1 | 2", "dsPropAuthCardHeadingLevel", "1"),
    prop("headingRef", "Ref<HTMLHeadingElement>", "dsPropAuthCardHeadingRef"),
    prop("contentClassName", "string", "dsPropClassName"),
    requiredProp("AuthCardFooter href", "string", "dsPropAuthCardFooterHref"),
  ],
  guidelines: [
    {
      rule: "dsRuleAuthOther",
      why: "dsRuleAuthOtherWhy",
      do: { text: "dsDocAuthCardDo1", demo: <OtherCardLink /> },
      dont: { text: "dsDocAuthCardDont1", demo: <OtherCardLink asks /> },
    },
    {
      rule: "dsRuleAuthMarks",
      why: "dsRuleAuthMarksWhy",
      do: { text: "dsRuleAuthMarksDo", demo: <CardAllRequired /> },
      dont: { text: "dsRuleAuthMarksDont", demo: <CardAllMarked /> },
    },
  ],
  related: ["form-steps", "auth-fields", "label", "surface", "auth"],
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
  playground: (values) => (
    <SampleEmail
      readOnly={values["AuthEmailField readOnly"] === true}
      hint={String(values["AuthEmailField hint"])}
    />
  ),
  variantNotes: [
    {
      label: "AuthPasswordField",
      title: "dsVariantAuthPassword",
      text: "dsVariantAuthPasswordText",
      demo: <PasswordRuleFirst />,
    },
    {
      label: "CredentialFields",
      title: "dsVariantAuthCredentials",
      text: "dsVariantAuthCredentialsText",
      demo: <SampleCredentials />,
    },
    {
      label: "AuthNameFields",
      title: "dsVariantAuthNames",
      text: "dsVariantAuthNamesText",
      demo: <SampleNames />,
    },
  ],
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
    {
      ...prop("AuthEmailField hint", "ReactNode", "dsPropAuthFieldHint"),
      sample: "enterpriseInviteEmailNote",
    },
    { ...booleanProp("CredentialFields emailLocked", "dsPropAuthFieldReadOnly"), fixed: true },
    requiredProp("AuthNameFields nameKey / surnameKey", "FieldPath", "dsPropAuthFieldNames"),
  ],
  guidelines: [
    {
      rule: "dsRuleAuthRule",
      why: "dsRuleAuthRuleWhy",
      do: { text: "dsDocAuthFieldsDo1", demo: <PasswordRuleFirst /> },
      dont: { text: "dsRuleAuthRuleDont", demo: <PasswordRuleFirst late /> },
    },
    {
      rule: "dsRuleAuthEmpty",
      why: "dsRuleAuthEmptyWhy",
      do: { text: "dsRuleAuthEmptyDo", demo: <EmptyPassword /> },
      dont: { text: "dsDocAuthFieldsDont1", demo: <EmptyPassword scolded /> },
    },
  ],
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
  guidelines: [
    {
      rule: "dsRuleStepsCheck",
      why: "dsRuleStepsCheckWhy",
      do: { text: "dsDocFormStepsDo1", demo: <StepError /> },
      dont: { text: "dsDocFormStepsDont1", demo: <StepError late /> },
    },
  ],
  related: ["auth-card", "auth-fields", "progress", "form"],
};
