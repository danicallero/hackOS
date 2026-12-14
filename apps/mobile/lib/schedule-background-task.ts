import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { useEffect } from "react";
import { Platform } from "react-native";
import { restoreApiMode } from "./api-mode";
import { refreshScheduleCache } from "./schedule";
import { canScanActivities } from "./tabs";
import type { Me } from "./types";

/**
 * H23: scan staff may go offline after hours with the app suspended. The task
 * must be defined at module scope of the entry file (index.ts) so a headless
 * launch finds it.
 */
export const SCHEDULE_REFRESH_TASK = "hackos-schedule-refresh";

/** The shortest interval BGTaskScheduler and WorkManager accept, in minutes. */
const MINIMUM_INTERVAL = 15;

const supported = Platform.OS === "android" || Platform.OS === "ios";

if (supported) {
  TaskManager.defineTask(SCHEDULE_REFRESH_TASK, async () => {
    // A headless launch mounts no provider to apply the chosen API endpoint.
    await restoreApiMode();
    return (await refreshScheduleCache())
      ? BackgroundTask.BackgroundTaskResult.Success
      : BackgroundTask.BackgroundTaskResult.Failed;
  });
}

// Serialized: an unregister overtaking a pending register would leave the task on.
let pending: Promise<void> = Promise.resolve();

function setScheduleRefresh(enabled: boolean): void {
  if (!supported) return;
  pending = pending
    .then(() =>
      enabled
        ? BackgroundTask.registerTaskAsync(SCHEDULE_REFRESH_TASK, {
            minimumInterval: MINIMUM_INTERVAL,
          })
        : BackgroundTask.unregisterTaskAsync(SCHEDULE_REFRESH_TASK),
    )
    .catch((error) => console.warn("Schedule background refresh registration failed", error));
}

/** Keeps the periodic refresh registered only for activity-scan accounts (H8, H23). */
export function useScheduleBackgroundRefresh({
  me,
  loading,
  error,
  viewedEdition,
}: {
  me: Me | null;
  loading: boolean;
  error: Error | null;
  viewedEdition: string | null;
}): void {
  // An unresolved session says nothing about the account, and another
  // edition's capabilities are not the ones staff scan with.
  const known = viewedEdition === null && (me !== null || (!loading && !error));
  const enabled = canScanActivities(me?.capabilities ?? []);

  useEffect(() => {
    if (known) setScheduleRefresh(enabled);
  }, [known, enabled]);
}
