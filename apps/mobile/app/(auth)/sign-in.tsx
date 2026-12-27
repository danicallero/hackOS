import { UI_TEST_IDS } from "@hackos/shared/ui-test-ids";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AuthAlert,
  AuthField,
  AuthFieldGroup,
  AuthHeader,
  AuthLink,
  AuthScreen,
} from "@/components/auth-ui";
import { ErrorToast, type FormError } from "@/components/error-toast";
import { BACKDROP_INK } from "@/components/form-ink";
import type { InkTextInputRef } from "@/components/ink-text-input";
import { ActionButton } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { VersionText } from "@/components/version-text";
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
import { endSignInReveal, markFirstScreenReady, startSignInReveal } from "@/lib/sign-in-reveal";
import type { PublicEvent } from "@/lib/types";
import { useApiModeSwitcher } from "@/lib/use-api-mode-switcher";
import { space, type } from "@/theme";

/** H4: says whether the credentials, the account or the connection is the problem. */
function signInErrorKey(error: {
  code?: string;
  status?: number;
  error?: { details?: { code?: string } };
}): MessageKey {
  const code = error.code?.toUpperCase();
  if (error.error?.details?.code === "account_removal_pending") return "accountBeingRemoved";
  if (code === "EMAIL_NOT_VERIFIED") return "emailNotVerified";
  if (code === "INVALID_EMAIL_OR_PASSWORD" || error.status === 401) return "incorrectCredentials";
  return "couldNotSignIn";
}

export default function SignInScreen() {
  const router = useRouter();
  const { accessDenied } = useLocalSearchParams<{ accessDenied?: string }>();
  const { t } = useLocale();
  const { refetch } = useMeActions();
  const emailRef = useRef<InkTextInputRef>(null);
  const passwordRef = useRef<InkTextInputRef>(null);
  // Password AutoFill fills the native fields without a JS event, so no `value` is passed: a
  // re-render must never write over them.
  const emailText = useRef(getSignInEmailDraft());
  const passwordText = useRef("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [rejected, setRejected] = useState(false);
  const [rejections, setRejections] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const dismissError = useCallback(() => setError(null), []);
  const safe = useSafeAreaInsets();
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
      .catch((error) => console.warn("Sign-in event branding failed to load", error));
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
      setRejections((count) => count + 1);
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
        const key = signInErrorKey(signInError);
        setError({ message: t(key) });
        // H4: every refusal rejects the card with the same shake, so a wrong
        // password reacts like a missing one. Only credentials redden the
        // symbols, since a connection or verification failure isn't the field's.
        setRejections((count) => count + 1);
        if (key === "incorrectCredentials") setRejected(true);
        return;
      }
      startSignInReveal();
      const me = await refetch();
      if (!me) {
        endSignInReveal();
        setError({ message: t("couldNotSignIn") });
        return;
      }
      if (!me.hasEventAccess && me.accountState !== "removal_pending") {
        const helper = await apiFetch<MyHelperProfile>("/api/me/helper-profile");
        if (helper.eligible) {
          markFirstScreenReady();
          router.replace("/helper-profile");
          return;
        }
        endSignInReveal();
        await signOut();
        router.replace({ pathname: "/(auth)/sign-in", params: { accessDenied: "1" } });
        return;
      }
      setSignInEmailDraft("");
      router.replace("/");
    } catch {
      endSignInReveal();
      setError({ message: t("couldNotSignIn") });
    } finally {
      setSubmitting(false);
    }
  }

  const legalLink = (label: string, path: string) => (
    <PressableFeedback
      feedback="opacity"
      accessibilityRole="link"
      hitSlop={8}
      onPress={() => void Linking.openURL(`${EVENT_WEBSITE_URL}/${path}`)}
    >
      <Text
        style={{
          color: BACKDROP_INK.secondaryLabel,
          fontSize: type.footnote.fontSize,
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </PressableFeedback>
  );

  return (
    <AuthScreen
      backdrop
      from="left"
      toast={
        error ? (
          <ErrorToast
            error={error}
            onDismiss={dismissError}
            top={safe.top + space.sm}
            testID={UI_TEST_IDS.auth.error}
          />
        ) : null
      }
      footer={
        <View style={{ alignItems: "center", gap: space.md }}>
          <Text
            selectable
            style={{
              color: BACKDROP_INK.secondaryLabel,
              fontSize: type.footnote.fontSize,
              textAlign: "center",
            }}
          >
            {t("eventAccessNotice", { website: EVENT_WEBSITE_DISPLAY })}
          </Text>
          <View
            testID="sign-in-legal"
            style={{
              columnGap: space.xl,
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "center",
              rowGap: space.md,
            }}
          >
            {legalLink(t("termsAndConditions"), "terms")}
            {legalLink(t("accountPrivacyPolicy"), "privacy")}
          </View>
          <PressableFeedback
            feedback="opacity"
            accessibilityLabel={appVersionLabel}
            hitSlop={10}
            onPress={revealDeveloperMode}
          >
            <VersionText color={BACKDROP_INK.secondaryLabel} fontSize={type.caption.fontSize} />
          </PressableFeedback>
        </View>
      }
    >
      <AuthHeader align="leading" title={event?.name || "hackOS"} />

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
            <View style={{ alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
              <PressableFeedback
                feedback="opacity"
                accessibilityRole="link"
                onPress={() => void Linking.openURL(`${EVENT_WEBSITE_URL}/privacy`)}
              >
                <Text
                  style={{
                    color: BACKDROP_INK.label,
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
                    color: BACKDROP_INK.secondaryLabel,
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
        <AuthFieldGroup rejections={rejections}>
          <AuthField
            key="email"
            icon="envelope"
            testID={UI_TEST_IDS.auth.email}
            inputRef={emailRef}
            label={t("emailLabel")}
            error={emailError}
            invalid={rejected}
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
              setRejected(false);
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
            icon="lock"
            testID={UI_TEST_IDS.auth.password}
            inputRef={passwordRef}
            label={t("passwordLabel")}
            error={passwordError}
            invalid={rejected}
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
              setRejected(false);
              if (passwordError) setPasswordError(null);
            }}
            onEndEditing={(event) => {
              passwordText.current = event.nativeEvent.text;
            }}
            onSubmitEditing={() => void onSubmit()}
          />
        </AuthFieldGroup>
        <ActionButton
          variant="filled"
          label={t("signInButton")}
          testID={UI_TEST_IDS.auth.submit}
          busy={submitting}
          disabled={submitting}
          onPress={() => void onSubmit()}
        />
        <AuthLink
          label={t("forgotPassword")}
          onPress={() =>
            router.push({
              pathname: "/(auth)/forgot-password",
              params: { email: emailText.current.trim() },
            })
          }
        />
      </View>
    </AuthScreen>
  );
}
