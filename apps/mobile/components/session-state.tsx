import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { AuthHeader, AuthLink, AuthScreen } from "@/components/auth-ui";
import { ActionButton } from "@/components/native-ui";
import { forceLocalSignOut } from "@/lib/auth-client";
import { useLocale } from "@/lib/i18n";
import { isOfflineError, isTransientError } from "@/lib/offline-error";
import { space } from "@/theme";
import { colors } from "@/theme/colors";

/** H4 */
export function SessionState({
  loading,
  error,
  offlineAvailable = false,
  onContinueOffline,
  onRetry,
}: {
  loading: boolean;
  error: Error | null;
  offlineAvailable?: boolean;
  onContinueOffline?: () => void;
  onRetry: () => void;
}) {
  const { t } = useLocale();
  const router = useRouter();
  const [showOfflineAction, setShowOfflineAction] = useState(false);

  useEffect(() => {
    if (!offlineAvailable) {
      setShowOfflineAction(false);
      return;
    }
    const timeout = setTimeout(() => setShowOfflineAction(true), 2_000);
    return () => clearTimeout(timeout);
  }, [offlineAvailable]);

  const offlineAction =
    showOfflineAction && onContinueOffline ? (
      <ActionButton
        variant={!loading && isTransientError(error) ? "quiet" : "filled"}
        label={t("continueOffline")}
        onPress={onContinueOffline}
      />
    ) : null;

  function returnToSignIn() {
    forceLocalSignOut();
    router.replace("/(auth)/sign-in");
  }

  if (loading) {
    return (
      <AuthScreen scrollable={false}>
        <View
          accessible
          accessibilityLabel={t("sessionRestoringTitle")}
          accessibilityLiveRegion="polite"
          accessibilityRole="progressbar"
          style={{ alignItems: "center", gap: space.lg }}
        >
          <AuthHeader art="key" title={t("sessionRestoringTitle")} />
          <AppActivityIndicator color={colors.interactiveText} />
        </View>
        {offlineAction}
      </AuthScreen>
    );
  }

  return (
    <AuthScreen scrollable={false}>
      <AuthHeader
        art={isOfflineError(error) ? "noSignal" : "unplugged"}
        title={t("sessionRecoveryTitle")}
        description={t("sessionRecoveryDescription")}
      />
      <View style={{ gap: 12 }}>
        {isTransientError(error) ? (
          <ActionButton variant="filled" label={t("retry")} onPress={onRetry} />
        ) : null}
        {offlineAction}
        <AuthLink label={t("backToSignIn")} onPress={returnToSignIn} />
      </View>
    </AuthScreen>
  );
}
