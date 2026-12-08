import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { type TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AuthButton,
  AuthField,
  AuthFieldGroup,
  AuthHeader,
  AuthLink,
  AuthScreen,
} from "@/components/auth-ui";
import { ErrorToast, type FormError } from "@/components/error-toast";
import { authClient } from "@/lib/auth-client";
import { useLocale } from "@/lib/i18n";
import { safeBack } from "@/lib/navigation";
import { passwordResetRedirect } from "@/lib/password-reset";
import { space } from "@/theme";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { t } = useLocale();
  const emailRef = useRef<TextInput>(null);
  const [email, setEmail] = useState(typeof params.email === "string" ? params.email : "");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const dismissError = useCallback(() => setError(null), []);
  const safe = useSafeAreaInsets();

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
        <AuthHeader align="leading" title={t("checkEmail")} description={t("resetEmailSent")} />
        <AuthButton label={t("backToSignIn")} onPress={back} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      backdrop
      onSwipeBack={back}
      toast={
        error ? (
          <ErrorToast error={error} onDismiss={dismissError} top={safe.top + space.sm} />
        ) : null
      }
      footer={<AuthLink label={t("backToSignIn")} onPress={back} />}
    >
      <AuthHeader
        align="leading"
        title={t("resetPassword")}
        description={t("resetPasswordDescription")}
      />
      <View style={{ gap: 18 }}>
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
        <AuthButton
          label={t("sendResetLink")}
          busy={submitting}
          disabled={submitting}
          onPress={() => void onSubmit()}
        />
      </View>
    </AuthScreen>
  );
}
