"use client";

import { QRCodeSVG } from "qrcode.react";
import { useLocale } from "@/lib/i18n";
import { type TvVenueConfig, wifiJoinCode } from "@/lib/tv";
import { cn } from "@/lib/utils";

/**
 * H42: rendered locally because the venue may be offline and the password must not reach a third
 * party. The white plate gives the QR its quiet zone.
 */
export function WifiQr({
  wifi,
  className,
  size = "12em",
}: {
  wifi: NonNullable<TvVenueConfig["wifi"]>;
  className?: string;
  size?: string;
}) {
  const { t } = useLocale();
  return (
    <div className={cn("rounded-[0.75em] bg-print p-[0.75em] shadow-floating", className)}>
      <QRCodeSVG
        value={wifiJoinCode(wifi)}
        // Lowest error correction: fewer, larger modules scan from farther away.
        level="L"
        marginSize={0}
        bgColor="var(--print)"
        fgColor="var(--print-dark)"
        title={t("wifiQrTitle")}
        style={{ width: size, height: size }}
      />
    </div>
  );
}
