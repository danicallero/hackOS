"use client";

import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import Link from "next/link";
import { IconButton } from "@/components/common/icon-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/i18n";

/** H24, owner decision 3: the certificates' own register and settings sit behind their gear. */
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
