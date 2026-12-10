import { useEffect, useState, useSyncExternalStore } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ErrorToast } from "@/components/error-toast";
import {
  currentError,
  dismissError,
  isActiveErrorHost,
  registerErrorHost,
  subscribeErrors,
} from "@/lib/error-toast";
import { space } from "@/theme";

/** Draws what `showError` reports; with several mounted, only the most recent one draws. */
export function ErrorToastHost({ top }: { top?: number }) {
  const insets = useSafeAreaInsets();
  const [id] = useState(() => Symbol("error-toast-host"));
  useEffect(() => registerErrorHost(id), [id]);
  const error = useSyncExternalStore(subscribeErrors, currentError, currentError);
  const active = useSyncExternalStore(
    subscribeErrors,
    () => isActiveErrorHost(id),
    () => isActiveErrorHost(id),
  );
  if (!error || !active) return null;
  return <ErrorToast error={error} onDismiss={dismissError} top={top ?? insets.top + space.sm} />;
}
