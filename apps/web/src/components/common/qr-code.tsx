import { CopyIcon } from "@phosphor-icons/react/dist/ssr/Copy";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Shared with the loading placeholder of the screens that show a code. */
export const QR_SIZE = 220;

/** A code's placeholder at the size the real one draws. */
export function SkeletonQrCode() {
  return <Skeleton style={{ width: QR_SIZE }} className="aspect-square max-w-full" />;
}

/** QR code card with the encoded value shown as text and a copy button. */
export function QrCode({
  value,
  label,
  className,
  variant = "card",
  showValue = true,
  showLabel = true,
}: {
  /** Encoded content; renders a "not available" placeholder card when null/undefined. */
  value: string | null | undefined;
  /** Caption under the code and title on the SVG, e.g. the ticket/badge id. */
  label: string;
  className?: string;
  variant?: "card" | "plain";
  showValue?: boolean;
  /** Hide the caption when a heading next to the code already names it. */
  showLabel?: boolean;
}) {
  const { t } = useLocale();
  const copyToClipboard = useCopyToClipboard();
  if (!value) {
    return (
      <div
        className={cn(variant === "card" && "rounded-surface border p-4 text-center", className)}
      >
        <p className="text-muted-foreground text-sm">{t("qrNotAvailable", { item: label })}</p>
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
