import { useCallback, useEffect, useState } from "react";
import { AppState, Linking } from "react-native";
import { InfoNotice } from "@/components/status-notice";
import { useLocale } from "@/lib/i18n";
import { notificationPermission, registerForPushNotifications } from "@/lib/push";

/** H29, H51: a call reaches the phone as a notification, so a waiting team hears when it cannot. */
export function QueueNotificationsNotice({ userId }: { userId: number }) {
  const { t } = useLocale();
  const [off, setOff] = useState<{ canAsk: boolean } | null>(null);

  const check = useCallback(async () => {
    const { status, canAskAgain } = await notificationPermission({ prompt: false });
    setOff(status === "granted" ? null : { canAsk: canAskAgain });
    if (status === "granted") await registerForPushNotifications(userId);
  }, [userId]);

  useEffect(() => {
    const run = () =>
      void check().catch((error) => console.warn("Queue notifications check failed", error));
    run();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") run();
    });
    return () => subscription.remove();
  }, [check]);

  if (!off) return null;
  return (
    <InfoNotice
      icon="bell.slash"
      text={t("queueNotificationsOff")}
      action={
        off.canAsk
          ? {
              label: t("queueNotificationsTurnOn"),
              onPress: async () => {
                await notificationPermission({ prompt: "again" });
                await check();
              },
            }
          : { label: t("mobileSurfaceOpenSettings"), onPress: () => Linking.openSettings() }
      }
    />
  );
}
