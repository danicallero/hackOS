import { useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ScrollView, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePullRefresh } from "@/components/app-refresh-control";
import { transparentDetailHeaderOptions, useBackMenuTitle } from "@/components/navigation";
import {
  PresenceManagement,
  type PresenceManagementHandle,
} from "@/components/presence-management";
import { useLocale } from "@/lib/i18n";
import { findPersonById } from "@/lib/scanner-db";
import { type } from "@/theme";
import { colors } from "@/theme/colors";

const CONTENT_PADDING = 16;
// Android has no automatic content inset for a transparent native header, so
// the title has to clear the status bar and native header on its own.
const ANDROID_HEADER_CLEARANCE = 68;

export function PresenceScreen() {
  const { id, draftKind, draftAt, focusLogId, focusSource } = useLocalSearchParams<{
    id: string;
    draftKind?: string;
    draftAt?: string;
    focusLogId?: string;
    focusSource?: string;
  }>();
  const userId = Number(id);
  const navigation = useNavigation();
  const { t } = useLocale();
  const insets = useSafeAreaInsets();
  const [personName, setPersonName] = useState<string | null>(null);
  const [personBadgeId, setPersonBadgeId] = useState<string | null>(null);
  const draftKindValid: "in" | "out" | null =
    draftKind === "in" || draftKind === "out" ? draftKind : null;
  const initialDraft = draftKindValid
    ? { kind: draftKindValid, occurredAt: draftAt ? new Date(draftAt) : new Date() }
    : undefined;
  const focusLogIdNumber = focusLogId ? Number(focusLogId) : Number.NaN;
  const focusSignal: { id: number; source: "door" | "activity" } | undefined =
    Number.isInteger(focusLogIdNumber) && focusLogIdNumber > 0
      ? focusSource === "door"
        ? { id: focusLogIdNumber, source: "door" }
        : focusSource === "activity"
          ? { id: focusLogIdNumber, source: "activity" }
          : undefined
      : undefined;

  const timeline = useRef<PresenceManagementHandle>(null);
  const refreshControl = usePullRefresh(() => timeline.current?.reload());

  useLayoutEffect(() => {
    navigation.setOptions(transparentDetailHeaderOptions);
  }, [navigation]);
  useBackMenuTitle(t("personPresenceTitle"));

  useEffect(() => {
    let active = true;
    void findPersonById(userId)
      .then((person) => {
        if (!active || !person) return;
        setPersonName([person.name, person.surname].filter(Boolean).join(" ") || person.email);
        setPersonBadgeId(person.badgeId);
      })
      .catch(() => {
        // The timeline is independently fetched; missing local labels must not block it.
      });
    return () => {
      active = false;
    };
  }, [userId]);

  return (
    <ScrollView
      refreshControl={refreshControl}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        gap: 22,
        paddingBottom: 40,
        paddingHorizontal: CONTENT_PADDING,
        // On iOS the transparent native header is handled by `automatic`;
        // adding `insets.top` again would double-count the safe area.
        paddingTop: process.env.EXPO_OS === "ios" ? 0 : insets.top + ANDROID_HEADER_CLEARANCE,
      }}
      style={{ backgroundColor: colors.background }}
    >
      {personName ? (
        <Text
          selectable
          accessibilityRole="header"
          dynamicTypeRamp="title1"
          style={{ ...type.title, color: colors.label, fontWeight: "700" }}
        >
          {personName}
        </Text>
      ) : null}

      {/* Unlike the profile's compact link, shown even for an unaccredited person with no signals. */}
      <PresenceManagement
        ref={timeline}
        accredited
        badgeId={personBadgeId}
        focusSignal={focusSignal}
        initialDraft={initialDraft}
        userId={userId}
      />
    </ScrollView>
  );
}
