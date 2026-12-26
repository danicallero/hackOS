import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { EmptyState } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { RsvpFields } from "@/components/rsvp-fields";
import { StepNavigationRow } from "@/components/step-navigation-row";
import { WashPage } from "@/components/wash-page";
import { apiErrorText } from "@/lib/api-error-reason";
import { showError } from "@/lib/error-toast";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { useRsvps } from "@/lib/rsvps";

/** H59 */
export default function RsvpsScreen() {
  const { t } = useLocale();
  const { me, offline, refetch, loading, error } = useMeContext();
  const rsvps = useRsvps(me?.hasEventAccess ? me.id : null);
  const load = rsvps.load;
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const [saving, setSaving] = useState(false);
  async function save() {
    if (offline || saving) return;
    setSaving(true);
    try {
      await rsvps.save();
      void haptic("success");
      await refetch();
    } catch (cause) {
      showError(apiErrorText(cause, t, t("couldNotSaveRsvps")));
    } finally {
      setSaving(false);
    }
  }
  return (
    <WashPage
      wash="ceremony"
      symbol="calendar.badge.checkmark"
      title={t("onboardingStepRsvp")}
      lead={rsvps.data?.items.length === 0 ? undefined : t("rsvpLead")}
      dock={
        rsvps.changed ? (
          <StepNavigationRow
            primary={{
              label: t("save"),
              busy: saving,
              disabled: Boolean(offline),
              onPress: () => void save(),
            }}
          />
        ) : null
      }
    >
      {!me?.hasEventAccess ? (
        <RequestFeedback loading={loading} error={error} onRetry={() => void refetch()} />
      ) : !rsvps.data ? (
        <RequestFeedback loading={rsvps.loading} error={rsvps.error} onRetry={() => void load()} />
      ) : !rsvps.items.length ? (
        <EmptyState icon="fork.knife" art="meals" title={t("rsvpNoItems")} />
      ) : (
        <RsvpFields
          items={rsvps.items}
          draft={rsvps.draft}
          disabled={Boolean(offline) || saving}
          setDraft={rsvps.setDraft}
        />
      )}
    </WashPage>
  );
}
