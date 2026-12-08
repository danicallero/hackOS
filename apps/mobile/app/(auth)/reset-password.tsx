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
import { colors, type } from "@/theme";

export default function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string; error?: string }>();
  const { t } = useLocale();
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const token = typeof params.token === "string" ? params.token : null;
  const invalidLink = !token || params.error === "INVALID_TOKEN";
  // The native fields own their text: a controlled value fights the suggested strong password.
  const password = useRef("");
  const confirm = useRef("");
  const [submitting, setSubmitting] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  async function onSubmit() {
    if (submitting || invalidLink || !token) return;
    passwordRef.current?.blur();
    confirmRef.current?.blur();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const tooShort = password.current.length < 8;
    const mismatch = !tooShort && confirm.current !== password.current;
    setPasswordError(tooShort ? t("passwordTooShort") : null);
    setConfirmError(mismatch ? t("passwordsDontMatch") : null);
    if (tooShort || mismatch) {
      (tooShort ? passwordRef : confirmRef).current?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await authClient.resetPassword({ newPassword: password.current, token });
      if (result.error) setError(t("resetLinkInvalid"));
      else setUpdated(true);
    } catch {
      setError(t("resetLinkInvalid"));
    } finally {
      setSubmitting(false);
    }
  }

  if (updated) {
    return (
      <AuthScreen scrollable={false}>
        <AuthHeader
          align="leading"
          context="hackOS"
          title={t("passwordUpdatedTitle")}
          description={t("passwordUpdated")}
        />
        <AuthButton label={t("backToSignIn")} onPress={() => router.replace("/(auth)/sign-in")} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      footer={
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="link"
          onPress={() => router.replace("/(auth)/sign-in")}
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
        title={t("setNewPassword")}
        description={t("newPasswordDescription")}
      />
      <View style={{ gap: 18 }}>
        {invalidLink ? <AuthAlert message={t("resetTokenMissing")} /> : null}
        {error ? <AuthAlert message={error} /> : null}
        {!invalidLink ? (
          <>
            <AuthFieldGroup>
              <AuthField
                key="password"
                inputRef={passwordRef}
                label={t("newPassword")}
                error={passwordError}
                autoCapitalize="none"
                autoComplete="new-password"
                autoCorrect={false}
                importantForAutofill="yes"
                returnKeyType="next"
                secureTextEntry
                showPasswordLabel={t("showPassword")}
                hidePasswordLabel={t("hidePassword")}
                spellCheck={false}
                textContentType="newPassword"
                passwordRules="minlength: 8;"
                onChangeText={(value) => {
                  password.current = value;
                  setPasswordError(null);
                }}
                onEndEditing={(event) => {
                  password.current = event.nativeEvent.text;
                }}
                onSubmitEditing={() => confirmRef.current?.focus()}
              />
              <AuthField
                key="confirm"
                inputRef={confirmRef}
                label={t("confirmPassword")}
                error={confirmError}
                autoCapitalize="none"
                autoComplete="new-password"
                autoCorrect={false}
                enablesReturnKeyAutomatically
                importantForAutofill="yes"
                returnKeyType="done"
                secureTextEntry
                showPasswordLabel={t("showPassword")}
                hidePasswordLabel={t("hidePassword")}
                spellCheck={false}
                textContentType="newPassword"
                passwordRules="minlength: 8;"
                onChangeText={(value) => {
                  confirm.current = value;
                  setConfirmError(null);
                }}
                onEndEditing={(event) => {
                  confirm.current = event.nativeEvent.text;
                }}
                onSubmitEditing={() => void onSubmit()}
              />
            </AuthFieldGroup>
            <AuthButton
              label={t("updatePassword")}
              busy={submitting}
              disabled={submitting}
              onPress={() => void onSubmit()}
            />
          </>
        ) : (
          <AuthButton
            label={t("requestAnotherLink")}
            onPress={() => router.replace("/(auth)/forgot-password")}
          />
        )}
      </View>
    </AuthScreen>
  );
}
