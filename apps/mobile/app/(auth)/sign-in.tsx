import { UI_TEST_IDS } from "@hackos/shared/ui-test-ids";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Linking, Text, type TextInput, View } from "react-native";
import {
  AuthAlert,
  AuthButton,
  AuthField,
  AuthFieldGroup,
  AuthHeader,
  AuthScreen,
} from "@/components/auth-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { alert } from "@/lib/alert";
import { apiFetch } from "@/lib/api";
import { appVersionLabel } from "@/lib/app-version";
import { signIn, signOut } from "@/lib/auth-client";
import { EVENT_WEBSITE_DISPLAY, EVENT_WEBSITE_URL } from "@/lib/env";
import type { MyHelperProfile } from "@/lib/help-desk";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useMeActions } from "@/lib/me-context";
import {
  type AccountRemovalProgress,
  clearAccountRemovalProgress,
  readAccountRemovalProgress,
} from "@/lib/removal-progress";
import { getSignInEmailDraft, setSignInEmailDraft } from "@/lib/sign-in-draft";
import type { PublicEvent } from "@/lib/types";
import { useApiModeSwitcher } from "@/lib/use-api-mode-switcher";
import { colors, type } from "@/theme";

/** H4: says whether the credentials, the account or the connection is the problem. */
function signInErrorKey(error: { code?: string; status?: number }): MessageKey {
  const code = error.code?.toUpperCase();
  if (code === "EMAIL_NOT_VERIFIED") return "emailNotVerified";
  if (code === "INVALID_EMAIL_OR_PASSWORD" || error.status === 401) return "incorrectCredentials";
  return "couldNotSignIn";
}

