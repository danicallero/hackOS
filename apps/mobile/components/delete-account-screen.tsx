import { useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { type ReactElement, type ReactNode, useCallback, useEffect, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  type RefreshControlProps,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import Reanimated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { AppRefreshControl } from "@/components/app-refresh-control";
import {
  AuthButton,
  AuthField,
  AuthFieldGroup,
  AuthLink,
  useRejectionShake,
} from "@/components/auth-ui";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { ErrorToast, type FormError } from "@/components/error-toast";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { InfoRow, Section, Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { hasNativeScrollEdge, ScrollEdge } from "@/components/scroll-edge";
import { SideBleed } from "@/components/side-bleed";
import { StaleDataBanner } from "@/components/stale-data-banner";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { alert } from "@/lib/alert";
import { ApiError } from "@/lib/api";
import { signOut } from "@/lib/auth-client";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { useBackMenuTitle } from "@/lib/navigation";
import {
  type AccountRemovalProgress,
  clearAccountRemovalProgress,
  saveAccountRemovalProgress,
} from "@/lib/removal-progress";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import {
  type AccountRemovalEligibility,
  anonymizeOwnAccount,
  deleteOwnAccount,
  fetchAccountRemovalEligibility,
  requestAccountRemovalPin,
} from "@/lib/self-service";
import { clearAccountData } from "@/lib/storage-usage";
import { useRetryOnReconnect } from "@/lib/use-retry-on-reconnect";
import { colors, ROW_MIN_HEIGHT, radius, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";
import { zIndex } from "@/theme/tokens";

/** Red: what this page does cannot be undone. */
const WASH = "destructive";
/** The native bar's height: Back sits in it, over the wash. */
const BAR_HEIGHT = 44;

type AccountRemovalAction = AccountRemovalEligibility["action"];
type AccountRemovalCredentialMode = "pin" | "password";
type RemovalScreen = "intro" | "verification";
type RemovalErrorKind = "load" | "action";

const REMOVAL_PIN_COOLDOWN_MS = 60_000;
const OTP_CELL_KEYS = ["one", "two", "three", "four", "five", "six"] as const;

interface RemovalPinChallenge {
  action: AccountRemovalAction;
  expiresAt: number | null;
  resendAvailableAt: number | null;
  staticPin: boolean;
}

function parsePinExpiry(value?: string): number | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function retryAfterMilliseconds(error: ApiError): number {
  const details = error.details;
  if (details && typeof details === "object" && "retryAfterSeconds" in details) {
    const seconds = (details as { retryAfterSeconds?: unknown }).retryAfterSeconds;
    if (typeof seconds === "number" && Number.isFinite(seconds)) {
      return Math.max(1, Math.ceil(seconds)) * 1_000;
    }
  }
  return REMOVAL_PIN_COOLDOWN_MS;
}

/** A focused, native two-screen account-deletion flow. */
export default function DeleteAccountScreen() {
  const { t } = useLocale();
  const { me, loading, error, offline, staleSince, refetch } = useMeContext();
  const [screen, setScreen] = useState<RemovalScreen>("intro");
  const [retainedDataExpanded, setRetainedDataExpanded] = useState(false);
  const [removalEligibility, setRemovalEligibility] = useState<AccountRemovalEligibility | null>(
    null,
  );
  const [removalLoading, setRemovalLoading] = useState(true);
  const [removalError, setRemovalError] = useState<Error | null>(null);
  const [removalErrorKind, setRemovalErrorKind] = useState<RemovalErrorKind | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [requestingRemovalPin, setRequestingRemovalPin] = useState(false);
  const [removalPinAction, setRemovalPinAction] = useState<AccountRemovalAction | null>(null);
  const [removalCredentialMode, setRemovalCredentialMode] =
    useState<AccountRemovalCredentialMode>("pin");
  const [credential, setCredential] = useState("");
  const [removalPinError, setRemovalPinError] = useState<string | null>(null);
  // A wrong code or password shakes the field, as sign-in's does.
  const [rejections, setRejections] = useState(0);
  // Failures read as sign-in's do: a toast at the top, not a line lost among the content.
  const [toast, setToast] = useState<FormError | null>(null);
  const failure = removalPinError ?? (removalErrorKind === "load" ? null : removalError?.message);
  // Only a new failure shows it; clearing the error behind it does not pull it away early.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the same wrong code twice shows it again.
  useEffect(() => {
    if (failure) setToast({ message: failure });
  }, [failure, rejections]);
  const [codeFocused, setCodeFocused] = useState(false);
  const [removalPinChallenge, setRemovalPinChallenge] = useState<RemovalPinChallenge | null>(null);
  const [removalPinClock, setRemovalPinClock] = useState(() => Date.now());
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const loadRemovalEligibility = useCallback(async () => {
    setRemovalLoading(true);
    setRemovalError(null);
    setRemovalErrorKind(null);
    try {
      setRemovalEligibility(await fetchAccountRemovalEligibility());
    } catch {
      // A destructive, security-sensitive action must never keep showing a
      // previously confirmed outcome (e.g. "Full account deletion") once
      // that confirmation can no longer be verified against the server.
      setRemovalEligibility(null);
      setRemovalError(new Error(t("accountRemovalLoadError")));
      setRemovalErrorKind("load");
    } finally {
      setRemovalLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadRemovalEligibility();
  }, [loadRemovalEligibility]);

  // No connection when this screen first loaded — keep checking instead of
  // leaving the user stuck behind a manual Retry tap.
  useRetryOnReconnect(removalErrorKind === "load", loadRemovalEligibility);

  // Each visit starts with the explanation again. A PIN sent during a previous
  // visit must not silently turn the next visit into a confirmation screen.
  useFocusEffect(
    useCallback(() => {
      setScreen("intro");
      setRetainedDataExpanded(false);
      setRemovalPinAction(null);
      setRemovalCredentialMode("pin");
      setCredential("");
      setRemovalPinError(null);
      setRemovalPinChallenge(null);
    }, []),
  );

  useEffect(() => {
    if (!removalPinChallenge) return;
    setRemovalPinClock(Date.now());
    const interval = setInterval(() => setRemovalPinClock(Date.now()), 1_000);
    return () => clearInterval(interval);
  }, [removalPinChallenge]);

  useEffect(() => {
    const showEvent = process.env.EXPO_OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = process.env.EXPO_OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSubscription = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSubscription = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const resendInSeconds = removalPinChallenge?.resendAvailableAt
    ? Math.max(0, Math.ceil((removalPinChallenge.resendAvailableAt - removalPinClock) / 1_000))
    : 0;
  const resendBlocked =
    removalPinChallenge?.resendAvailableAt !== null &&
    removalPinChallenge?.resendAvailableAt !== undefined &&
    removalPinChallenge.resendAvailableAt > removalPinClock;

  async function finishLocalAccountClosure(
    userId: number,
    action: AccountRemovalProgress["action"],
    pendingMessage?: string,
    progress?: Parameters<typeof saveAccountRemovalProgress>[0],
  ): Promise<void> {
    if (pendingMessage) {
      await new Promise<void>((resolve) => {
        alert(t("accountRemovalPendingTitle"), pendingMessage, [
          { text: t("confirm"), onPress: () => resolve() },
        ]);
      });
    }

    // The server revokes access before it touches object storage. Local
    // cleanup is best-effort, but sign-out must still run if a local store
    // operation fails so a closed account cannot keep an authenticated session.
    let localCleanupFailed = false;
    try {
      await clearAccountData(userId);
    } catch {
      localCleanupFailed = true;
    }
    const savedProgress =
      progress ??
      (localCleanupFailed ? { action, status: "device_cleanup_pending" as const } : null);
    if (savedProgress) await saveAccountRemovalProgress(savedProgress);
    else await clearAccountRemovalProgress();
    if (localCleanupFailed && !pendingMessage) {
      alert(t("accountRemovalDeviceCleanupPending"));
    }
    await signOut().catch(() => undefined);
  }

  async function handleRemovalFailure(
    cause: unknown,
    userId: number,
    fallback: string,
    action: AccountRemovalProgress["action"],
  ): Promise<void> {
    // prepareAccountRemoval revokes sessions before private-object cleanup. A
    // 5xx can therefore mean closure has already committed even though the
    // response failed; clear local identity/cache data in that case.
    const serverMayHaveRevokedAccess =
      !(cause instanceof ApiError) ||
      cause.code === "removal_storage_pending" ||
      cause.status >= 500;
    if (serverMayHaveRevokedAccess) {
      await finishLocalAccountClosure(userId, action, undefined, { action, status: "processing" });
      setRemovalError(new Error(t("accountRemovalPending")));
      setRemovalErrorKind("action");
      return;
    }
    setRemovalError(cause instanceof Error ? cause : new Error(fallback));
    setRemovalErrorKind("action");
  }

  function showRequestFailure(action: AccountRemovalAction, keepVerificationScreen: boolean) {
    const now = Date.now();
    if (keepVerificationScreen) {
      setRemovalPinChallenge((current) =>
        current
          ? { ...current, action, resendAvailableAt: now, staticPin: false }
          : { action, expiresAt: null, resendAvailableAt: now, staticPin: false },
      );
      setRemovalPinClock(now);
      setRemovalPinAction(action);
      setRemovalCredentialMode("pin");
      setScreen("verification");
      setCredential("");
      setRemovalPinError(t("accountRemovalPinRequestError"));
      return;
    }
    setRemovalError(new Error(t("accountRemovalPinRequestError")));
    setRemovalErrorKind("action");
  }

  function handleRemovalPinFailure(
    cause: unknown,
    action: AccountRemovalAction,
    fromPinRequest = false,
    isResend = false,
  ): boolean {
    if (!(cause instanceof ApiError)) {
      if (fromPinRequest) showRequestFailure(action, isResend);
      return fromPinRequest;
    }

    if (fromPinRequest && cause.status === 429) {
      const now = Date.now();
      setRemovalPinChallenge((current) => ({
        action,
        expiresAt: current?.expiresAt ?? null,
        resendAvailableAt: now + retryAfterMilliseconds(cause),
        staticPin: false,
      }));
      setRemovalPinClock(now);
      setRemovalCredentialMode("pin");
      setRemovalPinAction(action);
      setScreen("verification");
      setCredential("");
      // A cooldown means the last code went out and still works: nothing failed.
      return true;
    }

    if (cause.code === "removal_reauthentication_required") {
      setRemovalCredentialMode("password");
      setRemovalPinAction(action);
      setScreen("verification");
      setCredential("");
      setRemovalPinError(null);
      return true;
    }

    if (cause.code === "removal_reauthentication_invalid") {
      setRemovalCredentialMode("password");
      setRemovalPinAction(action);
      setScreen("verification");
      setCredential("");
      setRemovalPinError(t("accountRemovalPasswordInvalid"));
      setRejections((count) => count + 1);
      return true;
    }

    if (cause.code === "removal_pin_invalid") {
      setRemovalPinAction(action);
      setScreen("verification");
      setCredential("");
      setRemovalPinError(t("accountRemovalPinInvalid"));
      setRejections((count) => count + 1);
      return true;
    }

    if (cause.code === "removal_pin_expired" || cause.code === "removal_pin_required") {
      const now = Date.now();
      setRemovalPinChallenge({
        action,
        expiresAt: now,
        resendAvailableAt: now,
        staticPin: false,
      });
      setRemovalPinClock(now);
      setRemovalCredentialMode("pin");
      setRemovalPinAction(action);
      setScreen("verification");
      setCredential("");
      setRemovalPinError(
        t(
          cause.code === "removal_pin_expired"
            ? "accountRemovalPinExpired"
            : "accountRemovalPinRequired",
        ),
      );
      return true;
    }

    if (fromPinRequest) {
      showRequestFailure(action, isResend);
      return true;
    }
    return false;
  }

  async function removeAccount(
    action: AccountRemovalAction,
    securityPin?: string,
    reauthenticationPassword?: string,
  ): Promise<void> {
    if (!me) return;
    setDeletingAccount(true);
    setRemovalError(null);
    setRemovalErrorKind(null);
    try {
      const result =
        action === "delete"
          ? await deleteOwnAccount(securityPin, reauthenticationPassword)
          : await anonymizeOwnAccount(securityPin, reauthenticationPassword);
      const progress =
        result.status === "completed"
          ? undefined
          : { action, status: result.status as "pending_exit" | "processing" };
      await finishLocalAccountClosure(
        me.id,
        action,
        result.status === "pending_exit" ? t("accountRemovalPendingExit") : undefined,
        progress,
      );
    } catch (cause) {
      if (handleRemovalPinFailure(cause, action)) return;
      await handleRemovalFailure(cause, me.id, t("accountDeleteError"), action);
    } finally {
      setDeletingAccount(false);
    }
  }

  function showVerificationScreen(action: AccountRemovalAction) {
    setScreen("verification");
    setRemovalPinAction(action);
    setCredential("");
    setRemovalPinError(null);
    setRemovalError(null);
    setRemovalErrorKind(null);
  }

  async function continueWithoutPin(action: AccountRemovalAction): Promise<void> {
    setRemovalPinChallenge(null);
    setRemovalCredentialMode(removalEligibility?.reauthenticationRequired ? "password" : "pin");
    showVerificationScreen(action);
  }

  function openExistingChallenge(action: AccountRemovalAction): void {
    if (!removalPinChallenge) return;
    const expired =
      !removalPinChallenge.staticPin &&
      removalPinChallenge.expiresAt !== null &&
      removalPinChallenge.expiresAt <= Date.now();
    setRemovalPinChallenge((current) => (current ? { ...current, action } : current));
    setRemovalCredentialMode("pin");
    setRemovalPinAction(action);
    setScreen("verification");
    setCredential("");
    setRemovalPinError(expired ? t("accountRemovalPinExpired") : null);
  }

  async function beginRemoval(action: AccountRemovalAction): Promise<void> {
    if (!removalEligibility || deletingAccount || requestingRemovalPin) return;
    setRemovalError(null);
    setRemovalErrorKind(null);
    setRemovalPinError(null);
    const now = Date.now();
    const hasUsableChallenge =
      removalPinChallenge !== null &&
      (removalPinChallenge.expiresAt === null || removalPinChallenge.expiresAt > now);
    if (removalEligibility.securityPinRequired && hasUsableChallenge) {
      openExistingChallenge(action);
      return;
    }
    if (!removalEligibility.securityPinRequired) {
      await continueWithoutPin(action);
      return;
    }

    setRequestingRemovalPin(true);
    try {
      const result = await requestAccountRemovalPin();
      if (result.status === "not_required") {
        await continueWithoutPin(action);
        return;
      }
      const requestTime = Date.now();
      setRemovalPinChallenge({
        action,
        expiresAt: parsePinExpiry(result.expiresAt),
        resendAvailableAt: result.status === "sent" ? requestTime + REMOVAL_PIN_COOLDOWN_MS : null,
        staticPin: result.status === "static",
      });
      setRemovalPinClock(requestTime);
      setRemovalCredentialMode("pin");
      setRemovalPinAction(action);
      setCredential("");
      setScreen("verification");
    } catch (cause) {
      handleRemovalPinFailure(cause, action, true);
    } finally {
      setRequestingRemovalPin(false);
    }
  }

  async function resendRemovalCode(): Promise<void> {
    const action = removalPinAction ?? removalPinChallenge?.action;
    if (
      !action ||
      !removalEligibility?.securityPinRequired ||
      removalPinChallenge?.staticPin ||
      requestingRemovalPin ||
      resendBlocked
    ) {
      return;
    }

    setRequestingRemovalPin(true);
    setRemovalPinError(null);
    try {
      const result = await requestAccountRemovalPin();
      if (result.status === "not_required") {
        await continueWithoutPin(action);
        return;
      }
      const requestTime = Date.now();
      setRemovalPinChallenge({
        action,
        expiresAt: parsePinExpiry(result.expiresAt),
        resendAvailableAt: result.status === "sent" ? requestTime + REMOVAL_PIN_COOLDOWN_MS : null,
        staticPin: result.status === "static",
      });
      setRemovalPinClock(requestTime);
      setRemovalCredentialMode("pin");
      setRemovalPinAction(action);
      setCredential("");
      setRemovalPinError(null);
      setScreen("verification");
    } catch (cause) {
      handleRemovalPinFailure(cause, action, true, true);
    } finally {
      setRequestingRemovalPin(false);
    }
  }

  /** The last step asks once more: nothing after it can be taken back. */
  function confirmRemoval() {
    alert(t("accountDeleteConfirmAlertTitle"), t("accountDeleteWarning"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("accountDeleteAction"),
        style: "destructive",
        onPress: () => void submitRemovalCredential(),
      },
    ]);
  }

  async function submitRemovalCredential(): Promise<void> {
    if (!removalPinAction || deletingAccount || requestingRemovalPin) return;
    if (removalCredentialMode === "password" && credential.trim().length === 0) {
      setRemovalPinError(t("accountRemovalPasswordRequired"));
      return;
    }
    if (removalCredentialMode === "pin" && removalPinChallenge && credential.length !== 6) {
      setRemovalPinError(t("accountRemovalPinInvalid"));
      return;
    }
    setRemovalPinError(null);
    if (removalCredentialMode === "password") {
      await removeAccount(removalPinAction, undefined, credential);
    } else {
      await removeAccount(removalPinAction, removalPinChallenge ? credential : undefined);
    }
  }

  function updateCredential(value: string) {
    setCredential(
      removalCredentialMode === "password"
        ? value.slice(0, 128)
        : value.replace(/\D/g, "").slice(0, 6),
    );
    setRemovalPinError(null);
    setRemovalError(null);
    setRemovalErrorKind(null);
  }

  const passwordMode = removalCredentialMode === "password";
  const screenTitle =
    screen === "intro"
      ? t("accountDeleteSection")
      : removalPinChallenge && !passwordMode
        ? t("accountDeleteCodeTitle")
        : t("accountDeleteConfirmTitle");
  useBackMenuTitle(screenTitle);
  if (!me) {
    return (
      <RemovalPage title={screenTitle} keyboardVisible={keyboardVisible} footer={null}>
        {loading ? (
          <RequestFeedback loading />
        ) : (
          <RequestFeedback error={error} onRetry={() => void refetch()} />
        )}
      </RemovalPage>
    );
  }

  const retainedFields = [
    t("accountRetainedAge"),
    t("accountRetainedGender"),
    t("accountRetainedUniversity"),
    t("accountRetainedDegree"),
    t("accountRetainedGraduationYear"),
    t("accountRetainedOriginCity"),
    t("accountRetainedPresenceTime"),
  ];
  const credentialLabel = passwordMode
    ? t("accountRemovalPasswordLabel")
    : t("accountDeleteVerificationCodeLabel");
  const verificationDescription = passwordMode
    ? t("accountRemovalPasswordDescription")
    : removalPinChallenge?.staticPin
      ? t("accountRemovalPinStaticDescription")
      : removalPinChallenge
        ? t("accountDeleteVerificationBody")
        : t("accountDeleteNoVerificationBody");
  const canSubmitCredential = passwordMode
    ? credential.trim().length > 0
    : !removalPinChallenge || credential.length === 6;
  const banner = offline ? (
    <StaleDataBanner updatedAt={staleSince} />
  ) : error ? (
    <RequestFeedback error={error} onRetry={() => void refetch()} />
  ) : null;

  if (screen === "intro") {
    const eligibilityError = removalErrorKind === "load" ? removalError : null;
    return (
      <RemovalPage
        title={screenTitle}
        lead={
          removalEligibility
            ? `${t(
                removalEligibility.activeEventConsequences
                  ? "accountDeleteLeadActive"
                  : "accountDeleteLead",
              )} ${t("accountDeleteIrreversible")}`
            : undefined
        }
        error={toast}
        onDismissError={() => setToast(null)}
        keyboardVisible={keyboardVisible}
        refreshControl={
          <AppRefreshControl
            refreshing={removalLoading && removalEligibility !== null}
            tintColor={String(colors.onBackdropSecondary)}
            onRefresh={() => void loadRemovalEligibility()}
          />
        }
        footer={
          <AuthButton
            destructive
            busy={requestingRemovalPin || deletingAccount}
            disabled={!removalEligibility || removalLoading || removalErrorKind === "load"}
            label={t("accountDeleteContinue")}
            onPress={() => void beginRemoval(removalEligibility?.action ?? "delete")}
          />
        }
      >
        {banner}
        {removalLoading ? <RequestFeedback loading compact /> : null}
        {eligibilityError ? <RequestFeedback error={eligibilityError} /> : null}
        {removalEligibility ? (
          <RemovalOutcome
            eligibility={removalEligibility}
            retainedFields={retainedFields}
            retainedExpanded={retainedDataExpanded}
            onToggleRetained={() => setRetainedDataExpanded((expanded) => !expanded)}
          />
        ) : null}
      </RemovalPage>
    );
  }

  const hasChallenge = Boolean(removalPinChallenge);
  return (
    <RemovalPage
      title={screenTitle}
      lead={verificationDescription}
      keyboardVisible={keyboardVisible}
      error={toast}
      onDismissError={() => setToast(null)}
      testID="account-deletion-verification"
      symbol={false}
      footer={
        <AuthButton
          destructive
          busy={deletingAccount}
          disabled={deletingAccount || !canSubmitCredential}
          label={t("accountDeleteAction")}
          onPress={confirmRemoval}
        />
      }
    >
      {banner}
      {passwordMode ? (
        <AuthFieldGroup rejections={rejections}>
          <AuthField
            autoFocus
            icon="key.fill"
            label={credentialLabel}
            error={removalPinError}
            editable={!deletingAccount && !requestingRemovalPin}
            autoCapitalize="none"
            autoComplete="current-password"
            secureTextEntry
            showPasswordLabel={t("showPassword")}
            hidePasswordLabel={t("hidePassword")}
            textContentType="password"
            returnKeyType="done"
            value={credential}
            onChangeText={updateCredential}
            onSubmitEditing={confirmRemoval}
          />
        </AuthFieldGroup>
      ) : hasChallenge ? (
        <View style={{ gap: space.sm }}>
          <OtpInput
            rejections={rejections}
            accessibilityHint={removalPinError ?? undefined}
            accessibilityLabel={credentialLabel}
            disabled={deletingAccount || requestingRemovalPin}
            error={Boolean(removalPinError)}
            focused={codeFocused}
            onBlur={() => setCodeFocused(false)}
            onChangeText={updateCredential}
            onFocus={() => setCodeFocused(true)}
            onSubmitEditing={confirmRemoval}
            value={credential}
          />
          {/* Under the boxes it resends, not floating between them and the action. */}
          <AuthLink
            role="button"
            disabled={requestingRemovalPin || resendBlocked}
            label={
              resendInSeconds > 0
                ? t("accountDeleteResendIn", { seconds: String(resendInSeconds) })
                : t("accountDeleteResendCode")
            }
            onPress={() => void resendRemovalCode()}
          />
        </View>
      ) : null}
    </RemovalPage>
  );
}

/**
 * Both steps of the removal on the red wash: the title on the page, Back alone in the bar, and
 * the one action pinned under the content, where it stays above the keyboard.
 */
function RemovalPage({
  error,
  onDismissError,
  title,
  lead,
  refreshControl,
  footer,
  keyboardVisible,
  testID,
  symbol = true,
  children,
}: {
  /** Off over a field, which the symbol would sit behind. */
  symbol?: boolean;
  error?: FormError | null;
  onDismissError?: () => void;
  title: string;
  lead?: string;
  refreshControl?: ReactElement<RefreshControlProps>;
  footer: ReactNode;
  keyboardVisible: boolean;
  testID?: string;
  children: ReactNode;
}) {
  const readable = useParticipantLayout("form", true);
  const insets = useSafeAreaInsets();
  const tabBarBottomInset = useRouterTabBarScrollBottomInset();
  const nativeEdge = hasNativeScrollEdge();
  const [underBar, setUnderBar] = useState(false);
  const [footerHeight, setFooterHeight] = useState(0);
  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      <StatusBar style="light" />
      <SideBleed>
        <ActivityBackdrop dark type={WASH} vivid />
      </SideBleed>
      <InkContext.Provider value={BACKDROP_INK}>
        <KeyboardAvoidingView
          behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          {/* The avoiding view pads for the keyboard, which absolute children ignore: this inner
              view shrinks with it, so the action floating at its bottom rides above the keys. */}
          <View style={{ flex: 1 }}>
            <ScrollEdge enabled={nativeEdge} active={underBar}>
              <ScrollView
                testID={testID}
                contentInsetAdjustmentBehavior="never"
                keyboardShouldPersistTaps="handled"
                onScroll={(event) => setUnderBar(event.nativeEvent.contentOffset.y > 0)}
                scrollEventThrottle={16}
                refreshControl={refreshControl}
                contentContainerStyle={{
                  ...readable.content,
                  gap: space.xxl,
                  // The action floats over the page, so the last line can scroll clear above it.
                  paddingBottom: footerHeight + space.xl,
                  paddingTop: insets.top + BAR_HEIGHT + space.sm,
                }}
              >
                {symbol ? (
                  <DriftingSymbol
                    name="person.crop.circle.badge.xmark"
                    top={insets.top + space.sm}
                  />
                ) : null}
                <Text
                  accessibilityRole="header"
                  selectable
                  style={{ ...type.largeTitle, color: colors.onBackdrop, fontWeight: "700" }}
                >
                  {title}
                </Text>
                {lead ? (
                  <Text selectable style={{ ...type.callout, color: BACKDROP_INK.secondaryLabel }}>
                    {lead}
                  </Text>
                ) : null}
                {children}
              </ScrollView>
            </ScrollEdge>
            {footer ? (
              <TopEdgeBlur
                dark
                edge="bottom"
                height={footerHeight}
                backdrop={<ActivityBackdrop dark type={WASH} vivid />}
              />
            ) : null}
            <View
              pointerEvents="box-none"
              onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
              style={{
                ...readable.content,
                bottom: 0,
                gap: space.md,
                position: "absolute",
                zIndex: zIndex.bandControl,
                paddingBottom: keyboardVisible
                  ? space.sm
                  : Math.max(insets.bottom, tabBarBottomInset) + space.sm,
                paddingTop: space.md,
              }}
            >
              {footer}
            </View>
          </View>
        </KeyboardAvoidingView>
      </InkContext.Provider>
      {nativeEdge ? null : (
        <TopEdgeBlur
          dark
          height={insets.top + BAR_HEIGHT + space.lg}
          backdrop={<ActivityBackdrop dark type={WASH} vivid />}
        />
      )}
      {error ? (
        <ErrorToast
          error={error}
          onDismiss={onDismissError ?? (() => undefined)}
          top={insets.top + BAR_HEIGHT + space.sm}
        />
      ) : null}
    </View>
  );
}

/**
 * H54: what the server chose for this account, as the privacy policy words it (an account with no
 * event history is erased whole; one with history loses its identity and leaves anonymous audit
 * data), then what the person loses and what follows, in order. Only what holds for this account
 * is listed: the eligibility, never a guess, decides each line.
 */
function RemovalOutcome({
  eligibility,
  retainedFields,
  retainedExpanded,
  onToggleRetained,
}: {
  eligibility: AccountRemovalEligibility;
  retainedFields: string[];
  retainedExpanded: boolean;
  onToggleRetained: () => void;
}) {
  const { t } = useLocale();
  const anonymize = eligibility.action === "anonymize";
  const losses = [
    ...(eligibility.activeEventConsequences
      ? [t("accountDeleteParticipationConsequence"), t("accountDeleteLoseTicket")]
      : []),
    t("accountDeleteLoseContacts"),
    ...(anonymize ? [t("accountDeleteDocumentationConsequence")] : []),
  ];
  const steps = [
    ...(eligibility.reauthenticationRequired
      ? [t("accountDeleteStepPassword")]
      : eligibility.securityPinRequired
        ? [t("accountDeleteStepCode")]
        : []),
    t("accountDeleteStepSignOut"),
    ...(eligibility.requiresVenueExit ? [t("accountDeleteVenueExitWarning")] : []),
    t("accountDeleteStepErase"),
    t(anonymize ? "accountDeleteOutcomeAnonymizeBody" : "accountDeleteOutcomeDeleteBody"),
  ];
  const disclosure = t(
    retainedExpanded ? "accountDeleteRetainedDisclosureHide" : "accountDeleteRetainedDisclosure",
  );
  return (
    <>
      <Section title={t("accountDeleteWhatYouLose")}>
        {losses.map((line, index) => (
          <View key={line}>
            {index > 0 ? <Separator /> : null}
            <PlainRow text={line} />
          </View>
        ))}
      </Section>
      <Section
        title={t(anonymize ? "accountDeleteOutcomeAnonymize" : "accountDeleteOutcomeDelete")}
        footer={eligibility.integrityWarning ? t("accountDeleteIntegrityWarning") : undefined}
      >
        {steps.map((line, index) => (
          <View key={line}>
            {index > 0 ? <Separator /> : null}
            <PlainRow text={line} />
          </View>
        ))}
        {anonymize ? (
          <>
            <Separator />
            <PressableFeedback
              feedback="opacity"
              accessibilityLabel={disclosure}
              accessibilityRole="button"
              accessibilityState={{ expanded: retainedExpanded }}
              onPress={onToggleRetained}
            >
              <InfoRow
                label={disclosure}
                value=""
                accessoryIcon={retainedExpanded ? "chevron.up" : "chevron.down"}
              />
            </PressableFeedback>
            {retainedExpanded
              ? retainedFields.map((field) => (
                  <View key={field}>
                    <Separator />
                    <PlainRow text={field} secondary />
                  </View>
                ))
              : null}
          </>
        ) : null}
      </Section>
    </>
  );
}

/** One line of a grouped list: text alone, so the type carries the hierarchy. */
function PlainRow({ text, secondary = false }: { text: string; secondary?: boolean }) {
  return (
    <View
      style={{
        justifyContent: "center",
        minHeight: ROW_MIN_HEIGHT,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
      }}
    >
      <Text
        selectable
        style={{
          ...type.body,
          color: secondary ? colors.onBackdropSecondary : colors.onBackdrop,
        }}
      >
        {text}
      </Text>
    </View>
  );
}

/** Six boxes over one hidden field, so one-time-code autofill fills them all at once. */
function OtpInput({
  rejections,
  accessibilityHint,
  accessibilityLabel,
  disabled,
  error,
  focused,
  onBlur,
  onChangeText,
  onFocus,
  onSubmitEditing,
  value,
}: {
  rejections: number;
  accessibilityHint?: string;
  accessibilityLabel: string;
  disabled: boolean;
  error: boolean;
  focused: boolean;
  onBlur: () => void;
  onChangeText: (value: string) => void;
  onFocus: () => void;
  onSubmitEditing: () => void;
  value: string;
}) {
  const shake = useRejectionShake(rejections);
  return (
    <Reanimated.View
      style={[{ minHeight: ROW_MIN_HEIGHT, position: "relative", width: "100%" }, shake]}
    >
      <View
        pointerEvents="none"
        style={{
          alignItems: "center",
          flexDirection: "row",
          gap: space.sm,
          justifyContent: "center",
          width: "100%",
        }}
      >
        {OTP_CELL_KEYS.map((cellKey, index) => {
          const active = focused && index === Math.min(value.length, 5);
          return (
            <View
              key={cellKey}
              style={{
                alignItems: "center",
                aspectRatio: 1,
                backgroundColor: colors.onBackdropWell,
                borderColor: error
                  ? colors.onBackdropDestructive
                  : active
                    ? colors.onBackdrop
                    : "transparent",
                borderCurve: "continuous",
                borderRadius: radius.control,
                borderWidth: 2,
                flex: 1,
                justifyContent: "center",
                maxWidth: 52,
                minWidth: 0,
              }}
            >
              <Text
                style={{
                  color: colors.onBackdrop,
                  fontSize: type.title2.fontSize,
                  fontVariant: ["tabular-nums"],
                  fontWeight: "500",
                }}
              >
                {value[index] ?? ""}
              </Text>
            </View>
          );
        })}
      </View>
      <TextInput
        accessibilityHint={accessibilityHint}
        accessibilityLabel={accessibilityLabel}
        aria-invalid={error}
        autoCapitalize="none"
        autoComplete="one-time-code"
        autoCorrect={false}
        autoFocus
        caretHidden
        editable={!disabled}
        keyboardType="number-pad"
        maxLength={6}
        onBlur={onBlur}
        onChangeText={(nextValue) => onChangeText(nextValue.replace(/\D/g, "").slice(0, 6))}
        onFocus={onFocus}
        onSubmitEditing={onSubmitEditing}
        selectionColor="transparent"
        style={{
          bottom: 0,
          color: "transparent",
          fontSize: type.callout.fontSize,
          left: 0,
          opacity: 0.02,
          padding: 0,
          position: "absolute",
          right: 0,
          top: 0,
        }}
        textContentType="oneTimeCode"
        value={value}
      />
    </Reanimated.View>
  );
}
