import { maintenanceBodyKey, pollMaintenance } from "@hackos/shared/maintenance";
import { useEffect } from "react";

import { AuthHeader, AuthScreen } from "@/components/auth-ui";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { maintenanceStore } from "@/lib/maintenance";

/** #539: shown while a database restore holds the maintenance lock. */
export function MaintenanceScreen({ phase }: { phase: string }) {
  const { t } = useLocale();

  useEffect(
    () =>
      pollMaintenance(API_URL, {
        onPhase: (next) => maintenanceStore.mark(next),
        onDone: () => maintenanceStore.clear(),
      }),
    [],
  );

  return (
    <AuthScreen>
      <AuthHeader
        icon="clock"
        art="build"
        title={t("maintenanceTitle")}
        description={t(maintenanceBodyKey(phase))}
      />
    </AuthScreen>
  );
}
