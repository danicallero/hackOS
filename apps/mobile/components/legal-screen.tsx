import { useRouter } from "expo-router";
import { useState } from "react";
import { Linking } from "react-native";

import { InfoRow, Section, Separator } from "@/components/native-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { WashPage } from "@/components/wash-page";
import { EVENT_WEBSITE_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { toError } from "@/lib/to-error";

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
      setLinkError(toError(cause));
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
        <InfoRow
          label={t("accountPrivacyPolicy")}
          external
          onPress={() => void open(`${EVENT_WEBSITE_URL}/privacy`)}
        />
        <Separator />
        <InfoRow
          label={t("termsAndConditions")}
          external
          onPress={() => void open(`${EVENT_WEBSITE_URL}/terms`)}
        />
        <Separator />
        <InfoRow label={t("legalLicenses")} onPress={() => router.push("/others/licenses")} />
      </Section>
    </WashPage>
  );
}
