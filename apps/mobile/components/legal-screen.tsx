import { useRouter } from "expo-router";
import { useState } from "react";
import { Linking } from "react-native";

import { InfoRow, Section, Separator } from "@/components/native-ui";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { WashPage } from "@/components/wash-page";
import { EVENT_WEBSITE_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";

/** Privacy, terms and open-source licenses, kept out of the account overview. */
export default function LegalScreen() {
  const { t } = useLocale();
  const router = useRouter();

  const [linkError, setLinkError] = useState<Error | null>(null);
  const [retryUrl, setRetryUrl] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  async function open(url: string) {
    if (opening) return;
    setOpening(true);
    setRetryUrl(url);
    try {
      await Linking.openURL(url);
      setLinkError(null);
    } catch (cause) {
      setLinkError(cause instanceof Error ? cause : new Error(String(cause)));
    } finally {
      setOpening(false);
    }
  }

  return (
    <WashPage wash="workshop" symbol="doc.text" title={t("accountLegalTitle")}>
      {linkError ? (
        <RequestFeedback
          error={linkError}
          onRetry={retryUrl ? () => void open(retryUrl) : undefined}
        />
      ) : null}
      <Section>
        <LinkRow
          label={t("accountPrivacyPolicy")}
          external
          onPress={() => void open(`${EVENT_WEBSITE_URL}/privacy`)}
        />
        <Separator />
        <LinkRow
          label={t("accountTerms")}
          external
          onPress={() => void open(`${EVENT_WEBSITE_URL}/terms`)}
        />
        <Separator />
        <LinkRow label={t("legalLicenses")} onPress={() => router.push("/others/licenses")} />
      </Section>
    </WashPage>
  );
}

/** A page of the website leaves the app, marked as such; the licenses stay in it. */
function LinkRow({
  label,
  external = false,
  onPress,
}: {
  label: string;
  external?: boolean;
  onPress: () => void;
}) {
  return (
    <PressableFeedback
      feedback="opacity"
      accessibilityLabel={label}
      accessibilityRole={external ? "link" : "button"}
      onPress={onPress}
    >
      <InfoRow
        label={label}
        value=""
        accessoryIcon={external ? "arrow.up.right" : "chevron.right"}
      />
    </PressableFeedback>
  );
}
