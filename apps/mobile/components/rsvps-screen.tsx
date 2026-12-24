import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActionButton, EmptyState } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { RsvpFields } from "@/components/rsvp-fields";
import { WashPage } from "@/components/wash-page";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { useRsvps } from "@/lib/rsvps";

/** H59 */
export default function RsvpsScreen() {
  const { t } = useLocale();
  const { me, offline, refetch, loading, error } = useMeContext();
  return (
    <WashPage
      wash="ceremony"
      symbol="calendar.badge.checkmark"
      title={t("profileRsvpTitle")}
      lead={t("onboardingRsvpLead")}
    >
      {me?.hasEventAccess ? (
        <RsvpEditor userId={me.id} offline={Boolean(offline)} onSaved={refetch} />
      ) : (
        <RequestFeedback loading={loading} error={error} onRetry={() => void refetch()} />
      )}
    </WashPage>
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
        <EmptyState icon="fork.knife" art="meals" title={t("rsvpNoItems")} />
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
