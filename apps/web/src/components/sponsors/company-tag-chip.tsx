"use client";

// #935.

import { ContactlessPaymentIcon } from "@phosphor-icons/react/dist/csr/ContactlessPayment";
import { QrCodeIcon } from "@phosphor-icons/react/dist/csr/QrCode";
import { CopyValue } from "@/components/common/copy-value";
import { HoverHint } from "@/components/ui/tooltip";
import { useLocale } from "@/lib/i18n";
import { displayCode, STAND_TAG_COPY, type StandTag } from "@/lib/stands";
import { cn } from "@/lib/utils";

export function CompanyTagChip({ tag, className }: { tag: StandTag; className?: string }) {
  const { t } = useLocale();
  const Icon = tag.kind === "nfc" ? ContactlessPaymentIcon : QrCodeIcon;
  const kind = t(tag.kind === "nfc" ? "standTagNfc" : "standTagQr");
  return (
    <HoverHint text={tag.code}>
      <span
        className={cn(
          "bg-muted/60 inline-flex max-w-full items-center gap-(--space-related) rounded-control border py-0.5 pr-0.5 pl-2 text-xs",
          className,
        )}
      >
        <Icon aria-label={kind} className="text-muted-foreground size-3.5 shrink-0" />
        {tag.label && <span className="truncate font-medium">{tag.label}</span>}
        <CopyValue
          value={tag.code}
          label={t("standTagCopyCodeOf", { code: tag.label ?? displayCode(tag) })}
          messages={STAND_TAG_COPY}
          className="gap-(--space-related) [&>button]:size-6"
        >
          <span className="text-muted-foreground">{displayCode(tag)}</span>
        </CopyValue>
      </span>
    </HoverHint>
  );
}
