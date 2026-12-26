import { InfoNotice } from "@/components/status-notice";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";

/** One compact line while the viewed edition is closed: everything stays readable, nothing is editable. */
export function EditionClosedNotice() {
  const { t } = useLocale();
  const { me } = useMeContext();
  const edition = me?.edition;
  if (edition?.status !== "closed") return null;
  return <InfoNotice icon="lock.fill" text={t("editionClosedReadOnly", { name: edition.name })} />;
}
