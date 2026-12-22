"use client";

import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import Link from "next/link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";

/** H24 */
export function CertificatesGear() {
  const { t } = useLocale();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={t("certificateSettingsTitle")} variant="outline">
          <GearSixIcon aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link href="/certificates">{t("certificateIssuedRegister")}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/certificates/settings">{t("certificateSettingsTitle")}</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
