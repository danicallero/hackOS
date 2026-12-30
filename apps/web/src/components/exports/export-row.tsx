import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { LinkButton } from "@/components/ui/link-button";
import { useLocale } from "@/lib/i18n";

/** One file of an export panel that has several. */
export function ExportRow({ name, note, href }: { name: string; note?: string; href: string }) {
  const { t } = useLocale();
  return (
    <div className="flex items-center justify-between gap-3 border-t border-border py-3 first:border-t-0 first:pt-0">
      <div className="min-w-0">
        <p className="type-label">{name}</p>
        {note && <p className="type-meta">{note}</p>}
      </div>
      <LinkButton variant="outline" aria-label={t("exportNamed", { name })} href={href}>
        <DownloadSimpleIcon aria-hidden="true" />
        {t("export")}
      </LinkButton>
    </div>
  );
}
