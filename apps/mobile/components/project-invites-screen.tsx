import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { usePullRefresh } from "@/components/app-refresh-control";
import { LargeTitleMargin } from "@/components/large-title-margin";
import { ActionButton, EmptyState, Separator } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { apiFetch } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-reason";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { type ProjectInvite, projectMutation } from "@/lib/projects";
import { showFailure } from "@/lib/show-failure";
import { colors, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

/** H19 */
export function ProjectInvitesScreen() {
  const { t } = useLocale();
  const readable = useParticipantLayout("list");
  const [invites, setInvites] = useState<ProjectInvite[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [answering, setAnswering] = useState<number | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiFetch<{ invites: ProjectInvite[] }>("/api/me/projects/invites");
      setInvites(result.invites);
      setError(null);
    } catch (cause) {
      setError(cause as Error);
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const refreshControl = usePullRefresh(load);
  async function answer(invite: ProjectInvite, action: "accept" | "decline") {
    if (answering !== null) return;
    setAnswering(invite.id);
    const before = invites;
    setInvites((current) => current?.filter((item) => item.id !== invite.id) ?? current);
    try {
      await projectMutation(`/api/me/projects/${invite.projectId}/invites/${action}`, "POST");
      void haptic(action === "accept" ? "success" : "light");
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t("projectInviteAnswerError")), () => {
        void answer(invite, action);
      });
      // Team full, phase closed or already a member: the server list is the truth.
      setInvites(before);
    } finally {
      setAnswering(null);
    }
  }
  return (
    <>
      <ScrollView
        refreshControl={refreshControl}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          flexGrow: 1,
          gap: 16,
          paddingVertical: 16,
          ...readable.content,
        }}
        style={{ backgroundColor: colors.background }}
      >
        {answering !== null ? <RequestFeedback loading compact /> : null}
        {error ? <RequestFeedback error={error} onRetry={() => void load()} /> : null}
        {invites === null && loading && !error ? <RequestFeedback loading /> : null}
        {invites?.length === 0 && !error && answering === null ? (
          <EmptyState bare icon="envelope" art="envelope" title={t("projectNoInvites")} />
        ) : null}
        {invites && invites.length > 0 ? (
          <View>
            {invites.map((invite, index) => (
              <View key={invite.id}>
                {index > 0 ? <Separator inset={0} /> : null}
                <View style={{ gap: 12, paddingVertical: 14 }}>
                  <View style={{ gap: 2 }}>
                    <Text
                      style={{
                        color: colors.label,
                        fontSize: type.headline.fontSize,
                        fontWeight: "600",
                      }}
                    >
                      {invite.name}
                    </Text>
                    {invite.invitedBy ? (
                      <Text
                        style={{ color: colors.secondaryLabel, fontSize: type.compact.fontSize }}
                      >
                        {t("projectInvitedBy", { name: invite.invitedBy })}
                      </Text>
                    ) : null}
                  </View>
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    <ActionButton
                      variant="quiet"
                      disabled={answering !== null}
                      busy={answering === invite.id}
                      style={{ flex: 1 }}
                      label={t("projectDeclineShort")}
                      onPress={() => void answer(invite, "decline")}
                    />
                    <ActionButton
                      variant="filled"
                      disabled={answering !== null}
                      busy={answering === invite.id}
                      style={{ flex: 1 }}
                      label={t("projectAcceptShort")}
                      onPress={() => void answer(invite, "accept")}
                    />
                  </View>
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
      <LargeTitleMargin column={readable.content} />
    </>
  );
}
