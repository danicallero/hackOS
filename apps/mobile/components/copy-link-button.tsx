import { withoutTrailingSlashes } from "@hackos/shared/url";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { ActionTile } from "@/components/action-tile";
import { RequestFeedback } from "@/components/RequestFeedback";
import { clipboardModule } from "@/lib/clipboard";
import { API_URL, EVENT_WEBSITE_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { useRead } from "@/lib/use-read";

export function CopyLinkButton({
  projectId,
  submitted,
}: {
  projectId: number;
  submitted: boolean;
}) {
  const { t } = useLocale();
  const [visibleProjectId, setVisibleProjectId] = useState<number | null>(null);
  const readVisibility = useCallback(async () => {
    const response = await fetch(
      `${withoutTrailingSlashes(API_URL)}/api/public/projects/${projectId}`,
      {
        credentials: "omit",
      },
    );
    // 404 and 403 mean not public; anything else is a failed read.
    if (!response.ok && response.status !== 404 && response.status !== 403) {
      throw new Error(`public project read failed: ${response.status}`);
    }
    return response.ok ? projectId : null;
  }, [projectId]);
  const visibility = useRead(submitted ? readVisibility : null, setVisibleProjectId);

  const copy = async () => {
    try {
      const clipboard = clipboardModule();
      if (!clipboard) {
        Alert.alert(t("copyLinkError"));
        return;
      }
      const copied = await clipboard.setStringAsync(
        `${withoutTrailingSlashes(EVENT_WEBSITE_URL)}/gallery/${projectId}`,
        {},
      );
      Alert.alert(t(copied ? "copyLinkSuccess" : "copyLinkError"));
    } catch {
      Alert.alert(t("copyLinkError"));
    }
  };
  if (visibility.error) {
    return <RequestFeedback error={visibility.error} onRetry={visibility.retry} />;
  }
  if (!submitted || visibleProjectId !== projectId) return null;
  return <ActionTile icon="link" label={t("copyLink")} onPress={() => void copy()} />;
}
