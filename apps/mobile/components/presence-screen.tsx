import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  PresenceManagement,
  type PresenceManagementHandle,
} from "@/components/presence-management";
import { TitledPage } from "@/components/titled-page";
import { useLocale } from "@/lib/i18n";
import { findPersonById } from "@/lib/scanner-db";
import { space } from "@/theme";

export function PresenceScreen() {
  const { id, draftKind, draftAt, focusLogId, focusSource } = useLocalSearchParams<{
    id: string;
    draftKind?: string;
    draftAt?: string;
    focusLogId?: string;
    focusSource?: string;
  }>();
  const userId = Number(id);
  const { t } = useLocale();
  const [personName, setPersonName] = useState("");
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
    <TitledPage
      title={personName}
      backTitle={t("personPresenceTitle")}
      kind="name"
      back="/(tabs)/scan"
      gap={space.xxl}
      onRefresh={() => timeline.current?.reload()}
    >
      {/* Unlike the profile's compact link, shown even for an unaccredited person with no signals. */}
      <PresenceManagement
        ref={timeline}
        accredited
        badgeId={personBadgeId}
        focusSignal={focusSignal}
        initialDraft={initialDraft}
        userId={userId}
      />
    </TitledPage>
  );
}
