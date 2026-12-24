import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DietaryFields } from "@/components/dietary-fields";
import { ErrorToastHost } from "@/components/error-toast-host";
import { FloatingGlassButton } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { RsvpFields } from "@/components/rsvp-fields";
import { apiErrorText } from "@/lib/api-error-reason";
import { showError } from "@/lib/error-toast";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import {
  type DietaryDraft,
  dietaryDraftFromMe,
  isDietaryAnswered,
  markProfileTasksHandled,
  parseProfileTasks,
  saveDietary,
} from "@/lib/profile-tasks";
import { useRsvps } from "@/lib/rsvps";
import { useFoodIntolerances } from "@/lib/use-food-intolerances";
import { colors, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

const HEADER_TOP = 16;
const HEADER_BUTTON = 44;

/** H59, #933 */
export default function ProfileTasksScreen() {
  const readable = useParticipantLayout("form", true);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLocale();
  const params = useLocalSearchParams<{ tasks?: string; edit?: string }>();
  const tasks = parseProfileTasks(params.tasks);
  // Opened from Account to edit one answer rather than as the next-entry prompt.
  const editing = params.edit === "1";
  const { me, refetch, loading, error } = useMeContext();
  // H7: locked dietary data is not self-editable; skip the step.
  const showDietary = tasks.includes("dietary") && !me?.dietaryLocked;
  const wantsRsvps = tasks.includes("rsvp") || tasks.includes("meal_plan");
  const rsvps = useRsvps(wantsRsvps && me ? me.id : null);
  const {
    intolerances,
    error: intolerancesError,
    reload: reloadIntolerances,
  } = useFoodIntolerances(showDietary);
  const [dietary, setDietary] = useState<DietaryDraft | null>(() =>
    me ? dietaryDraftFromMe(me) : null,
  );
  // Set once the PATCH succeeds, so a retry after a failed PUT resends only the RSVP answers.
  const [dietarySaved, setDietarySaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const meId = me?.id;

  // The sheet mounting is the prompt's one presentation for this session.
  useEffect(() => {
    if (meId !== undefined && !editing) markProfileTasksHandled(meId);
  }, [editing, meId]);

  useEffect(() => {
    if (me && !dietary) setDietary(dietaryDraftFromMe(me));
  }, [me, dietary]);

  if (!me || !dietary)
    return <RequestFeedback loading={loading} error={error} onRetry={() => void refetch()} />;

  const dietaryReady = !showDietary || isDietaryAnswered(dietary);
  // A failed RSVP read must still allow an independent dietary answer to save.
  const rsvpsReady = !wantsRsvps || rsvps.data !== null || rsvps.error !== null;
  const nothingToSave = !showDietary && rsvps.data === null;

  async function save() {
    if (saving || !me || !dietary) return;
    setSaving(true);
    try {
      if (showDietary && !dietarySaved) {
        try {
          await saveDietary(dietary);
          setDietarySaved(true);
        } catch (cause) {
          showError(apiErrorText(cause, t, t("dietarySaveError")));
          return;
        }
      }
      if (wantsRsvps && rsvps.data) {
        try {
          await rsvps.save();
        } catch (cause) {
          showError(apiErrorText(cause, t, t("couldNotSaveRsvps")));
          return;
        }
      }
      void haptic("success");
      await refetch();
      router.back();
    } finally {
      setSaving(false);
    }
  }

  const canSave = !(!dietaryReady || !rsvpsReady || nothingToSave);
  const topInset = process.env.EXPO_OS === "android" ? insets.top : 0;
  const title = editing ? t("accountFoodIntolerances") : t("profileTasksTitle");

  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      <View style={{ paddingTop: HEADER_TOP + topInset, paddingBottom: 16 }}>
        <View style={{ justifyContent: "center", minHeight: HEADER_BUTTON, paddingHorizontal: 52 }}>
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
            {title}
          </Text>
        </View>
        <FloatingGlassButton
          top={HEADER_TOP + topInset}
          side="left"
          icon="xmark"
          accessibilityLabel={editing ? t("cancel") : t("profileTasksLater")}
          disabled={saving}
          onPress={() => router.back()}
        />
        <FloatingGlassButton
          top={HEADER_TOP + topInset}
          side="right"
          icon="checkmark"
          tintColor={colors.accent}
          accessibilityLabel={t("save")}
          accessibilityState={{ busy: saving }}
          disabled={saving || !canSave}
          onPress={() => void save()}
        />
      </View>
      {intolerancesError ? (
        <RequestFeedback error={intolerancesError} onRetry={() => void reloadIntolerances()} />
      ) : null}
      <ScrollView
        alwaysBounceVertical
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          gap: 22,
          paddingVertical: 16,
          ...readable.content,
          paddingBottom: Math.max(32, insets.bottom + 16),
          paddingTop: 16,
        }}
      >
        {showDietary ? (
          <DietaryFields dietary={dietary} setDietary={setDietary} intolerances={intolerances} />
        ) : null}

        {wantsRsvps ? (
          <>
            {!rsvps.data ? (
              <RequestFeedback
                loading={rsvps.loading}
                error={rsvps.error}
                onRetry={() => void rsvps.load()}
              />
            ) : null}
            <RsvpFields
              items={rsvps.items}
              draft={rsvps.draft}
              disabled={saving}
              setDraft={rsvps.setDraft}
            />
          </>
        ) : null}
      </ScrollView>
      <ErrorToastHost top={HEADER_TOP + topInset + HEADER_BUTTON + space.md} />
    </View>
  );
}
