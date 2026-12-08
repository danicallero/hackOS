import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { type TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AuthAlert,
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
import { space } from "@/theme";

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
  const [error, setError] = useState<FormError | null>(null);
  const dismissError = useCallback(() => setError(null), []);
  const safe = useSafeAreaInsets();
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
      if (result.error) setError({ message: t("resetLinkInvalid") });
      else setUpdated(true);
    } catch {
      setError({ message: t("resetLinkInvalid") });
    } finally {
      setSubmitting(false);
    }
  }

  const back = () => router.replace("/(auth)/sign-in");

  if (updated) {
    return (
      <AuthScreen backdrop onSwipeBack={back} scrollable={false}>
        <AuthHeader
          align="leading"
          title={t("passwordUpdatedTitle")}
          description={t("passwordUpdated")}
        />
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
        title={t("setNewPassword")}
        description={t("newPasswordDescription")}
      />
      <View style={{ gap: 18 }}>
        {invalidLink ? <AuthAlert message={t("resetTokenMissing")} /> : null}
        {!invalidLink ? (
          <>
            <AuthFieldGroup>
              <AuthField
                key="password"
                icon="lock"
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
                icon="lock"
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
