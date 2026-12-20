"use client";

// Certificate settings behind the certificates view's gear (H24, owner
// decision 3): the types, the issuing policy and the presence policy that
// decides their hours. One capability; each form keeps its own save (R011).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useSearchParams } from "next/navigation";
import { CertificateTypesManager } from "@/components/certificates/certificate-types-manager";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { SettingsLayout } from "@/components/common/settings-layout";
import { Skeleton } from "@/components/ui/skeleton";
import { useSectionDirty } from "@/hooks/use-section-dirty";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { CertificateSettings } from "@/lib/certificates";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { EventConfigProvider } from "../../settings/event/event-config-context";
import { CertificatePolicyForm } from "./certificate-policy-form";
import { PresencePolicyForm } from "./presence-policy-form";

const SECTIONS = ["types", "policy", "presence"] as const;
type Section = (typeof SECTIONS)[number];

export default function CertificateSettingsPage() {
  const { t } = useLocale();
  const searchParams = useSearchParams();
  const allowed = useCan(CAPABILITIES.PRESENCE_MANAGE);
  const requested = searchParams.get("tab");
  const active = SECTIONS.find((section) => section === requested) ?? null;
  const shown: Section = active ?? "types";
  const { onDirtyChange } = useSectionDirty(shown);

  if (!allowed) return <AccessDenied ask={t("noEventSettingsAccessDesc")} />;

  const labels: Record<Section, string> = {
    types: t("certificateTypes"),
    policy: t("certificatePolicy"),
    presence: t("presencePolicyTitle"),
  };
  return (
    <EventConfigProvider enabled>
      <SettingsLayout
        title={t("certificateSettingsTitle")}
        back={{ href: "/logistics/presence?tab=certificates", label: t("certificates") }}
        groups={[
          {
            id: "certificates",
            items: SECTIONS.map((section) => ({
              id: section,
              label: labels[section],
              href: `/certificates/settings?tab=${section}`,
            })),
          },
        ]}
        active={active}
        indexHref="/certificates/settings"
      >
        <div key={shown}>
          {shown === "types" && <CertificateTypesManager />}
          {shown === "policy" && <CertificatePolicySection onDirtyChange={onDirtyChange} />}
          {shown === "presence" && <PresencePolicyForm onDirtyChange={onDirtyChange} />}
        </div>
      </SettingsLayout>
    </EventConfigProvider>
  );
}

function CertificatePolicySection({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const resource = useServerResource(["certificate-settings"], () =>
    api.get<CertificateSettings>("/api/certificates/settings"),
  );
  if (resource.error)
    return (
      <ContextualError
        message={apiErrorText(resource.error, t, t("couldNotLoadCertificates"))}
        onRetry={resource.reload}
      />
    );
  if (!resource.data)
    return (
      <div role="status" aria-busy="true" aria-label={t("loading")}>
        <Skeleton className="h-64 w-full max-w-132" />
      </div>
    );
  return (
    <CertificatePolicyForm
      settings={resource.data}
      onSaved={resource.mutate}
      onDirtyChange={onDirtyChange}
    />
  );
}
