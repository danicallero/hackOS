"use client";

import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import Link from "next/link";
import { MoreMenu } from "@/components/common/more-menu";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/i18n";

/** H24 */
export function CertificatesMenu() {
  const { t } = useLocale();
  return (
    <MoreMenu>
      <DropdownMenuItem asChild>
        <Link href="/certificates">
          <SealCheckIcon aria-hidden="true" />
          {t("certificateIssuedRegister")}
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <Link href="/certificates/settings">
          <GearSixIcon aria-hidden="true" />
          {t("certificateSettingsTitle")}
        </Link>
      </DropdownMenuItem>
    </MoreMenu>
  );
}
