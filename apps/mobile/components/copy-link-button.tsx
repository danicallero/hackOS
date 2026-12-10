import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { ActionTile } from "@/components/project-ui";
import { clipboardModule } from "@/lib/clipboard";
import { API_URL, EVENT_WEBSITE_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";

export function CopyLinkButton({
  projectId,
  submitted,
}: {
  projectId: number;
  submitted: boolean;
}) {
  const { t } = useLocale();
  const [publiclyVisible, setPubliclyVisible] = useState(false);
  useEffect(() => {
    setPubliclyVisible(false);
    if (!submitted) return;
    const controller = new AbortController();
    void fetch(`${API_URL.replace(/\/+$/, "")}/api/public/projects/${projectId}`, {
      credentials: "omit",
      signal: controller.signal,
    })
      .then((response) => {
        if (!controller.signal.aborted) setPubliclyVisible(response.ok);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPubliclyVisible(false);
      });
    return () => controller.abort();
  }, [projectId, submitted]);

  const copy = async () => {
    try {
      const clipboard = clipboardModule();
      if (!clipboard) {
        Alert.alert(t("copyLinkError"));
        return;
      }
      const copied = await clipboard.setStringAsync(
        `${EVENT_WEBSITE_URL.replace(/\/+$/, "")}/gallery/${projectId}`,
        {},
      );
      Alert.alert(t(copied ? "copyLinkSuccess" : "copyLinkError"));
    } catch {
      Alert.alert(t("copyLinkError"));
    }
  };
  if (!submitted || !publiclyVisible) return null;
  return <ActionTile icon="link" label={t("copyLink")} onPress={() => void copy()} />;
}
