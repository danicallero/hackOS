"use client";

import { maintenanceBodyKey, pollMaintenance } from "@hackos/shared/maintenance";
import { useEffect, useSyncExternalStore } from "react";
import { EmptyArt } from "@/components/common/empty-art";
import { Progress } from "@/components/ui/progress";
import { Surface } from "@/components/ui/surface";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { maintenanceStore } from "@/lib/maintenance";

/**
 * #539: armed by the first `503 maintenance_in_progress`; reloads once the lock is gone so no stale
 * state survives the restore.
 */
export function MaintenanceGate({ children }: { children: React.ReactNode }) {
  const phase = useSyncExternalStore(maintenanceStore.subscribe, maintenanceStore.get, () => null);
  const active = phase !== null;

  useEffect(() => {
    if (!active) return;
    return pollMaintenance(
      API_URL,
      {
        onPhase: (next) => maintenanceStore.mark(next),
        onDone: () => {
          maintenanceStore.clear();
          window.location.reload();
        },
      },
      { credentials: "omit" },
    );
  }, [active]);

  return phase === null ? children : <MaintenanceScreen phase={phase} />;
}

function MaintenanceScreen({ phase }: { phase: string }) {
  const { t } = useLocale();
  const bodyKey = maintenanceBodyKey(phase);
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-8">
      <Surface
        as="section"
        padding="spacious"
        aria-labelledby="maintenance-title"
        className="w-full max-w-lg space-y-4 text-center shadow-floating"
      >
        <EmptyArt kind="build" className="mx-auto mt-4" />
        <h1 id="maintenance-title" className="type-page-title text-balance">
          {t("maintenanceTitle")}
        </h1>
        <p role="status" className="text-muted-foreground text-pretty">
          {t(bodyKey)}
        </p>
        {bodyKey === "maintenanceBody" && <Progress aria-hidden="true" size="thin" />}
      </Surface>
    </main>
  );
}