export default function SignInScreen() {
  const router = useRouter();
  const { accessDenied } = useLocalSearchParams<{ accessDenied?: string }>();
  const { t } = useLocale();
  const { refetch } = useMeActions();
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  // The native fields own their text (Password AutoFill fills them without a JS event), so no
  // `value` is passed and a re-render can never write over them. These mirror what they report.
  const emailText = useRef(getSignInEmailDraft());
  const passwordText = useRef("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [removalProgress, setRemovalProgress] = useState<AccountRemovalProgress | null>(null);
  const revealDeveloperMode = useApiModeSwitcher();

  useEffect(() => {
    let active = true;
    void readAccountRemovalProgress().then((progress) => {
      if (active) setRemovalProgress(progress);
    });
    return () => {
      active = false;
    };
  }, []);

  async function dismissRemovalProgress() {
    await clearAccountRemovalProgress();
    setRemovalProgress(null);
  }

  useEffect(() => {
    if (accessDenied !== "1") return;
    // Consume the route signal before opening the native dialog so a later
    // remount cannot announce the same access denial twice.
    router.setParams({ accessDenied: "" });
    alert(
      t("mobileAccessDeniedTitle"),
      t("mobileAccessDenied", { website: EVENT_WEBSITE_DISPLAY }),
      [{ text: t("close") }],
    );
  }, [accessDenied, router, t]);

  useEffect(() => {
    let active = true;
    apiFetch<PublicEvent>("/api/public/event")
      .then((value) => {
        if (active) setEvent(value);
      })
      .catch(() => {
        // Event branding is helpful context, but must never block sign-in.
      });
    return () => {
      active = false;
    };
  }, []);

  async function onSubmit() {
    if (submitting) return;
    // Ending editing makes iOS report the field's real text, AutoFill's included. The report
    // arrives from the native side, so it takes a frame, not just a microtask.
    emailRef.current?.blur();
    passwordRef.current?.blur();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const currentEmail = emailText.current;
    const currentPassword = passwordText.current;
    const nextEmailError = currentEmail.trim() ? null : t("emailRequired");
    const nextPasswordError = currentPassword ? null : t("passwordRequired");
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    if (nextEmailError || nextPasswordError) {
      if (nextEmailError) emailRef.current?.focus();
      else passwordRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { error: signInError } = await signIn.email({
        email: currentEmail.trim(),
        password: currentPassword,
      });
      if (signInError) {
        setError(t(signInErrorKey(signInError)));
        return;
      }
      const me = await refetch();
      if (!me) {
        setError(t("couldNotSignIn"));
        return;
      }
      if (!me.hasEventAccess && me.accountState !== "removal_pending") {
        const helper = await apiFetch<MyHelperProfile>("/api/me/helper-profile");
        if (helper.eligible) {
          router.replace("/helper-profile");
          return;
        }
        await signOut();
        router.replace({ pathname: "/(auth)/sign-in", params: { accessDenied: "1" } });
        return;
      }
      setSignInEmailDraft("");
      router.replace("/");
    } catch {
      setError(t("couldNotSignIn"));
      // Keep the form visible for a sign-in transport failure; /api/me remains
      // the single authoritative session/access/profile read for the app.
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthScreen
      footer={
        <View style={{ alignItems: "center", gap: 4 }}>
          <Text
            selectable
            style={{
              color: colors.label,
              fontSize: type.subhead.fontSize,
              fontWeight: "600",
              lineHeight: 20,
            }}
          >
            {t("eventAccessTitle")}
          </Text>
          <Text
            selectable
            style={{
              color: colors.secondaryLabel,
              fontSize: type.compact.fontSize,
              lineHeight: 20,
              textAlign: "center",
            }}
          >
            {t("eventAccessNotice", { website: EVENT_WEBSITE_DISPLAY })}
          </Text>
          <View style={{ flexDirection: "row", gap: 12, marginTop: 4 }}>
            <PressableFeedback
              feedback="opacity"
              accessibilityRole="link"
              onPress={() => void Linking.openURL(`${EVENT_WEBSITE_URL}/terms`)}
            >
              <Text
                style={{
                  color: colors.secondaryLabel,
                  fontSize: type.footnote.fontSize,
                  textDecorationLine: "underline",
                }}
              >
                {t("accountTerms")}
              </Text>
            </PressableFeedback>
            <PressableFeedback
              feedback="opacity"
              accessibilityRole="link"
              onPress={() => void Linking.openURL(`${EVENT_WEBSITE_URL}/privacy`)}
            >
              <Text
                style={{
                  color: colors.secondaryLabel,
                  fontSize: type.footnote.fontSize,
                  textDecorationLine: "underline",
                }}
              >
                {t("accountPrivacyPolicy")}
              </Text>
            </PressableFeedback>
          </View>
          <PressableFeedback
            feedback="opacity"
            accessibilityLabel={appVersionLabel}
            hitSlop={10}
            onPress={revealDeveloperMode}
            style={{ marginTop: 2, padding: 4 }}
          >
            <Text
              style={{
                color: colors.secondaryLabel,
                fontSize: type.caption.fontSize,
                lineHeight: 18,
              }}
            >
              {appVersionLabel}
            </Text>
          </PressableFeedback>
        </View>
      }
    >
      <AuthHeader mark context={event?.name || "hackOS"} title={t("signInTitle")} />

      <View style={{ gap: 16 }}>
        {removalProgress ? (
          <View style={{ gap: 8 }}>
            <AuthAlert
              message={
                removalProgress.status === "pending_exit"
                  ? t("accountRemovalPendingExit")
                  : removalProgress.status === "device_cleanup_pending"
                    ? t("accountRemovalDeviceCleanupPending")
                    : t("accountRemovalPending")
              }
            />
            <View style={{ alignItems: "center", flexDirection: "row", gap: 16 }}>
              <PressableFeedback
                feedback="opacity"
                accessibilityRole="link"
                onPress={() => void Linking.openURL(`${EVENT_WEBSITE_URL}/privacy`)}
              >
                <Text
                  style={{
                    color: colors.interactiveText,
                    fontSize: type.footnote.fontSize,
                    textDecorationLine: "underline",
                  }}
                >
                  {t("accountPrivacyPolicy")}
                </Text>
              </PressableFeedback>
              <PressableFeedback
                feedback="opacity"
                accessibilityRole="button"
                onPress={() => void dismissRemovalProgress()}
              >
                <Text
                  style={{
                    color: colors.secondaryLabel,
                    fontSize: type.footnote.fontSize,
                    textDecorationLine: "underline",
                  }}
                >
                  {t("dismiss")}
                </Text>
              </PressableFeedback>
            </View>
          </View>
        ) : null}
        {error ? <AuthAlert message={error} testID={UI_TEST_IDS.auth.error} /> : null}
        <AuthFieldGroup>
          <AuthField
            key="email"
            testID={UI_TEST_IDS.auth.email}
            inputRef={emailRef}
            label={t("emailLabel")}
            error={emailError}
            autoCapitalize="none"
            autoComplete="username"
            autoCorrect={false}
            importantForAutofill="yes"
            keyboardType="email-address"
            returnKeyType="next"
            spellCheck={false}
            textContentType="username"
            defaultValue={emailText.current}
            onChangeText={(value) => {
              emailText.current = value;
              setSignInEmailDraft(value);
              if (emailError) setEmailError(null);
            }}
            onEndEditing={(event) => {
              emailText.current = event.nativeEvent.text;
              setSignInEmailDraft(event.nativeEvent.text);
            }}
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <AuthField
            key="password"
            testID={UI_TEST_IDS.auth.password}
            inputRef={passwordRef}
            label={t("passwordLabel")}
            error={passwordError}
            autoCapitalize="none"
            autoComplete="current-password"
            autoCorrect={false}
            importantForAutofill="yes"
            returnKeyType="go"
            secureTextEntry
            showPasswordLabel={t("showPassword")}
            hidePasswordLabel={t("hidePassword")}
            spellCheck={false}
            textContentType="password"
            onChangeText={(value) => {
              passwordText.current = value;
              if (passwordError) setPasswordError(null);
            }}
            onEndEditing={(event) => {
              passwordText.current = event.nativeEvent.text;
            }}
            onSubmitEditing={() => void onSubmit()}
          />
        </AuthFieldGroup>

        <AuthButton
          label={t("signInButton")}
          testID={UI_TEST_IDS.auth.submit}
          busy={submitting}
          disabled={submitting}
          onPress={() => void onSubmit()}
        />
        <PressableFeedback
          feedback="opacity"
          accessibilityRole="link"
          onPress={() =>
            router.push({
              pathname: "/(auth)/forgot-password",
              params: { email: emailText.current.trim() },
            })
          }
          style={{
            alignSelf: "center",
            justifyContent: "center",
            minHeight: 44,
            paddingHorizontal: 4,
          }}
        >
          <Text
            style={{
              color: colors.interactiveText,
              fontSize: type.subhead.fontSize,
              fontWeight: "600",
            }}
          >
            {t("forgotPassword")}
          </Text>
        </PressableFeedback>
      </View>
    </AuthScreen>
  );
}
