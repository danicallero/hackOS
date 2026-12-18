import { useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop } from "@/components/activity-hero";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { BACKDROP_INK, InkContext, useInk } from "@/components/form-ink";
import { ActionButton, Section } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { RsvpFields } from "@/components/rsvp-fields";
import { SideBleed } from "@/components/side-bleed";
import { TopEdgeBlur } from "@/components/top-edge-blur";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { useRouterTabBarScrollBottomInset } from "@/lib/router-tabs-inset";
import { useRsvps } from "@/lib/rsvps";
import { colors, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/** The native bar's own height: the back button sits in it, over the wash. */
const BAR_HEIGHT = 44;

/**
 * H59: Account pushes this page. It reads as the onboarding's RSVP step, on the same ceremony
 * wash, so answering here or there looks like one thing.
 */
export default function RsvpsScreen() {
  const { t } = useLocale();
  const { me, offline, refetch, loading, error } = useMeContext();
  const readable = useParticipantLayout("form", true);
  const bottomInset = useRouterTabBarScrollBottomInset();
  const insets = useSafeAreaInsets();
  const band = insets.top + BAR_HEIGHT;
  return (
    <View style={{ backgroundColor: colors.background, flex: 1 }}>
      <StatusBar style="light" />
      <SideBleed>
        <ActivityBackdrop dark type="ceremony" vivid />
      </SideBleed>
      <InkContext.Provider value={BACKDROP_INK}>
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            ...readable.content,
            gap: space.xxl,
            paddingTop: band + space.sm,
            paddingBottom: Math.max(space.xl, bottomInset + space.lg),
          }}
        >
          <DriftingSymbol name="calendar.badge.checkmark" top={insets.top + space.sm} />
          <Text
            accessibilityRole="header"
            selectable
            style={{ ...type.largeTitle, color: colors.onBackdrop, fontWeight: "700" }}
          >
            {t("profileRsvpTitle")}
          </Text>
          <Text selectable style={{ ...type.callout, color: BACKDROP_INK.secondaryLabel }}>
            {t("onboardingRsvpLead")}
          </Text>
          {me?.hasEventAccess ? (
            <RsvpEditor userId={me.id} offline={Boolean(offline)} onSaved={refetch} />
          ) : (
            <RequestFeedback loading={loading} error={error} onRetry={() => void refetch()} />
          )}
        </ScrollView>
      </InkContext.Provider>
      <TopEdgeBlur
        dark
        firm
        height={band}
        backdrop={<ActivityBackdrop dark type="ceremony" vivid />}
      />
    </View>
  );
}

function RsvpEditor({
  userId,
  offline,
  onSaved,
}: {
  userId: number;
  offline: boolean;
  onSaved: () => unknown;
}) {
  const { t } = useLocale();
  const ink = useInk();
  const rsvps = useRsvps(userId);
  const load = rsvps.load;
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  async function save() {
    if (offline || saving) return;
    setSaving(true);
    setError(null);
    try {
      await rsvps.save();
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause : new Error(t("couldNotSaveRsvps")));
      void load();
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      {!rsvps.data ? (
        <RequestFeedback loading={rsvps.loading} error={rsvps.error} onRetry={() => void load()} />
      ) : null}
      {rsvps.data && !rsvps.items.length ? (
        <Section>
          <Text
            selectable
            style={{
              color: ink.secondaryLabel,
              fontSize: type.body.fontSize,
              padding: space.lg,
            }}
          >
            {t("rsvpNoItems")}
          </Text>
        </Section>
      ) : null}
      <RsvpFields
        showTitle={false}
        items={rsvps.items}
        draft={rsvps.draft}
        disabled={offline || saving}
        setDraft={rsvps.setDraft}
      />
      {error ? <RequestFeedback error={error} message={t("couldNotSaveRsvps")} /> : null}
      {rsvps.changed ? (
        <ActionButton
          label={t("save")}
          busy={saving}
          disabled={offline}
          onPress={() => void save()}
        />
      ) : null}
    </>
  );
}
