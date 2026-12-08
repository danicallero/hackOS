import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Text, type TextInput, View } from "react-native";
import {
  AuthAlert,
  AuthButton,
  AuthField,
  AuthFieldGroup,
  AuthHeader,
  AuthScreen,
} from "@/components/auth-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { authClient } from "@/lib/auth-client";
import { useLocale } from "@/lib/i18n";
import { safeBack } from "@/lib/navigation";
import { passwordResetRedirect } from "@/lib/password-reset";
import { colors, type } from "@/theme";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { t } = useLocale();
  const emailRef = useRef<TextInput>(null);
  const [email, setEmail] = useState(typeof params.email === "string" ? params.email : "");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      if (result.error) setError(t("couldNotSendResetEmail"));
      else setSent(true);
    } catch {
      setError(t("couldNotSendResetEmail"));
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <AuthScreen scrollable={false}>
        <AuthHeader
          align="leading"
          context="hackOS"
          title={t("checkEmail")}
          description={t("resetEmailSent")}
        />
        <AuthButton label={t("backToSignIn")} onPress={() => safeBack(router, "/(auth)/sign-in")} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      footer={
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="link"
          onPress={() => safeBack(router, "/(auth)/sign-in")}
          style={{ alignItems: "center", justifyContent: "center", minHeight: 44 }}
        >
          <Text
            style={{
              color: colors.interactiveText,
              fontSize: type.subhead.fontSize,
              fontWeight: "600",
            }}
          >
            {t("backToSignIn")}
          </Text>
        </PressableFeedback>
      }
    >
      <AuthHeader
        align="leading"
        context="hackOS"
        title={t("resetPassword")}
        description={t("resetPasswordDescription")}
      />
      <View style={{ gap: 18 }}>
        {error ? <AuthAlert message={error} /> : null}
        <AuthFieldGroup>
          <AuthField
            key="email"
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
