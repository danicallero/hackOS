"use client";

// The register of issued certificates (H24): verify, download and revoke.
// It belongs to the certificates view of People, whose gear opens it.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import Link from "next/link";
import { IssuedCertificates } from "@/components/certificates/issued-certificates";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";

export default function IssuedCertificatesPage() {
  const { t } = useLocale();
  const allowed = useCan(CAPABILITIES.PRESENCE_MANAGE);
  if (!allowed) return <AccessDenied ask={t("noEventSettingsAccessDesc")} />;
  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("certificateIssuedRegister")}
        context={<BackLink href="/users?view=certificates" label={t("certificates")} />}
        secondaryActions={
          <IconButton asChild label={t("certificateSettingsTitle")} variant="outline">
            <Link href="/certificates/settings">
              <GearSixIcon aria-hidden="true" />
            </Link>
          </IconButton>
        }
      />
      <IssuedCertificates />
    </PageLayout>
  );
}
