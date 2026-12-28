import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { BackHandler, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActionButton, Section, Separator, ToggleRow } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { apiErrorText } from "@/lib/api-error-reason";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { emitNotificationPreferenceChange } from "@/lib/notification-events";
import {
  completeNotificationOnboarding,
  markNotificationOnboardingHandled,
  ONBOARDING_CATEGORIES,
  onboardingEmailDraft,
  onboardingEmailLocked,
} from "@/lib/notification-onboarding";
import { showFailure } from "@/lib/show-failure";
import { useLatestCallback } from "@/lib/use-latest-callback";
import { useNotificationPreferences } from "@/lib/use-notification-preferences";
import { colors, MIN_TARGET, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/** H51: shown once. Without a device, email is how reminders reach the person, so it shows on. */
export default function NotificationOnboardingScreen() {
  const readable = useParticipantLayout("form", true);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLocale();
  const { me, refetch } = useMeContext();
  const preferences = useNotificationPreferences();
  const [draft, setDraft] = useState<Record<string, boolean> | null>(null);
  const [saving, setSaving] = useState(false);
  const meId = me?.id;
  const prefs = preferences.prefs;

  // The sheet mounting is the prompt's one presentation for this session.
  useEffect(() => {
    if (meId !== undefined) markNotificationOnboardingHandled(meId);
  }, [meId]);

  // Android's back would dismiss what the swipe cannot.
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => back.remove();
  }, []);

  useEffect(() => {
    if (prefs && draft === null) setDraft(onboardingEmailDraft(prefs));
  }, [prefs, draft]);

  async function save() {
    if (saving || !prefs || !draft) return;
    setSaving(true);
    try {
      const next = await completeNotificationOnboarding(prefs, draft);
      emitNotificationPreferenceChange(next);
      void haptic("success");
      await refetch();
      router.back();
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t("changesNotSaved")), () => void retry());
    } finally {
      setSaving(false);
    }
  }
  const retry = useLatestCallback(save);

  const topInset = process.env.EXPO_OS === "android" ? insets.top : 0;
  const labels = {
    queue: t("queueCalls"),
    schedule: t("notificationsActivityReminders"),
    challenge: t("notificationsChallenges"),
  };

  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          gap: space.xxl,
          paddingVertical: 16,
          ...readable.content,
          paddingBottom: Math.max(32, insets.bottom + 16),
          paddingTop: 16 + topInset,
        }}
      >
        <View
          style={{
            justifyContent: "center",
            minHeight: 44,
            paddingHorizontal: MIN_TARGET + space.sm,
          }}
        >
          <Text
            accessibilityRole="header"
            selectable
            dynamicTypeRamp="title3"
            style={{
              color: colors.label,
              fontSize: type.title3.fontSize,
              fontWeight: "700",
              textAlign: "center",
            }}
          >
            {t("notificationOnboardingTitle")}
          </Text>
        </View>

        {!prefs || !draft ? (
          <RequestFeedback
            loading={preferences.loading}
            error={preferences.error}
            onRetry={() => void preferences.load()}
          />
        ) : (
          <Section
            title={t("emailLabel")}
            footer={
              prefs.hasPushDevice === false
                ? t("notificationOnboardingNoApp")
                : t("notificationOnboardingWithApp")
            }
          >
            {ONBOARDING_CATEGORIES.map((category, index) => (
              <View key={category}>
                {index > 0 ? <Separator /> : null}
                <ToggleRow
                  label={labels[category]}
                  value={draft[category] === true}
                  disabled={saving || onboardingEmailLocked(prefs, category)}
                  onChange={(on) =>
                    setDraft((current) => current && { ...current, [category]: on })
                  }
                />
              </View>
            ))}
          </Section>
        )}

        <View style={{ gap: space.sm }}>
          <ActionButton
            label={t("save")}
            variant="filled"
            busy={saving}
            disabled={!draft}
            onPress={() => void save()}
          />
          <ActionButton label={t("onboardingLater")} disabled={saving} onPress={router.back} />
        </View>
      </ScrollView>
    </View>
  );
}
