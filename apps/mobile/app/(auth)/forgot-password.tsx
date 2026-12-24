import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { AuthFormScreen } from "@/components/auth-form-screen";
import { AuthField, AuthFieldGroup, AuthHeader, AuthLink, AuthScreen } from "@/components/auth-ui";
import type { FormError } from "@/components/error-toast";
import type { InkTextInputRef } from "@/components/ink-text-input";
import { ActionButton } from "@/components/native-ui";
import { safeBack } from "@/components/navigation";
import { authClient } from "@/lib/auth-client";
import { useLocale } from "@/lib/i18n";
import { passwordResetRedirect } from "@/lib/password-reset";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { t } = useLocale();
  const emailRef = useRef<InkTextInputRef>(null);
  const [email, setEmail] = useState(typeof params.email === "string" ? params.email : "");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const dismissError = useCallback(() => setError(null), []);

  async function onSubmit() {
    if (submitting) return;
    if (!email.trim()) {
      setEmailError(t("emailRequired"));
      emailRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: passwordResetRedirect(),
      });
      if (result.error) setError({ message: t("couldNotSendResetEmail") });
      else setSent(true);
    } catch {
      setError({ message: t("couldNotSendResetEmail") });
    } finally {
      setSubmitting(false);
    }
  }

  const back = () => safeBack(router, "/(auth)/sign-in");

  if (sent) {
    return (
      <AuthScreen backdrop onSwipeBack={back} scrollable={false}>
        <AuthHeader
          align="leading"
          art="envelope"
          title={t("checkEmail")}
          description={t("resetEmailSent")}
        />
        <ActionButton variant="filled" label={t("backToSignIn")} onPress={back} />
      </AuthScreen>
    );
  }

  return (
    <AuthFormScreen
      title={t("resetPassword")}
      description={t("resetPasswordDescription")}
      error={error}
      onDismissError={dismissError}
      onBack={back}
    >
      <AuthFieldGroup>
        <AuthField
          key="email"
          icon="envelope"
          inputRef={emailRef}
          label={t("emailLabel")}
          error={emailError}
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          importantForAutofill="yes"
          keyboardType="email-address"
          returnKeyType="send"
          spellCheck={false}
          textContentType="emailAddress"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            if (emailError) setEmailError(null);
          }}
          onSubmitEditing={() => void onSubmit()}
        />
      </AuthFieldGroup>
      <ActionButton
        variant="filled"
        label={t("sendResetLink")}
        busy={submitting}
        disabled={submitting}
        onPress={() => void onSubmit()}
      />
      <AuthLink label={t("backToSignIn")} onPress={back} />
    </AuthFormScreen>
  );
}
