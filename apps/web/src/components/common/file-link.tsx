"use client";

// H12: application uploads are private, so the link goes through the API proxy, which re-checks the
// caller (owner or staff) on every request and makes a shared URL useless.

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { FileTextIcon } from "@phosphor-icons/react/dist/csr/FileText";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function fileDownloadUrl(value: string): string {
  const isDirect = /^https?:\/\//i.test(value);
  return isDirect ? value : `${API_URL}/api/files/download?key=${encodeURIComponent(value)}`;
}

export function FileLink({
  value,
  className,
  children,
}: {
  value: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const { t } = useLocale();
  const href = fileDownloadUrl(value);

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={cn("inline-flex items-center gap-1 underline underline-offset-4", className)}
    >
      {children ?? (
        <>
          <FileTextIcon aria-hidden="true" />
          {t("viewFileLabel")}
        </>
      )}
      <ArrowSquareOutIcon aria-hidden="true" className="size-4 shrink-0" />
      <span className="sr-only"> {t("opensInNewTab")}</span>
    </a>
  );
}
