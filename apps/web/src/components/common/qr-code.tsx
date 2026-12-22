import { CopyIcon } from "@phosphor-icons/react/dist/ssr/Copy";
import { QRCodeSVG } from "qrcode.react";
import type { EmptyArtKind } from "@/components/common/empty-art";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const QR_SIZE = 220;

export function SkeletonQrCode() {
  return <Skeleton style={{ width: QR_SIZE }} className="aspect-square max-w-full" />;
}

export function QrCode({
  value,
  label,
  className,
  variant = "card",
  showValue = true,
  showLabel = true,
  emptyArt = "ticket",
}: {
  value: string | null | undefined;
  label: string;
  className?: string;
  variant?: "card" | "plain";
  showValue?: boolean;
  showLabel?: boolean;
  emptyArt?: EmptyArtKind;
}) {
  const { t } = useLocale();
  const copyToClipboard = useCopyToClipboard();
  if (!value) {
    return (
      <div
        className={cn(
          "flex min-w-0 items-center justify-center",
          variant === "card" && "rounded-surface border",
          className,
        )}
      >
        <EmptyState inline art={emptyArt} title={t("qrNotAvailable", { item: label })} />
      </div>
    );
  }

  return (
    <div className={cn(variant === "card" && "rounded-surface border p-4", className)}>
      <div className="flex flex-col items-center gap-3">
        <QRCodeSVG
          value={value}
          title={`${label} QR`}
          level="Q"
          marginSize={2}
          bgColor="var(--print)"
          fgColor="var(--print-ink)"
          size={QR_SIZE}
          className="h-auto max-w-full rounded-control border bg-print p-2"
        />
        {(showLabel || showValue) && (
          <div className="w-full space-y-2">
            {showLabel && <p className="text-muted-foreground text-xs">{label}</p>}
            {showValue && (
              <>
                <code className="bg-muted block rounded-control px-2 py-1 font-mono text-xs break-all">
                  {value}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  className="w-fit min-w-32"
                  onClick={() => {
                    void copyToClipboard(value);
                  }}
                >
                  <CopyIcon aria-hidden="true" className="size-4" />
                  {t("copy")}
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
